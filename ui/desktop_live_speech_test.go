package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopLiveSpeechLoadsSpeechLabProvider(t *testing.T) {
	t.Parallel()

	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	if !strings.Contains(loader, "'live-speech': ['chat']") {
		t.Fatal("Live Speech must load the shared panel translations without opening the chat first")
	}
	if !strings.Contains(loader, "/js/realtime-speech/provider-speech-lab.js") {
		t.Fatal("live-speech module must load the Speech Lab realtime adapter")
	}
	avatarIndex := strings.Index(loader, "/js/realtime-speech/avatar.js")
	panelIndex := strings.Index(loader, "/js/realtime-speech/panel.js")
	if avatarIndex < 0 || panelIndex < avatarIndex {
		t.Fatal("desktop must load the shared persona controller before its panel")
	}
	fxIndex := strings.Index(loader, "/js/desktop/apps/live-speech-fx.js")
	appIndex := strings.Index(loader, "/js/desktop/apps/live-speech.js")
	if fxIndex < 0 || appIndex < 0 || fxIndex > appIndex {
		t.Fatal("live-speech module must load live-speech-fx.js before live-speech.js")
	}
	app := readDesktopAssetText(t, "js/desktop/apps/live-speech.js")
	for _, marker := range []string{
		"data-live-speech-lab",
		"data-live-speech-lab-activate",
		"/api/desktop/integrations/speech-lab/status",
		"/api/desktop/integrations/speech-lab/deployment/start",
		"/api/desktop/integrations/realtime-speech/speech-lab/activate",
		"window.AuraRealtimeSpeech.initialize(true)",
		"desktop.live_speech_lab_ready",
		"window.LiveSpeechFX.create",
		"vd-live-speech-fx",
		"data-live-speech-fx-toggle",
		"is-fx-on",
		"compact: true",
		"speechLabReadiness",
		"setReadiness(configurationUnavailable ? 'unavailable' : 'ready')",
	} {
		if !strings.Contains(app, marker) {
			t.Fatalf("live-speech app missing marker %q", marker)
		}
	}
	fx := readDesktopAssetText(t, "js/desktop/apps/live-speech-fx.js")
	for _, marker := range []string{
		"window.LiveSpeechFX",
		"prefers-reduced-motion",
		"getOutputLevel",
		"getInputSpectrum",
		"getInputWaveform",
		"drawBottomBars",
		"drawWaveRibbon",
		"runtime.addEventListener('level'",
		"removeEventListener",
		"cancelAnimationFrame",
	} {
		if !strings.Contains(fx, marker) {
			t.Fatalf("live-speech fx module missing marker %q", marker)
		}
	}
	gate := readDesktopAssetText(t, "js/realtime-speech/audio-engine.js")
	for _, marker := range []string{
		"createAnalyser",
		"appendWaveform",
		"getInputSpectrum",
		"getInputWaveform",
	} {
		if !strings.Contains(gate, marker) {
			t.Fatalf("realtime audio gate missing microphone tap marker %q", marker)
		}
	}
	glass := readDesktopAssetText(t, "css/desktop-app-live-speech.css")
	for _, marker := range []string{
		".vd-live-speech-app.is-fx-on .realtime-speech-panel",
		"backdrop-filter",
	} {
		if !strings.Contains(glass, marker) {
			t.Fatalf("live-speech stylesheet missing glass marker %q", marker)
		}
	}
	adapter := readDesktopAssetText(t, "js/realtime-speech/provider-speech-lab.js")
	for _, marker := range []string{
		"AuraRealtimeProviders.speech_lab",
		"/api/realtime-speech/transcribe",
		"/api/realtime-speech/synthesize",
		"Common.apiFetch",
		"aurago_execute",
	} {
		if !strings.Contains(adapter, marker) {
			t.Fatalf("Speech Lab adapter missing marker %q", marker)
		}
	}
	core := readDesktopAssetText(t, "js/realtime-speech/core.js")
	if !strings.Contains(core, `profile.provider === 'speech_lab'`) {
		t.Fatal("realtime core must treat Speech Lab as a keyless profile")
	}
	panel := readDesktopAssetText(t, "js/realtime-speech/panel.js")
	for _, marker := range []string{"speechLabReadiness(profile, options)", "readiness && !readiness.ready"} {
		if !strings.Contains(panel, marker) {
			t.Fatalf("realtime panel missing Speech Lab readiness guard %q", marker)
		}
	}
	for _, marker := range []string{
		"getInputSpectrum(target)",
		"getInputWaveform(target)",
	} {
		if !strings.Contains(core, marker) {
			t.Fatalf("realtime core missing microphone tap delegate %q", marker)
		}
	}
}

func TestDesktopLiveSpeechLabTranslationsExist(t *testing.T) {
	t.Parallel()

	keys := []string{
		"desktop.live_speech_lab_activate",
		"desktop.live_speech_lab_disabled",
		"desktop.live_speech_lab_not_ready",
		"desktop.live_speech_lab_open_config",
		"desktop.live_speech_lab_ready",
		"desktop.live_speech_profile_checking",
		"desktop.live_speech_profile_ready",
		"desktop.live_speech_profile_status_unavailable",
		"desktop.live_speech_lab_start",
		"desktop.live_speech_lab_starting",
		"desktop.live_speech_fx_toggle",
		"chat.realtime_audio_this_device",
		"chat.realtime_profile",
		"chat.realtime_mute",
		"chat.realtime_cancel_task",
		"chat.realtime_start",
		"chat.realtime_privacy_idle",
		"config.realtime_speech.keyless",
		"config.realtime_speech.speech_lab_help",
	}
	for _, locale := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		desktop := readLiveSpeechJSON(t, filepath.Join("lang", "desktop", locale+".json"))
		config := readLiveSpeechJSON(t, filepath.Join("lang", "config", locale+".json"))
		chat := readLiveSpeechJSON(t, filepath.Join("lang", "chat", locale+".json"))
		for _, key := range keys {
			source := desktop
			if strings.HasPrefix(key, "chat.") {
				source = chat
			}
			if strings.HasPrefix(key, "config.") {
				source = config
			}
			if strings.TrimSpace(source[key]) == "" {
				t.Fatalf("%s missing %s", locale, key)
			}
		}
	}
}

func readLiveSpeechJSON(t *testing.T, path string) map[string]string {
	t.Helper()
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var values map[string]string
	if err := json.Unmarshal(raw, &values); err != nil {
		t.Fatalf("parse %s: %v", path, err)
	}
	return values
}
