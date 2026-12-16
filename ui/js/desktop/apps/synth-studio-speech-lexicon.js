// SPDX-License-Identifier: MIT
// Portions: NRL letter-to-sound rules (public domain, J. A. Wasser 1985 port); German rule engine adapted from Epitran (MIT, Copyright (c) 2016 David Mortensen).
// Synth Studio Retro Speech: pronunciation sources (plan 0 section 4d), for the main thread, Workers and Node.
//   CMUD: the CMUD v1 dictionary (cmudict.bin) with a sparse index;
//   nrlWord: the NRL Report 7948 letter-to-sound rules, the English fallback;
//   createGerman: the Epitran deu-Latn rule engine over de-rules.json, IPA to internal phones, stress; the unstressed-prefix
//   split, the suffix split with stressed endings and the word list (amended 2026-12-16).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechLexicon = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    // Bump VERSION whenever the output of de-rules.json or of the German/NRL engines changes: plan 4's clip key
    // carries this number but no German-rules hash, so a rules change without a bump would serve stale clips.
    const VERSION = 1;
    const DICT_ID = 'cmud1-48cb718a';

    // ---- CMUD v1 -------------------------------------------------------------------------------------
    // Header (little-endian): "CMUD", version 1, flags 0, u16 P (phone table bytes), u32 N (records),
    // u32 B (body bytes); then the phone table (symbols joined by one space; symbol i is byte 0x80 + i)
    // and the body. Record: prefix byte 0x00-0x1F (characters shared with the previous headword),
    // suffix bytes 0x20-0x7F, phone bytes 0x80-0xFF, no terminator. Sorted in JS code-unit order.
    const MAX_WORD = 64;

    function toBytes(data) {
        if (data instanceof Uint8Array) return data;
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        throw new TypeError('cmud: expected bytes');
    }

    function decode(rawBytes) {
        const u8 = toBytes(rawBytes);
        if (u8.length < 16) throw new Error('cmud: too short');
        const magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
        if (magic !== 'CMUD') throw new Error('cmud: bad magic');
        if (u8[4] !== 1) throw new Error('cmud: unsupported version ' + u8[4]);
        if (u8[5] !== 0) throw new Error('cmud: unsupported flags ' + u8[5]);
        const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        const phoneCount = dv.getUint16(6, true);
        const words = dv.getUint32(8, true);
        const bodyBytes = dv.getUint32(12, true);
        if (16 + phoneCount + bodyBytes !== u8.length) throw new Error('cmud: length mismatch');
        let table = '';
        for (let i = 16; i < 16 + phoneCount; i++) table += String.fromCharCode(u8[i]);
        const phones = table.split(' ');
        if (phones.length > 128 || phones.some((p) => !/^[A-Z]+[0-2]?$/.test(p))) throw new Error('cmud: bad phone table');
        return { header: { magic, version: 1, flags: 0, phoneCount, words, bodyBytes, phones }, body: u8.subarray(16 + phoneCount) };
    }

    // Sparse index: the byte offset and full headword of every step-th record. lookup() binary-searches
    // those keys and scans at most step records. Every record is validated once while indexing.
    function index(rawBytes, every) {
        const step = every === undefined ? 32 : every;
        if (!Number.isInteger(step) || step < 1) throw new RangeError('cmud: every must be a positive integer');
        const { header, body } = decode(rawBytes);
        const names = header.phones;
        const end = body.length;
        const offs = [];
        const keys = [];
        const buf = new Uint8Array(MAX_WORD);
        let pos = 0;
        let count = 0;
        let prevLen = 0;
        while (pos < end) {
            const start = pos;
            const p = body[pos++];
            if (p > 0x1f || p > prevLen) throw new Error('cmud: bad prefix byte at ' + start);
            let len = p;
            while (pos < end && body[pos] >= 0x20 && body[pos] < 0x80) {
                if (len >= MAX_WORD) throw new Error('cmud: headword too long at ' + start);
                buf[len++] = body[pos++];
            }
            if (len === p) throw new Error('cmud: empty suffix at ' + start);
            const firstPhone = pos;
            while (pos < end && body[pos] >= 0x80) {
                if (body[pos] - 0x80 >= names.length) throw new Error('cmud: bad phone byte at ' + pos);
                pos++;
            }
            if (pos === firstPhone) throw new Error('cmud: no phones at ' + start);
            if (count % step === 0) {
                offs.push(start);
                keys.push(String.fromCharCode.apply(null, buf.subarray(0, len)));
            }
            prevLen = len;
            count++;
        }
        if (count !== header.words) throw new Error('cmud: ' + count + ' records, the header says ' + header.words);

        function lookup(word) {
            const w = String(word).toLowerCase();
            let lo = 0;
            let hi = keys.length - 1;
            let k = -1;
            while (lo <= hi) {
                const mid = (lo + hi) >> 1;
                if (keys[mid] <= w) { k = mid; lo = mid + 1; } else hi = mid - 1;
            }
            if (k < 0) return null;
            let at = offs[k];
            let prev = '';
            for (let i = 0; i < step && at < end; i++) {
                const p = body[at++];
                let suffix = '';
                while (at < end && body[at] >= 0x20 && body[at] < 0x80) suffix += String.fromCharCode(body[at++]);
                const cur = i === 0 ? keys[k] : prev.slice(0, p) + suffix;
                const ph = [];
                while (at < end && body[at] >= 0x80) ph.push(names[body[at++] - 0x80]);
                if (cur === w) return ph;
                if (cur > w) return null;
                prev = cur;
            }
            return null;
        }
        return Object.freeze({ lookup, count, version: 'cmud1' });
    }

    async function gunzipBrowser(u8) {
        if (typeof DecompressionStream !== 'function') throw new Error('cmud: DecompressionStream is not available');
        const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    }

    // gzBytes: the bytes of cmudict.bin. opts.gunzip(bytes) -> bytes or Promise<bytes> (Node passes zlib).
    async function openDictionary(gzBytes, opts) {
        const gunzip = (opts && opts.gunzip) || gunzipBrowser;
        const u8 = toBytes(gzBytes);
        if (u8.length < 2 || u8[0] !== 0x1f || u8[1] !== 0x8b) throw new Error('cmud: not gzip data');
        return index(toBytes(await gunzip(u8)), 32);
    }

    // ---- NRL letter-to-sound rules ---------------------------------------------------------------------
    // NRL Report 7948 (Elovitz, Johnson, McHugh, Shore, 1976), ported from John A. Wasser's 1985 C port
    // (ENGLISH.C rules, PHONEME.C matcher). Rule = "left|match|right|output" in Wasser's phoneme codes.
    // The word is uppercased and padded with one blank on each side; at each position the rules of the
    // current letter's group are tried in order; the first whose match text and both contexts fit emits
    // its output and the position moves past the match text. Context symbols:
    //   #  one or more vowels (A E I O U)      :  zero or more consonants
    //   ^  one consonant                       .  one of B D V G J L M N R W Z
    //   +  one of E I Y                        %  ER, E, ES, ED, ING, ELY (right context only)
    //   blank is the word edge; letters and ' match themselves.
    // Wasser's leftmatch() never checks the first character of a left context. nrlWord() checks it
    // (plan 0 D11) unless { wasserBug: true } asks for the original behaviour.
    const RULES = {
        '0': [
            "| |'|", "| || ", "|-||", ".|'S||z", "#:.E|'S||z", "#|'S||z",
            "|'||", "|,|| ", "|.|| ", "|?|| ", "|!|| ",
        ],
        'A': [
            "|A| |AX", " |ARE| |AAr", " |AR|O|AXr", "|AR|#|EHr", "^|AS|#|EYs", "|A|WA|AX",
            "|AW||AO", " :|ANY||EHnIY", "|A|^+#|EY", "#:|ALLY||AXlIY", " |AL|#|AXl", "|AGAIN||AXgEHn",
            "#:|AG|E|IHj", "|A|^+:#|AE", " :|A|^+ |EY", "|A|^%|EY", " |ARR||AXr", "|ARR||AEr",
            " :|AR| |AAr", "|AR| |ER", "|AR||AAr", "|AIR||EHr", "|AI||EY", "|AY||EY",
            "|AU||AO", "#:|AL| |AXl", "#:|ALS| |AXlz", "|ALK||AOk", "|AL|^|AOl", " :|ABLE||EYbAXl",
            "|ABLE||AXbAXl", "|ANG|+|EYnj", "|A||AE",
        ],
        'B': [
            " |BE|^#|bIH", "|BEING||bIYIHNG", " |BOTH| |bOWTH", " |BUS|#|bIHz", "|BUIL||bIHl", "|B||b",
        ],
        'C': [
            " |CH|^|k", "^E|CH||k", "|CH||CH", " S|CI|#|sAY", "|CI|A|SH", "|CI|O|SH",
            "|CI|EN|SH", "|C|+|s", "|CK||k", "|COM|%|kAHm", "|C||k",
        ],
        'D': [
            "#:|DED| |dIHd", ".E|D| |d", "#^:E|D| |t", " |DE|^#|dIH", " |DO| |dUW", " |DOES||dAHz",
            " |DOING||dUWIHNG", " |DOW||dAW", "|DU|A|jUW", "|D||d",
        ],
        'E': [
            "#:|E| |", "'^:|E| |", " :|E| |IY", "#|ED| |d", "#:|E|D |", "|EV|ER|EHv",
            "|E|^%|IY", "|ERI|#|IYrIY", "|ERI||EHrIH", "#:|ER|#|ER", "|ER|#|EHr", "|ER||ER",
            " |EVEN||IYvEHn", "#:|E|W|", "T|EW||UW", "S|EW||UW", "R|EW||UW", "D|EW||UW",
            "L|EW||UW", "Z|EW||UW", "N|EW||UW", "J|EW||UW", "TH|EW||UW", "CH|EW||UW",
            "SH|EW||UW", "|EW||YUw", "|E|O|IY", "#:S|ES| |IHz", "#:C|ES| |IHz", "#:G|ES| |IHz",
            "#:Z|ES| |IHz", "#:X|ES| |IHz", "#:J|ES| |IHz", "#:CH|ES| |IHz", "#:SH|ES| |IHz", "#:|E|S |",
            "#:|ELY| |lIY", "#:|EMENT||mEHnt", "|EFUL||fUHl", "|EE||IY", "|EARN||ERn", " |EAR|^|ER",
            "|EAD||EHd", "#:|EA| |IYAX", "|EA|SU|EH", "|EA||IY", "|EIGH||EY", "|EI||IY",
            " |EYE||AY", "|EY||IY", "|EU||YUw", "|E||EH",
        ],
        'F': [
            "|FUL||fUHl", "|F||f",
        ],
        'G': [
            "|GIV||gIHv", " |G|I^|g", "|GE|T|gEH", "SU|GGES||gjEHs", "|GG||g", " B#|G||g",
            "|G|+|j", "|GREAT||grEYt", "#|GH||", "|G||g",
        ],
        'H': [
            " |HAV||hAEv", " |HERE||hIYr", " |HOUR||AWER", "|HOW||hAW", "|H|#|h", "|H||",
        ],
        'I': [
            " |IN||IHn", " |I| |AY", "|IN|D|AYn", "|IER||IYER", "#:R|IED||IYd", "|IED| |AYd",
            "|IEN||IYEHn", "|IE|T|AYEH", " :|I|%|AY", "|I|%|IY", "|IE||IY", "|I|^+:#|IH",
            "|IR|#|AYr", "|IZ|%|AYz", "|IS|%|AYz", "|I|D%|AY", "+^|I|^+|IH", "|I|T%|AY",
            "#^:|I|^+|IH", "|I|^+|AY", "|IR||ER", "|IGH||AY", "|ILD||AYld", "|IGN| |AYn",
            "|IGN|^|AYn", "|IGN|%|AYn", "|IQUE||IYk", "|I||IH",
        ],
        'J': [
            "|J||j",
        ],
        'K': [
            " |K|N|", "|K||k",
        ],
        'L': [
            "|LO|C#|lOW", "L|L||", "#^:|L|%|AXl", "|LEAD||lIYd", "|L||l",
        ],
        'M': [
            "|MOV||mUWv", "|M||m",
        ],
        'N': [
            "E|NG|+|nj", "|NG|R|NGg", "|NG|#|NGg", "|NGL|%|NGgAXl", "|NG||NG", "|NK||NGk",
            " |NOW| |nAW", "|N||n",
        ],
        'O': [
            "|OF| |AXv", "|OROUGH||EROW", "#:|OR| |ER", "#:|ORS| |ERz", "|OR||AOr", " |ONE||wAHn",
            "|OW||OW", " |OVER||OWvER", "|OV||AHv", "|O|^%|OW", "|O|^EN|OW", "|O|^I#|OW",
            "|OL|D|OWl", "|OUGHT||AOt", "|OUGH||AHf", " |OU||AW", "H|OU|S#|AW", "|OUS||AXs",
            "|OUR||AOr", "|OULD||UHd", "^|OU|^L|AH", "|OUP||UWp", "|OU||AW", "|OY||OY",
            "|OING||OWIHNG", "|OI||OY", "|OOR||AOr", "|OOK||UHk", "|OOD||UHd", "|OO||UW",
            "|O|E|OW", "|O| |OW", "|OA||OW", " |ONLY||OWnlIY", " |ONCE||wAHns", "|ON'T||OWnt",
            "C|O|N|AA", "|O|NG|AO", "^:|O|N|AH", "I|ON||AXn", "#:|ON| |AXn", "#^|ON||AXn",
            "|O|ST |OW", "|OF|^|AOf", "|OTHER||AHDHER", "|OSS| |AOs", "#^:|OM||AHm", "|O||AA",
        ],
        'P': [
            "|PH||f", "|PEOP||pIYp", "|POW||pAW", "|PUT| |pUHt", "|P||p",
        ],
        'Q': [
            "|QUAR||kwAOr", "|QU||kw", "|Q||k",
        ],
        'R': [
            " |RE|^#|rIY", "|R||r",
        ],
        'S': [
            "|SH||SH", "#|SION||ZHAXn", "|SOME||sAHm", "#|SUR|#|ZHER", "|SUR|#|SHER", "#|SU|#|ZHUW",
            "#|SSU|#|SHUW", "#|SED| |zd", "#|S|#|z", "|SAID||sEHd", "^|SION||SHAXn", "|S|S|",
            ".|S| |z", "#:.E|S| |z", "#^:##|S| |z", "#^:#|S| |s", "U|S| |s", " :#|S| |z",
            " |SCH||sk", "|S|C+|", "#|SM||zm", "#|SN|'|zAXn", "|S||s",
        ],
        'T': [
            " |THE| |DHAX", "|TO| |tUW", "|THAT| |DHAEt", " |THIS| |DHIHs", " |THEY||DHEY", " |THERE||DHEHr",
            "|THER||DHER", "|THEIR||DHEHr", " |THAN| |DHAEn", " |THEM| |DHEHm", "|THESE| |DHIYz", " |THEN||DHEHn",
            "|THROUGH||THrUW", "|THOSE||DHOWz", "|THOUGH| |DHOW", " |THUS||DHAHs", "|TH||TH", "#:|TED| |tIHd",
            "S|TI|#N|CH", "|TI|O|SH", "|TI|A|SH", "|TIEN||SHAXn", "|TUR|#|CHER", "|TU|A|CHUW",
            " |TWO||tUW", "|T||t",
        ],
        'U': [
            " |UN|I|yUWn", " |UN||AHn", " |UPON||AXpAOn", "T|UR|#|UHr", "S|UR|#|UHr", "R|UR|#|UHr",
            "D|UR|#|UHr", "L|UR|#|UHr", "Z|UR|#|UHr", "N|UR|#|UHr", "J|UR|#|UHr", "TH|UR|#|UHr",
            "CH|UR|#|UHr", "SH|UR|#|UHr", "|UR|#|yUHr", "|UR||ER", "|U|^ |AH", "|U^^||AH",
            "|UY||AY", " G|U|#|", "G|U|%|", "G|U|#|w", "#N|U||YUw", "T|U||UW",
            "S|U||UW", "R|U||UW", "D|U||UW", "L|U||UW", "Z|U||UW", "N|U||UW",
            "J|U||UW", "TH|U||UW", "CH|U||UW", "SH|U||UW", "|U||YUw",
        ],
        'V': [
            "|VIEW||vYUw", "|V||v",
        ],
        'W': [
            " |WERE||wER", "|WA|S|wAA", "|WA|T|wAA", "|WERE||WHEHr", "|WHAT||WHAAt", "|WHOL||hOWl",
            "|WHO||hUW", "|WH||WH", "|WAR||wAOr", "|WOR|^|wER", "|WR||r", "|W||w",
        ],
        'X': [
            "|X||ks",
        ],
        'Y': [
            "|YOUNG||yAHNG", " |YOU||yUW", " |YES||yEHs", " |Y||y", "#^:|Y| |IY", "#^:|Y|I|IY",
            " :|Y| |AY", " :|Y|#|AY", " :|Y|^+:#|IH", " :|Y|^#|AY", "|Y||IH",
        ],
        'Z': [
            "|Z||z",
        ],
    };

    // Wasser phoneme code -> ARPAbet base phone.
    const TO_ARPA = {
        IY: 'IY', IH: 'IH', EY: 'EY', EH: 'EH', AE: 'AE', AA: 'AA', AO: 'AO', OW: 'OW', UH: 'UH', UW: 'UW',
        ER: 'ER', AX: 'AH', AH: 'AH', AY: 'AY', AW: 'AW', OY: 'OY',
        p: 'P', b: 'B', t: 'T', d: 'D', k: 'K', g: 'G', f: 'F', v: 'V', TH: 'TH', DH: 'DH', s: 'S', z: 'Z',
        SH: 'SH', ZH: 'ZH', h: 'HH', m: 'M', n: 'N', NG: 'NG', l: 'L', w: 'W', y: 'Y', r: 'R', CH: 'CH',
        j: 'JH', WH: 'W', YUw: 'Y UW',
    };
    const NRL_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW']);

    // One rule output -> Wasser codes: "YUw", a two-letter capital code, or one lowercase letter.
    function codes(out) {
        const res = [];
        for (let i = 0; i < out.length;) {
            if (out.startsWith('YUw', i)) { res.push('YUw'); i += 3; continue; }
            const two = out.slice(i, i + 2);
            if (TO_ARPA[two] && two === two.toUpperCase()) { res.push(two); i += 2; continue; }
            if (TO_ARPA[out[i]]) { res.push(out[i]); i += 1; continue; }
            if (out[i] === ' ') { i += 1; continue; }
            throw new Error('nrl: unknown code in ' + out);
        }
        return res;
    }

    const TABLE = {};
    for (const [group, list] of Object.entries(RULES)) {
        TABLE[group] = list.map((s) => {
            const [left, match, right, out] = s.split('|');
            return { left, match, right, phones: codes(out).flatMap((c) => (c === 'AX' ? ['AX'] : TO_ARPA[c].split(' '))) };
        });
    }
    const NRL_RULE_COUNT = Object.values(RULES).reduce((n, l) => n + l.length, 0);

    const isV = (c) => c === 'A' || c === 'E' || c === 'I' || c === 'O' || c === 'U';
    const isC = (c) => c !== undefined && c >= 'A' && c <= 'Z' && !isV(c);
    const VOICED = new Set('BDVGJLMNRWZ');
    const FRONT = new Set('EIY');
    const isLiteral = (p) => (p >= 'A' && p <= 'Z') || p === "'" || p === ' ';

    function leftMatch(pat, w, i, bug) {
        for (let k = pat.length - 1; k >= (bug ? 1 : 0); k--) {
            const p = pat[k];
            if (isLiteral(p)) { if (w[i] !== p) return false; i--; continue; }
            switch (p) {
                case '#': if (!isV(w[i])) return false; i--; while (isV(w[i])) i--; break;
                case ':': while (isC(w[i])) i--; break;
                case '^': if (!isC(w[i])) return false; i--; break;
                case '.': if (!VOICED.has(w[i])) return false; i--; break;
                case '+': if (!FRONT.has(w[i])) return false; i--; break;
                default: return false;
            }
        }
        return true;
    }

    function rightMatch(pat, w, i) {
        for (const p of pat) {
            if (isLiteral(p)) { if (w[i] !== p) return false; i++; continue; }
            switch (p) {
                case '#': if (!isV(w[i])) return false; i++; while (isV(w[i])) i++; break;
                case ':': while (isC(w[i])) i++; break;
                case '^': if (!isC(w[i])) return false; i++; break;
                case '.': if (!VOICED.has(w[i])) return false; i++; break;
                case '+': if (!FRONT.has(w[i])) return false; i++; break;
                case '%':
                    if (w[i] === 'E') {
                        i++;
                        if (w[i] === 'L') { if (w[i + 1] === 'Y') i += 2; } else if (w[i] === 'R' || w[i] === 'S' || w[i] === 'D') i++;
                        break;
                    }
                    if (w[i] === 'I' && w[i + 1] === 'N' && w[i + 2] === 'G') { i += 3; break; }
                    return false;
                default: return false;
            }
        }
        return true;
    }

    // Word -> ARPAbet with stress digits. The rules have no stress: AX is AH0, the first other vowel
    // gets 1 and the rest 0.
    function nrlWord(word, opts) {
        const bug = !!(opts && opts.wasserBug);
        const w = ' ' + String(word).toUpperCase().replace(/[^A-Z'\-]/g, '') + ' ';
        const raw = [];
        for (let i = 1; i < w.length;) {
            const c = w[i];
            const list = TABLE[c >= 'A' && c <= 'Z' ? c : '0'];
            let hit = null;
            for (const r of list) {
                if (!w.startsWith(r.match, i)) continue;
                if (!leftMatch(r.left, w, i - 1, bug)) continue;
                if (!rightMatch(r.right, w, i + r.match.length)) continue;
                hit = r;
                break;
            }
            if (!hit) { i++; continue; }
            raw.push(...hit.phones);
            i += hit.match.length;
        }
        let stressed = false;
        return raw.map((p) => {
            if (p === 'AX') return 'AH0';
            if (!NRL_VOWELS.has(p)) return p;
            if (!stressed) { stressed = true; return p + '1'; }
            return p + '0';
        });
    }

    // ---- German: Epitran deu-Latn over de-rules.json --------------------------------------------------
    // de-rules.json (built by scripts/build-speech-content.mjs) holds the patched map and the compiled
    // pre/post rules [regexSource, replacement], stored NFC. As in Epitran's transliterate: lowercase,
    // NFD; pre rules; greedy map (longest key first; unknown characters pass through); post rules, each
    // once, in order, as one left-to-right replace of X + a + Y by X + b + Y; NFC.
    const NONSYL = String.fromCodePoint(0x32f); // combining inverted breve below (non-syllabic)
    const SYL = String.fromCodePoint(0x329); // combining vertical line below (syllabic)
    const TIE = String.fromCodePoint(0x361); // combining double inverted breve (tie bar)
    const SCRIPT_G = String.fromCodePoint(0x261);
    const SCHWA = String.fromCodePoint(0x259);
    const LONG = String.fromCodePoint(0x2d0);
    const C_CEDILLA = String.fromCodePoint(0xe7);
    const UMLAUTS = String.fromCodePoint(0xe4, 0xf6, 0xfc);
    const PREFIXES = Object.freeze(['ver', 'zer', 'ent', 'emp', 'be', 'ge', 'er']);
    // a final -e, -en, -er, -el, -em, -es (and -ern, -ers, -ens, -eln, -els): the part of the rest that is no stem vowel
    const SCHWA_ENDING = /e(?:rn|rs|ns|ln|ls|[lmnrs])?$/;
    // Words that only look prefixed.
    const NO_PREFIX = new Set(['gestern', 'ergo', 'beta', 'erika', 'genie']);
    // Initial consonant clusters of German words; a prefix is split off only before one of these (be|rlin does not split).
    const ONSET = /^(?:sch[lmnrw]?|sp[lr]?|st[r]?|[bdfgkp][lr]|pf[lr]?|kn|gn|ph[lr]?|th[r]?|tr|zw|qu|ch[lr]?|ps|sk|sl|sm|sn|sw|tw)$/;
    const VOWEL_LETTER = new RegExp('[aeiouy' + UMLAUTS + ']');
    const FULL_VOWEL = new RegExp('[aeiouy' + UMLAUTS + ']');
    const VOWEL_BASE = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);

    // IPA -> internal phones, longest match first. '*' marks a long vowel and 'RX-' the glide ɐ̯;
    // addStress() turns both into final phones.
    const V = { a: 'AA', 'ɛ': 'EH', e: 'EY', 'ə': 'AH', 'ɪ': 'IH', i: 'IY', 'ɔ': 'AO', o: 'OW', 'ʊ': 'UH', u: 'UW', 'ʏ': 'UE', y: 'UE', 'œ': 'OE', 'ø': 'OE' };
    const IPA_TABLE = new Map([
        ['aɪ' + NONSYL, ['AY*']], ['aʊ' + NONSYL, ['AW*']], ['ɔɪ' + NONSYL, ['OY*']], ['oɪ' + NONSYL, ['OY*']],
        ['ɐ' + NONSYL, ['RX-']], ['ɐ', ['RX']], ['e' + NONSYL, []],
        ['l' + SYL, ['AH', 'L']], ['m' + SYL, ['AH', 'M']], ['n' + SYL, ['AH', 'N']],
        ['t' + TIE + 's', ['T', 'S']], ['p' + TIE + 'f', ['P', 'F']], ['t' + TIE + 'ʃ', ['CH']], ['d' + TIE + 'ʒ', ['JH']],
        ['b', ['B']], ['d', ['D']], [SCRIPT_G, ['G']], ['g', ['G']], ['k', ['K']], ['p', ['P']], ['t', ['T']], ['q', ['K']],
        ['f', ['F']], ['v', ['V']], ['w', ['V']], ['s', ['S']], ['z', ['Z']], ['ʃ', ['SH']], ['ʒ', ['ZH']],
        [C_CEDILLA, ['XX']], ['x', ['XX']], ['h', ['HH']], ['j', ['Y']], ['l', ['L']], ['m', ['M']], ['n', ['N']],
        ['ŋ', ['NG']], ['r', ['R']], ['ʁ', ['R']], ['ʀ', ['R']], ['c', ['K']],
    ]);
    for (const [ch, ph] of Object.entries(V)) {
        IPA_TABLE.set(ch, [ph]);
        IPA_TABLE.set(ch + LONG, [ph + '*']);
        IPA_TABLE.set(ch + ':', [ph + '*']); // the Epitran data uses an ASCII ':' twice
    }
    const IPA_MAX = Math.max(...[...IPA_TABLE.keys()].map((k) => k.length));

    // Unknown characters are dropped and listed in result.unknown.
    function ipaToPhones(ipa) {
        const s = String(ipa);
        const out = [];
        const unknown = [];
        for (let i = 0; i < s.length;) {
            let hit = 0;
            for (let n = Math.min(IPA_MAX, s.length - i); n > 0; n--) if (IPA_TABLE.has(s.substr(i, n))) { hit = n; break; }
            if (!hit) { unknown.push(s[i]); i++; continue; }
            out.push(...IPA_TABLE.get(s.substr(i, hit)));
            i += hit;
        }
        if (unknown.length) out.unknown = unknown;
        return out;
    }

    // The unstressed prefix of a German word, or ''. Not be/ge + i or e (bei-, gei-, Beere); the rest must hold a
    // full vowel once a final -e/-en/-er/-el-type ending is removed (gehen, Erde, besser: no prefix).
    function unstressedPrefix(word) {
        const w = String(word).normalize('NFC').toLowerCase();
        if (NO_PREFIX.has(w) || w.startsWith('gegen')) return ''; // Gegenstand, Gegenteil, gegenüber
        for (const p of PREFIXES) {
            if (!w.startsWith(p)) continue;
            const rest = w.slice(p.length);
            if (p.endsWith('e') && /^[ie]/.test(rest)) return ''; // bei-, gei-, Beere, Beet
            const at = rest.search(VOWEL_LETTER);
            const lead = at < 0 ? rest : rest.slice(0, at);
            if (lead.length > 1 && !ONSET.test(lead)) return '';
            return FULL_VOWEL.test(rest.replace(SCHWA_ENDING, '')) ? p : '';
        }
        return '';
    }

    // ---- suffixes (amended 2026-12-16) ----------------------------------------------------------------
    // A final suffix, with an optional inflection, is transcribed apart from its stem so the stem's end meets the '#'
    // rules (Freiheit, Mädchen, Verständnis). Suffix phones are fixed, in the notation of ipaToPhones(): '*' marks a long
    // vowel, 'RX-' the glide, '!' a primary stress. A suffix takes the primary stress only when it carries a '!'.
    const phoneList = (s) => (s ? s.split(' ') : []);
    const INFL = { '': '', e: 'AH', en: 'AH N', er: 'RX', es: 'AH S', em: 'AH M', s: 'S' };
    const INFL_NIS = Object.assign({ se: 'AH', ses: 'AH S' }, INFL);
    const INFL_BAR = { '': 'RX-', e: 'R AH', en: 'R AH N', er: 'R RX', es: 'R AH S', em: 'R AH M', s: 'RX- S' };
    const INFL_IER = { '': 'RX-', e: 'R AH', en: 'R AH N', t: 'R T', te: 'R T AH', ten: 'R T AH N', st: 'R S T' };
    // [ending, phones, inflections, stem must not end in, stem must hold a vowel]
    const SUFFIXES = [
        ['heit', 'HH AY* T', INFL], ['keit', 'K AY* T', INFL], ['schaft', 'SH AA F T', INFL], ['lich', 'L IH XX', INFL],
        ['ling', 'L IH NG', INFL], ['nis', 'N IH S', INFL_NIS], ['sam', 'Z AA* M', INFL], ['bar', 'B AA*', INFL_BAR],
        ['los', 'L OW* S', INFL], ['tum', 'T UW* M', INFL], ['lein', 'L AY* N', INFL], ['chen', 'XX AH N', INFL],
        ['tion', 'T S Y !OW* N', { '': '', en: 'AH N', s: 'S' }],
        ['ität', 'IH T !EH* T', { '': '', en: 'AH N' }],
        ['ier', '!IY*', INFL_IER],
    ];
    // Suffixes that start with a vowel: the stem's last consonant is not final (Klavier keeps its v).
    const OPEN = new Set(['ier', 'ität']);
    const CHEN_AFTER = /[bdfgkpt]$/;
    const IER_NOT_AFTER = /[ae]$/;
    const SUFFIX_FORMS = [];
    for (const [key, phones, infl] of SUFFIXES) {
        for (const [ending, extra] of Object.entries(infl)) {
            SUFFIX_FORMS.push({ key, text: key + ending, ending, phones: phoneList(phones).concat(phoneList(extra)), open: OPEN.has(key) });
        }
    }
    SUFFIX_FORMS.sort((a, b) => b.text.length - a.text.length);
    const isPrefixText = (t) => PREFIXES.indexOf(t) >= 0;

    // The last suffix of w (a stem with a vowel that is not a bare prefix), or null.
    function lastSuffix(w) {
        if (/^datums?$/.test(w)) return null;
        for (const f of SUFFIX_FORMS) {
            if (!w.endsWith(f.text) || w.length === f.text.length) continue;
            const stem = w.slice(0, w.length - f.text.length);
            if (!VOWEL_LETTER.test(stem) || isPrefixText(stem)) continue;
            if (stem.endsWith(f.key.charAt(0)) && f.key !== 'tion') continue; // zwil|ling, ten|nis: the doubled letter belongs to the stem
            if (f.key === 'chen' && !CHEN_AFTER.test(stem)) continue;
            if (f.key === 'ier' && (IER_NOT_AFTER.test(stem) || (f.ending === '' && stem.endsWith('t')))) continue; // feiern; Haustier
            return { stem, phones: f.phones, open: f.open };
        }
        return null;
    }

    const isNucleus = (p) => p !== 'RX-' && VOWEL_BASE.has(p.replace(/^!/, '').replace(/[*-]$/, ''));

    // phones from ipaToPhones() plus fixed suffix phones; prefixLen = number of unstressed prefix syllables (0 or 1);
    // tailLen = number of nuclei in the suffixes (they never take the primary stress unless marked '!').
    // Primary 1 on the first nucleus after the prefix, moving past a schwa; other long vowels and
    // diphthongs 2; the rest 0. The glide RX- becomes RX with no digit (plan 0 D10). Before a '!' stress the
    // long vowels are 0 (Station, Klavier).
    function addStress(phones, prefixLen, tailLen) {
        const nuclei = [];
        phones.forEach((p, i) => { if (isNucleus(p)) nuclei.push(i); });
        const forced = phones.findIndex((p) => p.charAt(0) === '!');
        const room = Math.max(1, nuclei.length - (tailLen || 0));
        let t = Math.max(0, Math.min(prefixLen || 0, room - 1));
        while (t + 1 < room && phones[nuclei[t]] === 'AH') t++;
        const target = forced >= 0 ? forced : (nuclei.length ? nuclei[t] : -1);
        const res = phones.map((raw, i) => {
            const p = raw.replace(/^!/, '');
            const base = p.replace(/[*-]$/, '');
            if (!VOWEL_BASE.has(base)) return base;
            if (p === 'RX-') return 'RX';
            if (i === target) return base + '1'; // also a lone schwa (ge, be, e): every word keeps one primary stress
            if (base === 'AH' && !p.endsWith('*')) return 'AH0';
            return base + (p.endsWith('*') && !(forced >= 0 && i < forced) ? '2' : '0');
        });
        if (phones.unknown) res.unknown = phones.unknown.slice();
        return res;
    }

    // rulesJson: the de-rules.json text or its parsed object.
    function createGerman(rulesJson) {
        const data = typeof rulesJson === 'string' ? JSON.parse(rulesJson) : rulesJson;
        if (!data || data.schema !== 1 || !Array.isArray(data.map) || !Array.isArray(data.pre) || !Array.isArray(data.post)) {
            throw new Error('de-rules: unsupported data');
        }
        const map = new Map();
        for (const [k, v] of data.map) map.set(String(k).normalize('NFD'), String(v).normalize('NFD'));
        const maxKey = Math.max(1, ...[...map.keys()].map((k) => k.length));
        const compile = (list) => list.map(([re, b]) => ({ rx: new RegExp(String(re).normalize('NFD'), 'g'), b: String(b).normalize('NFD') }));
        const pre = compile(data.pre);
        const post = compile(data.post);
        const fixed = new Map(Object.entries(data.words || {}).map(([k, v]) => [String(k).normalize('NFC').toLowerCase(), String(v).split(' ')]));
        const apply = (rules, s) => {
            for (const r of rules) {
                s = s.replace(r.rx, (...args) => {
                    const g = args[args.length - 1];
                    return (g.X || '') + r.b + (g.Y || '');
                });
            }
            return s;
        };
        function ipa(text) {
            const s = apply(pre, String(text).toLowerCase().normalize('NFD'));
            let out = '';
            for (let i = 0; i < s.length;) {
                let hit = 0;
                for (let n = Math.min(maxKey, s.length - i); n > 0; n--) if (map.has(s.substr(i, n))) { hit = n; break; }
                if (hit) { out += map.get(s.substr(i, hit)); i += hit; } else { out += s[i]; i++; }
            }
            return apply(post, out).normalize('NFC');
        }
        // The word list first (final phones). Otherwise: an unstressed prefix, the stem and its suffixes are transcribed as
        // separate words, so '#' rules see the stem start and end. result.ipa shows fixed suffix phones in brackets.
        function word(w) {
            const lw = String(w).normalize('NFC').toLowerCase();
            if (fixed.has(lw)) return { ipa: '', phones: fixed.get(lw).slice() };
            const p = unstressedPrefix(lw);
            let stem = lw.slice(p.length);
            const tails = [];
            let open = false;
            // after an open suffix (-ier, -ität) the stem is a verb or noun stem: no further split (modernis|ier)
            for (let hit = lastSuffix(stem); hit; hit = open ? null : lastSuffix(stem)) { tails.unshift(hit.phones); stem = hit.stem; open = !!hit.open; }
            let sIpa = open ? ipa(stem + 'e') : ipa(stem);
            if (open && sIpa.endsWith(SCHWA)) sIpa = sIpa.slice(0, -1);
            const parts = (p ? [ipa(p)] : []).concat(sIpa);
            const text = parts.join('') + tails.map((t) => '[' + t.join(' ') + ']').join('');
            const phones = [];
            const unknown = [];
            for (const part of parts) {
                const ph = ipaToPhones(part);
                phones.push(...ph);
                if (ph.unknown) unknown.push(...ph.unknown);
            }
            if (unknown.length) phones.unknown = unknown;
            const tailLen = tails.reduce((n, t) => n + t.filter(isNucleus).length, 0);
            for (const t of tails) phones.push(...t);
            return { ipa: text, phones: addStress(phones, p ? 1 : 0, tailLen) };
        }
        return Object.freeze({ word });
    }

    return Object.freeze({
        VERSION,
        CMUD: Object.freeze({ decode, index }),
        openDictionary,
        DICT_ID,
        nrlWord,
        NRL_RULE_COUNT,
        createGerman,
        IPA_TABLE,
        ipaToPhones,
        unstressedPrefix,
        addStress,
    });
});
