/* Beyond Robinson world: the client's copy of the island. It only mirrors the server; no game state lives here. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;

    const WIDTH = 40;
    const HEIGHT = 28;
    // The terrain numbers of the server (internal/beyond/robinson/world.go).
    const TERRAIN = Object.freeze({ DEEP: 0, SHALLOW: 1, SAND: 2, GRASS: 3, JUNGLE: 4, ROCK: 5, CLIFF: 6, SPRING: 7, MOUNTAIN: 8 });
    // The kinds of weather and the range of the felt temperature of the server.
    const WEATHER_KINDS = Object.freeze(['clear', 'cloudy', 'fog', 'rain', 'storm', 'heatwave']);
    const MIN_FELT = -5;
    const MAX_FELT = 5;
    const NIGHT_START = 20 * 60;
    const NIGHT_END = 6 * 60;
    const DAWN_START = 5 * 60;
    const DAWN_END = 7 * 60;
    const DUSK_START = 18 * 60;

    function normalizeAgent(a) {
        const v = core.isObj(a) && core.isObj(a.vitals) ? a.vitals : {};
        return {
            x: Number(a && a.x) || 0,
            y: Number(a && a.y) || 0,
            vitals: {
                hunger: Number(v.hunger) || 0, thirst: Number(v.thirst) || 0,
                energy: Number(v.energy) || 0, health: Number(v.health) || 0
            },
            hand: core.asArray(a && a.hand).map(Number),
            temp: Number(a && a.temp) || 0,
            felt: core.clamp(Math.round(Number(a && a.felt) || 0), MIN_FELT, MAX_FELT),
            status: core.asArray(a && a.status).filter(core.isObj).map(function (s) {
                return { kind: String(s.kind || ''), minutes: Math.max(0, Math.round(Number(s.minutes) || 0)) };
            }),
            dead: !!(a && a.dead),
            cause: String((a && a.cause) || '')
        };
    }

    function normalizeWeather(w) {
        return {
            kind: core.isObj(w) && WEATHER_KINDS.indexOf(w.kind) !== -1 ? w.kind : 'clear',
            wind: core.clamp(Math.round(Number(w && w.wind) || 0), 0, 3),
            until: core.clamp(Math.round(Number(w && w.until) || 0), 0, 1440),
            next_kind: core.isObj(w) && WEATHER_KINDS.indexOf(w.next_kind) !== -1 ? w.next_kind : '',
            next_wind: core.clamp(Math.round(Number(w && w.next_wind) || 0), 0, 3)
        };
    }

    function normalizeClock(c) {
        return { day: Number(c && c.day) || 1, minutes: Number(c && c.minutes) || 0 };
    }

    // The tiles that burn right now (internal/beyond/robinson/fire.go).
    function normalizeFires(list) {
        return core.asArray(list).filter(core.isObj).map(function (f) {
            return { x: Number(f.x) | 0, y: Number(f.y) | 0, minutes: Math.max(0, Math.round(Number(f.minutes) || 0)) };
        });
    }

    // The tiles the agent dug: a hole on the map (internal/beyond/robinson/world.go).
    function normalizeDug(list) {
        return core.asArray(list).filter(core.isObj).map(function (p) {
            return { x: Number(p.x) | 0, y: Number(p.y) | 0 };
        });
    }

    function terrainAt(world, x, y) {
        if (x < 0 || y < 0 || x >= world.width || y >= world.height) return TERRAIN.DEEP;
        return world.tiles[y * world.width + x] | 0;
    }

    function isNight(clock) {
        const m = clock.minutes % 1440;
        return m >= NIGHT_START || m < NIGHT_END;
    }

    // Smooth daylight tint {r,g,b,a} across dawn, daytime, dusk and night.
    function daylightTint(clock) {
        const m = ((clock.minutes % 1440) + 1440) % 1440;
        if (m >= NIGHT_START || m < DAWN_START) {
            return { r: 6, g: 10, b: 34, a: 0.6 };
        }
        if (m < DAWN_END) {
            const t = (m - DAWN_START) / (DAWN_END - DAWN_START);
            if (t < 0.5) {
                const k = t * 2;
                return {
                    r: Math.round(6 + (235 - 6) * k),
                    g: Math.round(10 + (135 - 10) * k),
                    b: Math.round(34 + (85 - 34) * k),
                    a: 0.6 * (1 - k) + 0.18 * k
                };
            }
            const k = (t - 0.5) * 2;
            return { r: 235, g: 135, b: 85, a: 0.18 * (1 - k) };
        }
        if (m >= DUSK_START) {
            const t = (m - DUSK_START) / (NIGHT_START - DUSK_START);
            if (t < 0.5) {
                const k = t * 2;
                return { r: 225, g: 105, b: 68, a: 0.22 * k };
            }
            const k = (t - 0.5) * 2;
            return {
                r: Math.round(225 + (6 - 225) * k),
                g: Math.round(105 + (10 - 105) * k),
                b: Math.round(68 + (34 - 68) * k),
                a: 0.22 * (1 - k) + 0.6 * k
            };
        }
        return { r: 0, g: 0, b: 0, a: 0 };
    }

    // The decoration of the island: the server's palms and a seeded scatter that depends on the terrain.
    function buildDeco(world) {
        const out = [];
        const seed = world.seed | 0;
        core.asArray(world.palms).forEach(function (p) {
            if (!core.isObj(p)) return;
            out.push({ kind: 'palm', x: Number(p.x) | 0, y: Number(p.y) | 0, dx: 0, dy: 0, scale: 1 });
        });
        for (let y = 0; y < world.height; y++) {
            for (let x = 0; x < world.width; x++) {
                const terrain = terrainAt(world, x, y);
                if (terrain < TERRAIN.SAND || terrain === TERRAIN.CLIFF || terrain === TERRAIN.SPRING || terrain === TERRAIN.MOUNTAIN) continue;
                const r = core.hash3(seed, x, y);
                const r2 = core.hash3(seed ^ 0x5bd1e995, x, y);
                let kind = '';
                if (terrain === TERRAIN.GRASS) kind = r < 0.10 ? 'grass' : (r < 0.14 ? 'bush' : (r < 0.17 ? 'flowers' : ''));
                else if (terrain === TERRAIN.JUNGLE) kind = r < 0.22 ? 'bush' : (r < 0.34 ? 'grass' : '');
                else if (terrain === TERRAIN.SAND) kind = r < 0.03 ? 'log' : (r < 0.05 ? 'boulder' : '');
                else if (terrain === TERRAIN.ROCK) kind = r < 0.12 ? 'boulder' : '';
                if (!kind) continue;
                out.push({
                    kind: kind, x: x, y: y,
                    dx: (r2 - 0.5) * 0.5, dy: (core.hash3(seed ^ 0x27d4eb2f, x, y) - 0.5) * 0.4,
                    scale: 0.8 + r2 * 0.3
                });
            }
        }
        return out;
    }

    // create(snapshot) builds the island from the run's snapshot ({world, persona, seed}).
    function create(snapshot) {
        const w = core.isObj(snapshot) && core.isObj(snapshot.world) ? snapshot.world : {};
        const world = {
            seed: Number(w.seed) || 0,
            width: Number(w.width) || WIDTH,
            height: Number(w.height) || HEIGHT,
            tiles: core.b64ToBytes(w.tiles),
            palms: core.asArray(w.palms),
            places: core.asArray(w.places),
            recipes: core.asArray(w.recipes),
            workshop: core.isObj(w.workshop) ? w.workshop : {},
            objects: new Map(),
            structures: new Map(),
            fires: normalizeFires(w.fires),
            dug: normalizeDug(w.dug),
            water_holes: normalizeDug(w.water_holes),
            agent: normalizeAgent(w.agent),
            clock: normalizeClock(w.clock),
            weather: normalizeWeather(w.weather),
            phase: typeof w.phase === 'string' ? w.phase : '',
            tide: typeof w.tide === 'string' ? w.tide : '',
            steps: Number(w.steps) || 0,
            persona: core.isObj(snapshot) ? snapshot.persona : null,
            deco: []
        };
        core.asArray(w.objects).forEach(function (o) {
            if (core.isObj(o) && typeof o.id === 'number') world.objects.set(o.id, o);
        });
        core.asArray(w.structures).forEach(function (s) {
            if (core.isObj(s) && typeof s.id === 'number') world.structures.set(s.id, s);
        });
        world.deco = buildDeco(world);
        return world;
    }

    // applyDelta writes what one action changed into the island.
    function applyDelta(world, delta) {
        if (!core.isObj(delta)) return;
        if (core.isObj(delta.agent)) world.agent = normalizeAgent(delta.agent);
        if (core.isObj(delta.workshop)) world.workshop = delta.workshop;
        if (core.isObj(delta.clock)) world.clock = normalizeClock(delta.clock);
        if (core.isObj(delta.weather)) world.weather = normalizeWeather(delta.weather);
        if (typeof delta.phase === 'string') world.phase = delta.phase;
        if (typeof delta.tide === 'string') world.tide = delta.tide;
        if (Array.isArray(delta.water_holes)) world.water_holes = normalizeDug(delta.water_holes);
        core.asArray(delta.objects).forEach(function (o) {
            if (core.isObj(o) && typeof o.id === 'number') world.objects.set(o.id, o);
        });
        core.asArray(delta.structures).forEach(function (s) {
            if (core.isObj(s) && typeof s.id === 'number') world.structures.set(s.id, s);
        });
        core.asArray(delta.removed).forEach(function (id) {
            world.objects.delete(Number(id));
        });
        core.asArray(delta.removed_structures).forEach(function (id) {
            world.structures.delete(Number(id));
        });
        // The server sends every burning tile with every step, so that the island never shows a fire that is out.
        if (Array.isArray(delta.fires)) world.fires = normalizeFires(delta.fires);
        // A palm that burned takes the decoration with it.
        if (Array.isArray(delta.palms)) {
            world.palms = delta.palms;
            world.deco = buildDeco(world);
        }
        // The tiles the agent dug in this step: the holes join the ones that are already there.
        if (Array.isArray(delta.dug)) {
            normalizeDug(delta.dug).forEach(function (p) {
                for (let i = 0; i < world.dug.length; i++) {
                    if (world.dug[i].x === p.x && world.dug[i].y === p.y) return;
                }
                world.dug.push(p);
            });
        }
    }

    // 0 by day, 1 in the night, with a soft ramp in the evening and in the morning.
    function nightFactor(clock) {
        const m = clock.minutes % 1440;
        if (m >= NIGHT_START || m < NIGHT_END) return 1;
        const evening = NIGHT_START - 120;
        if (m >= evening) return (m - evening) / 120;
        const morning = NIGHT_END + 120;
        if (m < morning) return 1 - (m - NIGHT_END) / 120;
        return 0;
    }

    BY.robinsonWorld = {
        WIDTH: WIDTH, HEIGHT: HEIGHT, TERRAIN: TERRAIN, WEATHER_KINDS: WEATHER_KINDS, MIN_FELT: MIN_FELT, MAX_FELT: MAX_FELT,
        create: create, applyDelta: applyDelta, terrainAt: terrainAt, isNight: isNight, nightFactor: nightFactor, daylightTint: daylightTint
    };
})(typeof window !== 'undefined' ? window : globalThis);
