package desktop

import (
	"bytes"
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestSeedNasscadBundledAppWritesWorkspaceEntry(t *testing.T) {
	useFullAssets(t)
	root := filepath.Join(t.TempDir(), "workspace")
	dbPath := filepath.Join(t.TempDir(), "desktop.db")
	svc := testServiceWithConfig(t, Config{
		Enabled:       true,
		WorkspaceDir:  root,
		DBPath:        dbPath,
		MaxFileSizeMB: 20,
	})
	ctx := context.Background()

	appPath, err := svc.ResolvePath("Apps/nasscad/index.html")
	if err != nil {
		t.Fatalf("ResolvePath: %v", err)
	}
	data, err := os.ReadFile(appPath)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if !bytesContainsNasscadMonolithMarkers(data) {
		t.Fatal("seeded nasscad index is not monolithic")
	}
	if !bytes.Contains(data, []byte("NASSCAD V4.7.0")) {
		t.Fatal("seeded nasscad index should contain NASSCAD V4.7.0")
	}
	if nasscadExternalScriptPattern.Match(data) {
		t.Fatal("seeded nasscad index still contains external script tags")
	}
	for name, minSize := range map[string]int64{
		"nasscad_occt_wasm.js":          10_000_000,
		"opencascade.wasm.wasm":         65_000_000,
		"nasscad-manifold-wasm.js":      500_000,
		"nasscad-ifc-wasm.js":           1_000_000,
		"web-ifc-api-iife.js":           100_000,
		"nass-demo-engine.js":           100,
		"nass-demo-solar.js":            100,
		"nasscad_user_manual.html":      100,
		"nasscript_doc.html":            100,
		"nassscript-engine-preview.png": 100,
		"solar-system-snapshot.png":     100,
		"LICENSE":                       100,
		"THIRD-PARTY.md":                100,
		"web-ifc-LICENSE.md":            100,
		"occt-import-js.js":             100,
		"SOURCE.md":                     100,
		"openscad-wasm-build.zip":       100_000,
		"nasscad-openscad-worker.js":    10_000_000,
		"nasscad-openscad-examples.js":  500_000,
		"license.html":                  100,
		"NASSCAD_User_Manual_EN.pdf":    100_000,
	} {
		info, err := os.Stat(filepath.Join(root, "Apps", "nasscad", name))
		if err != nil {
			t.Fatalf("stat seeded nasscad asset %s: %v", name, err)
		}
		if info.Size() < minSize {
			t.Fatalf("seeded nasscad asset %s looks too small: %d", name, info.Size())
		}
	}

	if err := svc.seedBundledBuiltinAppsLocked(ctx); err != nil {
		t.Fatalf("second seedBundledBuiltinAppsLocked: %v", err)
	}
}

func TestNasscadSideBySidePreservesWorkspace(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	root := filepath.Join(dir, "desktop")
	appDir := filepath.Join(root, "Apps", "nasscad")
	if err := os.MkdirAll(appDir, 0700); err != nil {
		t.Fatal(err)
	}
	// An edited entry with the size of the previous release is still user-owned.
	original := bytes.Repeat([]byte("x"), 6807784)
	index := filepath.Join(appDir, "index.html")
	if err := os.WriteFile(index, original, 0600); err != nil {
		t.Fatal(err)
	}
	svc := testServiceWithConfig(t, Config{Enabled: true, WorkspaceDir: root, DBPath: filepath.Join(dir, "desktop.db"), MaxFileSizeMB: 20})
	if svc.nasscadEntry != "" {
		t.Fatal("size alone selected a managed upgrade")
	}
	if err := svc.seedNasscadDirLocked(ctx, nasscadUpgradeDir); err != nil {
		t.Fatal(err)
	}
	boot, err := svc.Bootstrap(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := nasscadUpgradeDir + "/index.html"
	if got := testFindApp(t, boot.BuiltinApps, "nasscad").Metadata["workspace_entry"]; got != want {
		t.Fatalf("workspace entry %q, want %q", got, want)
	}
	if _, err := os.Stat(filepath.Join(root, nasscadUpgradeDir, "nasscad-openscad-worker.js")); err != nil {
		t.Fatal(err)
	}
	if data, err := os.ReadFile(index); err != nil || !bytes.Equal(data, original) {
		t.Fatal("original workspace changed", err)
	}
	if err := os.WriteFile(filepath.Join(root, want), []byte("edited CAD"), 0600); err != nil {
		t.Fatal(err)
	}
	svc.nasscadEntry = ""
	if err := svc.seedNasscadDirLocked(ctx, nasscadUpgradeDir); err != nil {
		t.Fatal(err)
	}
	if svc.nasscadEntry != want {
		t.Fatal("managed installation not selected on restart")
	}
	if data, err := os.ReadFile(filepath.Join(root, want)); err != nil || string(data) != "edited CAD" {
		t.Fatal("edited side-by-side installation replaced", err)
	}
}

func TestNasscadUpgradePreservesEditedManagedEntry(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "desktop")
	previous := nasscadPreviousDir + "/index.html"
	index := filepath.Join(root, previous)
	if err := os.MkdirAll(filepath.Dir(index), 0o700); err != nil {
		t.Fatal(err)
	}
	// The size matches the first 4.7.0 release but the content was edited.
	original := bytes.Repeat([]byte("x"), 7754487)
	if err := os.WriteFile(index, original, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, nasscadDefaultDir, "index.html"), []byte("first entry"), 0o600); err != nil {
		t.Fatal(err)
	}
	svc := testServiceWithConfig(t, Config{Enabled: true, WorkspaceDir: root, DBPath: filepath.Join(dir, "desktop.db")})
	ctx := context.Background()
	if _, err := svc.db.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES(?, ?)`, nasscadUpgradeKey, nasscadPreviousDir); err != nil {
		t.Fatal(err)
	}
	if err := svc.seedNasscadUpgradeLocked(ctx); err != nil {
		t.Fatal(err)
	}
	if svc.nasscadEntry != previous {
		t.Fatalf("edited entry no longer selected: %q", svc.nasscadEntry)
	}
	if _, err := os.Lstat(filepath.Join(root, nasscadUpgradeDir)); !os.IsNotExist(err) {
		t.Fatalf("unexpected upgrade directory: %v", err)
	}
	if data, err := os.ReadFile(index); err != nil || !bytes.Equal(data, original) {
		t.Fatal("edited managed entry changed", err)
	}
}

func TestNasscadUpgradeAvoidsExistingProject(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "desktop")
	dest := filepath.Join(root, nasscadUpgradeDir)
	if err := os.MkdirAll(dest, 0o700); err != nil {
		t.Fatal(err)
	}
	index := filepath.Join(root, nasscadDefaultDir, "index.html")
	if err := os.WriteFile(index, []byte("my app"), 0o600); err != nil {
		t.Fatal(err)
	}
	svc := testServiceWithConfig(t, Config{Enabled: true, WorkspaceDir: root, DBPath: filepath.Join(dir, "desktop.db")})
	for _, name := range []string{"nasscad-openscad-worker.js", "index.html"} {
		if err := os.WriteFile(filepath.Join(dest, name), []byte("my project"), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := svc.seedNasscadDirLocked(context.Background(), nasscadUpgradeDir); err != nil {
			t.Fatal(err)
		}
		if svc.nasscadEntry != "" {
			t.Fatalf("selected a user-owned directory containing %s", name)
		}
		if _, err := os.Stat(filepath.Join(dest, "license.html")); !os.IsNotExist(err) {
			t.Fatalf("unexpected install in user project: %v", err)
		}
	}
}
