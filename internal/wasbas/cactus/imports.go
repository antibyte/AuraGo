package cactus

import (
	"context"
	"fmt"
	"math"
	"time"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
)

// startKey carries the provider's own start time to the clock import.
type startKey struct{}

// processStart is the clock base for calls that carry no provider start time.
var processStart = time.Now()

const (
	errnoBadf  = 8
	errnoInval = 28
	errnoFault = 21
	errnoNoent = 44
	errnoNotty = 59
)

// hostModule builds the module "a" the engine imports: exactly 16 inert functions. There is no file system, no
// network, no environment and no real standard output. The names are the minified letters of the pinned cactus.js.
func hostModule(rt wazero.Runtime) wazero.HostModuleBuilder {
	b := rt.NewHostModuleBuilder("a")
	i32, i64 := api.ValueTypeI32, api.ValueTypeI64
	add := func(name string, params, results []api.ValueType, fn func(ctx context.Context, m api.Module, s []uint64)) {
		b = b.NewFunctionBuilder().WithGoModuleFunction(api.GoModuleFunc(fn), params, results).Export(name)
	}
	neg := func(e int32) uint64 { return uint64(uint32(-e)) }
	ret := func(v uint64) func(ctx context.Context, m api.Module, s []uint64) {
		return func(ctx context.Context, m api.Module, s []uint64) { s[0] = v }
	}
	// a: __cxa_throw. A C++ throw is an abort of the instance.
	add("a", []api.ValueType{i32, i32, i32}, nil, func(ctx context.Context, m api.Module, s []uint64) {
		panic(fmt.Sprintf("C++ exception thrown (__cxa_throw ptr=%d type=%d dtor=%d)", uint32(s[0]), uint32(s[1]), uint32(s[2])))
	})
	// b: fd_close
	add("b", []api.ValueType{i32}, []api.ValueType{i32}, ret(errnoBadf))
	// c: fd_write(fd, iov, iovcnt, pnum). The bytes are discarded; only the total is reported back.
	add("c", []api.ValueType{i32, i32, i32, i32}, []api.ValueType{i32}, func(ctx context.Context, m api.Module, s []uint64) {
		iov, cnt, pnum := uint32(s[1]), uint32(s[2]), uint32(s[3])
		mem := m.Memory()
		if mem == nil || cnt > 1024 {
			s[0] = errnoInval
			return
		}
		var total uint32
		for i := uint32(0); i < cnt; i++ {
			l, ok := mem.ReadUint32Le(iov + i*8 + 4)
			if !ok {
				s[0] = errnoFault
				return
			}
			total += l
		}
		if !mem.WriteUint32Le(pnum, total) {
			s[0] = errnoFault
			return
		}
		s[0] = 0
	})
	// d: __syscall_fcntl64
	add("d", []api.ValueType{i32, i32, i32}, []api.ValueType{i32}, ret(neg(errnoBadf)))
	// e: _abort_js. An abort() of the engine is an abort of the instance.
	add("e", nil, nil, func(ctx context.Context, m api.Module, s []uint64) {
		panic("abort() called by cactus.wasm (_abort_js)")
	})
	// f: _munmap_js
	add("f", []api.ValueType{i32, i32, i32, i32, i32, i64}, []api.ValueType{i32}, ret(0))
	// g: fd_seek
	add("g", []api.ValueType{i32, i64, i32, i32}, []api.ValueType{i32}, ret(errnoBadf))
	// h: fd_read: no data
	add("h", []api.ValueType{i32, i32, i32, i32}, []api.ValueType{i32}, func(ctx context.Context, m api.Module, s []uint64) {
		if mem := m.Memory(); mem == nil || !mem.WriteUint32Le(uint32(s[3]), 0) {
			s[0] = errnoFault
			return
		}
		s[0] = 0
	})
	// i: __syscall_ioctl
	add("i", []api.ValueType{i32, i32, i32}, []api.ValueType{i32}, ret(neg(errnoNotty)))
	// j: environ_get: no variables
	add("j", []api.ValueType{i32, i32}, []api.ValueType{i32}, ret(0))
	// k: environ_sizes_get: zero variables, zero bytes
	add("k", []api.ValueType{i32, i32}, []api.ValueType{i32}, func(ctx context.Context, m api.Module, s []uint64) {
		mem := m.Memory()
		if mem == nil || !mem.WriteUint32Le(uint32(s[0]), 0) || !mem.WriteUint32Le(uint32(s[1]), 0) {
			s[0] = errnoFault
			return
		}
		s[0] = 0
	})
	// l: clock_time_get(clock, precision, ptime). Only the wall clock and the monotonic clock, the latter counted
	// from the provider's own start time.
	add("l", []api.ValueType{i32, i64, i32}, []api.ValueType{i32}, func(ctx context.Context, m api.Module, s []uint64) {
		clk := uint32(s[0])
		if clk > 3 {
			s[0] = errnoInval
			return
		}
		var ns uint64
		if clk == 0 {
			ns = uint64(time.Now().UnixNano())
		} else {
			start, ok := ctx.Value(startKey{}).(time.Time)
			if !ok {
				start = processStart
			}
			ns = uint64(time.Since(start).Nanoseconds()) + 1_000_000_000
		}
		if mem := m.Memory(); mem == nil || !mem.WriteUint64Le(uint32(s[2]), ns) {
			s[0] = errnoFault
			return
		}
		s[0] = 0
	})
	// m: emscripten_resize_heap(requested) -> 1 on success. The runtime's page limit decides how far it can grow.
	add("m", []api.ValueType{i32}, []api.ValueType{i32}, func(ctx context.Context, m api.Module, s []uint64) {
		req := uint32(s[0])
		mem := m.Memory()
		if mem == nil {
			s[0] = 0
			return
		}
		old := uint64(mem.Size())
		const maxHeap = uint64(2147483648)
		if uint64(req) > maxHeap {
			s[0] = 0
			return
		}
		align := func(x float64) uint64 { return (uint64(x) + 65535) / 65536 * 65536 }
		for cut := 1.0; cut <= 4; cut *= 2 {
			over := float64(old) * (1 + 0.2/cut)
			over = math.Min(over, float64(req)+100663296)
			nsz := align(math.Max(float64(req), over))
			if nsz > maxHeap {
				nsz = maxHeap
			}
			if nsz <= old {
				s[0] = 1
				return
			}
			pages := uint32((nsz - old + 65535) / 65536)
			if _, ok := mem.Grow(pages); ok {
				s[0] = 1
				return
			}
		}
		s[0] = 0
	})
	// n: __syscall_rmdir, o: __syscall_unlinkat, p: __syscall_openat: nothing exists
	add("n", []api.ValueType{i32}, []api.ValueType{i32}, ret(neg(errnoNoent)))
	add("o", []api.ValueType{i32, i32, i32}, []api.ValueType{i32}, ret(neg(errnoNoent)))
	add("p", []api.ValueType{i32, i32, i32, i32}, []api.ValueType{i32}, ret(neg(errnoNoent)))
	return b
}
