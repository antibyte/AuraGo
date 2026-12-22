package ir

import (
	"bytes"
	"encoding/binary"
	"errors"
	"math"
	"reflect"
)

// L1 images preserve shared SSA references, including back edges. Fields are
// positional, so incompatible changes to IR structs require a new version.
// Only read images bound to the reviewed package digest, in a limited worker.
const imageMagic = "WBIR\x02"
const MaxImage = 4 << 20

var errImage = errors.New("invalid WasBas server image")

type imageCodec struct {
	bytes.Buffer
	reading bool
	ids     map[any]uint64
	refs    []reflect.Value
	budget  int64
}

func (c *imageCodec) number(n uint64) uint64 {
	if c.reading {
		v, err := binary.ReadUvarint(&c.Buffer)
		if err != nil {
			panic(errImage)
		}
		return v
	}
	var b [10]byte
	k := binary.PutUvarint(b[:], n)
	c.Write(b[:k])
	return n
}
func (c *imageCodec) charge(n uint64) {
	if n > uint64(c.budget) || c.Len() > MaxImage {
		panic(errImage)
	}
	c.budget -= int64(n)
}
func (c *imageCodec) field(v reflect.Value, depth int) {
	if depth > 512 {
		panic(errImage)
	}
	switch v.Kind() {
	case reflect.Pointer:
		if c.reading {
			id := c.number(0)
			if id == 0 {
				return
			}
			if id == uint64(len(c.refs)+1) {
				c.charge(uint64(v.Type().Elem().Size()) + 32)
				v.Set(reflect.New(v.Type().Elem()))
				c.refs = append(c.refs, v)
				c.field(v.Elem(), depth+1)
			} else if id <= uint64(len(c.refs)) && v.Type() == c.refs[id-1].Type() {
				v.Set(c.refs[id-1])
			} else {
				panic(errImage)
			}
		} else {
			if v.IsNil() {
				c.number(0)
				return
			}
			if id, ok := c.ids[v.Interface()]; ok {
				c.number(id)
				return
			}
			id := uint64(len(c.ids) + 1)
			c.ids[v.Interface()] = id
			c.number(id)
			c.field(v.Elem(), depth+1)
		}
	case reflect.Struct:
		for i := 0; i < v.NumField(); i++ {
			if v.Type().Field(i).IsExported() {
				c.field(v.Field(i), depth+1)
			}
		}
	case reflect.Slice:
		n := c.number(uint64(v.Len()))
		if n > MaxImage {
			panic(errImage)
		}
		if c.reading && n > 0 {
			c.charge(n * uint64(v.Type().Elem().Size()))
			v.Set(reflect.MakeSlice(v.Type(), int(n), int(n)))
		}
		for i := 0; i < v.Len(); i++ {
			c.field(v.Index(i), depth+1)
		}
	case reflect.String:
		n := c.number(uint64(v.Len()))
		if c.reading {
			if n > uint64(c.Len()) {
				panic(errImage)
			}
			c.charge(n)
			v.SetString(string(c.Next(int(n))))
		} else {
			c.WriteString(v.String())
		}
	case reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uint:
		n := c.number(v.Uint())
		if c.reading {
			if v.OverflowUint(n) {
				panic(errImage)
			}
			v.SetUint(n)
		}
	case reflect.Int, reflect.Int64, reflect.Int32, reflect.Int16, reflect.Int8:
		n := int64(c.number(uint64(v.Int())))
		if c.reading {
			if v.OverflowInt(n) {
				panic(errImage)
			}
			v.SetInt(n)
		}
	case reflect.Float64:
		n := c.number(math.Float64bits(v.Float()))
		if c.reading {
			v.SetFloat(math.Float64frombits(n))
		}
	case reflect.Bool:
		var n uint64
		if v.Bool() {
			n = 1
		}
		n = c.number(n)
		if n > 1 {
			panic(errImage)
		}
		if c.reading {
			v.SetBool(n == 1)
		}
	default:
		panic(errImage)
	}
}
func EncodeImage(m *Module) (data []byte, err error) {
	defer func() {
		if recover() != nil {
			data = nil
			err = errImage
		}
	}()
	if m == nil || m.Level != L1 || Verify(m) != nil {
		return nil, errImage
	}
	// Do not ship source paths, line maps or local names as debug information.
	stripped := *m
	stripped.Files = make([]string, len(m.Files))
	stripped.Stmts = make([]StmtInfo, len(m.Stmts))
	c := imageCodec{ids: make(map[any]uint64)}
	c.WriteString(imageMagic)
	c.field(reflect.ValueOf(stripped), 0)
	if c.Len() > MaxImage {
		return nil, errImage
	}
	return c.Bytes(), nil
}
func DecodeImage(data []byte) (m *Module, err error) {
	defer func() {
		if recover() != nil {
			m = nil
			err = errImage
		}
	}()
	if !bytes.HasPrefix(data, []byte(imageMagic)) || len(data) > MaxImage {
		return nil, errImage
	}
	c := imageCodec{reading: true, budget: 32 << 20}
	c.Write(data[len(imageMagic):])
	m = &Module{}
	c.field(reflect.ValueOf(m).Elem(), 0)
	if c.Len() != 0 || m.Level != L1 || len(m.Types) > 4096 {
		return nil, errImage
	}
	for _, t := range m.Types {
		for parent, n := t, 0; parent != nil; parent, n = parent.Super, n+1 {
			if n > len(m.Types) {
				return nil, errImage
			}
		}
	}
	if Verify(m) != nil {
		return nil, errImage
	}
	return m, nil
}
