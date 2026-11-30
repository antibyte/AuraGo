# Part C: Checks: pop and shot lints

> Generated from the drafted and tested commits 59e99f01a..3b8b60db6. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task C1: pop rule in checks.js on the probe's d series

**Files:**
- Create: `scripts/storymaker-tests/38-film-checks.mjs`
- Modify: `ui/js/storymaker/checks.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

Create `scripts/storymaker-tests/38-film-checks.mjs`:

```js
// Film feel part C: the pop rule of checks.js on synthetic d series, and the shot lints of lint.js on small v3 fixtures.
import assert from 'node:assert/strict';
import { plain } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
const SM = t.core();
const FPS = 30;

// timeline: storyboard scene a over frames 0..89, storyboard scene b over 90..179 entering with a 6 frame fade (settled at 96),
// code scene c over 180..269 (cut entry).
function timeline(extra = {}) {
    const scenes = [
        { id: 'a', kind: 'storyboard', start_frame: 0, end_frame: 90, tf: 0, transition: 'cut' },
        { id: 'b', kind: 'storyboard', start_frame: 90, end_frame: 180, tf: 6, transition: 'fade' },
        { id: 'c', kind: 'code', start_frame: 180, end_frame: 270, tf: 0, transition: 'cut' }
    ];
    return {
        fps: FPS, schedule: { fps: FPS, frame_count: 270, scenes },
        scenes: scenes.map(s => ({ ...s, cuts: [], beatTimes: [] })), captions: [], ...extra
    };
}
// series(spikes): d of 270 frames at a calm 0.01, with the given {frame: value}
function probe(spikes) {
    const d = new Array(270).fill(0.01);
    for (const [f, v] of Object.entries(spikes)) d[+f] = v;
    return { fps: FPS, frame_count: 270, y: d.map(() => 0.5), d, uniform: {} };
}
const pops = (p, tl) => plain(SM.checks.run(p, tl)).filter(i => i.code === 'pop');

check('pop: a one-frame spike is a warning at the scene-local time, with the message of the spec', () => {
    const list = pops(probe({ 72: 0.2 }), timeline());
    assert.equal(list.length, 1, JSON.stringify(list));
    assert.equal(list[0].severity, 'warning');
    assert.equal(list[0].scene_id, 'a');
    assert.equal(list[0].path, '/scenes/0');
    near(list[0].at_seconds, 72 / FPS, 1e-9);
    assert.equal(list[0].message, 'The picture jumps at once at 2.4 s without a cut.');
    assert.match(list[0].fix, /^Something in this scene changes the picture at once/);
    assert.match(list[0].fix, /patch_scene/);
});

check('pop: the spike is exempt at a scene start, in an entry transition, at a cut +-1, at a caption change and at frame 0', () => {
    assert.deepEqual(pops(probe({ 90: 0.3 }), timeline()), [], 'scene start');
    assert.deepEqual(pops(probe({ 93: 0.3 }), timeline()), [], 'inside the fade');
    assert.deepEqual(pops(probe({ 97: 0.3 }), timeline()), [], 'settled frame + 1');
    assert.equal(pops(probe({ 98: 0.3 }), timeline()).length, 1, 'two frames after it counts');
    assert.deepEqual(pops(probe({ 1: 0.3, 0: 0.3 }), timeline()), [], 'frame 0 and its neighbour');
    const cut = timeline();
    cut.scenes[0].cuts = [2.0];
    for (const f of [59, 60, 61]) assert.deepEqual(pops(probe({ [f]: 0.3 }), cut), [], 'cut at 60 +-1: ' + f);
    assert.equal(pops(probe({ 62: 0.3 }), cut).length, 1, 'cut +2 counts');
    const caption = timeline({ captions: [{ start_ms: 1000, end_ms: 2500, lines: ['x'], scene_id: 'a' }] });
    for (const f of [29, 30, 31, 74, 75, 76]) assert.deepEqual(pops(probe({ [f]: 0.3 }), caption), [], 'caption change: ' + f);
    assert.equal(pops(probe({ 50: 0.3 }), caption).length, 1);
});

check('pop: a flash window is exempt', () => {
    // a strobe in scene a (frames 10..39) is a flash window; the spike inside it is not a second finding
    const p = probe({});
    for (let i = 10; i < 40; i++) p.y[i] = Math.floor((i - 10) / 2) % 2 ? 0.9 : 0.1;
    p.d[20] = 0.3;
    const list = plain(SM.checks.run(p, timeline()));
    assert.ok(list.some(i => i.code === 'flash'), 'the strobe is a flash');
    assert.equal(list.filter(i => i.code === 'pop').length, 0);
});

check('pop: a ramp, a plateau and a spike below 0.025 or below 3 times its neighbour are no pop', () => {
    const ramp = probe({});
    for (let i = 20; i < 60; i++) ramp.d[i] = 0.01 + (i - 20) * 0.004;
    assert.deepEqual(pops(ramp, timeline()), []);
    assert.deepEqual(pops(probe({ 40: 0.024 }), timeline()), [], 'below 0.025');
    assert.deepEqual(pops(probe({ 39: 0.1, 40: 0.2 }), timeline()), [], 'less than 3 times the neighbour');
    assert.equal(pops(probe({ 39: 0.1, 40: 0.31 }), timeline()).length, 1, 'just over 3 times');
});

check('pop: one finding per scene, the largest spike, and a beat that changes within one frame names the path and the kind', () => {
    const tl = timeline();
    tl.scenes[1].beatTimes = [{ j: 0, do: 'wait', start: 1, end: 1.5 }, { j: 2, do: 'show', start: 2.0, end: 2.4 }];
    // scene b starts at 90: 2.0 s = frame 150
    const list = pops(probe({ 120: 0.1, 150: 0.4, 160: 0.2, 40: 0.2, 50: 0.3 }), tl);
    assert.deepEqual(list.map(i => i.scene_id), ['a', 'b']);
    assert.equal(list[0].at_seconds, 50 / FPS, 'the larger of two in scene a');
    assert.equal(list[1].path, '/scenes/1/beats/2');
    near(list[1].at_seconds, 2.0, 1e-9);
    assert.match(list[1].fix, /^Beat 2 \(show\) changes the picture at once\./);
    assert.match(list[1].fix, /"op":"medium","with":"prev"/);
    // a spike that no beat explains stays at the scene
    assert.equal(pops(probe({ 120: 0.4 }), tl)[0].path, '/scenes/1');
});

check('pop: a code scene gets the put_code fix and its path is the scene', () => {
    const list = pops(probe({ 230: 0.4 }), timeline());
    assert.equal(list.length, 1);
    assert.equal(list[0].scene_id, 'c');
    assert.equal(list[0].path, '/scenes/2');
    assert.match(list[0].fix, /put_code/);
    assert.match(list[0].fix, /api\.camera\.zoom\(1\.35/);
});

check('pop: a timeline without cuts, beat times or captions is judged too', () => {
    const tl = timeline();
    delete tl.scenes; delete tl.captions;
    assert.equal(pops(probe({ 40: 0.3 }), tl).length, 1);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node scripts/test-storymaker-player.mjs (38-film-checks.mjs), npm run check:ui`
Expected: 6 of the 7 new pop checks failed (no pop finding existed): 352 passed, 6 failed

- [ ] **Step 3: Implement**

In `ui/js/storymaker/checks.js`, replace:

```js
// Storymaker player: the measured checks. The frame probe of the compile check page records two numbers per frame (see
// host-render.js), and the pure functions here turn that series into findings: flashes (WCAG 2.3.1 style), frozen or empty
// code scenes. Layout findings come from the layout run and Go, not from here. The code scenes are listed as unverified
// (layout inside a code scene is never verified, only code_error, deadlines and the duration bounds are). Classic script;
// publishes StorymakerCore.checks.
(function (root) {
```

with:

```js
// Storymaker player: the measured checks. The frame probe of the compile check page records two numbers per frame (see
// host-render.js), and the pure functions here turn that series into findings: flashes (WCAG 2.3.1 style), frozen or empty
// code scenes, and the one-frame jumps (pop). Layout findings come from the layout run and Go, not from here. The code scenes are listed as unverified
// (layout inside a code scene is never verified, only code_error, deadlines and the duration bounds are). Classic script;
// publishes StorymakerCore.checks.
(function (root) {
```

In `ui/js/storymaker/checks.js`, replace:

```js
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var FLASH_STEP = 0.10, FLASH_BRIGHT = 0.80, FLASH_MAX = 3, LEVEL_NOISE = 0.002, DEAD_DIFF = 0.01, DEAD_SECONDS = 3;

    // transitions(y) = the monotone runs of the luminance series whose total change is at least 0.10 and whose darker end is
    // below 0.80, as {from, to, dir} (dir 1 brightens). A run ends at its first extreme frame and the next one starts on the
```

with:

```js
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var FLASH_STEP = 0.10, FLASH_BRIGHT = 0.80, FLASH_MAX = 3, LEVEL_NOISE = 0.002, DEAD_DIFF = 0.01, DEAD_SECONDS = 3;
    var POP_MIN = 0.025, POP_RATIO = 3;

    // transitions(y) = the monotone runs of the luminance series whose total change is at least 0.10 and whose darker end is
    // below 0.80, as {from, to, dir} (dir 1 brightens). A run ends at its first extreme frame and the next one starts on the
```

In `ui/js/storymaker/checks.js`, replace:

```js
        return at;
    }

    // run(probe, timeline) = the findings of the measured series. Times in at_seconds are scene-local, like the lint's. The
    // probe is {fps, frame_count, y, d, uniform}: one y and one d per frame it reached, in order; without a probe there is
    // nothing to say.
```

with:

```js
        return at;
    }

    // popWindows(timeline, sched, fps, length, windows) = a flag per probed frame that the pop rule skips: each scene from its start
    // to its settled frame + 1 (cuts between scenes and entry transitions), frames f-1..f+1 around every camera cut and every
    // burned caption line change, frame 0 and the reported flash windows (a window of fps frames from its start frame).
    function popWindows(timeline, sched, fps, length, flashStarts) {
        var skip = new Array(length), scenes = sched.scenes || [], tl = timeline.scenes || [];
        function mark(from, to) { for (var n = Math.max(0, from); n <= to && n < length; n++) skip[n] = true; }
        mark(0, 0);
        scenes.forEach(function (sc, i) {
            mark(sc.start_frame, SM.schedule.settledFrame(sched, i) + 1);
            ((tl[i] && tl[i].cuts) || []).forEach(function (t) { var f = sc.start_frame + Math.round(t * fps); mark(f - 1, f + 1); });
        });
        (timeline.captions || []).forEach(function (c) {
            [c.start_ms, c.end_ms].forEach(function (ms) { var f = Math.round(ms * fps / 1000); mark(f - 1, f + 1); });
        });
        flashStarts.forEach(function (f) { mark(f, f + fps); });
        return skip;
    }

    // popFix(scene, beat) = the fix of a pop: the beat that changes the picture, the scene, or the source of a code scene.
    function popFix(code, beat) {
        if (code) {
            return 'Something in the drawing jumps at once here. Tween it over at least 0.3 s (fadeIn or moveTo with dur 0.3 or more), or make it a camera cut with api.camera.zoom(1.35, {start: 2.4, dur: 0}). Change the source with put_code, activate it with put_scene, then check again.';
        }
        var subject = beat ? 'Beat ' + beat.j + ' (' + beat.do + ') changes' : 'Something in this scene changes';
        return subject + ' the picture at once. Let it change over at least 0.3 s ("entry":"fade" or "pop" for show, "duration":0.4 for hide and move), or hide the jump behind a cut: add {"do":"camera","op":"medium","with":"prev"} right after it. Send patch_scene with the whole beats list, then check again.';
    }

    // pops(d, skip, sched, fps) = the pop frames, the largest one per scene: d[n] is at least 0.025 and at least 3 times both
    // neighbours (a one-frame spike, so walks, pans, shakes and spring entries never count).
    function pops(d, skip, sched, fps, reach) {
        var best = {};
        for (var n = 1; n < reach; n++) {
            if (skip[n] || !(d[n] >= POP_MIN)) continue;
            var near = Math.max(d[n - 1], n + 1 < reach ? d[n + 1] : 0);
            if (!(d[n] >= POP_RATIO * near)) continue;
            var index = sceneAt(sched, n);
            if (!best[index] || d[n] > d[best[index]]) best[index] = n;
        }
        return Object.keys(best).map(function (k) { return { index: +k, frame: best[k] }; });
    }

    // run(probe, timeline) = the findings of the measured series. Times in at_seconds are scene-local, like the lint's. The
    // probe is {fps, frame_count, y, d, uniform}: one y and one d per frame it reached, in order; without a probe there is
    // nothing to say.
```

In `ui/js/storymaker/checks.js`, replace:

```js
            out.push(SM.plan.issue('warning', scenes[index].id, '/scenes/' + index, code, message, { at_seconds: (frame - scenes[index].start_frame) / fps, fix: fix }));
        }

        var reported = {};
        flashWindows(flashes(y), fps).forEach(function (frame) {
            var index = sceneAt(sched, frame);
            if (reported[index]) return;
            reported[index] = true;
```

with:

```js
            out.push(SM.plan.issue('warning', scenes[index].id, '/scenes/' + index, code, message, { at_seconds: (frame - scenes[index].start_frame) / fps, fix: fix }));
        }

        var reported = {}, flashStarts = flashWindows(flashes(y), fps);
        flashStarts.forEach(function (frame) {
            var index = sceneAt(sched, frame);
            if (reported[index]) return;
            reported[index] = true;
```

In `ui/js/storymaker/checks.js`, replace:

```js
            }
        });

        if (y.length < sched.frame_count && scenes.length) {
            add(sceneAt(sched, y.length), 'flash_unverified', 'Flashing was not checked from here: the check ran out of time.',
                'Nothing to fix; a shorter film or fewer code scenes can be checked completely.', y.length);
```

with:

```js
            }
        });

        var popReach = Math.min(y.length, d.length);
        pops(d, popWindows(timeline, sched, fps, popReach, flashStarts), sched, fps, popReach).forEach(function (p) {
            var sc = scenes[p.index], local = (p.frame - sc.start_frame) / fps, tl = (timeline.scenes || [])[p.index] || {}, beat = null, path = '/scenes/' + p.index;
            if (sc.kind !== 'code') {
                var tol = 1 / fps + 1e-6;
                (tl.beatTimes || []).forEach(function (b) {
                    if (b.do === 'wait') return;
                    var gap = Math.min(Math.abs(b.start - local), Math.abs(b.end - local));
                    if (gap <= tol && (!beat || gap < beat.gap)) beat = { j: b.j, do: b.do, gap: gap };
                });
                if (beat) path += '/beats/' + beat.j;
            }
            out.push(SM.plan.issue('warning', sc.id, path, 'pop', 'The picture jumps at once at ' + local.toFixed(1) + ' s without a cut.',
                { at_seconds: local, fix: popFix(sc.kind === 'code', beat) }));
        });

        if (y.length < sched.frame_count && scenes.length) {
            add(sceneAt(sched, y.length), 'flash_unverified', 'Flashing was not checked from here: the check ran out of time.',
                'Nothing to fix; a shorter film or fewer code scenes can be checked completely.', y.length);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `node scripts/test-storymaker-player.mjs (38-film-checks.mjs), npm run check:ui`
Expected: 358 passed, 0 failed; check:ui clean

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/38-film-checks.mjs ui/js/storymaker/checks.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: pop rule in checks.js on the probe's d series"
```

### Task C2: calibrate pop on the real agent stories (browser smoke test)

**Files:**
- Create: `internal/storymaker/render/pop_real_test.go`

- [ ] **Step 1: Write the failing test**

Create `internal/storymaker/render/pop_real_test.go`:

```go
package render

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/storymaker"
)

// TestCompileCheckRealRunsPopOnlyAtTheStamp is the calibration of the pop rule (film feel part C): the two real agent stories, at
// composition v2 and v3, move smoothly, so the frame probe must report no pop on them. At the time of writing the largest
// non-exempt frame difference of a scene was 0.019 (varied) and the largest spike ratio 2.3 at a difference of 0.005, far from
// the thresholds of 0.025 and 3 times both neighbours.
func TestCompileCheckRealRunsPopOnlyAtTheStamp(t *testing.T) {
	chrome := browserSmoke(t)
	fx := newRealFixture(t, chrome)
	fx.rebuild(t)
	ctx := context.Background()
	for _, tc := range []struct{ story, compose string }{
		{"agent-firewall-run", "v2"}, {"agent-firewall-run", "v3"}, {"agent-varied", "v2"}, {"agent-varied", "v3"},
	} {
		raw, err := os.ReadFile(filepath.Join("..", "testdata", "stories", tc.story+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var doc map[string]any
		if err := json.Unmarshal(raw, &doc); err != nil {
			t.Fatal(err)
		}
		delete(doc, "voice")
		delete(doc, "music")
		doc["style"].(map[string]any)["compose"] = tc.compose
		data, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := fx.projects.SaveStory(ctx, fx.projectID, data, ""); err != nil {
			t.Fatal(err)
		}
		got, err := fx.runner.CompileCheck(ctx, fx.projectID, fx.settings)
		if err != nil {
			t.Fatal(err)
		}
		if !got.Available {
			t.Fatalf("%s %s: the check was not available", tc.story, tc.compose)
		}
		for _, is := range got.Issues {
			if is.Code == storymaker.CodePop {
				t.Errorf("%s %s: pop in %s: %s", tc.story, tc.compose, is.SceneID, is.Message)
			}
		}
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run TestCompileCheckRealRunsPopOnlyAtTheStamp -count=1`
Expected: n/a (calibration; the test passes on the unchanged rule)

- [ ] **Step 3: Run the test and see it pass**

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run TestCompileCheckRealRunsPopOnlyAtTheStamp -count=1`
Expected: PASS (87 s)

- [ ] **Step 4: Commit**

```bash
git add internal/storymaker/render/pop_real_test.go
git commit -m "storymaker: calibrate pop on the real agent stories (browser smoke test)"
```

### Task C3: shot_monotony and establishing_missing lints for v3 stories

**Files:**
- Modify: `scripts/storymaker-tests/38-film-checks.mjs`
- Modify: `ui/js/storymaker/compile.js`
- Modify: `ui/js/storymaker/lint.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/38-film-checks.mjs`, replace:

```js
    delete tl.scenes; delete tl.captions;
    assert.equal(pops(probe({ 40: 0.3 }), tl).length, 1);
});
```

with:

```js
    delete tl.scenes; delete tl.captions;
    assert.equal(pops(probe({ 40: 0.3 }), tl).length, 1);
});

// ---- shot lints: small v3 fixtures through the real compile.
const NARRATION = 'Eine Firewall prueft jedes Paket am {1}Eingang und leitet es dann weiter, wenn die Regeln es erlauben.';
function scene(id, extra = {}) {
    return {
        id, environment: 'env.plain-stage', narration: NARRATION, speaker: 'anna',
        actors: [{ cast: 'anna', at: 'left', pose: 'stand' }, { cast: 'bo', at: 'right', pose: 'stand' }], beats: [], ...extra
    };
}
function story(scenes, compose = 'v3') {
    return {
        schema: 'storymaker/1', title: 'Shots', format: { aspect: '16:9', fps: 30 },
        style: { palette: 'sunny', font: 'default', captions: true, compose },
        cast: [{ id: 'anna', name: 'Anna', character: 'char.office-woman-1' }, { id: 'bo', name: 'Bo', character: 'char.office-woman-1' }],
        scenes
    };
}
const compile = s => SM.compile(s, {}, t.catalog);
const codes = (out, code) => out.report.issues.filter(i => i.code === code);
// a one-actor scene: the automatic cut plan needs two actors, so it has no cuts of its own
const flat = (id, extra = {}) => scene(id, { actors: [{ cast: 'anna', at: 'left', pose: 'stand' }], ...extra });

check('shot_monotony: five equal shots give one minor finding at /scenes naming the longest scene (s2: s1 has no entry overlap) and a cue phrase of its middle words', () => {
    const scenes = [flat('s1'), flat('s2'), flat('s3'), flat('s4'), flat('s5')];
    const list = codes(compile(story(scenes)), 'shot_monotony');
    assert.equal(list.length, 1, JSON.stringify(list));
    assert.equal(list[0].severity, 'minor');
    assert.equal(list[0].path, '/scenes');
    assert.match(list[0].fix, /^In scene s2 cut closer in the middle of the narration: add \{"do":"camera","op":"medium","target":"anna","cue_phrase":"und leitet"\} with patch_scene/);
    assert.match(list[0].fix, /Mix short shots \(1 to 2 s\) with long ones \(4 to 6 s\)\.$/);
});

check('shot_monotony: the longest scene is named, and a varied film, four shots and a v2 film have none', () => {
    const scenes = [flat('s1'), flat('s2'), flat('s3'), flat('s4'), flat('s5')];
    scenes[2].narration = NARRATION + ' Dazu kommt eine zweite Pruefung der Ziele {2}und es gibt noch viel mehr zu sagen hier.';
    const out = compile(story(scenes));
    assert.equal(codes(out, 'shot_monotony').length, 0, 'one long shot breaks the monotony');
    const same = [flat('s1'), flat('s2'), flat('s3'), flat('s4')];
    assert.equal(codes(compile(story(same)), 'shot_monotony').length, 0, 'four shots');
    const five = [flat('s1'), flat('s2'), flat('s3'), flat('s4'), flat('s5')];
    assert.equal(codes(compile(story(five, 'v2')), 'shot_monotony').length, 0, 'v2');
    assert.equal(codes(compile(story(five, '')), 'shot_monotony').length, 0, 'no compose level');
});

check('shot_monotony: the cut that the fix names makes the film varied', () => {
    const scenes = [flat('s1'), flat('s2'), flat('s3'), flat('s4'), flat('s5')];
    scenes[0].beats = [{ do: 'camera', op: 'medium', target: 'anna', cue: 1 }];
    assert.equal(codes(compile(story(scenes)), 'shot_monotony').length, 0);
});

check('establishing_missing: a first shot that is not wide in a new place, with a cut, is minor at /scenes/i/camera; none at v2', () => {
    const cut = { do: 'camera', op: 'close', target: 'anna', cue: 1 };
    const scenes = [
        scene('s1', { camera: { framing: 'medium' }, beats: [cut] }),
        scene('s2', { camera: { framing: 'medium' }, beats: [cut] }),
        scene('s3', { environment: 'env.office', camera: { framing: 'medium' }, beats: [cut] }),
        scene('s4', { environment: 'env.office', camera: { framing: 'wide' }, beats: [cut] }),
        flat('s5', { environment: 'env.plain-stage', camera: { framing: 'medium' } })
    ];
    const list = codes(compile(story(scenes)), 'establishing_missing');
    assert.deepEqual(plain(list.map(i => i.path)), ['/scenes/0/camera', '/scenes/2/camera'], 'new places only: the first scene and the office; s2 shares the stage, s4 is wide, s5 has no cut');
    assert.equal(list[0].severity, 'minor');
    assert.equal(list[0].scene_id, 's1');
    assert.equal(list[0].fix, 'Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats.');
    assert.equal(codes(compile(story(scenes, 'v2')), 'establishing_missing').length, 0);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `node scripts/test-storymaker-player.mjs (38-film-checks.mjs), npm run check:ui`
Expected: 2 of the 4 new shot lint checks failed (the finding was missing): 360 passed, 2 failed

- [ ] **Step 3: Implement**

In `ui/js/storymaker/compile.js`, replace:

```js
        });
        if (scenes.some(function (s) { return s.kind === 'code'; }) && catalog && catalog.rig && catalog.rig.file) needs['catalog:' + catalog.rig.file] = true;

        issues.push.apply(issues, SM.lint.film({ scenesIn: scenesIn, plans: plans, first: firstScene }));

        var frameCount = 0;
        scenes.forEach(function (s) { if (s.end_frame > frameCount) frameCount = s.end_frame; });
```

with:

```js
        });
        if (scenes.some(function (s) { return s.kind === 'code'; }) && catalog && catalog.rig && catalog.rig.file) needs['catalog:' + catalog.rig.file] = true;

        issues.push.apply(issues, SM.lint.film({ scenesIn: scenesIn, plans: plans, first: firstScene, scenes: scenes, fps: fps, v3: SM.compose.isV3(story) }));

        var frameCount = 0;
        scenes.forEach(function (s) { if (s.end_frame > frameCount) frameCount = s.end_frame; });
```

In `ui/js/storymaker/lint.js`, replace:

```js
    var DEAD_STRETCH_SECONDS = 3, HOOK_SECONDS = 0.5, FONT_FLOOR = 0.026, MONOTONY_SHOWS = 3, MAX_TRANSITION_KINDS = 5, EPSILON = 1e-6;
    var SECONDARY_STYLES = { caption: true, label: true };

    function seconds(v) { return v.toFixed(1); }

    function landingOf(entry) { return entry.landing === null || entry.landing === undefined ? entry.start : entry.landing; }
```

with:

```js
    var DEAD_STRETCH_SECONDS = 3, HOOK_SECONDS = 0.5, FONT_FLOOR = 0.026, MONOTONY_SHOWS = 3, MAX_TRANSITION_KINDS = 5, EPSILON = 1e-6;
    var SECONDARY_STYLES = { caption: true, label: true };

    // Shot lints (v3 only): a film of at least MONOTONY_SHOTS shots whose lengths all lie within MONOTONY_BAND of the median.
    var MONOTONY_SHOTS = 5, MONOTONY_BAND = 0.2, WIDE_ZOOM = 1.1;

    function seconds(v) { return v.toFixed(1); }

    function landingOf(entry) { return entry.landing === null || entry.landing === undefined ? entry.start : entry.landing; }
```

In `ui/js/storymaker/lint.js`, replace:

```js
        return out;
    }

    // film(c): c = {scenesIn, plans, first}. first = {id, narrated, log} describes scene 1 (its schedule log is empty for a code
    // scene). The first scene plays no transition (plan.js transitionFor), so it does not count as a kind.
    function film(c) {
        var out = [], entries = [], kinds = {};
```

with:

```js
        return out;
    }

    // shots(scenes, fps) = every shot of the film as {scene, from, to} in seconds: from a scene's settled frame, or from a cut, to
    // the next cut or to the next scene's start frame (the film end for the last one).
    function shots(scenes, fps) {
        var out = [], sched = { scenes: scenes };
        scenes.forEach(function (sc, i) {
            var from = SM.schedule.settledFrame(sched, i) / fps, end = (i + 1 < scenes.length ? scenes[i + 1].start_frame : sc.end_frame) / fps;
            var marks = [from];
            (sc.cuts || []).forEach(function (t) {
                var abs = sc.start_frame / fps + t;
                if (abs > marks[marks.length - 1] + EPSILON && abs < end - EPSILON) marks.push(abs);
            });
            marks.push(end);
            for (var k = 0; k + 1 < marks.length; k++) out.push({ scene: i, from: marks[k], to: marks[k + 1] });
        });
        return out;
    }

    // middleWords(text) = the two middle words of a narration with its cue markers and punctuation stripped, or '' under two words.
    function middleWords(text) {
        var words = String(text || '').replace(/\{\/?\d+\}/g, ' ').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
        if (words.length < 2) return '';
        var mid = Math.floor(words.length / 2);
        return words[mid - 1] + ' ' + words[mid];
    }

    // shotLints(c) = shot_monotony and establishing_missing; c = {scenesIn, scenes (compiled), fps}.
    function shotLints(c) {
        var out = [], fps = c.fps, list = shots(c.scenes, fps);
        if (list.length >= MONOTONY_SHOTS) {
            var lengths = list.map(function (s) { return s.to - s.from; }).sort(function (a, b) { return a - b; });
            var mid = lengths.length >> 1, median = lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
            if (lengths.every(function (v) { return Math.abs(v - median) <= MONOTONY_BAND * median + EPSILON; })) {
                var pick = null;
                c.scenes.forEach(function (sc, i) {
                    var src = c.scenesIn[i], actors = src && src.kind !== 'code' && src.actors || [];
                    if (!actors.length || !middleWords(src.narration)) return;
                    if (!pick || sc.end_frame - sc.start_frame > pick.frames) {
                        var speaker = actors.some(function (a) { return a.cast === src.speaker; }) ? src.speaker : actors[0].cast;
                        pick = { id: sc.id, frames: sc.end_frame - sc.start_frame, actor: speaker, phrase: middleWords(src.narration) };
                    }
                });
                if (pick) {
                    out.push(SM.plan.issue('minor', null, '/scenes', 'shot_monotony', 'All ' + list.length + ' shots of the film are about ' + seconds(median) + ' s long.',
                        { fix: 'In scene ' + pick.id + ' cut closer in the middle of the narration: add {"do":"camera","op":"medium","target":"' + pick.actor + '","cue_phrase":"' + pick.phrase + '"} with patch_scene and the whole beats list. Mix short shots (1 to 2 s) with long ones (4 to 6 s).' }));
                }
            }
        }
        var envPrev = null;
        c.scenes.forEach(function (sc, i) {
            var src = c.scenesIn[i];
            if (!src || src.kind === 'code') return;
            var envId = src.environment || envPrev || 'env.plain-stage', fresh = i === 0 || envId !== envPrev;
            envPrev = envId;
            if (!fresh || !(sc.cuts || []).length || !sc.camera) return;
            var first = SM.schedule.settledFrame({ scenes: c.scenes }, i) / fps - sc.start_frame / fps;
            if (SM.camera.at(sc.camera, first).zoom >= WIDE_ZOOM) {
                out.push(SM.plan.issue('minor', sc.id, '/scenes/' + i + '/camera', 'establishing_missing', 'The first shot of this new place is not wide.',
                    { fix: 'Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats.' }));
            }
        });
        return out;
    }

    // film(c): c = {scenesIn, plans, first, scenes, fps, v3}. first = {id, narrated, log} describes scene 1 (its schedule log is empty for a code
    // scene). The first scene plays no transition (plan.js transitionFor), so it does not count as a kind.
    function film(c) {
        var out = [], entries = [], kinds = {};
```

In `ui/js/storymaker/lint.js`, replace:

```js
        if (count > MAX_TRANSITION_KINDS) {
            out.push(SM.plan.issue('minor', null, '/scenes', 'transition_variety', 'The film uses ' + count + ' transition kinds; ' + MAX_TRANSITION_KINDS + ' or fewer read as a style.'));
        }
        return out;
    }

    SM.lint = { scene: scene, film: film };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

with:

```js
        if (count > MAX_TRANSITION_KINDS) {
            out.push(SM.plan.issue('minor', null, '/scenes', 'transition_variety', 'The film uses ' + count + ' transition kinds; ' + MAX_TRANSITION_KINDS + ' or fewer read as a style.'));
        }
        if (c.v3 && c.scenes) out.push.apply(out, shotLints({ scenesIn: c.scenesIn, scenes: c.scenes, fps: c.fps }));
        return out;
    }

    SM.lint = { scene: scene, film: film, shots: shots };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `node scripts/test-storymaker-player.mjs (38-film-checks.mjs), npm run check:ui`
Expected: 362 passed, 0 failed; check:ui clean

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/38-film-checks.mjs ui/js/storymaker/compile.js ui/js/storymaker/lint.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: shot_monotony and establishing_missing lints for v3 stories"
```

### Task C4: the three film-feel codes reach the check answer as advice

**Files:**
- Modify: `internal/storymaker/studio_measured_check_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_measured_check_test.go`, replace:

```go
func TestCheckKeepsTheAdviceCodesAsAdvice(t *testing.T) {
	inZone := layoutScene("s2", 1)
	inZone.Texts = []LayoutText{{ID: "title", Box: LayoutBox{0.3, 0.01, 0.4, 0.1}}} // in the top margin, inside the frame
	issues := []Issue{measuredIssue(CodeTextContrast), measuredIssue(CodeSlowHook)}
	report, outcome, checks := measuredRig(t, issues, []LayoutScene{layoutScene("s1", 0), inZone})
	for _, code := range []string{CodeTextContrast, CodeSlowHook, CodeTextUnsafe} {
		if !slices.Contains(reportCodes(report.Advice), code) {
			t.Errorf("advice = %v, want %s", reportCodes(report.Advice), code)
		}
```

with:

```go
func TestCheckKeepsTheAdviceCodesAsAdvice(t *testing.T) {
	inZone := layoutScene("s2", 1)
	inZone.Texts = []LayoutText{{ID: "title", Box: LayoutBox{0.3, 0.01, 0.4, 0.1}}} // in the top margin, inside the frame
	issues := []Issue{measuredIssue(CodeTextContrast), measuredIssue(CodeSlowHook), measuredIssue(CodePop), measuredIssue(CodeShotMonotony), measuredIssue(CodeEstablishingMissing)}
	report, outcome, checks := measuredRig(t, issues, []LayoutScene{layoutScene("s1", 0), inZone})
	for _, code := range []string{CodeTextContrast, CodeSlowHook, CodeTextUnsafe, CodePop, CodeShotMonotony, CodeEstablishingMissing} {
		if !slices.Contains(reportCodes(report.Advice), code) {
			t.Errorf("advice = %v, want %s", reportCodes(report.Advice), code)
		}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)(CheckKeepsTheAdviceCodes|FilmFeelCodes)" -count=1`
Expected: n/a (part P already routes the codes; this pins the check answer)

- [ ] **Step 3: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)(CheckKeepsTheAdviceCodes|FilmFeelCodes)" -count=1`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add internal/storymaker/studio_measured_check_test.go
git commit -m "storymaker: the three film-feel codes reach the check answer as advice"
```

