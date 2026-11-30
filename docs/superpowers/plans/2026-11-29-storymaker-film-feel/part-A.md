# Part A: Shots inside a scene

> Generated from the drafted and tested commits 02fe60a7a..e4191b9c8. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task A1: accept the camera cut ops wide, medium and close

**Files:**
- Modify: `internal/agent/native_tools_storymaker.go`
- Modify: `internal/storymaker/validate.go`
- Modify: `internal/storymaker/validate_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/validate_test.go`, replace:

```go
				t.Errorf("%s: %+v", scene, is)
			}
		}
	}
}
```

with:

```go
				t.Errorf("%s: %+v", scene, is)
			}
		}
	}
}

func TestValidateCameraCutOps(t *testing.T) {
	cam := func(beat string) string {
		return `{"id":"s1","actors":[{"cast":"anna"}],"beats":[` + beat + `]}`
	}
	for _, op := range []string{"wide", "medium", "close"} {
		for _, compose := range []string{"", "v2", "v3"} {
			s := storyOf(t, cam(`{"do":"camera","op":"`+op+`","target":"anna"}`))
			s.Style.Compose = compose
			for _, is := range Validate(&s, loadMini(t), DefaultLimits()) {
				if is.Severity == SeverityError || strings.HasSuffix(is.Path, "/op") {
					t.Errorf("%s at compose %q: %+v", op, compose, is)
				}
			}
		}
	}
	is := findIssue(validateScenes(t, cam(`{"do":"camera","op":"cut"}`)), CodeInvalidValue, SeverityError, "/scenes/0/beats/0/op")
	if is == nil || !strings.Contains(is.Message, `or a cut to wide, medium or close, not "cut"`) || !strings.Contains(is.Fix, `"op": "medium" to cut to a medium shot`) {
		t.Fatalf("cut op: %+v", is)
	}
	is = findIssue(validateScenes(t, cam(`{"do":"camera","op":"medium","duration":2}`)), CodeInvalidValue, SeverityWarning, "/scenes/0/beats/0/duration")
	if is == nil || is.Message != "A cut is instant; its duration is ignored." || !strings.Contains(is.Fix, `"op": "focus"`) {
		t.Fatalf("cut duration: %+v", is)
	}
	if findIssue(validateScenes(t, cam(`{"do":"camera","op":"zoom","duration":2}`)), CodeInvalidValue, SeverityWarning, "/scenes/0/beats/0/duration") != nil {
		t.Error("a zoom keeps its duration")
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run TestValidateCameraCutOps; go test ./internal/agent -run (?i)storymaker`
Expected: wide/medium/close were refused as "A camera op is zoom, pan, focus or shake"; "cut" had the old fix and a duration gave no warning

- [ ] **Step 3: Implement**

In `internal/agent/native_tools_storymaker.go`, replace:

```go
		// The names travel in the phase packet and the validator lists the closest ones; the compact schema keeps its 900 tokens.
		gesture, expression, ease = storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string")
	}
	op, with := storymakerEnum("zoom", "pan", "focus", "shake"), storymakerEnum("prev")
	cuePhrase := map[string]interface{}{"type": "string", "maxLength": 60}
	chartData := map[string]interface{}{
		"labels": storymakerArray(storymakerTyped("string")),
```

with:

```go
		// The names travel in the phase packet and the validator lists the closest ones; the compact schema keeps its 900 tokens.
		gesture, expression, ease = storymakerTyped("string"), storymakerTyped("string"), storymakerTyped("string")
	}
	op, with := storymakerEnum("zoom", "pan", "focus", "shake", "wide", "medium", "close"), storymakerEnum("prev")
	cuePhrase := map[string]interface{}{"type": "string", "maxLength": 60}
	chartData := map[string]interface{}{
		"labels": storymakerArray(storymakerTyped("string")),
```

In `internal/storymaker/validate.go`, replace:

```go
	case "camera":
		switch b.Op {
		case "zoom", "pan", "focus", "shake":
		case "":
			v.missing(bb, b, "op", " (zoom, pan, focus or shake)")
		default:
			v.errorf(CodeInvalidValue, bb+"/op", fmt.Sprintf("A camera op is zoom, pan, focus or shake, not %q.", clip(b.Op, 20)), `Use "op": "zoom".`)
		}
		if b.Target != "" {
			v.checkTarget(bb+"/target", b.Target, refs)
```

with:

```go
	case "camera":
		switch b.Op {
		case "zoom", "pan", "focus", "shake":
		case "wide", "medium", "close":
			// A cut is instant: a length or an amount has no meaning, so it is a warning, not an error.
			if b.Duration > 0 {
				v.warnf(CodeInvalidValue, bb+"/duration", "A cut is instant; its duration is ignored.", `Remove "duration", or use "op": "focus" for a camera move.`)
			} else if b.Amount > 0 {
				v.warnf(CodeInvalidValue, bb+"/amount", "A cut is instant; its duration is ignored.", `Remove "amount", or use "op": "focus" for a camera move.`)
			}
		case "":
			v.missing(bb, b, "op", " (zoom, pan, focus, shake, wide, medium or close)")
		default:
			v.errorf(CodeInvalidValue, bb+"/op", fmt.Sprintf("A camera op is zoom, pan, focus, shake, or a cut to wide, medium or close, not %q.", clip(b.Op, 20)), `Use "op": "medium" to cut to a medium shot, or "op": "zoom" to move the camera.`)
		}
		if b.Target != "" {
			v.checkTarget(bb+"/target", b.Target, refs)
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run TestValidateCameraCutOps; go test ./internal/agent -run (?i)storymaker`
Expected: TestValidateCameraCutOps PASS at compose "", v2, v3; internal/agent storymaker tests ok

- [ ] **Step 5: Commit**

```bash
git add internal/agent/native_tools_storymaker.go internal/storymaker/validate.go internal/storymaker/validate_test.go
git commit -m "storymaker: accept the camera cut ops wide, medium and close"
```

### Task A2: cut ops in the player, with shotFocus shared with the start framing

**Files:**
- Modify: `scripts/storymaker-bundle-parts.js`
- Create: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Create: `ui/js/storymaker/shots.js`

- [ ] **Step 1: Write the failing test**

Create `scripts/storymaker-tests/36-shots.mjs`:

```js
// Shots inside a scene (film feel part A): the cut ops wide, medium and close, the minimum shot length, SM.camera.cutTimes,
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
const SM = t.core();

const NARRATION = 'Eine Firewall prueft jedes Paket am Eingang und leitet es dann {1}weiter, wenn die Regeln es erlauben, {2}und sonst sperrt sie es sofort und meldet den Vorfall an die zustaendige Stelle im Netz.';

// film(style, sceneExtra): two actors on plain-stage, anna speaks.
function film(style, sceneExtra) {
    const scene = {
        id: 's1', environment: 'env.plain-stage', narration: NARRATION, speaker: 'anna',
        actors: [{ cast: 'anna', at: 'left', pose: 'stand' }, { cast: 'bo', at: 'right', pose: 'stand' }], beats: []
    };
    return {
        schema: 'storymaker/1', title: 'Shots', format: { aspect: '16:9', fps: 30 },
        style: Object.assign({ palette: 'sunny', font: 'default', captions: true }, style),
        cast: [{ id: 'anna', name: 'Anna', character: 'char.office-woman-1' }, { id: 'bo', name: 'Bo', character: 'char.office-woman-1' }],
        scenes: [Object.assign(scene, sceneExtra)]
    };
}
const compile = story => SM.compile(story, {}, t.catalog);
const sceneOf = out => out.timeline.scenes[0];
const cueT = (out, n) => sceneOf(out).narration.cues[n];
const issuesOf = (out, code) => out.report.issues.filter(i => i.code === code);

check('a cut at a cue is a zero-length segment on zoom, cx and cy, and the player shows it from that time', () => {
    const base = compile(film({ compose: 'v2' }, { beats: [{ do: 'wait', seconds: 0.1 }] }));
    const t1 = cueT(base, 1);
    const out = compile(film({ compose: 'v2' }, { beats: [{ do: 'camera', op: 'close', cue: 1 }] }));
    const cam = sceneOf(out).camera;
    for (const track of [cam.zoom, cam.cx, cam.cy]) {
        assert.equal(track.segs.length, 1, 'one segment');
        assert.equal(track.segs[0].t0, track.segs[0].t1, 'zero length');
        near(track.segs[0].t0, t1, 1e-9, 'at the cue');
    }
    near(SM.camera.at(cam, t1 - 0.01).zoom, 1, 1e-9, 'wide before');
    near(SM.camera.at(cam, t1).zoom, 1.9, 1e-9, 'close at the cut');
    // no target: the speaker (anna, left) is the subject
    const anna = sceneOf(out).entities.find(e => e.id === 'anna');
    near(SM.camera.at(cam, t1).cx, anna.x.at(t1), 1e-6, 'the camera is on the speaker');
    assert.equal(issuesOf(out, 'invalid_value').length, 0);
    assert.equal(SM.compose.hasOwnCamera(film({}, { beats: [{ do: 'camera', op: 'wide' }] }).scenes[0]), true, 'a cut is an own camera');
    near(SM.camera.at(cam, 60).zoom, 1.9, 1e-9, 'and the v2 push-in stays off');
});

check('a cut with a target frames it; wide ignores the target; the next beat starts at the cut', () => {
    const out = compile(film({}, { beats: [
        { do: 'camera', op: 'medium', target: 'bo', cue: 1 },
        { do: 'pose', who: 'anna', pose: 'stand' },
        { do: 'camera', op: 'wide', target: 'bo', cue: 2 }
    ] }));
    const sc = sceneOf(out), bo = sc.entities.find(e => e.id === 'bo');
    near(SM.camera.at(sc.camera, cueT(out, 1)).zoom, 1.35, 1e-9, 'medium');
    near(SM.camera.at(sc.camera, cueT(out, 1)).cx, bo.x.at(0), 1e-6, 'on bo');
    const w = SM.camera.at(sc.camera, cueT(out, 2) + 0.01);
    near(w.zoom, 1, 1e-9, 'wide');
    near(w.cx, 960, 1e-6, 'wide shows the whole stage');
    const pose = sc.entities.find(e => e.id === 'anna').pose.steps.find(s => s.t > 0);
    near(pose.t, cueT(out, 1), 1e-9, 'the next beat starts at the cut (no duration, no lead)');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 36-shots.mjs: a camera close beat at cue 1 left zoom/cx/cy without a segment (0 !== 1) and medium stayed at zoom 1

- [ ] **Step 3: Implement**

In `scripts/storymaker-bundle-parts.js`, replace:

```js
  'ui/js/storymaker/blocks-plans.js',
  'ui/js/storymaker/beats-blocks.js',
  'ui/js/storymaker/compose.js',
  'ui/js/storymaker/beats.js',
  'ui/js/storymaker/lint.js',
  'ui/js/storymaker/checks.js',
```

with:

```js
  'ui/js/storymaker/blocks-plans.js',
  'ui/js/storymaker/beats-blocks.js',
  'ui/js/storymaker/compose.js',
  'ui/js/storymaker/shots.js',
  'ui/js/storymaker/beats.js',
  'ui/js/storymaker/lint.js',
  'ui/js/storymaker/checks.js',
```

In `ui/js/storymaker/beats.js`, replace:

```js

        var firstActor = null;
        for (var q = 0; q < entities.length; q++) if (entities[q].type === 'actor') { firstActor = entities[q]; break; }
        var startFocus = scene.camera && scene.camera.target ? focusOf(scene.camera.target, 0) : null;
        if (!startFocus && framing !== 'wide' && firstActor) startFocus = focusOf(firstActor.id, 0);
        cam.zoom.init = SM.camera.FRAMING[framing];
        // composition v2 with captions: a medium shot lowers the feet from 86 to 78 percent of the frame, above the caption box
        if (composeV2 && stage.captionSafe && framing === 'medium' && !(scene.camera && scene.camera.target) && firstActor) {
            startFocus.y = SM.compose.mediumFocusY(firstActor.y.at(0), cam.zoom.init, stage.vis.h);
        }
        if (startFocus) { cam.cx.init = startFocus.x; cam.cy.init = startFocus.y; }

        // ---- beats
        function walkSeconds(from, to) {
```

with:

```js

        var firstActor = null;
        for (var q = 0; q < entities.length; q++) if (entities[q].type === 'actor') { firstActor = entities[q]; break; }
        // The starting camera and the cut ops share SM.shots.shotFocus. The start keeps its own subject rule: the camera target,
        // else the first actor (a wide start without a target stays on the stage centre).
        var shotCtx = { stage: stage, focusOf: focusOf, find: find, fallback: firstActor ? firstActor.id : null, composeV2: composeV2, speaker: speakerActor, firstActor: firstActor };
        var startShot = SM.shots.shotFocus(framing, scene.camera && scene.camera.target ? scene.camera.target : null, 0, shotCtx);
        cam.zoom.init = startShot.zoom;
        cam.cx.init = startShot.x;
        cam.cy.init = startShot.y;

        // ---- beats
        function walkSeconds(from, to) {
```

In `ui/js/storymaker/beats.js`, replace:

```js
            camera: {
                dur: function (b) { return (b.op === 'shake' ? DEF.shake : DEF.camera) * f; },
                run: function (b, j, t0, dur) {
                    var ease = easeOf(b), z = cam.zoom.at(t0), f = b.target ? focusOf(b.target, t0) : null;
                    if (b.op === 'zoom') {
                        SM.camera.addZoom(cam, t0, t0 + dur, z * (b.amount > 0 ? b.amount : 1.25), ease);
```

with:

```js
            camera: {
                dur: function (b) { return (b.op === 'shake' ? DEF.shake : DEF.camera) * f; },
                run: function (b, j, t0, dur) {
                    if (SM.shots.isCut(b)) { SM.shots.applyCut(cam, b, t0, shotCtx); return; }
                    var ease = easeOf(b), z = cam.zoom.at(t0), f = b.target ? focusOf(b.target, t0) : null;
                    if (b.op === 'zoom') {
                        SM.camera.addZoom(cam, t0, t0 + dur, z * (b.amount > 0 ? b.amount : 1.25), ease);
```

In `ui/js/storymaker/beats.js`, replace:

```js
        // string that resolves to no instance (a camera on a spot) has none.
        function targetOf(b, j) {
            if (b.do === 'show' || b.do === 'chart') return showTarget(b, j);
            return b.do === 'wait' || b.do === 'sfx' ? null : find(b.who || b.target);
        }

        var cursor = plan.T, prev = null, anchor = null, beatsEnd = 0, lastEnd = new Map(), log = [];
```

with:

```js
        // string that resolves to no instance (a camera on a spot) has none.
        function targetOf(b, j) {
            if (b.do === 'show' || b.do === 'chart') return showTarget(b, j);
            return b.do === 'wait' || b.do === 'sfx' || SM.shots.isCut(b) ? null : find(b.who || b.target);
        }

        var cursor = plan.T, prev = null, anchor = null, beatsEnd = 0, lastEnd = new Map(), log = [];
```

In `ui/js/storymaker/beats.js`, replace:

```js
            if (!tgt && SM.beatBlocks.isBlockBeat(b)) return;   // a block that failed its check is skipped like an unsupported beat
            var floor = tgt ? (lastEnd.get(tgt) || 0) : 0;
            // a walk measures its distance from the target's position at floor: only same-target beats move that track
            var dur = typeof b.duration === 'number' && b.duration >= 0 ? b.duration : spec.dur(b, floor, tgt);
            // impact: the chosen take's impact for an sfx, 0 for a sound the catalog lacks and for every other beat
            var delay = b.delay > 0 ? b.delay : 0, lead = SM.motion.leadOf(b, dur), impact = b.do === 'sfx' ? sfxImpact(b, j) : 0, cueT, byPrev = false, t;
            if (b.cue !== undefined && b.cue !== null) {
```

with:

```js
            if (!tgt && SM.beatBlocks.isBlockBeat(b)) return;   // a block that failed its check is skipped like an unsupported beat
            var floor = tgt ? (lastEnd.get(tgt) || 0) : 0;
            // a walk measures its distance from the target's position at floor: only same-target beats move that track
            // a cut is instant: it has no duration (the validator warns about one) and no lead
            var dur = SM.shots.isCut(b) ? 0 : (typeof b.duration === 'number' && b.duration >= 0 ? b.duration : spec.dur(b, floor, tgt));
            // impact: the chosen take's impact for an sfx, 0 for a sound the catalog lacks and for every other beat
            var delay = b.delay > 0 ? b.delay : 0, lead = SM.motion.leadOf(b, dur), impact = b.do === 'sfx' ? sfxImpact(b, j) : 0, cueT, byPrev = false, t;
            if (b.cue !== undefined && b.cue !== null) {
```

Create `ui/js/storymaker/shots.js`:

```js
// Storymaker player: shots inside a scene. A framing (wide, medium, close) is a camera window; shotFocus gives the zoom and the
// focus point for one framing, and both the scene's starting camera and the cut ops (wide, medium, close camera beats) use it.
// Classic script; publishes StorymakerCore.shots.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var CUT_OPS = { wide: true, medium: true, close: true };
    var MIN_SHOT = 0.5;   // seconds; a shot shorter than this flickers

    function isCut(b) { return !!b && b.do === 'camera' && CUT_OPS[b.op] === true; }

    // shotFocus(framing, subject, t, ctx) = {zoom, x, y}: the camera for one framing at scene time t.
    //   subject  a target ref (actor, instance, spot, board) or null; the framing's own choice when null
    //   ctx      {stage, focusOf(ref, t), find(ref), fallback (ref used when the subject gives nothing), composeV2}
    // A subject that gives no point falls back like no subject. Without any point the camera stays on the stage centre.
    // Medium without a subject, in composition v2 with captions, lowers the feet above the caption box (compose.mediumFocusY).
    function shotFocus(framing, subject, t, ctx) {
        var stage = ctx.stage, zoom = SM.camera.FRAMING[framing] || 1;
        var f = subject ? ctx.focusOf(subject, t) : null;
        if (!f && framing !== 'wide' && ctx.fallback) f = ctx.focusOf(ctx.fallback, t);
        if (!f) return { zoom: zoom, x: stage.vis.x + stage.vis.w / 2, y: stage.vis.y + stage.vis.h / 2 };
        var out = { zoom: zoom, x: f.x, y: f.y };
        if (ctx.composeV2 && stage.captionSafe && framing === 'medium' && !subject && ctx.fallback) {
            var actor = ctx.find(ctx.fallback);
            if (actor && actor.type === 'actor') out.y = SM.compose.mediumFocusY(actor.y.at(t), zoom, stage.vis.h);
        }
        return out;
    }

    // cutSubject(b, ctx): the ref a cut shows. wide ignores the target; else the target, the speaker on stage, the first actor.
    function cutSubject(b, t, ctx) {
        if (b.op === 'wide') return { subject: null, fallback: null };
        var speaker = ctx.speaker && ctx.speaker.alpha.at(t) > 0 ? ctx.speaker : null;
        var who = speaker || ctx.firstActor;
        return { subject: b.target || null, fallback: who ? who.id : null };
    }

    // applyCut(cam, b, t, ctx): a zero-length segment on zoom, cx and cy.
    function applyCut(cam, b, t, ctx) {
        var s = cutSubject(b, t, ctx);
        var shot = shotFocus(b.op, s.subject, t, { stage: ctx.stage, focusOf: ctx.focusOf, find: ctx.find, fallback: s.fallback, composeV2: ctx.composeV2 });
        SM.camera.addZoom(cam, t, t, shot.zoom, 'linear');
        SM.camera.addPan(cam, t, t, shot.x, shot.y, 'linear');
        return shot;
    }

    SM.shots = { CUT_OPS: CUT_OPS, MIN_SHOT: MIN_SHOT, isCut: isCut, shotFocus: shotFocus, applyCut: applyCut };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 330 passed, 0 failed (all earlier modules unchanged); check:ui ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-bundle-parts.js scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js ui/js/storymaker/shots.js
git commit -m "storymaker: cut ops in the player, with shotFocus shared with the start framing"
```

### Task A3: drop cuts closer than 0.5 s with a warning

**Files:**
- Modify: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
    const pose = sc.entities.find(e => e.id === 'anna').pose.steps.find(s => s.t > 0);
    near(pose.t, cueT(out, 1), 1e-9, 'the next beat starts at the cut (no duration, no lead)');
});
```

with:

```js
    const pose = sc.entities.find(e => e.id === 'anna').pose.steps.find(s => s.t > 0);
    near(pose.t, cueT(out, 1), 1e-9, 'the next beat starts at the cut (no duration, no lead)');
});

check('a cut closer than 0.5 s to the previous cut or the narration start is dropped with an invalid_value warning', () => {
    const out = compile(film({}, { beats: [
        { do: 'camera', op: 'medium', cue: 1 },
        { do: 'camera', op: 'close', cue: 1, delay: 0.3 }
    ] }));
    const cam = sceneOf(out).camera;
    assert.equal(cam.zoom.segs.length, 1, 'only the first cut stays');
    near(SM.camera.at(cam, cueT(out, 1) + 1).zoom, 1.35, 1e-9);
    const w = issuesOf(out, 'invalid_value');
    assert.equal(w.length, 1);
    assert.equal(w[0].severity, 'warning');
    assert.equal(w[0].path, '/scenes/0/beats/1');
    assert.equal(w[0].message, 'This cut comes 0.3 s after the previous one; a shot shorter than 0.5 s flickers, so the player drops it.');
    assert.equal(w[0].fix, 'Cue the cut on a later phrase with cue_phrase, or remove it.');

    const early = compile(film({}, { beats: [{ do: 'camera', op: 'close', delay: 0.2 }] }));
    assert.equal(sceneOf(early).camera.zoom.segs.length, 0, 'a cut right at the narration start is dropped too');
    assert.equal(issuesOf(early, 'invalid_value').length, 1);
    const ok = compile(film({}, { beats: [{ do: 'camera', op: 'medium', cue: 1 }, { do: 'camera', op: 'close', cue: 1, delay: 0.5 }] }));
    assert.equal(sceneOf(ok).camera.zoom.segs.length, 2, 'exactly 0.5 s apart stays');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 36-shots.mjs: a close cut 0.3 s after a medium cut stayed (2 !== 1 zoom segments) and gave no invalid_value warning

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js
            return sfxPicks[j].impact;
        }

        var kinds = {
            enter: {
                dur: function () { return DEF.enter * f; },
```

with:

```js
            return sfxPicks[j].impact;
        }

        // keepCut(b, j, t0): a cut less than 0.5 s after the narration start or after another cut flickers, so the player drops it.
        var cutStarts = [];
        function keepCut(b, j, t0) {
            var gap = t0 - plan.T, what = 'the narration start';
            for (var i = 0; i < cutStarts.length; i++) {
                var d = Math.abs(t0 - cutStarts[i]);
                if (d < gap || gap < 0) { gap = d; what = 'the previous one'; }
            }
            if (gap >= SM.shots.MIN_SHOT - 1e-6) { cutStarts.push(t0); return true; }
            issues.push(P.issue('warning', sid, beatPath(j), 'invalid_value',
                'This cut comes ' + Math.max(0, gap).toFixed(1) + ' s after ' + what +
                '; a shot shorter than ' + SM.shots.MIN_SHOT + ' s flickers, so the player drops it.',
                { fix: 'Cue the cut on a later phrase with cue_phrase, or remove it.', at_seconds: t0 }));
            return false;
        }

        var kinds = {
            enter: {
                dur: function () { return DEF.enter * f; },
```

In `ui/js/storymaker/beats.js`, replace:

```js
            camera: {
                dur: function (b) { return (b.op === 'shake' ? DEF.shake : DEF.camera) * f; },
                run: function (b, j, t0, dur) {
                    if (SM.shots.isCut(b)) { SM.shots.applyCut(cam, b, t0, shotCtx); return; }
                    var ease = easeOf(b), z = cam.zoom.at(t0), f = b.target ? focusOf(b.target, t0) : null;
                    if (b.op === 'zoom') {
                        SM.camera.addZoom(cam, t0, t0 + dur, z * (b.amount > 0 ? b.amount : 1.25), ease);
```

with:

```js
            camera: {
                dur: function (b) { return (b.op === 'shake' ? DEF.shake : DEF.camera) * f; },
                run: function (b, j, t0, dur) {
                    if (SM.shots.isCut(b)) { if (keepCut(b, j, t0)) SM.shots.applyCut(cam, b, t0, shotCtx); return; }
                    var ease = easeOf(b), z = cam.zoom.at(t0), f = b.target ? focusOf(b.target, t0) : null;
                    if (b.op === 'zoom') {
                        SM.camera.addZoom(cam, t0, t0 + dur, z * (b.amount > 0 ? b.amount : 1.25), ease);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 331 passed, 0 failed; check:ui ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: drop cuts closer than 0.5 s with a warning"
```

### Task A4: SM.camera.cutTimes and scene.cuts / scene.beatTimes on the compiled timeline

**Files:**
- Modify: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/camera.js`
- Modify: `ui/js/storymaker/compile.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
    const ok = compile(film({}, { beats: [{ do: 'camera', op: 'medium', cue: 1 }, { do: 'camera', op: 'close', cue: 1, delay: 0.5 }] }));
    assert.equal(sceneOf(ok).camera.zoom.segs.length, 2, 'exactly 0.5 s apart stays');
});
```

with:

```js
    const ok = compile(film({}, { beats: [{ do: 'camera', op: 'medium', cue: 1 }, { do: 'camera', op: 'close', cue: 1, delay: 0.5 }] }));
    assert.equal(sceneOf(ok).camera.zoom.segs.length, 2, 'exactly 0.5 s apart stays');
});

check('cutTimes lists the scene-local zero-length camera segments; the compiled scene keeps cuts and beatTimes', () => {
    const cam = SM.camera.create(1, 960, 540);
    SM.camera.addZoom(cam, 0, 0, 1.2, 'linear');              // a segment at 0 is the start, not a cut
    SM.camera.addZoom(cam, 2, 2, 1.9, 'linear'); SM.camera.addPan(cam, 2, 2, 10, 20, 'linear');
    SM.camera.addZoom(cam, 3, 4, 1.2, 'ease-in-out');         // a tween is no cut
    SM.camera.addPan(cam, 1, 1, 5, 5, 'linear');
    assert.deepEqual(Array.from(SM.camera.cutTimes(cam)), [1, 2]);
    const many = SM.camera.create(1, 0, 0);
    for (let k = 1; k <= 100; k++) SM.camera.addZoom(many, k, k, 1.3, 'linear');
    assert.equal(SM.camera.cutTimes(many).length, 64, 'at most 64');
    assert.equal(SM.camera.cutTimes(many, 30).length, 64);

    const out = compile(film({}, { beats: [{ do: 'camera', op: 'close', cue: 1 }, { do: 'camera', op: 'zoom', amount: 1.2, duration: 0, cue: 2 }, { do: 'wait', seconds: 1 }] }));
    const sc = sceneOf(out);
    assert.equal(sc.cuts.length, 2, 'a cut beat and an old zero-duration camera beat both count');
    near(sc.cuts[0], cueT(out, 1), 1e-9); near(sc.cuts[1], cueT(out, 2), 1e-9);
    assert.equal(sc.beatTimes.map(b => b.j + b.do).join(), '0camera,1camera,2wait');
    near(sc.beatTimes[0].start, cueT(out, 1), 1e-9);
    assert.ok(!JSON.stringify(out.report).includes('beatTimes') && !JSON.stringify(out.schedule).includes('beatTimes'), 'not in the report or the schedule');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; npm run check:ui`
Expected: new test only; SM.camera.cutTimes and scene.cuts did not exist before this commit (not run separately)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/camera.js`, replace:

```js
        return e;
    }

    SM.camera = {
        FRAMING: FRAMING, MAX_ZOOM: MAX_ZOOM, create: create, clampZoom: clampZoom, addZoom: addZoom, addPan: addPan,
        addShake: addShake, at: at, end: end
    };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

with:

```js
        return e;
    }

    // cutTimes(cam, fps): the scene-local times > 0 of the zero-length zoom, cx and cy segments (a cut, an automatic cut or a
    // camera beat with duration 0), ascending, one per frame (one per instant without fps), at most 64.
    var MAX_CUTS = 64;
    function cutTimes(cam, fps) {
        var all = [];
        [cam.zoom, cam.cx, cam.cy].forEach(function (track) {
            track.segs.forEach(function (s) { if (s.t1 === s.t0 && s.t0 > 0) all.push(s.t0); });
        });
        all.sort(function (a, b) { return a - b; });
        var out = [], lastKey = null;
        for (var i = 0; i < all.length && out.length < MAX_CUTS; i++) {
            var key = fps > 0 ? Math.round(all[i] * fps) : Math.round(all[i] * 1e6);
            if (key === lastKey) continue;
            lastKey = key;
            out.push(all[i]);
        }
        return out;
    }

    SM.camera = {
        FRAMING: FRAMING, MAX_ZOOM: MAX_ZOOM, create: create, clampZoom: clampZoom, addZoom: addZoom, addPan: addPan,
        addShake: addShake, at: at, end: end, cutTimes: cutTimes, MAX_CUTS: MAX_CUTS
    };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

In `ui/js/storymaker/compile.js`, replace:

```js
                tf: plan.tf, transition: plan.transition, requested_transition: plan.requested, env: envEntry, variant: variant,
                narration: n, entities: built.entities, camera: built.camera, framing: built.framing,
                code: codeInfo ? { error: codeInfo.error || null, duration: codeInfo.duration || null } : null, stages: {},
                codeLayout: codeInfo && codeInfo.blocks ? SM.blocks.revive(codeInfo.blocks, cat) : null
            };
            scenes.push(scene);
            if (i === 0) firstScene = { id: sc.id, narrated: n.words > 0, log: built.log || [] };
```

with:

```js
                tf: plan.tf, transition: plan.transition, requested_transition: plan.requested, env: envEntry, variant: variant,
                narration: n, entities: built.entities, camera: built.camera, framing: built.framing,
                code: codeInfo ? { error: codeInfo.error || null, duration: codeInfo.duration || null } : null, stages: {},
                codeLayout: codeInfo && codeInfo.blocks ? SM.blocks.revive(codeInfo.blocks, cat) : null,
                // worker only (never in the report or the schedule): the camera cuts and the beat times that checks and the layout read
                cuts: SM.camera.cutTimes(built.camera, fps),
                beatTimes: (built.log || []).map(function (l) { return { j: l.j, do: l.kind, start: l.start, end: l.end }; })
            };
            scenes.push(scene);
            if (i === 0) firstScene = { id: sc.id, narrated: n.words > 0, log: built.log || [] };
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 332 passed, 0 failed; scene.cuts and beatTimes are absent from the report and the schedule (asserted)

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/camera.js ui/js/storymaker/compile.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: SM.camera.cutTimes and scene.cuts / scene.beatTimes on the compiled timeline"
```

### Task A5: automatic cut plan for v3 scenes with two actors

**Files:**
- Modify: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/beats.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/shots.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
    near(sc.beatTimes[0].start, cueT(out, 1), 1e-9);
    assert.ok(!JSON.stringify(out.report).includes('beatTimes') && !JSON.stringify(out.schedule).includes('beatTimes'), 'not in the report or the schedule');
});
```

with:

```js
    near(sc.beatTimes[0].start, cueT(out, 1), 1e-9);
    assert.ok(!JSON.stringify(out.report).includes('beatTimes') && !JSON.stringify(out.schedule).includes('beatTimes'), 'not in the report or the schedule');
});

check('compose v3: a two-actor scene goes wide, medium, wide at the talking stretch; v2 has no cuts and keeps the push-in', () => {
    const v3 = compile(film({ compose: 'v3' }));
    const sc = sceneOf(v3), n = sc.narration, zoom = s => SM.camera.at(sc.camera, s).zoom;
    const from = n.start + 2.5, to = n.start + n.seconds - 1;
    assert.equal(sc.cuts.length, 2);
    near(sc.cuts[0], from, 1e-9); near(sc.cuts[1], to, 1e-9);
    near(zoom(from - 0.01), 1, 1e-9, 'wide establishing shot'); near(zoom(from + 0.01), 1.35, 1e-9, 'medium on the speaker'); near(zoom(to + 0.01), 1, 1e-9, 'back to wide');
    const anna = sc.entities.find(e => e.id === 'anna');
    near(SM.camera.at(sc.camera, from + 0.01).cx, anna.x.at(0), 1e-6, 'on the speaker');

    const v2 = compile(film({ compose: 'v2' })), sc2 = sceneOf(v2);
    assert.equal(sc2.cuts.length, 0, 'no cuts at v2');
    near(SM.camera.at(sc2.camera, 60).zoom, 1.08, 1e-6, 'the push-in stays');

    // a walk inside the stretch splits it; the longer half wins. A block, one actor or an own camera keep the push-in.
    const walk = compile(film({ compose: 'v3' }, { beats: [{ do: 'walk', who: 'bo', to: 'center', cue: 1 }] }));
    const w = sceneOf(walk);
    assert.equal(w.cuts.length, 2);
    assert.ok(w.cuts[0] > cueT(walk, 1) || w.cuts[1] < cueT(walk, 1), 'the stretch does not overlap the walk');
    const block = compile(film({ compose: 'v3' }, { beats: [{ do: 'show', icon: 'icon.lock', at: 'center', cue: 1 }] }));
    assert.equal(sceneOf(block).cuts.length, 0, 'a block keeps the push-in');
    const one = film({ compose: 'v3' }); one.scenes[0].actors.pop();
    assert.equal(sceneOf(compile(one)).cuts.length, 0, 'one actor');
    assert.equal(sceneOf(compile(film({ compose: 'v3' }, { camera: { framing: 'wide', target: 'left' } }))).cuts.length, 0, 'an own camera');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; npm run check:ui`
Expected: new test only; before this commit a v3 two-actor scene had no cuts (the 36-shots assertion cuts.length === 2 could not hold, not run separately)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/beats.js`, replace:

```js
        for (var q = 0; q < entities.length; q++) if (entities[q].type === 'actor') { firstActor = entities[q]; break; }
        // The starting camera and the cut ops share SM.shots.shotFocus. The start keeps its own subject rule: the camera target,
        // else the first actor (a wide start without a target stays on the stage centre).
        var shotCtx = { stage: stage, focusOf: focusOf, find: find, fallback: firstActor ? firstActor.id : null, composeV2: composeV2, speaker: speakerActor, firstActor: firstActor };
        var startShot = SM.shots.shotFocus(framing, scene.camera && scene.camera.target ? scene.camera.target : null, 0, shotCtx);
        cam.zoom.init = startShot.zoom;
        cam.cx.init = startShot.x;
```

with:

```js
        for (var q = 0; q < entities.length; q++) if (entities[q].type === 'actor') { firstActor = entities[q]; break; }
        // The starting camera and the cut ops share SM.shots.shotFocus. The start keeps its own subject rule: the camera target,
        // else the first actor (a wide start without a target stays on the stage centre).
        var shotCtx = { stage: stage, focusOf: focusOf, find: find, fallback: firstActor ? firstActor.id : null, composeV2: composeV2, speaker: speakerActor && speakerActor.type === 'actor' ? speakerActor : null, firstActor: firstActor };
        var startShot = SM.shots.shotFocus(framing, scene.camera && scene.camera.target ? scene.camera.target : null, 0, shotCtx);
        cam.zoom.init = startShot.zoom;
        cam.cx.init = startShot.x;
```

In `ui/js/storymaker/beats.js`, replace:

```js
        if (popEntry) sfxEvents = sfxEvents.concat(SM.motion.autoSfxEvents({ sceneId: sid, log: log, beats: beats, entry: popEntry, lastTake: lastTake }));

        // composition v2: a scene without its own camera pushes in slowly onto the speaker (or the hero prop)
        if (composeV2 && !SM.compose.hasOwnCamera(scene)) {
            var pushEnd = Math.max(beatsEnd, plan.narration.start + plan.narration.seconds), pushRef = speakerActor || hero;
            var pushFocus = pushRef ? focusOf(pushRef.id, 0) : null;
            if (pushEnd > 0) {
```

with:

```js
        if (popEntry) sfxEvents = sfxEvents.concat(SM.motion.autoSfxEvents({ sceneId: sid, log: log, beats: beats, entry: popEntry, lastTake: lastTake }));

        // composition v2: a scene without its own camera pushes in slowly onto the speaker (or the hero prop)
        // composition v3: the automatic cut plan (medium on the speaker while they talk, then wide) replaces the push-in
        var autoPlan = SM.compose.isV3(c.story) ? SM.shots.autoCuts(scene, log, { T: plan.T, narrationEnd: plan.narration.start + plan.narration.seconds, speaker: shotCtx.speaker, placed: placed }) : null;
        if (autoPlan) autoPlan.forEach(function (cut) { SM.shots.applyCut(cam, { op: cut.op }, cut.t, shotCtx); });
        if (composeV2 && !autoPlan && !SM.compose.hasOwnCamera(scene)) {
            var pushEnd = Math.max(beatsEnd, plan.narration.start + plan.narration.seconds), pushRef = speakerActor || hero;
            var pushFocus = pushRef ? focusOf(pushRef.id, 0) : null;
            if (pushEnd > 0) {
```

In `ui/js/storymaker/shots.js`, replace:

```js
        return shot;
    }

    SM.shots = { CUT_OPS: CUT_OPS, MIN_SHOT: MIN_SHOT, isCut: isCut, shotFocus: shotFocus, applyCut: applyCut };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

with:

```js
        return shot;
    }

    // ---- the automatic cut plan (compose v3)
    var AUTO_FROM = 2.5, AUTO_TAIL = 1.0, AUTO_MIN = 3, AUTO_PAD = 0.3;
    // These beats move or change the picture, so a close shot during them can hide what happens. Pose, gesture, emote, look,
    // sfx and wait do not.
    var BLOCKING = { show: true, hide: true, enter: true, exit: true, walk: true, move: true, highlight: true, camera: true, say: true };

    // autoCuts(scene, log, ctx) = [{t, op: 'medium'}, {t, op: 'wide'}] or null. ctx: {T, narrationEnd, speaker, placed}.
    // It applies when the scene has no own camera, the speaker is a placed actor, at least two actors are placed and the scene
    // has no block and no chart. The talking stretch is the longest interval inside [T + 2.5, narrationEnd - 1] that overlaps
    // no [start, end + 0.3] of a blocking beat; at 3 s or more the plan is medium at its start and wide at its end. A pure
    // function of the scene and the beat log.
    function autoCuts(scene, log, ctx) {
        if (!ctx.speaker || ctx.placed < 2 || SM.compose.hasOwnCamera(scene)) return null;
        var beats = scene.beats || [], i;
        for (i = 0; i < beats.length; i++) if (SM.beatBlocks.isBlockBeat(beats[i])) return null;
        var lo = ctx.T + AUTO_FROM, hi = ctx.narrationEnd - AUTO_TAIL;
        if (!(hi - lo >= AUTO_MIN)) return null;
        var busy = [];
        (log || []).forEach(function (l) { if (BLOCKING[l.kind]) busy.push([l.start, l.end + AUTO_PAD]); });
        busy.sort(function (a, b) { return a[0] - b[0]; });
        var best = null, from = lo;
        function consider(a, b) { if (b - a > (best ? best[1] - best[0] : 0)) best = [a, b]; }
        for (i = 0; i < busy.length; i++) {
            if (busy[i][1] <= from) continue;
            if (busy[i][0] >= hi) break;
            if (busy[i][0] > from) consider(from, busy[i][0]);
            from = Math.max(from, busy[i][1]);
        }
        if (from < hi) consider(from, hi);
        if (!best || best[1] - best[0] < AUTO_MIN - 1e-9) return null;
        return [{ t: best[0], op: 'medium' }, { t: best[1], op: 'wide' }];
    }

    SM.shots = { CUT_OPS: CUT_OPS, MIN_SHOT: MIN_SHOT, isCut: isCut, shotFocus: shotFocus, applyCut: applyCut, autoCuts: autoCuts };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 333 passed, 0 failed; the v2 scene keeps cuts.length 0 and the 1.08 push-in

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/beats.js ui/js/storymaker/player.bundle.js ui/js/storymaker/shots.js
git commit -m "storymaker: automatic cut plan for v3 scenes with two actors"
```

### Task A6: code-scene camera tweens with dur 0 are cuts in the code-scene info

**Files:**
- Modify: `scripts/storymaker-tests/07-workers.mjs`
- Modify: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/codescene.js`
- Modify: `ui/js/storymaker/compile.js`
- Modify: `ui/js/storymaker/host-core.js`
- Modify: `ui/js/storymaker/host.bundle.js` (generated)
- Modify: `ui/js/storymaker/player.bundle.js` (generated)
- Modify: `ui/js/storymaker/worker-scene.js`

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/07-workers.mjs`, replace:

```js
    assert.equal(frameEarly.ok, false, 'a frame before build is an error');
    const built = await c.call({ type: 'build', opts });
    assert.equal(built.ok, true); assert.equal(built.duration, 5);
    assert.deepEqual(plain(built.needs), ['catalog:rig/human.json', 'font:default/400']);
    const loaded = await c.call({ type: 'assets', assets: { 'catalog:rig/human.json': files.rig }, fonts: [font] });
    assert.equal(loaded.ok, true);
```

with:

```js
    assert.equal(frameEarly.ok, false, 'a frame before build is an error');
    const built = await c.call({ type: 'build', opts });
    assert.equal(built.ok, true); assert.equal(built.duration, 5);
    assert.deepEqual(plain(built.cuts), [], 'the build reply carries the camera cuts (none in s3)');
    assert.deepEqual(plain(built.needs), ['catalog:rig/human.json', 'font:default/400']);
    const loaded = await c.call({ type: 'assets', assets: { 'catalog:rig/human.json': files.rig }, fonts: [font] });
    assert.equal(loaded.ok, true);
```

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
// Shots inside a scene (film feel part A): the cut ops wide, medium and close, the minimum shot length, SM.camera.cutTimes,
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
```

with:

```js
// Shots inside a scene (film feel part A): the cut ops wide, medium and close, the minimum shot length, SM.camera.cutTimes,
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPlayer } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
```

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
    assert.equal(sceneOf(compile(one)).cuts.length, 0, 'one actor');
    assert.equal(sceneOf(compile(film({ compose: 'v3' }, { camera: { framing: 'wide', target: 'left' } }))).cuts.length, 0, 'an own camera');
});
```

with:

```js
    assert.equal(sceneOf(compile(one)).cuts.length, 0, 'one actor');
    assert.equal(sceneOf(compile(film({ compose: 'v3' }, { camera: { framing: 'wide', target: 'left' } }))).cuts.length, 0, 'an own camera');
});

// runScene(source): builds the code scene s3 of the shared firewall fixture from this source.
function runScene(source) {
    const ctx = loadPlayer();
    vm.runInContext(t.bundleScene(source, 's3'), ctx);
    const C = ctx.StorymakerCore, plan = C.planTiming(t.firewall, {}, t.catalog), sc = plan.scenes.s3;
    const opts = { sceneId: 's3', index: sc.index, catalog: t.catalog, aspect: '16:9', width: 1920, height: 1080, fps: 30, cues: sc.cues, palette: plan.palette, families: plan.fontFamilies, styleFont: 'default', safe: t.catalog.stage.safe, environment: sc.environment, variant: sc.variant };
    return { build: () => C.codescene.build(ctx.self.__smScene, opts) };
}

check('a code scene camera tween with dur 0 is a cut: the code-scene info carries it and the compiled scene keeps it', () => {
    const src = 'export default function scene(api) { api.duration(6); api.camera.zoom(1.9, { start: 2, dur: 0 }); api.camera.pan("right", { start: 4, dur: 0 }); api.camera.zoom(1.2, { start: 1, dur: 0.8 }); }';
    const info = runScene(src).build();
    assert.deepEqual(Array.from(info.cuts), [2, 4], 'a tween is no cut');
    const story = { schema: 'storymaker/1', title: 'C', format: { aspect: '16:9', fps: 30 }, style: {}, cast: [], scenes: [{ id: 'c', kind: 'code', narration: 'Eins.' }] };
    const out = SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: info.duration, explicit: true, cuts: info.cuts } } });
    assert.equal(sceneOf(out).cuts.join(), '2,4');
    assert.equal(sceneOf(SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: 6 } } })).cuts.length, 0);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; npm run check:ui`
Expected: new test only; the code-scene info had no cuts field before this commit (not run separately)

- [ ] **Step 3: Implement**

In `ui/js/storymaker/codescene.js`, replace:

```js
        var motionEnd = SM.camera.end(cam);
        state.entities.forEach(function (e) { var end = S.entityEnd(e); if (end > motionEnd) motionEnd = end; });
        var duration = state.duration !== null ? state.duration : Math.min(MAX_DURATION, Math.max(1, motionEnd + 0.5));
        return { duration: duration, explicit: state.duration !== null, entities: state.entities, camera: cam, onFrame: state.onFrame, needs: SM.textures.expand(opts.catalog, Object.keys(state.needs).sort()), issues: state.issues, stage: stage, env: boardEnv, variant: opts.variant === 'night' ? 'night' : 'day' };
    }

    // ---- the restricted 2D facade passed to api.onFrame(fn)
```

with:

```js
        var motionEnd = SM.camera.end(cam);
        state.entities.forEach(function (e) { var end = S.entityEnd(e); if (end > motionEnd) motionEnd = end; });
        var duration = state.duration !== null ? state.duration : Math.min(MAX_DURATION, Math.max(1, motionEnd + 0.5));
        return { duration: duration, explicit: state.duration !== null, cuts: SM.camera.cutTimes(cam, opts.fps), entities: state.entities, camera: cam, onFrame: state.onFrame, needs: SM.textures.expand(opts.catalog, Object.keys(state.needs).sort()), issues: state.issues, stage: stage, env: boardEnv, variant: opts.variant === 'night' ? 'night' : 'day' };
    }

    // ---- the restricted 2D facade passed to api.onFrame(fn)
```

In `ui/js/storymaker/compile.js`, replace:

```js
                code: codeInfo ? { error: codeInfo.error || null, duration: codeInfo.duration || null } : null, stages: {},
                codeLayout: codeInfo && codeInfo.blocks ? SM.blocks.revive(codeInfo.blocks, cat) : null,
                // worker only (never in the report or the schedule): the camera cuts and the beat times that checks and the layout read
                cuts: SM.camera.cutTimes(built.camera, fps),
                beatTimes: (built.log || []).map(function (l) { return { j: l.j, do: l.kind, start: l.start, end: l.end }; })
            };
            scenes.push(scene);
```

with:

```js
                code: codeInfo ? { error: codeInfo.error || null, duration: codeInfo.duration || null } : null, stages: {},
                codeLayout: codeInfo && codeInfo.blocks ? SM.blocks.revive(codeInfo.blocks, cat) : null,
                // worker only (never in the report or the schedule): the camera cuts and the beat times that checks and the layout read
                cuts: isCode ? (codeInfo && codeInfo.cuts ? codeInfo.cuts.slice(0, SM.camera.MAX_CUTS) : []) : SM.camera.cutTimes(built.camera, fps),
                beatTimes: (built.log || []).map(function (l) { return { j: l.j, do: l.kind, start: l.start, end: l.end }; })
            };
            scenes.push(scene);
```

In `ui/js/storymaker/host-core.js`, replace:

```js
            var reply = await channel.call({ type: 'build', opts: opts }, left);
            if (generation !== this.loadId) { channel.kill(fail('cancelled', 'superseded')); return { error: fail('cancelled', 'superseded') }; }
            this.sceneChannels[id] = channel;
            return { duration: reply.duration, explicit: reply.explicit === true, needs: reply.needs || [], issues: reply.issues || [], blocks: reply.blocks || null };
        } catch (err) {
            if (channel) channel.kill(err);
            var e = asError(err);
```

with:

```js
            var reply = await channel.call({ type: 'build', opts: opts }, left);
            if (generation !== this.loadId) { channel.kill(fail('cancelled', 'superseded')); return { error: fail('cancelled', 'superseded') }; }
            this.sceneChannels[id] = channel;
            return { duration: reply.duration, explicit: reply.explicit === true, cuts: reply.cuts || [], needs: reply.needs || [], issues: reply.issues || [], blocks: reply.blocks || null };
        } catch (err) {
            if (channel) channel.kill(err);
            var e = asError(err);
```

In `ui/js/storymaker/host-core.js`, replace:

```js
                self.codeErrors[cid] = built.error.message;
                env.onError({ code: built.error.code, message: built.error.message, scene_id: cid, line: built.error.line, column: built.error.column });
            } else {
                codeScenes[cid] = { duration: built.duration, explicit: built.explicit, blocks: built.blocks };
                sceneNeeds[cid] = built.needs;
                built.issues.forEach(function (i) { sceneIssues.push(i); });
                self.codeSources[cid] = { msg: msg, plan: plan };
```

with:

```js
                self.codeErrors[cid] = built.error.message;
                env.onError({ code: built.error.code, message: built.error.message, scene_id: cid, line: built.error.line, column: built.error.column });
            } else {
                codeScenes[cid] = { duration: built.duration, explicit: built.explicit, cuts: built.cuts, blocks: built.blocks };
                sceneNeeds[cid] = built.needs;
                built.issues.forEach(function (i) { sceneIssues.push(i); });
                self.codeSources[cid] = { msg: msg, plan: plan };
```

In `ui/js/storymaker/worker-scene.js`, replace:

```js
                var built;
                try { built = SM.codescene.build(fn, msg.opts); } catch (err) { throw sceneError(err, 'Scene "' + msg.opts.sceneId + '"'); }
                this.built = built;
                return { payload: { duration: built.duration, explicit: built.explicit, needs: built.needs, issues: built.issues, blocks: SM.blocks.serialize(built.entities, built.camera) } };
            }
            case 'assets': {
                var assets = msg.assets || {}, k;
```

with:

```js
                var built;
                try { built = SM.codescene.build(fn, msg.opts); } catch (err) { throw sceneError(err, 'Scene "' + msg.opts.sceneId + '"'); }
                this.built = built;
                return { payload: { duration: built.duration, explicit: built.explicit, cuts: built.cuts, needs: built.needs, issues: built.issues, blocks: SM.blocks.serialize(built.entities, built.camera) } };
            }
            case 'assets': {
                var assets = msg.assets || {}, k;
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; npm run check:ui`
Expected: 334 passed, 0 failed; the worker build reply carries cuts, host-core passes them on, compile keeps them in scene.cuts

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/07-workers.mjs scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/codescene.js ui/js/storymaker/compile.js ui/js/storymaker/host-core.js ui/js/storymaker/host.bundle.js ui/js/storymaker/player.bundle.js ui/js/storymaker/worker-scene.js
git commit -m "storymaker: code-scene camera tweens with dur 0 are cuts in the code-scene info"
```

### Task A7: measure actors and props under the wide window in scenes with cuts

**Files:**
- Modify: `internal/storymaker/layout.go`
- Modify: `internal/storymaker/layout_test.go`
- Modify: `scripts/storymaker-tests/36-shots.mjs`
- Modify: `ui/js/storymaker/layout.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/layout_test.go`, replace:

```go
		t.Fatalf("a block inside the safe area with label 0.03: %v", layoutCodes(got))
	}
}
```

with:

```go
		t.Fatalf("a block inside the safe area with label 0.03: %v", layoutCodes(got))
	}
}

func TestLayoutOffscreenBlockFixInSceneWithCuts(t *testing.T) {
	sc := layoutScene("s1", 0)
	sc.Blocks = []LayoutBlock{{ID: "outside", Kind: "list", Label: 0.03, Box: LayoutBox{0.8, 0.1, 0.4, 0.3}}}
	const clause = "Or cut to a wide shot while the block is shown."
	for _, cut := range []bool{false, true} {
		sc.Cut = cut
		got := LayoutIssues([]LayoutScene{sc}, LayoutOptions{})
		if len(got) != 1 || got[0].Code != CodeOffscreen {
			t.Fatalf("cut=%v: %v", cut, layoutCodes(got))
		}
		if has := strings.Contains(got[0].Fix, clause); has != cut {
			t.Errorf("cut=%v: fix %q", cut, got[0].Fix)
		}
	}
}
```

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPlayer } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
```

with:

```js
// the automatic cut plan (v3) and the layout run in a scene with cuts.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadPlayer, renderAssets } from '../storymaker-test-support.mjs';
import { t } from '../storymaker-test-context.mjs';

const { check, near } = t;
```

In `scripts/storymaker-tests/36-shots.mjs`, replace:

```js
    assert.equal(sceneOf(out).cuts.join(), '2,4');
    assert.equal(sceneOf(SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: 6 } } })).cuts.length, 0);
});
```

with:

```js
    assert.equal(sceneOf(out).cuts.join(), '2,4');
    assert.equal(sceneOf(SM.compile(story, {}, t.catalog, { codeScenes: { c: { duration: 6 } } })).cuts.length, 0);
});

check('layout: in a scene with a cut the actor boxes are measured under the wide window; without a cut they follow the camera', () => {
    const close = [{ do: 'camera', op: 'close', target: 'anna', cue: 1 }];
    const plainMeasure = story => SM.layout.measure(SM.compile(story, {}, t.catalog).timeline, renderAssets())[0];
    const cut = plainMeasure(film({}, { beats: close }));
    assert.equal(cut.cut, true);
    assert.equal(cut.actors.length, 2, 'the actor the close shot leaves out is still measured');
    for (const a of cut.actors) assert.ok(a.box[0] >= 0 && a.box[0] + a.box[2] <= 1, a.id + ' lies on the stage: ' + a.box);
    const zoom = plainMeasure(film({}, { beats: [{ do: 'camera', op: 'zoom', amount: 1.9, target: 'anna', duration: 0.5, cue: 1 }] }));
    assert.equal(zoom.cut, undefined, 'a tween is no cut');
    const bo = zoom.actors.find(a => a.id === 'bo');
    assert.ok(bo.box[0] + bo.box[2] > 1, 'under the zoomed camera bo is outside the frame');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker; go test ./internal/storymaker -run TestLayout`
Expected: before the change the zoomed-camera case in 36-shots shows the left-out actor at box x+w > 1 (offscreen); the layout block had no cut field and the offscreen block fix had no wide-shot clause

- [ ] **Step 3: Implement**

In `internal/storymaker/layout.go`, replace:

```go
	Missing int           `json:"missing"`
	Static  bool          `json:"static"`
	Code    bool          `json:"code"`
}

// The thresholds of the layout findings, in fractions of the frame. They come from the geometry measured on 2026-11-09 and
```

with:

```go
	Missing int           `json:"missing"`
	Static  bool          `json:"static"`
	Code    bool          `json:"code"`
	// Cut says the scene has camera cuts: its actor and prop boxes were measured under the wide window, not under the cut
	// shot at the hold frame.
	Cut bool `json:"cut,omitempty"`
}

// The thresholds of the layout findings, in fractions of the frame. They come from the geometry measured on 2026-11-09 and
```

In `internal/storymaker/layout.go`, replace:

```go
				add(CodeCaptionOverlap, fmt.Sprintf("The caption covers the block %s in scene %s.", b.ID, sc.ID), blockFix(blockAreas))
			}
			if outsideShare(b.Box) > layoutTextOutside {
				add(CodeOffscreen, fmt.Sprintf("The block %s is partly outside the frame in scene %s.", b.ID, sc.ID), blockFix(blockAreas))
			}
			// A diagram or chart needs height to be read; a headline, list or icon is as short as its text, so only its label size counts.
			tallKind := b.Kind == "diagram" || b.Kind == "chart"
```

with:

```go
				add(CodeCaptionOverlap, fmt.Sprintf("The caption covers the block %s in scene %s.", b.ID, sc.ID), blockFix(blockAreas))
			}
			if outsideShare(b.Box) > layoutTextOutside {
				fix := blockFix(blockAreas)
				if sc.Cut && !sc.Code {
					fix += " Or cut to a wide shot while the block is shown."
				}
				add(CodeOffscreen, fmt.Sprintf("The block %s is partly outside the frame in scene %s.", b.ID, sc.ID), fix)
			}
			// A diagram or chart needs height to be read; a headline, list or icon is as short as its text, so only its label size counts.
			tallKind := b.Kind == "diagram" || b.Kind == "chart"
```

In `ui/js/storymaker/layout.js`, replace:

```js
        var t = holdSeconds(timeline, index), stage = SM.render.stageFor(sc, rc);
        var win = stage.cameraWindow(SM.camera.at(sc.camera, t)), base = stage.baseWindow();
        var code = sc.kind === 'code';
        var block = { id: sc.id, index: sc.index, hold_s: round4(t), code: code, actors: [], props: [], texts: [], blocks: [], caption: null, missing: 0, static: false };
        for (var i = 0; i < sc.entities.length && !code; i++) {
            var e = sc.entities[i], st = SM.scene.evalEntity(e, t);
```

with:

```js
        var t = holdSeconds(timeline, index), stage = SM.render.stageFor(sc, rc);
        var win = stage.cameraWindow(SM.camera.at(sc.camera, t)), base = stage.baseWindow();
        var code = sc.kind === 'code';
        // A scene with cuts is measured under the wide window: a close shot that leaves an actor out is no offscreen finding
        // and overlaps are judged on the stage. Texts, blocks and the caption keep their own measurement.
        var cut = !code && !!(sc.cuts && sc.cuts.length);
        var block = { id: sc.id, index: sc.index, hold_s: round4(t), code: code, actors: [], props: [], texts: [], blocks: [], caption: null, missing: 0, static: false };
        for (var i = 0; i < sc.entities.length && !code; i++) {
            var e = sc.entities[i], st = SM.scene.evalEntity(e, t);
```

In `ui/js/storymaker/layout.js`, replace:

```js
            if (e.type === 'actor' || e.type === 'prop') {
                var box = SM.render.entityBox(st, rc, stage);
                if (!box) { block.missing++; continue; }
                var framed = frameBox(box, win, stage, W, H);
                if (e.type === 'actor') block.actors.push({ id: e.id, box: framed });
                else block.props.push({ id: e.id, item: e.item, hero: !!e.hero, back: e.layer === 'back', scale: round4(e.baseScale || 1), box: framed });
            } else if (e.type === 'text' && st.text && ctx) {
```

with:

```js
            if (e.type === 'actor' || e.type === 'prop') {
                var box = SM.render.entityBox(st, rc, stage);
                if (!box) { block.missing++; continue; }
                var framed = frameBox(box, cut ? base : win, stage, W, H);
                if (e.type === 'actor') block.actors.push({ id: e.id, box: framed });
                else block.props.push({ id: e.id, item: e.item, hero: !!e.hero, back: e.layer === 'back', scale: round4(e.baseScale || 1), box: framed });
            } else if (e.type === 'text' && st.text && ctx) {
```

In `ui/js/storymaker/layout.js`, replace:

```js
            var cap = SM.captions.at(timeline.captions, sc.start_frame * 1000 / fps + t * 1000);
            if (cap) block.caption = pixelBox(SM.render.captionBox(ctx, cap, rc), W, H);
        }
        if (!code) block.static = snapshot(sc, 0) === snapshot(sc, t);
        return block;
    }
```

with:

```js
            var cap = SM.captions.at(timeline.captions, sc.start_frame * 1000 / fps + t * 1000);
            if (cap) block.caption = pixelBox(SM.render.captionBox(ctx, cap, rc), W, H);
        }
        if (cut) block.cut = true;
        if (!code) block.static = snapshot(sc, 0) === snapshot(sc, t);
        return block;
    }
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker; go test ./internal/storymaker -run TestLayout`
Expected: 335 passed, 0 failed; TestLayoutOffscreenBlockFixInSceneWithCuts ok

- [ ] **Step 6: Commit**

```bash
git add internal/storymaker/layout.go internal/storymaker/layout_test.go scripts/storymaker-tests/36-shots.mjs ui/js/storymaker/layout.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: measure actors and props under the wide window in scenes with cuts"
```

