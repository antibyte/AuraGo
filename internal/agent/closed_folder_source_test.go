package agent

import (
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// The exempt tools must not reach the files another way than through the desktop.
func TestDesktopToolsOnlyUseTheDesktopService(t *testing.T) {
	declared := map[string]*ast.FuncDecl{}
	for _, file := range parseFolder(t, "../tools") {
		for _, declaration := range file.Decls {
			if fn, ok := declaration.(*ast.FuncDecl); ok && fn.Recv == nil && fn.Body != nil {
				declared[fn.Name.Name] = fn
			}
		}
	}
	// Whoever gets to secureResolve or to the functions for files below its root.
	reaches := map[string]string{"secureResolve": "secureResolve"}
	for name := range declared {
		if strings.HasPrefix(name, "rootedTool") || name == "resolveAgentFilePath" {
			reaches[name] = name
		}
	}
	for changed := true; changed; {
		changed = false
		for name, fn := range declared {
			if reaches[name] != "" {
				continue
			}
			ast.Inspect(fn.Body, func(node ast.Node) bool {
				if used, ok := node.(*ast.Ident); ok && reaches[name] == "" && reaches[used.Name] != "" && declared[used.Name] != nil {
					reaches[name], changed = used.Name+" > "+reaches[used.Name], true
				}
				return true
			})
		}
	}
	if len(reaches) < 60 || reaches["ExecuteFilesystem"] == "" || reaches["ExecuteTextDiff"] == "" {
		t.Fatalf("%d functions reach secureResolve", len(reaches))
	}
	handlers := map[string][]string{}
	for _, file := range parseFolder(t, ".") {
		ast.Inspect(file, func(node ast.Node) bool {
			clause, ok := node.(*ast.CaseClause)
			if !ok {
				return true
			}
			for _, label := range clause.List {
				literal, ok := label.(*ast.BasicLit)
				if !ok {
					continue
				}
				tool, _ := strconv.Unquote(literal.Value)
				if !slices.Contains(desktopServiceTools, tool) {
					continue
				}
				for _, statement := range clause.Body {
					ast.Inspect(statement, func(node ast.Node) bool {
						if call, ok := node.(*ast.SelectorExpr); ok {
							if left, ok := call.X.(*ast.Ident); ok && left.Name == "tools" && declared[call.Sel.Name] != nil {
								handlers[tool] = append(handlers[tool], call.Sel.Name)
							}
						}
						return true
					})
				}
			}
			return true
		})
	}
	for _, tool := range desktopServiceTools {
		if len(handlers[tool]) == 0 {
			t.Errorf("the handler of %s was not found", tool)
		}
		for _, handler := range handlers[tool] {
			if way := reaches[handler]; way != "" {
				t.Errorf("%s gets to files without the desktop: %s > %s. Take it out of desktopServiceTools.", tool, handler, way)
			}
		}
	}
}

// The skills in skillsInsideAuraGo are the cases of two switches.
func TestSkillsInsideAuraGoAreComplete(t *testing.T) {
	var found []string
	for _, file := range parseFolder(t, ".") {
		for _, declaration := range file.Decls {
			fn, ok := declaration.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			ast.Inspect(fn.Body, func(node ast.Node) bool {
				choice, ok := node.(*ast.SwitchStmt)
				if !ok {
					return true
				}
				about, _ := choice.Tag.(*ast.Ident)
				if about == nil || about.Name != "cleanSkillName" && !(about.Name == "action" && fn.Name.Name == "handleBuiltinSkillAction") {
					return true
				}
				for _, clause := range choice.Body.List {
					for _, label := range clause.(*ast.CaseClause).List {
						if literal, ok := label.(*ast.BasicLit); ok {
							name, _ := strconv.Unquote(literal.Value)
							found = append(found, name)
						}
					}
				}
				return true
			})
		}
	}
	want := slices.Clone(skillsInsideAuraGo)
	slices.Sort(want)
	slices.Sort(found)
	if !slices.Equal(slices.Compact(found), want) {
		t.Errorf("AuraGo runs these skills itself: %v, but skillsInsideAuraGo has %v", found, want)
	}
	for _, call := range []ToolCall{
		{Skill: "pdf_extractor"}, {Skill: "pdf_extractor.py"}, {Params: map[string]any{"skill_name": "pdf_extractor"}}, {SkillArgs: map[string]any{"tool": "pdf_extractor"}},
	} {
		call.Action = "execute_skill"
		if mayUseClosedFolder(call) {
			t.Errorf("%+v is not checked", call)
		}
	}
	if !mayUseClosedFolder(ToolCall{Action: "execute_skill", Skill: "my_python_skill"}) {
		t.Error("a Python skill is checked")
	}
}

func parseFolder(t *testing.T, folder string) (parsed []*ast.File) {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(folder, "*.go"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no files in %s: %v", folder, err)
	}
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(token.NewFileSet(), name, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		parsed = append(parsed, file)
	}
	return parsed
}
