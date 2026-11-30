package render

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/storymaker"
)

// TestCompileCheckRealRunsHaveNoPop is the calibration of the pop rule (film feel part C): the two real agent stories, at
// composition v2 and v3, move smoothly, so the frame probe must report no pop on them. At the time of writing the largest
// non-exempt frame difference of a scene was 0.019 (varied) and the largest spike ratio 2.3 at a difference of 0.005, far from
// the thresholds of 0.025 and 3 times both neighbours.
func TestCompileCheckRealRunsHaveNoPop(t *testing.T) {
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
