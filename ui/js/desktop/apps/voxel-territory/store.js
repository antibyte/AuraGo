export const bindings = {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    sprint: 'ShiftLeft',
    duck: 'ControlLeft',
    prone: 'KeyZ',
    use: 'KeyE',
    skill: 'KeyF',
    reload: 'KeyR',
    map: 'KeyM',
    radio: 'KeyV',
    scores: 'Tab',
    classes: 'KeyL',
};
export function defaults() {
    return {
        version: 1,
        options: {
            quality: 1,
            volume: 0.7,
            fov: 78,
            sensitivity: 1,
            reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
            difficulty: 1,
            friendly: true,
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
            r.onupgradeneeded = () => r.result.createObjectStore('state');
            r.onsuccess = () => ok(r.result);
            r.onerror = no;
            r.onblocked = no;
        });
        const saved = await new Promise((ok, no) => {
            const r = db.transaction('state').objectStore('state').get('profile');
            r.onsuccess = () => ok(r.result);
            r.onerror = no;
        });
        if (saved?.version === 1) {
            const options = saved.options || {};
            for (const [id, lo, hi] of [
                ['volume', 0, 1],
                ['sensitivity', 0.15, 3],
                ['fov', 55, 108],
                ['quality', 0, 2],
                ['difficulty', 0, 2],
            ]) {
                const value = options[id];
                if (Number.isFinite(value) && value >= lo && value <= hi && (hi !== 2 || Number.isInteger(value)))
                    initial.options[id] = value;
            }
            for (const id of ['friendly', 'reduced'])
                if (typeof options[id] === 'boolean') initial.options[id] = options[id];
            const keys = Object.keys(bindings).map((k) => [k, options.keys?.[k]]);
            if (
                keys.every(([, v]) => typeof v === 'string' && /^[A-Za-z0-9]{1,30}$/.test(v) && v !== 'Escape') &&
                new Set(keys.map(([, v]) => v)).size === keys.length
            )
                initial.options.keys = Object.fromEntries(keys);
            for (const stat of Object.keys(initial.stats)) {
                const value = saved.stats?.[stat];
                if (Number.isSafeInteger(value) && value >= 0) initial.stats[stat] = value;
            }
            const c = saved.campaign;
            if (
                c &&
                Number.isInteger(c.index) &&
                c.index >= 0 &&
                c.index < 6 &&
                [0, 1].includes(c.team) &&
                Number.isInteger(c.role) &&
                c.role >= 0 &&
                c.role < 5 &&
                Array.isArray(c.xp) &&
                c.xp.length === 5 &&
                c.xp.every(Number.isSafeInteger)
            )
                initial.campaign = { index: c.index, team: c.team, role: c.role, xp: c.xp };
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
        },
    };
}
