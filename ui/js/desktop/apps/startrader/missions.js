/* StarTrader missions: accepting, tracking, completing and failing missions, payouts, cargo reservation and save sanitising. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX_ACTIVE = 6;
    const ACTIVE_CAP = 8;
    const SIM_TYPES = Object.freeze(['kill', 'explode', 'board', 'dock', 'jumpout', 'crime']);
    const STATES = ['offered', 'active', 'ready', 'done', 'failed'];
    const GIVEN_TYPES = ['smuggling_run', 'blockade_run', 'freight'];
    const READY_TYPES = ['bounty_hunt', 'rescue', 'recon', 'privateer', 'pirate_raid'];
    const ADMIN_TURNIN = ['bounty_hunt', 'recon', 'privateer'];
    const ID_RE = /^(g\d+-s\d+-b\d+:\d+:\d+(:[23])?|grant:\d+:\d+(:[23])?)$/;
    const DOCK_RE = /^g\d+-s\d+-b\d+$/;
    const SYSTEM_RE = /^g\d+-s\d+$/;
    const FKEY_RE = /^g\d+-[fc]\d+$/;

    function D() { return ST.missionsData; }
    function text(key, params) { return ST.util.text(key, params || {}); }
    function hasOwn(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function round10(x) { return Math.round(x / 10) * 10; }
    function round1(x) { return Math.round(x * 10) / 10; }

    function ensure(world) {
        const m = world.missions || (world.missions = { active: [], boards: {}, done: 0, taken: {} });
        if (!Array.isArray(m.active)) m.active = [];
        if (!m.boards || typeof m.boards !== 'object') m.boards = {};
        if (!m.taken || typeof m.taken !== 'object') m.taken = {};
        if (typeof m.done !== 'number') m.done = 0;
        return m;
    }

    function held(world, cid, id) {
        const e = cid ? world.player.cargo[cid] : null;
        return e && e.mission && e.mission[id] ? e.mission[id] : 0;
    }

    function dockName(world, id) {
        const d = id ? ST.galaxy.dock(world.seed, id) : null;
        return d ? d.name : '';
    }

    function systemName(world, id) {
        const p = id ? ST.galaxy.parseId(id) : null;
        const s = p ? ST.galaxy.system(world.seed, p.g, p.s) : null;
        return s ? s.name : '';
    }

    function factionName(world, key) {
        const f = key ? ST.factions.get(world.seed, key) : null;
        return f ? f.name : '';
    }

    // A variant is a full template of the same base type; a job whose saved variant does not fit its type uses the base template.
    function templateOf(m) {
        const v = m.data && m.data.variant;
        if (v && hasOwn(D().VARIANTS, v) && D().VARIANTS[v].type === m.type) return D().VARIANTS[v];
        return D().TEMPLATES[m.type];
    }

    // The rep consequence of a mission: chain steps may override the template values.
    function repOf(m) {
        const ch = m.data && m.data.chain ? D().CHAINS[m.data.chain.id] : null;
        const over = ch && ch.steps[m.data.chain.step - 1] ? ch.steps[m.data.chain.step - 1].overrides.rep : null;
        return over || templateOf(m).rep;
    }

    function allowOf(m) { return templateOf(m).allow; }

    // ---- queries ------------------------------------------------------------------------------

    function active(world) {
        return ensure(world).active.filter(function (m) { return m.state === 'active' || m.state === 'ready'; });
    }

    function reserved(world) {
        let n = 0;
        ensure(world).active.forEach(function (m) {
            if (!m.data || !m.data.reserve) return;
            if (m.type === 'passenger' && (m.state === 'active' || m.state === 'ready')) n += m.data.reserve;
            else if (m.type === 'rescue' && m.state === 'ready') n += m.data.reserve;
        });
        return n;
    }

    function spaceNeeded(m) {
        return (m.data.reserve || 0) + (GIVEN_TYPES.indexOf(m.type) >= 0 ? m.qty : 0);
    }

    function rescueFits(world, flags) {
        if (!flags || flags.mrole !== 'survivor') return true;
        const m = ensure(world).active.find(function (job) { return job.id === flags.mission && job.type === 'rescue' && job.state === 'active'; });
        return !m || ST.ships.cargoFree(world.player, world) >= spaceNeeded(m);
    }

    function lockKey(world, m, exempt) {
        const missions = ensure(world);
        if (!exempt && missions.active.length >= MAX_ACTIVE) return 'cap';
        if (m.data.chain && missions.active.some(function (job) { return job.data && job.data.chain; })) return 'chain';
        if (allowOf(m).indexOf(ST.law.status(world, m.faction).state) < 0) return 'status';
        if (ST.player.rep(world, m.faction) < templateOf(m).minRep) return 'rep';
        if (ST.ships.cargoFree(world.player, world) < spaceNeeded(m)) return 'space';
        // a job whose collateral the captain could not cover (credits plus loan headroom) stays locked
        const coll = (m.data && m.data.collateral) || 0;
        if (coll > 0 && coll > Math.max(0, world.player.credits) + Math.max(0, ST.player.loanLimit(world))) return 'collateral';
        return null;
    }

    function lockText(key, params) { return key ? text('startrader.mission.lock.' + key, params) : null; }

    function viewParams(world, m) {
        const d = m.data || {};
        return {
            giver: m.giver ? m.giver.name : '', from: dockName(world, m.from), to: dockName(world, m.to),
            system: systemName(world, m.targetSystem), cargo: m.cargo ? { commodity: m.cargo } : '', qty: m.qty,
            persons: d.persons || 0, targets: d.targets || 0, kills: d.kills || 0, reward: { cr: m.reward },
            faction: factionName(world, m.faction), vs: d.vs ? factionName(world, d.vs) : '',
            foe: d.foes && d.foes[0] ? { hull: d.foes[0] } : '', foes: d.foes ? d.foes.length : 0,
            deadline: { day: m.deadline }, collateral: { cr: d.collateral || 0 },
            event: d.evt ? { key: 'startrader.event.' + d.evt } : ''
        };
    }

    function chainKeys(m) {
        const c = m.data && m.data.chain;
        return c ? 'startrader.mission.chain.' + c.id + '.' + c.step + '.' : null;
    }

    function destOf(world, m) {
        const toDock = m.to ? ST.galaxy.dock(world.seed, m.to) : null;
        const away = m.state !== 'ready' && m.targetSystem && ['bounty_hunt', 'rescue', 'recon', 'pirate_raid'].indexOf(m.type) >= 0;
        if (!away && toDock) return { systemId: toDock.systemId, dockId: toDock.id, name: toDock.name };
        if (m.targetSystem) return { systemId: m.targetSystem, dockId: null, name: systemName(world, m.targetSystem) };
        return toDock ? { systemId: toDock.systemId, dockId: toDock.id, name: toDock.name } : null;
    }

    // Variant jobs outside a chain have their own title and brief; the objective comes from the base type.
    function variantKeys(m) {
        const v = m.data && m.data.variant;
        return v && !m.data.chain && templateOf(m).variant === v ? 'startrader.mission.variant.' + v + '.' : null;
    }

    function describe(world, m) {
        const params = viewParams(world, m);
        const ck = chainKeys(m);
        const vk = variantKeys(m);
        const base = 'startrader.mission.' + m.type + '.';
        const ready = m.state === 'ready';
        const t = templateOf(m);
        let brief = text(ck ? ck + 'brief' : vk ? vk + 'brief' : base + (m.data.vip ? 'vip' : m.data.evt && m.type === 'cargo_supply' ? 'event' : 'brief'), params);
        if (!brief) brief = text(base + 'brief', params);
        const objKey = ck ? ck + 'objective' : base + 'objective.' + (ready && READY_TYPES.indexOf(m.type) >= 0 ? 'ready' : 'active');
        const lock = m.state === 'offered' ? lockText(lockKey(world, m, false), params) : null;
        return {
            title: text(ck ? ck + 'title' : vk ? vk + 'title' : base + 'title', params), brief: brief, objective: text(objKey, params),
            giver: m.giver, art: t.art, reward: m.reward, collateral: m.data.collateral || 0, deadline: m.deadline,
            daysLeft: Math.max(0, round1(m.deadline - world.day)), dest: destOf(world, m),
            risk: ST.util.clamp(Math.round(m.data.danger || 0), 0, 5), foes: (m.data.foes || []).slice(), state: m.state,
            lock: lock, cargo: m.cargo ? { id: m.cargo, qty: m.qty } : null,
            chain: m.data.chain ? { id: m.data.chain.id, step: m.data.chain.step, of: 3 } : null
        };
    }

    // ---- activation ---------------------------------------------------------------------------

    function bestPrice(world, cid) {
        const best = ST.economy && ST.economy.bestKnown ? ST.economy.bestKnown(world, cid, 'sell') : [];
        return best && best[0] ? best[0].price : 0;
    }

    function activate(world, m) {
        const missions = ensure(world);
        m.state = 'active';
        m.data.accepted = world.day;
        if (GIVEN_TYPES.indexOf(m.type) >= 0 && m.cargo) {
            m.data.given = ST.player.addCargo(world, m.cargo, m.qty, 0, 0, { mission: m.id });
            // the collateral is frozen at the offer; only a job without one (a granted job) is priced now
            if (!(m.data.collateral > 0)) m.data.collateral = round10(ST.missionsGen.collateralMul(m.type) * m.data.given * Math.max(ST.goods.get(m.cargo).base, bestPrice(world, m.cargo)));
        }
        if (m.type === 'privateer' && !(world.player.marque && world.player.marque[m.faction])) {
            if (!world.player.marque) world.player.marque = {};
            world.player.marque[m.faction] = { vs: m.data.vs, until: m.deadline };
            m.data.marqueGranted = true;
        }
        if (m.data.lock !== undefined) delete m.data.lock;
        missions.active.push(m);
        ST.player.log(world, text('startrader.mission.log.accept', { title: describeTitle(world, m) }));
    }

    // Saved logs embed the title, and a saved TextRef keeps at most eight parameters: the title needs only these four.
    function describeTitle(world, m) {
        const p = viewParams(world, m);
        const ck = chainKeys(m);
        const vk = variantKeys(m);
        return text(ck ? ck + 'title' : vk ? vk + 'title' : 'startrader.mission.' + m.type + '.title', { to: p.to, system: p.system, cargo: p.cargo, faction: p.faction });
    }

    function reasonOf(key, params) { return text('startrader.mission.lock.' + key, params); }

    function accept(world, dockArg, missionId) {
        const dock = typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
        const missions = ensure(world);
        const offers = dock ? ST.missionsGen.board(world, dock) : [];
        const m = offers.find(function (o) { return o.id === missionId; });
        if (!m || hasOwn(missions.taken, missionId)) return { ok: false, reason: reasonOf('gone'), mission: null };
        const lock = lockKey(world, m, false);
        if (lock) return { ok: false, reason: reasonOf(lock, viewParams(world, m)), mission: null };
        const stored = missions.boards[dock.id];
        stored.offers = stored.offers.filter(function (o) { return o.id !== missionId; });
        missions.taken[missionId] = world.day;
        activate(world, m);
        return { ok: true, reason: null, mission: m };
    }

    function grant(world, m) {
        const missions = ensure(world);
        if (!m || !D().TEMPLATES[m.type]) return { ok: false, reason: reasonOf('gone') };
        const lock = lockKey(world, m, false);
        if (lock) return { ok: false, reason: reasonOf(lock, viewParams(world, m)) };
        const stamp = Math.floor(world.day * 24);
        let n = 0;
        const used = function (id) { return hasOwn(missions.taken, id) || missions.active.some(function (a) { return a.id === id; }); };
        while (used('grant:' + stamp + ':' + n)) n += 1;
        m.id = 'grant:' + stamp + ':' + n;
        missions.taken[m.id] = world.day;
        activate(world, m);
        return { ok: true, reason: null };
    }

    // ---- finishing ----------------------------------------------------------------------------

    function remove(world, m) {
        const missions = ensure(world);
        const i = missions.active.indexOf(m);
        if (i >= 0) missions.active.splice(i, 1);
    }

    function dropMarked(world, m) {
        Object.keys(world.player.cargo).forEach(function (cid) {
            const n = held(world, cid, m.id);
            if (n > 0) ST.player.removeCargo(world, cid, n, { mission: m.id });
        });
    }

    // Only the marque this contract granted (same target, same expiry) goes; one bought later or replaced stays.
    function dropMarque(world, m) {
        const held = world.player.marque ? world.player.marque[m.faction] : null;
        if (m.data.marqueGranted && held && held.vs === m.data.vs && held.until === m.deadline) delete world.player.marque[m.faction];
    }

    function fail(world, m, abandoned) {
        const r = repOf(m);
        const fine = m.data.collateral || 0;
        ST.player.addRep(world, m.faction, r.fail);
        if (fine > 0) ST.player.addCredits(world, -fine, 'collateral', { overdraft: 'debt' });
        dropMarked(world, m);
        dropMarque(world, m);
        m.state = 'failed';
        remove(world, m);
        ST.player.log(world, text('startrader.mission.log.' + (abandoned ? 'abandon' : 'fail'), { title: describeTitle(world, m), amount: { cr: fine } }));
        return { rep: r.fail, credits: fine };
    }

    function chainEnd(world, m) {
        const ch = D().CHAINS[m.data.chain.id];
        if (ch.bonus > 0) ST.player.addCredits(world, ch.bonus, 'mission');
        const rep = ch.rep || {};
        if (rep.giver) ST.player.addRep(world, m.faction, rep.giver);
        if (rep.A && m.data.vs) ST.player.addRep(world, m.data.vs, rep.A);
        if (rep.clan) {
            const dock = m.to ? ST.galaxy.dock(world.seed, m.to) : null;
            const gal = ST.galaxy.galaxy(world.seed, ST.galaxy.parseId(m.from).g);
            const clan = (dock && dock.clan) || (gal.clans[0] && gal.clans[0].key);
            if (clan) ST.player.addRep(world, clan, rep.clan);
        }
        ST.events.pushNews(world, { kind: 'mission.chain', text: text('startrader.mission.news.chain.' + ch.id, { name: world.player.name, faction: factionName(world, m.faction) }), art: 'convoy' });
    }

    function payExtras(world, m) {
        const d = m.data;
        if (m.type === 'blockade_run' && d.vs) ST.player.addRep(world, d.vs, -5);
        if (m.type === 'privateer' && d.vs) {
            ST.player.addRep(world, d.vs, -10);
            ST.law.deed(world, 'privateer_done', m.faction, d.vs);
        }
        if (m.type === 'courier' && d.envoy) ST.law.deed(world, 'envoy_done', m.faction, d.envoy);
    }

    function complete(world, m, msgs) {
        if (m.type === 'cargo_supply') ST.player.removeCargo(world, m.cargo, m.qty, { unmarked: true });
        if (GIVEN_TYPES.indexOf(m.type) >= 0) dropMarked(world, m);
        ST.player.addCredits(world, m.reward, 'mission');
        ST.player.addRep(world, m.faction, repOf(m).ok);
        ST.player.record(world, 'missions', 1);
        payExtras(world, m);
        dropMarque(world, m);
        m.state = 'done';
        m.progress = 1;
        remove(world, m);
        ensure(world).done += 1;
        ST.player.log(world, text('startrader.mission.log.done', { title: describeTitle(world, m), amount: { cr: m.reward } }));
        if (msgs) msgs.push(text('startrader.mission.msg.done', { title: describeTitle(world, m), amount: { cr: m.reward } }));
        if (m.data.chain) {
            if (m.data.chain.step >= 3) chainEnd(world, m);
            else pushNext(world, m, msgs);
        }
    }

    function pushNext(world, m, msgs) {
        const next = ST.missionsGen.nextStep(world, m);
        if (!next || ST.ships.cargoFree(world.player, world) < spaceNeeded(next)) {
            ST.player.log(world, text('startrader.mission.log.chain_lost', { title: describeTitle(world, m) }));
            return;
        }
        activate(world, next);
        if (msgs) msgs.push(text('startrader.mission.msg.chain_next', { title: describeTitle(world, next) }));
    }

    function markReady(world, m, msgs) {
        if (m.state !== 'active') return false;
        m.state = 'ready';
        m.progress = 1;
        const out = { title: describeTitle(world, m) };
        ST.player.log(world, text('startrader.mission.log.ready', out));
        if (msgs) msgs.push(text('startrader.mission.msg.ready', out));
        return true;
    }

    function abandon(world, id) {
        const m = ensure(world).active.find(function (a) { return a.id === id; });
        if (!m) return { ok: false, reason: reasonOf('gone'), penalty: { rep: 0, credits: 0 } };
        return { ok: true, reason: null, penalty: fail(world, m, true) };
    }

    // ---- ticking and events -------------------------------------------------------------------

    function lostCargo(world, m) {
        return GIVEN_TYPES.indexOf(m.type) >= 0 && m.data.given > 0 && held(world, m.cargo, m.id) < m.data.given;
    }

    // A privateer contract only lives while its issuer is at war with its target; unknown diplomacy counts as still at war.
    function warOver(world, m) {
        if (m.type !== 'privateer' || !m.data.vs) return false;
        const a = /^g(\d+)-f(\d+)$/.exec(m.faction || '');
        const b = /^g(\d+)-f(\d+)$/.exec(m.data.vs);
        if (!a || !b || a[1] !== b[1] || !ST.diplomacy) return false;
        // ST.world.diplo re-advances an evicted state; economy.diploOf would answer from an unadvanced init state with no wars.
        const state = ST.world && typeof ST.world.diplo === 'function' ? ST.world.diplo(world, Number(a[1])) : null;
        return !!state && !ST.diplomacy.atWar(state, m.faction, m.data.vs);
    }

    // The war is over: pay the kills made so far, drop the marque the contract granted, no reputation penalty.
    function ceasefire(world, m) {
        const kills = Math.max(0, Math.min(m.data.kills || 0, m.data.targets || 0));
        const pay = round10(m.reward * kills / Math.max(1, m.data.targets || 1));
        if (pay > 0) ST.player.addCredits(world, pay, 'mission');
        dropMarque(world, m);
        m.state = 'ended';
        remove(world, m);
        const params = { faction: factionName(world, m.faction), amount: { cr: pay }, kills: kills };
        ST.player.log(world, text('startrader.mission.log.ceasefire', params));
        ST.events.pushNews(world, { kind: 'mission.ceasefire', text: text('startrader.mission.news.ceasefire', params), art: 'convoy' });
    }

    function tick(world) {
        const failed = [];
        ensure(world).active.slice().forEach(function (m) {
            if (world.day > m.deadline || lostCargo(world, m)) {
                fail(world, m, false);
                failed.push(m);
            } else if (m.state === 'active' && warOver(world, m)) {
                ceasefire(world, m);
            }
        });
        return failed;
    }

    function ownsAdmin(world, dockId, faction) {
        const dock = dockId ? ST.galaxy.dock(world.seed, dockId) : null;
        return !!dock && !!dock.services.admin && ST.law.jurisdiction(world, dock.systemId).factionKey === faction;
    }

    function onDocked(world, ev, res) {
        ensure(world).active.slice().forEach(function (m) {
            const chain = m.data.chain;
            const step = chain && D().CHAINS[chain.id].steps[chain.step];
            const reserve = step && D().TEMPLATES[step.type].reserve;
            // Retry a deferred handoff after the captain has had a chance to unload in port.
            if (ev.type === 'launched' && !reserve) return;
            if (lostCargo(world, m)) { fail(world, m, false); res.changed.push(m); return; }
            const atTo = m.to === ev.dockId;
            let done = false;
            if (m.state === 'active') {
                if (m.type === 'courier' || m.type === 'passenger') done = atTo;
                else if (m.type === 'cargo_supply') done = atTo && ST.player.cargoQty(world, m.cargo) >= m.qty;
                else if (GIVEN_TYPES.indexOf(m.type) >= 0) done = atTo && held(world, m.cargo, m.id) >= m.data.given;
            } else if (m.state === 'ready') {
                done = atTo || (ADMIN_TURNIN.indexOf(m.type) >= 0 && ownsAdmin(world, ev.dockId, m.faction));
            }
            if (!done) return;
            if (reserve && ST.ships.cargoFree(world.player, world) < reserve) {
                res.msgs.unshift(text('startrader.mission.msg.chain_space', { n: reserve }));
                return;
            }
            complete(world, m, res.msgs);
            res.changed.push(m);
        });
    }

    function onArrived(world, res) {
        ensure(world).active.slice().forEach(function (m) {
            if (lostCargo(world, m)) { fail(world, m, false); res.changed.push(m); }
        });
    }

    // Does this job hold hold space back (passengers on board, rescued crews in ready)?
    function holdsReserve(m) {
        return !!m.data && m.data.reserve > 0 && ((m.type === 'passenger' && (m.state === 'active' || m.state === 'ready')) || (m.type === 'rescue' && m.state === 'ready'));
    }

    // After an escape pod the hold may be smaller: reserve-holding jobs fail, latest deadline first (then id), until it fits.
    function shedReserve(world, res) {
        while (ST.ships.cargoFree(world.player, world) < 0) {
            const holders = ensure(world).active.filter(holdsReserve).sort(function (a, b) {
                return b.deadline - a.deadline || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
            });
            if (!holders.length) return;
            fail(world, holders[0], false);
            res.changed.push(holders[0]);
        }
    }

    // ev (optional) is the death event: with the outcome 'pod' or 'rescued' the captain lives, so passengers and rescued
    // crews stay aboard; escorts and lost given cargo still fail.
    function onDeath(world, res, ev) {
        const lives = !!ev && (ev.outcome === 'pod' || ev.outcome === 'rescued');
        ensure(world).active.slice().forEach(function (m) {
            const die = m.type === 'escort' || lostCargo(world, m) || (!lives && (m.type === 'passenger' || (m.type === 'rescue' && m.state === 'ready')));
            if (die) { fail(world, m, false); res.changed.push(m); }
        });
        if (lives) shedReserve(world, res);
    }

    function simMatch(m, ev) {
        return !!ev.flags && ev.flags.mission === m.id;
    }

    function onKill(world, m, ev, res) {
        if (m.type === 'privateer' && ev.byPlayer === true && ev.faction && ev.faction === m.data.vs && m.state === 'active') {
            if (warOver(world, m)) { ceasefire(world, m); res.changed.push(m); return; }
            m.data.kills += 1;
            m.progress = Math.min(1, m.data.kills / Math.max(1, m.data.targets));
            if (m.data.kills >= m.data.targets) markReady(world, m, res.msgs);
            res.changed.push(m);
            return;
        }
        if (!simMatch(m, ev)) return;
        const role = ev.flags.mrole;
        if (m.type === 'bounty_hunt' && role === 'target' && m.state === 'active') {
            if (ev.byPlayer === true) markReady(world, m, res.msgs);
            else fail(world, m, false);
            res.changed.push(m);
        } else if (m.type === 'pirate_raid' && role === 'convoy_lead' && m.state === 'active') {
            if (ev.byPlayer === true) markReady(world, m, res.msgs);
            else fail(world, m, false);
            res.changed.push(m);
        } else if (m.type === 'escort' && role === 'escortee') {
            fail(world, m, false);
            res.changed.push(m);
        }
    }

    function onSim(world, ev, res) {
        ensure(world).active.slice().forEach(function (m) {
            if (ev.type === 'kill') { onKill(world, m, ev, res); return; }
            if (!simMatch(m, ev)) return;
            const role = ev.flags.mrole;
            if (ev.type === 'explode') {
                if ((m.type === 'escort' && role === 'escortee') || (m.type === 'rescue' && role === 'survivor')) { fail(world, m, false); res.changed.push(m); }
            } else if (ev.type === 'board') {
                if (ev.ok === false || !rescueFits(world, ev.flags)) return;
                const wreck = m.type === 'recon' && role === 'wreck';
                if ((m.type === 'rescue' && role === 'survivor') || wreck) { if (markReady(world, m, res.msgs)) res.changed.push(m); }
            } else if (ev.type === 'dock' || ev.type === 'jumpout') {
                if (m.type === 'escort' && role === 'escortee' && m.state === 'active') { complete(world, m, res.msgs); res.changed.push(m); }
            } else if (ev.type === 'crime') {
                if (m.type === 'pirate_raid' && role === 'convoy_lead' && ev.crime === 'piracy' && m.state === 'active') { markReady(world, m, res.msgs); res.changed.push(m); }
            }
        });
    }

    function onEvent(world, ev) {
        const res = { changed: [], msgs: [] };
        if (!ev || typeof ev !== 'object' || !world) return res;
        if (ev.type === 'docked' || ev.type === 'launched') onDocked(world, ev, res);
        else if (ev.type === 'arrived') onArrived(world, res);
        else if (ev.type === 'death') onDeath(world, res, ev);
        else if (SIM_TYPES.indexOf(ev.type) >= 0) onSim(world, ev, res);
        res.changed = res.changed.filter(function (m, i, a) { return a.indexOf(m) === i; });
        return res;
    }

    // ---- sanitising ---------------------------------------------------------------------------

    function str(v, max) { return typeof v === 'string' && v.length <= (max || 64) ? v : null; }
    function int(v, lo, hi) { return Number.isInteger(v) && v >= lo && v <= hi ? v : null; }
    function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : null; }

    function cleanNpc(n) {
        if (!n || typeof n !== 'object') return null;
        const o = { seed: int(n.seed, 0, 4294967295), role: str(n.role, 24), name: str(n.name, 40), species: str(n.species, 24), char: str(n.char, 24), temper: str(n.temper, 16) };
        return Object.keys(o).every(function (k) { return o[k] !== null; }) ? o : null;
    }

    function cleanData(d, type) {
        const o = { tpl: type };
        if (!d || typeof d !== 'object') return null;
        const ints = { reserve: [0, 8], collateral: [0, 500000], given: [0, 500], persons: [0, 8], targets: [0, 20], kills: [0, 20], tier: [0, 2], bounty: [0, 2000000], danger: [0, 5] };
        Object.keys(ints).forEach(function (k) { if (hasOwn(d, k)) { const v = int(d[k], ints[k][0], ints[k][1]); if (v !== null) o[k] = v; } });
        o.reserve = o.reserve || 0;
        o.collateral = o.collateral || 0;
        o.given = o.given || 0;
        o.accepted = d.accepted === null || num(d.accepted) !== null ? d.accepted : null;
        ['trap', 'vip', 'ambushed', 'marqueGranted', 'sealed'].forEach(function (k) { if (typeof d[k] === 'boolean') o[k] = d[k]; });
        ['foeStr', 'ratio'].forEach(function (k) { if (num(d[k]) !== null) o[k] = d[k]; });
        ['vs', 'envoy'].forEach(function (k) { if (typeof d[k] === 'string' && (FKEY_RE.test(d[k]) || d[k] === '')) o[k] = d[k]; });
        ['waypoints', 'seen'].forEach(function (k) {
            if (Array.isArray(d[k])) o[k] = d[k].filter(function (b) { return typeof b === 'string' && DOCK_RE.test(b); }).slice(0, 3);
        });
        if (Array.isArray(d.foes)) o.foes = d.foes.filter(function (h) { return ST.hulls.get(h); }).slice(0, 4);
        if (typeof d.evt === 'string' && ST.events && ST.events.KINDS.indexOf(d.evt) >= 0) o.evt = d.evt;
        if (typeof d.mrole === 'string' && D().MROLES.indexOf(d.mrole) >= 0) o.mrole = d.mrole;
        if (typeof d.variant === 'string' && hasOwn(D().VARIANTS, d.variant) && D().VARIANTS[d.variant].type === type) o.variant = d.variant;
        o.chain = null;
        const c = d.chain;
        if (c && typeof c === 'object' && hasOwn(D().CHAINS, c.id) && str(c.key) && int(c.step, 1, 3) !== null) {
            o.chain = { id: c.id, key: c.key, step: c.step, origin: DOCK_RE.test(c.origin) ? c.origin : '', prev: typeof c.prev === 'string' && (SYSTEM_RE.test(c.prev) || c.prev === '') ? c.prev : '' };
        }
        return o;
    }

    function cleanMission(m) {
        if (!m || typeof m !== 'object' || D().TYPES.indexOf(m.type) < 0 || STATES.indexOf(m.state) < 0) return null;
        if (typeof m.id !== 'string' || m.id.length > 64 || !ID_RE.test(m.id)) return null;
        const giver = cleanNpc(m.giver);
        const data = cleanData(m.data, m.type);
        const reward = int(m.reward, 0, 250000);
        const qty = int(m.qty, 0, 500);
        if (!giver || !data || reward === null || qty === null || num(m.deadline) === null) return null;
        if (typeof m.faction !== 'string' || !FKEY_RE.test(m.faction) || typeof m.from !== 'string' || !DOCK_RE.test(m.from)) return null;
        if (m.to !== null && !(typeof m.to === 'string' && DOCK_RE.test(m.to))) return null;
        if (m.targetSystem !== null && !(typeof m.targetSystem === 'string' && SYSTEM_RE.test(m.targetSystem))) return null;
        if (m.cargo !== null && !(typeof m.cargo === 'string' && ST.goods.get(m.cargo))) return null;
        return {
            id: m.id, type: m.type, giver: giver, from: m.from, to: m.to, targetSystem: m.targetSystem, cargo: m.cargo, qty: qty,
            reward: reward, deadline: m.deadline, faction: m.faction, state: m.state,
            progress: num(m.progress) === null ? 0 : ST.util.clamp(m.progress, 0, 1), data: data
        };
    }

    function sanitize(missions, world) {
        const out = { active: [], boards: {}, done: 0, taken: {} };
        try {
            if (!missions || typeof missions !== 'object') return out;
            if (Array.isArray(missions.active)) {
                missions.active.forEach(function (m) {
                    const c = out.active.length < ACTIVE_CAP && m && (m.state === 'active' || m.state === 'ready') ? cleanMission(m) : null;
                    if (c) out.active.push(c);
                });
            }
            if (missions.boards && typeof missions.boards === 'object') {
                Object.keys(missions.boards).sort().forEach(function (k) {
                    const b = missions.boards[k];
                    if (Object.keys(out.boards).length >= 8 || !DOCK_RE.test(k) || !b || typeof b !== 'object' || num(b.day) === null || !Array.isArray(b.offers)) return;
                    const offers = [];
                    b.offers.forEach(function (m) {
                        const c = offers.length < 9 && m && m.state === 'offered' ? cleanMission(m) : null;
                        if (c) offers.push(c);
                    });
                    out.boards[k] = { day: b.day, offers: offers };
                });
            }
            out.done = int(missions.done, 0, 1e9) || 0;
            if (missions.taken && typeof missions.taken === 'object') {
                Object.keys(missions.taken).filter(function (id) { return id.length <= 64 && num(missions.taken[id]) !== null; })
                    .sort(function (a, b) { return missions.taken[b] - missions.taken[a] || (a < b ? -1 : 1); }).slice(0, 200)
                    .forEach(function (id) { out.taken[id] = missions.taken[id]; });
            }
        } catch (e) {
            return { active: [], boards: {}, done: 0, taken: {} };
        }
        return out;
    }

    ST.missions = {
        MAX_ACTIVE: MAX_ACTIVE,
        SIM_TYPES: SIM_TYPES,
        board: function (world, dock) { return ST.missionsGen.board(world, dock); },
        accept: accept,
        abandon: abandon,
        tick: tick,
        onEvent: onEvent,
        watch: function (world, sim) { return ST.missionsSpawn.watch(world, sim); },
        active: active,
        describe: describe,
        spawnFor: function (world, sim) { return ST.missionsSpawn.spawnFor(world, sim); },
        reserved: reserved,
        rescueFits: rescueFits,
        grant: grant,
        sanitize: sanitize,
        markReady: function (world, m) { const msgs = []; markReady(world, m, msgs); return msgs; },
        describeTitle: describeTitle,
        repOf: repOf
    };
})(typeof window !== 'undefined' ? window : globalThis);
