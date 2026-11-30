# Part E: Profile, browser test and docs

> Generated from the drafted and tested commits 534856768..97a4f2836. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task E1: the agent profile asks for logline and intents, teaches cuts and footsteps (profile v8)

**Files:**
- Modify: `internal/server/storymaker_agent_profile.go`
- Create: `internal/server/storymaker_agent_profile_film_test.go`
- Modify: `internal/server/storymaker_agent_profile_free.go`
- Modify: `internal/server/storymaker_agent_profile_free_test.go`
- Modify: `internal/server/storymaker_agent_profile_test.go`

- [ ] **Step 1: Write the failing test**

Create `internal/server/storymaker_agent_profile_film_test.go`:

```go
package server

import (
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/storymaker"
)

// The film-feel lines: the outline asks for logline and intents (catalog and free), only the catalog fill teaches cuts,
// and the cast phase says walks get footsteps.
func TestStorymakerProfilesTeachFilmFeel(t *testing.T) {
	names := agent.StorymakerNames{Environments: []string{"env.office"}, Characters: []string{"char.office-woman-1"}}
	const outlineAsk = "Add logline: the film in one sentence. Give each scene an intent: the feeling and the camera (wide, medium or close)."
	const cut = `Cut inside a scene with {"do":"camera","op":"medium","target":"<actor>","cue_phrase":"..."}: start wide in a new place, keep shots at least 0.5 s apart, mix short and long shots.`
	for _, mode := range []string{storymaker.ModeCatalog, storymaker.ModeFree} {
		for _, compact := range []bool{false, true} {
			outline, err := storymakerAgentProfileFor(mode, storymaker.PhaseOutline, compact, false, false, names)
			if err != nil {
				t.Fatal(err)
			}
			prompt := outline.SystemPrompt()
			if !strings.Contains(prompt, outlineAsk) {
				t.Errorf("%s outline compact=%v lacks the logline and intent ask", mode, compact)
			}
			if !strings.Contains(strings.Join(storymakerToolExamples[storymaker.PhaseOutline], "\n"), `"logline"`) || !strings.Contains(strings.Join(storymakerToolExamples[storymaker.PhaseOutline], "\n"), `"intent"`) {
				t.Error("the outline example must show logline and intent")
			}
			fill, err := storymakerAgentProfileFor(mode, storymaker.PhaseFill, compact, false, false, names)
			if err != nil {
				t.Fatal(err)
			}
			if has := strings.Contains(fill.SystemPrompt(), cut); has != (mode == storymaker.ModeCatalog) {
				t.Errorf("%s fill compact=%v cut line present = %v", mode, compact, has)
			}
		}
	}
	cast, err := storymakerAgentProfile(storymaker.PhaseCast, false, false, names)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(cast.SystemPrompt(), "walks then get footsteps on floors") {
		t.Error("the cast phase must say that auto_sfx gives walks footsteps")
	}
}
```

In `internal/server/storymaker_agent_profile_free_test.go`, replace:

```go
	if !strings.Contains(fill.SystemPrompt(), "## Fill one scene") || !strings.Contains(fill.SystemPrompt(), "put_code") {
		t.Error("the free fill workflow must keep its heading and name put_code")
	}
	if !strings.Contains(fill.Name(), "storymaker/v7/free/fill/") {
		t.Errorf("profile name = %q", fill.Name())
	}
	if prompt := fill.SystemPrompt(); !strings.Contains(prompt, "code_rev") || !strings.Contains(prompt, "api_card") || strings.Contains(prompt, "before the first scene") {
```

with:

```go
	if !strings.Contains(fill.SystemPrompt(), "## Fill one scene") || !strings.Contains(fill.SystemPrompt(), "put_code") {
		t.Error("the free fill workflow must keep its heading and name put_code")
	}
	if !strings.Contains(fill.Name(), "storymaker/v8/free/fill/") {
		t.Errorf("profile name = %q", fill.Name())
	}
	if prompt := fill.SystemPrompt(); !strings.Contains(prompt, "code_rev") || !strings.Contains(prompt, "api_card") || strings.Contains(prompt, "before the first scene") {
```

In `internal/server/storymaker_agent_profile_test.go`, replace:

```go
				if err != nil {
					t.Fatalf("%s compact=%v text=%v: %v", phase, compact, text, err)
				}
				wantName, house, otherHouse := "storymaker/v7/"+phase+"/normal", "## House style", "## House rules"
				if compact {
					wantName, house, otherHouse = "storymaker/v7/"+phase+"/compact", "## House rules", "## House style"
				}
				if text {
					wantName += "/text"
```

with:

```go
				if err != nil {
					t.Fatalf("%s compact=%v text=%v: %v", phase, compact, text, err)
				}
				wantName, house, otherHouse := "storymaker/v8/"+phase+"/normal", "## House style", "## House rules"
				if compact {
					wantName, house, otherHouse = "storymaker/v8/"+phase+"/compact", "## House rules", "## House style"
				}
				if text {
					wantName += "/text"
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/server -run storymaker profile + budget`
Expected: new profile film test failed on the missing lines

- [ ] **Step 3: Implement**

In `internal/server/storymaker_agent_profile.go`, replace:

```go
6. On-screen text is at most five words and never repeats the narration. No bullet lists, no three equal cards in a row.
7. Vary the entries (pop, fade, slide) across scenes. Text stops moving after it lands.
8. Never fade between different environments: use wipe, slide-left or cut. Inside one environment use fade or cut.
9. Plan a meaningful visual for each idea: a relevant catalog asset plus only the supporting objects needed to show the relationship. If no asset fits, create the missing motif as SVG paths through the code reference; a label alone is not the default substitute.`

const storymakerHouseStyle = `## House style
- A product or concept explainer opens on a person and reveals each part on the cue that names it.
```

with:

```go
6. On-screen text is at most five words and never repeats the narration. No bullet lists, no three equal cards in a row.
7. Vary the entries (pop, fade, slide) across scenes. Text stops moving after it lands.
8. Never fade between different environments: use wipe, slide-left or cut. Inside one environment use fade or cut.
9. Plan a meaningful visual for each idea: a relevant catalog asset plus only the supporting objects needed to show the relationship. If no asset fits, create the missing motif as SVG paths through the code reference; a label alone is not the default substitute.
10. Cut inside a scene with {"do":"camera","op":"medium","target":"<actor>","cue_phrase":"..."}: start wide in a new place, keep shots at least 0.5 s apart, mix short and long shots.`

const storymakerHouseStyle = `## House style
- A product or concept explainer opens on a person and reveals each part on the cue that names it.
```

In `internal/server/storymaker_agent_profile.go`, replace:

```go
- Banned: stacked bullet points as on-screen text; three cards or labels in a row with the same entry; a narrator reading the on-screen text word for word; every element fading in and sliding up; glow, neon and glass-card looks; a title that keeps moving after it has landed.
- Write one idea per scene and keep on-screen text to a few words. Let actors act: pair a cue-bound show or walk beat with simultaneous ("with":"prev") look, gesture, expression, emote or highlight beats.
- Vary the show entries (pop, fade, slide) across scenes (check used_entries in the context). Use the camera for a reason: framing medium follows the speaker.
- A film looks alike when every scene has the same environment, the same framing, the same gesture and the same person. Plan the film as three acts (hook and problem, solution and how, benefit and close) and change the environment between acts.
- Plan a meaningful visual for each idea: use a relevant catalog asset as the focal point and supporting objects only to explain a relationship, process or comparison. Show what changes, where it moves or how the objects relate. If no asset fits, create the missing motif as SVG paths through the code reference; a label alone is not the default substitute.`
```

with:

```go
- Banned: stacked bullet points as on-screen text; three cards or labels in a row with the same entry; a narrator reading the on-screen text word for word; every element fading in and sliding up; glow, neon and glass-card looks; a title that keeps moving after it has landed.
- Write one idea per scene and keep on-screen text to a few words. Let actors act: pair a cue-bound show or walk beat with simultaneous ("with":"prev") look, gesture, expression, emote or highlight beats.
- Vary the show entries (pop, fade, slide) across scenes (check used_entries in the context). Use the camera for a reason: framing medium follows the speaker.
- Cut inside a scene with {"do":"camera","op":"medium","target":"<actor>","cue_phrase":"..."}: start wide in a new place, keep shots at least 0.5 s apart, mix short and long shots.
- A film looks alike when every scene has the same environment, the same framing, the same gesture and the same person. Plan the film as three acts (hook and problem, solution and how, benefit and close) and change the environment between acts.
- Plan a meaningful visual for each idea: use a relevant catalog asset as the focal point and supporting objects only to explain a relationship, process or comparison. Show what changes, where it moves or how the objects relate. If no asset fits, create the missing motif as SVG paths through the code reference; a label alone is not the default substitute.`
```

In `internal/server/storymaker_agent_profile.go`, replace:

```go
- Write the narration of the last scene first, so that the first scenes set up the ending.
- Narration adds what the picture cannot show. It never describes what is on screen. Write it as plain text; a later beat names its words with cue_phrase.
- Read it once more and cut every word the film does not need.
3. Call storymaker_story with operation outline once: data has template, target_seconds and scenes, each with a short id such as s1 and its narration.
4. If the answer says the text is too long, shorten it and call outline again. An accepted outline ends this phase: stop.`

const storymakerCastWorkflow = `## Cast
1. Check character_looks and environments in the context, or search storymaker_catalog if you need more detail.
2. Call storymaker_story with operation set_meta once: data has title, cast and optional style (rhythm calm, standard or lively, palette, and auto_sfx true when subtle motion/UI sound effects fit). Each cast member has a short id, a name and an exact character id. Two people are enough for most films; a narrator needs no cast member. Choose people who clearly differ from each other in build or hair, not only in colour.
3. Storymaker always uses local Phonon speech. The server selects each character's voice from its language and catalog gender, including narration with speaker and say dialogue. Set speaker correctly; do not choose a cloud provider or infer gender from a person's name. Phonon supports de, en, fr, es and pt; other languages need a clearly reported speech limitation. The project voice is the off-screen narrator.
An accepted set_meta ends this phase: stop.`
```

with:

```go
- Write the narration of the last scene first, so that the first scenes set up the ending.
- Narration adds what the picture cannot show. It never describes what is on screen. Write it as plain text; a later beat names its words with cue_phrase.
- Read it once more and cut every word the film does not need.
3. Call storymaker_story with operation outline once: data has template, target_seconds and scenes, each with a short id such as s1 and its narration. Add logline: the film in one sentence. Give each scene an intent: the feeling and the camera (wide, medium or close).
4. If the answer says the text is too long, shorten it and call outline again. An accepted outline ends this phase: stop.`

const storymakerCastWorkflow = `## Cast
1. Check character_looks and environments in the context, or search storymaker_catalog if you need more detail.
2. Call storymaker_story with operation set_meta once: data has title, cast and optional style (rhythm calm, standard or lively, palette, and auto_sfx true when subtle motion/UI sound effects fit; walks then get footsteps on floors). Each cast member has a short id, a name and an exact character id. Two people are enough for most films; a narrator needs no cast member. Choose people who clearly differ from each other in build or hair, not only in colour.
3. Storymaker always uses local Phonon speech. The server selects each character's voice from its language and catalog gender, including narration with speaker and say dialogue. Set speaker correctly; do not choose a cloud provider or infer gender from a person's name. Phonon supports de, en, fr, es and pt; other languages need a clearly reported speech limitation. The project voice is the off-screen narrator.
An accepted set_meta ends this phase: stop.`
```

In `internal/server/storymaker_agent_profile.go`, replace:

```go
// the first one.
var storymakerToolExamples = map[string][]string{
	storymaker.PhaseOutline: {
		`{"action":"storymaker_story","operation":"outline","data":{"template":"concept_explainer","target_seconds":60,"scenes":[{"id":"s1","narration":"Ein Passwort allein schützt dein Konto nicht."}]}}`,
	},
	storymaker.PhaseCast: {
		`{"action":"storymaker_catalog","operation":"search","kind":"character","query":"office"}`,
```

with:

```go
// the first one.
var storymakerToolExamples = map[string][]string{
	storymaker.PhaseOutline: {
		`{"action":"storymaker_story","operation":"outline","data":{"template":"concept_explainer","target_seconds":60,"logline":"Ein Passwort allein reicht nicht.","scenes":[{"id":"s1","intent":"worry, close","narration":"Ein Passwort allein schützt dein Konto nicht."}]}}`,
	},
	storymaker.PhaseCast: {
		`{"action":"storymaker_catalog","operation":"search","kind":"character","query":"office"}`,
```

In `internal/server/storymaker_agent_profile.go`, replace:

```go
// (vision) gets the screenshot tool and its guide in the check and revise phases.
func storymakerAgentProfileFor(mode, phase string, compact, text, vision bool, names agent.StorymakerNames) (*agent.PreparedPromptProfile, error) {
	free := storymaker.EffectiveMode(mode) == storymaker.ModeFree
	workflows, ground, rules, style, guide, blocks, name := storymakerPhaseWorkflows, storymakerGroundRules, storymakerHouseRules, storymakerHouseStyle, storymakerAnimationGuide, storymakerBlockGuide, "storymaker/v7/"+phase
	if free {
		workflows, ground, rules, style, guide, blocks, name = storymakerFreePhaseWorkflows, storymakerFreeGroundRules, storymakerFreeHouseRules, storymakerFreeHouseStyle, storymakerFreeCodeGuide, storymakerFreeBlockGuide, "storymaker/v7/free/"+phase
	}
	workflow, ok := workflows[phase]
	if !ok {
```

with:

```go
// (vision) gets the screenshot tool and its guide in the check and revise phases.
func storymakerAgentProfileFor(mode, phase string, compact, text, vision bool, names agent.StorymakerNames) (*agent.PreparedPromptProfile, error) {
	free := storymaker.EffectiveMode(mode) == storymaker.ModeFree
	workflows, ground, rules, style, guide, blocks, name := storymakerPhaseWorkflows, storymakerGroundRules, storymakerHouseRules, storymakerHouseStyle, storymakerAnimationGuide, storymakerBlockGuide, "storymaker/v8/"+phase
	if free {
		workflows, ground, rules, style, guide, blocks, name = storymakerFreePhaseWorkflows, storymakerFreeGroundRules, storymakerFreeHouseRules, storymakerFreeHouseStyle, storymakerFreeCodeGuide, storymakerFreeBlockGuide, "storymaker/v8/free/"+phase
	}
	workflow, ok := workflows[phase]
	if !ok {
```

In `internal/server/storymaker_agent_profile_free.go`, replace:

```go
- Write the narration of the last scene first, so that the first scenes set up the ending.
- Narration adds what the picture cannot show. It never describes what is on screen, and you may place {1} markers before key reveal words.
- Read it once more and cut every word the film does not need.
3. Call storymaker_story with operation outline once: data has template, target_seconds and scenes, each with a short id such as s1 and its narration.
4. If the answer says the text is too long, shorten it and call outline again. An accepted outline ends this phase: stop.`

const storymakerFreeFillWorkflow = `## Fill one scene
```

with:

```go
- Write the narration of the last scene first, so that the first scenes set up the ending.
- Narration adds what the picture cannot show. It never describes what is on screen, and you may place {1} markers before key reveal words.
- Read it once more and cut every word the film does not need.
3. Call storymaker_story with operation outline once: data has template, target_seconds and scenes, each with a short id such as s1 and its narration. Add logline: the film in one sentence. Give each scene an intent: the feeling and the camera (wide, medium or close).
4. If the answer says the text is too long, shorten it and call outline again. An accepted outline ends this phase: stop.`

const storymakerFreeFillWorkflow = `## Fill one scene
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/server -run storymaker profile + budget`
Expected: outline ask, cut line (catalog only), auto_sfx footsteps, v7 -> v8

- [ ] **Step 5: Commit**

```bash
git add internal/server/storymaker_agent_profile.go internal/server/storymaker_agent_profile_film_test.go internal/server/storymaker_agent_profile_free.go internal/server/storymaker_agent_profile_free_test.go internal/server/storymaker_agent_profile_test.go
git commit -m "storymaker: the agent profile asks for logline and intents, teaches cuts and footsteps (profile v8)"
```

### Task E2: one real-browser test of the film feel: pop at the show, none at the cut, footsteps, no offscreen

**Files:**
- Create: `internal/storymaker/render/film_feel_real_test.go`

- [ ] **Step 1: Write the failing test**

Create `internal/storymaker/render/film_feel_real_test.go`:

```go
package render

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"

	"aurago/internal/storymaker"
)

// filmFeelStory is a v3 film with two actors in env.office and auto_sfx: anna walks to the middle (footsteps on carpet), a
// shown text lands with entry none (the one deliberate jump), and a close cut on anna leaves ben out of the frame.
const filmFeelStory = `{"schema":"storymaker/1","title":"Film feel","format":{"aspect":"16:9","fps":30},
 "style":{"compose":"v3","auto_sfx":true,"captions":false},
 "cast":[{"id":"anna","name":"Anna","character":"char.office-woman-1"},{"id":"ben","name":"Ben","character":"char.it-tech-1"}],
 "scenes":[{"id":"s1","environment":"env.office","speaker":"anna",
  "narration":"Anna walks over to the desk and then the {1}warning shows up on the screen before she looks at us in a close shot.",
  "actors":[{"cast":"anna","at":"left"},{"cast":"ben","at":"right"}],
  "beats":[{"do":"walk","who":"anna","to":"center"},
   {"do":"show","chart":"bar","data":{"labels":["Mo","Di","Mi"],"values":[60,75,90]},"at":"full","entry":"none","cue":1},
   {"do":"camera","op":"close","target":"anna","delay":1.5}]}]}`

// TestFilmFeelRealRun is the one real-browser test of the film feel package: a v3 check run with two actors, a walk with
// footsteps, a close cut and one show with entry none. The jump of the show is a pop and the cut is none; the footsteps are in
// the report's audio events; the actor the close shot leaves out is not flagged as offscreen.
func TestFilmFeelRealRun(t *testing.T) {
	chrome := browserSmoke(t)
	fx := newRealFixture(t, chrome)
	var mu sync.Mutex
	var reports [][]byte
	fx.deps.ReportObserver = func(body []byte) {
		mu.Lock()
		defer mu.Unlock()
		reports = append(reports, append([]byte(nil), body...))
	}
	fx.rebuild(t)
	ctx := context.Background()
	if _, err := fx.projects.SaveStory(ctx, fx.projectID, []byte(filmFeelStory), ""); err != nil {
		t.Fatal(err)
	}
	fx.seedStoredNarration(t)
	got, err := fx.runner.CompileCheck(ctx, fx.projectID, fx.settings)
	if err != nil {
		t.Fatal(err)
	}
	if !got.Available {
		t.Fatalf("the check was not available: %+v", got)
	}
	if storymaker.HasErrors(got.Issues) {
		t.Fatalf("issues = %+v", got.Issues)
	}
	var pops int
	for _, is := range got.Issues {
		switch is.Code {
		case storymaker.CodePop:
			pops++
			if is.AtSeconds == nil {
				t.Fatalf("a pop names its time: %+v", is)
			}
			t.Logf("pop at %.2f s: %s", *is.AtSeconds, is.Message)
			if d := *is.AtSeconds - 1.5; d > -0.3 && d < 0.3 {
				t.Errorf("the pop at %.2f s sits on the cut at 1.5 s: %+v", *is.AtSeconds, is)
			}
		case storymaker.CodeOffscreen:
			if strings.Contains(is.Message, "ben") {
				t.Errorf("ben is left out of the close shot, not offscreen: %+v", is)
			}
		}
	}
	if pops != 1 {
		t.Errorf("want exactly one pop (the show with entry none, not the cut), got %d in %+v", pops, got.Issues)
	}

	job := fx.render(t)
	if job.Status != StatusSucceeded {
		t.Fatalf("job = %+v error %+v", job, job.Error)
	}
	mu.Lock()
	defer mu.Unlock()
	if len(reports) == 0 {
		t.Fatal("the render saw no report")
	}
	var rep struct {
		AudioEvents []reportAudioEvent `json:"audio_events"`
	}
	if err := json.Unmarshal(reports[0], &rep); err != nil {
		t.Fatal(err)
	}
	var steps int
	for _, ev := range rep.AudioEvents {
		if ev.Kind == "sfx" && ev.Ref == "sfx.step-carpet" {
			steps++
		}
	}
	if steps == 0 {
		t.Errorf("no sfx.step-carpet event in %+v", rep.AudioEvents)
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run TestFilmFeelRealRun`
Expected: first story (headline, small prop) raised no pop; a full-board chart with entry none jumps

- [ ] **Step 3: Run the test and see it pass**

Run: `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/storymaker/render -run TestFilmFeelRealRun`
Expected: one pop at 0.7 s, sfx.step-carpet events, no offscreen for the actor left out

- [ ] **Step 4: Commit**

```bash
git add internal/storymaker/render/film_feel_real_test.go
git commit -m "storymaker: one real-browser test of the film feel: pop at the show, none at the cut, footsteps, no offscreen"
```

### Task E3: contract, model reference, manuals, developer doc and tool manual describe the film feel

**Files:**
- Modify: `docs/superpowers/specs/2026-11-01-storymaker-contract.md`
- Modify: `documentation/manuals/de/34-storymaker.md`
- Modify: `documentation/manuals/en/34-storymaker.md`
- Modify: `documentation/storymaker.md`
- Modify: `internal/storymaker/AGENTS.md`
- Modify: `internal/storymaker/reference/animation.md`
- Modify: `prompts/tools_manuals/storymaker.md`

- [ ] **Step 1: Make the change**

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
Story       {schema:"storymaker/1", title:string 1..120, format:Format, style:Style, voice:Voice|null,
             music:Music|null, cast:[CastMember], scenes:[Scene]}
Format      {aspect:"16:9"|"9:16"|"1:1", fps:24|25|30}
Style       {palette:string, font:string, captions:bool, rhythm?:"calm"|"standard"|"lively", auto_sfx?:bool, compose?:"v2"}
Voice       {provider:VoiceProvider, voice:string, language:string}   // provider and voice id are checked, see the notes
Music       {mode:"none"|"generated"|"file", mood?, prompt?, file?, track?, volume?:0..1}
CastMember  {id:slug, name?:string, character:assetId, voice?:Voice|null}
```

with:

```markdown
Story       {schema:"storymaker/1", title:string 1..120, format:Format, style:Style, voice:Voice|null,
             music:Music|null, cast:[CastMember], scenes:[Scene]}
Format      {aspect:"16:9"|"9:16"|"1:1", fps:24|25|30}
Style       {palette:string, font:string, captions:bool, rhythm?:"calm"|"standard"|"lively", auto_sfx?:bool, compose?:"v2"|"v3"}
Voice       {provider:VoiceProvider, voice:string, language:string}   // provider and voice id are checked, see the notes
Music       {mode:"none"|"generated"|"file", mood?, prompt?, file?, track?, volume?:0..1}
CastMember  {id:slug, name?:string, character:assetId, voice?:Voice|null}
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
- `music.track` is a positive decimal media id and excludes `music.file`. `style.auto_sfx`, like `style.rhythm`, is not written when absent.
- `style.rhythm` is not written when absent.
- `style.compose` is not written when absent. `"v2"` switches on the composition rules of the player: with captions on, the feet line of the base spots stands at 74 percent of the height instead of 88 in 16:9 and 1:1 (the depth scale of the old line is kept), the first cue-bound show of a scene with an item is enlarged to about 24 percent of the frame height unless it has a `scale`, and a scene without its own camera zooms from 1.0 to 1.08 (1.04 for rhythm calm). A story without `compose` renders exactly as before. Only agent-created projects carry it.
- `Prop.id` is not defaulted. `show` beats get an instance id (see "Defaults").

### Closed name sets
```

with:

```markdown
- `music.track` is a positive decimal media id and excludes `music.file`. `style.auto_sfx`, like `style.rhythm`, is not written when absent.
- `style.rhythm` is not written when absent.
- `style.compose` is not written when absent. `"v2"` switches on the composition rules of the player: with captions on, the feet line of the base spots stands at 74 percent of the height instead of 88 in 16:9 and 1:1 (the depth scale of the old line is kept), the first cue-bound show of a scene with an item is enlarged to about 24 percent of the frame height unless it has a `scale`, and a scene without its own camera zooms from 1.0 to 1.08 (1.04 for rhythm calm). A story without `compose` renders exactly as before. Only agent-created projects carry it.
- `style.compose: "v3"` is v2 plus film feel: the walk clock and ramp, the settle after a walk, enter and exit lengths from the walk distance, the automatic cut plan, footsteps under `auto_sfx`, and the shot lints (see "Film feel (v3 only)" in section 6). The agent creates new projects with `"v3"`. A project saved as `"v2"` stays v2, and a revise job never upgrades it. The validator accepts `""`, `"v2"` and `"v3"` only.
- Camera ops `wide`, `medium` and `close` are instant cuts, not moves. A cut is a `camera` beat on the same stage, for example `{"do":"camera","op":"close","target":"anna","cue_phrase":"..."}`. Its zoom is the framing zoom (wide 1.0, medium 1.35, close 1.9). A cut has no `duration` and no `amount`; a value above 0 gives a warning (`invalid_value`) and is ignored. Cut ops are valid at every compose level. The ops `zoom`, `pan`, `focus` and `shake` are unchanged.
- The outline fields `logline` (at most 160 characters) and `intent` per scene (at most 80 characters) are stored in `project.json` (`Project.Logline`, `Project.Intents`), not in the story. The story format does not change.
- `Prop.id` is not defaulted. `show` beats get an instance id (see "Defaults").

### Closed name sets
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
| transitions | cut fade slide-left slide-right slide-up slide-down wipe zoom iris whip |
| eases | linear ease-in ease-out ease-in-out back-out bounce-out |
| beat kinds | enter exit walk move pose gesture emote look say show hide highlight camera chart sfx wait |

Pose, expression, gesture, palette, text style, transition and ease values are bare names. The validator also accepts the prefixed form (`pose.typing`, `expr.`, `gesture.`, `trans.`, `palette.`, `ease.`, `text.`), rewrites it to the bare name and reports a `canonicalised` minor issue.
```

with:

```markdown
| transitions | cut fade slide-left slide-right slide-up slide-down wipe zoom iris whip |
| eases | linear ease-in ease-out ease-in-out back-out bounce-out |
| beat kinds | enter exit walk move pose gesture emote look say show hide highlight camera chart sfx wait |
| camera ops | zoom pan focus shake wide medium close (`wide`, `medium` and `close` are instant cuts, see the notes after `compose`) |

Pose, expression, gesture, palette, text style, transition and ease values are bare names. The validator also accepts the prefixed form (`pose.typing`, `expr.`, `gesture.`, `trans.`, `palette.`, `ease.`, `text.`), rewrites it to the bare name and reports a `canonicalised` minor issue.
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
| `too_large` | error | Go decode: story over the size limit |
| `limit_exceeded` | error | Go Validate: scenes, items, beats, narration, say text, scene duration, summed durations, chart entries |
| `missing_field` | error | Go Validate: title, scenes, ids, per-beat required fields, voice provider and language, music file, `/music/mood` |
| `invalid_value` | error or warning | Go Validate: enums, ranges, slugs, positions, asset kind, voice and music shape, the voice provider `"active"`. Warning: a code scene with actors, props or beats (ignored); `with: "prev"` on the first beat; a variant the environment lacks. Player: a duration shorter than the speech, narration or a say block (warning). |
| `duplicate_id` | error | Go Validate: scene ids, cast ids, instance ids of props and show beats, one cast member twice in a scene |
| `unknown_name` | error | Go Validate: pose, gesture, expression, transition, ease, palette, font, text style, beat kind, target, voice provider (not one of the `VoiceProvider` ids). Player: warning, with a tolerant fallback. |
| `unknown_asset` | error | Go Validate: asset id not in the catalog (alternatives by tag and edit distance) |
```

with:

```markdown
| `too_large` | error | Go decode: story over the size limit |
| `limit_exceeded` | error | Go Validate: scenes, items, beats, narration, say text, scene duration, summed durations, chart entries |
| `missing_field` | error | Go Validate: title, scenes, ids, per-beat required fields, voice provider and language, music file, `/music/mood` |
| `invalid_value` | error or warning | Go Validate: enums, ranges, slugs, positions, asset kind, voice and music shape, the voice provider `"active"`. Warning: a code scene with actors, props or beats (ignored); `with: "prev"` on the first beat; a variant the environment lacks; a cut (`camera` with op `wide`, `medium` or `close`) with a `duration` or `amount` above 0 (ignored). Player: a duration shorter than the speech, narration or a say block (warning). |
| `duplicate_id` | error | Go Validate: scene ids, cast ids, instance ids of props and show beats, one cast member twice in a scene |
| `unknown_name` | error | Go Validate: pose, gesture, expression, transition, ease, palette, font, text style, beat kind, target, voice provider (not one of the `VoiceProvider` ids). Player: warning, with a tolerant fallback. |
| `unknown_asset` | error | Go Validate: asset id not in the catalog (alternatives by tag and edit distance) |
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
| `flash_unverified` | warning | Player compile report `checks` (frame probe): the probe did not reach every frame within its 20 s deadline. Open check (`ready_unverified`); never blocks. |
| `slow_hook` | warning | Player compile report (film lint of scene 1): scene 1 has no narration, or its first show beat lands after 0.5 s. Advice only. |
| `entry_monotony`, `transition_variety` | minor | Player compile report |

Go constants are `Code<CamelCase>` (for example `CodeInvalidValue`). `DecodeStory` failures always return at least one issue, so a 422 response carries `issues`.
```

with:

```markdown
| `flash_unverified` | warning | Player compile report `checks` (frame probe): the probe did not reach every frame within its 20 s deadline. Open check (`ready_unverified`); never blocks. |
| `slow_hook` | warning | Player compile report (film lint of scene 1): scene 1 has no narration, or its first show beat lands after 0.5 s. Advice only. |
| `entry_monotony`, `transition_variety` | minor | Player compile report |
| `pop` | warning | Player compile report `checks` (frame probe, catalog and free mode). Advisory: one optional fix loop, never blocks, never an open check. |
| `shot_monotony` | minor | Player compile report (film lint), v3 storyboard films with at least 5 shots. Advisory. |
| `establishing_missing` | minor | Player compile report (scene lint), v3 storyboard scene with a cut whose first shot is not wide in a new place. Advisory. |

Go constants are `Code<CamelCase>` (for example `CodeInvalidValue`). `DecodeStory` failures always return at least one issue, so a 422 response carries `issues`.
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown

| Kind | Fields |
| --- | --- |
| `character` | `params`: `body`, `skin`, `hair`, `hair_color`, `eyes`, `brows`, `facial_hair`, `glasses`, `outfit`, `accessory` (all non-empty) |
| `prop` | `file` (`props/<name>.json`), `size.h` (fraction of the stage height at depth 1, greater than 0), `anchor` `{x, y}` (0 to 1 of the bounding box), `hold` (optional bool) |
| `environment` | `file` (`environments/<name>.json`), `spots` `{<name>: {x, y, depth?, face?}}` (the five base spots `far-left`, `left`, `center`, `right`, `far-right` are required; x and y are 0 to 100 in the design frame), `floor` `{y_near, y_far, scale_near, scale_far}`, `variants` `["day", "night"]`, `aspects?` (keys `9:16` and `1:1` only: `{focus_x, spots?}`) |
| `pose` | `bones` `{<bone>: degrees}`, `hands?` `{l?, r?}` (`open`, `fist`, `point`, `hold`), `view?` (`front`, `three_quarter`, `profile`: the best view for the pose), `seated?` (bool), `offset_y?` (rig units, positive is down) |
| `gesture` | `keys` `[{t: 0..1, bones, hands?}]` (at least two; the last key has t = 1), `duration` (seconds, greater than 0) |
| `expression` | `eyes`, `brows`, `mouth`: names of the variants in `rig/human.json` |
```

with:

```markdown

| Kind | Fields |
| --- | --- |
| `character` | `params`: `body`, `skin`, `hair`, `hair_color`, `eyes`, `brows`, `facial_hair`, `glasses`, `outfit`, `accessory` (all non-empty), `walk?` `{stride_px, contacts}` (v3 walk clock: `stride_px` is the design px the ground moves per clip cycle at depth 1 and scale 1; `contacts` are the two heel-strike phases in 0 to 1; absent means the walk cycle's speed x period and contacts `[0, 0.5]`) |
| `prop` | `file` (`props/<name>.json`), `size.h` (fraction of the stage height at depth 1, greater than 0), `anchor` `{x, y}` (0 to 1 of the bounding box), `hold` (optional bool) |
| `environment` | `file` (`environments/<name>.json`), `spots` `{<name>: {x, y, depth?, face?}}` (the five base spots `far-left`, `left`, `center`, `right`, `far-right` are required; x and y are 0 to 100 in the design frame), `floor` `{y_near, y_far, scale_near, scale_far}`, `variants` `["day", "night"]`, `aspects?` (keys `9:16` and `1:1` only: `{focus_x, spots?}`), `surface?` (`carpet`, `wood`, `concrete` or `grass`: the floor of the v3 footsteps; absent means silent) |
| `pose` | `bones` `{<bone>: degrees}`, `hands?` `{l?, r?}` (`open`, `fist`, `point`, `hold`), `view?` (`front`, `three_quarter`, `profile`: the best view for the pose), `seated?` (bool), `offset_y?` (rig units, positive is down) |
| `gesture` | `keys` `[{t: 0..1, bones, hands?}]` (at least two; the last key has t = 1), `duration` (seconds, greater than 0) |
| `expression` | `eyes`, `brows`, `mouth`: names of the variants in `rig/human.json` |
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown

The catalog has 86 entries (4 + 23 + 4 + 10 + 9 + 10 + 7 + 2 + 6 + 4 + 7) and 2 palettes.

Text styles use these usage examples: `title` as in the mini fixture; `caption` and `label` add `"style"` to the `show` beat, so the validator accepts `style` on `show` beats with `text`.

### Locale keys
```

with:

```markdown

The catalog has 86 entries (4 + 23 + 4 + 10 + 9 + 10 + 7 + 2 + 6 + 4 + 7) and 2 palettes.

The film feel package (v3) adds four footstep sounds, `sfx.step-wood`, `sfx.step-concrete`, `sfx.step-carpet` and `sfx.step-grass`, four takes each (16 WAV files `assets/storymaker/sfx/step-<surface>_<1..4>.wav`). They are not in the phase 1 list above. Their `source` field names the recording.

Text styles use these usage examples: `title` as in the mini fixture; `caption` and `label` add `"style"` to the `show` beat, so the validator accepts `style` on `show` beats with `text`.

### Locale keys
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown

- `end_frame` is exclusive. `frame_count` is the largest `end_frame`. `duration_ms = round(frame_count × 1000 / fps)`.
- Transitions overlap: `start_frame[i] < end_frame[i-1]` is allowed.
- `checks` lists the frame probe's findings from `checks.js`: `flash`, `flash_unverified`, and the code-scene `dead_stretch` and `first_frame_empty`. The probe runs only when the compile run sets `boot.layout`; otherwise `checks` is empty. It has a 20 s deadline (`PROBE_DEADLINE_MS`) inside the compile deadline. Go keeps only those four codes from `checks`, forces them to severity `warning`, caps the list and does not pass on a `probe_error` field: a non-empty one becomes one `flash_unverified` warning, unless `checks` already holds one. `unverified` holds one minor `layout_unverified` per code scene. `captions` is always filled, measured or estimated. Compile drops audio events at or past `duration_ms` and cuts captions at it.
- `issues` holds the player's issues (`narration_missing`, `not_supported_yet`, `unknown_cue`, `unknown_spot`, `unknown_cast`, `unknown_asset`, `unknown_name`, `missing_field`, `duplicate_id`, `invalid_value` (warnings, tolerant fallbacks), `slow_hook` (warning), and `code_error` or `deadline` (errors)). An error issue blocks the render job.
- `audio_events` has one entry per piece and one per sound; Go owns the gain, so there is no `gain` field. For `sfx`, `ref` is the catalog id and `take` is a 0-based index into its `takes`. `start_ms` is always film-global: for `sfx` it is `Math.round((sceneBase + eventTime)*1000)`, where `eventTime` is scene-local, the `start` of scheduling step 7 for a plain sfx and the key's event time for a typing key. `cue_precision` is the share of cues placed by a span, or null without cues. `scenes[].cues[].at_ms` is scene-local.
```

with:

```markdown

- `end_frame` is exclusive. `frame_count` is the largest `end_frame`. `duration_ms = round(frame_count × 1000 / fps)`.
- Transitions overlap: `start_frame[i] < end_frame[i-1]` is allowed.
- `checks` lists the frame probe's findings from `checks.js`: `flash`, `flash_unverified`, `pop`, and the code-scene `dead_stretch` and `first_frame_empty`. The probe runs only when the compile run sets `boot.layout`; otherwise `checks` is empty. It has a 20 s deadline (`PROBE_DEADLINE_MS`) inside the compile deadline. Go keeps only those five codes from `checks`, forces them to severity `warning`, caps the list and does not pass on a `probe_error` field: a non-empty one becomes one `flash_unverified` warning, unless `checks` already holds one. `unverified` holds one minor `layout_unverified` per code scene. `captions` is always filled, measured or estimated. Compile drops audio events at or past `duration_ms` and cuts captions at it.
- `issues` holds the player's issues (`narration_missing`, `not_supported_yet`, `unknown_cue`, `unknown_spot`, `unknown_cast`, `unknown_asset`, `unknown_name`, `missing_field`, `duplicate_id`, `invalid_value` (warnings, tolerant fallbacks), `slow_hook` (warning), and `code_error` or `deadline` (errors)). An error issue blocks the render job.
- `audio_events` has one entry per piece and one per sound; Go owns the gain, so there is no `gain` field. For `sfx`, `ref` is the catalog id and `take` is a 0-based index into its `takes`. `start_ms` is always film-global: for `sfx` it is `Math.round((sceneBase + eventTime)*1000)`, where `eventTime` is scene-local, the `start` of scheduling step 7 for a plain sfx and the key's event time for a typing key. `cue_precision` is the share of cues placed by a span, or null without cues. `scenes[].cues[].at_ms` is scene-local.
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
- Automatic scene length is the largest of: narration end plus 0.4 s, last dialogue block end plus 0.4 s, the end of the last beat, the end of the last text hold, and 1.0 s for a scene without speech. A code scene without `api.duration` takes its last motion plus 0.5 s; with narration, it takes the larger of that and this automatic length.
- An explicit `duration` is the total local length, entry transition included. Narration or a say block that runs past an explicit duration is one `warning` at `/scenes/<i>/duration`: the speech overlaps the next scene or is cut at the film end.
- Scene boundaries are whole frames: `start_frame[i] = max(start_frame[i-1] + 1, end_frame[i-1] - tf[i])`, where `tf = round(duration × fps)`.
- Beat defaults, scaled by the rhythm factor unless explicit: enter and exit 0.6 s (they walk); walk distance at `cycle.walk.speed`, at least 0.3 s; move 0.8 s; pose 0.3 s; gesture = catalog duration × `count`; emote 0.25 s; look 0.3 s; show 0.5 s (0 with `entry: "none"`); hide 0.35 s; camera 0.8 s (shake 0.5 s); highlight 0.8 s; say the block length; sfx 0 (a pattern `default_duration_ms`). `wait` is `seconds` (default 1), never scaled.
- Scheduling, in beat order. State: `cursor = T`, `prev`, `anchor`, the last end per target instance, `beatsEnd`. `f` is the rhythm factor.
  1. A non-object is skipped. An unknown kind, `chart`, or a show with `icon` or `chart` gets its minor issue and leaves the state untouched.
  2. A beat's target is the resolved instance of `who`, else `target`. A show's target is the instance it creates. `wait`, `sfx`, `chart`, a camera without a target, and a string that resolves to no instance (a camera on a spot) have none. Targets compare as instances, never as strings.
  3. `floor` is the end of the last beat on the same target, else 0.
  4. `dur`: an explicit `duration` wins. `wait` is `seconds`, else 1, never scaled. Otherwise it is the default above times `f`. `walk` is `max(0.3, distance ÷ speed) × f`, with the distance from the target's position at `max(floor, 0)`.
  5. An arrival (`enter`, `walk`, `move`, a show with an entry other than `none`, camera `focus`, camera `zoom` with a target) has `lead = leadFraction(ease) × dur`: the share of the duration until the ease first reaches 0.9, or for the pop spring until it first crosses 1. Every other beat has lead 0.
```

with:

```markdown
- Automatic scene length is the largest of: narration end plus 0.4 s, last dialogue block end plus 0.4 s, the end of the last beat, the end of the last text hold, and 1.0 s for a scene without speech. A code scene without `api.duration` takes its last motion plus 0.5 s; with narration, it takes the larger of that and this automatic length.
- An explicit `duration` is the total local length, entry transition included. Narration or a say block that runs past an explicit duration is one `warning` at `/scenes/<i>/duration`: the speech overlaps the next scene or is cut at the film end.
- Scene boundaries are whole frames: `start_frame[i] = max(start_frame[i-1] + 1, end_frame[i-1] - tf[i])`, where `tf = round(duration × fps)`.
- Beat defaults, scaled by the rhythm factor unless explicit: enter and exit 0.6 s (they walk; in v3 `clamp(walk time, 0.6, 2.0)` s); walk distance at `cycle.walk.speed`, at least 0.3 s; move 0.8 s; pose 0.3 s; gesture = catalog duration × `count`; emote 0.25 s; look 0.3 s; show 0.5 s (0 with `entry: "none"`); hide 0.35 s; camera 0.8 s (shake 0.5 s; a cut 0 s); highlight 0.8 s; say the block length; sfx 0 (a pattern `default_duration_ms`). `wait` is `seconds` (default 1), never scaled.
- Scheduling, in beat order. State: `cursor = T`, `prev`, `anchor`, the last end per target instance, `beatsEnd`. `f` is the rhythm factor.
  1. A non-object is skipped. An unknown kind, `chart`, or a show with `icon` or `chart` gets its minor issue and leaves the state untouched.
  2. A beat's target is the resolved instance of `who`, else `target`. A show's target is the instance it creates. `wait`, `sfx`, `chart`, a cut, a camera without a target, and a string that resolves to no instance (a camera on a spot) have none. Targets compare as instances, never as strings.
  3. `floor` is the end of the last beat on the same target, else 0.
  4. `dur`: an explicit `duration` wins. `wait` is `seconds`, else 1, never scaled. Otherwise it is the default above times `f`. `walk` is `max(0.3, distance ÷ speed) × f`, with the distance from the target's position at `max(floor, 0)`.
  5. An arrival (`enter`, `walk`, `move`, a show with an entry other than `none`, camera `focus`, camera `zoom` with a target) has `lead = leadFraction(ease) × dur`: the share of the duration until the ease first reaches 0.9, or for the pop spring until it first crosses 1. Every other beat has lead 0.
```

In `docs/superpowers/specs/2026-11-01-storymaker-contract.md`, replace:

```markdown
  7. Rules a, c, d: `start = max(0, floor, t)`. Rule b: `start = max(0, t)`, with no floor, so a `with: "prev"` beat stays together with the previous beat, also on the same target. A cued beat held back by its target gets a `cue_late` warning at `<beat>/cue` with `at_seconds = start + lead`. A clamp at 0 never warns.
  8. `landing = start + lead` for an arrival, else none. `end = start + dur`. `cursor`: rule b gives `max(cursor, end)`, the others give `end`. `anchor`: under rule b it moves only when `end` reaches the anchor's end, otherwise it is this beat. `prev` is always this beat.
  9. After the loop, `holdsEnd` is the largest `landing + scaled hold` of a text that no `hide` removes. A show with entry `none` has no landing and holds from its `start`. A hold is `0.5 + 0.3 × words`, at least 1.2 s for a caption or label in a scene that shows a title, and `max(1, f)` times that when scaled.
- Impact (`sfx`): `impact = chosen take impact_ms/1000`, 0 when the catalog has no such entry. The take comes from `seed.takeIndex` with `lastTake.get(sound)`, and `lastTake` is updated. A cued sfx uses `t = cueTime + delay - lead - impact`. An sfx with `with:"prev"` uses `(prev.landing ?? prev.start) + delay - impact`.
- Typing: `prng = seed.random(sceneId+':'+j+':'+sound)`; `x` starts at the beat's start plus the first take's impact; key events sit at event time `x - impact` of that key's take, with `x` advancing by `90+50*prng()` ms while `x < start+dur`; the take comes from `seed.takeIndex`.
- Auto-SFX, when `style.auto_sfx`: each show with entry `pop` gets a `sfx.pop` event with its impact on the landing, unless an sfx beat has the same `cue` or runs `with:"prev"` on it.
- `say` with text starts at the later of its scheduled start and the previous block's end, sets the new block end, and emits one `dialogue` event per piece. An estimated say with text gets a warning `narration_missing` at `/scenes/<i>/beats/<j>/text`. It adds the bubble and, with measured levels, a `speech` interval on `who`. When the actor is off stage the events stay, and there is no bubble and no interval. `say` without text keeps its start, lasts 0 and leaves the block end, the cursor and the target's last end unchanged. Its bubble stays until the end of the scene narration, with the 0.12 s fades, and its lines come from `SM.captions.at` at each time. A start at or after that end draws no bubble, and a silent scene draws none.
- Camera framings: wide 1.0, medium 1.35, close 1.9. `zoom` multiplies the current zoom (default 1.25). `focus` zooms to `amount` (default 1.6) on a target. `pan` moves to a target or by `amount` percent of the width. `shake` is `amount` design pixels (default 14).
- `show` text uses the `title` style at the upper third. Text is drawn in screen space; camera movement does not move it. Bubbles and burned captions are drawn by the player; bubbles follow the camera.
- A `show` instance id is `<item slug>-<n>` (per item and scene; props first) unless `id` is given. `hide` with `target` names an instance id; without one it hides the latest instance of the item.

### Deadlines

| Step | Limit | Notes |
```

with:

```markdown
  7. Rules a, c, d: `start = max(0, floor, t)`. Rule b: `start = max(0, t)`, with no floor, so a `with: "prev"` beat stays together with the previous beat, also on the same target. A cued beat held back by its target gets a `cue_late` warning at `<beat>/cue` with `at_seconds = start + lead`. A clamp at 0 never warns.
  8. `landing = start + lead` for an arrival, else none. `end = start + dur`. `cursor`: rule b gives `max(cursor, end)`, the others give `end`. `anchor`: under rule b it moves only when `end` reaches the anchor's end, otherwise it is this beat. `prev` is always this beat.
  9. After the loop, `holdsEnd` is the largest `landing + scaled hold` of a text that no `hide` removes. A show with entry `none` has no landing and holds from its `start`. A hold is `0.5 + 0.3 × words`, at least 1.2 s for a caption or label in a scene that shows a title, and `max(1, f)` times that when scaled.
- Cut beats (`camera` with op `wide`, `medium` or `close`): duration 0, lead 0, no scheduling target. A cue puts the cut on its marker; `with: "prev"` puts it at the previous beat's start; otherwise it sits at the cursor, and the next beat starts at the cut. A cut less than 0.5 s after the narration start, or after the previous cut, is dropped with an `invalid_value` warning. Its subject is `target`, else the speaker on stage, else the first actor, else the stage centre; `wide` ignores the target.
- Impact (`sfx`): `impact = chosen take impact_ms/1000`, 0 when the catalog has no such entry. The take comes from `seed.takeIndex` with `lastTake.get(sound)`, and `lastTake` is updated. A cued sfx uses `t = cueTime + delay - lead - impact`. An sfx with `with:"prev"` uses `(prev.landing ?? prev.start) + delay - impact`.
- Typing: `prng = seed.random(sceneId+':'+j+':'+sound)`; `x` starts at the beat's start plus the first take's impact; key events sit at event time `x - impact` of that key's take, with `x` advancing by `90+50*prng()` ms while `x < start+dur`; the take comes from `seed.takeIndex`.
- Auto-SFX, when `style.auto_sfx`: each show with entry `pop` gets a `sfx.pop` event with its impact on the landing, unless an sfx beat has the same `cue` or runs `with:"prev"` on it. In v3, footsteps follow the same switch (see "Film feel (v3 only)").
- `say` with text starts at the later of its scheduled start and the previous block's end, sets the new block end, and emits one `dialogue` event per piece. An estimated say with text gets a warning `narration_missing` at `/scenes/<i>/beats/<j>/text`. It adds the bubble and, with measured levels, a `speech` interval on `who`. When the actor is off stage the events stay, and there is no bubble and no interval. `say` without text keeps its start, lasts 0 and leaves the block end, the cursor and the target's last end unchanged. Its bubble stays until the end of the scene narration, with the 0.12 s fades, and its lines come from `SM.captions.at` at each time. A start at or after that end draws no bubble, and a silent scene draws none.
- Camera framings: wide 1.0, medium 1.35, close 1.9. A cut sets the window at once on the same stage; a camera move that crosses a cut is overridden from the cut on. `zoom` multiplies the current zoom (default 1.25). `focus` zooms to `amount` (default 1.6) on a target. `pan` moves to a target or by `amount` percent of the width. `shake` is `amount` design pixels (default 14).
- `show` text uses the `title` style at the upper third. Text is drawn in screen space; camera movement does not move it. Bubbles and burned captions are drawn by the player; bubbles follow the camera.
- A `show` instance id is `<item slug>-<n>` (per item and scene; props first) unless `id` is given. `hide` with `target` names an instance id; without one it hides the latest instance of the item.

### Film feel (v3 only)

Only a story with `style.compose` `"v3"` gets these rules. A v2 or older story keeps its timing, its leg clock and its push-in.

- **Automatic cut plan** (storyboard scenes): the plan applies when the scene has no own camera (a framing of `wide` is the default and does not count; a non-wide framing, a target or a camera beat does), a placed speaker, at least two placed actors, and no block or chart. The talking stretch is the longest interval inside [T + 2.5 s, narration end - 1.0 s] that overlaps no window [start, end + 0.3 s] of a show, hide, enter, exit, walk, move, highlight, camera or say beat. If it is at least 3 s long, the scene cuts to medium on the speaker at its start and back to wide at its end, instead of the push-in. The plan is a pure function of the beat log.
- **Walk clock:** a walking interval carries `stride`, the character's `walk.stride_px` (else `cycle.walk.speed / 100 x 1920 x cycle.walk.period`, 307 px in the starter catalog). `walkCycles = |P(t) - P(t0)| / stride` drives the legs, so a stance foot moves with the ground at any speed, ease or rhythm. Without v3 the clock is the time, as in v2.
- **Ramp:** the default ease of enter, exit and walk is the internal `ramp` (accelerate over the first 14 %, decelerate over the last 14 %). It is not a story value; an explicit `ease` wins.
- **Enter and exit length:** `clamp(walk time, 0.6, 2.0) x f` in v3. A walk keeps `walk time x f`.
- **Weights:** the leg weight rises over the first 0.18 s of a walk. After the walk the cycle holds its phase at t1, and the weight falls to 0 over 0.35 s while the actor stands. A new walk wins. The settle adds no scene time. Everything is a pure function of t and the tracks, so frames do not depend on order.
- **Footsteps:** a v3 story with `style.auto_sfx` true, in a scene whose environment has a `surface`. A footfall falls where `walkCycles` crosses n + c for a contact c (`walk.contacts`, else 0 and 0.5), strictly after the walk start + 0.05 s, up to the walk end, while the actor is visible (alpha above 0.05). Eases back-out and bounce-out get none. The sound is `sfx.step-<surface>`, with the take from `pickTake`. The event starts 0.03 s before the contact, less the take's impact, and never before 0. At most 40 per walking beat. Go's `sfxEventBound` adds 40 per enter, exit and walk beat of a v3 story with auto_sfx, and a test pins that number against `walk.js`. Code scenes emit no footsteps.
- **Shot lints:** `shot_monotony` and `establishing_missing` are v3 only. `pop` is not, and applies to every story (see the issue table).

### Deadlines

| Step | Limit | Notes |
```

In `documentation/manuals/de/34-storymaker.md`, replace:

```markdown
Auftragsprotokolle liegen in `data/storymaker/agent/`: `jobs.json`, `usage.json` und `events/<job id>.jsonl`; sie
enthalten Werkzeugnamen, Szenen-IDs, Token-Zahlen und Status, aber keine Werkzeugargumente und keinen Modelltext.

## Stimme und Sprechtext

Das Stimmen-Panel wählt Anbieter, Stimme und Sprache. **Diese Stimme verwenden** schreibt sie in die Geschichte;
```

with:

```markdown
Auftragsprotokolle liegen in `data/storymaker/agent/`: `jobs.json`, `usage.json` und `events/<job id>.jsonl`; sie
enthalten Werkzeugnamen, Szenen-IDs, Token-Zahlen und Status, aber keine Werkzeugargumente und keinen Modelltext.

### Filmgefühl (v3)

Neue Filme des KI-Autors nutzen die Gestaltungsstufe `v3`. Sie bringt Schnitte, Gehen mit festen Füßen und Schrittgeräusche. Filme in `v2` und Filme, die im Editor entstanden sind, spielen wie bisher. Eine Überarbeitung ändert die Stufe eines Projekts nie.

- **Schnitte.** Die Kamera kann zwischen Totale, Halbnah und Nah sofort auf derselben Bühne schneiden. In einer Szene mit zwei oder mehr Personen wird ein langer Redeabschnitt aus der Sicht der sprechenden Person gezeigt: Der Player schneidet zu Beginn des Abschnitts auf die Sprecherin oder den Sprecher und am Ende zurück auf die Totale. Kürzere Abschnitte behalten die langsame Kamerafahrt.
- **Gehen.** Ein Gang richtet sich nach der zurückgelegten Strecke, damit die Füße am Boden bleiben. Danach stehen die Beine 0,35 s lang still. Ein- und Austritte dauern je nach Strecke 0,6 bis 2,0 s.
- **Schritte.** Mit eingeschalteten automatischen Soundeffekten (`auto_sfx`) hört man Schritte bei Gängen auf Teppich, Holz, Beton und Gras von selbst. Szenen mit abstrakter Technik und die Tafel bleiben still.
- **Hinweise.** Die Prüfung und die Problemliste nennen drei zusätzliche Hinweis-Codes. Keiner davon blockiert einen Film:
  - `pop`: Das Bild springt innerhalb eines Bildes, ohne Schnitt. Lass die Änderung mindestens 0,3 s laufen oder verstecke sie hinter einem Schnitt.
  - `shot_monotony`: Alle Einstellungen des Films sind etwa gleich lang. Mische kurze und lange Einstellungen.
  - `establishing_missing`: Eine Szene mit Schnitt beginnt an einem neuen Ort ohne Totale. Zeige den neuen Ort zuerst ganz.
- **Logline und Absicht.** Die Gliederung kann eine Logline tragen, einen Satz mit höchstens 160 Zeichen, und für jede Szene eine Absicht mit höchstens 80 Zeichen. Beides ist optional. Die Wörter wide, medium oder close in einer Absicht lenken die Einstellung dieser Szene. Zu langer Text wird am Wortende gekürzt, und die Antwort sagt es.

## Stimme und Sprechtext

Das Stimmen-Panel wählt Anbieter, Stimme und Sprache. **Diese Stimme verwenden** schreibt sie in die Geschichte;
```

In `documentation/manuals/en/34-storymaker.md`, replace:

```markdown
- `bed_gap`: the music drops suddenly by 12 dB or more, so the change is heard as a cut. Choose a music file without abrupt endings.
- `mix_clipped`: the mixed sound was too loud at least once and was cut. A quieter music file usually helps.

## Continue in Video Studio

A finished export with stems offers **Open in Video Studio** when Video Studio is on, FFmpeg is
```

with:

```markdown
- `bed_gap`: the music drops suddenly by 12 dB or more, so the change is heard as a cut. Choose a music file without abrupt endings.
- `mix_clipped`: the mixed sound was too loud at least once and was cut. A quieter music file usually helps.

## Film feel (v3)

New films made by the AI author use composition level `v3`. It adds cuts, walks with planted feet and footsteps. Films made with `v2`, and films made in the editor, play as they did before. A revise never changes the level of a project.

- **Cuts.** The camera can cut at once between wide, medium and close shots, on the same stage. In a scene with two or more people, a long talking stretch is shown from the speaker: the player cuts to the speaker when the stretch starts and back to the wide shot when it ends. Shorter stretches keep the slow push-in.
- **Walks.** A walk is paced by the distance covered, so the feet stay on the ground. After a walk the legs settle for 0.35 seconds. Enters and exits take 0.6 to 2.0 seconds, depending on the distance.
- **Footsteps.** With automatic sound effects switched on (`auto_sfx`), walks on carpet, wood, concrete and grass play footsteps by themselves. Abstract-tech scenes and the board stay silent.
- **Advice.** The check and the issues list add three advice codes. None of them blocks a film:
  - `pop`: the picture jumps within one frame, without a cut. Let the change run over at least 0.3 seconds, or hide it behind a cut.
  - `shot_monotony`: all shots of the film have about the same length. Mix short and long shots.
  - `establishing_missing`: a scene with a cut opens a new place without a wide shot. Show the new place whole first.
- **Logline and intent.** The outline can carry a logline, one sentence of up to 160 characters, and an intent of up to 80 characters for each scene. Both are optional. The words wide, medium or close in an intent steer that scene's framing. Text that is too long is cut at a word, and the answer says so.

## Continue in Video Studio

A finished export with stems offers **Open in Video Studio** when Video Studio is on, FFmpeg is
```

In `documentation/storymaker.md`, replace:

```markdown
| `entry_monotony` | Three or more show beats, all with the same entry. |
| `transition_variety` | More than five transition kinds in one film. |

## Sound

The export mixes narration, music and sound effects in AuraGo itself and writes AAC 192k, about -16 LUFS at -1 dBTP at most. A film with only sound effects ends quieter, near -22 LUFS, because its peaks limit the gain. The music ducks under speech. An `sfx` beat plays a sound from the catalog (`sfx.whoosh`, `sfx.pop`, `sfx.click`, `sfx.ding`, `sfx.success`, `sfx.error`, `sfx.typing`) on its landing, and `style.auto_sfx` adds a pop to each show with entry `pop`.
```

with:

```markdown
| `entry_monotony` | Three or more show beats, all with the same entry. |
| `transition_variety` | More than five transition kinds in one film. |

## Film feel (v3)

`style.compose: "v3"` is v2 plus the film feel package. Agent projects are created as v3 (`storymaker_agent_handlers.go`). Stories saved as `"v2"` stay v2, and a revise never upgrades them. The validator accepts `""`, `"v2"` and `"v3"`.

Where the code lives:

- `ui/js/storymaker/shots.js`: cut framings (`shotFocus`), subject choice, the automatic cut plan.
- `ui/js/storymaker/walk.js`: stride, walk clock, leg and settle weights, footfalls.
- `ui/js/storymaker/checks.js`: the `pop` rule in the frame probe.
- `ui/js/storymaker/lint.js`: `shot_monotony` and `establishing_missing`.
- `ui/js/storymaker/camera.js` (`cutTimes`), `compile.js`: cuts per scene and `beatTimes`.
- `internal/storymaker/validate.go`: camera ops and the cut warning.
- `internal/storymaker/studio_story.go`: logline and intent limits and clipping.
- `internal/storymaker/model.go`: `CodePop`, `CodeShotMonotony`, `CodeEstablishingMissing`. `issues.go` lists all three in `IssueAdvisory`.
- `internal/storymaker/render/report.go`: `sfxEventBound`. `render/compilecheck.go`: `probeCodes` (includes `pop`).
- `assets/storymaker/lib/raster-catalog.mjs`: environment `surface` (`SURFACES`).
- `assets/storymaker/lib/model-characters.mjs`: character `walk` (`stride_px`, `contacts`).
- `assets/storymaker/lib/catalog.mjs`: the `sfx.step-*` entries. The takes are `assets/storymaker/sfx/step-<surface>_<1..4>.wav`.

Cuts:

- A cut is a `camera` beat with `op` `wide`, `medium` or `close`. It is a zero-length camera segment on the same stage: zoom 1.0, 1.35 or 1.9. It has no duration and no lead, and no scheduling target.
- Cue or `with: "prev"` places it; otherwise it sits at the cursor. The next beat starts at the cut.
- A cut less than 0.5 s after the narration start, or after the previous cut, is dropped with an `invalid_value` warning (`MIN_SHOT` in `shots.js`).
- `SM.camera.cutTimes` and `scene.cuts` expose the cuts to the frame probe and the layout run. In a scene with cuts, boxes are measured under the base window.
- The automatic cut plan runs in v3 only, on storyboard scenes without their own camera (`hasOwnCamera`: a framing of wide is the default and does not count), with a placed speaker, at least two placed actors, and no block or chart. The constants are `AUTO_FROM` 2.5 s, `AUTO_TAIL` 1.0 s, `AUTO_MIN` 3 s and `AUTO_PAD` 0.3 s. Go's `framing_monotony` reads the story, so it does not see automatic cuts. That gap is accepted.

Walks (v3):

- `walkCycles = |P(t) - P(t0)| / stride`, with `stride` from the character's `walk.stride_px`, else `cycle.walk.speed / 100 x 1920 x period` (307.2 px fallback).
- The leg weight rises over `START` 0.18 s and falls over `SETTLE` 0.35 s after the walk, while the actor stands. A new walk wins.
- The default ease of enter, exit and walk is the internal `ramp`. A story cannot name it. Enter and exit last `clamp(walk time, 0.6, 2.0) x f`.
- The model characters: hoodie 313 px, professor 294 px, punk 342 px (`stride_px`).

Footsteps:

- Needs `style.auto_sfx` true and an environment `surface`. Surfaces: `carpet` (office), `wood` (home-office, living-room, classroom, plain-stage), `concrete` (server-room, laboratory, workshop, medical-office, city-street), `grass` (park). `abstract-tech` and `board` are silent.
- A footfall falls where `walkCycles` crosses n + c for a contact c (`walk.contacts`, else 0 and 0.5), strictly after the walk start + `FOOT_AFTER` 0.05 s, up to the walk end, while the actor is visible. Eases back-out and bounce-out get none.
- The event starts `FOOT_LEAD` 0.03 s before the contact, less the take's impact. At most `MAX_FOOTFALLS` 40 per walking beat. `sfxEventBound` adds 40 per enter, exit and walk beat in a v3 story with auto_sfx, and a test pins that number against `walk.js`.
- Code scenes emit no sfx events, so they get no footsteps.

Checks:

- `pop` (`checks.js`): frame n is a pop when `d[n] >= 0.025` and `d[n] >= 3 x max(d[n-1], d[n+1])`. Exempt: each scene from its start to its settled frame + 1, frames around every cut and caption change, frame 0, and flash windows. One finding per scene, the largest spike.
- `shot_monotony` (film, at least 5 shots, every length within 20 % of the median) and `establishing_missing` (a storyboard scene with a cut whose first shot is not wide, in a new place) are player lints. Both are minor advice in v3 films only.

Outline data:

- `Project.Logline` and `Project.Intents` (scene id to intent) are written to `project.json` by the outline, next to the template. The story format does not change.
- Limits are 160 and 80 characters (`outlineLoglineRunes`, `outlineIntentRunes`). Longer text is clipped at a word, with a repair note.
- In catalog fill, a single camera word (wide, medium or close, whole word, any case) in an intent replaces that scene's `direction.framing`.

Credit: the ideas come from the MIT-licensed stickman-skill (`skills/stickman` in michxlai/stickman-skill): planning with a beat sheet, the wide establishing shot, one world per space, the walk clock and ramp, and the pop rule. No code was copied. The footstep sounds are Kenney "Impact Sounds" recordings (CC0), as shipped with that skill, converted to WAV in `assets/storymaker/sfx/`.

## Sound

The export mixes narration, music and sound effects in AuraGo itself and writes AAC 192k, about -16 LUFS at -1 dBTP at most. A film with only sound effects ends quieter, near -22 LUFS, because its peaks limit the gain. The music ducks under speech. An `sfx` beat plays a sound from the catalog (`sfx.whoosh`, `sfx.pop`, `sfx.click`, `sfx.ding`, `sfx.success`, `sfx.error`, `sfx.typing`) on its landing, and `style.auto_sfx` adds a pop to each show with entry `pop`.
```

In `internal/storymaker/AGENTS.md`, replace:

```markdown
  and the app's `storymaker.issue.<code>` locale keys in step.
- Do not edit the `catalog-mini` fixture or the story fixtures without updating the player's Node tests that read them.
- Regenerate the golden bundle only for an intended esbuild change: `STORYMAKER_UPDATE_GOLDEN=1 go test ./internal/storymaker -run TestBundleGolden`.

## Verification
```

with:

```markdown
  and the app's `storymaker.issue.<code>` locale keys in step.
- Do not edit the `catalog-mini` fixture or the story fixtures without updating the player's Node tests that read them.
- Regenerate the golden bundle only for an intended esbuild change: `STORYMAKER_UPDATE_GOLDEN=1 go test ./internal/storymaker -run TestBundleGolden`.
- `ui/js/storymaker/beats.js` is 579 lines, near the 600-line guard. Walk planning lives in `walk.js`; put new walk code there, not in `beats.js`.
- JS sources are CRLF in a Windows working tree (`beats.js` and `walk.js` are). The bundles are LF (`.gitattributes`). Check the line endings before you count lines or edit with byte tools.
- The catalog `version` hashes every file under `ui/img/storymaker/` except `catalog.json` (sorted paths; text LF-normalised, WAV raw). A changed sound, `glyphs.json` or thumbnail therefore changes the version.

## Verification
```

In `internal/storymaker/reference/animation.md`, replace:

```markdown
- An actor uses its cast member ID; a prop uses its prop.* catalog ID plus a short instance id. Beat who/target/hide/highlight refer to these stage instance IDs, not character asset IDs.
- Positions are environment spot names. Never place two actors or an actor and a shown prop/text on the exact same spot (`spot_overlap`): put the actor at `"left"` or `"desk"` and the revealed prop or label at `"right"`, `"center"` or `"board"`. For a custom safe-area position in a tool call, use a string such as "60,40" (x/y percentages 0..100; actor y is the feet). The server converts it into a point. Use scale conservatively and props layer back/front deliberately.
- Use `previous_scene`, `next_scene`, `suggested_props` and `used_entries` from the fill context packet to keep actor positions consistent across scenes in the same environment and to vary `show` entry styles.
- In a film the agent makes (`style.compose` is `v2`), the player keeps actors and shown props above the caption band, enlarges the first cue-bound prop of a scene to about a quarter of the frame height, and moves the camera in slowly onto the speaker. A scene with its own camera (a framing other than wide, a camera target or a camera beat) gets no push-in. Medium framing keeps the feet above the caption band; close framing, camera targets and camera moves are not adjusted, so the caption may cover the feet there. Give a show beat `scale` (0.5 to 2) when a prop should have another size: an explicit scale always wins.
- Check 16:9, 9:16 and 1:1 composition: keep faces and important props within the safe area, text short and labels apart from faces. The check measures where actors, props, texts and the caption stand in every storyboard scene and reports what covers what, what is too small and what lies outside the frame; fix what it reports. Code scenes are not measured.

## Actions
```

with:

```markdown
- An actor uses its cast member ID; a prop uses its prop.* catalog ID plus a short instance id. Beat who/target/hide/highlight refer to these stage instance IDs, not character asset IDs.
- Positions are environment spot names. Never place two actors or an actor and a shown prop/text on the exact same spot (`spot_overlap`): put the actor at `"left"` or `"desk"` and the revealed prop or label at `"right"`, `"center"` or `"board"`. For a custom safe-area position in a tool call, use a string such as "60,40" (x/y percentages 0..100; actor y is the feet). The server converts it into a point. Use scale conservatively and props layer back/front deliberately.
- Use `previous_scene`, `next_scene`, `suggested_props` and `used_entries` from the fill context packet to keep actor positions consistent across scenes in the same environment and to vary `show` entry styles.
- In a film the agent makes (`style.compose` is `v2` or `v3`), the player keeps actors and shown props above the caption band, enlarges the first cue-bound prop of a scene to about a quarter of the frame height, and moves the camera in slowly onto the speaker. A scene with its own camera (a framing other than wide, a camera target or a camera beat) gets no push-in. In v3, a long talking stretch in a scene with two or more actors may cut to the speaker instead of the push-in, and back to the wide shot after it. Medium framing keeps the feet above the caption band; close framing, camera targets and camera moves are not adjusted, so the caption may cover the feet there. Give a show beat `scale` (0.5 to 2) when a prop should have another size: an explicit scale always wins.
- Check 16:9, 9:16 and 1:1 composition: keep faces and important props within the safe area, text short and labels apart from faces. The check measures where actors, props, texts and the caption stand in every storyboard scene and reports what covers what, what is too small and what lies outside the frame; fix what it reports. Code scenes are not measured.

## Actions
```

In `internal/storymaker/reference/animation.md`, replace:

```markdown
| show | item or text, at, style, entry pop/fade/slide/none, optional id, optional scale 0.5 to 2 for an item |
| hide | target; remove an existing stage instance |
| highlight | target, style pulse/outline/arrow; draw attention briefly |
| camera | op zoom/pan/focus/shake; target for focus/pan, amount for zoom/shake or horizontal pan offset in percent |
| sfx | sound (sfx.* catalog ID); align a catalog sound with the visual event |
| wait | seconds; leave room to understand what changed |

Never substitute move for a person's walk. Combine a meaningful gesture with a matching expression; do not repeat the same wave or entry in every scene. Breathing, blinking, rig articulation, ground contact and storyboard lip-sync are automatic. Perspective follows supported poses/look controls; do not invent a view field. Separate environment layers provide parallax during camera movement automatically.

## Timing
```

with:

```markdown
| show | item or text, at, style, entry pop/fade/slide/none, optional id, optional scale 0.5 to 2 for an item |
| hide | target; remove an existing stage instance |
| highlight | target, style pulse/outline/arrow; draw attention briefly |
| camera | op zoom/pan/focus/shake; target for focus/pan, amount for zoom/shake or horizontal pan offset in percent; op wide/medium/close is an instant cut (see Cuts) |
| sfx | sound (sfx.* catalog ID); align a catalog sound with the visual event |
| wait | seconds; leave room to understand what changed |

Never substitute move for a person's walk. Combine a meaningful gesture with a matching expression; do not repeat the same wave or entry in every scene. Breathing, blinking, rig articulation and storyboard lip-sync are automatic. In a v3 film the legs follow the distance walked, so a standing foot stays on the ground at any walk speed, and the legs settle for 0.35 s after a walk. A walk needs no extra beats. In a v2 film the walk runs on time, and the feet may slide. In a v3 film with `auto_sfx` true, walks on carpet, wood, concrete and grass get footsteps by themselves; do not add sfx beats for them. Abstract-tech and board scenes stay silent, and code scenes get no footsteps. Perspective follows supported poses/look controls; do not invent a view field. Separate environment layers provide parallax during camera movement automatically.

## Cuts

A cut changes the framing at once, on the same stage. Use the camera ops `wide`, `medium` or `close`, with an optional `target` (an actor on stage, or `board`), for example `{"do":"camera","op":"close","target":"anna","cue_phrase":"Passwort"}`.

- A cut is instant. Do not give it a `duration` or an `amount`: the player ignores them and the check warns. Use `zoom` or `focus` for a camera move.
- Keep cuts at least 0.5 s apart, and at least 0.5 s after the narration starts. A shorter shot flickers, so the player drops that cut.
- Without a target, a cut shows the speaker on stage, else the first actor, else the middle of the stage. `wide` ignores the target.
- Start wide in a new place. A scene that opens a new environment, or is the first scene, starts with a wide shot before its first cut. Set `camera` to `{"framing":"wide"}` and keep the cut beats.
- Mix shot lengths: short shots of 1 to 2 s next to long ones of 4 to 6 s. Shots that all have the same length get advice.
- A camera cut is not the transition `cut` between scenes.

## Timing
```

In `prompts/tools_manuals/storymaker.md`, replace:

```markdown

Speech always uses bundled local Phonon, independently of chat TTS. Supported spoken languages are German, English, French, Spanish and Portuguese. The server automatically matches cast voices to language and catalog gender, including scene narration speakers and dialogue. The optional voice selects only a compatible Phonon narrator voice; do not suggest another provider. Unsupported speech languages or missing resources are reported explicitly.

## Operations

- `create` with `topic` (1-2000 characters) starts a job and returns `project_id`, `job_id`, `state` and `eta_hint_seconds`. Optional: `audience` (at most 120 characters), `length_seconds` (default 60; the server clamps it), `format` (`16:9`, `9:16` or `1:1`), `language` (default is the UI language) and `voice` (`{provider, voice}`).
  - `mode` (optional): `catalog` builds the film from the built-in catalog of people, props and environments (default). `free` lets the agent draw and animate everything itself in code scenes; there are no catalog people, the narrator speaks off-screen, and the result is `ready_unverified` at best. The mode is fixed when the project is created; `revise` keeps it.
- `status` with `project_id` returns `state`, `phase`, `scenes_done`, `scenes_total`, `open_checks`, `error_code`, `next_action`, `poll_after_seconds` and, after an export, `output_path`. After a revise it also returns `changed_scenes`, `unchanged_scenes` and `removed_scenes`: the scene ids the revise changed, kept or removed.
- `revise` with `project_id` and `instruction` (1-2000 characters) starts a job that changes the existing story.
- `render` with `project_id` queues the MP4 export and returns `render_job_id`. With `silent: true` it first removes the speech, for a system with no working voice, and says so in its answer.
```

with:

```markdown

Speech always uses bundled local Phonon, independently of chat TTS. Supported spoken languages are German, English, French, Spanish and Portuguese. The server automatically matches cast voices to language and catalog gender, including scene narration speakers and dialogue. The optional voice selects only a compatible Phonon narrator voice; do not suggest another provider. Unsupported speech languages or missing resources are reported explicitly.

Films made by this tool use composition level `v3` (film feel): the author cuts between shots with the camera ops `wide`, `medium` and `close`, walks keep their feet planted, and footsteps play when `auto_sfx` is on. Films made before stay as they were, and a revise never changes the level.

## Operations

- `create` with `topic` (1-2000 characters) starts a job and returns `project_id`, `job_id`, `state` and `eta_hint_seconds`. Optional: `audience` (at most 120 characters), `length_seconds` (default 60; the server clamps it), `format` (`16:9`, `9:16` or `1:1`), `language` (default is the UI language) and `voice` (`{provider, voice}`).
  - `mode` (optional): `catalog` builds the film from the built-in catalog of people, props and environments (default). `free` lets the agent draw and animate everything itself in code scenes; there are no catalog people, the narrator speaks off-screen, and the result is `ready_unverified` at best. The mode is fixed when the project is created; `revise` keeps it.
  - The outline the author writes can carry a `logline` (one sentence, at most 160 characters) and an `intent` per scene (at most 80 characters, for example `worried; close on Anna`). Both are optional and clipped, never refused. The words wide, medium or close in an intent steer that scene's framing.
- `status` with `project_id` returns `state`, `phase`, `scenes_done`, `scenes_total`, `open_checks`, `error_code`, `next_action`, `poll_after_seconds` and, after an export, `output_path`. After a revise it also returns `changed_scenes`, `unchanged_scenes` and `removed_scenes`: the scene ids the revise changed, kept or removed.
- `revise` with `project_id` and `instruction` (1-2000 characters) starts a job that changes the existing story.
- `render` with `project_id` queues the MP4 export and returns `render_job_id`. With `silent: true` it first removes the speech, for a system with no working voice, and says so in its answer.
```

- [ ] **Step 2: Run the test and see it pass**

Run: `go test ./internal/storymaker/ -count=1 (reference tests read animation.md)`
Expected: ok aurago/internal/storymaker

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/specs/2026-11-01-storymaker-contract.md documentation/manuals/de/34-storymaker.md documentation/manuals/en/34-storymaker.md documentation/storymaker.md internal/storymaker/AGENTS.md internal/storymaker/reference/animation.md prompts/tools_manuals/storymaker.md
git commit -m "storymaker: contract, model reference, manuals, developer doc and tool manual describe the film feel"
```

