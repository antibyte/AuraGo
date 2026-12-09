/* AuraSaga text: text lookup across locale tables, inline marker segments and word counts. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MARKER = /\{(meter|record|name):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]/;
    const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function lookup(tables, key) {
        const list = Array.isArray(tables) ? tables : [tables];
        for (let i = 0; i < list.length; i++) {
            const t = list[i];
            if (hasOwn(t, key) && typeof t[key] === 'string') return t[key];
        }
        return null;
    }

    function pushText(out, v) {
        if (!v) return;
        const last = out[out.length - 1];
        if (last && last.t === 'text') last.v += v;
        else out.push({ t: 'text', v: v });
    }

    function wordSeg(pack, state, tables, set, id) {
        const members = hasOwn(pack.story.sets, set) ? pack.story.sets[set] : null;
        if (!members || members.indexOf(id) < 0) return null;
        const learned = hasOwn(state.sets, set) && Array.isArray(state.sets[set]) ? state.sets[set] : [];
        const known = learned.indexOf(id) >= 0;
        const gloss = known ? lookup(tables, SG.pack.textKey(pack, 'set', set, id, 'gloss')) : null;
        return { t: 'word', set: set, id: id, known: known, v: gloss !== null ? gloss : id };
    }

    function markerSeg(m, ctx) {
        const pack = ctx.pack;
        const state = ctx.state || {};
        const tables = ctx.tables || [];
        if (m[3] !== undefined) return wordSeg(pack, state, tables, m[3], m[4]);
        const kind = m[1];
        const arg = m[2];
        if (kind === 'meter') {
            if (!hasOwn(pack.story.meters, arg) || !hasOwn(state.meters, arg) || typeof state.meters[arg] !== 'number') return null;
            return { t: 'meter', id: arg, v: String(state.meters[arg]) };
        }
        if (kind === 'record') {
            if (!hasOwn(pack.story.records, arg)) return null;
            const variant = hasOwn(state.records, arg) ? state.records[arg] : null;
            const wording = typeof variant === 'string' ? lookup(tables, SG.pack.textKey(pack, 'record', arg, variant)) : null;
            return { t: 'record', entry: arg, v: wording === null ? '' : wording };
        }
        const dot = arg.indexOf('.');
        if (dot <= 0 || dot === arg.length - 1) return null;
        const nameKind = arg.slice(0, dot);
        const nameId = arg.slice(dot + 1);
        const name = lookup(tables, SG.pack.textKey(pack, nameKind, nameId, 'name'));
        return { t: 'name', kind: nameKind, id: nameId, v: name !== null ? name : nameId };
    }

    function segments(source, ctx) {
        const text = typeof source === 'string' ? source : '';
        const c = ctx || {};
        const out = [];
        const re = new RegExp(MARKER.source, 'g');
        let last = 0;
        let m = re.exec(text);
        while (m !== null) {
            const seg = c.pack ? markerSeg(m, c) : null;
            if (seg) {
                pushText(out, text.slice(last, m.index));
                out.push(seg);
                last = re.lastIndex;
            }
            m = re.exec(text);
        }
        pushText(out, text.slice(last));
        return out;
    }

    // An unknown word never prints its member id: it reads as opts.unknown (default an ellipsis).
    function plain(segs, opts) {
        const unknown = opts && typeof opts.unknown === 'string' ? opts.unknown : String.fromCharCode(0x2026);
        return (Array.isArray(segs) ? segs : []).map((s) => {
            if (!s) return '';
            if (s.t === 'word' && !s.known) return unknown;
            return s.v === undefined || s.v === null ? '' : String(s.v);
        }).join('');
    }

    function wordCount(text) {
        const s = typeof text === 'string' ? text.trim() : '';
        if (!s) return 0;
        let n = 0;
        s.split(/\s+/).forEach((tok) => {
            if (!tok) return;
            n += CJK.test(tok) ? Math.ceil(Array.from(tok).length / 2) : 1;
        });
        return n;
    }

    SG.text = { lookup: lookup, segments: segments, plain: plain, wordCount: wordCount };
})(typeof window !== 'undefined' ? window : globalThis);
