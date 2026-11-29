package ui

import (
	"encoding/json"
	"strings"
	"testing"

	"aurago/internal/desktop"
)

func TestDesktopWebampAssetsAreEmbedded(t *testing.T) {
	t.Parallel()

	bundle, err := Content.ReadFile("js/vendor/webamp/webamp.bundle.min.mjs")
	if err != nil {
		t.Fatalf("Webamp ESM bundle missing from embedded UI: %v", err)
	}
	if len(bundle) < 900000 {
		t.Fatalf("Webamp ESM bundle is unexpectedly small: %d bytes", len(bundle))
	}
	// The Desktop default size uses Webamp's own double-size mode; a vendor
	// update that drops it would silently restore the tiny 275 px skin.
	for _, want := range []string{"enableDoubleSizeMode", "TOGGLE_DOUBLESIZE_MODE"} {
		if !strings.Contains(string(bundle), want) {
			t.Fatalf("Webamp bundle no longer supports double-size mode (missing %q)", want)
		}
	}
	license, err := Content.ReadFile("js/vendor/webamp/LICENSE.txt")
	if err != nil {
		t.Fatalf("Webamp license missing from embedded UI: %v", err)
	}
	if !strings.Contains(string(license), "MIT License") {
		t.Fatal("Webamp license does not look like MIT")
	}
	manifestBytes, err := Content.ReadFile("js/vendor/webamp/manifest.json")
	if err != nil {
		t.Fatalf("Webamp manifest missing from embedded UI: %v", err)
	}
	var manifest struct {
		Name         string `json:"name"`
		Version      string `json:"version"`
		Source       string `json:"source"`
		License      string `json:"license"`
		Bundle       string `json:"bundle"`
		BundleType   string `json:"bundle_type"`
		NPMIntegrity string `json:"npm_integrity"`
	}
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		t.Fatalf("parse Webamp manifest: %v", err)
	}
	if manifest.Name != "webamp" || manifest.Version != "2.3.1" || manifest.License != "MIT" {
		t.Fatalf("unexpected Webamp manifest identity: %+v", manifest)
	}
	if manifest.Source != "https://github.com/captbaritone/webamp" {
		t.Fatalf("unexpected Webamp source %q", manifest.Source)
	}
	if manifest.Bundle != "webamp.bundle.min.mjs" || manifest.BundleType != "core-esm" {
		t.Fatalf("unexpected Webamp bundle metadata: %+v", manifest)
	}
	if !strings.HasPrefix(manifest.NPMIntegrity, "sha512-") {
		t.Fatalf("unexpected Webamp integrity %q", manifest.NPMIntegrity)
	}
}

func TestDesktopMusicPlayerUsesLocalWebamp(t *testing.T) {
	t.Parallel()

	text := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"const WEBAMP_MODULE_PATH = '/js/vendor/webamp/webamp.bundle.min.mjs'",
		"import(WEBAMP_MODULE_PATH)",
		"new Webamp({ initialTracks: tracks, enableDoubleSizeMode: webampHasRoomForDoubleSize() })",
		"function webampHasRoomForDoubleSize()",
		"width >= WEBAMP_DOUBLE_SIZE_MIN_WIDTH && height >= WEBAMP_DOUBLE_SIZE_MIN_HEIGHT",
		"renderWhenReady(webampHostNode())",
		"setTracksToPlay(tracks)",
		"loadMusicLibrary('Music')",
		"WEBAMP_TRACK_SCAN_LIMIT",
		"recursive: 'true'",
		"url: file.web_path || await desktopEmbedURL(file.path)",
		"/\\.(mp3|wav|flac|ogg|m4a|opus)$/i",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("desktop shell missing Webamp marker %q", want)
		}
	}
	for _, forbidden := range []string{"cdn.jsdelivr", "unpkg.com", "https://docs.webamp.org", "https://github.com/captbaritone/webamp", "const WEBAMP_AUDIO_PATTERN = /\\\\."} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("desktop shell must not reference remote Webamp asset %q", forbidden)
		}
	}

	var found bool
	for _, app := range desktop.BuiltinApps() {
		if app.ID == "music-player" && app.Entry == "builtin://music-player" {
			found = true
		}
	}
	if !found {
		t.Fatalf("music-player builtin app missing or changed: %+v", desktop.BuiltinApps())
	}
}

func TestDesktopMusicPlayerOpensWebampOnly(t *testing.T) {
	t.Parallel()

	text := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"if (appId === 'music-player') {",
		"launchStandaloneWebamp(context).catch",
		"function launchStandaloneWebamp(context)",
		"if (ownerWindowId) closeWindow(ownerWindowId)",
		"if (windowId && current.windowId !== windowId) return;",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("desktop shell missing Webamp-only launcher marker %q", want)
		}
	}
}

func TestDesktopFiltersInternalAppsFromUserLaunchers(t *testing.T) {
	t.Parallel()

	text := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"function userFacingApps()",
		"return allApps().filter(app => app.internal !== true)",
		"return userFacingApps().filter(app => app.start_visible !== false)",
		"const available = userFacingApps().filter(app => app.dock_visible !== false || runningIds.has(app.id))",
		"const pinned = dockPinIds().map(id => available.find(app => app.id === id)).filter(Boolean)",
		"pinned.concat(available, running).forEach(app =>",
		"return userFacingApps().map(app => {",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("desktop shell missing internal-app launcher filter marker %q", want)
		}
	}
}
