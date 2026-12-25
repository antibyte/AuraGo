package ui

import (
	"encoding/json"
	"strings"
	"testing"
)

// TestChatFrontend_RetroCRTTerminalChrome pins the static contract of the Retro CRT tube
// terminal: the shared rail chrome, a control panel with real measurements and two picture
// controls, the script order and the retirement of the former flicker overlays.
func TestChatFrontend_RetroCRTTerminalChrome(t *testing.T) {
	t.Parallel()

	config := readDesktopAssetText(t, "js/chat/crt-interface.js")
	for _, marker := range []string{
		`window.AuraGoRailInterface({`,
		`prefix: 'crt',`,
		`textPrefix: 'chat.crt_',`,
		`'theme-retro-crt':`,
		`class="crt-mark-trace"`,
	} {
		if !strings.Contains(config, marker) {
			t.Fatalf("js/chat/crt-interface.js missing %q", marker)
		}
	}
	if strings.Contains(config, "MutationObserver") || strings.Contains(config, "chat-form") {
		t.Fatal("js/chat/crt-interface.js must configure the shared factory, not copy its logic")
	}

	panel := readDesktopAssetText(t, "js/chat/crt-panel.js")
	for _, marker := range []string{
		`window.AuraGoCrtPanel`,
		`'agent_action'`,
		`'token_update'`,
		`'system_metrics'`,
		`aurago.crt.phosphor`,
		`aurago.crt.effect`,
		`aurago:crt-picture`,
		`aurago:crt-degauss`,
		`aurago:crt-drive`,
		`aurago:themechange`,
		`window.AuraSSE.off(`,
		`isCurrentSession(payload)`,
	} {
		if !strings.Contains(panel, marker) {
			t.Fatalf("js/chat/crt-panel.js missing %q", marker)
		}
	}
	if strings.Contains(panel, "fetch(") || strings.Contains(panel, "Math.random") {
		t.Fatal("the Retro CRT instruments show only values delivered by the event stream")
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'retro-crt': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Retro CRT entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{
		"rail-interface.js", "crt-interface.js", "crt-panel.js", "crt-tube.js", "crt-scene.js",
	} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Retro CRT scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'retro-crt'") {
		t.Fatal("Retro CRT draws its own picture and takes no shared optics recipe")
	}

	css := readChatThemeSectionCSS(t, "chat-retro-crt.css")
	for _, marker := range []string{
		`--crt-left:`,
		`--crt-right:`,
		`--crt-top:`,
		`--crt-bottom:`,
		`--crt-lip:`,
		`--crt-radius:`,
		`[data-crt-phosphor="amber"]`,
		`[data-crt-phosphor="white"]`,
		`[data-theme="retro-crt"] .crt-status {`,
		`[data-theme="retro-crt"] .crt-picture-row {`,
		`#crt-scene`,
		`var(--crt-poster`,
		`@media (prefers-reduced-motion: reduce)`,
		`@media (forced-colors: active)`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("chat-retro-crt.css section missing %q", marker)
		}
	}

	// Every rule of the theme lives in its section; the old look left nothing behind.
	base := readDesktopAssetText(t, "css/chat.css")
	for _, retired := range []string{"crtBeamSweep", "crtMessageScanIn", "crtReticlePulse", "--crt-"} {
		if strings.Contains(base, retired) {
			t.Fatalf("css/chat.css still carries the retired Retro CRT look %q", retired)
		}
	}
	for _, path := range []string{"js/crt-shader.js", "js/crt-persistence-shader.js"} {
		if _, err := Content.ReadFile(path); err == nil {
			t.Fatalf("the retired asset %s must not be embedded", path)
		}
	}

	for _, language := range []string{
		"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh",
	} {
		var texts map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/chat/"+language+".json")), &texts); err != nil {
			t.Fatalf("lang/chat/%s.json: %v", language, err)
		}
		for _, key := range []string{
			"title", "placeholder", "load", "waiting", "lost", "phosphor", "picture", "green", "amber", "white",
			"calm", "normal", "strong", "degauss", "memory", "disk", "drive_ready", "running", "ok", "failed",
		} {
			if strings.TrimSpace(texts["chat.crt_"+key]) == "" {
				t.Fatalf("lang/chat/%s.json misses chat.crt_%s", language, key)
			}
		}
	}
}
