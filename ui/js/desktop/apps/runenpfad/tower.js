/* Runenpfad tower challenges: endless floor modifiers, the daily climb record, badges and feat tracking. DOM-free and clock-free. */
(function (root) {
    'use strict';

    const DAILY_FLOORS = 5;
    const DAILY_REWARD = 60;
    const COIN_CAP = 9999999;

    // Order is fixed: the endless rotation and the daily pick index into it.
    const FLOOR_MODS = [
        { id: 'glass', fx: { damageMul: 2, hpCap: 2 } },
        { id: 'lowgrav', fx: { gravityMul: 0.72 } },
        { id: 'swarm' },
        { id: 'thinair', fx: { noAirJumps: true } },
        { id: 'coinrain' },
        { id: 'gloom' },
        { id: 'frail' },
        { id: 'haste' }
    ].map(function (m) {
        return { id: m.id, nameKey: 'runenpfad.fmod.' + m.id, descKey: 'runenpfad.fmod.' + m.id + '_desc', fx: m.fx || null };
    });

    function levelsApi() { return root.RunenpfadLevels || null; }
    function campaign() { const L = levelsApi(); return (L && L.CAMPAIGN_LEVELS) || []; }
    function starsOf(p) { return (p && p.starsByLevel) || {}; }
    function worldLevels(w) { return campaign().filter(function (l) { return l.worldIndex === w && l.id >= 1; }); }
    function allOf(list, min, stars) { return list.length > 0 && list.every(function (l) { return (stars[l.id] | 0) >= min; }); }
    function flags(p) { return (p && p.npcFlags) || {}; }
    function feat(p, k) { return (p && p.feats && p.feats[k]) | 0; }

    function worldBadge(n) {
        return { id: 'world_' + n, coins: n === 6 ? 50 : 20, test: function (p) { return allOf(worldLevels(n - 1), 1, starsOf(p)); } };
    }

    const BADGES = [1, 2, 3, 4, 5, 6].map(worldBadge).concat([
        { id: 'stars_world', coins: 30, test: function (p) { return [0, 1, 2, 3, 4, 5].some(function (w) { return allOf(worldLevels(w), 3, starsOf(p)); }); } },
        { id: 'stars_all', coins: 100, test: function (p) { return allOf(campaign().filter(function (l) { return l.id >= 1; }), 3, starsOf(p)); } },
        { id: 'tower_10', coins: 20, test: function (p) { return (p.endlessBestFloor | 0) >= 10; } },
        { id: 'tower_20', coins: 40, test: function (p) { return (p.endlessBestFloor | 0) >= 20; } },
        { id: 'tower_30', coins: 60, test: function (p) { return (p.endlessBestFloor | 0) >= 30; } },
        { id: 'daily_clear', coins: 30, test: function (p) { return (p.dailyLast | 0) > 0; } },
        { id: 'daily_streak3', coins: 50, test: function (p) { return (p.dailyStreak | 0) >= 3; } },
        { id: 'bosses_all', coins: 50, test: function (p) { return allOf(campaign().filter(function (l) { return l.boss; }), 3, starsOf(p)); } },
        { id: 'brandur', coins: 40, test: function (p) { const f = flags(p)['dr.fate']; return f === 2 || f === 3; } },
        { id: 'journal_all', coins: 40, test: function (p) { const C = root.RunenpfadChronicle; return !!C && C.count(p) >= C.TOTAL; } },
        { id: 'duel_won', coins: 20, test: function (p) { const f = flags(p); return Object.keys(f).some(function (k) { return /\.beaten$/.test(k) && f[k] > 0; }); } },
        { id: 'heroes_all', coins: 20, test: function (p) { return feat(p, 'hr') === 7; } },
        { id: 'wall_jumps', coins: 20, test: function (p) { return feat(p, 'wj') >= 25; } },
        { id: 'charge_kills', coins: 20, test: function (p) { return feat(p, 'ck') >= 10; } }
    ]).map(function (b) {
        return { id: b.id, nameKey: 'runenpfad.badge.' + b.id, descKey: 'runenpfad.badge.' + b.id + '_desc', coins: b.coins, test: b.test };
    });
    const BADGE_IDS = BADGES.map(function (b) { return b.id; });

    // ---- calendar math (integers only) ----

    function daysIn(y, m) {
        if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
        return [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
    }

    function validYmd(ymd) {
        if (!Number.isInteger(ymd) || ymd < 19000101 || ymd > 99991231) return false;
        const y = Math.floor(ymd / 10000);
        const m = Math.floor(ymd / 100) % 100;
        const d = ymd % 100;
        return m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
    }

    function prevDay(ymd) {
        const y = Math.floor(ymd / 10000);
        const m = Math.floor(ymd / 100) % 100;
        const d = ymd % 100;
        if (d > 1) return ymd - 1;
        if (m > 1) return y * 10000 + (m - 1) * 100 + daysIn(y, m - 1);
        return (y - 1) * 10000 + 1231;
    }

    // ---- floor modifiers ----

    function floorModsFor(cfg) {
        if (!cfg || cfg.mode !== 'endless') return [];
        const ymd = cfg.daily | 0;
        if (ymd > 0 && validYmd(ymd)) {
            const a = ymd % 8;
            const b = (a + 1 + Math.floor(ymd / 8) % 7) % 8;
            return [FLOOR_MODS[a], FLOOR_MODS[b]];
        }
        const floor = cfg.endlessFloor | 0;
        return floor >= 4 ? [FLOOR_MODS[(floor - 4) % 8]] : [];
    }

    function setSpeed(e, mul) {
        e.def = Object.assign({}, e.def, { speed: e.def.speed * mul });
        e.vx = e.vx >= 0 ? e.def.speed : -e.def.speed;
    }

    function swarm(stage) {
        const L = levelsApi();
        if (!L || !L.createEnemy) return;
        const src = stage.enemies.filter(function (e) { return !e.dead && !e.gauntlet && !e.summoned && !(e.def && e.def.boss); });
        const clones = [];
        src.forEach(function (e, i) {
            if (i % 2) return;
            const lo = Number.isFinite(e.minX) ? e.minX : 0;
            const hi = Number.isFinite(e.maxX) ? e.maxX : stage.width;
            const dir = e.vx < 0 ? 1 : -1;
            const c = L.createEnemy(e.defId, Math.min(hi, Math.max(lo, e.x + 96)), e.y, e.minX, e.maxX, {
                id: e.id + '_sw', dir: dir, shootTimer: e.shootTimer, hpScale: e.def && e.def.hp > 0 ? e.maxHp / e.def.hp : 1
            });
            c.def = e.def;
            c.vx = dir * e.def.speed;
            if (e.score != null) c.score = e.score;
            clones.push(c);
        });
        stage.enemies = stage.enemies.concat(clones);
    }

    const MUTATE = {
        swarm: swarm,
        coinrain: function (stage) { stage.coinValue = (stage.coinValue || 1) * 2; },
        gloom: function (stage) { stage.darkness = Math.max(stage.darkness || 0, 0.42); },
        frail: function (stage) { (stage.platforms || []).forEach(function (p) { if (p.kind === 'trapdoor') p.crumbleTime = 0.22; }); },
        haste: function (stage) { stage.enemies.forEach(function (e) { setSpeed(e, 1.3); }); }
    };

    function applyToStage(stage, cfg) {
        const mods = floorModsFor(cfg);
        let fx = null;
        mods.forEach(function (m) {
            if (m.fx) {
                fx = fx || { damageMul: 1, hpCap: 99, gravityMul: 1, noAirJumps: false };
                if (m.fx.damageMul) fx.damageMul *= m.fx.damageMul;
                if (m.fx.hpCap) fx.hpCap = Math.min(fx.hpCap, m.fx.hpCap);
                if (m.fx.gravityMul) fx.gravityMul *= m.fx.gravityMul;
                if (m.fx.noAirJumps) fx.noAirJumps = true;
            }
            if (MUTATE[m.id]) MUTATE[m.id](stage);
        });
        stage.daily = cfg && cfg.mode === 'endless' && validYmd(cfg.daily | 0) ? cfg.daily | 0 : 0;
        stage.floorMods = mods.map(function (m) { return { id: m.id, nameKey: m.nameKey, descKey: m.descKey }; });
        stage.towerFx = fx;
        return stage;
    }

    // ---- badges ----

    function ensure(p) {
        if (!Array.isArray(p.badges)) p.badges = [];
        if (!p.feats || typeof p.feats !== 'object') p.feats = { wj: 0, ck: 0, hr: 0 };
        return p;
    }

    // Adds every badge whose condition now holds, pays its coins once and returns the new ids.
    function checkBadges(profile) {
        if (!profile || typeof profile !== 'object') return [];
        ensure(profile);
        const fresh = [];
        BADGES.forEach(function (b) {
            if (profile.badges.indexOf(b.id) >= 0 || profile.badges.length >= 32 || !b.test(profile)) return;
            profile.badges.push(b.id);
            profile.coins = Math.min(COIN_CAP, (profile.coins | 0) + b.coins);
            fresh.push(b.id);
        });
        if (fresh.length) profile.badges.sort();
        return fresh;
    }

    function badgeState(profile) {
        const have = (profile && profile.badges) || [];
        return BADGES.map(function (b) {
            return { id: b.id, nameKey: b.nameKey, descKey: b.descKey, coins: b.coins, earned: have.indexOf(b.id) >= 0 };
        });
    }

    function recordDaily(profile, ymd, floors, timeSec) {
        const none = { newBest: false, reward: 0, streak: profile ? profile.dailyStreak | 0 : 0, badges: [] };
        if (!profile || !validYmd(ymd)) return none;
        ensure(profile);
        const f = Math.min(DAILY_FLOORS, Math.max(0, Math.floor(Number(floors) || 0)));
        const t = Math.min(86400, Math.max(f > 0 ? 1 : 0, Math.round(Number(timeSec) || 0)));
        if (profile.dailyDate !== ymd || !profile.dailyBest) {
            profile.dailyDate = ymd;
            profile.dailyBest = { f: 0, t: 0 };
        }
        const best = profile.dailyBest;
        const newBest = f > best.f || (f === best.f && f > 0 && (best.t <= 0 || t < best.t));
        if (newBest) profile.dailyBest = { f: f, t: t };
        let reward = 0;
        if (f >= DAILY_FLOORS && profile.dailyLast !== ymd) {
            reward = DAILY_REWARD;
            profile.coins = Math.min(COIN_CAP, (profile.coins | 0) + reward);
            profile.dailyStreak = Math.min(9999, profile.dailyLast === prevDay(ymd) ? (profile.dailyStreak | 0) + 1 : 1);
            profile.dailyLast = ymd;
        }
        return { newBest: newBest, reward: reward, streak: profile.dailyStreak | 0, badges: checkBadges(profile) };
    }

    // ---- sim tracking (called once per step with that step's events) ----

    const HERO_BIT = { knight: 1, ranger: 2, runeweaver: 4 };

    function track(sim, events) {
        const p = sim && sim.profile;
        if (!p || !events) return;
        ensure(p);
        let dirty = false;
        let win = false;
        const n = events.length;
        for (let i = 0; i < n; i++) {
            const ev = events[i];
            if (ev.type === 'wall_jump' && p.feats.wj < 9999) { p.feats.wj += 1; dirty = true; }
            else if (ev.type === 'enemy_kill' && ev.detail && ev.detail.charged && p.feats.ck < 9999) { p.feats.ck += 1; dirty = true; }
            else if (ev.type === 'portal_win') {
                win = true;
                const bit = HERO_BIT[sim.heroId] || 0;
                if (bit && !(p.feats.hr & bit)) { p.feats.hr |= bit; dirty = true; }
            }
        }
        sim.towerTick = (sim.towerTick | 0) + 1;
        if (win || dirty || sim.towerTick % 30 === 0) {
            const before = p.coins;
            const fresh = checkBadges(p);
            const phys = root.RunenpfadPhysics;
            fresh.forEach(function (id) {
                const b = BADGES[BADGE_IDS.indexOf(id)];
                if (phys) phys.pushEvent(sim, 'badge_earned', { id: id, coins: b.coins });
            });
            if (fresh.length || p.coins !== before) dirty = true;
        }
        if (dirty) sim.storyDirty = true;
    }

    root.RunenpfadTower = {
        FLOOR_MODS: FLOOR_MODS,
        BADGES: BADGES,
        BADGE_IDS: BADGE_IDS,
        DAILY_FLOORS: DAILY_FLOORS,
        DAILY_REWARD: DAILY_REWARD,
        floorModsFor: floorModsFor,
        applyToStage: applyToStage,
        validYmd: validYmd,
        prevDay: prevDay,
        recordDaily: recordDaily,
        checkBadges: checkBadges,
        badgeState: badgeState,
        track: track
    };
})(typeof window !== 'undefined' ? window : globalThis);
