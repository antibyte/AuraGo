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
