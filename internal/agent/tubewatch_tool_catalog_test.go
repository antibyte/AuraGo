package agent

import (
	"slices"
	"testing"

	"aurago/internal/config"
)

func TestTubeWatchToolCatalogEntries(t *testing.T) {
	if slices.Contains(builtinToolNames(ToolFeatureFlags{}), "tubewatch") {
		t.Error("the flag off must not produce a schema")
	}
	if !slices.Contains(builtinToolNames(ToolFeatureFlags{TubeWatchEnabled: true}), "tubewatch") {
		t.Fatal("the flag on must produce a schema")
	}
	if got := ToolCategoryForName("tubewatch"); got != "media" {
		t.Errorf("category = %q, want media", got)
	}
	if got := classifyToolFamily("tubewatch"); got != "media" {
		t.Errorf("family = %q, want media", got)
	}
	if !a2aDesktopWrite(ToolCall{Action: "tubewatch", Operation: "add_channel"}) ||
		a2aDesktopWrite(ToolCall{Action: "tubewatch", Operation: "list_new"}) || a2aDesktopWrite(ToolCall{Action: "tubewatch", Operation: "list_channels"}) {
		t.Error("an A2A peer may only list")
	}
	if !DescribeAction(ToolCall{Action: "tubewatch", Operation: "remove_channel"}, nil).HighRisk {
		t.Error("remove_channel must be high-risk")
	}
	unattended := &DispatchContext{Cfg: &config.Config{}, MessageSource: "background"}
	if DescribeAction(ToolCall{Action: "tubewatch", Operation: "summarize_video"}, nil).HighRisk ||
		!DescribeAction(ToolCall{Action: "tubewatch", Operation: "summarize_video"}, unattended).HighRisk {
		t.Error("summarize_video spends model tokens: high-risk only in unattended runs")
	}
	catalog := BuildToolCatalog(BuildNativeToolSchemas("", nil, allBuiltinToolFeatureFlags(), nil), nil, "")
	for _, query := range []string{"tubewatch", "follow YouTube channel", "YouTube-Kanal folgen"} {
		hits := catalog.Search(query)
		found := false
		for i := 0; i < len(hits) && i < 5; i++ {
			found = found || hits[i].Name == "tubewatch"
		}
		if !found {
			t.Errorf("%q does not find tubewatch in the top five", query)
		}
	}
}
