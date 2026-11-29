package desktop

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// TubeWatch is a media app without a capability gate. Its icon is app-owned artwork (logo_path), like HomeDash's,
// so it needs no entry in the themed icon sets; the SVG references nothing outside itself.
func TestBuiltinTubeWatchAppIsAMediaApp(t *testing.T) {
	app := testFindApp(t, BuiltinApps(), "tubewatch")
	if app.Entry != "builtin://tubewatch" || app.Name != "TubeWatch" || app.Category != "media" || app.Runtime != BuiltinRuntime {
		t.Fatalf("tubewatch manifest = %+v", app)
	}
	if app.Icon != "tubewatch" || app.Metadata["logo_path"] != "/img/desktop-icons/tubewatch.svg" || len(app.Requires) != 0 {
		t.Fatalf("tubewatch icon = %q, metadata = %v, requires = %v", app.Icon, app.Metadata, app.Requires)
	}
	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
		t.Fatalf("tubewatch must be a visible, permanent builtin: %+v", app)
	}
	svg, err := os.ReadFile(filepath.Join("..", "..", "ui", "img", "desktop-icons", "tubewatch.svg"))
	if err != nil {
		t.Fatalf("icon artwork missing: %v", err)
	}
	if s := string(svg); strings.Contains(s, "href=") || strings.Contains(s, "url(http") || !strings.Contains(s, `aria-label="TubeWatch"`) {
		t.Fatal("tubewatch.svg must be self-contained and labelled")
	}
}
