package prompts

import (
	"strings"
	"testing"
)

func TestTubeWatchListedInEnabledToolsOverview(t *testing.T) {
	if got := buildEnabledToolsOverview(&ContextFlags{TubeWatchEnabled: true}); !strings.Contains(got, "tubewatch (YouTube channels followed in TubeWatch)") {
		t.Errorf("overview lacks tubewatch: %q", got)
	}
	if got := buildEnabledToolsOverview(&ContextFlags{}); strings.Contains(got, "tubewatch") {
		t.Errorf("overview lists tubewatch while off: %q", got)
	}
}
