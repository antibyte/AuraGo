package agent

import (
	"context"
	"io"
	"log/slog"
	"path/filepath"
	"sync/atomic"
	"testing"

	"aurago/internal/security"
)

func TestMaintenanceAsksForTheCurrentGuardianInEveryRun(t *testing.T) {
	var asked atomic.Int32
	cfg := maintenanceControllerTestConfig(false)
	cfg.CircuitBreaker.MaintenanceTimeoutMinutes = 1
	cfg.Directories.PromptsDir = filepath.Join(t.TempDir(), "missing-prompts")
	controller := newMaintenanceController(context.Background(), cfg, MaintenanceControllerDependencies{
		Logger:   slog.New(slog.NewTextHandler(io.Discard, nil)),
		Guardian: func() *security.LLMGuardian { asked.Add(1); return nil },
	}, maintenanceControllerOptions{})
	defer controller.Stop(context.Background())

	controller.inner.run(context.Background(), cfg)
	controller.inner.run(context.Background(), cfg)

	if got := asked.Load(); got != 2 {
		t.Fatalf("guardian source asked %d times in two runs, want 2", got)
	}
}
