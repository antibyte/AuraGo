package types

import "testing"

func TestBasicTypes(t *testing.T) {
	cases := []struct {
		typ  Type
		kind Kind
		name string
	}{
		{TInteger, Integer, "Integer"},
		{TLong, Long, "Long"},
		{TSingle, Single, "Single"},
		{TDouble, Double, "Double"},
		{TBoolean, Boolean, "Boolean"},
		{TString, String, "String"},
		{TVoid, Void, "Void"},
		{TInvalid, Invalid, "invalid"},
	}
	for _, c := range cases {
		if c.typ.Kind() != c.kind || c.typ.String() != c.name {
			t.Errorf("%v: kind %d name %q, want %d %q", c.typ, c.typ.Kind(), c.typ.String(), c.kind, c.name)
		}
	}
	if !IsNumeric(TSingle) || IsNumeric(TBoolean) || !IsInteger(TLong) || IsInteger(TDouble) || !IsFloat(TSingle) || IsFloat(TLong) {
		t.Error("numeric predicates are wrong")
	}
	if IsNumeric(nil) || IsInteger(nil) || IsFloat(nil) {
		t.Error("predicates must accept nil")
	}
}

func TestArrays(t *testing.T) {
	a := NewArray(TInteger, 1)
	if NewArray(TInteger, 1) != a || NewArray(TInteger, 2) == a {
		t.Fatal("NewArray must intern by (elem, rank)")
	}
	if a.Kind() != Array || a.String() != "Integer()" {
		t.Errorf("Integer() = %d %q", a.Kind(), a.String())
	}
	if s := NewArray(TDouble, 2).String(); s != "Double(,)" {
		t.Errorf("Double(,) = %q", s)
	}
	pt := &StructType{Name: "Point"}
	if s := NewArray(pt, 1).String(); s != "Point()" {
		t.Errorf("Point() = %q", s)
	}
	if !Identical(&ArrayType{Elem: TInteger, Rank: 1}, a) {
		t.Error("structurally equal arrays must be identical")
	}
}

func TestSignatures(t *testing.T) {
	sig := &Signature{Params: []*Param{{Name: "a", Type: TInteger}, {Name: "s", Type: TString}}, Result: TLong}
	if sig.Kind() != Proc || sig.String() != "Function(Integer, String) As Long" {
		t.Errorf("signature = %d %q", sig.Kind(), sig.String())
	}
	sub := &Signature{Params: []*Param{{Name: "v", Type: NewArray(TDouble, 1), Array: true}}, Result: TVoid}
	if sub.String() != "Sub(Double())" {
		t.Errorf("sub signature = %q", sub.String())
	}
	same := &Signature{Params: []*Param{{Name: "x", Type: TInteger}, {Name: "y", Type: TString}}, Result: TLong}
	if !Identical(sig, same) {
		t.Error("structurally equal signatures must be identical")
	}
	byRef := &Signature{Params: []*Param{{Name: "x", Type: TInteger, ByRef: true}, {Name: "y", Type: TString}}, Result: TLong}
	if Identical(sig, byRef) || Identical(TInteger, TLong) || !Identical(nil, nil) || Identical(TInteger, nil) {
		t.Error("Identical is wrong")
	}
}

func TestWidensAndPromote(t *testing.T) {
	widen := []struct {
		from, to Type
		want     bool
	}{
		{TInteger, TLong, true},
		{TInteger, TSingle, true},
		{TInteger, TDouble, true},
		{TLong, TSingle, true},
		{TLong, TDouble, true},
		{TSingle, TDouble, true},
		{TInteger, TInteger, true},
		{TString, TString, true},
		{TLong, TInteger, false},
		{TDouble, TSingle, false},
		{TSingle, TLong, false},
		{TBoolean, TInteger, false},
		{TInteger, TBoolean, false},
		{TInteger, TString, false},
	}
	for _, c := range widen {
		if got := Widens(c.from, c.to); got != c.want {
			t.Errorf("Widens(%s, %s) = %v", c.from, c.to, got)
		}
	}
	promote := []struct{ a, b, want Type }{
		{TInteger, TInteger, TInteger},
		{TInteger, TLong, TLong},
		{TLong, TSingle, TSingle},
		{TInteger, TDouble, TDouble},
		{TSingle, TSingle, TSingle},
		{TBoolean, TInteger, nil},
		{TString, TInteger, nil},
	}
	for _, c := range promote {
		if got := Promote(c.a, c.b); got != c.want {
			t.Errorf("Promote(%s, %s) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestPrimitiveAndStruct(t *testing.T) {
	if Primitive("lOnG") != TLong || Primitive("string") != TString || Primitive("Byte") != TByte || Primitive("UInteger") != TUInteger || Primitive("ULong") != TULong ||
		Primitive("Decimal") != TDecimal || Primitive("Char") != TChar || Primitive("Date") != TDate || Primitive("Point") != nil {
		t.Error("Primitive is wrong")
	}
	s := &StructType{Name: "Point", Fields: []*Field{{Name: "X", Type: TDouble, Index: 0}, {Name: "y", Type: TDouble, Index: 1}}}
	if s.Kind() != Struct || s.String() != "Point" {
		t.Errorf("struct = %d %q", s.Kind(), s.String())
	}
	if s.Field("x") != s.Fields[0] || s.Field("Y").Index != 1 || s.Field("z") != nil {
		t.Error("StructType.Field must be case-insensitive")
	}
}
