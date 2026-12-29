/* StarTrader flow-logic: the constants and pure functions of the flow (states, transitions, settings, storage, event routes, music cues, death plans). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const STATES = ['boot', 'title', 'newgame', 'hub', 'space', 'hyper', 'end'];
    const OVERLAYS = ['pause', 'map', 'load', 'save', 'settings', 'help', 'comm', 'status', 'signal', 'crew', 'dice', 'legends'];
    const TRANSITIONS = {
        boot: ['title'], title: ['newgame', 'hub', 'end'], newgame: ['title', 'hub'], hub: ['hub', 'space', 'end', 'title'],
        space: ['hub', 'hyper', 'end', 'title'], hyper: ['space'], end: ['hub', 'title', 'newgame']
    };
    const OVERLAYS_IN = {
        boot: [], title: ['load', 'settings', 'help'], newgame: ['help'], hub: ['pause', 'load', 'save', 'settings', 'help', 'comm', 'crew', 'dice', 'legends'],
        space: ['pause', 'map', 'load', 'settings', 'help', 'comm', 'status', 'signal', 'legends'], hyper: [], end: ['load']
    };
    const ACTION_MAP = {
        pause: 'openPause', map: 'openMap', status: 'openStatus', help: 'openHelp', view: 'toggleView', hail: 'hail', dock: 'dock',
        jump: 'jump', autopilot: 'autopilot', cruise: 'cruise', board: 'board', target_next: 'targetHostile',
        target_nearest: 'targetNearest', target_cycle: 'targetNext', warp: 'warp', zoom_in: 'zoomIn', zoom_out: 'zoomOut',
        cloak: 'cloak', pulse: 'pulse', sos: 'sos', next_step: 'nextStep'
    };
    const DT = 1 / 60;
    const MAX_STEPS = 30;
    const SLOTS = ['auto', '1', '2', '3'];
    // A dock is forced too: a landing within the gap after a launch must not leave the autosave at the place the flight began.
    // Leaving (close, quit) is forced as well: a sale made within the gap must not be lost by closing the window.
    const FORCED_AUTOSAVES = ['newgame', 'launch', 'dock', 'respawn', 'victory', 'close', 'quit', 'dice'];
    const MAX_OVERLAYS = 2;
    const LOAD_REASONS = ['too_big', 'json', 'format', 'version', 'invalid'];
    const STORAGE_PREFIX = 'aurago.desktop.startrader.';
    const MAX_VALUE_CHARS = 1048576;
    const IDLE_INPUT = Object.freeze({ thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false });

    const DEFAULTS = Object.freeze({
        music: 0.7, sfx: 0.8, muted: false, quality: 'auto', view: '3d', reducedMotion: false, grain: true, controls: 'keys',
        lastSlot: 'auto', textSize: 'normal', guideNew: true, aimAssist: 'auto', musicMode: 'recorded'
    });
    const ENUMS = {
        quality: ['auto', 'low', 'medium', 'high', 'ultra'], view: ['3d', '2d'], controls: ['keys', 'mouse'], lastSlot: SLOTS,
        textSize: ['normal', 'large', 'xlarge'], aimAssist: ['auto', 'on', 'off'], musicMode: ['recorded', 'synth']
    };

    // ---- settings and storage (pure) ----

    function level(v, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.round(Math.min(1, Math.max(0, n)) * 20) / 20;
    }

    function sanitize(raw) {
        const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const out = {
            music: level(o.music, DEFAULTS.music), sfx: level(o.sfx, DEFAULTS.sfx), muted: o.muted === true,
            quality: DEFAULTS.quality, view: DEFAULTS.view, reducedMotion: o.reducedMotion === true,
            grain: typeof o.grain === 'boolean' ? o.grain : DEFAULTS.grain, controls: DEFAULTS.controls, lastSlot: DEFAULTS.lastSlot,
            textSize: DEFAULTS.textSize, guideNew: typeof o.guideNew === 'boolean' ? o.guideNew : DEFAULTS.guideNew,
            aimAssist: DEFAULTS.aimAssist, musicMode: DEFAULTS.musicMode
        };
        Object.keys(ENUMS).forEach((key) => {
            if (typeof o[key] === 'string' && ENUMS[key].indexOf(o[key]) >= 0) out[key] = o[key];
        });
        return out;
    }

    // The text size setting is a CSS zoom on the DOM layers (base stylesheet); the flight views read this factor too.
    const TEXT_ZOOM = Object.freeze({ normal: 1, large: 1.12, xlarge: 1.25 });
    function textZoom(settings) {
        const k = settings && typeof settings === 'object' ? TEXT_ZOOM[settings.textSize] : 1;
        return typeof k === 'number' ? k : 1;
    }

    // Does the ship help with aiming? The setting decides; 'auto' means careers that began with the help (world.flags.assist), except
    // on hard. A save from before the help existed has no flag and flies as it always did.
    function assistOn(settings, world) {
        const want = settings && settings.aimAssist;
        if (want === 'on') return true;
        if (want === 'off' || !world || !world.flags || world.flags.assist !== 1) return false;
        return !(world.settings && world.settings.difficulty === 'hard');
    }

    function makeStorage(ls) {
        const mem = new Map();
        const allowed = (key) => typeof key === 'string' && key.indexOf(STORAGE_PREFIX) === 0;
        return {
            get(key) {
                if (!allowed(key)) return null;
                if (ls) {
                    try {
                        const v = ls.getItem(key);
                        return v === undefined || v === null ? null : String(v);
                    } catch (e) {
                        return null;
                    }
                }
                return mem.has(key) ? mem.get(key) : null;
            },
            set(key, value) {
                if (!allowed(key)) return false;
                const text = String(value);
                if (text.length > MAX_VALUE_CHARS) return false;
                if (ls) {
                    try {
                        ls.setItem(key, text);
                        return true;
                    } catch (e) {
                        return false;
                    }
                }
                mem.set(key, text);
                return true;
            },
            remove(key) {
                if (!allowed(key)) return;
                if (ls) {
                    try {
                        ls.removeItem(key);
                    } catch (e) { /* nothing to remove */ }
                    return;
                }
                mem.delete(key);
            }
        };
    }

    // ---- pure flow logic ----

    function stepCount(acc, dtReal, speed) {
        const a = acc + dtReal * speed;
        let steps = Math.floor(a / DT + 1e-9);
        if (steps > MAX_STEPS) return { steps: MAX_STEPS, acc: 0 };
        if (steps < 0) steps = 0;
        return { steps: steps, acc: Math.max(0, a - steps * DT) };
    }

    const ROUTES = {
        fire: ['view', 'sfx'], hit: ['view', 'sfx'], shield: ['view', 'sfx'], disabled: ['view'], blast: ['view'], collide: ['view'],
        explode: ['view', 'sfx'], kill: ['view', 'hud'], crime: ['sfx', 'hud'], death: ['view'], spawn: ['view', 'hud'],
        despawn: ['view'], jumpin: ['view', 'sfx'], jumpout: ['view', 'sfx'], dock: [], launch: ['view', 'sfx'], pod: ['view'],
        scoop: ['view', 'sfx', 'hud'], board: [], hail: ['sfx', 'hud'], msg: ['sfx', 'hud'], alarm: ['sfx', 'hud'],
        charge: ['sfx', 'hud'], cruise: ['sfx', 'hud'], warp: ['hud'], pulse: ['view', 'sfx'],
        rock: ['view', 'sfx'], signal: ['sfx', 'hud'], legend: ['view', 'sfx', 'hud']
    };
    const ROUTE_ORDER = ['view', 'sfx', 'hud', 'law', 'missions'];
    const SIM_TYPES_FALLBACK = ['kill', 'explode', 'board', 'dock', 'jumpout', 'crime'];

    function routeEvent(ev, playerId) {
        if (!ev || typeof ev.type !== 'string') return [];
        const set = new Set(ROUTES[ev.type] || []);
        if (ev.type === 'shield' && ev.id === playerId) set.add('hud');
        if (ev.type === 'dock' && ev.id === playerId) set.add('sfx');
        if (ev.type === 'crime' || ev.type === 'kill') set.add('law');
        const types = ST.missions && Array.isArray(ST.missions.SIM_TYPES) ? ST.missions.SIM_TYPES : SIM_TYPES_FALLBACK;
        if (types.indexOf(ev.type) >= 0) set.add('missions');
        return ROUTE_ORDER.filter((k) => set.has(k));
    }

    function archetypeFor(world, dock) {
        const ids = ST.musicTracks && ST.musicTracks.ARCHETYPES ? ST.musicTracks.ARCHETYPES : null;
        const known = (a) => (!ids || Object.prototype.hasOwnProperty.call(ids, a)) && typeof a === 'string';
        if (dock && dock.clan) return 'pirate';
        if (!world || !ST.diplomacy || !ST.world || !ST.factions) return 'frontier';
        let ownerKey = null;
        try {
            ownerKey = ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s);
        } catch (e) {
            ownerKey = null;
        }
        if (!ownerKey) return 'frontier';
        const faction = ST.factions.get(world.seed, ownerKey);
        if (!faction) return 'frontier';
        if (faction.kind === 'clan') return 'pirate';
        return known(faction.archetype) ? faction.archetype : 'frontier';
    }

    // ---- music: which situation a screen asks for, and how fast the player may follow ----

    const HUB_TABS = { market: 'port_market', shipyard: 'port_shipyard', outfitter: 'port_outfitter', cantina: 'port_cantina', admin: 'port_admin', map: 'port_map' };
    const APPROACH_FACTOR = 3;      // a port body is near inside three times its landing range
    const DEEP_SPACE_DIST = 9000;   // no body of the system closer than this: deep space
    const HEAVY_RANGE = 4000;       // hostiles this close count for the stronger combat tier
    const HEAVY_COUNT = 3;
    const MUSIC_HOLD_MS = 5000;     // a situation plays at least this long before another one that is not urgent follows
    const MUSIC_CONFIRM_MS = 2000;  // and the wish for the new one must have stayed this long
    const COMBAT_EXIT_MS = 9000;    // a fight track is not left sooner than this
    const FIGHT_MIN_MS = 3000;      // a fight must have lasted this long to earn the victory cue
    const FIGHT_OVER_MS = 2500;     // and the alert must have stayed below combat this long
    const VICTORY_CUE_MS = 9000;

    function portKind(dock) {
        if (dock && dock.clan) return 'pirate';
        return dock && Number(dock.tech) >= 6 ? 'core' : 'frontier';
    }

    function hostilesNear(sim) {
        const list = sim && Array.isArray(sim.ents) ? sim.ents : null;
        if (!list || !list[0]) return 0;
        let n = 0;
        for (let i = 1; i < list.length; i++) {
            const e = list[i];
            if (!e || e.disabled > 0) continue;
            const hostile = e.stance === 'hostile' || (e.ai && e.ai.state === 'attack' && e.ai.target === 1);
            if (hostile && Math.hypot(e.x - list[0].x, e.y - list[0].y) <= HEAVY_RANGE) n++;
        }
        return n;
    }

    // Where the player flies: near a port body, far from every body, or somewhere in between.
    function placeOf(sim) {
        const p = sim && Array.isArray(sim.ents) ? sim.ents[0] : null;
        const bodies = sim && Array.isArray(sim.bodies) ? sim.bodies : null;
        if (!p || !bodies || !bodies.length) return 'cruise';
        let far = true;
        for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            if (b.dock && b.land > 0 && d < b.land * APPROACH_FACTOR) return 'approach';
            if (d - (b.r || 0) < DEEP_SPACE_DIST) far = false;
        }
        return far ? 'deep_space' : 'cruise';
    }

    function spaceSituation(sim, overlay) {
        if (!sim) return 'cruise';
        if (sim.jump && sim.jump.charge > 0) return 'hyper';
        const alert = Number.isFinite(sim.alert) ? sim.alert : 0;
        if (alert >= 0.6) return hostilesNear(sim) >= HEAVY_COUNT ? 'combat_heavy' : 'combat';
        if (alert >= 0.25) return 'tension';
        if (sim.travel) return 'travel';
        if (overlay === 'map') return 'port_map';
        return placeOf(sim);
    }

    // extra.tab is the open hub tab. The result carries the screen state as group: the player follows a change of group at once.
    function musicFor(state, overlay, world, sim, dock, extra) {
        const mt = ST.musicTracks;
        if (!mt || !mt.paramsFor || state === 'boot') return null;
        const ok = (id) => (Array.isArray(mt.SITUATIONS) ? mt.SITUATIONS.indexOf(id) >= 0 : true);
        let out = null;
        try {
            if (state === 'title' || state === 'newgame' || !world) {
                out = { id: 'title', params: mt.paramsFor('title', 0, 'league'), group: 'title' };
            } else {
                const here = dock || (state === 'hub' && ST.world ? ST.world.dock(world) : null);
                const tab = extra && typeof extra.tab === 'string' ? extra.tab : '';
                let id = null;
                if (state === 'hub') id = here ? (Object.prototype.hasOwnProperty.call(HUB_TABS, tab) ? HUB_TABS[tab] : mt.portSituation(here)) : 'port_frontier';
                else if (state === 'space') id = spaceSituation(sim, overlay);
                else if (state === 'hyper') id = 'hyper';
                else if (state === 'end') id = overlay === 'victory' ? 'win' : 'loss';
                if (!id) return null;
                const params = mt.paramsFor(world.seed, world.loc.g, archetypeFor(world, here || null), world.loc.s);
                if (state === 'hub' && here) params.port = portKind(here);
                out = { id: id, params: params, group: state };
            }
        } catch (e) {
            return null;
        }
        return out && ok(out.id) ? out : null;
    }

    const isCombat = (id) => id === 'combat' || id === 'combat_heavy';
    const URGENT = ['title', 'win', 'loss', 'hyper'];

    function paramKey(m) {
        const p = m.params || {};
        return m.id + '|' + (p.key !== undefined ? p.key : JSON.stringify(p));
    }

    // Decides, from a wish repeated every half second, what the player is told. A wish for another situation must stay a while and
    // the playing one must have played a while; a fight, a change of screen, the title and the end follow at once. The first wish
    // after a fight that was won earns a short victory cue. The clock is an argument: nothing in here reads the time.
    function createMusicGate(opts) {
        const o = opts || {};
        const hold = Number.isFinite(o.holdMs) ? o.holdMs : MUSIC_HOLD_MS;
        const confirm = Number.isFinite(o.confirmMs) ? o.confirmMs : MUSIC_CONFIRM_MS;
        let cur = null, curAt = -1e9, pend = null;
        let fightAt = null, calmAt = null, cueUntil = 0;

        function track(raw, now) {
            if (isCombat(raw.id)) {
                if (fightAt === null) fightAt = now;
                calmAt = null;
                cueUntil = 0;
                return false;
            }
            if (fightAt === null) return false;
            if (raw.group !== 'space' || raw.id === 'hyper') { fightAt = null; calmAt = null; return false; }
            if (calmAt === null) calmAt = now;
            if (now - calmAt < FIGHT_OVER_MS) return false;
            const won = calmAt - fightAt >= FIGHT_MIN_MS;
            fightAt = null;
            calmAt = null;
            if (won) cueUntil = now + VICTORY_CUE_MS;
            return won;
        }

        function apply(m, now, quick) {
            cur = m;
            curAt = now;
            pend = null;
            return Object.assign({}, m, { quick: quick === true });
        }

        function step(raw, now) {
            if (!raw || !Number.isFinite(now)) return null;
            const started = track(raw, now);
            let want = raw;
            if (cueUntil > now && raw.group === 'space' && !isCombat(raw.id) && raw.id !== 'hyper') {
                want = { id: 'victory', params: raw.params, group: 'space' };
            }
            if (cur === null) return apply(want, now, true);
            if (want.id === cur.id) {
                pend = null;
                return paramKey(want) === paramKey(cur) ? null : apply(want, now);
            }
            const rank = (id) => (id === 'combat_heavy' ? 2 : (isCombat(id) ? 1 : 0));
            const urgent = started || URGENT.indexOf(want.id) >= 0 || want.group !== cur.group || rank(want.id) > rank(cur.id)
                || (cur.id === 'victory' && cueUntil <= now);
            if (urgent) return apply(want, now, true);
            if (isCombat(cur.id) && fightAt !== null) return null;   // the end of the fight is not yet judged: won or not
            if (!pend || pend.id !== want.id) pend = { id: want.id, at: now };
            const need = isCombat(cur.id) ? COMBAT_EXIT_MS : hold;
            if (now - pend.at >= confirm && now - curAt >= need) return apply(want, now);
            return null;
        }

        return { step: step, current: () => cur, reset: () => { cur = null; curAt = -1e9; pend = null; fightAt = null; calmAt = null; cueUntil = 0; } };
    }

    function deathPlan(res, autoExists, cause) {
        const outcome = res && res.outcome;
        const fee = res && res.fee ? res.fee : 0;
        if (outcome === 'rescued') {
            return { to: 'hub', removeAuto: false, toast: { key: 'startrader.flow.rescued', params: { cr: { cr: fee } } }, end: null };
        }
        if (outcome === 'pod') {
            return { to: 'hub', removeAuto: false, toast: { key: 'startrader.flow.podded', params: {} }, end: null };
        }
        if (outcome === 'gameover') {
            return { to: 'end', removeAuto: true, toast: null, end: { kind: 'gameover', cause: cause, canLoad: false } };
        }
        return { to: 'end', removeAuto: false, toast: null, end: { kind: 'gameover', cause: cause, canLoad: !!autoExists } };
    }

    // The hint shown at a launch: the key to toast, or null. Without a nav target the player is told how to plan one; otherwise the
    // three keys of a short trip, for the first three flights of a game that has not jumped yet (world.flags.flightHints counts them); the no-course line is capped at five (noCourseHints).
    function launchHint(world, sim) {
        const flags = world && world.flags;
        const jumps = world && world.player && world.player.stats ? Number(world.player.stats.jumps) || 0 : 0;
        if (!flags || jumps > 0) return null;
        if (!sim || !sim.nav || !sim.nav.kind) {
            const seen = Number(flags.noCourseHints) || 0;
            if (seen >= 5) return null;
            flags.noCourseHints = seen + 1;
            return 'startrader.flow.noCourseHint';
        }
        const shown = Number(flags.flightHints) || 0;
        if (shown >= 3) return null;
        flags.flightHints = shown + 1;
        // a stored course already exists: say what the keys do now instead of telling the player to set one
        return world.course && Array.isArray(world.course.path) ? 'startrader.flow.courseHint' : 'startrader.flow.flightHint';
    }

    // The snapshot entries ({ m, title }) whose mission is now marked failed, at most three.
    function failedMissions(before) {
        return (Array.isArray(before) ? before : []).filter(function (b) { return b && b.m && b.m.state === 'failed'; }).slice(0, 3);
    }

    // The arrival toast after a jump or gate: when the stored course ended here (ST.course.step said 'arrived') it names the next step too.
    function arrivalToast(courseResult, system) {
        return { key: courseResult === 'arrived' ? 'startrader.flow.arrivedCourse' : 'startrader.flow.arrived', params: { system: system || '' } };
    }

    // The missions of a mission-event result that are now failed and not yet announced; `seen` (a Set of mission ids) makes each one count once.
    function newFailures(changed, seen) {
        const out = [];
        (Array.isArray(changed) ? changed : []).forEach(function (m) {
            if (!m || m.state !== 'failed' || seen.has(m.id)) return;
            seen.add(m.id);
            if (seen.size > 64) seen.delete(seen.values().next().value);
            out.push(m);
        });
        return out;
    }

    ST.flowLogic = {
        launchHint: launchHint, failedMissions: failedMissions, arrivalToast: arrivalToast, newFailures: newFailures,
        STATES: STATES, OVERLAYS: OVERLAYS, TRANSITIONS: TRANSITIONS, OVERLAYS_IN: OVERLAYS_IN, ACTION_MAP: ACTION_MAP, DT: DT, MAX_STEPS: MAX_STEPS,
        SLOTS: SLOTS, FORCED_AUTOSAVES: FORCED_AUTOSAVES, MAX_OVERLAYS: MAX_OVERLAYS, LOAD_REASONS: LOAD_REASONS, IDLE_INPUT: IDLE_INPUT,
        DEFAULTS: DEFAULTS, TEXT_ZOOM: TEXT_ZOOM, textZoom: textZoom, assistOn: assistOn, sanitize: sanitize, makeStorage: makeStorage, stepCount: stepCount, routeEvent: routeEvent,
        musicFor: musicFor, createMusicGate: createMusicGate, archetypeFor: archetypeFor, deathPlan: deathPlan
    };
})(typeof window !== 'undefined' ? window : globalThis);
