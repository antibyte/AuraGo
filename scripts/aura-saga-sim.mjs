// AuraSaga story simulator: a bounded breadth-first search over states that play alike, plus seeded random walks.
//
// What it can show depends on whether the search finishes inside its budget (`--max-states`):
// - finished: every ending is proven reachable or unreachable, and every dead end (a state from which no ending
//   can be reached) is found;
// - truncated (the normal case for a full-size story, and already for the six-place test story): nothing is
//   proven. An ending then counts as found when the search or a walk reached it, and the walks are the evidence
//   against dead ends: none may get stuck (no command left) or run out of turns (`--max-turns`).
// Each ending of a full-size story therefore also needs a scripted walkthrough in that story's own test.
//
// Scripted routes are the proof for such a story. If assets/aura-saga/stories/<story>/routes.json exists (or
// --routes <file> is given), every route in it is replayed on a fresh start before the walks:
//   { "version": 1, "story": "<id>", "routes": { "<name>": { "ending": "<ending id>", "commands": ["go:n", ...],
//     "windows": [ { "window": "<window id>", "option": "<option id>" }, ... ] } } }
// Window policy: a window event is answered with the fallback that SG.director.pickFallback chooses. Without a
// `windows` list, the first option of that fallback is taken (no option if it has none). With a `windows` list the
// route is strict: the n-th window shown must be the n-th entry, and its option (default: the first one) must exist
// in the fallback shown; a window nobody listed, an entry that never came up, a missing option, a command that is
// not enabled, a command refused by the engine and an ending other than `ending` (or reached too early) are errors
// (exit 1) that name the route and the step. An ending that a route reached counts as found ("found by a route").
// The walks still run: they are the evidence against dead ends.
//
// Usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] [--max-turns <n>]
//        [--root <dir>] [--routes <file>]
import fs from 'node:fs';
import path from 'node:path';
import { loadCore, ROOT_DIR } from './aura-saga-test-kit.mjs';
import { ID_RE, isEntry, optionValue, readStoryFiles, readStoryTable } from './aura-saga-lint.mjs';

export const SIM_DEFAULTS = { seed: 'sim', maxStates: 20000, walks: 2000, maxTurns: 500 };

const NEED = ['core', 'rng', 'pack-schema', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands',
    'engine', 'triggers', 'director'];
const WINDOW_CHAIN = 8;
const DEAD_END_LIMIT = 10;
const ERROR_LIMIT = 20;
const PROBLEM_LIMIT = 5;
const TAIL = 12;
const MARKER_RE = /\{[^{}]*\}|\[\[[^\[\]]*\]\]/g;

let sg = null;
function core() {
    if (!sg) sg = loadCore(NEED);
    return sg;
}

const plain = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const message = (err) => (err && err.message ? err.message : String(err));
const findWindow = (events) => events.find((e) => Boolean(e) && e.t === 'window');

function settings(options) {
    const out = Object.assign({}, SIM_DEFAULTS);
    for (const key of Object.keys(SIM_DEFAULTS)) {
        if (options && options[key] !== undefined) out[key] = options[key];
    }
    out.seed = String(out.seed);
    out.maxStates = Math.max(1, Math.floor(Number(out.maxStates)));
    out.walks = Math.max(0, Math.floor(Number(out.walks)));
    out.maxTurns = Math.max(1, Math.floor(Number(out.maxTurns)));
    return out;
}

function emptyWalks() {
    return { count: 0, avgTurns: 0, avgWords: 0, avgMinutes: 0, endings: {}, stuck: 0, unfinished: 0, problems: [] };
}

// `complete` is true only when the search neither hit its budget nor recorded an error (an error drops transitions).
// Otherwise nothing is proven: `unreachableEndings` lists endings that were not found (not proven unreachable) and
// `deadEnds` stays empty because it is unknown.
function emptyReport() {
    return {
        states: 0, truncated: false, complete: false, endings: {}, unreachableEndings: [], deadEnds: [], errors: [],
        routes: {}, walks: emptyWalks(),
    };
}

function errorList() {
    const seen = new Set();
    return {
        add(msg) {
            if (seen.size < ERROR_LIMIT) seen.add(msg);
        },
        list() {
            return Array.from(seen);
        },
    };
}

function endingOf(state) {
    if (!state || state.ending == null) return null;
    return typeof state.ending === 'string' ? state.ending : (state.ending.id || null);
}

// What the pack can read from the state: every id that a condition, a cost, a case's `with` or the command list
// tests. A part of the state that nothing reads (a flag no condition names, a meter without condition or cost, a
// record that only a text quotes) cannot change what happens next, so it stays out of the state key. Without this
// cut even the six-place test story has millions of states that play exactly alike.
function collectReads(pack) {
    const reads = {
        flags: new Set(), meters: new Set(), items: new Set(), members: new Set(), slots: new Set(),
        records: new Set(), visited: new Set(), seen: new Set(),
    };
    const walk = (node) => {
        if (Array.isArray(node)) {
            for (const item of node) walk(item);
            return;
        }
        if (!node || typeof node !== 'object') return;
        if (typeof node.flag === 'string') reads.flags.add(node.flag);
        if (typeof node.meter === 'string') reads.meters.add(node.meter);
        if (typeof node.has === 'string') reads.items.add(node.has);
        if (typeof node.with === 'string') reads.items.add(node.with);
        if (typeof node.inSet === 'string') reads.members.add(`${node.inSet}.${node.id}`);
        if (typeof node.slot === 'string' && ('contains' in node || 'gte' in node || 'lte' in node)) {
            reads.slots.add(node.slot);
        }
        if (typeof node.record === 'string') reads.records.add(node.record);
        if (typeof node.visited === 'string') reads.visited.add(node.visited);
        if (typeof node.seen === 'string') reads.seen.add(node.seen);
        if (node.cost && typeof node.cost === 'object') {
            for (const id of Object.keys(node.cost)) reads.meters.add(id);
        }
        for (const key of Object.keys(node)) walk(node[key]);
    };
    walk({
        story: pack.story, places: pack.places, things: pack.things, people: pack.people, dialogue: pack.dialogue,
        beats: pack.beats, rules: pack.rules, windows: pack.windows,
    });
    // The engine itself reads these: a seen `once` topic leaves the topic list, a fired `once` rule never fires
    // again, and a slot command is listed only for a found pool item.
    for (const tree of Object.keys(pack.dialogue)) {
        for (const topic of pack.dialogue[tree].topics) if (topic.once) reads.seen.add(`topic:${tree}.${topic.id}`);
    }
    for (const rule of pack.rules) if (rule.once) reads.seen.add(`rule:${rule.id}`);
    for (const slot of Object.keys(pack.story.slots)) {
        if (!reads.slots.has(slot)) continue;
        for (const item of pack.story.slots[slot].pool) reads.flags.add(`found_${item}`);
    }
    return reads;
}

// Two states with the same key play alike. `turns`, the journal, the chronicle, a window's `last` turn and the
// seen fallbacks never enter it; `chance` conditions and window cooldowns (both read `turns`) are therefore explored
// for the first state found only.
function stateKey(SG, state, reads) {
    const pick = (list, keep) => Array.from(list || []).filter(keep).sort();
    const on = (map, wanted) => pick(Object.keys(map || {}), (id) => Boolean(map[id]) && wanted.has(id));
    const key = {
        place: state.place, chapter: state.chapter, phase: state.phase,
        talk: state.talk ? state.talk.person : null,
        beat: state.beat ? state.beat.id : null,
        queue: Array.from(state.queue || []),
        pending: Array.from(state.pending || []),
        ending: endingOf(state),
        flags: on(state.flags, reads.flags),
        items: pick(state.items, (id) => reads.items.has(id)),
        visited: on(state.visited, reads.visited),
        seen: on(state.seen, reads.seen),
        meters: {}, sets: [], slots: {}, records: {}, windows: {},
    };
    for (const id of reads.meters) key.meters[id] = state.meters[id];
    for (const set of Object.keys(state.sets || {})) {
        for (const member of Array.from(state.sets[set])) {
            if (reads.members.has(`${set}.${member}`)) key.sets.push(`${set}.${member}`);
        }
    }
    key.sets.sort();
    for (const id of reads.slots) key.slots[id] = Array.from(state.slots[id] || []).sort();
    for (const id of reads.records) key.records[id] = state.records[id] === undefined ? null : state.records[id];
    for (const id of Object.keys(state.windows || {})) key.windows[id] = state.windows[id].played;
    return SG.util.stableStringify(key);
}

// Resolves window events at once. Play without a model shows one fallback of the window; which one depends on the
// seed and on what was seen. The search therefore branches over the bundles of every fallback that may be shown
// (its `when` holds): one branch per distinct bundle, plus a branch without a bundle when a fallback has no
// options or an option carries none.
function resolveBranches(SG, pack, state, events, errors) {
    const out = [];
    const step = (current, evs, depth) => {
        const win = findWindow(evs);
        if (!win) {
            out.push(current);
            return;
        }
        if (depth >= WINDOW_CHAIN) {
            errors.add(`window loop at window ${win.id}`);
            return;
        }
        const def = pack.windows[win.id];
        const bundles = new Set();
        for (const fallback of def ? def.fallbacks : []) {
            if (!SG.rules.test(pack, current, fallback.when, {})) continue;
            if (fallback.options.length === 0) bundles.add(null);
            for (const option of fallback.options) bundles.add(option.bundle == null ? null : option.bundle);
        }
        if (bundles.size === 0) bundles.add(null);
        for (const bundle of bundles) {
            const result = SG.engine.applyOption(pack, current, win.id, { bundle, fallback: null, fact: null });
            step(result.state, Array.from(result.events), depth + 1);
        }
    };
    step(state, Array.from(events), 0);
    return out;
}

function search(SG, pack, opts, errors) {
    const reads = collectReads(pack);
    const index = new Map();
    const parent = [];
    const via = [];
    const ending = [];
    const rev = [];
    const states = [];
    let truncated = false;
    const add = (state, from, commandId) => {
        const key = stateKey(SG, state, reads);
        let idx = index.get(key);
        if (idx === undefined) {
            if (parent.length >= opts.maxStates) {
                truncated = true;
                return;
            }
            idx = parent.length;
            index.set(key, idx);
            parent.push(from);
            via.push(commandId);
            ending.push(endingOf(state));
            rev.push([]);
            states.push(state);
        }
        if (from >= 0 && idx !== from) rev[idx].push(from);
    };
    const start = SG.engine.start(pack, opts.seed);
    for (const state of resolveBranches(SG, pack, start.state, start.events, errors)) {
        add(state, -1, null);
        if (truncated) break;
    }
    for (let head = 0; head < states.length && !truncated; head += 1) {
        const state = states[head];
        states[head] = null;
        if (ending[head]) continue;
        const commands = Array.from(SG.commands.list(pack, state)).filter((c) => c.enabled);
        for (const command of commands) {
            let result;
            try {
                result = SG.engine.apply(pack, state, command.id);
            } catch (err) {
                errors.add(`engine threw on ${command.id}: ${message(err)}`);
                continue;
            }
            const events = Array.from(result.events);
            if (events.some((e) => Boolean(e) && e.t === 'refuse')) continue;
            for (const next of resolveBranches(SG, pack, result.state, events, errors)) {
                add(next, head, command.id);
                if (truncated) break;
            }
            if (truncated) break;
        }
    }
    return { parent, via, ending, rev, truncated, count: parent.length };
}

function pathTo(graph, idx) {
    const out = [];
    let i = idx;
    while (i >= 0 && graph.via[i] !== null) {
        out.push(graph.via[i]);
        i = graph.parent[i];
    }
    return out.reverse();
}

// A dead end is a non-ending state from which no ending state is reachable (reverse search over recorded edges).
function findDeadEnds(graph) {
    const good = new Uint8Array(graph.count);
    const stack = [];
    for (let i = 0; i < graph.count; i += 1) {
        if (graph.ending[i]) {
            good[i] = 1;
            stack.push(i);
        }
    }
    while (stack.length) {
        const i = stack.pop();
        for (const from of graph.rev[i]) {
            if (!good[from]) {
                good[from] = 1;
                stack.push(from);
            }
        }
    }
    const out = [];
    for (let i = 0; i < graph.count && out.length < DEAD_END_LIMIT; i += 1) {
        if (!good[i]) out.push({ path: pathTo(graph, i) });
    }
    return out;
}

function textWords(SG, pack, state, table, source) {
    try {
        return Number(SG.text.wordCount(SG.text.plain(SG.text.segments(source, { pack, state, tables: [table] }))));
    } catch (err) {
        return Number(SG.text.wordCount(source.replace(MARKER_RE, ' ')));
    }
}

// One seeded random walk. `problem` is 'stuck' (a state without an ending and without an enabled command, or a
// window loop) or 'unfinished' (no ending within `maxTurns`); `path` holds the command ids in order.
function walkOnce(SG, pack, table, runSeed, maxTurns, errors) {
    let words = 0;
    const count = (events, state) => {
        for (const e of events) {
            if (e && e.t === 'text' && typeof table[e.key] === 'string') words += textWords(SG, pack, state, table, table[e.key]);
        }
    };
    const settle = (state, events, step) => {
        let current = state;
        let evs = Array.from(events);
        count(evs, current);
        for (let n = 0; ; n += 1) {
            const win = findWindow(evs);
            if (!win) return current;
            if (n >= WINDOW_CHAIN) {
                errors.add(`window loop at window ${win.id}`);
                return null;
            }
            const fallback = SG.director.pickFallback(pack, current, win.id);
            const options = fallback && fallback.options ? Array.from(fallback.options) : [];
            const option = options.length ? SG.rng.fromSeed(runSeed, 'option', step, n).pick(options) : null;
            const result = SG.engine.applyOption(pack, current, win.id, {
                bundle: option && option.bundle != null ? option.bundle : null,
                fallback: fallback ? fallback.id : null,
                fact: null,
            });
            current = result.state;
            evs = Array.from(result.events);
            count(evs, current);
        }
    };
    const start = SG.engine.start(pack, runSeed);
    let state = settle(start.state, start.events, 0);
    let turns = 0;
    let problem = null;
    const walked = [];
    while (state && !endingOf(state)) {
        if (turns >= maxTurns) {
            problem = 'unfinished';
            break;
        }
        const enabled = Array.from(SG.commands.list(pack, state)).filter((c) => c.enabled);
        if (!enabled.length) {
            problem = 'stuck';
            break;
        }
        const command = SG.rng.fromSeed(runSeed, 'walk', turns).pick(enabled);
        turns += 1;
        walked.push(String(command.id));
        const result = SG.engine.apply(pack, state, command.id);
        state = settle(result.state, result.events, turns);
    }
    if (!state) problem = 'stuck';
    return { turns, words, ending: state ? endingOf(state) : null, problem, path: walked };
}

// Runs the walks. `paths` holds, per ending, the command path of the first walk that reached it.
function runWalks(SG, pack, table, opts, endingIds, errors) {
    const walks = emptyWalks();
    const paths = {};
    for (const id of endingIds) walks.endings[id] = 0;
    let turns = 0;
    let words = 0;
    for (let i = 0; i < opts.walks; i += 1) {
        const runSeed = `${opts.seed}#${i}`;
        let run = { turns: 0, words: 0, ending: null, problem: null, path: [] };
        try {
            run = walkOnce(SG, pack, table, runSeed, opts.maxTurns, errors);
        } catch (err) {
            errors.add(`walk ${runSeed} threw: ${message(err)}`);
        }
        walks.count += 1;
        turns += run.turns;
        words += run.words;
        if (run.ending) {
            walks.endings[run.ending] = (walks.endings[run.ending] || 0) + 1;
            if (!paths[run.ending]) paths[run.ending] = run.path;
        }
        if (run.problem) {
            walks[run.problem] += 1;
            if (walks.problems.length < PROBLEM_LIMIT) {
                walks.problems.push({ kind: run.problem, seed: runSeed, tail: run.path.slice(-TAIL) });
            }
        }
    }
    if (walks.count) {
        walks.avgTurns = turns / walks.count;
        walks.avgWords = words / walks.count;
        walks.avgMinutes = walks.avgWords / 150 + walks.avgTurns * 0.1;
    }
    return { walks, paths };
}

// ---- scripted routes ---------------------------------------------------------------------------

const ROUTE_KEYS = ['ending', 'commands', 'windows'];

export function routesPath(storyId, root = ROOT_DIR) {
    return path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'routes.json');
}

// The parsed routes file of a story, or null when it has none. `file` overrides the default place.
export function readRoutes(storyId, root = ROOT_DIR, file = null) {
    const target = file || routesPath(storyId, root);
    if (!fs.existsSync(target)) {
        if (file) throw new Error(`routes file ${file} is missing`);
        return null;
    }
    try {
        return JSON.parse(fs.readFileSync(target, 'utf8').replace(/^\uFEFF/, ''));
    } catch (err) {
        throw new Error(`routes file ${target}:${message(err)}`);
    }
}

// Problems of the routes file itself (shape, ending ids), as messages. An empty list means it can be replayed.
export function checkRoutes(data, storyId, endingIds) {
    const out = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['routes: the file must be an object'];
    if (data.version !== 1) out.push('routes: version must be 1');
    if (data.story !== storyId) out.push(`routes: story must be "${storyId}"`);
    const routes = data.routes;
    if (!routes || typeof routes !== 'object' || Array.isArray(routes)) return out.concat('routes: "routes" must be an object');
    for (const name of Object.keys(routes)) {
        const r = routes[name];
        const at = `route ${name}:`;
        if (!ID_RE.test(name)) out.push(`${at} the name must be an id`);
        if (!r || typeof r !== 'object' || Array.isArray(r)) {
            out.push(`${at} must be an object`);
            continue;
        }
        for (const key of Object.keys(r)) if (!ROUTE_KEYS.includes(key)) out.push(`${at} unknown key ${key}`);
        if (!endingIds.includes(r.ending)) out.push(`${at} ending ${JSON.stringify(r.ending)} is not an ending of the story`);
        if (!Array.isArray(r.commands) || r.commands.length === 0
            || !r.commands.every((c) => typeof c === 'string' && c !== '')) {
            out.push(`${at} commands must be a non-empty list of command ids`);
        }
        if (r.windows !== undefined) {
            const ok = Array.isArray(r.windows) && r.windows.every((w) => w && typeof w === 'object' && !Array.isArray(w)
                && typeof w.window === 'string' && ID_RE.test(w.window)
                && (w.option === undefined || typeof w.option === 'string')
                && Object.keys(w).every((k) => k === 'window' || k === 'option'));
            if (!ok) out.push(`${at} windows must be a list of { window, option } answers (a window id, an optional option, no other keys)`);
        }
    }
    return out;
}

// Replays one route on a fresh start. Never throws on a broken route: `error` says what went wrong at which `step`
// (0 = the start, n = the n-th command). `steps` holds { id, events, state } for every command that ran (events
// include those of the windows it opened); `start` is { events, state } after the start. A route with an error
// returns what it had until then.
export function replayRoute(SG, pack, route, options = {}) {
    const seed = String(options.seed === undefined ? SIM_DEFAULTS.seed : options.seed);
    const strict = Array.isArray(route.windows);
    const answers = strict ? route.windows.slice() : [];
    let answered = 0;
    const result = { ok: false, error: null, step: 0, command: null, ending: null, state: null, start: null, steps: [] };
    const fail = (step, command, msg) => {
        result.error = `step ${step}${command ? ` (${command})` : ''}: ${msg}`;
        result.step = step;
        result.command = command;
        return result;
    };
    // Answers the window events of one step; returns the state and the events, or a message string on a problem.
    const settle = (state, events) => {
        let current = state;
        let all = Array.from(events, plain);
        let evs = all;
        for (let n = 0; ; n += 1) {
            const win = findWindow(evs);
            if (!win) return { state: current, events: all };
            if (n >= WINDOW_CHAIN) return `window loop at window ${win.id}`;
            const fallback = SG.director.pickFallback(pack, current, win.id);
            if (!fallback) return `window ${win.id} has no fallback to show`;
            const options = Array.from(fallback.options || []);
            let wanted = null;
            if (strict) {
                const entry = answers[answered];
                if (!entry) return `unexpected window ${win.id} (the route lists no answer for it)`;
                if (entry.window !== win.id) return `unexpected window ${win.id} (the route expects ${entry.window})`;
                answered += 1;
                wanted = entry.option === undefined ? null : entry.option;
            }
            let option = null;
            if (wanted !== null) {
                option = options.find((o) => o.id === wanted) || null;
                if (!option) return `window ${win.id}: fallback ${fallback.id} has no option ${wanted}`;
            } else if (options.length) option = options[0];
            const out = SG.engine.applyOption(pack, current, win.id, {
                bundle: option && option.bundle != null ? option.bundle : null,
                fallback: fallback.id,
                fact: null,
            });
            current = out.state;
            evs = Array.from(out.events, plain);
            all = all.concat(evs);
            if (evs.some((e) => e && e.t === 'refuse')) return `window ${win.id}: the option was refused`;
        }
    };
    try {
        const started = SG.engine.start(pack, seed);
        const first = settle(started.state, started.events);
        if (typeof first === 'string') return fail(0, null, first);
        let state = first.state;
        result.start = { events: first.events, state };
        for (let i = 0; i < route.commands.length; i += 1) {
            const id = route.commands[i];
            const step = i + 1;
            if (endingOf(state)) return fail(step, id, `the story already ended with ${endingOf(state)}`);
            const cmd = Array.from(SG.commands.list(pack, state)).find((c) => c.id === id);
            if (!cmd) return fail(step, id, 'the command is not available here');
            if (!cmd.enabled) return fail(step, id, `the command is not enabled${cmd.why ? ` (${cmd.why})` : ''}`);
            const res = SG.engine.apply(pack, state, id);
            const refused = Array.from(res.events).find((e) => e && e.t === 'refuse');
            if (refused) return fail(step, id, `refused: ${JSON.stringify(refused)}`);
            const next = settle(res.state, res.events);
            if (typeof next === 'string') return fail(step, id, next);
            state = next.state;
            result.steps.push({ id, events: next.events, state });
        }
        result.state = state;
        result.ending = endingOf(state);
        if (result.ending !== route.ending) {
            return fail(route.commands.length, route.commands[route.commands.length - 1],
                `the route ends with ${result.ending === null ? 'no ending' : result.ending}, expected ${route.ending}`);
        }
        if (strict && answered < answers.length) {
            return fail(route.commands.length, null, `the window answer for ${answers[answered].window} never came up`);
        }
        result.ok = true;
        return result;
    } catch (err) {
        return fail(result.steps.length + 1, route.commands[result.steps.length] || null, `the engine threw: ${message(err)}`);
    }
}

// Replays every route of `data`: { <name>: result } (see replayRoute).
export function replayRoutes(SG, pack, data, options = {}) {
    const out = {};
    for (const name of Object.keys(data.routes)) out[name] = replayRoute(SG, pack, data.routes[name], options);
    return out;
}

export function simulateFiles(files, table, options = {}) {
    const opts = settings(options);
    const SG = core();
    const report = emptyReport();
    const errors = errorList();
    const schema = Array.from(SG.packSchema.check(plain(files)) || [], String);
    if (schema.length) {
        report.errors = schema.map((msg) => `schema: ${msg}`);
        return report;
    }
    let pack;
    try {
        pack = SG.pack.build(plain(files));
    } catch (err) {
        report.errors = [`pack: ${message(err)}`];
        return report;
    }
    const endingIds = Array.from(pack.story.endings || [], String);
    const routeData = options.routes || null;
    const routeErrors = routeData ? checkRoutes(routeData, String(pack.id), endingIds) : [];
    let graph;
    try {
        graph = search(SG, pack, opts, errors);
    } catch (err) {
        report.errors = errors.list().concat(`engine threw during the search: ${message(err)}`);
        return report;
    }
    report.states = graph.count;
    report.truncated = graph.truncated;
    report.complete = !graph.truncated && errors.list().length === 0;
    if (report.complete) report.deadEnds = findDeadEnds(graph);
    // Routes first: a route that works is the proof of its ending; one that does not is an error.
    const routed = {};
    if (routeData && routeErrors.length === 0) {
        const results = replayRoutes(SG, pack, routeData, { seed: opts.seed });
        for (const name of Object.keys(results)) {
            const r = results[name];
            const commands = routeData.routes[name].commands;
            report.routes[name] = {
                ok: r.ok, ending: routeData.routes[name].ending, commands: commands.length,
                step: r.ok ? null : r.step, error: r.error,
            };
            if (r.ok) {
                const best = routed[r.ending];
                if (!best || commands.length < best.shortest.length) routed[r.ending] = { route: name, shortest: commands.slice() };
            }
        }
    }
    const walked = runWalks(SG, pack, table && typeof table === 'object' ? table : {}, opts, endingIds, errors);
    report.walks = walked.walks;
    // `shortest` is the shortest path when the search found the ending, and the path of one walk otherwise.
    for (const id of endingIds) {
        const idx = graph.ending.indexOf(id);
        if (idx >= 0) {
            report.endings[id] = { reachable: true, by: 'search', shortest: pathTo(graph, idx) };
        } else if (routed[id]) {
            report.endings[id] = { reachable: true, by: 'route', route: routed[id].route, shortest: routed[id].shortest };
        } else if (walked.paths[id]) {
            report.endings[id] = { reachable: true, by: 'walk', shortest: walked.paths[id] };
        } else {
            report.endings[id] = { reachable: false, by: null, shortest: [] };
            report.unreachableEndings.push(id);
        }
    }
    report.errors = errors.list().concat(routeErrors);
    for (const name of Object.keys(report.routes)) {
        if (!report.routes[name].ok) report.errors.push(`route ${name} ${report.routes[name].error}`);
    }
    return report;
}

export function simulateStory(storyId, options = {}) {
    if (!ID_RE.test(String(storyId))) throw new Error('invalid story id ' + storyId);
    const root = options.root || ROOT_DIR;
    const files = readStoryFiles(storyId, root);
    const locale = files.story && typeof files.story.sourceLocale === 'string' ? files.story.sourceLocale : 'de';
    const routes = options.routes || readRoutes(storyId, root, options.routesFile || null);
    return simulateFiles(files, readStoryTable(storyId, locale, root), Object.assign({}, options, { routes }));
}

function parseArgs(argv) {
    const args = { story: null, root: ROOT_DIR, options: {} };
    const count = (flag, value, min) => {
        const n = Number(value);
        if (!Number.isInteger(n) || n < min) throw new Error(`${flag} needs a whole number >= ${min}`);
        return n;
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--seed') {
            args.options.seed = optionValue(argv, i, arg);
            i += 1;
        } else if (arg === '--max-states') {
            args.options.maxStates = count(arg, optionValue(argv, i, arg), 1);
            i += 1;
        } else if (arg === '--walks') {
            args.options.walks = count(arg, optionValue(argv, i, arg), 0);
            i += 1;
        } else if (arg === '--max-turns') {
            args.options.maxTurns = count(arg, optionValue(argv, i, arg), 1);
            i += 1;
        } else if (arg === '--root') {
            args.root = path.resolve(optionValue(argv, i, arg));
            i += 1;
        } else if (arg === '--routes') {
            args.options.routesFile = path.resolve(optionValue(argv, i, arg));
            i += 1;
        } else if (!arg.startsWith('--') && args.story === null) args.story = arg;
        else throw new Error(`unknown argument ${arg}`);
    }
    if (!args.story) {
        throw new Error('usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] '
            + '[--max-turns <n>] [--root <dir>] [--routes <file>]');
    }
    return args;
}

export function reportLines(storyId, report) {
    const lines = [];
    if (report.complete) lines.push(`sim ${storyId}: ${report.states} states, search complete`);
    else if (report.truncated) {
        lines.push(`sim ${storyId}: ${report.states} states, search incomplete: endings and dead ends are not proven`);
    } else {
        lines.push(`sim ${storyId}: ${report.states} states, search finished with errors: endings and dead ends are not proven`);
    }
    for (const [id, info] of Object.entries(report.endings)) {
        if (info.reachable && info.by === 'route') {
            lines.push(`ending ${id}: reachable in ${info.shortest.length} commands (found by route ${info.route})`);
        } else if (info.reachable) {
            const how = info.by === 'search' ? 'shortest path' : 'found by a walk';
            lines.push(`ending ${id}: reachable in ${info.shortest.length} commands (${how}): ${info.shortest.join(' ')}`);
        } else {
            lines.push(`ending ${id}: ${report.complete ? 'UNREACHABLE' : 'NOT FOUND'}`);
        }
    }
    for (const [name, r] of Object.entries(report.routes || {})) {
        lines.push(r.ok ? `route ${name}: ${r.ending} in ${r.commands} commands`
            : `route ${name}: FAILED expecting ${r.ending}: ${r.error}`);
    }
    if (report.complete) {
        const more = report.deadEnds.length >= DEAD_END_LIMIT ? ` (first ${DEAD_END_LIMIT})` : '';
        lines.push(`dead ends: ${report.deadEnds.length}${more}`);
    } else if (report.truncated) {
        lines.push('dead ends: not proven (search incomplete)');
    } else {
        lines.push('dead ends: not proven (errors during the search)');
    }
    for (const dead of report.deadEnds) lines.push(`dead end after: ${dead.path.join(' ') || '(start)'}`);
    for (const err of report.errors) lines.push(`error: ${err}`);
    const w = report.walks;
    lines.push(`walks: ${w.count} runs, ${w.avgTurns.toFixed(1)} turns, ${Math.round(w.avgWords)} words, `
        + `${w.avgMinutes.toFixed(1)} minutes on average`);
    const parts = Object.entries(w.endings).map(([id, n]) => `${id} ${n}`);
    if (w.stuck > 0) parts.push(`STUCK ${w.stuck}`);
    if (w.unfinished > 0) parts.push(`UNFINISHED ${w.unfinished}`);
    lines.push(`walk endings: ${parts.join(', ') || 'none'}`);
    for (const p of w.problems) lines.push(`walk ${p.seed} ${p.kind}; last commands: ${p.tail.join(' ') || '(none)'}`);
    return lines;
}

function printReport(storyId, report) {
    for (const line of reportLines(storyId, report)) console.log(line);
}

function main() {
    let args;
    let report;
    try {
        args = parseArgs(process.argv.slice(2));
        report = simulateStory(args.story, Object.assign({ root: args.root }, args.options));
    } catch (err) {
        console.error(message(err));
        process.exitCode = 1;
        return;
    }
    printReport(args.story, report);
    // A truncated search alone is not a failure; an ending nobody found, a dead end, a walk in trouble or an
    // error is.
    const bad = report.unreachableEndings.length > 0 || report.deadEnds.length > 0 || report.errors.length > 0
        || report.walks.stuck > 0 || report.walks.unfinished > 0;
    process.exitCode = bad ? 1 : 0;
}

if (isEntry(import.meta.url)) main();
