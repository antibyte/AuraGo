package interp

import (
	"context"
	"strings"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

func strConst(m *ir.Module, b *ir.Block, s string) *ir.Value {
	v := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
	v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
	return v
}

func callImport(m *ir.Module, b *ir.Block, name string, t ir.Type, args ...*ir.Value) *ir.Value {
	h := host.Use(m, name)
	v := b.NewValue(ir.OpCallHost, t, args...)
	v.AuxInt = int64(h.Index)
	v.Sym = h.FullName()
	return v
}

func modeOp(b *ir.Block, op ir.Op, mode int64) *ir.Value {
	t := ir.Void
	if op == ir.OpModeCheck {
		t = ir.I32
	}
	v := b.NewValue(op, t)
	v.AuxInt = mode
	return v
}

func frameLoad(b *ir.Block, h *ir.HeapType) *ir.Value {
	v := b.NewValue(ir.OpLoadFrame, ir.Ref(h))
	v.Heap = h
	return v
}

func frameSave(b *ir.Block, h *ir.HeapType, state int64, vals ...*ir.Value) {
	v := b.NewValue(ir.OpSaveFrame, ir.Void, vals...)
	v.Heap = h
	v.AuxInt = state
}

func structField(b *ir.Block, h *ir.HeapType, obj *ir.Value, i int64, t ir.Type) *ir.Value {
	v := b.NewValue(ir.OpStructGet, t, obj)
	v.Heap = h
	v.AuxInt = i
	return v
}

func l2Module() *ir.Module {
	m := ir.NewModule("l2")
	m.Level = ir.L2
	m.Profile = ir.ProfileIDERun
	m.AddFile("main.bas")
	m.AddStmt(ir.StmtInfo{File: 0, Line: 1, Col: 1, EndLine: 1, EndCol: 10})
	return m
}

// askModule: $main calls Ask, which reads a line with the §5.4 protocol; $main then prints "Hi " and the line.
func askModule() *ir.Module {
	m := l2Module()
	strT := ir.Ref(m.StrType())
	mainF := m.NewFunc("$main", ir.FuncMain, nil, nil)
	ask := m.NewFunc("Ask", ir.FuncUser, nil, []ir.Type{strT})
	askFr := m.FrameType("frame_Ask", nil)
	mainFr := m.FrameType("frame_main", nil)

	ask.Resumable, ask.Frame, ask.NumStates = true, askFr, 1
	a0 := ask.Entry()
	load, call, resumed, unwind, fetch := ask.NewBlock(), ask.NewBlock(), ask.NewBlock(), ask.NewBlock(), ask.NewBlock()
	resumed.ResumeState = 0
	a0.SetIf(modeOp(a0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: load}, ir.Edge{To: call})
	fr := frameLoad(load, askFr)
	load.SetDispatch(structField(load, askFr, fr, 0, ir.I32), []ir.Edge{{To: resumed}})
	call.SetIf(callImport(m, call, "wb.input_line", ir.I32), ir.Edge{To: unwind}, ir.Edge{To: fetch})
	modeOp(resumed, ir.OpModeSet, ir.ModeRun)
	resumed.SetJump(fetch)
	modeOp(unwind, ir.OpModeSet, ir.ModeUnwinding)
	frameSave(unwind, askFr, 0)
	null := unwind.NewValue(ir.OpConstNull, strT)
	null.Heap = m.StrType()
	unwind.SetReturn(null)
	fetch.SetReturn(callImport(m, fetch, "wb.res_str", strT))

	mainF.Resumable, mainF.Frame, mainF.NumStates = true, mainFr, 1
	b0 := mainF.Entry()
	mload, site, munwind, rest := mainF.NewBlock(), mainF.NewBlock(), mainF.NewBlock(), mainF.NewBlock()
	site.ResumeState = 0
	b0.SetIf(modeOp(b0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: mload}, ir.Edge{To: site})
	mfr := frameLoad(mload, mainFr)
	mload.SetDispatch(structField(mload, mainFr, mfr, 0, ir.I32), []ir.Edge{{To: site}})
	line := site.NewValue(ir.OpCall, strT)
	line.Func = ask
	site.SetIf(modeOp(site, ir.OpModeCheck, ir.ModeUnwinding), ir.Edge{To: munwind}, ir.Edge{To: rest})
	frameSave(munwind, mainFr, 0)
	munwind.SetReturn()
	rest.NewValue(ir.OpStmtMark, ir.Void)
	callImport(m, rest, "wb.print_str", ir.Void, strConst(m, rest, "Hi "))
	callImport(m, rest, "wb.print_str", ir.Void, line)
	rest.SetReturn()
	return m
}

// sliceModule prints "x" five times; each fuel.dec that runs out calls wb.slice, keeping i in the frame.
func sliceModule() *ir.Module {
	m := l2Module()
	fr := m.FrameType("frame_main", []ir.Field{{Name: "i", Type: ir.I32}})
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f.Resumable, f.Frame, f.NumStates = true, fr, 1
	b0 := f.Entry()
	load, start, head, body := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	slice, unwind, resumed, latch, exit := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	resumed.ResumeState = 0
	i := head.AddParam(ir.I32)
	j := resumed.AddParam(ir.I32)
	k := latch.AddParam(ir.I32)
	b0.SetIf(modeOp(b0, ir.OpModeCheck, ir.ModeRewinding), ir.Edge{To: load}, ir.Edge{To: start})
	o := frameLoad(load, fr)
	st := structField(load, fr, o, 0, ir.I32)
	saved := structField(load, fr, o, 1, ir.I32)
	load.SetDispatch(st, []ir.Edge{{To: resumed, Args: []*ir.Value{saved}}})
	start.SetJump(head, k32(start, 0))
	head.SetIf(head.NewValue(ir.OpLt, ir.I32, i, k32(head, 5)), ir.Edge{To: body}, ir.Edge{To: exit})
	body.NewValue(ir.OpStmtMark, ir.Void)
	callImport(m, body, "wb.print_str", ir.Void, strConst(m, body, "x"))
	dec := body.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = 1
	body.SetIf(dec, ir.Edge{To: slice}, ir.Edge{To: latch, Args: []*ir.Value{i}})
	slice.SetIf(callImport(m, slice, "wb.slice", ir.I32), ir.Edge{To: unwind}, ir.Edge{To: latch, Args: []*ir.Value{i}})
	modeOp(unwind, ir.OpModeSet, ir.ModeUnwinding)
	frameSave(unwind, fr, 0, i)
	unwind.SetReturn()
	modeOp(resumed, ir.OpModeSet, ir.ModeRun)
	resumed.SetJump(latch, j)
	latch.SetJump(head, latch.NewValue(ir.OpAdd, ir.I32, k, k32(latch, 1)))
	exit.SetReturn()
	return m
}

func runL2(t *testing.T, m *ir.Module, o Options) Result {
	t.Helper()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("verify: %v", err)
	}
	return Run(context.Background(), m, o)
}

func TestL2Driver(t *testing.T) {
	r := runL2(t, askModule(), Options{Stdin: []string{"Bob"}})
	if r.Stop != StopDone || r.Stdout != "Bob\nHi Bob" || r.Suspends != 0 || r.Commands["wb.input_line"] != 1 || r.Commands["wb.res_str"] != 1 {
		t.Fatalf("ask: %+v", r)
	}
	if r = runL2(t, askModule(), Options{}); r.Stop != StopInputExhausted {
		t.Fatalf("no input: %+v", r)
	}
	r = runL2(t, sliceModule(), Options{Fuel: 1})
	if r.Stop != StopDone || r.Stdout != "xxxxx" || r.Slices != 2 || r.Suspends != 0 {
		t.Fatalf("slices: %+v", r)
	}
}

func TestL2DriverChaos(t *testing.T) {
	seen := map[int]bool{}
	for seed := uint64(0); seed < 32; seed++ {
		r := runL2(t, askModule(), Options{Stdin: []string{"Bob"}, Chaos: true, Seed: seed})
		if r.Stop != StopDone || r.Stdout != "Bob\nHi Bob" || r.Suspends > 1 {
			t.Fatalf("seed %d ask: %+v", seed, r)
		}
		seen[r.Suspends] = true
		r = runL2(t, sliceModule(), Options{Fuel: 1, Chaos: true, Seed: seed})
		if r.Stop != StopDone || r.Stdout != "xxxxx" || r.Slices != 2 || r.Suspends > 2 {
			t.Fatalf("seed %d slices: %+v", seed, r)
		}
	}
	if !seen[0] || !seen[1] {
		t.Fatalf("chaos must sometimes suspend and sometimes not: %v", seen)
	}
	if r := runL2(t, askModule(), Options{Chaos: true, Seed: 7}); r.Stop != StopInputExhausted {
		t.Fatalf("chaos without input: %+v", r)
	}
}

func TestL2ProtocolErrors(t *testing.T) {
	m := l2Module()
	fr := m.FrameType("frame_main", nil)
	f := m.NewFunc("$main", ir.FuncMain, nil, nil)
	f.Resumable, f.Frame, f.NumStates = true, fr, 1
	b0 := f.Entry()
	b0.ResumeState = 0
	frameSave(b0, fr, 0)
	b0.SetReturn()
	if r := runL2(t, m, Options{}); r.Stop != StopInternal || !strings.Contains(r.Internal, "continuation stack") {
		t.Fatalf("leftover frame: %+v", r)
	}
	m = l2Module()
	f = m.NewFunc("$main", ir.FuncMain, nil, nil)
	callImport(m, f.Entry(), "wb.res_str", ir.Ref(m.StrType()))
	f.Entry().SetReturn()
	if r := runL2(t, m, Options{}); r.Stop != StopInternal || !strings.Contains(r.Internal, "pending result") {
		t.Fatalf("fetch without request: %+v", r)
	}
}
