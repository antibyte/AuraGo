package agent

import (
	"slices"
	"testing"

	"aurago/internal/config"
	"aurago/internal/prompts"
)

func TestTubeWatchToolGate(t *testing.T) {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled = true
	cfg.VirtualDesktop.AllowAgentControl = true
	cfg.Tools.VirtualDesktop.Enabled = true
	shown := func() bool {
		return buildToolFeatureFlags(RunConfig{Config: cfg}, buildToolingPolicy(cfg, "")).TubeWatchEnabled
	}
	SetTubeWatchService(nil)
	t.Cleanup(func() { SetTubeWatchService(nil) })
	if shown() {
		t.Fatal("no service: the tool must stay hidden")
	}
	fake := newFakeTubeWatch()
	SetTubeWatchService(fake)
	if !shown() {
		t.Fatal("published service and all switches on: the tool must show")
	}
	for name, flag := range map[string]*bool{
		"virtual_desktop.enabled":             &cfg.VirtualDesktop.Enabled,
		"virtual_desktop.allow_agent_control": &cfg.VirtualDesktop.AllowAgentControl,
		"tools.virtual_desktop.enabled":       &cfg.Tools.VirtualDesktop.Enabled,
	} {
		*flag = false
		if shown() {
			t.Errorf("%s off: the tool must stay hidden", name)
		}
		*flag = true
	}
	WithdrawTubeWatchService(newFakeTubeWatch())
	if !TubeWatchToolAvailable() {
		t.Fatal("withdrawing another service must keep the published one")
	}
	WithdrawTubeWatchService(fake)
	if TubeWatchToolAvailable() || shown() {
		t.Fatal("a withdrawn service must hide the tool")
	}
	if (ToolFeatureFlags{}).Key() == (ToolFeatureFlags{TubeWatchEnabled: true}).Key() {
		t.Error("the schema cache key ignores TubeWatchEnabled")
	}
	if !containsName(collectEnabledTools(&prompts.ContextFlags{TubeWatchEnabled: true}), "tubewatch") {
		t.Error("the prompt cache key ignores tubewatch")
	}
	if !slices.Contains(prompts.NonDisplacingTools, "tubewatch") {
		t.Error("tubewatch must be non-displacing")
	}
}

func TestTubeWatchIntentIsAdditive(t *testing.T) {
	for _, q := range []string{
		"Welche neuen Videos gibt es auf meinen YouTube-Kan\u00e4len?", "folge dem YouTube Kanal @example",
		"add this YouTube channel to TubeWatch", "fasse das neueste Video aus TubeWatch zusammen",
		"show my youtube subscriptions", "Ich habe meine YouTube-Abos exportiert",
	} {
		if got := adaptiveAdditiveToolsForQuery(q); !containsString(got, "tubewatch") {
			t.Errorf("%q: additive = %v", q, got)
		}
	}
	for _, q := range []string{
		"play this youtube video for me", "lade dieses YouTube Video herunter",
		"Schick eine Nachricht in den Discord Kanal", "YouTube kann das Video nicht laden", "Wie wird das Wetter morgen?",
	} {
		if got := adaptiveAdditiveToolsForQuery(q); containsString(got, "tubewatch") {
			t.Errorf("%q: unexpected tubewatch", q)
		}
	}
}
