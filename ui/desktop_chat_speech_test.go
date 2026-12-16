package ui

import (
	"strings"
	"testing"
)

func TestDesktopChatProvidesSpeechToTextInput(t *testing.T) {
	t.Parallel()

	html := readDesktopAssetText(t, "desktop.html")
	for _, forbidden := range []string{
		`href="/css/stt-overlay.css`,
		`src="/js/chat/modules/speech-to-text.js`,
		`src="/js/chat/modules/voice-recorder.js`,
		`src="/js/chat/ui-icons.js`,
	} {
		if strings.Contains(html, forbidden) {
			t.Fatalf("desktop.html should not load speech asset %q up front", forbidden)
		}
	}

	// Dictation is the shared module now: the chat page's overlay recorder is not loaded on the desktop.
	moduleLoader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	for _, forbidden := range []string{
		`/css/stt-overlay.css`,
		`/js/chat/modules/speech-to-text.js`,
		`/js/chat/modules/voice-recorder.js`,
	} {
		if strings.Contains(moduleLoader, forbidden) {
			t.Fatalf("desktop lazy asset registry still loads the overlay recorder asset %q", forbidden)
		}
	}
	if !strings.Contains(moduleLoader, `/js/chat/ui-icons.js`) {
		t.Fatal("desktop chat still needs ui-icons.js for chat-core icons")
	}

	chat := readDesktopAssetText(t, "js/desktop/apps/agent-chat.js")
	for _, marker := range []string{
		`window.AuraDictation.buttonMarkup({ target: '.vd-chat-input', scope: '.vd-chat-form', className: 'vd-chat-voice' })`,
	} {
		if !strings.Contains(chat, marker) {
			t.Fatalf("desktop chat missing dictation marker %q", marker)
		}
	}
	for _, forbidden := range []string{"initDesktopChatVoice", "window.SpeechToText", "window.VoiceRecorder"} {
		if strings.Contains(chat, forbidden) {
			t.Fatalf("desktop chat still carries its own recorder code %q", forbidden)
		}
	}

	runtime := rawDesktopAssetText(t, "js/desktop/core/dictation-runtime.js")
	for _, marker := range []string{"window.AuraDictation", "/api/voice/input", "/api/upload-voice", "'dictation'"} {
		if !strings.Contains(runtime, marker) {
			t.Fatalf("dictation runtime missing marker %q", marker)
		}
	}

	css := readAllDesktopAppCSS(t)
	if !strings.Contains(css, ".vd-chat-voice") {
		t.Fatal("desktop chat CSS missing .vd-chat-voice")
	}
	if !strings.Contains(readDesktopAssetText(t, "css/desktop-widgets.css"), ".vd-dictate-pill") {
		t.Fatal("shell CSS missing the dictation button and pill")
	}
}
