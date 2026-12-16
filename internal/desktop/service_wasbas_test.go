package desktop

import (
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestWasBasAppPersistence(t *testing.T) {
	ctx := t.Context()
	s := testService(t)
	cfg, keys := s.Config(), s.integritySecrets
	name := "Tischuhr"
	payload := []byte(`{"version":1}`)
	id, err := s.InstallWasBasApp(ctx, name, WasBasInstallation{}, payload)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.AddDesktopAppShortcut(ctx, id, SourceUser); err != nil {
		t.Fatal(err)
	}
	_ = s.Close() // The test service has no Docker backend for optional container cleanup.
	next, err := NewService(cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer next.Close()
	next.SetIntegritySecretStore(keys)
	if err := next.Init(ctx); err != nil {
		t.Fatal(err)
	}
	boot, err := next.Bootstrap(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.ContainsFunc(boot.InstalledApps, func(a AppManifest) bool {
		return a.ID == id && a.Icon == "run" && a.StartVisible && a.Deletable && !a.Builtin && a.Runtime == wasBasRuntime && a.Health == "" && len(a.Permissions) == 0
	}) || !slices.ContainsFunc(boot.Shortcuts, func(sc Shortcut) bool { return sc.TargetID == id && sc.Name == name && sc.Icon == "run" }) {
		t.Fatal("missing installed app or shortcut after restart")
	}
	got, err := next.ReadWasBasApp(ctx, id)
	if err != nil || string(got) != string(payload) {
		t.Fatalf("restart read failed: %v", err)
	}
	target, err := next.WasBasTarget(ctx, name)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := next.InstallWasBasApp(ctx, name, WasBasInstallation{ID: id, Revision: "stale"}, payload); !errors.Is(err, ErrWasBasConflict) {
		t.Fatalf("unexpected stale update: %v", err)
	}
	if _, err := next.InstallWasBasApp(ctx, name, WasBasInstallation{}, payload); !errors.Is(err, ErrWasBasConflict) {
		t.Fatalf("unconfirmed replacement: %v", err)
	}
	extra := filepath.Join(cfg.WorkspaceDir, "Apps", id, "user.txt")
	if err := os.WriteFile(extra, []byte("keep"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := next.InstallWasBasApp(ctx, name, target, payload); !errors.Is(err, ErrWasBasConflict) {
		t.Fatalf("update would remove unrelated files: %v", err)
	}
	if _, err := os.Stat(extra); err != nil {
		t.Fatal(err)
	}
	if err := next.DeleteApp(ctx, id, SourceUser); err != nil {
		t.Fatal(err)
	}
	other, err := next.InstallWasBasApp(ctx, name, WasBasInstallation{}, payload)
	if err != nil || other == id {
		t.Fatalf("uninstall must detach user data: %v", err)
	}
	if err := next.InstallApp(ctx, AppManifest{ID: "custom", Runtime: wasBasRuntime, Entry: "index.html", Name: "Imposter"}, map[string]string{"index.html": "test"}, SourceUser); err == nil {
		t.Fatal("reserved runtime accepted for a generic app")
	}
}
