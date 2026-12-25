package ir

import (
	"cmp"
	"runtime"
	"slices"
	"sync"
	"sync/atomic"
)

// Below parallelFuncs functions or parallelSize blocks and values, goroutines cost more than
// they save. maxWorkers bounds them for one call; several compiles may run at once.
const (
	maxWorkers    = 8
	parallelFuncs = 16
	parallelSize  = 4000
)

// ForEachFunc calls fn(worker, i) once for every index i of funcs and returns when all calls
// have ended. A call may only change funcs[i] and data no other call touches. worker is below 8
// and no two calls with the same worker run at once, so it can index scratch state.
//
// With enough work the calls run on up to min(GOMAXPROCS, 8) goroutines, the largest functions
// first, so results must not depend on the order. Otherwise they run in order on the calling
// goroutine. A panic is raised on the calling goroutine with its value; of several the one of
// the lowest index wins, as in a loop over funcs.
func ForEachFunc(funcs []*Func, fn func(worker, i int)) {
	workers := min(runtime.GOMAXPROCS(0), maxWorkers, len(funcs))
	var sizes []int
	if workers > 1 && len(funcs) >= parallelFuncs {
		sizes = make([]int, len(funcs))
		total := 0
		for i, f := range funcs {
			for _, b := range f.Blocks {
				sizes[i] += 1 + len(b.Values)
			}
			total += sizes[i]
		}
		if total < parallelSize {
			sizes = nil
		}
	}
	if sizes == nil {
		for i := range funcs {
			fn(0, i)
		}
		return
	}
	order := make([]int, len(funcs))
	for i := range order {
		order[i] = i
	}
	slices.SortFunc(order, func(a, b int) int { return cmp.Compare(sizes[b], sizes[a]) })
	panics := make([]any, len(funcs))
	var next atomic.Int64
	work := func(worker int) {
		for {
			k := int(next.Add(1)) - 1
			if k >= len(order) {
				return
			}
			i := order[k]
			func() {
				defer func() { panics[i] = recover() }()
				fn(worker, i)
			}()
		}
	}
	var wg sync.WaitGroup
	for w := 1; w < workers; w++ {
		wg.Go(func() { work(w) })
	}
	work(0)
	wg.Wait()
	for _, r := range panics {
		if r != nil {
			panic(r)
		}
	}
}
