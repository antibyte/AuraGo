package desktop

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"testing"
)

func TestPreviousNasscadFingerprintRecognizesR3AndRetainsOlderEntries(t *testing.T) {
	cases := []struct {
		size int64
		hash string
	}{
		{8614083, "73b9cb8d74fb44e3a86043c506b6edec674f542e47af27446037191551acb9ef"},
		{7759708, "bbe2dc53f31647202bd07b5a3a5bcdf10b86a28e354c652d1c1720b2df6bed6a"},
		{7754487, "7e7247353ef97e526ea21cd19a23b0309b8697e1b5634a80ab3f9ae3cf3effb5"},
		{5881825, "4fe1d08665409f3a49092a726c79311ed6da723e1caa49f7b7f42efa2838a23c"},
		{6807784, "dbbde614e54acf02065d187e2839ccb14574bec46412af6ed4492914d5b4d691"},
		{6796343, "1e7d6f063aa0e4b2298dfcfe6adc8d1426c449ea2bae3ecf16f4b73214cadf7b"},
		{6790452, "c6fc94fb0ef2708fa2ce810e6103591ff31edd03a6fc4adc010aa20e85279090"},
	}
	for _, tc := range cases {
		if !matchesPreviousNasscadFingerprint(tc.size, tc.hash) {
			t.Errorf("known NASSCAD entry size %d was not recognized", tc.size)
		}
		if matchesPreviousNasscadFingerprint(tc.size, "wrong") || matchesPreviousNasscadFingerprint(tc.size+1, tc.hash) {
			t.Errorf("modified NASSCAD entry with original size %d qualified for upgrade", tc.size)
		}
	}
	for _, dir := range []string{
		nasscadDefaultDir + "/" + nasscadBundledBaseVersion,
		nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-r2",
		nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-r3",
		nasscadPreviousDir + "-r4",
	} {
		if !isNasscadUpgradeDir(dir) {
			t.Errorf("versioned NASSCAD directory %q was not recognized", dir)
		}
	}
	for _, dir := range []string{
		nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-r0",
		nasscadPreviousDir + "-r5",
		nasscadPreviousDir + "-r03",
		nasscadPreviousDir + "-r3/..",
		nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-r2-copy",
		nasscadDefaultDir + "/../other",
	} {
		if isNasscadUpgradeDir(dir) {
			t.Errorf("unrecognized NASSCAD directory %q was accepted", dir)
		}
	}
}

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
	if !bytes.Contains(data, []byte("globalThis._NASSCAD_MANIFOLD_WASM = {")) {
		t.Fatal("seeded nasscad index must include its Manifold worker source")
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
	if err := svc.seedNasscadAppLocked(ctx); err != nil {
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

func TestSeedNasscadKeepsSelectedEditedPriorEntry(t *testing.T) {
	for _, revision := range []string{"r2", "r3"} {
		t.Run(revision, func(t *testing.T) {
			dir := t.TempDir()
			root := filepath.Join(dir, "desktop")
			selectedDir := nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-" + revision
			defaultIndex := filepath.Join(root, nasscadDefaultDir, "index.html")
			selectedIndex := filepath.Join(root, selectedDir, "index.html")
			if err := os.MkdirAll(filepath.Dir(defaultIndex), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.MkdirAll(filepath.Dir(selectedIndex), 0o700); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(defaultIndex, []byte("edited default entry"), 0o600); err != nil {
				t.Fatal(err)
			}
			selectedBody := "edited " + revision + " entry"
			if err := os.WriteFile(selectedIndex, []byte(selectedBody), 0o600); err != nil {
				t.Fatal(err)
			}
			svc := testServiceWithConfig(t, Config{Enabled: true, WorkspaceDir: root, DBPath: filepath.Join(dir, "desktop.db"), MaxFileSizeMB: 20})
			const upgradeKey = "desktop_bundled_app_nasscad_upgrade_dir"
			if _, err := svc.db.ExecContext(context.Background(), `INSERT INTO desktop_meta(key, value) VALUES(?, ?)
				ON CONFLICT(key) DO UPDATE SET value = excluded.value`, upgradeKey, selectedDir); err != nil {
				t.Fatal(err)
			}
			svc.nasscadEntry = ""
			if err := svc.seedNasscadAppLocked(context.Background()); err != nil {
				t.Fatalf("seedNasscadAppLocked: %v", err)
			}
			want := selectedDir + "/index.html"
			if svc.nasscadEntry != want {
				t.Fatalf("selected NASSCAD entry %q, want edited %s entry %q", svc.nasscadEntry, revision, want)
			}
			if _, err := os.Stat(filepath.Join(root, nasscadUpgradeDir, "index.html")); !os.IsNotExist(err) {
				t.Fatalf("edited selected %s entry unexpectedly created %s: %v", revision, nasscadBundledVersion, err)
			}
			if data, err := os.ReadFile(selectedIndex); err != nil || string(data) != selectedBody {
				t.Fatalf("edited selected %s entry changed: %q, %v", revision, data, err)
			}
			if data, err := os.ReadFile(defaultIndex); err != nil || string(data) != "edited default entry" {
				t.Fatalf("default entry changed: %q, %v", data, err)
			}
		})
	}
}

func TestSeedNasscadUpgradesExactR3EntrySideBySide(t *testing.T) {
	useFullAssets(t)
	indexHTML, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/index.html")
	if err != nil {
		t.Fatalf("ReadFile NASSCAD index: %v", err)
	}
	current, err := buildMonolithicNasscadHTML(indexHTML, bundledAppAssets, "bundled_apps/nasscad")
	if err != nil {
		t.Fatalf("buildMonolithicNasscadHTML: %v", err)
	}
	newCatch := []byte("idbInit().catch(e=>{_sessionUndoNotice();_initWorker();nasLog('ERROR','IDB init: '+e.message);});")
	oldCatch := []byte("idbInit().catch(e=>{_sessionUndoNotice();nasLog('ERROR','IDB init: '+e.message);});")
	if bytes.Count(current, newCatch) != 1 {
		t.Fatal("expected exactly one NASSCAD IDB-failure worker initialization adapter")
	}
	r3Entry := bytes.Replace(current, newCatch, oldCatch, 1)
	r3Hash := sha256.Sum256(r3Entry)
	if !matchesPreviousNasscadFingerprint(int64(len(r3Entry)), hex.EncodeToString(r3Hash[:])) {
		t.Fatalf("reconstructed r3 entry is not recognized as the exact previous seed: size=%d", len(r3Entry))
	}

	dir := t.TempDir()
	root := filepath.Join(dir, "desktop")
	r3Dir := nasscadDefaultDir + "/" + nasscadBundledBaseVersion + "-r3"
	defaultIndex := filepath.Join(root, nasscadDefaultDir, "index.html")
	r3Index := filepath.Join(root, r3Dir, "index.html")
	if err := os.MkdirAll(filepath.Dir(defaultIndex), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(r3Index), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(defaultIndex, []byte("edited default entry"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(r3Index, r3Entry, 0o600); err != nil {
		t.Fatal(err)
	}
	svc := testServiceWithConfig(t, Config{Enabled: true, WorkspaceDir: root, DBPath: filepath.Join(dir, "desktop.db"), MaxFileSizeMB: 20})
	const upgradeKey = "desktop_bundled_app_nasscad_upgrade_dir"
	if _, err := svc.db.ExecContext(context.Background(), `INSERT INTO desktop_meta(key, value) VALUES(?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, upgradeKey, r3Dir); err != nil {
		t.Fatal(err)
	}
	svc.nasscadEntry = ""
	if err := svc.seedNasscadAppLocked(context.Background()); err != nil {
		t.Fatalf("seedNasscadAppLocked: %v", err)
	}
	want := nasscadUpgradeDir + "/index.html"
	if svc.nasscadEntry != want {
		t.Fatalf("selected NASSCAD entry %q, want side-by-side r4 %q", svc.nasscadEntry, want)
	}
	if data, err := os.ReadFile(r3Index); err != nil || !bytes.Equal(data, r3Entry) {
		t.Fatalf("previous r3 entry changed: same=%t, err=%v", bytes.Equal(data, r3Entry), err)
	}
	if _, err := os.Stat(filepath.Join(root, want)); err != nil {
		t.Fatalf("side-by-side r4 entry was not seeded: %v", err)
	}
	var selected string
	if err := svc.db.QueryRowContext(context.Background(), `SELECT value FROM desktop_meta WHERE key = ?`, upgradeKey).Scan(&selected); err != nil {
		t.Fatalf("read selected NASSCAD directory: %v", err)
	}
	if selected != nasscadUpgradeDir {
		t.Fatalf("selected NASSCAD directory %q, want %q", selected, nasscadUpgradeDir)
	}
}
