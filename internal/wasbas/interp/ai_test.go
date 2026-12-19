package interp

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// fakeAI answers from fixed values; it is the provider the AI row tests use.
type fakeAI struct {
	avail   bool
	models  map[string]bool // when set, per-model availability instead of avail
	text    string
	vec     []float32
	err     error
	closed  int
	systems []string
	descOpt []string // engine options of each Describe call
	descLng []string
	trans   [][2]string   // language, keywords of each Transcribe call
	sleep   time.Duration // every call takes this long and ignores its context
}

func (f *fakeAI) Available(model string) bool {
	if f.models != nil {
		return f.models[model]
	}
	return f.avail && model == "needle3"
}
func (f *fakeAI) Transcribe(_ context.Context, _ []float32, language, keywords string) (string, error) {
	time.Sleep(f.sleep)
	f.trans = append(f.trans, [2]string{language, keywords})
	return f.text, f.err
}
func (f *fakeAI) Describe(_ context.Context, _ []byte, _, _ int, options, language string) (string, error) {
	time.Sleep(f.sleep)
	f.descOpt = append(f.descOpt, options)
	f.descLng = append(f.descLng, language)
	return f.text, f.err
}
func (f *fakeAI) Complete(_ context.Context, system, tools, text string) (string, error) {
	time.Sleep(f.sleep)
	f.systems = append(f.systems, system)
	return f.text, f.err
}
func (f *fakeAI) Embed(_ context.Context, text string) ([]float32, error) {
	time.Sleep(f.sleep)
	return f.vec, f.err
}
func (f *fakeAI) Close() { f.closed++ }

// reasonAI is a fakeAI that also implements the optional Reason method.
type reasonAI struct {
	fakeAI
	why map[string]string
}

func (r *reasonAI) Reason(model string) string { return r.why[model] }

// aiRig is an interpreter shell that only runs AI rows. needs lists the registry
// rows the module imports.
type aiRig struct {
	it *interp
	mc *host.Machine // nil unless a test needs sounds or images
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
	res, ok := r.it.aiCall(r.mc, &ir.HostImport{Registry: idx, Module: "wb_ai"}, args)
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
	if _, ok := r.it.aiCall(nil, &ir.HostImport{Registry: host.IdxCamHeight}, nil); ok {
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

func TestAIOptionsParser(t *testing.T) {
	trOK := map[string][2]string{
		`{"language":"","keywords":""}`:                  {"", ""},
		`{"keywords":"Aurora, Polaris","language":"de"}`: {"de", "Aurora, Polaris"},
	}
	for in, want := range trOK {
		if l, k, ok := parseTranscribeOptions(in); !ok || l != want[0] || k != want[1] {
			t.Errorf("transcribe %s = %q %q %v", in, l, k, ok)
		}
	}
	for _, in := range []string{``, `[]`, `null`, `{}`, `{"language":"en"}`, `{"language":"xx","keywords":""}`,
		`{"language":"EN","keywords":""}`, `{"language":"en","keywords":"","x":1}`, `{"language":1,"keywords":""}`,
		`{"language":null,"keywords":""}`, `{"language":"en","keywords":""} {}`, `{"Language":"en","keywords":""}`,
		`{"language":"en","keywords":"` + strings.Repeat("k", 4001) + `"}`} {
		if _, _, ok := parseTranscribeOptions(in); ok {
			t.Errorf("transcribe accepted %s", in)
		}
	}
	if _, _, ok := parseTranscribeOptions(`{"language":"en","keywords":"` + strings.Repeat("k", 4000) + `"}`); !ok {
		t.Error("4000 units must pass")
	}
	dsOK := map[string]string{
		`{"language":""}`:                               "{}",
		`{"language":"fr","sections":["objects"]}`:      `{"sections":["objects"]}`,
		`{"language":"","sections":["objects","text"]}`: `{"sections":["objects","text"]}`,
		`{"language":"","sections":["text","scene"]}`:   `{"sections":["text","scene"]}`,
		`{"sections":["scene"],"language":"it"}`:        `{"sections":["scene"]}`,
	}
	for in, want := range dsOK {
		if _, secs, ok := parseDescribeOptions(in); !ok || engineDescribeOptions(secs) != want {
			t.Errorf("describe %s = %v %v, want %s", in, secs, ok, want)
		}
	}
	for _, in := range []string{``, `{}`, `{"sections":["objects"]}`, `{"language":"zz"}`, `{"language":"","sections":[]}`,
		`{"language":"","sections":["text","objects"]}`, `{"language":"","sections":["objects","objects"]}`,
		`{"language":"","sections":["objects","text","scene"]}`, `{"language":"","sections":["faces"]}`,
		`{"language":"","sections":null}`, `{"language":"","sections":"objects"}`, `{"language":"","x":[]}`,
		`{"language":"","sections":["objects"],"y":1}`} {
		if _, _, ok := parseDescribeOptions(in); ok {
			t.Errorf("describe accepted %s", in)
		}
	}
}

// mediaRig is a rig with a machine that has one 8x4 image.
func mediaRig(p AI, needs ...int) (*aiRig, int64) {
	r := newAIRig(p, needs...)
	r.mc = host.NewMachine(host.MachineOptions{})
	id, _ := r.mc.Media.CreateImage(8, 4)
	return r, int64(id)
}

func TestAIDeclinedWhistleStillRunsComplete(t *testing.T) {
	f := &fakeAI{models: map[string]bool{"needle3": true, "mirage": true}, text: "{}"}
	r, img := mediaRig(f, host.IdxAiComplete, host.IdxAiTranscribe, host.IdxAiDescribe)
	if r.call(host.IdxAiReady)[0].(int64) != 0 {
		t.Fatal("AiReady covers every required model")
	}
	c := r.complete("x")
	if r.state(c) != 2 {
		t.Fatalf("complete with a declined whistle: state %d, want 2", r.state(c))
	}
	d := r.call(host.IdxAiDescribe, img, r.str(`{"language":""}`), int64(3))[0].(int64)
	if r.state(d) != 2 {
		t.Fatalf("describe: state %d, want 2", r.state(d))
	}
	// A transcribe job needs a sound; a bad handle is 5 before the model is looked at.
	sig := catchStop(func() { r.call(host.IdxAiTranscribe, int64(9), r.str(`{"language":"","keywords":""}`), int64(3)) })
	if sig == nil || sig.err == nil || sig.err.Number != 5 {
		t.Fatalf("bad sound: %+v, want error 5", sig)
	}
}

func TestAIDescribeEngineOptions(t *testing.T) {
	f := &fakeAI{avail: true, models: map[string]bool{"mirage": true}, text: "{}"}
	r, img := mediaRig(f, host.IdxAiDescribe)
	for _, o := range []string{`{"language":""}`, `{"language":"de","sections":["objects","text"]}`} {
		if id := r.call(host.IdxAiDescribe, img, r.str(o), int64(3))[0].(int64); r.state(id) != 2 {
			t.Fatalf("%s: state %d", o, r.state(id))
		}
	}
	if len(f.descOpt) != 2 || f.descOpt[0] != "{}" || f.descOpt[1] != `{"sections":["objects","text"]}` || f.descLng[1] != "de" {
		t.Fatalf("engine options %q languages %q", f.descOpt, f.descLng)
	}
	// J24: bad image 5 comes before bad options 5, both before any job exists.
	before := len(r.it.ai().jobs)
	for _, args := range [][]any{{int64(99), r.str(`{"language":""}`), int64(3)}, {img, r.str(`{"language":"zz"}`), int64(3)}} {
		sig := catchStop(func() { r.call(host.IdxAiDescribe, args...) })
		if sig == nil || sig.err == nil || sig.err.Number != 5 {
			t.Fatalf("args %v: %+v, want error 5", args, sig)
		}
	}
	if len(r.it.ai().jobs) != before {
		t.Fatal("a refused start must not create a job")
	}
	r.mc = nil
	sig := catchStop(func() { r.call(host.IdxAiDescribe, img, r.str(`{"language":""}`), int64(3)) })
	if sig == nil || sig.err == nil || sig.err.Number != 5 {
		t.Fatalf("nil machine: %+v, want error 5", sig)
	}
}

// speechRig is a mediaRig that also holds a one-second file sound.
func speechRig(p AI, needs ...int) (*aiRig, int64, int64) {
	b := []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x80\x3e\x00\x00\x00\x7d\x00\x00\x02\x00\x10\x00data")
	b = append(b, 0x00, 0x7d, 0, 0)
	b = append(b, make([]byte, 32000)...)
	r := newAIRig(p, needs...)
	r.mc = host.NewMachine(host.MachineOptions{Assets: func(string) ([]byte, bool) { return b, true }})
	img, _ := r.mc.Media.CreateImage(8, 4)
	snd, _ := r.mc.Media.LoadSound("assets/a.wav")
	return r, int64(snd), int64(img)
}

// C3: an unavailable model gives state 4 and the provider's reason when it has the
// optional Reason method; an empty answer or no method means "missing".
func TestAIUnavailableReason(t *testing.T) {
	opts := `{"language":"","keywords":""}`
	check := func(p AI, want string) {
		t.Helper()
		r, snd, img := speechRig(p, host.IdxAiTranscribe, host.IdxAiDescribe)
		tr := r.call(host.IdxAiTranscribe, snd, r.str(opts), int64(3))[0].(int64)
		ds := r.call(host.IdxAiDescribe, img, r.str(`{"language":""}`), int64(3))[0].(int64)
		for _, id := range []int64{tr, ds} {
			if r.state(id) != 4 || r.errText(id) != want {
				t.Errorf("job %d: state %d reason %q, want 4/%q", id, r.state(id), r.errText(id), want)
			}
		}
	}
	check(&fakeAI{models: map[string]bool{"needle3": true}}, "missing")
	check(&reasonAI{fakeAI: fakeAI{models: map[string]bool{}}, why: map[string]string{"whistle": "", "mirage": ""}}, "missing")
	// Each model gets its own reason.
	p := &reasonAI{fakeAI: fakeAI{models: map[string]bool{}}, why: map[string]string{"whistle": "checksum", "mirage": "failed"}}
	r, snd, img := speechRig(p, host.IdxAiTranscribe, host.IdxAiDescribe)
	tr := r.call(host.IdxAiTranscribe, snd, r.str(opts), int64(3))[0].(int64)
	ds := r.call(host.IdxAiDescribe, img, r.str(`{"language":""}`), int64(3))[0].(int64)
	if r.errText(tr) != "checksum" || r.errText(ds) != "failed" {
		t.Errorf("reasons %q %q, want checksum and failed", r.errText(tr), r.errText(ds))
	}
	// A complete job asks for needle3.
	c := &reasonAI{fakeAI: fakeAI{models: map[string]bool{}}, why: map[string]string{"needle3": "no engine"}}
	if rr := newAIRig(c, host.IdxAiComplete); rr.errText(rr.complete("x")) != "no engine" {
		t.Error("complete job reason")
	}
}

// C6: keywords with U+0000 give error 5 at the call; the 4000-unit limit counts
// UTF-16 units, so 2000 characters outside the BMP pass and 2001 do not.
func TestAITranscribeKeywordRules(t *testing.T) {
	f := &fakeAI{avail: true, models: map[string]bool{"whistle": true}, text: "{}"}
	r, snd, _ := speechRig(f, host.IdxAiTranscribe)
	opts := func(k string) *strObj { return &strObj{u: host.UTF16(`{"language":"","keywords":` + k + `}`)} }
	emoji := func(n int) string { return `"` + strings.Repeat("\xf0\x9f\x98\x80", n) + `"` }
	if id := r.call(host.IdxAiTranscribe, snd, opts(emoji(2000)), int64(3))[0].(int64); r.state(id) != 2 {
		t.Fatalf("2000 emoji (4000 units): state %d, want 2", r.state(id))
	}
	for name, k := range map[string]string{"2001 emoji": emoji(2001), "NUL escape": `"a\u0000b"`, "only NUL": `"\u0000"`} {
		before := len(r.it.ai().jobs)
		sig := catchStop(func() { r.call(host.IdxAiTranscribe, snd, opts(k), int64(3)) })
		if sig == nil || sig.err == nil || sig.err.Number != 5 || len(r.it.ai().jobs) != before {
			t.Errorf("%s: %+v, want error 5 and no job", name, sig)
		}
	}
	if len(f.trans) != 1 {
		t.Fatalf("the engine saw %d jobs, want 1", len(f.trans))
	}
}

// C10: complete and embed texts are 1 to 4000 units (parity with ai.js).
func TestAIStartTextLength(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}", vec: []float32{1}}
	r := newAIRig(f, host.IdxAiComplete, host.IdxAiEmbed)
	for _, n := range []int{0, 4001} {
		sig := catchStop(func() { r.complete(strings.Repeat("x", n)) })
		if sig == nil || sig.err == nil || sig.err.Number != 5 {
			t.Errorf("%d units: %+v, want error 5", n, sig)
		}
		sig = catchStop(func() { r.embed(strings.Repeat("x", n)) })
		if sig == nil || sig.err == nil || sig.err.Number != 5 {
			t.Errorf("embed %d units: %+v, want error 5", n, sig)
		}
	}
	if len(r.it.ai().jobs) != 0 {
		t.Fatal("a refused start must not create a job")
	}
	if id := r.complete(strings.Repeat("x", 4000)); r.state(id) != 2 {
		t.Fatalf("4000 units: state %d", r.state(id))
	}
	if id := r.embed("y"); id != 2 {
		t.Fatalf("ids are not consumed by refused starts: got %d", id)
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

// ctxAI is a provider whose calls block until their context ends.
type ctxAI struct{ fakeAI }

func (c *ctxAI) Complete(ctx context.Context, _, _, _ string) (string, error) {
	<-ctx.Done()
	return "", ctx.Err()
}

func TestAIBudget(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}", sleep: 60 * time.Millisecond}
	r := newAIRig(f, host.IdxAiComplete)
	r.it.opts.AIBudget = 100 * time.Millisecond
	a, b, c := r.complete("x"), r.complete("x"), r.complete("x")
	if r.state(a) != 2 || r.state(b) != 2 || r.state(c) != 3 || r.errText(c) != "time limit" {
		t.Fatalf("states %d %d %d reason %q, want 2 2 3 time limit", r.state(a), r.state(b), r.state(c), r.errText(c))
	}
	if len(f.systems) != 2 {
		t.Fatalf("provider calls = %d, want 2 (none once the budget is used up)", len(f.systems))
	}
}

func TestAIDeadlineShift(t *testing.T) {
	f := &fakeAI{avail: true, text: "{}", sleep: 120 * time.Millisecond}
	r := newAIRig(f, host.IdxAiComplete)
	r.it.deadline = time.Now().Add(50 * time.Millisecond)
	before := r.it.deadline
	id := r.complete("x")
	if r.state(id) != 2 {
		t.Fatalf("state %d, want 2", r.state(id))
	}
	r.it.poll() // would halt with StopTimeLimit without the shift
	if shift := r.it.deadline.Sub(before); shift < 120*time.Millisecond || shift > 5*time.Second {
		t.Fatalf("deadline moved by %v, want the call time (about 120ms)", shift)
	}
}

func TestAICallTimeoutIsTimeLimit(t *testing.T) {
	r := newAIRig(&ctxAI{fakeAI{avail: true}}, host.IdxAiComplete)
	r.it.opts.AIBudget = 80 * time.Millisecond
	r.it.deadline = time.Now().Add(time.Minute)
	before := r.it.deadline
	id := r.complete("x")
	if r.state(id) != 3 || r.errText(id) != "time limit" {
		t.Fatalf("state %d reason %q, want 3 time limit", r.state(id), r.errText(id))
	}
	if r.it.deadline.Sub(before) < 70*time.Millisecond {
		t.Fatal("a call that ran into its limit must still give its time back")
	}
	// A cancelled run is not a job failure: the error stays the provider's own.
	ctx, cancel := context.WithCancel(context.Background())
	r2 := newAIRig(&ctxAI{fakeAI{avail: true}}, host.IdxAiComplete)
	r2.it.ctx = ctx
	cancel()
	id = r2.complete("x")
	if r2.errText(id) == "time limit" {
		t.Fatal("a cancelled run context must not become a time limit")
	}
}

// TestThreadInstanceRefusesAIMedia: inside a thread instance a call of wb_ai, wb_mic or wb_cam raises error 73 like
// the browser's worker stub, and the provider is never reached; the main instance still answers.
func TestThreadInstanceRefusesAIMedia(t *testing.T) {
	m := &ir.Module{}
	f := &ir.Func{}
	m.Funcs = []*ir.Func{f}
	m.SetParRoot(f)
	p := &fakeAI{avail: true, text: "{}"}
	it := &interp{ctx: context.Background(), m: m, opts: Options{AI: p}.withDefaults()}
	defer it.parShutdown()
	id := it.parSpawn()
	if id == 0 {
		t.Fatal("no instance was created")
	}
	c := it.par.find(id).it
	if c.opts.AI != nil || c.aiReady() {
		t.Fatal("a thread instance must see no provider")
	}
	rows := []struct {
		name string
		h    *ir.HostImport
		args []any
	}{
		{"ai", &ir.HostImport{Registry: host.IdxAiComplete, Module: "wb_ai"}, []any{&strObj{u: host.UTF16("x")}, &strObj{u: host.UTF16("[]")}, int64(3)}},
		{"mic", &ir.HostImport{Module: "wb_mic", Name: "state"}, nil},
		{"cam", &ir.HostImport{Module: "wb_cam", Name: "state"}, nil},
	}
	for _, r := range rows {
		t.Run(r.name, func(t *testing.T) {
			defer func() {
				sig, ok := recover().(stopSignal)
				if !ok || sig.reason != StopError || sig.err == nil || sig.err.Number != 73 || sig.err.Message != "Advanced feature unavailable" {
					t.Fatalf("recovered %+v, want runtime error 73", sig)
				}
			}()
			c.hostCall(nil, r.h, r.args)
			t.Fatal("the call returned")
		})
	}
	if len(p.systems) != 0 || (it.aiSt != nil && len(it.aiSt.jobs) != 0) {
		t.Fatal("the provider or the main job table was reached")
	}
	// The main instance is not refused: its AI row answers.
	rig := &aiRig{it: it}
	if j := rig.complete("x"); rig.state(j) == 4 && rig.errText(j) == "missing" {
		t.Fatal("the main instance lost its provider")
	}
}
