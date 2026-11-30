# Part B: Walks with planted feet and footsteps

> Generated from the drafted and tested commits e4191b9c8..59e99f01a. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task B1: ramp ease for v3 walks (enter, exit, walk, code-scene walkTo)

**Files:**
- Create: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/codescene.js`
- Modify: `ui/js/storymaker/ease.js`
- Modify: `ui/js/storymaker/host-core.js`
- Modify: `ui/js/storymaker/host.bundle.js` (generated)
- Modify: `ui/js/storymaker/motion.js`
- Modify: `ui/js/storymaker/plan.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

Create `scripts/storymaker-tests/37-walk.mjs`:

```js
// Walks with planted feet (film feel part B): the ramp ease, enter/exit length, the walk clock and the settle (v3 only).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { loadPlayer } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
const SM = t.core();

const NARRATION = 'Eine Firewall prueft jedes Paket am Eingang und leitet es dann {1}weiter, wenn die Regeln es erlauben.';

// film(compose, beats, style): two actors on plain-stage; anna starts off stage by her own enter beat.
function film(compose, beats, style) {
    return {
        schema: 'storymaker/1', title: 'Walks', format: { aspect: '16:9', fps: 30 },
        style: Object.assign({ palette: 'sunny', font: 'default', captions: true, compose }, style),
        cast: [{ id: 'anna', name: 'Anna', character: 'char.office-woman-1' }, { id: 'bo', name: 'Bo', character: 'char.office-woman-1' }],
        scenes: [{ id: 's1', environment: 'env.plain-stage', narration: NARRATION, actors: [{ cast: 'bo', at: 'right', pose: 'stand' }], beats }]
    };
}
const compile = story => SM.compile(story, {}, t.catalog);
const sceneOf = out => out.timeline.scenes[0];
const actor = (out, id) => sceneOf(out).entities.find(e => e.id === id);
const round = (k, v) => typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;

const GOLDEN = { none: "70e25fe5ba48d205be28ee2d14d1e716f7a144bd00780726a271be69b6af3758", v2: "606836f0149dc2f384684dc7b1f9f161bcfa25334c6f99e9580530a80e64b078" };
const MIX = [
    { do: 'enter', who: 'anna', to: 'left', from: 'left' },
    { do: 'walk', who: 'anna', to: 'center' },
    { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in-out' },
    { do: 'walk', who: 'anna', to: 'right', ease: 'back-out' },
    { do: 'exit', who: 'bo' },
    { do: 'exit', who: 'anna', to: 'left', duration: 0.9 }
];

check('v2 and older stories keep their compile report and sampled actor states (golden from before part B)', () => {
    for (const [compose, want] of [['', GOLDEN.none], ['v2', GOLDEN.v2]]) {
        const out = compile(film(compose, MIX, { rhythm: 'calm' })), sc = sceneOf(out), rows = [];
        for (let s = 0; s <= (sc.end_frame - sc.start_frame) / 30 + 0.5; s += 0.1) for (const e of sc.entities) rows.push(SM.scene.evalEntity(e, s));
        const digest = crypto.createHash('sha256').update(JSON.stringify([out.report, rows], round)).digest('hex');
        assert.equal(digest, want, "compose \"" + compose + "\"");
    }
});

check('ramp: speed 0 at both ends, cruise in between, monotone, not nameable; lead fraction 0.844', () => {
    near(SM.ease('ramp', 0), 0, 1e-12); near(SM.ease('ramp', 1), 1, 1e-12);
    const h = 1e-4;
    assert.ok((SM.ease('ramp', h) - SM.ease('ramp', 0)) / h < 0.01, 'speed 0 at the start');
    assert.ok((SM.ease('ramp', 1) - SM.ease('ramp', 1 - h)) / h < 0.01, 'speed 0 at the end');
    const mid = (SM.ease('ramp', 0.6) - SM.ease('ramp', 0.5)) / 0.1;
    near(mid, 1 / (1 - 0.14), 1e-9, 'cruise speed');
    let last = 0;
    for (let u = 0; u <= 1; u += 0.01) { const v = SM.ease('ramp', u); assert.ok(v >= last - 1e-12); last = v; }
    assert.equal(SM.isEase('ramp'), false);
    near(SM.motion.leadFraction('ramp'), 0.844, 1e-9);
    near(SM.ease('ramp', 0.844), 0.9, 2e-3, 'the lead fraction is where the value first reaches 0.9');
});

check('v3 walks default to ramp (enter, exit, walk), an explicit ease wins, v2 stays linear', () => {
    const beats = [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'center' }, { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in' }, { do: 'exit', who: 'anna' }];
    const eases = out => ['anna', 'bo'].map(id => actor(out, id).x.segs.map(s => s.ease).join());
    assert.equal(eases(compile(film('v3', beats))).join('|'), 'ramp,ramp,ramp|ease-in');
    assert.equal(eases(compile(film('v2', beats))).join('|'), 'linear,linear,linear|ease-in');
    assert.equal(SM.motion.defaultEase({ do: 'move' }, true), 'quart-out');
    near(SM.motion.leadOf({ do: 'walk' }, 2, true), 0.844 * 2, 1e-9);
    near(SM.motion.leadOf({ do: 'walk' }, 2), 0.9 * 2, 1e-9);
});

// codeWalk(v3, walkOpts): the x track of the actor of a code scene that walks once.
function codeWalk(v3, walkOpts) {
    const ctx = loadPlayer();
    vm.runInContext(bundleScene(`export default function scene(api) { const a = api.add('char.office-woman-1', { at: 'left' }); a.walkTo('right', ${JSON.stringify(walkOpts)}); api.duration(4); }`, 'w'), ctx);
    const C = ctx.StorymakerCore, plan = C.planTiming(firewall, {}, catalog), id = 's3';
    const opts = { sceneId: id, index: plan.scenes[id].index, catalog, aspect: '16:9', width: 1920, height: 1080, fps: 30, cues: plan.scenes[id].cues, palette: plan.palette, families: plan.fontFamilies, styleFont: 'default', safe: catalog.stage.safe, environment: plan.scenes[id].environment, variant: plan.scenes[id].variant, v3 };
    return C.codescene.build(ctx.self.__smScene, opts).entities[0].x.segs[0].ease;
}

check('code-scene walkTo defaults to ramp in v3 only; an explicit ease wins; the plan carries v3', () => {
    assert.equal(codeWalk(true, {}), 'ramp');
    assert.equal(codeWalk(false, {}), 'linear');
    assert.equal(codeWalk(true, { ease: 'ease-out' }), 'ease-out');
    const story = film('v3', []);
    assert.equal(SM.planTiming(story, {}, t.catalog).v3, true);
    assert.equal(SM.planTiming(film('v2', []), {}, t.catalog).v3, false);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: n/a for the golden (v2 and no-compose compile report + sampled states hashed before the change); the ramp and default-ease checks were written together with the code, without a run against the old tree

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js
        var placed = 0;
        // f scales compile defaults only; explicit durations, delays, wait and cue times stay as written.
        var f = SM.motion.factor(c.story && c.story.style), DEF = SM.motion.DEFAULTS;
        var composeV2 = SM.compose.isV2(c.story), hero = null;   // hero: the prop that composition v2 enlarges

        function warn(severity, path, code, message) { issues.push(P.issue(severity, sid, path, code, message)); }
        function beatPath(j, field) { return '/scenes/' + index + '/beats/' + j + (field ? '/' + field : ''); }
```

with:

```js
        var placed = 0;
        // f scales compile defaults only; explicit durations, delays, wait and cue times stay as written.
        var f = SM.motion.factor(c.story && c.story.style), DEF = SM.motion.DEFAULTS;
        var composeV2 = SM.compose.isV2(c.story), composeV3 = SM.compose.isV3(c.story), hero = null;   // hero: the prop that composition v2 enlarges

        function warn(severity, path, code, message) { issues.push(P.issue(severity, sid, path, code, message)); }
        function beatPath(j, field) { return '/scenes/' + index + '/beats/' + j + (field ? '/' + field : ''); }
```

In `ui/js/storymaker/beats.js`, replace:

```js
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * depth));
        }

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b); }

        function moveTo(e, t0, t1, to, ease) {
            e.x.add(t0, t1, to.x, ease);
```

with:

```js
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * depth));
        }

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b, composeV3); }

        function moveTo(e, t0, t1, to, ease) {
            e.x.add(t0, t1, to.x, ease);
```

In `ui/js/storymaker/beats.js`, replace:

```js
            // a cut is instant: it has no duration (the validator warns about one) and no lead
            var dur = SM.shots.isCut(b) ? 0 : (typeof b.duration === 'number' && b.duration >= 0 ? b.duration : spec.dur(b, floor, tgt));
            // impact: the chosen take's impact for an sfx, 0 for a sound the catalog lacks and for every other beat
            var delay = b.delay > 0 ? b.delay : 0, lead = SM.motion.leadOf(b, dur), impact = b.do === 'sfx' ? sfxImpact(b, j) : 0, cueT, byPrev = false, t;
            if (b.cue !== undefined && b.cue !== null) {
                cueT = plan.narration.cues[b.cue];
                if (cueT === undefined) warn('warning', beatPath(j, 'cue'), 'unknown_cue', 'Narration has no cue marker {' + b.cue + '}; the beat follows the previous one.');
```

with:

```js
            // a cut is instant: it has no duration (the validator warns about one) and no lead
            var dur = SM.shots.isCut(b) ? 0 : (typeof b.duration === 'number' && b.duration >= 0 ? b.duration : spec.dur(b, floor, tgt));
            // impact: the chosen take's impact for an sfx, 0 for a sound the catalog lacks and for every other beat
            var delay = b.delay > 0 ? b.delay : 0, lead = SM.motion.leadOf(b, dur, composeV3), impact = b.do === 'sfx' ? sfxImpact(b, j) : 0, cueT, byPrev = false, t;
            if (b.cue !== undefined && b.cue !== null) {
                cueT = plan.narration.cues[b.cue];
                if (cueT === undefined) warn('warning', beatPath(j, 'cue'), 'unknown_cue', 'Narration has no cue marker {' + b.cue + '}; the beat follows the previous one.');
```

In `ui/js/storymaker/codescene.js`, replace:

```js
        return { start: start, end: start + dur, dur: dur, ease: ease };
    }

    // build(sceneFn, opts): opts = {sceneId, catalog, aspect, width, height, fps, cues, palette, families, styleFont, safe,
    // language, fontChain}.
    function build(sceneFn, opts) {
        var cat = SM.scene.indexCatalog(opts.catalog), S = SM.scene, DW = SM.stage.DESIGN_W, DH = SM.stage.DESIGN_H;
```

with:

```js
        return { start: start, end: start + dur, dur: dur, ease: ease };
    }

    // build(sceneFn, opts): opts = {sceneId, catalog, aspect, width, height, fps, cues, palette, families, styleFont, safe, v3 (a v3 story),
    // language, fontChain}.
    function build(sceneFn, opts) {
        var cat = SM.scene.indexCatalog(opts.catalog), S = SM.scene, DW = SM.stage.DESIGN_W, DH = SM.stage.DESIGN_H;
```

In `ui/js/storymaker/codescene.js`, replace:

```js
                var dist = Math.sqrt(Math.pow(pos.x - from.x, 2) + Math.pow(pos.y - from.y, 2));
                var dur = o && o.dur !== undefined ? finite(o.dur, 'dur') : Math.max(0.3, dist / (speed / 100 * DW * stage.depthScale(pos.y)));
                var t = timing({ start: start, dur: dur, ease: o && o.ease || 'linear' }, dur);
                if (Math.abs(pos.x - from.x) > 1) e.facing.set(t.start, pos.x > from.x ? 1 : -1);
                e.x.add(t.start, t.end, pos.x, t.ease);
                e.y.add(t.start, t.end, pos.y, t.ease);
```

with:

```js
                var dist = Math.sqrt(Math.pow(pos.x - from.x, 2) + Math.pow(pos.y - from.y, 2));
                var dur = o && o.dur !== undefined ? finite(o.dur, 'dur') : Math.max(0.3, dist / (speed / 100 * DW * stage.depthScale(pos.y)));
                var t = timing({ start: start, dur: dur, ease: o && o.ease || 'linear' }, dur);
                if (opts.v3 && !(o && o.ease)) t.ease = 'ramp';   // the internal walk ramp; an explicit ease wins
                if (Math.abs(pos.x - from.x) > 1) e.facing.set(t.start, pos.x > from.x ? 1 : -1);
                e.x.add(t.start, t.end, pos.x, t.ease);
                e.y.add(t.start, t.end, pos.y, t.ease);
```

In `ui/js/storymaker/ease.js`, replace:

```js
        return 1 - Math.exp(-a * u) * (Math.cos(SPRING_WD * u) + (a / SPRING_WD) * Math.sin(SPRING_WD * u));
    }

    var FNS = {
        'linear': function (t) { return t; },
        'ease-in': function (t) { return t * t * t; },
```

with:

```js
        return 1 - Math.exp(-a * u) * (Math.cos(SPRING_WD * u) + (a / SPRING_WD) * Math.sin(SPRING_WD * u));
    }

    // ramp(u): the walk speed of the stickman skill. The speed rises linearly over the first r of the time, cruises, and falls
    // linearly over the last r, so a walk starts and stops at speed 0. Internal: a story cannot name it (isEase).
    var RAMP_R = 0.14, RAMP_V = 1 / (1 - RAMP_R);
    function ramp(u) {
        if (u < RAMP_R) return RAMP_V * u * u / (2 * RAMP_R);
        if (u <= 1 - RAMP_R) return RAMP_V * (RAMP_R / 2 + u - RAMP_R);
        var w = 1 - u;
        return 1 - RAMP_V * w * w / (2 * RAMP_R);
    }

    var FNS = {
        'linear': function (t) { return t; },
        'ease-in': function (t) { return t * t * t; },
```

In `ui/js/storymaker/ease.js`, replace:

```js
        // Internal curves: compile picks them by role, and a story or a code scene cannot name them (isEase below).
        'quart-out': function (t) { var u = 1 - t; return 1 - u * u * u * u; },
        'expo-out': function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
        'spring': spring
    };

    // ease(name, t): t is clamped to 0..1; an unknown name is linear.
```

with:

```js
        // Internal curves: compile picks them by role, and a story or a code scene cannot name them (isEase below).
        'quart-out': function (t) { var u = 1 - t; return 1 - u * u * u * u; },
        'expo-out': function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); },
        'spring': spring,
        'ramp': ramp
    };

    // ease(name, t): t is clamped to 0..1; an unknown name is linear.
```

In `ui/js/storymaker/host-core.js`, replace:

```js
            channel = new Channel(env.createWorker('scene', bundle), env, 'Code scene "' + id + '"');
            var opts = {
                sceneId: id, index: p.plan.scenes[id].index, catalog: p.msg.catalog, aspect: p.plan.aspect, width: p.plan.width, height: p.plan.height,
                fps: p.plan.fps, cues: p.plan.scenes[id].cues, palette: p.plan.palette, families: p.plan.fontFamilies, styleFont: p.plan.styleFont,
                safe: p.msg.catalog && p.msg.catalog.stage && p.msg.catalog.stage.safe || null,
                language: p.plan.language, fontChain: p.plan.fontChain,
                environment: p.plan.scenes[id].environment, variant: p.plan.scenes[id].variant
```

with:

```js
            channel = new Channel(env.createWorker('scene', bundle), env, 'Code scene "' + id + '"');
            var opts = {
                sceneId: id, index: p.plan.scenes[id].index, catalog: p.msg.catalog, aspect: p.plan.aspect, width: p.plan.width, height: p.plan.height,
                fps: p.plan.fps, cues: p.plan.scenes[id].cues, palette: p.plan.palette, families: p.plan.fontFamilies, styleFont: p.plan.styleFont, v3: !!p.plan.v3,
                safe: p.msg.catalog && p.msg.catalog.stage && p.msg.catalog.stage.safe || null,
                language: p.plan.language, fontChain: p.plan.fontChain,
                environment: p.plan.scenes[id].environment, variant: p.plan.scenes[id].variant
```

In `ui/js/storymaker/motion.js`, replace:

```js
    // Fraction of the duration until the value first reaches 0.9, or for spring until it first crosses 1.
    var LEAD = {
        'linear': 0.9, 'ease-in': 0.9655, 'ease-out': 0.5358, 'ease-in-out': 0.7076, 'bounce-out': 0.3450,
        'quart-out': 0.4377, 'expo-out': 0.3322, 'spring': 0.4812, 'back-out': 0.2955
    };
    var OVERLAP = 0.4;
    var SECONDARY_HOLD = 1.2;
```

with:

```js
    // Fraction of the duration until the value first reaches 0.9, or for spring until it first crosses 1.
    var LEAD = {
        'linear': 0.9, 'ease-in': 0.9655, 'ease-out': 0.5358, 'ease-in-out': 0.7076, 'bounce-out': 0.3450,
        'quart-out': 0.4377, 'expo-out': 0.3322, 'spring': 0.4812, 'back-out': 0.2955, 'ramp': 0.844
    };
    var OVERLAP = 0.4;
    var SECONDARY_HOLD = 1.2;
```

In `ui/js/storymaker/motion.js`, replace:

```js

    function isTextShow(b) { return b.text !== undefined && b.text !== null && b.item === undefined; }

    // defaultEase(b): the ease by role of a beat that sets no explicit ease. Walking (enter, exit, walk) is linear.
    function defaultEase(b) {
        if (b.do === 'move') return 'quart-out';
        if (b.do === 'hide') return 'ease-in';
        if (b.do === 'camera') return b.op === 'focus' ? 'expo-out' : 'ease-in-out';
        if (b.do === 'show') return b.entry === 'pop' && !isTextShow(b) ? 'spring' : 'quart-out';
        return 'linear';
    }
```

with:

```js

    function isTextShow(b) { return b.text !== undefined && b.text !== null && b.item === undefined; }

    // defaultEase(b, v3): the ease by role of a beat that sets no explicit ease. Walking (enter, exit, walk) is linear, and
    // the ramp of the stickman skill in a v3 story.
    function defaultEase(b, v3) {
        if (b.do === 'move') return 'quart-out';
        if (b.do === 'hide') return 'ease-in';
        if (b.do === 'camera') return b.op === 'focus' ? 'expo-out' : 'ease-in-out';
        if (b.do === 'show') return b.entry === 'pop' && !isTextShow(b) ? 'spring' : 'quart-out';
        if (v3 && (b.do === 'enter' || b.do === 'exit' || b.do === 'walk')) return 'ramp';
        return 'linear';
    }
```

In `ui/js/storymaker/motion.js`, replace:

```js
    }

    // landingEase(b): the ease the landing is read from. A fade reads its alpha, the others their moving track.
    function landingEase(b) {
        if (b.do === 'show' && b.entry !== 'slide' && !(b.entry === 'pop' && !isTextShow(b))) return fadeEase(b);
        return SM.isEase(b.ease) ? b.ease : defaultEase(b);
    }

    // leadOf(b, dur): the seconds from the start of an arrival to its landing, 0 for every other beat.
    function leadOf(b, dur) { return isArrival(b) ? leadFraction(landingEase(b)) * dur : 0; }

    SM.motion = {
        RHYTHM: RHYTHM, DEFAULTS: DEFAULTS, OVERLAP: OVERLAP, factor: factor, leadFraction: leadFraction, holdSeconds: holdSeconds,
```

with:

```js
    }

    // landingEase(b): the ease the landing is read from. A fade reads its alpha, the others their moving track.
    function landingEase(b, v3) {
        if (b.do === 'show' && b.entry !== 'slide' && !(b.entry === 'pop' && !isTextShow(b))) return fadeEase(b);
        return SM.isEase(b.ease) ? b.ease : defaultEase(b, v3);
    }

    // leadOf(b, dur): the seconds from the start of an arrival to its landing, 0 for every other beat.
    function leadOf(b, dur, v3) { return isArrival(b) ? leadFraction(landingEase(b, v3)) * dur : 0; }

    SM.motion = {
        RHYTHM: RHYTHM, DEFAULTS: DEFAULTS, OVERLAP: OVERLAP, factor: factor, leadFraction: leadFraction, holdSeconds: holdSeconds,
```

In `ui/js/storymaker/plan.js`, replace:

```js
        });
        return {
            fps: fmt.fps, width: fmt.width, height: fmt.height, aspect: fmt.aspect, scenes: scenes, issues: issues,
            palette: pickPalette(story, cat, []), fontFamilies: fontFamilies(cat), styleFont: story.style && story.style.font || 'default',
            language: story.voice && story.voice.language || '', fontChain: glyphIdx ? SM.glyphs.chain(glyphIdx, '$style') : undefined
        };
    }
```

with:

```js
        });
        return {
            fps: fmt.fps, width: fmt.width, height: fmt.height, aspect: fmt.aspect, scenes: scenes, issues: issues,
            palette: pickPalette(story, cat, []), fontFamilies: fontFamilies(cat), styleFont: story.style && story.style.font || 'default', v3: SM.compose.isV3(story),
            language: story.voice && story.voice.language || '', fontChain: glyphIdx ? SM.glyphs.chain(glyphIdx, '$style') : undefined
        };
    }
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: 339 passed, 0 failed; npm run check:ui

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/beats.js ui/js/storymaker/codescene.js ui/js/storymaker/ease.js ui/js/storymaker/host-core.js ui/js/storymaker/host.bundle.js ui/js/storymaker/motion.js ui/js/storymaker/plan.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: ramp ease for v3 walks (enter, exit, walk, code-scene walkTo)"
```

### Task B2: v3 enter and exit last as long as their walk (0.6 to 2 s)

**Files:**
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    assert.equal(SM.planTiming(story, {}, t.catalog).v3, true);
    assert.equal(SM.planTiming(film('v2', []), {}, t.catalog).v3, false);
});
```

with:

```js
    assert.equal(SM.planTiming(story, {}, t.catalog).v3, true);
    assert.equal(SM.planTiming(film('v2', []), {}, t.catalog).v3, false);
});

check('v3 enter and exit last as long as their walk, clamped to 0.6..2 s; v2 keeps 0.6 s; an explicit duration and walk stay', () => {
    const beats = [
        { do: 'enter', who: 'anna', to: 'left' },
        { do: 'exit', who: 'anna', to: 'far-left' },
        { do: 'enter', who: 'anna', from: 'right', to: 'center' },
        { do: 'exit', who: 'anna', duration: 0.9 },
        { do: 'walk', who: 'bo', to: 'left' }
    ];
    const len = out => actor(out, 'anna').walks.list.map(w => w.t1 - w.t0);
    const v2 = compile(film('v2', beats)), v3 = compile(film('v3', beats)), lens = len(v3);
    len(v2).forEach((d, k) => { if (k !== 3) near(d, 0.6, 1e-9, 'v2 enter/exit ' + k); });
    near(len(v2)[3], 0.9, 1e-9);
    near(lens[3], 0.9, 1e-9, 'explicit duration');
    lens.forEach((d, k) => assert.ok(d >= 0.6 - 1e-9 && d <= 2 + 1e-9, 'clamped ' + k + ': ' + d));
    assert.ok(lens[0] > 0.6 && lens[2] > 0.6, 'a long way takes longer than 0.6 s: ' + lens.join());
    // the length is the walk time of the distance: 220 px beyond the visible slice up to the spot, at 12 %/s of the width
    const x = actor(v3, 'anna').x.segs[0];
    near(x.t1 - x.t0, Math.min(2, Math.max(0.6, Math.abs(x.to - x.from) / (0.12 * 1920 * 0.97))), 0.06, 'enter length follows the distance');
    const bo = actor(v3, 'bo').walks.list[0], boV2 = actor(v2, 'bo').walks.list[0];
    near(bo.t1 - bo.t0, boV2.t1 - boV2.t0, 1e-9, 'walk keeps walkSeconds in v3');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: with the v3 branch off, "a long way takes longer than 0.6 s: 0.6,1.54" (enter stayed 0.6 s)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * depth));
        }

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b, composeV3); }

        function moveTo(e, t0, t1, to, ease) {
```

with:

```js
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * depth));
        }

        // v3 length of an enter or an exit: the walk time of its distance, clamped to 0.6..2 s (v2 and older: 0.6 s). The
        // geometry is the one of run() read without warnings: a position that does not resolve falls back as it does there.
        function enterSeconds(b) {
            var to = stage.resolve(b.to) || stage.resolve('center'), d = b.from === 'door' ? stage.spot('door') : null, from;
            if (b.from === 'right' || (b.from === 'door' && !d)) from = { x: stage.offRight(), y: to.y };
            else if (d) from = { x: d.x, y: d.y };
            else from = { x: stage.offLeft(), y: to.y };
            from.depth = to.depth;
            return clamp(walkSeconds(from, to), 0.6, 2.0) * f;
        }
        function exitSeconds(b, t0, a) {
            var from = a ? { x: a.x.at(t0), y: a.y.at(t0), depth: a.depth } : { x: stage.offLeft(), y: stage.resolve('center').y };
            var to = (b.to ? stage.resolve(b.to) || stage.resolve('door') : null) || { x: stage.offRight(), y: from.y };
            return clamp(walkSeconds(from, to), 0.6, 2.0) * f;
        }

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b, composeV3); }

        function moveTo(e, t0, t1, to, ease) {
```

In `ui/js/storymaker/beats.js`, replace:

```js

        var kinds = {
            enter: {
                dur: function () { return DEF.enter * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

with:

```js

        var kinds = {
            enter: {
                dur: function (b) { return composeV3 ? enterSeconds(b) : DEF.enter * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

In `ui/js/storymaker/beats.js`, replace:

```js
                }
            },
            exit: {
                dur: function () { return DEF.exit * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

with:

```js
                }
            },
            exit: {
                dur: function (b, floor, tgt) { return composeV3 ? exitSeconds(b, floor, tgt && tgt.type === 'actor' ? tgt : null) : DEF.exit * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: 340 passed, 0 failed; npm run check:ui

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: v3 enter and exit last as long as their walk (0.6 to 2 s)"
```

### Task B3: v3 walk clock: stride on walking intervals, walkCycles drives the legs

**Files:**
- Modify: `scripts/storymaker-bundle-parts.js`
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/codescene.js`
- Modify: `ui/js/storymaker/model-rig.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/render.js`
- Modify: `ui/js/storymaker/scene.js`
- Create: `ui/js/storymaker/walk.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { loadPlayer } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
```

with:

```js
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from '../pet-skeleton.mjs';
import { loadPlayer, readJSON, root } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    const bo = actor(v3, 'bo').walks.list[0], boV2 = actor(v2, 'bo').walks.list[0];
    near(bo.t1 - bo.t0, boV2.t1 - boV2.t0, 1e-9, 'walk keeps walkSeconds in v3');
});
```

with:

```js
    const bo = actor(v3, 'bo').walks.list[0], boV2 = actor(v2, 'bo').walks.list[0];
    near(bo.t1 - bo.t0, boV2.t1 - boV2.t0, 1e-9, 'walk keeps walkSeconds in v3');
});

const dist = (e, a, b) => Math.hypot(e.x.at(b) - e.x.at(a), e.y.at(b) - e.y.at(a));

check('v3 walk clock: walkCycles x stride is the distance covered, for ramp, linear and a calm rhythm; v2 has no walkCycles', () => {
    const beats = [{ do: 'enter', who: 'anna', to: 'left' }, { do: 'walk', who: 'anna', to: 'right' }, { do: 'walk', who: 'bo', to: 'left', ease: 'ease-in-out', duration: 3 }];
    for (const style of [{}, { rhythm: 'calm' }]) {
        const out = compile(film('v3', beats, style));
        for (const id of ['anna', 'bo']) {
            const e = actor(out, id);
            assert.ok(e.walks.list.length >= 1 && e.walks.list.every(w => w.data.stride > 0), 'every walking interval carries a stride');
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near(s.walkCycles * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance at ' + at);
                assert.equal(s.walkWeight, 1);
            }
        }
    }
    // the speed of the legs stays today's: a linear walk at the default speed makes one cycle per second (decision 9)
    const lin = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }])), 'bo'), w = lin.walks.list[0];
    for (const k of [0.25, 0.5, 0.9]) near(SM.scene.evalEntity(lin, w.t0 + (w.t1 - w.t0) * k).walkCycles, (w.t1 - w.t0) * k, 1e-6, 'one cycle per second at k=' + k);
    // the stride is the catalog's cycle (16 % of 1920 px x 1 s = 307.2 px) at the mean depth scale of the walk
    assert.ok(w.data.stride > 150 && w.data.stride <= 307.2, 'stride ' + w.data.stride);
    // ramp: the legs stand at both ends of the walk and run faster in between
    const ramp = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }])), 'bo'), r = ramp.walks.list[0], d = r.t1 - r.t0;
    const c = k => SM.scene.evalEntity(ramp, r.t0 + d * k).walkCycles;
    assert.ok(c(0.02) < c(0.999) * 0.02, 'slow start');
    assert.ok(c(0.5) - c(0.4) > c(0.1) - c(0), 'faster in the middle');
    // v2: no clock
    const v2 = actor(compile(film('v2', beats)), 'anna');
    const s2 = SM.scene.evalEntity(v2, v2.walks.list[1].t0 + 0.2);
    assert.equal(s2.walkCycles, undefined); assert.equal(s2.walkWeight, undefined); assert.ok(s2.walkTime > 0);
    assert.equal(JSON.stringify(v2.walks.list[0].data), '{}');
});

check('the 2D rig samples cycle.walk at frac(walkCycles) in v3 and at walkTime otherwise', () => {
    const core = loadPlayer().StorymakerCore, cyc = core.scene.indexCatalog(catalog).cycles.walk;
    const rc = { cat: core.scene.indexCatalog(catalog) }, base = { pose: { a: 'stand', b: 'stand', u: 1 }, facing: 1, look: null, expression: 'neutral', phase: 0, gesture: null, mouth: null };
    const offsets = st => JSON.stringify(core.render.rigState(st, 0, rc, {}).offsets);
    const round = v => JSON.stringify(v, (k, x) => typeof x === 'number' ? Math.round(x * 1e6) / 1e6 : x);
    const v3 = Object.assign({}, base, { walkTime: 7.3, walkCycles: 12.3, walkWeight: 1 }), v2 = Object.assign({}, base, { walkTime: 0.3 * cyc.period });
    assert.equal(round(core.render.rigState(v3, 0, rc, {}).offsets), round(core.render.rigState(v2, 0, rc, {}).offsets), 'the clock replaces the time');
    assert.notEqual(round(core.render.rigState(v3, 0, rc, {}).offsets), round(core.render.rigState(Object.assign({}, v3, { walkCycles: 12.8 }), 0, rc, {}).offsets));
});

check('the 3D rig samples walk-happy at frac(walkCycles) x clip duration in v3 and at walkTime otherwise', async () => {
    const core = loadPlayer({ StorymakerVendor: { THREE }, TextDecoder }).StorymakerCore;
    const { gltf } = await loadSkeleton(path.join(root, 'assets/storymaker/models/hoodie.glb'));
    const pack = readJSON('assets/storymaker/models/hoodie-motions.json'), rig = core.modelRig.create(gltf.scene, pack), dur = rig.clips['walk-happy'].duration;
    const snap = () => JSON.stringify([...rig.objects.values()].map(o => [o.name, o.position.toArray(), o.quaternion.toArray()]));
    const state = extra => Object.assign({ pose: { a: 'stand', b: 'stand', u: 1 }, walkTime: null, phase: 0, expression: 'neutral', facing: 1 }, extra);
    const pres = { view: 'profile', mouth: 'rest' };
    core.modelRig.apply(rig, state({ walkTime: 0.3 * dur + 5 * dur }), 3, pres); // the clock of the old path, a whole blend (no entity)
    const old = snap();
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.3, walkWeight: 1 }), 3, pres);
    assert.equal(snap(), old, 'walkCycles 7.3 shows the clip at 0.3 of its duration');
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.6, walkWeight: 1 }), 3, pres);
    assert.notEqual(snap(), old);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: n/a (tests written with the code; the clock checks need SM.walk, which did not exist)

- [ ] **Step 3: Implement**

In `scripts/storymaker-bundle-parts.js`, replace:

```js
  'ui/js/storymaker/text.js',
  'ui/js/storymaker/camera.js',
  'ui/js/storymaker/scene.js',
  'ui/js/storymaker/narration.js',
  'ui/js/storymaker/cuemap.js',
  'ui/js/storymaker/captions.js',
```

with:

```js
  'ui/js/storymaker/text.js',
  'ui/js/storymaker/camera.js',
  'ui/js/storymaker/scene.js',
  'ui/js/storymaker/walk.js',
  'ui/js/storymaker/narration.js',
  'ui/js/storymaker/cuemap.js',
  'ui/js/storymaker/captions.js',
```

In `ui/js/storymaker/beats.js`, replace:

```js
            var expr = nameOr(cat.expressions, P.KNOWN.expressions, def.expression || 'neutral', 'neutral', path + '/expression', 'Expression');
            var e = S.createActor({
                id: def.cast, cast: def.cast, character: member.character, params: ch.params || {}, x: pos.x, y: pos.y,
                scale: def.scale, facing: facing, pose: pose, expression: expr, hidden: hidden, depth: pos.depth, phase: k * 0.37
            });
            register(e, null);
            placed++;
```

with:

```js
            var expr = nameOr(cat.expressions, P.KNOWN.expressions, def.expression || 'neutral', 'neutral', path + '/expression', 'Expression');
            var e = S.createActor({
                id: def.cast, cast: def.cast, character: member.character, params: ch.params || {}, x: pos.x, y: pos.y,
                scale: def.scale, facing: facing, pose: pose, expression: expr, hidden: hidden, depth: pos.depth, phase: k * 0.37, v3: composeV3
            });
            register(e, null);
            placed++;
```

In `ui/js/storymaker/beats.js`, replace:

```js
        cam.cy.init = startShot.y;

        // ---- beats
        function walkSeconds(from, to) {
            var cyc = cat.cycles.walk, speed = cyc && cyc.speed > 0 ? cyc.speed : 12;
            var dx = to.x - from.x, dy = to.y - from.y, dist = Math.sqrt(dx * dx + dy * dy);
            var depth = (stage.depthScale(from.y, from.depth) + stage.depthScale(to.y, to.depth)) / 2;
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * depth));
        }

        // v3 length of an enter or an exit: the walk time of its distance, clamped to 0.6..2 s (v2 and older: 0.6 s). The
        // geometry is the one of run() read without warnings: a position that does not resolve falls back as it does there.
        function enterSeconds(b) {
            var to = stage.resolve(b.to) || stage.resolve('center'), d = b.from === 'door' ? stage.spot('door') : null, from;
            if (b.from === 'right' || (b.from === 'door' && !d)) from = { x: stage.offRight(), y: to.y };
            else if (d) from = { x: d.x, y: d.y };
            else from = { x: stage.offLeft(), y: to.y };
            from.depth = to.depth;
            return clamp(walkSeconds(from, to), 0.6, 2.0) * f;
        }
        function exitSeconds(b, t0, a) {
            var from = a ? { x: a.x.at(t0), y: a.y.at(t0), depth: a.depth } : { x: stage.offLeft(), y: stage.resolve('center').y };
            var to = (b.to ? stage.resolve(b.to) || stage.resolve('door') : null) || { x: stage.offRight(), y: from.y };
            return clamp(walkSeconds(from, to), 0.6, 2.0) * f;
        }

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b, composeV3); }
```

with:

```js
        cam.cy.init = startShot.y;

        // ---- beats
        // walking: seconds, stride data and the v3 enter/exit length (SM.walk.planner)
        var W = SM.walk.planner({ stage: stage, cat: cat, v3: composeV3, f: f }), walkSeconds = W.seconds, walkData = W.data;

        function easeOf(b) { return SM.isEase(b.ease) ? b.ease : SM.motion.defaultEase(b, composeV3); }
```

In `ui/js/storymaker/beats.js`, replace:

```js

        var kinds = {
            enter: {
                dur: function (b) { return composeV3 ? enterSeconds(b) : DEF.enter * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

with:

```js

        var kinds = {
            enter: {
                dur: function (b) { return composeV3 ? W.enterSeconds(b) : DEF.enter * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
```

In `ui/js/storymaker/beats.js`, replace:

```js
                    a.alpha.add(t0, t0, 1, 'linear');
                    a.facing.set(t0, to.x >= from.x ? 1 : -1);
                    a.look.set(t0, null);
                    a.walks.add(t0, t0 + dur, {});
                    if (to.face) a.facing.set(t0 + dur, to.face === 'left' ? -1 : 1);
                    a.depth = typeof to.depth === 'number' ? to.depth : null;
                }
            },
            exit: {
                dur: function (b, floor, tgt) { return composeV3 ? exitSeconds(b, floor, tgt && tgt.type === 'actor' ? tgt : null) : DEF.exit * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
                    var to = b.to ? resolveAt(b.to, beatPath(j, 'to'), 'door') : { x: stage.offRight(), y: a.y.at(t0) };
                    faceToward(a, t0, to.x);
                    a.look.set(t0, null);
                    moveTo(a, t0, t0 + dur, to, easeOf(b));
                    a.walks.add(t0, t0 + dur, {});
                    a.alpha.add(t0 + dur - Math.min(0.2, dur), t0 + dur, 0, 'ease-in');
                }
            },
```

with:

```js
                    a.alpha.add(t0, t0, 1, 'linear');
                    a.facing.set(t0, to.x >= from.x ? 1 : -1);
                    a.look.set(t0, null);
                    a.walks.add(t0, t0 + dur, walkData(a, from, to));
                    if (to.face) a.facing.set(t0 + dur, to.face === 'left' ? -1 : 1);
                    a.depth = typeof to.depth === 'number' ? to.depth : null;
                }
            },
            exit: {
                dur: function (b, floor, tgt) { return composeV3 ? W.exitSeconds(b, floor, tgt && tgt.type === 'actor' ? tgt : null) : DEF.exit * f; },
                run: function (b, j, t0, dur) {
                    var a = actorOf(b.who, beatPath(j, 'who'));
                    if (!a) return;
                    var to = b.to ? resolveAt(b.to, beatPath(j, 'to'), 'door') : { x: stage.offRight(), y: a.y.at(t0) };
                    faceToward(a, t0, to.x);
                    a.look.set(t0, null);
                    var start = { x: a.x.at(t0), y: a.y.at(t0), depth: a.depth };
                    moveTo(a, t0, t0 + dur, to, easeOf(b));
                    a.walks.add(t0, t0 + dur, walkData(a, start, to));
                    a.alpha.add(t0 + dur - Math.min(0.2, dur), t0 + dur, 0, 'ease-in');
                }
            },
```

In `ui/js/storymaker/beats.js`, replace:

```js
            if (e.type === 'actor' && walking) {
                faceToward(e, t0, to.x);
                e.look.set(t0, null);
                e.walks.add(t0, t0 + dur, {});
                if (to.face) e.facing.set(t0 + dur, to.face === 'left' ? -1 : 1);
            }
            e.depth = typeof to.depth === 'number' ? to.depth : null;
```

with:

```js
            if (e.type === 'actor' && walking) {
                faceToward(e, t0, to.x);
                e.look.set(t0, null);
                e.walks.add(t0, t0 + dur, walkData(e, { x: e.x.at(t0), y: e.y.at(t0), depth: e.depth }, to));
                if (to.face) e.facing.set(t0 + dur, to.face === 'left' ? -1 : 1);
            }
            e.depth = typeof to.depth === 'number' ? to.depth : null;
```

In `ui/js/storymaker/codescene.js`, replace:

```js
                if (Math.abs(pos.x - from.x) > 1) e.facing.set(t.start, pos.x > from.x ? 1 : -1);
                e.x.add(t.start, t.end, pos.x, t.ease);
                e.y.add(t.start, t.end, pos.y, t.ease);
                e.walks.add(t.start, t.end, {});
                return h;
            };
            h.pose = function (name, o) {
```

with:

```js
                if (Math.abs(pos.x - from.x) > 1) e.facing.set(t.start, pos.x > from.x ? 1 : -1);
                e.x.add(t.start, t.end, pos.x, t.ease);
                e.y.add(t.start, t.end, pos.y, t.ease);
                e.walks.add(t.start, t.end, opts.v3 ? { stride: SM.walk.strideOf(cat.byId[e.character], cat.cycles.walk, (stage.depthScale(from.y) + stage.depthScale(pos.y)) / 2, e.baseScale) } : {});
                return h;
            };
            h.pose = function (name, o) {
```

In `ui/js/storymaker/codescene.js`, replace:

```js
                if (rigFile) state.needs['catalog:' + rigFile] = true;
                if (entry.file) state.needs['catalog:' + entry.file] = true;
                var facing = o.facing === 'left' ? -1 : (o.facing === 'right' ? 1 : (pos.face === 'left' ? -1 : (pos.face === 'right' ? 1 : (pos.x <= stage.focusX ? 1 : -1))));
                var a = S.createActor({ id: nextId('actor'), cast: id, character: id, params: entry.params || {}, x: pos.x, y: pos.y, scale: o.scale, facing: facing, pose: pose, expression: 'neutral', phase: state.counter * 0.37 });
                return actorHandle(addEntity(a));
            }
            if (entry.kind === 'prop') {
```

with:

```js
                if (rigFile) state.needs['catalog:' + rigFile] = true;
                if (entry.file) state.needs['catalog:' + entry.file] = true;
                var facing = o.facing === 'left' ? -1 : (o.facing === 'right' ? 1 : (pos.face === 'left' ? -1 : (pos.face === 'right' ? 1 : (pos.x <= stage.focusX ? 1 : -1))));
                var a = S.createActor({ id: nextId('actor'), cast: id, character: id, params: entry.params || {}, x: pos.x, y: pos.y, scale: o.scale, facing: facing, pose: pose, expression: 'neutral', phase: state.counter * 0.37, v3: !!opts.v3 });
                return actorHandle(addEntity(a));
            }
            if (entry.kind === 'prop') {
```

In `ui/js/storymaker/model-rig.js`, replace:

```js
            bone.quaternion.fromArray(va.q).slerp(rig.quaternion.fromArray(vb.q),u);
            bone.scale.fromArray(rig.pack.rest[name].s);
        });
        var walking=state.walkTime!==null&&state.walkTime!==undefined;
        if(walking){var clip=rig.clips['walk-happy'],at=((state.walkTime%clip.duration)+clip.duration)%clip.duration;
            var walk=entity&&entity.walks&&entity.walks.active(time),blend=walk?smooth((time-walk.t0)/.18)*smooth((walk.t1-time)/.18):1;
            clip.tracks.forEach(function(track){var object=rig.objects.get(track.name);if(!object)return;var v=track.sample.evaluate(at);
                if(track.property==='quaternion')object.quaternion.slerp(rig.quaternion.fromArray(v),blend);else object.position.lerp(rig.vector.fromArray(v),blend);
            });
```

with:

```js
            bone.quaternion.fromArray(va.q).slerp(rig.quaternion.fromArray(vb.q),u);
            bone.scale.fromArray(rig.pack.rest[name].s);
        });
        // v3: the clip follows the distance (walkCycles x clip duration), not the time; without v3 walkTime drives it as before
        var clock=state.walkCycles!==null&&state.walkCycles!==undefined,walking=clock?state.walkWeight>0:state.walkTime!==null&&state.walkTime!==undefined;
        if(walking){var clip=rig.clips['walk-happy'],at=clock?SM.walk.phase(state.walkCycles)*clip.duration:((state.walkTime%clip.duration)+clip.duration)%clip.duration;
            var walk=entity&&entity.walks&&entity.walks.active(time),blend=clock?state.walkWeight:walk?smooth((time-walk.t0)/.18)*smooth((walk.t1-time)/.18):1;
            clip.tracks.forEach(function(track){var object=rig.objects.get(track.name);if(!object)return;var v=track.sample.evaluate(at);
                if(track.property==='quaternion')object.quaternion.slerp(rig.quaternion.fromArray(v),blend);else object.position.lerp(rig.vector.fromArray(v),blend);
            });
```

In `ui/js/storymaker/render.js`, replace:

```js
        var bones = rg.lerpBones(poseA.bones, poseB.bones, u);
        var drop = rg.poseDrop(rig, poseA) * (1 - u) + rg.poseDrop(rig, poseB) * u;
        var hands = u >= 0.5 ? poseB.hands : poseA.hands;
        var walking = st.walkTime !== null && st.walkTime !== undefined;
        var cyc = walking ? cat.cycles.walk : cat.cycles.idle;
        var cd = cyc ? rg.sampleKeys(cyc.keys, rg.cyclePhase(cyc, walking ? st.walkTime : t + st.phase)) : { bones: {}, offset_y: 0 };
        var gd = { bones: {}, offset_y: 0 }, gestureHands = null;
        if (st.gesture) {
            var ge = cat.gestures[st.gesture.name];
```

with:

```js
        var bones = rg.lerpBones(poseA.bones, poseB.bones, u);
        var drop = rg.poseDrop(rig, poseA) * (1 - u) + rg.poseDrop(rig, poseB) * u;
        var hands = u >= 0.5 ? poseB.hands : poseA.hands;
        // v3: the legs follow the distance (walkCycles), not the time; without v3 walkTime drives the cycle as before
        var clock = st.walkCycles !== null && st.walkCycles !== undefined;
        var walking = clock ? st.walkWeight > 0 : st.walkTime !== null && st.walkTime !== undefined;
        var cyc = walking ? cat.cycles.walk : cat.cycles.idle;
        var cd = cyc ? rg.sampleKeys(cyc.keys, clock && walking ? SM.walk.phase(st.walkCycles) : rg.cyclePhase(cyc, walking ? st.walkTime : t + st.phase)) : { bones: {}, offset_y: 0 };
        var gd = { bones: {}, offset_y: 0 }, gestureHands = null;
        if (st.gesture) {
            var ge = cat.gestures[st.gesture.name];
```

In `ui/js/storymaker/scene.js`, replace:

```js
        };
    }

    // createActor({id, cast, character, params, x, y, scale, facing, pose, expression, hidden, phase})
    function createActor(def) {
        var t = T(), e = base('actor', def.id, def.x, def.y);
        e.cast = def.cast;
```

with:

```js
        };
    }

    // createActor({id, cast, character, params, x, y, scale, facing, pose, expression, hidden, phase, v3})
    function createActor(def) {
        var t = T(), e = base('actor', def.id, def.x, def.y);
        e.cast = def.cast;
```

In `ui/js/storymaker/scene.js`, replace:

```js
        e.speech = new t.Intervals();
        e.highlights = new t.Intervals();
        e.phase = def.phase || 0;
        if (def.hidden) e.alpha.init = 0;
        return e;
    }
```

with:

```js
        e.speech = new t.Intervals();
        e.highlights = new t.Intervals();
        e.phase = def.phase || 0;
        e.v3 = !!def.v3;   // a v3 story: evalEntity gives walkCycles and walkWeight (SM.walk)
        if (def.hidden) e.alpha.init = 0;
        return e;
    }
```

In `ui/js/storymaker/scene.js`, replace:

```js
            s.facing = e.facing.at(t);
            s.look = e.look.at(t);
            s.walkTime = walk ? t - walk.t0 : null;
            s.phase = e.phase;
            var speaking = e.speech ? e.speech.active(t) : null;
            s.mouth = speaking ? SM.lipsync.mouthAt(speaking, t) : null;
```

with:

```js
            s.facing = e.facing.at(t);
            s.look = e.look.at(t);
            s.walkTime = walk ? t - walk.t0 : null;
            if (e.v3) { s.walkCycles = SM.walk.cycles(e, t); s.walkWeight = SM.walk.weight(e, t); }
            s.phase = e.phase;
            var speaking = e.speech ? e.speech.active(t) : null;
            s.mouth = speaking ? SM.lipsync.mouthAt(speaking, t) : null;
```

Create `ui/js/storymaker/walk.js`:

```js
// Storymaker player: the walk clock of a v3 story (film feel part B). Every walking interval (enter, exit, walk, code-scene
// walkTo) carries `stride`, the design pixels that one cycle of the legs covers. The legs then follow the distance that the
// actor's own x/y tracks have covered, not the time, so a stance foot moves with the ground at any speed, ease, rhythm or
// explicit duration. Classic script; publishes StorymakerCore.walk.
//
// Determinism: cycles and weight are pure functions of t, the entity's x/y tracks and its walk intervals. Nothing is kept
// between calls, so a frame renders the same in any order, after a seek, and in any worker.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    // Design px per cycle for the fallback: the walk cycle's speed (percent of the width per second) x its period.
    var FALLBACK_STRIDE = 307.2;

    // strideOf(entry, cycle, depth, scale): the stride of a walk, design px per cycle. entry is the character's catalog entry
    // (its `walk.stride_px` is design px per cycle at depth 1 and scale 1), cycle the catalog's walk cycle, depth the mean
    // depth scale of the walk and scale the actor's own scale.
    function strideOf(entry, cycle, depth, scale) {
        var w = entry && entry.walk, base = w && w.stride_px > 0 ? w.stride_px : 0;
        if (!(base > 0) && cycle && cycle.speed > 0 && cycle.period > 0) base = cycle.speed / 100 * SM.stage.DESIGN_W * cycle.period;
        if (!(base > 0)) base = FALLBACK_STRIDE;
        return base * (depth > 0 ? depth : 1) * (scale > 0 ? scale : 1);
    }

    // planner({stage, cat, v3, f}): the walk geometry of a storyboard scene (beats.js). seconds(from, to) is the walk time of a
    // distance at the catalog speed, data(actor, from, to) the data of a walking interval (v3: its stride, at the mean depth
    // scale that seconds uses), enterSeconds(b) and exitSeconds(b, t0, actor) the v3 length of an enter or an exit,
    // clamp(seconds, 0.6, 2) x f. They read the geometry of the beats without their warnings: a position that does not
    // resolve falls back as the beat does.
    function planner(o) {
        var stage = o.stage, cat = o.cat, f = o.f;
        function meanDepth(from, to) { return (stage.depthScale(from.y, from.depth) + stage.depthScale(to.y, to.depth)) / 2; }
        function seconds(from, to) {
            var cyc = cat.cycles.walk, speed = cyc && cyc.speed > 0 ? cyc.speed : 12;
            var dx = to.x - from.x, dy = to.y - from.y, dist = Math.sqrt(dx * dx + dy * dy);
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * meanDepth(from, to)));
        }
        function data(a, from, to) {
            return o.v3 ? { stride: strideOf(cat.byId[a.character], cat.cycles.walk, meanDepth(from, to), a.baseScale) } : {};
        }
        function clamped(from, to) { return Math.min(2, Math.max(0.6, seconds(from, to))) * f; }
        function enterSeconds(b) {
            var to = stage.resolve(b.to) || stage.resolve('center'), d = b.from === 'door' ? stage.spot('door') : null, from;
            if (b.from === 'right' || (b.from === 'door' && !d)) from = { x: stage.offRight(), y: to.y };
            else if (d) from = { x: d.x, y: d.y };
            else from = { x: stage.offLeft(), y: to.y };
            from.depth = to.depth;
            return clamped(from, to);
        }
        function exitSeconds(b, t0, a) {
            var from = a ? { x: a.x.at(t0), y: a.y.at(t0), depth: a.depth } : { x: stage.offLeft(), y: stage.resolve('center').y };
            var to = (b.to ? stage.resolve(b.to) || stage.resolve('door') : null) || { x: stage.offRight(), y: from.y };
            return clamped(from, to);
        }
        return { seconds: seconds, data: data, enterSeconds: enterSeconds, exitSeconds: exitSeconds };
    }

    // intervalAt(entity, t): the walking interval (with a stride) that runs at t, or null.
    function intervalAt(entity, t) {
        var iv = entity && entity.walks ? entity.walks.active(t) : null;
        return iv && iv.data && iv.data.stride > 0 ? iv : null;
    }

    // cycles(entity, t): the cycles walked since the start of the walk running at t, |P(t) - P(t0)| / stride, or null.
    function cycles(entity, t) {
        var iv = intervalAt(entity, t);
        if (!iv) return null;
        var dx = entity.x.at(t) - entity.x.at(iv.t0), dy = entity.y.at(t) - entity.y.at(iv.t0);
        return Math.sqrt(dx * dx + dy * dy) / iv.data.stride;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1.
    function weight(entity, t) { return intervalAt(entity, t) ? 1 : 0; }

    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, intervalAt: intervalAt, cycles: cycles, weight: weight, phase: phase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: 343 passed, 0 failed; npm run check:ui

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-bundle-parts.js scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/beats.js ui/js/storymaker/codescene.js ui/js/storymaker/model-rig.js ui/js/storymaker/player.bundle.js ui/js/storymaker/render.js ui/js/storymaker/scene.js ui/js/storymaker/walk.js
git commit -m "storymaker: v3 walk clock: stride on walking intervals, walkCycles drives the legs"
```

### Task B4: walkWeight with start blend and a v3 settle; turning follows the weight

**Files:**
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/model-render.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/render.js`
- Modify: `ui/js/storymaker/walk.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near(s.walkCycles * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance at ' + at);
                assert.equal(s.walkWeight, 1);
            }
        }
    }
```

with:

```js
            for (const w of e.walks.list) for (let k = 0; k <= 8; k++) {
                const at = w.t0 + (w.t1 - w.t0) * k / 8 - (k === 8 ? 1e-9 : 0), s = SM.scene.evalEntity(e, at);
                near(s.walkCycles * w.data.stride, dist(e, w.t0, at), 1e-6, id + ' distance at ' + at);
                assert.ok(s.walkWeight >= 0 && s.walkWeight <= 1);
            }
        }
    }
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.6, walkWeight: 1 }), 3, pres);
    assert.notEqual(snap(), old);
});
```

with:

```js
    core.modelRig.apply(rig, state({ walkTime: 99, walkCycles: 7.6, walkWeight: 1 }), 3, pres);
    assert.notEqual(snap(), old);
});

check('walkWeight: rises over 0.18 s, stays 1 while the legs run, settles 1 to 0 over 0.35 s after the end; a new walk wins', () => {
    const out = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'wait', seconds: 3 }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear' }]));
    const bo = actor(out, 'bo'), [a, c] = bo.walks.list, ev = s => SM.scene.evalEntity(bo, s);
    near(ev(a.t0).walkWeight, 0, 1e-12, 'zero at the start');
    near(ev(a.t0 + 0.09).walkWeight, 0.5, 1e-9, 'half way through the start blend');
    near(ev(a.t0 + 0.18).walkWeight, 1, 1e-12); near(ev(a.t1 - 0.01).walkWeight, 1, 1e-12, 'no end blend inside the walk');
    near(ev(a.t1).walkWeight, 1, 1e-12, 'the settle starts at full weight');
    near(ev(a.t1 + 0.175).walkWeight, 0.5, 1e-9, 'half way through the settle');
    near(ev(a.t1 + 0.35).walkWeight, 0, 1e-12); assert.equal(ev(a.t1 + 0.35).walkCycles, null, 'then the clock is gone');
    let last = 1;
    for (let k = 0; k <= 35; k++) { const w = ev(a.t1 + k * 0.01).walkWeight; assert.ok(w <= last + 1e-12); last = w; }
    // the cycle holds its phase at t1 while the actor stands
    const held = ev(a.t1).walkCycles;
    for (const dt of [0.05, 0.2, 0.34]) near(ev(a.t1 + dt).walkCycles, held, 1e-12, 'held phase');
    assert.ok(held > 0.5);
    assert.equal(ev(c.t0 - 0.5).walkWeight, 0, 'long after, the legs are idle');
    // a new walk inside the settle wins: its own clock, its own start blend
    const chain = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }, { do: 'walk', who: 'bo', to: 'right', ease: 'linear', delay: 0.15 }])), 'bo');
    const [w1, w2] = chain.walks.list;
    assert.ok(w2.t0 > w1.t1 && w2.t0 < w1.t1 + 0.35, 'the second walk starts inside the settle: ' + (w2.t0 - w1.t1));
    const e1 = SM.scene.evalEntity(chain, (w1.t1 + w2.t0) / 2), e2 = SM.scene.evalEntity(chain, w2.t0 + 0.05);
    near(e1.walkCycles, SM.scene.evalEntity(chain, w1.t1).walkCycles, 1e-12, 'still the first walk');
    near(e2.walkCycles * w2.data.stride, Math.hypot(chain.x.at(w2.t0 + 0.05) - chain.x.at(w2.t0), chain.y.at(w2.t0 + 0.05) - chain.y.at(w2.t0)), 1e-6, 'the new walk counts from its own start');
    assert.ok(e2.walkWeight < 0.5);
    // the settle adds no scene time
    const plain = compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }]));
    assert.equal(SM.scene.entityEnd(actor(plain, 'bo')), actor(plain, 'bo').walks.list[0].t1);
});

check('v3 turning follows the weight: the 2D view switches at 0.5, the 3D yaw is interpolated, the cycle blends with the idle', () => {
    const core = loadPlayer().StorymakerCore, cat = core.scene.indexCatalog(catalog), rc = { cat };
    const base = { pose: { a: 'stand', b: 'stand', u: 1 }, facing: 1, look: null, expression: 'neutral', phase: 0, gesture: null, mouth: null, walkTime: 0, walkCycles: 0.3 };
    const rs = w => core.render.rigState(Object.assign({}, base, { walkWeight: w }), 0, rc, {});
    assert.equal(rs(0.49).view, 'three_quarter'); assert.equal(rs(0.5).view, 'profile'); assert.equal(rs(0).walkWeight, 0);
    assert.equal(JSON.stringify(rs(0).offsets), JSON.stringify(core.render.rigState(Object.assign({}, base, { walkTime: null, walkCycles: null, walkWeight: 0 }), 0, rc, {}).offsets), 'weight 0 is the idle');
    assert.equal(rs(0.5).idleView, 'three_quarter');
    assert.ok(Math.abs(rs(0.5).offsets.upper_leg_l) < Math.abs(rs(1).offsets.upper_leg_l), 'half the amplitude');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: n/a (tests written with the code; the old walk-clock test had to accept the start blend)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/model-render.js`, replace:

```js
        instance.group.position.set(0,0,0);instance.group.rotation.set(0,0,0);instance.group.scale.setScalar(2/1.75);
        this.scene.updateMatrixWorld(true);
        var floor=SM.modelRig.apply(instance.rig,state,time,presentation,entity);instance.group.position.y=-floor;
        instance.group.rotation.y=(presentation.view==='front'?0:presentation.view==='profile'?Math.PI/2:.5)*(state.facing<0?-1:1);
        this.renderer.render(this.scene,this.camera);
        instance.ctx.clearRect(0,0,768,768);instance.ctx.drawImage(this.canvas,0,0);instance.texture.source.update();
        return instance;
```

with:

```js
        instance.group.position.set(0,0,0);instance.group.rotation.set(0,0,0);instance.group.scale.setScalar(2/1.75);
        this.scene.updateMatrixWorld(true);
        var floor=SM.modelRig.apply(instance.rig,state,time,presentation,entity);instance.group.position.y=-floor;
        var turn=function(view){return view==='front'?0:view==='profile'?Math.PI/2:.5;};
        // v3: the turn into and out of profile follows the walk weight; before, the view switches at once
        var yaw=presentation.walkWeight===undefined?turn(presentation.view):turn(presentation.idleView)+(Math.PI/2-turn(presentation.idleView))*presentation.walkWeight;
        instance.group.rotation.y=yaw*(state.facing<0?-1:1);
        this.renderer.render(this.scene,this.camera);
        instance.ctx.clearRect(0,0,768,768);instance.ctx.drawImage(this.canvas,0,0);instance.texture.source.update();
        return instance;
```

In `ui/js/storymaker/render.js`, replace:

```js
        var bones = rg.lerpBones(poseA.bones, poseB.bones, u);
        var drop = rg.poseDrop(rig, poseA) * (1 - u) + rg.poseDrop(rig, poseB) * u;
        var hands = u >= 0.5 ? poseB.hands : poseA.hands;
        // v3: the legs follow the distance (walkCycles), not the time; without v3 walkTime drives the cycle as before
        var clock = st.walkCycles !== null && st.walkCycles !== undefined;
        var walking = clock ? st.walkWeight > 0 : st.walkTime !== null && st.walkTime !== undefined;
        var cyc = walking ? cat.cycles.walk : cat.cycles.idle;
        var cd = cyc ? rg.sampleKeys(cyc.keys, clock && walking ? SM.walk.phase(st.walkCycles) : rg.cyclePhase(cyc, walking ? st.walkTime : t + st.phase)) : { bones: {}, offset_y: 0 };
        var gd = { bones: {}, offset_y: 0 }, gestureHands = null;
        if (st.gesture) {
            var ge = cat.gestures[st.gesture.name];
```

with:

```js
        var bones = rg.lerpBones(poseA.bones, poseB.bones, u);
        var drop = rg.poseDrop(rig, poseA) * (1 - u) + rg.poseDrop(rig, poseB) * u;
        var hands = u >= 0.5 ? poseB.hands : poseA.hands;
        // v3: the legs follow the distance (walkCycles) and blend in and out with walkWeight (idle cycle <-> walk cycle); without
        // v3 walkTime drives the cycle as before
        var clock = st.walkCycles !== null && st.walkCycles !== undefined, ww = clock ? st.walkWeight : 0, none = { bones: {}, offset_y: 0 };
        var walking = clock ? ww > 0 : st.walkTime !== null && st.walkTime !== undefined;
        var cyc = walking ? cat.cycles.walk : cat.cycles.idle;
        var cd = cyc ? rg.sampleKeys(cyc.keys, clock && walking ? SM.walk.phase(st.walkCycles) : rg.cyclePhase(cyc, walking ? st.walkTime : t + st.phase)) : none;
        if (clock && walking && ww < 1) {
            var ci = cat.cycles.idle ? rg.sampleKeys(cat.cycles.idle.keys, rg.cyclePhase(cat.cycles.idle, t + st.phase)) : none;
            cd = { bones: rg.lerpBones(ci.bones, cd.bones, ww), offset_y: (ci.offset_y || 0) * (1 - ww) + (cd.offset_y || 0) * ww };
        }
        var gd = { bones: {}, offset_y: 0 }, gestureHands = null;
        if (st.gesture) {
            var ge = cat.gestures[st.gesture.name];
```

In `ui/js/storymaker/render.js`, replace:

```js
        var handsOut = {};
        if (hands) { if (hands.l) handsOut.l = hands.l; if (hands.r) handsOut.r = hands.r; }
        if (gestureHands) { if (gestureHands.l) handsOut.l = gestureHands.l; if (gestureHands.r) handsOut.r = gestureHands.r; }
        var view = walking ? 'profile' : (st.look === 'camera' ? 'front' : (poseB.view || 'three_quarter'));
        var expr = cat.expressions[st.expression] || cat.expressions.neutral || {};
        return {
            expression: st.expression,
            basePoseBones: bones,
            view: view, offsets: rg.addBones(bones, cd.bones, gd.bones), hands: handsOut, expr: expr,
            mouth: st.mouth || null, blink: ((t + st.phase * 3) % 3.6) < 0.12,
            offsetY: drop + (cd.offset_y || 0) + (gd.offset_y || 0)
        };
    }

    function drawActor(ctx, st, t, rc, stage, Mv) {
```

with:

```js
        var handsOut = {};
        if (hands) { if (hands.l) handsOut.l = hands.l; if (hands.r) handsOut.r = hands.r; }
        if (gestureHands) { if (gestureHands.l) handsOut.l = gestureHands.l; if (gestureHands.r) handsOut.r = gestureHands.r; }
        var idleView = st.look === 'camera' ? 'front' : (poseB.view || 'three_quarter');
        // v3: the 2D rig turns into profile at weight 0.5; the 3D renderer interpolates its rotation from idleView by walkWeight
        var view = walking && !(clock && ww < 0.5) ? 'profile' : idleView;
        var expr = cat.expressions[st.expression] || cat.expressions.neutral || {};
        var out = {
            expression: st.expression,
            basePoseBones: bones,
            view: view, offsets: rg.addBones(bones, cd.bones, gd.bones), hands: handsOut, expr: expr,
            mouth: st.mouth || null, blink: ((t + st.phase * 3) % 3.6) < 0.12,
            offsetY: drop + (cd.offset_y || 0) + (gd.offset_y || 0)
        };
        if (clock) { out.walkWeight = ww; out.idleView = idleView; }
        return out;
    }

    function drawActor(ctx, st, t, rc, stage, Mv) {
```

In `ui/js/storymaker/walk.js`, replace:

```js
        return { seconds: seconds, data: data, enterSeconds: enterSeconds, exitSeconds: exitSeconds };
    }

    // intervalAt(entity, t): the walking interval (with a stride) that runs at t, or null.
    function intervalAt(entity, t) {
        var iv = entity && entity.walks ? entity.walks.active(t) : null;
        return iv && iv.data && iv.data.stride > 0 ? iv : null;
    }

    // cycles(entity, t): the cycles walked since the start of the walk running at t, |P(t) - P(t0)| / stride, or null.
    function cycles(entity, t) {
        var iv = intervalAt(entity, t);
        if (!iv) return null;
        var dx = entity.x.at(t) - entity.x.at(iv.t0), dy = entity.y.at(t) - entity.y.at(iv.t0);
        return Math.sqrt(dx * dx + dy * dy) / iv.data.stride;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1.
    function weight(entity, t) { return intervalAt(entity, t) ? 1 : 0; }

    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, intervalAt: intervalAt, cycles: cycles, weight: weight, phase: phase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

with:

```js
        return { seconds: seconds, data: data, enterSeconds: enterSeconds, exitSeconds: exitSeconds };
    }

    var START = 0.18;    // seconds: the weight of a walk rises over its first START seconds
    var SETTLE = 0.35;   // seconds: after the end of a walk the weight falls to 0 over SETTLE seconds while the actor stands

    function smooth(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
    function hasStride(iv) { return iv.data && iv.data.stride > 0; }

    // walkAt(entity, t): the walk that shapes the legs at t, {iv, settling}, or null. A walking interval that runs at t wins,
    // also over a settle that is still falling. Otherwise it is the walk that ended last, while it is less than SETTLE ago.
    function walkAt(entity, t) {
        if (!entity || !entity.walks) return null;
        var iv = entity.walks.active(t);
        if (iv && hasStride(iv)) return { iv: iv, settling: false };
        var list = entity.walks.list, best = null;
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (hasStride(it) && t >= it.t1 && t < it.t1 + SETTLE && (!best || it.t1 >= best.t1)) best = it;
        }
        return best ? { iv: best, settling: true } : null;
    }

    // distance(entity, iv, t): the way from the start of the walk, |P(t) - P(t0)|, read from the actor's own tracks.
    function distance(entity, iv, t) {
        var dx = entity.x.at(t) - entity.x.at(iv.t0), dy = entity.y.at(t) - entity.y.at(iv.t0);
        return Math.sqrt(dx * dx + dy * dy);
    }

    // cycles(entity, t): the cycles walked since the start of the walk, |P(t) - P(t0)| / stride, or null when no walk shapes
    // the legs at t. While the actor settles after the walk, the cycle holds its phase at t1.
    function cycles(entity, t) {
        var w = walkAt(entity, t);
        return w ? distance(entity, w.iv, w.settling ? w.iv.t1 : t) / w.iv.data.stride : null;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1. It rises over the first START seconds of a walk, stays 1,
    // and falls to 0 over SETTLE seconds after the walk. The end of a walk has no blend of its own in the walk.
    function weight(entity, t) {
        var w = walkAt(entity, t);
        if (!w) return 0;
        var iv = w.iv, rise = function (at) { return smooth((at - iv.t0) / START); };
        return w.settling ? rise(iv.t1) * (1 - smooth((t - iv.t1) / SETTLE)) : rise(t);
    }

    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, walkAt: walkAt, START: START, SETTLE: SETTLE, cycles: cycles, weight: weight, phase: phase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs)`
Expected: 345 passed, 0 failed; npm run check:ui

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/model-render.js ui/js/storymaker/player.bundle.js ui/js/storymaker/render.js ui/js/storymaker/walk.js
git commit -m "storymaker: walkWeight with start blend and a v3 settle; turning follows the weight"
```

### Task B5: measured walk (stride_px, contacts) for the three 3D characters

**Files:**
- Modify: `assets/storymaker/lib/model-characters.mjs`
- Modify: `assets/storymaker/lib/raster-catalog.mjs`
- Modify: `assets/storymaker/lib/raster-validate.mjs`
- Modify: `assets/storymaker/test/catalog.test.mjs`
- Create: `scripts/measure-storymaker-walk.mjs`
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/img/storymaker/catalog.json` (generated)

- [ ] **Step 1: Write the failing test**

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  assert.ok(validateRasterOutputs(built).some(p=>p.includes('Unlisted model: char.hoodie')));
  built.entries[0].aliases.push('char.professor');
  assert.ok(validateRasterOutputs(built).some(p=>p.includes('Duplicate entry: char.professor')));

});
```

with:

```js
  assert.ok(validateRasterOutputs(built).some(p=>p.includes('Unlisted model: char.hoodie')));
  built.entries[0].aliases.push('char.professor');
  assert.ok(validateRasterOutputs(built).some(p=>p.includes('Duplicate entry: char.professor')));
  // walk (stride_px design px per cycle at depth 1, two ascending clip phases): the three model characters carry it
  const punk=built.entries.find(e=>e.id==='char.punk');
  assert.ok(['hoodie','professor','punk'].every(id=>built.entries.find(e=>e.id==='char.'+id).walk.contacts.length===2));
  for(const walk of [{stride_px:313,contacts:[0.6,0.2]},{stride_px:5,contacts:[0.2,0.6]},{stride_px:313,contacts:[0.2,1]},{stride_px:313,contacts:[0.2,0.6],speed:1}]){
    punk.walk=walk;assert.ok(validateRasterOutputs(built).some(p=>p.includes('Invalid walk: char.punk')),JSON.stringify(walk));
  }

});
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    // the speed of the legs stays today's: a linear walk at the default speed makes one cycle per second (decision 9)
    const lin = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }])), 'bo'), w = lin.walks.list[0];
    for (const k of [0.25, 0.5, 0.9]) near(SM.scene.evalEntity(lin, w.t0 + (w.t1 - w.t0) * k).walkCycles, (w.t1 - w.t0) * k, 1e-6, 'one cycle per second at k=' + k);
    // the stride is the catalog's cycle (16 % of 1920 px x 1 s = 307.2 px) at the mean depth scale of the walk
    assert.ok(w.data.stride > 150 && w.data.stride <= 307.2, 'stride ' + w.data.stride);
    // ramp: the legs stand at both ends of the walk and run faster in between
    const ramp = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }])), 'bo'), r = ramp.walks.list[0], d = r.t1 - r.t0;
    const c = k => SM.scene.evalEntity(ramp, r.t0 + d * k).walkCycles;
```

with:

```js
    // the speed of the legs stays today's: a linear walk at the default speed makes one cycle per second (decision 9)
    const lin = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }])), 'bo'), w = lin.walks.list[0];
    for (const k of [0.25, 0.5, 0.9]) near(SM.scene.evalEntity(lin, w.t0 + (w.t1 - w.t0) * k).walkCycles, (w.t1 - w.t0) * k, 1e-6, 'one cycle per second at k=' + k);
    // the stride is the character's walk.stride_px at the mean depth scale of the walk; without it the cycle's 16 % of 1920 px x 1 s
    const withWalk = JSON.parse(JSON.stringify(catalog)), char = withWalk.entries.find(e => e.id === 'char.office-woman-1');
    assert.equal(char.walk, undefined, 'the mini catalog has no walk field: the fallback applies above');
    char.walk = { stride_px: 200, contacts: [0.1, 0.6] };
    const own = actor(SM.compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }]), {}, withWalk), 'bo').walks.list[0].data.stride;
    const cyc = catalog.entries.find(e => e.id === 'cycle.walk'), cycle = cyc.speed / 100 * 1920 * cyc.period;
    near(own / w.data.stride, 200 / cycle, 1e-9, 'the character walk.stride_px replaces the cycle fallback at the same depth');
    assert.ok(w.data.stride / cycle > 0.6 && w.data.stride / cycle <= 1.05, 'fallback: the cycle speed x 1920 x period at the mean depth scale ' + w.data.stride / cycle);
    // ramp: the legs stand at both ends of the walk and run faster in between
    const ramp = actor(compile(film('v3', [{ do: 'walk', who: 'bo', to: 'left' }])), 'bo'), r = ramp.walks.list[0], d = r.t1 - r.t0;
    const c = k => SM.scene.evalEntity(ramp, r.t0 + d * k).walkCycles;
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    assert.equal(rs(0.5).idleView, 'three_quarter');
    assert.ok(Math.abs(rs(0.5).offsets.upper_leg_l) < Math.abs(rs(1).offsets.upper_leg_l), 'half the amplitude');
});
```

with:

```js
    assert.equal(rs(0.5).idleView, 'three_quarter');
    assert.ok(Math.abs(rs(0.5).offsets.upper_leg_l) < Math.abs(rs(1).offsets.upper_leg_l), 'half the amplitude');
});

const real = readJSON('ui/img/storymaker/catalog.json');
check('the three 3D characters carry a measured walk (stride_px, two contacts) in the catalog', () => {
    for (const id of ['hoodie', 'professor', 'punk']) {
        const w = real.entries.find(e => e.id === 'char.' + id).walk;
        assert.ok(w.stride_px >= 200 && w.stride_px <= 400, id + ' stride ' + w.stride_px);
        assert.ok(w.contacts.length === 2 && w.contacts[0] >= 0 && w.contacts[0] < w.contacts[1] && w.contacts[1] < 1, id + ' contacts');
    }
    assert.equal(SM.walk.strideOf(real.entries.find(e => e.id === 'char.hoodie'), { speed: 16, period: 1 }, 0.5, 2), 313);
    near(SM.walk.strideOf({}, { speed: 16, period: 1 }, 1, 1), 307.2, 1e-9);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs); node --test assets/storymaker/test/*.test.mjs (catalog.test.mjs)`
Expected: n/a (generated catalog; the measurement had no earlier value to fail against)

- [ ] **Step 3: Implement**

In `assets/storymaker/lib/model-characters.mjs`, replace:

```js
export const MODEL_CHARACTERS = [
  { id: 'hoodie', aliases: ['office-man-1','student-1','nurse-1','schoolboy-1'], tags: ['student','friendly','technology','young','male'] },
  { id: 'professor', aliases: ['senior-man-1','scientist-1','senior-woman-1'], tags: ['teacher','science','learning','senior','male'] },
  { id: 'punk', aliases: ['office-woman-1','it-tech-1','teacher-1','doctor-1','craftswoman-1'], tags: ['woman','technology','creative','presenter'] }
];
export const MODEL_NAMES = {
  'char.hoodie': ['Hoodie','Hoodie','Hoodie','Χούντι','Hoodie','Hoodie','Hoodie','हुडी','Hoodie','フーディー','Hoodie','Hoodie','Hoodie','Hoodie','Hoodie','胡迪'],
```

with:

```js
// walk: the walk-happy clip as the player draws it, measured by scripts/measure-storymaker-walk.mjs.
//   stride_px  design px that the ground moves per clip cycle at depth 1 and scale 1 (what keeps a stance sole planted)
//   contacts   the clip phases (0..1) at which the two feet first reach the ground
// A character without `walk` uses the walk cycle's speed x period and the contacts [0, 0.5].
export const MODEL_CHARACTERS = [
  { id: 'hoodie', aliases: ['office-man-1','student-1','nurse-1','schoolboy-1'], tags: ['student','friendly','technology','young','male'], walk: { stride_px: 313, contacts: [0.22, 0.75] } },
  { id: 'professor', aliases: ['senior-man-1','scientist-1','senior-woman-1'], tags: ['teacher','science','learning','senior','male'], walk: { stride_px: 294, contacts: [0.23, 0.77] } },
  { id: 'punk', aliases: ['office-woman-1','it-tech-1','teacher-1','doctor-1','craftswoman-1'], tags: ['woman','technology','creative','presenter'], walk: { stride_px: 342, contacts: [0.05, 0.58] } }
];
export const MODEL_NAMES = {
  'char.hoodie': ['Hoodie','Hoodie','Hoodie','Χούντι','Hoodie','Hoodie','Hoodie','हुडी','Hoodie','フーディー','Hoodie','Hoodie','Hoodie','Hoodie','Hoodie','胡迪'],
```

In `assets/storymaker/lib/raster-catalog.mjs`, replace:

```js
    const rig={...legacy.rig,bodies:structuredClone(legacy.rig.bodies),variants:{},slots:[]};
    put('rig/human.json',rig); // Retained motion vocabulary and v1 project compatibility.
    for(const character of MODEL_CHARACTERS){
        const {id,aliases,tags}=character,model='models/'+id+'.glb',motions='models/'+id+'-motions.json';
        for(const file of [model,motions,'models/'+id+'-provenance.json'])put(file,fs.readFileSync(path.join(root,'assets/storymaker',file)));
        for(const name of ['NOTICE.txt','LICENSE-CC0.txt','LICENSE-MIT.txt'])put('models/'+id+'-'+name,fs.readFileSync(path.join(root,'ui/3d/pets',id,name)));
        const file='characters/'+id+'.json';
        put(file,{schema:'storymaker-character-3d/1',model,motions});
        const bitmap=decodePNG(fs.readFileSync(path.join(root,'ui/3d/pets',id,'thumbnail.png')));
        entries.push(entry('char.'+id,'character',{params:{...original('char.office-man-1').params},file,resources:[model,motions],aliases:aliases.map(a=>'char.'+a),tags:[...tags,...NAMES['char.'+id]],
            thumb:thumb('char.'+id,bitmap,[0,0,bitmap.width,bitmap.height]),usage_example:{character:'char.'+id}}));
    }
    for(const [pack,ids]of Object.entries(PROP_PACKS)){
```

with:

```js
    const rig={...legacy.rig,bodies:structuredClone(legacy.rig.bodies),variants:{},slots:[]};
    put('rig/human.json',rig); // Retained motion vocabulary and v1 project compatibility.
    for(const character of MODEL_CHARACTERS){
        const {id,aliases,tags,walk}=character,model='models/'+id+'.glb',motions='models/'+id+'-motions.json';
        for(const file of [model,motions,'models/'+id+'-provenance.json'])put(file,fs.readFileSync(path.join(root,'assets/storymaker',file)));
        for(const name of ['NOTICE.txt','LICENSE-CC0.txt','LICENSE-MIT.txt'])put('models/'+id+'-'+name,fs.readFileSync(path.join(root,'ui/3d/pets',id,name)));
        const file='characters/'+id+'.json';
        put(file,{schema:'storymaker-character-3d/1',model,motions});
        const bitmap=decodePNG(fs.readFileSync(path.join(root,'ui/3d/pets',id,'thumbnail.png')));
        entries.push(entry('char.'+id,'character',{params:{...original('char.office-man-1').params},file,resources:[model,motions],aliases:aliases.map(a=>'char.'+a),tags:[...tags,...NAMES['char.'+id]],...(walk?{walk:structuredClone(walk)}:{}),
            thumb:thumb('char.'+id,bitmap,[0,0,bitmap.width,bitmap.height]),usage_example:{character:'char.'+id}}));
    }
    for(const [pack,ids]of Object.entries(PROP_PACKS)){
```

In `assets/storymaker/lib/raster-validate.mjs`, replace:

```js
   check(e.resources.includes(d.model)&&e.resources.includes(d.motions),`Missing model dependencies: ${e.id}`);
   const motions=json(d.motions);check(motions.schema==='storymaker-model-motions/1',`Bad motion schema: ${e.id}`);
   for(const pose of entries.filter(e=>e.kind==='pose'))check(!!motions.poses[pose.name],`Missing model pose: ${e.id}/${pose.name}`);
   for(const alias of e.aliases||[]){check(/^char\.[a-z0-9-]+$/.test(alias)&&!ids.has(alias),`Invalid character alias: ${alias}`);ids.add(alias);}
  }
  if(e.kind==='prop')region(json(e.file).image,e.id);
```

with:

```js
   check(e.resources.includes(d.model)&&e.resources.includes(d.motions),`Missing model dependencies: ${e.id}`);
   const motions=json(d.motions);check(motions.schema==='storymaker-model-motions/1',`Bad motion schema: ${e.id}`);
   for(const pose of entries.filter(e=>e.kind==='pose'))check(!!motions.poses[pose.name],`Missing model pose: ${e.id}/${pose.name}`);
   if(e.walk!==undefined){const w=e.walk;check(w&&typeof w==='object'&&Object.keys(w).every(k=>k==='stride_px'||k==='contacts')&&Number.isFinite(w.stride_px)&&w.stride_px>=50&&w.stride_px<=1000&&Array.isArray(w.contacts)&&w.contacts.length===2&&w.contacts.every(c=>Number.isFinite(c)&&c>=0&&c<1)&&w.contacts[0]<w.contacts[1],`Invalid walk: ${e.id}`);}
   for(const alias of e.aliases||[]){check(/^char\.[a-z0-9-]+$/.test(alias)&&!ids.has(alias),`Invalid character alias: ${alias}`);ids.add(alias);}
  }
  if(e.kind==='prop')region(json(e.file).image,e.id);
```

Create `scripts/measure-storymaker-walk.mjs`:

```js
// Dev script: measures the walk of the 3D Storymaker characters for the catalog field `walk: {stride_px, contacts}`.
// It poses each model with the real player rig (SM.modelRig.apply, the v3 path that samples walk-happy at frac(walkCycles)
// of the clip) and reads the skinned sole vertices and the toe bones, so the numbers are what the renderer draws.
//   stride_px  design px per cycle at depth 1 and scale 1: the ground speed under a stance foot, times the clip length
//   contacts   the clip phases (0..1) at which each foot first reaches the ground of the frame (the lowest point of the
//              other foot, which the renderer pins to the floor), sorted
// Run: node scripts/measure-storymaker-walk.mjs [hoodie professor punk]   (DEBUG=1 prints sole and toe heights)
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from './pet-skeleton.mjs';
import { loadPlayer, readJSON, root } from './storymaker-test-support.mjs';

const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const quantile = (a, q) => a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
const STEPS = 480, CONTACT_EPS = 0.012;   // model units: the model is 1.75 tall
const core = loadPlayer({ StorymakerVendor: { THREE }, TextDecoder }).StorymakerCore;
const catalog = readJSON('ui/img/storymaker/catalog.json'), idx = core.scene.indexCatalog(catalog);
const humanRig = readJSON('ui/img/storymaker/' + catalog.rig.file.replace(/^\//, ''));

async function measure(id) {
    const { gltf } = await loadSkeleton(path.join(root, 'assets/storymaker/models/' + id + '.glb'));
    const rig = core.modelRig.create(gltf.scene, readJSON('assets/storymaker/models/' + id + '-motions.json'));
    const state = extra => Object.assign({ pose: { a: 'stand', b: 'stand', u: 1 }, walkTime: null, phase: 0, expression: 'neutral', facing: 1 }, extra);
    const pres = { view: 'profile', mouth: 'rest' }, v = new THREE.Vector3(), at = new THREE.Vector3();
    const world = p => { const m = p.mesh; v.fromBufferAttribute(m.geometry.attributes.position, p.index); m.applyBoneTransform(p.index, v).applyMatrix4(m.matrixWorld); return [v.x, v.y, v.z]; };
    core.modelRig.apply(rig, state({}), 0, pres);
    // rig.sole holds the lowest vertices of every skinned mesh; keep those that touch the floor in the standing pose (the shoes)
    const stand = rig.sole.map(world), lowest = Math.min(...stand.map(q => q[1]));
    const feetIdx = rig.sole.map((p, i) => i).filter(i => stand[i][1] < lowest + 0.03), side = stand.map(q => (q[0] > 0 ? 1 : 0));   // 1: the left foot
    const toe = ['DEF-toeR', 'DEF-toeL'].map(n => rig.bones.get(n));
    const frames = [];
    for (let k = 0; k < STEPS; k++) {
        core.modelRig.apply(rig, state({ walkCycles: k / STEPS, walkWeight: 1 }), 0, pres);
        const ys = [[], []];
        feetIdx.forEach(i => ys[side[i]].push(world(rig.sole[i])[1]));
        frames.push({ floor: Math.min(...ys[0], ...ys[1]), sole: ys.map(a => Math.min(...a)), toe: toe.map(o => { o.getWorldPosition(at); return [at.y, at.z]; }) });
    }
    if (process.env.DEBUG) frames.forEach((f, k) => k % 20 === 0 && console.log(k / STEPS, f.sole.map(h => (h - f.floor).toFixed(3)).join(' '), f.toe.map(t => t[0].toFixed(3)).join(' ')));
    // Stance speed: while a foot's sole lies on the ground of the frame and its ball (the toe bone) still moves back, the ground
    // moves under that foot at the toe's backward speed (the toe moves forward again in the push-off, which is left out). The
    // median over both feet is the stride; the quartile spread says how much the clip's feet slide.
    const rates = [], contacts = [];
    for (let foot = 0; foot < 2; foot++) {
        const gap = i => frames[(i + STEPS) % STEPS].sole[foot] - frames[(i + STEPS) % STEPS].floor;
        for (let k = 0; k < STEPS; k++) {
            if (gap(k - 1) >= CONTACT_EPS && gap(k) < CONTACT_EPS) contacts.push(k / STEPS);   // a touchdown
            const vz = (frames[(k + 1) % STEPS].toe[foot][1] - frames[(k + STEPS - 1) % STEPS].toe[foot][1]) / 2 * STEPS;
            if (gap(k) < CONTACT_EPS && vz < 0) rates.push(vz);
        }
    }
    const back = median(rates), spread = (quantile(rates, 0.75) - quantile(rates, 0.25)) / Math.abs(back);
    const body = core.rig.bodyOf(humanRig, (idx.byId['char.' + id].params || {}).body);
    // model units -> design px: the group scale 2/1.75, the 2.2-unit camera over 768 px, the 880/768 sprite matrix, the rig scale
    const px = Math.abs(back) * (2 / 1.75) * (768 / 2.2) * (880 / 768) * core.rig.scaleFor(humanRig, core.stage.DESIGN_H, 1, 1, body);
    return {
        id, stride_px: Math.round(px), contacts: contacts.sort((x, y) => x - y).map(c => Math.round(c * 100) / 100),
        modelStride: Math.round(-back * 1000) / 1000, spread: Math.round(spread * 100) / 100, stanceShare: Math.round(rates.length / STEPS / 2 * 100) / 100
    };
}

for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['hoodie', 'professor', 'punk']) console.log(JSON.stringify(await measure(id)));
```

- [ ] **Step 4: Rebuild the generated files**

Run: node scripts/build-storymaker-catalog.mjs, then node scripts/build-storymaker-catalog.mjs --check (git checkout LF-only phantom diffs of unchanged thumbs)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs); node --test assets/storymaker/test/*.test.mjs (catalog.test.mjs)`
Expected: 346 passed, 0 failed; catalog tests 17/17; build-storymaker-catalog --check up to date; npm run check:ui

- [ ] **Step 6: Commit**

```bash
git add assets/storymaker/lib/model-characters.mjs assets/storymaker/lib/raster-catalog.mjs assets/storymaker/lib/raster-validate.mjs assets/storymaker/test/catalog.test.mjs scripts/measure-storymaker-walk.mjs scripts/storymaker-tests/37-walk.mjs ui/img/storymaker/catalog.json
git commit -m "storymaker: measured walk (stride_px, contacts) for the three 3D characters"
```

### Task B6: footstep assets: 16 Kenney takes (wood, concrete, carpet, grass) as sfx.step-*

**Files:**
- Modify: `assets/storymaker/README.md`
- Modify: `assets/storymaker/lib/catalog.mjs`
- Modify: `assets/storymaker/lib/names.mjs`
- Modify: `assets/storymaker/lib/validate.mjs`
- Create: `assets/storymaker/sfx/step-carpet_1.wav`
- Create: `assets/storymaker/sfx/step-carpet_2.wav`
- Create: `assets/storymaker/sfx/step-carpet_3.wav`
- Create: `assets/storymaker/sfx/step-carpet_4.wav`
- Create: `assets/storymaker/sfx/step-concrete_1.wav`
- Create: `assets/storymaker/sfx/step-concrete_2.wav`
- Create: `assets/storymaker/sfx/step-concrete_3.wav`
- Create: `assets/storymaker/sfx/step-concrete_4.wav`
- Create: `assets/storymaker/sfx/step-grass_1.wav`
- Create: `assets/storymaker/sfx/step-grass_2.wav`
- Create: `assets/storymaker/sfx/step-grass_3.wav`
- Create: `assets/storymaker/sfx/step-grass_4.wav`
- Create: `assets/storymaker/sfx/step-wood_1.wav`
- Create: `assets/storymaker/sfx/step-wood_2.wav`
- Create: `assets/storymaker/sfx/step-wood_3.wav`
- Create: `assets/storymaker/sfx/step-wood_4.wav`
- Modify: `assets/storymaker/test/catalog.test.mjs`
- Modify: `assets/storymaker/test/sfx.test.mjs`
- Modify: `licences/THIRD_PARTY_LIBRARIES.md`
- Modify: `ui/img/storymaker/catalog.json` (generated)
- Create: `ui/img/storymaker/sfx/step-carpet_1.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-carpet_2.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-carpet_3.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-carpet_4.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-concrete_1.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-concrete_2.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-concrete_3.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-concrete_4.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-grass_1.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-grass_2.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-grass_3.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-grass_4.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-wood_1.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-wood_2.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-wood_3.wav` (generated)
- Create: `ui/img/storymaker/sfx/step-wood_4.wav` (generated)
- Modify: `ui/lang/storymaker_catalog/cs.json` (generated)
- Modify: `ui/lang/storymaker_catalog/da.json` (generated)
- Modify: `ui/lang/storymaker_catalog/de.json` (generated)
- Modify: `ui/lang/storymaker_catalog/el.json` (generated)
- Modify: `ui/lang/storymaker_catalog/en.json` (generated)
- Modify: `ui/lang/storymaker_catalog/es.json` (generated)
- Modify: `ui/lang/storymaker_catalog/fr.json` (generated)
- Modify: `ui/lang/storymaker_catalog/hi.json` (generated)
- Modify: `ui/lang/storymaker_catalog/it.json` (generated)
- Modify: `ui/lang/storymaker_catalog/ja.json` (generated)
- Modify: `ui/lang/storymaker_catalog/nl.json` (generated)
- Modify: `ui/lang/storymaker_catalog/no.json` (generated)
- Modify: `ui/lang/storymaker_catalog/pl.json` (generated)
- Modify: `ui/lang/storymaker_catalog/pt.json` (generated)
- Modify: `ui/lang/storymaker_catalog/sv.json` (generated)
- Modify: `ui/lang/storymaker_catalog/zh.json` (generated)

- [ ] **Step 1: Write the failing test**

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  assert.match(a.manifest.version, /^[0-9a-f]{12}$/);
  for (const text of a.files.values()) if (!Buffer.isBuffer(text)) assert.ok(!text.includes('\r'), 'LF only');
  // 105 phase 1 files, glyphs.json and 3 new thumbnails
  assert.equal(a.files.size, 134); // 109 after batch 2B plus 25 WAVs
});

test('versionOf hashes a Buffer raw and text LF-normalised, and sameOutput follows the same rule', () => {
```

with:

```js
  assert.match(a.manifest.version, /^[0-9a-f]{12}$/);
  for (const text of a.files.values()) if (!Buffer.isBuffer(text)) assert.ok(!text.includes('\r'), 'LF only');
  // 105 phase 1 files, glyphs.json and 3 new thumbnails
  assert.equal(a.files.size, 150); // 109 after batch 2B plus 41 WAVs
});

test('versionOf hashes a Buffer raw and text LF-normalised, and sameOutput follows the same rule', () => {
```

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  assert.deepEqual(byId['env.office'].variants, ['day', 'night']);
  assert.equal(byId['cycle.walk'].speed, 16);
  assert.equal(byId['cycle.idle'].speed, undefined);
  assert.equal(entries.length, 86); // 79 after batch 2B plus 7 sfx
});

test('the bubble and subtitle styles have size 0.042 and a name in 16 locales', () => {
```

with:

```js
  assert.deepEqual(byId['env.office'].variants, ['day', 'night']);
  assert.equal(byId['cycle.walk'].speed, 16);
  assert.equal(byId['cycle.idle'].speed, undefined);
  assert.equal(entries.length, 90); // 79 after batch 2B plus 11 sfx
});

test('the bubble and subtitle styles have size 0.042 and a name in 16 locales', () => {
```

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
test('the sfx entries follow the frozen shape', () => {
  const { entries, files } = buildOutputs();
  const sfx = entries.filter((e) => e.kind === 'sfx');
  // frozen catalog sfx entry: seven names, 4 + 4 + 4 + 3 + 2 + 2 + 6 = 25 takes
  assert.deepEqual(sfx.map((e) => [e.id, e.takes.length]), [['sfx.whoosh', 4], ['sfx.pop', 4], ['sfx.click', 4], ['sfx.ding', 3], ['sfx.success', 2], ['sfx.error', 2], ['sfx.typing', 6]]);
  const byId = Object.fromEntries(sfx.map((e) => [e.id, e]));
  assert.deepEqual(byId['sfx.typing'].pattern, { spacing_ms: [90, 140], default_duration_ms: 1200 });
  assert.equal(byId['sfx.typing'].hit, undefined);
```

with:

```js
test('the sfx entries follow the frozen shape', () => {
  const { entries, files } = buildOutputs();
  const sfx = entries.filter((e) => e.kind === 'sfx');
  // frozen catalog sfx entry: eleven names, 25 takes of seven plus 16 footstep takes
  assert.deepEqual(sfx.map((e) => [e.id, e.takes.length]), [['sfx.whoosh', 4], ['sfx.pop', 4], ['sfx.click', 4], ['sfx.ding', 3], ['sfx.success', 2], ['sfx.error', 2], ['sfx.typing', 6], ['sfx.step-wood', 4], ['sfx.step-concrete', 4], ['sfx.step-carpet', 4], ['sfx.step-grass', 4]]);
  for (const s of ['wood', 'concrete', 'carpet', 'grass']) { // Kenney recordings, hit without a dip
    const e = sfx.find((x) => x.id === 'sfx.step-' + s);
    assert.deepEqual(e.source, { kind: 'recording', basis: `Kenney Impact Sounds footstep_${s}_00N`, url: 'https://kenney.nl/assets/impact-sounds' });
    assert.equal(e.hit.dip_db, 0);
    assert.equal(e.align, 'peak');
  }
  const byId = Object.fromEntries(sfx.map((e) => [e.id, e]));
  assert.deepEqual(byId['sfx.typing'].pattern, { spacing_ms: [90, 140], default_duration_ms: 1200 });
  assert.equal(byId['sfx.typing'].hit, undefined);
```

In `assets/storymaker/test/sfx.test.mjs`, replace:

```js
// Task A1: the 25 source WAVs of the Storymaker sound effects and their provenance table.
// Run: node --test assets/storymaker/test/sfx.test.mjs

import test from 'node:test';
```

with:

```js
// Task A1: the 41 source WAVs of the Storymaker sound effects and their provenance table.
// Run: node --test assets/storymaker/test/sfx.test.mjs

import test from 'node:test';
```

In `assets/storymaker/test/sfx.test.mjs`, replace:

```js
const sfxDir = path.join(here, '..', 'sfx');
const readme = path.join(here, '..', 'README.md');

// Frozen catalog sfx entry: 4 + 4 + 4 + 3 + 2 + 2 + 6 = 25 takes.
const TAKES = { whoosh: 4, pop: 4, click: 4, ding: 3, success: 2, error: 2, typing: 6 };
const names = Object.entries(TAKES).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}_${i + 1}.wav`));

function wavFormat(buf) {
```

with:

```js
const sfxDir = path.join(here, '..', 'sfx');
const readme = path.join(here, '..', 'README.md');

// Frozen catalog sfx entry: 4 + 4 + 4 + 3 + 2 + 2 + 6 = 25 takes, plus 4 x 4 footstep takes.
const TAKES = { whoosh: 4, pop: 4, click: 4, ding: 3, success: 2, error: 2, typing: 6, 'step-wood': 4, 'step-concrete': 4, 'step-carpet': 4, 'step-grass': 4 };
const names = Object.entries(TAKES).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}_${i + 1}.wav`));

function wavFormat(buf) {
```

In `assets/storymaker/test/sfx.test.mjs`, replace:

```js

function readmeRows() {
  const rows = new Map();
  const pattern = /^\| `sfx\/([a-z]+_\d+\.wav)` \| (\d+) \| ([0-9a-f]{64}) \|\r?$/gm;
  for (const m of fs.readFileSync(readme, 'utf8').matchAll(pattern)) rows.set(m[1], { bytes: Number(m[2]), sha256: m[3] });
  return rows;
}

test('the folder holds the 25 takes as 48 kHz mono PCM16', () => {
  assert.equal(names.length, 25);
  assert.deepEqual(fs.readdirSync(sfxDir).sort(), [...names].sort());
  for (const name of names) {
    const f = wavFormat(fs.readFileSync(path.join(sfxDir, name)));
```

with:

```js

function readmeRows() {
  const rows = new Map();
  const pattern = /^\| `sfx\/([a-z-]+_\d+\.wav)` \| (\d+) \| ([0-9a-f]{64}) \|\r?$/gm;
  for (const m of fs.readFileSync(readme, 'utf8').matchAll(pattern)) rows.set(m[1], { bytes: Number(m[2]), sha256: m[3] });
  return rows;
}

test('the folder holds the 41 takes as 48 kHz mono PCM16', () => {
  assert.equal(names.length, 41);
  assert.deepEqual(fs.readdirSync(sfxDir).sort(), [...names].sort());
  for (const name of names) {
    const f = wavFormat(fs.readFileSync(path.join(sfxDir, name)));
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test assets/storymaker/test/catalog.test.mjs assets/storymaker/test/sfx.test.mjs; go test ./ui ./internal/storymaker -run catalog`
Expected: n/a (assets; the 41-take rows and 11-sound list fail without the files)

- [ ] **Step 3: Implement**

In `assets/storymaker/README.md`, replace:

```markdown

## Sound effects

`sfx/*.wav` holds 25 takes of seven sounds. They are not downloads. Each take was rendered once at development time with
earshot 0.4.0 (git 591fa3e, bank forge_v2r6+forge04r1+fit1+pluck1). `scripts/build-storymaker-catalog.mjs` copies them
to `ui/img/storymaker/sfx/` and never renders, so the build needs no Python. The committed WAV is the source of truth,
because earshot promises byte-identical renders only on the machine that made them.
```

with:

```markdown

## Sound effects

`sfx/*.wav` holds 41 takes of eleven sounds. They are not downloads. Each take was rendered once at development time with
earshot 0.4.0 (git 591fa3e, bank forge_v2r6+forge04r1+fit1+pluck1). `scripts/build-storymaker-catalog.mjs` copies them
to `ui/img/storymaker/sfx/` and never renders, so the build needs no Python. The committed WAV is the source of truth,
because earshot promises byte-identical renders only on the machine that made them.
```

In `assets/storymaker/README.md`, replace:

```markdown
| success | 2 | 1120 ms | onset | three `fit/bell/small_bell` layers: G7 at 0 ms (`dur` 0.8), B7 at 110 ms (`dur` 0.8), D8 at 220 ms (`dur` 0.9) | same recording as ding |
| error | 2 | 500 ms | onset | `pro_zip/down`, `dur` 0.5 | forge, code-made, no recording |
| typing | 6 | 277 to 337 ms | peak | `typing_key/thock`, one key per take | forge, code-made, no recording |

Take k, counted from 0, renders every layer on the bank seed of its sound plus k. A take that fails `sfx.check` renders
again on seed + 1000; this happened once each for `error_2` and `typing_3`. The bank fixes `vary` at 0.3 for all fits.
```

with:

```markdown
| success | 2 | 1120 ms | onset | three `fit/bell/small_bell` layers: G7 at 0 ms (`dur` 0.8), B7 at 110 ms (`dur` 0.8), D8 at 220 ms (`dur` 0.9) | same recording as ding |
| error | 2 | 500 ms | onset | `pro_zip/down`, `dur` 0.5 | forge, code-made, no recording |
| typing | 6 | 277 to 337 ms | peak | `typing_key/thock`, one key per take | forge, code-made, no recording |
| step-wood, step-concrete, step-carpet, step-grass | 4 each | 103 to 775 ms | peak | recording, converted (see Footsteps below) | Kenney "Impact Sounds" `footstep_<surface>_000` to `_003`, CC0 1.0, via skills/stickman/sfx of github.com/michxlai/stickman-skill |

Take k, counted from 0, renders every layer on the bank seed of its sound plus k. A take that fails `sfx.check` renders
again on seed + 1000; this happened once each for `error_2` and `typing_3`. The bank fixes `vary` at 0.3 for all fits.
```

In `assets/storymaker/README.md`, replace:

```markdown

Nobody has listened to this set. `error` reads synthetic (p_real 0.01) and `success` is uncertain (p_real 0.6).

`test/sfx.test.mjs` compares the files with this table.

| File | Bytes | SHA-256 |
```

with:

```markdown

Nobody has listened to this set. `error` reads synthetic (p_real 0.01) and `success` is uncertain (p_real 0.6).

### Footsteps

The 16 `step-*` takes are not rendered by earshot. They are Kenney "Impact Sounds" recordings (CC0, `sfx/CREDITS.txt` of the stickman-skill
repository), fetched once into a scratch folder, converted once with ffmpeg and a small throw-away script, and committed as WAV; nothing is
fetched at build or run time. Take n (1 to 4) is `footstep-<surface>-00<n-1>.ogg`. Recipe: decode to 48 kHz mono; trim leading silence to
10 ms before the first sample above 1 % of the peak and the tail after the last sample above 0.1 % of the peak plus 10 ms; 10 ms fade-out; gain
so that the loudest 50 ms (K-weighted, BS.1770) are -18 LUFS, then lower the gain if the sample peak would pass -1.5 dBFS (it does for 10 of
the 16: a footstep is a sharp transient, so they stay below -18 LUFS like the clicks); write PCM16. Onset is the first sample at 10 % (-20 dB)
of the peak, peak and impact are the largest sample (align peak).

`step-carpet_2.wav` and `step-carpet_3.wav` are byte-identical, because the upstream files `footstep-carpet-001.ogg` and `-002.ogg` are.
The `hit` of the step sounds is `{over_db: 4.5, dip_db: 0}`: `over_db` is borrowed from pop and must be confirmed by ear with earshot.

`test/sfx.test.mjs` compares the files with this table.

| File | Bytes | SHA-256 |
```

In `assets/storymaker/README.md`, replace:

```markdown
| `sfx/typing_4.wav` | 28696 | e54bcc3c5a8013f4a6381a37767e587afad0cf6ee98e97eb3d38e97af3be7ac3 |
| `sfx/typing_5.wav` | 26584 | e0a8bb52be6c30f4899241f615d35e1cb3dbd8eaecc581880d110097cb0f2280 |
| `sfx/typing_6.wav` | 29578 | 5545db8665c0e3d2328b0564ae40c0f11615292997ab3d2338d18eef66fb2ea5 |

## Verification
```

with:

```markdown
| `sfx/typing_4.wav` | 28696 | e54bcc3c5a8013f4a6381a37767e587afad0cf6ee98e97eb3d38e97af3be7ac3 |
| `sfx/typing_5.wav` | 26584 | e0a8bb52be6c30f4899241f615d35e1cb3dbd8eaecc581880d110097cb0f2280 |
| `sfx/typing_6.wav` | 29578 | 5545db8665c0e3d2328b0564ae40c0f11615292997ab3d2338d18eef66fb2ea5 |
| `sfx/step-wood_1.wav` | 25394 | 8debee120cfe8e9ce40150d3e9422572e99d61ec55ae9d99328e08a228deb6c7 |
| `sfx/step-wood_2.wav` | 23916 | 9ce9a30671ca15330340056ee41ddd639ab3efd7cbb75bff6a00d569daa7b237 |
| `sfx/step-wood_3.wav` | 23900 | f4c17642238199fe9f9de44b51932e2da3b55ed31ae361e89f71b5880cd0f338 |
| `sfx/step-wood_4.wav` | 23912 | d80adb46f9f26bda56e4582b03507e8e765cab416f83a482fdd4b668707ddb57 |
| `sfx/step-concrete_1.wav` | 9934 | 46db23fe6ede8b8373c51e04cde4d226f6d7a82d356dbeff937d8eeae139273a |
| `sfx/step-concrete_2.wav` | 10100 | cb41d4344ac991246ec2caeea4ae8b640b16c770705bf6bfea9786719917a197 |
| `sfx/step-concrete_3.wav` | 10594 | bc1ec9808bd9a36f8bf4d5eadf6ce773078b722216dd8ac7e182f7e6b45b5cc1 |
| `sfx/step-concrete_4.wav` | 10374 | 87fc5ac56b5507df33ecec3eda8132e7e824001fe2841237d4584af63685e508 |
| `sfx/step-carpet_1.wav` | 15184 | 6512f5019f1f5795ea0bd8dc0f8729d70678f050103798813157ed870c870cbe |
| `sfx/step-carpet_2.wav` | 13666 | 7cd3765871eadb3c51b120a7d4384c2a5ef3f782a47a66c5f0746c478b4b22f7 |
| `sfx/step-carpet_3.wav` | 13666 | 7cd3765871eadb3c51b120a7d4384c2a5ef3f782a47a66c5f0746c478b4b22f7 |
| `sfx/step-carpet_4.wav` | 13666 | 060d291789f71de37528f629cb413f4697a729ff20c72c54be330b89dda05b46 |
| `sfx/step-grass_1.wav` | 74414 | d7865e8618495a5138d703e7ffd483579c828a6f315e2d0a560a48e5a7984768 |
| `sfx/step-grass_2.wav` | 64432 | 25c5503f2687ada55e5521135b65159878ec82293a330ef23405fd0c51664121 |
| `sfx/step-grass_3.wav` | 66242 | ac4fa2894374ef816db313a9656d349c89fad14d3ba8a9a5c564eb5300dbeead |
| `sfx/step-grass_4.wav` | 64022 | 73f44e1ff7dbe3f69c4e1a80ac50de2758eca0228a9691b5238b763c36651909 |

## Verification
```

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
  return { id, kind, name, name_key: nameKey(id), tags, thumb: `thumbs/${id}.svg`, usage_example: usage, ...extra };
}

// The measured takes of assets/storymaker/sfx, copied from the render sheet (README, "Sound effects").
// One row per take: [dur_ms, onset_ms, peak_ms, impact_ms, l50_lufs, true_peak_dbtp]. impact_ms is the peak, or the onset with align "onset".
const SMALL_BELL = 'https://freesound.org/people/steffcaffrey/sounds/452379/';
const SFX = {
```

with:

```js
  return { id, kind, name, name_key: nameKey(id), tags, thumb: `thumbs/${id}.svg`, usage_example: usage, ...extra };
}

// The measured takes of assets/storymaker/sfx, copied from the render sheet (README, "Sound effects"). The four step-* sounds are
// Kenney recordings converted with the recipe in the README ("Footsteps"); their hit.over_db is a placeholder borrowed from pop.
// One row per take: [dur_ms, onset_ms, peak_ms, impact_ms, l50_lufs, true_peak_dbtp]. impact_ms is the peak, or the onset with align "onset".
const SMALL_BELL = 'https://freesound.org/people/steffcaffrey/sounds/452379/';
const SFX = {
```

In `assets/storymaker/lib/catalog.mjs`, replace:

```js
    source: { kind: 'forge', basis: 'earshot 0.4.0 typing_key/thock', url: '' },
    takes: [[336.5, 8.8, 13.5, 13.5, -18, -3.2], [311.5, 8.5, 12.5, 12.5, -18.33, -1.1], [308, 8, 12.5, 12.5, -18, -4.2], [298.5, 7.8, 12.5, 12.5, -18, -2.6], [276.5, 8, 11.5, 11.5, -19.03, -1], [307.6, 8, 12.5, 12.5, -19.21, -1.2]],
  },
};

function sfxEntry(name, s) {
```

with:

```js
    source: { kind: 'forge', basis: 'earshot 0.4.0 typing_key/thock', url: '' },
    takes: [[336.5, 8.8, 13.5, 13.5, -18, -3.2], [311.5, 8.5, 12.5, 12.5, -18.33, -1.1], [308, 8, 12.5, 12.5, -18, -4.2], [298.5, 7.8, 12.5, 12.5, -18, -2.6], [276.5, 8, 11.5, 11.5, -19.03, -1], [307.6, 8, 12.5, 12.5, -19.21, -1.2]],
  },
  'step-wood': {
    tags: ['footstep', 'step', 'wood'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_wood_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[264.1, 0.3, 2.6, 2.6, -18, -2.7], [248.7, 0.2, 3, 3, -18, -3.7], [248.5, 0.3, 3.4, 3.4, -18, -4], [248.6, 0.3, 2.2, 2.2, -18, -2]],
  },
  'step-concrete': {
    tags: ['footstep', 'step', 'concrete'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_concrete_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[103, 0.2, 1.1, 1.1, -20.01, -1.5], [104.8, 0.1, 0.9, 0.9, -21.45, -1.5], [109.9, 0.1, 1.1, 1.1, -21.48, -1.5], [107.6, 0.2, 1, 1, -20.53, -1.5]],
  },
  'step-carpet': {
    tags: ['footstep', 'step', 'carpet'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_carpet_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[157.7, 0.5, 4.9, 4.9, -20.14, -1.5], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.4, 2.9, 2.9, -18, -2.9], [141.9, 0.5, 5.1, 5.1, -20, -1.5]],
  },
  'step-grass': {
    tags: ['footstep', 'step', 'grass'], align: 'peak', hit: { over_db: 4.5, dip_db: 0 },
    source: { kind: 'recording', basis: 'Kenney Impact Sounds footstep_grass_00N', url: 'https://kenney.nl/assets/impact-sounds' },
    takes: [[774.7, 0.1, 0.9, 0.9, -20.14, -1.5], [670.7, 0.2, 1, 1, -19.3, -1.4], [689.6, 0.1, 1.1, 1.1, -19.85, -1.5], [666.4, 0.1, 0.9, 0.9, -20.55, -1.5]],
  },
};

function sfxEntry(name, s) {
```

In `assets/storymaker/lib/names.mjs`, replace:

```js
  'sfx.success': ['Úspěch', 'Succes', 'Erfolg', 'Επιτυχία', 'Success', 'Éxito', 'Réussite', 'सफलता', 'Successo', '成功音', 'Succes', 'Suksess', 'Sukces', 'Sucesso', 'Framgång', '成功音'],
  'sfx.error': ['Chyba', 'Fejl', 'Fehler', 'Σφάλμα', 'Error', 'Error', 'Erreur', 'त्रुटि', 'Errore', 'エラー音', 'Fout', 'Feil', 'Błąd', 'Erro', 'Fel', '错误音'],
  'sfx.typing': ['Psaní na klávesnici', 'Tastetryk', 'Tippen', 'Πληκτρολόγηση', 'Typing', 'Tecleo', 'Frappe au clavier', 'टाइपिंग', 'Digitazione', 'タイピング音', 'Typen', 'Tastetrykk', 'Pisanie na klawiaturze', 'Digitação', 'Tangentnedslag', '打字声'],
  // palettes
  'palette.sunny': ['Slunečná', 'Solrig', 'Sonnig', 'Ηλιόλουστη', 'Sunny', 'Soleada', 'Ensoleillée', 'धूप भरी', 'Soleggiata', 'サニー', 'Zonnig', 'Solfylt', 'Słoneczna', 'Ensolarada', 'Solig', '阳光'],
  'palette.calm': ['Klidná', 'Rolig', 'Ruhig', 'Ήρεμη', 'Calm', 'Tranquila', 'Calme', 'शांत', 'Calma', 'カーム', 'Rustig', 'Rolig', 'Spokojna', 'Calma', 'Lugn', '宁静'],
```

with:

```js
  'sfx.success': ['Úspěch', 'Succes', 'Erfolg', 'Επιτυχία', 'Success', 'Éxito', 'Réussite', 'सफलता', 'Successo', '成功音', 'Succes', 'Suksess', 'Sukces', 'Sucesso', 'Framgång', '成功音'],
  'sfx.error': ['Chyba', 'Fejl', 'Fehler', 'Σφάλμα', 'Error', 'Error', 'Erreur', 'त्रुटि', 'Errore', 'エラー音', 'Fout', 'Feil', 'Błąd', 'Erro', 'Fel', '错误音'],
  'sfx.typing': ['Psaní na klávesnici', 'Tastetryk', 'Tippen', 'Πληκτρολόγηση', 'Typing', 'Tecleo', 'Frappe au clavier', 'टाइपिंग', 'Digitazione', 'タイピング音', 'Typen', 'Tastetrykk', 'Pisanie na klawiaturze', 'Digitação', 'Tangentnedslag', '打字声'],
  'sfx.step-wood': ['Krok po dřevě', 'Fodtrin på træ', 'Schritt auf Holz', 'Βήμα σε ξύλο', 'Step on wood', 'Paso sobre madera', 'Pas sur du bois', 'लकड़ी पर कदम', 'Passo sul legno', '木の上の足音', 'Stap op hout', 'Skritt på tre', 'Krok na drewnie', 'Passo na madeira', 'Steg på trä', '木地板脚步声'],
  'sfx.step-concrete': ['Krok na betonu', 'Fodtrin på beton', 'Schritt auf Beton', 'Βήμα σε τσιμέντο', 'Step on concrete', 'Paso sobre hormigón', 'Pas sur du béton', 'कंक्रीट पर कदम', 'Passo sul cemento', 'コンクリートの足音', 'Stap op beton', 'Skritt på betong', 'Krok na betonie', 'Passo no concreto', 'Steg på betong', '水泥地脚步声'],
  'sfx.step-carpet': ['Krok po koberci', 'Fodtrin på tæppe', 'Schritt auf Teppich', 'Βήμα σε μοκέτα', 'Step on carpet', 'Paso sobre alfombra', 'Pas sur de la moquette', 'कालीन पर कदम', 'Passo sulla moquette', 'カーペットの足音', 'Stap op tapijt', 'Skritt på teppe', 'Krok na dywanie', 'Passo no tapete', 'Steg på matta', '地毯脚步声'],
  'sfx.step-grass': ['Krok po trávě', 'Fodtrin i græs', 'Schritt auf Gras', 'Βήμα σε γρασίδι', 'Step on grass', 'Paso sobre césped', 'Pas sur l\'herbe', 'घास पर कदम', 'Passo sull\'erba', '草の上の足音', 'Stap in gras', 'Skritt i gress', 'Krok na trawie', 'Passo na grama', 'Steg i gräs', '草地脚步声'],
  // palettes
  'palette.sunny': ['Slunečná', 'Solrig', 'Sonnig', 'Ηλιόλουστη', 'Sunny', 'Soleada', 'Ensoleillée', 'धूप भरी', 'Soleggiata', 'サニー', 'Zonnig', 'Solfylt', 'Słoneczna', 'Ensolarada', 'Solig', '阳光'],
  'palette.calm': ['Klidná', 'Rolig', 'Ruhig', 'Ήρεμη', 'Calm', 'Tranquila', 'Calme', 'शांत', 'Calma', 'カーム', 'Rustig', 'Rolig', 'Spokojna', 'Calma', 'Lugn', '宁静'],
```

In `assets/storymaker/lib/validate.mjs`, replace:

```js
  cycle: ['cycle.walk', 'cycle.idle'],
  text_style: ['text.title', 'text.caption', 'text.label'],
  transition: ['trans.cut', 'trans.fade', 'trans.slide-left', 'trans.wipe'],
  sfx: ['whoosh', 'pop', 'click', 'ding', 'success', 'error', 'typing'].map((n) => `sfx.${n}`),
};
const PREFIX = { character: 'char.', prop: 'prop.', environment: 'env.', pose: 'pose.', gesture: 'gesture.', expression: 'expr.', mouth: 'mouth.', cycle: 'cycle.', text_style: 'text.', transition: 'trans.', sfx: 'sfx.' };
const BONES = ['root', 'hips', 'torso', 'neck', 'head', 'upper_arm_l', 'lower_arm_l', 'upper_arm_r', 'lower_arm_r', 'upper_leg_l', 'lower_leg_l', 'upper_leg_r', 'lower_leg_r'];
```

with:

```js
  cycle: ['cycle.walk', 'cycle.idle'],
  text_style: ['text.title', 'text.caption', 'text.label'],
  transition: ['trans.cut', 'trans.fade', 'trans.slide-left', 'trans.wipe'],
  sfx: ['whoosh', 'pop', 'click', 'ding', 'success', 'error', 'typing', 'step-wood', 'step-concrete', 'step-carpet', 'step-grass'].map((n) => `sfx.${n}`),
};
const PREFIX = { character: 'char.', prop: 'prop.', environment: 'env.', pose: 'pose.', gesture: 'gesture.', expression: 'expr.', mouth: 'mouth.', cycle: 'cycle.', text_style: 'text.', transition: 'trans.', sfx: 'sfx.' };
const BONES = ['root', 'hips', 'torso', 'neck', 'head', 'upper_arm_l', 'lower_arm_l', 'upper_arm_r', 'lower_arm_r', 'upper_leg_l', 'lower_leg_l', 'upper_leg_r', 'lower_leg_r'];
```

In `licences/THIRD_PARTY_LIBRARIES.md`, replace:

```markdown
| Storymaker click takes, rendered with earshot 0.4.0 from a fit of "Plastic Clicks.flac" by qubodup | `assets/storymaker/sfx/click_*.wav`, `ui/img/storymaker/sfx/click_*.wav` | CC0 1.0 Universal | https://freesound.org/people/qubodup/sounds/167829/ |
| Storymaker ding and success takes, rendered with earshot 0.4.0 from a fit of "Small Bell #2" by steffcaffrey | `assets/storymaker/sfx/ding_*.wav`, `assets/storymaker/sfx/success_*.wav`, the same names in `ui/img/storymaker/sfx/` | CC0 1.0 Universal | https://freesound.org/people/steffcaffrey/sounds/452379/ |
| Storymaker pop, error and typing takes, code-made with earshot 0.4.0 forge sounds, no recording | `assets/storymaker/sfx/pop_*.wav`, `assets/storymaker/sfx/error_*.wav`, `assets/storymaker/sfx/typing_*.wav`, the same names in `ui/img/storymaker/sfx/` | earshot is MIT; the rights reading of rendered output is open, see `assets/storymaker/README.md` | earshot 0.4.0 (git 591fa3e) |
| System World ambience loop "Pontoon, marina" by Joseph SARDIN (`water`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/water.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/pontoon-marina-s1444.html |
| System World ambience loop "Wind in the Trees" by Joseph SARDIN (`leaves`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/leaves.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html |
| System World ambience loop "Birds in the City #1" by Joseph SARDIN (`birds`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/birds.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/birds-in-the-city-1-s3575.html |
```

with:

```markdown
| Storymaker click takes, rendered with earshot 0.4.0 from a fit of "Plastic Clicks.flac" by qubodup | `assets/storymaker/sfx/click_*.wav`, `ui/img/storymaker/sfx/click_*.wav` | CC0 1.0 Universal | https://freesound.org/people/qubodup/sounds/167829/ |
| Storymaker ding and success takes, rendered with earshot 0.4.0 from a fit of "Small Bell #2" by steffcaffrey | `assets/storymaker/sfx/ding_*.wav`, `assets/storymaker/sfx/success_*.wav`, the same names in `ui/img/storymaker/sfx/` | CC0 1.0 Universal | https://freesound.org/people/steffcaffrey/sounds/452379/ |
| Storymaker pop, error and typing takes, code-made with earshot 0.4.0 forge sounds, no recording | `assets/storymaker/sfx/pop_*.wav`, `assets/storymaker/sfx/error_*.wav`, `assets/storymaker/sfx/typing_*.wav`, the same names in `ui/img/storymaker/sfx/` | earshot is MIT; the rights reading of rendered output is open, see `assets/storymaker/README.md` | earshot 0.4.0 (git 591fa3e) |
| Storymaker footstep takes (wood, concrete, carpet, grass), converted with ffmpeg from Kenney "Impact Sounds" `footstep_*` as shipped in michxlai/stickman-skill | `assets/storymaker/sfx/step-*.wav`, `ui/img/storymaker/sfx/step-*.wav` | CC0 1.0 Universal | https://kenney.nl/assets/impact-sounds |
| System World ambience loop "Pontoon, marina" by Joseph SARDIN (`water`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/water.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/pontoon-marina-s1444.html |
| System World ambience loop "Wind in the Trees" by Joseph SARDIN (`leaves`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/leaves.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/forest-wind-in-the-trees-s0904.html |
| System World ambience loop "Birds in the City #1" by Joseph SARDIN (`birds`), cut and encoded with ffmpeg | `ui/3d/system-world/audio/birds.ogg` | CC0 1.0 Universal | https://bigsoundbank.com/birds-in-the-city-1-s3575.html |
```

- [ ] **Step 4: Add the binary files from the drafted commit**

The plan index describes how they were made (section "Footstep assets"). To take the exact bytes, run:

Binary `assets/storymaker/sfx/step-carpet_1.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 273d2c4a305b, 15184 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-carpet_1.wav > assets/storymaker/sfx/step-carpet_1.wav`
Binary `assets/storymaker/sfx/step-carpet_2.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 23d53c355fd4, 13666 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-carpet_2.wav > assets/storymaker/sfx/step-carpet_2.wav`
Binary `assets/storymaker/sfx/step-carpet_3.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 23d53c355fd4, 13666 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-carpet_3.wav > assets/storymaker/sfx/step-carpet_3.wav`
Binary `assets/storymaker/sfx/step-carpet_4.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 101586cddd73, 13666 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-carpet_4.wav > assets/storymaker/sfx/step-carpet_4.wav`
Binary `assets/storymaker/sfx/step-concrete_1.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 55c754809b0f, 9934 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-concrete_1.wav > assets/storymaker/sfx/step-concrete_1.wav`
Binary `assets/storymaker/sfx/step-concrete_2.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 42b4f7763cda, 10100 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-concrete_2.wav > assets/storymaker/sfx/step-concrete_2.wav`
Binary `assets/storymaker/sfx/step-concrete_3.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 80aa92bb3bf0, 10594 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-concrete_3.wav > assets/storymaker/sfx/step-concrete_3.wav`
Binary `assets/storymaker/sfx/step-concrete_4.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 6cc34e12f0db, 10374 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-concrete_4.wav > assets/storymaker/sfx/step-concrete_4.wav`
Binary `assets/storymaker/sfx/step-grass_1.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 8232c1ed341d, 74414 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-grass_1.wav > assets/storymaker/sfx/step-grass_1.wav`
Binary `assets/storymaker/sfx/step-grass_2.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob b0d865b77b1e, 64432 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-grass_2.wav > assets/storymaker/sfx/step-grass_2.wav`
Binary `assets/storymaker/sfx/step-grass_3.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 5f06b2933336, 66242 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-grass_3.wav > assets/storymaker/sfx/step-grass_3.wav`
Binary `assets/storymaker/sfx/step-grass_4.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 9e9630ea2e59, 64022 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-grass_4.wav > assets/storymaker/sfx/step-grass_4.wav`
Binary `assets/storymaker/sfx/step-wood_1.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob ea85195040a9, 25394 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-wood_1.wav > assets/storymaker/sfx/step-wood_1.wav`
Binary `assets/storymaker/sfx/step-wood_2.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 7f2c11219581, 23916 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-wood_2.wav > assets/storymaker/sfx/step-wood_2.wav`
Binary `assets/storymaker/sfx/step-wood_3.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob b566e6a3ab0e, 23900 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-wood_3.wav > assets/storymaker/sfx/step-wood_3.wav`
Binary `assets/storymaker/sfx/step-wood_4.wav` from `36ccac55935ee2f41530bd127154424e40f10f70` (blob 17793c6f309d, 23912 bytes): `git show 36ccac55935e:assets/storymaker/sfx/step-wood_4.wav > assets/storymaker/sfx/step-wood_4.wav`

- [ ] **Step 5: Rebuild the generated files**

Run: node scripts/build-storymaker-catalog.mjs, then node scripts/build-storymaker-catalog.mjs --check (git checkout LF-only phantom diffs of unchanged thumbs)

- [ ] **Step 6: Run the test and see it pass**

Run: `node --test assets/storymaker/test/catalog.test.mjs assets/storymaker/test/sfx.test.mjs; go test ./ui ./internal/storymaker -run catalog`
Expected: 19/19 asset tests; catalog Go tests ok; build-storymaker-catalog --check up to date

- [ ] **Step 7: Commit**

```bash
git add assets/storymaker/README.md assets/storymaker/lib/catalog.mjs assets/storymaker/lib/names.mjs assets/storymaker/lib/validate.mjs assets/storymaker/sfx/step-carpet_1.wav assets/storymaker/sfx/step-carpet_2.wav assets/storymaker/sfx/step-carpet_3.wav assets/storymaker/sfx/step-carpet_4.wav assets/storymaker/sfx/step-concrete_1.wav assets/storymaker/sfx/step-concrete_2.wav assets/storymaker/sfx/step-concrete_3.wav assets/storymaker/sfx/step-concrete_4.wav assets/storymaker/sfx/step-grass_1.wav assets/storymaker/sfx/step-grass_2.wav assets/storymaker/sfx/step-grass_3.wav assets/storymaker/sfx/step-grass_4.wav assets/storymaker/sfx/step-wood_1.wav assets/storymaker/sfx/step-wood_2.wav assets/storymaker/sfx/step-wood_3.wav assets/storymaker/sfx/step-wood_4.wav assets/storymaker/test/catalog.test.mjs assets/storymaker/test/sfx.test.mjs licences/THIRD_PARTY_LIBRARIES.md ui/img/storymaker/catalog.json ui/img/storymaker/sfx/step-carpet_1.wav ui/img/storymaker/sfx/step-carpet_2.wav ui/img/storymaker/sfx/step-carpet_3.wav ui/img/storymaker/sfx/step-carpet_4.wav ui/img/storymaker/sfx/step-concrete_1.wav ui/img/storymaker/sfx/step-concrete_2.wav ui/img/storymaker/sfx/step-concrete_3.wav ui/img/storymaker/sfx/step-concrete_4.wav ui/img/storymaker/sfx/step-grass_1.wav ui/img/storymaker/sfx/step-grass_2.wav ui/img/storymaker/sfx/step-grass_3.wav ui/img/storymaker/sfx/step-grass_4.wav ui/img/storymaker/sfx/step-wood_1.wav ui/img/storymaker/sfx/step-wood_2.wav ui/img/storymaker/sfx/step-wood_3.wav ui/img/storymaker/sfx/step-wood_4.wav ui/lang/storymaker_catalog/cs.json ui/lang/storymaker_catalog/da.json ui/lang/storymaker_catalog/de.json ui/lang/storymaker_catalog/el.json ui/lang/storymaker_catalog/en.json ui/lang/storymaker_catalog/es.json ui/lang/storymaker_catalog/fr.json ui/lang/storymaker_catalog/hi.json ui/lang/storymaker_catalog/it.json ui/lang/storymaker_catalog/ja.json ui/lang/storymaker_catalog/nl.json ui/lang/storymaker_catalog/no.json ui/lang/storymaker_catalog/pl.json ui/lang/storymaker_catalog/pt.json ui/lang/storymaker_catalog/sv.json ui/lang/storymaker_catalog/zh.json
git commit -m "storymaker: footstep assets: 16 Kenney takes (wood, concrete, carpet, grass) as sfx.step-*"
```

### Task B7: surface on environments (carpet, wood, concrete, grass; none for abstract-tech and board)

**Files:**
- Modify: `assets/storymaker/lib/raster-catalog.mjs`
- Modify: `assets/storymaker/lib/raster-validate.mjs`
- Modify: `assets/storymaker/test/catalog.test.mjs`
- Modify: `ui/img/storymaker/catalog.json` (generated)

- [ ] **Step 1: Write the failing test**

In `assets/storymaker/test/catalog.test.mjs`, replace:

```js
  for(const walk of [{stride_px:313,contacts:[0.6,0.2]},{stride_px:5,contacts:[0.2,0.6]},{stride_px:313,contacts:[0.2,1]},{stride_px:313,contacts:[0.2,0.6],speed:1}]){
    punk.walk=walk;assert.ok(validateRasterOutputs(built).some(p=>p.includes('Invalid walk: char.punk')),JSON.stringify(walk));
  }

});
```

with:

```js
  for(const walk of [{stride_px:313,contacts:[0.6,0.2]},{stride_px:5,contacts:[0.2,0.6]},{stride_px:313,contacts:[0.2,1]},{stride_px:313,contacts:[0.2,0.6],speed:1}]){
    punk.walk=walk;assert.ok(validateRasterOutputs(built).some(p=>p.includes('Invalid walk: char.punk')),JSON.stringify(walk));
  }
  // surface (the floor of an environment, for the footsteps): carpet, wood, concrete or grass; env.abstract-tech and env.board have none
  assert.deepEqual(Object.fromEntries(built.entries.filter(e=>e.kind==='environment').map(e=>[e.id,e.surface])),{'env.plain-stage':'wood','env.office':'carpet','env.home-office':'wood','env.abstract-tech':undefined,'env.server-room':'concrete','env.classroom':'wood','env.laboratory':'concrete','env.workshop':'concrete','env.medical-office':'concrete','env.living-room':'wood','env.city-street':'concrete','env.park':'grass','env.board':undefined});
  assert.ok(!('surface' in built.entries.find(e=>e.id==='env.board'))&&!('surface' in built.entries.find(e=>e.id==='env.abstract-tech')));
  const office=built.entries.find(e=>e.id==='env.office');
  for(const surface of ['marble','',null,7]){office.surface=surface;assert.ok(validateRasterOutputs(built).some(p=>p.includes('Invalid surface: env.office')),String(surface));}
  delete office.surface;assert.ok(!validateRasterOutputs(built).some(p=>p.includes('Invalid surface')));
  office.surface='carpet';

});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node --test assets/storymaker/test/catalog.test.mjs (surface table and refused values in the raster validator test)`
Expected: the surface table assertion failed with every environment surface undefined

- [ ] **Step 3: Implement**

In `assets/storymaker/lib/raster-catalog.mjs`, replace:

```js
}
export const CHARACTER_IDS=MODEL_CHARACTERS.map(c=>c.id);
export const ENVIRONMENT_IDS=['plain-stage','office','home-office','abstract-tech','server-room','classroom','laboratory','workshop','medical-office','living-room','city-street','park'];
export function buildRasterOutputs({prototype=false}={}){
    const legacy=buildOutputs(),files=new Map(), images=new Map(),entries=[];
    const put=(name,value)=>files.set(name,Buffer.isBuffer(value)?value:JSON.stringify(value)+'\n');
```

with:

```js
}
export const CHARACTER_IDS=MODEL_CHARACTERS.map(c=>c.id);
export const ENVIRONMENT_IDS=['plain-stage','office','home-office','abstract-tech','server-room','classroom','laboratory','workshop','medical-office','living-room','city-street','park'];
// The floor an environment has for the footsteps of v3 films; abstract-tech and board have none (silent).
export const SURFACES={office:'carpet','plain-stage':'wood','home-office':'wood',classroom:'wood','living-room':'wood','server-room':'concrete',laboratory:'concrete',workshop:'concrete','medical-office':'concrete','city-street':'concrete',park:'grass'};
export function buildRasterOutputs({prototype=false}={}){
    const legacy=buildOutputs(),files=new Map(), images=new Map(),entries=[];
    const put=(name,value)=>files.set(name,Buffer.isBuffer(value)?value:JSON.stringify(value)+'\n');
```

In `assets/storymaker/lib/raster-catalog.mjs`, replace:

```js
        // stage. The near-camera foreground layer of an environment moves its left pair of spots to the right of itself.
        const spots={...old.spots,...(FOREGROUND_SPOTS[id]||{})};
        const file=`environments/${id}.json`;put(file,{viewbox:[0,0,1920,1080],variants,tokens});
        entries.push(entry('env.'+id,'environment',{file,resources,thumb:thumb('env.'+id,day,[0,0,day.width,day.height]),spots,floor:old.floor,variants:['day','night'],aspects:old.aspects,usage_example:{environment:'env.'+id}}));
    }
    // env.board is a drawn environment: it has no bitmap, the player paints a calm board (light paper by day, dark slate by night)
    // behind full-frame blocks. It sits after the bitmap environments and is not part of ENVIRONMENT_IDS.
```

with:

```js
        // stage. The near-camera foreground layer of an environment moves its left pair of spots to the right of itself.
        const spots={...old.spots,...(FOREGROUND_SPOTS[id]||{})};
        const file=`environments/${id}.json`;put(file,{viewbox:[0,0,1920,1080],variants,tokens});
        entries.push(entry('env.'+id,'environment',{file,resources,thumb:thumb('env.'+id,day,[0,0,day.width,day.height]),spots,floor:old.floor,variants:['day','night'],aspects:old.aspects,...(SURFACES[id]?{surface:SURFACES[id]}:{}),usage_example:{environment:'env.'+id}}));
    }
    // env.board is a drawn environment: it has no bitmap, the player paints a calm board (light paper by day, dark slate by night)
    // behind full-frame blocks. It sits after the bitmap environments and is not part of ENVIRONMENT_IDS.
```

In `assets/storymaker/lib/raster-validate.mjs`, replace:

```js
   if(e.walk!==undefined){const w=e.walk;check(w&&typeof w==='object'&&Object.keys(w).every(k=>k==='stride_px'||k==='contacts')&&Number.isFinite(w.stride_px)&&w.stride_px>=50&&w.stride_px<=1000&&Array.isArray(w.contacts)&&w.contacts.length===2&&w.contacts.every(c=>Number.isFinite(c)&&c>=0&&c<1)&&w.contacts[0]<w.contacts[1],`Invalid walk: ${e.id}`);}
   for(const alias of e.aliases||[]){check(/^char\.[a-z0-9-]+$/.test(alias)&&!ids.has(alias),`Invalid character alias: ${alias}`);ids.add(alias);}
  }
  if(e.kind==='prop')region(json(e.file).image,e.id);
  if(e.kind==='environment'&&e.drawn==='board'){
   const d=json(e.file);check(e.id==='env.board'&&d.drawn==='board','Unknown drawn environment: '+e.id);
```

with:

```js
   if(e.walk!==undefined){const w=e.walk;check(w&&typeof w==='object'&&Object.keys(w).every(k=>k==='stride_px'||k==='contacts')&&Number.isFinite(w.stride_px)&&w.stride_px>=50&&w.stride_px<=1000&&Array.isArray(w.contacts)&&w.contacts.length===2&&w.contacts.every(c=>Number.isFinite(c)&&c>=0&&c<1)&&w.contacts[0]<w.contacts[1],`Invalid walk: ${e.id}`);}
   for(const alias of e.aliases||[]){check(/^char\.[a-z0-9-]+$/.test(alias)&&!ids.has(alias),`Invalid character alias: ${alias}`);ids.add(alias);}
  }
  if(e.surface!==undefined)check(e.kind==='environment'&&['carpet','wood','concrete','grass'].includes(e.surface),'Invalid surface: '+e.id);
  if(e.kind==='prop')region(json(e.file).image,e.id);
  if(e.kind==='environment'&&e.drawn==='board'){
   const d=json(e.file);check(e.id==='env.board'&&d.drawn==='board','Unknown drawn environment: '+e.id);
```

- [ ] **Step 4: Rebuild the generated files**

Run: node scripts/build-storymaker-catalog.mjs, then node scripts/build-storymaker-catalog.mjs --check (git checkout LF-only phantom diffs of unchanged thumbs)

- [ ] **Step 5: Run the test and see it pass**

Run: `node --test assets/storymaker/test/catalog.test.mjs (surface table and refused values in the raster validator test)`
Expected: 17/17 catalog tests; Go ui and internal/storymaker catalog tests ok; npm run test:storymaker 346 passed

- [ ] **Step 6: Commit**

```bash
git add assets/storymaker/lib/raster-catalog.mjs assets/storymaker/lib/raster-validate.mjs assets/storymaker/test/catalog.test.mjs ui/img/storymaker/catalog.json
git commit -m "storymaker: surface on environments (carpet, wood, concrete, grass; none for abstract-tech and board)"
```

### Task B8: footsteps: SM.walk.footfalls and sfx.step-<surface> events for v3 stories with auto_sfx

**Files:**
- Modify: `scripts/storymaker-tests/37-walk.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/walk.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from '../pet-skeleton.mjs';
import { loadPlayer, readJSON, root } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
```

with:

```js
import path from 'node:path';
import * as THREE from 'three';
import { loadSkeleton } from '../pet-skeleton.mjs';
import { loadPlayer, plain, readJSON, root } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near, catalog, firewall, bundleScene } = t;
```

In `scripts/storymaker-tests/37-walk.mjs`, replace:

```js
    assert.equal(SM.walk.strideOf(real.entries.find(e => e.id === 'char.hoodie'), { speed: 16, period: 1 }, 0.5, 2), 313);
    near(SM.walk.strideOf({}, { speed: 16, period: 1 }, 1, 1), 307.2, 1e-9);
});
```

with:

```js
    assert.equal(SM.walk.strideOf(real.entries.find(e => e.id === 'char.hoodie'), { speed: 16, period: 1 }, 0.5, 2), 313);
    near(SM.walk.strideOf({}, { speed: 16, period: 1 }, 1, 1), 307.2, 1e-9);
});

// ---- footsteps: SM.walk.footfalls and the step sounds of a v3 story with auto_sfx on a floor with a surface
function stepCatalog(surface, stride) {
    const c = JSON.parse(JSON.stringify(catalog));
    const env = c.entries.find(e => e.id === 'env.plain-stage');
    if (surface) env.surface = surface; else delete env.surface;
    const pop = c.entries.find(e => e.id === 'sfx.pop');
    for (const s of ['wood', 'concrete', 'carpet', 'grass']) {
        const e = JSON.parse(JSON.stringify(pop));
        Object.assign(e, { id: 'sfx.step-' + s, name: 'sfx.step-' + s, file: 'sfx/step-' + s + '_1.wav', impact_ms: 2.5, takes: [1, 2, 3, 4].map(n => ({ file: 'sfx/step-' + s + '_' + n + '.wav', dur_ms: 120, onset_ms: 0, peak_ms: n, impact_ms: n, l50_lufs: -18, true_peak_dbtp: -3 })) });
        c.entries.push(e);
    }
    c.entries.find(e => e.id === 'char.office-woman-1').walk = { stride_px: stride || 200, contacts: [0.1, 0.6] };
    return c;
}
const stepsOf = (out, id) => plain(out.report.audio_events).filter(e => e.kind === 'sfx' && e.ref.startsWith('sfx.step-') && (!id || e.ref === id));
const BO_WALK = [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear' }];

check('footfalls: strictly increasing, one per crossing of n + contact, at the right distance; none before t0 + 0.05 s', () => {
    const raw = stepCatalog('wood'), cat = SM.scene.indexCatalog(raw), out = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, raw);
    const bo = actor(out, 'bo'), iv = bo.walks.list[0], stride = iv.data.stride;
    const ff = SM.walk.footfalls(sceneOf(out), bo, iv, cat);
    const total = Math.hypot(bo.x.at(iv.t1) - bo.x.at(iv.t0), bo.y.at(iv.t1) - bo.y.at(iv.t0)) / stride;
    // a linear walk covers `total` cycles evenly: the contact at cycle n + c falls at t0 + (n + c) / total x (t1 - t0)
    const expect = []; for (let n = 0; n <= total; n++) for (const c of [0.1, 0.6]) if (n + c <= total && iv.t0 + (n + c) / total * (iv.t1 - iv.t0) > iv.t0 + 0.05) expect.push(n + c);
    assert.ok(expect.length >= 4, 'the walk has several steps: ' + expect.length);
    assert.equal(ff.length, expect.length);
    ff.forEach((f, i) => {
        assert.equal(f.k, i);
        if (i) assert.ok(f.t > ff[i - 1].t);
        assert.ok(f.t > iv.t0 + 0.05 && f.t <= iv.t1 + 1e-9);
        near(Math.hypot(bo.x.at(f.t) - bo.x.at(iv.t0), bo.y.at(f.t) - bo.y.at(iv.t0)) / stride, expect[i], 1e-6, 'cycles at footfall ' + i);
    });
    // without a measured walk the contacts are 0 and 0.5; the cycle 0 contact falls at t0 and is dropped (not after t0 + 0.05)
    const plainRaw = JSON.parse(JSON.stringify(raw)); delete plainRaw.entries.find(e => e.id === 'char.office-woman-1').walk;
    const out2 = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, plainRaw), bo2 = actor(out2, 'bo'), iv2 = bo2.walks.list[0];
    const ff2 = SM.walk.footfalls(null, bo2, iv2, SM.scene.indexCatalog(plainRaw));
    near(Math.hypot(bo2.x.at(ff2[0].t) - bo2.x.at(iv2.t0), bo2.y.at(ff2[0].t) - bo2.y.at(iv2.t0)) / iv2.data.stride % 1, 0.5, 1e-6, 'the first footfall is the 0.5 contact');
    // an actor that is not visible does not step
    bo.alpha.add(iv.t0, iv.t0, 0, 'linear');
    assert.equal(SM.walk.footfalls(null, bo, iv, cat).length, 0, 'invisible');
});

check('footsteps: sfx.step-<surface> events at footfall - 0.03 s - impact, takes rotate, one per footfall', () => {
    for (const [surface, ref] of [['wood', 'sfx.step-wood'], ['grass', 'sfx.step-grass']]) {
        const raw = stepCatalog(surface), out = SM.compile(film('v3', BO_WALK, { auto_sfx: true }), {}, raw);
        const bo = actor(out, 'bo'), iv = bo.walks.list[0], ff = SM.walk.footfalls(null, bo, iv, SM.scene.indexCatalog(raw));
        const ev = stepsOf(out);
        assert.equal(ev.length, ff.length);
        assert.ok(ev.every(e => e.ref === ref && e.scene_id === 's1'));
        ev.forEach((e, i) => {
            near(e.start_ms, Math.max(0, ff[i].t - 0.03 - (e.take + 1) / 1000) * 1000, 1, 'event ' + i);
            if (i) assert.notEqual(e.take, ev[i - 1].take, 'takes rotate');
        });
    }
});

check('footsteps: at most 40 per walking beat', () => {
    const raw = stepCatalog('wood', 25), cat = SM.scene.indexCatalog(raw), beats = [{ do: 'walk', who: 'bo', to: 'left', ease: 'linear', duration: 6 }];
    const out = SM.compile(film('v3', beats, { auto_sfx: true }), {}, raw), bo = actor(out, 'bo'), iv = bo.walks.list[0];
    assert.equal(SM.walk.MAX_FOOTFALLS, 40);
    const total = Math.hypot(bo.x.at(iv.t1) - bo.x.at(iv.t0), bo.y.at(iv.t1) - bo.y.at(iv.t0)) / iv.data.stride;
    assert.ok(total * 2 > 41, 'the walk has more than 40 steps: ' + total * 2);
    assert.equal(SM.walk.footfalls(null, bo, iv, cat).length, 40);
    assert.equal(stepsOf(out).length, 40);
});

check('footsteps: none without v3, auto_sfx or a surface, none on a back-out walk', () => {
    const run = (compose, style, surface, beats) => stepsOf(SM.compile(film(compose, beats || BO_WALK, style), {}, stepCatalog(surface))).length;
    assert.ok(run('v3', { auto_sfx: true }, 'wood') > 0);
    assert.equal(run('v2', { auto_sfx: true }, 'wood'), 0, 'v2');
    assert.equal(run(undefined, { auto_sfx: true }, 'wood'), 0, 'no compose');
    assert.equal(run('v3', {}, 'wood'), 0, 'auto_sfx off');
    assert.equal(run('v3', { auto_sfx: false }, 'wood'), 0, 'auto_sfx false');
    assert.equal(run('v3', { auto_sfx: true }, null), 0, 'no surface');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'walk', who: 'bo', to: 'left', ease: 'back-out' }]), 0, 'back-out');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'walk', who: 'bo', to: 'left', ease: 'bounce-out' }]), 0, 'bounce-out');
    // enter and exit step too; a plain move does not walk
    assert.ok(run('v3', { auto_sfx: true }, 'wood', [{ do: 'enter', who: 'anna', to: 'left' }]) > 0, 'enter');
    assert.ok(run('v3', { auto_sfx: true }, 'wood', [{ do: 'exit', who: 'bo' }]) > 0, 'exit');
    assert.equal(run('v3', { auto_sfx: true }, 'wood', [{ do: 'move', target: 'bo', to: 'left' }]), 0, 'move');
});

check('footsteps: the real catalog gives a v3 walk in the office carpet steps with the measured contacts of the character', () => {
    const story = film('v3', BO_WALK, { auto_sfx: true });
    story.cast[1].character = 'char.hoodie'; story.scenes[0].environment = 'env.office';
    const out = SM.compile(story, {}, real), ev = stepsOf(out);
    assert.ok(ev.length >= 4 && ev.every(e => e.ref === 'sfx.step-carpet'), 'steps on the office carpet: ' + ev.length);
    story.scenes[0].environment = 'env.abstract-tech';
    assert.equal(stepsOf(SM.compile(story, {}, real)).length, 0, 'abstract-tech is silent');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (37-walk.mjs: 5 new checks)`
Expected: SM.walk.footfalls is not a function; 40-cap and event checks failed

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js

        var popEntry = c.story && c.story.style && c.story.style.auto_sfx === true ? S.sfxEntry(cat, 'sfx.pop') : null;
        if (popEntry) sfxEvents = sfxEvents.concat(SM.motion.autoSfxEvents({ sceneId: sid, log: log, beats: beats, entry: popEntry, lastTake: lastTake }));

        // composition v2: a scene without its own camera pushes in slowly onto the speaker (or the hero prop)
        // composition v3: the automatic cut plan (medium on the speaker while they talk, then wide) replaces the push-in
```

with:

```js

        var popEntry = c.story && c.story.style && c.story.style.auto_sfx === true ? S.sfxEntry(cat, 'sfx.pop') : null;
        if (popEntry) sfxEvents = sfxEvents.concat(SM.motion.autoSfxEvents({ sceneId: sid, log: log, beats: beats, entry: popEntry, lastTake: lastTake }));
        // composition v3 with Auto-SFX: the footsteps of every walk on a floor that has a surface (SM.walk.footfalls)
        var stepEntry = composeV3 && c.story.style && c.story.style.auto_sfx === true && c.env && c.env.surface ? S.sfxEntry(cat, 'sfx.step-' + c.env.surface) : null;
        if (stepEntry) sfxEvents = sfxEvents.concat(SM.walk.stepEvents({ sceneId: sid, scene: scene, log: log, entry: stepEntry, cat: cat, lastTake: lastTake }));

        // composition v2: a scene without its own camera pushes in slowly onto the speaker (or the hero prop)
        // composition v3: the automatic cut plan (medium on the speaker while they talk, then wide) replaces the push-in
```

In `ui/js/storymaker/walk.js`, replace:

```js
    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, walkAt: walkAt, START: START, SETTLE: SETTLE, cycles: cycles, weight: weight, phase: phase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

with:

```js
    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    var MAX_FOOTFALLS = 40;     // at most this many steps for one walking beat (the Go sfxEventBound pins the same number)
    var FOOT_AFTER = 0.05;      // seconds: a footfall falls strictly after the start of the walk plus this
    var FOOT_LEAD = 0.03;       // seconds: a footstep sound starts this much before the contact, less its impact
    var NO_STEP_EASES = { 'back-out': true, 'bounce-out': true };   // these eases overshoot or bounce: the distance is not monotone

    // ranOver(track, iv): true when a segment of the track inside the walk uses an ease that does not move the actor on.
    function ranOver(track, iv) {
        var segs = track && track.segs ? track.segs : [];
        for (var i = 0; i < segs.length; i++) if (NO_STEP_EASES[segs[i].ease] && segs[i].t1 > iv.t0 && segs[i].t0 < iv.t1) return true;
        return false;
    }

    // footfalls(scene, entity, iv, cat): the steps of one walking interval, [{t, k}] in scene time with k the footfall index.
    // A foot lands wherever the cycles cross n + c for a contact c of the character (its walk.contacts, else 0 and 0.5) and
    // n = 0, 1, ...: strictly after t0 + 0.05 s, up to t1, while the actor is visible (alpha > 0.05), at most MAX_FOOTFALLS.
    // The time is found by bisection (40 steps) on the distance |P(t) - P(t0)|, which is monotone for the eases that remain
    // (back-out and bounce-out give no steps). scene is the compiled scene; the clock only needs the entity and the interval.
    function footfalls(scene, entity, iv, cat) {
        var out = [];
        if (!entity || !iv || !hasStride(iv) || !(iv.t1 > iv.t0) || ranOver(entity.x, iv) || ranOver(entity.y, iv)) return out;
        var stride = iv.data.stride, total = distance(entity, iv, iv.t1) / stride;
        var ch = cat && cat.byId ? cat.byId[entity.character] : null;
        var contacts = ch && ch.walk && Array.isArray(ch.walk.contacts) && ch.walk.contacts.length ? ch.walk.contacts.slice() : [0, 0.5];
        contacts.sort(function (a, b) { return a - b; });
        for (var n = 0; n <= total && out.length < MAX_FOOTFALLS; n++) {
            for (var i = 0; i < contacts.length && out.length < MAX_FOOTFALLS; i++) {
                var target = n + contacts[i];
                if (target > total) break;
                var lo = iv.t0, hi = iv.t1;
                for (var it = 0; it < 40; it++) {
                    var mid = (lo + hi) / 2;
                    if (distance(entity, iv, mid) / stride >= target) hi = mid; else lo = mid;
                }
                if (hi <= iv.t0 + FOOT_AFTER) continue;
                if (SM.scene.evalEntity(entity, hi).alpha <= 0.05) continue;
                out.push({ t: hi, k: out.length });
            }
        }
        return out;
    }

    // stepEvents(o): the step sounds of a storyboard scene, [{ref, t, take}] in scene time. o = {sceneId, scene, log, entry,
    // cat, lastTake}: entry is the catalog entry of sfx.step-<surface>, log the scene's beat log. Each enter, exit and walk
    // beat of a v3 actor has the walking interval that starts with it; its footfalls give one event each, at the footfall minus
    // 0.03 s minus the impact of the take (never before 0).
    function stepEvents(o) {
        var out = [];
        o.log.forEach(function (row) {
            var e = row.tgt;
            if (row.kind !== 'enter' && row.kind !== 'exit' && row.kind !== 'walk') return;
            if (!e || e.type !== 'actor' || !e.v3 || !e.walks) return;
            var iv = null;
            for (var i = 0; i < e.walks.list.length; i++) if (Math.abs(e.walks.list[i].t0 - row.start) < 1e-9) iv = e.walks.list[i];
            if (!iv) return;
            footfalls(o.scene, e, iv, o.cat).forEach(function (f) {
                var pick = SM.motion.pickTake(o.sceneId, row.j, o.entry, f.k, o.lastTake);
                out.push({ ref: o.entry.id, t: Math.max(0, f.t - FOOT_LEAD - pick.impact), take: pick.take });
            });
        });
        return out;
    }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, walkAt: walkAt, START: START, SETTLE: SETTLE, cycles: cycles, weight: weight, phase: phase, MAX_FOOTFALLS: MAX_FOOTFALLS, footfalls: footfalls, stepEvents: stepEvents };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (37-walk.mjs: 5 new checks)`
Expected: 351 passed, 0 failed; npm run build:ui and check:ui; go test ./ui -run storymaker ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/37-walk.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js ui/js/storymaker/walk.js
git commit -m "storymaker: footsteps: SM.walk.footfalls and sfx.step-<surface> events for v3 stories with auto_sfx"
```

### Task B9: sfxEventBound counts the footsteps (40 per enter, exit and walk beat of a v3 story with auto_sfx)

**Files:**
- Modify: `internal/storymaker/render/report.go`
- Modify: `internal/storymaker/render/report_sfx_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/render/report_sfx_test.go`, replace:

```go
	}
}

func TestMaxRhythmFactorMatchesMotion(t *testing.T) {
	src, err := os.ReadFile(filepath.Join(uiDirForTests, "js", "storymaker", "motion.js"))
	if err != nil {
```

with:

```go
	}
}

func TestSFXEventBoundFootsteps(t *testing.T) {
	cat := sfxMiniCatalog(t)
	story := storymaker.Story{Style: storymaker.Style{AutoSFX: true, Compose: "v3"}, Scenes: []storymaker.Scene{
		{ID: "a", Beats: []storymaker.Beat{
			{Do: "enter", Who: "anna"}, {Do: "walk", Who: "anna"}, {Do: "exit", Who: "anna"}, // 40 each in a v3 story with auto_sfx
			{Do: "move", Target: "anna"}, {Do: "say", Who: "anna"}, // no walk
		}},
		{ID: "c", Kind: "code", Beats: []storymaker.Beat{{Do: "walk", Who: "anna"}}}, // a code scene's beats never run
	}}
	if got := sfxEventBound(&story, cat); got != 3*maxFootfalls {
		t.Errorf("v3 with auto_sfx: %d, want %d", got, 3*maxFootfalls)
	}
	story.Style.AutoSFX = false
	if got := sfxEventBound(&story, cat); got != 0 {
		t.Errorf("without auto_sfx: %d", got)
	}
	story.Style.AutoSFX, story.Style.Compose = true, "v2"
	if got := sfxEventBound(&story, cat); got != 0 {
		t.Errorf("v2: %d", got)
	}
}

func TestMaxFootfallsMatchesWalk(t *testing.T) {
	src, err := os.ReadFile(filepath.Join(uiDirForTests, "js", "storymaker", "walk.js"))
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`MAX_FOOTFALLS\s*=\s*([0-9]+)`).FindSubmatch(src)
	if m == nil {
		t.Fatal("walk.js has no MAX_FOOTFALLS")
	}
	if n, err := strconv.Atoi(string(m[1])); err != nil || n != maxFootfalls {
		t.Fatalf("walk.js MAX_FOOTFALLS %s, maxFootfalls %d", m[1], maxFootfalls)
	}
}

func TestMaxRhythmFactorMatchesMotion(t *testing.T) {
	src, err := os.ReadFile(filepath.Join(uiDirForTests, "js", "storymaker", "motion.js"))
	if err != nil {
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker/render -run "(SFXEventBound|MaxFootfalls|MaxRhythm|ReportAccepts)"`
Expected: TestSFXEventBoundFootsteps and TestMaxFootfallsMatchesWalk were written first against the not yet defined maxFootfalls (compile error, not run separately)

- [ ] **Step 3: Implement**

In `internal/storymaker/render/report.go`, replace:

```go

// sfxEventBound is the sfx share of MaxEvents: one event per sfx beat, for a pattern
// floor(max(duration, default duration at the largest rhythm)/smallest spacing)+1, and one per show
// with entry pop when auto_sfx is on. The beats of a code scene never run.
func sfxEventBound(s *storymaker.Story, cat *storymaker.Catalog) int {
	n := 0
	for i := range s.Scenes {
		if s.Scenes[i].Kind == "code" {
			continue
```

with:

```go

// sfxEventBound is the sfx share of MaxEvents: one event per sfx beat, for a pattern
// floor(max(duration, default duration at the largest rhythm)/smallest spacing)+1, and one per show
// with entry pop when auto_sfx is on, and in a v3 story with auto_sfx maxFootfalls per enter, exit and walk beat (the footsteps:
// an upper bound that does not look at the floor's surface). The beats of a code scene never run.
func sfxEventBound(s *storymaker.Story, cat *storymaker.Catalog) int {
	n := 0
	steps := s.Style.AutoSFX && storymaker.ComposeLevel(s.Style.Compose) >= 3
	for i := range s.Scenes {
		if s.Scenes[i].Kind == "code" {
			continue
```

In `internal/storymaker/render/report.go`, replace:

```go
				n += sfxBeatBound(b, cat)
			case b.Do == "show" && b.Entry == "pop" && s.Style.AutoSFX:
				n++
			}
		}
	}
```

with:

```go
				n += sfxBeatBound(b, cat)
			case b.Do == "show" && b.Entry == "pop" && s.Style.AutoSFX:
				n++
			case steps && (b.Do == "enter" || b.Do == "exit" || b.Do == "walk"):
				n += maxFootfalls
			}
		}
	}
```

In `internal/storymaker/render/report.go`, replace:

```go
}

const maxRhythmFactor = 1.25 // pinned against RHYTHM in motion.js by a test
```

with:

```go
}

const maxRhythmFactor = 1.25 // pinned against RHYTHM in motion.js by a test

const maxFootfalls = 40 // the footsteps of one walking beat; pinned against MAX_FOOTFALLS in walk.js by a test
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker/render -run "(SFXEventBound|MaxFootfalls|MaxRhythm|ReportAccepts)"`
Expected: the four sfx report tests pass

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/render/report.go internal/storymaker/render/report_sfx_test.go
git commit -m "storymaker: sfxEventBound counts the footsteps (40 per enter, exit and walk beat of a v3 story with auto_sfx)"
```

