/* StarTrader legends: the six legendary pirates: posters, leads, lairs, their tricks and their unique items. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    const KEY = 'startrader.legend.';
    const TAU = Math.PI * 2;
    const DT = 1 / 60;

    const K = Object.freeze({
        POSTERS: 3, JUMPS: 3,                                   // open posters on the wall; every defeat brings the next one
        TRIES: 3, CHANCE: 0.35, KILL_CHANCE: 0.3, KILL_SEC: 3,  // leads: from the third rumour on for sure; a pirate shot down in a lawless system
        LAIR_R: 400, BODY: 3000, FIELD: 2500, STORM: 3800, START: 4500, GATE: 3000,
        CARD: 2600, CLOSE: 1300, AWAY: 3300, NEARER: 400,       // the card in front of a lair, and when it comes back after a retreat
        LEASH: 5500, LEASH_T: 3, BUSY: 12, SCARE: 5000,          // whoever gets this far from the lair has escaped; strangers keep this distance
        GRACE: 2.5, GRACE_SOFT: 5, SOFT: 0.5, NEAR: 900,
        VOICE: 6, VOICE_OLD: 9, CUES: 3,                        // one line in six seconds; the instruction for a trick is shown three times
        SHIELD: 0.35, REGEN: 0.02, STUN: 3, STUN_REST: 25, BUMP: 0.5,
        LONG: 120, FADE: 35, BURN: 0.012, LAST: 0.05,           // nobody fights for ever: first her shield burns out, then her hull, but the last shot is the captain's
        READY: 1.05, EVEN: 0.85                                 // the captain's ship against the usual one of that stage: good enough, a close thing
    });

    // By the number of legends defeated before: hull and shield together, damage per second on paper, bounty.
    const POINTS = Object.freeze([1900, 2600, 3600, 5000, 6800, 8500]);
    const DPS = Object.freeze([20, 24, 30, 47, 62, 69]);
    const BOUNTY = Object.freeze([6000, 10000, 16000, 24000, 36000, 50000]);

    // The ship that wins two of three of these fights: the root of hull and shield times damage per second.
    const CAPTAIN = Object.freeze([180, 215, 270, 340, 410, 460]);
    const LEVEL = Object.freeze({ easy: 1.3, normal: 1, hard: 0.8 });       // the same ship goes further on easy and less far on hard

    function fit(primary, secondary, turret, utility) {
        return Object.freeze({ primary: primary, secondary: secondary, turret: turret, utility: utility });
    }

    // [id, species, temper, ship name, hull, fit, factors on the points, factors on the damage (by the number of legends defeated before), speed,
    // prize, colours]. The factors make up for hull and trick: a scripted captain wins 55 to 80 % of the fights against every one of them.
    const LIST = Object.freeze([
        ['kettle', 'human', 'jovial', 'Samovar', 'caravel', fit(['pulse_laser', 'pulse_laser', 'plasma_cannon'], ['seeker_missile'], ['gun_turret'], []),
            [1.31, 1.34, 0.94, 0.95, 0.83, 0.75], [1.12, 0.9, 1.16, 1.1, 1.07, 1.02], 1, 'kettle_core', ['#e8d9b8', '#b8352b', '#ffb050']],
        ['rustjaw', 'gorr', 'hothead', 'Maul', 'marauder', fit(['flak_cannon', 'flak_cannon', 'plasma_cannon'], [], [], ['afterburner']),
            [1.1, 1.11, 0.74, 0.85, 0.7, 0.61], [1.24, 1.07, 1.42, 1.07, 1.18, 1.12], 1, 'ram_prow', ['#8a4a2a', '#d8d2c4', '#ff6a20']],
        ['sszil', 'chitari', 'shrewd', 'Imago', 'leviathan', fit(['beam_laser'], [], ['gun_turret', 'gun_turret'], []),
            [1.22, 1.29, 0.85, 0.96, 0.75, 0.64], [0.27, 0.23, 0.27, 0.32, 0.32, 0.31], 1, 'brood_rack', ['#2f6b4a', '#d9b13b', '#c76bff']],
        ['iikra', 'aveni', 'shrewd', 'Nimbus', 'warden', fit(['ion_disruptor', 'plasma_cannon', 'plasma_cannon'], ['emp_missile'], [], []),
            [0.76, 0.78, 0.54, 0.69, 0.6, 0.59], [1.6, 1.5, 2.36, 1.71, 2.1, 2], 1, 'storm_coil', ['#dfe8f2', '#2b4f9c', '#7fd0ff']],
        ['vesper', 'synth', 'generous', 'Kintsugi', 'stiletto', fit(['railgun', 'beam_laser'], [], [], []),
            [1.12, 1.29, 0.8, 0.84, 0.79, 0.69], [2.41, 1.98, 2.07, 2.02, 2.1, 1.82], 0.9, 'porcelain_drone', ['#f6f3ec', '#c79a3a', '#ffe2a0']],
        ['abbot', 'ossari', 'shrewd', 'Requiem', 'corsair', fit(['plasma_cannon', 'plasma_cannon'], ['seeker_missile'], [], []),
            [1.26, 1.27, 0.97, 0.89, 0.79, 0.75], [1.94, 1.85, 2.2, 1.78, 1.77, 1.65], 1.05, 'abbots_lantern', ['#1d2430', '#4a5a52', '#5dffa0']]
    ].map(function (r, i) {
        return Object.freeze({
            id: r[0], index: i + 1, portrait: 'l-' + (i + 1), species: r[1], temper: r[2], ship: r[3], hull: r[4], fit: r[5], bulk: Object.freeze(r[6]), might: Object.freeze(r[7]),
            speed: r[8], item: r[9], livery: Object.freeze({ a: r[10][0], b: r[10][1], glow: r[10][2] })
        });
    }));

    const TRICKS = Object.freeze({
        kettle: Object.freeze({ AT: [0.7, 0.35], BOYS: 2, MAX: 4, GAP: 4, DIST: 700 }),
        rustjaw: Object.freeze({ FIRST: 5, EVERY: 8, MIN: 250, MAX: 900, WARN: 1, BURN: 1.6, REST: 2.2, SPEED: { easy: 300, normal: 360, hard: 420 }, BITE: 6 }),
        sszil: Object.freeze({ FIRST: 4, EVERY: 6, REACH: 900, FAN: 0.42, LIFE: 20, MAX: 12, LEAD: 1.5, TRIGGER: 70, BLAST: 110, BITE: 2 }),
        iikra: Object.freeze({ FIRST: 5, WARN: 2.8, ON: 5, OFF: 10, R: 460, SHIELD: 0.12, ENERGY: 0.22, SLOW: 0.2 }),
        vesper: Object.freeze({ QUIET: 3, HEAL: 0.03, STEP: 0.2, RUN: 6 }),
        abbot: Object.freeze({ SEEN: 12, STEP: 0.2, GAP: 7, DARK: 5, BEHIND: 400, SPEED: 1.8 })
    });

    function H() { return ST.sim.H; }

    function text(key, params) {
        return ST.util.text(KEY + key, params || {});
    }

    function flagsOf(world) {
        return world.flags || (world.flags = {});
    }

    function num(v) {
        return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    }

    function dist(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    // What legend x is worth to a captain with n legends behind him.
    function strengthOf(x, n) {
        const k = ST.util.clamp(Math.floor(num(n)), 0, POINTS.length - 1);
        return { points: Math.round(POINTS[k] * x.bulk[k]), dps: DPS[k] * x.might[k], bounty: BOUNTY[k] };
    }

    function indexOf(id) {
        for (let i = 0; i < LIST.length; i++) if (LIST[i].id === id) return i + 1;
        return 0;
    }

    function nameOf(i) {
        return { key: KEY + LIST[i - 1].id + '.name', params: {} };
    }

    // The name inside a sentence (English writes "the Pale Abbot" there).
    function calledOf(i) {
        return { key: KEY + LIST[i - 1].id + '.called', params: {} };
    }

    // ---- what the save knows ------------------------------------------------------------------------------------------
    // lg1..lg6: 0 a poster, 1 the region is known, 2 the lair is known, 3 defeated. lgSys1..6: the system. lgHunt: 0..6. lgTry: rumours without a lead.
    // lgAt "2:g0-s17": where the last lead was heard. lgMet: a bit for every legend the captain has met. Nonsense in any of them counts as nothing.

    function stateOf(world, i) {
        const v = flagsOf(world)['lg' + i];
        return v === 1 || v === 2 || v === 3 ? v : 0;
    }

    function defeated(world) {
        let n = 0;
        for (let i = 1; i <= LIST.length; i++) if (stateOf(world, i) === 3) n += 1;
        return n;
    }

    function shown(world, i) {
        return i <= K.POSTERS + defeated(world) || stateOf(world, i) > 0;
    }

    function hunted(world) {
        const v = flagsOf(world).lgHunt;
        return Number.isInteger(v) && v >= 1 && v <= LIST.length && shown(world, v) && stateOf(world, v) < 3 ? v : 0;
    }

    // Posters hang from the first landing at another port on, and never while the starter help is still speaking. Whoever has travelled for a
    // while without finishing its steps has outgrown it.
    function open(world) {
        const f = flagsOf(world);
        for (let i = 1; i <= LIST.length; i++) if (stateOf(world, i) > 0) return true;
        if (typeof f.guide !== 'number' || f.guide === 4) return true;
        return !!f.landedElsewhere && (!!f.tipsOff || num(world.player.stats.jumps) - num(f.guideJ0) >= K.JUMPS);
    }

    // ---- systems --------------------------------------------------------------------------------------------------------

    const guides = new Map();
    let small = null;

    // Every way of a hunt is planned for the smallest ship, so nobody is sent where only a big drive gets to.
    function smallShip() {
        if (!small) small = ST.ships.stats(ST.ships.create('sparrow'));
        return small;
    }

    function placeOf(world, id) {
        const p = typeof id === 'string' ? ST.galaxy.parseId(id) : null;
        const sys = p ? ST.galaxy.system(world.seed, p.g, p.s) : null;
        return sys && sys.id === id ? { g: p.g, s: p.s, systemId: sys.id, name: sys.name } : null;
    }

    function hasCantina(sys) {
        return ST.galaxy.dockables(sys).some(function (d) { return d.services && d.services.cantina; });
    }

    // The place where they know her: among the four nearest systems with a cantina the one with the shortest way to the lair.
    function guideSystem(gal, s) {
        const near = ST.galaxy.systemsNear(gal, s, 1e6);
        let best = -1;
        let bj = Infinity;
        for (let k = 0, seen = 0; k < near.length && seen < 4; k++) {
            if (!hasCantina(gal.systems[near[k]])) continue;
            seen += 1;
            const way = ST.routes.plan(gal, near[k], s, smallShip());
            if (way.ok && way.jumps < bj) { bj = way.jumps; best = near[k]; }
        }
        return best;
    }

    // [first rank by distance, last rank, highest security, fewest jumps, most jumps]: the first row that finds a system wins.
    const SEARCH = [[4, 14, 2, 2, 5], [4, 14, 3, 2, 6], [2, 30, 3, 1, 8], [0, 999, 5, 1, 999]];

    function pickSystem(world, i, from) {
        const gal = ST.world.galaxy(world);
        const near = ST.galaxy.systemsNear(gal, from, 1e6);
        const r = ST.rng.stream(world.seed, 'legend-lair', LIST[i - 1].id, 'system', gal.g, from);
        const diplo = ST.world.diplo(world, gal.g);
        const taken = {};
        for (let k = 1; k <= LIST.length; k++) if (k !== i && stateOf(world, k) > 0) taken[flagsOf(world)['lgSys' + k]] = 1;
        for (let n = 0; n < SEARCH.length; n++) {
            const row = SEARCH[n];
            const list = r.shuffle(near.slice(row[0], row[1] + 1));
            for (let k = 0; k < list.length; k++) {
                const s = list[k];
                if (taken[gal.systems[s].id] || ST.diplomacy.security(world.seed, diplo, s) > row[2]) continue;
                const way = ST.routes.plan(gal, from, s, smallShip());
                if (!way.ok || way.jumps < row[3] || way.jumps > row[4]) continue;
                const guide = guideSystem(gal, s);
                if (guide < 0 || guide === from) continue;
                const first = ST.routes.plan(gal, from, guide, smallShip());
                if (first.ok && first.jumps <= row[4]) return s;
            }
        }
        return near[0];
    }

    // The system of a legend; a damaged save gets a new one, because a hunt must never end nowhere.
    function seat(world, i) {
        const st = stateOf(world, i);
        if (!st) return null;
        const f = flagsOf(world);
        const at = placeOf(world, f['lgSys' + i]);
        // a galaxy the captain has never seen cannot come from a lead
        if (st === 3 || (at && (at.g === world.loc.g || (world.known && world.known[at.g])))) return at;
        f['lgSys' + i] = ST.world.galaxy(world).systems[pickSystem(world, i, world.loc.s)].id;
        return placeOf(world, f['lgSys' + i]);
    }

    function guideOf(world, at) {
        const key = world.seed + '|' + at.systemId;
        if (!guides.has(key)) {
            const gal = ST.galaxy.galaxy(world.seed, at.g);
            const s = guideSystem(gal, at.s);
            if (guides.size > 40) guides.clear();
            guides.set(key, s < 0 ? at.systemId : gal.systems[s].id);
        }
        return placeOf(world, guides.get(key));
    }

    // ---- leads -----------------------------------------------------------------------------------------------------------

    function hereId(world) {
        return ST.world.system(world).id;
    }

    // One step further on the trail of the hunted legend. The first lead names a region, the second one the system.
    function lead(world, i) {
        const f = flagsOf(world);
        const st = stateOf(world, i);
        if (st > 1) return null;
        let ref;
        if (st === 0) {
            const s = pickSystem(world, i, world.loc.s);
            f['lgSys' + i] = ST.world.galaxy(world).systems[s].id;
            f['lg' + i] = 1;
            ref = text(LIST[i - 1].id + '.lead1', { place: guideOf(world, seat(world, i)).name });
        } else {
            ref = text(LIST[i - 1].id + '.lead2', { place: seat(world, i).name });
            f['lg' + i] = 2;
        }
        f.lgTry = 0;
        f.lgAt = i + ':' + hereId(world);
        ST.player.log(world, text('log.lead', { lead: ref }));
        return ref;
    }

    function addLead(world, source) {
        const i = open(world) ? hunted(world) : 0;
        return i ? lead(world, i) : null;
    }

    // A bought rumour. Where the first lead was heard nobody knows more; in the region it points to everybody does.
    function rumour(world, dockId) {
        const i = open(world) ? hunted(world) : 0;
        const st = i ? stateOf(world, i) : 2;
        if (st > 1) return null;
        const f = flagsOf(world);
        if (st === 1 && f.lgAt === i + ':' + hereId(world)) return null;
        const tries = Number.isInteger(f.lgTry) && f.lgTry > 0 ? f.lgTry : 0;
        const there = st === 1 && guideOf(world, seat(world, i)).systemId === hereId(world);
        const r = ST.rng.stream(world.seed, 'legend-lead', LIST[i - 1].id, st, tries, String(dockId));
        if (there || tries >= K.TRIES - 1 || r.chance(K.CHANCE)) return lead(world, i);
        f.lgTry = tries + 1;
        return null;
    }

    // ---- posters, hunt, map ------------------------------------------------------------------------------------------------

    function fitted(world, item) {
        return ST.ships.fittedItems(world.player.ship).some(function (e) { return e.item && e.item.id === item; });
    }

    // What the hunter does next, as one sentence.
    function nextOf(world, i, at) {
        const st = stateOf(world, i);
        const x = LIST[i - 1];
        if (st === 3) return text(fitted(world, x.item) ? 'next.fitted' : 'next.fit', { item: { item: x.item } });
        if (hunted(world) !== i) return text(st ? 'next.resume' : 'next.take');
        if (st === 0) return text('next.ask');
        if (at.g !== world.loc.g) return text('next.gate', { place: at.name, galaxy: ST.galaxy.stub(world.seed, at.g).name });
        if (at.systemId === hereId(world)) return text(st === 1 ? 'next.ask_here' : 'next.here');
        return text(st === 1 ? 'next.ask_there' : 'next.travel', { place: at.name });
    }

    // Is the ship good enough? Every legend grows with the captain, so his ship is compared with the usual one of his stage.
    function threatOf(world) {
        const st = ST.ships.stats(world.player.ship);
        const level = LEVEL[world.settings && world.settings.difficulty] || LEVEL.normal;
        const ratio = level * Math.sqrt((st.hp + st.shield) * num(st.dps)) / CAPTAIN[Math.min(defeated(world), CAPTAIN.length - 1)];
        const id = ratio >= K.READY ? 'ready' : (ratio >= K.EVEN ? 'close' : 'weak');
        return { id: id, ratio: ST.util.round(ratio, 2), text: text('threat.' + id) };
    }

    // Where to look on the map: the region (the system where they know her) or the lair itself.
    function target(world, i) {
        const st = stateOf(world, i);
        const at = st ? seat(world, i) : null;
        return st === 1 ? guideOf(world, at) : at;
    }

    function posters(world) {
        if (!open(world)) return [];
        const hunt = hunted(world);
        const n = defeated(world);
        return LIST.filter(function (x) { return shown(world, x.index); }).map(function (x) {
            const i = x.index;
            const st = stateOf(world, i);
            const at = target(world, i);
            const p = function (line) { return text(x.id + '.' + line); };
            return {
                id: x.id, index: i, state: st, hunted: hunt === i, canHunt: st < 3 && hunt !== i,
                name: p('name'), title: p('title'), portrait: x.portrait, species: x.species, ship: x.ship, hull: x.hull,
                crime: p('crime'), trick: p('trick'), bounty: st === 3 ? 0 : strengthOf(x, n).bounty,
                prize: { item: x.item, effect: p('prize'), owned: st === 3, fitted: st === 3 && fitted(world, x.item) },
                place: at ? Object.assign({ kind: st === 1 ? 'region' : (st === 2 ? 'lair' : 'grave') }, at) : null,
                next: nextOf(world, i, at), threat: st === 3 ? null : threatOf(world)
            };
        });
    }

    // Picks the legend to hunt; an empty id ends the hunt. The trail of another one stays as it is.
    function hunt(world, id) {
        const f = flagsOf(world);
        if (id === null || id === undefined || id === '') {
            f.lgHunt = 0;
            return { ok: true, reason: null };
        }
        const i = indexOf(id);
        if (!i || !open(world) || !shown(world, i)) return { ok: false, reason: 'none' };
        if (stateOf(world, i) === 3) return { ok: false, reason: 'done' };
        if (hunted(world) !== i) {
            f.lgHunt = i;
            ST.player.log(world, text('log.hunt', { name: nameOf(i) }));
        }
        return { ok: true, reason: null };
    }

    function marks(world) {
        const hunt = hunted(world);
        const out = [];
        for (let i = 1; i <= LIST.length; i++) {
            const st = stateOf(world, i);
            const at = st === 1 || st === 2 ? target(world, i) : null;
            if (at) out.push({ id: LIST[i - 1].id, g: at.g, s: at.s, systemId: at.systemId, kind: st === 1 ? 'region' : 'lair', hunted: hunt === i, name: nameOf(i) });
        }
        return out;
    }

    function owned(world) {
        return LIST.filter(function (x) { return stateOf(world, x.index) === 3; }).map(function (x) { return x.item; });
    }

    // ---- the lair in space ---------------------------------------------------------------------------------------------------

    // Room for a fight: never near a planet, a station or the mining field. On top of that, if there is a choice: away from the gate,
    // the ion storm, the belt and the place where the captain arrives.
    function room(sim, x, y) {
        const from = function (o, r) { return Math.hypot(o.x - x, o.y - y) - (o.r || 0) >= r; };
        for (let i = 0; i < sim.bodies.length; i++) {
            if (sim.bodies[i].kind !== 'gate' && !from(sim.bodies[i], K.BODY)) return 0;
        }
        if (sim.field && !from(sim.field, K.FIELD)) return 0;
        let good = 1;
        const gate = H().gateBody(sim);
        const pois = sim.pois || {};
        const belt = sim.info.belt;
        const rad = Math.hypot(x, y);
        if (!gate || from(gate, K.GATE)) good += 2;
        if (!pois.storm || from({ x: pois.storm.x, y: pois.storm.y }, K.STORM)) good += 4;
        if (from({ x: sim.ents[0].x, y: sim.ents[0].y }, K.START)) good += 2;
        if (!belt || rad < belt.r0 - 1000 || rad > belt.r1 + 1000) good += 1;
        return good;
    }

    function spot(sim, id) {
        const r = ST.rng.stream(sim.info.seed, 'legend-lair', id, sim.info.systemId);
        const a0 = r.range(0, TAU);
        const rings = [0.75, 0.85, 0.65, 0.95, 1.1, 1.25];
        let best = null;
        let most = 0;
        for (let k = 0; k < rings.length && most < 10; k++) {
            for (let n = 0; n < 24 && most < 10; n++) {
                const a = a0 + n * 2.4;
                const x = Math.cos(a) * rings[k] * sim.info.ring;
                const y = Math.sin(a) * rings[k] * sim.info.ring;
                const good = room(sim, x, y);
                if (good > most) { most = good; best = { x: x, y: y }; }
            }
        }
        return best || H().ringPoint({ info: { ring: sim.info.ring * 1.3 } }, a0);
    }

    function report(sim, state, more) {
        const L = sim.lair;
        H().emit(sim, Object.assign({ type: 'legend', state: state, id: L.ent, legend: L.legend, trick: null, on: false, x: L.x, y: L.y, r: L.r }, more));
    }

    function onCreate(sim, world) {
        const hunt = hunted(world);
        let at = 0;
        for (let i = 1; i <= LIST.length; i++) {
            if (stateOf(world, i) === 2 && seat(world, i).systemId === sim.info.systemId && (!at || i === hunt)) at = i;
        }
        if (!at) return;
        const p = spot(sim, LIST[at - 1].id);
        // left: the captain has turned away; trick: what the legend is doing right now, for the views ({ id, phase, until, x, y, r, a })
        sim.lair = { legend: LIST[at - 1].id, x: p.x, y: p.y, r: K.LAIR_R, state: 'hidden', ent: 0, left: false, trick: null };
        report(sim, 'lair');
        H().msg(sim, KEY + 'msg.lair', { name: calledOf(at) }, 'info');
        if (at === hunt && !sim.nav.kind) ST.sim.setNav(sim, { kind: 'field', id: 'lair' });
    }

    // The card in front of the lair. After a retreat it waits until the captain has flown away or comes clearly closer again.
    function approach(sim, world, L) {
        const p = sim.ents[0];
        if (sim.end || sim.travel || !(p.hp > 0)) return;
        const d = dist(p, L);
        if (L.left) {
            if (L.seen === undefined) L.seen = d;
            if (d <= K.AWAY && d >= L.seen - K.NEARER) {
                L.seen = Math.max(L.seen, d);
                return;
            }
            L.left = false;
            delete L.seen;
        }
        if (d > K.CARD) return;
        const sg = sim.signal;
        const near = d <= K.CLOSE;
        if (sg && sg.id !== 'lair' && (sg.state === 'open' || sg.state === 'result' || (sg.state === 'ready' && !near))) return;
        // no time for a card: the captain is right on top of her in the middle of trouble
        if (near && ST.sim.warpBlock(sim) !== null) {
            ST.signals.drop(sim, world);
            wake(sim, world, { soft: false });
        } else if (!(sg && sg.id === 'lair')) {
            ST.signals.lair(sim, world, L.legend);
        }
    }

    // ---- strength ----------------------------------------------------------------------------------------------------------------

    // The extra stats (ship.mods) that turn the hull of a legend into an opponent for a captain with n legends behind him.
    function modsFor(id, n) {
        const x = LIST[indexOf(id) - 1];
        if (!x) return null;
        const her = strengthOf(x, n);
        const st = ST.ships.stats(ST.ships.create(x.hull, { fit: x.fit }));
        const shield = Math.round(her.points * K.SHIELD);
        const regen = K.REGEN * shield;
        return {
            hpMul: (her.points - shield) / st.hp, shield: shield - st.shield, shieldRegen: regen - ST.hulls.RULES.shieldRegenFrac * shield,
            dmgMul: her.dps / st.dps, speedMul: x.speed, energyRegen: 0.1 * st.energy
        };
    }

    function makeRoom(sim, world) {
        const p = sim.ents[0];
        while (sim.ents.length > ST.sim.C.MAX_SHIPS - 4) {
            let far = null;
            for (let i = 1; i < sim.ents.length; i++) {
                const e = sim.ents[i];
                if (!e.flags.mission && !e.flags.remove && !e.flags.legend && (!far || dist(e, p) > dist(far, p))) far = e;
            }
            if (!far) return;
            far.flags.remove = 'far';
            ST.simHit.sweepRemoved(sim, world);
        }
    }

    function shipOf(sim) {
        return sim.lair && sim.lair.ent ? H().ent(sim, sim.lair.ent) : null;
    }

    function wake(sim, world, opts) {
        const L = sim.lair;
        const i = L && L.state === 'hidden' ? indexOf(L.legend) : 0;
        if (!i || stateOf(world, i) !== 2 || sim.end) return null;
        const x = LIST[i - 1];
        const n = defeated(world);
        const p = sim.ents[0];
        const soft = !!(opts && opts.soft);
        const gap = dist(p, L);
        const a = gap > 1 ? Math.atan2(L.y - p.y, L.x - p.x) : 0;
        const off = Math.max(0, K.NEAR - gap);
        makeRoom(sim, world);
        const e = ST.sim.spawnWith(sim, world, {
            role: 'pirate', hull: x.hull, tier: 3, faction: null, stance: 'hostile', fit: x.fit, mods: modsFor(x.id, n), livery: Object.assign({}, x.livery),
            name: x.ship, npc: { char: x.portrait, species: x.species, temper: x.temper, name: x.ship }, bounty: strengthOf(x, n).bounty, cargo: {}, credits: 0,
            at: { kind: 'point', x: L.x + Math.cos(a) * off, y: L.y + Math.sin(a) * off }, heading: a + Math.PI, flags: { legend: x.id }
        }, ST.rng.stream(world.seed, 'legend-fight', x.id, n, sim.tick), true);
        if (!e) return null;
        // bumping into her in the turmoil costs the captain half of the usual: guns and tricks decide the duel, not the weight of a leviathan
        if (x.id !== 'rustjaw') e.stats = Object.assign({}, e.stats, { ram: -K.BUMP });
        if (soft) e.shield *= K.SOFT;
        ST.simAi.setState(sim, e, 'attack', { target: 1, timer: soft ? K.GRACE_SOFT : K.GRACE });
        L.state = 'awake';
        L.ent = e.id;
        L.left = false;
        L.n = n;
        L.dps = strengthOf(x, n).dps;
        L.m = { t0: sim.t, uses: 0, phase: '', until: 0, next: sim.t + num(TRICKS[x.id].FIRST), mark: 1, far: 0 };
        L.voice = -1e9;
        L.lines = [];
        L.later = [];
        const f = flagsOf(world);
        const bit = Math.pow(2, i - 1);
        const met = Number.isInteger(f.lgMet) && f.lgMet > 0 && f.lgMet < 64 ? f.lgMet : 0;
        const known = Math.floor(met / bit) % 2 === 1;
        if (!known) f.lgMet = met + bit;
        sim.autopilot = false;
        if (sim.speed !== 1) ST.sim.setSpeed(sim, 1);
        ST.sim.setTarget(sim, e.id);
        report(sim, 'spawn', { x: e.x, y: e.y });
        say(sim, soft ? 'soft' : (known ? 'again' : 'hello'), 9);
        return e;
    }

    // ---- the voice ------------------------------------------------------------------------------------------------------------------

    // Every line at most once in a fight. rank decides which one is heard first; what waited too long is not said any more.
    function say(sim, line, rank) {
        const L = sim.lair;
        if (L.lines.some(function (q) { return q.line === line; })) return;
        L.lines.push({ line: line, rank: rank, at: sim.t, said: false });
    }

    function later(sim, wait, key, params, level) {
        sim.lair.later.push({ at: sim.t + wait, key: KEY + key, params: params, level: level });
    }

    function speak(sim, L) {
        const due = L.later.filter(function (q) { return sim.t >= q.at; });
        if (due.length) {
            L.later = L.later.filter(function (q) { return sim.t < q.at; });
            due.forEach(function (q) { H().msg(sim, q.key, q.params, q.level); });
        }
        if (sim.t - L.voice < K.VOICE) return;
        let best = null;
        L.lines.forEach(function (q) {
            if (!q.said && (q.rank >= 8 || sim.t - q.at <= K.VOICE_OLD) && (!best || q.rank > best.rank)) best = q;
        });
        if (!best) return;
        best.said = true;
        L.voice = sim.t;
        const x = LIST[indexOf(L.legend) - 1];
        const line = { key: KEY + x.id + '.' + best.line, params: {} };
        H().emit(sim, { type: 'msg', text: text('say', { name: nameOf(x.index), line: line }), level: 'warn', legend: x.id, char: x.portrait, line: best.line });
    }

    // The instruction for a trick: a short sentence, the first three times only. The event goes out every time.
    function cue(sim, key, level) {
        const m = sim.lair.m;
        const n = 'cue_' + key;
        m[n] = num(m[n]) + 1;
        if (m[n] <= K.CUES) H().msg(sim, KEY + 'cue.' + key, {}, level || 'warn');
    }

    function show(sim, e, phase, until, more) {
        const L = sim.lair;
        const o = Object.assign({ x: e.x, y: e.y, r: 0, a: e.heading }, more);
        L.trick = phase === 'off' ? null : { id: L.legend, phase: phase, until: until, x: o.x, y: o.y, r: o.r, a: o.a };
        if (phase === 'on') {
            L.m.uses += 1;
            say(sim, 'use', 3);
        }
        report(sim, phase === 'warn' ? 'warn' : 'trick', { trick: L.legend, on: phase !== 'off', x: o.x, y: o.y, r: o.r, a: o.a });
    }

    // ---- the six tricks ---------------------------------------------------------------------------------------------------------------
    // Each one runs after the normal steering of the tick: (sim, world, e ship of the legend, p the captain's ship, m memory of the fight, d distance).

    const BOYS = ['Rusk', 'Pip', 'Clove', 'Barley', 'Dill', 'Fennel'];

    function callBoy(sim, world, e, m, k) {
        const T = TRICKS.kettle;
        const n = sim.lair.n;
        const p = sim.ents[0];
        const a = Math.atan2(e.y - p.y, e.x - p.x) + (k % 2 ? 0.9 : -0.9);
        const b = ST.sim.spawnWith(sim, world, {
            role: 'pirate', hull: n >= 3 ? 'corsair' : 'wasp', tier: 2, faction: null, stance: 'hostile', cargo: {}, credits: 0,
            fit: { primary: ['pulse_laser', 'pulse_laser'], secondary: [], turret: [], utility: [] },
            mods: { hpMul: 0.6 + 0.25 * n, shield: -30, dmgMul: sim.lair.dps * 0.35 / 54 }, name: BOYS[m.boys % BOYS.length], bounty: 200 * (n + 1),
            at: { kind: 'point', x: e.x + Math.cos(a) * T.DIST, y: e.y + Math.sin(a) * T.DIST }, heading: a + Math.PI
        }, ST.rng.stream(world.seed, 'legend-mate', sim.lair.legend, m.boys, sim.tick), true);
        m.boys += 1;
        if (!b) return;
        b.flags.legendMate = 'kettle';
        ST.simAi.setState(sim, b, 'attack', { target: 1, timer: 1.5 });
        H().emit(sim, { type: 'jumpin', id: b.id, x: b.x, y: b.y, heading: b.heading, gate: false });
    }

    function matesOf(sim) {
        return sim.ents.filter(function (o) { return o.flags.legendMate && o.hp > 0 && !o.flags.remove; });
    }

    function kettle(sim, world, e, p, m) {
        const T = TRICKS.kettle;
        const left = e.hp / e.maxHp;
        const due = T.AT.filter(function (at) { return left <= at; }).length;
        m.calls = num(m.calls);
        m.boys = num(m.boys);
        if (m.calls >= due || sim.t < m.until) {
            if (sim.lair.trick && !matesOf(sim).length) show(sim, e, 'off', 0);
            return;
        }
        m.calls += 1;
        m.until = sim.t + T.GAP;
        makeRoom(sim, world);
        for (let k = 0; k < T.BOYS && matesOf(sim).length < T.MAX; k++) callBoy(sim, world, e, m, k);
        show(sim, e, 'on', 0);
        cue(sim, 'kettle');
    }

    function hold(e) {
        e.ctl.fire = false;
        e.ctl.fire2 = false;
        e.ctl.boost = false;
        e.ctl.thrust = 0;
        e.ctl.turn = 0;
    }

    // The blow of the charge replaces the usual collision: as many seconds of his guns as T.BITE says, whatever the two ships weigh.
    function bite(sim, world, e, p, m, v) {
        const dmg = sim.lair.dps * TRICKS.rustjaw.BITE;
        const ux = Math.cos(m.dir);
        const uy = Math.sin(m.dir);
        m.bit = true;
        m.hits = num(m.hits) + 1;
        m.until = sim.t;
        p.vx += ux * 0.4 * v;
        p.vy += uy * 0.4 * v;
        e.vx = p.vx - ux * 60;
        e.vy = p.vy - uy * 60;
        const res = ST.simHit.damage(sim, world, p, dmg, 0, e.id, 'ram');
        H().emit(sim, { type: 'collide', a: e.id, b: p.id, x: (e.x + p.x) / 2, y: (e.y + p.y) / 2, impact: v });
        H().emit(sim, { type: 'hit', target: p.id, by: e.id, x: p.x, y: p.y, dmg: dmg, shield: res.hull <= 0, kind: 'ram' });
    }

    // He stops and aims, then he comes in a straight line. Whoever changes course while he is aiming is not there any more.
    function rustjaw(sim, world, e, p, m, d) {
        const T = TRICKS.rustjaw;
        const v = T.SPEED[sim.info.difficulty] || T.SPEED.normal;
        if (m.phase === 'warn') {
            hold(e);
            e.ctl.face = m.dir;
            if (sim.t < m.until) return;
            m.phase = 'burn';
            m.until = sim.t + T.BURN;
            m.bit = false;
            show(sim, e, 'on', m.until, { r: v * T.BURN, a: m.dir });
        }
        if (m.phase === 'burn') {
            hold(e);
            e.ctl.face = m.dir;
            e.ctl.thrust = 1;
            e.ctl.boost = true;
            if (!m.bit) {
                e.heading = m.dir;
                e.vx = Math.cos(m.dir) * v;
                e.vy = Math.sin(m.dir) * v;
            }
            if (!m.bit && d <= e.stats.radius + p.stats.radius + 12) {
                bite(sim, world, e, p, m, v);
            }
            if (sim.t < m.until) return;
            m.phase = 'rest';
            m.until = sim.t + T.REST;
            show(sim, e, 'off', 0);
        }
        if (m.phase === 'rest') {
            hold(e);
            if (sim.t < m.until) return;
            m.phase = '';
            m.next = sim.t + T.EVERY - T.WARN - T.BURN - T.REST;
        }
        if (sim.t < m.next || d < T.MIN || d > T.MAX || p.cloaked) return;
        // the line is fixed from here on: to where the captain will be if he does nothing
        const when = T.WARN + d / v;
        const dx = p.x + p.vx * when - e.x;
        const dy = p.y + p.vy * when - e.y;
        if (Math.hypot(dx, dy) > v * T.BURN) return; // he would stop short
        m.dir = Math.atan2(dy, dx);
        m.phase = 'warn';
        m.until = sim.t + T.WARN;
        show(sim, e, 'warn', m.until, { r: v * T.BURN, a: m.dir });
        cue(sim, 'rustjaw', 'alert');
    }

    // Three mines fly to where the captain will be when they are armed. They burst at the hull, whatever the size of the ship.
    function sszil(sim, world, e, p, m, d) {
        const T = TRICKS.sszil;
        for (let i = 0; i < sim.shots.length; i++) {
            const s = sim.shots[i];
            const gap = Math.max(0, Math.hypot(s.x - p.x, s.y - p.y) - p.stats.radius);
            if (s.kind !== 'mine' || s.owner !== e.id || !s.armed || !(s.hp > 0) || gap > T.TRIGGER + 6 || !(p.hp > 0)) continue;
            const dmg = sim.lair.dps * T.BITE * (1 - 0.5 * gap / T.BLAST);
            s.hp = 0;
            m.hits = num(m.hits) + 1;
            const res = ST.simHit.damage(sim, world, p, dmg, 0, e.id, 'blast');
            H().emit(sim, { type: 'hit', target: p.id, by: e.id, x: p.x, y: p.y, dmg: dmg, shield: res.hull <= 0, kind: 'blast' });
            H().emit(sim, { type: 'blast', x: s.x, y: s.y, r: T.BLAST, owner: e.id, item: s.item });
        }
        if (sim.lair.trick && sim.t >= sim.lair.trick.until) show(sim, e, 'off', 0);
        if (sim.t < m.next || d > T.REACH || p.cloaked) return;
        m.next = sim.t + T.EVERY;
        const x = p.x + p.vx * T.LEAD;
        const y = p.y + p.vy * T.LEAD;
        const a = Math.atan2(y - e.y, x - e.x);
        const far = Math.hypot(x - e.x, y - e.y) - e.stats.radius;
        let laid = 0;
        for (let k = -1; k <= 1; k++) {
            if (ST.simWeapons.dropMine(sim, e, { item: 'brood_rack', angle: a + k * T.FAN, speed: ST.util.clamp(far, 80, 400), life: T.LIFE, max: T.MAX })) laid += 1;
        }
        if (!laid) return;
        show(sim, e, 'on', sim.t + T.LEAD, { x: x, y: y, r: T.BLAST });
        cue(sim, 'sszil');
    }

    // A hum as a warning, the storm, a rest. In her storm she can hardly move: that is the time to get out of it.
    function iikra(sim, world, e, p, m, d) {
        const T = TRICKS.iikra;
        if (m.phase === '' && sim.t >= m.next && d <= 2 * T.R) {
            m.phase = 'warn';
            m.until = sim.t + T.WARN;
            show(sim, e, 'warn', m.until, { r: T.R });
            cue(sim, 'iikra');
        } else if (m.phase === 'warn' && sim.t >= m.until) {
            m.phase = 'on';
            m.until = sim.t + T.ON;
            show(sim, e, 'on', m.until, { r: T.R });
        } else if (m.phase === 'on' && sim.t >= m.until) {
            m.phase = '';
            m.next = sim.t + T.OFF - T.WARN;
            show(sim, e, 'off', 0, { r: T.R });
            cue(sim, 'iikra_off', 'info');
        }
        if (m.phase === '') return;
        const slow = T.SLOW * e.stats.speed;
        const v = Math.hypot(e.vx, e.vy);
        if (v > slow) {
            const k = Math.max(slow / v, 1 - 2 * DT);
            e.vx *= k;
            e.vy *= k;
        }
        sim.lair.trick.x = e.x;
        sim.lair.trick.y = e.y;
        if (m.phase !== 'on' || d > T.R || !(p.hp > 0)) return;
        m.wet = num(m.wet) + DT;
        p.shield = Math.max(0, p.shield - T.SHIELD * p.maxShield * DT);
        p.energy = Math.max(0, p.energy - T.ENERGY * p.maxEnergy * DT);
        p.flags.lastHit = sim.t;
    }

    // Three quiet seconds and her drones sew. She takes them herself: after every fifth of her hull she runs for a moment.
    function vesper(sim, world, e, p, m) {
        const T = TRICKS.vesper;
        const left = e.hp / e.maxHp;
        if (left > m.mark) m.mark = left;
        if (sim.t >= num(m.run) && m.mark - left >= T.STEP) {
            m.run = sim.t + T.RUN;
            m.mark = left;
        }
        if (sim.t < num(m.run)) {
            // never far from her workshop
            const L = sim.lair;
            const away = dist(e, L) > 2200 ? Math.atan2(L.y - e.y, L.x - e.x) : Math.atan2(e.y - p.y, e.x - p.x);
            hold(e);
            e.ctl.face = away + 0.4 * Math.sin(sim.t * 2);
            e.ctl.thrust = 1;
        }
        const quiet = sim.t - (e.flags.lastHit === undefined ? m.t0 : e.flags.lastHit);
        const sews = quiet >= T.QUIET && left < 1 && sim.t - m.t0 < K.LONG;
        if (sews) e.hp = Math.min(e.maxHp, e.hp + T.HEAL * e.maxHp * DT);
        if (sews === (m.phase === 'on')) return;
        m.phase = sews ? 'on' : '';
        show(sim, e, sews ? 'on' : 'off', 0);
        if (sews) cue(sim, 'vesper');
    }

    // The lantern goes out, and he comes back behind the captain. A hit in the dark lights it again.
    function abbot(sim, world, e, p, m, d) {
        const T = TRICKS.abbot;
        const left = e.hp / e.maxHp;
        if (m.phase === 'on') {
            const back = Math.hypot(p.vx, p.vy) > 40 ? Math.atan2(p.vy, p.vx) : p.heading;
            const x = p.x - Math.cos(back) * T.BEHIND;
            const y = p.y - Math.sin(back) * T.BEHIND;
            const gap = Math.hypot(x - e.x, y - e.y);
            hold(e);
            e.ctl.face = gap > 60 ? Math.atan2(y - e.y, x - e.x) : Math.atan2(p.y - e.y, p.x - e.x);
            if (e.cloaked && sim.t < m.until) {
                const v = Math.min(T.SPEED * e.stats.speed, 3 * gap);
                const a = Math.atan2(y - e.y, x - e.x);
                e.vx = Math.cos(a) * v;
                e.vy = Math.sin(a) * v;
                return;
            }
            m.caught = !e.cloaked;
            e.cloaked = false;
            m.phase = '';
            m.seen = sim.t;
            m.mark = left;
            e.ai.timer = 0.6;
            if (m.locked && !sim.target) ST.sim.setTarget(sim, e.id);
            show(sim, e, 'off', 0);
            return;
        }
        m.seen = m.seen === undefined ? m.t0 : m.seen;
        if (sim.t - m.seen < T.GAP || (sim.t - m.seen < T.SEEN && m.mark - left < T.STEP)) return;
        m.phase = 'on';
        m.until = sim.t + T.DARK;
        m.locked = sim.target === e.id;
        e.cloaked = true;
        e.flags.cloakT = sim.t;
        show(sim, e, 'on', m.until);
        cue(sim, 'abbot');
    }

    const ACT = { kettle: kettle, rustjaw: rustjaw, sszil: sszil, iikra: iikra, vesper: vesper, abbot: abbot };

    // ST.simAi.step calls this for a ship with flags.legend, after its normal steering of the tick.
    function step(sim, world, e) {
        const L = sim.lair;
        if (!L || L.ent !== e.id || L.state !== 'awake') return;
        const p = sim.ents[0];
        // she is here for the captain and for nobody else; out of her sight she waits at home
        if (ST.simAi.lostCloaked(sim, e, p)) {
            if (e.ai.state !== 'travel' || !e.ai.data.home) ST.simAi.setState(sim, e, 'travel', { target: 0, dest: { kind: 'point', id: null, x: L.x, y: L.y } });
            e.ai.data.home = true;
            return;
        }
        e.ai.data.home = false;
        if (e.ai.state !== 'attack' || e.ai.target !== 1) ST.simAi.setState(sim, e, 'attack', { target: 1 });
        ACT[L.legend](sim, world, e, p, L.m, dist(e, p));
    }

    // ---- the end of a fight -------------------------------------------------------------------------------------------------------------

    function sendHome(sim) {
        matesOf(sim).forEach(function (o) {
            o.flags.stanceSet = { stance: 'neutral', until: 1e9 };
            o.flags.provoked = false;
            o.flags.fleeing = true;
            o.stance = 'neutral';
            const out = H().ringPoint(sim, Math.atan2(o.y, o.x));
            ST.simAi.setState(sim, o, 'jumpout', { target: 0, dest: { kind: 'jump', id: null, x: out.x, y: out.y } });
        });
        sim.shots.forEach(function (s) { if (s.kind === 'mine' && s.owner === sim.lair.ent) s.hp = 0; });
    }

    function defeat(sim, world, i, e) {
        const L = sim.lair;
        const x = LIST[i - 1];
        const f = flagsOf(world);
        const wall = {};
        for (let k = 1; k <= LIST.length; k++) wall[k] = shown(world, k);
        f['lg' + i] = 3;
        if (f.lgHunt === i) f.lgHunt = 0;
        f.lgTry = 0;
        const item = { item: x.item };
        const last = defeated(world) === LIST.length;
        ST.player.log(world, text('log.down', { name: nameOf(i), item: item }));
        ST.events.pushNews(world, { kind: 'legend.down', text: text(x.id + '.news'), art: 'battle' });
        if (last) ST.player.log(world, text('log.all'));
        if (!L || L.ent !== e.id) return;
        L.state = 'dead';
        L.trick = null;
        report(sim, 'down', { x: e.x, y: e.y });
        sendHome(sim);
        say(sim, 'down', 10);
        later(sim, 2, 'msg.prize', { item: item }, 'good');
        for (let k = 1; k <= LIST.length; k++) if (!wall[k] && shown(world, k)) later(sim, 7, 'msg.poster', { name: nameOf(k) }, 'info');
        if (last) later(sim, 7, 'msg.all', {}, 'good');
        if (sim.nav.kind === 'field' && sim.nav.id === 'lair') ST.sim.setNav(sim, null);
    }

    // Every ship the captain destroys. A pirate in a lawless system may have had the logbook with the way to the lair on board.
    function killed(sim, world, ent) {
        const f = ent.flags;
        const own = indexOf(f.legend);
        if (own) {
            if (stateOf(world, own) === 2) defeat(sim, world, own, ent);
            return;
        }
        if (ent.role !== 'pirate' || f.legendMate || sim.info.security > K.KILL_SEC) return;
        const i = open(world) ? hunted(world) : 0;
        if (!i || stateOf(world, i) !== 1) return;
        const r = ST.rng.stream(world.seed, 'legend-lead', LIST[i - 1].id, 'kill', sim.info.systemId, Math.floor(world.day * 1440), ent.id);
        if (!r.chance(K.KILL_CHANCE)) return;
        const ref = lead(world, i);
        if (ref) H().msg(sim, KEY + 'msg.logbook', { lead: ref }, 'good');
    }

    // The legend goes back into hiding: the captain has got away. She is whole again when he returns.
    function breakOff(sim, L, e) {
        say(sim, 'leave', 10);
        sendHome(sim);
        L.state = 'hidden';
        L.left = true;
        L.trick = null;
        L.ent = 0;
        H().emit(sim, { type: 'jumpout', id: e.id, x: e.x, y: e.y, heading: e.heading, toS: null, gate: false, flags: H().flagsOf(e) });
        e.flags.remove = 'jump';
        H().msg(sim, KEY + 'msg.away', { name: calledOf(indexOf(L.legend)) }, 'info');
    }

    // Nobody gets between a legend and her guest: patrols, traders and other pirates make off, and no stranger calls in the middle of the fight.
    function clearOut(sim, e) {
        sim.flags.hailCool = Math.max(sim.flags.hailCool, sim.t + 5);
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === e || o.flags.legendMate || o.flags.mission || o.flags.leader === 1) continue;
            const d = dist(o, e);
            // a ship at cruise speed must not run her over
            if (d < 1500 && Math.hypot(o.vx, o.vy) > 400) o.flags.remove = 'far';
            if (sim.tick % 30 !== 0 || o.flags.fleeing || o.disabled > 0 || d > K.SCARE) continue;
            o.flags.fleeing = true;
            ST.simAi.setState(sim, o, 'flee', { target: e.id });
        }
    }

    function fight(sim, world, L) {
        const p = sim.ents[0];
        const e = shipOf(sim);
        const m = L.m;
        if (!e) {
            // somebody else was faster: the ship is gone, the pirate is not, and the poster stays on the wall
            L.state = 'dead';
            L.trick = null;
            sendHome(sim);
            H().msg(sim, KEY + 'msg.stolen', { name: calledOf(indexOf(L.legend)) }, 'info');
            return;
        }
        if (sim.end || !(e.hp > 0)) return;
        if (e.disabled > 0 && (L.trick || m.phase)) {
            m.phase = '';
            m.seen = sim.t;
            m.next = Math.max(m.next, sim.t + 3);
            if (L.trick) show(sim, e, 'off', 0);
        }
        // whoever has just been stunned gets a pause before it can happen again
        if (p.disabled > 0) {
            p.disabled = Math.min(p.disabled, K.STUN);
            m.stun = sim.t + p.disabled + K.STUN_REST;
        } else if (sim.t < num(m.stun)) p.flags.ionLoad = 0;
        clearOut(sim, e);
        const late = sim.t - m.t0 - K.LONG;
        if (late > 0) {
            if (!m.worn) H().msg(sim, KEY + 'cue.worn', {}, 'good');
            m.worn = true;
            e.shield = Math.min(e.shield, e.maxShield * Math.max(0, 1 - late / K.FADE));
            if (late > K.FADE && e.hp > K.LAST * e.maxHp) e.hp -= K.BURN * e.maxHp * DT;
        }
        if (e.hp < 0.5 * e.maxHp) say(sim, 'half', 5);
        if (p.hp < 0.3 * p.maxHp) say(sim, 'low', 4);
        // out of her reach: far away and not shooting at her any more, or very far away
        const gone = dist(p, L);
        m.far = gone > 2 * K.LEASH || (gone > K.LEASH && sim.t - num(e.flags.lastHit) > K.BUSY) ? m.far + DT : 0;
        if (m.far >= K.LEASH_T) breakOff(sim, L, e);
    }

    // Once per simulation tick, after the rocks and before the signals.
    function tick(sim, world) {
        const L = sim.lair;
        if (!L) return;
        if (L.state === 'hidden') approach(sim, world, L);
        else if (L.state === 'awake') fight(sim, world, L);
        if (L.lines && (L.lines.length || L.later.length)) speak(sim, L);
    }

    ST.legends = {
        LIST: LIST,
        TRICKS: TRICKS,
        posters: posters,
        hunt: hunt,
        addLead: addLead,
        rumour: rumour,
        marks: marks,
        onCreate: onCreate,
        tick: tick,
        wake: wake,
        step: step,
        killed: killed,
        owned: owned,
        modsFor: modsFor
    };
})(typeof window !== 'undefined' ? window : globalThis);
