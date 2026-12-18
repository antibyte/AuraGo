package interp

import (
	"context"
	"errors"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// fakeAI answers from fixed values; it is the provider the AI row tests use.
type fakeAI struct {
	avail   bool
	text    string
	vec     []float32
	err     error
	closed  int
	systems []string
}

func (f *fakeAI) Available(model string) bool { return f.avail && model == "needle3" }
func (f *fakeAI) Complete(_ context.Context, system, tools, text string) (string, error) {
	f.systems = append(f.systems, system)
	return f.text, f.err
}
func (f *fakeAI) Embed(_ context.Context, text string) ([]float32, error) { return f.vec, f.err }
func (f *fakeAI) Close()                                                  { f.closed++ }

// aiRig is an interpreter shell that only runs AI rows. needs lists the registry
// rows the module imports.
type aiRig struct {
	it *interp
}

func newAIRig(p AI, needs ...int) *aiRig {
	m := &ir.Module{}
	for _, r := range needs {
		m.Hosts = append(m.Hosts, &ir.HostImport{Registry: r, Module: "wb_ai"})
	}
	opts := Options{AI: p}.withDefaults()
	return &aiRig{it: &interp{ctx: context.Background(), m: m, opts: opts}}
}

func (r *aiRig) call(idx int, args ...any) []any {
	res, ok := r.it.aiCall(&ir.HostImport{Registry: idx, Module: "wb_ai"}, args)
	if !ok {
		panic("aiCall refused a row")
	}
	return res
}

func (r *aiRig) str(s string) *strObj { return &strObj{u: host.UTF16(s)} }

func (r *aiRig) complete(text string) int64 {
	return r.call(host.IdxAiComplete, r.str(text), r.str("[]"), int64(3))[0].(int64)
}

func (r *aiRig) embed(text string) int64 {
	return r.call(host.IdxAiEmbed, r.str(text), int64(3))[0].(int64)
}

func (r *aiRig) state(id int64) int64 { return r.call(host.IdxAiState, id)[0].(int64) }
func (r *aiRig) errText(id int64) string {
	return host.UTF8(r.call(host.IdxAiError, id)[0].(*strObj).u)
}

func TestAINilProviderIsUnavailable(t *testing.T) {
	r := newAIRig(nil, host.IdxAiComplete)
	if got := r.call(host.IdxAiReadyWait)[0].(int64); got != 0 {
		t.Fatalf("ready_wait = %d, want 0", got)
	}
	if got := r.call(host.IdxAiReady)[0].(int64); got != 0 {
		t.Fatalf("ready = %d, want 0", got)
	}
	if got := r.call(host.IdxAiProgress)[0].(float64); got != 0 {
		t.Fatalf("progress = %v, want 0", got)
	}
	id := r.complete("hello")
	if id != 1 || r.state(id) != 4 || r.errText(id) != "missing" {
		t.Fatalf("job %d state %d reason %q, want 1/4/missing", id, r.state(id), r.errText(id))
	}
	if s := host.UTF8(r.call(host.IdxAiResult, id)[0].(*strObj).u); s != "" {
		t.Fatalf("result of an unavailable job = %q", s)
	}
}

func TestAITextVectorAndErrorReasons(t *testing.T) {
	f := &fakeAI{avail: true, text: `{"a":1}`, vec: []float32{0.5, -0.25, 0, 1}}
	r := newAIRig(f, host.IdxAiComplete, host.IdxAiEmbed)
	if r.call(host.IdxAiReadyWait)[0].(int64) != -1 || r.call(host.IdxAiReady)[0].(int64) != -1 || r.call(host.IdxAiProgress)[0].(float64) != 1 {
		t.Fatal("an available provider must be ready")
	}
	a := r.complete("x")
	if r.state(a) != 2 || host.UTF8(r.call(host.IdxAiResult, a)[0].(*strObj).u) != `{"a":1}` {
		t.Fatalf("text job: state %d", r.state(a))
	}
	b := r.embed("y")
	if r.state(b) != 2 {
		t.Fatalf("embed job: state %d", r.state(b))
	}
	blob := r.call(host.IdxAiResult, b)[0].(*strObj).u
	want := host.SamplesBlob([]float32{0.5, -0.25, 0, 1})
	if len(blob) != len(want) {
		t.Fatalf("blob length %d, want %d", len(blob), len(want))
	}
	for i := range want {
		if blob[i] != want[i] {
			t.Fatalf("blob unit %d differs", i)
		}
	}
	f.err = &AIError{Code: 93, Detail: "engine restarted"}
	c := r.complete("z")
	if r.state(c) != 3 || r.errText(c) != "engine restarted" {
		t.Fatalf("restart job: state %d reason %q", r.state(c), r.errText(c))
	}
	f.err = &AIError{Code: 93, Detail: strings.Repeat("e", 300)}
	d := r.embed("z")
	if r.state(d) != 3 || len(r.errText(d)) != 200 {
		t.Fatalf("long reason: state %d length %d, want 3/200", r.state(d), len(r.errText(d)))
	}
	// The cut counts code points, not bytes: 300 two-byte letters keep 200 whole letters.
	f.err = &AIError{Code: 93, Detail: strings.Repeat("\u00e4", 300)}
	e := r.embed("z")
	if got := r.errText(e); r.state(e) != 3 || got != strings.Repeat("\u00e4", 200) {
		t.Fatalf("non-ASCII reason: state %d, %d bytes, want 200 letters", r.state(e), len(got))
	}
}

func TestAIUnavailableModelFailsJobsOnly(t *testing.T) {
	r := newAIRig(&fakeAI{avail: false}, host.IdxAiEmbed)
	if r.call(host.IdxAiReadyWait)[0].(int64) != 0 || r.call(host.IdxAiProgress)[0].(float64) != 0 {
		t.Fatal("a provider without the model is not ready")
	}
	id := r.embed("x")
	if r.state(id) != 4 || r.errText(id) != "missing" {
		t.Fatalf("state %d reason %q", r.state(id), r.errText(id))
	}
	n := newAIRig(nil) // no model needed: progress is 1
	if n.call(host.IdxAiProgress)[0].(float64) != 1 {
		t.Fatal("progress without needed models must be 1")
	}
}

func TestAIProviderErrors(t *testing.T) {
	f := &fakeAI{avail: true, err: &AIError{Code: 92, Detail: "declined"}}
	r := newAIRig(f, host.IdxAiComplete)
	id := r.complete("x")
	if r.state(id) != 4 || r.errText(id) != "declined" {
		t.Fatalf("92: state %d reason %q", r.state(id), r.errText(id))
	}
	f.err = errors.New("some failure")
	id = r.complete("x")
	if r.state(id) != 3 || r.errText(id) != "some failure" {
		t.Fatalf("plain error: state %d reason %q", r.state(id), r.errText(id))
	}
}

func TestAIJobLimitRaisesSeven(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}"}
	r := newAIRig(f, host.IdxAiComplete)
	for i := 1; i <= 64; i++ {
		if id := r.complete("x"); id != int64(i) {
			t.Fatalf("job %d got id %d", i, id)
		}
	}
	sig := catchStop(func() { r.complete("x") })
	if sig == nil || sig.err == nil || sig.err.Number != 7 {
		t.Fatalf("65th job: %+v, want error 7", sig)
	}
	r.call(host.IdxAiFree, int64(1))
	if id := r.complete("x"); id != 65 {
		t.Fatalf("after a free the next id is %d, want 65 (ids are never reused)", id)
	}
}

func TestAICancelAndFree(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}"}
	r := newAIRig(f, host.IdxAiComplete)
	id := r.complete("x")
	r.call(host.IdxAiCancel, id)
	if r.state(id) != 2 {
		t.Fatalf("cancel of a finished job changed it to %d", r.state(id))
	}
	r.call(host.IdxAiFree, id)
	if r.state(id) != -1 || r.errText(id) != "" {
		t.Fatalf("freed job: state %d", r.state(id))
	}
	r.call(host.IdxAiWait, int64(99), int64(1)) // unknown id: no effect
	r.call(host.IdxAiCancel, int64(99))
	r.call(host.IdxAiFree, int64(99))
}

func TestAIContextIsCapturedAndBounded(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}"}
	r := newAIRig(f, host.IdxAiComplete)
	if rc := r.call(host.IdxAiContext, r.str("today is monday"))[0].(int64); rc != 0 {
		t.Fatalf("context rc %d", rc)
	}
	r.complete("a")
	r.call(host.IdxAiContext, r.str(""))
	r.complete("b")
	long := make([]uint16, 4001)
	for i := range long {
		long[i] = 'x'
	}
	if rc := r.call(host.IdxAiContext, &strObj{u: long})[0].(int64); rc != 5 {
		t.Fatalf("4001 units: rc %d, want 5", rc)
	}
	r.complete("c")
	if len(f.systems) != 3 || f.systems[0] != "today is monday" || f.systems[1] != "" || f.systems[2] != "" {
		t.Fatalf("systems = %q", f.systems)
	}
}

func TestAIOtherRowsAreNotHandled(t *testing.T) {
	r := newAIRig(nil)
	if _, ok := r.it.aiCall(&ir.HostImport{Registry: host.IdxCamHeight}, nil); ok {
		t.Fatal("aiCall took a media row")
	}
}

func TestAIRunClosesProvider(t *testing.T) {
	f := &fakeAI{avail: true}
	m := &ir.Module{}
	Run(context.Background(), m, Options{AI: f}) // no entry: returns early, provider untouched
	if f.closed != 0 {
		t.Fatalf("closed %d times on an empty module", f.closed)
	}
}

// catchStop runs fn and returns the stop signal it panicked with.
func catchStop(fn func()) (sig *stopSignal) {
	defer func() {
		if r := recover(); r != nil {
			if s, ok := r.(stopSignal); ok {
				sig = &s
				return
			}
			panic(r)
		}
	}()
	fn()
	return nil
}
