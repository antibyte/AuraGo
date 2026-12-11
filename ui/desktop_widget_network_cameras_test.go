package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// The network cameras widget runtime must live in its own core file, rotate the
// configured cameras every ten seconds, offer a hold toggle plus previous/next
// buttons and clean up every listener and timer it owns.
func TestDesktopNetworkCamerasWidgetRuntimeIsRegistered(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/widget-network-cameras-runtime.js")
	for _, want := range []string{
		"function renderNetworkCamerasWidget(container, widget)",
		"const CAMERA_WIDGET_ROTATE_MS = 10000;",
		"api('/api/desktop/integrations/go2rtc/app/state')",
		"'/api/desktop/integrations/go2rtc/thumbnail/'",
		"data.disabled_streams",
		"registerWidgetCleanup(() => {",
		"clearTimeout(rotateTimer)",
		"clearTimeout(frameTimer)",
		"clearInterval",
		"const card = container.closest('.vd-widget');",
		"const record = (card && card._widgetData) || widget;",
		"persistWidgetRecord(record, extras, { skipReload: true })",
		"openApp('network-cameras')",
		"refs.name.textContent = camera ? cameraName(camera) : ''",
		"document.removeEventListener('visibilitychange', onVisible)",
		"vd-cam-static",
		"function showStatic()",
		"createImageData",
		"addEventListener('load'",
		"applyFrameAspect()",
		"--vd-cam-aspect",
		"CAMERA_WIDGET_STATIC_FRAME_MS = 85",
	} {
		if !strings.Contains(runtime, want) {
			t.Fatalf("network cameras widget runtime missing marker %q", want)
		}
	}

	// Camera names come from the server: they must never reach innerHTML.
	if strings.Contains(runtime, "innerHTML = camera") || strings.Contains(runtime, "innerHTML += ") {
		t.Fatal("network cameras widget runtime must not render camera names via innerHTML")
	}

	shell := readDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
	if !strings.Contains(shell, "widget.id === 'builtin-network-cameras'") {
		t.Fatal("builtin widget dispatch is missing the builtin-network-cameras branch")
	}
	if !strings.Contains(shell, "renderNetworkCamerasWidget(container, widget)") {
		t.Fatal("builtin widget dispatch does not call renderNetworkCamerasWidget")
	}
	if !strings.Contains(shell, "widgetID === 'builtin-network-cameras'") {
		t.Fatal("defaultWidgetBounds is missing the builtin-network-cameras default slot")
	}

	foundation := readDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	if !strings.Contains(foundation, "if (id === 'builtin-network-cameras') return t('desktop.widget_cameras_title');") {
		t.Fatal("widgetDisplayTitle is missing the builtin-network-cameras mapping")
	}
}

// A widget that was never placed must open on a free slot instead of landing on
// top of another widget, and saving its state must never move it again.
func TestDesktopWidgetsOpenOnFreeSlots(t *testing.T) {
	t.Parallel()

	shell := readDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
	for _, want := range []string{
		"function placedWidgetRects(ignoreId)",
		"function widgetRectsOverlap(a, b)",
		"function freeWidgetSlot(rect, ignoreId)",
		"const free = freeWidgetSlot(bounds, widget && widget.id);",
		"bounds.auto = free.auto;",
	} {
		if !strings.Contains(shell, want) {
			t.Fatalf("widget placement missing marker %q", want)
		}
	}
	// A widget the user already placed keeps its position.
	if !strings.Contains(shell, "const placed = Number(widget.x || widget.X || 0) > 0 || Number(widget.y || widget.Y || 0) > 0;") {
		t.Fatal("widget placement must keep the position of an already placed widget")
	}

	foundation := readDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	if !strings.Contains(foundation, "card.dataset.widgetAutoSlot = bounds.auto ? 'true' : 'false';") {
		t.Fatal("widget card does not record whether it was placed automatically")
	}

	autosize := readDesktopAssetText(t, "js/desktop/core/widget-autosize-runtime.js")
	if !strings.Contains(autosize, "weather.dataset.widgetAutoSlot === 'true'") {
		t.Fatal("default widget stack alignment must skip automatically placed widgets")
	}

	runtime := readDesktopAssetText(t, "js/desktop/core/widget-network-cameras-runtime.js")
	for _, want := range []string{
		"const card = container.closest('.vd-widget');",
		"const record = (card && card._widgetData) || widget;",
		"persistWidgetRecord(record, extras, { skipReload: true })",
	} {
		if !strings.Contains(runtime, want) {
			t.Fatalf("network cameras widget runtime missing marker %q", want)
		}
	}
}

// The widget is seeded hidden (opt-in via the widget drawer) and linked to the
// builtin network cameras app for the context-menu "open app" action.
func TestDesktopNetworkCamerasWidgetIsSeeded(t *testing.T) {
	t.Parallel()

	data, err := os.ReadFile(filepath.Join("..", "internal", "desktop", "service.go"))
	if err != nil {
		t.Fatalf("read service.go: %v", err)
	}
	text := string(data)
	for _, want := range []string{
		`ID: "builtin-network-cameras"`,
		`AppID: "network-cameras"`,
		"widget.ID, widget.AppID, widget.Title",
	} {
		if !strings.Contains(text, want) {
			t.Fatalf("desktop widget seed missing marker %q", want)
		}
	}
}

// The bundle part order is contractual: the network cameras widget runtime ships
// in the main desktop bundle directly after the Fritz!Box widget runtime.
func TestDesktopNetworkCamerasWidgetRuntimeIsBundled(t *testing.T) {
	t.Parallel()

	buildScript, err := os.ReadFile(filepath.Join("..", "scripts", "build-ui-bundles.js"))
	if err != nil {
		t.Fatalf("read build-ui-bundles.js: %v", err)
	}
	text := string(buildScript)
	const part = "'ui/js/desktop/core/widget-network-cameras-runtime.js'"
	if !strings.Contains(text, part) {
		t.Fatal("build-ui-bundles.js is missing the widget-network-cameras-runtime.js bundle part")
	}
	fritzIdx := strings.Index(text, "'ui/js/desktop/core/widget-fritzbox-runtime.js'")
	cameraIdx := strings.Index(text, part)
	if fritzIdx < 0 || cameraIdx < 0 || cameraIdx < fritzIdx {
		t.Fatal("widget-network-cameras-runtime.js must be bundled after widget-fritzbox-runtime.js")
	}
	if !strings.Contains(text, "'ui/css/desktop-widget-cameras.css'") {
		t.Fatal("build-ui-bundles.js is missing the desktop-widget-cameras.css bundle part")
	}

	bundle := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	if !strings.Contains(bundle, "function renderNetworkCamerasWidget(container, widget)") {
		t.Fatal("main desktop bundle does not contain the network cameras widget runtime (run npm run build:ui)")
	}
	if !strings.Contains(bundle, "function showStatic()") {
		t.Fatal("main desktop bundle does not contain the network cameras static fallback (run npm run build:ui)")
	}
	css := readDesktopAssetText(t, "css/desktop-shell.bundle.css")
	if !strings.Contains(css, ".vd-cam-hold") {
		t.Fatal("desktop shell bundle does not contain the network cameras widget styles (run npm run build:ui)")
	}
}

// Widget styles follow the shared widget visual language and stay token-based
// so both desktop themes render them correctly.
func TestDesktopNetworkCamerasWidgetStyles(t *testing.T) {
	t.Parallel()

	css := readAllDesktopCSS(t)
	for _, want := range []string{
		".vd-cam {",
		".vd-cam-head",
		".vd-cam-stage",
		".vd-cam-image",
		".vd-cam-placeholder",
		".vd-cam-hold",
		".vd-cam-nav",
		".vd-cam-open",
		".vd-cam-static",
		".vd-cam-stage.has-static",
		"aspect-ratio: var(--vd-cam-aspect, 16 / 9);",
		"var(--vd-accent)",
	} {
		if !strings.Contains(css, want) {
			t.Fatalf("desktop stylesheets missing network cameras widget marker %q", want)
		}
	}
}

// The widget strings must be translated in every supported desktop locale.
func TestDesktopNetworkCamerasWidgetI18n(t *testing.T) {
	t.Parallel()

	keys := []string{
		"desktop.widget_cameras_title",
		"desktop.widget_cameras_prev",
		"desktop.widget_cameras_next",
		"desktop.widget_cameras_hold",
		"desktop.widget_cameras_hold_active",
		"desktop.widget_cameras_empty",
		"desktop.widget_cameras_loading",
		"desktop.widget_cameras_unavailable",
		"desktop.widget_cameras_disabled",
		"desktop.widget_cameras_open",
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.Join("lang", "desktop", lang+".json")
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range keys {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing non-empty translation for %s", path, key)
			}
		}
	}
}
