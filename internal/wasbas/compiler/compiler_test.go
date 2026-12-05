package compiler

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

const helloSrc = "Dim n As Integer\nn = 2\nPrint \"Hello\"; n\n"

func hello() *project.Project { return project.Single("main.bas", helloSrc) }

func hasCode(ds []diag.Diagnostic, code diag.Code) bool {
	for _, d := range ds {
		if d.Code == code {
			return true
		}
	}
	return false
}

func TestCheckReportsUndeclaredName(t *testing.T) {
	res := Check(context.Background(), project.Single("main.bas", "Print x\n"))
	if res.Sema == nil || res.FileSet == nil {
		t.Fatal("Check must return the sema result and a file set")
	}
	if !diag.HasErrors(res.Diagnostics) || !hasCode(res.Diagnostics, "WB2001") {
		t.Fatalf("want WB2001, got %v", res.Diagnostics)
	}
}

func TestCheckCleanProgram(t *testing.T) {
	res := Check(context.Background(), hello())
	if diag.HasErrors(res.Diagnostics) {
		t.Fatalf("unexpected errors: %v", res.Diagnostics)
	}
}

func TestIRLevels(t *testing.T) {
	cases := []struct {
		level   ir.Level
		profile ir.Profile
		want    ir.Profile
	}{
		{ir.L0, ir.ProfileNone, ir.ProfileNone},
		{ir.L1, ir.ProfileRelease, ir.ProfileNone},
		{ir.L2, ir.ProfileDebug, ir.ProfileDebug},
		{ir.L2, ir.ProfileIDERun, ir.ProfileIDERun},
		{ir.L2, ir.ProfileRelease, ir.ProfileRelease},
		{ir.L2, ir.ProfileNone, ir.ProfileIDERun},
	}
	for _, c := range cases {
		res := IR(context.Background(), hello(), c.level, c.profile)
		if res.Module == nil {
			t.Fatalf("%v/%v: no module: %v", c.level, c.profile, res.Diagnostics)
		}
		if res.Module.Level != c.level || res.Module.Profile != c.want {
			t.Fatalf("%v/%v: got level %v profile %v", c.level, c.profile, res.Module.Level, res.Module.Profile)
		}
		if err := ir.Verify(res.Module); err != nil {
			t.Fatalf("%v/%v: verify: %v", c.level, c.profile, err)
		}
	}
}

func TestBuildAllProfiles(t *testing.T) {
	for _, prof := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		res := Build(context.Background(), hello(), prof)
		if diag.HasErrors(res.Diagnostics) || res.Wasm == nil {
			t.Fatalf("%v: build failed: %v", prof, res.Diagnostics)
		}
		if res.Profile != prof || !strings.HasPrefix(string(res.Wasm), "\x00asm") {
			t.Fatalf("%v: bad module header or profile %v", prof, res.Profile)
		}
		if err := wasm.Validate(res.Wasm); err != nil {
			t.Fatalf("%v: validate: %v", prof, err)
		}
		var m struct {
			Version int
			Profile string
			Stmts   [][5]int
		}
		if err := json.Unmarshal(res.DebugMap, &m); err != nil {
			t.Fatalf("%v: debug map: %v", prof, err)
		}
		if m.Version != 1 || m.Profile != prof.String() || len(m.Stmts) == 0 {
			t.Fatalf("%v: debug map %+v", prof, m)
		}
		if len(res.Modules) == 0 || res.Modules[0] != "core" || !slices.Contains(res.Modules, "console") {
			t.Fatalf("%v: modules %v", prof, res.Modules)
		}
		if !slices.Contains(res.Imports, "wb.print_str") {
			t.Fatalf("%v: imports %v", prof, res.Imports)
		}
	}
}

func TestBuildErrorsGiveNoWasm(t *testing.T) {
	res := Build(context.Background(), project.Single("main.bas", "Print x\n"), ir.ProfileIDERun)
	if res.Wasm != nil || !hasCode(res.Diagnostics, "WB2001") || res.FileSet == nil {
		t.Fatalf("want no wasm and WB2001, got %v", res.Diagnostics)
	}
}

func TestDeadlineGivesWB5006(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), -time.Second)
	defer cancel()
	if res := Check(ctx, hello()); !hasCode(res.Diagnostics, "WB5006") || res.FileSet == nil {
		t.Fatalf("Check: %v", res.Diagnostics)
	}
	if res := IR(ctx, hello(), ir.L1, ir.ProfileNone); res.Module != nil || !hasCode(res.Diagnostics, "WB5006") {
		t.Fatalf("IR: %v", res.Diagnostics)
	}
	if res := Build(ctx, hello(), ir.ProfileIDERun); res.Wasm != nil || !hasCode(res.Diagnostics, "WB5006") {
		t.Fatalf("Build: %v", res.Diagnostics)
	}
}

func TestSizeLimitGivesWB5007(t *testing.T) {
	old := wasmLimit
	wasmLimit = 16
	t.Cleanup(func() { wasmLimit = old })
	res := Build(context.Background(), hello(), ir.ProfileRelease)
	if res.Wasm != nil || !hasCode(res.Diagnostics, "WB5007") {
		t.Fatalf("want WB5007, got %v", res.Diagnostics)
	}
}

func TestGuardedPanicGivesWB9001(t *testing.T) {
	v, ds := guarded(context.Background(), func() int { panic("boom") })
	if v != 0 || len(ds) != 1 || ds[0].Code != "WB9001" || !strings.Contains(ds[0].Message, "boom") {
		t.Fatalf("got %v %v", v, ds)
	}
}
