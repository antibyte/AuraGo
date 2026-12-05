/* AuraSaga pacing: engine events to ordered presentation steps with waits, and ending view keys. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const CROSSFADE_MS = 450;
    const CROSSFADE_REDUCED_MS = 120;
    const CARD_MS = 1600;
    const CPS = Object.freeze({ slow: 28, normal: 45, fast: 90, instant: 0 });
    const AFTER_DESC_MS = 500;
    const LINE_BASE_MS = 350;
    const LINE_WORD_MS = 15;
    const LINE_MAX_MS = 1200;
    const SPEAKER_MS = 200;
    const BEFORE_INPUT_MS = 300;
    const MAX_ENDING_LINES = 12;
    const RECEIPTS = ['item', 'learn', 'slot', 'record', 'journal', 'meter'];
    const INPUT_STEPS = ['choices', 'window', 'ending'];

    function own(o, k) {
        return o !== null && typeof o === 'object' && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function wordsOf(lang, key) {
        const text = SG.text.lookup(lang && lang.tables, key);
        return text === null ? 0 : SG.text.wordCount(text);
    }

    function classOf(pack, key, speaker) {
        const prefix = 'saga.' + pack.id + '.';
        const rest = typeof key === 'string' && key.indexOf(prefix) === 0 ? key.slice(prefix.length) : '';
        if (/^place\.[a-z0-9_]+\.(desc|variant\.[a-z0-9_]+)$/.test(rest)) return 'desc';
        const head = rest.split('.')[0];
        if (head === 'beat' || head === 'journal' || head === 'window') return head;
        return speaker ? 'speech' : 'line';
    }

    // Lines that belong together: the lines of one beat, and a greeting or the lines of a topic.
    function groupOf(step) {
        if (step.cls === 'beat') return 'beat';
        return /\.(topic|greet)\.[a-z0-9_.]+$/.test(String(step.key)) ? 'talk' : null;
    }

    // The pause before `step`, given the previous step that took time (a say, a refusal or a heading).
    function pauseMs(step, prev) {
        if (!step) return 0;
        if (INPUT_STEPS.indexOf(step.s) >= 0) return BEFORE_INPUT_MS;
        if (step.s !== 'say' || !prev || prev.s !== 'say') return 0;
        if (prev.cls === 'desc') return AFTER_DESC_MS;
        const group = groupOf(step);
        if (!group || groupOf(prev) !== group) return 0;
        let ms = Math.min(LINE_MAX_MS, LINE_BASE_MS + LINE_WORD_MS * (prev.words || 0));
        if ((prev.speaker || null) !== (step.speaker || null)) ms += SPEAKER_MS;
        return ms;
    }

    function options(list, prefix) {
        return (Array.isArray(list) ? list : []).map(function (o) {
            const enabled = o.enabled !== false;
            return {
                id: prefix + o.id, label: { key: o.key }, cost: o.cost ? SG.util.clone(o.cost) : null,
                enabled: enabled, why: enabled ? null : 'cost'
            };
        });
    }

    function cardKey(pack, lang, ev, prevChapter) {
        const phaseKey = SG.pack.textKey(pack, 'phase', ev.phase, 'name');
        if (SG.words.has(lang, pack, phaseKey)) return phaseKey;
        if (ev.chapter !== prevChapter) return SG.pack.textKey(pack, 'chapter', ev.chapter, 'name');
        return 'saga.ui.phase.passes';
    }

    function markOf(ev) {
        const step = {};
        Object.keys(ev).forEach(function (k) { if (k !== 't') step[k] = ev[k]; });
        step.s = 'mark';
        step.wait = 'none';
        step.t = ev.t;
        return step;
    }

    function stepsFor(pack, lang, ev, o) {
        switch (ev.t) {
            case 'text':
                return [{
                    s: 'say', wait: 'type', key: ev.key, speaker: ev.speaker || null,
                    cls: classOf(pack, ev.key, ev.speaker), words: wordsOf(lang, ev.key)
                }];
            case 'place':
                return [{
                    s: 'heading', wait: 'fade', place: ev.id, variant: ev.variant || null, first: ev.first === true,
                    fadeMs: o.reduced ? CROSSFADE_REDUCED_MS : CROSSFADE_MS
                }];
            case 'meter':
                return [{ s: 'hud', wait: 'none', meter: ev.id, from: ev.from, to: ev.to, pay: false }];
            case 'item': case 'learn': case 'slot': case 'record':
                return [markOf(ev)];
            case 'journal':
                return [markOf(ev), {
                    s: 'say', wait: 'type', key: ev.key, speaker: null, cls: 'journal', words: wordsOf(lang, ev.key)
                }];
            case 'cue':
                return [{ s: 'cue', wait: 'none', kind: ev.kind, id: ev.id }];
            case 'phase':
                return [{
                    s: 'card', wait: 'none', key: cardKey(pack, lang, ev, o.prevChapter), chapter: ev.chapter,
                    phase: ev.phase, ms: CARD_MS
                }];
            case 'talk':
                return [{ s: 'talk', wait: 'none', person: ev.person, on: ev.on === true }];
            case 'topics':
                return [{ s: 'topics', wait: 'input', person: ev.person, options: options(ev.options, 'topic:') }];
            case 'choices':
                return [{ s: 'choices', wait: 'input', beat: ev.beat, options: options(ev.options, 'choose:') }];
            case 'window':
                return [{ s: 'window', wait: 'input', id: ev.id, instance: ev.instance }];
            case 'refuse':
                return [{ s: 'refuse', wait: 'type', why: ev.why, key: ev.key }];
            case 'ending':
                return [{ s: 'ending', wait: 'input', id: ev.id }];
            default:
                return [];
        }
    }

    // Rule 1: the leading meter events that pay the command's cost, one per cost key.
    function takePayment(events, cost) {
        if (!SG.util.isObj(cost)) return { paid: [], rest: events };
        let lead = 0;
        while (lead < events.length && events[lead].t === 'meter') lead += 1;
        const at = [];
        Object.keys(cost).forEach(function (k) {
            for (let i = 0; i < lead; i += 1) {
                if (events[i].id === k && at.indexOf(i) < 0) { at.push(i); break; }
            }
        });
        at.sort(function (a, b) { return a - b; });
        return {
            paid: at.map(function (i) { return events[i]; }),
            rest: events.filter(function (e, i) { return at.indexOf(i) < 0; })
        };
    }

    // Rule 6, and the same for choices and windows: the input event goes last, the events after it move before it.
    function splitInput(events) {
        const ending = events.filter(function (e) { return e.t === 'ending'; })[0] || null;
        const term = ending || events.filter(function (e) { return e.t === 'choices' || e.t === 'window'; })[0] || null;
        if (!term) return { body: events, term: null };
        return {
            term: term,
            body: events.filter(function (e) {
                if (e === term) return false;
                return !(ending && (e.t === 'choices' || e.t === 'window' || e.t === 'ending'));
            })
        };
    }

    // Rule 2: receipts that precede the command's text come after it. A choice has no text of its own.
    function receiptsAfterProse(events, command) {
        if (command && command.verb === 'choose') return events;
        let at = -1;
        for (let i = 0; i < events.length && at < 0; i += 1) {
            if (events[i].t === 'text') at = i;
        }
        if (at <= 0) return events;
        const before = events.slice(0, at);
        const moved = before.filter(function (e) { return RECEIPTS.indexOf(e.t) >= 0; });
        if (!moved.length) return events;
        const kept = before.filter(function (e) { return RECEIPTS.indexOf(e.t) < 0; });
        return kept.concat([events[at]], moved, events.slice(at + 1));
    }

    function beatImageOf(pack, beatId) {
        const beat = own(pack.beats, beatId) ? pack.beats[beatId] : null;
        const image = beat && beat.scene ? beat.scene.image : null;
        return typeof image === 'string' && image ? image : null;
    }

    // The beat id of a beat line key (saga.<story>.beat.<id>.<n>), else null.
    function beatOfLine(pack, key) {
        const prefix = 'saga.' + pack.id + '.beat.';
        if (typeof key !== 'string' || key.indexOf(prefix) !== 0) return null;
        const parts = key.slice(prefix.length).split('.');
        return parts.length === 2 && /^[0-9]+$/.test(parts[1]) ? parts[0] : null;
    }

    function plan(pack, lang, events, opts) {
        const o = opts || {};
        const all = (Array.isArray(events) ? events : []).filter(function (e) { return SG.util.isObj(e) && typeof e.t === 'string'; });
        const pay = takePayment(all, o.command ? o.command.cost : null);
        const split = splitInput(pay.rest);
        const seq = receiptsAfterProse(split.body, o.command || null);
        const shown = Object.create(null);
        const steps = [];
        const image = function (beatId) {
            const id = beatId === null ? null : beatImageOf(pack, beatId);
            if (!id || shown[beatId]) return;
            shown[beatId] = true;
            steps.push({ s: 'stageImage', wait: 'none', image: id });
        };
        pay.paid.forEach(function (e) {
            steps.push({ s: 'hud', wait: 'none', meter: e.id, from: e.from, to: e.to, pay: true });
        });
        seq.forEach(function (ev) {
            if (ev.t === 'text') image(beatOfLine(pack, ev.key));
            stepsFor(pack, lang, ev, o).forEach(function (s) { steps.push(s); });
        });
        if (split.term) {
            if (split.term.t === 'choices') image(split.term.beat);
            stepsFor(pack, lang, split.term, o).forEach(function (s) { steps.push(s); });
        }
        const out = [];
        let prev = null;
        steps.forEach(function (s) {
            const ms = pauseMs(s, prev);
            if (ms > 0) {
                // The pause comes before a picture change that belongs to the next line.
                let at = out.length;
                while (at > 0 && out[at - 1].s === 'stageImage') at -= 1;
                out.splice(at, 0, { s: 'pause', wait: 'pause', ms: ms });
            }
            out.push(s);
            if (s.s === 'say' || s.s === 'refuse' || s.s === 'heading') prev = s;
        });
        return out;
    }

    // The title key and the numbered line keys (1, 2, ...) of an ending that the story table holds.
    function ending(pack, lang, endingId) {
        const lineKeys = [];
        for (let n = 1; n <= MAX_ENDING_LINES; n += 1) {
            const key = SG.pack.textKey(pack, 'ending', endingId, n);
            if (!SG.words.has(lang, pack, key)) break;
            lineKeys.push(key);
        }
        return { titleKey: SG.pack.textKey(pack, 'ending', endingId, 'title'), lineKeys: lineKeys };
    }

    SG.pacing = {
        CROSSFADE_MS: CROSSFADE_MS, CROSSFADE_REDUCED_MS: CROSSFADE_REDUCED_MS, CARD_MS: CARD_MS, CPS: CPS,
        plan: plan, pauseMs: pauseMs, ending: ending
    };
})(typeof window !== 'undefined' ? window : globalThis);
