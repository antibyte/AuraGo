// Package reference serves the WasBas language reference (Part 0 section 4.4):
// the keywords, the basic types, every registry builtin and the hand-written
// topics (topics.go) as one JSON document per language, plus a ranked search
// (search.go).
package reference

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"sync"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/lexer"
)

// version is the format version of the reference document.
const version = 1

// basicTypes lists the basic types in document order: the P1 types and the
// small integer types of P4b-7.
var basicTypes = []string{"Boolean", "Byte", "Char", "Date", "Decimal", "Double", "Integer", "Long", "SByte", "Short", "Single", "String", "UInteger", "ULong", "UShort"}

// document is the reference document. Field order is the key order.
type document struct {
	Version  int       `json:"version"`
	Lang     string    `json:"lang"`
	Keywords []string  `json:"keywords"`
	Types    []string  `json:"types"`
	Builtins []builtin `json:"builtins"`
	Topics   []topic   `json:"topics"`
}

// builtin describes one registry entry.
type builtin struct {
	Name       string      `json:"name"`
	Aliases    []string    `json:"aliases"`
	Kind       string      `json:"kind"`
	Category   string      `json:"category"`
	Doc        string      `json:"doc"`
	Example    string      `json:"example"`
	Suspends   bool        `json:"suspends"`
	Dialect    string      `json:"dialect,omitempty"`
	Signatures []signature `json:"signatures"`
}

// signature is one overload. Returns is "" for subs.
type signature struct {
	Label   string  `json:"label"`
	Params  []param `json:"params"`
	Returns string  `json:"returns"`
}

// param is one parameter. Type is "Array" for an any-array parameter; Default is
// the constant text of an optional parameter's default, or "".
type param struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Optional bool   `json:"optional"`
	Default  string `json:"default"`
}

// built is one encoded document.
type built struct {
	body []byte
	etag string
}

var (
	enOnce, deOnce sync.Once
	enDoc, deDoc   built
)

// JSON returns the reference document for lang ("en" or "de"; anything else is
// "en") and its ETag: "wbref-" plus the first 16 hex digits of the SHA-256 of the
// body, in double quotes. Each document is built once; callers must not modify
// body.
func JSON(lang string) (body []byte, etag string) {
	if lang == "de" {
		deOnce.Do(func() { deDoc = build("de", builtins.All) })
		return deDoc.body, deDoc.etag
	}
	enOnce.Do(func() { enDoc = build("en", builtins.All) })
	return enDoc.body, enDoc.etag
}

// build encodes the document for lang with the builtins of list.
func build(lang string, list []*builtins.Builtin) built {
	doc := document{Version: version, Lang: lang, Keywords: lexer.Keywords(), Types: basicTypes, Builtins: make([]builtin, 0, len(list)), Topics: topics}
	for _, b := range list {
		doc.Builtins = append(doc.Builtins, describe(b, lang))
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(doc); err != nil {
		panic("reference: " + err.Error()) // only strings, bools, ints and slices
	}
	body := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	sum := sha256.Sum256(body)
	return built{body: body, etag: `"wbref-` + hex.EncodeToString(sum[:8]) + `"`}
}

// describe converts one builtin. For "de" the doc is DocDE when it is set.
func describe(b *builtins.Builtin, lang string) builtin {
	out := builtin{
		Name:       b.Name,
		Aliases:    append([]string{}, b.Aliases...),
		Kind:       kindName(b.Kind),
		Category:   b.Category,
		Doc:        b.DocEN,
		Example:    b.Example,
		Suspends:   b.Suspends,
		Signatures: signatures(b),
	}
	if lang == "de" && b.DocDE != "" {
		out.Doc = b.DocDE
	}
	if b.QBOnly {
		out.Dialect = "qb"
	}
	return out
}

// kindName maps a builtin kind to its document name.
func kindName(k builtins.Kind) string {
	switch k {
	case builtins.FuncKind:
		return "function"
	case builtins.SubKind:
		return "sub"
	case builtins.ConstKind:
		return "const"
	}
	return "statement"
}

// signatures lists the signatures of b (Part 0 section 4.7): one per overload
// for functions and subs, one "Name As T" for a constant, none for a statement.
// The result is never nil.
func signatures(b *builtins.Builtin) []signature {
	out := []signature{}
	switch b.Kind {
	case builtins.SpecialKind:
		return out
	case builtins.ConstKind:
		t := "String"
		if b.Const != nil && b.Const.Type != nil {
			t = b.Const.Type.String()
		}
		return append(out, signature{Label: b.Name + " As " + t, Params: []param{}, Returns: t})
	}
	for _, o := range b.Overloads {
		out = append(out, overloadSignature(b, o))
	}
	return out
}

// SignatureLabels returns the signature labels of b in registry order: the
// labels of the document's signatures. The result is never nil.
func SignatureLabels(b *builtins.Builtin) []string {
	sigs := signatures(b)
	out := make([]string, 0, len(sigs))
	for _, s := range sigs {
		out = append(out, s.Label)
	}
	return out
}

// overloadSignature builds the signature of one function or sub overload:
// "Name(p As T, ...) As R", "Name As R" without parameters, or "Name p As T, ..."
// for a sub. An optional parameter is "p As T = d", an any-array parameter "a()".
func overloadSignature(b *builtins.Builtin, o builtins.Overload) signature {
	s := signature{Params: make([]param, 0, len(o.Params))}
	parts := make([]string, 0, len(o.Params))
	for _, p := range o.Params {
		jp := param{Name: p.Name, Type: "Array", Optional: p.Optional}
		text := p.Name + "()"
		if !p.AnyArray && p.Type != nil {
			jp.Type = p.Type.String()
			text = p.Name + " As " + jp.Type
		}
		if p.Optional && p.Default != nil {
			jp.Default = p.Default.String()
			text += " = " + jp.Default
		}
		s.Params = append(s.Params, jp)
		parts = append(parts, text)
	}
	list := strings.Join(parts, ", ")
	if b.Kind == builtins.SubKind {
		s.Label = strings.TrimSpace(b.Name + " " + list)
		return s
	}
	if o.Result != nil {
		s.Returns = o.Result.String()
	} else if o.Target == "copyarray" {
		s.Returns = "Array"
	}
	if len(parts) == 0 {
		s.Label = b.Name + " As " + s.Returns
	} else {
		s.Label = b.Name + "(" + list + ") As " + s.Returns
	}
	return s
}
