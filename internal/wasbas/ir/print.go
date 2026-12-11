package ir

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Print renders m in the text format of Part 0 §8.4.
func Print(m *Module) string {
	sections := []string{fmt.Sprintf("module %s level=%s profile=%s\n", m.Name, m.Level, m.Profile)}
	var sb strings.Builder
	flush := func() {
		if sb.Len() > 0 {
			sections = append(sections, sb.String())
		}
		sb.Reset()
	}
	for _, h := range m.Types {
		sb.WriteString(typeLine(h))
		sb.WriteByte('\n')
	}
	flush()
	for i, h := range m.Hosts {
		sb.WriteString(importLine(i, h))
		sb.WriteByte('\n')
	}
	flush()
	for _, g := range m.Globals {
		fmt.Fprintf(&sb, "global @%s: %s\n", g.Name, g.Type)
	}
	flush()
	for i, s := range m.Strings {
		fmt.Fprintf(&sb, "string #%d = %s\n", i, quoteUnits(s))
	}
	flush()
	for i, s := range m.Stmts {
		file := "?"
		if s.File >= 0 && s.File < len(m.Files) {
			file = m.Files[s.File]
		}
		fmt.Fprintf(&sb, "stmt #%d = %s:%d:%d-%d:%d\n", i, file, s.Line, s.Col, s.EndLine, s.EndCol)
	}
	flush()
	for _, f := range m.Funcs {
		sections = append(sections, PrintFunc(m, f))
	}
	return strings.Join(sections, "\n")
}

// PrintFunc renders one function (header line and blocks).
func PrintFunc(m *Module, f *Func) string {
	p := newFuncPrinter(f)
	var b strings.Builder
	fmt.Fprintf(&b, "func @%s(%s) -> (%s) kind=%s", f.Name, typeList(f.Params), typeList(f.Results), f.Kind)
	if f.Resumable {
		fmt.Fprintf(&b, " resumable frame=%s states=%d", heapRef(f.Frame), f.NumStates)
	}
	b.WriteByte('\n')
	l2 := m != nil && m.Level == L2
	for i, blk := range f.Blocks {
		fmt.Fprintf(&b, "b%d(%s)", i, p.paramList(blk))
		if l2 {
			fmt.Fprintf(&b, " resume=%d", blk.ResumeState)
		}
		b.WriteString(":\n")
		for _, v := range blk.Values {
			b.WriteString("  ")
			b.WriteString(p.value(v))
			b.WriteByte('\n')
		}
		b.WriteString("  ")
		b.WriteString(p.term(blk))
		b.WriteByte('\n')
	}
	return b.String()
}

func typeList(ts []Type) string {
	parts := make([]string, len(ts))
	for i, t := range ts {
		parts[i] = t.String()
	}
	return strings.Join(parts, ", ")
}

func heapRef(h *HeapType) string {
	if h == nil {
		return "$?"
	}
	return "$" + h.Name
}

func fieldList(fs []Field) string {
	if len(fs) == 0 {
		return "{}"
	}
	parts := make([]string, len(fs))
	for i, f := range fs {
		parts[i] = f.Name + ": " + f.Type.String()
	}
	return "{ " + strings.Join(parts, ", ") + " }"
}

func typeLine(h *HeapType) string {
	switch h.Kind {
	case HString:
		return "type $" + h.Name + " = string"
	case HData:
		if h.Pack != NarrowI32 {
			return "type $" + h.Name + " = data " + h.Elem.String() + " packed " + h.Pack.String()
		}
		return "type $" + h.Name + " = data " + h.Elem.String()
	case HArray:
		return fmt.Sprintf("type $%s = array %s rank %d", h.Name, heapRef(h.Data), h.Rank)
	case HStruct:
		return "type $" + h.Name + " = struct " + fieldList(h.Fields)
	case HFrame:
		if h.Super != nil {
			return "type $" + h.Name + " = frame extends " + heapRef(h.Super) + " " + fieldList(h.Fields)
		}
		return "type $" + h.Name + " = frame " + fieldList(h.Fields)
	case HClass:
		if h.Super != nil {
			return "type $" + h.Name + " = class extends " + heapRef(h.Super) + " " + fieldList(h.Fields)
		}
		return "type $" + h.Name + " = class " + fieldList(h.Fields)
	}
	return fmt.Sprintf("type $%s = kind(%d)", h.Name, uint8(h.Kind))
}

func importLine(i int, h *HostImport) string {
	var b strings.Builder
	fmt.Fprintf(&b, "import %d %s.%s(%s) -> (%s)", i, h.Module, h.Name, typeList(h.Params), typeList(h.Results))
	if h.Suspends {
		b.WriteString(" suspends")
	}
	if h.Fetch != "" {
		b.WriteString(" fetch=wb." + h.Fetch)
	}
	if h.ErrCode {
		b.WriteString(" errcode")
	}
	if h.NoReturn {
		b.WriteString(" noreturn")
	}
	return b.String()
}

// quoteUnits renders a string literal with the §8.4 escapes.
func quoteUnits(units []uint16) string {
	var b strings.Builder
	b.WriteByte('"')
	for _, u := range units {
		switch u {
		case 0x22:
			b.WriteString("\x5c\"")
		case 0x5C:
			b.WriteString("\x5c\x5c")
		case 10:
			b.WriteString("\x5cn")
		case 13:
			b.WriteString("\x5cr")
		case 9:
			b.WriteString("\x5ct")
		default:
			if u < 0x20 || u >= 0x7F {
				fmt.Fprintf(&b, "\x5cu{%04X}", u)
			} else {
				b.WriteByte(byte(u))
			}
		}
	}
	b.WriteByte('"')
	return b.String()
}

func formatConst(x float64, bits int) string {
	switch {
	case math.IsNaN(x):
		return "nan"
	case math.IsInf(x, 1):
		return "+inf"
	case math.IsInf(x, -1):
		return "-inf"
	}
	return strconv.FormatFloat(x, 'g', -1, bits)
}

type funcPrinter struct {
	num   map[*Value]int
	block map[*Block]int
}

func newFuncPrinter(f *Func) *funcPrinter {
	p := &funcPrinter{num: map[*Value]int{}, block: map[*Block]int{}}
	n := 0
	for i, b := range f.Blocks {
		p.block[b] = i
		for _, v := range b.Params {
			p.num[v] = n
			n++
		}
		for _, v := range b.Values {
			if v.Type.Kind != KVoid {
				p.num[v] = n
				n++
			}
		}
	}
	return p
}

func (p *funcPrinter) name(v *Value) string {
	if n, ok := p.num[v]; ok && v != nil {
		return "v" + strconv.Itoa(n)
	}
	return "v?"
}

func (p *funcPrinter) names(vs []*Value) string {
	parts := make([]string, len(vs))
	for i, v := range vs {
		parts[i] = p.name(v)
	}
	return strings.Join(parts, ", ")
}

func (p *funcPrinter) paramList(b *Block) string {
	parts := make([]string, len(b.Params))
	for i, v := range b.Params {
		parts[i] = p.name(v) + ": " + v.Type.String()
	}
	return strings.Join(parts, ", ")
}

func (p *funcPrinter) blockName(b *Block) string {
	if i, ok := p.block[b]; ok {
		return "b" + strconv.Itoa(i)
	}
	return "b?"
}

func (p *funcPrinter) edge(e Edge) string {
	return p.blockName(e.To) + "(" + p.names(e.Args) + ")"
}

func (p *funcPrinter) edges(es []Edge) string {
	parts := make([]string, len(es))
	for i, e := range es {
		parts[i] = p.edge(e)
	}
	return strings.Join(parts, ", ")
}

func fieldName(h *HeapType, i int64) string {
	if h != nil && i >= 0 && int(i) < len(h.Fields) {
		return h.Fields[i].Name
	}
	return "#" + strconv.FormatInt(i, 10)
}

func (p *funcPrinter) value(v *Value) string {
	text := p.opText(v)
	if v.Type.Kind == KVoid {
		return text
	}
	return p.name(v) + ": " + v.Type.String() + " = " + text
}

func (p *funcPrinter) opText(v *Value) string {
	args := p.names(v.Args)
	switch v.Op {
	case OpConstI32, OpConstI64:
		return v.Op.String() + " " + strconv.FormatInt(v.AuxInt, 10)
	case OpConstF32:
		return "const.f32 " + formatConst(v.AuxF, 32)
	case OpConstF64:
		return "const.f64 " + formatConst(v.AuxF, 64)
	case OpConstStr:
		return "const.str #" + strconv.FormatInt(v.AuxInt, 10)
	case OpConstNull:
		return "const.null " + heapRef(v.Heap)
	case OpStmtMark:
		return "stmt #" + strconv.FormatInt(v.AuxInt, 10)
	case OpStructGet, OpStructSet:
		return v.Op.String() + " " + heapRef(v.Heap) + "." + fieldName(v.Heap, v.AuxInt) + " " + args
	case OpStructNew, OpDataNew:
		return v.Op.String() + " " + heapRef(v.Heap) + "(" + args + ")"
	case OpDataLen, OpDataGet, OpDataSet, OpDataCopy, OpDataFill:
		return v.Op.String() + " " + heapRef(v.Heap) + " " + args
	case OpGlobalGet, OpGlobalSet:
		g := "@?"
		if v.Global != nil {
			g = "@" + v.Global.Name
		}
		if len(v.Args) == 0 {
			return v.Op.String() + " " + g
		}
		return v.Op.String() + " " + g + ", " + args
	case OpCall:
		callee := "?"
		if v.Func != nil {
			callee = v.Func.Name
		}
		return "call @" + callee + "(" + args + ")"
	case OpCallHost:
		return "call.host " + v.Sym + "(" + args + ")"
	case OpExtract:
		return "extract " + args + ", " + strconv.FormatInt(v.AuxInt, 10)
	case OpModeCheck, OpModeSet, OpFuelDec:
		return v.Op.String() + " " + strconv.FormatInt(v.AuxInt, 10)
	case OpSaveFrame:
		return "frame.save " + heapRef(v.Heap) + " " + strconv.FormatInt(v.AuxInt, 10) + "(" + args + ")"
	case OpLoadFrame:
		return "frame.load " + heapRef(v.Heap)
	case OpCheckOverflow:
		return "check.overflow." + ArithKind(v.AuxInt).String() + " " + args
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	case OpCheckNarrow, OpTestNarrow:
		// Kind 0 falls through to the plain form below, as before P4b.
		if k := NarrowKind(v.AuxInt); k != NarrowI32 {
			return v.Op.String() + "." + k.String() + " " + args
		}
	case OpRefCast:
		return "ref.cast " + heapRef(v.Heap) + " " + args
	case OpTestOverflow:
		return "test.overflow." + ArithKind(v.AuxInt).String() + " " + args
	case OpTestF2I:
		return "test.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	}
	if len(v.Args) == 0 {
		return v.Op.String()
	}
	return v.Op.String() + " " + args
}

func (p *funcPrinter) term(b *Block) string {
	t := b.Term
	switch t.Kind {
	case TermJump:
		if len(t.Succs) == 1 {
			return "jump " + p.edge(t.Succs[0])
		}
	case TermIf:
		if len(t.Succs) == 2 {
			return "if " + p.name(t.Cond) + " then " + p.edge(t.Succs[0]) + " else " + p.edge(t.Succs[1])
		}
	case TermSwitch:
		if len(t.Succs) >= 1 {
			n := len(t.Succs) - 1
			return "switch " + p.name(t.Cond) + " [" + p.edges(t.Succs[:n]) + "] default " + p.edge(t.Succs[n])
		}
	case TermDispatch:
		return "dispatch " + p.name(t.Cond) + " [" + p.edges(t.Succs) + "]"
	case TermReturn:
		if len(t.Args) == 0 {
			return "return"
		}
		return "return " + p.names(t.Args)
	case TermUnreachable:
		return "unreachable"
	}
	return fmt.Sprintf("<bad terminator kind=%d succs=%d>", uint8(t.Kind), len(t.Succs))
}
