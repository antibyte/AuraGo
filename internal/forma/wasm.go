package forma

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"time"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
	"github.com/ulikunitz/xz"
)

// Version is the upstream Sculta compiler version recorded with each build.
const Version = "0.5.1"

const (
	wasmSHA256 = "1392ba0f5ca80f8e6409fd5624d656767a8a93ff405be5dfcacc371529299416"
	wasmSize   = 2990378
	// A maximum of two in-flight jobs keeps guest linear memory below 256 MiB.
	maxConcurrent = 2
	memoryPages   = 2048
	jobTimeout    = 12 * time.Second
)

//go:embed sculta.wasm.xz
var compressedWASM []byte

// Engine shares compiled code. Each request owns an isolated guest instance.
type Engine struct {
	runtime wazero.Runtime
	module  wazero.CompiledModule
	slots   chan struct{}
}

func NewEngine(ctx context.Context) (*Engine, error) {
	ctx, cancel := context.WithTimeout(ctx, jobTimeout)
	defer cancel()

	r, err := xz.NewReader(bytes.NewReader(compressedWASM))
	if err != nil {
		return nil, fmt.Errorf("open Forma WASM: %w", err)
	}
	binary, err := io.ReadAll(io.LimitReader(r, wasmSize+1))
	if err != nil {
		return nil, fmt.Errorf("read Forma WASM: %w", err)
	}
	digest := sha256.Sum256(binary)
	if len(binary) != wasmSize || hex.EncodeToString(digest[:]) != wasmSHA256 {
		return nil, errors.New("Forma WASM integrity check failed")
	}

	runtime := wazero.NewRuntimeWithConfig(ctx, wazero.NewRuntimeConfig().
		WithMemoryLimitPages(memoryPages).
		WithCloseOnContextDone(true).
		WithDebugInfoEnabled(false))
	module, err := runtime.CompileModule(ctx, binary)
	if err != nil {
		_ = runtime.Close(context.WithoutCancel(ctx))
		return nil, fmt.Errorf("compile Forma WASM: %w", err)
	}
	if len(module.ImportedFunctions()) != 0 || len(module.ImportedMemories()) != 0 {
		_ = runtime.Close(context.WithoutCancel(ctx))
		return nil, errors.New("Forma WASM must run without host imports")
	}
	return &Engine{runtime: runtime, module: module, slots: make(chan struct{}, maxConcurrent)}, nil
}

func (e *Engine) Close(ctx context.Context) error {
	return e.runtime.Close(ctx)
}

func (e *Engine) run(ctx context.Context, fn func(context.Context, guest) error) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	select {
	case e.slots <- struct{}{}:
		defer func() { <-e.slots }()
	default:
		return ErrBusy
	}

	ctx, cancel := context.WithTimeout(ctx, jobTimeout)
	defer cancel()
	// No WASI, clocks, environment, filesystem, or network are supplied.
	module, err := e.runtime.InstantiateModule(ctx, e.module,
		wazero.NewModuleConfig().WithName("").WithStartFunctions())
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("instantiate Forma WASM: %w", err)
	}
	defer module.Close(context.WithoutCancel(ctx))
	if err := fn(ctx, guest{module}); err != nil {
		return err
	}
	return ctx.Err()
}

type guest struct{ api.Module }
type guestError string

func (e guestError) Error() string { return string(e) }

func (w guest) call(ctx context.Context, name string, args ...uint64) (uint64, error) {
	f := w.ExportedFunction(name)
	if f == nil {
		return 0, fmt.Errorf("Forma WASM export %s is missing", name)
	}
	values, err := f.Call(ctx, args...)
	if err != nil {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}
		// In particular, bounded guest allocator failures trap here.
		return 0, fmt.Errorf("%w: Forma could not complete %s", ErrLimit, name)
	}
	if len(values) != 1 {
		return 0, fmt.Errorf("Forma WASM export %s returned an unexpected value", name)
	}
	return values[0], nil
}

func (w guest) input(ctx context.Context, value string) (uint64, uint64, error) {
	size := uint64(len(value))
	ptr, err := w.call(ctx, "sculta_alloc", size)
	if err != nil {
		return 0, 0, err
	}
	// The entire guest heap is released when the request ends.
	if ptr == 0 || !w.Memory().WriteString(uint32(ptr), value) {
		return 0, 0, errors.New("Forma WASM input pointer is out of bounds")
	}
	return ptr, size, nil
}

func (w guest) result(ctx context.Context, maxBytes int, name string, args ...uint64) ([]byte, error) {
	size, err := w.call(ctx, name, args...)
	if err != nil {
		return nil, err
	}
	if size > uint64(maxBytes) {
		return nil, fmt.Errorf("%w: Forma %s exceeds %d bytes", ErrLimit, name, maxBytes)
	}
	ptr, err := w.call(ctx, "sculta_result_ptr")
	if err != nil {
		return nil, err
	}
	failed, err := w.call(ctx, "sculta_result_is_err")
	if err != nil {
		return nil, err
	}
	contents, ok := w.Memory().Read(uint32(ptr), uint32(size))
	if !ok {
		return nil, errors.New("Forma WASM result pointer is out of bounds")
	}
	if failed != 0 {
		return nil, guestError(diagnosticText(string(contents)))
	}
	return bytes.Clone(contents), nil
}
