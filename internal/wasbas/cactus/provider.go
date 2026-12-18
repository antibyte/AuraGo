package cactus

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"os"
	"runtime/debug"
	"sync"
	"time"

	"github.com/tetratelabs/wazero/sys"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/models"
)

// Store is the part of models.Store the provider needs: the state of a model and its verified file.
type Store interface {
	Status(name string) models.Status
	Open(name string) (*os.File, error)
}

// Options selects the mode of a provider.
type Options struct {
	// NoInterrupt builds the runtime without WithCloseOnContextDone: a running engine call cannot be stopped, which
	// makes the engine several times faster. The provider checks its context before every engine call and returns
	// 93 "time limit" when it is done. Use it only in a process that its user can end (wasbas-dev run --models).
	NoInterrupt bool
}

// slot is the one engine slot of the process, shared by both modes. A provider holds it from its first call until
// Close.
var slot = make(chan struct{}, 1)

// slotWait is SlotWait; tests shorten it.
var slotWait = SlotWait

// lookup finds the pinned size and hash of a model; tests replace it.
var lookup = models.Lookup

// Provider is the interp.AI of the Go interpreter, backed by the Cactus engine. It is safe for concurrent use but
// runs one call at a time.
type Provider struct {
	engine []byte
	store  Store
	opts   Options
	start  time.Time

	mu       sync.Mutex
	held     bool // this provider holds the slot
	busy     bool // the slot was not free in time: sticky
	stopped  bool // MaxAborts aborts in a row
	closed   bool
	checked  bool
	checkErr error
	inst     *instance
	want     []string // models loaded or to reload, catalogue order
	failed   map[string]bool
	why      map[string]string // reason of a failed model: checksum or failed
	aborts   int
}

var _ interp.AI = (*Provider)(nil)
var _ interp.AIReasoner = (*Provider)(nil)

// NewProvider makes an interruptible provider: a call whose context ends is stopped and its instance is replaced.
// It copies nothing; the engine bytes are verified and compiled on first use.
func NewProvider(engine []byte, store Store) *Provider {
	return NewProviderWith(engine, store, Options{})
}

// NewProviderWith makes a provider in the mode of o.
func NewProviderWith(engine []byte, store Store, o Options) *Provider {
	return &Provider{engine: engine, store: store, opts: o, start: time.Now(), failed: map[string]bool{}, why: map[string]string{}}
}

func aiErr(code int, detail string) *interp.AIError {
	return &interp.AIError{Code: code, Detail: detail}
}

// engineOK verifies the engine bytes once.
func (p *Provider) engineOK() error {
	if !p.checked {
		p.checked = true
		p.checkErr = CheckEngine(p.engine)
	}
	return p.checkErr
}

// Available reports whether the model is ready in the store and the engine can run it.
func (p *Provider) Available(model string) bool {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed || !Supported() || p.engineOK() != nil || p.failed[model] || p.store == nil {
		return false
	}
	return p.store.Status(model).State == "ready"
}

// Reason says why Available is false for the model: missing, checksum, failed or no engine (the optional
// interp reason interface, X9). The reasons only a browser can give (declined, offline) do not occur here.
func (p *Provider) Reason(model string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed || !Supported() || p.engineOK() != nil {
		return "no engine"
	}
	if p.store == nil {
		return "missing"
	}
	if w := p.why[model]; w != "" {
		return w
	}
	if p.failed[model] {
		return "failed"
	}
	if st := p.store.Status(model); st.State == "failed" {
		if st.Reason == "checksum" {
			return "checksum"
		}
		return "failed"
	}
	return "missing"
}

// acquire takes the engine slot for this provider (once).
func (p *Provider) acquire(ctx context.Context) error {
	if p.held {
		return nil
	}
	if p.busy {
		return aiErr(93, "busy")
	}
	select {
	case slot <- struct{}{}:
		p.held = true
		return nil
	default:
	}
	t := time.NewTimer(slotWait)
	defer t.Stop()
	select {
	case slot <- struct{}{}:
		p.held = true
		return nil
	case <-t.C:
		p.busy = true
		return aiErr(93, "busy")
	case <-ctx.Done():
		return aiErr(93, "time limit")
	}
}

// withStart returns ctx carrying the provider's start time for the clock import.
func (p *Provider) withStart(ctx context.Context) context.Context {
	return context.WithValue(ctx, startKey{}, p.start)
}

// instantiate creates a fresh instance of the compiled module.
func (p *Provider) instantiate(ctx context.Context) (*instance, error) {
	if !Supported() || p.engineOK() != nil {
		return nil, aiErr(92, "no engine")
	}
	rt, cm, err := compiled(p.engine, p.opts.NoInterrupt)
	if err != nil {
		return nil, aiErr(92, "no engine")
	}
	in, err := newInstance(ctx, rt, cm)
	if err != nil {
		var ce *callError
		if errors.As(err, &ce) && isTimeout(ce) {
			return nil, aiErr(93, "time limit")
		}
		return nil, aiErr(92, "no engine")
	}
	return in, nil
}

// wantWith lists the models to have in the instance, catalogue order: the ones loaded before plus model.
func (p *Provider) wantWith(model string) []string {
	var out []string
	for _, m := range models.Catalog() {
		if m.Name == model || contains(p.want, m.Name) {
			out = append(out, m.Name)
		}
	}
	return out
}

func contains(l []string, s string) bool {
	for _, x := range l {
		if x == s {
			return true
		}
	}
	return false
}

func (p *Provider) addWant(name string) {
	if contains(p.want, name) {
		return
	}
	p.want = p.wantWith(name)
}

func (p *Provider) dropWant(name string) {
	var out []string
	for _, n := range p.want {
		if n != name {
			out = append(out, n)
		}
	}
	p.want = out
}

// ensure makes the instance exist and hold the model (and the ones loaded before).
func (p *Provider) ensure(ctx context.Context, model string) error {
	if p.failed[model] {
		return aiErr(92, "failed")
	}
	if p.inst == nil {
		in, err := p.instantiate(ctx)
		if err != nil {
			return err
		}
		p.inst = in
	}
	for _, name := range p.wantWith(model) {
		if p.inst.loaded[name] {
			continue
		}
		if err := p.load(ctx, p.inst, name); err != nil {
			return err
		}
	}
	return nil
}

// load copies the model file from the store into the instance and hashes it on the way. A model whose bytes do not
// match the pin is never loaded.
func (p *Provider) load(ctx context.Context, in *instance, name string) error {
	m, ok := lookup(name)
	if !ok || p.store == nil {
		return aiErr(92, "missing")
	}
	f, err := p.store.Open(name)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return aiErr(92, "missing")
		}
		return aiErr(92, "failed")
	}
	defer f.Close()
	if m.Size < 1 || m.Size > int64(MemoryPages)*65536/2 {
		return aiErr(92, "failed")
	}
	size := uint32(m.Size)
	ptr, err := in.mallocRaw(ctx, uint64(size))
	if err != nil {
		var ae *interp.AIError
		if errors.As(err, &ae) {
			return aiErr(92, "failed")
		}
		return err
	}
	view, err := in.view(ptr, size)
	if err != nil {
		return err
	}
	h := sha256.New()
	exact, rerr := readFileInto(f, view, func(b []byte) { h.Write(b) })
	if rerr != nil {
		if ferr := in.free(ctx, ptr); ferr != nil {
			return ferr
		}
		return aiErr(92, "failed")
	}
	if !exact || hex.EncodeToString(h.Sum(nil)) != m.SHA256 {
		if ferr := in.free(ctx, ptr); ferr != nil {
			return ferr
		}
		p.failed[name] = true
		p.why[name] = "checksum"
		return aiErr(92, "checksum")
	}
	r, err := in.call(ctx, xLoad, uint64(ptr), uint64(size))
	if err != nil {
		return err
	}
	if err := in.free(ctx, ptr); err != nil {
		return err
	}
	if i32(r) < 0 {
		p.failed[name] = true
		p.why[name] = "failed"
		return aiErr(92, "failed")
	}
	in.loaded[name] = true
	p.addWant(name)
	return nil
}

// isTimeout reports whether a call error means the context ended.
func isTimeout(ce *callError) bool {
	if ce.pre || errors.Is(ce.err, context.DeadlineExceeded) || errors.Is(ce.err, context.Canceled) {
		return true
	}
	var ee *sys.ExitError
	if errors.As(ce.err, &ee) {
		c := ee.ExitCode()
		return c == sys.ExitCodeDeadlineExceeded || c == sys.ExitCodeContextCanceled
	}
	return false
}

// dropInstance closes the instance; the next call starts a new one and reloads the models.
func (p *Provider) dropInstance() {
	if p.inst != nil {
		p.inst.close()
		p.inst = nil
	}
}

// classify turns the error of a call into the error of the provider. An engine error that is not a deadline or a
// cancel is an abort: the instance is closed here (wazero leaves it open after a host panic) and replaced.
func (p *Provider) classify(ctx context.Context, err error) error {
	if err == nil {
		return nil
	}
	var ae *interp.AIError
	if errors.As(err, &ae) {
		return ae
	}
	var ce *callError
	if !errors.As(err, &ce) {
		p.dropInstance()
		return aiErr(93, "engine failed")
	}
	if isTimeout(ce) {
		if !ce.pre {
			p.dropInstance() // wazero closed it already; its state is gone
		}
		return aiErr(93, "time limit")
	}
	return p.abort(ctx)
}

// abort closes the instance, counts the abort and either stops or restarts the engine and reloads the models.
func (p *Provider) abort(ctx context.Context) error {
	p.dropInstance()
	p.aborts++
	if p.aborts >= MaxAborts {
		p.stopped = true
		return aiErr(93, "engine stopped after repeated failures")
	}
	names := append([]string(nil), p.want...)
	in, err := p.instantiate(ctx)
	if err != nil {
		for _, n := range names {
			p.failed[n] = true
		}
		p.want = nil
		return aiErr(93, "engine restarted")
	}
	p.inst = in
	for i, n := range names {
		lerr := p.load(ctx, in, n)
		if lerr == nil {
			continue
		}
		var ae *interp.AIError
		if errors.As(lerr, &ae) {
			p.failed[n] = true
			p.dropWant(n)
			continue
		}
		var ce *callError
		if errors.As(lerr, &ce) && isTimeout(ce) {
			// The context ended during the reload: the models are fine, the instance is not.
			p.dropInstance()
			break
		}
		// A second abort while reloading: this model and the rest are gone.
		p.dropInstance()
		for _, rest := range names[i:] {
			p.failed[rest] = true
			p.dropWant(rest)
		}
		break
	}
	return aiErr(93, "engine restarted")
}

// run is the frame of every provider call: lock, state checks, slot, models, the call itself, error classification.
// The model "" only makes sure that an instance exists (tests).
func (p *Provider) run(ctx context.Context, model string, fn func(ctx context.Context, in *instance) error) (err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	defer func() {
		if r := recover(); r != nil {
			p.dropInstance()
			err = aiErr(93, fmt.Sprintf("engine failed: %v", r))
		}
	}()
	if p.closed {
		return aiErr(93, "no engine")
	}
	if p.stopped {
		return aiErr(93, "engine stopped after repeated failures")
	}
	if err := p.acquire(ctx); err != nil {
		return err
	}
	if !p.opts.NoInterrupt {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, CallLimit)
		defer cancel()
	}
	ctx = p.withStart(ctx)
	if err := p.classify(ctx, p.ensure(ctx, model)); err != nil {
		return err
	}
	in := p.inst
	ferr := fn(ctx, in)
	if rerr := in.release(ctx); ferr == nil {
		ferr = rerr
	}
	if err := p.classify(ctx, ferr); err != nil {
		return err
	}
	p.aborts = 0 // a finished job ends the streak
	return nil
}

// Complete runs a text completion and returns the canonical answer. It mirrors ai-worker.js complete.
func (p *Provider) Complete(ctx context.Context, system, tools, text string) (string, error) {
	var answer string
	err := p.run(ctx, "needle3", func(ctx context.Context, in *instance) error {
		key := system + "\x00" + tools
		if in.initKey != key {
			a, err := in.putString(ctx, system)
			if err != nil {
				return err
			}
			b, err := in.putString(ctx, tools)
			if err != nil {
				return err
			}
			r, err := in.call(ctx, xInit, uint64(a), uint64(b), 0)
			if err != nil {
				return err
			}
			if i32(r) < 0 {
				return aiErr(93, orText(in.lastError(ctx), "init failed"))
			}
			in.initKey = key
		}
		if _, err := in.call(ctx, xReset); err != nil {
			return err
		}
		input, err := in.putString(ctx, text)
		if err != nil {
			return err
		}
		out, err := in.malloc(ctx, OutCap)
		if err != nil {
			return err
		}
		view, err := in.view(out, OutCap)
		if err != nil {
			return err
		}
		view[0] = 0
		r, err := in.call(ctx, xComplete, uint64(input), 0, 0, MaxTokens, uint64(out), OutCap)
		if err != nil {
			return err
		}
		if i32(r) < 0 {
			return aiErr(93, orText(in.lastError(ctx), "complete failed"))
		}
		raw, err := in.cString(out, OutCap)
		if err != nil {
			return err
		}
		c, cerr := Canonical(raw)
		if cerr != nil {
			return aiErr(93, "unreadable answer")
		}
		answer = c
		return nil
	})
	if err != nil {
		return "", err
	}
	return answer, nil
}

// Embed returns the embedding vector of a text. It mirrors ai-worker.js embed.
func (p *Provider) Embed(ctx context.Context, text string) ([]float32, error) {
	var vec []float32
	err := p.run(ctx, "needle3", func(ctx context.Context, in *instance) error {
		a, err := in.putString(ctx, text)
		if err != nil {
			return err
		}
		r, err := in.call(ctx, xEmbed, uint64(a), 0, 0, 0, 0)
		if err != nil {
			return err
		}
		dim := i32(r)
		if dim <= 0 || dim > maxEmbedDim {
			return aiErr(93, orText(in.lastError(ctx), "embed failed"))
		}
		o, err := in.malloc(ctx, uint64(dim)*4)
		if err != nil {
			return err
		}
		r, err = in.call(ctx, xEmbed, uint64(a), 0, 0, uint64(o), uint64(dim))
		if err != nil {
			return err
		}
		if i32(r) < 0 {
			return aiErr(93, orText(in.lastError(ctx), "embed failed"))
		}
		v, err := in.readFloats(o, int(dim))
		if err != nil {
			return err
		}
		vec = v
		return nil
	})
	if err != nil {
		return nil, err
	}
	return vec, nil
}

// Input limits of the media calls (the same numbers as ai-worker.js).
const (
	maxPCM    = 1920000 // 120 s at 16 kHz
	maxSide   = 512     // longest side of a picture
	maxTextIn = 4000    // longest language, keyword or options text, in UTF-16 units
)

// textOK checks an optional text input: at most maxTextIn UTF-16 units and no NUL (a C string would end there).
func textOK(s string) bool {
	n := 0
	for _, r := range s {
		if r == 0 {
			return false
		}
		n++
		if r > 0xFFFF {
			n++
		}
		if n > maxTextIn {
			return false
		}
	}
	return true
}

// media runs one transcribe or describe call of the model. call allocates its inputs, runs the export with the
// output buffer and returns the engine's code. The answer is read bounded and made canonical, like ai-worker.js media.
func (p *Provider) media(ctx context.Context, model, what string, call func(ctx context.Context, in *instance, out uint32) (uint64, error)) (string, error) {
	var answer string
	err := p.run(ctx, model, func(ctx context.Context, in *instance) error {
		out, err := in.malloc(ctx, MediaOutCap)
		if err != nil {
			return err
		}
		view, err := in.view(out, MediaOutCap)
		if err != nil {
			return err
		}
		view[0] = 0
		r, err := call(ctx, in, out)
		if err != nil {
			return err
		}
		if i32(r) < 0 {
			return aiErr(93, orText(in.lastError(ctx), what+" failed"))
		}
		raw, err := in.cString(out, MediaOutCap)
		if err != nil {
			return err
		}
		c, cerr := Canonical(raw)
		if cerr != nil {
			return aiErr(93, "unreadable answer")
		}
		answer = c
		return nil
	})
	if err != nil {
		return "", err
	}
	return answer, nil
}

// Transcribe turns mono 16 kHz PCM into the canonical transcript of model whistle. It mirrors ai-worker.js
// transcribe; an empty language or keyword string is the null pointer. A refused input is 93 "bad input" and never
// reaches the engine.
func (p *Provider) Transcribe(ctx context.Context, pcm []float32, language, keywords string) (string, error) {
	if len(pcm) < 1 || len(pcm) > maxPCM || !textOK(language) || !textOK(keywords) {
		return "", aiErr(93, "bad input")
	}
	return p.media(ctx, "whistle", "transcribe", func(ctx context.Context, in *instance, out uint32) (uint64, error) {
		n := uint32(len(pcm))
		ptr, err := in.malloc(ctx, uint64(n)*4)
		if err != nil {
			return 0, err
		}
		b, err := in.view(ptr, n*4)
		if err != nil {
			return 0, err
		}
		for i, v := range pcm {
			binary.LittleEndian.PutUint32(b[i*4:], math.Float32bits(v))
		}
		lang, err := in.putString(ctx, language)
		if err != nil {
			return 0, err
		}
		kw, err := in.putString(ctx, keywords)
		if err != nil {
			return 0, err
		}
		return in.call(ctx, xTranscr, uint64(ptr), uint64(n), uint64(lang), uint64(kw), 1, uint64(out), MediaOutCap)
	})
}

// Describe returns the canonical description of an RGB picture from model mirage. It mirrors ai-worker.js describe;
// the options are always a real string ("{}" when empty), an empty language is the null pointer. A refused input is 93
// "bad input" and never reaches the engine.
func (p *Provider) Describe(ctx context.Context, rgb []byte, w, h int, options, language string) (string, error) {
	if w < 1 || w > maxSide || h < 1 || h > maxSide || len(rgb) != w*h*3 || !textOK(options) || !textOK(language) {
		return "", aiErr(93, "bad input")
	}
	if options == "" {
		options = "{}"
	}
	return p.media(ctx, "mirage", "describe", func(ctx context.Context, in *instance, out uint32) (uint64, error) {
		ptr, err := in.malloc(ctx, uint64(len(rgb)))
		if err != nil {
			return 0, err
		}
		b, err := in.view(ptr, uint32(len(rgb)))
		if err != nil {
			return 0, err
		}
		copy(b, rgb)
		opt, err := in.putString(ctx, options)
		if err != nil {
			return 0, err
		}
		lang, err := in.putString(ctx, language)
		if err != nil {
			return 0, err
		}
		return in.call(ctx, xDescribe, uint64(ptr), uint64(w), uint64(h), uint64(opt), uint64(lang), 0, uint64(out), MediaOutCap)
	})
}

func orText(s, fallback string) string {
	if s == "" {
		return fallback
	}
	return s
}

// Close releases the instance and the slot. It is idempotent. Later calls return 93 "no engine". After an instance
// with a model was closed the freed memory goes back to the system.
func (p *Provider) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return
	}
	p.closed = true
	loaded := p.inst != nil && len(p.inst.loaded) > 0
	p.dropInstance()
	if p.held {
		p.held = false
		<-slot
	}
	if loaded {
		debug.FreeOSMemory()
	}
}
