package speech

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"runtime"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
)

// Limits and the fixed generation settings of spec 4.1.
const (
	MemoryPages  = 4096        // 256 MiB; the plain module peaked at 152 MB in the probe
	MaxSamples   = 24000 * 120 // 120 s of 24 kHz audio: the longest speech sound (spec 7)
	MaxTextUnits = 2000        // UTF-16 units per text (spec 3)
	MaxLangBytes = 16
	Temperature  = float32(0.3) // spec 4.1: fixed, so the same text, voice and engine give the same audio
	Seed         = uint64(4242424242424242)

	stepFrames   = 2
	lastErrorCap = 4096
)

var exportNames = []string{"wb_abi_version", "wb_alloc", "wb_free", "wb_last_error", "tts_load", "tts_add_voice", "tts_start", "tts_next_chunk", "tts_steps", "tts_pcm_len", "tts_levels", "tts_levels_len", "tts_resample16", "tts_stop", "tts_frame_len"}

// cache shares compiled code between engines of one process.
var cache = wazero.NewCompilationCache()

// Supported reports whether the module can run: wazero's compiler exists only on amd64 and arm64.
func Supported() bool { return runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64" }

// Sound is one synthesized text.
type Sound struct {
	PCM24  []float32 // 24 kHz mono
	PCM16  []float32 // the 16 kHz copy (tts_resample16)
	Levels []float32 // one value per 20 ms
	Chunks int
}

// Engine is one instance of the plain module with its own runtime. Everything the module returns is checked: every
// pointer and length is compared with the memory size before a read, and no call can panic into the caller.
type Engine struct {
	rt      wazero.Runtime
	mod     api.Module
	fns     map[string]api.Function
	weights io.ReaderAt // set only while tts_load runs
	size    int64
	readErr error
	dead    bool
}

// New checks the module against its pin, compiles and instantiates it.
func New(ctx context.Context, wasm []byte) (*Engine, error) {
	if !Supported() {
		return nil, errors.New("speech: the wazero compiler does not run on " + runtime.GOARCH)
	}
	if err := CheckEngine("wasbas-speech.wasm", wasm); err != nil {
		return nil, err
	}
	e := &Engine{fns: make(map[string]api.Function, len(exportNames))}
	cfg := wazero.NewRuntimeConfigCompiler().WithCoreFeatures(api.CoreFeaturesV2).WithMemoryLimitPages(MemoryPages).WithCompilationCache(cache).WithCloseOnContextDone(true)
	e.rt = wazero.NewRuntimeWithConfig(ctx, cfg)
	vt := api.ValueTypeI32
	if _, err := e.rt.NewHostModuleBuilder("env").NewFunctionBuilder().
		WithGoModuleFunction(api.GoModuleFunc(e.hostRead), []api.ValueType{vt, vt, vt}, []api.ValueType{vt}).
		Export("host_read").Instantiate(ctx); err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: host module: %w", err)
	}
	cm, err := e.rt.CompileModule(ctx, wasm)
	if err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: compile: %w", err)
	}
	mod, err := e.rt.InstantiateModule(ctx, cm, wazero.NewModuleConfig().WithName("").WithStartFunctions())
	if err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: instantiate: %w", err)
	}
	e.mod = mod
	for _, name := range exportNames {
		f := mod.ExportedFunction(name)
		if f == nil {
			e.Close()
			return nil, fmt.Errorf("speech: export %s missing", name)
		}
		e.fns[name] = f
	}
	v, err := e.call(ctx, "wb_abi_version")
	if err != nil || uint32(v) != uint32(EngineInfo.ABI) {
		e.Close()
		return nil, fmt.Errorf("speech: module ABI %d, want %d (%v)", uint32(v), EngineInfo.ABI, err)
	}
	return e, nil
}

// Close releases the runtime. It is safe to call more than once.
func (e *Engine) Close() error {
	if e == nil || e.rt == nil {
		return nil
	}
	e.dead = true
	err := e.rt.Close(context.Background())
	e.rt, e.mod = nil, nil
	return err
}

// hostRead is env.host_read: it copies up to len bytes of the weights at offset to dst and returns the count.
func (e *Engine) hostRead(_ context.Context, m api.Module, stack []uint64) {
	off, dst, n := int64(uint32(stack[0])), uint32(stack[1]), uint32(stack[2])
	stack[0] = 0
	if e.weights == nil || n == 0 || off >= e.size {
		return
	}
	if rest := e.size - off; int64(n) > rest {
		n = uint32(rest)
	}
	buf, ok := m.Memory().Read(dst, n)
	if !ok {
		e.readErr = errors.New("speech: host_read target outside the memory")
		return
	}
	got, err := e.weights.ReadAt(buf, off)
	if err != nil && got < len(buf) && e.readErr == nil {
		e.readErr = fmt.Errorf("speech: read weights at %d: %w", off, err)
	}
	stack[0] = uint64(uint32(got))
}

// call runs one export; it returns errors and never panics. A failed call kills the instance.
func (e *Engine) call(ctx context.Context, name string, args ...uint64) (res uint64, err error) {
	defer func() {
		if r := recover(); r != nil {
			e.dead = true
			res, err = 0, fmt.Errorf("speech: %s: panic: %v", name, r)
		}
	}()
	if e.dead || e.mod == nil || e.mod.IsClosed() {
		e.dead = true
		return 0, fmt.Errorf("speech: %s: engine closed", name)
	}
	r, cerr := e.fns[name].Call(ctx, args...)
	if cerr != nil {
		e.dead = true
		if ce := ctx.Err(); ce != nil { // WithCloseOnContextDone: the module is closed and the call returns a sys.ExitError
			return 0, fmt.Errorf("speech: %s: %w (%v)", name, ce, cerr)
		}
		return 0, fmt.Errorf("speech: %s: %w", name, cerr)
	}
	if len(r) > 0 {
		return r[0], nil
	}
	return 0, nil
}

func signed(v uint64) int32 { return int32(uint32(v)) }

// view returns n bytes at ptr, aliasing the memory, after checking them against the memory size.
func (e *Engine) view(ptr, n uint32) ([]byte, error) {
	mem := e.mod.Memory()
	if mem == nil || uint64(ptr)+uint64(n) > uint64(mem.Size()) {
		e.dead = true
		return nil, errors.New("speech: pointer outside the memory")
	}
	b, ok := mem.Read(ptr, n)
	if !ok {
		e.dead = true
		return nil, errors.New("speech: pointer outside the memory")
	}
	return b, nil
}

type block struct{ ptr, n uint32 }

// put copies b into a wb_alloc block.
func (e *Engine) put(ctx context.Context, b []byte) (block, error) {
	if uint64(len(b)) >= uint64(MemoryPages)*65536 {
		return block{}, errors.New("speech: input larger than the memory")
	}
	r, err := e.call(ctx, "wb_alloc", uint64(len(b)))
	if err != nil {
		return block{}, err
	}
	blk := block{uint32(r), uint32(len(b))}
	if blk.ptr == 0 {
		return block{}, errors.New("speech: out of memory")
	}
	dst, err := e.view(blk.ptr, blk.n)
	if err != nil {
		return block{}, err
	}
	copy(dst, b)
	return blk, nil
}

// free gives a block back; a dead instance is left alone. The context cannot end the call.
func (e *Engine) free(ctx context.Context, blk block) {
	if blk.ptr != 0 && !e.dead {
		_, _ = e.call(context.WithoutCancel(ctx), "wb_free", uint64(blk.ptr), uint64(blk.n))
	}
}

// errorText reads wb_last_error, bounded; "" when there is none or it cannot be read.
func (e *Engine) errorText(ctx context.Context) string {
	r, err := e.call(context.WithoutCancel(ctx), "wb_last_error", 0, 0)
	n := uint32(r)
	if err != nil || n == 0 {
		return ""
	}
	n = min(n, lastErrorCap)
	blk, err := e.put(ctx, make([]byte, n))
	if err != nil {
		return ""
	}
	defer e.free(ctx, blk)
	if _, err := e.call(context.WithoutCancel(ctx), "wb_last_error", uint64(blk.ptr), uint64(n)); err != nil {
		return ""
	}
	b, err := e.view(blk.ptr, n)
	if err != nil {
		return ""
	}
	return string(b)
}

func (e *Engine) moduleError(ctx context.Context, what string) error {
	if msg := e.errorText(ctx); msg != "" {
		return fmt.Errorf("speech: %s: %s", what, msg)
	}
	return fmt.Errorf("speech: %s failed", what)
}

// readFloats copies n little-endian float32 values at p out of the memory.
func (e *Engine) readFloats(p uint32, n int) ([]float32, error) {
	if n < 0 || uint64(n)*4 > uint64(math.MaxUint32) {
		return nil, errors.New("speech: length out of range")
	}
	b, err := e.view(p, uint32(n)*4)
	if err != nil {
		return nil, err
	}
	out := make([]float32, n)
	for i := range out {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(b[i*4:]))
	}
	return out, nil
}

// result reads the float array at p whose length the export lenFn reports; more than max values is a fault.
func (e *Engine) result(ctx context.Context, p uint32, lenFn string, max int) ([]float32, error) {
	r, err := e.call(ctx, lenFn)
	if err != nil {
		return nil, err
	}
	n := int(uint32(r))
	if n > max {
		e.dead = true
		return nil, fmt.Errorf("speech: %s = %d, more than %d", lenFn, n, max)
	}
	if n == 0 {
		return nil, nil
	}
	return e.readFloats(p, n)
}

// Load loads the whole model (part 0). The module reads the weights through host_read only while this call runs.
func (e *Engine) Load(ctx context.Context, weights io.ReaderAt, size int64, tokenizer, config []byte) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if size <= 0 || size > math.MaxUint32 {
		return fmt.Errorf("speech: weights of %d bytes", size)
	}
	tok, err := e.put(ctx, tokenizer)
	if err != nil {
		return err
	}
	defer e.free(ctx, tok)
	cfg, err := e.put(ctx, config)
	if err != nil {
		return err
	}
	defer e.free(ctx, cfg)
	e.weights, e.size, e.readErr = weights, size, nil
	r, err := e.call(ctx, "tts_load", 0, uint64(size), uint64(tok.ptr), uint64(tok.n), uint64(cfg.ptr), uint64(cfg.n))
	e.weights = nil
	if err != nil {
		return err
	}
	if e.readErr != nil {
		return e.readErr
	}
	if signed(r) != 0 {
		return e.moduleError(ctx, "load")
	}
	return nil
}

// AddVoice prompts a voice from its safetensors bytes and returns its index.
func (e *Engine) AddVoice(ctx context.Context, voice []byte) (int32, error) {
	if err := ctx.Err(); err != nil {
		return 0, err
	}
	blk, err := e.put(ctx, voice)
	if err != nil {
		return 0, err
	}
	defer e.free(ctx, blk)
	r, err := e.call(ctx, "tts_add_voice", uint64(blk.ptr), uint64(blk.n))
	if err != nil {
		return 0, err
	}
	if signed(r) < 0 {
		return 0, e.moduleError(ctx, "voice")
	}
	return signed(r), nil
}

// Synthesize speaks one text with a prompted voice (or none when voice < 0) at the fixed temperature and seed.
func (e *Engine) Synthesize(ctx context.Context, voice int32, lang, text string) (*Sound, error) {
	if text == "" {
		return nil, errors.New("speech: empty text")
	}
	if len(lang) > MaxLangBytes {
		return nil, fmt.Errorf("speech: language longer than %d bytes", MaxLangBytes)
	}
	units := 0
	for _, r := range text {
		units++
		if r >= 0x10000 {
			units++
		}
		if units > MaxTextUnits {
			return nil, fmt.Errorf("speech: text longer than %d UTF-16 units", MaxTextUnits)
		}
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	tb, err := e.put(ctx, []byte(text))
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, tb)
	lb, err := e.put(ctx, []byte(lang))
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, lb)
	r, err := e.call(ctx, "tts_start", uint64(uint32(voice)), uint64(tb.ptr), uint64(tb.n), uint64(lb.ptr), uint64(lb.n), api.EncodeF32(Temperature), Seed)
	if err != nil {
		return nil, err
	}
	if signed(r) < 0 {
		return nil, e.moduleError(ctx, "text")
	}
	fl, err := e.call(ctx, "tts_frame_len")
	if err != nil {
		return nil, err
	}
	frame := int(uint32(fl))
	if frame <= 0 || frame > 48000 {
		return nil, fmt.Errorf("speech: frame length %d", frame)
	}
	s := &Sound{}
chunks:
	for {
		if err := ctx.Err(); err != nil {
			return nil, e.stopLine(ctx, err)
		}
		b, err := e.call(ctx, "tts_next_chunk")
		if err != nil {
			return nil, err
		}
		switch budget := signed(b); {
		case budget == -1:
			break chunks
		case budget < 0:
			return nil, e.moduleError(ctx, "chunk")
		}
		s.Chunks++
		for {
			if err := ctx.Err(); err != nil {
				return nil, e.stopLine(ctx, err)
			}
			p, err := e.call(ctx, "tts_steps", stepFrames)
			if err != nil {
				return nil, err
			}
			if uint32(p) == 0 {
				if msg := e.errorText(ctx); msg != "" {
					return nil, fmt.Errorf("speech: steps: %s", msg)
				}
				break
			}
			pcm, err := e.result(ctx, uint32(p), "tts_pcm_len", stepFrames*frame)
			if err != nil {
				return nil, err
			}
			lp, err := e.call(ctx, "tts_levels")
			if err != nil {
				return nil, err
			}
			levels, err := e.result(ctx, uint32(lp), "tts_levels_len", len(pcm))
			if err != nil {
				return nil, err
			}
			s.PCM24 = append(s.PCM24, pcm...)
			s.Levels = append(s.Levels, levels...)
			if len(s.PCM24) > MaxSamples {
				_, _ = e.call(context.WithoutCancel(ctx), "tts_stop")
				return nil, errors.New("speech: the text gives more than 120 seconds of audio")
			}
		}
	}
	pcm16, err := e.resample16(ctx, s.PCM24)
	if err != nil {
		return nil, err
	}
	s.PCM16 = pcm16
	return s, nil
}

// stopLine stops the running line in the module after the context ended between two calls, so the engine stays usable.
func (e *Engine) stopLine(ctx context.Context, cause error) error {
	_, _ = e.call(context.WithoutCancel(ctx), "tts_stop")
	return fmt.Errorf("speech: synthesis stopped: %w", cause)
}

// resample16 returns the module's 16 kHz copy: floor(2n/3) samples.
func (e *Engine) resample16(ctx context.Context, pcm []float32) ([]float32, error) {
	want := len(pcm) * 2 / 3
	if want == 0 {
		return nil, nil
	}
	raw := make([]byte, 4*len(pcm))
	for i, v := range pcm {
		binary.LittleEndian.PutUint32(raw[i*4:], math.Float32bits(v))
	}
	blk, err := e.put(ctx, raw)
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, blk)
	p, err := e.call(ctx, "tts_resample16", uint64(blk.ptr), uint64(len(pcm)))
	if err != nil {
		return nil, err
	}
	if uint32(p) == 0 {
		return nil, e.moduleError(ctx, "resample")
	}
	return e.readFloats(uint32(p), want)
}
