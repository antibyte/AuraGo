package ir

import (
	"math"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestPrintExact(t *testing.T) {
	m := NewModule("demo")
	str := m.StrType()
	m.StructType("T_Point", []Field{{Name: "x", Type: F64}, {Name: "y", Type: F64}, {Name: "name", Type: Ref(str)}})
	m.ArrayType(I32, 1)
	m.AddGlobal("total", I64)
	m.Hosts = append(m.Hosts, &HostImport{Index: 0, Module: "wb", Name: "print_str", Params: []Type{Ref(str)}})
	s0 := m.AddString(utf16.Encode([]rune("Hi")))
	fi := m.AddFile("main.bas")
	m.AddStmt(StmtInfo{File: fi, Line: 1, Col: 1, EndLine: 1, EndCol: 9})
	f := m.NewFunc("$main", FuncMain, nil, nil)
	b0 := f.Entry()
	b0.NewValue(OpStmtMark, Void).AuxInt = 0
	c5 := b0.NewValue(OpConstI32, I32)
	c5.AuxInt = 5
	sum := b0.NewValue(OpAdd, I32, c5, c5)
	s := b0.NewValue(OpConstStr, Ref(str))
	s.AuxInt = int64(s0)
	call := b0.NewValue(OpCallHost, Void, s)
	call.AuxInt = 0
	call.Sym = "wb.print_str"
	b1 := f.NewBlock()
	x := b1.AddParam(I32)
	b0.SetJump(b1, sum)
	lt := b1.NewValue(OpLt, I32, x, c5)
	b2 := f.NewBlock()
	b1.SetIf(lt, Edge{To: b1, Args: []*Value{x}}, Edge{To: b2})
	b2.SetReturn()
	want := `module demo level=L0 profile=none

type $str = string
type $T_Point = struct { x: f64, y: f64, name: ref $str }
type $data_i32 = data i32
type $arr_i32_1 = array $data_i32 rank 1

import 0 wb.print_str(ref $str) -> ()

global @total: i64

string #0 = "Hi"

stmt #0 = main.bas:1:1-1:9

func @$main() -> () kind=main
b0():
  stmt #0
  v0: i32 = const.i32 5
  v1: i32 = add v0, v0
  v2: ref $str = const.str #0
  call.host wb.print_str(v2)
  jump b1(v1)
b1(v3: i32):
  v4: i32 = lt v3, v0
  if v4 then b1(v3) else b2()
b2():
  return
`
	if got := Print(m); got != want {
		t.Fatalf("Print mismatch\n--- got ---\n%s\n--- want ---\n%s", got, want)
	}
}

func TestPrintOperandForms(t *testing.T) {
	m := NewModule("forms")
	str := m.StrType()
	pt := m.StructType("T_P", []Field{{Name: "x", Type: F64}, {Name: "s", Type: Ref(str)}})
	d := m.DataType(I32)
	g := m.AddGlobal("$rt_rng0", I32)
	callee := m.NewFunc("Pair", FuncUser, []Type{I32}, []Type{I32, I32})
	callee.Entry().SetReturn(callee.Entry().Params[0], callee.Entry().Params[0])
	m.AddStmt(StmtInfo{})
	m.Hosts = append(m.Hosts, &HostImport{Index: 0, Module: "wb", Name: "input_line", Results: []Type{Ref(str)}, Suspends: true, Fetch: "res_str"})
	m.Hosts = append(m.Hosts, &HostImport{Index: 1, Module: "wb", Name: "locate", Params: []Type{I32, I32}, Results: []Type{I32}, ErrCode: true})
	f := m.NewFunc("$main", FuncMain, nil, nil)
	b := f.Entry()
	half := b.NewValue(OpConstF64, F64)
	half.AuxF = 0.5
	nan := b.NewValue(OpConstF32, F32)
	nan.AuxF = math.NaN()
	ninf := b.NewValue(OpConstF64, F64)
	ninf.AuxF = math.Inf(-1)
	s := b.NewValue(OpConstStr, Ref(str))
	sn := b.NewValue(OpStructNew, Ref(pt), half, s)
	sn.Heap = pt
	sg := b.NewValue(OpStructGet, F64, sn)
	sg.Heap = pt
	ss := b.NewValue(OpStructSet, Void, sn, s)
	ss.Heap = pt
	ss.AuxInt = 1
	n3 := b.NewValue(OpConstI32, I32)
	n3.AuxInt = 3
	dn := b.NewValue(OpDataNew, Ref(d), n3, n3)
	dn.Heap = d
	dg := b.NewValue(OpDataGet, I32, dn, n3)
	dg.Heap = d
	gg := b.NewValue(OpGlobalGet, I32)
	gg.Global = g
	gs := b.NewValue(OpGlobalSet, Void, dg)
	gs.Global = g
	c := b.NewValue(OpCall, Tuple(I32, I32), gg)
	c.Func = callee
	x := b.NewValue(OpExtract, I32, c)
	x.AuxInt = 1
	ov := b.NewValue(OpCheckOverflow, Void, x, n3, n3)
	ov.AuxInt = int64(ArithAdd)
	cf := b.NewValue(OpCheckF2I, Void, half, n3)
	cf.AuxInt = int64(KI64)
	b1 := f.NewBlock()
	b1.SetReturn()
	b2 := f.NewBlock()
	b2.SetUnreachable()
	b.SetSwitch(x, []Edge{{To: b1}, {To: b2}}, Edge{To: b1})
	out := Print(m)
	for _, want := range []string{
		"global @$rt_rng0: i32",
		"import 0 wb.input_line() -> (ref $str) suspends fetch=wb.res_str",
		"import 1 wb.locate(i32, i32) -> (i32) errcode",
		"func @Pair(i32) -> (i32, i32) kind=user",
		"b0(v0: i32):\n  return v0, v0",
		"v0: f64 = const.f64 0.5",
		"v1: f32 = const.f32 nan",
		"v2: f64 = const.f64 -inf",
		"v3: ref $str = const.str #0",
		"v4: ref $T_P = struct.new $T_P(v0, v3)",
		"v5: f64 = struct.get $T_P.x v4",
		"struct.set $T_P.s v4, v3",
		"v7: ref $data_i32 = data.new $data_i32(v6, v6)",
		"v8: i32 = data.get $data_i32 v7, v6",
		"v9: i32 = global.get @$rt_rng0",
		"global.set @$rt_rng0, v8",
		"v10: (i32, i32) = call @Pair(v9)",
		"v11: i32 = extract v10, 1",
		"check.overflow.add v11, v6, v6",
		"check.f2i.i64 v0, v6",
		"switch v11 [b1(), b2()] default b1()",
		"b2():\n  unreachable",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in\n%s", want, out)
		}
	}
}

func TestPrintL2(t *testing.T) {
	m := NewModule("l2")
	m.Level = L2
	m.Profile = ProfileIDERun
	fr := m.FrameType("frame_F", []Field{{Name: "f1", Type: I32}})
	f := m.NewFunc("F", FuncUser, []Type{I32}, nil)
	f.Resumable = true
	f.Frame = fr
	f.NumStates = 1
	b0 := f.Entry()
	mc := b0.NewValue(OpModeCheck, I32)
	mc.AuxInt = ModeRewinding
	disp := f.NewBlock()
	st0 := f.NewBlock()
	st0.ResumeState = 0
	b0.SetIf(mc, Edge{To: disp}, Edge{To: st0})
	ld := disp.NewValue(OpLoadFrame, Ref(fr))
	ld.Heap = fr
	sg := disp.NewValue(OpStructGet, I32, ld)
	sg.Heap = fr
	disp.SetDispatch(sg, []Edge{{To: st0}})
	fd := st0.NewValue(OpFuelDec, I32)
	fd.AuxInt = 12
	sv := st0.NewValue(OpSaveFrame, Void, b0.Params[0])
	sv.Heap = fr
	sv.AuxInt = 0
	ms := st0.NewValue(OpModeSet, Void)
	ms.AuxInt = ModeUnwinding
	st0.SetReturn()
	out := Print(m)
	for _, want := range []string{
		"module l2 level=L2 profile=ide\n",
		"type $frame = frame { state: i32 }\ntype $frame_F = frame extends $frame { state: i32, f1: i32 }\n",
		"func @F(i32) -> () kind=user resumable frame=$frame_F states=1\n",
		"b0(v0: i32) resume=-1:\n  v1: i32 = mode.check 2\n  if v1 then b1() else b2()\n",
		"b1() resume=-1:\n  v2: ref $frame_F = frame.load $frame_F\n  v3: i32 = struct.get $frame_F.state v2\n  dispatch v3 [b2()]\n",
		"b2() resume=0:\n  v4: i32 = fuel.dec 12\n  frame.save $frame_F 0(v0)\n  mode.set 1\n  return\n",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in\n%s", want, out)
		}
	}
}

func TestQuoteUnits(t *testing.T) {
	units := []uint16{'a', 0x22, 0x5C, 10, 13, 9, 1, 0xE9, 0x7E}
	want := "\"a\x5c\"\x5c\x5c\x5cn\x5cr\x5ct\x5cu{0001}\x5cu{00E9}~\""
	if got := quoteUnits(units); got != want {
		t.Fatalf("quoteUnits = %s, want %s", got, want)
	}
}
