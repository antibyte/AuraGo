package desktop

import (
	"os"
	"path/filepath"
	"testing"
)

// Linux (unkernel) is a dev app shown only while the server reports the "unkernel" capability (unkernel.enabled and
// the virtual desktop on). Its icon is app-owned artwork (logo_path), like HomeDash's.
func TestBuiltinUnkernelAppRequiresItsCapability(t *testing.T) {
	app := testFindApp(t, BuiltinApps(), "unkernel")
	if app.Entry != "builtin://unkernel" || app.Name != "Linux (unkernel)" || app.Category != "dev" || app.Runtime != BuiltinRuntime {
		t.Fatalf("unkernel manifest = %+v", app)
	}
	if app.Icon != "unkernel" || app.Metadata["logo_path"] != "/img/desktop-icons/unkernel.svg" {
		t.Fatalf("unkernel icon = %q, metadata = %v", app.Icon, app.Metadata)
	}
	if len(app.Requires) != 1 || app.Requires[0] != "unkernel" {
		t.Fatalf("unkernel requires = %v, want [unkernel]", app.Requires)
	}
	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
		t.Fatalf("unkernel must be a visible, permanent builtin: %+v", app)
	}
	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{}); len(got) != 0 {
		t.Fatalf("without the capability the app must stay hidden: %+v", got)
	}
	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{"unkernel": true}); len(got) != 1 {
		t.Fatalf("with the capability the app must show: %+v", got)
	}
	if _, err := os.Stat(filepath.Join("..", "..", "ui", "img", "desktop-icons", "unkernel.svg")); err != nil {
		t.Fatalf("icon artwork missing: %v", err)
	}
}
