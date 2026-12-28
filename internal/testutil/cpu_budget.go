package testutil

import (
	"os"
	"runtime/debug"
	"testing"
	"time"

	"github.com/shirou/gopsutil/v4/process"
)

// measureCPU returns the time spent by this test process, including GC and
// system calls. Use only for serial, CPU-bound tests. Keep wall time visible
// and use it as the budget clock when process accounting is unavailable.
func measureCPU(t *testing.T, run func()) time.Duration {
	t.Helper()
	p, err := process.NewProcess(int32(os.Getpid()))
	if err == nil {
		before, err := p.Times()
		if err == nil {
			start := time.Now()
			run()
			wall := time.Since(start)
			if after, err := p.Times(); err == nil {
				cpu := time.Duration((after.User - before.User + after.System - before.System) * float64(time.Second))
				t.Logf("CPU %v, elapsed %v", cpu, wall)
				return cpu
			}
			return wall
		}
	}
	start := time.Now()
	run()
	return time.Since(start)
}

// CheckCPUBudget measures a repeatable, serial workload. Check correctness
// inside run on every sample. Race instrumentation changes the cost of each access.
func CheckCPUBudget(t *testing.T, name string, budget time.Duration, run func()) {
	t.Helper()
	elapsed := measureCPU(t, run)
	if elapsed <= budget {
		return
	}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, setting := range info.Settings {
			if setting.Key == "-race" && setting.Value == "true" {
				t.Logf("%s: %v with race instrumentation (native budget %v)", name, elapsed, budget)
				return
			}
		}
	}
	// A single sample can include an unrelated GC or a cold page fault.
	for range 2 {
		elapsed = min(elapsed, measureCPU(t, run))
		if elapsed <= budget {
			return
		}
	}
	t.Errorf("%s took %v, CPU budget %v", name, elapsed, budget)
}
