package storymaker

import "testing"

func TestPacketPlanWithoutASceneEntryDoesNotPanic(t *testing.T) {
	project := Project{Logline: "Ein Film", Intents: map[string]string{"s1": "ruhig"}}
	bare := map[string]any{}
	packetPlan(bare, project, "s1")
	if bare["logline"] != "Ein Film" || bare["scene"] != nil {
		t.Errorf("logline only: %v", bare)
	}
	full := map[string]any{"scene": map[string]any{"id": "s1"}}
	packetPlan(full, project, "s1")
	if full["scene"].(map[string]any)["intent"] != "ruhig" {
		t.Errorf("intent on the scene: %v", full)
	}
}
