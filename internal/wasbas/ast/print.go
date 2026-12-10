package ast

import (
	"fmt"
	"io"
	"reflect"
	"strconv"
	"strings"

	"aurago/internal/wasbas/source"
)

// Fprint writes the golden ".ast" form (Part 0 section 8.3):
//   - one node per line, indented 2 spaces per depth: "<Type> @<l>:<c>-<el>:<ec>";
//   - then the non-zero scalar fields in struct order as " key=value". The key is the
//     field name with its first letter lower-cased. Strings are %q, bytes are the
//     character, enums are their String() name, floats use 'g' with -1 precision;
//   - a child field is a line "<FieldName>:" with its children at depth+1. Nil
//     children and empty lists are omitted; a nil entry inside a list prints "nil";
//   - a Mods field is one scalar mods="Public Shared" (Mods.String, quoted with
//     %q), omitted when no modifier is set; the letter ranges of a QB DEF type
//     statement are one scalar ranges="a-z,i";
//   - extra span fields (OpSpan, HeaderSpan, EndSpan, FinallySpan) and File.Source
//     are not printed.
func Fprint(w io.Writer, f *File) error {
	var p printer
	p.node(reflect.ValueOf(f), 0)
	_, err := io.WriteString(w, p.b.String())
	return err
}

var (
	baseType   = reflect.TypeOf(Base{})
	spanType   = reflect.TypeOf(source.Span{})
	fileType   = reflect.TypeOf((*source.File)(nil))
	modsType   = reflect.TypeOf(Mods{})
	rangesType = reflect.TypeOf([]LetterRange(nil))
)

type printer struct{ b strings.Builder }

func (p *printer) line(depth int, text string) {
	p.b.WriteString(strings.Repeat("  ", depth))
	p.b.WriteString(text)
	p.b.WriteByte('\n')
}

// node prints v: a pointer to a node struct, or an interface value holding one.
func (p *printer) node(v reflect.Value, depth int) {
	if v.Kind() == reflect.Interface {
		v = v.Elem()
	}
	if !v.IsValid() || v.IsNil() {
		p.line(depth, "nil")
		return
	}
	e := v.Elem()
	t := e.Type()
	s := v.Interface().(Node).Span()
	var head strings.Builder
	fmt.Fprintf(&head, "%s @%d:%d-%d:%d", t.Name(), s.Start.Line, s.Start.Col, s.End.Line, s.End.Col)
	var kids []int
	for i := 0; i < t.NumField(); i++ {
		sf := t.Field(i)
		if sf.Type == baseType || sf.Type == spanType || sf.Type == fileType {
			continue
		}
		fv := e.Field(i)
		if sf.Type == modsType {
			if m := fv.Interface().(Mods).String(); m != "" {
				fmt.Fprintf(&head, " %s=%q", lowerFirst(sf.Name), m)
			}
			continue
		}
		if text, ok := scalarText(fv); ok {
			if !fv.IsZero() {
				fmt.Fprintf(&head, " %s=%s", lowerFirst(sf.Name), text)
			}
			continue
		}
		kids = append(kids, i)
	}
	p.line(depth, head.String())
	for _, i := range kids {
		fv := e.Field(i)
		name := t.Field(i).Name
		if fv.Kind() == reflect.Slice {
			if fv.Len() == 0 {
				continue
			}
			p.line(depth+1, name+":")
			for j := 0; j < fv.Len(); j++ {
				p.node(fv.Index(j), depth+2)
			}
			continue
		}
		if fv.IsNil() {
			continue
		}
		p.line(depth+1, name+":")
		p.node(fv, depth+2)
	}
}

// scalarText formats a scalar field; ok is false for child fields.
func scalarText(v reflect.Value) (string, bool) {
	if v.Type() == rangesType {
		return strconv.Quote(letterRangesText(v.Interface().([]LetterRange))), true
	}
	if v.Kind() == reflect.Uint8 && v.Type().Name() != "uint8" {
		return v.Interface().(fmt.Stringer).String(), true
	}
	switch v.Kind() {
	case reflect.String:
		return strconv.Quote(v.String()), true
	case reflect.Bool:
		return strconv.FormatBool(v.Bool()), true
	case reflect.Uint8:
		return string(rune(v.Uint())), true
	case reflect.Int:
		return strconv.FormatInt(v.Int(), 10), true
	case reflect.Uint32:
		return strconv.FormatUint(v.Uint(), 10), true
	case reflect.Uint64:
		return strconv.FormatUint(v.Uint(), 10), true
	case reflect.Float64:
		return strconv.FormatFloat(v.Float(), 'g', -1, 64), true
	}
	return "", false
}

func lowerFirst(s string) string {
	if s == "" {
		return s
	}
	return strings.ToLower(s[:1]) + s[1:]
}
