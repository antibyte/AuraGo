package desktop

import (
	"context"
	"os"
	"strings"
	"testing"
)

// WasBas, the BASIC IDE, is a plain builtin developer app like ECalc: no capability gate, always listed, permanent. Its
// icon is app-owned artwork (logo_path), so it needs no entry in the themed icon sets.
func TestBuiltinWasBasAppIsAnAlwaysVisibleDeveloperApp(t *testing.T) {
	app := testFindApp(t, BuiltinApps(), "wasbas")
	if app.Entry != "builtin://wasbas" || app.Name != "WasBas" || app.Version != "1.0.0" || app.Category != "dev" || app.Runtime != BuiltinRuntime {
		t.Fatalf("wasbas manifest = %+v", app)
	}
	if strings.TrimSpace(app.Description) == "" {
		t.Fatal("wasbas needs a description for the start menu and the store")
	}
	if app.Icon != "wasbas" || app.Metadata["logo_path"] != "/img/desktop-icons/wasbas.svg" {
		t.Fatalf("wasbas icon = %q, metadata = %v; want the app-owned logo /img/desktop-icons/wasbas.svg", app.Icon, app.Metadata)
	}
	if len(app.Requires) != 0 {
		t.Fatalf("wasbas must not require a capability, requires = %v", app.Requires)
	}
	if !app.Builtin || !app.StartVisible || !app.DockVisible || app.Deletable || app.Internal {
		t.Fatalf("wasbas must be a visible, permanent builtin: %+v", app)
	}
	if got := FilterAvailableApps([]AppManifest{app}, staticCapabilities{}); len(got) != 1 {
		t.Fatalf("wasbas must show without any capability: %+v", got)
	}
}

// The logo is a small, self-contained 64x64 SVG: no script, no external reference.
func TestWasBasLogoIsSelfContained(t *testing.T) {
	raw, err := os.ReadFile("../../ui/img/desktop-icons/wasbas.svg")
	if err != nil {
		t.Fatalf("read the WasBas logo: %v", err)
	}
	icon := string(raw)
	if len(icon) >= 8192 {
		t.Errorf("the logo is %d bytes, want less than 8192", len(icon))
	}
	if !strings.HasPrefix(icon, "<svg ") || !strings.Contains(icon, `viewBox="0 0 64 64"`) {
		t.Errorf("the logo must start with <svg and use viewBox 0 0 64 64: %.120s", icon)
	}
	stripped := strings.Replace(icon, `xmlns="http://www.w3.org/2000/svg"`, "", 1)
	for _, bad := range []string{"<script", "href", "<image", "<foreignObject", "http"} {
		if strings.Contains(stripped, bad) {
			t.Errorf("the logo must not contain %q (only the SVG namespace may mention http)", bad)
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
