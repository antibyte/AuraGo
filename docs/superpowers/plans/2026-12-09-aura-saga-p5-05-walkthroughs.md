### Task 5: Simulator routes and the walkthrough suite

The story is too big for the state search (21 places, two hidden clocks), so the proof that every ending can be reached is a set of scripted walkthroughs (contract D14, section 4). `scripts/test-aura-saga-fantasy.mjs` runs them through the engine API, and the simulator replays `routes.json` as the same proof from the tool side.

In the history of the scratch worktree this work was committed before the pack existed; here it comes after Task 4, because the suite reads the pack.

**Files:**
- Test: `scripts/test-aura-saga-sim.mjs`
- Modify: `scripts/aura-saga-sim.mjs`
- Create: `assets/aura-saga/stories/fantasy/routes.json`
- Test: `scripts/test-aura-saga-fantasy.mjs`
- Modify: `package.json`
- Modify: `assets/aura-saga/AGENTS.md`

- [ ] **Step 1: Write the failing check of the simulator**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The simulator replays story routes (`routes.json`) as proof of endings: strict window answers, a refusal for unknown keys in a `windows` entry, and a count of the endings the routes reach. The suite builds small packs of its own.

```diff
diff --git a/scripts/test-aura-saga-sim.mjs b/scripts/test-aura-saga-sim.mjs
--- a/scripts/test-aura-saga-sim.mjs
+++ b/scripts/test-aura-saga-sim.mjs
@@ -2,7 +2,11 @@
 // (evidence), and broken copies are caught.
 import assert from 'node:assert/strict';
 import { check, summary, readPackFiles, readTable, ROOT_DIR } from './aura-saga-test-kit.mjs';
-import { reportLines, simulateFiles, simulateStory } from './aura-saga-sim.mjs';
+import fs from 'node:fs';
+import os from 'node:os';
+import path from 'node:path';
+import { spawnSync } from 'node:child_process';
+import { checkRoutes, readRoutes, reportLines, simulateFiles, simulateStory } from './aura-saga-sim.mjs';
 
 const FILES = readPackFiles('ui/3d/aura-saga/v1/probe');
 const TABLE = readTable('ui/3d/aura-saga/v1/probe/text/de.json');
@@ -123,4 +127,79 @@ await check('a search that finished with errors claims no proof', () => {
     assert.ok(!text.includes('UNREACHABLE') && !text.includes('search complete'), text);
 });
 
+// ---- scripted routes ----
+const FERRY = ['go:n', 'use:buch', 'choose:schonend', 'take:lampe', 'slot:tasche+lampe', 'go:s', 'talk:faehrmann', 'topic:fahrt'];
+const routesOf = (routes) => ({ version: 1, story: 'probe', routes });
+const SMALL = { maxStates: 3, walks: 0 };
+
+await check('a route that reaches its ending counts as found by a route', () => {
+    const data = routesOf({ faehre: { ending: 'ueberfahrt', commands: FERRY, windows: [{ window: 'begegnung', option: 'ja' }] } });
+    const report = simulateFiles(clone(FILES), TABLE, Object.assign({ routes: data }, SMALL));
+    assert.deepEqual(report.errors, []);
+    assert.deepEqual(report.routes.faehre, { ok: true, ending: 'ueberfahrt', commands: FERRY.length, step: null, error: null });
+    assert.equal(report.endings.ueberfahrt.reachable, true);
+    assert.equal(report.endings.ueberfahrt.by, 'route');
+    assert.equal(report.endings.ueberfahrt.route, 'faehre');
+    assert.deepEqual(report.endings.ueberfahrt.shortest, FERRY);
+    assert.equal(report.endings.bleiben.reachable, false, 'only what a route or a walk reached counts');
+    const text = reportLines('probe', report).join('\n');
+    assert.ok(text.includes('found by route faehre') && text.includes('route faehre: ueberfahrt in 8 commands'), text);
+    // the default policy answers an unlisted window with the first option
+    const loose = simulateFiles(clone(FILES), TABLE, Object.assign({ routes: routesOf({ faehre: { ending: 'ueberfahrt', commands: FERRY } }) }, SMALL));
+    assert.deepEqual(loose.errors, []);
+});
+
+await check('a broken route fails with its name and step', () => {
+    const run = (route) => simulateFiles(clone(FILES), TABLE, Object.assign({ routes: routesOf({ kaputt: route }) }, SMALL));
+    const missing = run({ ending: 'ueberfahrt', commands: ['go:n', 'go:zzz'] });
+    assert.equal(missing.routes.kaputt.ok, false);
+    assert.equal(missing.routes.kaputt.step, 2);
+    assert.ok(missing.errors.some((e) => e.startsWith('route kaputt step 2 (go:zzz): ')), JSON.stringify(missing.errors));
+    assert.ok(reportLines('probe', missing).some((l) => l.startsWith('route kaputt: FAILED')));
+    const wrong = run({ ending: 'bleiben', commands: FERRY, windows: [{ window: 'begegnung', option: 'ja' }] });
+    assert.ok(wrong.errors.some((e) => e === 'route kaputt step 8 (topic:fahrt): the route ends with ueberfahrt, expected bleiben'), JSON.stringify(wrong.errors));
+    assert.equal(wrong.endings.ueberfahrt.by === 'route', false, 'a failed route proves nothing');
+    const strict = run({ ending: 'ueberfahrt', commands: FERRY, windows: [] });
+    assert.ok(strict.errors.some((e) => e.includes('route kaputt step 6 (go:s): unexpected window begegnung')), JSON.stringify(strict.errors));
+    const unused = run({ ending: 'ueberfahrt', commands: FERRY, windows: [{ window: 'begegnung', option: 'ja' }, { window: 'traum' }] });
+    assert.ok(unused.errors.some((e) => e.includes('the window answer for traum never came up')), JSON.stringify(unused.errors));
+    const nonsense = run({ ending: 'ueberfahrt', commands: FERRY, windows: [{ window: 'begegnung', option: 'nie' }] });
+    assert.ok(nonsense.errors.some((e) => e.includes('has no option nie')), JSON.stringify(nonsense.errors));
+    const early = run({ ending: 'ueberfahrt', commands: [...FERRY, 'go:n'], windows: [{ window: 'begegnung', option: 'ja' }] });
+    assert.ok(early.errors.some((e) => e.includes('step 9 (go:n): the story already ended with ueberfahrt')), JSON.stringify(early.errors));
+    assert.ok(checkRoutes({ version: 1, story: 'probe', routes: { x: { ending: 'nirgends', commands: [] } } }, 'probe', ['ueberfahrt']).length >= 2);
+    const answers = (windows) => checkRoutes({ version: 1, story: 'probe', routes: { x: { ending: 'ueberfahrt', commands: ['go:s'], windows } } }, 'probe', ['ueberfahrt']);
+    assert.deepEqual(answers([{ window: 'begegnung', option: 'ja' }, { window: 'traum' }]), []);
+    assert.ok(answers([{ window: 'begegnung', opton: 'ja' }]).some((e) => e.includes('windows must be')), 'a misspelt key is reported');
+    assert.ok(answers([{ window: 'Bad Id!', option: 'ja' }]).some((e) => e.includes('windows must be')), 'a bad window id is reported');
+});
+
+await check('the command line exits 1 for a broken route and 0 for a good one', () => {
+    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saga-routes-'));
+    try {
+        const run = (data) => {
+            const file = path.join(dir, 'routes.json');
+            fs.writeFileSync(file, JSON.stringify(data));
+            return spawnSync(process.execPath, [path.join(ROOT_DIR, 'scripts', 'aura-saga-sim.mjs'), 'probe', '--walks', '30',
+                '--max-states', '200', '--routes', file], { encoding: 'utf8' });
+        };
+        const good = run(routesOf({ faehre: { ending: 'ueberfahrt', commands: FERRY } }));
+        assert.equal(good.status, 0, good.stdout + good.stderr);
+        assert.ok(good.stdout.includes('route faehre: ueberfahrt'), good.stdout);
+        const bad = run(routesOf({ kaputt: { ending: 'nacht', commands: FERRY } }));
+        assert.equal(bad.status, 1, bad.stdout);
+        assert.ok(bad.stdout.includes('error: route kaputt step 8'), bad.stdout);
+    } finally {
+        fs.rmSync(dir, { recursive: true, force: true });
+    }
+});
+
+await check('without a routes file nothing changes', () => {
+    assert.equal(readRoutes('probe'), null);
+    const report = simulateStory('probe', { root: ROOT_DIR, maxStates: 5, walks: 0 });
+    assert.deepEqual(report.routes, {});
+    assert.ok(!reportLines('probe', report).some((l) => l.startsWith('route ')));
+    assert.deepEqual(probe.routes, {});
+});
+
 summary();
```

- [ ] **Step 2: Run it and see it fail**

The simulator does not know routes yet.

Run: `node scripts/test-aura-saga-sim.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `SyntaxError: The requested module './aura-saga-sim.mjs' does not provide an export named 'checkRoutes'`

- [ ] **Step 3: Routes in the simulator**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

`aura-saga-sim.mjs` reads `assets/aura-saga/stories/<story>/routes.json` (or the path of `--routes`) and replays each route through the engine API; a route that does not end in its declared ending fails the run (exit 1), and a route with a `windows` list is strict about the windows it meets and refuses an unknown key in an entry. The random walks and the state search stay as they were.

```diff
diff --git a/scripts/aura-saga-sim.mjs b/scripts/aura-saga-sim.mjs
--- a/scripts/aura-saga-sim.mjs
+++ b/scripts/aura-saga-sim.mjs
@@ -8,8 +8,21 @@
 //   against dead ends: none may get stuck (no command left) or run out of turns (`--max-turns`).
 // Each ending of a full-size story therefore also needs a scripted walkthrough in that story's own test.
 //
+// Scripted routes are the proof for such a story. If assets/aura-saga/stories/<story>/routes.json exists (or
+// --routes <file> is given), every route in it is replayed on a fresh start before the walks:
+//   { "version": 1, "story": "<id>", "routes": { "<name>": { "ending": "<ending id>", "commands": ["go:n", ...],
+//     "windows": [ { "window": "<window id>", "option": "<option id>" }, ... ] } } }
+// Window policy: a window event is answered with the fallback that SG.director.pickFallback chooses. Without a
+// `windows` list, the first option of that fallback is taken (no option if it has none). With a `windows` list the
+// route is strict: the n-th window shown must be the n-th entry, and its option (default: the first one) must exist
+// in the fallback shown; a window nobody listed, an entry that never came up, a missing option, a command that is
+// not enabled, a command refused by the engine and an ending other than `ending` (or reached too early) are errors
+// (exit 1) that name the route and the step. An ending that a route reached counts as found ("found by a route").
+// The walks still run: they are the evidence against dead ends.
+//
 // Usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] [--max-turns <n>]
-//        [--root <dir>]
+//        [--root <dir>] [--routes <file>]
+import fs from 'node:fs';
 import path from 'node:path';
 import { loadCore, ROOT_DIR } from './aura-saga-test-kit.mjs';
 import { ID_RE, isEntry, optionValue, readStoryFiles, readStoryTable } from './aura-saga-lint.mjs';
@@ -57,7 +70,7 @@ function emptyWalks() {
 function emptyReport() {
     return {
         states: 0, truncated: false, complete: false, endings: {}, unreachableEndings: [], deadEnds: [], errors: [],
-        walks: emptyWalks(),
+        routes: {}, walks: emptyWalks(),
     };
 }
 
@@ -387,6 +400,157 @@ function runWalks(SG, pack, table, opts, endingIds, errors) {
     return { walks, paths };
 }
 
+// ---- scripted routes ---------------------------------------------------------------------------
+
+const ROUTE_KEYS = ['ending', 'commands', 'windows'];
+
+export function routesPath(storyId, root = ROOT_DIR) {
+    return path.join(root, 'assets', 'aura-saga', 'stories', storyId, 'routes.json');
+}
+
+// The parsed routes file of a story, or null when it has none. `file` overrides the default place.
+export function readRoutes(storyId, root = ROOT_DIR, file = null) {
+    const target = file || routesPath(storyId, root);
+    if (!fs.existsSync(target)) {
+        if (file) throw new Error(`routes file ${file} is missing`);
+        return null;
+    }
+    try {
+        return JSON.parse(fs.readFileSync(target, 'utf8').replace(/^\uFEFF/, ''));
+    } catch (err) {
+        throw new Error(`routes file ${target}:${message(err)}`);
+    }
+}
+
+// Problems of the routes file itself (shape, ending ids), as messages. An empty list means it can be replayed.
+export function checkRoutes(data, storyId, endingIds) {
+    const out = [];
+    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['routes: the file must be an object'];
+    if (data.version !== 1) out.push('routes: version must be 1');
+    if (data.story !== storyId) out.push(`routes: story must be "${storyId}"`);
+    const routes = data.routes;
+    if (!routes || typeof routes !== 'object' || Array.isArray(routes)) return out.concat('routes: "routes" must be an object');
+    for (const name of Object.keys(routes)) {
+        const r = routes[name];
+        const at = `route ${name}:`;
+        if (!ID_RE.test(name)) out.push(`${at} the name must be an id`);
+        if (!r || typeof r !== 'object' || Array.isArray(r)) {
+            out.push(`${at} must be an object`);
+            continue;
+        }
+        for (const key of Object.keys(r)) if (!ROUTE_KEYS.includes(key)) out.push(`${at} unknown key ${key}`);
+        if (!endingIds.includes(r.ending)) out.push(`${at} ending ${JSON.stringify(r.ending)} is not an ending of the story`);
+        if (!Array.isArray(r.commands) || r.commands.length === 0
+            || !r.commands.every((c) => typeof c === 'string' && c !== '')) {
+            out.push(`${at} commands must be a non-empty list of command ids`);
+        }
+        if (r.windows !== undefined) {
+            const ok = Array.isArray(r.windows) && r.windows.every((w) => w && typeof w === 'object' && !Array.isArray(w)
+                && typeof w.window === 'string' && ID_RE.test(w.window)
+                && (w.option === undefined || typeof w.option === 'string')
+                && Object.keys(w).every((k) => k === 'window' || k === 'option'));
+            if (!ok) out.push(`${at} windows must be a list of { window, option } answers (a window id, an optional option, no other keys)`);
+        }
+    }
+    return out;
+}
+
+// Replays one route on a fresh start. Never throws on a broken route: `error` says what went wrong at which `step`
+// (0 = the start, n = the n-th command). `steps` holds { id, events, state } for every command that ran (events
+// include those of the windows it opened); `start` is { events, state } after the start. A route with an error
+// returns what it had until then.
+export function replayRoute(SG, pack, route, options = {}) {
+    const seed = String(options.seed === undefined ? SIM_DEFAULTS.seed : options.seed);
+    const strict = Array.isArray(route.windows);
+    const answers = strict ? route.windows.slice() : [];
+    let answered = 0;
+    const result = { ok: false, error: null, step: 0, command: null, ending: null, state: null, start: null, steps: [] };
+    const fail = (step, command, msg) => {
+        result.error = `step ${step}${command ? ` (${command})` : ''}: ${msg}`;
+        result.step = step;
+        result.command = command;
+        return result;
+    };
+    // Answers the window events of one step; returns the state and the events, or a message string on a problem.
+    const settle = (state, events) => {
+        let current = state;
+        let all = Array.from(events, plain);
+        let evs = all;
+        for (let n = 0; ; n += 1) {
+            const win = findWindow(evs);
+            if (!win) return { state: current, events: all };
+            if (n >= WINDOW_CHAIN) return `window loop at window ${win.id}`;
+            const fallback = SG.director.pickFallback(pack, current, win.id);
+            if (!fallback) return `window ${win.id} has no fallback to show`;
+            const options = Array.from(fallback.options || []);
+            let wanted = null;
+            if (strict) {
+                const entry = answers[answered];
+                if (!entry) return `unexpected window ${win.id} (the route lists no answer for it)`;
+                if (entry.window !== win.id) return `unexpected window ${win.id} (the route expects ${entry.window})`;
+                answered += 1;
+                wanted = entry.option === undefined ? null : entry.option;
+            }
+            let option = null;
+            if (wanted !== null) {
+                option = options.find((o) => o.id === wanted) || null;
+                if (!option) return `window ${win.id}: fallback ${fallback.id} has no option ${wanted}`;
+            } else if (options.length) option = options[0];
+            const out = SG.engine.applyOption(pack, current, win.id, {
+                bundle: option && option.bundle != null ? option.bundle : null,
+                fallback: fallback.id,
+                fact: null,
+            });
+            current = out.state;
+            evs = Array.from(out.events, plain);
+            all = all.concat(evs);
+            if (evs.some((e) => e && e.t === 'refuse')) return `window ${win.id}: the option was refused`;
+        }
+    };
+    try {
+        const started = SG.engine.start(pack, seed);
+        const first = settle(started.state, started.events);
+        if (typeof first === 'string') return fail(0, null, first);
+        let state = first.state;
+        result.start = { events: first.events, state };
+        for (let i = 0; i < route.commands.length; i += 1) {
+            const id = route.commands[i];
+            const step = i + 1;
+            if (endingOf(state)) return fail(step, id, `the story already ended with ${endingOf(state)}`);
+            const cmd = Array.from(SG.commands.list(pack, state)).find((c) => c.id === id);
+            if (!cmd) return fail(step, id, 'the command is not available here');
+            if (!cmd.enabled) return fail(step, id, `the command is not enabled${cmd.why ? ` (${cmd.why})` : ''}`);
+            const res = SG.engine.apply(pack, state, id);
+            const refused = Array.from(res.events).find((e) => e && e.t === 'refuse');
+            if (refused) return fail(step, id, `refused: ${JSON.stringify(refused)}`);
+            const next = settle(res.state, res.events);
+            if (typeof next === 'string') return fail(step, id, next);
+            state = next.state;
+            result.steps.push({ id, events: next.events, state });
+        }
+        result.state = state;
+        result.ending = endingOf(state);
+        if (result.ending !== route.ending) {
+            return fail(route.commands.length, route.commands[route.commands.length - 1],
+                `the route ends with ${result.ending === null ? 'no ending' : result.ending}, expected ${route.ending}`);
+        }
+        if (strict && answered < answers.length) {
+            return fail(route.commands.length, null, `the window answer for ${answers[answered].window} never came up`);
+        }
+        result.ok = true;
+        return result;
+    } catch (err) {
+        return fail(result.steps.length + 1, route.commands[result.steps.length] || null, `the engine threw: ${message(err)}`);
+    }
+}
+
+// Replays every route of `data`: { <name>: result } (see replayRoute).
+export function replayRoutes(SG, pack, data, options = {}) {
+    const out = {};
+    for (const name of Object.keys(data.routes)) out[name] = replayRoute(SG, pack, data.routes[name], options);
+    return out;
+}
+
 export function simulateFiles(files, table, options = {}) {
     const opts = settings(options);
     const SG = core();
@@ -405,6 +569,8 @@ export function simulateFiles(files, table, options = {}) {
         return report;
     }
     const endingIds = Array.from(pack.story.endings || [], String);
+    const routeData = options.routes || null;
+    const routeErrors = routeData ? checkRoutes(routeData, String(pack.id), endingIds) : [];
     let graph;
     try {
         graph = search(SG, pack, opts, errors);
@@ -416,6 +582,23 @@ export function simulateFiles(files, table, options = {}) {
     report.truncated = graph.truncated;
     report.complete = !graph.truncated && errors.list().length === 0;
     if (report.complete) report.deadEnds = findDeadEnds(graph);
+    // Routes first: a route that works is the proof of its ending; one that does not is an error.
+    const routed = {};
+    if (routeData && routeErrors.length === 0) {
+        const results = replayRoutes(SG, pack, routeData, { seed: opts.seed });
+        for (const name of Object.keys(results)) {
+            const r = results[name];
+            const commands = routeData.routes[name].commands;
+            report.routes[name] = {
+                ok: r.ok, ending: routeData.routes[name].ending, commands: commands.length,
+                step: r.ok ? null : r.step, error: r.error,
+            };
+            if (r.ok) {
+                const best = routed[r.ending];
+                if (!best || commands.length < best.shortest.length) routed[r.ending] = { route: name, shortest: commands.slice() };
+            }
+        }
+    }
     const walked = runWalks(SG, pack, table && typeof table === 'object' ? table : {}, opts, endingIds, errors);
     report.walks = walked.walks;
     // `shortest` is the shortest path when the search found the ending, and the path of one walk otherwise.
@@ -423,6 +606,8 @@ export function simulateFiles(files, table, options = {}) {
         const idx = graph.ending.indexOf(id);
         if (idx >= 0) {
             report.endings[id] = { reachable: true, by: 'search', shortest: pathTo(graph, idx) };
+        } else if (routed[id]) {
+            report.endings[id] = { reachable: true, by: 'route', route: routed[id].route, shortest: routed[id].shortest };
         } else if (walked.paths[id]) {
             report.endings[id] = { reachable: true, by: 'walk', shortest: walked.paths[id] };
         } else {
@@ -430,7 +615,10 @@ export function simulateFiles(files, table, options = {}) {
             report.unreachableEndings.push(id);
         }
     }
-    report.errors = errors.list();
+    report.errors = errors.list().concat(routeErrors);
+    for (const name of Object.keys(report.routes)) {
+        if (!report.routes[name].ok) report.errors.push(`route ${name} ${report.routes[name].error}`);
+    }
     return report;
 }
 
@@ -439,7 +627,8 @@ export function simulateStory(storyId, options = {}) {
     const root = options.root || ROOT_DIR;
     const files = readStoryFiles(storyId, root);
     const locale = files.story && typeof files.story.sourceLocale === 'string' ? files.story.sourceLocale : 'de';
-    return simulateFiles(files, readStoryTable(storyId, locale, root), options);
+    const routes = options.routes || readRoutes(storyId, root, options.routesFile || null);
+    return simulateFiles(files, readStoryTable(storyId, locale, root), Object.assign({}, options, { routes }));
 }
 
 function parseArgs(argv) {
@@ -466,12 +655,15 @@ function parseArgs(argv) {
         } else if (arg === '--root') {
             args.root = path.resolve(optionValue(argv, i, arg));
             i += 1;
+        } else if (arg === '--routes') {
+            args.options.routesFile = path.resolve(optionValue(argv, i, arg));
+            i += 1;
         } else if (!arg.startsWith('--') && args.story === null) args.story = arg;
         else throw new Error(`unknown argument ${arg}`);
     }
     if (!args.story) {
         throw new Error('usage: node scripts/aura-saga-sim.mjs <story> [--seed <text>] [--max-states <n>] [--walks <n>] '
-            + '[--max-turns <n>] [--root <dir>]');
+            + '[--max-turns <n>] [--root <dir>] [--routes <file>]');
     }
     return args;
 }
@@ -485,13 +677,19 @@ export function reportLines(storyId, report) {
         lines.push(`sim ${storyId}: ${report.states} states, search finished with errors: endings and dead ends are not proven`);
     }
     for (const [id, info] of Object.entries(report.endings)) {
-        if (info.reachable) {
+        if (info.reachable && info.by === 'route') {
+            lines.push(`ending ${id}: reachable in ${info.shortest.length} commands (found by route ${info.route})`);
+        } else if (info.reachable) {
             const how = info.by === 'search' ? 'shortest path' : 'found by a walk';
             lines.push(`ending ${id}: reachable in ${info.shortest.length} commands (${how}): ${info.shortest.join(' ')}`);
         } else {
             lines.push(`ending ${id}: ${report.complete ? 'UNREACHABLE' : 'NOT FOUND'}`);
         }
     }
+    for (const [name, r] of Object.entries(report.routes || {})) {
+        lines.push(r.ok ? `route ${name}: ${r.ending} in ${r.commands} commands`
+            : `route ${name}: FAILED expecting ${r.ending}: ${r.error}`);
+    }
     if (report.complete) {
         const more = report.deadEnds.length >= DEAD_END_LIMIT ? ` (first ${DEAD_END_LIMIT})` : '';
         lines.push(`dead ends: ${report.deadEnds.length}${more}`);
```

- [ ] **Step 4: Write the routes and the walkthrough suite**

Every ending, every branch option and the special cases of the treatment get a walkthrough in `test-aura-saga-fantasy.mjs`; the idle walk asserts `wilde_flut` by the storm clock or the hour clock, and a breadth-first search proves that no flooded place is a trap (with and without the boat). `routes.json` holds the routes the simulator replays. A route may list the windows it meets (`windows`) to make its answers strict; most routes do not, so they take the first option of each fallback (a known gap).

File: `assets/aura-saga/stories/fantasy/routes.json`

```json
{
  "version": 1,
  "story": "fantasy",
  "routes": {
    "geteiltes_jahr": {
      "ending": "geteiltes_jahr",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "talk:tam",
        "topic:gestaendnis",
        "leave",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:s",
        "go:in",
        "talk:brannoch",
        "topic:kahn",
        "leave",
        "go:out",
        "go:n",
        "go:n",
        "go:n",
        "singen",
        "go:s",
        "go:e",
        "go:e",
        "go:down",
        "go:s",
        "look:salzglas",
        "go:n",
        "go:up",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "talk:lir",
        "topic:mitkommen",
        "look:scheiben",
        "go:down",
        "choose:lauschen",
        "go:up",
        "go:up",
        "go:up",
        "go:w",
        "go:w",
        "go:down",
        "use:schuetz",
        "choose:tor"
      ]
    },
    "alter_pakt": {
      "ending": "alter_pakt",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "go:up",
        "choose:hochweide",
        "go:down",
        "go:s",
        "go:w",
        "talk:sela",
        "topic:lir",
        "topic:siel",
        "leave",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:e",
        "talk:odalys",
        "topic:rat",
        "choose:sela",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:pakt"
      ]
    },
    "ewiger_deich": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:n",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ],
      "windows": [
        {
          "window": "packen",
          "option": "gehen"
        },
        {
          "window": "lir_zeichen",
          "option": "zusehen"
        }
      ]
    },
    "pfandkind": {
      "ending": "pfandkind",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "use:herd_tam",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "go:s",
        "go:in",
        "talk:brannoch",
        "topic:kahn",
        "topic:naar",
        "leave",
        "go:out",
        "go:n",
        "go:n",
        "go:e",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:brannoch",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:pfand"
      ]
    },
    "rat_offen_halten": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "talk:tam",
        "topic:gestaendnis",
        "leave",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:n",
        "go:e",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ]
    },
    "halb_oeffnen": {
      "ending": "alter_pakt",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:rat",
        "go:n",
        "look:grab",
        "go:s",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:n",
        "go:e",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:oeffnen"
      ]
    },
    "halb_halten": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "talk:tam",
        "topic:gestaendnis",
        "leave",
        "go:n",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:n",
        "go:e",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ]
    },
    "halb_pfand": {
      "ending": "pfandkind",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "use:herd_tam",
        "talk:tam",
        "topic:gestaendnis",
        "leave",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:pfand"
      ]
    },
    "halb_tor": {
      "ending": "geteiltes_jahr",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:rat",
        "go:n",
        "look:grab",
        "go:s",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:s",
        "go:in",
        "talk:brannoch",
        "topic:kahn",
        "leave",
        "go:out",
        "go:n",
        "go:n",
        "go:n",
        "singen",
        "go:s",
        "go:e",
        "go:e",
        "go:down",
        "go:s",
        "look:salzglas",
        "go:n",
        "go:up",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "talk:lir",
        "topic:mitkommen",
        "look:scheiben",
        "go:down",
        "choose:lauschen",
        "go:up",
        "go:up",
        "go:up",
        "go:w",
        "go:w",
        "go:down",
        "talk:odalys",
        "topic:beweise",
        "leave",
        "use:schuetz",
        "choose:tor"
      ]
    },
    "zu_oeffnen": {
      "ending": "alter_pakt",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "go:n",
        "go:w",
        "go:w",
        "go:s",
        "go:s",
        "go:in",
        "talk:brannoch",
        "topic:kahn",
        "topic:naar",
        "leave",
        "go:out",
        "go:n",
        "go:n",
        "go:e",
        "go:e",
        "go:down",
        "go:s",
        "look:salzglas",
        "go:n",
        "go:up",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:schrein",
        "go:up",
        "go:up",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:oeffnen"
      ]
    },
    "zu_pfand": {
      "ending": "pfandkind",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "use:herd_tam",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "talk:sela",
        "topic:lir",
        "topic:siel",
        "leave",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:pfand"
      ]
    },
    "zu_tor": {
      "ending": "geteiltes_jahr",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "talk:tam",
        "topic:gestaendnis",
        "leave",
        "go:n",
        "go:e",
        "look:tafel",
        "go:w",
        "go:w",
        "go:w",
        "go:s",
        "look:buecher",
        "go:up",
        "look:becken_mauer",
        "go:down",
        "go:s",
        "go:in",
        "talk:brannoch",
        "topic:kahn",
        "leave",
        "go:out",
        "go:n",
        "go:n",
        "go:n",
        "singen",
        "go:s",
        "go:e",
        "go:e",
        "go:down",
        "go:s",
        "look:salzglas",
        "go:n",
        "go:up",
        "talk:odalys",
        "topic:rat",
        "choose:schrein",
        "look:scheiben",
        "go:down",
        "choose:lauschen",
        "go:up",
        "go:up",
        "go:up",
        "go:w",
        "go:w",
        "go:down",
        "talk:odalys",
        "topic:beweise",
        "leave",
        "warten",
        "warten",
        "use:schuetz",
        "choose:tor"
      ]
    },
    "wilde_flut": {
      "ending": "wilde_flut",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "go:up",
        "choose:rat",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten"
      ]
    },
    "fund_tuer": {
      "ending": "alter_pakt",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "choose:rat",
        "go:w",
        "talk:sela",
        "topic:lir",
        "topic:siel",
        "leave",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:e",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:oeffnen"
      ]
    },
    "wohin_wasser": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "use:herd",
        "singen",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "choose:hochweide",
        "go:down",
        "go:s",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ]
    },
    "warnt_glocke": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:n",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:e",
        "use:glocke",
        "go:w",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ]
    },
    "zu_spaet": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:n",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:e",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:glocke",
        "go:w",
        "go:w",
        "go:w",
        "go:down",
        "choose:halten"
      ]
    },
    "warnt_gwyll": {
      "ending": "ewiger_deich",
      "commands": [
        "go:n",
        "go:down",
        "go:n",
        "talk:wenna",
        "topic:gabe",
        "leave",
        "go:s",
        "go:w",
        "use:lampen>haken",
        "go:down",
        "use:schwellenstein>gabe",
        "talk:lir",
        "topic:lampe",
        "topic:zeichnung",
        "topic:zeichen",
        "leave",
        "look:schwellenstein",
        "go:up",
        "choose:verstecken",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "warten",
        "go:n",
        "talk:odalys",
        "topic:rat",
        "choose:streiten",
        "go:n",
        "go:up",
        "talk:gwyll",
        "topic:warnen",
        "leave",
        "go:down",
        "go:s",
        "go:w",
        "go:w",
        "go:down",
        "warten",
        "warten",
        "warten",
        "warten",
        "use:schuetz",
        "choose:halten"
      ],
      "windows": [
        {
          "window": "packen",
          "option": "gehen"
        },
        {
          "window": "lir_zeichen",
          "option": "zusehen"
        },
        {
          "window": "treck",
          "option": "weitergehen"
        },
        {
          "window": "treck",
          "option": "weitergehen"
        }
      ]
    }
  }
}
```

File: `scripts/test-aura-saga-fantasy.mjs`

```js
// AuraSaga walkthrough suite for the story "fantasy" (Das siebte Jahr): every route of
// assets/aura-saga/stories/fantasy/routes.json runs through the engine and must reach its ending for the reasons that make
// it that route (flags, records, the order of the beat chain), plus the special cases of treatment 13: the idle walk, the
// early ebbe, the closed siel, the fallback find, the water in the house, the warnings and the no-trap check.
import assert from 'node:assert/strict';
import { loadCore, check, summary, readPackFiles, readTable } from './aura-saga-test-kit.mjs';
import { readRoutes, replayRoute } from './aura-saga-sim.mjs';

const SG = loadCore(['core', 'pack', 'rules', 'text', 'world', 'state', 'dialogue', 'commands', 'engine', 'triggers',
    'director']);
const DIR = 'ui/3d/aura-saga/v1/fantasy';
const table = readTable(DIR + '/text/de.json');
const tables = [table];
const pack = SG.pack.build(readPackFiles(DIR));
const routes = readRoutes('fantasy').routes;
const WORDS = Array.from(pack.story.sets.flutworte);
const flag = (st, id) => Boolean(st.flags[id]);
const play = (commands, windows) => {
    const route = { ending: null, commands };
    if (windows) route.windows = windows;
    const r = replayRoute(SG, pack, route, { seed: 'fantasy-play' });
    // a partial run has no fixed ending: only an ending mismatch is tolerated here
    assert.ok(r.error === null || /the route ends with/.test(r.error), String(r.error));
    return r;
};
const finalState = (r) => (r.steps.length ? r.steps[r.steps.length - 1].state : r.start.state);
const allEvents = (r) => [{ events: r.start.events, state: r.start.state }].concat(r.steps)
    .flatMap((s) => s.events.map((e) => ({ e, state: s.state, id: s.id })));

// The beats in the order they first showed text.
function beatOrder(r) {
    const out = [];
    for (const { e } of allEvents(r)) {
        const m = e.t === 'text' && /^saga[.]fantasy[.]beat[.]([a-z0-9_]+)[.]\d+$/.exec(e.key);
        if (m && !out.includes(m[1])) out.push(m[1]);
    }
    return out;
}
const RANK = { prolog: 0, fund: 1, fund_tuer: 1, wohin_lampe: 2, wohin_wasser: 2, beschluss: 3, ebbe: 4, rat_offen: 5,
    rat_aufschub: 5, rat_zu: 5, sturm: 6, sturm_unten: 6, ruf: 7, siel_offen: 8, siel_zu: 8, siel_halb: 8,
    trek_gerettet: 9, trek_verloren: 9 };

// What makes each route that route. `beats` are the beats that must have played, `notBeats` those that must not.
// `warned` is true for trek_gerettet and false for trek_verloren.
const EXPECT = {
    geteiltes_jahr: { lir: 'verstecken', deich: 'streiten', beats: ['fund', 'wohin_lampe', 'rat_offen', 'sturm', 'siel_offen', 'sprecherin_2'],
        flags: ['gestaendnis', 'beweis_frueh', 'buecher_verstanden', 'pfandrecht', 'boot', 'odalys_ueberzeugt', 'deich_offen', 'sprecherin',
            'wahl_geteiltes_jahr'], notFlags: ['sabotiert', 'lir_mit'], warned: true, choice: 'tor', words: 7 },
    alter_pakt: { lir: 'hochweide', deich: 'sela', beats: ['wohin_lampe', 'sturm', 'siel_offen'], notBeats: ['rat_offen', 'rat_zu', 'rat_aufschub'],
        flags: ['trek_bereit', 'sela_weiss', 'sabotiert', 'sela_verrat', 'deich_offen', 'wahl_alter_pakt'], warned: true, choice: 'pakt',
        journal: ['epi_sela_verrat'] },
    ewiger_deich: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'sturm', 'siel_zu'], flags: ['deich_zu', 'wahl_ewiger_deich'],
        notFlags: ['gestaendnis', 'pfandrecht', 'buecher_verstanden', 'gewarnt'], warned: false, choice: 'halten' },
    pfandkind: { lir: 'verstecken', deich: 'brannoch', beats: ['sturm', 'siel_offen'], notBeats: ['rat_zu', 'rat_offen', 'rat_aufschub'],
        flags: ['boot', 'brannoch_bereit', 'brannoch_verdacht', 'sabotiert', 'deich_offen', 'pfandrecht', 'herd_warm', 'wahl_pfandkind'],
        warned: false, choice: 'pfand', naehe: 2, journal: ['epi_brannoch_verdacht'] },
    rat_offen_halten: { lir: 'verstecken', deich: 'streiten', beats: ['rat_offen', 'sturm', 'siel_offen'],
        flags: ['gestaendnis', 'buecher_verstanden', 'pfandrecht', 'deich_offen', 'odalys_ueberzeugt', 'wahl_ewiger_deich'], notFlags: ['sabotiert'],
        warned: false, choice: 'halten' },
    halb_oeffnen: { lir: 'rat', deich: 'streiten', beats: ['rat_aufschub', 'sturm', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['lir_rat', 'dorf_weiss', 'grab_datum', 'buecher_verstanden', 'beweis_frueh', 'pfandrecht', 'deich_halb', 'wahl_alter_pakt'],
        notFlags: ['odalys_ueberzeugt'], warned: true, choice: 'oeffnen', journal: ['epi_dorf_weiss'] },
    halb_halten: { lir: 'verstecken', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['gestaendnis', 'buecher_verstanden', 'deich_halb', 'wahl_ewiger_deich'], notFlags: ['pfandrecht'], warned: false, choice: 'halten' },
    halb_pfand: { lir: 'verstecken', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb'], notBeats: ['rat_offen', 'rat_zu'],
        flags: ['gestaendnis', 'pfandrecht', 'deich_halb', 'herd_warm', 'wahl_pfandkind'], notFlags: ['buecher_verstanden'], warned: false,
        choice: 'pfand', naehe: 2 },
    halb_tor: { lir: 'rat', deich: 'streiten', beats: ['rat_aufschub', 'siel_halb', 'sprecherin_2'], notBeats: ['rat_offen'],
        flags: ['lir_rat', 'deich_halb', 'odalys_ueberzeugt', 'sprecherin', 'wahl_geteiltes_jahr'], seen: ['topic:odalys.beweise'], warned: true,
        choice: 'tor', words: 7 },
    zu_oeffnen: { lir: 'verstecken', deich: 'schrein', beats: ['sturm_unten', 'siel_zu'], notBeats: ['sturm', 'rat_offen', 'rat_zu', 'rat_aufschub', 'sprecherin_1'],
        flags: ['boot', 'brannoch_bereit', 'deich_zu', 'wahl_alter_pakt'], warned: true, choice: 'oeffnen', seen: ['topic:lir.lampe'] },
    zu_pfand: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['sela_weiss', 'pfandrecht', 'deich_zu', 'herd_warm', 'wahl_pfandkind'],
        notFlags: ['buecher_verstanden', 'gestaendnis'], warned: false, choice: 'pfand', naehe: 2 },
    zu_tor: { lir: 'verstecken', deich: 'schrein', beats: ['sturm_unten', 'siel_zu', 'sprecherin_2'], notBeats: ['sturm', 'rat_offen', 'rat_zu', 'rat_aufschub'],
        flags: ['deich_zu', 'odalys_ueberzeugt', 'sprecherin', 'wahl_geteiltes_jahr'], seen: ['topic:odalys.beweise'], warned: true, choice: 'tor', words: 7 },
    wilde_flut: { lir: 'rat', deich: 'streiten', beats: ['rat_zu', 'sturm', 'ruf', 'trek_verloren'], notBeats: ['siel_offen', 'siel_zu', 'siel_halb'],
        flags: ['ende', 'wahl_wilde_flut'], warned: false, sturmzeit: 40 },
    fund_tuer: { lir: 'rat', deich: 'streiten', beats: ['fund_tuer', 'rat_zu', 'siel_zu'], notBeats: ['fund', 'wohin_lampe', 'wohin_wasser'],
        flags: ['sela_weiss', 'lir_rat', 'dorf_weiss', 'wahl_alter_pakt'], notFlags: ['fund_ausloeser', 'gabe_gelegt'], warned: false, choice: 'oeffnen' },
    wohin_wasser: { lir: 'hochweide', deich: 'streiten', beats: ['fund', 'wohin_wasser', 'rat_zu', 'siel_zu'], notBeats: ['wohin_lampe'],
        flags: ['trek_bereit', 'lir_hochweide', 'herd_warm', 'gesungen'], warned: true, choice: 'halten' },
    warnt_glocke: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['gewarnt', 'deich_zu'], notFlags: ['trek_bereit'],
        warned: true, choice: 'halten', warnedBy: 'use:glocke' },
    zu_spaet: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['deich_zu'], notFlags: ['gewarnt', 'trek_bereit'],
        warned: false, choice: 'halten', lateBell: true },
    warnt_gwyll: { lir: 'verstecken', deich: 'streiten', beats: ['rat_zu', 'siel_zu'], flags: ['gewarnt', 'deich_zu'], notFlags: ['trek_bereit'],
        seen: ['topic:gwyll.warnen'], warned: true, choice: 'halten', warnedBy: 'topic:warnen' }
};

// Replays every route under two seeds: window fallbacks are chosen by the seed, the routes must not depend on it.
const RUNS = {};
for (const name of Object.keys(routes)) {
    RUNS[name] = replayRoute(SG, pack, routes[name], { seed: 'fantasy-one' });
}

function textKeys(ev) {
    const keys = [];
    if (typeof ev.key === 'string') keys.push(ev.key);
    if (Array.isArray(ev.options)) for (const o of ev.options) if (o && typeof o.key === 'string') keys.push(o.key);
    return keys;
}

await check('fantasy: the pack builds and the routes file lists every ending and every case of the treatment', () => {
    assert.equal(pack.id, 'fantasy');
    assert.deepEqual(Array.from(pack.story.endings).sort(), ['alter_pakt', 'ewiger_deich', 'geteiltes_jahr', 'pfandkind', 'wilde_flut']);
    assert.deepEqual(Object.keys(routes).sort(), Object.keys(EXPECT).sort(), 'routes.json and the expectations list the same routes');
    for (const id of pack.story.endings) {
        assert.ok(Object.values(routes).some((r) => r.ending === id), `a route reaches ${id}`);
    }
    // every branch option of the three branches
    const lirs = new Set(Object.values(EXPECT).map((x) => x.lir));
    assert.deepEqual(Array.from(lirs).sort(), ['hochweide', 'rat', 'verstecken']);
    const ebbes = new Set(Object.values(EXPECT).map((x) => x.deich));
    assert.deepEqual(Array.from(ebbes).sort(), ['brannoch', 'schrein', 'sela', 'streiten']);
    const rat = new Set(Object.values(EXPECT).flatMap((x) => x.beats.filter((b) => b.startsWith('rat_'))));
    assert.deepEqual(Array.from(rat).sort(), ['rat_aufschub', 'rat_offen', 'rat_zu']);
    const siel = new Set(Object.values(EXPECT).filter((x) => x.choice).map((x) => x.beats.find((b) => b.startsWith('siel_')) + ':' + x.choice));
    assert.deepEqual(Array.from(siel).sort(), ['siel_halb:halten', 'siel_halb:oeffnen', 'siel_halb:pfand', 'siel_halb:tor',
        'siel_offen:halten', 'siel_offen:pakt', 'siel_offen:pfand', 'siel_offen:tor',
        'siel_zu:halten', 'siel_zu:oeffnen', 'siel_zu:pfand', 'siel_zu:tor']);
});

for (const name of Object.keys(routes)) {
    const x = EXPECT[name];
    await check(`fantasy route ${name}: ends in ${routes[name].ending} for the right reasons`, () => {
        const r = RUNS[name];
        assert.equal(r.error, null, `${name}: ${r.error}`);
        const st = r.state;
        assert.equal(st.ending, routes[name].ending);
        assert.equal(st.records.lir, x.lir, 'record lir');
        assert.equal(st.records.deich, x.deich, 'record deich');
        assert.ok(flag(st, 'ende') && flag(st, `wahl_${routes[name].ending}`));
        for (const f of x.flags || []) assert.ok(flag(st, f), `flag ${f}`);
        for (const f of x.notFlags || []) assert.ok(!flag(st, f), `flag ${f} must not be set`);
        for (const s of x.seen || []) assert.ok(st.seen[s], `seen ${s}`);
        if (x.naehe) assert.ok(st.meters.naehe >= x.naehe, 'naehe ' + st.meters.naehe);
        if (x.sturmzeit) assert.ok(st.meters.sturmzeit >= x.sturmzeit, 'sturmzeit ' + st.meters.sturmzeit);
        if (x.words) assert.deepEqual(Array.from(st.sets.flutworte).sort(), WORDS.slice().sort(), 'all seven words');
        // the beat chain of treatment 3.3
        const order = beatOrder(r);
        for (const b of x.beats) assert.ok(order.includes(b), `beat ${b} played (${order.join(' ')})`);
        for (const b of x.notBeats || []) assert.ok(!order.includes(b), `beat ${b} must not play`);
        const chain = order.filter((b) => RANK[b] !== undefined);
        for (let i = 1; i < chain.length; i += 1) {
            assert.ok(RANK[chain[i]] >= RANK[chain[i - 1]], `chain order broken: ${chain.join(' ')}`);
        }
        assert.ok(order.includes('fund') !== order.includes('fund_tuer'), 'exactly one of fund and fund_tuer');
        assert.equal(order.filter((b) => b.startsWith('sturm')).length, 1, 'one storm beat');
        assert.equal(order.filter((b) => b.startsWith('trek_')).length, 1, 'one trek beat');
        assert.equal(order.filter((b) => b.startsWith('siel_') && b !== 'siel_lichter').length, name === 'wilde_flut' ? 0 : 1);
        assert.equal(order[order.length - 1], x.warned ? 'trek_gerettet' : 'trek_verloren');
        if (name !== 'wilde_flut') {
            assert.ok(!order.includes('sprecherin_1') || order.includes('sprecherin_2'));
        }
        // the records are written before the storm and before the ending, and the ending comes last
        const evs = allEvents(r).map((o) => o.e);
        const at = (pred) => evs.findIndex(pred);
        const lirAt = at((e) => e.t === 'record' && e.entry === 'lir');
        const deichAt = at((e) => e.t === 'record' && e.entry === 'deich');
        const stormAt = at((e) => e.t === 'text' && /beat[.]sturm(_unten)?[.]1$/.test(e.key));
        const endAt = at((e) => e.t === 'ending');
        assert.ok(lirAt >= 0 && deichAt > lirAt && stormAt > deichAt && endAt > stormAt, `records ${lirAt} ${deichAt} ${stormAt} ${endAt}`);
        assert.notEqual(endAt, -1, 'the route ends');
        assert.equal(endAt, evs.length - 1, 'nothing but the ending follows');
        // the route's last command is the choice, except where the clock ends the story
        if (x.choice) assert.equal(routes[name].commands[routes[name].commands.length - 1], `choose:${x.choice}`);
        // journal lines that the epilogue rules write
        const journal = evs.filter((e) => e.t === 'journal').map((e) => e.key.replace('saga.fantasy.journal.', ''));
        for (const j of x.journal || []) assert.ok(journal.includes(j), `journal ${j} (${journal.join(' ')})`);
        // the ending page quotes the Schwellenbuch with both records
        const lines = [1, 2, 3, 4].map((n) => table[`saga.fantasy.ending.${st.ending}.${n}`]);
        assert.ok(lines.every((l) => typeof l === 'string' && l !== ''));
        const text = SG.text.plain(SG.text.segments(lines.join(' '), { pack, state: st, tables }));
        assert.ok(!/[{][a-z]+:/.test(text), 'every marker of the ending resolves: ' + text.slice(0, 120));
        assert.ok(text.includes(table[`saga.fantasy.record.lir.${x.lir}`]), 'ending quotes record lir');
        assert.ok(text.includes(table[`saga.fantasy.record.deich.${x.deich}`]), 'ending quotes record deich');
        // inside the clock (the geteiltes_jahr claim of treatment 13 holds for every route that is not the wait)
        if (name !== 'wilde_flut') assert.ok(st.meters.stunde < 135 && st.meters.sturmzeit < 40, `clock ${st.meters.stunde}/${st.meters.sturmzeit}`);
    });
}

await check('fantasy: the routes do not depend on the seed', () => {
    for (const name of Object.keys(routes)) {
        const r = replayRoute(SG, pack, routes[name], { seed: 'fantasy-two' });
        assert.equal(r.error, null, `${name}: ${r.error}`);
        assert.equal(r.state.ending, routes[name].ending);
    }
});

await check('fantasy: the shortest informed route to geteiltes_jahr lies inside the clock', () => {
    const st = RUNS.geteiltes_jahr.state;
    assert.ok(routes.geteiltes_jahr.commands.length <= 80, 'commands ' + routes.geteiltes_jahr.commands.length);
    assert.ok(st.meters.stunde <= 90 && st.meters.sturmzeit <= 25, `${st.meters.stunde}/${st.meters.sturmzeit}`);
    const order = beatOrder(RUNS.geteiltes_jahr);
    assert.deepEqual(order.filter((b) => RANK[b] !== undefined),
        ['prolog', 'fund', 'wohin_lampe', 'beschluss', 'ebbe', 'rat_offen', 'sturm', 'ruf', 'siel_offen', 'trek_gerettet']);
});

await check('fantasy: wilde_flut ends on the storm clock, with the warning decided by what the player did', () => {
    const st = RUNS.wilde_flut.state;
    assert.equal(st.meters.sturmzeit, 40);
    assert.ok(st.meters.tide === 7);
    assert.ok(!flag(st, 'gewarnt'));
});

await check('fantasy: the late bell does not warn; the early bell and Gwyll do', () => {
    const late = RUNS.zu_spaet.steps.find((s) => s.id === 'use:glocke');
    assert.equal(late.state.meters.tide, 7);
    assert.ok(!flag(late.state, 'gewarnt'));
    const early = RUNS.warnt_glocke.steps.find((s) => s.id === 'use:glocke');
    assert.ok(early.state.meters.tide <= 6 && flag(early.state, 'gewarnt'));
    const before = RUNS.warnt_glocke.steps[RUNS.warnt_glocke.steps.indexOf(early) - 1];
    assert.ok(!flag(before.state, 'gewarnt') && before.state.chapter === 2);
    const gw = RUNS.warnt_gwyll.steps.find((s) => s.id === 'topic:warnen');
    assert.ok(flag(gw.state, 'gewarnt') && gw.state.meters.nachbarn <= 1);
    // no warning exists before the storm: the flag is unset when the route first reaches the tower
    const first = RUNS.warnt_glocke.steps.find((s) => s.state.place === 'turm');
    assert.ok(!flag(first.state, 'gewarnt'));
});

await check('fantasy: neighbours (two window bundles) and the trek flag warn by themselves', () => {
    const viaNeighbours = RUNS.geteiltes_jahr.steps.find((s) => flag(s.state, 'gewarnt'));
    assert.ok(viaNeighbours.state.meters.nachbarn >= 2 && !flag(viaNeighbours.state, 'trek_bereit'));
    assert.equal(viaNeighbours.state.chapter, 2, 'the rule waits for the storm');
    const viaTrek = RUNS.alter_pakt.steps.find((s) => flag(s.state, 'gewarnt'));
    assert.ok(flag(viaTrek.state, 'trek_bereit'));
    assert.ok(viaTrek.events.some((e) => e.t === 'journal' && e.key.endsWith('.warnung_treck')), 'the trek rule wrote the warning');
    assert.equal(viaTrek.state.chapter, 2);
});

await check('fantasy: the fallback find fund_tuer fires at hour 22 and carries the same three choices', () => {
    const r = RUNS.fund_tuer;
    const step = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]fund_tuer[.]1$/.test(e.key)));
    assert.equal(step.state.meters.stunde, 22);
    const ch = step.events.find((e) => e.t === 'choices');
    assert.deepEqual(Array.from(ch.options, (o) => o.id), ['verstecken', 'rat', 'hochweide']);
    assert.equal(step.state.chapter, 0);
    assert.equal(step.state.phase, 1, 'fund_tuer advances to the night like fund');
    assert.ok(!flag(step.state, 'fund_ausloeser'));
    // the choice moves Mirren and writes the record in one step
    const pick = r.steps[r.steps.indexOf(step) + 1];
    assert.equal(pick.id, 'choose:rat');
    assert.equal(pick.state.place, 'rathalle');
    assert.equal(pick.state.records.lir, 'rat');
    // looking at the nest in time prevents it
    const nest = play([...routes.geteiltes_jahr.commands.slice(0, 8), 'go:down', 'look:tangnest']);
    assert.ok(beatOrder(nest).includes('fund') && !beatOrder(nest).includes('fund_tuer'));
});

await check('fantasy: wohin_wasser plays when the water stands over the threshold and Mirren is still at the hearth', () => {
    const r = RUNS.wohin_wasser;
    const step = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]wohin_wasser[.]1$/.test(e.key)));
    assert.equal(step.state.place, 'schwellenhaus');
    assert.equal(step.state.meters.tide, 2);
    assert.equal(step.state.meters.stunde, 28);
    assert.ok(step.state.beat && step.state.beat.id === 'wohin_wasser');
    assert.ok(!beatOrder(r).includes('wohin_lampe'));
    // and the lamp variant does not play there: leaving first gives wohin_lampe
    const left = play([...routes.geteiltes_jahr.commands.slice(0, 11), 'go:up']);
    assert.ok(beatOrder(left).includes('wohin_lampe') && !beatOrder(left).includes('wohin_wasser'));
});

await check('fantasy: the early ebbe plays right after the Beschluss and never before it', () => {
    const cmds = routes.pfandkind.commands;
    const r = RUNS.pfandkind;
    const order = beatOrder(r);
    assert.ok(order.indexOf('beschluss') < order.indexOf('ebbe'));
    const ebbe = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    assert.equal(ebbe.id, 'topic:rat');
    assert.ok(ebbe.state.meters.stunde < 70, 'earlier than the clock fallback');
    assert.equal(ebbe.state.meters.tide, 4);
    assert.equal(ebbe.state.chapter, 1);
    assert.equal(ebbe.state.phase, 1);
    // before the Beschluss Odalys offers no topic rat
    const early = play([...cmds.slice(0, cmds.indexOf('warten')), 'talk:odalys']);
    assert.ok(finalState(early).meters.stunde < 42);
    const list = SG.commands.list(pack, finalState(early));
    assert.ok(!list.some((c) => c.id === 'topic:rat' && c.enabled), 'no topic rat before the Beschluss');
});

await check('fantasy: the ebbe choices are gated by what Mirren prepared', () => {
    const cmds = routes.ewiger_deich.commands;
    const upto = cmds.indexOf('topic:rat') + 1;
    const r = play(cmds.slice(0, upto), routes.ewiger_deich.windows);
    const ids = SG.commands.list(pack, finalState(r)).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(ids), ['choose:streiten']);
    const rich = RUNS.zu_oeffnen.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    const richIds = SG.commands.list(pack, rich.state).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.ok(richIds.includes('choose:schrein') && richIds.includes('choose:brannoch') && !richIds.includes('choose:sela'), richIds.join(' '));
});

await check('fantasy: the siel before Pegel 6 decides nothing, and no choice is offered that the state forbids', () => {
    const cmds = routes.ewiger_deich.commands;
    const upto = cmds.indexOf('use:schuetz');
    const r = play([...cmds.slice(0, upto - 5), 'use:schuetz'], routes.ewiger_deich.windows);
    const st = finalState(r);
    assert.equal(st.place, 'siel');
    assert.ok(st.meters.tide <= 5);
    assert.equal(st.beat, null);
    assert.equal(st.ending, null);
    assert.ok(!beatOrder(r).some((b) => b.startsWith('siel_')));
    assert.ok(!flag(st, 'siel_gerufen'));
    const say = allEvents(r).filter((o) => o.id === 'use:schuetz').flatMap((o) => textKeys(o.e));
    assert.ok(say.some((k) => k.endsWith('.noch')), say.join(' '));
    // at the closed siel the choices that need other facts are not offered
    const closed = RUNS.ewiger_deich.steps.find((s) => s.id === 'use:schuetz').state;
    const ids = SG.commands.list(pack, closed).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(ids), ['choose:halten']);
    // sabotage takes `halten` away
    const sab = RUNS.alter_pakt.steps.find((s) => s.id === 'use:schuetz').state;
    const sabIds = SG.commands.list(pack, sab).filter((c) => c.verb === 'choose' && c.enabled).map((c) => c.id);
    assert.deepEqual(Array.from(sabIds), ['choose:pakt']);
});

await check('fantasy: the idle walk takes the first choice of every forced beat and ends in wilde_flut on the clock', () => {
    const commands = [];
    let r = play(commands);
    for (let guard = 0; guard < 260 && !finalState(r).ending; guard += 1) {
        const list = SG.commands.list(pack, finalState(r));
        const choose = list.find((c) => c.verb === 'choose' && c.enabled);
        commands.push(choose ? choose.id : 'warten');
        r = play(commands);
    }
    const st = finalState(r);
    assert.equal(st.ending, 'wilde_flut');
    assert.ok(st.meters.sturmzeit >= 40 || st.meters.stunde >= 135, `${st.meters.sturmzeit}/${st.meters.stunde}`);
    const order = beatOrder(r);
    assert.deepEqual(order.filter((b) => RANK[b] !== undefined),
        ['prolog', 'fund_tuer', 'beschluss', 'ebbe', 'rat_zu', 'sturm', 'ruf', 'trek_verloren']);
    assert.deepEqual(commands.filter((c) => c.startsWith('choose:')), ['choose:verstecken', 'choose:streiten']);
    const ebbe = r.steps.find((s) => s.events.some((e) => e.t === 'text' && /beat[.]ebbe[.]1$/.test(e.key)));
    assert.equal(ebbe.state.meters.stunde, 70, 'the ebbe falls back to hour 70');
    assert.equal(st.records.lir, 'verstecken');
    assert.equal(st.records.deich, 'streiten');
    assert.ok(commands.every((c) => c === 'warten' || c.startsWith('choose:')));
    assert.ok(commands.length < 130, 'commands ' + commands.length);
});

await check("fantasy: Sela's topic lir waits for the record, and the hearths of Tam and the council warm only for Lir's own place", () => {
    const topic = pack.dialogue.sela.topics.find((t) => t.id === 'lir');
    const cmds = routes.pfandkind.commands;
    const pending = play(cmds.slice(0, cmds.indexOf('choose:verstecken')));
    const before = finalState(pending);
    assert.ok(before.beat && before.beat.id === 'wohin_lampe' && before.records.lir === undefined);
    assert.equal(SG.rules.test(pack, before, topic.when), false, 'no topic before the choice');
    const after = play(cmds.slice(0, cmds.indexOf('choose:verstecken') + 1));
    assert.equal(SG.rules.test(pack, finalState(after), topic.when), true, 'topic after the choice');
    // Lir was hidden at Tam: the council hearth does nothing
    const rathalle = play([...cmds.slice(0, cmds.indexOf('choose:verstecken') + 1), 'go:n', 'use:herd_rathalle']);
    const rs = finalState(rathalle);
    assert.ok(!flag(rs, 'herd_warm') && rs.meters.naehe === finalState(after).meters.naehe);
    // Lir went to the council: Tam's hearth does nothing
    const rc = routes.halb_oeffnen.commands;
    const upto = rc.indexOf('choose:rat') + 1;
    const base = finalState(play(rc.slice(0, upto)));
    const tam = finalState(play([...rc.slice(0, upto), 'go:s', 'use:herd_tam']));
    assert.equal(tam.place, 'tam');
    assert.ok(!flag(tam, 'herd_warm') && tam.meters.naehe === base.meters.naehe);
    // and the right hearth warms once
    const warm = finalState(play([...rc.slice(0, upto), 'use:herd_rathalle', 'use:herd_rathalle']));
    assert.ok(flag(warm, 'herd_warm') && warm.meters.naehe === base.meters.naehe + 1);
});

// ---- the no-trap check -------------------------------------------------------------------------

function trapped(tide, boot) {
    const st = JSON.parse(JSON.stringify(SG.engine.start(pack, 'trap').state));
    st.meters.tide = tide;
    st.chapter = pack.story.chapters.findIndex((c) => c.id === (tide >= 5 ? 'sturm' : tide >= 3 ? 'deich' : 'uebergabe'));
    st.phase = 0;
    if (boot) st.flags.boot = true;
    const flood = (id) => {
        const v = SG.world.variant(pack, st, id);
        return Boolean(v) && v.id === 'flut';
    };
    const dry = (id) => !flood(id) && (boot || (id !== 'schrein' && id !== 'grund'));
    const afford = (e) => !e.cost || Object.keys(e.cost).every((m) => (st.meters[m] || 0) >= e.cost[m]);
    const out = { stuck: [], flooded: 0 };
    for (const start of Object.keys(pack.places)) {
        if (!SG.world.isOpen(pack, st, start)) continue;
        if (!boot && (start === 'schrein' || start === 'grund')) continue;
        if (flood(start)) out.flooded += 1;
        const seen = new Set([start]);
        let queue = [start];
        let ok = dry(start);
        while (queue.length && !ok) {
            const next = [];
            for (const p of queue) {
                for (const e of SG.world.exits(pack, st, p)) {
                    if (!e.open || !afford(e) || seen.has(e.to)) continue;
                    seen.add(e.to);
                    next.push(e.to);
                    if (dry(e.to)) ok = true;
                }
            }
            queue = next;
        }
        if (!ok) out.stuck.push(start);
    }
    return out;
}

await check('fantasy: no drowned place is a trap, with and without the boat, at every tide', () => {
    for (let tide = 2; tide <= 7; tide += 1) {
        for (const boot of [false, true]) {
            const res = trapped(tide, boot);
            assert.deepEqual(res.stuck, [], `tide ${tide} boot ${boot}: no dry place from ${res.stuck.join(', ')}`);
            if (tide >= 4) assert.ok(res.flooded >= 3, `tide ${tide}: the check sees drowned places (${res.flooded})`);
        }
    }
    const high = trapped(7, false);
    assert.ok(high.flooded >= 6, 'at tide 7 most of the lower village is under water: ' + high.flooded);
});

// ---- text checks -------------------------------------------------------------------------------

await check('fantasy: every text key a run shows exists, and no unknown word prints its member id', () => {
    const memberRe = new RegExp(`(^|[^A-Za-z])(${WORDS.join('|')})(?![A-Za-z])`, 'g');
    const MARKER = /\[\[[^\[\]]*\]\]|\{[^{}]*\}/g;
    for (const name of Object.keys(routes)) {
        const r = RUNS[name];
        for (const { e, state } of allEvents(r)) {
            for (const k of textKeys(e)) {
                assert.ok(typeof table[k] === 'string' && table[k] !== '', `${name}: missing text ${k}`);
            }
            if (e.t === 'ending') {
                for (const k of ['title', '1', '2', '3', '4']) assert.ok(table[`saga.fantasy.ending.${e.id}.${k}`], `${name}: ending text ${k}`);
            }
            if (e.t !== 'text' && e.t !== 'journal') continue;
            const source = table[e.key];
            const segs = SG.text.segments(source, { pack, state, tables });
            const shown = SG.text.plain(segs);
            const unknown = segs.filter((s) => s.t === 'word' && !s.known).map((s) => s.id);
            if (!unknown.length) continue;
            // a member id may appear only where the author wrote it as a plain German word outside the markers
            const outside = source.replace(MARKER, ' ');
            const count = (text) => (text.match(memberRe) || []).length;
            assert.ok(count(shown) <= count(outside) + 0, `${name}: ${e.key} prints a member id of an unknown word: ${shown.slice(0, 160)}`);
            for (const id of unknown) assert.ok(!shown.includes(`‹${id}›`), `${name}: ${e.key} shows <${id}>`);
        }
    }
});

summary();
```

- [ ] **Step 5: Run the walkthrough suite and the simulator**

Run: `node scripts/test-aura-saga-fantasy.mjs`

Expected: exit code 0 and 33 lines that start with `PASS`.

Run: `node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000`

Expected: exit code 0. The routes prove the endings; the random walks and the search report what they find, and `search incomplete` is expected for a story this size.

- [ ] **Step 6: Put both into the chain**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The chain runs the fantasy suite, `aura-saga-text.mjs fantasy --check` and the simulator right after the probe's checks. The guide documents the routes file.

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -13,3 +13,3 @@
     "test:aura-drift": "node scripts/test-aura-drift-globals.mjs && node scripts/test-aura-drift-physics.mjs && node scripts/test-aura-drift-tracks.mjs && node scripts/test-aura-drift-balance.mjs && node scripts/test-aura-drift-tricks.mjs && node scripts/test-aura-drift-features.mjs && node scripts/test-aura-drift-weapons.mjs && node scripts/test-aura-drift-modes.mjs && node scripts/test-aura-drift-camera.mjs && node scripts/test-aura-drift-world.mjs && node scripts/test-aura-drift-props.mjs && node scripts/test-aura-drift-banter.mjs && node scripts/test-aura-drift-assets.mjs && node scripts/test-aura-drift-audio.mjs && node scripts/test-aura-drift-woof.mjs && node scripts/test-aura-drift-woof-model.mjs",
-    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-assets.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check && node scripts/test-aura-saga-ai.mjs && node scripts/test-aura-saga-voice.mjs",
+    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-assets.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-fantasy.mjs && node scripts/aura-saga-text.mjs fantasy --check && node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000 && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check && node scripts/test-aura-saga-ai.mjs && node scripts/test-aura-saga-voice.mjs",
     "build:minigolf": "node scripts/build-minigolf-audio.mjs --check && node scripts/build-minigolf.mjs",
```

```diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -238,6 +238,16 @@ Ein zweiter Absatz.
   evidence against dead ends. The same holds when the search recorded an error: the report then says "search
   finished with errors" and proves nothing. It exits 1 for an ending nobody found, a dead end, a walk that got
   stuck or ran out of turns, or an error.
+- Routes: `assets/aura-saga/stories/<story>/routes.json` (or `--routes <file>`) holds scripted walkthroughs,
+  `{ "version": 1, "story": "<id>", "routes": { "<name>": { "ending": "<id>", "commands": ["go:n", ...], "windows": [...] } } }`.
+  The simulator replays each route on a fresh start before the walks. An ending that a route reached counts as found
+  ("found by route <name>"), which is the proof for a story too big for the search. A route that uses a command that is
+  not enabled, is refused, or ends elsewhere than `ending` is an error (exit 1) naming the route and the step. Window
+  policy: a window is answered with the fallback that `SG.director.pickFallback` picks and the first option of it.
+  A `windows` list makes the route strict: entries `{ "window": "<id>", "option": "<id>" }` answer the shown windows
+  in order (option omitted: the first one), and a window nobody listed, an unused entry or a missing option is an error.
+  A story's own suite (`scripts/test-aura-saga-<story>.mjs`) replays the same file and asserts what makes each route
+  that route; `replayRoute` in `aura-saga-sim.mjs` returns every step's events and state for that.
 - New story skeleton: `node scripts/aura-saga-new.mjs <story>`. It writes all files or none, and it refuses an id
   that already has a pack folder, a source folder or a text table, Windows device names such as `con`, and a
   `--title` that would break the source file.
```

- [ ] **Step 7: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 419 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 8: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-sim.mjs scripts/aura-saga-sim.mjs assets/aura-saga/stories/fantasy/routes.json scripts/test-aura-saga-fantasy.mjs package.json assets/aura-saga/AGENTS.md
git diff --cached --name-only
git commit -m "test(aura-saga): fantasy walkthroughs and simulator routes (P5)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-sim.mjs scripts/aura-saga-sim.mjs assets/aura-saga/stories/fantasy/routes.json scripts/test-aura-saga-fantasy.mjs package.json assets/aura-saga/AGENTS.md
```
