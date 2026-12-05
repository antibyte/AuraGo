// WasBas runtime core (Part 0 §5, §6.6). Classic script that attaches to
// globalThis.WasBasRuntime: the error classes, number formatting and parsing (identical
// to Go internal/wasbas/numfmt), the host factory and the 18 core imports of module "wb".
// DOM-free: no timers, no network, no randomness. console.js adds the screen.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const ABI_VERSION = 1;
  const SCRATCH_BASE = 16;
  const PAGE_BYTES = 65536;
  const DEFAULT_FUEL = 1000000;
  const CHUNK = 8192;
  const REPLACEMENT = String.fromCharCode(0xfffd);

  // Runtime error texts, identical to Go diag.RuntimeMessage.
  const RUNTIME_MESSAGES = new Map([
    [3, 'Return without GoSub'],
    [4, 'Out of DATA'],
    [5, 'Illegal function call'],
    [6, 'Overflow'],
    [7, 'Out of memory'],
    [9, 'Subscript out of range'],
    [11, 'Division by zero'],
    [13, 'Type mismatch'],
    [28, 'Out of stack space'],
    [52, 'Bad file name or number'],
    [53, 'File not found'],
    [62, 'Input past end of file'],
    [91, 'Object variable not set'],
  ]);

  function runtimeMessage(number) {
    const text = RUNTIME_MESSAGES.get(number);
    return text === undefined ? 'Runtime error ' + number : text;
  }

  class WasBasRuntimeError extends Error {
    constructor(number, stmt) {
      super('runtime error ' + number + ' (' + runtimeMessage(number) + ')');
      this.name = 'WasBasRuntimeError';
      this.number = number;
      this.stmt = stmt;
    }
  }

  class WasBasExit extends Error {
    constructor(code) {
      super('exit code ' + code);
      this.name = 'WasBasExit';
      this.code = code;
    }
  }

  class WasBasStop extends Error {
    constructor() {
      super('stopped');
      this.name = 'WasBasStop';
    }
  }

  class WasBasInputExhausted extends Error {
    constructor() {
      super('input exhausted');
      this.name = 'WasBasInputExhausted';
    }
  }

  // sciParts turns an unsigned decimal text ("1.25e-7", "0.00012", "120", "1.0e+21") into
  // its significant digits (no leading or trailing zeros) and the exponent of the first digit.
  function sciParts(text) {
    let mantissa = text;
    let exp = 0;
    const k = text.indexOf('e');
    if (k >= 0) {
      mantissa = text.slice(0, k);
      exp = Number(text.slice(k + 1));
    }
    const dot = mantissa.indexOf('.');
    const intPart = dot >= 0 ? mantissa.slice(0, dot) : mantissa;
    const all = dot >= 0 ? intPart + mantissa.slice(dot + 1) : mantissa;
    let first = 0;
    while (first < all.length - 1 && all.charCodeAt(first) === 48) first++;
    let end = all.length;
    while (end > first + 1 && all.charCodeAt(end - 1) === 48) end--;
    return { digits: all.slice(first, end), exp: exp + intPart.length - 1 - first };
  }

  // presentDigits is §6.6 step 4: fixed form for -5 <= exp <= maxFixed, else d.dddE±x.
  function presentDigits(digits, exp, maxFixed) {
    const n = digits.length;
    if (exp >= -5 && exp <= maxFixed) {
      if (exp >= n - 1) return digits + '0'.repeat(exp - n + 1);
      if (exp >= 0) return digits.slice(0, exp + 1) + '.' + digits.slice(exp + 1);
      return '0.' + '0'.repeat(-exp - 1) + digits;
    }
    return digits.charAt(0) + (n > 1 ? '.' + digits.slice(1) : '') + 'E' + (exp < 0 ? '-' : '+') + Math.abs(exp);
  }

  function specialText(x) {
    if (x !== x) return 'NaN';
    if (x === Infinity) return 'Inf';
    if (x === -Infinity) return '-Inf';
    if (x === 0) return '0';
    return null;
  }

  // formatDouble is the Str text of a Double: shortest round-trip digits (§6.6).
  function formatDouble(value) {
    const x = Number(value);
    const special = specialText(x);
    if (special !== null) return special;
    const parts = sciParts(Math.abs(x).toExponential());
    return (x < 0 ? '-' : '') + presentDigits(parts.digits, parts.exp, 15);
  }

  // formatSingle is the Str text of a Single: the first toPrecision(p), p = 1..9, that
  // converts back to the same float32 (§6.6).
  function formatSingle(value) {
    const x = Math.fround(Number(value));
    const special = specialText(x);
    if (special !== null) return special;
    const a = Math.abs(x);
    let text = a.toPrecision(9);
    for (let p = 1; p <= 9; p++) {
      const candidate = a.toPrecision(p);
      if (Math.fround(Number(candidate)) === a) {
        text = candidate;
        break;
      }
    }
    const parts = sciParts(text);
    return (x < 0 ? '-' : '') + presentDigits(parts.digits, parts.exp, 7);
  }

  function isDigit(c) {
    return c >= 48 && c <= 57;
  }

  function digitValue(c) {
    if (isDigit(c)) return c - 48;
    const lower = c | 32;
    return lower >= 97 && lower <= 102 ? lower - 87 : -1;
  }

  // parseVal is Val and the numeric Input field parser (§6.6).
  function parseVal(value) {
    const s = String(value);
    const n = s.length;
    let i = 0;
    while (i < n && (s.charCodeAt(i) === 32 || s.charCodeAt(i) === 9)) i++;
    if (i + 1 < n && s.charCodeAt(i) === 38) {
      const letter = s.charCodeAt(i + 1) | 32;
      const base = letter === 104 ? 16 : letter === 111 ? 8 : letter === 98 ? 2 : 0;
      if (base !== 0) {
        let v = 0;
        for (i += 2; i < n; i++) {
          const d = digitValue(s.charCodeAt(i));
          if (d < 0 || d >= base) break;
          v = v * base + d;
        }
        return v;
      }
    }
    let sign = '';
    if (i < n && (s.charCodeAt(i) === 43 || s.charCodeAt(i) === 45)) {
      if (s.charCodeAt(i) === 45) sign = '-';
      i++;
    }
    let start = i;
    while (i < n && isDigit(s.charCodeAt(i))) i++;
    const intDigits = s.slice(start, i);
    let fracDigits = '';
    if (i < n && s.charCodeAt(i) === 46) {
      i++;
      start = i;
      while (i < n && isDigit(s.charCodeAt(i))) i++;
      fracDigits = s.slice(start, i);
    }
    if (intDigits === '' && fracDigits === '') return 0;
    let expSign = '';
    let expDigits = '';
    if (i < n) {
      const letter = s.charCodeAt(i) | 32;
      if (letter === 101 || letter === 100) {
        let j = i + 1;
        let candidateSign = '';
        if (j < n && (s.charCodeAt(j) === 43 || s.charCodeAt(j) === 45)) {
          if (s.charCodeAt(j) === 45) candidateSign = '-';
          j++;
        }
        const digitsStart = j;
        while (j < n && isDigit(s.charCodeAt(j))) j++;
        if (j > digitsStart) {
          expSign = candidateSign;
          expDigits = s.slice(digitsStart, j);
        }
      }
    }
    expDigits = expDigits.replace(/^0+/, '');
    if (expDigits === '') expDigits = '0';
    if (expDigits.length > 6) expDigits = '999999';
    return Number(sign + (intDigits || '0') + '.' + (fracDigits || '0') + 'e' + expSign + expDigits);
  }

  // wellFormed replaces lone surrogates with U+FFFD (the UTF-8 conversion of §6.5).
  function wellFormed(value) {
    const s = String(value);
    if (typeof s.toWellFormed === 'function') return s.toWellFormed();
    let out = '';
    let from = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff) {
        const d = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
        if (d >= 0xdc00 && d <= 0xdfff) {
          i++;
          continue;
        }
      } else if (c < 0xdc00 || c > 0xdfff) {
        continue;
      }
      out += s.slice(from, i) + REPLACEMENT;
      from = i + 1;
    }
    return from === 0 ? s : out + s.slice(from);
  }

  // goPow is Math.pow with the special cases of Go math.Pow where the two differ.
  function goPow(x, y) {
    if (x === 1) return 1;
    if (x === -1 && (y === Infinity || y === -Infinity)) return 1;
    return Math.pow(x, y);
  }

  // createHost returns the host state with its import object host.wb. Options: stdin
  // (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function
  // returning true when wb.slice must suspend instead of refilling fuel at once).
  function createHost(options) {
    const opts = options || {};
    const host = {
      wb: {},
      exports: null,
      memory: null,
      fuel: opts.fuel > 0 ? opts.fuel : DEFAULT_FUEL,
      clockMs: 0,
      stdin: Array.isArray(opts.stdin) ? opts.stdin.slice() : [],
      stdinPos: 0,
      keys: typeof opts.keys === 'string' ? opts.keys : '',
      keyPos: 0,
      pending: null,
      result: { i32: 0, f64: 0, str: '' },
      slices: 0,
      stopRequested: false,
      sliceSuspends: typeof opts.sliceSuspends === 'function' ? opts.sliceSuspends : function () { return false; },
      console: null,
    };

    host.bind = function (exports) {
      host.exports = exports;
      host.memory = exports.memory;
    };

    // ensureMemory grows memory by whole pages until it holds bytes; failure is error 7.
    host.ensureMemory = function (bytes) {
      const memory = host.memory;
      if (!memory) throw new Error('wasbas: no memory bound');
      const have = memory.buffer.byteLength;
      if (bytes <= have) return;
      try {
        memory.grow(Math.ceil((bytes - have) / PAGE_BYTES));
      } catch (err) {
        throw new WasBasRuntimeError(7, -1);
      }
    };

    host.readStr = function (ptr, len) {
      if (len <= 0) return '';
      const units = new Uint16Array(host.memory.buffer, ptr, len);
      let text = '';
      for (let i = 0; i < len; i += CHUNK) {
        text += String.fromCharCode.apply(null, units.subarray(i, Math.min(len, i + CHUNK)));
      }
      return text;
    };

    // writeStr writes UTF-16LE code units at SCRATCH_BASE and returns the length.
    host.writeStr = function (value) {
      const text = String(value);
      host.ensureMemory(SCRATCH_BASE + 2 * text.length);
      const units = new Uint16Array(host.memory.buffer, SCRATCH_BASE, text.length);
      for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
      return text.length;
    };

    host.refillFuel = function () {
      if (host.exports && typeof host.exports.wb_set_fuel === 'function') host.exports.wb_set_fuel(host.fuel);
    };

    // requestStop makes the next fuel check call wb.slice, which then throws WasBasStop.
    host.requestStop = function () {
      host.stopRequested = true;
      if (host.exports && typeof host.exports.wb_stop === 'function') host.exports.wb_stop();
    };

    // perform carries out the pending request before the scheduler calls wb_resume.
    host.perform = function () {
      const request = host.pending;
      host.pending = null;
      if (!request) return;
      if (request.kind === 'sleep') {
        host.clockMs += Math.max(request.ms, 0);
        return;
      }
      if (request.kind === 'input') {
        if (host.stdinPos >= host.stdin.length) throw new WasBasInputExhausted();
        const line = String(host.stdin[host.stdinPos++]);
        if (host.console) host.console.print(line + '\n');
        host.result.str = line;
      }
      // 'slice' needs nothing here: the scheduler sets fuel before wb_resume.
    };

    for (const name of Object.keys(R.modules)) R.modules[name](host);
    return host;
  }

  function installCore(host) {
    const wb = host.wb;
    wb.sleep = function (ms) {
      host.pending = { kind: 'sleep', ms: ms | 0 };
      return 1;
    };
    wb.timer = function () {
      return host.clockMs / 1000;
    };
    wb.slice = function () {
      host.slices++;
      if (host.stopRequested) throw new WasBasStop();
      if (host.sliceSuspends()) {
        host.pending = { kind: 'slice' };
        return 1;
      }
      host.refillFuel();
      return 0;
    };
    wb.rt_error = function (number, stmt) {
      throw new WasBasRuntimeError(number | 0, stmt | 0);
    };
    wb.end = function (code) {
      throw new WasBasExit(code | 0);
    };
    wb.math_sin = function (x) { return Math.sin(x); };
    wb.math_cos = function (x) { return Math.cos(x); };
    wb.math_tan = function (x) { return Math.tan(x); };
    wb.math_atan = function (x) { return Math.atan(x); };
    wb.math_exp = function (x) { return Math.exp(x); };
    wb.math_log = function (x) { return Math.log(x); };
    wb.math_pow = goPow;
    wb.fmt_f64 = function (x) {
      return host.writeStr(formatDouble(x));
    };
    wb.fmt_f32 = function (x) {
      return host.writeStr(formatSingle(x));
    };
    wb.parse_f64 = function (ptr, len) {
      return parseVal(host.readStr(ptr, len));
    };
    wb.res_i32 = function () {
      return host.result.i32 | 0;
    };
    wb.res_f64 = function () {
      return host.result.f64;
    };
    wb.res_str = function () {
      return host.writeStr(host.result.str);
    };
  }

  R.ABI_VERSION = ABI_VERSION;
  R.SCRATCH_BASE = SCRATCH_BASE;
  R.PAGE_BYTES = PAGE_BYTES;
  R.DEFAULT_FUEL = DEFAULT_FUEL;
  R.WasBasRuntimeError = WasBasRuntimeError;
  R.WasBasExit = WasBasExit;
  R.WasBasStop = WasBasStop;
  R.WasBasInputExhausted = WasBasInputExhausted;
  R.runtimeMessage = runtimeMessage;
  R.formatDouble = formatDouble;
  R.formatSingle = formatSingle;
  R.parseVal = parseVal;
  R.wellFormed = wellFormed;
  R.mathPow = goPow;
  R.createHost = createHost;
  R.modules.core = installCore;
})();
