package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image"
	"sort"
	"strings"
	"testing"

	_ "golang.org/x/image/webp"
)

// TestChatFrontend_LivingPapyrusChrome pins the static contract of the living papyrus: the shared
// rail chrome, the script order and the chat reactions.
func TestChatFrontend_LivingPapyrusChrome(t *testing.T) {
	t.Parallel()

	for path, markers := range map[string][]string{
		"js/chat/papyrus-interface.js": {`window.AuraGoRailInterface({`, `prefix: 'papy',`, `textPrefix: 'chat.papy_',`},
		"js/chat/papyrus-script.js":    {`window.AuraPapyrusScript`},
		"js/chat/papyrus-world.js":     {`window.AuraPapyrusWorld`, `#version 300 es`},
		"js/chat/papyrus-scene.js": {
			`window.AuraGoPapyrus`, `aurago:chat-activity`, `'agent_action'`, `window.AuraSSE.off(`, `isCurrentSession(payload)`,
			`prefers-reduced-motion: reduce`, `webglcontextlost`, `visibilitychange`, `poster.webp`,
		},
		// The tools menu stays with the composer; the inline desktop toolbar would leave its button dead.
		"js/chat/main/i18n-ui-chrome.js": {`'sandstorm', 'papyrus']`},
	} {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s missing %q", path, marker)
			}
		}
	}

	effects := readDesktopAssetText(t, "js/chat/theme-effects.js")
	start := strings.Index(effects, "'papyrus': {")
	if start < 0 {
		t.Fatal("theme effect loader lost the Papyrus entry")
	}
	entry := effects[start : start+strings.Index(effects[start:], "]")]
	last := -1
	for _, script := range []string{"rail-interface.js", "papyrus-interface.js", "papyrus-script.js", "papyrus-world.js", "papyrus-scene.js"} {
		at := strings.Index(entry, script)
		if at <= last {
			t.Fatalf("Papyrus scripts must load in order; %q is missing or out of place", script)
		}
		last = at
	}
	if strings.Contains(readDesktopAssetText(t, "js/chat/theme-optics-recipes.js"), "'papyrus'") {
		t.Fatal("Papyrus paints its own scene and takes no shared optics recipe")
	}
	css := readChatThemeSectionCSS(t, "chat-papyrus.css")
	for _, marker := range []string{
		`#papyrus-scene`, `--papy-poster`, `.papy-nav`, `.papy-status`,
		`@media (prefers-reduced-motion: reduce)`, `@media (forced-colors: active)`,
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("chat-papyrus.css section missing %q", marker)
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
			if strings.TrimSpace(texts["chat.papy_"+key]) == "" {
				t.Errorf("lang/chat/%s.json misses chat.papy_%s", language, key)
			}
		}
	}
}

// TestPapyrusPictures checks what the painting relies on: every picture it loads, sprites that lie
// inside the atlas and a size that keeps the first view quick.
func TestPapyrusPictures(t *testing.T) {
	t.Parallel()

	const path = "img/papyrus/"
	var world struct {
		Atlas   [2]int            `json:"atlas"`
		Sprites map[string][4]int `json:"sprites"`
	}
	data, err := Content.ReadFile(path + "world.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, &world); err != nil {
		t.Fatal(err)
	}
	total, size := 0, map[string]image.Point{}
	for _, name := range []string{"sheet", "leaf", "atlas", "mark", "poster"} {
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
	if size["atlas"] != image.Pt(world.Atlas[0], world.Atlas[1]) || size["poster"] != image.Pt(1920, 1080) {
		t.Errorf("atlas or poster changed their size: %v", size)
	}
	names := []string{
		"baboon", "baboon-leg", "cartouche", "cat-fright", "cat-lick", "cat-sit", "cat-sleep", "cat-stretch", "cat-tail",
		"crocodile", "crocodile-open", "desk", "dragonfly", "duck", "egret", "falcon", "falcon-leg", "flame", "frog",
		"glow", "grass", "hawk", "head-blink", "head-calm", "head-fright", "head-laugh", "head-look", "head-sleep",
		"hippo", "hippo-peek", "hippo-sleep", "hippo-yawn", "hoopoe", "jackal", "jackal-leg", "lamp", "line",
		"moonboat", "nut-back", "nut-head", "nut-legs", "obelisks", "owl", "pads", "pen", "pot",
		"pot-spilt", "puss", "puss-leg", "pyramids", "reeds", "roll", "scarab", "scribe-arm", "scribe-body",
		"seal", "sign-a", "sign-aa", "sign-ankh", "sign-b", "sign-d", "sign-eye", "sign-f", "sign-g", "sign-h",
		"sign-hh", "sign-house", "sign-i", "sign-j", "sign-k", "sign-kh", "sign-l", "sign-m", "sign-man", "sign-n",
		"sign-o", "sign-p", "sign-q", "sign-r", "sign-s", "sign-scroll", "sign-sh", "sign-star", "sign-sun", "sign-t",
		"sign-tj", "sign-u", "sign-z", "sphinx", "stamp", "star", "sun", "sunboat", "temple", "thoth", "thoth-leg",
		"winged",
	}
	for base, count := range map[string]int{"blot": 3, "boat": 4, "cat-walk": 2, "fish": 3, "gift": 12, "heron": 2, "ibis": 8, "lotus": 3, "palm": 2, "stalk": 8, "wader": 2} {
		for i := 0; i < count; i++ {
			names = append(names, fmt.Sprintf("%s-%d", base, i))
		}
	}
	sort.Strings(names)
	atlas := image.Rectangle{Max: size["atlas"]}
	for _, name := range names {
		box, ok := world.Sprites[name]
		if !ok || box[2] < 1 || box[3] < 1 || !image.Rect(box[0], box[1], box[0]+box[2], box[1]+box[3]).In(atlas) {
			t.Errorf("sprite %s is missing or lies outside the atlas: %v", name, box)
		}
	}
	// Every sign the scribe can write has its picture.
	script := readDesktopAssetText(t, "js/chat/papyrus-script.js")
	if !strings.Contains(script, "'sign-' + ") {
		t.Error("the script no longer paints the signs of the atlas")
	}
	if data, err := Content.ReadFile(path + "CREDITS.md"); err != nil || !bytes.Contains(data, []byte("assets/chat-papyrus/build_art.py")) {
		t.Error("missing credits of the Papyrus pictures")
	}
}
