package ui

import (
	"strings"
	"testing"
)

// TestChatFrontend_CyberwarSituationRoomChrome pins the static contract of the flat Cyberwar
// situation room: the shared rail chrome, the instrument rail with real measurements only, the
// script order and the retirement of the former HUD and radar shader.
func TestChatFrontend_CyberwarSituationRoomChrome(t *testing.T) {
	t.Parallel()

	config := readDesktopAssetText(t, "js/chat/cyberwar-interface.js")
	for _, marker := range []string{
		`window.AuraGoRailInterface({`,
		`prefix: 'cyberwar',`,
		`textPrefix: 'chat.cyberwar_',`,
		`'theme-cyberwar':`,
		`class="cyberwar-mark-sweep"`,
	} {
		if !strings.Contains(config, marker) {
			t.Fatalf("js/chat/cyberwar-interface.js missing %q", marker)
		}
	}
	if strings.Contains(config, "MutationObserver") || strings.Contains(config, "chat-form") {
		t.Fatal("js/chat/cyberwar-interface.js must configure the shared factory, not copy its logic")
	}

	instruments := readDesktopAssetText(t, "js/chat/cyberwar-instruments.js")
	for _, marker := range []string{
		`'agent_action'`,
		`'token_update'`,
		`'system_metrics'`,
		`'aurago:cyberwar-threat'`,
		`aurago:themechange`,
		`window.AuraSSE.off(`,
		`clearInterval(`,
		`isCurrentSession(payload)`,
	} {
		if !strings.Contains(instruments, marker) {
			t.Fatalf("js/chat/cyberwar-instruments.js missing %q", marker)
		}
	}
	if strings.Contains(instruments, "fetch(") || strings.Contains(instruments, "Math.random") {
		t.Fatal("the Cyberwar instruments show only values delivered by the event stream")
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'cyberwar': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Cyberwar entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{
		"rail-interface.js", "cyberwar-interface.js", "cyberwar-instruments.js", "cyberwar-map.js", "cyberwar-scene.js",
	} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Cyberwar scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}

	css := readChatThemeSectionCSS(t, "chat-cyberwar.css")
	for _, marker := range []string{
		`--cyberwar-ink: #dff6f7;`,
		`--cyberwar-nav-col: 72px;`,
		`--cyberwar-rail-col: 232px;`,
		`[data-theme="cyberwar"] .cyberwar-status {`,
		`[data-theme="cyberwar"] .bubble::after {`,
		`[data-theme="cyberwar"] .bubble.user::after {`,
		`[data-theme="cyberwar"] #chat-box::after { display: none; }`,
		`[data-theme="cyberwar"] .scroll-to-bottom-btn { position: fixed;`,
		`#cyberwar-scene`,
		`var(--cyberwar-poster`,
		`@media (prefers-reduced-motion: reduce)`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("chat-cyberwar.css section missing %q", marker)
		}
	}
	for _, retired := range []string{
		"#cyberwar-hud", ".hud-panel", "#cyberwar-overlay", "cyberwarScanlineScan", "cyberwarHeaderScan",
		"cyberwar-city", "SECURE INTELLIGENCE TRANSCRIPT", "TRANSMITTING ENCRYPTED LINK",
	} {
		if strings.Contains(css, retired) {
			t.Fatalf("chat-cyberwar.css section still carries the retired look %q", retired)
		}
	}
	for _, path := range []string{"js/chat/cyberwar-hud.js", "js/chat/cyberwar-shader.js", "img/cyberwar-city.webp"} {
		if _, err := Content.ReadFile(path); err == nil {
			t.Fatalf("the retired asset %s must not be embedded", path)
		}
	}
}
