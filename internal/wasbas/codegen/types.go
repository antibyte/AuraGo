package codegen

import (
	"strings"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// planTypes numbers the IR heap types, the synthesized $str/$frame (only when
// missing) and $wb_stack. Function types follow from g.nHeap on.
func (g *gen) planTypes() {
	g.typeIdx = map[*ir.HeapType]uint32{}
	g.strIdx, g.frameIdx = noType, noType
	for i, h := range g.m.Types {
		g.typeIdx[h] = uint32(i)
		if h.Kind == ir.HString && g.strIdx == noType {
			g.strIdx = uint32(i)
		}
		if h.Kind == ir.HFrame && h.Super == nil && g.frameIdx == noType {
			g.frameIdx = uint32(i)
		}
	}
	n := uint32(len(g.m.Types))
	if g.strIdx == noType {
		g.strIdx = n
		g.synthStr = true
		n++
	}
	if g.frameIdx == noType {
		g.frameIdx = n
		g.synthFrame = true
		n++
	}
	g.stackIdx = n
	g.nHeap = n + 1
}

// valType maps an IR storable type; every ref is nullable (header decision 1).
func (g *gen) valType(t ir.Type) wasm.ValType {
	switch t.Kind {
	case ir.KI32:
		return wasm.I32
	case ir.KI64:
		return wasm.I64
	case ir.KF32:
		return wasm.F32
	case ir.KF64:
		return wasm.F64
	case ir.KRef:
		return wasm.RefNull(wasm.HeapType(g.typeIdx[t.Heap]))
	}
	return wasm.ValType{}
}

func (g *gen) valTypes(ts []ir.Type) []wasm.ValType {
	out := make([]wasm.ValType, len(ts))
	for i, t := range ts {
		out[i] = g.valType(t)
	}
	return out
}

func (g *gen) fields(fs []ir.Field) []wasm.FieldType {
	out := make([]wasm.FieldType, len(fs))
	for i, f := range fs {
		out[i] = wasm.MutField(g.valType(f.Type))
	}
	return out
}

func (g *gen) subType(h *ir.HeapType) wasm.SubType {
	switch h.Kind {
	case ir.HString:
		return wasm.Array(true, nil, wasm.MutField(wasm.I16))
	case ir.HData:
		switch h.Pack {
		case ir.NarrowS8, ir.NarrowU8:
			return wasm.Array(true, nil, wasm.MutField(wasm.I8))
		case ir.NarrowS16, ir.NarrowU16:
			return wasm.Array(true, nil, wasm.MutField(wasm.I16))
		}
		return wasm.Array(true, nil, wasm.MutField(g.valType(h.Elem)))
	case ir.HFrame:
		if h.Super == nil {
			return wasm.Struct(false, nil, g.fields(h.Fields)...)
		}
		return wasm.Struct(true, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	case ir.HClass:
		if h.Super == nil {
			return wasm.Struct(false, nil, g.fields(h.Fields)...)
		}
		return wasm.Struct(false, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	}
	return wasm.Struct(true, nil, g.fields(h.Fields)...)
}

// packedRead reports how data.get reads an element of h: packed means array.get_s or
// array.get_u instead of array.get, and signed picks array.get_s. $str is u16; packed data
// follows its Pack (P5b Part F).
func packedRead(h *ir.HeapType) (packed, signed bool) {
	switch {
	case h == nil:
		return false, false
	case h.Kind == ir.HString:
		return true, false
	case h.Pack == ir.NarrowS8, h.Pack == ir.NarrowS16:
		return true, true
	case h.Pack == ir.NarrowU8, h.Pack == ir.NarrowU16:
		return true, false
	}
	return false, false
}

// heapTypes lists the non-function types of the rec group in index order.
func (g *gen) heapTypes() []wasm.SubType {
	var out []wasm.SubType
	for _, h := range g.m.Types {
		out = append(out, g.subType(h))
	}
	if g.synthStr {
		out = append(out, wasm.Array(true, nil, wasm.MutField(wasm.I16)))
	}
	if g.synthFrame {
		out = append(out, wasm.Struct(false, nil, wasm.MutField(wasm.I32)))
	}
	return append(out, wasm.Array(true, nil, wasm.MutField(wasm.RefNull(wasm.HeapType(g.frameIdx)))))
}

func sigKey(params, results []wasm.ValType) string {
	var b strings.Builder
	for _, t := range params {
		b.WriteString(t.String())
		b.WriteByte(',')
	}
	b.WriteString("->")
	for _, t := range results {
		b.WriteString(t.String())
		b.WriteByte(',')
	}
	return b.String()
}

// funcType returns the index of the (deduplicated) function type.
func (g *gen) funcType(params, results []wasm.ValType) uint32 {
	key := sigKey(params, results)
	if i, ok := g.funcTypes[key]; ok {
		return i
	}
	i := g.nHeap + uint32(len(g.funcTypeList))
	g.funcTypes[key] = i
	g.funcTypeList = append(g.funcTypeList, wasm.Func(append([]wasm.ValType(nil), params...), append([]wasm.ValType(nil), results...)))
	return i
}

// kidx maps a numeric IR type to 0 (i32), 1 (i64), 2 (f32) or 3 (f64).
func kidx(t ir.Type) int {
	switch t.Kind {
	case ir.KI64:
		return 1
	case ir.KF32:
		return 2
	case ir.KF64:
		return 3
	}
	return 0
}

func isStrType(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HString
}
