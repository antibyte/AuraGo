package sema

import (
	"path"
	"strings"

	"aurago/internal/wasbas/ast"
)

// expandNamespaces gives each namespace its own module scope while retaining
// the source file's spans. Namespace names remain visible as qualifiers.
func expandNamespaces(files []*ast.File) ([]*ast.File, map[*ast.File]map[string]*ast.File) {
	children := map[*ast.File]map[string]*ast.File{}
	var out []*ast.File
	var expand func(*ast.File) *ast.File
	expand = func(f *ast.File) *ast.File {
		hasNamespace := false
		for _, stmt := range f.Body {
			if _, ok := stmt.(*ast.NamespaceDecl); ok {
				hasNamespace = true
				break
			}
		}
		if !hasNamespace {
			out = append(out, f)
			return f
		}
		copyFile := *f
		copyFile.Body = nil
		out = append(out, &copyFile)
		groups := map[string]*ast.NamespaceDecl{}
		var order []string
		for _, stmt := range f.Body {
			ns, ok := stmt.(*ast.NamespaceDecl)
			if !ok || ns.Name == nil {
				copyFile.Body = append(copyFile.Body, stmt)
				continue
			}
			key := fold(ns.Name.Name)
			if prev := groups[key]; prev != nil {
				merged := *prev
				merged.Body = append(append([]ast.Stmt(nil), prev.Body...), ns.Body...)
				groups[key] = &merged
			} else {
				groups[key] = ns
				order = append(order, key)
			}
		}
		for _, key := range order {
			ns := groups[key]
			sf := *f.Source
			sf.Path = path.Join("@namespace", f.Source.Path, strings.ToLower(ns.Name.Name)+".bas")
			sub := &ast.File{Base: ast.Base{S: ns.S}, Source: &sf, Dialect: f.Dialect, Body: ns.Body}
			if children[&copyFile] == nil {
				children[&copyFile] = map[string]*ast.File{}
			}
			children[&copyFile][key] = expand(sub)
		}
		return &copyFile
	}
	for _, f := range files {
		expand(f)
	}
	return out, children
}

func localNamespace(f *ast.File, name string) bool {
	for _, stmt := range f.Body {
		if ns, ok := stmt.(*ast.NamespaceDecl); ok && ns.Name != nil && strings.EqualFold(ns.Name.Name, name) {
			return true
		}
	}
	return false
}
