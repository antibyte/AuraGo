package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"strings"
	"testing"

	_ "golang.org/x/image/webp"
)

// TestChatFrontend_SandstormVoyageChrome pins the static contract of the sand ship: the shared
// rail chrome, the script order, the chat reactions and the retirement of the former particle scene.
func TestChatFrontend_SandstormVoyageChrome(t *testing.T) {
	t.Parallel()

	for path, markers := range map[string][]string{
		"js/chat/sandstorm-interface.js": {`window.AuraGoRailInterface({`, `prefix: 'sand',`, `textPrefix: 'chat.sand_',`},
		"js/chat/sandstorm-world.js":     {`window.AuraSandWorld`, `#version 300 es`},
		"js/chat/sandstorm-scene.js": {
			`window.AuraGoSandstorm`, `aurago:chat-activity`, `'agent_action'`, `window.AuraSSE.off(`, `isCurrentSession(payload)`,
			`prefers-reduced-motion: reduce`, `webglcontextlost`, `visibilitychange`, `poster.webp`,
		},
		// The tools menu stays with the composer; the inline desktop toolbar would leave its button dead.
		"js/chat/main/i18n-ui-chrome.js": {`'8bit', 'sandstorm']`},
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s missing %q", path, marker)
			}
		}
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'sandstorm': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Sandstorm entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{"rail-interface.js", "sandstorm-interface.js", "sandstorm-world.js", "sandstorm-scene.js"} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Sandstorm scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'sandstorm'") {
		t.Fatal("Sandstorm paints its own scene and takes no shared optics recipe")
	}
	for _, retired := range []string{"js/chat/sandstorm-particles.js", "js/chat/sandstorm-life.js"} {
		if _, err := Content.ReadFile(retired); err == nil {
			t.Errorf("the retired %s must not be embedded", retired)
		}
	}

	css := readChatThemeSectionCSS(t, "chat-sandstorm.css")
	for _, marker := range []string{
		`#sandstorm-scene`, `--sand-poster`, `.sand-nav`, `.sand-status`,
		`@media (prefers-reduced-motion: reduce)`, `@media (forced-colors: active)`,
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("chat-sandstorm.css section missing %q", marker)
		}
	}

	for _, language := range []string{
		"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh",
	} {
		var texts map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/chat/"+language+".json")), &texts); err != nil {
			t.Fatalf("lang/chat/%s.json: %v", language, err)
		}
		for _, key := range []string{"eyebrow", "title", "subtitle", "placeholder", "ideas", "write", "analyze", "other"} {
			if strings.TrimSpace(texts["chat.sand_"+key]) == "" {
				t.Errorf("lang/chat/%s.json misses chat.sand_%s", language, key)
			}
		}
	}
}

// TestSandstormPictures checks what sandstorm-world.js relies on: every picture it loads, sprites
// that lie inside the atlas and a size that keeps the first view quick.
func TestSandstormPictures(t *testing.T) {
	t.Parallel()

	const path = "img/sandstorm/"
	var world struct {
		Atlas   [2]int            `json:"atlas"`
		Sprites map[string][4]int `json:"sprites"`
		Ship    struct {
			Size [2]int `json:"size"`
		} `json:"ship"`
		Layers map[string]json.RawMessage `json:"layers"`
	}
	data, err := Content.ReadFile(path + "world.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &world); err != nil {
		t.Fatal(err)
	}
	total, size := 0, map[string]image.Point{}
	for _, name := range []string{"dune-far", "dune-mid", "dune-near", "dune-track", "dune-front", "sky", "storm", "ship", "atlas", "poster"} {
		data, err := Content.ReadFile(path + name + ".webp")
		if err != nil {
			t.Fatal(err)
		}
		if name != "poster" {
			total += len(data)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if err != nil {
			t.Fatalf("%s.webp: %v", name, err)
		}
		size[name] = image.Pt(cfg.Width, cfg.Height)
	}
	if total > 2300<<10 {
		t.Errorf("the pictures of the scene have %d bytes, the budget is 2300 KB", total)
	}
	if size["atlas"] != image.Pt(world.Atlas[0], world.Atlas[1]) || size["ship"] != image.Pt(world.Ship.Size[0], world.Ship.Size[1]) || size["poster"] != image.Pt(1920, 1080) {
		t.Errorf("atlas, ship or poster changed their size: %v", size)
	}
	atlas := image.Rectangle{Max: size["atlas"]}
	names := []string{"cloth", "glow", "line", "whale"}
	for base, count := range map[string]int{"gopher": 8, "skipper": 6, "falcon": 8, "camel": 8, "dust": 8, "ruins": 6, "places": 6, "small": 12, "fleet": 4} {
		for i := 0; i < count; i++ {
			names = append(names, fmt.Sprintf("%s-%d", base, i))
		}
	}
	for _, name := range names {
		box, ok := world.Sprites[name]
		if !ok || box[2] < 1 || box[3] < 1 || !image.Rect(box[0], box[1], box[0]+box[2], box[1]+box[3]).In(atlas) {
			t.Errorf("sprite %s is missing or lies outside the atlas: %v", name, box)
		}
	}
	for _, name := range []string{"far", "mid", "near", "track", "front"} {
		if len(world.Layers[name]) == 0 {
			t.Errorf("world.json lost the %s dunes", name)
		}
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("assets/chat-sandstorm/build_art.py")) {
		t.Error("missing credits of the Sandstorm pictures")
	}
}
