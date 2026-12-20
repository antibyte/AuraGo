package lower

import (
	"math"
	"strings"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// AI lowering (AI plan 2, contracts K4 and K8). The prelude module ai calls the host through
// the __Ai intrinsics. The generated functions hold what only the compiler knows:
//   - $ai_tools(k) returns the tools JSON of set k (set 0 = every Tool Sub);
//   - $ai_run(tool, values) converts the JSON values of one call that BASIC has already checked
//     and calls the Tool Sub; it returns 0, or 4 when a value does not fit its parameter type, in
//     which case nothing was called;
//   - $ai_rec_<Type>(sample, values) copies a record and replaces the fields that came back.
//
// Model output reaches code only as a number of a tool in the compiler's own list, and only
// through these converters. The bodies are built after all procedures are lowered (fillAI).

// aiToolsFunc is $ai_tools(k) -> str; fillAI builds the body.
func (l *lowerer) aiToolsFunc() *ir.Func {
	return l.newGen("$ai_tools", []ir.Type{ir.I32}, []ir.Type{ir.Ref(l.str)})
}

// aiRunFunc is $ai_run(tool, values) -> i32; fillAI builds the body.
func (l *lowerer) aiRunFunc() *ir.Func {
	return l.newGen("$ai_run", []ir.Type{ir.I32, ir.Ref(l.str)}, []ir.Type{ir.I32})
}

// aiRecFunc is $ai_rec_<Type>(sample, values) -> Type; fillAI builds the body.
func (l *lowerer) aiRecFunc(st *types.StructType) *ir.Func {
	name := "$ai_rec_" + st.IRName()
	if l.gen[name] == nil {
		l.aiRecs = append(l.aiRecs, st)
	}
	ref := ir.Ref(l.structs[st])
	return l.newGen(name, []ir.Type{ref, ir.Ref(l.str)}, []ir.Type{ref})
}

// aiIntrinsic lowers the intrinsics of the ai prelude module.
func (fs *fnState) aiIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type) {
	arg := func(i int, t types.Type) *ir.Value {
		v, vt := fs.exprT(c.Args[i])
		return fs.convert(v, vt, t)
	}
	switch name {
	case "__aillm":
		intrinsicArgs(c, name, 5)
		return fs.host("wb_ai.llm", arg(0, types.TString), arg(1, types.TString), arg(2, types.TString), arg(3, types.TInteger), arg(4, types.TDouble)), types.TString
	case "__aicomplete":
		intrinsicArgs(c, name, 2)
		text, tools := arg(0, types.TString), arg(1, types.TString)
		return fs.host("wb_ai.complete", text, tools, fs.stmtVal()), types.TInteger
	case "__aiembed":
		intrinsicArgs(c, name, 1)
		return fs.host("wb_ai.embed", arg(0, types.TString), fs.stmtVal()), types.TInteger
	case "__aitranscribe", "__aidescribe":
		intrinsicArgs(c, name, 2)
		handle, opts := arg(0, types.TInteger), arg(1, types.TString)
		row := "wb_ai.transcribe"
		if name == "__aidescribe" {
			row = "wb_ai.describe"
		}
		return fs.host(row, handle, opts, fs.stmtVal()), types.TInteger
	case "__aiwait":
		intrinsicArgs(c, name, 2)
		job, block := arg(0, types.TInteger), arg(1, types.TInteger)
		fs.host("wb_ai.wait", job, block)
	case "__aistate":
		intrinsicArgs(c, name, 1)
		return fs.host("wb_ai.state", arg(0, types.TInteger)), types.TInteger
	case "__airaw":
		intrinsicArgs(c, name, 1)
		return fs.host("wb_ai.result", arg(0, types.TInteger)), types.TString
	case "__aierror":
		intrinsicArgs(c, name, 1)
		return fs.host("wb_ai.error", arg(0, types.TInteger)), types.TString
	case "__aicancel":
		intrinsicArgs(c, name, 1)
		fs.host("wb_ai.cancel", arg(0, types.TInteger))
	case "__aifree":
		intrinsicArgs(c, name, 1)
		fs.host("wb_ai.free", arg(0, types.TInteger))
	case "__aitools":
		intrinsicArgs(c, name, 1)
		return fs.callFunc(fs.l.aiToolsFunc(), arg(0, types.TInteger)), types.TString
	case "__airun":
		intrinsicArgs(c, name, 2)
		tool, values := arg(0, types.TInteger), arg(1, types.TString)
		return fs.callFunc(fs.l.aiRunFunc(), tool, values), types.TInteger
	case "__aischema":
		intrinsicArgs(c, name, 1)
		if c.Ai == nil || c.Ai.Kind != sema.AiSchemaOf || c.Ai.Record == nil {
			panic(internalf("__AiSchema without its record"))
		}
		return fs.strConst(c.Ai.Record.Schema), types.TString
	case "__airesult":
		return fs.aiResult(c, name)
	default:
		panic(internalf("unknown ai intrinsic %q", name))
	}
	return nil, types.TVoid
}

// aiResult is __AiResult(sample, job, k) As T; the decoder follows the static T (sema: c.Ai).
func (fs *fnState) aiResult(c *sema.Call, name string) (*ir.Value, types.Type) {
	intrinsicArgs(c, name, 3)
	if c.Ai == nil {
		panic(internalf("__AiResult without its decoder"))
	}
	sample, t := fs.exprT(c.Args[0])
	jv, jt := fs.exprT(c.Args[1])
	job := fs.convert(jv, jt, types.TInteger)
	kv, kt := fs.exprT(c.Args[2])
	k := fs.convert(kv, kt, types.TInteger)
	raw := fs.host("wb_ai.result", job)
	switch c.Ai.Kind {
	case sema.AiDecodeVector:
		return fs.decTop(fs.rt("rt_rd_new", raw, fs.i32(0)), t), t
	case sema.AiDecodeUnderstanding, sema.AiDecodeTranscript, sema.AiDecodeScene:
		return fs.callFunc(fs.aiProcFunc(c.Ai.Proc), raw, k), t
	case sema.AiDecodeRecord:
		st, ok := t.(*types.StructType)
		if !ok || c.Ai.Record == nil {
			panic(internalf("__AiResult record decoder on %s", t))
		}
		values := fs.callFunc(fs.aiProcFunc(c.Ai.Proc), raw, fs.strConst(c.Ai.Record.Schema))
		return fs.callFunc(fs.l.aiRecFunc(st), sample, values), t
	}
	panic(internalf("__AiResult with decoder kind %d", c.Ai.Kind))
}

// aiProcFunc is the IR function of a BASIC decoder of the ai module.
func (fs *fnState) aiProcFunc(p *sema.Proc) *ir.Func {
	if f := fs.l.funcs[p]; f != nil {
		return f
	}
	panic(internalf("the ai decoder has no function"))
}

// fillAI builds the generated functions of the AI intrinsics. It runs after the statement tables
// and before the unwind pass, so calls into Tool Subs get their unwind checks.
func (l *lowerer) fillAI() {
	if f := l.gen["$ai_tools"]; f != nil {
		l.fillAITools(f)
	}
	if f := l.gen["$ai_run"]; f != nil {
		l.fillAIRun(f)
	}
	for _, st := range l.aiRecs {
		l.fillAIRec(st)
	}
}

// fillAITools builds $ai_tools: a switch over k that returns the constant JSON; an unknown k
// gives "".
func (l *lowerer) fillAITools(f *ir.Func) {
	var sets []string
	if l.prog.Ai != nil {
		sets = l.prog.Ai.SetJSON
	}
	l.fillFunc(f, func(fs *fnState) {
		k := f.Entry().Params[0]
		none := fs.f.NewBlock()
		if len(sets) > 0 {
			blocks := make([]*ir.Block, len(sets))
			cases := make([]ir.Edge, len(sets))
			for i := range sets {
				blocks[i] = fs.f.NewBlock()
				cases[i] = ir.Edge{To: blocks[i]}
			}
			fs.cur().SetSwitch(k, cases, ir.Edge{To: none})
			for i, s := range sets {
				fs.start(blocks[i])
				fs.cur().SetReturn(fs.strConst(s))
			}
		} else {
			fs.jump(none)
		}
		fs.start(none)
		fs.cur().SetReturn(fs.strConst(""))
	})
}

// fillAIRun builds $ai_run: a switch over the global number of the Tool Sub. Every parameter is
// converted and range-checked before the Sub is called; one that does not fit returns 4 and no
// Sub runs.
func (l *lowerer) fillAIRun(f *ir.Func) {
	var tools []*sema.AiTool
	if l.prog.Ai != nil {
		tools = l.prog.Ai.Tools
	}
	l.fillFunc(f, func(fs *fnState) {
		tool, values := f.Entry().Params[0], f.Entry().Params[1]
		bad := fs.f.NewBlock()
		if len(tools) > 0 {
			blocks := make([]*ir.Block, len(tools))
			cases := make([]ir.Edge, len(tools))
			for i := range tools {
				blocks[i] = fs.f.NewBlock()
				cases[i] = ir.Edge{To: blocks[i]}
			}
			fs.cur().SetSwitch(fs.v(ir.OpSub, ir.I32, tool, fs.i32(1)), cases, ir.Edge{To: bad})
			for i, t := range tools {
				fs.start(blocks[i])
				p := t.Proc
				if p == nil || l.funcs[p] == nil || p.Sig == nil || len(p.Params) != len(t.Params) {
					fs.jump(bad)
					continue
				}
				args := make([]*ir.Value, len(p.Params))
				for j, ps := range p.Params {
					args[j] = fs.aiField(values, t.Params[j].Name, ps.Type, fs.aiDefault(p, j), bad)
				}
				fs.callFunc(l.funcs[p], args...)
				fs.cur().SetReturn(fs.i32(0))
			}
		} else {
			fs.jump(bad)
		}
		fs.start(bad)
		fs.cur().SetReturn(fs.i32(4))
	})
}

// aiDefault is the value of parameter j of p when the call leaves it out: the declared default of
// an Optional parameter, else the zero value.
func (fs *fnState) aiDefault(p *sema.Proc, j int) func() *ir.Value {
	ps := p.Params[j]
	return func() *ir.Value {
		if j < len(p.Sig.Params) {
			if d := p.Sig.Params[j].Default; d != nil {
				return fs.convert(fs.constVal(*d), d.Type, ps.Type)
			}
		}
		return fs.zero(ps.Type)
	}
}

// fillAIRec builds $ai_rec_<Type>(sample, values): a copy of sample in which every field that
// the values hold and that fits its type is replaced.
func (l *lowerer) fillAIRec(st *types.StructType) {
	f := l.gen["$ai_rec_"+st.IRName()]
	h := l.structs[st]
	l.fillFunc(f, func(fs *fnState) {
		sample, values := f.Entry().Params[0], f.Entry().Params[1]
		dst := fs.newStruct(st)
		fs.copyCall(st, dst, sample)
		for i, fld := range st.Fields {
			i := i
			v := fs.aiField(values, fld.Name, fld.Type, func() *ir.Value { return fs.sget(h, dst, i) }, nil)
			fs.sset(h, dst, i, v)
		}
		fs.cur().SetReturn(dst)
	})
}

// aiField reads the value of one parameter or field from the JSON object values. An absent name
// gives fallback(). A present value that does not fit the type goes to bad when that is set (the
// call is refused), else fallback() is kept.
func (fs *fnState) aiField(values *ir.Value, name string, t types.Type, fallback func() *ir.Value, bad *ir.Block) *ir.Value {
	ptr := fs.strConst("/" + strings.ReplaceAll(strings.ReplaceAll(name, "~", "~0"), "/", "~1"))
	tv := &tempVar{t: t}
	has := fs.host("wb_data.json_has", values, ptr)
	pres, abs, join := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(has, pres, abs)
	fs.start(abs)
	fs.writeVar(tv, fallback())
	fs.jump(join)
	fs.start(pres)
	v, ok := fs.aiParse(values, ptr, t)
	good := fs.f.NewBlock()
	keep := bad
	if keep == nil {
		keep = fs.f.NewBlock()
	}
	fs.branch(ok, good, keep)
	fs.start(good)
	fs.writeVar(tv, v)
	fs.jump(join)
	if bad == nil {
		fs.start(keep)
		fs.writeVar(tv, fallback())
		fs.jump(join)
	}
	fs.start(join)
	return fs.readVar(tv)
}

// aiParse converts the value at ptr to type t. It returns the value and a flag (1 or 0) that says
// whether the value fits t; when it does not, the value is a safe zero of t.
func (fs *fnState) aiParse(values, ptr *ir.Value, t types.Type) (*ir.Value, *ir.Value) {
	txt := fs.host("wb_data.json_get", values, ptr)
	one := func() *ir.Value { return fs.i32(1) }
	inRange := func(n *ir.Value, lo, hi float64, openHi bool) *ir.Value {
		upper := ir.OpLe
		if openHi {
			upper = ir.OpLt
		}
		return fs.v(ir.OpAnd, ir.I32, fs.v(ir.OpLe, ir.I32, fs.f64(lo), n), fs.v(upper, ir.I32, n, fs.f64(hi)))
	}
	safe := func(ok, n *ir.Value) *ir.Value { return fs.v(ir.OpSelect, ir.F64, ok, n, fs.f64(0)) }
	switch k := t.Kind(); k {
	case types.String:
		return txt, one()
	case types.Boolean:
		return fs.compare(ir.OpEq, txt, types.TString, fs.strConst("true"), types.TString), one()
	case types.Byte, types.SByte, types.Short, types.UShort, types.Integer, types.Long:
		n := fs.host("wb.parse_f64", txt)
		lo, hi, open := aiWholeRange(k)
		ok := inRange(n, lo, hi, open)
		n = safe(ok, n)
		if k == types.Long {
			return fs.convert(n, types.TDouble, types.TLong), ok
		}
		return fs.convert(fs.convert(n, types.TDouble, types.TInteger), types.TInteger, t), ok
	case types.Single:
		n := fs.host("wb.parse_f64", txt)
		ok := inRange(n, -math.MaxFloat32, math.MaxFloat32, false)
		return fs.convert(safe(ok, n), types.TDouble, types.TSingle), ok
	case types.Double:
		n := fs.host("wb.parse_f64", txt)
		ok := inRange(n, -math.MaxFloat64, math.MaxFloat64, false)
		return safe(ok, n), ok
	case types.Enum:
		e, isEnum := t.(*types.EnumType)
		if !isEnum || len(e.Members) == 0 {
			return fs.i32(0), fs.i32(0)
		}
		n := fs.host("wb.parse_f64", txt)
		ok := inRange(n, 0, float64(len(e.Members)-1), false)
		idx := fs.convert(safe(ok, n), types.TDouble, types.TInteger)
		val := fs.i32(aiMemberValue(e, len(e.Members)-1))
		for i := len(e.Members) - 2; i >= 0; i-- {
			val = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, idx, fs.i32(int64(i))), fs.i32(aiMemberValue(e, i)), val)
		}
		return val, ok
	}
	panic(internalf("AI value of type %s", t))
}

// aiMemberValue is the value of member i of an enum.
func aiMemberValue(e *types.EnumType, i int) int64 {
	if c := e.Members[i].Const; c != nil {
		return c.I
	}
	return int64(i)
}

// aiWholeRange is the range of a whole number type; openHi marks an upper bound that is not
// included (2^63 for Long, which no double below it reaches).
func aiWholeRange(k types.Kind) (lo, hi float64, openHi bool) {
	switch k {
	case types.Byte:
		return 0, math.MaxUint8, false
	case types.SByte:
		return math.MinInt8, math.MaxInt8, false
	case types.Short:
		return math.MinInt16, math.MaxInt16, false
	case types.UShort:
		return 0, math.MaxUint16, false
	case types.Integer:
		return math.MinInt32, math.MaxInt32, false
	}
	return -(1 << 63), 1 << 63, true
}
