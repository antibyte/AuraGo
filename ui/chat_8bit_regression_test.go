package ui

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	_ "image/png"
	"strings"
	"testing"

	_ "golang.org/x/image/webp"
)

// TestChatFrontend_EightBitAdventureChrome pins the static contract of the 8-bit adventure: the
// shared rail chrome, a status bar with real values, the script order and the retirement of the
// former pixel filter.
func TestChatFrontend_EightBitAdventureChrome(t *testing.T) {
	t.Parallel()

	config := readDesktopAssetText(t, "js/chat/8bit-interface.js")
	for _, marker := range []string{
		`window.AuraGoRailInterface({`,
		`prefix: 'bit',`,
		`textPrefix: 'chat.bit_',`,
	} {
		if !strings.Contains(config, marker) {
			t.Fatalf("js/chat/8bit-interface.js missing %q", marker)
		}
	}

	hud := readDesktopAssetText(t, "js/chat/8bit-hud.js")
	for _, marker := range []string{
		`'agent_action'`,
		`'system_metrics'`,
		`aurago:bit-coin`,
		`bit-coins`,
		`aurago:themechange`,
		`isCurrentSession(`,
	} {
		if !strings.Contains(hud, marker) {
			t.Fatalf("js/chat/8bit-hud.js missing %q", marker)
		}
	}
	if strings.Contains(hud, "fetch(") || strings.Contains(hud, "Math.random") {
		t.Fatal("the 8-bit status bar shows only values delivered by the event stream")
	}

	scene := readDesktopAssetText(t, "js/chat/8bit-scene.js")
	for _, marker := range []string{
		`window.AuraGoBit`,
		`aurago:chat-activity`,
		`'agent_action'`,
		`window.AuraSSE.off(`,
		`isCurrentSession(payload)`,
		`prefers-reduced-motion: reduce`,
		`aurago:bit-coin`,
	} {
		if !strings.Contains(scene, marker) {
			t.Fatalf("js/chat/8bit-scene.js missing %q", marker)
		}
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'8bit': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the 8-bit entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{
		"rail-interface.js", "8bit-interface.js", "8bit-hud.js", "8bit-world.js", "8bit-scene.js",
	} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("8-bit scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'8bit'") {
		t.Fatal("the 8-bit theme draws its own world and takes no shared optics recipe")
	}
	if _, err := Content.ReadFile("js/chat/8bit-pixelate.js"); err == nil {
		t.Fatal("the retired pixel filter must not be embedded")
	}

	css := readChatThemeSectionCSS(t, "chat-8bit.css")
	for _, marker := range []string{
		`#bit-scene`,
		`image-rendering: pixelated`,
		`--bit-strip`,
		`press-start-2p-latin`,
		`@media (prefers-reduced-motion: reduce)`,
		`@media (forced-colors: active)`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("chat-8bit.css section missing %q", marker)
		}
	}

	for _, language := range []string{
		"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh",
	} {
		var texts map[string]string
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/chat/"+language+".json")), &texts); err != nil {
			t.Fatalf("lang/chat/%s.json: %v", language, err)
		}
		found := 0
		for key, text := range texts {
			if strings.HasPrefix(key, "chat.bit_") {
				found++
				if strings.TrimSpace(text) == "" {
					t.Errorf("lang/chat/%s.json has an empty %s", language, key)
				}
			}
		}
		if found == 0 || texts["chat.theme_8bit"] == "" {
			t.Errorf("lang/chat/%s.json misses the texts of the 8-bit theme", language)
		}
	}
}

// TestEightBitWorldPictures checks what 8bit-world.js relies on: 8 bit palette pictures without
// interlacing, one common palette and sprites that lie inside the atlas.
func TestEightBitWorldPictures(t *testing.T) {
	t.Parallel()

	const path = "img/8bit/"
	var world struct {
		Palette [][3]int          `json:"palette"`
		Fall    [2]int            `json:"fall"`
		Lake    [2]int            `json:"lake"`
		Glow    [2]int            `json:"glow"`
		Sprites map[string][4]int `json:"sprites"`
		Anchors map[string]int    `json:"anchors"`
		Layers  map[string]struct {
			W       int      `json:"w"`
			H       int      `json:"h"`
			Falls   [][4]int `json:"falls"`
			Lakes   [][4]int `json:"lakes"`
			Surface int      `json:"surface"`
		} `json:"layers"`
		Places struct {
			Sails    [2]int   `json:"sails"`
			Wheel    [2]int   `json:"wheel"`
			Lamp     [2]int   `json:"lamp"`
			Chimneys [][2]int `json:"chimneys"`
		} `json:"places"`
	}
	data, err := Content.ReadFile(path + "world.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &world); err != nil {
		t.Fatal(err)
	}
	if n := len(world.Palette); n > 128 || world.Fall[0]+world.Fall[1] != world.Lake[0] || world.Lake[0]+world.Lake[1] != world.Glow[0] || world.Glow[0]+world.Glow[1] != n {
		t.Errorf("water and lights must close the palette in this order: %d colours, fall %v, lake %v, glow %v", n, world.Fall, world.Lake, world.Glow)
	}

	total, size := 0, map[string]image.Point{}
	for _, name := range []string{"far", "hills", "village", "near", "ground", "sprites"} {
		data, err := Content.ReadFile(path + name + ".png")
		if err != nil {
			t.Fatal(err)
		}
		total += len(data)
		if !bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")) || len(data) < 33 || data[24] != 8 || data[25] != 3 || data[28] != 0 {
			t.Errorf("%s.png must be an 8 bit palette picture without interlacing", name)
			continue
		}
		size[name] = image.Pt(int(binary.BigEndian.Uint32(data[16:])), int(binary.BigEndian.Uint32(data[20:])))
		if layer, ok := world.Layers[name]; ok && size[name] != image.Pt(layer.W, layer.H) {
			t.Errorf("%s.png is %v, world.json says %dx%d", name, size[name], layer.W, layer.H)
		}
	}
	if total > 256<<10 {
		t.Errorf("the pictures of the world have %d bytes, the budget is 256 KB", total)
	}
	atlas := image.Rectangle{Max: size["sprites"]}
	names := []string{"stand", "blink", "look", "wave", "duck", "jump", "fall", "land", "cheer", "dizzy", "sit", "sleep", "moon", "fire", "fish", "z",
		"slime-rest", "slime-flat", "slime-tall", "slime-squash", "slime-wonder", "slime-laugh", "slime-burst", "slime-drops",
		"crystal", "gem", "book", "scroll", "potion", "satchel", "balloon", "butterfly", "lantern", "note", "heart"}
	for base, count := range map[string]int{"run": 8, "coin": 3, "spark": 3, "puff": 3, "chest": 4, "dove": 4, "bird": 4, "rabbit": 3, "dragon": 4, "cloud": 8, "island": 3, "sails": 8, "wheel": 6} {
		for i := 0; i < count; i++ {
			names = append(names, base+string(rune('0'+i)))
		}
	}
	for _, name := range names {
		box, ok := world.Sprites[name]
		if !ok || box[2] < 1 || box[3] < 1 || !image.Rect(box[0], box[1], box[0]+box[2], box[1]+box[3]).In(atlas) {
			t.Errorf("sprite %s is missing or lies outside the atlas: %v", name, box)
		}
	}
	for i := 0; i < 8; i++ {
		if world.Anchors["run"+string(rune('0'+i))] == 0 {
			t.Errorf("run%d has no body column", i)
		}
	}
	village := world.Layers["village"]
	if len(village.Falls) != 1 || len(village.Lakes) != 2 || len(world.Places.Chimneys) != 4 || world.Layers["ground"].Surface < 1 {
		t.Error("world.json lost water, chimneys or the walking line")
	}
	for _, name := range []string{"icons", "faces"} {
		data, err := Content.ReadFile(path + name + ".webp")
		if err != nil {
			t.Fatal(err)
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
		if want := map[string][2]int{"icons": {10 * 34, 6 * 34}, "faces": {6 * 56, 56}}[name]; err != nil || cfg.Width%want[0] != 0 || cfg.Height%want[1] != 0 {
			t.Errorf("%s.webp is %dx%d, want a multiple of %v (%v)", name, cfg.Width, cfg.Height, want, err)
		}
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("assets/chat-8bit/build_world.py")) {
		t.Error("missing credits of the 8-bit pictures")
	}
}
