/* StarTrader dialogue: the conversation engine for hails and port talks; produces the outcome rows of one hail. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ACTIONS = Object.freeze(['release', 'leave', 'attack', 'flee', 'hold', 'despawn', 'loot', 'escort', 'rescue']);
    const OUTCOME_KEYS = Object.freeze(['release', 'leave', 'attack', 'flee', 'hold', 'despawn', 'loot', 'escort', 'rescue', 'stance',
        'jettison', 'cargo', 'credits', 'crime', 'damage', 'spawn', 'ambush', 'beacon', 'reinforce', 'ultimatum', 'warn', 'close']);
    const CANCEL_IDS = Object.freeze(['bye', 'leave', 'decline', 'ignore', 'back']);
    const ORDER = ['cargo', 'credits', 'jettison', 'crime', 'damage', 'spawn', 'ambush', 'beacon', 'reinforce', '@action', 'stance', 'ultimatum', 'warn'];
    const HINTS = ['no_credits', 'no_cargo', 'no_police', 'needs_scanner', 'slots_full', 'no_fuel', 'no_medicine', 'no_space', 'once',
        'no_rumours', 'not_shady', 'too_wanted', 'no_bribe'];
    const MAX_STEPS = 12;
    const MAX_AUTO = 8;

    function D() { return ST.dialogueData; }
    function V() { return ST.dialogueVars; }
    function text(key, params) { return ST.util.text(key, params || {}); }
    function isAction(kind) { return ACTIONS.indexOf(kind) >= 0; }

    function treeOf(convo) { return convo.kind === 'port' ? D().PORT[convo.tree] : D().TREES[convo.tree]; }

    // ---- conditions ---------------------------------------------------------------------------

    function numOf(convo, x) { return typeof x === 'number' ? x : Number(convo.vars[x]) || 0; }

    function holdsContraband(world) {
        const jur = ST.law.jurisdiction(world);
        const table = ST.law.forbidden(world, jur.factionKey, jur.government);
        return Object.keys(world.player.cargo).some(function (id) { return table[id] && world.player.cargo[id].qty > 0; });
    }

    function holds(world, sim, convo, c) {
        if (!c) return true;
        const v = convo.vars;
        const p = world.player;
        if (c.any && !c.any.some(function (x) { return holds(world, sim, convo, x); })) return false;
        if (c.not && holds(world, sim, convo, c.not)) return false;
        if (c.credits !== undefined && p.credits < numOf(convo, c.credits)) return false;
        if (c.cargo && Object.keys(p.cargo).length === 0) return false;
        if (c.contraband && !holdsContraband(world)) return false;
        if (c.state && c.state.indexOf(v.state) < 0) return false;
        if (c.temper && !(convo.npc && c.temper.indexOf(convo.npc.temper) >= 0)) return false;
        if (c.ratioMin !== undefined && !(v.ratio >= c.ratioMin)) return false;
        if (c.ratioMax !== undefined && !(v.ratio <= c.ratioMax)) return false;
        if (c.repMin !== undefined && !(ST.player.rep(world, v.repKey) >= c.repMin)) return false;
        if (c.repMax !== undefined && !(ST.player.rep(world, v.repKey) <= c.repMax)) return false;
        if (c.security && !(v.security >= c.security[0] && v.security <= c.security[1])) return false;
        if (c.scanner !== undefined && ST.ships.stats(p.ship).scanTier < c.scanner) return false;
        if (c.var && !v[c.var]) return false;
        if (c.varIs && !Object.keys(c.varIs).every(function (k) { return v[k] === c.varIs[k]; })) return false;
        if (c.has && !(p.cargo[c.has] && p.cargo[c.has].qty > 0)) return false;
        if (c.fuel !== undefined && p.ship.fuel < c.fuel) return false;
        if (c.free !== undefined && ST.ships.cargoFree(p, world) < numOf(convo, c.free)) return false;
        if (c.flag && !world.flags[c.flag]) return false;
        if (c.entFlag && !entFlagHolds(sim, convo, c.entFlag)) return false;
        if (c.lawful !== undefined && !!v.lawful !== c.lawful) return false;
        if (c.stance && (V().entOf(sim, convo.from) || {}).stance !== c.stance) return false;
        return true;
    }

    function entFlagHolds(sim, convo, spec) {
        const parts = String(spec).split(':');
        if (parts[0] === 'mrole') return convo.vars.mrole === parts[1];
        const ent = V().entOf(sim, convo.from);
        return !!ent && !!ent.flags && !!ent.flags[parts[0]];
    }

    function hintFor(world, sim, convo, choice) {
        const h = choice.hint;
        let name = null;
        if (Array.isArray(h)) {
            const miss = h.find(function (x) { return !holds(world, sim, convo, x.ok); });
            name = miss ? miss.name : h[h.length - 1].name;
        } else if (typeof h === 'string') name = h;
        return name ? text('startrader.dlg.hint.' + name) : null;
    }

    // ---- text and presentation ----------------------------------------------------------------

    function nodeKey(convo, node, nodeId) {
        const base = convo.kind === 'port' ? 'startrader.port.' + convo.tree + '.' + nodeId : 'startrader.dlg.' + convo.tree + '.' + nodeId;
        return node.tempered ? base + '.' + (convo.npc ? convo.npc.temper : 'jovial') : base;
    }

    function choiceKey(convo, nodeId, choice) {
        if (choice.text) return 'startrader.dlg.' + choice.text;
        return (convo.kind === 'port' ? 'startrader.port.' + convo.tree : 'startrader.dlg.' + convo.tree) + '.' + nodeId + '.c.' + choice.id;
    }

    function present(world, sim, convo) {
        const tree = treeOf(convo);
        const node = tree.nodes[convo.node];
        const params = V().textParams(world, convo, node);
        const own = node.textVar ? convo.vars[node.textVar] : null;
        convo.text = own && typeof own === 'object' ? own : text(nodeKey(convo, node, convo.node), params);
        convo.mood = node.mood;
        if (node.scene) convo.scene = node.scene;
        convo.choices = visibleChoices(world, sim, convo, node).map(function (c) {
            const ok = holds(world, sim, convo, c.enable);
            return {
                id: c.id, text: text(choiceKey(convo, convo.node, c), params), enabled: ok,
                hint: ok ? null : hintFor(world, sim, convo, c), cancel: CANCEL_IDS.indexOf(c.id) >= 0
            };
        });
    }

    function visibleChoices(world, sim, convo, node) {
        return (node.choices || []).filter(function (c) { return holds(world, sim, convo, c.if); });
    }

    // ---- stepping -----------------------------------------------------------------------------

    function rngFor(world, convo, choiceId, step) {
        if (convo.kind === 'port') {
            return ST.rng.stream(world.seed, 'port', convo.dock, Math.floor(world.day), convo.tree, convo.topic, step, choiceId);
        }
        return ST.rng.stream(world.seed, 'dlg', convo.id, step, choiceId);
    }

    function applyAll(world, sim, convo, effects, rng) {
        (effects || []).forEach(function (e) { V().apply(world, sim, convo, e, rng); });
    }

    function enter(world, sim, convo, nodeId, rng) {
        const nodes = treeOf(convo).nodes;
        let id = nodeId;
        let guard = 0;
        for (;;) {
            convo.node = id;
            const node = nodes[id];
            applyAll(world, sim, convo, node.enter, rng);
            const hit = guard < MAX_AUTO && node.auto ? node.auto.find(function (a) { return holds(world, sim, convo, a.if); }) : null;
            if (!hit) break;
            applyAll(world, sim, convo, hit.effects, rng);
            id = hit.to;
            guard += 1;
        }
        const node = nodes[convo.node];
        present(world, sim, convo);
        if (!convo.choices.length || !(node.choices || []).length) finish(world, convo);
    }

    function finish(world, convo) {
        convo.done = true;
        convo.choices = [];
        if (convo.kind === 'port' || !(convo.fx > 0)) return;
        const tree = treeOf(convo);
        const ref = text('startrader.dlg.log.' + convo.tree + '.' + convo.node, V().textParams(world, convo, tree.nodes[convo.node]));
        ST.player.log(world, ref);
        convo.log.push(ref);
    }

    function startNode(world, sim, convo, tree, rng) {
        const hit = tree.start.find(function (s) { return holds(world, sim, convo, s.if); });
        enter(world, sim, convo, hit ? hit.to : Object.keys(tree.nodes)[0], rng);
    }

    function blank(world, id, kind, treeId, npc, vars) {
        return {
            id: id, kind: kind, tree: treeId, node: null, step: 0, npc: npc, art: npc ? 'char-' + npc.char : null, scene: null, title: null,
            faction: null, text: text('startrader.dlg.fmt.none', {}), mood: 0, choices: [], done: false, vars: vars, from: 0, dock: null,
            log: [], outcome: [], fx: 0, closed: false
        };
    }

    function treeIdFor(hail, ent) {
        const map = D().HAIL_TREE;
        if (hail.kind === 'player') {
            if (hail.data && hail.data.reason === 'board') return ent.flags && ent.flags.derelict ? 'derelict' : 'boarded';
            return map.player[ent.role] || map.player['*'];
        }
        return map[hail.kind] || map.player['*'];
    }

    function open(world, sim, hail) {
        const ent = V().entOf(sim, hail.from);
        const id = 'h' + sim.tick + '-' + hail.from;
        if (!ent) {
            const dead = blank(world, id, hail ? hail.kind : 'player', 'hail_generic', null, {});
            dead.done = true;
            dead.closed = true;
            dead.outcome = [{ kind: 'close' }];
            return dead;
        }
        const treeId = treeIdFor(hail, ent);
        const tree = D().TREES[treeId];
        const npc = treeId === 'derelict' ? null : (ent.npc || ST.npc.forEnt(world.seed, sim.g, sim.s, ent));
        const vars = V().build(world, sim, hail, tree, id);
        const convo = blank(world, id, hail.kind, treeId, npc, vars);
        convo.from = hail.from;
        convo.scene = tree.scene || null;
        convo.faction = ent.faction || null;
        convo.art = npc ? 'char-' + npc.char : (convo.scene ? 'event-' + convo.scene : null);
        startNode(world, sim, convo, tree, rngFor(world, convo, '@open', 0));
        return convo;
    }

    function portTalk(world, dockArg, role, topic) {
        const dock = typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
        const tree = D().PORT[role];
        if (!dock || !tree) throw new Error('startrader dialogue: unknown port talk ' + role);
        const start = tree.nodes[topic] ? topic : 'greet';
        const npc = ST.npc.staff(world.seed, dock, role);
        const vars = V().buildPort(world, dock, role);
        const convo = blank(world, 'p' + dock.id + '-' + Math.floor(world.day) + '-' + role + '-' + start, 'port', role, npc, vars);
        convo.topic = start;
        convo.dock = dock.id;
        convo.faction = vars.owner || null;
        enter(world, null, convo, start, rngFor(world, convo, '@open', 0));
        return convo;
    }

    function pickBranch(world, sim, convo, choice, rng) {
        if (choice.roll) {
            const r = choice.roll;
            const p = typeof r.p === 'number' ? r.p : Number(convo.vars[r.p]) || 0;
            return rng.chance(p) ? r.ok : r.fail;
        }
        if (choice.pick) {
            const live = choice.pick.filter(function (e) { return holds(world, sim, convo, e.if); });
            return live.length ? rng.weighted(live, function (e) { return e.w; }) : null;
        }
        return { effects: [], to: choice.to === undefined ? null : choice.to };
    }

    function choose(world, sim, convo, choiceId) {
        if (convo.done || convo.closed) return convo;
        const tree = treeOf(convo);
        const node = tree.nodes[convo.node];
        const choice = visibleChoices(world, sim, convo, node).find(function (c) { return c.id === choiceId; });
        if (!choice) throw new Error('startrader dialogue: unknown choice ' + choiceId);
        if (!holds(world, sim, convo, choice.enable)) return convo;
        const step = convo.step;
        const rng = rngFor(world, convo, choiceId, step);
        convo.step = step + 1;
        applyAll(world, sim, convo, choice.effects, rng);
        const branch = pickBranch(world, sim, convo, choice, rng);
        if (branch) applyAll(world, sim, convo, branch.effects, rng);
        if (!branch || branch.to === null || branch.to === undefined) finish(world, convo);
        else enter(world, sim, convo, branch.to, rng);
        if (!convo.done && convo.step >= MAX_STEPS) forceEnd(world, sim, convo);
        return convo;
    }

    function applyAbort(world, sim, convo) {
        const abort = treeOf(convo).abort;
        if (!abort || convo.kind === 'port') return;
        // A conditional abort only fires while its condition holds (the scan refusal ends once the scan has run).
        if (abort.if && !holds(world, sim, convo, abort.if)) return;
        applyAll(world, sim, convo, abort.effects, ST.rng.stream(world.seed, 'dlg', convo.id, 'abort'));
    }

    // Breaking off this call now would count as an attack or a crime: the captain has to pick one of the replies instead.
    function binding(convo) {
        if (!convo || convo.done || convo.kind === 'port' || !(convo.choices || []).some(function (c) { return c.enabled; })) return false;
        const abort = treeOf(convo).abort;
        return !!abort && abort.effects.some(function (e) { return !!e.lawCrime || (!!e.out && e.out.kind === 'attack'); });
    }

    function forceEnd(world, sim, convo) {
        applyAbort(world, sim, convo);
        finish(world, convo);
    }

    // ---- closing ------------------------------------------------------------------------------

    // Rows that would move no cargo at all never reach the sim.
    function emptyCargoRow(r) {
        return (r.kind === 'jettison' || r.kind === 'cargo') && !!r.cargo && typeof r.cargo === 'object' && Object.keys(r.cargo).length === 0;
    }

    function finalRows(rows) {
        let action = null;
        let closeRow = null;
        const parts = [];
        rows.forEach(function (r, i) {
            if (!r || OUTCOME_KEYS.indexOf(r.kind) < 0 || emptyCargoRow(r)) return;
            if (r.kind === 'close') { closeRow = r; return; }
            if (isAction(r.kind)) {
                if (!(r.kind === 'release' && action && action.kind === 'hold')) action = r;
                return;
            }
            parts.push({ rank: ORDER.indexOf(r.kind), i: i, row: r });
        });
        if (!action) action = { kind: 'release' };
        parts.push({ rank: ORDER.indexOf('@action'), i: -1, row: action });
        parts.sort(function (a, b) { return a.rank - b.rank || a.i - b.i; });
        const list = parts.map(function (p) { return p.row; });
        list.push(closeRow || { kind: 'close', cool: 20, quiet: action.kind === 'leave' ? 300 : 0 });
        return list;
    }

    function close(world, sim, convo, opts) {
        if (convo.kind === 'port') return null;
        if (convo.closed) return convo.outcome;
        if (!convo.done) {
            if (!(opts && opts.cancelled)) applyAbort(world, sim, convo);
            convo.done = true;
            convo.choices = [];
        }
        convo.outcome = finalRows(convo.outcome);
        convo.closed = true;
        return convo.outcome;
    }

    // ---- validation and text keys -------------------------------------------------------------

    function allTrees() {
        const out = [];
        Object.keys(D().TREES).forEach(function (k) { out.push({ tree: D().TREES[k], port: false }); });
        Object.keys(D().PORT).forEach(function (k) { out.push({ tree: D().PORT[k], port: true }); });
        return out;
    }

    function branchesOf(choice) {
        const list = [];
        if (choice.to !== undefined) list.push({ effects: choice.effects || [], to: choice.to });
        if (choice.roll) list.push(choice.roll.ok, choice.roll.fail);
        if (choice.pick) choice.pick.forEach(function (e) { list.push(e); });
        return list;
    }

    function targetsOf(node) {
        const out = [];
        (node.auto || []).forEach(function (a) { if (a.to) out.push(a.to); });
        (node.choices || []).forEach(function (c) { branchesOf(c).forEach(function (b) { if (b.to) out.push(b.to); }); });
        return out;
    }

    function allEffects(node) {
        const list = (node.enter || []).slice();
        (node.auto || []).forEach(function (a) { (a.effects || []).forEach(function (e) { list.push(e); }); });
        (node.choices || []).forEach(function (c) {
            (c.effects || []).forEach(function (e) { list.push(e); });
            branchesOf(c).forEach(function (b) { (b.effects || []).forEach(function (e) { list.push(e); }); });
        });
        return list;
    }

    function varNames(o, sink) {
        if (!o || typeof o !== 'object') return;
        Object.keys(o).forEach(function (k) {
            const x = o[k];
            if (typeof x === 'string' && x.charAt(0) === '$') sink.push(x.slice(1));
            else if (['credits', 'free', 'var', 'p', 'pay', 'gain', 'value', 'textVar'].indexOf(k) >= 0 && typeof x === 'string') sink.push(x);
            else if (k === 'varIs') Object.keys(x).forEach(function (n) { sink.push(n); });
            else if (typeof x === 'object') varNames(x, sink);
        });
    }

    function checkTree(entry, errors) {
        const t = entry.tree;
        const id = t.id;
        const known = V().COMMON.concat(t.vars || [], ['lastOk', 'scanned']);
        const reach = new Set();
        const queue = (t.start || []).map(function (s) { return s.to; });
        if (entry.port) Object.keys(t.nodes).forEach(function (n) { if (n === 'greet' || n === 'rumour' || n === 'ask') queue.push(n); });
        while (queue.length) {
            const n = queue.pop();
            if (reach.has(n)) continue;
            if (!t.nodes[n]) { errors.push(id + ': unknown node target ' + n); continue; }
            reach.add(n);
            targetsOf(t.nodes[n]).forEach(function (x) { queue.push(x); });
        }
        Object.keys(t.nodes).forEach(function (n) {
            const node = t.nodes[n];
            if (!reach.has(n)) errors.push(id + ': unreachable node ' + n);
            const names = [];
            varNames(node.auto, names);
            (node.params || []).forEach(function (s) { names.push(String(s).split(':').pop()); });
            if (node.textVar) names.push(node.textVar);
            (node.choices || []).forEach(function (c) {
                varNames(c, names);
                const pays = [].concat(c.effects || [], ...branchesOf(c).map(function (b) { return b.effects || []; })).some(function (e) { return e.pay !== undefined; });
                if (pays && !(c.enable && c.enable.credits !== undefined)) errors.push(id + '.' + n + '.' + c.id + ': pay without credits enable');
            });
            names.forEach(function (name) { if (known.indexOf(name) < 0) errors.push(id + '.' + n + ': unknown var ' + name); });
            allEffects(node).forEach(function (e) {
                if (e.lawCrime && (!ST.law.CRIMES[e.lawCrime] || ST.law.CRIMES[e.lawCrime].witness)) errors.push(id + '.' + n + ': lawCrime ' + e.lawCrime);
                if (e.out && entry.port) errors.push(id + '.' + n + ': out in port tree');
                if (e.out && OUTCOME_KEYS.indexOf(e.out.kind) < 0) errors.push(id + '.' + n + ': unknown out kind ' + e.out.kind);
            });
        });
        if (!entry.port && !t.abort) errors.push(id + ': missing abort');
    }

    function validate() {
        const errors = [];
        allTrees().forEach(function (e) { checkTree(e, errors); });
        const map = D().HAIL_TREE;
        const wanted = Object.keys(map).filter(function (k) { return k !== 'player'; }).map(function (k) { return map[k]; })
            .concat(Object.keys(map.player).map(function (k) { return map.player[k]; }));
        wanted.forEach(function (id) { if (!D().TREES[id]) errors.push('HAIL_TREE: unknown tree ' + id); });
        if (ST.species.TEMPERS.length !== 6) errors.push('species: expected 6 tempers');
        return errors;
    }

    function endsHere(node) {
        if (!(node.choices || []).length) return true;
        return node.choices.some(function (c) { return branchesOf(c).some(function (b) { return b.to === null; }); });
    }

    function textKeys() {
        const keys = [];
        const add = function (k) { if (keys.indexOf(k) < 0) keys.push(k); };
        allTrees().forEach(function (entry) {
            const t = entry.tree;
            const prefix = entry.port ? 'startrader.port.' + t.id : 'startrader.dlg.' + t.id;
            Object.keys(t.nodes).forEach(function (n) {
                const node = t.nodes[n];
                if (node.tempered) ST.species.TEMPERS.forEach(function (tp) { add(prefix + '.' + n + '.' + tp); });
                else add(prefix + '.' + n);
                (node.choices || []).forEach(function (c) { add(c.text ? 'startrader.dlg.' + c.text : prefix + '.' + n + '.c.' + c.id); });
                if (!entry.port && endsHere(node)) add('startrader.dlg.log.' + t.id + '.' + n);
            });
        });
        HINTS.forEach(function (h) { add('startrader.dlg.hint.' + h); });
        add('startrader.dlg.fmt.qty');
        add('startrader.dlg.fmt.none');
        add('startrader.dlg.news.rescue');
        return keys;
    }

    ST.dialogue = {
        ACTIONS: ACTIONS,
        OUTCOME_KEYS: OUTCOME_KEYS,
        CANCEL_IDS: CANCEL_IDS,
        open: open,
        choose: choose,
        close: close,
        binding: binding,
        portTalk: portTalk,
        strength: function (sim, entId) { return V().strengthOf(V().entOf(sim, entId)); },
        trapChance: function (world, security) { return V().trapChance(world, security); },
        validate: validate,
        textKeys: textKeys
    };
})(typeof window !== 'undefined' ? window : globalThis);
