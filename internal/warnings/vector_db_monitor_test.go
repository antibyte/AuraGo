package warnings

import (
	"io"
	"log/slog"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
)

type fakeVectorDBHealth struct {
	ready    bool
	disabled bool
}

func (f *fakeVectorDBHealth) IsReady() bool    { return f.ready }
func (f *fakeVectorDBHealth) IsDisabled() bool { return f.disabled }

func TestVectorDBMonitor_EmitsWarningWhenValidationFails(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "openai"
	vdb := &fakeVectorDBHealth{ready: true, disabled: true}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	NewVectorDBMonitor(reg, cfg, vdb, logger).Start()
	time.Sleep(50 * time.Millisecond)

	total, _ := reg.Count()
	if total != 1 {
		t.Fatalf("expected 1 warning, got %d", total)
	}
	w := reg.Warnings()[0]
	if w.ID != "vectordb_validation_failed" {
		t.Fatalf("warning id = %q, want vectordb_validation_failed", w.ID)
	}
	if w.Severity != SeverityWarning {
		t.Fatalf("severity = %q, want %q", w.Severity, SeverityWarning)
	}
}

func TestVectorDBMonitor_SkipsWhenEmbeddingsHealthy(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "openai"
	vdb := &fakeVectorDBHealth{ready: true, disabled: false}

	NewVectorDBMonitor(reg, cfg, vdb, nil).Start()
	time.Sleep(50 * time.Millisecond)

	total, _ := reg.Count()
	if total != 0 {
		t.Fatalf("expected 0 warnings, got %d", total)
	}
}

func TestVectorDBMonitor_SkipsWhenEmbeddingsDisabledInConfig(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "disabled"
	vdb := &fakeVectorDBHealth{ready: true, disabled: true}

	NewVectorDBMonitor(reg, cfg, vdb, nil).Start()
	time.Sleep(50 * time.Millisecond)

	total, _ := reg.Count()
	if total != 0 {
		t.Fatalf("expected monitor to skip config-disabled embeddings, got %d warnings", total)
	}
}

func TestWaitUntilVectorDBReady_BlocksUntilReady(t *testing.T) {
	vdb := &fakeVectorDBHealth{ready: false}
	done := make(chan struct{})
	go func() {
		waitUntilVectorDBReady(vdb)
		close(done)
	}()

	select {
	case <-done:
		t.Fatal("waitUntilVectorDBReady returned before VectorDB became ready")
	case <-time.After(50 * time.Millisecond):
	}

	vdb.ready = true
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("waitUntilVectorDBReady did not return after VectorDB became ready")
	}
}

func TestWatchVectorDBRecovery_ClearsWarningOnSuccess(t *testing.T) {
	reg := NewRegistry()
	reg.Add(Warning{
		ID:       "vectordb_validation_failed",
		Severity: SeverityWarning,
		Title:    "stale",
	})
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "openai"

	vdb := &fakeVectorDBHealth{ready: false, disabled: false}
	WatchVectorDBRecovery(reg, cfg, vdb, nil)

	time.Sleep(50 * time.Millisecond)
	vdb.ready = true

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		found := false
		for _, w := range reg.Warnings() {
			if w.ID == "vectordb_validation_failed" {
				found = true
				break
			}
		}
		if !found {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	for _, w := range reg.Warnings() {
		if w.ID == "vectordb_validation_failed" {
			t.Fatal("expected vectordb_validation_failed to be cleared after successful recovery")
		}
	}
}

func TestWatchVectorDBRecovery_KeepsWarningWhenValidationFails(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "openai"
	vdb := &fakeVectorDBHealth{ready: true, disabled: true}

	WatchVectorDBRecovery(reg, cfg, vdb, nil)
	time.Sleep(100 * time.Millisecond)

	found := false
	for _, w := range reg.Warnings() {
		if w.ID == "vectordb_validation_failed" {
			found = true
			break
		}
	}
	if !found {
		t.Fatal("expected vectordb_validation_failed when recovery validation fails")
	}
}

func TestVectorDBRecoveryCoordinatorStaleWatchIgnored(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "openai"

	coord := NewVectorDBRecoveryCoordinator()
	vdb1 := &fakeVectorDBHealth{ready: false, disabled: true}
	vdb2 := &fakeVectorDBHealth{ready: true, disabled: false}

	coord.Watch(reg, cfg, vdb1, nil)
	coord.Watch(reg, cfg, vdb2, nil)

	vdb1.ready = true
	time.Sleep(100 * time.Millisecond)

	for _, w := range reg.Warnings() {
		if w.ID == "vectordb_validation_failed" {
			t.Fatal("stale recovery watch must not register warning for replaced VectorDB")
		}
	}
}

func TestCheckVectorDBDisabled_ConfigDisabled(t *testing.T) {
	reg := NewRegistry()
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "disabled"

	checkVectorDBDisabled(reg, cfg, nil)

	total, _ := reg.Count()
	if total != 1 {
		t.Fatalf("expected 1 warning, got %d", total)
	}
	if reg.Warnings()[0].ID != "vectordb_disabled" {
		t.Fatalf("id = %q, want vectordb_disabled", reg.Warnings()[0].ID)
	}
}

type recoveringVectorDBHealth struct{ disabled atomic.Bool }

func (f *recoveringVectorDBHealth) IsReady() bool    { return true }
func (f *recoveringVectorDBHealth) IsDisabled() bool { return f.disabled.Load() }

func TestVectorDBMonitor_RemovesWarningAfterRecovery(t *testing.T) {
	done := make(chan struct{})
	reg := NewRegistry()
	vdb := &recoveringVectorDBHealth{}
	vdb.disabled.Store(true)

	go func() {
		defer close(done)
		watchVectorDBHealth(reg, vdb, slog.New(slog.NewTextHandler(io.Discard, nil)), 5*time.Millisecond, func() bool { return false })
	}()
	t.Cleanup(func() {
		vdb.disabled.Store(false)
		<-done
	})

	deadline := time.Now().Add(10 * time.Second)
	for total, _ := reg.Count(); total != 1; total, _ = reg.Count() {
		if time.Now().After(deadline) {
			t.Fatal("warning was not registered")
		}
		time.Sleep(5 * time.Millisecond)
	}
	vdb.disabled.Store(false)
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("watch did not end after recovery")
	}
	if total, _ := reg.Count(); total != 0 {
		t.Fatalf("warning left after recovery: %d", total)
	}
}

func TestVectorDBRecoveryWatchRemovesTheDisabledWarning(t *testing.T) {
	cfg := &config.Config{}
	cfg.Embeddings.Provider = "disabled"
	reg := NewRegistry()
	checkVectorDBDisabled(reg, cfg, nil)
	if total, _ := reg.Count(); total != 1 {
		t.Fatalf("expected the disabled warning, got %d warnings", total)
	}
	vdb := &fakeVectorDBHealth{ready: true}

	NewVectorDBRecoveryCoordinator().Watch(reg, cfg, vdb, nil)
	if total, _ := reg.Count(); total != 1 {
		t.Fatalf("warning removed while the provider is disabled, got %d warnings", total)
	}

	configured := &config.Config{}
	configured.Embeddings.Provider = "openai"
	NewVectorDBRecoveryCoordinator().Watch(reg, configured, vdb, nil)
	if total, _ := reg.Count(); total != 0 {
		t.Fatalf("outdated warning left: %+v", reg.Warnings())
	}
}
