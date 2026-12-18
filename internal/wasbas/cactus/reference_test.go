package cactus

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/models"
)

// referenceFile is internal/wasbas/testdata/ai/reference.json, written by scripts/wasbas/ai-reference.mjs.
type referenceFile struct {
	Q1 struct {
		System    string `json:"system"`
		Tools     string `json:"tools"`
		Text      string `json:"text"`
		Canonical string `json:"canonical"`
	} `json:"q1"`
	Anchors []struct {
		Text string `json:"text"`
		Dim  int    `json:"dim"`
		B64  string `json:"b64"`
	} `json:"anchors"`
}

// badTools holds an invalid trigger pattern: cactus_init throws a C++ exception, which aborts (same as ai-reference.mjs).
const badTools = `[{"name":"x","description":"x","parameters":{"type":"object","properties":{},"required":[]},"triggers":["\\b(open"]}]`

// firstDiff describes the first differing position of two strings.
func firstDiff(got, want string) string {
	n := len(got)
	if len(want) < n {
		n = len(want)
	}
	for i := 0; i < n; i++ {
		if got[i] != want[i] {
			lo := i - 30
			if lo < 0 {
				lo = 0
			}
			hi := i + 30
			return fmt.Sprintf("first difference at byte %d: got ...%q... want ...%q...", i, got[lo:min(hi, len(got))], want[lo:min(hi, len(want))])
		}
	}
	return fmt.Sprintf("one is a prefix of the other: got %d bytes, want %d bytes", len(got), len(want))
}

func cosine(a, b []float32) float64 {
	var dot, na, nb float64
	for i := range a {
		dot += float64(a[i]) * float64(b[i])
		na += float64(a[i]) * float64(a[i])
		nb += float64(b[i]) * float64(b[i])
	}
	return dot / (math.Sqrt(na) * math.Sqrt(nb))
}

// timingLog collects the labelled millisecond values of the timing subtest.
type timingLog struct {
	t    *testing.T
	rows []string
}

func (l *timingLog) add(mode, what string, d time.Duration) {
	row := fmt.Sprintf("%-12s %-24s %8d ms", mode, what, d.Milliseconds())
	l.rows = append(l.rows, row)
	l.t.Log(row)
}

func ms(f func()) time.Duration {
	t0 := time.Now()
	f()
	return time.Since(t0)
}

// TestReferenceModels compares the Go engine with the answers the Node reference recorded. It needs the real model
// files: set WASBAS_AI_MODELS to the directory that holds them. WASBAS_AI_TIMINGS names a file that the timings are
// appended to.
func TestReferenceModels(t *testing.T) {
	dir := os.Getenv("WASBAS_AI_MODELS")
	if dir == "" {
		t.Skip("WASBAS_AI_MODELS is not set")
	}
	if !Supported() {
		t.Skip("engine needs amd64 or arm64")
	}
	store := models.NewStore(dir, func(context.Context, string) (io.ReadCloser, error) {
		return nil, errors.New("no downloads in tests")
	})
	wasm := readVendor(t, "cactus.wasm")
	raw, err := os.ReadFile(filepath.Join("..", "testdata", "ai", "reference.json"))
	if err != nil {
		t.Fatal(err)
	}
	var ref referenceFile
	if err := json.Unmarshal(raw, &ref); err != nil {
		t.Fatal(err)
	}
	if st := store.Status("needle3"); st.State != "ready" {
		t.Skipf("needle3 is not ready in %s: %+v", dir, st)
	}
	ctx := context.Background()
	q1 := func(p *Provider) (string, error) { return p.Complete(ctx, ref.Q1.System, ref.Q1.Tools, ref.Q1.Text) }
	wantQ1 := func(t *testing.T, p *Provider) {
		t.Helper()
		got, err := q1(p)
		if err != nil {
			t.Fatalf("Q1: %v", err)
		}
		if got != ref.Q1.Canonical {
			t.Fatalf("Q1 differs from the reference: %s", firstDiff(got, ref.Q1.Canonical))
		}
	}
	noop := func(context.Context, *instance) error { return nil }

	// Timings come first: the first compile of each mode happens once per process.
	t.Run("timings", func(t *testing.T) {
		l := &timingLog{t: t}
		for _, mode := range []struct {
			name string
			o    Options
		}{{"nointerrupt", Options{NoInterrupt: true}}, {"interruptible", Options{}}} {
			var cerr error
			l.add(mode.name, "first compile", ms(func() { _, _, cerr = compiled(wasm, mode.o.NoInterrupt) }))
			if cerr != nil {
				t.Fatal(cerr)
			}
			p := NewProviderWith(wasm, store, mode.o)
			var rerr error
			l.add(mode.name, "instantiate", ms(func() { rerr = p.run(ctx, "", noop) }))
			if rerr != nil {
				p.Close()
				t.Fatalf("%s instantiate: %v", mode.name, rerr)
			}
			l.add(mode.name, "load needle3", ms(func() { rerr = p.run(ctx, "needle3", noop) }))
			if rerr != nil {
				p.Close()
				t.Fatalf("%s load: %v", mode.name, rerr)
			}
			l.add(mode.name, "init", ms(func() {
				rerr = p.run(ctx, "needle3", func(ctx context.Context, in *instance) error {
					a, err := in.putString(ctx, ref.Q1.System)
					if err != nil {
						return err
					}
					b, err := in.putString(ctx, ref.Q1.Tools)
					if err != nil {
						return err
					}
					r, err := in.call(ctx, xInit, uint64(a), uint64(b), 0)
					if err != nil {
						return err
					}
					if i32(r) < 0 {
						return aiErr(93, "init failed")
					}
					in.initKey = ref.Q1.System + "\x00" + ref.Q1.Tools
					return nil
				})
			}))
			if rerr != nil {
				p.Close()
				t.Fatalf("%s init: %v", mode.name, rerr)
			}
			for i, label := range []string{"Q1 first", "Q1 second"} {
				var got string
				l.add(mode.name, label, ms(func() { got, rerr = q1(p) }))
				if rerr != nil {
					p.Close()
					t.Fatalf("%s %s: %v", mode.name, label, rerr)
				}
				if got != ref.Q1.Canonical {
					p.Close()
					t.Fatalf("%s %s (%d): Q1 differs: %s", mode.name, label, i, firstDiff(got, ref.Q1.Canonical))
				}
			}
			l.add(mode.name, "embed", ms(func() { _, rerr = p.Embed(ctx, ref.Anchors[0].Text) }))
			if rerr != nil {
				p.Close()
				t.Fatalf("%s embed: %v", mode.name, rerr)
			}
			p.Close()
		}
		if path := os.Getenv("WASBAS_AI_TIMINGS"); path != "" {
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatal(err)
			}
			f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			fmt.Fprintf(f, "# %s GOMAXPROCS=%d NumCPU=%d\n%s\n\n", time.Now().Format(time.RFC3339), runtime.GOMAXPROCS(0), runtime.NumCPU(), strings.Join(l.rows, "\n"))
		}
	})

	// The byte comparisons run in NoInterrupt mode on one provider.
	p := NewProviderWith(wasm, store, Options{NoInterrupt: true})
	defer p.Close()

	t.Run("q1", func(t *testing.T) { wantQ1(t, p) })

	t.Run("anchors", func(t *testing.T) {
		min := 2.0
		for i, a := range ref.Anchors {
			b, err := base64.StdEncoding.DecodeString(a.B64)
			if err != nil || len(b) != a.Dim*4 {
				t.Fatalf("anchor %d: stored vector is not %d float32 values", i, a.Dim)
			}
			want := make([]float32, a.Dim)
			for j := range want {
				want[j] = math.Float32frombits(binary.LittleEndian.Uint32(b[j*4:]))
			}
			got, err := p.Embed(ctx, a.Text)
			if err != nil {
				t.Fatalf("anchor %d: %v", i, err)
			}
			if len(got) != a.Dim {
				t.Fatalf("anchor %d: dimension %d, want %d", i, len(got), a.Dim)
			}
			c := cosine(got, want)
			if c < min {
				min = c
			}
			if c < 0.99999 {
				t.Errorf("anchor %d (%.40q): cosine %.8f < 0.99999", i, a.Text, c)
			}
		}
		t.Logf("%d anchors, minimum cosine %.9f", len(ref.Anchors), min)
	})

	t.Run("restart", func(t *testing.T) {
		old := p.inst
		if old == nil {
			t.Fatal("no instance after Q1")
		}
		_, err := p.Complete(ctx, "", badTools, "hello")
		wantAIError(t, err, 93, "engine restarted")
		if !old.mod.IsClosed() {
			t.Error("the old instance was not closed after the abort")
		}
		if p.inst == nil || p.inst == old {
			t.Error("no new instance after the abort")
		}
		wantQ1(t, p)
		for i, want := range []string{"engine restarted", "engine restarted", "engine stopped after repeated failures"} {
			_, err := p.Complete(ctx, "", badTools, "hello")
			wantAIError(t, err, 93, want)
			_ = i
		}
		if p.inst != nil {
			t.Error("the stopped provider keeps an instance")
		}
	})
	p.Close() // frees the slot for the providers below

	t.Run("interruptible", func(t *testing.T) {
		q := NewProvider(wasm, store)
		defer q.Close()
		wantQ1(t, q)
		old := q.inst
		// A changed system text forces cactus_init (seconds even on a fast machine), so the 500 ms deadline always
		// ends inside an engine call.
		dctx, cancel := context.WithTimeout(ctx, 500*time.Millisecond)
		defer cancel()
		t0 := time.Now()
		_, err := q.Complete(dctx, "x"+ref.Q1.System, ref.Q1.Tools, ref.Q1.Text)
		t.Logf("deadline call returned after %d ms", time.Since(t0).Milliseconds())
		wantAIError(t, err, 93, "time limit")
		if old == nil || !old.mod.IsClosed() {
			t.Error("the instance was not closed by the deadline")
		}
		wantQ1(t, q)
	})

	t.Run("memory", func(t *testing.T) {
		m := NewProviderWith(wasm, store, Options{NoInterrupt: true})
		if err := m.run(ctx, "needle3", noop); err != nil {
			m.Close()
			t.Fatal(err)
		}
		var before, after runtime.MemStats
		runtime.ReadMemStats(&before)
		m.Close()
		runtime.ReadMemStats(&after)
		mib := func(v uint64) float64 { return float64(v) / (1 << 20) }
		t.Logf("before Close: Sys %.0f MiB, HeapInuse %.0f MiB, HeapReleased %.0f MiB", mib(before.Sys), mib(before.HeapInuse), mib(before.HeapReleased))
		t.Logf("after  Close: Sys %.0f MiB, HeapInuse %.0f MiB, HeapReleased %.0f MiB", mib(after.Sys), mib(after.HeapInuse), mib(after.HeapReleased))
	})
}
