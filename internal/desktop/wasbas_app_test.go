package desktop

import (
	"context"
	"os"
	"strings"
	"testing"
)

// WasBas, the BASIC IDE, and the WasBas Handbook are plain builtin developer apps like ECalc: no capability gate,
// always listed, permanent. Their icons are app-owned artwork (logo_path), so they need no entry in the themed icon
// sets.
func TestBuiltinWasBasAppIsAnAlwaysVisibleDeveloperApp(t *testing.T) {
	for _, want := range []struct{ id, name string }{{"wasbas", "WasBas"}, {"wasbas-manual", "WasBas Handbook"}} {
		app := testFindApp(t, BuiltinApps(), want.id)
		if app.Entry != "builtin://"+want.id || app.Name != want.name || app.Version != "1.0.0" || app.Category != "dev" || app.Runtime != BuiltinRuntime {
			t.Fatalf("%s manifest = %+v", want.id, app)
		}
		if strings.TrimSpace(app.Description) == "" {
			t.Fatalf("%s needs a description for the start menu and the store", want.id)
		}
		if logo := "/img/desktop-icons/" + want.id + ".svg"; app.Icon != want.id || app.Metadata["logo_path"] != logo {
			t.Fatalf("%s icon = %q, metadata = %v; want the app-owned logo %s", want.id, app.Icon, app.Metadata, logo)
		}
		if len(app.Requires) != 0 {
			t.Fatalf("%s must not require a capability, requires = %v", want.id, app.Requires)
		}
		if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
			t.Fatalf("%s must be a visible, permanent builtin: %+v", want.id, app)
		}
		if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{}); len(got) != 1 {
			t.Fatalf("%s must show without any capability: %+v", want.id, got)
		}
	}
}

// The logos are small, self-contained 64x64 SVGs: no script, no external reference.
func TestWasBasLogoIsSelfContained(t *testing.T) {
	for _, name := range []string{"wasbas", "wasbas-manual"} {
		raw, err := os.ReadFile("../../ui/img/desktop-icons/" + name + ".svg")
		if err != nil {
			t.Fatalf("read the %s logo: %v", name, err)
		}
		icon := string(raw)
		if len(icon) >= 8192 {
			t.Errorf("the %s logo is %d bytes, want less than 8192", name, len(icon))
		}
		if !strings.HasPrefix(icon, "<svg ") || !strings.Contains(icon, `viewBox="0 0 64 64"`) {
			t.Errorf("the %s logo must start with <svg and use viewBox 0 0 64 64: %.120s", name, icon)
		}
		stripped := strings.Replace(icon, `xmlns="http://www.w3.org/2000/svg"`, "", 1)
		for _, bad := range []string{"<script", "href", "<image", "<foreignObject", "http"} {
			if strings.Contains(stripped, bad) {
				t.Errorf("the %s logo must not contain %q (only the SVG namespace may mention http)", name, bad)
			}
		}
	}
}

// A .bas file is plain text (P2-28): the desktop file route reads it like a .go or .py file, so the IDE can open the
// projects it creates and save them with a version.
func TestWasBasSourceFilesAreReadAsText(t *testing.T) {
	svc := testService(t)
	ctx := context.Background()
	path := "WasBas/Hello/src/main.bas"
	want := "' Hello\nPrint \"Hello, WasBas!\"\n"
	if _, err := svc.WriteFileBytesConditional(ctx, path, []byte(want), SourceUser, CheckNoteVersion("", true)); err != nil {
		t.Fatalf("create %s: %v", path, err)
	}
	got, entry, err := svc.ReadFile(ctx, path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	if got != want || entry.Name != "main.bas" {
		t.Fatalf("read %s = %q (entry %q), want %q", path, got, entry.Name, want)
	}
	if !isDesktopTextReadable("OLD.BAS") {
		t.Fatal("an upper-case .BAS name is not text-readable")
	}
}
