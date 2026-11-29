package prompts

import "testing"

func TestDisabledTubeWatchManualTakesNoGuideSlot(t *testing.T) {
	assertDisabledManualTakesNoGuideSlot(t, "tubewatch", "tubewatch takeout not_listed summarize_video list_channels", "TubeWatch", &ContextFlags{TubeWatchEnabled: true})
}
