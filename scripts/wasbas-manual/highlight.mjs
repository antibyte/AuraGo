// HTML escaping and BASIC syntax highlighting for the WasBas Handbook build
// (Part 0 section 7.3): span.hl-kw, hl-type, hl-fn, hl-str, hl-num, hl-com and
// hl-op. Keywords, types and builtins come from the reference document.

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Escapes text for element content and double-quoted attribute values. */
export function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]);
}

const BACKSLASH = String.fromCodePoint(0x5c);
const TWO_CHAR_OPS = new Set(['<>', '<=', '>=', '+=', '-=', '*=', '/=', `${BACKSLASH}=`, '^=', '&=', ':=']);
const ONE_CHAR_OPS = new Set(['+', '-', '*', '/', BACKSLASH, '^', '&', '=', '<', '>']);
const NUMBER_RE = /^(?:&[Hh][0-9A-Fa-f_]+|&[Oo][0-7_]+|&[Bb][01_]+|(?:[0-9][0-9_]*(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)[%&!#]?/;
const IDENT_START = /[A-Za-z_]/;
const IDENT_PART = /[A-Za-z0-9_]/;
const SPACE = /\s/;

function span(cls, text) {
  return `<span class="${cls}">${escapeHtml(text)}</span>`;
}

function lineEnd(code, from) {
  const end = code.indexOf('\n', from);
  return end < 0 ? code.length : end;
}

function numberAt(code, i) {
  const c = code[i];
  if (!(c >= '0' && c <= '9') && c !== '&' && c !== '.') return '';
  const m = NUMBER_RE.exec(code.slice(i, i + 80));
  return m ? m[0] : '';
}

// stringEnd returns the index after the closing quote ("" is an escaped
// quote); an unterminated string ends at the line end.
function stringEnd(code, i) {
  let j = i + 1;
  while (j < code.length) {
    if (code[j] === '"') {
      if (code[j + 1] === '"') {
        j += 2;
        continue;
      }
      return j + 1;
    }
    if (code[j] === '\n') return j;
    j += 1;
  }
  return j;
}

/**
 * createHighlighter returns highlight(code) -> HTML for one BASIC listing.
 * Order of classes for a word: type, keyword, builtin. A word right after a
 * dot (a member) stays plain unless it is a keyword.
 */
export function createHighlighter({ keywords = [], types = [], builtins = [] } = {}) {
  const kw = new Set(keywords.map((w) => w.toLowerCase()));
  const ty = new Set(types.map((w) => w.toLowerCase()));
  const fn = new Set();
  for (const b of builtins) {
    fn.add(b.name.toLowerCase());
    for (const alias of b.aliases || []) fn.add(alias.toLowerCase());
  }
  const classify = (lower, afterDot) => {
    if (afterDot) return kw.has(lower) ? 'hl-kw' : '';
    if (ty.has(lower)) return 'hl-type';
    if (kw.has(lower)) return 'hl-kw';
    if (fn.has(lower)) return 'hl-fn';
    return '';
  };
  return function highlight(code) {
    let out = '';
    let plain = '';
    let afterDot = false;
    const emit = (cls, text) => {
      if (plain) {
        out += escapeHtml(plain);
        plain = '';
      }
      out += span(cls, text);
    };
    let i = 0;
    while (i < code.length) {
      const c = code[i];
      if (c === '/' && code[i + 1] === "'") {
        const close = code.indexOf("'/", i + 2);
        const end = close < 0 ? code.length : close + 2;
        emit('hl-com', code.slice(i, end));
        i = end;
        afterDot = false;
        continue;
      }
      if (c === "'") {
        const end = lineEnd(code, i);
        emit('hl-com', code.slice(i, end));
        i = end;
        afterDot = false;
        continue;
      }
      if (c === '"') {
        const end = stringEnd(code, i);
        emit('hl-str', code.slice(i, end));
        i = end;
        afterDot = false;
        continue;
      }
      const num = numberAt(code, i);
      if (num) {
        emit('hl-num', num);
        i += num.length;
        afterDot = false;
        continue;
      }
      if (IDENT_START.test(c)) {
        let j = i + 1;
        while (j < code.length && IDENT_PART.test(code[j])) j += 1;
        if (j < code.length && '$%!#'.includes(code[j])) j += 1;
        const word = code.slice(i, j);
        const lower = word.toLowerCase();
        if (lower === 'rem' && !afterDot && (j >= code.length || SPACE.test(code[j]))) {
          const end = lineEnd(code, i);
          emit('hl-com', code.slice(i, end));
          i = end;
          continue;
        }
        const cls = classify(lower, afterDot);
        if (cls) emit(cls, word);
        else plain += word;
        i = j;
        afterDot = false;
        continue;
      }
      const two = code.slice(i, i + 2);
      if (TWO_CHAR_OPS.has(two)) {
        emit('hl-op', two);
        i += 2;
        afterDot = false;
        continue;
      }
      if (ONE_CHAR_OPS.has(c)) {
        emit('hl-op', c);
        i += 1;
        afterDot = false;
        continue;
      }
      plain += c;
      afterDot = c === '.';
      i += 1;
    }
    if (plain) out += escapeHtml(plain);
    return out;
  };
}
