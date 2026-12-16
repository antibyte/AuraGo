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

    // ---- phone set --------------------------------------------------------------------------------------
    const PHONES = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'B', 'CH', 'D', 'DH', 'EH', 'ER', 'EY', 'F', 'G', 'HH',
        'IH', 'IY', 'JH', 'K', 'L', 'M', 'N', 'NG', 'OW', 'OY', 'P', 'R', 'S', 'SH', 'T', 'TH', 'UH', 'UW', 'V', 'W', 'Y', 'Z',
        'ZH', 'UE', 'OE', 'XX', 'RX']);
    const VOWELS = Object.freeze(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);
    const PHONE_SET = new Set(PHONES);
    const VOWEL_SET = new Set(VOWELS);
    const baseOf = (p) => String(p).replace(/[0-2]$/, '');
    const isVowel = (p) => VOWEL_SET.has(baseOf(p));
    const stressOf = (p) => (/[0-2]$/.test(p) ? Number(p.slice(-1)) : 0);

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
        return /^\d{4}$/.test(s) && ((s >= '1100' && s <= '1999') || (s >= '2010' && s <= '2099'));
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
        if (!/^\d+$/.test(s)) throw new Error('not a digit string: ' + s);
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
        return /^\d{4}$/.test(s) && s >= '1100' && s <= '1999';
    }
    // The morphemes of a German number; ' ' marks a word break (around Million/Millionen).
    function deNumberParts(digits, opts) {
        const s = String(digits);
        if (!/^\d+$/.test(s)) throw new Error('not a digit string: ' + s);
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

    // ---- tokenizer and parse (Task 6) ----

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
    });
});
