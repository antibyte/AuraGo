/* AuraSaga parser: deterministic free text to one command, up to four candidates or none. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_MANY = 4;
    const MAX_INPUT = 400;
    const MIN_STEM = 3;
    const FOLD = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue' };

    function none() {
        return { kind: 'none' };
    }

    function fold(s) {
        return s.replace(/[äöü]/g, function (c) { return FOLD[c]; });
    }

    function context(lex) {
        const space = lex.mode !== 'nospace';
        const stop = Object.create(null);
        (lex.stop || []).forEach(function (w) { stop[space ? fold(w) : w] = true; });
        const suffix = (lex.suffix || []).map(fold).filter(Boolean);
        return { space: space, stop: stop, suffix: suffix };
    }

    // Space mode: folded words without stopwords (all words when nothing else is left).
    // Nospace mode: single characters; particles are dropped by the matching pass below.
    function units(ctx, text) {
        if (!ctx.space) return Array.from(text.replace(/ /g, ''));
        const all = fold(text).split(' ').filter(Boolean);
        const kept = all.filter(function (w) { return !ctx.stop[w]; });
        return kept.length ? kept : all;
    }

    // A unit matches a word exactly or, in space mode, as the word plus one listed ending.
    function same(ctx, unit, word) {
        if (unit === word) return true;
        if (!ctx.space || word.length < MIN_STEM || unit.length <= word.length || unit.indexOf(word) !== 0) return false;
        return ctx.suffix.indexOf(unit.slice(word.length)) >= 0;
    }

    function alts(list) {
        const out = [];
        (Array.isArray(list) ? list : []).forEach(function (s) {
            String(s).split('|').forEach(function (part) {
                const w = SG.lexicon.normalise(part);
                if (w) out.push(w);
            });
        });
        return out;
    }

    // Longest match first over unused units. Phrases with the same text share one span; a tag of
    // null (a nospace particle) consumes its units without producing a hit.
    function scan(ctx, input, phrases) {
        const groups = Object.create(null);
        const order = [];
        phrases.forEach(function (p) {
            const u = units(ctx, p.text);
            if (!u.length) return;
            const key = u.join(' ');
            let g = groups[key];
            if (!g) {
                g = groups[key] = { units: u, size: key.length, tags: [], real: false };
                order.push(g);
            }
            g.tags.push(p.tag);
            if (p.tag) g.real = true;
        });
        order.sort(function (a, b) {
            return (b.units.length - a.units.length) || (b.size - a.size) || ((b.real ? 1 : 0) - (a.real ? 1 : 0));
        });
        const used = input.map(function () { return false; });
        const hits = [];
        order.forEach(function (g) {
            const n = g.units.length;
            for (let i = 0; i + n <= input.length; i += 1) {
                let ok = true;
                for (let j = 0; ok && j < n; j += 1) ok = !used[i + j] && same(ctx, input[i + j], g.units[j]);
                if (!ok) continue;
                for (let j = 0; j < n; j += 1) used[i + j] = true;
                g.tags.forEach(function (tag) { if (tag) hits.push({ tag: tag, at: i }); });
                i += n - 1;
            }
        });
        return hits.sort(function (a, b) { return a.at - b.at; });
    }

    function refs(commands) {
        const r = { thing: Object.create(null), person: Object.create(null), item: Object.create(null),
            exit: Object.create(null), verb: Object.create(null) };
        commands.forEach(function (c) {
            if (c.verb === 'go' && typeof c.dir === 'string') r.exit[c.dir] = true;
            if (typeof c.target === 'string' && r[c.kind] && c.kind !== 'exit' && c.kind !== 'verb') r[c.kind][c.target] = true;
            if (typeof c.with === 'string') r.item[c.with] = true;
            if (typeof c.verb === 'string') r.verb[c.verb] = true;
        });
        return r;
    }

    function phrases(lex, commands, names) {
        const out = [];
        function add(list, tag) {
            (list || []).forEach(function (w) { out.push({ text: w, tag: tag }); });
        }
        add(lex.lookAround, { type: 'around' });
        Object.keys(lex.verbs || {}).forEach(function (v) { add(lex.verbs[v], { type: 'verb', id: v }); });
        add(lex.go, { type: 'go' });
        Object.keys(lex.dirs || {}).forEach(function (d) { add(lex.dirs[d], { type: 'exit', id: d }); });
        const r = refs(commands);
        names.forEach(function (n) {
            if (!n || typeof n.id !== 'string') return;
            if (n.kind === 'verb' && r.verb[n.id]) add(alts(n.names), { type: 'verb', id: n.id });
            else if (n.kind === 'exit' && r.exit[n.id]) add(alts(n.names), { type: 'exit', id: n.id });
            else if ((n.kind === 'thing' || n.kind === 'person' || n.kind === 'item') && r[n.kind][n.id]) {
                add(alts(n.names), { type: 'ent', kind: n.kind, id: n.id });
            }
        });
        if (lex.mode === 'nospace') add(lex.stop, null);
        return out;
    }

    function resultOf(ids, commands) {
        const want = Object.create(null);
        ids.forEach(function (id) { want[id] = true; });
        const found = [];
        commands.forEach(function (c) {
            if (want[c.id] && found.indexOf(c.id) < 0) found.push(c.id);
        });
        if (found.length === 1) return { kind: 'one', id: found[0] };
        if (found.length >= 2 && found.length <= MAX_MANY) return { kind: 'many', ids: found };
        return none();
    }

    function resolve(hits, commands) {
        const known = Object.create(null);
        commands.forEach(function (c) { known[c.id] = true; });
        let around = false;
        let go = false;
        const verbs = [];
        const exits = [];
        const ents = [];
        hits.forEach(function (h) {
            const t = h.tag;
            if (t.type === 'around') around = true;
            else if (t.type === 'go') go = true;
            else if (t.type === 'verb') { if (verbs.indexOf(t.id) < 0) verbs.push(t.id); }
            else if (t.type === 'exit') { if (exits.indexOf(t.id) < 0) exits.push(t.id); }
            else if (!ents.some(function (e) { return e.kind === t.kind && e.id === t.id; })) ents.push(t);
        });
        const want = [];
        if (around && !ents.length) {
            want.push('look');
        } else if (verbs.length) {
            verbs.forEach(function (v) {
                if (!ents.length) { want.push(v); return; }
                const pairs = [];
                ents.forEach(function (a) {
                    ents.forEach(function (b) {
                        const id = v + ':' + a.id + '>' + b.id;
                        if (a !== b && known[id]) pairs.push(id);
                    });
                });
                if (pairs.length) pairs.forEach(function (id) { want.push(id); });
                else ents.forEach(function (e) { want.push(v + ':' + e.id); });
            });
        } else if (exits.length) {
            exits.forEach(function (d) { want.push('go:' + d); });
        } else if (!go) {
            ents.forEach(function (e) { want.push((e.kind === 'person' ? 'talk:' : 'look:') + e.id); });
        }
        return resultOf(want, commands);
    }

    function isChoiceList(commands) {
        return commands.every(function (c) {
            return c.id === 'leave' || c.id.indexOf('topic:') === 0 || c.id.indexOf('choose:') === 0;
        });
    }

    function labelsOf(commands, names) {
        const out = [];
        commands.forEach(function (c) {
            if (c.id === 'leave') return;
            const kind = c.id.indexOf('topic:') === 0 ? 'topic' : 'choice';
            const key = c.id.slice(c.id.indexOf(':') + 1);
            names.forEach(function (n) {
                if (n && n.kind === kind && (n.id === key || n.id === c.id)) {
                    alts(n.names).forEach(function (text) { out.push({ id: c.id, text: text }); });
                }
            });
        });
        return out;
    }

    function containsAll(ctx, input, flat, text) {
        if (!ctx.space) {
            return text.split(' ').filter(Boolean).every(function (part) { return flat.indexOf(part) >= 0; });
        }
        return units(ctx, text).every(function (w) {
            return input.some(function (u) { return same(ctx, u, w); });
        });
    }

    // Every unit of the input occurs in the label (nospace: the input is a substring of the label).
    function keywordIn(ctx, input, flat, text) {
        const words = units(ctx, text);
        if (!ctx.space) return words.join('').indexOf(flat) >= 0;
        return input.every(function (u) {
            return words.some(function (w) { return same(ctx, u, w); });
        });
    }

    // Talk mode or a waiting beat: exact label, label words contained, bare number, leave words, keyword.
    function parseChoice(ctx, text, lex, commands, names) {
        const picks = commands.filter(function (c) { return c.id !== 'leave'; });
        const labels = labelsOf(commands, names);
        const input = units(ctx, text);
        const glue = ctx.space ? ' ' : '';
        const flat = input.join(glue);
        let ids = labels.filter(function (l) { return units(ctx, l.text).join(glue) === flat; })
            .map(function (l) { return l.id; });
        if (ids.length) return resultOf(ids, commands);
        ids = labels.filter(function (l) { return containsAll(ctx, input, flat, l.text); })
            .map(function (l) { return l.id; });
        if (ids.length) return resultOf(ids, commands);
        if (/^[0-9]+$/.test(text)) {
            const n = parseInt(text, 10);
            return n >= 1 && n <= picks.length ? { kind: 'one', id: picks[n - 1].id } : none();
        }
        const canLeave = commands.some(function (c) { return c.id === 'leave'; });
        const bye = (lex.leave || []).map(function (w) { return { text: w, tag: { type: 'leave' } }; });
        if (canLeave && scan(ctx, input, bye).length) return { kind: 'one', id: 'leave' };
        if (!input.length || (!ctx.space && input.length < 2)) return none();
        ids = labels.filter(function (l) { return keywordIn(ctx, input, flat, l.text); })
            .map(function (l) { return l.id; });
        return ids.length ? resultOf(ids, commands) : none();
    }

    function parse(input, lex, commands, names) {
        const list = (Array.isArray(commands) ? commands : []).filter(function (c) {
            return c && typeof c.id === 'string' && c.id;
        });
        if (!lex || !list.length || typeof input !== 'string' || input.length > MAX_INPUT) return none();
        const text = SG.lexicon.normalise(input, lex);
        if (!text) return none();
        const ctx = context(lex);
        const nameList = Array.isArray(names) ? names : [];
        if (isChoiceList(list)) return parseChoice(ctx, text, lex, list, nameList);
        return resolve(scan(ctx, units(ctx, text), phrases(lex, list, nameList)), list);
    }

    SG.parser = { parse: parse };
})(typeof window !== 'undefined' ? window : globalThis);
