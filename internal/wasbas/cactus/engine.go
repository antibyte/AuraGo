// Package cactus runs the pinned Cactus engine (cactus.wasm) under wazero for the WasBas interpreter. It has no file
// system, no network and no host functions beyond the 16 inert imports of module a.
//
// The engine is third-party WebAssembly and everything it returns is untrusted data: every pointer and length is
// checked against the memory size before a read, output buffers are bounded, and no call into the engine can panic
// into the caller.
package cactus

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math"
	"runtime"
	"sync"
	"time"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"

	"aurago/internal/wasbas/models"
)

// Limits (X9 of the stage 4 plan).
const (
	MemoryPages = 8192              // 512 MiB; the module declares 258..32768 pages
	CallLimit   = 150 * time.Second // per provider call (interp enforces it; a backstop in the interruptible mode)
	SlotWait    = 10 * time.Second  // how long a provider waits for the one engine slot
	OutCap      = 65536             // complete
	MediaOutCap = 262144            // transcribe, describe
	MaxTokens   = 256
	MaxAborts   = 3

	lastErrorCap = 4096  // bytes read from cactus_last_error
	maxEmbedDim  = 65536 // an embedding wider than this is not believable
)

// The export letters of the pinned cactus.js (assignWasmExports).
const (
	xCtor      = "r"
	xLastError = "s"
	xInit      = "u"
	xReset     = "v"
	xTranscr   = "y"
	xDescribe  = "z"
	xLoad      = "A"
	xModels    = "B"
	xSetAudio  = "C"
	xComplete  = "E"
	xEmbed     = "F"
	xFree      = "G"
	xMalloc    = "H"
)

var exportLetters = []string{xCtor, xLastError, xInit, xReset, xTranscr, xDescribe, xLoad, xModels, xSetAudio, xComplete, xEmbed, xFree, xMalloc}

// Supported reports whether the engine can run on this platform: wazero's compiler engine exists only on amd64 and
// arm64, and its interpreter is far too slow for the engine's initialisation.
func Supported() bool { return runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64" }

// CheckEngine verifies the engine bytes against the pinned size and SHA-256. It must pass before any byte of the
// engine is compiled.
func CheckEngine(wasm []byte) error {
	pin, ok := models.EngineInfo.Files["cactus.wasm"]
	if !ok || int64(len(wasm)) != pin.Size {
		return errors.New("cactus: engine size differs")
	}
	sum := sha256.Sum256(wasm)
	if hex.EncodeToString(sum[:]) != pin.SHA256 {
		return errors.New("cactus: engine checksum differs")
	}
	return nil
}

// shared is the process-wide state of one provider mode: one runtime and one compiled module, built on first use
// and kept for the life of the process (this is the compilation cache). The first error is kept as well.
type shared struct {
	mu  sync.Mutex
	rt  wazero.Runtime
	mod wazero.CompiledModule
	err error
}

// states[0] is the interruptible mode (the runtime closes a module when the call context is done), states[1] is the
// NoInterrupt mode. A process that uses one mode builds only that one.
var states [2]shared

// compiled returns the runtime and the compiled module of a mode. The caller has checked the engine bytes.
func compiled(wasm []byte, noInterrupt bool) (wazero.Runtime, wazero.CompiledModule, error) {
	s := &states[0]
	if noInterrupt {
		s = &states[1]
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.err != nil {
		return nil, nil, s.err
	}
	if s.mod != nil {
		return s.rt, s.mod, nil
	}
	ctx := context.Background()
	cfg := wazero.NewRuntimeConfigCompiler().
		WithCoreFeatures(api.CoreFeaturesV2).
		WithMemoryLimitPages(MemoryPages).
		WithCloseOnContextDone(!noInterrupt)
	rt := wazero.NewRuntimeWithConfig(ctx, cfg)
	if _, err := hostModule(rt).Instantiate(ctx); err != nil {
		rt.Close(ctx)
		s.err = fmt.Errorf("cactus: host module: %w", err)
		return nil, nil, s.err
	}
	cm, err := rt.CompileModule(ctx, wasm)
	if err != nil {
		rt.Close(ctx)
		s.err = fmt.Errorf("cactus: compile: %w", err)
		return nil, nil, s.err
	}
	s.rt, s.mod = rt, cm
	return rt, cm, nil
}

// callError is an error of a call into the engine (a trap, a host panic, a closed module, a context that ended
// before the call, or a pointer that does not fit the memory). pre marks an error that arose before the engine ran.
type callError struct {
	what string
	err  error
	pre  bool
}

func (e *callError) Error() string { return "cactus: " + e.what + ": " + e.err.Error() }
func (e *callError) Unwrap() error { return e.err }

// instance is one engine instance of the compiled module.
type instance struct {
	mod     api.Module
	fns     map[string]api.Function
	initKey string          // system + NUL + tools of the last cactus_init, "" when none
	loaded  map[string]bool // models loaded into this instance
	dead    bool            // a call failed: the memory is not touched again
	tracked []uint32        // blocks of the running call, freed by release
}

// newInstance instantiates the module and runs the constructor.
func newInstance(ctx context.Context, rt wazero.Runtime, cm wazero.CompiledModule) (*instance, error) {
	mod, err := rt.InstantiateModule(ctx, cm, wazero.NewModuleConfig().WithName("").WithStartFunctions())
	if err != nil {
		return nil, &callError{what: "instantiate", err: err}
	}
	in := &instance{mod: mod, fns: make(map[string]api.Function, len(exportLetters)), loaded: map[string]bool{}}
	for _, l := range exportLetters {
		f := mod.ExportedFunction(l)
		if f == nil {
			in.close()
			return nil, &callError{what: "export " + l, err: errors.New("missing")}
		}
		in.fns[l] = f
	}
	if _, err := in.call(ctx, xCtor); err != nil {
		in.close()
		return nil, err
	}
	return in, nil
}

// close closes the module. It is safe to call more than once.
func (in *instance) close() {
	if in == nil || in.mod == nil {
		return
	}
	in.dead = true
	_ = in.mod.Close(context.Background())
}

// call runs one export. It returns errors and never panics. A context that is already done is reported before the
// engine runs (pre), which leaves the instance usable.
func (in *instance) call(ctx context.Context, letter string, args ...uint64) (res uint64, err error) {
	defer func() {
		if r := recover(); r != nil {
			in.dead = true
			res, err = 0, &callError{what: letter, err: fmt.Errorf("panic: %v", r)}
		}
	}()
	if in.dead || in.mod == nil || in.mod.IsClosed() {
		in.dead = true
		return 0, &callError{what: letter, err: errors.New("instance closed")}
	}
	if cerr := ctx.Err(); cerr != nil {
		return 0, &callError{what: letter, err: cerr, pre: true}
	}
	r, cerr := in.fns[letter].Call(ctx, args...)
	if cerr != nil {
		in.dead = true
		return 0, &callError{what: letter, err: cerr}
	}
	if len(r) > 0 {
		return r[0], nil
	}
	return 0, nil
}

// fault reports an engine answer that cannot be right (a pointer outside the memory). The caller treats it like a
// trap: the instance is replaced.
func (in *instance) fault(what string) error {
	in.dead = true
	return &callError{what: what, err: errors.New("pointer outside the memory")}
}

// memory returns the current memory. It is fetched again after every call: a call can grow it.
func (in *instance) memory() api.Memory {
	if in.mod == nil {
		return nil
	}
	return in.mod.Memory()
}

// view returns n bytes at ptr, aliasing the memory, after checking them against the memory size.
func (in *instance) view(ptr uint32, n uint32) ([]byte, error) {
	mem := in.memory()
	if mem == nil {
		return nil, in.fault("memory")
	}
	if uint64(ptr)+uint64(n) > uint64(mem.Size()) {
		return nil, in.fault("view")
	}
	b, ok := mem.Read(ptr, n)
	if !ok {
		return nil, in.fault("view")
	}
	return b, nil
}

// malloc allocates a block that release frees when the call ends.
func (in *instance) malloc(ctx context.Context, n uint64) (uint32, error) {
	p, err := in.mallocRaw(ctx, n)
	if err == nil {
		in.tracked = append(in.tracked, p)
	}
	return p, err
}

// release frees every tracked block. A dead instance is left alone, like its memory.
func (in *instance) release(ctx context.Context) error {
	var first error
	blocks := in.tracked
	in.tracked = nil
	for _, p := range blocks {
		if err := in.free(ctx, p); err != nil && first == nil {
			first = err
		}
	}
	return first
}

// mallocRaw allocates n bytes (at least 1) inside the instance and checks the block against the memory size.
func (in *instance) mallocRaw(ctx context.Context, n uint64) (uint32, error) {
	if n == 0 {
		n = 1
	}
	if n > uint64(MemoryPages)*65536 {
		return 0, aiErr(93, "out of memory")
	}
	r, err := in.call(ctx, xMalloc, n)
	if err != nil {
		return 0, err
	}
	p := uint32(r)
	if p == 0 {
		return 0, aiErr(93, "out of memory")
	}
	if _, err := in.view(p, uint32(n)); err != nil {
		return 0, err
	}
	return p, nil
}

// free releases a block. A dead instance is left alone. The context cannot end the call: cleanup must finish.
func (in *instance) free(ctx context.Context, p uint32) error {
	if p == 0 || in.dead {
		return nil
	}
	_, err := in.call(context.WithoutCancel(ctx), xFree, uint64(p))
	return err
}

// putString copies s into the instance with a terminating NUL. An empty string is the null pointer, like
// ai-worker.js str().
func (in *instance) putString(ctx context.Context, s string) (uint32, error) {
	if s == "" {
		return 0, nil
	}
	p, err := in.malloc(ctx, uint64(len(s))+1)
	if err != nil {
		return 0, err
	}
	b, err := in.view(p, uint32(len(s))+1)
	if err != nil {
		return 0, err
	}
	copy(b, s)
	b[len(s)] = 0
	return p, nil
}

// cString reads the NUL-terminated string at p, at most max bytes, and copies it out of the memory. Null is "".
func (in *instance) cString(p uint32, max uint32) (string, error) {
	if p == 0 {
		return "", nil
	}
	mem := in.memory()
	if mem == nil {
		return "", in.fault("memory")
	}
	size := mem.Size()
	if p >= size {
		return "", in.fault("string")
	}
	n := max
	if uint64(p)+uint64(n) > uint64(size) {
		n = size - p
	}
	b, ok := mem.Read(p, n)
	if !ok {
		return "", in.fault("string")
	}
	for i, c := range b {
		if c == 0 {
			b = b[:i]
			break
		}
	}
	return string(b), nil
}

// lastError reads cactus_last_error, bounded. Any failure gives "".
func (in *instance) lastError(ctx context.Context) string {
	r, err := in.call(context.WithoutCancel(ctx), xLastError)
	if err != nil {
		return ""
	}
	s, err := in.cString(uint32(r), lastErrorCap)
	if err != nil {
		return ""
	}
	return s
}

// i32 reads an engine result as the signed 32-bit code it is.
func i32(v uint64) int32 { return int32(uint32(v)) }

// readFloats reads n little-endian float32 values at p.
func (in *instance) readFloats(p uint32, n int) ([]float32, error) {
	b, err := in.view(p, uint32(n)*4)
	if err != nil {
		return nil, err
	}
	out := make([]float32, n)
	for i := range out {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(b[i*4:]))
	}
	return out, nil
}

// readFileInto fills dst from f in chunks of 1 MiB, hands every chunk to sum, and reports whether f held exactly
// len(dst) bytes.
func readFileInto(f io.Reader, dst []byte, sum func([]byte)) (bool, error) {
	const chunk = 1 << 20
	for off := 0; off < len(dst); {
		n := len(dst) - off
		if n > chunk {
			n = chunk
		}
		got, err := f.Read(dst[off : off+n])
		sum(dst[off : off+got])
		off += got
		if err == io.EOF && off < len(dst) {
			return false, nil
		}
		if err != nil && err != io.EOF {
			return false, err
		}
	}
	var one [1]byte
	n, _ := f.Read(one[:])
	return n == 0, nil
}
