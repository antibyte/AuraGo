package ast

import "reflect"

// Clone returns a deep copy of n (Part 0 section 5). Every node reachable from
// n is copied with its spans; nil and typed nil pointers are returned as they
// are. Pointers shared inside the tree (the TypeRef that "Dim a, b As T" gives
// both names) stay shared inside the copy, and nothing is shared with the
// original. Values outside package ast that nodes point to, such as
// File.Source, are shared.
func Clone(n Node) Node {
	if isNil(n) {
		return n
	}
	c := cloner{memo: map[cloneKey]reflect.Value{}}
	return c.value(reflect.ValueOf(n)).Interface().(Node)
}

// astPkg is the import path of package ast; only its types are copied.
var astPkg = reflect.TypeOf(Base{}).PkgPath()

// cloneKey identifies one original node pointer.
type cloneKey struct {
	t reflect.Type
	p uintptr
}

// cloner copies values; memo maps an original node pointer to its copy.
type cloner struct{ memo map[cloneKey]reflect.Value }

func (c *cloner) value(v reflect.Value) reflect.Value {
	switch v.Kind() {
	case reflect.Pointer:
		if v.IsNil() || v.Type().Elem().PkgPath() != astPkg {
			return v
		}
		k := cloneKey{t: v.Type(), p: v.Pointer()}
		if dup, ok := c.memo[k]; ok {
			return dup
		}
		dup := reflect.New(v.Type().Elem())
		c.memo[k] = dup
		dup.Elem().Set(c.value(v.Elem()))
		return dup
	case reflect.Interface:
		if v.IsNil() {
			return v
		}
		dup := reflect.New(v.Type()).Elem()
		dup.Set(c.value(v.Elem()))
		return dup
	case reflect.Slice:
		if v.IsNil() {
			return v
		}
		dup := reflect.MakeSlice(v.Type(), v.Len(), v.Len())
		for i := 0; i < v.Len(); i++ {
			dup.Index(i).Set(c.value(v.Index(i)))
		}
		return dup
	case reflect.Struct:
		if v.Type().PkgPath() != astPkg {
			return v
		}
		dup := reflect.New(v.Type()).Elem()
		for i := 0; i < v.NumField(); i++ {
			dup.Field(i).Set(c.value(v.Field(i)))
		}
		return dup
	}
	return v
}
