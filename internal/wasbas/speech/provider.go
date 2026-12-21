package speech

import (
	"context"
	"errors"
	"os"
	"runtime/debug"
	"sync"
	"time"

	"aurago/internal/phonon"
	"aurago/internal/wasbas/interp"
)

// Provider limits (spec 4.9).
const (
	SlotWait  = 10 * time.Second // how long a provider waits for the speech slot of the process
	MaxAborts = 3                // engine faults in a row that stop a provider (MAX_ABORTS of the browser runtime)
	MaxVoices = 6                // prompted voices one engine keeps; a seventh voice reloads the engine
)

// The model files the engine reads (spec 4.8), below <root>/model.
const (
	modelWeights   = "model.q8.gguf"
	modelTokenizer = "tokenizer.json"
	modelConfig    = "config.json"
)

// slot is the one speech slot of the process, separate from the Cactus slot: a run may use both, and a shared slot
// would stall it. A provider holds it from its first Synthesize until Close.
var slot = make(chan struct{}, 1)

// voiceFile is one installed voice of the run: its name and language, and its catalogue ID, through which
// phonon.VoicePath finds and checks the file again when the voice is first used.
type voiceFile struct {
	interp.SpeechVoice
	id string
}

// Provider is the interp.Speech of the Go interpreter over the plain module (spec 4.9). One provider serves one run:
// it lists the installed voices without loading anything, and it creates the engine, loads the model and prompts a
// voice on the first Synthesize that needs them. The compiled module is shared in the process (the engine's
// compilation cache). It is safe for concurrent use but runs one call at a time.
type Provider struct {
	wasm    []byte
	root    string // Phonon bundle folder with model/ and voices/
	dataDir string // folder whose phonon/voices holds downloaded voices
	voices  []voiceFile

	mu       sync.Mutex
	held     bool  // this provider holds the slot
	busy     bool  // the slot was not free in time: sticky
	failed   error // the model or the engine could not be loaded: sticky
	stopped  bool  // MaxAborts faults in a row
	closed   bool
	aborts   int
	eng      *Engine
	prompted map[int]int32 // index in voices -> voice index in eng
}

var _ interp.Speech = (*Provider)(nil)

// NewProvider makes the provider of one run. root is a Phonon bundle folder (model/, voices/); dataDir is the AuraGo
// data folder whose phonon/voices holds downloaded voices, or "". Then root stands in, so that no path is relative
// to the working directory. The voices are the installed catalogue voices in catalogue order, each checked by size
// and SHA-256 (phonon.Voices). Nothing is loaded; the engine bytes are checked when the engine is created.
func NewProvider(wasm []byte, root, dataDir string) *Provider {
	p := &Provider{wasm: wasm, root: root, dataDir: dataDir}
	if p.dataDir == "" {
		p.dataDir = root
	}
	if root == "" {
		return p
	}
	for _, v := range phonon.Voices(root, p.dataDir) {
		if lang := phonon.Language(v.Language); v.Installed && lang != "" {
			p.voices = append(p.voices, voiceFile{interp.SpeechVoice{Name: v.Name, Language: lang}, v.ID})
		}
	}
	return p
}

func speechErr(code int, detail string, final bool) *interp.SpeechError {
	return &interp.SpeechError{Code: code, Detail: detail, Final: final}
}

// Voices lists the installed voices in catalogue order. It loads nothing.
func (p *Provider) Voices() []interp.SpeechVoice {
	out := make([]interp.SpeechVoice, len(p.voices))
	for i, v := range p.voices {
		out[i] = v.SpeechVoice
	}
	return out
}

// Synthesize speaks text with the voice at index voice of Voices in language (en fr de es pt). Every error is an
// *interp.SpeechError: 5 for a text the module refuses, 96 for a voice file that cannot be used, 95 otherwise. A
// fault of the engine (a trap, a closed instance, a bad pointer) drops the instance and retries once with a new
// one, as the browser runtime does (spec 4.5). MaxAborts faults in a row stop the provider for the run.
func (p *Provider) Synthesize(ctx context.Context, voice int, language, text string) (pcm24, pcm16 []float32, err error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	defer func() {
		if r := recover(); r != nil {
			p.dropEngine()
			pcm24, pcm16, err = nil, nil, speechErr(95, "engine failed", false)
		}
	}()
	if voice < 0 || voice >= len(p.voices) {
		return nil, nil, speechErr(96, "unknown voice", false)
	}
	if err := p.usable(); err != nil {
		return nil, nil, err
	}
	if err := p.acquire(ctx); err != nil {
		return nil, nil, err
	}
	for try := 0; ; try++ {
		s, err := p.attempt(ctx, voice, language, text)
		if err == nil {
			p.aborts = 0
			return s.PCM24, s.PCM16, nil
		}
		var se *interp.SpeechError
		if errors.As(err, &se) {
			return nil, nil, se
		}
		p.dropEngine()
		if ctx.Err() != nil {
			return nil, nil, speechErr(95, "time limit", false)
		}
		p.aborts++
		if p.aborts >= MaxAborts {
			p.stopped = true
			return nil, nil, speechErr(95, "engine stopped after repeated failures", true)
		}
		if try > 0 {
			return nil, nil, speechErr(95, "engine failed", false)
		}
	}
}

// usable reports a state in which the provider gives no more speech.
func (p *Provider) usable() error {
	switch {
	case p.closed:
		return speechErr(95, "closed", true)
	case p.stopped:
		return speechErr(95, "engine stopped after repeated failures", true)
	case p.failed != nil:
		return p.failed
	}
	return nil
}

// acquire takes the speech slot for this provider (once). A wait ends after SlotWait, after which the provider stays
// busy, or when the context ends.
func (p *Provider) acquire(ctx context.Context) error {
	if p.held {
		return nil
	}
	if p.busy {
		return speechErr(95, "busy", true)
	}
	select {
	case slot <- struct{}{}:
		p.held = true
		return nil
	default:
	}
	t := time.NewTimer(SlotWait)
	defer t.Stop()
	select {
	case slot <- struct{}{}:
		p.held = true
		return nil
	case <-t.C:
		p.busy = true
		return speechErr(95, "busy", true)
	case <-ctx.Done():
		return speechErr(95, "time limit", false)
	}
}

// attempt runs one synthesis on the current engine, after creating it and prompting the voice where needed. An
// error that the module reports without a fault while the context is alive belongs to the text: error 5.
func (p *Provider) attempt(ctx context.Context, voice int, language, text string) (*Sound, error) {
	if err := p.ensureEngine(ctx); err != nil {
		return nil, err
	}
	v, err := p.ensureVoice(ctx, voice)
	if err != nil {
		return nil, err
	}
	s, err := p.eng.Synthesize(ctx, v, language, text)
	if err != nil && !p.eng.dead && ctx.Err() == nil {
		return nil, speechErr(5, err.Error(), false)
	}
	return s, err
}

// ensureEngine creates the engine and loads the model from the checked files. A model or engine that cannot be
// used makes speech unavailable for the rest of the run; a context that ends during the load does not.
func (p *Provider) ensureEngine(ctx context.Context) error {
	if p.eng != nil {
		return nil
	}
	if err := phonon.ModelReady(p.root); err != nil {
		p.failed = speechErr(95, "model not available", true)
		return p.failed
	}
	e, err := New(ctx, p.wasm)
	if err == nil {
		if err = p.load(ctx, e); err != nil {
			e.Close()
		}
	}
	if err != nil {
		if ctx.Err() != nil {
			return err
		}
		p.failed = speechErr(95, "model or engine failed", true)
		return p.failed
	}
	p.eng, p.prompted = e, map[int]int32{}
	return nil
}

// modelFile is the checked path of one model file (phonon.ModelPath checks the name and the size).
func (p *Provider) modelFile(name string) (string, error) {
	path, _, err := phonon.ModelPath(p.root, name)
	return path, err
}

// load reads the tokenizer and the configuration and lets the module read the weights through host_read: ReadAt
// straight from the model file that phonon.ModelReady has checked. The file is closed when tts_load returns.
func (p *Provider) load(ctx context.Context, e *Engine) error {
	tokPath, err := p.modelFile(modelTokenizer)
	if err != nil {
		return err
	}
	cfgPath, err := p.modelFile(modelConfig)
	if err != nil {
		return err
	}
	wPath, err := p.modelFile(modelWeights)
	if err != nil {
		return err
	}
	tok, err := os.ReadFile(tokPath)
	if err != nil {
		return err
	}
	cfg, err := os.ReadFile(cfgPath)
	if err != nil {
		return err
	}
	f, err := os.Open(wPath)
	if err != nil {
		return err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return err
	}
	return e.Load(ctx, f, st.Size(), tok, cfg)
}

// ensureVoice prompts the voice once per engine. phonon.VoicePath finds and checks the file again. A voice that
// cannot be read or that the module refuses gives 96. A seventh voice reloads the engine, which frees the others
// (engine.go wraps no tts_free_voice).
func (p *Provider) ensureVoice(ctx context.Context, voice int) (int32, error) {
	if v, ok := p.prompted[voice]; ok {
		return v, nil
	}
	if len(p.prompted) >= MaxVoices {
		p.dropEngine()
		if err := p.ensureEngine(ctx); err != nil {
			return 0, err
		}
	}
	path, err := phonon.VoicePath(p.root, p.dataDir, p.voices[voice].id)
	if err != nil {
		return 0, speechErr(96, "voice not available", false)
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return 0, speechErr(96, "voice not available", false)
	}
	v, err := p.eng.AddVoice(ctx, b)
	if err != nil {
		if !p.eng.dead && ctx.Err() == nil {
			return 0, speechErr(96, "voice not available", false)
		}
		return 0, err
	}
	p.prompted[voice] = v
	return v, nil
}

// dropEngine closes the instance; the next call creates a new one and loads the model again.
func (p *Provider) dropEngine() {
	if p.eng != nil {
		p.eng.Close()
		p.eng, p.prompted = nil, nil
	}
}

// Close releases the instance and the slot. It is idempotent; later calls return 95. After an instance with the
// model was closed, the freed memory goes back to the system.
func (p *Provider) Close() {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.closed {
		return
	}
	p.closed = true
	loaded := p.eng != nil
	p.dropEngine()
	if p.held {
		p.held = false
		<-slot
	}
	if loaded {
		debug.FreeOSMemory()
	}
}
