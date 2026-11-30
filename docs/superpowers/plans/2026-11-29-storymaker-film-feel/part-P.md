# Part P: Foundation: compose v3 and the new issue codes

> Generated from the drafted and tested commits 99acbf32e..02fe60a7a. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task P1: accept style.compose "v3" and hold it to the v2 caption rule

**Files:**
- Modify: `internal/storymaker/compose_model_test.go`
- Modify: `internal/storymaker/model.go`
- Modify: `internal/storymaker/studio_check.go`
- Modify: `internal/storymaker/studio_layout_check_test.go`
- Modify: `internal/storymaker/validate.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/compose_model_test.go`, replace:

```go
	}

	s.Style.Compose = "v3"
	found := false
	for _, is := range Validate(&s, cat, DefaultLimits()) {
		if is.Path == "/style/compose" && is.Severity == SeverityError {
```

with:

```go
	}

	s.Style.Compose = "v3"
	if issues := Validate(&s, cat, DefaultLimits()); HasErrors(issues) {
		t.Fatalf("v3 is valid: %s", dump(issues))
	}
	if ComposeLevel("v3") != 3 || ComposeLevel("v2") != 2 || ComposeLevel("") != 0 {
		t.Error("ComposeLevel values")
	}

	s.Style.Compose = "v4"
	found := false
	for _, is := range Validate(&s, cat, DefaultLimits()) {
		if is.Path == "/style/compose" && is.Severity == SeverityError {
```

In `internal/storymaker/compose_model_test.go`, replace:

```go
		}
	}
	if !found {
		t.Error("compose v3 must be refused at /style/compose")
	}

	// ApplyDefaults never sets it.
```

with:

```go
		}
	}
	if !found {
		t.Error("compose v4 must be refused at /style/compose")
	}

	// ApplyDefaults never sets it.
```

In `internal/storymaker/studio_layout_check_test.go`, replace:

```go
		return CompileSummary{Available: true, DurationMS: 8000, StoryboardScenes: 2, Layout: []LayoutScene{sc, layoutScene("s2", 1)}}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	codesFor := func(aspect string) []string {
		raw, _, _ := ps.LoadStory(context.Background(), projectID)
		s := mustDecode(t, string(raw))
		s.Style.Compose = "v2"
		s.Style.Captions = true
		s.Format.Aspect = aspect
		out, err := CanonicalJSON(s)
```

with:

```go
		return CompileSummary{Available: true, DurationMS: 8000, StoryboardScenes: 2, Layout: []LayoutScene{sc, layoutScene("s2", 1)}}, nil
	})
	saveFixture(t, ps, projectID, "agent-varied")
	compose := "v2"
	codesFor := func(aspect string) []string {
		raw, _, _ := ps.LoadStory(context.Background(), projectID)
		s := mustDecode(t, string(raw))
		s.Style.Compose = compose
		s.Style.Captions = true
		s.Format.Aspect = aspect
		out, err := CanonicalJSON(s)
```

In `internal/storymaker/studio_layout_check_test.go`, replace:

```go
	if codes := codesFor("16:9"); !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("the same 16:9 film must be flagged: %v", codes)
	}
}

// The caption rule skips a scene with a close framing, a camera target or a camera beat; a medium scene is held to it, since
```

with:

```go
	if codes := codesFor("16:9"); !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("the same 16:9 film must be flagged: %v", codes)
	}
	compose = "v3"
	if codes := codesFor("16:9"); !slices.Contains(codes, CodeCaptionOverlap) {
		t.Fatalf("a v3 film keeps the v2 caption rule: %v", codes)
	}
}

// The caption rule skips a scene with a close framing, a camera target or a camera beat; a medium scene is held to it, since
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)(compose|CaptionRule|CheckCaption)" -count=1`
Expected: v3 was refused at /style/compose and the v3 caption rule did not apply

- [ ] **Step 3: Implement**

In `internal/storymaker/model.go`, replace:

```go
	Captions bool   `json:"captions"`
	Rhythm   string `json:"rhythm,omitempty"` // "" | calm | standard | lively; Go never writes a default
	AutoSFX  bool   `json:"auto_sfx,omitempty"`
	Compose  string `json:"compose,omitempty"` // "" | v2: the composition rules of the player (caption-safe floor, hero prop, push-in); only agent projects set it
}

// UnmarshalJSON defaults captions to true when a style object omits the key.
```

with:

```go
	Captions bool   `json:"captions"`
	Rhythm   string `json:"rhythm,omitempty"` // "" | calm | standard | lively; Go never writes a default
	AutoSFX  bool   `json:"auto_sfx,omitempty"`
	Compose  string `json:"compose,omitempty"` // "" | v2 | v3: the composition rules of the player (caption-safe floor, hero prop, push-in); only agent projects set it
}

// UnmarshalJSON defaults captions to true when a style object omits the key.
```

In `internal/storymaker/model.go`, replace:

```go
	}
	return false
}
```

with:

```go
	}
	return false
}

// ComposeLevel is the composition level of a style.compose value: 0 for "", 2 for "v2", 3 for "v3". Level 3 keeps every
// level 2 rule, so callers test for >= 2.
func ComposeLevel(compose string) int {
	switch compose {
	case "v2":
		return 2
	case "v3":
		return 3
	}
	return 0
}
```

In `internal/storymaker/studio_check.go`, replace:

```go
// test of the stills both take them from here, so the test runs the rule the agent runs.
func StoryLayoutOptions(story *Story) LayoutOptions {
	return LayoutOptions{
		CaptionRule:   story.Style.Compose == "v2" && story.Style.Captions && story.Format.Aspect != "9:16",
		CaptionExempt: captionExemptScenes(story),
		Aspect:        story.Format.Aspect,
	}
```

with:

```go
// test of the stills both take them from here, so the test runs the rule the agent runs.
func StoryLayoutOptions(story *Story) LayoutOptions {
	return LayoutOptions{
		CaptionRule:   ComposeLevel(story.Style.Compose) >= 2 && story.Style.Captions && story.Format.Aspect != "9:16",
		CaptionExempt: captionExemptScenes(story),
		Aspect:        story.Format.Aspect,
	}
```

In `internal/storymaker/validate.go`, replace:

```go
func (v *validator) style() {
	st := &v.s.Style
	switch st.Compose {
	case "", "v2":
	default:
		v.errorf(CodeInvalidValue, "/style/compose", fmt.Sprintf("The composition %q is not supported.", clip(st.Compose, 20)), `Leave "compose" out, or use "v2".`)
	}
	if st.Palette == "" {
		v.errorf(CodeMissingField, "/style/palette", "The style needs a palette.", `Add "style": {"palette":"sunny","font":"default","captions":true}.`)
```

with:

```go
func (v *validator) style() {
	st := &v.s.Style
	switch st.Compose {
	case "", "v2", "v3":
	default:
		v.errorf(CodeInvalidValue, "/style/compose", fmt.Sprintf("The composition %q is not supported.", clip(st.Compose, 20)), `Leave "compose" out, or use "v2" or "v3".`)
	}
	if st.Palette == "" {
		v.errorf(CodeMissingField, "/style/palette", "The style needs a palette.", `Add "style": {"palette":"sunny","font":"default","captions":true}.`)
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)(compose|CaptionRule|CheckCaption)" -count=1`
Expected: ok aurago/internal/storymaker

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/compose_model_test.go internal/storymaker/model.go internal/storymaker/studio_check.go internal/storymaker/studio_layout_check_test.go internal/storymaker/validate.go
git commit -m "storymaker: accept style.compose \"v3\" and hold it to the v2 caption rule"
```

### Task P2: SM.compose.level, isV2 holds for v3 and isV3 added

**Files:**
- Modify: `scripts/storymaker-tests/29-compose-v2.mjs`
- Modify: `ui/js/storymaker/compose.js`
- Modify: `ui/js/storymaker/player.bundle.js` (generated)

- [ ] **Step 1: Write the failing test**

In `scripts/storymaker-tests/29-compose-v2.mjs`, replace:

```js
    const target = mediumShot({ compose: 'v2' }, { framing: 'medium', target: 'left' });
    near(target.cy, target.stage.spot('left').y - 150, 1e-6, 'a camera target is not adjusted');
});
```

with:

```js
    const target = mediumShot({ compose: 'v2' }, { framing: 'medium', target: 'left' });
    near(target.cy, target.stage.spot('left').y - 150, 1e-6, 'a camera target is not adjusted');
});

check('compose v3: level() is 0, 2 or 3 and a v3 story gets every v2 rule', () => {
    assert.equal(SM.compose.level({}), 0);
    assert.equal(SM.compose.level({ style: { compose: 'v2' } }), 2);
    assert.equal(SM.compose.level({ style: { compose: 'v3' } }), 3);
    assert.equal(SM.compose.level({ style: { compose: 'v4' } }), 0);
    assert.equal(SM.compose.isV2({ style: { compose: 'v3' } }), true);
    assert.equal(SM.compose.isV3({ style: { compose: 'v2' } }), false);
    assert.equal(SM.compose.isV3({ style: { compose: 'v3' } }), true);
    const b = compile(film({ compose: 'v2' })), c = compile(film({ compose: 'v3' }));
    const actorB = entitiesOf(b).find(e => e.type === 'actor'), actorC = entitiesOf(c).find(e => e.type === 'actor');
    near(actorC.y.at(0), actorB.y.at(0), 1e-9, 'v3 lifts the feet like v2');
    const propsB = entitiesOf(b).filter(e => e.type === 'prop'), propsC = entitiesOf(c).filter(e => e.type === 'prop');
    assert.deepEqual(propsC.map(e => e.baseScale), propsB.map(e => e.baseScale), 'the hero prop is enlarged alike');
    const zoomAt = (out, s) => SM.camera.at(out.timeline.scenes[0].camera, s).zoom;
    near(zoomAt(c, 60), zoomAt(b, 60), 1e-9, 'the push-in is the same');
    assert.equal(c.timeline.style.compose, 'v2', 'the compiled style carries the v2 stage rules');
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `npm run test:storymaker (29-compose-v2.mjs), npm run check:ui`
Expected: SM.compose.level and isV3 did not exist; a v3 story got no v2 rule

- [ ] **Step 3: Implement**

In `ui/js/storymaker/compose.js`, replace:

```js
    // inside the caption.
    var MEDIUM_FEET_ON_SCREEN = 0.78;

    // isV2(story): true for style.compose "v2".
    function isV2(story) { return !!(story && story.style && story.style.compose === 'v2'); }

    // heroScale(entry, depth): the scale that makes a prop of the catalog entry HERO_HEIGHT of the frame height at the given
    // depth scale: size.h * depth * scale = HERO_HEIGHT. An entry without size.h counts 0.15, as the renderers do.
```

with:

```js
    // inside the caption.
    var MEDIUM_FEET_ON_SCREEN = 0.78;

    // level(story): the composition level of style.compose: 0 (none), 2 ("v2") or 3 ("v3"). Level 3 keeps every v2 rule.
    function level(story) {
        var c = story && story.style && story.style.compose;
        return c === 'v3' ? 3 : (c === 'v2' ? 2 : 0);
    }
    // isV2(story): true for level 2 and up, so a v3 story gets every v2 rule. isV3(story): level 3 only.
    function isV2(story) { return level(story) >= 2; }
    function isV3(story) { return level(story) >= 3; }

    // heroScale(entry, depth): the scale that makes a prop of the catalog entry HERO_HEIGHT of the frame height at the given
    // depth scale: size.h * depth * scale = HERO_HEIGHT. An entry without size.h counts 0.15, as the renderers do.
```

In `ui/js/storymaker/compose.js`, replace:

```js
    function pushInAmount(style) { return style && style.rhythm === 'calm' ? PUSH_IN_CALM : PUSH_IN; }

    SM.compose = {
        isV2: isV2, heroScale: heroScale, hasOwnCamera: hasOwnCamera, pushInAmount: pushInAmount, mediumFocusY: mediumFocusY,
        HERO_HEIGHT: HERO_HEIGHT, HERO_MIN: HERO_MIN, HERO_MAX: HERO_MAX, PUSH_IN: PUSH_IN, PUSH_IN_CALM: PUSH_IN_CALM,
        MEDIUM_FEET_ON_SCREEN: MEDIUM_FEET_ON_SCREEN
    };
```

with:

```js
    function pushInAmount(style) { return style && style.rhythm === 'calm' ? PUSH_IN_CALM : PUSH_IN; }

    SM.compose = {
        level: level, isV2: isV2, isV3: isV3, heroScale: heroScale, hasOwnCamera: hasOwnCamera, pushInAmount: pushInAmount, mediumFocusY: mediumFocusY,
        HERO_HEIGHT: HERO_HEIGHT, HERO_MIN: HERO_MIN, HERO_MAX: HERO_MAX, PUSH_IN: PUSH_IN, PUSH_IN_CALM: PUSH_IN_CALM,
        MEDIUM_FEET_ON_SCREEN: MEDIUM_FEET_ON_SCREEN
    };
```

- [ ] **Step 4: Rebuild the generated files**

Run: npm run build:ui, then npm run check:ui (git checkout ui/js/vendor/storymaker/LICENSES.txt if build:ui changed it)

- [ ] **Step 5: Run the test and see it pass**

Run: `npm run test:storymaker (29-compose-v2.mjs), npm run check:ui`
Expected: 328 passed, 0 failed; check:ui ok

- [ ] **Step 6: Commit**

```bash
git add scripts/storymaker-tests/29-compose-v2.mjs ui/js/storymaker/compose.js ui/js/storymaker/player.bundle.js
git commit -m "storymaker: SM.compose.level, isV2 holds for v3 and isV3 added"
```

### Task P3: agent projects are created with compose v3

**Files:**
- Modify: `internal/server/storymaker_agent_handlers.go`
- Modify: `internal/server/storymaker_agent_handlers_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/server/storymaker_agent_handlers_test.go`, replace:

```go
package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
```

with:

```go
package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
```

In `internal/server/storymaker_agent_handlers_test.go`, replace:

```go
	if !storymaker.ValidProjectID(started.ProjectID) || started.Job.Kind != render.KindAgent {
		t.Fatalf("start answer = %+v", started)
	}

	// A second job of the same project is refused and names the job in the way.
	var busy struct {
```

with:

```go
	if !storymaker.ValidProjectID(started.ProjectID) || started.Job.Kind != render.KindAgent {
		t.Fatalf("start answer = %+v", started)
	}
	// An agent project is created with compose v3 (every v2 rule plus the film-feel rules).
	if raw, _, err := rt.projects.LoadStory(context.Background(), started.ProjectID); err != nil || !strings.Contains(string(raw), `"compose": "v3"`) {
		t.Fatalf("the story of a new agent project must carry compose v3: %v %s", err, raw)
	}

	// A second job of the same project is refused and names the job in the way.
	var busy struct {
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/server -run "TestStorymakerAgentRoutesRefuse" -count=1`
Expected: the saved story of a new agent project carried compose v2

- [ ] **Step 3: Implement**

In `internal/server/storymaker_agent_handlers.go`, replace:

```go
	if utf8.RuneCountInString(title) > storymakerStartTitleRunes {
		title = strings.TrimSpace(string([]rune(title)[:storymakerStartTitleRunes]))
	}
	// An agent project gets the composition rules of the player: captions clear of the floor, a readable hero prop, a slow push-in.
	project, _, _, err := acc.rt.projects.CreateWithOptions(ctx, title, aspect, 0, nil, storymaker.CreateOptions{Compose: "v2", Mode: mode})
	if err != nil {
		return "", err
	}
```

with:

```go
	if utf8.RuneCountInString(title) > storymakerStartTitleRunes {
		title = strings.TrimSpace(string([]rune(title)[:storymakerStartTitleRunes]))
	}
	// An agent project gets the composition rules of the player (v3 keeps every v2 rule): captions clear of the floor, a readable
	// hero prop, a slow push-in, and the film-feel rules.
	project, _, _, err := acc.rt.projects.CreateWithOptions(ctx, title, aspect, 0, nil, storymaker.CreateOptions{Compose: "v3", Mode: mode})
	if err != nil {
		return "", err
	}
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/server -run "TestStorymakerAgentRoutesRefuse" -count=1`
Expected: ok aurago/internal/server

- [ ] **Step 5: Commit**

```bash
git add internal/server/storymaker_agent_handlers.go internal/server/storymaker_agent_handlers_test.go
git commit -m "storymaker: agent projects are created with compose v3"
```

### Task P4: plumb the issue codes pop, shot_monotony and establishing_missing

**Files:**
- Modify: `internal/storymaker/issues.go`
- Modify: `internal/storymaker/issues_measured_test.go`
- Modify: `internal/storymaker/model.go`
- Modify: `internal/storymaker/render/compilecheck.go`
- Modify: `internal/storymaker/render/compilecheck_test.go`
- Modify: `ui/desktop_storymaker_guards_test.go`
- Modify: `ui/js/desktop/apps/storymaker-core.js`
- Modify: `ui/lang/storymaker/cs.json`
- Modify: `ui/lang/storymaker/da.json`
- Modify: `ui/lang/storymaker/de.json`
- Modify: `ui/lang/storymaker/el.json`
- Modify: `ui/lang/storymaker/en.json`
- Modify: `ui/lang/storymaker/es.json`
- Modify: `ui/lang/storymaker/fr.json`
- Modify: `ui/lang/storymaker/hi.json`
- Modify: `ui/lang/storymaker/it.json`
- Modify: `ui/lang/storymaker/ja.json`
- Modify: `ui/lang/storymaker/nl.json`
- Modify: `ui/lang/storymaker/no.json`
- Modify: `ui/lang/storymaker/pl.json`
- Modify: `ui/lang/storymaker/pt.json`
- Modify: `ui/lang/storymaker/sv.json`
- Modify: `ui/lang/storymaker/zh.json`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/issues_measured_test.go`, replace:

```go
		}
	}
}
```

with:

```go
		}
	}
}

// The film-feel codes are advice: not model-fixable, never an error.
func TestFilmFeelCodesAreAdvice(t *testing.T) {
	for _, code := range []string{CodePop, CodeShotMonotony, CodeEstablishingMissing} {
		is := Issue{Severity: SeverityWarning, Code: code, SceneID: "s1"}
		if !IssueAdvisory(code) {
			t.Errorf("%s must be advice", code)
		}
		if IssueModelFixable(is) || HasErrors([]Issue{is}) {
			t.Errorf("%s is a warning that is not a hard finding", code)
		}
	}
}
```

In `internal/storymaker/render/compilecheck_test.go`, replace:

```go
		rep["checks"] = []any{
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "flash", "message": "flashes", "at_seconds": 0.3, "fix": "slow it down"},
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "flash_unverified", "message": "not checked"},
			// the page is trusted for these four codes only, and only as warnings
			map[string]any{"severity": "error", "scene_id": "s1", "path": "/scenes/0", "code": "flash", "message": "an error"},
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "compile_failed", "message": "not a probe code"},
			map[string]any{"severity": "warning", "scene_id": "elsewhere", "path": "/scenes/7", "code": "first_frame_empty", "message": "unknown scene"},
		}
```

with:

```go
		rep["checks"] = []any{
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "flash", "message": "flashes", "at_seconds": 0.3, "fix": "slow it down"},
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "flash_unverified", "message": "not checked"},
			// the page is trusted for these five codes only, and only as warnings
			map[string]any{"severity": "error", "scene_id": "s1", "path": "/scenes/0", "code": "flash", "message": "an error"},
			map[string]any{"severity": "error", "scene_id": "s1", "path": "/scenes/0", "code": "pop", "message": "the picture jumps"},
			map[string]any{"severity": "warning", "scene_id": "s1", "path": "/scenes/0", "code": "compile_failed", "message": "not a probe code"},
			map[string]any{"severity": "warning", "scene_id": "elsewhere", "path": "/scenes/7", "code": "first_frame_empty", "message": "unknown scene"},
		}
```

In `internal/storymaker/render/compilecheck_test.go`, replace:

```go
			t.Errorf("a scene the story does not have must be dropped: %+v", is)
		}
	}
	want := []string{storymaker.CodeDeadStretch, storymaker.CodeFlash, storymaker.CodeFlashUnverified, storymaker.CodeFlash, storymaker.CodeFirstFrameEmpty}
	if !reflect.DeepEqual(codes, want) {
		t.Errorf("issue codes = %v, want %v", codes, want)
	}
```

with:

```go
			t.Errorf("a scene the story does not have must be dropped: %+v", is)
		}
	}
	want := []string{storymaker.CodeDeadStretch, storymaker.CodeFlash, storymaker.CodeFlashUnverified, storymaker.CodeFlash, storymaker.CodePop, storymaker.CodeFirstFrameEmpty}
	if !reflect.DeepEqual(codes, want) {
		t.Errorf("issue codes = %v, want %v", codes, want)
	}
```

In `ui/desktop_storymaker_guards_test.go`, replace:

```go
		"storymaker.export.phase_":  storymakerList(t, exporter, "PHASES"),
		"storymaker.export.source_": {"config", "system", "pinned"},
	}
	// The list of issue codes is the contract's: thirty-eight codes, no more, no less.
	want := strings.Fields("invalid_json unknown_field schema_mismatch too_large limit_exceeded missing_field invalid_value duplicate_id unknown_name unknown_asset unknown_spot unknown_cast unknown_cue canonicalised not_supported_yet narration_missing code_error deadline layout_unverified line_unread dead_stretch first_frame_empty text_too_small fade_between_worlds entry_monotony transition_variety cue_late glyph_missing text_offframe text_unsafe text_contrast flash flash_unverified slow_hook block_too_small label_long no_blocks block_repeat")
	if strings.Join(families["storymaker.issue."], " ") != strings.Join(want, " ") {
		t.Errorf("ISSUE_CODES = %v, want the 38 codes of the contract", families["storymaker.issue."])
	}
	// A narrate job ends with these codes, so the app needs a sentence for each. Batch 2C adds more, so this is no exact list.
	jobCodes := " " + strings.Join(families["storymaker.job_error."], " ") + " "
```

with:

```go
		"storymaker.export.phase_":  storymakerList(t, exporter, "PHASES"),
		"storymaker.export.source_": {"config", "system", "pinned"},
	}
	// The list of issue codes is the contract's: forty-one codes, no more, no less.
	want := strings.Fields("invalid_json unknown_field schema_mismatch too_large limit_exceeded missing_field invalid_value duplicate_id unknown_name unknown_asset unknown_spot unknown_cast unknown_cue canonicalised not_supported_yet narration_missing code_error deadline layout_unverified line_unread dead_stretch first_frame_empty text_too_small fade_between_worlds entry_monotony transition_variety cue_late glyph_missing text_offframe text_unsafe text_contrast flash flash_unverified slow_hook block_too_small label_long no_blocks block_repeat pop shot_monotony establishing_missing")
	if strings.Join(families["storymaker.issue."], " ") != strings.Join(want, " ") {
		t.Errorf("ISSUE_CODES = %v, want the 41 codes of the contract", families["storymaker.issue."])
	}
	// A narrate job ends with these codes, so the app needs a sentence for each. Batch 2C adds more, so this is no exact list.
	jobCodes := " " + strings.Join(families["storymaker.job_error."], " ") + " "
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker/... -count=1; go test ./ui -run "(?i)storymaker" -count=1`
Expected: the codes did not exist (probe dropped pop, the guard list had 38 codes, no locale key)

- [ ] **Step 3: Implement**

In `internal/storymaker/issues.go`, replace:

```go
	switch code {
	case CodeFirstFrameEmpty, CodeDeadStretch, CodeFadeBetweenWorlds, CodeCueLate, CodeWordsTell,
		CodeLineUnread, CodeTextTooSmall, CodeEntryMonotony, CodeOverBudget, CodeSpotOverlap,
		CodeTextContrast, CodeTextUnsafe, CodeSlowHook, CodeNoBlocks, CodeBlockRepeat, CodeLabelLong:
		return true
	}
	return false
```

with:

```go
	switch code {
	case CodeFirstFrameEmpty, CodeDeadStretch, CodeFadeBetweenWorlds, CodeCueLate, CodeWordsTell,
		CodeLineUnread, CodeTextTooSmall, CodeEntryMonotony, CodeOverBudget, CodeSpotOverlap,
		CodeTextContrast, CodeTextUnsafe, CodeSlowHook, CodeNoBlocks, CodeBlockRepeat, CodeLabelLong,
		CodePop, CodeShotMonotony, CodeEstablishingMissing:
		return true
	}
	return false
```

In `internal/storymaker/model.go`, replace:

```go
	CodeFlash           = "flash"            // warning, hard: more than 3 flashes in a second (page probe)
	CodeFlashUnverified = "flash_unverified" // warning, open check: the probe did not reach every frame
	CodeSlowHook        = "slow_hook"        // warning, advice: scene 1 is silent or lands after 0.5 s (player lint)
)

// CodeScenesLookAlike is the layout finding of the stills: three or more consecutive scenes show nearly the same picture.
```

with:

```go
	CodeFlash           = "flash"            // warning, hard: more than 3 flashes in a second (page probe)
	CodeFlashUnverified = "flash_unverified" // warning, open check: the probe did not reach every frame
	CodeSlowHook        = "slow_hook"        // warning, advice: scene 1 is silent or lands after 0.5 s (player lint)

	CodePop                 = "pop"                  // warning, advice: the picture jumps between two frames without a cut (page probe)
	CodeShotMonotony        = "shot_monotony"        // warning, advice: every shot of a scene is about the same length (player lint)
	CodeEstablishingMissing = "establishing_missing" // warning, advice: a new place starts without a wide shot (player lint)
)

// CodeScenesLookAlike is the layout finding of the stills: three or more consecutive scenes show nearly the same picture.
```

In `internal/storymaker/render/compilecheck.go`, replace:

```go

// probeCodes are the codes the frame probe of the page may report. The page is trusted for measurements only: any other
// code is dropped, and a probe finding is always a warning, never an error that fails the check.
var probeCodes = []string{storymaker.CodeFlash, storymaker.CodeFlashUnverified, storymaker.CodeDeadStretch, storymaker.CodeFirstFrameEmpty}

// cleanProbeFindings keeps the page's probe findings that have a probe code, as warnings, cleaned like the other issues.
func cleanProbeFindings(list []storymaker.Issue, want reportExpect) []storymaker.Issue {
```

with:

```go

// probeCodes are the codes the frame probe of the page may report. The page is trusted for measurements only: any other
// code is dropped, and a probe finding is always a warning, never an error that fails the check.
var probeCodes = []string{storymaker.CodeFlash, storymaker.CodeFlashUnverified, storymaker.CodeDeadStretch, storymaker.CodeFirstFrameEmpty, storymaker.CodePop}

// cleanProbeFindings keeps the page's probe findings that have a probe code, as warnings, cleaned like the other issues.
func cleanProbeFindings(list []storymaker.Issue, want reportExpect) []storymaker.Issue {
```

In `ui/js/desktop/apps/storymaker-core.js`, replace:

```js
        return t('storymaker.job_error.unknown');
    }

    const ISSUE_CODES = ['invalid_json', 'unknown_field', 'schema_mismatch', 'too_large', 'limit_exceeded', 'missing_field', 'invalid_value', 'duplicate_id', 'unknown_name', 'unknown_asset', 'unknown_spot', 'unknown_cast', 'unknown_cue', 'canonicalised', 'not_supported_yet', 'narration_missing', 'code_error', 'deadline', 'layout_unverified', 'line_unread', 'dead_stretch', 'first_frame_empty', 'text_too_small', 'fade_between_worlds', 'entry_monotony', 'transition_variety', 'cue_late', 'glyph_missing', 'text_offframe', 'text_unsafe', 'text_contrast', 'flash', 'flash_unverified', 'slow_hook', 'block_too_small', 'label_long', 'no_blocks', 'block_repeat'];

    function issueTitle(t, code) {
        if (ISSUE_CODES.indexOf(code) >= 0) return t('storymaker.issue.' + code);
```

with:

```js
        return t('storymaker.job_error.unknown');
    }

    const ISSUE_CODES = ['invalid_json', 'unknown_field', 'schema_mismatch', 'too_large', 'limit_exceeded', 'missing_field', 'invalid_value', 'duplicate_id', 'unknown_name', 'unknown_asset', 'unknown_spot', 'unknown_cast', 'unknown_cue', 'canonicalised', 'not_supported_yet', 'narration_missing', 'code_error', 'deadline', 'layout_unverified', 'line_unread', 'dead_stretch', 'first_frame_empty', 'text_too_small', 'fade_between_worlds', 'entry_monotony', 'transition_variety', 'cue_late', 'glyph_missing', 'text_offframe', 'text_unsafe', 'text_contrast', 'flash', 'flash_unverified', 'slow_hook', 'block_too_small', 'label_long', 'no_blocks', 'block_repeat', 'pop', 'shot_monotony', 'establishing_missing'];

    function issueTitle(t, code) {
        if (ISSUE_CODES.indexOf(code) >= 0) return t('storymaker.issue.' + code);
```

In `ui/lang/storymaker/cs.json`, replace:

```json
  "storymaker.issue.label_long": "Popisek je příliš dlouhý",
  "storymaker.issue.no_blocks": "Žádné vysvětlující bloky",
  "storymaker.issue.block_repeat": "Stejný blok třikrát",
  "storymaker.issue.unknown": "Problém",
  "storymaker.code.title": "Kód",
  "storymaker.code.files": "Soubory",
```

with:

```json
  "storymaker.issue.label_long": "Popisek je příliš dlouhý",
  "storymaker.issue.no_blocks": "Žádné vysvětlující bloky",
  "storymaker.issue.block_repeat": "Stejný blok třikrát",
  "storymaker.issue.pop": "Obraz skočil",
  "storymaker.issue.shot_monotony": "Všechny záběry stejně dlouhé",
  "storymaker.issue.establishing_missing": "Chybí široký záběr nového místa",
  "storymaker.issue.unknown": "Problém",
  "storymaker.code.title": "Kód",
  "storymaker.code.files": "Soubory",
```

In `ui/lang/storymaker/da.json`, replace:

```json
  "storymaker.issue.label_long": "Etiketten er for lang",
  "storymaker.issue.no_blocks": "Ingen forklarende blokke",
  "storymaker.issue.block_repeat": "Samme blok tre gange",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kode",
  "storymaker.code.files": "Filer",
```

with:

```json
  "storymaker.issue.label_long": "Etiketten er for lang",
  "storymaker.issue.no_blocks": "Ingen forklarende blokke",
  "storymaker.issue.block_repeat": "Samme blok tre gange",
  "storymaker.issue.pop": "Billedet hopper",
  "storymaker.issue.shot_monotony": "Alle optagelser er lige lange",
  "storymaker.issue.establishing_missing": "Intet vidt billede af det nye sted",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kode",
  "storymaker.code.files": "Filer",
```

In `ui/lang/storymaker/de.json`, replace:

```json
  "storymaker.issue.label_long": "Beschriftung zu lang",
  "storymaker.issue.no_blocks": "Keine Erklärbausteine",
  "storymaker.issue.block_repeat": "Dreimal derselbe Baustein",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Dateien",
```

with:

```json
  "storymaker.issue.label_long": "Beschriftung zu lang",
  "storymaker.issue.no_blocks": "Keine Erklärbausteine",
  "storymaker.issue.block_repeat": "Dreimal derselbe Baustein",
  "storymaker.issue.pop": "Bild springt",
  "storymaker.issue.shot_monotony": "Alle Einstellungen gleich lang",
  "storymaker.issue.establishing_missing": "Keine Totale vom neuen Ort",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Dateien",
```

In `ui/lang/storymaker/el.json`, replace:

```json
  "storymaker.issue.label_long": "Η ετικέτα είναι πολύ μεγάλη",
  "storymaker.issue.no_blocks": "Χωρίς επεξηγηματικά μπλοκ",
  "storymaker.issue.block_repeat": "Το ίδιο μπλοκ τρεις φορές",
  "storymaker.issue.unknown": "Πρόβλημα",
  "storymaker.code.title": "Κώδικας",
  "storymaker.code.files": "Αρχεία",
```

with:

```json
  "storymaker.issue.label_long": "Η ετικέτα είναι πολύ μεγάλη",
  "storymaker.issue.no_blocks": "Χωρίς επεξηγηματικά μπλοκ",
  "storymaker.issue.block_repeat": "Το ίδιο μπλοκ τρεις φορές",
  "storymaker.issue.pop": "Η εικόνα πηδά",
  "storymaker.issue.shot_monotony": "Όλα τα πλάνα ίδιας διάρκειας",
  "storymaker.issue.establishing_missing": "Λείπει γενικό πλάνο του νέου χώρου",
  "storymaker.issue.unknown": "Πρόβλημα",
  "storymaker.code.title": "Κώδικας",
  "storymaker.code.files": "Αρχεία",
```

In `ui/lang/storymaker/en.json`, replace:

```json
  "storymaker.issue.label_long": "Label too long",
  "storymaker.issue.no_blocks": "No explainer blocks",
  "storymaker.issue.block_repeat": "Same block three times",
  "storymaker.issue.unknown": "Issue",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Files",
```

with:

```json
  "storymaker.issue.label_long": "Label too long",
  "storymaker.issue.no_blocks": "No explainer blocks",
  "storymaker.issue.block_repeat": "Same block three times",
  "storymaker.issue.pop": "Picture jumps",
  "storymaker.issue.shot_monotony": "Shots all the same length",
  "storymaker.issue.establishing_missing": "No wide shot of the new place",
  "storymaker.issue.unknown": "Issue",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Files",
```

In `ui/lang/storymaker/es.json`, replace:

```json
  "storymaker.issue.label_long": "Etiqueta demasiado larga",
  "storymaker.issue.no_blocks": "Sin bloques explicativos",
  "storymaker.issue.block_repeat": "El mismo bloque tres veces",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Código",
  "storymaker.code.files": "Archivos",
```

with:

```json
  "storymaker.issue.label_long": "Etiqueta demasiado larga",
  "storymaker.issue.no_blocks": "Sin bloques explicativos",
  "storymaker.issue.block_repeat": "El mismo bloque tres veces",
  "storymaker.issue.pop": "La imagen da un salto",
  "storymaker.issue.shot_monotony": "Todos los planos duran lo mismo",
  "storymaker.issue.establishing_missing": "Falta un plano general del nuevo lugar",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Código",
  "storymaker.code.files": "Archivos",
```

In `ui/lang/storymaker/fr.json`, replace:

```json
  "storymaker.issue.label_long": "Libellé trop long",
  "storymaker.issue.no_blocks": "Aucun bloc explicatif",
  "storymaker.issue.block_repeat": "Le même bloc trois fois",
  "storymaker.issue.unknown": "Problème",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Fichiers",
```

with:

```json
  "storymaker.issue.label_long": "Libellé trop long",
  "storymaker.issue.no_blocks": "Aucun bloc explicatif",
  "storymaker.issue.block_repeat": "Le même bloc trois fois",
  "storymaker.issue.pop": "L’image saute",
  "storymaker.issue.shot_monotony": "Tous les plans ont la même durée",
  "storymaker.issue.establishing_missing": "Pas de plan large du nouveau lieu",
  "storymaker.issue.unknown": "Problème",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Fichiers",
```

In `ui/lang/storymaker/hi.json`, replace:

```json
  "storymaker.issue.label_long": "लेबल बहुत लंबा है",
  "storymaker.issue.no_blocks": "कोई समझाने वाला ब्लॉक नहीं",
  "storymaker.issue.block_repeat": "एक ही ब्लॉक तीन बार",
  "storymaker.issue.unknown": "समस्या",
  "storymaker.code.title": "कोड",
  "storymaker.code.files": "फ़ाइलें",
```

with:

```json
  "storymaker.issue.label_long": "लेबल बहुत लंबा है",
  "storymaker.issue.no_blocks": "कोई समझाने वाला ब्लॉक नहीं",
  "storymaker.issue.block_repeat": "एक ही ब्लॉक तीन बार",
  "storymaker.issue.pop": "तस्वीर झटका खाती है",
  "storymaker.issue.shot_monotony": "सभी शॉट एक ही लंबाई के",
  "storymaker.issue.establishing_missing": "नई जगह का वाइड शॉट नहीं है",
  "storymaker.issue.unknown": "समस्या",
  "storymaker.code.title": "कोड",
  "storymaker.code.files": "फ़ाइलें",
```

In `ui/lang/storymaker/it.json`, replace:

```json
  "storymaker.issue.label_long": "Etichetta troppo lunga",
  "storymaker.issue.no_blocks": "Nessun blocco esplicativo",
  "storymaker.issue.block_repeat": "Lo stesso blocco tre volte",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Codice",
  "storymaker.code.files": "File",
```

with:

```json
  "storymaker.issue.label_long": "Etichetta troppo lunga",
  "storymaker.issue.no_blocks": "Nessun blocco esplicativo",
  "storymaker.issue.block_repeat": "Lo stesso blocco tre volte",
  "storymaker.issue.pop": "L’immagine salta",
  "storymaker.issue.shot_monotony": "Tutte le inquadrature durano uguale",
  "storymaker.issue.establishing_missing": "Manca un campo lungo del nuovo luogo",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Codice",
  "storymaker.code.files": "File",
```

In `ui/lang/storymaker/ja.json`, replace:

```json
  "storymaker.issue.label_long": "ラベルが長すぎます",
  "storymaker.issue.no_blocks": "解説ブロックがありません",
  "storymaker.issue.block_repeat": "同じブロックが3回続いています",
  "storymaker.issue.unknown": "問題",
  "storymaker.code.title": "コード",
  "storymaker.code.files": "ファイル",
```

with:

```json
  "storymaker.issue.label_long": "ラベルが長すぎます",
  "storymaker.issue.no_blocks": "解説ブロックがありません",
  "storymaker.issue.block_repeat": "同じブロックが3回続いています",
  "storymaker.issue.pop": "映像が飛んでいます",
  "storymaker.issue.shot_monotony": "ショットの長さがすべて同じです",
  "storymaker.issue.establishing_missing": "新しい場所の引きのショットがありません",
  "storymaker.issue.unknown": "問題",
  "storymaker.code.title": "コード",
  "storymaker.code.files": "ファイル",
```

In `ui/lang/storymaker/nl.json`, replace:

```json
  "storymaker.issue.label_long": "Label te lang",
  "storymaker.issue.no_blocks": "Geen uitlegblokken",
  "storymaker.issue.block_repeat": "Hetzelfde blok drie keer",
  "storymaker.issue.unknown": "Probleem",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Bestanden",
```

with:

```json
  "storymaker.issue.label_long": "Label te lang",
  "storymaker.issue.no_blocks": "Geen uitlegblokken",
  "storymaker.issue.block_repeat": "Hetzelfde blok drie keer",
  "storymaker.issue.pop": "Beeld springt",
  "storymaker.issue.shot_monotony": "Alle shots even lang",
  "storymaker.issue.establishing_missing": "Geen totaalshot van de nieuwe plek",
  "storymaker.issue.unknown": "Probleem",
  "storymaker.code.title": "Code",
  "storymaker.code.files": "Bestanden",
```

In `ui/lang/storymaker/no.json`, replace:

```json
  "storymaker.issue.label_long": "Etiketten er for lang",
  "storymaker.issue.no_blocks": "Ingen forklarende blokker",
  "storymaker.issue.block_repeat": "Samme blokk tre ganger",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kode",
  "storymaker.code.files": "Filer",
```

with:

```json
  "storymaker.issue.label_long": "Etiketten er for lang",
  "storymaker.issue.no_blocks": "Ingen forklarende blokker",
  "storymaker.issue.block_repeat": "Samme blokk tre ganger",
  "storymaker.issue.pop": "Bildet hopper",
  "storymaker.issue.shot_monotony": "Alle bilder er like lange",
  "storymaker.issue.establishing_missing": "Ingen vid bildevinkel av det nye stedet",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kode",
  "storymaker.code.files": "Filer",
```

In `ui/lang/storymaker/pl.json`, replace:

```json
  "storymaker.issue.label_long": "Etykieta za długa",
  "storymaker.issue.no_blocks": "Brak bloków objaśniających",
  "storymaker.issue.block_repeat": "Ten sam blok trzy razy",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kod",
  "storymaker.code.files": "Pliki",
```

with:

```json
  "storymaker.issue.label_long": "Etykieta za długa",
  "storymaker.issue.no_blocks": "Brak bloków objaśniających",
  "storymaker.issue.block_repeat": "Ten sam blok trzy razy",
  "storymaker.issue.pop": "Obraz skacze",
  "storymaker.issue.shot_monotony": "Wszystkie ujęcia tej samej długości",
  "storymaker.issue.establishing_missing": "Brak ujęcia ogólnego nowego miejsca",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kod",
  "storymaker.code.files": "Pliki",
```

In `ui/lang/storymaker/pt.json`, replace:

```json
  "storymaker.issue.label_long": "Rótulo longo demais",
  "storymaker.issue.no_blocks": "Sem blocos explicativos",
  "storymaker.issue.block_repeat": "O mesmo bloco três vezes",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Código",
  "storymaker.code.files": "Ficheiros",
```

with:

```json
  "storymaker.issue.label_long": "Rótulo longo demais",
  "storymaker.issue.no_blocks": "Sem blocos explicativos",
  "storymaker.issue.block_repeat": "O mesmo bloco três vezes",
  "storymaker.issue.pop": "A imagem dá um salto",
  "storymaker.issue.shot_monotony": "Todos os planos têm a mesma duração",
  "storymaker.issue.establishing_missing": "Falta um plano geral do novo local",
  "storymaker.issue.unknown": "Problema",
  "storymaker.code.title": "Código",
  "storymaker.code.files": "Ficheiros",
```

In `ui/lang/storymaker/sv.json`, replace:

```json
  "storymaker.issue.label_long": "Etiketten är för lång",
  "storymaker.issue.no_blocks": "Inga förklarande block",
  "storymaker.issue.block_repeat": "Samma block tre gånger",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kod",
  "storymaker.code.files": "Filer",
```

with:

```json
  "storymaker.issue.label_long": "Etiketten är för lång",
  "storymaker.issue.no_blocks": "Inga förklarande block",
  "storymaker.issue.block_repeat": "Samma block tre gånger",
  "storymaker.issue.pop": "Bilden hoppar",
  "storymaker.issue.shot_monotony": "Alla bilder lika långa",
  "storymaker.issue.establishing_missing": "Ingen vid bild av den nya platsen",
  "storymaker.issue.unknown": "Problem",
  "storymaker.code.title": "Kod",
  "storymaker.code.files": "Filer",
```

In `ui/lang/storymaker/zh.json`, replace:

```json
  "storymaker.issue.label_long": "标签太长",
  "storymaker.issue.no_blocks": "没有讲解模块",
  "storymaker.issue.block_repeat": "同一模块连续出现三次",
  "storymaker.issue.unknown": "问题",
  "storymaker.code.title": "代码",
  "storymaker.code.files": "文件",
```

with:

```json
  "storymaker.issue.label_long": "标签太长",
  "storymaker.issue.no_blocks": "没有讲解模块",
  "storymaker.issue.block_repeat": "同一模块连续出现三次",
  "storymaker.issue.pop": "画面跳变",
  "storymaker.issue.shot_monotony": "所有镜头时长相同",
  "storymaker.issue.establishing_missing": "新场景缺少远景镜头",
  "storymaker.issue.unknown": "问题",
  "storymaker.code.title": "代码",
  "storymaker.code.files": "文件",
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker/... -count=1; go test ./ui -run "(?i)storymaker" -count=1`
Expected: ok aurago/internal/storymaker, ok aurago/internal/storymaker/render, ok aurago/ui

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/issues.go internal/storymaker/issues_measured_test.go internal/storymaker/model.go internal/storymaker/render/compilecheck.go internal/storymaker/render/compilecheck_test.go ui/desktop_storymaker_guards_test.go ui/js/desktop/apps/storymaker-core.js ui/lang/storymaker/cs.json ui/lang/storymaker/da.json ui/lang/storymaker/de.json ui/lang/storymaker/el.json ui/lang/storymaker/en.json ui/lang/storymaker/es.json ui/lang/storymaker/fr.json ui/lang/storymaker/hi.json ui/lang/storymaker/it.json ui/lang/storymaker/ja.json ui/lang/storymaker/nl.json ui/lang/storymaker/no.json ui/lang/storymaker/pl.json ui/lang/storymaker/pt.json ui/lang/storymaker/sv.json ui/lang/storymaker/zh.json
git commit -m "storymaker: plumb the issue codes pop, shot_monotony and establishing_missing"
```

