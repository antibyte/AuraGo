package ui

import (
	"bytes"
	"encoding/json"
	"image"
	"strings"
	"testing"

	_ "golang.org/x/image/webp"
)

// TestChatFrontend_DarkSunObservatoryChrome pins the static contract of the Dark Sun observatory:
// the shared rail chrome, the script order, the chat reactions and the texts.
func TestChatFrontend_DarkSunObservatoryChrome(t *testing.T) {
	t.Parallel()

	for path, markers := range map[string][]string{
		"js/chat/dark-sun-interface.js": {`window.AuraGoRailInterface({`, `prefix: 'umbra',`, `textPrefix: 'chat.umbra_',`},
		"js/chat/dark-sun-sky.js":       {`window.AuraDarkSunSky`},
		"js/chat/dark-sun-sphere.js":    {`window.AuraDarkSunSphere`},
		"js/chat/dark-sun-world.js":     {`window.AuraDarkSunWorld`},
		"js/chat/dark-sun-scene.js": {
			`window.AuraGoDarkSun = { start, stop, sync, debug }`, `aurago:chat-activity`, `'agent_action'`, `window.AuraSSE.off(`,
			`isCurrentSession(payload)`, `prefers-reduced-motion: reduce`, `webglcontextlost`, `visibilitychange`, `poster-`,
		},
		// The tools menu stays with the composer; the inline desktop toolbar would leave its button dead.
		"js/chat/main/i18n-ui-chrome.js": {`'papyrus', 'dark-sun'`},
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s missing %q", path, marker)
			}
		}
	}
	for _, retired := range []string{"js/chat/dark-sun-shader.js", "js/chat/dark-sun-embers.js"} {
		if _, err := Content.ReadFile(retired); err == nil {
			t.Errorf("the retired engine %s should be removed", retired)
		}
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'dark-sun': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Dark Sun entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{
		"rail-interface.js", "dark-sun-interface.js", "three.min.js", "galaxy-post.js",
		"dark-sun-sky.js", "dark-sun-sphere.js", "dark-sun-world.js", "dark-sun-scene.js",
	} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Dark Sun scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'dark-sun'") {
		t.Fatal("Dark Sun draws its own scene and takes no shared optics recipe")
	}
	css := readChatThemeSectionCSS(t, "chat-dark-sun.css")
	for _, marker := range []string{
		`#dark-sun-scene`, `--umbra-poster`, `.umbra-nav`, `.umbra-status`, `--umbra-scale`,
		`@media (prefers-reduced-motion: reduce)`, `@media (forced-colors: active)`, `@media (max-aspect-ratio: 1/1)`,
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("chat-dark-sun.css section missing %q", marker)
		}
	}
	for _, retired := range []string{"--darksun-flash", "data-darksun", "#dark-sun-overlay", "--sand-", "sandstorm"} {
		if strings.Contains(css, retired) {
			t.Errorf("chat-dark-sun.css section still carries %q", retired)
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
			if strings.TrimSpace(texts["chat.umbra_"+key]) == "" {
				t.Errorf("lang/chat/%s.json misses chat.umbra_%s", language, key)
			}
		}
	}
}

// TestDarkSunPictures checks what the scene relies on: every map it loads, light books whose parts lie
// inside their files and are pictures of the noted size, and a weight that keeps the first view quick.
func TestDarkSunPictures(t *testing.T) {
	t.Parallel()

	const path = "img/dark-sun/"
	read := func(name string) []byte {
		t.Helper()
		data, err := Content.ReadFile(path + name)
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	total := 0
	for _, name := range []string{
		"bronze", "bronze-glow", "bronze-relief", "bronze-surface", "clouds", "corona", "corona-lines", "crust", "crust-relief",
	} {
		data := read(name + ".webp")
		total += len(data)
		if _, _, err := image.DecodeConfig(bytes.NewReader(data)); err != nil {
			t.Fatalf("%s.webp: %v", name, err)
		}
	}
	for name, size := range map[string]image.Point{"wide": {X: 2560, Y: 1440}, "tall": {X: 1080, Y: 1920}} {
		for _, part := range []string{"day", "night"} {
			cfg, _, err := image.DecodeConfig(bytes.NewReader(read("poster-" + part + "-" + name + ".webp")))
			if err != nil || image.Pt(cfg.Width, cfg.Height) != size {
				t.Errorf("poster-%s-%s.webp: %v, size %dx%d", part, name, err, cfg.Width, cfg.Height)
			}
		}
	}

	var book struct {
		Layers []struct {
			Name     string   `json:"name"`
			Channels []string `json:"channels"`
		} `json:"layers"`
		Bowls []json.RawMessage                       `json:"bowls"`
		Files map[string]map[string]map[string][2]int `json:"files"`
	}
	if err := json.Unmarshal(read("coast.json"), &book); err != nil {
		t.Fatal(err)
	}
	if len(book.Bowls) != 7 || len(book.Layers) == 0 || len(book.Files) != 2 {
		t.Fatalf("the book of the coast lost bowls, layers or sizes: %d, %d, %d", len(book.Bowls), len(book.Layers), len(book.Files))
	}
	for size, layers := range book.Files {
		data := read("lights-" + size + ".bin")
		if len(layers) != len(book.Layers) {
			t.Errorf("lights-%s.bin has %d layers, the scene draws %d", size, len(layers), len(book.Layers))
		}
		for layer, channels := range layers {
			for channel, part := range channels {
				if part[0] < 0 || part[1] < 1 || part[0]+part[1] > len(data) {
					t.Errorf("lights-%s.bin: %s/%s lies outside the file: %v", size, layer, channel, part)
				} else if _, _, err := image.DecodeConfig(bytes.NewReader(data[part[0] : part[0]+part[1]])); err != nil {
					t.Errorf("lights-%s.bin: %s/%s is no picture: %v", size, layer, channel, err)
				}
			}
		}
	}
	total += len(read("lights-l.bin")) + len(read("relief.bin"))
	if total > 3400<<10 {
		t.Errorf("the scene loads %d bytes, the budget is 3400 KB", total)
	}
	if !bytes.Contains(read("CREDITS.md"), []byte("assets/chat-dark-sun/build_coast.py")) {
		t.Error("missing credits of the Dark Sun pictures")
	}
}
