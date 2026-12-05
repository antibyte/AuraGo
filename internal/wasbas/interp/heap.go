package interp

import "aurago/internal/wasbas/ir"

// kind selects a register file.
type kind uint8

const (
	kInt kind = iota
	kFlt
	kRef
)

type reg struct {
	k kind
	i int32
}

func fileOf(t ir.Type) kind {
	switch t.Kind {
	case ir.KF32, ir.KF64:
		return kFlt
	case ir.KRef:
		return kRef
	}
	return kInt
}

// frame is the register window of one active call.
type frame struct {
	i []int64
	f []float64
	r []any
}

func newFrame(cf *cfunc) *frame {
	fr := &frame{}
	if cf.nI > 0 {
		fr.i = make([]int64, cf.nI)
	}
	if cf.nF > 0 {
		fr.f = make([]float64, cf.nF)
	}
	if cf.nR > 0 {
		fr.r = make([]any, cf.nR)
	}
	return fr
}

// Heap objects. Strings keep UTF-16 units; i32 and i64 elements share []int64.
type strObj struct{ u []uint16 }
type intData struct{ v []int64 }
type fltData struct{ v []float64 }
type refData struct{ v []any }

// Data classes for data ops (instr.c / instr.e).
const (
	dataStr = 0
	dataInt = 1
	dataFlt = 2
	dataRef = 3
)

func dataClass(h *ir.HeapType) int32 {
	if h.Kind == ir.HString {
		return dataStr
	}
	switch fileOf(h.Elem) {
	case kInt:
		return dataInt
	case kFlt:
		return dataFlt
	}
	return dataRef
}

// layout maps the fields of a struct, array-object or frame type to slots.
type layout struct {
	h      *ir.HeapType
	fields []reg
	nI     int
	nF     int
	nR     int
}

type structObj struct {
	l *layout
	i []int64
	f []float64
	r []any
}

func (it *interp) layoutOf(h *ir.HeapType) *layout {
	if l := it.layouts[h]; l != nil {
		return l
	}
	l := &layout{h: h, fields: make([]reg, len(h.Fields))}
	for i, f := range h.Fields {
		switch fileOf(f.Type) {
		case kInt:
			l.fields[i] = reg{kInt, int32(l.nI)}
			l.nI++
		case kFlt:
			l.fields[i] = reg{kFlt, int32(l.nF)}
			l.nF++
		default:
			l.fields[i] = reg{kRef, int32(l.nR)}
			l.nR++
		}
	}
	it.layouts[h] = l
	return l
}

func (it *interp) newStruct(l *layout) *structObj {
	it.alloc(int64(16 + 8*(l.nI+l.nF+l.nR)))
	o := &structObj{l: l}
	if l.nI > 0 {
		o.i = make([]int64, l.nI)
	}
	if l.nF > 0 {
		o.f = make([]float64, l.nF)
	}
	if l.nR > 0 {
		o.r = make([]any, l.nR)
	}
	return o
}

// newData allocates a data object of class cls with n elements, all equal to init.
func (it *interp) newData(cls int32, n int64, initI int64, initF float64, initR any) any {
	if cls == dataStr || cls == dataInt || cls == dataFlt {
		it.alloc(16 + 8*n)
	} else {
		it.alloc(16 + 16*n) // []any holds 16 bytes per element
	}
	switch cls {
	case dataStr:
		u := make([]uint16, n)
		if initI != 0 {
			for i := range u {
				u[i] = uint16(initI)
			}
		}
		return &strObj{u: u}
	case dataInt:
		v := make([]int64, n)
		if initI != 0 {
			for i := range v {
				v[i] = initI
			}
		}
		return &intData{v: v}
	case dataFlt:
		v := make([]float64, n)
		if initF != 0 {
			for i := range v {
				v[i] = initF
			}
		}
		return &fltData{v: v}
	}
	v := make([]any, n)
	for i := range v {
		v[i] = initR
	}
	return &refData{v: v}
}

func getAny(fr *frame, r reg) any {
	switch r.k {
	case kInt:
		return fr.i[r.i]
	case kFlt:
		return fr.f[r.i]
	}
	return fr.r[r.i]
}

func setAny(fr *frame, r reg, v any) {
	switch r.k {
	case kInt:
		switch x := v.(type) {
		case int64:
			fr.i[r.i] = x
		case int:
			fr.i[r.i] = int64(x)
		}
	case kFlt:
		fr.f[r.i] = v.(float64)
	default:
		fr.r[r.i] = v
	}
}
