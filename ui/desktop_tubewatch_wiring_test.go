package ui

import (
	"regexp"
	"strings"
	"testing"
)

// The loader, the shell routing, the window sizing and the generated main bundle know TubeWatch (Newspaper pattern).
func TestTubeWatchWiring(t *testing.T) {
	t.Parallel()
	loader := readDesktopAssetText(t, "js/desktop/core/module-loader.js")
	if !regexp.MustCompile(`tubewatch: \{\s*styles: appStyles\('/css/desktop-app-tubewatch\.css'\),\s*scripts: \['/js/desktop/apps/tubewatch\.js'\]\s*\}`).MatchString(loader) {
		t.Fatal("module-loader.js must register the tubewatch assets")
	}
	if !strings.Contains(loader, "tubewatch: ['tubewatch']") {
		t.Fatal("module-loader.js must load the tubewatch translation section")
	}
	route := []string{"if (appId === 'tubewatch') {", "window.AuraDesktopModules.loadAppScript('tubewatch')", "window.TubeWatchApp.render(contentEl(id), id,", "readonly: desktopReadonly(), confirmDialog, showContextMenu"}
	for file, markers := range map[string][]string{
		"js/desktop/core/menus-and-routing.js":    route,
		"js/desktop/core/desktop-foundation.js":   {"tubewatch: 'TubeWatchApp'"},
		"js/desktop/core/window-shell-runtime.js": {"tubewatch: { width: 1080, height: 720 }"},
		"js/desktop/bundles/main.bundle.js":       append([]string{"tubewatch: 'TubeWatchApp'", "tubewatch: { width: 1080, height: 720 }"}, route...),
	} {
		source := readDesktopAssetText(t, file)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Errorf("%s is missing %q (run npm run build:ui after editing the core files)", file, marker)
			}
		}
	}
}
