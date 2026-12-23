package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

// The native music player (builtin://audio-player) owns the window that opens
// when an audio file is opened from the file manager or the desktop.

func TestAudioPlayerManifest(t *testing.T) {
	t.Parallel()

	var app *desktop.AppManifest
	for _, candidate := range desktop.BuiltinApps() {
		if candidate.ID == "audio-player" {
			found := candidate
			app = &found
		}
	}
	if app == nil {
		t.Fatal("audio-player builtin app missing")
	}
	if app.Entry != "builtin://audio-player" {
		t.Fatalf("audio-player entry = %q", app.Entry)
	}
	if app.Icon != "audio-player" {
		t.Fatalf("audio-player icon = %q", app.Icon)
	}
	if app.Category != "media" {
		t.Fatalf("audio-player category = %q", app.Category)
	}
	if !strings.Contains(strings.ToLower(app.Description), "visualization") {
		t.Fatalf("audio-player description does not mention the visualization: %q", app.Description)
	}
	if len(app.Permissions) == 0 {
		t.Fatal("audio-player needs files:read to build the playlist")
	}
}

func TestAudioPlayerAssets(t *testing.T) {
	t.Parallel()

	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	for _, want := range []string{
		"'audio-player'",
		"/js/desktop/apps/audio-player.js",
		"/js/desktop/apps/audio-player-kit.js",
		"/js/desktop/apps/audio-player-tags.js",
		"/js/desktop/apps/audio-player-library.js",
		"/js/desktop/apps/audio-player-engine.js",
		"/js/desktop/apps/audio-player-eq.js",
		"/js/desktop/apps/audio-player-visualizer.js",
		"/js/desktop/apps/audio-player-views.js",
		"/js/desktop/apps/audio-player-panels.js",
		"/css/desktop-app-audio-player.css",
	} {
		if !strings.Contains(loader, want) {
			t.Fatalf("module loader missing audio player marker %q", want)
		}
	}

	routing := readDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	for _, want := range []string{
		"appId === 'audio-player'",
		"window.AudioPlayerApp.render",
	} {
		if !strings.Contains(routing, want) {
			t.Fatalf("desktop routing missing audio player marker %q", want)
		}
	}

	associations := readDesktopAssetText(t, "js/desktop/core/file-associations-runtime.js")
	if !strings.Contains(associations, "add('audio-player', 'desktop.app_audio_player')") {
		t.Fatal("file associations must offer the audio player for audio files")
	}

	shell := readDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
	for _, want := range []string{
		"'audio-player': { width:",
		"window.AudioPlayerApp?.open?.(existing.id, context)",
	} {
		if !strings.Contains(shell, want) {
			t.Fatalf("window shell missing audio player marker %q", want)
		}
	}

	filemenu := readDesktopAssetText(t, "js/desktop/apps/editor-filemenu.js")
	if !strings.Contains(filemenu, "openApp('audio-player', { path: file.path })") {
		t.Fatal("audio files must open in the player window instead of the gallery lightbox")
	}

	// Files that are loaded on demand are named only inside the modules.
	for file, wants := range map[string][]string{
		"js/desktop/apps/audio-player.js":            {"window.AudioPlayerApp", "window.AudioPlayerEQ", "window.AuraDesktopMediaSession", "data-shuffle", "data-prev", "data-play", "data-next", "data-eq-toggle"},
		"js/desktop/apps/audio-player-engine.js":     {"createMediaElementSource", "createAnalyser"},
		"js/desktop/apps/audio-player-library.js":    {"/api/desktop/files?", "audio-player-analysis-worker.js", "readM3U", "writeM3U"},
		"js/desktop/apps/audio-player-panels.js":     {"data-eq-panel", "/img/audio-player/"},
		"js/desktop/apps/audio-player-eq.js":         {"AudioPlayerEQ = api", "createBiquadFilter", "aurago.audio-player.eq.v1", "buildChain", "computeCurve"},
		"js/desktop/apps/audio-player-visualizer.js": {"audio-player-visualizer-2d.js", "failIfMajorPerformanceCaveat"},
		"js/desktop/apps/audio-player-tags.js":       {"readID3v2", "TIT2", "TPE1", "TALB", "APIC"},
		"css/desktop-app-audio-player.css":           {".vd-player-canvas", ".vd-player-queue", ".vd-player-seek"},
	} {
		text := readDesktopAssetText(t, file)
		if file == "js/desktop/apps/audio-player-visualizer.js" {
			text += readDesktopAssetText(t, "js/desktop/apps/audio-player-viz-gl.js")
		}
		for _, want := range wants {
			if !strings.Contains(text, want) {
				t.Fatalf("%s is missing marker %q", file, want)
			}
		}
	}
}

// Every scene needs a picture in the chooser and a name in the texts.
func TestAudioPlayerScenes(t *testing.T) {
	t.Parallel()

	visualizer := readDesktopAssetText(t, "js/desktop/apps/audio-player-visualizer.js")
	list := regexp.MustCompile(`const MODES = Object\.freeze\(\[([^\]]+)\]`).FindStringSubmatch(visualizer)
	if list == nil {
		t.Fatal("scene list missing")
	}
	modes := regexp.MustCompile(`'([a-z]+)'`).FindAllStringSubmatch(list[1], -1)
	if len(modes) != 10 {
		t.Fatalf("expected 10 scenes, got %d", len(modes))
	}
	words := readMergedLangMap(t, "en")
	for _, mode := range modes {
		if _, err := Content.ReadFile("img/audio-player/" + mode[1] + ".webp"); err != nil {
			t.Fatalf("scene %s has no embedded picture: %v", mode[1], err)
		}
		if words["desktop.audio_player_mode_"+mode[1]] == "" {
			t.Fatalf("scene %s has no name", mode[1])
		}
	}
}

func TestAudioPlayerKeepsFrameUpdatesOffThePlaylist(t *testing.T) {
	t.Parallel()

	// The visualizer writes --pl-pulse on every frame. A custom property is
	// inherited, so writing it on the player root invalidates the style of the
	// whole player subtree on every frame and the entire desktop stalls. The
	// pulse belongs to the glow, which is an empty element.
	player := readDesktopAssetText(t, "js/desktop/apps/audio-player.js")
	if !strings.Contains(player, "glow: host.querySelector('.vd-player-glow')") {
		t.Fatal("audio player must keep a reference to the glow element")
	}
	if !strings.Contains(player, "const pulseTarget = els.glow || root;") {
		t.Fatal("the pulse must be written on the glow, not on the player root")
	}
	if strings.Contains(player, "root.style.setProperty('--pl-pulse'") {
		t.Fatal("the pulse must not be written on the player root")
	}

	css := readDesktopAssetText(t, "css/desktop-app-audio-player.css")
	glow := css[strings.Index(css, ".vd-player-glow {"):]
	if !strings.Contains(glow[:strings.Index(glow, "}")], "--pl-pulse") {
		t.Fatal("the glow must own the --pl-pulse default")
	}

	// The stage must honour the shell's animation switch like every other
	// animated part of the desktop, otherwise a calm desktop still runs a 60 fps
	// canvas loop as soon as the player is opened. Its cost is fill rate, so
	// both renderers also limit their backing store and pace their frames.
	for file, wants := range map[string][]string{
		"js/desktop/apps/audio-player-visualizer.js": {
			"document.body.dataset.animations === 'false'", "function motionAllowed(", "attributeFilter: ['data-animations']", "IDLE_FRAME_MS",
		},
		"js/desktop/apps/audio-player-visualizer-2d.js": {
			"document.body.dataset.animations === 'false'", "reduced: !motionAllowed()", "attributeFilter: ['data-animations']",
			"ratio = Math.sqrt(MAX_BACKING_PIXELS / (width * height));", "function frameInterval()", "IDLE_FRAME_MS", "buildAtmosphereLayer(",
		},
	} {
		text := readDesktopAssetText(t, file)
		for _, want := range wants {
			if !strings.Contains(text, want) {
				t.Fatalf("%s is missing motion or frame budget marker %q", file, want)
			}
		}
	}
	if strings.Contains(css, "backdrop-filter") {
		t.Fatal("nothing over the live visualizer canvas may use backdrop-filter")
	}
	canvasRule := css[strings.Index(css, ".vd-player-canvas {"):]
	if strings.Contains(canvasRule[:strings.Index(canvasRule, "}")], "filter:") {
		t.Fatal("the visualizer canvas must not carry a CSS filter")
	}
}

// Every text the player asks for must exist in every language, with the same
// placeholders as the English one.
func TestAudioPlayerTranslations(t *testing.T) {
	t.Parallel()

	const prefix = "desktop.audio_player_"
	files, err := filepath.Glob(filepath.Join("js", "desktop", "apps", "audio-player*.js"))
	if err != nil || len(files) == 0 {
		t.Fatalf("player modules missing: %v", err)
	}
	wanted := map[string]bool{"desktop.app_audio_player": true}
	call := regexp.MustCompile(`\btr\(([^()]*?)[,)]`)
	word := regexp.MustCompile(`'([a-z0-9_]+)'`)
	for _, file := range files {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range call.FindAllStringSubmatch(string(data), -1) {
			for _, key := range word.FindAllStringSubmatch(match[1], -1) {
				// 'mode_' + mode: the parts below complete such names.
				if !strings.HasSuffix(key[1], "_") {
					wanted[prefix+key[1]] = true
				}
			}
		}
		for _, key := range regexp.MustCompile(`desktop\.audio_player_[a-z0-9_]+`).FindAllString(string(data), -1) {
			if !strings.HasSuffix(key, "_") {
				wanted[key] = true
			}
		}
	}
	for start, ends := range map[string]string{
		"": "now songs albums artists folders favourites history queue lyrics sound visuals", "sort_": "folder title artist album newest length",
		"history_": "recent top", "repeat_": "off all one", "space_": "room club hall cathedral", "quality_": "auto low medium high ultra",
		"mode_": "singularity ferro fluid nebula bars tunnel horizon aurora mandala cover",
	} {
		for _, end := range strings.Fields(ends) {
			wanted[prefix+start+end] = true
		}
	}
	placeholder := regexp.MustCompile(`\{\{\w+\}\}`)
	marks := func(text string) string {
		found := placeholder.FindAllString(text, -1)
		sort.Strings(found)
		return strings.Join(found, " ")
	}
	var english map[string]string
	for _, lang := range []string{"en", "cs", "da", "de", "el", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.Join("lang", "desktop", lang+".json")
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		if english == nil {
			english = values
		}
		for key := range wanted {
			if strings.TrimSpace(values[key]) == "" {
				t.Errorf("%s missing non-empty %s", path, key)
			} else if marks(values[key]) != marks(english[key]) {
				t.Errorf("%s: %s has other placeholders than the English text", path, key)
			}
		}
	}
}
