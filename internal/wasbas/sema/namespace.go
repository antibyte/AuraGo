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

// importScopes visits imports inside namespace blocks too. Each retains
// its lexical scope even though the loader works on physical source files.
func importScopes(body []ast.Stmt, visit func(*ast.ImportStmt, []string), path []string) {
	for _, stmt := range body {
		switch n := stmt.(type) {
		case *ast.ImportStmt:
			if len(n.Path) > 0 {
				visit(n, path)
			}
		case *ast.NamespaceDecl:
			if n.Name != nil {
				importScopes(n.Body, visit, append(path, fold(n.Name.Name)))
			}
		}
	}
}

func namespacePath(f *ast.File, parts []string) bool {
	if len(parts) == 0 {
		return true
	}
	for _, stmt := range f.Body {
		if ns, ok := stmt.(*ast.NamespaceDecl); ok && ns.Name != nil && fold(ns.Name.Name) == parts[0] && namespacePath(&ast.File{Body: ns.Body}, parts[1:]) {
			return true
		}
	}
	return false
}

// A dotted path may extend a real import. Only namespace children, never
// the imported file's private import aliases, are visible through that path.
func descend(m *Module, parts []string) *Module {
	for _, part := range parts {
		if m == nil {
			return nil
		}
		m = m.children[part]
	}
	return m
}

func (c *checker) qualifierExpr(x ast.Expr) *ast.Ident {
	if id, ok := x.(*ast.Ident); ok {
		return id
	}
	s, ok := x.(*ast.SelectorExpr)
	if !ok || s.Sel == nil || s.Await {
		return nil
	}
	q := c.qualifierExpr(s.X)
	if q == nil || !c.moduleQualified(q) {
		return nil
	}
	id := &ast.Ident{Base: s.Base, Name: q.Name + "." + s.Sel.Name, Suffix: s.Sel.Suffix}
	if len(c.modulesNamed(id.Name)) == 0 {
		return nil
	}
	return id
}

func (m *Module) sourceModule() *Module {
	for m.parent != nil {
		m = m.parent
	}
	return m
}

func (m *Module) resolveImport(root string, path []*ast.Ident, files map[string]*Module) *Module {
	name, _ := importTarget(root, path)
	parts := strings.Split(fold(name), ".")
	for ns := m; ns != nil; ns = ns.parent {
		if t := descend(ns, parts); t != nil {
			return t
		}
	}
	for i := len(path); i > 0; i-- {
		_, expected := importTarget(root, path[:i])
		if file := files[strings.ToLower(expected)]; file != nil {
			return descend(file, parts[i:])
		}
	}
	return nil
}
