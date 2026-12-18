package cactus

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/tetratelabs/wazero/sys"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/models"
)

func wantAIError(t *testing.T, err error, code int, detail string) {
	t.Helper()
	var ae *interp.AIError
	if !errors.As(err, &ae) || ae.Code != code || ae.Detail != detail {
		t.Fatalf("error = %#v, want AIError{%d, %q}", err, code, detail)
	}
}

func TestSlotBusy(t *testing.T) {
	old := slotWait
	slotWait = 50 * time.Millisecond
	defer func() { slotWait = old }()
	ctx := context.Background()
	a := NewProvider(nil, nil)
	defer a.Close()
	a.mu.Lock()
	err := a.acquire(ctx)
	a.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	b := NewProvider(nil, nil)
	defer b.Close()
	_, err = b.Complete(ctx, "", "", "hi")
	wantAIError(t, err, 93, "busy")
	start := time.Now()
	_, err = b.Embed(ctx, "hi")
	wantAIError(t, err, 93, "busy")
	if time.Since(start) > 40*time.Millisecond {
		t.Errorf("the second call waited %v: busy is sticky", time.Since(start))
	}
	a.Close()
	c := NewProvider(nil, nil)
	defer c.Close()
	c.mu.Lock()
	err = c.acquire(ctx)
	c.mu.Unlock()
	if err != nil {
		t.Fatalf("a new provider after Close: %v", err)
	}
	// a context that ends while waiting
	d := NewProvider(nil, nil)
	dctx, cancel := context.WithCancel(ctx)
	cancel()
	d.mu.Lock()
	err = d.acquire(dctx)
	d.mu.Unlock()
	wantAIError(t, err, 93, "time limit")
}

func TestCloseIdempotent(t *testing.T) {
	ctx := context.Background()
	p := NewProvider(nil, nil)
	p.mu.Lock()
	if err := p.acquire(ctx); err != nil {
		t.Fatal(err)
	}
	p.mu.Unlock()
	p.Close()
	p.Close()
	if len(slot) != 0 {
		t.Fatal("Close did not release the slot")
	}
	_, err := p.Complete(ctx, "", "", "x")
	wantAIError(t, err, 93, "no engine")
	if p.Available("needle3") {
		t.Error("a closed provider is available")
	}
	NewProvider(nil, nil).Close() // never used
}

func TestUnbuiltMedia(t *testing.T) {
	p := NewProvider(nil, nil)
	defer p.Close()
	_, err := p.Transcribe(context.Background(), []float32{0}, "", "")
	wantAIError(t, err, 93, "not built")
	_, err = p.Describe(context.Background(), []byte{0, 0, 0}, 1, 1, "{}", "")
	wantAIError(t, err, 93, "not built")
}

type fakeStore struct {
	state string
	path  string
}

func (f fakeStore) Status(name string) models.Status {
	return models.Status{Name: name, State: f.state}
}
func (f fakeStore) Open(name string) (*os.File, error) {
	if f.path == "" {
		return nil, os.ErrNotExist
	}
	return os.Open(f.path)
}

func TestAvailable(t *testing.T) {
	if !Supported() {
		t.Skip("engine needs amd64 or arm64")
	}
	wasm := readVendor(t, "cactus.wasm")
	if p := NewProvider(wasm, fakeStore{state: "ready"}); !p.Available("needle3") {
		t.Error("ready model and pinned engine: not available")
	}
	if p := NewProvider(wasm, fakeStore{state: "missing"}); p.Available("needle3") {
		t.Error("missing model: available")
	}
	bad := append([]byte(nil), wasm...)
	bad[0] ^= 1
	if p := NewProvider(bad, fakeStore{state: "ready"}); p.Available("needle3") {
		t.Error("a changed engine: available")
	}
	if p := NewProvider(wasm, nil); p.Available("needle3") {
		t.Error("no store: available")
	}
}

// engineProvider makes a provider that has the pinned engine, in the interruptible mode.
func engineProvider(t *testing.T, st Store, o Options) *Provider {
	t.Helper()
	if !Supported() {
		t.Skip("engine needs amd64 or arm64")
	}
	p := NewProviderWith(readVendor(t, "cactus.wasm"), st, o)
	t.Cleanup(p.Close)
	return p
}

// TestLoadRefusesWrongBytes: a model file whose hash differs is never loaded; one that matches the pin but is not a
// model is refused by the engine and marked failed.
func TestLoadRefusesWrongBytes(t *testing.T) {
	file := filepath.Join(t.TempDir(), "m.cact")
	data := []byte("not a model")
	if err := os.WriteFile(file, data, 0o600); err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(data)
	old := lookup
	defer func() { lookup = old }()
	pin := models.Model{Name: "needle3", Size: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}
	lookup = func(string) (models.Model, bool) { return pin, true }
	noop := func(context.Context, *instance) error { return nil }
	ctx := context.Background()

	p := engineProvider(t, fakeStore{state: "ready", path: file}, Options{NoInterrupt: true})
	pin.SHA256 = hex.EncodeToString(make([]byte, 32))
	wantAIError(t, p.run(ctx, "needle3", noop), 92, "checksum")
	if !p.failed["needle3"] || p.inst.loaded["needle3"] {
		t.Error("a model with the wrong hash was kept")
	}
	wantAIError(t, p.run(ctx, "needle3", noop), 92, "failed")
	p.Close() // the engine slot is one per process

	q := engineProvider(t, fakeStore{state: "ready", path: file}, Options{})
	pin.SHA256 = hex.EncodeToString(sum[:])
	err := q.run(ctx, "needle3", noop)
	wantAIError(t, err, 92, "failed") // measured: the engine refuses the bytes with a negative code
	q.Close()

	r := engineProvider(t, fakeStore{state: "ready"}, Options{})
	wantAIError(t, r.run(ctx, "needle3", noop), 92, "missing")
}

// TestAbortClosesAndRestarts: a trap in the engine closes the instance (wazero leaves it open after a host panic),
// restarts it, and the third abort in a row stops the provider.
func TestAbortClosesAndRestarts(t *testing.T) {
	p := engineProvider(t, nil, Options{})
	ctx := context.Background()
	var old *instance
	trap := func(ctx context.Context, in *instance) error {
		old = in
		_, err := in.call(ctx, xFree, 0x7ffffff0) // far outside the 512 MiB memory
		if err == nil {
			t.Error("free of a wild pointer did not fail")
		}
		return err
	}
	for i := 1; i <= 2; i++ {
		err := p.run(ctx, "", trap)
		wantAIError(t, err, 93, "engine restarted")
		if !old.mod.IsClosed() {
			t.Errorf("abort %d: the old instance is still open", i)
		}
		if p.inst == nil || p.inst == old || p.inst.mod.IsClosed() || p.aborts != i {
			t.Errorf("abort %d: instance %v aborts %d", i, p.inst, p.aborts)
		}
	}
	wantAIError(t, p.run(ctx, "", trap), 93, "engine stopped after repeated failures")
	if !old.mod.IsClosed() || p.inst != nil {
		t.Error("the stopped provider keeps an instance")
	}
	wantAIError(t, p.run(ctx, "", trap), 93, "engine stopped after repeated failures")
	p.Close()
	// A finished call in between resets the streak.
	q := engineProvider(t, nil, Options{NoInterrupt: true})
	for i := 0; i < 5; i++ {
		wantAIError(t, q.run(ctx, "", trap), 93, "engine restarted")
		if err := q.run(ctx, "", func(ctx context.Context, in *instance) error { _, err := in.malloc(ctx, 64); return err }); err != nil {
			t.Fatal(err)
		}
	}
}

func TestClassifyTimeout(t *testing.T) {
	p := engineProvider(t, nil, Options{})
	ctx := context.Background()
	if err := p.run(ctx, "", func(context.Context, *instance) error { return nil }); err != nil {
		t.Fatal(err)
	}
	old := p.inst
	deadline := &callError{what: "E", err: sys.NewExitError(sys.ExitCodeDeadlineExceeded)}
	wantAIError(t, p.classify(ctx, deadline), 93, "time limit")
	if p.inst != nil || p.aborts != 0 || !old.dead {
		t.Errorf("deadline: instance %v aborts %d", p.inst, p.aborts)
	}
	cancelled := &callError{what: "E", err: sys.NewExitError(sys.ExitCodeContextCanceled)}
	wantAIError(t, p.classify(ctx, cancelled), 93, "time limit")
	// a context that was done before the call leaves the instance alone
	if err := p.run(ctx, "", func(context.Context, *instance) error { return nil }); err != nil {
		t.Fatal(err)
	}
	live := p.inst
	dead, cancel := context.WithCancel(ctx)
	cancel()
	wantAIError(t, p.run(dead, "", func(ctx context.Context, in *instance) error {
		_, err := in.call(ctx, xMalloc, 8)
		return err
	}), 93, "time limit")
	if p.inst != live || live.mod.IsClosed() {
		t.Error("a call refused before it ran must not cost the instance")
	}
}

func TestPanicNeverEscapes(t *testing.T) {
	p := engineProvider(t, nil, Options{NoInterrupt: true})
	err := p.run(context.Background(), "", func(context.Context, *instance) error { panic("boom") })
	var ae *interp.AIError
	if !errors.As(err, &ae) || ae.Code != 93 {
		t.Fatalf("panic in a call: %v", err)
	}
	if p.mu.TryLock() {
		p.mu.Unlock()
	} else {
		t.Error("the provider stays locked after a panic")
	}
}
