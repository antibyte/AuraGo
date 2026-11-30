package storymaker

import (
	"encoding/json"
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

func TestOutlineWithNonTextPlanningFieldsIsNotRefused(t *testing.T) {
	s, _, _ := fixtureStudio(t, nil)
	s.SetPhase(PhaseOutline, "")
	data := map[string]any{"template": "concept_explainer", "logline": []any{"a", "b"}, "scenes": []any{
		map[string]any{"id": "s1", "narration": "Eins zwei drei", "intent": 5},
		map[string]any{"id": "s2", "narration": "Vier fuenf sechs", "intent": "ruhig"},
	}}
	res := s.Call(context.Background(), StudioCall{Tool: ToolStory, Operation: "outline", Args: map[string]any{"data": data}})
	if res.Status != "ok" {
		t.Fatalf("a planning field that is not text must never refuse the outline: %s", res.JSON)
	}
	clipped, _ := answerOf(t, res)["clipped"].([]any)
	if len(clipped) != 2 {
		t.Fatalf("both dropped fields are reported: %s", res.JSON)
	}
	for i, field := range []string{"logline", "s1.intent"} {
		row := clipped[i].(map[string]any)
		if row["field"] != field || !strings.Contains(row["note"].(string), "not text") {
			t.Errorf("entry %d: %v", i, row)
		}
	}
}
