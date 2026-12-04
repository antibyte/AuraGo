package tools

import (
	"runtime"
	"testing"

	"aurago/internal/config"
)

func TestIsolatedExecutionConfigured(t *testing.T) {
	mk := func(unsafe, unsandboxed bool) *config.Config {
		cfg := &config.Config{}
		cfg.Agent.AllowUnsafeHostExecution = unsafe
		cfg.Agent.AllowUnsandboxedShell = unsandboxed
		return cfg
	}
	shellWithUnsandboxed := runtime.GOOS == "windows"
	cases := []struct {
		name       string
		cfg        *config.Config
		wantShell  bool
		wantPython bool
	}{
		{"nil config is isolated", nil, true, true},
		{"secure defaults", mk(false, false), true, true},
		{"unsafe host execution", mk(true, false), false, false},
		{"unsandboxed shell", mk(false, true), shellWithUnsandboxed, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsolatedExecutionConfigured(tc.cfg, true); got != tc.wantShell {
				t.Errorf("shell = %v, want %v", got, tc.wantShell)
			}
			if got := IsolatedExecutionConfigured(tc.cfg, false); got != tc.wantPython {
				t.Errorf("python = %v, want %v", got, tc.wantPython)
			}
		})
	}
}
