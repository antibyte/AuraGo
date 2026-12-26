package ui

import (
	"bytes"
	"encoding/json"
	"image"
	"regexp"
	"strconv"
	"strings"
	"testing"

	_ "golang.org/x/image/webp"
)

// TestChatFrontend_BlackMatrixChrome pins the static contract of the city of signs: the shared
// rail chrome, the script order and the chat reactions.
func TestChatFrontend_BlackMatrixChrome(t *testing.T) {
	t.Parallel()

	for path, markers := range map[string][]string{
		"js/chat/black-matrix-interface.js": {`window.AuraGoRailInterface({`, `prefix: 'matrix',`, `textPrefix: 'chat.matrix_',`},
		"js/chat/black-matrix-code.js":      {`window.AuraMatrixCode`},
		"js/chat/black-matrix-world.js":     {`window.AuraMatrixWorld`, `#version 300 es`},
		"js/chat/black-matrix-scene.js": {
			`window.AuraGoBlackMatrix`, `aurago:chat-activity`, `'agent_action'`, `window.AuraSSE.off(`, `isCurrentSession(payload)`,
			`prefers-reduced-motion: reduce`, `webglcontextlost`, `visibilitychange`, `poster.webp`,
		},
		// The tools menu stays with the composer; the inline desktop toolbar would leave its button dead.
		"js/chat/main/i18n-ui-chrome.js": {`'dark-sun', 'black-matrix'`},
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s missing %q", path, marker)
			}
		}
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'black-matrix': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Black Matrix entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{"rail-interface.js", "black-matrix-interface.js", "black-matrix-code.js", "black-matrix-world.js", "black-matrix-scene.js"} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Black Matrix scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'black-matrix'") {
		t.Fatal("Black Matrix paints its own scene and takes no shared optics recipe")
	}
	css := readChatThemeSectionCSS(t, "chat-black-matrix.css")
	for _, marker := range []string{
		`#black-matrix-scene`, `--matrix-poster`, `.matrix-nav`, `.matrix-status`,
		`@media (prefers-reduced-motion: reduce)`, `@media (forced-colors: active)`,
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("chat-black-matrix.css section missing %q", marker)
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
			if strings.TrimSpace(texts["chat.matrix_"+key]) == "" {
				t.Errorf("lang/chat/%s.json misses chat.matrix_%s", language, key)
			}
		}
	}
}

// TestBlackMatrixPictures checks what the city relies on: every picture it loads, sprites and windows
// that lie inside their sheets, a light map for each sheet and a size that keeps the first view quick.
func TestBlackMatrixPictures(t *testing.T) {
	t.Parallel()

	type part struct {
		Box     [4]int       `json:"box"`
		Windows [][5]float64 `json:"windows"`
		First   int          `json:"first"`
	}
	var world struct {
		Houses  [2]int            `json:"houses"`
		House   map[string]part   `json:"house"`
		Strips  [2]int            `json:"strips"`
		Strip   map[string]part   `json:"strip"`
		Atlas   [2]int            `json:"atlas"`
		Sprites map[string][4]int `json:"sprites"`
		Lit     map[string]part   `json:"lit"`
	}
	const path = "img/black-matrix/"
	data, err := Content.ReadFile(path + "world.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &world); err != nil {
		t.Fatal(err)
	}
	total, size := 0, map[string]image.Point{}
	for _, name := range []string{"sky", "houses", "houses-light", "strips", "strips-light", "atlas", "atlas-light", "poster"} {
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
	if total > 3000<<10 {
		t.Errorf("the pictures of the scene have %d bytes, the budget is 3000 KB", total)
	}
	for name, sheet := range map[string][2]int{"houses": world.Houses, "strips": world.Strips, "atlas": world.Atlas} {
		if size[name] != image.Pt(sheet[0], sheet[1]) || size[name+"-light"] != image.Pt((sheet[0]+1)/2, (sheet[1]+1)/2) {
			t.Errorf("%s and its light map do not fit together: %v, %v, %v", name, sheet, size[name], size[name+"-light"])
		}
	}
	if size["poster"] != image.Pt(1920, 1080) {
		t.Errorf("poster is %v", size["poster"])
	}
	inside := func(name string, box [4]int, sheet image.Point) {
		if box[2] < 1 || box[3] < 1 || !image.Rect(box[0], box[1], box[0]+box[2], box[1]+box[3]).In(image.Rectangle{Max: sheet}) {
			t.Errorf("%s is missing or lies outside its sheet: %v", name, box)
		}
	}
	for sheet, parts := range map[string]map[string]part{"houses": world.House, "strips": world.Strip} {
		for name, part := range parts {
			inside(name, part.Box, size[sheet])
			// A window number selects its power in a table of 256; zero means "no window of its own".
			if len(part.Windows) > 0 && (part.First < 1 || part.First+len(part.Windows) > 256) {
				t.Errorf("%s: windows %d to %d do not fit the light table", name, part.First, part.First+len(part.Windows)-1)
			}
		}
	}
	for name, least := range map[string]int{"house-left": 9, "house-right": 11, "town": 80, "viaduct": 3} {
		part, ok := world.House[name]
		if !ok {
			part = world.Strip[name]
		}
		if len(part.Windows) < least {
			t.Errorf("%s has %d windows, want at least %d", name, len(part.Windows), least)
		}
	}
	names := []string{
		"airship", "bench", "bin", "boat", "cat-lick", "cat-sit", "drone", "glow", "hydrant", "lamp", "line", "ropes", "scooter", "tower", "train",
		"gopher-alarm", "gopher-cheer", "gopher-look", "gopher-send", "gopher-sleep", "gopher-stand", "gopher-type", "gopher-wave",
		"sign-art", "sign-box", "sign-date", "sign-files", "sign-home", "sign-mail", "sign-memory", "sign-other", "sign-search", "sign-shell", "sign-web",
	}
	for base, count := range map[string]int{"cat": 8, "pigeon": 8, "lady": 4, "sir": 4} {
		for i := 0; i < count; i++ {
			names = append(names, base+"-"+strconv.Itoa(i))
		}
	}
	for _, name := range names {
		inside(name, world.Sprites[name], size["atlas"])
	}
	// Every trade the scene can name has its neon sign.
	scene := readDesktopAssetText(t, "js/chat/black-matrix-scene.js")
	trades := scene[strings.Index(scene, "const TRADES = ["):]
	for _, match := range regexp.MustCompile(`\['([a-z]+)', /`).FindAllStringSubmatch(trades[:strings.Index(trades, "];")], -1) {
		if _, ok := world.Sprites["sign-"+match[1]]; !ok {
			t.Errorf("no neon sign for %q", match[1])
		}
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("assets/chat-black-matrix/build_art.py")) {
		t.Error("missing credits of the Black Matrix pictures")
	}
}
