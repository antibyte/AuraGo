package desktop

import (
	"context"
	"path/filepath"
	"testing"
)

func TestCodeStudioHistorySetting(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	svc, err := NewService(Config{Enabled: true, WorkspaceDir: filepath.Join(t.TempDir(), "workspace"), DBPath: filepath.Join(t.TempDir(), "desktop.db")})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = svc.Close() })
	expect := func(want bool) {
		t.Helper()
		if got, err := svc.CodeStudioHistoryEnabled(ctx); err != nil || got != want {
			t.Fatalf("enabled = %v, %v, want %v", got, err, want)
		}
	}
	expect(true)
	for value, want := range map[string]bool{"false": false, "true": true} {
		if err := svc.SetSetting(ctx, CodeStudioHistorySetting, value, "test"); err != nil {
			t.Fatal(err)
		}
		expect(want)
	}
	if err := svc.SetSetting(ctx, CodeStudioHistorySetting, "maybe", "test"); err == nil {
		t.Fatal("a value other than true and false was stored")
	}
}
