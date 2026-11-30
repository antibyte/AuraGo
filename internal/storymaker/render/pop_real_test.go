package render

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/storymaker"
)

// TestCompileCheckRealRunsPopOnlyAtTheStamp is the calibration of the pop rule (film feel part C) on the two real agent
// stories at composition v2 and v3. The real runs contain exactly one true positive: the "ABGEWIESEN" stamp with entry none in
// agent-firewall-run scene s5 (about 3.0 s into the scene), which really jumps by one frame. No false positive was found in
// full-film probes (50 s deadline) of firewall and varied at v2 and v3. The default 20 s probe deadline may stop before s5 on a
// slower machine; the run then carries flash_unverified and the stamp may be missing, which is accepted.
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
		stamp, unverified := false, false
		for _, is := range got.Issues {
			if is.Code == storymaker.CodeFlashUnverified {
				unverified = true
			}
			if is.Code != storymaker.CodePop {
				continue
			}
			if tc.story != "agent-firewall-run" || is.SceneID != "s5" || (is.AtSeconds != nil && (*is.AtSeconds < 2.9 || *is.AtSeconds > 3.1)) {
				t.Errorf("%s %s: pop in %s: %s", tc.story, tc.compose, is.SceneID, is.Message)
				continue
			}
			stamp = true
		}
		if tc.story == "agent-firewall-run" && !stamp && !unverified {
			t.Errorf("%s %s: the probe covered s5 and missed the known stamp", tc.story, tc.compose)
		}
		t.Logf("%s %s: s5 pop seen=%v flash_unverified=%v", tc.story, tc.compose, stamp, unverified)
	}
}
