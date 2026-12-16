// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: text front end (plan 0 section 4d). The internal phone set, maximal-onset
// syllables, English and German number words, letter names, the lyric tokenizer and parse().
// parse() resolves words through SynthStudioSpeechLexicon, which must be loaded first.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechText = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;
    const DIGITS = /^\d+$/;
    const YEAR_DIGITS = /^\d{4}$/;

    // ---- phone set --------------------------------------------------------------------------------------
    const PHONES = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH',
        'IH', 'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z',
        'ZH', 'UE', 'OE', 'XX', 'RX']);
    const VOWELS = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);
    const PHONE_SET = new Set(PHONES);
    const VOWEL_SET = new Set(VOWELS);
    const baseOf = (p) => String(p).replace(/[0-2]$/, '');
    const isVowel = (p) => VOWEL_SET.has(baseOf(p));
    const STRESS_DIGIT = /[0-2]$/;
    const stressOf = (p) => (STRESS_DIGIT.test(p) ? Number(p.slice(-1)) : 0);

    // A phone symbol, with a stress digit 0-2 on vowels only.
    function isPhone(symbol) {
        const m = /^([A-Z]+)([0-2]?)$/.exec(String(symbol));
        if (!m || !PHONE_SET.has(m[1])) return false;
        return m[2] === '' || VOWEL_SET.has(m[1]);
    }

    // ---- syllables ----------------------------------------------------------------------------------------
    // Legal onsets: any one consonant except NG, plus these clusters.
    const ONSETS_EN = Object.freeze([
        'P R', 'B R', 'T R', 'D R', 'K R', 'G R', 'F R', 'TH R', 'SH R',
        'P L', 'B L', 'K L', 'G L', 'F L', 'S L',
        'T W', 'D W', 'K W', 'G W', 'S W', 'TH W',
        'P Y', 'B Y', 'F Y', 'V Y', 'K Y', 'G Y', 'M Y', 'HH Y',
        'S P', 'S T', 'S K', 'S M', 'S N', 'S F',
        'S P R', 'S T R', 'S K R', 'S P L', 'S K L', 'S K W', 'S P Y', 'S K Y',
    ]);
    const ONSETS_DE_EXTRA = Object.freeze([
        'SH T', 'SH P', 'SH R', 'SH L', 'SH M', 'SH N', 'SH V', 'SH T R', 'SH P R', 'SH P L',
        'T S', 'T S V', 'P F', 'P F R', 'P F L', 'K N', 'G N', 'K V', 'T S W',
    ]);
    function makeOnsets(...lists) {
        return new Set((lists.length ? lists : [ONSETS_EN]).flat());
    }
    const EN_ONSETS = makeOnsets(ONSETS_EN);
    const DE_ONSETS = makeOnsets(ONSETS_EN, ONSETS_DE_EXTRA);

    function legalOnset(cluster, onsets) {
        if (cluster.length === 0) return true;
        if (cluster.length === 1) return cluster[0] !== 'NG';
        return onsets.has(cluster.join(' '));
    }

    // phones -> [{ onset, nucleus, coda, stress }]. The nucleus is a vowel without its digit; stress is
    // the digit (0 when absent). A digit-less RX right after a vowel is a glide in that vowel's coda.
    // Between two nuclei the longest legal onset tail starts the next syllable. A list without a vowel
    // gives one syllable with nucleus '' (parse() drops it).
    function syllabify(phones, onsets) {
        const set = onsets || EN_ONSETS;
        const list = Array.from(phones);
        const nuc = [];
        list.forEach((p, i) => {
            if (!isVowel(p)) return;
            if (p === 'RX' && i > 0 && isVowel(list[i - 1])) return;
            nuc.push(i);
        });
        if (!nuc.length) return [{ onset: list, nucleus: '', coda: [], stress: 0 }];
        const syl = nuc.map((i) => ({ onset: [], nucleus: baseOf(list[i]), coda: [], stress: stressOf(list[i]) }));
        syl[0].onset = list.slice(0, nuc[0]);
        for (let k = 0; k < nuc.length; k++) {
            let from = nuc[k] + 1;
            const to = k + 1 < nuc.length ? nuc[k + 1] : list.length;
            while (from < to && list[from] === 'RX') syl[k].coda.push(list[from++]);
            const cluster = list.slice(from, to);
            if (k + 1 === nuc.length) { syl[k].coda.push(...cluster); break; }
            let j = 0;
            while (j < cluster.length && !legalOnset(cluster.slice(j), set)) j++;
            syl[k].coda.push(...cluster.slice(0, j));
            syl[k + 1].onset = cluster.slice(j);
        }
        return syl;
    }

    // ---- number words (0 .. 999,999,999; a leading zero or more than 9 digits: digit by digit) -----------
    const EN1 = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
        'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const en99 = (n) => (n < 20 ? EN1[n] : EN10[Math.floor(n / 10)] + (n % 10 ? '-' + EN1[n % 10] : ''));
    const en999 = (n) => {
        const h = Math.floor(n / 100);
        const r = n % 100;
        return [h ? EN1[h] + ' hundred' : '', r || !h ? en99(r) : ''].filter(Boolean).join(' ');
    };
    function enCardinal(n) {
        if (n === 0) return 'zero';
        const m = Math.floor(n / 1e6);
        const k = Math.floor(n / 1e3) % 1000;
        const r = n % 1000;
        return [m ? en999(m) + ' million' : '', k ? en999(k) + ' thousand' : '', r ? en999(r) : ''].filter(Boolean).join(' ');
    }
    // English year form: exactly 4 digits in 1100-1999 or 2010-2099.
    function isEnYear(n) {
        const s = String(n);
        return YEAR_DIGITS.test(s) && ((s >= '1100' && s <= '1999') || (s >= '2010' && s <= '2099'));
    }
    function enYear(n) {
        const hi = Math.floor(n / 100);
        const lo = n % 100;
        if (lo === 0) return en99(hi) + ' hundred';
        return en99(hi) + (lo < 10 ? ' oh ' + EN1[lo] : ' ' + en99(lo));
    }
    // American cardinals without "and"; a hyphen in 21..99.
    function enNumber(digits, opts) {
        const s = String(digits);
        if (!DIGITS.test(s)) throw new Error('not a digit string: ' + s);
        if ((s.length > 1 && s[0] === '0') || s.length > 9) return Array.from(s, (d) => EN1[Number(d)]).join(' ');
        if (!(opts && opts.year === false) && isEnYear(s)) return enYear(Number(s));
        return enCardinal(Number(s));
    }

    const DE1 = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf',
        'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
    const DE10 = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
    function de99(n, last) {
        if (n === 1) return [last ? 'eins' : 'ein'];
        if (n < 20) return [DE1[n]];
        const t = DE10[Math.floor(n / 10)];
        const u = n % 10;
        return u ? [u === 1 ? 'ein' : DE1[u], 'und', t] : [t];
    }
    function de999(n, last, leading) {
        const h = Math.floor(n / 100);
        const r = n % 100;
        const out = [];
        if (h) {
            if (!(h === 1 && leading)) out.push(h === 1 ? 'ein' : DE1[h]);
            out.push('hundert');
        }
        if (r) out.push(...de99(r, last));
        return out;
    }
    // German year form: exactly 4 digits in 1100-1999, read <hi>hundert<lo>.
    function isDeYear(n) {
        const s = String(n);
        return YEAR_DIGITS.test(s) && s >= '1100' && s <= '1999';
    }
    // The morphemes of a German number; ' ' marks a word break (around Million/Millionen).
    function deNumberParts(digits, opts) {
        const s = String(digits);
        if (!DIGITS.test(s)) throw new Error('not a digit string: ' + s);
        if ((s.length > 1 && s[0] === '0') || s.length > 9) return Array.from(s).flatMap((d, i) => (i ? [' ', DE1[Number(d)]] : [DE1[Number(d)]]));
        const n = Number(s);
        if (!(opts && opts.year === false) && isDeYear(s)) {
            const lo = n % 100;
            return [...de99(Math.floor(n / 100), false), 'hundert', ...(lo ? de99(lo, true) : [])];
        }
        if (n === 0) return ['null'];
        const m = Math.floor(n / 1e6);
        const k = Math.floor(n / 1e3) % 1000;
        const r = n % 1000;
        const out = [];
        if (m) out.push(...(m === 1 ? ['eine'] : de999(m, false, true)), ' ', m === 1 ? 'Million' : 'Millionen');
        if (k) {
            if (out.length) out.push(' ');
            out.push(...(k === 1 && !m ? [] : de999(k, false, !m)), 'tausend');
        }
        if (r) {
            if (m && !k) out.push(' ');
            out.push(...de999(r, true, !m && !k));
        }
        return out;
    }
    const deNumber = (digits, opts) => deNumberParts(digits, opts).join('').replace(/ +/g, ' ');

    // ---- letter names (spelling, spec 4.2 item 4) -------------------------------------------------------
    const LETTERS_EN = Object.freeze({
        A: ['EY1'], B: ['B', 'IY1'], C: ['S', 'IY1'], D: ['D', 'IY1'], E: ['IY1'], F: ['EH1', 'F'], G: ['JH', 'IY1'],
        H: ['EY1', 'CH'], I: ['AY1'], J: ['JH', 'EY1'], K: ['K', 'EY1'], L: ['EH1', 'L'], M: ['EH1', 'M'], N: ['EH1', 'N'],
        O: ['OW1'], P: ['P', 'IY1'], Q: ['K', 'Y', 'UW1'], R: ['AA1', 'R'], S: ['EH1', 'S'], T: ['T', 'IY1'], U: ['Y', 'UW1'],
        V: ['V', 'IY1'], W: ['D', 'AH1', 'B', 'AH0', 'L', 'Y', 'UW0'], X: ['EH1', 'K', 'S'], Y: ['W', 'AY1'], Z: ['Z', 'IY1'],
    });
    const LETTERS_DE = Object.freeze({
        A: ['AA1'], B: ['B', 'EY1'], C: ['T', 'S', 'EY1'], D: ['D', 'EY1'], E: ['EY1'], F: ['EH1', 'F'], G: ['G', 'EY1'],
        H: ['HH', 'AA1'], I: ['IY1'], J: ['Y', 'AO1', 'T'], K: ['K', 'AA1'], L: ['EH1', 'L'], M: ['EH1', 'M'], N: ['EH1', 'N'],
        O: ['OW1'], P: ['P', 'EY1'], Q: ['K', 'UW1'], R: ['EH1', 'R'], S: ['EH1', 'S'], T: ['T', 'EY1'], U: ['UW1'],
        V: ['F', 'AW1'], W: ['V', 'EY1'], X: ['IH1', 'K', 'S'], Y: ['UE1', 'P', 'S', 'IY0', 'L', 'AO0', 'N'], Z: ['T', 'S', 'EH1', 'T'],
        [String.fromCodePoint(0xc4)]: ['EH1'], [String.fromCodePoint(0xd6)]: ['OE1'], [String.fromCodePoint(0xdc)]: ['UE1'],
    });

    // ---- tokenizer -----------------------------------------------------------------------------------------
    const LETTER = /[\p{L}\p{M}]/u;
    const RSQUO = String.fromCodePoint(0x2019);
    const MARKS = ',.!?';
    const charLen = (s, i) => (s.codePointAt(i) > 0xffff ? 2 : 1);
    const isLetterAt = (s, i) => i < s.length && LETTER.test(String.fromCodePoint(s.codePointAt(i)));

    function tokenize(text) {
        const s = String(text == null ? '' : text);
        const out = [];
        let i = 0;
        while (i < s.length) {
            const ch = s[i];
            if (ch === '[') {
                const close = s.indexOf(']', i + 1);
                const end = close < 0 ? s.length : close + 1;
                out.push({ kind: 'phones', text: s.slice(i, end), start: i, end });
                i = end;
            } else if (ch >= '0' && ch <= '9') {
                let j = i + 1;
                while (j < s.length && s[j] >= '0' && s[j] <= '9') j++;
                out.push({ kind: 'number', text: s.slice(i, j), start: i, end: j });
                i = j;
            } else if (isLetterAt(s, i)) {
                let j = i + charLen(s, i);
                for (;;) {
                    if (isLetterAt(s, j)) { j += charLen(s, j); continue; }
                    if ((s[j] === "'" || s[j] === RSQUO) && isLetterAt(s, j + 1)) { j += 1; continue; }
                    break;
                }
                out.push({ kind: 'word', text: s.slice(i, j), start: i, end: j });
                i = j;
            } else {
                const kind = MARKS.includes(ch) ? 'mark' : ch === '_' ? 'join' : ch === '~' ? 'melisma' : ch === '-' ? 'break' : null;
                if (kind) out.push({ kind, text: ch, start: i, end: i + 1 });
                i += 1;
            }
        }
        return out;
    }

    // ---- parse helpers ---------------------------------------------------------------------------------------
    function lexicon() {
        const lex = root.SynthStudioSpeechLexicon;
        if (!lex || typeof lex.nrlWord !== 'function') throw new Error('SynthStudioSpeechText: SynthStudioSpeechLexicon is not loaded');
        return lex;
    }
    const plain = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '');
    const letters = (s) => plain(s).toLowerCase().replace(/[^a-z]/g, '');
    const vowelRuns = (s) => (letters(s).match(/[aeiouy]+/g) || []).length;
    const edgeConsonants = (s, atEnd) => (atEnd ? /[^aeiouy]*$/ : /^[^aeiouy]*/).exec(letters(s))[0].length;
    const copySyl = (s) => ({ onset: s.onset.slice(), nucleus: s.nucleus, coda: s.coda.slice(), stress: s.stress });

    // Several syllables -> one: the last nucleus is held, everything before it is onset.
    function collapse(group) {
        if (group.length === 1) return copySyl(group[0]);
        const last = group[group.length - 1];
        const onset = [];
        for (const s of group.slice(0, -1)) {
            onset.push(...s.onset);
            if (s.nucleus) onset.push(s.nucleus);
            onset.push(...s.coda);
        }
        onset.push(...last.onset);
        const stress = group.some((s) => s.stress === 1) ? 1 : group.some((s) => s.stress === 2) ? 2 : 0;
        return { onset, nucleus: last.nucleus, coda: last.coda.slice(), stress };
    }

    // The user's '-' breaks: one syllable per segment, consonants at each break placed by the letters.
    function applyBreaks(syls, parts) {
        const k = parts.length;
        const n = syls.length;
        if (k < 2 || n < k) return null;
        let counts = parts.map((p) => Math.max(1, vowelRuns(p)));
        if (counts.reduce((a, b) => a + b, 0) !== n) counts = parts.map((p, i) => (i < k - 1 ? 1 : n - k + 1));
        const groups = [];
        let at = 0;
        for (const c of counts) { groups.push(syls.slice(at, at + c).map(copySyl)); at += c; }
        for (let i = 0; i + 1 < k; i++) {
            const left = groups[i][groups[i].length - 1];
            const right = groups[i + 1][0];
            let g = 0;
            while (g < left.coda.length && left.coda[g] === 'RX') g++;
            const cluster = left.coda.slice(g).concat(right.onset);
            const lead = edgeConsonants(parts[i + 1], false);
            // a trailing r is part of an ER / RX nucleus, not a consonant that stays left
            const rhotic = (left.nucleus === 'ER' || left.nucleus === 'RX') && /r[^aeiouy]*$/.test(letters(parts[i])) ? 1 : 0;
            const keep = Math.max(0, Math.min(edgeConsonants(parts[i], true) - rhotic, cluster.length - (lead > 0 ? 1 : 0)));
            left.coda = left.coda.slice(0, g).concat(cluster.slice(0, keep));
            right.onset = cluster.slice(keep);
        }
        return groups.map((grp, i) => {
            const s = collapse(grp);
            s.ws = i === 0;
            s.we = i === k - 1;
            return s;
        });
    }

    // One phone list per spoken word -> syllables with word flags; vowelless words give none.
    function wordSyllables(words, onsets) {
        const out = [];
        for (const phones of words) {
            const syls = syllabify(phones, onsets).filter((s) => s.nucleus);
            syls.forEach((s, i) => { s.ws = i === 0; s.we = i === syls.length - 1; out.push(s); });
        }
        return out;
    }

    function englishWord(text, dict) {
        const key = plain(text).split(RSQUO).join("'").toLowerCase();
        const hit = dict ? dict.lookup(key) : null;
        if (hit) return { source: 'dict', phones: hit.slice() };
        return { source: 'nrl', phones: lexicon().nrlWord(key) };
    }

    // German capitals read as letters although they hold a vowel; every other German word in capitals is a word.
    const DE_LETTER_WORDS = new Set(['ABC', 'ADAC', 'AEG', 'AOK', 'ARD', 'CDU', 'CSU', 'EDV', 'EM', 'EU', 'ICE', 'KI', 'LED', 'ORF', 'SOS', 'UKW', 'USA']);

    // Spec 4.2 item 4 (amended 2026-12-16): one capital (English A before a word on the same line is the article, unless a lone capital is next to it: then it is the letter),
    // or 2-4 capitals with no dictionary entry; German: only without a vowel letter or on DE_LETTER_WORDS.
    function spellWord(text, ctx) {
        const word = text.normalize('NFC');
        const chars = Array.from(word);
        if (!chars.length || chars.length > 4 || !/^\p{Lu}+$/u.test(word)) return null;
        const table = ctx.de ? LETTERS_DE : LETTERS_EN;
        if (chars.some((c) => !table[c])) return null;
        if (chars.length === 1 && !ctx.de && word === 'A' && ctx.article) return null;
        if (chars.length > 1 && ctx.de && /[aeiouy]/.test(plain(word).toLowerCase()) && !DE_LETTER_WORDS.has(word)) return null;
        if (chars.length > 1 && !ctx.de && ctx.dict && ctx.dict.lookup(plain(word).toLowerCase())) return null;
        return chars.map((c) => table[c].slice());
    }

    // Each builder returns [unit, syllables with word flags, melisma count after each syllable].
    function wordUnit(segs, mel, ctx) {
        const start = segs[0].start;
        const end = segs[segs.length - 1].end;
        const word = segs.map((s) => s.text).join('');
        const spelled = spellWord(word, ctx);
        let source;
        let words;
        if (spelled) { source = 'spell'; words = spelled; }
        else if (ctx.de) { source = 'de'; words = [ctx.german.word(word).phones.slice()]; }
        else { const w = englishWord(word, ctx.dict); source = w.source; words = [w.phones]; }
        let syls = wordSyllables(words, ctx.onsets);
        let melAt = syls.map(() => 0);
        const grouped = words.length === 1 ? applyBreaks(syls, segs.map((s) => s.text)) : null;
        if (grouped) { syls = grouped; melAt = mel.slice(); }
        else if (syls.length) melAt[syls.length - 1] = mel.reduce((n, m) => n + m, 0);
        const unit = { text: ctx.source.slice(start, end), start, end, source, phones: words.flat(), syllables: syls.map(copySyl), error: null };
        return [unit, syls, melAt];
    }

    function numberUnit(t, ctx) {
        const words = ctx.de
            ? deNumberParts(t.text).filter((p) => p !== ' ').map((p) => ctx.german.word(p).phones.slice())
            : enNumber(t.text).split(/[\s-]+/).filter(Boolean).map((w) => englishWord(w, ctx.dict).phones);
        const syls = wordSyllables(words, ctx.onsets);
        const unit = { text: t.text, start: t.start, end: t.end, source: 'number', phones: words.flat(), syllables: syls.map(copySyl), error: null };
        return [unit, syls, syls.map(() => 0)];
    }

    function inlineUnit(t, ctx) {
        const inner = t.text.replace(/^\[/, '').replace(/\]$/, '');
        const segs = [[]];
        const bad = [];
        for (const piece of inner.split(/\s+/)) {
            for (const part of piece.split(/(-)/)) {
                if (part === '-') { segs.push([]); continue; }
                if (!part) continue;
                const sym = part.toUpperCase();
                if (isPhone(sym)) segs[segs.length - 1].push(sym); else bad.push(part);
            }
        }
        const groups = segs.filter((g) => g.length);
        for (const g of groups) {
            g.forEach((p, i) => {
                if (VOWEL_SET.has(p) && !(p === 'RX' && i > 0 && isVowel(g[i - 1]))) g[i] = p + '0';
            });
        }
        if (!groups.flat().some((p) => /[12]$/.test(p))) {
            for (const g of groups) {
                const i = g.findIndex((p) => /0$/.test(p));
                if (i >= 0) { g[i] = g[i].slice(0, -1) + '1'; break; }
            }
        }
        const phones = groups.flat();
        const unit = { text: t.text, start: t.start, end: t.end, source: 'inline', phones, syllables: [], error: null };
        if (bad.length) { unit.error = { kind: 'phone', bad }; return [unit, [], []]; }
        let syls;
        if (groups.length <= 1) syls = syllabify(phones, ctx.onsets).filter((s) => s.nucleus);
        else {
            syls = [];
            let carry = [];
            for (const g of groups) {
                const part = syllabify(carry.concat(g), ctx.onsets).filter((s) => s.nucleus);
                if (!part.length) { carry = carry.concat(g); continue; }
                carry = [];
                syls.push(collapse(part));
            }
            if (carry.length && syls.length) syls[syls.length - 1].coda.push(...carry);
        }
        syls.forEach((s, i) => { s.ws = i === 0; s.we = i === syls.length - 1; });
        unit.syllables = syls.map(copySyl);
        return [unit, syls, syls.map(() => 0)];
    }

    function markLast(syllables, mark) {
        for (let j = syllables.length - 1; j >= 0; j--) {
            const s = syllables[j];
            if (s.melisma) continue;
            if (!(mark === ',' && s.mark && s.mark !== ',')) s.mark = mark;
            return;
        }
    }

    // ---- parse -------------------------------------------------------------------------------------------------
    // A word token that is one capital letter, the nearest one before (dir -1) or after (dir 1) token i; marks between are skipped.
    // "A B C" is the alphabet, so its A is the letter name and not the article.
    function loneCapital(toks, i, dir) {
        let k = i + dir;
        while (k >= 0 && k < toks.length && toks[k].kind === 'mark') k += dir;
        return k >= 0 && k < toks.length && toks[k].kind === 'word' && /^\p{Lu}$/u.test(toks[k].text);
    }

    // res = { dict, german }. German uses res.german; without it German text takes the English path.
    function parse(text, lang, res) {
        const source = String(text == null ? '' : text);
        const L = lang === 'de' ? 'de' : 'en';
        const r = res || {};
        const german = L === 'de' && r.german ? r.german : null;
        const ctx = { dict: r.dict || null, german, de: !!german, onsets: german ? DE_ONSETS : EN_ONSETS, source };
        const toks = tokenize(source);
        const units = [];
        const sylsOf = [];
        const seq = []; // { unit, k } | { melisma: true, unit? } | { mark }
        let join = false;

        function merge(a, unit, syls, melAt) {
            const A = units[a];
            let melismas = melAt.reduce((n, m) => n + m, 0);
            while (seq.length && (seq[seq.length - 1].unit === a || seq[seq.length - 1].melisma)) if (seq.pop().melisma) melismas++;
            A.end = unit.end;
            A.text = source.slice(A.start, A.end);
            A.phones = A.phones.concat(unit.phones);
            if (unit.error) {
                A.error = { kind: 'phone', bad: unit.error.bad.slice() };
                A.syllables = [];
                sylsOf[a] = [];
                return;
            }
            const one = collapse(sylsOf[a].concat(syls));
            one.ws = true;
            one.we = true;
            sylsOf[a] = [one];
            A.syllables = [copySyl(one)];
            seq.push({ unit: a, k: 0 });
            for (let m = 0; m < melismas; m++) seq.push({ melisma: true, unit: a });
        }
        function add([unit, syls, melAt]) {
            const a = units.length - 1;
            let q = seq.length;
            while (q > 0 && seq[q - 1].melisma) q--; // melismas typed before the '_' stay after the joined syllable
            const last = q > 0 ? seq[q - 1] : null;
            const joinNow = join && a >= 0 && last && last.unit === a;
            join = false;
            if (joinNow) { merge(a, unit, syls, melAt); return; }
            const index = units.length;
            units.push(unit);
            sylsOf.push(syls);
            syls.forEach((s, k) => {
                seq.push({ unit: index, k });
                for (let m = 0; m < (melAt[k] || 0); m++) seq.push({ melisma: true, unit: index });
            });
        }

        // A line break in the text between two tokens (or before the first one) ends a phrase and any '_' join.
        const hasBreak = (from, to) => /[\r\n]/.test(source.slice(from, to));
        let seen = 0;
        for (let i = 0; i < toks.length;) {
            const t = toks[i];
            if (hasBreak(seen, t.start)) { seq.push({ newline: true }); join = false; }
            if (t.kind === 'word') {
                const segs = [t];
                const mel = [0];
                let j = i;
                for (;;) {
                    let k = j + 1;
                    let m = 0;
                    while (k < toks.length && (toks[k].kind === 'break' || toks[k].kind === 'melisma') && toks[k].start === toks[k - 1].end) {
                        if (toks[k].kind === 'melisma') m++;
                        k++;
                    }
                    if (k === j + 1 || k >= toks.length || toks[k].kind !== 'word' || toks[k].start !== toks[k - 1].end) break;
                    mel[mel.length - 1] += m;
                    segs.push(toks[k]);
                    mel.push(0);
                    j = k;
                }
                const next = toks[j + 1];
                const afterJoin = !!next && next.kind === 'join' && next.start === toks[j].end ? toks[j + 2] : null;
                ctx.article = ((!!next && next.kind === 'word' && !hasBreak(toks[j].end, next.start))
                    || (!!afterJoin && afterJoin.kind === 'word' && afterJoin.start === next.end))
                    && !(segs.length === 1 && t.text === 'A' && (loneCapital(toks, i, -1) || loneCapital(toks, j, 1)));
                add(wordUnit(segs, mel, ctx));
                i = j + 1;
            } else if (t.kind === 'number') { add(numberUnit(t, ctx)); i++; }
            else if (t.kind === 'phones') { add(inlineUnit(t, ctx)); i++; }
            else if (t.kind === 'join') { join = true; i++; }
            else if (t.kind === 'mark') { seq.push({ mark: t.text }); join = false; i++; }
            else if (t.kind === 'melisma') { seq.push({ melisma: true }); join = false; i++; }
            else i++;
            seen = toks[Math.min(i, toks.length) - 1].end;
        }

        const syllables = [];
        let phraseEnd = false;
        for (const e of seq) {
            if (e.newline) { phraseEnd = true; continue; }
            if (e.mark) { markLast(syllables, e.mark); continue; }
            if (e.melisma) {
                if (syllables.length) syllables.push({ unit: syllables[syllables.length - 1].unit, melisma: true });
                continue;
            }
            const s = sylsOf[e.unit][e.k];
            if (phraseEnd) { markLast(syllables, ','); phraseEnd = false; }
            syllables.push({ unit: e.unit, onset: s.onset.slice(), nucleus: s.nucleus, coda: s.coda.slice(), stress: s.stress,
                melisma: false, wordStart: !!s.ws, wordEnd: !!s.we, mark: null });
        }
        if (!syllables.length) {
            syllables.push({ unit: -1, onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });
        }
        return { lang: L, units, syllables };
    }

    return Object.freeze({
        VERSION,
        PHONES,
        VOWELS,
        isPhone,
        ONSETS_EN,
        ONSETS_DE_EXTRA,
        makeOnsets,
        syllabify,
        enNumber,
        deNumber,
        isEnYear,
        isDeYear,
        LETTERS_EN,
        LETTERS_DE,
        tokenize,
        parse,
    });
});
