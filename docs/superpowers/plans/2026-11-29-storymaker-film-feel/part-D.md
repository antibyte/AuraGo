# Part D: Planning: logline and intent

> Generated from the drafted and tested commits 3b8b60db6..534856768. Apply the tasks in order. "replace ... with" blocks are exact: the old text occurs once in the file before the task.

### Task D1: outline accepts logline and scene intent, clipped at a word boundary

**Files:**
- Modify: `internal/agent/native_tools_storymaker.go`
- Modify: `internal/agent/native_tools_storymaker_test.go`
- Create: `internal/storymaker/studio_planning_test.go`
- Modify: `internal/storymaker/studio_story.go`

- [ ] **Step 1: Write the failing test**

In `internal/agent/native_tools_storymaker_test.go`, replace:

```go
		t.Errorf("outline scenes bounds = %v", storymakerSchemaAt(outline, "data", "scenes"))
	}

	for _, compact := range []bool{false, true} {
		fill := StorymakerPhaseToolSchemas(storymaker.PhaseFill, compact, names)
		story := storymakerToolParams(fill, storymaker.ToolStory)
```

with:

```go
		t.Errorf("outline scenes bounds = %v", storymakerSchemaAt(outline, "data", "scenes"))
	}

	if outline := storymakerToolParams(StorymakerPhaseToolSchemas(storymaker.PhaseOutline, true, names), storymaker.ToolStory); storymakerSchemaAt(outline, "data", "logline") == nil || storymakerSchemaAt(outline, "data", "scenes", "[]", "intent") == nil {
		t.Errorf("outline schema lacks logline or intent: %v", storymakerSchemaAt(outline, "data"))
	}

	for _, compact := range []bool{false, true} {
		fill := StorymakerPhaseToolSchemas(storymaker.PhaseFill, compact, names)
		story := storymakerToolParams(fill, storymaker.ToolStory)
```

Create `internal/storymaker/studio_planning_test.go`:

```go
package storymaker

import (
	"context"
	"strings"
	"testing"
)

// callOutlineWith sends an outline with a logline and per-scene intents (empty strings are left out).
func callOutlineWith(t *testing.T, s *Studio, logline string, intents ...string) (StudioResult, map[string]any) {
	t.Helper()
	scenes := make([]any, len(intents))
	for i, intent := range intents {
		row := map[string]any{"id": "s" + string(rune('1'+i)), "narration": "Eins zwei drei"}
		if intent != "" {
			row["intent"] = intent
		}
		scenes[i] = row
	}
	data := map[string]any{"template": "concept_explainer", "scenes": scenes}
	if logline != "" {
		data["logline"] = logline
	}
	res := s.Call(context.Background(), StudioCall{Tool: ToolStory, Operation: "outline", Args: map[string]any{"data": data}})
	return res, answerOf(t, res)
}

func TestOutlineClipsLoglineAndIntent(t *testing.T) {
	s, _, _ := fixtureStudio(t, nil)
	s.SetPhase(PhaseOutline, "")
	logline := strings.Repeat("word ", 40) // 200 characters
	intent := strings.Repeat("calm ", 30)  // 150 characters
	res, answer := callOutlineWith(t, s, logline, intent, "")
	if res.Status != "ok" {
		t.Fatalf("an over-long logline must never be refused: %s", res.JSON)
	}
	clipped, _ := answer["clipped"].([]any)
	if len(clipped) != 2 || answer["clipped_note"] == "" {
		t.Fatalf("clips are reported in the answer: %s", res.JSON)
	}
	first := clipped[0].(map[string]any)
	if first["field"] != "logline" || first["limit"] != float64(outlineLoglineRunes) {
		t.Errorf("first clip: %v", first)
	}
	if second := clipped[1].(map[string]any); second["field"] != "s1.intent" || second["limit"] != float64(outlineIntentRunes) {
		t.Errorf("second clip: %v", second)
	}
}

func TestOutlineWithoutLoglineAndIntentIsAccepted(t *testing.T) {
	s, _, _ := fixtureStudio(t, nil)
	s.SetPhase(PhaseOutline, "")
	if res, _ := callOutlineWith(t, s, "", "", ""); res.Status != "ok" {
		t.Fatalf("missing fields: %s", res.JSON)
	}
}

func TestClipAtWord(t *testing.T) {
	cases := []struct {
		in   string
		n    int
		want string
	}{
		{"short", 10, "short"},
		{"alpha beta gamma", 12, "alpha beta"},
		{"alphabetagamma", 5, "alpha"},
		{"  padded  ", 20, "padded"},
		{"日本語のテキスト", 4, "日本語の"},
	}
	for _, c := range cases {
		if got := clipAtWord(c.in, c.n); got != c.want {
			t.Errorf("clipAtWord(%q,%d) = %q, want %q", c.in, c.n, got, c.want)
		}
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)(OutlineClips|OutlineWithoutLogline|ClipAtWord)"; go test ./internal/agent -run "(?i)storymaker"`
Expected: internal/storymaker/studio_planning_test.go did not build (undefined outlineLoglineRunes, outlineIntentRunes, clipAtWord)

- [ ] **Step 3: Implement**

In `internal/agent/native_tools_storymaker.go`, replace:

```go
	scene := schema(map[string]interface{}{
		"id":        storymakerTyped("string"),
		"narration": storymakerTyped("string"),
	}, "id", "narration")
	return map[string]interface{}{
		"template":       storymakerEnum("product_explainer", "how_to", "concept_explainer", "dialogue_story", "data_story", "onboarding"),
		"target_seconds": storymakerTyped("integer"),
		"scenes":         map[string]interface{}{"type": "array", "minItems": 2, "maxItems": 24, "items": scene},
```

with:

```go
	scene := schema(map[string]interface{}{
		"id":        storymakerTyped("string"),
		"narration": storymakerTyped("string"),
		"intent":    prop("string", "feeling and camera (wide, medium or close), at most 80 characters"),
	}, "id", "narration")
	return map[string]interface{}{
		"logline":        prop("string", "the film in one sentence, at most 160 characters"),
		"template":       storymakerEnum("product_explainer", "how_to", "concept_explainer", "dialogue_story", "data_story", "onboarding"),
		"target_seconds": storymakerTyped("integer"),
		"scenes":         map[string]interface{}{"type": "array", "minItems": 2, "maxItems": 24, "items": scene},
```

In `internal/storymaker/studio_story.go`, replace:

```go
// the job binds and the model cannot stretch the film.
type outlineInput struct {
	Template string         `json:"template"`
	Scenes   []outlineScene `json:"scenes"`
}

type outlineScene struct {
	ID        string `json:"id"`
	Narration string `json:"narration"`
}

type outlineRow struct {
```

with:

```go
// the job binds and the model cannot stretch the film.
type outlineInput struct {
	Template string         `json:"template"`
	Logline  string         `json:"logline"`
	Scenes   []outlineScene `json:"scenes"`
}

type outlineScene struct {
	ID        string `json:"id"`
	Narration string `json:"narration"`
	Intent    string `json:"intent"`
}

// Limits of the planning text of an outline, in characters. Longer text is clipped, never refused.
const (
	outlineLoglineRunes = 160
	outlineIntentRunes  = 80
	outlineClipNote     = "Text over its limit was cut at a word. Keep the logline to one short sentence and each intent to a few words."
)

// outlineClip is one planning text that was cut: the field, its limit and the length it had.
type outlineClip struct {
	Field string `json:"field"`
	Limit int    `json:"limit"`
	Was   int    `json:"was"`
}

// clipAtWord trims the blanks of text and cuts it to at most n characters, at the last blank when it cuts inside a word.
// A text of a single word longer than n is cut at n.
func clipAtWord(text string, n int) string {
	text = strings.TrimSpace(text)
	runes := []rune(text)
	if len(runes) <= n {
		return text
	}
	if unicode.IsSpace(runes[n]) {
		return strings.TrimSpace(string(runes[:n]))
	}
	for i := n - 1; i > 0; i-- {
		if unicode.IsSpace(runes[i]) {
			return strings.TrimSpace(string(runes[:i]))
		}
	}
	return string(runes[:n])
}

// outlinePlanText cuts one optional planning text to its limit and notes the cut.
func outlinePlanText(text, field string, limit int, clips *[]outlineClip) string {
	text = strings.TrimSpace(text)
	if n := len([]rune(text)); n > limit {
		*clips = append(*clips, outlineClip{Field: field, Limit: limit, Was: n})
		return clipAtWord(text, limit)
	}
	return text
}

type outlineRow struct {
```

In `internal/storymaker/studio_story.go`, replace:

```go
		return studioRefused("invalid_data", fmt.Sprintf("The outline has %d scenes; it needs %d to %d.", n, outlineMinScenes, outlineMaxScenes),
			"Send data in this form: "+outlineExample)
	}
	scenes := make([]Scene, 0, len(in.Scenes))
	seen := map[string]bool{}
	for _, row := range in.Scenes {
```

with:

```go
		return studioRefused("invalid_data", fmt.Sprintf("The outline has %d scenes; it needs %d to %d.", n, outlineMinScenes, outlineMaxScenes),
			"Send data in this form: "+outlineExample)
	}
	var clips []outlineClip
	logline := outlinePlanText(in.Logline, "logline", outlineLoglineRunes, &clips)
	intents := map[string]string{}
	scenes := make([]Scene, 0, len(in.Scenes))
	seen := map[string]bool{}
	for _, row := range in.Scenes {
```

In `internal/storymaker/studio_story.go`, replace:

```go
			return studioRefused("invalid_data", fmt.Sprintf("The scene %q has no narration in letters or digits.", id), "Write the narration of every scene in real words, not dots or placeholders.")
		}
		seen[id] = true
		sc := Scene{ID: id, Narration: s.repairText(strings.TrimSpace(row.Narration))}
		if s.job.Mode == ModeFree {
			// A free film starts on the drawn board; ApplyDefaults passes it on to scenes that name no environment.
```

with:

```go
			return studioRefused("invalid_data", fmt.Sprintf("The scene %q has no narration in letters or digits.", id), "Write the narration of every scene in real words, not dots or placeholders.")
		}
		seen[id] = true
		if intent := outlinePlanText(row.Intent, id+".intent", outlineIntentRunes, &clips); intent != "" {
			intents[id] = intent
		}
		sc := Scene{ID: id, Narration: s.repairText(strings.TrimSpace(row.Narration))}
		if s.job.Mode == ModeFree {
			// A free film starts on the drawn board; ApplyDefaults passes it on to scenes that name no environment.
```

In `internal/storymaker/studio_story.go`, replace:

```go
	fixes := s.takeRepairs()
	s.countRepairs(fixes)
	noteRepairs(answer, fixes)
	answer["next_action"] = "The outline is saved. This phase is done: stop."
	return studioOK(answer)
}
```

with:

```go
	fixes := s.takeRepairs()
	s.countRepairs(fixes)
	noteRepairs(answer, fixes)
	if len(clips) > 0 {
		answer["clipped"] = clips
		answer["clipped_note"] = outlineClipNote
	}
	_, _ = logline, intents
	answer["next_action"] = "The outline is saved. This phase is done: stop."
	return studioOK(answer)
}
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)(OutlineClips|OutlineWithoutLogline|ClipAtWord)"; go test ./internal/agent -run "(?i)storymaker"`
Expected: all pass; over-long text is clipped (answer clipped + clipped_note), missing fields are accepted, outline tool schema has both fields

- [ ] **Step 5: Commit**

```bash
git add internal/agent/native_tools_storymaker.go internal/agent/native_tools_storymaker_test.go internal/storymaker/studio_planning_test.go internal/storymaker/studio_story.go
git commit -m "storymaker: outline accepts logline and scene intent, clipped at a word boundary"
```

### Task D2: project.json keeps the logline and the scene intents of the latest outline

**Files:**
- Modify: `internal/storymaker/project.go`
- Modify: `internal/storymaker/studio_planning_test.go`
- Modify: `internal/storymaker/studio_story.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_planning_test.go`, replace:

```go
package storymaker

import (
	"context"
	"strings"
	"testing"
```

with:

```go
package storymaker

import (
	"encoding/json"
	"context"
	"strings"
	"testing"
```

In `internal/storymaker/studio_planning_test.go`, replace:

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

func TestOutlineStoresLoglineAndIntents(t *testing.T) {
	s, ps, id := fixtureStudio(t, nil)
	s.SetPhase(PhaseOutline, "")
	if res, _ := callOutlineWith(t, s, "Anna learns that one password is not enough.", "worried; close on Anna", ""); res.Status != "ok" {
		t.Fatalf("outline: %s", res.JSON)
	}
	proj, err := ps.Get(context.Background(), id)
	if err != nil || proj.Logline != "Anna learns that one password is not enough." || len(proj.Intents) != 1 || proj.Intents["s1"] != "worried; close on Anna" {
		t.Fatalf("project record: %+v (%v)", proj, err)
	}
	// The latest accepted outline wins, also when it plans nothing.
	if res, _ := callOutlineWith(t, s, "", "", ""); res.Status != "ok" {
		t.Fatalf("second outline: %s", res.JSON)
	}
	if proj, err = ps.Get(context.Background(), id); err != nil || proj.Logline != "" || len(proj.Intents) != 0 || proj.Template != "concept_explainer" {
		t.Fatalf("project record after the second outline: %+v (%v)", proj, err)
	}
}

func TestProjectWithoutPlanFieldsStillLoads(t *testing.T) {
	var pr Project
	if err := json.Unmarshal([]byte(`{"id":"p1","title":"T","aspect":"16:9","fps":30,"template":"how_to"}`), &pr); err != nil {
		t.Fatal(err)
	}
	if pr.Logline != "" || pr.Intents != nil || pr.Template != "how_to" {
		t.Errorf("old record: %+v", pr)
	}
	b, err := json.Marshal(pr)
	if err != nil || strings.Contains(string(b), "logline") || strings.Contains(string(b), "intents") {
		t.Errorf("empty plan fields must stay out of project.json: %s (%v)", b, err)
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)(StoresLogline|WithoutPlanFields|outline)"`
Expected: internal/storymaker/studio_planning_test.go did not build (Project.Logline and Project.Intents undefined)

- [ ] **Step 3: Implement**

In `internal/storymaker/project.go`, replace:

```go

// Project is the project record in project.json and in the API.
type Project struct {
	ID            string    `json:"id"`
	Title         string    `json:"title"`
	Aspect        string    `json:"aspect"`
	FPS           int       `json:"fps"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
	TargetSeconds int       `json:"target_seconds,omitempty"`
	Audience      string    `json:"audience,omitempty"`
	Template      string    `json:"template,omitempty"`
	Mode          string    `json:"mode,omitempty"` // "free" or empty (catalog); set at creation only
}

// CodeSceneStatus is the bundle state of one code scene.
```

with:

```go

// Project is the project record in project.json and in the API.
type Project struct {
	ID            string            `json:"id"`
	Title         string            `json:"title"`
	Aspect        string            `json:"aspect"`
	FPS           int               `json:"fps"`
	CreatedAt     time.Time         `json:"created_at"`
	UpdatedAt     time.Time         `json:"updated_at"`
	TargetSeconds int               `json:"target_seconds,omitempty"`
	Audience      string            `json:"audience,omitempty"`
	Template      string            `json:"template,omitempty"`
	Logline       string            `json:"logline,omitempty"` // the film in one sentence, from the latest accepted outline
	Intents       map[string]string `json:"intents,omitempty"` // scene id to intent (feeling and camera), from the same outline
	Mode          string            `json:"mode,omitempty"`    // "free" or empty (catalog); set at creation only
}

// CodeSceneStatus is the bundle state of one code scene.
```

In `internal/storymaker/project.go`, replace:

```go
	}
}

// SetAgentMeta records the agent's length target, audience and template in project.json. These
// three live in the project record, not in story.json. It retries a write that lost a race.
func (p *ProjectStore) SetAgentMeta(ctx context.Context, id string, targetSeconds int, audience, template string) error {
```

with:

```go
	}
}

// SetAgentPlan records the logline and the scene intents of the latest accepted outline in project.json. It replaces both, so an
// outline that plans nothing clears them. It retries a write that lost a race.
func (p *ProjectStore) SetAgentPlan(ctx context.Context, id, logline string, intents map[string]string) error {
	if len(intents) == 0 {
		intents = nil
	}
	for attempt := 0; attempt < 3; attempt++ {
		pr, etag, err := p.readProject(ctx, id)
		if err != nil {
			return err
		}
		pr.Logline, pr.Intents = logline, intents
		b, err := encodeProject(pr)
		if err != nil {
			return err
		}
		_, err = p.st.WriteFile(ctx, p.file(id, "project.json"), b, etag)
		if !errors.Is(err, ErrConflict) {
			return err
		}
	}
	return ErrConflict
}

// SetAgentMeta records the agent's length target, audience and template in project.json. These
// three live in the project record, not in story.json. It retries a write that lost a race.
func (p *ProjectStore) SetAgentMeta(ctx context.Context, id string, targetSeconds int, audience, template string) error {
```

In `internal/storymaker/studio_story.go`, replace:

```go
	s.template = template
	// The story is the checkpoint and this is only a record, so like touch a failure is not reported.
	_ = s.deps.Projects.SetAgentMeta(ctx, s.job.ProjectID, target, s.job.Audience, template)

	warnings := studioNonErrors(found)
	if over {
```

with:

```go
	s.template = template
	// The story is the checkpoint and this is only a record, so like touch a failure is not reported.
	_ = s.deps.Projects.SetAgentMeta(ctx, s.job.ProjectID, target, s.job.Audience, template)
	_ = s.deps.Projects.SetAgentPlan(ctx, s.job.ProjectID, logline, intents)

	warnings := studioNonErrors(found)
	if over {
```

In `internal/storymaker/studio_story.go`, replace:

```go
		answer["clipped"] = clips
		answer["clipped_note"] = outlineClipNote
	}
	_, _ = logline, intents
	answer["next_action"] = "The outline is saved. This phase is done: stop."
	return studioOK(answer)
}
```

with:

```go
		answer["clipped"] = clips
		answer["clipped_note"] = outlineClipNote
	}
	answer["next_action"] = "The outline is saved. This phase is done: stop."
	return studioOK(answer)
}
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)(StoresLogline|WithoutPlanFields|outline)"`
Expected: outline writes both next to SetAgentMeta (new SetAgentPlan), the latest outline replaces them, old project.json without the fields loads, empty fields stay out of the file

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/project.go internal/storymaker/studio_planning_test.go internal/storymaker/studio_story.go
git commit -m "storymaker: project.json keeps the logline and the scene intents of the latest outline"
```

### Task D3: fill packets (catalog and free, compact too) carry the logline and the scene intent

**Files:**
- Modify: `internal/storymaker/studio_packet.go`
- Modify: `internal/storymaker/studio_planning_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_planning_test.go`, replace:

```go
		t.Errorf("empty plan fields must stay out of project.json: %s (%v)", b, err)
	}
}
```

with:

```go
		t.Errorf("empty plan fields must stay out of project.json: %s (%v)", b, err)
	}
}

func planPacketBytes(t *testing.T, s *Studio, compact bool) (int, map[string]any) {
	t.Helper()
	packet, err := s.Packet(context.Background(), compact)
	if err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(packet)
	if err != nil {
		t.Fatal(err)
	}
	return len(b), packet
}

func TestFillPacketsCarryLoglineAndIntentWithinBudget(t *testing.T) {
	ctx := context.Background()
	latinLogline, latinIntent := strings.Repeat("a", 160), strings.Repeat("b", 80)
	cjkLogline, cjkIntent := strings.Repeat("映", 160), strings.Repeat("画", 80)
	rigs := map[string]func(*testing.T) (*Studio, *ProjectStore, string){
		"catalog": func(t *testing.T) (*Studio, *ProjectStore, string) {
			s, ps, id := newStudioWriteRig(t, nil)
			saveFixture(t, ps, id, "agent-firewall-run")
			return s, ps, id
		},
		"free": newFreeStudioRig,
	}
	for name, rig := range rigs {
		for _, compact := range []bool{false, true} {
			s, ps, id := rig(t)
			s.SetPhase(PhaseFill, "s1")
			before, plain := planPacketBytes(t, s, compact)
			if _, has := plain["logline"]; has {
				t.Errorf("%s: a project without a plan must not get a logline key", name)
			}
			if scene, _ := plain["scene"].(map[string]any); scene["intent"] != nil {
				t.Errorf("%s: a project without a plan must not get an intent key", name)
			}
			for _, c := range []struct{ label, logline, intent string }{{"latin", latinLogline, latinIntent}, {"cjk", cjkLogline, cjkIntent}} {
				if err := ps.SetAgentPlan(ctx, id, c.logline, map[string]string{"s1": c.intent, "s2": "other scene"}); err != nil {
					t.Fatal(err)
				}
				after, packet := planPacketBytes(t, s, compact)
				scene, _ := packet["scene"].(map[string]any)
				if packet["logline"] != c.logline || scene["intent"] != c.intent {
					t.Fatalf("%s %s compact=%v: logline %v, intent %v", name, c.label, compact, packet["logline"] != nil, scene["intent"] != nil)
				}
				t.Logf("%s %s compact=%v: +%d bytes", name, c.label, compact, after-before)
				if grow := after - before; grow <= 0 || grow > 800 {
					t.Errorf("%s %s compact=%v: packet grew by %d bytes, the cap is 800", name, c.label, compact, grow)
				}
			}
		}
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)LoglineAndIntentWithin"`
Expected: TestFillPacketsCarryLoglineAndIntentWithinBudget: "catalog latin compact=false: logline false, intent false"

- [ ] **Step 3: Implement**

In `internal/storymaker/studio_packet.go`, replace:

```go
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	if index > 0 {
		packet["previous_environment"] = story.Scenes[index-1].Environment
		packet["previous_scene"] = packetPreviousScene(&story.Scenes[index-1])
```

with:

```go
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	packetPlan(packet, project, sc.ID)
	if index > 0 {
		packet["previous_environment"] = story.Scenes[index-1].Environment
		packet["previous_scene"] = packetPreviousScene(&story.Scenes[index-1])
```

In `internal/storymaker/studio_packet.go`, replace:

```go
	return nil
}

const packetFreeNoVoiceNote = "No voice is ready, so viewers may read instead of listen. Still write the narration, and draw one short text line in each scene."

// packetFreeFill adds the fields of one scene's fill loop in a free project: the narration and its neighbours. There is no
```

with:

```go
	return nil
}

// packetPlan adds the plan of the outline: the logline at the top level and the intent of this scene. Both are left out when the
// outline gave none, so a project without a plan gets the packet it always had.
func packetPlan(packet map[string]any, project Project, sceneID string) {
	if project.Logline != "" {
		packet["logline"] = project.Logline
	}
	if intent := project.Intents[sceneID]; intent != "" {
		packet["scene"].(map[string]any)["intent"] = intent
	}
}

const packetFreeNoVoiceNote = "No voice is ready, so viewers may read instead of listen. Still write the narration, and draw one short text line in each scene."

// packetFreeFill adds the fields of one scene's fill loop in a free project: the narration and its neighbours. There is no
```

In `internal/storymaker/studio_packet.go`, replace:

```go
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	if index > 0 {
		prev := &story.Scenes[index-1]
		packet["previous_scene"] = map[string]any{
```

with:

```go
		"words":       WordCount(StripMarkers(sc.Narration)),
		"word_budget": packetWordBudget(project.Template, job.TargetSeconds, len(story.Scenes)),
	}
	packetPlan(packet, project, sc.ID)
	if index > 0 {
		prev := &story.Scenes[index-1]
		packet["previous_scene"] = map[string]any{
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)LoglineAndIntentWithin"`
Expected: both packets carry logline and scene.intent; growth +265 bytes (Latin 160+80) and +745 bytes (CJK), cap 800; no keys without a plan; check and revise packets and the free API card are untouched

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/studio_packet.go internal/storymaker/studio_planning_test.go
git commit -m "storymaker: fill packets (catalog and free, compact too) carry the logline and the scene intent"
```

### Task D4: an intent with one camera word sets the framing of that scene in the catalog fill packet

**Files:**
- Modify: `internal/storymaker/studio_direction.go`
- Modify: `internal/storymaker/studio_packet.go`
- Modify: `internal/storymaker/studio_planning_test.go`

- [ ] **Step 1: Write the failing test**

In `internal/storymaker/studio_planning_test.go`, replace:

```go
				}
			}
		}
	}
}
```

with:

```go
				}
			}
		}
	}
}

func TestIntentFraming(t *testing.T) {
	cases := map[string]string{
		"worried; close on Anna":          "close",
		"CLOSE on the lock":               "close",
		"Wide shot, calm":                 "wide",
		"medium, then relief":             "medium",
		"close, close":                    "close",
		"wide then close":                 "",
		"calm and curious":                "",
		"disclosed enclosure widely":      "",
		"closer to the screen":            "",
		"":                                "",
		"geschlossen, close.":             "close",
		"weit und medium-nah":             "medium",
		"nah (close) \u00e4ngstlich wide": "",
	}
	for intent, want := range cases {
		if got := intentFraming(intent); got != want {
			t.Errorf("intentFraming(%q) = %q, want %q", intent, got, want)
		}
	}
}

func TestFillPacketFramingFollowsTheIntent(t *testing.T) {
	ctx := context.Background()
	s, ps, id := newStudioWriteRig(t, nil)
	saveFixture(t, ps, id, "agent-firewall-run")
	framingOf := func(scene string) (string, map[string]any) {
		s.SetPhase(PhaseFill, scene)
		packet, err := s.Packet(ctx, false)
		if err != nil {
			t.Fatal(err)
		}
		dir, _ := packet["direction"].(map[string]any)
		example, _ := packet["example"].(map[string]any)
		return dir["framing"].(string), example
	}
	plain, _ := framingOf("s1")
	if plain != "medium" {
		t.Fatalf("s1 is the hook, which the role plan frames as medium: %q", plain)
	}
	for _, c := range []struct{ intent, want string }{{"worried; close on Anna", "close"}, {"calm, wide", "wide"}, {"wide then close", plain}, {"just calm", plain}} {
		if err := ps.SetAgentPlan(ctx, id, "", map[string]string{"s1": c.intent}); err != nil {
			t.Fatal(err)
		}
		got, example := framingOf("s1")
		if got != c.want {
			t.Errorf("intent %q: framing %q, want %q", c.intent, got, c.want)
		}
		camera, _ := example["camera"].(map[string]any)
		switch {
		case c.want == "wide" && camera != nil, c.want != "wide" && camera["framing"] != c.want:
			t.Errorf("intent %q: the example camera is %v, want framing %q", c.intent, example["camera"], c.want)
		}
	}
	// The hint belongs to one scene and the role-based plan stays as it was.
	if err := ps.SetAgentPlan(ctx, id, "", map[string]string{"s1": "close"}); err != nil {
		t.Fatal(err)
	}
	if got, _ := framingOf("s2"); got == "" {
		t.Error("s2 must keep its role-based framing")
	}
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `go test ./internal/storymaker -run "(?i)(IntentFraming|FramingFollows)"`
Expected: internal/storymaker/studio_planning_test.go did not build (undefined intentFraming)

- [ ] **Step 3: Implement**

In `internal/storymaker/studio_direction.go`, replace:

```go
	return out
}

// DirectionPlan computes the direction of every scene of the story. It is a pure function of the title, the narrations, the
// cast, the template and the catalog, so every fill packet of one film sees the same plan. A film of at least 3 environments
// gets three: the best match goes to the middle act (solution and how), the second best to the first act (hook and
```

with:

```go
	return out
}

// intentFraming reads the camera word of a scene intent: wide, medium or close as a whole ASCII word in any case. It returns
// "" when the intent names none or names more than one of them. The same word twice counts once.
func intentFraming(intent string) string {
	found := ""
	for _, word := range strings.FieldsFunc(intent, func(r rune) bool { return (r < 'a' || r > 'z') && (r < 'A' || r > 'Z') }) {
		switch w := strings.ToLower(word); w {
		case "wide", "medium", "close":
			if found != "" && found != w {
				return ""
			}
			found = w
		}
	}
	return found
}

// DirectionPlan computes the direction of every scene of the story. It is a pure function of the title, the narrations, the
// cast, the template and the catalog, so every fill packet of one film sees the same plan. A film of at least 3 environments
// gets three: the best match goes to the middle act (solution and how), the second best to the first act (hook and
```

In `internal/storymaker/studio_packet.go`, replace:

```go
	packet["environments"] = packetEnvironments(deps.Catalog)
	packet["open_issues"] = packetIssues(story, deps, sc.ID, job.Mode)
	direction := DirectionPlan(story, project.Template, deps.Catalog)[index]
	dirPacket := direction.packet()
	if block := SuggestedBlock(sc.Narration, job.Language); block != "" {
		dirPacket["suggested_block"] = block
```

with:

```go
	packet["environments"] = packetEnvironments(deps.Catalog)
	packet["open_issues"] = packetIssues(story, deps, sc.ID, job.Mode)
	direction := DirectionPlan(story, project.Template, deps.Catalog)[index]
	if framing := intentFraming(project.Intents[sc.ID]); framing != "" {
		direction.Framing = framing // the outline's camera word beats the role; DirectionPlan and the craft lint keep the role plan
	}
	dirPacket := direction.packet()
	if block := SuggestedBlock(sc.Narration, job.Language); block != "" {
		dirPacket["suggested_block"] = block
```

- [ ] **Step 4: Run the test and see it pass**

Run: `go test ./internal/storymaker -run "(?i)(IntentFraming|FramingFollows)"`
Expected: exactly one of wide, medium, close (ASCII, any case, whole word) replaces direction.framing and the worked example follows it; two words or none keep the role-based plan; DirectionPlan and the craft lint are unchanged

- [ ] **Step 5: Commit**

```bash
git add internal/storymaker/studio_direction.go internal/storymaker/studio_packet.go internal/storymaker/studio_planning_test.go
git commit -m "storymaker: an intent with one camera word sets the framing of that scene in the catalog fill packet"
```

