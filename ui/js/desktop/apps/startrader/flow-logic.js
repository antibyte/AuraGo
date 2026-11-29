/* StarTrader flow-logic: the constants and pure functions of the flow (states, transitions, settings, storage, event routes, music cues, death plans). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const STATES = ['boot', 'title', 'newgame', 'hub', 'space', 'hyper', 'end'];
    const OVERLAYS = ['pause', 'map', 'load', 'save', 'settings', 'help', 'comm', 'status'];
    const TRANSITIONS = {
        boot: ['title'], title: ['newgame', 'hub', 'end'], newgame: ['title', 'hub'], hub: ['hub', 'space', 'end', 'title'],
        space: ['hub', 'hyper', 'end', 'title'], hyper: ['space'], end: ['hub', 'title', 'newgame']
    };
    const OVERLAYS_IN = {
        boot: [], title: ['load', 'settings', 'help'], newgame: ['help'], hub: ['pause', 'load', 'save', 'settings', 'help', 'comm'],
        space: ['pause', 'map', 'load', 'settings', 'help', 'comm', 'status'], hyper: [], end: ['load']
    };
    const ACTION_MAP = {
        pause: 'openPause', map: 'openMap', status: 'openStatus', help: 'openHelp', view: 'toggleView', hail: 'hail', dock: 'dock',
        jump: 'jump', autopilot: 'autopilot', cruise: 'cruise', board: 'board', target_next: 'targetHostile',
        target_nearest: 'targetNearest', target_cycle: 'targetNext', warp: 'warp', zoom_in: 'zoomIn', zoom_out: 'zoomOut',
        cloak: 'cloak', sos: 'sos'
    };
    const DT = 1 / 60;
    const MAX_STEPS = 30;
    const SLOTS = ['auto', '1', '2', '3'];
    // A dock is forced too: a landing within the gap after a launch must not leave the autosave at the place the flight began.
    // Leaving (close, quit) is forced as well: a sale made within the gap must not be lost by closing the window.
    const FORCED_AUTOSAVES = ['newgame', 'launch', 'dock', 'respawn', 'victory', 'close', 'quit'];
    const MAX_OVERLAYS = 2;
    const LOAD_REASONS = ['too_big', 'json', 'format', 'version', 'invalid'];
    const STORAGE_PREFIX = 'aurago.desktop.startrader.';
    const MAX_VALUE_CHARS = 1048576;
    const IDLE_INPUT = Object.freeze({ thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false });

    const DEFAULTS = Object.freeze({
        music: 0.7, sfx: 0.8, muted: false, quality: 'auto', view: '3d', reducedMotion: false, grain: true, controls: 'keys',
        lastSlot: 'auto'
    });
    const ENUMS = {
        quality: ['auto', 'low', 'medium', 'high', 'ultra'], view: ['3d', '2d'], controls: ['keys', 'mouse'], lastSlot: SLOTS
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
            grain: typeof o.grain === 'boolean' ? o.grain : DEFAULTS.grain, controls: DEFAULTS.controls, lastSlot: DEFAULTS.lastSlot
        };
        Object.keys(ENUMS).forEach((key) => {
            if (typeof o[key] === 'string' && ENUMS[key].indexOf(o[key]) >= 0) out[key] = o[key];
        });
        return out;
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
        charge: ['sfx', 'hud'], cruise: ['sfx', 'hud'], warp: ['hud']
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

    function musicFor(state, overlay, world, sim, dock) {
        const mt = ST.musicTracks;
        if (!mt || !mt.paramsFor || state === 'boot') return null;
        const ok = (id) => (Array.isArray(mt.SITUATIONS) ? mt.SITUATIONS.indexOf(id) >= 0 : true);
        let out = null;
        try {
            if (state === 'title' || state === 'newgame' || !world) {
                out = { id: 'title', params: mt.paramsFor('title', 0, 'league') };
            } else {
                const here = dock || (state === 'hub' && ST.world ? ST.world.dock(world) : null);
                let id = null;
                if (state === 'hub') id = here ? mt.portSituation(here) : 'port_frontier';
                else if (state === 'space') id = sim ? mt.flightSituation(sim) : 'cruise';
                else if (state === 'hyper') id = 'hyper';
                else if (state === 'end') id = overlay === 'victory' ? 'win' : 'loss';
                if (!id) return null;
                out = { id: id, params: mt.paramsFor(world.seed, world.loc.g, archetypeFor(world, here || null)) };
            }
        } catch (e) {
            return null;
        }
        return out && ok(out.id) ? out : null;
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

    ST.flowLogic = {
        STATES: STATES, OVERLAYS: OVERLAYS, TRANSITIONS: TRANSITIONS, OVERLAYS_IN: OVERLAYS_IN, ACTION_MAP: ACTION_MAP, DT: DT, MAX_STEPS: MAX_STEPS,
        SLOTS: SLOTS, FORCED_AUTOSAVES: FORCED_AUTOSAVES, MAX_OVERLAYS: MAX_OVERLAYS, LOAD_REASONS: LOAD_REASONS, IDLE_INPUT: IDLE_INPUT,
        DEFAULTS: DEFAULTS, sanitize: sanitize, makeStorage: makeStorage, stepCount: stepCount, routeEvent: routeEvent,
        musicFor: musicFor, archetypeFor: archetypeFor, deathPlan: deathPlan
    };
})(typeof window !== 'undefined' ? window : globalThis);
