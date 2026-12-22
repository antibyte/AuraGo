/* Aura Drift - career: 24 events in four chapters, three star goals per event, chapter unlocks,
   ranks and the persisted progress. Pure and deterministic: no DOM, no Math.random, no Date.
   Every goal reads a value that AD.buildResult (or the shell's cup total) really delivers.
   Nothing here locks anything that exists: all cars, tracks and modes stay open in free play,
   the career only adds things on top (ranks, chapter marks, stars). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    const KEY = 'aurago.desktop.aura-drift.career.v1';
    const VERSION = 1;

    /* Reference race times of the time trial on every track (two laps, standing start), measured with
       the opponent controller driving the player's slot at skill 0.9 and 1.1 (scripts/test-aura-drift-career.mjs
       measures them again). The star goals sit between a careful and a sharp lap. */
    const REF = {
        'alpenpass': [192.3, 182.2], 'wuesten-canyon': [146.3, 137.2], 'neon-hafen': [183.5, 172.0],
        'salzsee': [158.5, 152.4], 'wald-rallye': [154.2, 138.0], 'industrie-ring': [200.3, 187.5],
        'gletscherpass': [190.7, 181.0], 'metropolis': [132.8, 125.5]
    };
    const half = s => Math.round(s * 2) / 2;

    const G = {
        finish: () => ({ t: 'finish' }),
        pos: n => ({ t: 'pos', n: n }),
        won: () => ({ t: 'won' }),
        score: n => ({ t: 'score', n: n }),
        clean: n => ({ t: 'clean', n: n }),
        drifts: n => ({ t: 'drifts', n: n }),
        combo: x => ({ t: 'combo', x: x }),
        survive: s => ({ t: 'survive', s: s }),
        cup: n => ({ t: 'cup', n: n }),
        tt: id => [
            { t: 'time', s: half(REF[id][0] * 1.15) },
            { t: 'time', s: half(REF[id][0] * 1.04) },
            { t: 'time', s: half(REF[id][1] * 1.03) }
        ]
    };

    function ev(chapter, index, mode, track, goals, extra) {
        return Object.assign({ id: 'c' + chapter + 'e' + index, chapter: chapter, index: index, mode: mode, track: track, goals: goals }, extra || {});
    }

    /* Chapter 1 teaches the basics against three rivals, 2 plays at night and in the rain, 3 is about
       surviving the cut and the bomb, 4 is the grand prix. Quick races use the player's own car. */
    const EVENTS = [
        ev(1, 1, 'quick', 'salzsee', [G.finish(), G.pos(2), G.pos(1)], { laps: 2, rivals: 3 }),
        ev(1, 2, 'time_trial', 'alpenpass', G.tt('alpenpass')),
        ev(1, 3, 'drift_attack', 'wuesten-canyon', [G.score(2250), G.score(5000), G.score(9000)]),
        ev(1, 4, 'quick', 'wald-rallye', [G.pos(3), G.clean(10), G.pos(1)], { laps: 2, rivals: 3 }),
        ev(1, 5, 'time_trial', 'industrie-ring', G.tt('industrie-ring')),
        ev(1, 6, 'quick', 'alpenpass', [G.pos(4), G.drifts(20), G.pos(1)], { laps: 2, rivals: 4 }),

        ev(2, 1, 'quick', 'neon-hafen', [G.pos(4), G.score(9000), G.pos(2)], { laps: 2, rivals: 4 }),
        ev(2, 2, 'drift_attack', 'metropolis', [G.score(3400), G.score(7400), G.score(13500)]),
        ev(2, 3, 'time_trial', 'gletscherpass', G.tt('gletscherpass')),
        ev(2, 4, 'elimination', 'industrie-ring', [G.survive(60), G.survive(90), G.won()], { rivals: 3 }),
        ev(2, 5, 'quick', 'metropolis', [G.pos(4), G.drifts(20), G.pos(2)], { laps: 2, rivals: 4 }),
        ev(2, 6, 'quick', 'gletscherpass', [G.pos(4), G.pos(3), G.pos(1)], { laps: 2, rivals: 5 }),

        ev(3, 1, 'elimination', 'salzsee', [G.survive(60), G.survive(120), G.won()], { rivals: 5 }),
        ev(3, 2, 'hot_potato', 'wald-rallye', [G.survive(25), G.survive(60), G.won()], { rivals: 5 }),
        ev(3, 3, 'drift_attack', 'gletscherpass', [G.score(3000), G.score(6600), G.score(12000)]),
        ev(3, 4, 'quick', 'alpenpass', [G.pos(4), G.pos(3), G.pos(1)], { laps: 3, rivals: 5 }),
        ev(3, 5, 'elimination', 'neon-hafen', [G.survive(90), G.survive(150), G.won()], { rivals: 5 }),
        ev(3, 6, 'hot_potato', 'industrie-ring', [G.survive(25), G.survive(60), G.won()], { rivals: 5 }),

        ev(4, 1, 'quick', 'wuesten-canyon', [G.pos(3), G.pos(2), G.pos(1)], { laps: 3, rivals: 5 }),
        ev(4, 2, 'time_trial', 'salzsee', G.tt('salzsee')),
        ev(4, 3, 'elimination', 'metropolis', [G.survive(90), G.survive(150), G.won()], { rivals: 5 }),
        ev(4, 4, 'drift_attack', 'wald-rallye', [G.score(3400), G.score(7400), G.score(13500)]),
        ev(4, 5, 'hot_potato', 'gletscherpass', [G.survive(45), G.survive(75), G.won()], { rivals: 5 }),
        ev(4, 6, 'cup', null, [G.cup(90), G.cup(140), G.cup(175)], { rivals: 5 })
    ];
    const BY_ID = {};
    EVENTS.forEach((e, i) => { e.order = i; BY_ID[e.id] = e; });

    /* Stars needed (all chapters before it together) to open a chapter. */
    const NEED = [0, 8, 22, 38];
    const CHAPTERS = [1, 2, 3, 4].map((id, i) => ({
        id: id, need: NEED[i], events: EVENTS.filter(e => e.chapter === id).map(e => e.id)
    }));
    const MAX_STARS = EVENTS.length * 3;
    /* Titles by total stars. */
    const RANKS = [
        { id: 'rookie', at: 0 }, { id: 'club', at: 6 }, { id: 'challenger', at: 14 }, { id: 'contender', at: 24 },
        { id: 'pro', at: 36 }, { id: 'veteran', at: 48 }, { id: 'champion', at: 60 }, { id: 'legend', at: MAX_STARS }
    ];

    const bits = mask => (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);

    function create() { return { v: VERSION, ev: {}, last: '' }; }

    /* Tolerant of anything: unknown events, odd masks and a broken blob all fall back to empty progress. */
    function sanitize(raw) {
        const state = create();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return state;
        const map = raw.ev && typeof raw.ev === 'object' && !Array.isArray(raw.ev) ? raw.ev : {};
        for (const id of Object.keys(map)) {
            const mask = Number(map[id]);
            if (BY_ID[id] && Number.isInteger(mask) && mask > 0) state.ev[id] = mask & 7;
        }
        if (typeof raw.last === 'string' && BY_ID[raw.last]) state.last = raw.last;
        return state;
    }

    const mask = (state, id) => (state && state.ev && state.ev[id]) | 0;
    const stars = (state, id) => bits(mask(state, id));
    function total(state) {
        let sum = 0;
        for (const e of EVENTS) sum += stars(state, e.id);
        return sum;
    }
    function chapterStars(state, chapterId) {
        const chapter = CHAPTERS[chapterId - 1];
        return chapter ? chapter.events.reduce((sum, id) => sum + stars(state, id), 0) : 0;
    }
    const unlockedAt = (chapterId, sum) => sum >= (CHAPTERS[chapterId - 1] ? CHAPTERS[chapterId - 1].need : Infinity);
    const chapterUnlocked = (state, chapterId) => unlockedAt(chapterId, total(state));
    const eventUnlocked = (state, event) => !!event && chapterUnlocked(state, event.chapter);

    function rankIndex(sum) {
        let index = 0;
        RANKS.forEach((r, i) => { if (sum >= r.at) index = i; });
        return index;
    }
    function rank(state) {
        const sum = total(state), index = rankIndex(sum);
        const next = RANKS[index + 1] || null;
        return { index: index, id: RANKS[index].id, at: RANKS[index].at, next: next && next.id, nextAt: next ? next.at : null, total: sum };
    }

    /* The next playable event: after `afterId` the first open one without a star, then any open one
       without a star, then one that can still gain a star; null when everything is golden. */
    function nextEvent(state, afterId) {
        const open = EVENTS.filter(e => eventUnlocked(state, e));
        const from = BY_ID[afterId] ? BY_ID[afterId].order : -1;
        const pick = test => open.find(e => e.order > from && test(e)) || open.find(e => test(e)) || null;
        return pick(e => stars(state, e.id) === 0) || pick(e => stars(state, e.id) < 3);
    }
    const resume = state => nextEvent(state, '') || (BY_ID[state && state.last]) || EVENTS[0];

    /* ---- goals ------------------------------------------------------------ */
    function measure(goal, r, ctx) {
        const tally = r.tally || {}, style = r.style || {};
        const finished = r.dnf === false;
        switch (goal.t) {
        case 'finish': return { ok: finished, v: r.position };
        case 'pos': return { ok: finished && r.position >= 1 && r.position <= goal.n, v: r.position };
        case 'won': return { ok: finished && !!r.won, v: r.position };
        case 'time': return { ok: finished && isFinite(r.time) && r.time <= goal.s, v: r.time };
        case 'score': return { ok: (r.score || 0) >= goal.n, v: r.score || 0 };
        case 'clean': return { ok: finished && tally.wallHits !== undefined && tally.wallHits <= goal.n, v: tally.wallHits || 0 };
        case 'drifts': return { ok: (style.drifts || 0) >= goal.n, v: style.drifts || 0 };
        case 'combo': return { ok: (style.maxMultiplier || 0) >= goal.x, v: style.maxMultiplier || 0 };
        case 'survive': {
            const out = r.eliminatedAt;
            const alive = out === null || out === undefined;
            return { ok: !!r.won || alive || out > goal.s, v: alive ? r.time : out };
        }
        case 'cup': return { ok: !!ctx.cupFinal && (ctx.cupTotal || 0) >= goal.n, v: ctx.cupTotal || 0 };
        default: return { ok: false, v: null };
        }
    }

    /* met: one flag per goal, mask: the same as bits 0..2, values: what the race delivered. */
    function evaluate(event, result, ctx) {
        const met = [], values = [];
        let m = 0;
        event.goals.forEach((goal, i) => {
            const out = measure(goal, result || {}, ctx || {});
            met.push(out.ok);
            values.push(out.v);
            if (out.ok) m |= 1 << i;
        });
        return { met: met, values: values, mask: m, stars: bits(m) };
    }

    /* Records a finished event. Stars come from three independent goals and are kept per goal, so a
       later run can add the star another run missed. A cup counts only after its last race. */
    function complete(state, eventId, result, ctx) {
        const event = BY_ID[eventId];
        if (!event) return null;
        ctx = ctx || {};
        const run = evaluate(event, result, ctx);
        const prevMask = mask(state, eventId), prevTotal = total(state);
        const outcome = {
            eventId: eventId, pending: event.mode === 'cup' && !ctx.cupFinal,
            met: run.met, values: run.values, prevMask: prevMask, mask: prevMask, gainedMask: 0,
            stars: bits(prevMask), gained: 0, total: prevTotal, prevTotal: prevTotal, rank: rank(state), rankUp: false,
            chapterUnlocked: 0, next: null, done: false
        };
        if (outcome.pending) return outcome;
        const merged = prevMask | run.mask;
        state.ev[eventId] = merged;
        state.last = eventId;
        const sum = total(state);
        outcome.mask = merged;
        outcome.gainedMask = merged & ~prevMask;
        outcome.stars = bits(merged);
        outcome.gained = bits(merged) - bits(prevMask);
        outcome.total = sum;
        outcome.rank = rank(state);
        outcome.rankUp = rankIndex(sum) > rankIndex(prevTotal);
        for (const chapter of CHAPTERS) if (unlockedAt(chapter.id, sum) && !unlockedAt(chapter.id, prevTotal)) outcome.chapterUnlocked = chapter.id;
        const next = nextEvent(state, eventId);
        outcome.next = next && next.id !== eventId ? next.id : null;
        outcome.done = sum >= MAX_STARS;
        return outcome;
    }

    /* What the shell hands to onStart for an event. */
    function config(event) {
        const cfg = { mode: event.mode, career: event.id };
        if (event.track) cfg.trackId = event.track;
        if (event.laps) cfg.laps = event.laps;
        if (event.rivals) cfg.opponents = event.rivals;
        return cfg;
    }

    function loadState(readonly) {
        try {
            const raw = window.localStorage && window.localStorage.getItem(KEY);
            return raw ? sanitize(JSON.parse(raw)) : create();
        } catch (_) { return create(); }
    }
    function saveState(state, readonly) {
        if (readonly) return;
        try {
            if (window.localStorage) window.localStorage.setItem(KEY, JSON.stringify({ v: VERSION, ev: state.ev, last: state.last }));
        } catch (_) { /* session-only progress */ }
    }

    /* ---- text ------------------------------------------------------------- */
    const clock = s => AD.formatTime(s).slice(0, 7);
    /* L is the translator of the UI (key, fallback). */
    function goalText(goal, L) {
        const key = 'aura_drift.career.goal.';
        const f = (name, values) => AD.fmt(L(key + name), values);
        switch (goal.t) {
        case 'finish': return L(key + 'finish');
        case 'pos': return goal.n === 1 ? L(key + 'win') : f('pos', { n: goal.n });
        case 'won': return L(key + 'won');
        case 'time': return f('time', { n: clock(goal.s) });
        case 'score': return f('score', { n: goal.n.toLocaleString('en-US') });
        case 'clean': return goal.n === 0 ? L(key + 'clean0') : f('clean', { n: goal.n });
        case 'drifts': return f('drifts', { n: goal.n });
        case 'combo': return f('combo', { n: goal.x });
        case 'survive': return f('survive', { n: Math.round(goal.s) });
        case 'cup': return f('cup', { n: goal.n });
        default: return '';
        }
    }

    /* The finishing order for the results podium: plain data, the UI draws it. */
    function standings(race, youLabel) {
        if (!race || !race.standings) return [];
        const lead = race.standings[0] && race.standings[0].finished ? race.standings[0].finishTime : null;
        return race.standings.map((car, i) => ({
            place: i + 1, you: !!car.isPlayer, name: car.driver ? car.driver.name : youLabel,
            driverId: car.driver ? car.driver.id : null, carId: car.v.car.id, colour: car.v.car.colour,
            time: car.finished ? car.finishTime : null, gap: car.finished && lead !== null ? car.finishTime - lead : null,
            out: !!car.v.out, outAt: car.eliminatedAt === undefined ? null : car.eliminatedAt
        }));
    }

    AD.career = {
        VERSION: VERSION, KEY: KEY, EVENTS: EVENTS, CHAPTERS: CHAPTERS, RANKS: RANKS, MAX_STARS: MAX_STARS, REF: REF,
        eventById: id => BY_ID[id] || null,
        create: create, sanitize: sanitize, load: loadState, save: saveState,
        mask: mask, stars: stars, total: total, chapterStars: chapterStars,
        chapterUnlocked: chapterUnlocked, eventUnlocked: eventUnlocked,
        rank: rank, next: nextEvent, resume: resume,
        evaluate: evaluate, complete: complete, config: config, goalText: goalText, standings: standings,
        bits: bits
    };
})();
