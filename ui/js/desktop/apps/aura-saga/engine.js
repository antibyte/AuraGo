/* AuraSaga engine: start, apply and applyOption, the pure turn function over a private draft. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});
    const CHRONICLE_MAX = 12;
    const CHRONICLE_CHARS = 140;

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    // A refusal returns the input state itself: same content, `turns` unchanged.
    function refusal(state, why, key) {
        return { state: state, events: [{ t: 'refuse', why: why, key: key || 'saga.ui.refuse.' + why }] };
    }

    // The first case whose condition holds and whose `with` equals withItem (null: a case without an item).
    function firstCase(pack, state, cases, withItem) {
        const want = withItem || null;
        for (let i = 0; i < cases.length; i += 1) {
            const c = cases[i];
            if ((c.with || null) !== want) continue;
            if (SG.rules.test(pack, state, c.when, NO_CTX)) return c;
        }
        return null;
    }

    function casesOf(pack, kind, id, verb) {
        const table = kind === 'thing' ? pack.things : pack.people;
        if (!hasOwn(table, id)) return [];
        const verbs = table[id].verbs || {};
        return hasOwn(verbs, verb) && Array.isArray(verbs[verb]) ? verbs[verb] : [];
    }

    function isStoryVerb(pack, cmd) {
        return !cmd.target && hasOwn(pack.story.verbs, cmd.verb) && pack.story.verbs[cmd.verb].target === 'none';
    }

    function disabled(pack, state, cmd) {
        if (cmd.verb === 'go' && !SG.world.isOpen(pack, state, cmd.to)) {
            return refusal(state, 'closed', SG.pack.textKey(pack, 'place', cmd.to, 'closed'));
        }
        if (cmd.verb === 'slot' && cmd.op === 'put') return refusal(state, 'full');
        return refusal(state, 'cost');
    }

    // Decides on the state before the turn (before the cost) what a listed command does.
    function planOf(pack, state, cmd) {
        if (cmd.verb === 'topic') return { kind: 'topic', before: state };
        if (cmd.verb === 'go' || cmd.verb === 'leave' || cmd.verb === 'slot') return { kind: cmd.verb };
        if (cmd.verb === 'choose') {
            const beatId = state.beat ? state.beat.id : null;
            const choices = hasOwn(pack.beats, beatId) && Array.isArray(pack.beats[beatId].choices) ? pack.beats[beatId].choices : [];
            for (let i = 0; i < choices.length; i += 1) {
                if (choices[i].id === cmd.choice) return { kind: 'choose', choice: choices[i] };
            }
            return { refuse: 'unknown' };
        }
        if (cmd.id === 'look') return { kind: 'look' };
        if (cmd.kind === 'item') return { kind: 'item' };
        if (cmd.kind === 'person' && cmd.verb === 'talk') return { kind: 'talk' };
        if (cmd.kind === 'thing' || cmd.kind === 'person') {
            const found = firstCase(pack, state, casesOf(pack, cmd.kind, cmd.target, cmd.verb), cmd.with || null);
            if (!found && cmd.verb !== 'look') return { refuse: 'target' };
            return { kind: 'case', owner: cmd.kind, target: cmd.target, found: found };
        }
        if (isStoryVerb(pack, cmd)) {
            const found = firstCase(pack, state, casesOf(pack, 'thing', cmd.verb, cmd.verb), null);
            return found ? { kind: 'case', owner: 'thing', target: cmd.verb, found: found } : { refuse: 'unknown' };
        }
        return { refuse: 'unknown' };
    }

    // A person speaks the text of its own cases, but not the text of a look at it.
    function runCase(pack, draft, cmd, plan, events) {
        const found = plan.found;
        if (found) SG.rules.apply(pack, draft, Array.isArray(found.do) ? found.do : [], events);
        const say = found && found.say ? found.say : 'default';
        const event = { t: 'text', key: SG.pack.textKey(pack, plan.owner, plan.target, cmd.verb, say) };
        if (plan.owner === 'person' && cmd.verb !== 'look') event.speaker = plan.target;
        events.push(event);
    }

    function topicsEvent(pack, draft, person) {
        return { t: 'topics', person: person, options: SG.dialogue.topics(pack, draft, person) };
    }

    function execute(pack, draft, cmd, plan, events) {
        const person = draft.talk ? draft.talk.person : null;
        switch (plan.kind) {
            case 'go':
                SG.world.enter(pack, draft, cmd.to, events);
                break;
            case 'look':
                events.push({ t: 'text', key: SG.world.view(pack, draft).descKey });
                break;
            case 'item':
                events.push({ t: 'text', key: SG.pack.textKey(pack, 'item', cmd.target, 'look') });
                break;
            case 'case':
                runCase(pack, draft, cmd, plan, events);
                break;
            case 'talk': {
                draft.talk = { person: cmd.target };
                events.push({ t: 'talk', person: cmd.target, on: true });
                const greeting = SG.dialogue.greet(pack, draft, cmd.target);
                if (greeting) events.push({ t: 'text', key: greeting, speaker: cmd.target });
                events.push(topicsEvent(pack, draft, cmd.target));
                break;
            }
            case 'topic':
                SG.dialogue.say(pack, draft, person, cmd.topic, events, plan.before);
                if (draft.talk && !draft.ending) events.push(topicsEvent(pack, draft, draft.talk.person));
                break;
            case 'leave':
                draft.talk = null;
                events.push({ t: 'talk', person: person, on: false });
                break;
            case 'choose':
                draft.beat = null;
                SG.rules.apply(pack, draft, Array.isArray(plan.choice.do) ? plan.choice.do : [], events);
                break;
            case 'slot': {
                const ref = { slot: cmd.slot, id: cmd.item };
                SG.rules.apply(pack, draft, [cmd.op === 'put' ? { slotPut: ref } : { slotRemove: ref }], events);
                break;
            }
            default:
                break;
        }
    }

    // Uses director.chronicle when it is loaded; otherwise the same rule: at most 12 entries of 140 characters.
    function chronicle(draft, fact) {
        const director = SG.director;
        if (director && typeof director.chronicle === 'function') {
            director.chronicle(draft, fact);
            return;
        }
        const text = SG.util.plainLine(fact, CHRONICLE_CHARS);
        if (!text) return;
        if (!Array.isArray(draft.chronicle)) draft.chronicle = [];
        draft.chronicle.push(text);
        while (draft.chronicle.length > CHRONICLE_MAX) draft.chronicle.shift();
    }

    function start(pack, seed) {
        const draft = SG.util.clone(SG.state.initial(pack, seed));
        const events = [];
        const begin = pack.story.start || {};
        if (!Array.isArray(draft.queue)) draft.queue = [];
        SG.world.enter(pack, draft, begin.place || draft.place, events);
        if (begin.beat && draft.queue.indexOf(begin.beat) < 0) draft.queue.push(begin.beat);
        SG.triggers.run(pack, draft, events, { kind: 'start' });
        return { state: draft, events: events };
    }

    function apply(pack, state, command) {
        const id = typeof command === 'string' ? command : (command && typeof command.id === 'string' ? command.id : '');
        const cmd = SG.commands.find(SG.commands.list(pack, state), id);
        if (!cmd) return refusal(state, 'unknown');
        if (!cmd.enabled) return disabled(pack, state, cmd);
        const plan = planOf(pack, state, cmd);
        if (plan.refuse) return refusal(state, plan.refuse);
        const draft = SG.util.clone(state);
        const events = [];
        draft.turns = (typeof draft.turns === 'number' ? draft.turns : 0) + 1;
        if (cmd.cost) SG.rules.pay(pack, draft, cmd.cost, events);
        execute(pack, draft, cmd, plan, events);
        SG.triggers.run(pack, draft, events, { kind: 'command' });
        return { state: draft, events: events };
    }

    function applyOption(pack, state, windowId, choice) {
        if (!hasOwn(pack.windows, windowId)) return refusal(state, 'unknown');
        const spec = pack.windows[windowId];
        const pick = choice && typeof choice === 'object' ? choice : {};
        if (state.ending) return refusal(state, 'unknown');
        const prior = state.windows && hasOwn(state.windows, windowId) ? state.windows[windowId] : null;
        const done = prior && typeof prior.played === 'number' ? prior.played : 0;
        if (done >= (typeof spec.instances === 'number' ? spec.instances : 1)) return refusal(state, 'unknown');
        const draft = SG.util.clone(state);
        const events = [];
        if (!draft.windows || typeof draft.windows !== 'object') draft.windows = {};
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        const rec = hasOwn(draft.windows, windowId) ? draft.windows[windowId] : null;
        const played = rec && typeof rec.played === 'number' ? rec.played : 0;
        draft.windows[windowId] = { played: played + 1, last: draft.turns };
        draft.seen['window:' + windowId] = true;
        if (typeof pick.fallback === 'string' && SG.util.isId(pick.fallback)) {
            draft.seen['fallback:' + windowId + '.' + pick.fallback] = true;
        }
        if (typeof pick.bundle === 'string' && hasOwn(spec.bundles, pick.bundle)) {
            SG.rules.apply(pack, draft, spec.bundles[pick.bundle], events);
        }
        if (typeof pick.fact === 'string' && pick.fact.trim()) chronicle(draft, pick.fact);
        SG.triggers.run(pack, draft, events, { kind: 'option' });
        return { state: draft, events: events };
    }

    // The persona of the person in talk mode, or null when there is none.
    function personaOf(pack, state) {
        const person = state.talk && typeof state.talk.person === 'string' ? state.talk.person : null;
        if (!person || !hasOwn(pack.people, person)) return null;
        const ref = pack.people[person].ai;
        const persons = pack.ai && pack.ai.persons;
        return typeof ref === 'string' && hasOwn(persons, ref) ? { person: person, persona: persons[ref] } : null;
    }

    // Applies the outcome of a free-talk reply: a talk bundle (once per person and run) and/or the end of the talk.
    function applyTalk(pack, state, result) {
        if (state.ending) return refusal(state, 'unknown');
        const found = personaOf(pack, state);
        if (!found) return refusal(state, 'unknown');
        const res = result && typeof result === 'object' ? result : {};
        const bundles = found.persona.talkBundles;
        const bundle = typeof res.bundle === 'string' && hasOwn(bundles, res.bundle) ? res.bundle : null;
        const seenKey = bundle ? 'talk:' + found.person + '.' + bundle : null;
        const bundleDue = !!bundle && !(state.seen && state.seen[seenKey]);
        const ends = res.end === true;
        if (!bundleDue && !ends) return { state: state, events: [] };
        const draft = SG.util.clone(state);
        const events = [];
        if (bundleDue) {
            if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
            draft.seen[seenKey] = true;
            SG.rules.apply(pack, draft, Array.isArray(bundles[bundle]) ? bundles[bundle] : [], events);
        }
        if (ends && draft.talk) {
            draft.talk = null;
            events.push({ t: 'talk', person: found.person, on: false });
        }
        SG.triggers.run(pack, draft, events, { kind: 'option' });
        return { state: draft, events: events };
    }

    SG.engine = { start: start, apply: apply, applyOption: applyOption, applyTalk: applyTalk };
})(typeof window !== 'undefined' ? window : globalThis);
