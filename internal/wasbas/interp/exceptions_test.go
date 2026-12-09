package interp

import (
	"context"
	"testing"

	"aurago/internal/wasbas/ir"
)

// excModule is a module with one statement (line 3) and a $main whose entry
// block the caller fills.
func excModule() (*ir.Module, *ir.Block) {
	m := ir.NewModule("t")
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 3, Col: 5, EndLine: 3, EndCol: 9})
	return m, m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()
}

// TestErrTake checks the P4a host imports in interp (P4a Part 0 section 9.2).
// A module that imports wb.err_take records a failing Stmt import (GetPixel
// on a bad handle: error 5, result 0) instead of stopping, and err_take
// returns the number once. wb.rt_exc stops with its number, statement and
// message.
func TestErrTake(t *testing.T) {
	m, b := excModule()
	px := callImport(m, b, "wb_gfx.get_pixel", ir.I32, k32(b, 99), k32(b, 0), k32(b, 0), k32(b, 0))
	first := callImport(m, b, "wb.err_take", ir.I32)
	second := callImport(m, b, "wb.err_take", ir.I32)
	code := b.NewValue(ir.OpAdd, ir.I32, b.NewValue(ir.OpMul, ir.I32, first, k32(b, 10)), second)
	callImport(m, b, "wb.end", ir.Void, b.NewValue(ir.OpAdd, ir.I32, code, px))
	b.SetUnreachable()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	if r := Run(context.Background(), m, Options{}); r.Stop != StopDone || r.ExitCode != 50 {
		t.Fatalf("err_take: stop %s exit %d error %+v internal %q", r.Stop, r.ExitCode, r.Error, r.Internal)
	}

	m, b = excModule()
	callImport(m, b, "wb.err_take", ir.I32)
	callImport(m, b, "wb.rt_exc", ir.Void, k32(b, 1000), k32(b, 0), strConst(m, b, "boom"))
	b.SetUnreachable()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	r := Run(context.Background(), m, Options{})
	if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 3 {
		t.Fatalf("rt_exc: stop %s error %+v internal %q", r.Stop, r.Error, r.Internal)
	}
}

// TestUncaughtException runs a catchable program at L0 and L1 (P4a-11): a
// caught runtime error prints its number, and an exception nobody catches
// stops with error 1000 at its Throw and carries its message.
func TestUncaughtException(t *testing.T) {
	src := joinLines(
		"Dim d As Integer",
		"Try",
		"    Print 1 \x5c d",
		"Catch e As RuntimeError",
		"    Print e.Number",
		"End Try",
		"Throw New Exception(\"boom\")",
	)
	for _, optimize := range []bool{false, true} {
		r := Run(context.Background(), buildProgram(t, src, optimize), Options{})
		if r.Stop != StopError || r.Error == nil || r.Error.Number != 1000 || r.Error.Message != "boom" || r.Error.Line != 7 || r.Stdout != " 11\n" {
			t.Fatalf("optimize %v: stop %s error %+v stdout %q internal %q", optimize, r.Stop, r.Error, r.Stdout, r.Internal)
		}
	}
}
