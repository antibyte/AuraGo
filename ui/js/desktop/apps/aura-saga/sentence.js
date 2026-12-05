/* AuraSaga sentence: readable command sentences, exact-sentence matching, meta words and input resolution. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_INPUT = 200;
    const MAX_MANY = 4;
    const META_IDS = ['inventory', 'journal', 'save', 'load', 'menu', 'help', 'again'];
    const FOLD = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue' };
    const WITH_FORM = { use: 'use_with', give: 'give', look: 'look_with', take: 'take_with', talk: 'talk_with' };
    const DOT = ' ' + String.fromCharCode(0xb7) + ' ';

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function isNospace(lang) {
        return !!lang && !!lang.lex && lang.lex.mode === 'nospace';
    }

    // lexicon.normalise, then the umlaut fold of parser.js (space languages only; nospace drops the spaces).
    function norm(lang, text) {
        const t = SG.lexicon.normalise(text, lang && lang.lex);
        if (isNospace(lang)) return t.replace(/ /g, '');
        return t.replace(/[äöü]/g, function (c) { return FOLD[c]; });
    }

    // Ids have the form verb, verb:target, verb:target>item, go:dir, slot:s+i, slot:s-i, topic:x, choose:x.
    function split(id) {
        const out = { verb: null, target: null, with: null, dir: null, slot: null, item: null, op: null, topic: null, choice: null };
        if (typeof id !== 'string' || !id) return out;
        const colon = id.indexOf(':');
        if (colon < 0) {
            out.verb = id;
            return out;
        }
        const verb = id.slice(0, colon);
        const rest = id.slice(colon + 1);
        out.verb = verb;
        if (verb === 'go') {
            out.dir = rest;
        } else if (verb === 'topic') {
            out.topic = rest;
        } else if (verb === 'choose') {
            out.choice = rest;
        } else if (verb === 'slot') {
            const m = /^([^+-]+)([+-])(.+)$/.exec(rest);
            if (m) {
                out.slot = m[1];
                out.op = m[2] === '+' ? 'put' : 'remove';
                out.item = m[3];
            }
        } else {
            const gt = rest.indexOf('>');
            out.target = gt < 0 ? rest : rest.slice(0, gt);
            out.with = gt < 0 ? null : rest.slice(gt + 1);
        }
        return out;
    }

    function listOf(ctx) {
        if (ctx && Array.isArray(ctx.commands)) return ctx.commands;
        if (!ctx || !ctx.pack || !ctx.state) return [];
        return SG.commands.list(ctx.pack, ctx.state);
    }

    function withList(ctx, commands, names) {
        return { pack: ctx.pack, state: ctx.state, lang: ctx.lang, commands: commands, names: names || ctx.names || null };
    }

    function cmdOf(ctx, command) {
        if (command !== null && typeof command === 'object' && typeof command.id === 'string') return command;
        const found = typeof command === 'string' ? SG.commands.find(listOf(ctx), command) : null;
        return found || { id: typeof command === 'string' ? command : '' };
    }

    function tpl(ctx, key, params) {
        return SG.words.ui(ctx.lang, ctx.pack, 'cmd.' + key, params);
    }

    function nameKey(ctx, kind, id) {
        return SG.pack.textKey(ctx.pack, kind, id, 'name');
    }

    // First alternative of a name key as written (null when the table has no such key).
    function nameOrNull(ctx, kind, id) {
        const text = SG.text.lookup(ctx.lang.tables, nameKey(ctx, kind, id));
        const first = typeof text === 'string' ? text.split('|')[0].trim() : '';
        return first || null;
    }

    function bareName(ctx, kind, id) {
        const n = nameOrNull(ctx, kind, id);
        return SG.words.bare(ctx.lang, n === null ? id : n);
    }

    // The entity kind of a target id: the command's own kind, else the first pack table that knows the id.
    function kindOf(ctx, cmd, id) {
        if (cmd && typeof cmd.kind === 'string') return cmd.kind;
        if (hasOwn(ctx.pack.people, id)) return 'person';
        if (hasOwn(ctx.pack.things, id)) return 'thing';
        return 'item';
    }

    function slotItemName(ctx, slot, item) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'slot', slot + '.' + item));
    }

    function slotName(ctx, slot) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'slot', slot));
    }

    // ---- go sentences -------------------------------------------------------------------------

    function phrasesOf(lex) {
        const out = [];
        function add(list) { (list || []).forEach(function (p) { out.push(p); }); }
        add(lex.go);
        Object.keys(lex.dirs || {}).forEach(function (d) { add(lex.dirs[d]); });
        Object.keys(lex.verbs || {}).forEach(function (v) { add(lex.verbs[v]); });
        return out;
    }

    function holdsPhrase(lang, text, phrase) {
        const t = norm(lang, text);
        const p = norm(lang, phrase);
        if (!p) return false;
        if (isNospace(lang)) return t.indexOf(p) >= 0;
        return (' ' + t + ' ').indexOf(' ' + p + ' ') >= 0;
    }

    function entityAlts(ctx, kind, id) {
        const out = [];
        [nameKey(ctx, kind, id), SG.pack.textKey(ctx.pack, kind, id, 'alias')].forEach(function (key) {
            const text = SG.text.lookup(ctx.lang.tables, key);
            if (typeof text === 'string') text.split('|').forEach(function (a) { if (a.trim()) out.push(a.trim()); });
        });
        return out;
    }

    // The destination name may stand for a go command only when it is unique among the listed exits, equals no
    // visible entity name and holds no direction, go or verb word of the lexicon.
    function goToOk(ctx, list, placeName) {
        const lang = ctx.lang;
        const want = norm(lang, placeName);
        if (!want) return false;
        let same = 0;
        const seen = Object.create(null);
        list.forEach(function (c) {
            if (c.verb === 'go' && typeof c.to === 'string') {
                const n = nameOrNull(ctx, 'place', c.to);
                if (n !== null && norm(lang, SG.words.bare(lang, n)) === want) same += 1;
            }
            [[c.kind, c.target], ['item', c.with]].forEach(function (pair) {
                const kind = pair[0];
                const id = pair[1];
                if (typeof kind !== 'string' || typeof id !== 'string' || seen[kind + ':' + id]) return;
                seen[kind + ':' + id] = true;
                const clash = entityAlts(ctx, kind, id).some(function (a) {
                    return norm(lang, a) === want || norm(lang, SG.words.bare(lang, a)) === want;
                });
                if (clash) same += 2;
            });
        });
        if (same !== 1) return false;
        return !phrasesOf(lang.lex || {}).some(function (p) { return holdsPhrase(lang, placeName, p); });
    }

    function dirLabel(ctx, dir) {
        return SG.words.ui(ctx.lang, ctx.pack, 'dir.' + dir) || dir;
    }

    function goSentence(ctx, cmd, parts) {
        const dir = parts.dir;
        if (SG.DIRS.indexOf(dir) < 0) {
            const exit = nameOrNull(ctx, 'exit', dir);
            if (exit !== null) return tpl(ctx, 'go_exit', { exit: SG.words.bare(ctx.lang, exit) });
        }
        let to = typeof cmd.to === 'string' ? cmd.to : null;
        if (to === null) {
            const found = SG.commands.find(listOf(ctx), cmd.id);
            to = found && typeof found.to === 'string' ? found.to : null;
        }
        const place = to === null ? null : nameOrNull(ctx, 'place', to);
        if (place !== null) {
            const bare = SG.words.bare(ctx.lang, place);
            if (goToOk(ctx, listOf(ctx), bare)) return tpl(ctx, 'go_to', { place: bare });
        }
        return tpl(ctx, 'go_dir', { dir: dirLabel(ctx, dir) });
    }

    // ---- labels of topics and choices -----------------------------------------------------------

    function firstAlt(text) {
        return typeof text === 'string' ? SG.util.plainLine(text.split('|')[0], MAX_INPUT) : '';
    }

    function fromNames(ctx, kind, id) {
        const names = ctx.names;
        if (!Array.isArray(names)) return '';
        for (let i = 0; i < names.length; i += 1) {
            const n = names[i];
            if (n && n.kind === kind && n.id === id && Array.isArray(n.names) && n.names.length) return firstAlt(n.names[0]);
        }
        return '';
    }

    function topicLabel(ctx, id) {
        const given = fromNames(ctx, 'topic', id);
        if (given) return given;
        const person = ctx.state && ctx.state.talk ? ctx.state.talk.person : null;
        const tree = person && hasOwn(ctx.pack.people, person) ? ctx.pack.people[person].dialogue : null;
        if (!tree) return '';
        return firstAlt(SG.text.lookup(ctx.lang.tables, SG.pack.textKey(ctx.pack, 'topic', tree, id, 'label')));
    }

    function choiceLabel(ctx, id) {
        const given = fromNames(ctx, 'choice', id);
        if (given) return given;
        const beat = ctx.state && ctx.state.beat ? ctx.state.beat.id : null;
        if (!beat) return '';
        return firstAlt(SG.text.lookup(ctx.lang.tables, SG.pack.textKey(ctx.pack, 'beat', beat, 'choice', id)));
    }

    // ---- build ----------------------------------------------------------------------------------

    function isStoryVerb(ctx, verb) {
        return hasOwn(ctx.pack.story.verbs, verb);
    }

    function storyVerbName(ctx, verb) {
        return SG.words.bare(ctx.lang, SG.words.name(ctx.lang, ctx.pack, 'verb', verb));
    }

    function targetSentence(ctx, cmd, parts) {
        const verb = parts.verb;
        const target = bareName(ctx, kindOf(ctx, cmd, parts.target), parts.target);
        const item = parts.with ? bareName(ctx, 'item', parts.with) : null;
        if (isStoryVerb(ctx, verb)) {
            const v = storyVerbName(ctx, verb);
            if (item !== null) return tpl(ctx, 'verb_with', { verb: v, target: target, item: item });
            return tpl(ctx, 'verb_target', { verb: v, target: target });
        }
        if (item !== null) return hasOwn(WITH_FORM, verb) ? tpl(ctx, WITH_FORM[verb], { target: target, item: item }) : '';
        if (verb === 'look') return tpl(ctx, 'look_at', { target: target });
        if (verb === 'take' || verb === 'use' || verb === 'talk') return tpl(ctx, verb, { target: target });
        return '';
    }

    function build(ctx, command) {
        if (!ctx || !ctx.pack || !ctx.lang) return '';
        const cmd = cmdOf(ctx, command);
        const parts = split(cmd.id);
        const verb = parts.verb;
        if (verb === 'look' && parts.target === null) return tpl(ctx, 'look');
        if (verb === 'leave') return tpl(ctx, 'leave');
        if (verb === 'go') return goSentence(ctx, cmd, parts);
        if (verb === 'topic') return topicLabel(ctx, parts.topic);
        if (verb === 'choose') return choiceLabel(ctx, parts.choice);
        if (verb === 'slot') {
            if (!parts.slot) return '';
            const params = { item: slotItemName(ctx, parts.slot, parts.item), slot: slotName(ctx, parts.slot) };
            return tpl(ctx, parts.op === 'put' ? 'slot_put' : 'slot_remove', params);
        }
        if (parts.target !== null) return targetSentence(ctx, cmd, parts);
        if (isStoryVerb(ctx, verb)) return tpl(ctx, 'verb', { verb: storyVerbName(ctx, verb) });
        return '';
    }

    // The sentence while a verb waits for its targets; a missing part shows as the gap sign.
    // picks hold { kind, id } entries (or bare ids, whose kind the pack tells).
    function pending(ctx, verb, picks) {
        if (!ctx || !ctx.pack || !ctx.lang || typeof verb !== 'string') return '';
        const gap = SG.words.ui(ctx.lang, ctx.pack, 'cmd.gap');
        let target = null;
        let item = null;
        (Array.isArray(picks) ? picks : []).forEach(function (p) {
            const id = typeof p === 'string' ? p : (p && typeof p.id === 'string' ? p.id : null);
            if (id === null) return;
            const kind = p && typeof p === 'object' && typeof p.kind === 'string' ? p.kind : kindOf(ctx, null, id);
            if (kind === 'item') {
                if (item === null) item = bareName(ctx, 'item', id);
            } else if (target === null) {
                target = bareName(ctx, kind, id);
            }
        });
        const t = target === null ? gap : target;
        const i = item === null ? gap : item;
        if (isStoryVerb(ctx, verb)) {
            const v = storyVerbName(ctx, verb);
            if (item !== null) return tpl(ctx, 'verb_with', { verb: v, target: t, item: i });
            return tpl(ctx, 'verb_target', { verb: v, target: t });
        }
        if (verb === 'give') return tpl(ctx, 'give', { target: t, item: i });
        if (verb === 'use') return item !== null ? tpl(ctx, 'use_with', { target: t, item: i }) : tpl(ctx, 'use', { target: t });
        if (verb === 'look') return tpl(ctx, 'look_at', { target: t });
        if (verb === 'take' || verb === 'talk') return tpl(ctx, verb, { target: t });
        return '';
    }

    function verbLabel(ctx, verb) {
        if (isStoryVerb(ctx, verb)) return storyVerbName(ctx, verb);
        return SG.words.ui(ctx.lang, ctx.pack, 'verb.' + verb);
    }

    // The short text of a button: destination, verb, item or topic label.
    function labelOf(ctx, command) {
        if (!ctx || !ctx.pack || !ctx.lang) return '';
        const cmd = cmdOf(ctx, command);
        const parts = split(cmd.id);
        const verb = parts.verb;
        if (verb === 'look' && parts.target === null) return SG.words.ui(ctx.lang, ctx.pack, 'verb.look_around');
        if (verb === 'leave') return SG.words.ui(ctx.lang, ctx.pack, 'talk.leave');
        if (verb === 'topic') return topicLabel(ctx, parts.topic);
        if (verb === 'choose') return choiceLabel(ctx, parts.choice);
        if (verb === 'slot') return parts.slot ? slotItemName(ctx, parts.slot, parts.item) : '';
        if (verb === 'go') {
            const dir = parts.dir;
            if (SG.DIRS.indexOf(dir) < 0) {
                const exit = nameOrNull(ctx, 'exit', dir);
                if (exit !== null) return exit;
            }
            const to = typeof cmd.to === 'string' ? cmd.to : null;
            const place = to === null ? null : nameOrNull(ctx, 'place', to);
            return place !== null ? place : dirLabel(ctx, dir);
        }
        if (parts.target !== null) {
            const base = verbLabel(ctx, verb);
            return parts.with ? base + DOT + SG.words.name(ctx.lang, ctx.pack, 'item', parts.with) : base;
        }
        return verbLabel(ctx, verb);
    }

    // ---- matching and resolving -----------------------------------------------------------------

    // Ids of the commands whose shown sentence equals the input.
    function matches(ctx, input, commands) {
        const want = norm(ctx.lang, typeof input === 'string' ? input : '');
        if (!want) return [];
        const full = withList(ctx, commands);
        const ids = [];
        commands.forEach(function (c) {
            if (!c || typeof c.id !== 'string') return;
            const s = build(full, c);
            if (s && norm(ctx.lang, s) === want && ids.indexOf(c.id) < 0) ids.push(c.id);
        });
        return ids;
    }

    function match(ctx, input, commands) {
        const list = Array.isArray(commands) ? commands : listOf(ctx);
        const ids = matches(ctx, input, list);
        return ids.length === 1 ? ids[0] : null;
    }

    function meta(lang, input) {
        const want = norm(lang, typeof input === 'string' ? input : '');
        if (!want) return null;
        for (let i = 0; i < META_IDS.length; i += 1) {
            const raw = lang && lang.ui ? lang.ui['saga.ui.meta.' + META_IDS[i]] : null;
            if (typeof raw !== 'string') continue;
            const hit = raw.split('|').some(function (alt) {
                const a = norm(lang, alt);
                return a !== '' && a === want;
            });
            if (hit) return META_IDS[i];
        }
        return null;
    }

    function resolve(ctx, input, commands, names) {
        if (typeof input !== 'string' || !input.trim()) return { kind: 'none', why: 'empty' };
        if (input.length > MAX_INPUT) return { kind: 'none', why: 'long' };
        if (!norm(ctx.lang, input)) return { kind: 'none', why: 'empty' };
        const metaId = meta(ctx.lang, input);
        if (metaId) return { kind: 'meta', id: metaId };
        const list = Array.isArray(commands) ? commands : listOf(ctx);
        const nameList = Array.isArray(names) ? names : SG.commands.names(ctx.pack, ctx.state, ctx.lang.tables);
        const shown = matches(withList(ctx, list, nameList), input, list);
        if (shown.length === 1) return { kind: 'one', id: shown[0], via: 'match' };
        if (shown.length > 1) return { kind: 'many', ids: shown.slice(0, MAX_MANY) };
        const r = SG.parser.parse(input, ctx.lang.lex, list, nameList);
        if (r.kind === 'one') return { kind: 'one', id: r.id, via: 'parser' };
        if (r.kind === 'many') return { kind: 'many', ids: r.ids.slice() };
        return { kind: 'none', why: 'parse' };
    }

    SG.sentence = { build: build, pending: pending, labelOf: labelOf, match: match, meta: meta, resolve: resolve, split: split };
})(typeof window !== 'undefined' ? window : globalThis);
