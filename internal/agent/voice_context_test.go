package agent

import (
	"context"
	"testing"

	"aurago/internal/config"
)

func TestWebChatUsesTheRequestSpeakerMode(t *testing.T) {
	before := GetVoiceMode()
	t.Cleanup(func() { SetVoiceMode(before) })
	for _, on := range []bool{false, true} {
		SetVoiceMode(!on)
		run := RunConfig{Config: &config.Config{}, MessageSource: "web_chat", VoiceOutputActive: on}
		flags := buildBasePromptContextFlags(run, ToolingPolicy{}, promptContextOptions{})
		if flags.IsVoiceMode != on {
			t.Fatalf("web speaker=%v inherited the global voice mode", on)
		}
		run.IsMission = true
		if buildBasePromptContextFlags(run, ToolingPolicy{}, promptContextOptions{}).IsVoiceMode {
			t.Fatal("mission must not inherit automatic voice output")
		}
	}
}

func TestVoiceOutputSuppressionIsRequestLocal(t *testing.T) {
	plain := context.Background()
	suppressed := WithVoiceOutputSuppressed(plain)
	if VoiceOutputSuppressed(plain) {
		t.Fatal("plain context was modified")
	}
	if !VoiceOutputSuppressed(suppressed) {
		t.Fatal("suppression marker was not preserved")
	}
	if !VoiceOutputSuppressed(WithVoiceOutputSuppressed(suppressed)) {
		t.Fatal("nested suppression marker was lost")
	}
}
