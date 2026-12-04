/* AuraSaga triggers: rules to quiescence, the beat queue, due windows and the ending. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const NO_CTX = Object.freeze({});
    const MAX_BEATS = 32;

    function hasOwn(obj, key) {
        return !!obj && typeof key === 'string' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function hasEvent(events, type) {
        for (let i = 0; i < events.length; i += 1) {
            if (events[i] && events[i].t === type) return true;
        }
        return false;
    }

    // Rules in file order, repeated until a pass fires nothing. A rule fires at most once per run (`run.fired`);
    // a repeating rule only ticks when `run.repeat` is set.
    function runRules(pack, draft, events, run) {
        let fired = true;
        while (fired) {
            fired = false;
            for (let i = 0; i < pack.rules.length; i += 1) {
                const rule = pack.rules[i];
                const key = 'rule:' + rule.id;
                const once = rule.once !== false;
                if (once ? draft.seen[key] : (!run.repeat || run.fired[rule.id])) continue;
                if (!SG.rules.test(pack, draft, rule.when, NO_CTX)) continue;
                if (once) draft.seen[key] = true;
                else run.fired[rule.id] = true;
                SG.rules.apply(pack, draft, Array.isArray(rule.do) ? rule.do : [], events);
                fired = true;
            }
        }
    }

    function choiceOptions(pack, state, beatId, beat) {
        const out = [];
        const choices = Array.isArray(beat.choices) ? beat.choices : [];
        choices.forEach((choice) => {
            if (!SG.rules.test(pack, state, choice.when, NO_CTX)) return;
            const cost = choice.cost ? SG.util.clone(choice.cost) : null;
            out.push({
                id: choice.id,
                key: SG.pack.textKey(pack, 'beat', beatId, 'choice', choice.id),
                cost: cost,
                enabled: !cost || !!SG.rules.canPay(pack, state, cost)
            });
        });
        return out;
    }

    // Marks the beat seen, emits its lines and music cue, applies `do`; offered choices make it wait.
    function playBeat(pack, draft, events, beatId) {
        if (!hasOwn(pack.beats, beatId)) return;
        const beat = pack.beats[beatId];
        draft.seen['beat:' + beatId] = true;
        const lines = typeof beat.lines === 'number' ? beat.lines : 0;
        for (let n = 1; n <= lines; n += 1) {
            events.push({ t: 'text', key: SG.pack.textKey(pack, 'beat', beatId, n) });
        }
        if (beat.scene && beat.scene.music) events.push({ t: 'cue', kind: 'music', id: beat.scene.music });
        SG.rules.apply(pack, draft, Array.isArray(beat.do) ? beat.do : [], events);
        if (draft.ending) return;
        const options = choiceOptions(pack, draft, beatId, beat);
        if (options.some((o) => o.enabled)) {
            draft.beat = { id: beatId };
            events.push({ t: 'choices', beat: beatId, options: options });
        }
    }

    // Due windows in file order; enter windows also need the current place in `at`.
    function due(pack, state, wantEnter, wantPhase) {
        const out = [];
        if (!wantEnter && !wantPhase) return out;
        const records = state.windows && typeof state.windows === 'object' ? state.windows : {};
        Object.keys(pack.windows).forEach((id) => {
            const spec = pack.windows[id];
            const trig = spec.trigger || 'enter';
            if (trig === 'enter' ? !wantEnter : (trig !== 'phase' || !wantPhase)) return;
            if (trig === 'enter' && (Array.isArray(spec.at) ? spec.at : []).indexOf(state.place) < 0) return;
            const rec = hasOwn(records, id) ? records[id] : null;
            const played = rec && typeof rec.played === 'number' ? rec.played : 0;
            if (played >= (typeof spec.instances === 'number' ? spec.instances : 1)) return;
            if (played > 0 && rec && typeof rec.last === 'number' && state.turns - rec.last < (spec.cooldown || 0)) return;
            if (!SG.rules.test(pack, state, spec.when, NO_CTX)) return;
            out.push({ id: id, instance: played + 1 });
        });
        return out;
    }

    // 'start' checks both trigger kinds, 'enter' and 'phase' their own; 'command' alone opens nothing.
    function windowsDue(pack, state, trigger) {
        const kind = trigger && trigger.kind;
        return due(pack, state, kind === 'start' || kind === 'enter', kind === 'start' || kind === 'phase');
    }

    // Works on a draft: steps 4a-4d of the turn order.
    function run(pack, draft, events, trigger) {
        const kind = trigger && typeof trigger.kind === 'string' ? trigger.kind : 'command';
        if (!draft.seen || typeof draft.seen !== 'object') draft.seen = {};
        if (!Array.isArray(draft.queue)) draft.queue = [];
        const record = { fired: {}, repeat: kind === 'command' };
        runRules(pack, draft, events, record);
        let beats = 0;
        while (draft.queue.length > 0 && !draft.beat && !draft.ending && beats < MAX_BEATS) {
            beats += 1;
            playBeat(pack, draft, events, draft.queue.shift());
            runRules(pack, draft, events, record);
        }
        const pending = Array.isArray(draft.pending) ? draft.pending : [];
        const wantEnter = kind === 'start' || kind === 'enter' || hasEvent(events, 'place') || pending.indexOf('enter') >= 0;
        const wantPhase = kind === 'start' || kind === 'phase' || hasEvent(events, 'phase') || pending.indexOf('phase') >= 0;
        if (draft.ending) {
            draft.pending = [];
        } else if (draft.beat || draft.talk) {
            draft.pending = (wantEnter ? ['enter'] : []).concat(wantPhase ? ['phase'] : []);
        } else {
            draft.pending = [];
            if (!hasEvent(events, 'window')) {
                const list = due(pack, draft, wantEnter, wantPhase);
                if (list.length > 0) events.push({ t: 'window', id: list[0].id, instance: list[0].instance });
            }
        }
        if (draft.ending) {
            draft.talk = null;
            draft.beat = null;
            if (!hasEvent(events, 'ending')) events.push({ t: 'ending', id: draft.ending });
        }
    }

    SG.triggers = { run: run, windowsDue: windowsDue };
})(typeof window !== 'undefined' ? window : globalThis);
