package wasm

import (
	"fmt"
	"strconv"
	"strings"
)

// maxSubtypingDepth is V8's limit on the length of a declared supertype chain.
const maxSubtypingDepth = 63

// modCtx holds the module-level facts that body validation needs.
type modCtx struct {
	m       *Module
	types   []SubType
	canon   []int
	depth   []int
	funcs   []uint32
	globals []GlobalType
	numMem  int
}

// validateModule checks everything except function bodies and constant expressions.
func validateModule(m *Module) (*modCtx, error) {
	c := &modCtx{m: m, types: m.SubTypes()}
	if err := c.checkTypes(); err != nil {
		return nil, err
	}
	c.funcs = m.FuncTypeIndices()
	c.globals = m.GlobalTypes()
	for i, im := range m.Imports {
		var err error
		switch im.Kind {
		case ExternFunc:
			err = c.checkFuncType(im.Type)
		case ExternMemory:
			err = checkLimits(im.Mem)
			c.numMem++
		case ExternGlobal:
			err = c.checkValType(im.Global.Type)
		default:
			err = fmt.Errorf("kind %d is outside the P1 feature set", im.Kind)
		}
		if err != nil {
			return nil, fmt.Errorf("import %d (%s.%s): %v", i, im.Module, im.Name, err)
		}
	}
	for i, x := range m.Funcs {
		if err := c.checkFuncType(x); err != nil {
			return nil, fmt.Errorf("function %d: %v", i, err)
		}
	}
	for i, l := range m.Memories {
		if err := checkLimits(l); err != nil {
			return nil, fmt.Errorf("memory %d: %v", i, err)
		}
		c.numMem++
	}
	if c.numMem > 1 {
		return nil, fmt.Errorf("at most one memory is allowed, found %d", c.numMem)
	}
	for i, g := range m.Globals {
		if err := c.checkValType(g.Type.Type); err != nil {
			return nil, fmt.Errorf("global %d: %v", i, err)
		}
	}
	if len(m.Funcs) != len(m.Code) {
		return nil, fmt.Errorf("function and code counts differ (%d vs %d)", len(m.Funcs), len(m.Code))
	}
	for i, fb := range m.Code {
		for _, l := range fb.Locals {
			if l.Type == V128 {
				continue // local-only SIMD registers are defaultable
			}
			if err := c.checkValType(l.Type); err != nil {
				return nil, fmt.Errorf("code %d: %v", i, err)
			}
			if !l.Type.Defaultable() {
				return nil, fmt.Errorf("code %d: local of non-defaultable type %s", i, l.Type)
			}
		}
	}
	seen := map[string]bool{}
	for i, e := range m.Exports {
		if seen[e.Name] {
			return nil, fmt.Errorf("export %d: duplicate export name %q", i, e.Name)
		}
		seen[e.Name] = true
		limit := 0
		switch e.Kind {
		case ExternFunc:
			limit = len(c.funcs)
		case ExternMemory:
			limit = c.numMem
		case ExternGlobal:
			limit = len(c.globals)
		default:
			return nil, fmt.Errorf("export %d: kind %d is outside the P1 feature set", i, e.Kind)
		}
		if int(e.Index) >= limit {
			return nil, fmt.Errorf("export %d (%s): index %d out of range", i, e.Name, e.Index)
		}
	}
	if m.Start != nil {
		if int(*m.Start) >= len(c.funcs) {
			return nil, fmt.Errorf("start function %d out of range", *m.Start)
		}
		ft := c.types[c.funcs[*m.Start]].Comp
		if len(ft.Params) != 0 || len(ft.Results) != 0 {
			return nil, fmt.Errorf("start function must have type [] -> []")
		}
	}
	for i, d := range m.Data {
		if !d.Passive && c.numMem == 0 {
			return nil, fmt.Errorf("active data segment %d without a memory", i)
		}
	}
	return c, nil
}

func checkLimits(l Limits) error {
	if l.Min > 65536 || (l.HasMax && (l.Max > 65536 || l.Min > l.Max)) {
		return fmt.Errorf("memory limits out of range (min %d, max %d)", l.Min, l.Max)
	}
	return nil
}

func (c *modCtx) checkFuncType(x uint32) error {
	if int(x) >= len(c.types) {
		return fmt.Errorf("type index %d out of range", x)
	}
	if c.types[x].Comp.Kind != CompFunc {
		return fmt.Errorf("type %d is not a function type", x)
	}
	return nil
}

func (c *modCtx) checkValType(t ValType) error {
	switch t.Kind {
	case KindI32, KindI64, KindF32, KindF64:
		return nil
	case KindRef:
		if t.Heap.Concrete() && int(t.Heap) >= len(c.types) {
			return fmt.Errorf("type index %d out of range", t.Heap)
		}
		return nil
	}
	return fmt.Errorf("invalid value type %s", t)
}

// checkTypes validates the type section group by group: references stay inside
// the current or an earlier group, canonical ids are assigned (iso-recursive
// equivalence), and declared supertypes are checked.
func (c *modCtx) checkTypes() error {
	n := len(c.types)
	c.canon = make([]int, n)
	c.depth = make([]int, n)
	keys := map[string]int{}
	start := 0
	for _, g := range c.m.Types {
		end := start + len(g.Types)
		for i := start; i < end; i++ {
			if err := checkRefsBelow(c.types[i], end); err != nil {
				return fmt.Errorf("type %d: %v", i, err)
			}
		}
		key := c.groupKey(g, start, end)
		if first, ok := keys[key]; ok {
			for i := start; i < end; i++ {
				c.canon[i] = c.canon[first+i-start]
			}
		} else {
			keys[key] = start
			for i := start; i < end; i++ {
				c.canon[i] = i
			}
		}
		for i := start; i < end; i++ {
			if err := c.checkSuper(i); err != nil {
				return fmt.Errorf("type %d: %v", i, err)
			}
		}
		start = end
	}
	return nil
}

func checkRefsBelow(st SubType, end int) error {
	check := func(t ValType) error {
		if t.Kind == KindV128 {
			return fmt.Errorf("v128 is only allowed in local declarations")
		}
		if t.Kind == KindRef && t.Heap.Concrete() && int(t.Heap) >= end {
			return fmt.Errorf("refers to type %d in a later rec group", t.Heap)
		}
		return nil
	}
	for _, x := range st.Supers {
		if int(x) >= end {
			return fmt.Errorf("supertype %d is in a later rec group", x)
		}
	}
	var all []ValType
	all = append(all, st.Comp.Params...)
	all = append(all, st.Comp.Results...)
	for _, f := range st.Comp.Fields {
		all = append(all, f.Type)
	}
	if st.Comp.Kind == CompArray {
		all = append(all, st.Comp.Elem.Type)
	}
	for _, t := range all {
		if err := check(t); err != nil {
			return err
		}
	}
	return nil
}

func (c *modCtx) groupKey(g RecGroup, start, end int) string {
	var sb strings.Builder
	sb.WriteString("g" + strconv.Itoa(len(g.Types)) + ":")
	ref := func(x int) {
		if x >= start && x < end {
			sb.WriteString("r" + strconv.Itoa(x-start))
		} else {
			sb.WriteString("c" + strconv.Itoa(c.canon[x]))
		}
	}
	val := func(t ValType) {
		sb.WriteString(strconv.Itoa(int(t.Kind)))
		if t.Kind == KindRef {
			if t.Nullable {
				sb.WriteByte('n')
			}
			if t.Heap.Concrete() {
				ref(int(t.Heap))
			} else {
				sb.WriteString("a" + strconv.FormatInt(int64(t.Heap), 10))
			}
		}
		sb.WriteByte(',')
	}
	field := func(f FieldType) {
		val(f.Type)
		if f.Mutable {
			sb.WriteByte('m')
		}
	}
	for _, st := range g.Types {
		if st.Final {
			sb.WriteByte('F')
		} else {
			sb.WriteByte('O')
		}
		for _, x := range st.Supers {
			sb.WriteByte('s')
			ref(int(x))
		}
		switch st.Comp.Kind {
		case CompFunc:
			sb.WriteByte('f')
			for _, p := range st.Comp.Params {
				val(p)
			}
			sb.WriteByte('|')
			for _, r := range st.Comp.Results {
				val(r)
			}
		case CompStruct:
			sb.WriteByte('s')
			for _, f := range st.Comp.Fields {
				field(f)
			}
		case CompArray:
			sb.WriteByte('a')
			field(st.Comp.Elem)
		}
		sb.WriteByte(';')
	}
	return sb.String()
}

func (c *modCtx) checkSuper(i int) error {
	st := c.types[i]
	if len(st.Supers) > 1 {
		return fmt.Errorf("more than one supertype")
	}
	if len(st.Supers) == 0 {
		return nil
	}
	x := int(st.Supers[0])
	if x >= i {
		return fmt.Errorf("supertype %d must have a smaller index", x)
	}
	sup := c.types[x]
	if sup.Final {
		return fmt.Errorf("supertype %d is final", x)
	}
	if !c.matchComp(st.Comp, sup.Comp) {
		return fmt.Errorf("type does not match its supertype %d", x)
	}
	c.depth[i] = c.depth[x] + 1
	if c.depth[i] > maxSubtypingDepth {
		return fmt.Errorf("subtyping depth exceeds %d", maxSubtypingDepth)
	}
	return nil
}

// matchComp reports whether composite type a may declare b as its supertype.
func (c *modCtx) matchComp(a, b CompType) bool {
	if a.Kind != b.Kind {
		return false
	}
	switch a.Kind {
	case CompFunc:
		if len(a.Params) != len(b.Params) || len(a.Results) != len(b.Results) {
			return false
		}
		for i := range a.Params {
			if !c.subVal(b.Params[i], a.Params[i]) {
				return false
			}
		}
		for i := range a.Results {
			if !c.subVal(a.Results[i], b.Results[i]) {
				return false
			}
		}
		return true
	case CompStruct:
		if len(a.Fields) < len(b.Fields) {
			return false
		}
		for i := range b.Fields {
			if !c.subField(a.Fields[i], b.Fields[i]) {
				return false
			}
		}
		return true
	case CompArray:
		return c.subField(a.Elem, b.Elem)
	}
	return false
}

func (c *modCtx) subField(a, b FieldType) bool {
	if a.Mutable != b.Mutable {
		return false
	}
	if a.Mutable {
		return c.subStorage(a.Type, b.Type) && c.subStorage(b.Type, a.Type)
	}
	return c.subStorage(a.Type, b.Type)
}

func (c *modCtx) subStorage(a, b ValType) bool {
	if a.IsPacked() || b.IsPacked() {
		return a.Kind == b.Kind
	}
	return c.subVal(a, b)
}

// subVal reports a <: b. The unknown type (zero ValType) is a subtype of everything.
func (c *modCtx) subVal(a, b ValType) bool {
	if a.Kind == kindUnknown {
		return true
	}
	if a.Kind != b.Kind {
		return false
	}
	if a.Kind != KindRef {
		return true
	}
	if a.Nullable && !b.Nullable {
		return false
	}
	return c.subHeap(a.Heap, b.Heap)
}

// subHeap reports a <: b over concrete types (canonical ids, declared supertype
// chains) and the abstract hierarchies any/eq/i31/struct/array/none,
// func/nofunc, extern/noextern and exn/noexn.
func (c *modCtx) subHeap(a, b HeapType) bool {
	if a == b {
		return true
	}
	if a.Concrete() && b.Concrete() {
		cb := c.canon[b]
		x := int(a)
		for steps := 0; steps <= len(c.types); steps++ {
			if c.canon[x] == cb {
				return true
			}
			st := c.types[x]
			if len(st.Supers) == 0 {
				return false
			}
			x = int(st.Supers[0])
		}
		return false
	}
	if a.Concrete() {
		switch c.types[a].Comp.Kind {
		case CompFunc:
			return b == HeapFunc
		case CompStruct:
			return b == HeapStruct || b == HeapEq || b == HeapAny
		case CompArray:
			return b == HeapArray || b == HeapEq || b == HeapAny
		}
		return false
	}
	if b.Concrete() {
		if c.types[b].Comp.Kind == CompFunc {
			return a == HeapNoFunc
		}
		return a == HeapNone
	}
	switch a {
	case HeapNone:
		return b == HeapAny || b == HeapEq || b == HeapI31 || b == HeapStruct || b == HeapArray
	case HeapI31, HeapStruct, HeapArray:
		return b == HeapEq || b == HeapAny
	case HeapEq:
		return b == HeapAny
	case HeapNoFunc:
		return b == HeapFunc
	case HeapNoExtern:
		return b == HeapExtern
	case HeapNoExn:
		return b == HeapExn
	}
	return false
}
