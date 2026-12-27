import { sites, teamSizeOf, teamSizes, respawnDelays } from './maps.js';
import { AUTO, RAYTRACING, ULTRA } from './graphics.js';

export const bindings = {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    sprint: 'ShiftLeft',
    duck: 'ControlLeft',
    prone: 'KeyZ',
    toggleDuck: 'KeyC',
    use: 'KeyF',
    shove: 'KeyT',
    skill: 'KeyX',
    leanLeft: 'KeyQ',
    leanRight: 'KeyE',
    reload: 'KeyR',
    map: 'KeyG',
    radio: 'KeyV',
    scores: 'Tab',
    classes: 'KeyL',
};
export function defaults() {
    return {
        version: 1,
        films: 0,
        options: {
            quality: AUTO,
            raytracing: false,
            volume: 0.7,
            fov: 78,
            sensitivity: 1,
            reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
            difficulty: 1,
            teamSize: 16,
            friendly: true,
            respawnDelay: respawnDelays[0],
            hdFace: false,
            showFps: false,
            comic: false,
            smoothing: false,
            keys: { ...bindings },
        },
        campaign: null,
        stats: { rounds: 0, wins: 0, kills: 0, revives: 0, awards: 0 },
    };
}
export async function profile() {
    const initial = defaults();
    let db;
    try {
        db = await new Promise((ok, no) => {
            const r = indexedDB.open('aurago.voxel-territory', 1);
            let blocked = false;
            r.onupgradeneeded = () => r.result.createObjectStore('state');
            // A blocked request can still succeed after we chose session storage.
            r.onsuccess = () => blocked ? r.result.close() : ok(r.result);
            r.onerror = no;
            r.onblocked = error => {
                blocked = true;
                no(error);
            };
        });
        const saved = await new Promise((ok, no) => {
            const r = db.transaction('state').objectStore('state').get('profile');
            r.onsuccess = () => ok(r.result);
            r.onerror = no;
        });
        if (saved?.version === 1) {
            if (Number.isInteger(saved.films) && saved.films >= 0 && saved.films < 2 ** 21)
                initial.films = saved.films;
            const options = saved.options || {};
            if (teamSizes.includes(options.teamSize)) initial.options.teamSize = options.teamSize;
            if (respawnDelays.includes(options.respawnDelay)) initial.options.respawnDelay = options.respawnDelay;
            for (const [id, lo, hi] of [
                ['volume', 0, 1],
                ['sensitivity', 0.15, 3],
                ['fov', 55, 108],
                ['quality', 0, AUTO],
                ['difficulty', 0, 2],
            ]) {
                const value = options[id];
                if (
                    Number.isFinite(value) &&
                    value >= lo &&
                    value <= hi &&
                    (!['quality', 'difficulty'].includes(id) || Number.isInteger(value))
                )
                    initial.options[id] = value;
            }
            for (const id of ['friendly', 'reduced', 'hdFace', 'showFps', 'comic', 'smoothing', 'raytracing'])
                if (typeof options[id] === 'boolean') initial.options[id] = options[id];
            // Old profiles used preset 5 for RT4 and paused it during comic play.
            if (options.quality === RAYTRACING) {
                initial.options.quality = ULTRA;
                initial.options.raytracing = !initial.options.comic;
            }
            // Migrate old defaults without losing remapped controls or duplicating a key.
            const savedKeys = options.keys || {};
            const legacy = !savedKeys.leanLeft;
            const old = { use: 'KeyE', skill: 'KeyF', map: 'KeyM' };
            const keys = {};
            for (const id of Object.keys(bindings)) {
                const code = savedKeys[id];
                if (legacy && code === old[id]) continue;
                if (
                    typeof code === 'string' &&
                    /^[A-Za-z0-9]{1,30}$/.test(code) &&
                    code !== 'Escape' &&
                    !Object.values(keys).includes(code)
                )
                    keys[id] = code;
            }
            const fallback = [...Object.values(bindings), 'KeyM', 'KeyH', 'KeyN'];
            for (const [id, code] of Object.entries(bindings))
                if (!keys[id]) keys[id] = [code, ...fallback].find((v) => !Object.values(keys).includes(v));
            initial.options.keys = keys;
            for (const stat of Object.keys(initial.stats)) {
                const value = saved.stats?.[stat];
                if (Number.isSafeInteger(value) && value >= 0) initial.stats[stat] = value;
            }
            const c = saved.campaign;
            if (
                c &&
                Number.isInteger(c.index) &&
                c.index >= 0 &&
                c.index < sites.length &&
                [0, 1].includes(c.team) &&
                Number.isInteger(c.role) &&
                c.role >= 0 &&
                c.role < 5 &&
                Array.isArray(c.xp) &&
                [5, 7].includes(c.xp.length) &&
                c.xp.every(Number.isSafeInteger)
            )
                initial.campaign = { index: c.index, team: c.team, teamSize: teamSizeOf(c.teamSize), role: c.role, xp: c.xp };
        }
    } catch {
        db?.close();
        db = null;
    }
    return {
        data: initial,
        available: !!db,
        save() {
            if (!db) return;
            try {
                const tx = db.transaction('state', 'readwrite');
                tx.objectStore('state').put(initial, 'profile');
                tx.onabort = () => {
                    this.available = false;
                };
            } catch {
                this.available = false;
            }
        },
        close() {
            db?.close();
            db = null;
        },
    };
}
