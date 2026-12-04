/* AuraSaga commands: the commands that are valid right now and the names the parser matches. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function costOf(cost) {
        return cost ? SG.util.clone(cost) : null;
    }

    function payable(pack, state, cost) {
        return !cost || !!SG.rules.canPay(pack, state, cost);
    }

    // The first case whose condition holds and whose `with` equals withItem (null: a case without an item).
    function firstCase(pack, state, cases, withItem) {
        if (!Array.isArray(cases)) return null;
        const want = withItem || null;
        for (let i = 0; i < cases.length; i += 1) {
            const c = cases[i];
            if ((c.with || null) !== want) continue;
            if (SG.rules.test(pack, state, c.when, NO_CTX)) return c;
        }
        return null;
    }

    function verbsOf(pack, kind, id) {
        const table = kind === 'thing' ? pack.things : pack.people;
        return hasOwn(table, id) && table[id].verbs ? table[id].verbs : {};
    }

    function casesOf(verbs, verb) {
        return hasOwn(verbs, verb) && Array.isArray(verbs[verb]) ? verbs[verb] : [];
    }

    // Verbs after `look` for a target: base verbs in SG.BASE_VERBS order, then story verbs that take a target.
    function verbOrder(pack, kind) {
        const out = SG.BASE_VERBS.filter((v) => v !== 'look' && !(kind === 'person' && v === 'talk'));
        Object.keys(pack.story.verbs).forEach((v) => {
            if (pack.story.verbs[v].target !== 'none' && out.indexOf(v) < 0) out.push(v);
        });
        return out;
    }

    // A plain `look:<target>` is always enabled and costs nothing; every other case command carries its case cost.
    function caseCommand(pack, state, kind, id, verb, c, withItem) {
        const plainLook = verb === 'look' && !withItem;
        const cost = c && !plainLook ? costOf(c.cost) : null;
        const cmd = { id: verb + ':' + id, verb: verb, target: id, kind: kind, cost: cost, enabled: payable(pack, state, cost) };
        if (withItem) {
            cmd.id += '>' + withItem;
            cmd.with = withItem;
        }
        return cmd;
    }

    function exitCommands(pack, state, add) {
        const exits = SG.world.exits(pack, state, state.place) || [];
        const ordered = [];
        SG.DIRS.forEach((dir) => {
            exits.forEach((e) => { if (e.dir === dir) ordered.push(e); });
        });
        exits.forEach((e) => { if (SG.DIRS.indexOf(e.dir) < 0) ordered.push(e); });
        ordered.forEach((e) => {
            const cost = costOf(e.cost);
            const open = !!SG.world.isOpen(pack, state, e.to);
            add({ id: 'go:' + e.dir, verb: 'go', dir: e.dir, to: e.to, cost: cost, enabled: open && payable(pack, state, cost) });
        });
    }

    // `look:<id>` always, then every other verb with a matching case that needs no item.
    function targetCommands(pack, state, kind, id, add) {
        const verbs = verbsOf(pack, kind, id);
        add(caseCommand(pack, state, kind, id, 'look', firstCase(pack, state, casesOf(verbs, 'look'), null), null));
        verbOrder(pack, kind).forEach((verb) => {
            const c = firstCase(pack, state, casesOf(verbs, verb), null);
            if (c) add(caseCommand(pack, state, kind, id, verb, c, null));
        });
    }

    // `<verb>:<target>><item>` for every carried item that has a matching case of that verb.
    function withCommands(pack, state, kind, id, add) {
        const verbs = verbsOf(pack, kind, id);
        const carried = Array.isArray(state.items) ? state.items : [];
        ['look'].concat(verbOrder(pack, kind)).forEach((verb) => {
            const cases = casesOf(verbs, verb);
            cases.forEach((c) => {
                if (!c.with || carried.indexOf(c.with) < 0) return;
                const hit = firstCase(pack, state, cases, c.with);
                if (hit) add(caseCommand(pack, state, kind, id, verb, hit, c.with));
            });
        });
    }

    // Cases of a story verb without a target live under the pseudo thing of the same id (never placed).
    function storyCases(pack, verb) {
        return hasOwn(pack.things, verb) ? casesOf(pack.things[verb].verbs || {}, verb) : [];
    }

    // `<verb>` is listed exactly while one of its cases matches.
    function storyCommands(pack, state, add) {
        Object.keys(pack.story.verbs).forEach((verb) => {
            if (pack.story.verbs[verb].target !== 'none') return;
            const c = firstCase(pack, state, storyCases(pack, verb), null);
            if (!c) return;
            const cost = costOf(c.cost);
            add({ id: verb, verb: verb, cost: cost, enabled: payable(pack, state, cost) });
        });
    }

    function slotCommands(pack, state, add) {
        Object.keys(pack.story.slots).forEach((slotId) => {
            const slot = pack.story.slots[slotId];
            const content = state.slots && Array.isArray(state.slots[slotId]) ? state.slots[slotId] : [];
            const pool = Array.isArray(slot.pool) ? slot.pool : [];
            pool.forEach((item) => {
                if (content.indexOf(item) >= 0) {
                    add({ id: 'slot:' + slotId + '-' + item, verb: 'slot', slot: slotId, item: item, op: 'remove', cost: null, enabled: true });
                } else if (state.flags && state.flags['found_' + item]) {
                    add({ id: 'slot:' + slotId + '+' + item, verb: 'slot', slot: slotId, item: item, op: 'put', cost: null,
                        enabled: content.length < slot.cap });
                }
            });
        });
    }

    function chooseCommands(pack, state, add) {
        const beatId = state.beat ? state.beat.id : null;
        if (!hasOwn(pack.beats, beatId)) return;
        const choices = Array.isArray(pack.beats[beatId].choices) ? pack.beats[beatId].choices : [];
        choices.forEach((choice) => {
            if (!SG.rules.test(pack, state, choice.when, NO_CTX)) return;
            const cost = costOf(choice.cost);
            add({ id: 'choose:' + choice.id, verb: 'choose', choice: choice.id, cost: cost, enabled: payable(pack, state, cost) });
        });
    }

    function talkCommands(pack, state, add) {
        SG.dialogue.topics(pack, state, state.talk.person).forEach((t) => {
            add({ id: 'topic:' + t.id, verb: 'topic', topic: t.id, cost: t.cost, enabled: t.enabled });
        });
        add({ id: 'leave', verb: 'leave', cost: null, enabled: true });
    }

    function find(list, id) {
        if (!Array.isArray(list) || typeof id !== 'string') return null;
        for (let i = 0; i < list.length; i += 1) {
            if (list[i] && list[i].id === id) return list[i];
        }
        return null;
    }

    function list(pack, state) {
        const out = [];
        if (!state || state.ending) return out;
        const add = (cmd) => {
            if (!find(out, cmd.id)) out.push(cmd);
        };
        if (state.beat) {
            chooseCommands(pack, state, add);
            return out;
        }
        if (state.talk) {
            talkCommands(pack, state, add);
            return out;
        }
        exitCommands(pack, state, add);
        add({ id: 'look', verb: 'look', cost: null, enabled: true });
        const view = SG.world.view(pack, state);
        const things = Array.isArray(view.things) ? view.things : [];
        const people = Array.isArray(view.people) ? view.people : [];
        things.forEach((id) => targetCommands(pack, state, 'thing', id, add));
        people.forEach((id) => {
            add({ id: 'talk:' + id, verb: 'talk', target: id, kind: 'person', cost: null, enabled: true });
            targetCommands(pack, state, 'person', id, add);
        });
        (Array.isArray(state.items) ? state.items : []).forEach((item) => {
            add({ id: 'look:' + item, verb: 'look', target: item, kind: 'item', cost: null, enabled: true });
        });
        things.forEach((id) => withCommands(pack, state, 'thing', id, add));
        people.forEach((id) => withCommands(pack, state, 'person', id, add));
        storyCommands(pack, state, add);
        slotCommands(pack, state, add);
        return out;
    }

    // The first table that holds a string for the key wins; a missing key gives '' (never the key itself).
    function textOf(tables, key) {
        for (let i = 0; i < tables.length; i += 1) {
            const table = tables[i];
            if (table && typeof table[key] === 'string') return table[key];
        }
        return '';
    }

    function split(text) {
        return String(text || '').split('|').map((s) => s.trim()).filter((s) => s.length > 0);
    }

    // Slot commands are button-only in P1 and add no entity.
    function names(pack, state, tables) {
        const tb = Array.isArray(tables) ? tables : [];
        const out = [];
        const done = Object.create(null);
        const key = (...parts) => SG.pack.textKey(pack, ...parts);
        function entity(kind, id, nameKey, aliasKey) {
            if (done[kind + ':' + id]) return;
            done[kind + ':' + id] = true;
            const found = split(textOf(tb, nameKey));
            out.push({ kind: kind, id: id, names: aliasKey ? found.concat(split(textOf(tb, aliasKey))) : found });
        }
        const talkTree = state && state.talk && hasOwn(pack.people, state.talk.person) ? pack.people[state.talk.person].dialogue : null;
        const beatId = state && state.beat ? state.beat.id : null;
        list(pack, state).forEach((cmd) => {
            if (cmd.verb === 'go') {
                if (SG.DIRS.indexOf(cmd.dir) >= 0) entity('exit', cmd.dir, key('place', cmd.to, 'name'), null);
                else entity('exit', cmd.dir, key('exit', cmd.dir, 'name'), key('exit', cmd.dir, 'alias'));
                return;
            }
            if (cmd.verb === 'topic') {
                if (talkTree) entity('topic', cmd.topic, key('topic', talkTree, cmd.topic, 'label'), null);
                return;
            }
            if (cmd.verb === 'choose') {
                if (beatId) entity('choice', cmd.choice, key('beat', beatId, 'choice', cmd.choice), null);
                return;
            }
            if (cmd.verb === 'slot') return;
            if (cmd.target && cmd.kind) entity(cmd.kind, cmd.target, key(cmd.kind, cmd.target, 'name'), key(cmd.kind, cmd.target, 'alias'));
            if (cmd.with) entity('item', cmd.with, key('item', cmd.with, 'name'), key('item', cmd.with, 'alias'));
            if (hasOwn(pack.story.verbs, cmd.verb)) entity('verb', cmd.verb, key('verb', cmd.verb, 'name'), key('verb', cmd.verb, 'alias'));
        });
        return out;
    }

    SG.commands = { list: list, find: find, names: names };
})(typeof window !== 'undefined' ? window : globalThis);
