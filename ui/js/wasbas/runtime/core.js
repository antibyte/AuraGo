// WasBas runtime core (Part 0 §5, §6.6). Classic script that attaches to
// globalThis.WasBasRuntime: the error classes, number formatting and parsing (identical
// to Go internal/wasbas/numfmt), the host factory and the 23 core imports of module "wb".
// DOM-free: no timers, no network, no randomness. console.js adds the screen.
// P3 (P3 Part 0 §7.7–§7.9): the import object host.imports with the modules wb_gfx, wb_in and wb_snd that
// gfx2d.js, input.js and audio.js fill through defineImport; the command log; the performers of the suspend
// requests that core does not know; the asset path check; the frame limit.
// P4a (P4a Part 0 section 9.2): wb.err_take and wb.rt_exc. A module that calls wb.err_take is catchable: a
// statement-id import and the res_i32 fetch then record their error for err_take instead of throwing.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  // The compiler transports exact values as text. Use integer arithmetic
  // throughout and round decimal ties to even at the 28th fractional place.
  function scalarOp(kind, op, a, b) {
    if (kind === 'Date' || kind === 'Char') {
      if (op === 'cmp') {
        if (kind === 'Char') { a = a.codePointAt(0); b = b.codePointAt(0); }
        return a < b ? '-1' : a > b ? '1' : '0';
      }
      if (op !== 'cast') return '';
      if (kind === 'Char') return [...a].length === 1 && !/^[\uD800-\uDFFF]$/u.test(a) ? a : '';
      if (!/^\d{4}-\d\d-\d\d$/.test(a) || a.startsWith('0000')) return '';
      const date = new Date(a + 'T00:00:00Z');
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === a ? a : '';
    }
    function fraction(s) {
      if (s.length > 128) return null;
      const m = /^([+-]?)([0-9]+)(?:\.([0-9]+))?(?:[eE]([+-]?\d{1,2}))?$/.exec(s);
      if (!m) return null;
      const f = m[3] || '', places = f.length - Number(m[4] || 0);
      const n = (m[1] === '-' ? -1n : 1n) * BigInt(m[2] + f);
      return places > 0 ? [n, 10n ** BigInt(places)] : [n * 10n ** BigInt(-places), 1n];
    }
    const x = fraction(a);
    if (!x) return '';
    let [n, d] = x;
    if (op !== 'cast') {
      const y = fraction(b);
      if (!y) return '';
      const [v, w] = y, left = n * w, right = v * d;
      if (op === 'cmp') return left < right ? '-1' : left > right ? '1' : '0';
      if (op === '+') { n = left + right; d *= w; }
      else if (op === '-') { n = left - right; d *= w; }
      else if (op === '*') { n *= v; d *= w; }
      else if (right === 0n) return '!';
      else if (op === '/') { n = left; d = right; }
      else if (op === '\\') { n = left / right; d = 1n; }
      else if (op === 'Mod') { n = left % right; d *= w; }
      else return '';
    }
    if (d < 0n) { n = -n; d = -d; }
    if (kind !== 'Decimal') {
      if (n < 0n || n % d || n / d >= 1n << (kind === 'UInteger' ? 32n : 64n)) return '';
      return String(n / d);
    }
    const positive = (n < 0n ? -n : n) * 10n ** 28n, rem = positive % d * 2n;
    let q = positive / d;
    if (rem > d || (rem === d && q % 2n)) ++q;
    if (q >= 10n ** 56n) return '';
    const s = String(q).padStart(29, '0');
    return (n < 0n && q ? '-' : '') + s.slice(0, -28) + ('.' + s.slice(-28)).replace(/0+$/, '').replace(/\.$/, '');
  }

  // Match Go round-to-even formatting for fixed-point binary floats.
  function fixedEven(value, precision) {
    if (!Number.isFinite(value)) return Number.isNaN(value) ? 'NaN' : value < 0 ? '-Inf' : '+Inf';
    const negative = value < 0 || Object.is(value, -0);
    const bits = new DataView(new ArrayBuffer(8));
    bits.setFloat64(0, Math.abs(value));
    const raw = bits.getBigUint64(0);
    const exponent = Number((raw >> 52n) & 2047n);
    let mantissa = raw & ((1n << 52n) - 1n);
    if (exponent) mantissa |= 1n << 52n;
    const shift = (exponent || 1) - 1023 - 52;
    let scaled = mantissa * (10n ** BigInt(precision));
    if (shift >= 0) scaled <<= BigInt(shift);
    else {
      const divisor = 1n << BigInt(-shift);
      const q = scaled / divisor, r = scaled % divisor;
      scaled = q + (r * 2n > divisor || (r * 2n === divisor && q % 2n === 1n) ? 1n : 0n);
    }
    let digits = String(scaled).padStart(precision + 1, '0');
    if (precision) digits = digits.slice(0, -precision) + '.' + digits.slice(-precision);
    return (negative ? '-' : '') + digits;
  }

  function formatNumber(value, spec, integer) {
    if (!spec) return integer ? String(value) : formatDouble(value);
    const code = spec[0].toUpperCase();
    const suffix = spec.slice(1);
    if (suffix && !/^\d+$/.test(suffix)) return '';
    let precision = suffix ? Number(suffix) : 2;
    if (precision > 20) return '';
    if (code === 'D' || code === 'X') {
      if (!integer) return '';
      if (!suffix) precision = 0;
      const negative = value < 0;
      let s = String(negative ? -value : value);
      if (code === 'X') s = (negative ? -value : value).toString(16);
      if (spec[0] === 'X') s = s.toUpperCase();
      return (negative ? '-' : '') + s.padStart(precision, '0');
    }
    if (!['F','E','G'].includes(code)) return '';
    if (integer && code === 'F') return String(value) + (precision ? '.' + '0'.repeat(precision) : '');
    const n = Number(value);
    let s = code === 'F' ? fixedEven(n, precision) : code === 'E' ? n.toExponential(precision) : n.toPrecision(Math.max(1, precision));
    if (code === 'G') s = s.replace(/(\.\d*?)0+(e|$)/, '$1$2').replace(/\.(e|$)/, '$1');
    s = s.replace(/e([+-])(\d)$/, 'e$10$2');
    return spec[0] === code ? s.toUpperCase() : s.toLowerCase();
  }

  const ABI_VERSION = 1;
  const SCRATCH_BASE = 16;
  const PAGE_BYTES = 65536;
  const DEFAULT_FUEL = 1000000;
  const CHUNK = 8192;
  const REPLACEMENT = String.fromCharCode(0xfffd);
  const LOG_LAST = 64;
  const LOG_STR = 64;
  const ASSET_PATH_MAX = 240;
  const ASSET_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9 _.-]*$/;

  // Runtime error texts, identical to Go diag.RuntimeMessage.
  const RUNTIME_MESSAGES = new Map([
    [3, 'Return without GoSub'], [4, 'Out of DATA'],
    [5, 'Illegal function call'], [6, 'Overflow'],
    [7, 'Out of memory'], [9, 'Subscript out of range'],
    [11, 'Division by zero'], [13, 'Type mismatch'],
    [20, 'Resume without error'], [28, 'Out of stack space'],
    [52, 'Bad file name or number'], [53, 'File not found'],
    [54, 'Bad file mode'], [55, 'File already open'],
    [61, 'Disk full'], [62, 'Input past end of file'],
    [64, 'Bad file name'], [67, 'Too many files'],
    [73, 'Advanced feature unavailable'], [80, 'Thread was cancelled'],
    [81, 'Deadlock'], [91, 'Object variable not set'],
    [92, 'AI model not available'], [93, 'AI request failed'],
    [94, 'AI job was cancelled'], [95, 'Speech model not available'],
    [96, 'Speech voice not available'], [1000, 'Unhandled exception'],
  ]);

  function runtimeMessage(number) {
    const text = RUNTIME_MESSAGES.get(number);
    return text === undefined ? 'Runtime error ' + number : text;
  }

  // detail is the message of an uncaught exception (error 1000, P4a Part 0 section 9.2), else ''.
  class WasBasRuntimeError extends Error {
    constructor(number, stmt, detail) {
      const text = typeof detail === 'string' ? detail : '';
      super('runtime error ' + number + ' (' + runtimeMessage(number) + ')' + (text ? ': ' + text : ''));
      this.name = 'WasBasRuntimeError';
      this.number = number;
      this.stmt = stmt;
      this.detail = text;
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

  // WasBasFrameLimit ends a run whose Flip would pass maxFrames (P3 Part 0 §7.5); node-host reports frame_limit.
  class WasBasFrameLimit extends Error {
    constructor() {
      super('frame limit');
      this.name = 'WasBasFrameLimit';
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

  // validAssetPath is P3 Part 0 §7.4: "assets/" plus at least one more segment, at most 240 code units, every
  // segment made of letters, digits, space, "_", "." and "-", starting with a letter, digit or "_" and not
  // ending with "." or a space. This excludes ".", "..", empty segments, hidden files, backslashes, colons and
  // absolute paths.
  function validAssetPath(p) {
    if (typeof p !== 'string' || p.length > ASSET_PATH_MAX || p.indexOf('assets/') !== 0) return false;
    const segments = p.split('/');
    for (const segment of segments) {
      if (!ASSET_SEGMENT.test(segment)) return false;
      const last = segment.charCodeAt(segment.length - 1);
      if (last === 46 || last === 32) return false;
    }
    return segments.length >= 2;
  }

  // logValue is one logged argument (P3 Part 0 §7.8): a non-finite f64 as text, a String cut to its first 64
  // code units (a lone surrogate becomes U+FFFD, as Go's UTF-16 decoding does), anything else as it is.
  function logValue(letter, value) {
    if (letter === 100) {
      if (value !== value) return 'NaN';
      if (value === Infinity) return 'Infinity';
      if (value === -Infinity) return '-Infinity';
      return value;
    }
    if (letter === 115) return wellFormed(value.length > LOG_STR ? value.slice(0, LOG_STR) : value);
    return value;
  }

  // roundsF64 reports whether the f64 arguments of a call are logged rounded to six decimals (P6 Part 0 P6-11):
  // 3D, physics and wb_snd.emit_sound, so Go and V8 agree when a last bit differs.
  function roundsF64(full) {
    return full.indexOf('wb_g3d.') === 0 || full.indexOf('wb_phys.') === 0 || full.indexOf('wb_phys2.') === 0 || full === 'wb_snd.emit_sound';
  }

  // Media blobs (plan C5) and 16 kHz PCM (plan C6). Identical to Go host/blob.go and host/wav16k.go. A blob is a
  // String whose UTF-16 units carry a serialized array: an i32 is 2 units (low first), an f64 is 4 units, an f32
  // travels as its i32 bit pattern.
  const BLOB_MAX = 1 << 24;
  const f64Scratch = new DataView(new ArrayBuffer(8));

  function unitsToString(units) {
    let text = '';
    for (let i = 0; i < units.length; i += CHUNK) {
      text += String.fromCharCode.apply(null, units.subarray(i, Math.min(units.length, i + CHUNK)));
    }
    return text;
  }

  function blobI32(s, at) {
    return (s.charCodeAt(at) | (s.charCodeAt(at + 1) << 16)) | 0;
  }

  function putBlobI32(units, at, v) {
    units[at] = v & 0xffff;
    units[at + 1] = (v >>> 16) & 0xffff;
  }

  // pixelsBlob(w, h, Int32Array of w*h values) is a rank 2 blob with both lower bounds 0.
  function pixelsBlob(w, h, data) {
    const units = new Uint16Array(10 + 2 * data.length);
    putBlobI32(units, 0, 2);
    putBlobI32(units, 4, h);
    putBlobI32(units, 8, w);
    for (let i = 0; i < data.length; i++) putBlobI32(units, 10 + 2 * i, data[i]);
    return unitsToString(units);
  }

  // samplesBlob(Float32Array) is a rank 1 blob with lower bound 0.
  function samplesBlob(samples) {
    const units = new Uint16Array(6 + 2 * samples.length);
    putBlobI32(units, 0, 1);
    putBlobI32(units, 4, samples.length);
    const bits = new Int32Array(samples.buffer, samples.byteOffset, samples.length);
    for (let i = 0; i < samples.length; i++) putBlobI32(units, 6 + 2 * i, bits[i]);
    return unitsToString(units);
  }

  // readPixels returns {w, h, data: Int32Array} (the raw values), or null unless the blob is rank 2 with both
  // lower bounds 0 and an exact length. With wantW and wantH the header must also match that size: the check
  // runs before anything is allocated.
  function readPixels(s, wantW, wantH) {
    if (typeof s !== 'string' || s.length < 10 || blobI32(s, 0) !== 2 || blobI32(s, 2) !== 0 || blobI32(s, 6) !== 0) return null;
    const h = blobI32(s, 4);
    const w = blobI32(s, 8);
    if (h < 0 || w < 0 || h * w > BLOB_MAX || s.length !== 10 + 2 * h * w) return null;
    if (wantW !== undefined && (w !== wantW || h !== wantH)) return null;
    const data = new Int32Array(h * w);
    for (let i = 0; i < data.length; i++) data[i] = blobI32(s, 10 + 2 * i);
    return { w: w, h: h, data: data };
  }

  // readPoints returns Float64Array(2n) of x0, y0, x1, y1, ... or null. The lower bound may be anything. A blob
  // with more than maxPoints points (when given) is null, before anything is allocated.
  function readPoints(s, maxPoints) {
    if (typeof s !== 'string' || s.length < 6 || blobI32(s, 0) !== 1) return null;
    const n = blobI32(s, 4);
    if (n < 0 || n > BLOB_MAX || s.length !== 6 + 8 * n) return null;
    if (maxPoints !== undefined && n > maxPoints) return null;
    const out = new Float64Array(2 * n);
    for (let i = 0; i < out.length; i++) {
      for (let k = 0; k < 4; k++) f64Scratch.setUint16(2 * k, s.charCodeAt(6 + 4 * i + k), true);
      out[i] = f64Scratch.getFloat64(0, true);
    }
    return out;
  }

  // blobCount is n for a rank 1 blob (length 6+2n or 6+8n), h*w for a rank 2 blob and -1 for a malformed one.
  function blobCount(s) {
    if (typeof s !== 'string' || s.length < 2) return -1;
    const rank = blobI32(s, 0);
    if (rank === 1) {
      if (s.length < 6) return -1;
      const n = blobI32(s, 4);
      if (n < 0 || n > BLOB_MAX) return -1;
      return s.length === 6 + 2 * n || s.length === 6 + 8 * n ? n : -1;
    }
    if (rank === 2) {
      // From the header alone: nothing is decoded or allocated.
      if (s.length < 10 || blobI32(s, 2) !== 0 || blobI32(s, 6) !== 0) return -1;
      const h = blobI32(s, 4);
      const w = blobI32(s, 8);
      if (h < 0 || w < 0 || h * w > BLOB_MAX || s.length !== 10 + 2 * h * w) return -1;
      return h * w;
    }
    return -1;
  }

  // wavSample is one sample of a chunk of data at byte offset o, as a float64.
  function wavSample(dv, tag, bits, o) {
    if (tag === 3) return dv.getFloat32(o, true);
    if (bits === 8) return (dv.getUint8(o) - 128) / 128;
    if (bits === 16) return dv.getInt16(o, true) / 32768;
    if (bits === 24) return (((dv.getUint8(o) << 8) | (dv.getUint8(o + 1) << 16) | (dv.getUint8(o + 2) << 24)) >> 8) / 8388608;
    return dv.getInt32(o, true) / 2147483648;
  }

  // downscaleRGB converts packed 0xRRGGBB pixels (negative = transparent = black) to 8-bit RGB, reducing a side above
  // max by an integer area average. Identical to the other host, Go host.DownscaleRGB (plan V4).
  function downscaleRGB(w, h, pix, max) {
    const long = Math.max(w, h);
    const side = (n) => (n === long ? max : Math.max(1, Math.floor((n * max + Math.floor(long / 2)) / long)));
    const tw = long <= max ? w : side(w);
    const th = long <= max ? h : side(h);
    const rgb = new Uint8Array(tw * th * 3);
    for (let oy = 0; oy < th; oy++) {
      const y0 = Math.floor((oy * h) / th);
      const y1 = Math.floor(((oy + 1) * h) / th);
      for (let ox = 0; ox < tw; ox++) {
        const x0 = Math.floor((ox * w) / tw);
        const x1 = Math.floor(((ox + 1) * w) / tw);
        let r = 0;
        let g = 0;
        let b = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = pix[y * w + x];
            if (p >= 0) {
              r += (p >> 16) & 255;
              g += (p >> 8) & 255;
              b += p & 255;
            }
          }
        }
        const n = (x1 - x0) * (y1 - y0);
        const o = (oy * tw + ox) * 3;
        rgb[o] = Math.floor((r + Math.floor(n / 2)) / n);
        rgb[o + 1] = Math.floor((g + Math.floor(n / 2)) / n);
        rgb[o + 2] = Math.floor((b + Math.floor(n / 2)) / n);
      }
    }
    return { rgb: rgb, w: tw, h: th };
  }

  // wav16k decodes a RIFF/WAVE file to mono Float32 PCM at 16 kHz, or null for anything unusable (plan C6).
  function wav16k(bytes) {
    if (!bytes) return null;
    const u8 = bytes instanceof Uint8Array ? bytes : bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
    if (!u8 || u8.length < 12) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const tag4 = function (p) {
      return String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
    };
    if (tag4(0) !== 'RIFF' || tag4(8) !== 'WAVE') return null;
    let fmtAt = -1;
    let fmtLen = 0;
    let dataAt = -1;
    let dataLen = 0;
    for (let p = 12; p + 8 <= u8.length && !(fmtAt >= 0 && dataAt >= 0);) {
      const id = tag4(p);
      const size = dv.getUint32(p + 4, true);
      const start = p + 8;
      const len = Math.min(size, u8.length - start);
      if (id === 'fmt ' && fmtAt < 0) {
        fmtAt = start;
        fmtLen = len;
      } else if (id === 'data' && dataAt < 0) {
        dataAt = start;
        dataLen = len;
      }
      const next = start + size + (size & 1);
      if (next > u8.length) break;
      p = next;
    }
    if (fmtAt < 0 || dataAt < 0 || fmtLen < 16) return null;
    let tag = dv.getUint16(fmtAt, true);
    const channels = dv.getUint16(fmtAt + 2, true);
    const rate = dv.getUint32(fmtAt + 4, true);
    const bits = dv.getUint16(fmtAt + 14, true);
    if (tag === 0xfffe) {
      if (fmtLen < 26) return null;
      tag = dv.getUint16(fmtAt + 24, true);
    }
    if (channels < 1 || channels > 8 || rate < 1000 || rate > 192000) return null;
    if (!((tag === 1 && (bits === 8 || bits === 16 || bits === 24 || bits === 32)) || (tag === 3 && bits === 32))) return null;
    const width = bits >> 3;
    const block = channels * width;
    const frames = Math.floor(dataLen / block);
    if (frames > 120 * rate) return null;
    // One mono frame at a time: only the 16 kHz result is allocated (at most 120 s), never the source-rate mix.
    const monoAt = function (i) {
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += wavSample(dv, tag, bits, dataAt + (i * channels + c) * width);
      return sum / channels;
    };
    if (rate === 16000) {
      const same = new Float32Array(frames);
      for (let i = 0; i < frames; i++) same[i] = monoAt(i);
      return same;
    }
    const nOut = Math.floor(frames * 16000 / rate);
    const out = new Float32Array(nOut);
    for (let i = 0; i < nOut; i++) {
      const pos = (i * rate) / 16000;
      const j = Math.floor(pos);
      const f = pos - j;
      const a = monoAt(j);
      const b = monoAt(Math.min(j + 1, frames - 1));
      out[i] = a + (b - a) * f;
    }
    return out;
  }

  // LOG_COUNT lists the blob arguments the command log keeps as an element count: import -> argument position.
  const LOG_COUNT = { 'wb_gfx.polygon': 0, 'wb_gfx.set_image_pixels': 1 };

  // record logs one call: a count for every import of wb_gfx, wb_in and wb_snd, and the last 64 calls of wb_gfx
  // and wb_snd with their BASIC-visible arguments. The statement id (letter t) is left out.
  function record(host, full, keepLast, sig, args) {
    const counts = host.commands.counts;
    counts[full] = (counts[full] || 0) + 1;
    if (!keepLast) return;
    const logged = [];
    const round = roundsF64(full);
    const countAt = Object.prototype.hasOwnProperty.call(LOG_COUNT, full) ? LOG_COUNT[full] : -1;
    for (let i = 0; i < sig.length; i++) {
      const letter = sig.charCodeAt(i);
      if (letter === 116) continue;
      if (i === countAt) {
        logged.push(blobCount(args[i]));
        continue;
      }
      const value = round && letter === 100 && Number.isFinite(args[i]) ? Math.floor(args[i] * 1e6 + 0.5) / 1e6 : args[i];
      logged.push(logValue(letter, value));
    }
    const last = host.commands.last;
    last.push({ name: full, args: logged });
    if (last.length > LOG_LAST) last.shift();
  }

  // defineImport installs host.imports[module][name] (P3 Part 0 §7.9). sig has one letter per BASIC-level
  // parameter: i (i32), d (f64), s (a String, two wasm parameters ptr and len), t (the trailing statement id).
  // A sig with t first wraps fn in stmtGuard (P4a). Without recording and without a String the import is that
  // function itself: nothing needs decoding and a call allocates nothing. Otherwise a wrapper decodes the
  // Strings, records the call when host.recordCommands is on and returns its result for the decoded arguments.
  // host.recordCommands is read when createHost installs the modules.
  function defineImport(host, module, name, sig, fn) {
    const table = host.imports[module];
    if (!table) throw new Error('wasbas: unknown import module ' + module);
    const call = sig.indexOf('t') < 0 ? fn : stmtGuard(host, fn);
    // Never copy document contents, URLs, request headers or messages into the command trace.
    const trace = host.recordCommands && module !== 'wb_data' && module !== 'wb_net' && module !== 'wb_speech' && module !== 'wb_host' && module !== 'wb_par' && module !== 'wb_mic' && module !== 'wb_cam' && module !== 'wb_ai' && module !== 'wb_tts';
    if (!trace && sig.indexOf('s') < 0) {
      table[name] = call;
      return;
    }
    const full = module + '.' + name;
    const keepLast = module !== 'wb_in';
    const n = sig.length;
    table[name] = function () {
      const args = new Array(n);
      let k = 0;
      for (let i = 0; i < n; i++) {
        if (sig.charCodeAt(i) === 115) {
          args[i] = host.readStr(arguments[k], arguments[k + 1]);
          k += 2;
        } else {
          args[i] = arguments[k++];
        }
      }
      if (trace) record(host, full, keepLast, sig, args);
      return call.apply(null, args);
    };
  }

  // stmtGuard wraps the fn of a statement-id import (P4a Part 0 section 9.2). In a catchable host a
  // WasBasRuntimeError that fn raises at its statement is recorded for wb.err_take and the import returns 0
  // (res_i32 then fetches 0 too). Errors without a statement (stmt -1, memory growth) and every other
  // exception still throw.
  function stmtGuard(host, fn) {
    return function () {
      if (!host.catchable) return fn.apply(null, arguments);
      try {
        return fn.apply(null, arguments);
      } catch (err) {
        if (!(err instanceof WasBasRuntimeError) || !(err.stmt >= 0)) throw err;
        host.errTaken = err.number;
        host.result.i32 = 0;
        return 0;
      }
    };
  }

  // assetMissing is the headless load (P3 Part 0 §7.7): the fetch raises error 53 and the path joins
  // host.assetsMissing once.
  function assetMissing(host, request) {
    if (host.assetsMissing.indexOf(request.path) < 0) host.assetsMissing.push(request.path);
    host.result.error = { number: 53, stmt: request.stmt };
  }

  // P6 on-demand loading (P6 Part 0 §4.2, P6-5). The runner (runner.js start) and the Node host (node-host.mjs
  // runModule) read a module's import section, ask scriptsFor which runtime files and vendor bundles it needs and
  // load them before createHost, so the installers of those files exist when createHost calls R.modules.
  const WASM_HEAD = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const SCRIPT_DIRS = ['vendor', 'runtime'];

  function deepFreeze(value) {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
    return value;
  }

  // ON_DEMAND is the load table in load order: per import module the modules it needs first (requires), its vendor
  // bundles (ui/js/vendor/wasbas/) and its runtime files (ui/js/wasbas/runtime/). A realOnly file serves only the
  // real runtime (the browser, and Node with g3dModel false). These fixed names are the only scripts the runner adds
  // to its page.
  const ON_DEMAND = deepFreeze({
    wb_synth: {
      requires: [], vendor: [],
      runtime: [{ file: 'synth-dsp.js', realOnly: true }, { file: 'synth.js', realOnly: false }],
    },
    wb_midi: {
      requires: ['wb_synth'], vendor: [],
      runtime: [{ file: 'midi.js', realOnly: false }],
    },
    wb_mod: {
      requires: [], vendor: [{ file: 'openmpt.iife.js', realOnly: true }],
      runtime: [{ file: 'mod.js', realOnly: false }],
    },
    wb_bfxr: {
      requires: [], vendor: [{ file: 'bfxr.iife.js', realOnly: true }],
      runtime: [{ file: 'bfxr.js', realOnly: false }],
    },
    wb_speech: {
      requires: [], vendor: [],
      runtime: [{ file: 'speech.js', realOnly: false }],
    },
    wb_par: {
      requires: [], vendor: [],
      runtime: [{ file: 'par.js', realOnly: false }],
    },
    wb_mic: {
      requires: [], vendor: [],
      runtime: [{ file: 'mic.js', realOnly: false }],
    },
    wb_cam: {
      requires: [], vendor: [],
      runtime: [{ file: 'cam.js', realOnly: false }],
    },
    wb_ai: {
      requires: [], vendor: [],
      runtime: [{ file: 'ai.js', realOnly: false }],
    },
    wb_tts: {
      requires: [], vendor: [],
      runtime: [{ file: 'tts.js', realOnly: false }],
    },
    wb_fx: {
      requires: [], vendor: [],
      runtime: [{ file: 'effects.js', realOnly: false }, { file: 'distortions.js', realOnly: true }],
    },
    wb_g3d: {
      requires: [],
      vendor: [
        { file: 'three-core.iife.js', realOnly: false },
        { file: 'three-loaders.iife.js', realOnly: true },
      ],
      runtime: [
        { file: 'gfx3d-scene.js', realOnly: false },
        { file: 'gfx3d.js', realOnly: false },
        { file: 'gfx3d-render.js', realOnly: true },
        { file: 'gfx3d-assets.js', realOnly: true },
        { file: 'gfx3d-fx.js', realOnly: true },
      ],
    },
    wb_phys2: {
      requires: [],
      vendor: [{ file: 'rapier2d.iife.js', realOnly: true }],
      runtime: [{ file: 'physics-tools.js', realOnly: false }, { file: 'physics2d.js', realOnly: false }],
    },
    wb_phys: {
      requires: ['wb_g3d'],
      vendor: [{ file: 'rapier.iife.js', realOnly: true }],
      runtime: [{ file: 'physics-tools.js', realOnly: false }, { file: 'physics.js', realOnly: false }],
    },
  });

  // importModules reads the import section of a wasm module (an ArrayBuffer or a typed array, a Node Buffer too) and
  // returns its import module names, sorted and distinct, or [] without an import section. Bytes it cannot parse and
  // any import that is not a function give null: WasBas emits function imports only.
  function importModules(bytes) {
    let u8 = null;
    if (Object.prototype.toString.call(bytes) === '[object ArrayBuffer]') u8 = new Uint8Array(bytes);
    else if (ArrayBuffer.isView(bytes)) u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!u8 || u8.length < WASM_HEAD.length) return null;
    for (let i = 0; i < WASM_HEAD.length; i++) if (u8[i] !== WASM_HEAD[i]) return null;
    let pos = WASM_HEAD.length;
    // u32 reads an unsigned LEB128 of at most 5 bytes; -1 when it is cut off or too large.
    const u32 = function () {
      let value = 0;
      for (let shift = 0; shift < 35; shift += 7) {
        if (pos >= u8.length) return -1;
        const b = u8[pos++];
        value += (b & 0x7f) * Math.pow(2, shift);
        if (b < 0x80) return value <= 0xffffffff ? value : -1;
      }
      return -1;
    };
    const decoder = new TextDecoder('utf-8', { fatal: true });
    // name reads a length-prefixed UTF-8 name that ends by end; null when it does not.
    const name = function (end) {
      const n = u32();
      if (n < 0 || pos + n > end) return null;
      pos += n;
      try {
        return decoder.decode(u8.subarray(pos - n, pos));
      } catch (err) {
        return null;
      }
    };
    while (pos < u8.length) {
      const id = u8[pos++];
      const size = u32();
      if (size < 0 || pos + size > u8.length) return null;
      const end = pos + size;
      if (id !== 2) {
        pos = end;
        continue;
      }
      const count = u32();
      if (count < 0 || count * 4 > end - pos) return null;
      const names = new Set();
      for (let i = 0; i < count; i++) {
        const module = name(end);
        if (module === null || name(end) === null || pos >= end || u8[pos++] !== 0 || u32() < 0 || pos > end) return null;
        names.add(module);
      }
      return pos === end ? Array.from(names).sort() : null;
    }
    return [];
  }

  // scriptsFor returns the scripts that modules (import module names) need as [{dir: 'vendor' | 'runtime', file}]:
  // required modules included, every vendor bundle before every runtime file, each in table order, without
  // duplicates, without realOnly files unless real, and without the files in R.loadedScripts. Names that are not
  // keys of ON_DEMAND (wb, wb_gfx and the like) need nothing.
  function scriptsFor(modules, real) {
    const wanted = new Set();
    const want = function (name) {
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(ON_DEMAND, name) || wanted.has(name)) return;
      wanted.add(name);
      for (const dep of ON_DEMAND[name].requires) want(dep);
    };
    if (Array.isArray(modules)) for (const name of modules) want(name);
    const list = [];
    const seen = new Set();
    for (const dir of SCRIPT_DIRS) {
      for (const name of Object.keys(ON_DEMAND)) {
        if (!wanted.has(name)) continue;
        for (const entry of ON_DEMAND[name][dir]) {
          const key = dir + '/' + entry.file;
          if ((entry.realOnly && !real) || seen.has(key) || R.loadedScripts.has(key)) continue;
          seen.add(key);
          list.push({ dir: dir, file: entry.file });
        }
      }
    }
    return list;
  }

  // initVendor resolves when the loaded vendor globals are ready. Rapier's compat build needs init(), which decodes the
  // wasm embedded in rapier.iife.js and instantiates it (no fetch). It runs once per page or process; after a failed
  // init the next call tries again.
  const ready = new WeakMap();
  function initVendor() {
    return Promise.all([globalThis.WasBasRapier, globalThis.WasBasRapier2D].map(engine => {
      if (!engine || typeof engine.init !== 'function') return;
      if (!ready.has(engine)) ready.set(engine, Promise.resolve().then(() => engine.init()).catch(err => {
        ready.delete(engine);
        throw err;
      }));
      return ready.get(engine);
    }));
  }

  // createHost returns the host state with its import object host.imports (module "wb" is host.wb). Options:
  // stdin (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function returning true
  // when wb.slice must suspend instead of refilling fuel at once); P3: maxFrames (0 = no limit), keyEvents
  // (headless key script), recordCommands (command log on), gfxDevice, audioDevice and gamepads (browser only);
  // P6: assets (function path → Uint8Array or null, the headless asset files, host.assetBytes) and g3dModel (true:
  // the 3D model mode of P6 Part 0 §6.3, host.g3dModel). Every R.modules installer is called as
  // installer(host, options).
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
      result: { i32: 0, f64: 0, str: '', error: null },
      catchable: false,
      errTaken: 0,
      slices: 0,
      stopRequested: false,
      sliceSuspends: typeof opts.sliceSuspends === 'function' ? opts.sliceSuspends : function () { return false; },
      console: null,
      commands: { counts: {}, last: [] },
      recordCommands: !!opts.recordCommands,
      maxFrames: opts.maxFrames > 0 ? opts.maxFrames | 0 : 0,
      assetsMissing: [],
      performers: {},
      assetPerformers: {},
      assetKinds: {},
      assetBytes: typeof opts.assets === 'function' ? opts.assets : null,
      g3dModel: opts.g3dModel === true,
      wasmModule: opts.wasmModule || null,
    };
    host.imports = { wb: host.wb, wb_gfx: {}, wb_in: {}, wb_snd: {}, wb_g3d: {}, wb_phys: {} };

    // A load request {kind: 'asset', type, path, stmt} goes to the performer that gfx2d.js ('image'), audio.js
    // ('sound') or gfx3d.js ('mesh', 'texture'; P6) registered for its type. Its result is returned, so the Node host
    // can await a performer that returns a Promise (P6 Part 0 §4.4). host.assetKinds holds the runner's decoders.
    host.performers.asset = function (request) {
      const perform = host.assetPerformers[request.type];
      if (typeof perform !== 'function') throw new Error('wasbas: no performer for asset type ' + request.type);
      return perform(request);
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

    // perform carries out the pending request before the scheduler calls wb_resume. sleep, input and slice are
    // core's; any other kind goes to host.performers[kind](request) (P3: flip, asset); an unknown kind throws.
    // It returns what that performer returns (P6: a Promise for a real-mode asset in Node).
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
        return;
      }
      // 'slice' needs nothing here: the scheduler sets fuel before wb_resume.
      if (request.kind === 'slice') return;
      const perform = host.performers[request.kind];
      if (typeof perform !== 'function') throw new Error('wasbas: unknown suspend request ' + request.kind);
      return perform(request);
    };

    for (const name of Object.keys(R.modules)) R.modules[name](host, opts);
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
    // err_take returns and clears the error a statement-id import recorded (0 when none). Its first call makes
    // the host catchable; lowering calls it first in $main of every catchable program (P4a Part 0 section 9.2).
    wb.err_take = function () {
      host.catchable = true;
      const number = host.errTaken;
      host.errTaken = 0;
      return number;
    };
    // rt_exc raises runtime error number at stmt with the message of an uncaught exception as detail.
    wb.rt_exc = function (number, stmt, ptr, len) {
      throw new WasBasRuntimeError(number | 0, stmt | 0, host.readStr(ptr, len));
    };
    wb.end = function (code) {
      throw new WasBasExit(code | 0);
    };
    wb.math_sin = Math.sin;
    wb.math_cos = Math.cos;
    wb.math_tan = Math.tan;
    wb.math_atan = Math.atan;
    wb.math_exp = Math.exp;
    wb.math_log = Math.log;
    wb.math_pow = goPow;
    wb.scalar_op = function (kp, kn, op, on, ap, an, bp, bn) {
      return host.writeStr(scalarOp(host.readStr(kp, kn), host.readStr(op, on), host.readStr(ap, an), host.readStr(bp, bn)));
    };
    wb.format_i64 = function (x, ptr, len) {
      return host.writeStr(formatNumber(x, host.readStr(ptr, len), true));
    };
    wb.format_f64 = function (x, ptr, len) {
      return host.writeStr(formatNumber(x, host.readStr(ptr, len), false));
    };
    wb.fmt_f64 = function (x) {
      return host.writeStr(formatDouble(x));
    };
    wb.fmt_f32 = function (x) {
      return host.writeStr(formatSingle(x));
    };
    wb.parse_f64 = function (ptr, len) {
      return parseVal(host.readStr(ptr, len));
    };
    // res_i32 is also the fetch of LoadImage and LoadSound: a failed load stored its error here (P3 Part 0 §7.7).
    // A catchable host records it for wb.err_take and returns 0 (P4a Part 0 section 9.2).
    wb.res_i32 = function () {
      const error = host.result.error;
      if (error) {
        host.result.error = null;
        if (host.catchable && error.stmt >= 0) {
          host.errTaken = error.number;
          return 0;
        }
        // P6: a failed load may carry a detail (the reason of error 73, P6 Part 0 §4.2).
        throw new WasBasRuntimeError(error.number, error.stmt, error.detail);
      }
      return host.result.i32 | 0;
    };
    wb.res_f64 = function () {
      return host.result.f64;
    };
    wb.res_str = function () {
      return host.writeStr(host.result.str);
    };
  }

  Object.assign(R, {
    ABI_VERSION, SCRATCH_BASE, PAGE_BYTES, DEFAULT_FUEL,
    WasBasRuntimeError, WasBasExit, WasBasStop, WasBasInputExhausted, WasBasFrameLimit,
    validAssetPath, defineImport, assetMissing, runtimeMessage,
    formatDouble, formatSingle, parseVal, wellFormed, mathPow: goPow,
    blob: { pixels: pixelsBlob, samples: samplesBlob, readPixels, readPoints, count: blobCount },
    wav16k, downscaleRGB, createHost, importModules, ON_DEMAND, scriptsFor, initVendor,
    loadedScripts: new Set(),
  });
  R.modules.core = installCore;
})();
