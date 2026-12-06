// z80asm.mjs - a small two-pass (three-pass for forward EQUs) Z80 assembler. No dependencies.
// Usage: node z80asm.mjs <main.asm> -o <out.bin> [--sym out.sym]
// Syntax: labels at column 0 (`name:` or `name`), local labels `.name` (scoped to the previous global label),
// NAME EQU expr, ORG, DB/DEFB, DW/DEFW, DS/DEFS n[,fill], ALIGN n, INCLUDE "file", END.
// Numbers: 123, $FF, 0xFF, #FF, 0FFh, %1010, 0b1010, 'A'. Operators: + - * / % & | ^ << >> ~ ( ) and $ (here).
import fs from 'node:fs';
import path from 'node:path';

const R8 = { B: 0, C: 1, D: 2, E: 3, H: 4, L: 5, A: 7 };
const IDXH = { IXH: [0xdd, 4], IXL: [0xdd, 5], IYH: [0xfd, 4], IYL: [0xfd, 5] };
const RP = { BC: 0, DE: 1, HL: 2, SP: 3 };
const RP2 = { BC: 0, DE: 1, HL: 2, AF: 3 };
const CC = { NZ: 0, Z: 1, NC: 2, C: 3, PO: 4, PE: 5, P: 6, M: 7 };
const ALU = { ADD: 0, ADC: 1, SUB: 2, SBC: 3, AND: 4, XOR: 5, OR: 6, CP: 7 };
const ROT = { RLC: 0, RRC: 1, RL: 2, RR: 3, SLA: 4, SRA: 5, SLL: 6, SLI: 6, SRL: 7 };
const SIMPLE = {
  NOP: [0x00], RLCA: [0x07], RRCA: [0x0f], RLA: [0x17], RRA: [0x1f], DAA: [0x27], CPL: [0x2f], SCF: [0x37], CCF: [0x3f],
  HALT: [0x76], EXX: [0xd9], DI: [0xf3], EI: [0xfb], NEG: [0xed, 0x44], RETN: [0xed, 0x45], RETI: [0xed, 0x4d],
  RLD: [0xed, 0x6f], RRD: [0xed, 0x67], LDI: [0xed, 0xa0], CPI: [0xed, 0xa1], INI: [0xed, 0xa2], OUTI: [0xed, 0xa3],
  LDD: [0xed, 0xa8], CPD: [0xed, 0xa9], IND: [0xed, 0xaa], OUTD: [0xed, 0xab], LDIR: [0xed, 0xb0], CPIR: [0xed, 0xb1],
  INIR: [0xed, 0xb2], OTIR: [0xed, 0xb3], LDDR: [0xed, 0xb8], CPDR: [0xed, 0xb9], INDR: [0xed, 0xba], OTDR: [0xed, 0xbb],
};

export class AsmError extends Error {}

export function assemble(mainFile, readFile = (f) => fs.readFileSync(f, 'utf8')) {
  const sym = new Map();
  let out, org, pc, lastGlobal, file, lineNo, pass, minAddr, maxAddr, undefinedRef;

  const err = (msg) => { throw new AsmError(`${file}:${lineNo}: ${msg}`); };

  // ---- expressions ----
  function tokenize(s) {
    const t = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      let m;
      const rest = s.slice(i);
      if ((m = /^'(\\?.)'/.exec(rest))) {
        const ch = m[1].length === 2 ? { n: 10, t: 9, r: 13, '0': 0, '\\': 92, "'": 39 }[m[1][1]] : m[1].charCodeAt(0);
        t.push({ k: 'n', v: ch }); i += m[0].length; continue;
      }
      if ((m = /^(\$|0x|#)([0-9a-fA-F]+)/.exec(rest)) && !(m[1] === '$' && /^\$[0-9a-fA-F]*[g-zG-Z_]/.test(rest))) {
        t.push({ k: 'n', v: parseInt(m[2], 16) }); i += m[0].length; continue;
      }
      if ((m = /^0b([01]+)/i.exec(rest))) { t.push({ k: 'n', v: parseInt(m[1], 2) }); i += m[0].length; continue; }
      if ((m = /^([0-9][0-9a-fA-F]*)[hH](?![A-Za-z0-9_])/.exec(rest))) { t.push({ k: 'n', v: parseInt(m[1], 16) }); i += m[0].length; continue; }
      if ((m = /^[0-9]+/.exec(rest))) { t.push({ k: 'n', v: parseInt(m[0], 10) }); i += m[0].length; continue; }
      if (c === '%' && /^%[01]+(?![0-9A-Za-z_])/.test(rest) && (t.length === 0 || t[t.length - 1].k === 'o' && t[t.length - 1].v !== ')')) {
        m = /^%([01]+)/.exec(rest); t.push({ k: 'n', v: parseInt(m[1], 2) }); i += m[0].length; continue;
      }
      if (c === '$') { t.push({ k: 's', v: '$' }); i++; continue; }
      if ((m = /^[A-Za-z_.][A-Za-z0-9_.]*/.exec(rest))) { t.push({ k: 's', v: m[0] }); i += m[0].length; continue; }
      if ((m = /^(<<|>>)/.exec(rest))) { t.push({ k: 'o', v: m[1] }); i += 2; continue; }
      if ('+-*/%&|^~()'.includes(c)) { t.push({ k: 'o', v: c }); i++; continue; }
      err(`bad character '${c}' in expression "${s}"`);
    }
    return t;
  }

  function lookup(name) {
    let key = name;
    if (name.startsWith('.')) key = lastGlobal + name;
    if (sym.has(key)) return sym.get(key);
    undefinedRef = key;
    return 0;
  }

  function evalExpr(s) {
    const t = tokenize(s);
    let p = 0;
    const peek = () => t[p];
    const isOp = (v) => t[p] && t[p].k === 'o' && t[p].v === v;
    function prim() {
      const x = t[p++];
      if (!x) err(`unexpected end of expression "${s}"`);
      if (x.k === 'n') return x.v;
      if (x.k === 's') return x.v === '$' ? pc : lookup(x.v);
      if (x.v === '(') { const v = or(); if (!isOp(')')) err(`missing ) in "${s}"`); p++; return v; }
      if (x.v === '-') return -prim();
      if (x.v === '+') return prim();
      if (x.v === '~') return ~prim();
      return err(`unexpected "${x.v}" in "${s}"`);
    }
    const bin = (next, ops) => () => {
      let v = next();
      while (peek() && peek().k === 'o' && ops[peek().v]) { const f = ops[peek().v]; p++; v = f(v, next()); }
      return v;
    };
    const mul = bin(prim, { '*': (a, b) => a * b, '/': (a, b) => { if (b === 0) err('division by zero'); return Math.trunc(a / b); }, '%': (a, b) => a % b });
    const add = bin(mul, { '+': (a, b) => a + b, '-': (a, b) => a - b });
    const shf = bin(add, { '<<': (a, b) => a << b, '>>': (a, b) => a >> b });
    const and = bin(shf, { '&': (a, b) => a & b });
    const xor = bin(and, { '^': (a, b) => a ^ b });
    const or = bin(xor, { '|': (a, b) => a | b });
    const v = or();
    if (p < t.length) err(`junk after expression "${s}"`);
    return v;
  }

  // ---- output ----
  const emit = (...bytes) => {
    for (const b of bytes) {
      if (pass === 3) {
        if (pc < 0 || pc > 0xffff) err('address out of range');
        out[pc] = b & 255;
        if (pc < minAddr) minAddr = pc;
        if (pc > maxAddr) maxAddr = pc;
      }
      pc++;
    }
  };
  const need = (v, lo, hi, what) => { if (v < lo || v > hi) { if (pass === 3) err(`${what} out of range: ${v}`); return 0; } return v; };
  const imm8 = (e) => need(evalExpr(e), -128, 255, '8-bit value') & 255;
  const imm16 = (e) => need(evalExpr(e), -32768, 65535, '16-bit value') & 65535;

  // ---- operand classification ----
  function splitOps(s) {
    const ops = [];
    let depth = 0, cur = '', q = null;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { cur += c; if (c === q && s[i - 1] !== '\\') q = null; continue; }
      if (c === '"' || (c === "'" && s[i + 2] === "'")) { q = c; cur += c; continue; }
      if (c === '(') depth++;
      if (c === ')') depth--;
      if (c === ',' && depth === 0) { ops.push(cur.trim()); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim() !== '' || ops.length) ops.push(cur.trim());
    return ops;
  }
  function classify(s) {
    const u = s.toUpperCase().replace(/\s+/g, '');
    if (u in R8) return { t: 'r8', r: R8[u] };
    if (u in IDXH) return { t: 'ixh', pre: IDXH[u][0], r: IDXH[u][1] };
    if (u === 'I' || u === 'R') return { t: 'ir', r: u };
    if (u === 'AF' || u === "AF'" ) return { t: 'rp', n: u };
    if (u in RP) return { t: 'rp', n: u };
    if (u === 'IX' || u === 'IY') return { t: 'xy', n: u };
    if (u.startsWith('(') && closesAtEnd(s.trim())) {
      const inner = u.slice(1, -1);
      if (inner === 'HL') return { t: 'ind', n: 'HL' };
      if (inner === 'BC' || inner === 'DE' || inner === 'SP' || inner === 'C') return { t: 'ind', n: inner };
      const m = /^(IX|IY)([+-].*)?$/.exec(inner);
      if (m) return { t: 'idx', n: m[1], d: m[2] ? m[2] : '+0' };
      return { t: 'mem', e: s.trim().slice(1, -1) };
    }
    return { t: 'imm', e: s.trim() };
  }
  function closesAtEnd(s) {
    let d = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '(') d++;
      if (s[i] === ')') { d--; if (d === 0 && i < s.length - 1) return false; }
    }
    return d === 0;
  }
  const disp = (o) => need(evalExpr(o.d), -128, 127, 'index offset') & 255;
  const pre = (o) => (o.n === 'IX' ? 0xdd : 0xfd);
  // register in an 8-bit slot (r8, (HL), (IX+d)); returns {pre, code, d}
  function slot(o) {
    if (o.t === 'r8') return { code: o.r };
    if (o.t === 'ind' && o.n === 'HL') return { code: 6 };
    if (o.t === 'idx') return { pre: pre(o), code: 6, d: disp(o) };
    if (o.t === 'ixh') return { pre: o.pre, code: o.r };
    return null;
  }
  const bytesOf = (s, op) => [...(s.pre !== undefined ? [s.pre] : []), op, ...(s.d !== undefined ? [s.d] : [])];

  function relTarget(e) {
    const tgt = evalExpr(e);
    const d = tgt - (pc + 2);
    if (pass === 3 && (d < -128 || d > 127)) err(`relative jump out of range (${d})`);
    return d & 255;
  }

  function encode(mn, ops) {
    const o = ops.map((x) => classify(x));
    const n = ops.length;
    if (SIMPLE[mn] && n === 0) return emit(...SIMPLE[mn]);
    switch (mn) {
      case 'LD': return encLD(o, ops);
      case 'ADD': case 'ADC': case 'SBC': case 'SUB': case 'AND': case 'XOR': case 'OR': case 'CP': return encALU(mn, o, ops);
      case 'INC': case 'DEC': return encIncDec(mn, o);
      case 'JP': return encJP(o, ops);
      case 'JR': return encJR(o, ops);
      case 'DJNZ': return emit(0x10, relTarget(ops[0]));
      case 'CALL': return encCall(o, ops);
      case 'RET':
        if (n === 0) return emit(0xc9);
        return emit(0xc0 | (ccOf(ops[0]) << 3));
      case 'RST': { const v = evalExpr(ops[0]); if (v & ~0x38) err('bad RST vector'); return emit(0xc7 | v); }
      case 'PUSH': case 'POP': {
        const base = mn === 'PUSH' ? 0xc5 : 0xc1;
        if (o[0].t === 'rp' && o[0].n in RP2) return emit(base | (RP2[o[0].n] << 4));
        if (o[0].t === 'xy') return emit(pre(o[0]), base | 0x20);
        return err(`bad operand for ${mn}`);
      }
      case 'EX': return encEX(o, ops);
      case 'IM': { const v = evalExpr(ops[0]); return emit(0xed, [0x46, 0x56, 0x5e][need(v, 0, 2, 'IM mode')]); }
      case 'IN': return encIN(o, ops);
      case 'OUT': return encOUT(o, ops);
      case 'RLC': case 'RRC': case 'RL': case 'RR': case 'SLA': case 'SRA': case 'SLL': case 'SLI': case 'SRL': return encCB(ROT[mn] << 3, o, 0);
      case 'BIT': case 'RES': case 'SET': {
        const b = need(evalExpr(ops[0]), 0, 7, 'bit number');
        const base = { BIT: 0x40, RES: 0x80, SET: 0xc0 }[mn] | (b << 3);
        return encCB(base, o.slice(1), 1);
      }
      default: return err(`unknown instruction ${mn}`);
    }
  }
  const ccOf = (s) => { const u = s.toUpperCase(); if (!(u in CC)) err(`bad condition "${s}"`); return CC[u]; };
  const isCC = (s) => s.toUpperCase() in CC;

  function encCB(base, o, skip) {
    // o: [target] or [target, copyreg] (undocumented)
    const t = slot(o[0]);
    if (!t) err('bad operand for CB instruction');
    if (o[1]) {
      if (!t.pre || o[1].t !== 'r8') err('bad operand for CB instruction');
      return emit(t.pre, 0xcb, t.d, base | o[1].r);
    }
    if (t.pre !== undefined && t.d !== undefined) return emit(t.pre, 0xcb, t.d, base | t.code);
    if (t.pre !== undefined) err('IXH/IXL not allowed here');
    return emit(0xcb, base | t.code);
    void skip;
  }

  function encEX(o, ops) {
    const [a, b] = o;
    const u = ops.map((s) => s.toUpperCase().replace(/\s+/g, ''));
    if (u[0] === 'DE' && u[1] === 'HL') return emit(0xeb);
    if (u[0] === 'AF' && u[1] === "AF'") return emit(0x08);
    if (a.t === 'ind' && a.n === 'SP') {
      if (b.t === 'rp' && b.n === 'HL') return emit(0xe3);
      if (b.t === 'xy') return emit(pre(b), 0xe3);
    }
    return err('bad operands for EX');
  }
  function encIN(o, ops) {
    if (o.length === 2 && o[0].t === 'r8' && o[0].r === 7 && o[1].t === 'mem') return emit(0xdb, imm8(o[1].e));
    if (o.length === 2 && o[1].t === 'ind' && o[1].n === 'C') {
      if (o[0].t === 'r8') return emit(0xed, 0x40 | (o[0].r << 3));
      if (ops[0].toUpperCase() === 'F') return emit(0xed, 0x70);
    }
    if (o.length === 1 && o[0].t === 'ind' && o[0].n === 'C') return emit(0xed, 0x70);
    return err('bad operands for IN');
  }
  function encOUT(o, ops) {
    if (o[0].t === 'mem' && o[1].t === 'r8' && o[1].r === 7) return emit(0xd3, imm8(o[0].e));
    if (o[0].t === 'ind' && o[0].n === 'C') {
      if (o[1].t === 'r8') return emit(0xed, 0x41 | (o[1].r << 3));
      if (o[1].t === 'imm' && evalExpr(ops[1]) === 0) return emit(0xed, 0x71);
    }
    return err('bad operands for OUT');
  }
  function encJP(o, ops) {
    if (o.length === 1) {
      const a = o[0];
      if (a.t === 'ind' && a.n === 'HL') return emit(0xe9);
      if (a.t === 'idx' && /^[+]0$/.test(a.d)) return emit(pre(a), 0xe9);
      if (a.t === 'mem' && /^(IX|IY)$/i.test(a.e)) return emit(/^IX$/i.test(a.e) ? 0xdd : 0xfd, 0xe9);
      return emit(0xc3, ...le(imm16(ops[0])));
    }
    return emit(0xc2 | (ccOf(ops[0]) << 3), ...le(imm16(ops[1])));
  }
  function encCall(o, ops) {
    if (o.length === 1) return emit(0xcd, ...le(imm16(ops[0])));
    return emit(0xc4 | (ccOf(ops[0]) << 3), ...le(imm16(ops[1])));
  }
  function encJR(o, ops) {
    if (o.length === 1) return emit(0x18, relTarget(ops[0]));
    const c = ccOf(ops[0]);
    if (c > 3) err('JR only takes NZ, Z, NC, C');
    return emit(0x20 | (c << 3), relTarget(ops[1]));
  }
  const le = (v) => [v & 255, (v >> 8) & 255];

  function encIncDec(mn, o) {
    const a = o[0];
    const dec = mn === 'DEC' ? 1 : 0;
    if (a.t === 'rp' && a.n in RP) return emit(0x03 | (RP[a.n] << 4) | (dec << 3));
    if (a.t === 'xy') return emit(pre(a), 0x23 | (dec << 3));
    const s = slot(a);
    if (!s) return err(`bad operand for ${mn}`);
    return emit(...bytesOf(s, 0x04 | (s.code << 3) | dec));
  }

  function encALU(mn, o, ops) {
    const idx = ALU[mn];
    // 16-bit forms
    if (o.length === 2 && (o[0].t === 'rp' && o[0].n === 'HL' || o[0].t === 'xy')) {
      const dst = o[0];
      let src;
      if (o[1].t === 'rp' && o[1].n in RP) src = RP[o[1].n];
      else if (o[1].t === 'xy' && dst.t === 'xy' && o[1].n === dst.n) src = 2;
      else return err(`bad operands for ${mn}`);
      if (mn === 'ADD') return emit(...(dst.t === 'xy' ? [pre(dst)] : []), 0x09 | (src << 4));
      if (mn === 'ADC') return emit(0xed, 0x4a | (src << 4));
      if (mn === 'SBC') return emit(0xed, 0x42 | (src << 4));
      return err(`bad operands for ${mn}`);
    }
    let src = o[o.length - 1];
    if (o.length === 2 && !(o[0].t === 'r8' && o[0].r === 7)) return err(`${mn}: destination must be A or HL/IX/IY`);
    if (o.length > 2 || o.length < 1) return err(`bad operand count for ${mn}`);
    const s = slot(src);
    if (s) return emit(...bytesOf(s, 0x80 | (idx << 3) | s.code));
    if (src.t === 'imm') return emit(0xc6 | (idx << 3), imm8(ops[ops.length - 1]));
    return err(`bad operand for ${mn}`);
  }

  function encLD(o, ops) {
    if (o.length !== 2) err('LD needs two operands');
    const [d, s] = o;
    const ds = slot(d), ss = slot(s);
    // 8-bit register/memory moves
    if (ds && ss) {
      if (ds.code === 6 && ss.code === 6 && d.t !== 'r8' && s.t !== 'r8') err('LD (HL),(HL) is HALT');
      if (d.t === 'ixh' || s.t === 'ixh') {
        if ((d.t === 'ixh' && (s.t === 'r8' && s.r < 4 || s.t === 'r8' && s.r === 7 || s.t === 'ixh' && s.pre === d.pre)) ||
            (s.t === 'ixh' && d.t === 'r8' && d.r !== 4 && d.r !== 5))
          return emit(d.t === 'ixh' ? d.pre : s.pre, 0x40 | (ds.code << 3) | ss.code);
        return err('bad LD with IXH/IXL');
      }
      if (ds.pre && ss.pre) return err('bad LD operands');
      if ((ds.pre || ss.pre) && ((d.t === 'r8' && (d.r === 4 || d.r === 5)) && s.t === 'idx' || (s.t === 'r8' && (s.r === 4 || s.r === 5)) && d.t === 'idx')) {
        // LD H,(IX+d) uses the plain H register
      }
      const p = ds.pre ?? ss.pre;
      const dd = ds.d ?? ss.d;
      return emit(...(p !== undefined ? [p] : []), 0x40 | (ds.code << 3) | ss.code, ...(dd !== undefined ? [dd] : []));
    }
    if (ds && s.t === 'imm') {
      const v = imm8(ops[1]);
      return emit(...bytesOf(ds, 0x06 | (ds.code << 3)), v);
    }
    // A <-> (BC)/(DE)/(nn)/I/R
    if (d.t === 'r8' && d.r === 7) {
      if (s.t === 'ind' && s.n === 'BC') return emit(0x0a);
      if (s.t === 'ind' && s.n === 'DE') return emit(0x1a);
      if (s.t === 'mem') return emit(0x3a, ...le(imm16(s.e)));
      if (s.t === 'ir') return emit(0xed, s.r === 'I' ? 0x57 : 0x5f);
    }
    if (s.t === 'r8' && s.r === 7) {
      if (d.t === 'ind' && d.n === 'BC') return emit(0x02);
      if (d.t === 'ind' && d.n === 'DE') return emit(0x12);
      if (d.t === 'mem') return emit(0x32, ...le(imm16(d.e)));
    }
    if (d.t === 'ir' && s.t === 'r8' && s.r === 7) return emit(0xed, d.r === 'I' ? 0x47 : 0x4f);
    // 16-bit
    if (d.t === 'rp' && d.n === 'SP') {
      if (s.t === 'rp' && s.n === 'HL') return emit(0xf9);
      if (s.t === 'xy') return emit(pre(s), 0xf9);
    }
    if (d.t === 'rp' && d.n in RP) {
      if (s.t === 'imm') return emit(0x01 | (RP[d.n] << 4), ...le(imm16(ops[1])));
      if (s.t === 'mem') return d.n === 'HL' ? emit(0x2a, ...le(imm16(s.e))) : emit(0xed, 0x4b | (RP[d.n] << 4), ...le(imm16(s.e)));
    }
    if (d.t === 'xy') {
      if (s.t === 'imm') return emit(pre(d), 0x21, ...le(imm16(ops[1])));
      if (s.t === 'mem') return emit(pre(d), 0x2a, ...le(imm16(s.e)));
    }
    if (d.t === 'mem') {
      if (s.t === 'rp' && s.n === 'HL') return emit(0x22, ...le(imm16(d.e)));
      if (s.t === 'rp' && s.n in RP) return emit(0xed, 0x43 | (RP[s.n] << 4), ...le(imm16(d.e)));
      if (s.t === 'xy') return emit(pre(s), 0x22, ...le(imm16(d.e)));
    }
    return err(`bad operands for LD`);
  }

  // ---- directives and lines ----
  function stringBytes(s) {
    const q = s[0];
    let r = [];
    for (let i = 1; i < s.length - 1; i++) {
      let c = s[i];
      if (c === '\\' && i + 1 < s.length - 1) {
        i++;
        c = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" }[s[i]] ?? s[i];
      }
      r.push(c.charCodeAt(0));
    }
    void q;
    return r;
  }
  function stripComment(line) {
    let q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '"') q = c;
      else if (c === "'" && /^'(\\?.)'/.test(line.slice(i))) { i += /^'(\\?.)'/.exec(line.slice(i))[0].length - 1; }
      else if (c === ';') return line.slice(0, i);
    }
    return line;
  }

  function doLine(raw, dir) {
    let line = stripComment(raw).replace(/\s+$/, '');
    if (line.trim() === '') return;
    let m;
    // label at column 0
    if (/^[A-Za-z_.]/.test(line)) {
      m = /^([A-Za-z_.][A-Za-z0-9_.]*)(:?)\s*(.*)$/.exec(line);
      let name = m[1], rest = m[3];
      const em = /^(EQU|=)\s*(.*)$/i.exec(rest) || (rest.toUpperCase().startsWith('EQU ') ? null : null);
      if (em) {
        const key = name.startsWith('.') ? lastGlobal + name : name;
        undefinedRef = null;
        const v = evalExpr(em[2]);
        if (pass === 3 && undefinedRef) err(`undefined symbol ${undefinedRef}`);
        sym.set(key, v);
        return;
      }
      let key = name;
      if (name.startsWith('.')) key = lastGlobal + name;
      else lastGlobal = name;
      if (pass === 1 && sym.has(key) && sym.get(key) !== pc && !/^__/.test(key)) {
        if (labelDefined.has(key)) err(`duplicate label ${name}`);
      }
      labelDefined.add(key);
      sym.set(key, pc);
      line = rest;
      if (line.trim() === '') return;
    }
    line = line.trim();
    m = /^([A-Za-z.]+)\s*(.*)$/.exec(line);
    if (!m) err(`cannot parse "${line}"`);
    const mn = m[1].toUpperCase().replace(/^\./, '');
    const arg = m[2];
    undefinedRef = null;
    switch (mn) {
      case 'ORG': pc = evalExpr(arg); if (org === null) org = pc; return;
      case 'END': return;
      case 'ALIGN': { const a = evalExpr(arg); while (pc % a) emit(0); return; }
      case 'INCLUDE': {
        const f = /^"(.*)"$/.exec(arg.trim());
        if (!f) err('INCLUDE needs "file"');
        return runFile(path.resolve(dir, f[1]));
      }
      case 'DB': case 'DEFB': case 'BYTE': case 'DM': case 'DEFM':
        for (const e of splitOps(arg)) {
          if (e[0] === '"') emit(...stringBytes(e));
          else emit(imm8(e));
        }
        break;
      case 'DW': case 'DEFW': case 'WORD':
        for (const e of splitOps(arg)) emit(...le(imm16(e)));
        break;
      case 'DS': case 'DEFS': case 'BLOCK': {
        const a = splitOps(arg);
        const cnt = evalExpr(a[0]);
        if (cnt < 0) err('negative DS');
        const fill = a[1] ? imm8(a[1]) : 0;
        for (let i = 0; i < cnt; i++) emit(fill);
        break;
      }
      default:
        encode(mn, splitOps(arg));
    }
    if (pass === 3 && undefinedRef) err(`undefined symbol ${undefinedRef}`);
  }

  const labelDefined = new Set();
  function runFile(f) {
    const saveFile = file, saveLine = lineNo;
    let text;
    try { text = readFile(f); } catch (e) { file = saveFile; lineNo = saveLine; err(`cannot read ${f}`); }
    file = path.basename(f);
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) { lineNo = i + 1; doLine(lines[i], path.dirname(f)); }
    file = saveFile; lineNo = saveLine;
  }

  for (pass = 1; pass <= 3; pass++) {
    out = new Uint8Array(65536);
    org = null; pc = 0; lastGlobal = ''; minAddr = 0x10000; maxAddr = -1;
    labelDefined.clear();
    runFile(path.resolve(mainFile));
  }
  if (maxAddr < 0) return { bin: new Uint8Array(0), org: 0, symbols: sym };
  return { bin: out.slice(minAddr, maxAddr + 1), org: minAddr, symbols: sym };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  const a = process.argv.slice(2);
  const main = a[0];
  const oi = a.indexOf('-o');
  const si = a.indexOf('--sym');
  if (!main || oi < 0) { console.error('usage: node z80asm.mjs <main.asm> -o <out.bin> [--sym out.sym]'); process.exit(2); }
  try {
    const r = assemble(main);
    fs.writeFileSync(a[oi + 1], r.bin);
    if (si >= 0) {
      const lines = [...r.symbols.entries()].map(([k, v]) => `${k} = $${(v & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`);
      fs.writeFileSync(a[si + 1], lines.join('\n') + '\n');
    }
    console.log(`${main}: org $${r.org.toString(16)}, ${r.bin.length} bytes`);
  } catch (e) {
    if (e instanceof AsmError) { console.error(e.message); process.exit(1); }
    throw e;
  }
}
