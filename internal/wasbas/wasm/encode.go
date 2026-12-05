package wasm

import "sort"

// Section ids.
const (
	SecCustom    byte = 0
	SecType      byte = 1
	SecImport    byte = 2
	SecFunction  byte = 3
	SecTable     byte = 4
	SecMemory    byte = 5
	SecGlobal    byte = 6
	SecExport    byte = 7
	SecStart     byte = 8
	SecElement   byte = 9
	SecCode      byte = 10
	SecData      byte = 11
	SecDataCount byte = 12
	SecTag       byte = 13
)

// Magic is the module preamble: "\0asm" followed by version 1.
var Magic = []byte{0x00, 0x61, 0x73, 0x6D, 0x01, 0x00, 0x00, 0x00}

// Layout reports where parts of an encoded module landed.
// CodeBodyStart[i] is the absolute offset of the first instruction byte of Code[i].
type Layout struct {
	CodeBodyStart []int
}

func appendValType(b []byte, t ValType) []byte {
	switch t.Kind {
	case KindI32:
		return append(b, 0x7F)
	case KindI64:
		return append(b, 0x7E)
	case KindF32:
		return append(b, 0x7D)
	case KindF64:
		return append(b, 0x7C)
	case KindV128:
		return append(b, 0x7B)
	case KindI8:
		return append(b, 0x78)
	case KindI16:
		return append(b, 0x77)
	case KindRef:
		if t.Nullable && !t.Heap.Concrete() {
			return append(b, t.Heap.code())
		}
		if t.Nullable {
			b = append(b, 0x63)
		} else {
			b = append(b, 0x64)
		}
		return appendS33(b, int64(t.Heap))
	}
	panic("wasm: cannot encode value type " + t.String())
}

func appendFieldType(b []byte, f FieldType) []byte {
	b = appendValType(b, f.Type)
	if f.Mutable {
		return append(b, 0x01)
	}
	return append(b, 0x00)
}

func appendCompType(b []byte, c CompType) []byte {
	switch c.Kind {
	case CompFunc:
		b = append(b, 0x60)
		b = appendU32(b, uint32(len(c.Params)))
		for _, p := range c.Params {
			b = appendValType(b, p)
		}
		b = appendU32(b, uint32(len(c.Results)))
		for _, r := range c.Results {
			b = appendValType(b, r)
		}
		return b
	case CompStruct:
		b = append(b, 0x5F)
		b = appendU32(b, uint32(len(c.Fields)))
		for _, f := range c.Fields {
			b = appendFieldType(b, f)
		}
		return b
	case CompArray:
		b = append(b, 0x5E)
		return appendFieldType(b, c.Elem)
	}
	panic("wasm: unknown composite type kind")
}

func appendSubType(b []byte, s SubType) []byte {
	if s.Final && len(s.Supers) == 0 {
		return appendCompType(b, s.Comp)
	}
	if s.Final {
		b = append(b, 0x4F)
	} else {
		b = append(b, 0x50)
	}
	b = appendU32(b, uint32(len(s.Supers)))
	for _, x := range s.Supers {
		b = appendU32(b, x)
	}
	return appendCompType(b, s.Comp)
}

func appendRecGroup(b []byte, g RecGroup) []byte {
	if len(g.Types) == 1 && !g.Explicit {
		return appendSubType(b, g.Types[0])
	}
	b = append(b, 0x4E)
	b = appendU32(b, uint32(len(g.Types)))
	for _, s := range g.Types {
		b = appendSubType(b, s)
	}
	return b
}

func appendLimits(b []byte, l Limits) []byte {
	if l.HasMax {
		b = append(b, 0x01)
		b = appendU32(b, l.Min)
		return appendU32(b, l.Max)
	}
	b = append(b, 0x00)
	return appendU32(b, l.Min)
}

func appendGlobalType(b []byte, g GlobalType) []byte {
	b = appendValType(b, g.Type)
	if g.Mutable {
		return append(b, 0x01)
	}
	return append(b, 0x00)
}

// Encode serializes m. Sections appear in binary-format order, empty sections
// are omitted, and custom sections come last in m.Customs order.
func (m *Module) Encode() ([]byte, Layout) {
	out := append([]byte(nil), Magic...)
	var lay Layout
	section := func(id byte, content []byte) int {
		out = append(out, id)
		out = appendU32(out, uint32(len(content)))
		start := len(out)
		out = append(out, content...)
		return start
	}
	if len(m.Types) > 0 {
		c := appendU32(nil, uint32(len(m.Types)))
		for _, g := range m.Types {
			c = appendRecGroup(c, g)
		}
		section(SecType, c)
	}
	if len(m.Imports) > 0 {
		c := appendU32(nil, uint32(len(m.Imports)))
		for _, im := range m.Imports {
			c = appendName(c, im.Module)
			c = appendName(c, im.Name)
			c = append(c, byte(im.Kind))
			switch im.Kind {
			case ExternFunc:
				c = appendU32(c, im.Type)
			case ExternMemory:
				c = appendLimits(c, im.Mem)
			case ExternGlobal:
				c = appendGlobalType(c, im.Global)
			default:
				panic("wasm: unsupported import kind")
			}
		}
		section(SecImport, c)
	}
	if len(m.Funcs) > 0 {
		c := appendU32(nil, uint32(len(m.Funcs)))
		for _, x := range m.Funcs {
			c = appendU32(c, x)
		}
		section(SecFunction, c)
	}
	if len(m.Memories) > 0 {
		c := appendU32(nil, uint32(len(m.Memories)))
		for _, l := range m.Memories {
			c = appendLimits(c, l)
		}
		section(SecMemory, c)
	}
	if len(m.Globals) > 0 {
		c := appendU32(nil, uint32(len(m.Globals)))
		for _, g := range m.Globals {
			c = appendGlobalType(c, g.Type)
			c = append(c, g.Init...)
		}
		section(SecGlobal, c)
	}
	if len(m.Exports) > 0 {
		c := appendU32(nil, uint32(len(m.Exports)))
		for _, e := range m.Exports {
			c = appendName(c, e.Name)
			c = append(c, byte(e.Kind))
			c = appendU32(c, e.Index)
		}
		section(SecExport, c)
	}
	if m.Start != nil {
		section(SecStart, appendU32(nil, *m.Start))
	}
	if m.HasDataCount {
		section(SecDataCount, appendU32(nil, uint32(len(m.Data))))
	}
	if len(m.Code) > 0 {
		c := appendU32(nil, uint32(len(m.Code)))
		rel := make([]int, len(m.Code))
		for i, fb := range m.Code {
			e := appendU32(nil, uint32(len(fb.Locals)))
			for _, l := range fb.Locals {
				e = appendU32(e, l.Count)
				e = appendValType(e, l.Type)
			}
			c = appendU32(c, uint32(len(e)+len(fb.Body)))
			rel[i] = len(c) + len(e)
			c = append(c, e...)
			c = append(c, fb.Body...)
		}
		start := section(SecCode, c)
		lay.CodeBodyStart = make([]int, len(rel))
		for i, r := range rel {
			lay.CodeBodyStart[i] = start + r
		}
	}
	if len(m.Data) > 0 {
		c := appendU32(nil, uint32(len(m.Data)))
		for _, d := range m.Data {
			if d.Passive {
				c = append(c, 0x01)
			} else {
				c = append(c, 0x00)
				c = append(c, d.Offset...)
			}
			c = appendU32(c, uint32(len(d.Bytes)))
			c = append(c, d.Bytes...)
		}
		section(SecData, c)
	}
	for _, cs := range m.Customs {
		c := appendName(nil, cs.Name)
		c = append(c, cs.Payload...)
		section(SecCustom, c)
	}
	return out, lay
}

// NameAssoc names one index.
type NameAssoc struct {
	Index uint32
	Name  string
}

// Names is the content of the "name" custom section: module name (subsection 0),
// function names (1), type names (4) and global names (7).
type Names struct {
	Module  string
	Funcs   []NameAssoc
	Types   []NameAssoc
	Globals []NameAssoc
}

// Custom encodes n as the "name" custom section. Name maps are sorted by index.
func (n *Names) Custom() Custom {
	var p []byte
	sub := func(id byte, body []byte) {
		p = append(p, id)
		p = appendU32(p, uint32(len(body)))
		p = append(p, body...)
	}
	nameMap := func(as []NameAssoc) []byte {
		sorted := append([]NameAssoc(nil), as...)
		sort.SliceStable(sorted, func(i, j int) bool { return sorted[i].Index < sorted[j].Index })
		b := appendU32(nil, uint32(len(sorted)))
		for _, a := range sorted {
			b = appendU32(b, a.Index)
			b = appendName(b, a.Name)
		}
		return b
	}
	if n.Module != "" {
		sub(0, appendName(nil, n.Module))
	}
	if len(n.Funcs) > 0 {
		sub(1, nameMap(n.Funcs))
	}
	if len(n.Types) > 0 {
		sub(4, nameMap(n.Types))
	}
	if len(n.Globals) > 0 {
		sub(7, nameMap(n.Globals))
	}
	return Custom{Name: "name", Payload: p}
}
