package sema

import (
	"sort"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Index lists declarations and references for editor features.
type Index struct {
	Decls []IndexDecl
	Refs  []IndexRef
}

// IndexDecl is one declaration. Kind is "variable", "constant", "parameter",
// "sub", "function", "type", "field" or "label". Type is types.Type.String()
// and "" for labels. Container is the ID of the enclosing procedure or TYPE,
// or -1 at the top level. Doc may be "" in P1.
type IndexDecl struct {
	ID        int
	Name      string
	Kind      string
	Type      string
	Span      source.Span
	Scope     source.Span
	Container int
	Doc       string
}

// IndexRef is one resolved reference to Decls[Decl].
type IndexRef struct {
	Decl int
	Span source.Span
}

// IndexJSON is the JSON form of an Index.
type IndexJSON struct {
	Decls []IndexDeclJSON `json:"decls"`
	Refs  []IndexRefJSON  `json:"refs"`
}

// IndexDeclJSON is the JSON form of an IndexDecl.
type IndexDeclJSON struct {
	ID        int            `json:"id"`
	Name      string         `json:"name"`
	Kind      string         `json:"kind"`
	Type      string         `json:"type"`
	File      string         `json:"file"`
	Range     diag.JSONRange `json:"range"`
	Scope     diag.JSONRange `json:"scope"`
	Container int            `json:"container"`
	Doc       string         `json:"doc"`
}

// IndexRefJSON is the JSON form of an IndexRef.
type IndexRefJSON struct {
	Decl  int            `json:"decl"`
	File  string         `json:"file"`
	Range diag.JSONRange `json:"range"`
}

func diagCode(s string) diag.Code { return diag.Code(s) }

// JSON converts the index; the slices are never nil.
func (ix *Index) JSON(fs *source.FileSet) IndexJSON {
	out := IndexJSON{Decls: []IndexDeclJSON{}, Refs: []IndexRefJSON{}}
	if ix == nil {
		return out
	}
	for _, d := range ix.Decls {
		j := IndexDeclJSON{ID: d.ID, Name: d.Name, Kind: d.Kind, Type: d.Type, Container: d.Container, Doc: d.Doc}
		j.File = fs.Path(d.Span.Start.File)
		j.Range = diag.RangeJSON(d.Span)
		j.Scope = diag.RangeJSON(d.Scope)
		out.Decls = append(out.Decls, j)
	}
	for _, r := range ix.Refs {
		out.Refs = append(out.Refs, IndexRefJSON{Decl: r.Decl, File: fs.Path(r.Span.Start.File), Range: diag.RangeJSON(r.Span)})
	}
	return out
}

func indexKind(sym *Symbol) string {
	switch sym.Kind {
	case SymVar:
		return "variable"
	case SymConst:
		return "constant"
	case SymParam:
		return "parameter"
	case SymProc:
		if sym.Proc.Decl.Function {
			return "function"
		}
		return "sub"
	case SymType:
		return "type"
	case SymLabel:
		return "label"
	}
	return ""
}

func symbolType(sym *Symbol) string {
	if sym.Kind == SymLabel || sym.Type == nil {
		return ""
	}
	return sym.Type.String()
}

func (ix *Index) add(name, kind, typ string, span, scope source.Span, container int) int {
	id := len(ix.Decls)
	ix.Decls = append(ix.Decls, IndexDecl{ID: id, Name: name, Kind: kind, Type: typ, Span: span, Scope: scope, Container: container})
	return id
}

// buildIndex lists the declared symbols in symbol order (fields right after
// their TYPE) and every resolved use, sorted by position.
func buildIndex(c *checker) *Index {
	ix := &Index{Decls: []IndexDecl{}, Refs: []IndexRef{}}
	declOf := map[*Symbol]int{}
	fieldOf := map[*types.Field]int{}
	procOf := map[*Proc]int{}
	for _, sym := range c.prog.Symbols {
		kind := indexKind(sym)
		if kind == "" || !sym.Decl.IsValid() {
			continue
		}
		container := -1
		if sym.Kind != SymProc && sym.Proc != nil {
			if id, ok := procOf[sym.Proc]; ok {
				container = id
			}
		}
		id := ix.add(sym.Name, kind, symbolType(sym), sym.Decl, sym.Scope, container)
		declOf[sym] = id
		switch sym.Kind {
		case SymProc:
			procOf[sym.Proc] = id
		case SymType:
			if st, ok := sym.Type.(*types.StructType); ok {
				for _, f := range st.Fields {
					fieldOf[f] = ix.add(f.Name, "field", f.Type.String(), f.Decl, sym.Scope, id)
				}
			}
		}
	}
	for id, sym := range c.info.Uses {
		if d, ok := declOf[sym]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: id.S})
		}
	}
	for sel, f := range c.info.Fields {
		if d, ok := fieldOf[f]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: sel.Sel.S})
		}
	}
	sort.Slice(ix.Refs, func(i, j int) bool {
		a, b := ix.Refs[i], ix.Refs[j]
		if a.Span.Start.File != b.Span.Start.File {
			return a.Span.Start.File < b.Span.Start.File
		}
		if a.Span.Start.Offset != b.Span.Start.Offset {
			return a.Span.Start.Offset < b.Span.Start.Offset
		}
		return a.Decl < b.Decl
	})
	return ix
}
