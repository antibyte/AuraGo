package ui

import (
	"strings"
	"testing"
)

// TestChatFrontend_LollipopSlimGlassChrome pins the Lollipop chat theme: the rail chrome is
// the factory shared with Galaxy (no copy of the logic), the frame mirrors its strips, the
// scene layers lie below the chat, the local handwriting stays on the greeting and message
// headings only, and the retired pink candy look with its petals stays gone.
func TestChatFrontend_LollipopSlimGlassChrome(t *testing.T) {
	t.Parallel()

	config := readDesktopAssetText(t, "js/chat/lollipop-interface.js")
	for _, marker := range []string{
		`window.AuraGoRailInterface({`,
		`prefix: 'lollipop',`,
		`textPrefix: 'chat.lollipop_',`,
		`'theme-lollipop':`,
		`class="lollipop-mark-swirl"`,
	} {
		if !strings.Contains(config, marker) {
			t.Fatalf("js/chat/lollipop-interface.js missing %q", marker)
		}
	}
	if strings.Contains(config, "MutationObserver") || strings.Contains(config, "chat-form") {
		t.Fatal("js/chat/lollipop-interface.js must configure the shared factory, not copy its logic")
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'lollipop': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Lollipop entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{
		"rail-interface.js", "lollipop-interface.js", "three.min.js", "GLTFLoader.min.js", "DRACOLoader.min.js",
		"galaxy-post.js", "lollipop-world.js", "lollipop-folk.js", "lollipop-scene.js",
	} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Lollipop scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}

	css := readChatThemeSectionCSS(t, "chat-lollipop.css")
	for _, marker := range []string{
		`--lollipop-ink: #4a2338;`,
		`--lollipop-raspberry: #d6336c;`,
		`--lollipop-lane-inset: calc(var(--lollipop-gap) * 2 + var(--lollipop-rail-width));`,
		`[data-theme="lollipop"] .lollipop-nav { left: var(--lollipop-gap);`,
		`[data-theme="lollipop"] .lollipop-status { right: var(--lollipop-gap);`,
		`background: var(--lollipop-poster, none) center / cover no-repeat;`,
		`[data-theme="lollipop"] #lollipop-scene { position: fixed; inset: 0;`,
		`max-width: var(--lollipop-column); margin: 0 auto;`,
		`[data-theme="lollipop"] .lollipop-status { display: none; }`,
		`--lollipop-title-font: 'Schoolbell', 'Geist', system-ui, sans-serif;`,
		`[data-theme="lollipop"] .bubble :is(h1, h2, h3) { font-family: var(--lollipop-title-font);`,
		`@media (prefers-reduced-motion: reduce)`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("chat-lollipop.css section missing %q", marker)
		}
	}
	if count := strings.Count(css, "font-family: var(--lollipop-title-font)"); count != 2 {
		t.Fatalf("handwriting belongs to the greeting title and message headings only, found %d uses", count)
	}
	for _, retired := range []string{"lollipop-petal", "--lollipop-dot", "--lollipop-pill", "--lollipop-gloss", "Shadows Into Light"} {
		if strings.Contains(css, retired) {
			t.Fatalf("chat-lollipop.css section still carries the retired look %q", retired)
		}
	}
	if _, err := Content.ReadFile("js/chat/lollipop-petals.js"); err == nil {
		t.Fatal("the retired petal script must not be embedded")
	}
	if !strings.Contains(readDesktopAssetText(t, "fonts/fonts.css"), `url(/fonts/schoolbell-latin-400-normal.woff2) format('woff2')`) {
		t.Fatal("Schoolbell must stay a local font")
	}
	if _, err := Content.ReadFile("fonts/schoolbell-latin-400-normal.woff2"); err != nil {
		t.Fatalf("missing local Schoolbell font: %v", err)
	}
}
