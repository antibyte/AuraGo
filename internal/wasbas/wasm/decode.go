package wasm

import (
	"bytes"
	"fmt"
)

// sectionRank orders the non-custom sections; 0 means unknown.
func sectionRank(id byte) int {
	switch id {
	case SecType:
		return 1
	case SecImport:
		return 2
	case SecFunction:
		return 3
	case SecTable:
		return 4
	case SecMemory:
		return 5
	case SecTag:
		return 6
	case SecGlobal:
		return 7
	case SecExport:
		return 8
	case SecStart:
		return 9
	case SecElement:
		return 10
	case SecDataCount:
		return 11
	case SecCode:
		return 12
	case SecData:
		return 13
	}
	return 0
}

func (r *reader) peek() (byte, error) {
	if r.pos >= len(r.b) {
		return 0, r.errorf("unexpected end of data")
	}
	return r.b[r.pos], nil
}

// count reads a vector length and rejects lengths that cannot fit in the rest of the data.
func (r *reader) count() (int, error) {
	n, err := r.u32()
	if err != nil {
		return 0, err
	}
	if int(n) > len(r.b)-r.pos {
		return 0, r.errorf("count %d exceeds the remaining %d bytes", n, len(r.b)-r.pos)
	}
	return int(n), nil
}

// heapType reads an s33 heap type. Exception heap types are outside the P1 set.
func (r *reader) heapType() (HeapType, error) {
	v, err := r.s33()
	if err != nil {
		return 0, err
	}
	if v >= 0 {
		return HeapType(v), nil
	}
	if v < int64(HeapExn) || v > int64(HeapNoExn) {
		return 0, r.errorf("invalid heap type %d", v)
	}
	h := HeapType(v)
	if h == HeapExn || h == HeapNoExn {
		return 0, r.errorf("exception references are outside the P1 feature set")
	}
	return h, nil
}

// valType reads a value type; packed allows the i8/i16 storage types.
func (r *reader) valType(packed bool) (ValType, error) {
	b, err := r.byte()
	if err != nil {
		return ValType{}, err
	}
	switch b {
	case 0x7F:
		return I32, nil
	case 0x7E:
		return I64, nil
	case 0x7D:
		return F32, nil
	case 0x7C:
		return F64, nil
	case 0x7B:
		return ValType{}, r.errorf("v128 is only allowed in local declarations")
	case 0x78, 0x77:
		if !packed {
			return ValType{}, r.errorf("packed type outside a field")
		}
		if b == 0x78 {
			return I8, nil
		}
		return I16, nil
	case 0x63, 0x64:
		h, err := r.heapType()
		if err != nil {
			return ValType{}, err
		}
		return ValType{Kind: KindRef, Nullable: b == 0x63, Heap: h}, nil
	}
	if h, ok := abstractHeap(b); ok {
		if h == HeapExn || h == HeapNoExn {
			return ValType{}, r.errorf("exception references are outside the P1 feature set")
		}
		return RefNull(h), nil
	}
	return ValType{}, r.errorf("invalid value type %#x", b)
}

func (r *reader) fieldType() (FieldType, error) {
	t, err := r.valType(true)
	if err != nil {
		return FieldType{}, err
	}
	mut, err := r.byte()
	if err != nil {
		return FieldType{}, err
	}
	if mut > 1 {
		return FieldType{}, r.errorf("invalid mutability %#x", mut)
	}
	return FieldType{Type: t, Mutable: mut == 1}, nil
}

func (r *reader) valTypes() ([]ValType, error) {
	n, err := r.count()
	if err != nil {
		return nil, err
	}
	var out []ValType
	for i := 0; i < n; i++ {
		t, err := r.valType(false)
		if err != nil {
			return nil, err
		}
		out = append(out, t)
	}
	return out, nil
}

func (r *reader) compType() (CompType, error) {
	b, err := r.byte()
	if err != nil {
		return CompType{}, err
	}
	switch b {
	case 0x60:
		params, err := r.valTypes()
		if err != nil {
			return CompType{}, err
		}
		results, err := r.valTypes()
		if err != nil {
			return CompType{}, err
		}
		return CompType{Kind: CompFunc, Params: params, Results: results}, nil
	case 0x5F:
		n, err := r.count()
		if err != nil {
			return CompType{}, err
		}
		var fields []FieldType
		for i := 0; i < n; i++ {
			f, err := r.fieldType()
			if err != nil {
				return CompType{}, err
			}
			fields = append(fields, f)
		}
		return CompType{Kind: CompStruct, Fields: fields}, nil
	case 0x5E:
		f, err := r.fieldType()
		if err != nil {
			return CompType{}, err
		}
		return CompType{Kind: CompArray, Elem: f}, nil
	}
	return CompType{}, r.errorf("invalid composite type %#x", b)
}

func (r *reader) subType() (SubType, error) {
	b, err := r.peek()
	if err != nil {
		return SubType{}, err
	}
	st := SubType{Final: true}
	if b == 0x50 || b == 0x4F {
		r.pos++
		st.Final = b == 0x4F
		n, err := r.count()
		if err != nil {
			return SubType{}, err
		}
		for i := 0; i < n; i++ {
			x, err := r.u32()
			if err != nil {
				return SubType{}, err
			}
			st.Supers = append(st.Supers, x)
		}
	}
	c, err := r.compType()
	if err != nil {
		return SubType{}, err
	}
	st.Comp = c
	return st, nil
}

func (r *reader) limits() (Limits, error) {
	flag, err := r.byte()
	if err != nil {
		return Limits{}, err
	}
	if flag > 1 {
		return Limits{}, r.errorf("memory limits flag %#x is outside the P1 feature set", flag)
	}
	min, err := r.u32()
	if err != nil {
		return Limits{}, err
	}
	l := Limits{Min: min}
	if flag == 1 {
		max, err := r.u32()
		if err != nil {
			return Limits{}, err
		}
		l.Max = max
		l.HasMax = true
	}
	return l, nil
}

func (r *reader) globalType() (GlobalType, error) {
	t, err := r.valType(false)
	if err != nil {
		return GlobalType{}, err
	}
	mut, err := r.byte()
	if err != nil {
		return GlobalType{}, err
	}
	if mut > 1 {
		return GlobalType{}, r.errorf("invalid mutability %#x", mut)
	}
	return GlobalType{Type: t, Mutable: mut == 1}, nil
}

// constExpr reads a constant expression up to and including its end and returns a copy.
// Only constant instructions are accepted; typing is checked by the validator.
func (r *reader) constExpr() ([]byte, error) {
	start := r.pos
	for {
		op, err := r.byte()
		if err != nil {
			return nil, err
		}
		switch op {
		case OpEnd:
			return append([]byte(nil), r.b[start:r.pos]...), nil
		case OpI32Const:
			_, err = r.s32()
		case OpI64Const:
			_, err = r.s64()
		case OpF32Const:
			_, err = r.bytes(4)
		case OpF64Const:
			_, err = r.bytes(8)
		case OpRefNull:
			_, err = r.heapType()
		case OpRefFunc, OpGlobalGet:
			_, err = r.u32()
		case OpI32Add, OpI32Sub, OpI32Mul, OpI64Add, OpI64Sub, OpI64Mul:
		case OpPrefixGC:
			var sub uint32
			sub, err = r.u32()
			if err == nil {
				err = r.skipConstGC(sub)
			}
		default:
			return nil, r.errorf("instruction %#x is not allowed in a constant expression", op)
		}
		if err != nil {
			return nil, err
		}
	}
}

func (r *reader) skipConstGC(sub uint32) error {
	switch sub {
	case GCStructNew, GCStructNewDefault, GCArrayNew, GCArrayNewDefault:
		_, err := r.u32()
		return err
	case GCArrayNewFixed:
		if _, err := r.u32(); err != nil {
			return err
		}
		_, err := r.u32()
		return err
	case GCRefI31, GCAnyConvertExtern, GCExternConvertAny:
		return nil
	}
	return r.errorf("GC instruction %d is not allowed in a constant expression", sub)
}

// Decode parses a binary module: preamble, section order and sizes, and the
// structure of every entry. Function bodies stay raw bytes (checked by Validate).
// Tables, element segments, tags, non-local v128 and exception references are rejected.
func Decode(bin []byte) (*Module, error) {
	if len(bin) < 8 || !bytes.Equal(bin[:4], Magic[:4]) {
		return nil, fmt.Errorf("bad magic: not a wasm module")
	}
	if !bytes.Equal(bin[4:8], Magic[4:8]) {
		return nil, fmt.Errorf("unsupported wasm version")
	}
	m := &Module{}
	r := &reader{b: bin, pos: 8}
	lastRank := 0
	dataCount := 0
	for !r.eof() {
		id, err := r.byte()
		if err != nil {
			return nil, err
		}
		size, err := r.u32()
		if err != nil {
			return nil, err
		}
		start := r.pos
		content, err := r.bytes(int(size))
		if err != nil {
			return nil, err
		}
		sr := &reader{b: content, base: start}
		if id != SecCustom {
			rank := sectionRank(id)
			if rank == 0 {
				return nil, sr.errorf("unknown section id %d", id)
			}
			if rank <= lastRank {
				return nil, sr.errorf("section %d is out of order or duplicated", id)
			}
			lastRank = rank
		}
		switch id {
		case SecCustom:
			err = decodeCustom(sr, m)
		case SecType:
			err = decodeTypes(sr, m)
		case SecImport:
			err = decodeImports(sr, m)
		case SecFunction:
			err = decodeFunctions(sr, m)
		case SecMemory:
			err = decodeMemories(sr, m)
		case SecGlobal:
			err = decodeGlobals(sr, m)
		case SecExport:
			err = decodeExports(sr, m)
		case SecStart:
			var x uint32
			x, err = sr.u32()
			m.Start = &x
		case SecDataCount:
			var n uint32
			n, err = sr.u32()
			dataCount = int(n)
			m.HasDataCount = true
		case SecCode:
			err = decodeCode(sr, m)
		case SecData:
			err = decodeData(sr, m)
		default:
			err = sr.errorf("section %d is outside the P1 feature set", id)
		}
		if err != nil {
			return nil, err
		}
		if !sr.eof() {
			return nil, sr.errorf("section %d has %d trailing bytes", id, len(sr.b)-sr.pos)
		}
	}
	if len(m.Funcs) != len(m.Code) {
		return nil, fmt.Errorf("function and code section counts differ (%d vs %d)", len(m.Funcs), len(m.Code))
	}
	if m.HasDataCount && dataCount != len(m.Data) {
		return nil, fmt.Errorf("data count %d does not match %d data segments", dataCount, len(m.Data))
	}
	return m, nil
}

func decodeCustom(r *reader, m *Module) error {
	name, err := r.name()
	if err != nil {
		return err
	}
	payload := append([]byte(nil), r.b[r.pos:]...)
	r.pos = len(r.b)
	m.Customs = append(m.Customs, Custom{Name: name, Payload: payload})
	return nil
}

func decodeTypes(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		b, err := r.peek()
		if err != nil {
			return err
		}
		var g RecGroup
		if b == 0x4E {
			r.pos++
			g.Explicit = true
			k, err := r.count()
			if err != nil {
				return err
			}
			for j := 0; j < k; j++ {
				st, err := r.subType()
				if err != nil {
					return err
				}
				g.Types = append(g.Types, st)
			}
		} else {
			st, err := r.subType()
			if err != nil {
				return err
			}
			g.Types = []SubType{st}
		}
		m.Types = append(m.Types, g)
	}
	return nil
}

func decodeImports(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		var im Import
		if im.Module, err = r.name(); err != nil {
			return err
		}
		if im.Name, err = r.name(); err != nil {
			return err
		}
		k, err := r.byte()
		if err != nil {
			return err
		}
		im.Kind = ExternKind(k)
		switch im.Kind {
		case ExternFunc:
			im.Type, err = r.u32()
		case ExternMemory:
			im.Mem, err = r.limits()
		case ExternGlobal:
			im.Global, err = r.globalType()
		default:
			return r.errorf("import kind %d is outside the P1 feature set", k)
		}
		if err != nil {
			return err
		}
		m.Imports = append(m.Imports, im)
	}
	return nil
}

func decodeFunctions(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		x, err := r.u32()
		if err != nil {
			return err
		}
		m.Funcs = append(m.Funcs, x)
	}
	return nil
}

func decodeMemories(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		l, err := r.limits()
		if err != nil {
			return err
		}
		m.Memories = append(m.Memories, l)
	}
	return nil
}

func decodeGlobals(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		gt, err := r.globalType()
		if err != nil {
			return err
		}
		init, err := r.constExpr()
		if err != nil {
			return err
		}
		m.Globals = append(m.Globals, Global{Type: gt, Init: init})
	}
	return nil
}

func decodeExports(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		name, err := r.name()
		if err != nil {
			return err
		}
		k, err := r.byte()
		if err != nil {
			return err
		}
		kind := ExternKind(k)
		if kind != ExternFunc && kind != ExternMemory && kind != ExternGlobal {
			return r.errorf("export kind %d is outside the P1 feature set", k)
		}
		idx, err := r.u32()
		if err != nil {
			return err
		}
		m.Exports = append(m.Exports, Export{Name: name, Kind: kind, Index: idx})
	}
	return nil
}

func decodeCode(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		size, err := r.u32()
		if err != nil {
			return err
		}
		start := r.pos
		body, err := r.bytes(int(size))
		if err != nil {
			return err
		}
		br := &reader{b: body, base: r.base + start}
		nd, err := br.count()
		if err != nil {
			return err
		}
		var fb FuncBody
		var total uint64
		for j := 0; j < nd; j++ {
			c, err := br.u32()
			if err != nil {
				return err
			}
			t := V128
			if tag, err := br.peek(); err == nil && tag == 0x7b {
				br.pos++
			} else {
				t, err = br.valType(false)
				if err != nil {
					return err
				}
			}
			total += uint64(c)
			if total > 50000 {
				return br.errorf("function %d declares more than 50000 locals", i)
			}
			fb.Locals = append(fb.Locals, LocalDecl{Count: c, Type: t})
		}
		fb.Body = append([]byte(nil), body[br.pos:]...)
		if len(fb.Body) == 0 || fb.Body[len(fb.Body)-1] != OpEnd {
			return br.errorf("function %d body does not end with end", i)
		}
		m.Code = append(m.Code, fb)
	}
	return nil
}

func decodeData(r *reader, m *Module) error {
	n, err := r.count()
	if err != nil {
		return err
	}
	for i := 0; i < n; i++ {
		flag, err := r.u32()
		if err != nil {
			return err
		}
		var d Data
		switch flag {
		case 0:
			d.Offset, err = r.constExpr()
		case 1:
			d.Passive = true
		case 2:
			var mem uint32
			mem, err = r.u32()
			if err == nil && mem != 0 {
				err = r.errorf("data segment %d targets memory %d", i, mem)
			}
			if err == nil {
				d.Offset, err = r.constExpr()
			}
		default:
			err = r.errorf("invalid data segment flag %d", flag)
		}
		if err != nil {
			return err
		}
		size, err := r.u32()
		if err != nil {
			return err
		}
		b, err := r.bytes(int(size))
		if err != nil {
			return err
		}
		d.Bytes = append([]byte(nil), b...)
		m.Data = append(m.Data, d)
	}
	return nil
}
