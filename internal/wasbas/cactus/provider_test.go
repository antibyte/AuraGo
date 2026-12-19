package cactus

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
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

// TestMediaInputChecks: a refused input is 93 "bad input" and never reaches the engine (the provider has no engine, so
// an input that passes the checks would fail with 92 "no engine" instead).
func TestMediaInputChecks(t *testing.T) {
	p := NewProvider(nil, nil)
	defer p.Close()
	ctx := context.Background()
	long := strings.Repeat("a", maxTextIn+1)
	pairs := strings.Repeat("\U0001F600", maxTextIn/2+1) // 2 UTF-16 units each
	for name, c := range map[string]struct {
		pcm        []float32
		lang, keys string
		ok         bool
	}{
		"nil":          {nil, "", "", false},
		"empty":        {[]float32{}, "", "", false},
		"one":          {[]float32{0}, "", "", true},
		"max":          {make([]float32, maxPCM), "", "", true},
		"over max":     {make([]float32, maxPCM+1), "", "", false},
		"text max":     {[]float32{0}, long[:maxTextIn], long[:maxTextIn], true},
		"language":     {[]float32{0}, long, "", false},
		"keywords":     {[]float32{0}, "", long, false},
		"surrogates":   {[]float32{0}, pairs, "", false},
		"language NUL": {[]float32{0}, "e\x00n", "", false},
		"keywords NUL": {[]float32{0}, "", "a\x00b", false},
	} {
		t.Run("transcribe "+name, func(t *testing.T) {
			_, err := p.Transcribe(ctx, c.pcm, c.lang, c.keys)
			if c.ok {
				wantAIError(t, err, 92, "no engine")
			} else {
				wantAIError(t, err, 93, "bad input")
			}
		})
	}
	px := func(w, h int) []byte { return make([]byte, w*h*3) }
	for name, c := range map[string]struct {
		rgb        []byte
		w, h       int
		opts, lang string
		ok         bool
	}{
		"one pixel":    {px(1, 1), 1, 1, "{}", "", true},
		"empty opts":   {px(1, 1), 1, 1, "", "", true},
		"max":          {px(512, 512), 512, 512, "{}", "", true},
		"wide":         {px(513, 1), 513, 1, "{}", "", false},
		"tall":         {px(1, 513), 1, 513, "{}", "", false},
		"zero width":   {nil, 0, 4, "{}", "", false},
		"zero height":  {nil, 4, 0, "{}", "", false},
		"negative":     {px(1, 1), -1, 1, "{}", "", false},
		"short":        {px(2, 2)[:11], 2, 2, "{}", "", false},
		"long":         {append(px(2, 2), 0), 2, 2, "{}", "", false},
		"nil":          {nil, 1, 1, "{}", "", false},
		"overflow":     {px(1, 1), 1 << 62, 1 << 62, "{}", "", false},
		"options":      {px(1, 1), 1, 1, long, "", false},
		"language":     {px(1, 1), 1, 1, "{}", long, false},
		"options NUL":  {px(1, 1), 1, 1, "{\x00}", "", false},
		"language NUL": {px(1, 1), 1, 1, "{}", "e\x00", false},
	} {
		t.Run("describe "+name, func(t *testing.T) {
			_, err := p.Describe(ctx, c.rgb, c.w, c.h, c.opts, c.lang)
			if c.ok {
				wantAIError(t, err, 92, "no engine")
			} else {
				wantAIError(t, err, 93, "bad input")
			}
		})
	}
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

// statusStore is a store whose Status is fixed.
type statusStore struct{ st models.Status }

func (s statusStore) Status(name string) models.Status   { return s.st }
func (s statusStore) Open(name string) (*os.File, error) { return nil, os.ErrNotExist }

// Reason names why a model is unavailable (C3, X9): missing, checksum, failed, no engine.
func TestReason(t *testing.T) {
	if !Supported() {
		t.Skip("engine needs amd64 or arm64")
	}
	wasm := readVendor(t, "cactus.wasm")
	want := func(p *Provider, reason string) {
		t.Helper()
		if got := p.Reason("whistle"); got != reason {
			t.Errorf("Reason = %q, want %q", got, reason)
		}
	}
	want(NewProvider(wasm, statusStore{models.Status{State: "missing"}}), "missing")
	want(NewProvider(wasm, statusStore{models.Status{State: "downloading"}}), "missing")
	want(NewProvider(wasm, statusStore{models.Status{State: "failed", Reason: "checksum"}}), "checksum")
	want(NewProvider(wasm, statusStore{models.Status{State: "failed", Reason: "network"}}), "failed")
	want(NewProvider(wasm, nil), "missing")
	bad := append([]byte(nil), wasm...)
	bad[0] ^= 1
	want(NewProvider(bad, statusStore{models.Status{State: "ready"}}), "no engine")
	// A model that failed to load keeps its own reason, whatever the store says.
	p := NewProvider(wasm, statusStore{models.Status{State: "ready"}})
	p.failed["whistle"], p.why["whistle"] = true, "checksum"
	p.failed["mirage"] = true
	want(p, "checksum")
	if got := p.Reason("mirage"); got != "failed" {
		t.Errorf("Reason(mirage) = %q, want failed", got)
	}
	p.Close()
	want(p, "no engine")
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
