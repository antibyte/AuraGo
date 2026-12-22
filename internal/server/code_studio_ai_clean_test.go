package server

import (
	"strings"
	"testing"
)

// at splits a file at the cursor, which is written as "|".
func studioCursor(language, file string) codeStudioCursor {
	prefix, suffix, _ := strings.Cut(file, "|")
	return codeStudioCursor{Language: language, Prefix: prefix, Suffix: suffix}
}

func TestCleanCodeStudioCompletion(t *testing.T) {
	tests := []struct {
		name, language, file, raw, want string
		cut                             bool
	}{
		// Plain answers stay as they are.
		{name: "missing words", language: "go", file: "x := a|\n", raw: " + b", want: " + b"},
		{name: "one useful character", language: "go", file: "\tfoo(a, b|\n", raw: ")", want: ")"},
		{name: "a second operator character", language: "javascript", file: "if (a =|", raw: "= b) {", want: "= b) {"},
		{name: "nothing to say", language: "go", file: "x|", raw: "<none>"},
		{name: "white space only", language: "go", file: "x|", raw: "  \n\n"},
		{name: "empty file", language: "go", file: "|", raw: "\npackage main\n\nfunc main() {\n}\n", want: "package main\n\nfunc main() {\n}"},

		// Reasoning and fences.
		{name: "reasoning", language: "go", file: "return |\n", raw: "<think>maybe </b> x</think>\n\na + b", want: "a + b"},
		{name: "reasoning without its opening tag", language: "go", file: "return |\n", raw: "so a + b.\n</think>\n\na + b", want: "a + b"},
		{name: "stopped while thinking", language: "go", file: "return |\n", raw: "<think>hmm, a"},
		{name: "think tags are code here", language: "go", file: "open := \"<think>\"\nclosing := |\nend := \"</think>\"\n", raw: "\"</think>\"", want: "\"</think>\""},
		{name: "fence", language: "python", file: "def f(x):\n    |\n", raw: "```python\nreturn x\n```", want: "return x"},
		{name: "fence that never ends", language: "python", file: "def f(x):\n    |\n", raw: "```python\nreturn x\n", want: "return x"},
		{name: "sentence and fence", language: "go", file: "x := |\n", raw: "Here is the completion:\n```go\nf(1)\n```\nIt calls f.", want: "f(1)"},
		{name: "fence is content in Markdown", language: "markdown", file: "Install it:\n\n|\n", raw: "```sh\nnpm i\n```", want: "```sh\nnpm i\n```"},
		{name: "Markdown in a Markdown fence", language: "markdown", file: "# Title\n\n|\n", raw: "```markdown\nSome text.\n```", want: "Some text."},

		// What was typed does not come back.
		{name: "whole line again", language: "typescript", file: "  const total = |\n", raw: "const total = a + b;", want: "a + b;"},
		{name: "line again with other indentation", language: "typescript", file: "\tconst total = |\n", raw: "    const total = a + b;", want: "a + b;"},
		{name: "half a word again", language: "javascript", file: "console.lo|\n", raw: "log(x);", want: "g(x);"},
		{name: "only the word goes on", language: "python", file: "import re|\n", raw: "quests", want: "quests"},
		{name: "shared letter is no repetition", language: "go", file: "gre|\n", raw: "en()", want: "en()"},
		{name: "chain again", language: "go", file: "\tif s.na|\n", raw: "s.name == \"\" {", want: "me == \"\" {"},
		{name: "keyword again", language: "javascript", file: "const a = await |\n", raw: "await load();", want: "load();"},
		{name: "function head again", language: "go", file: "func add(a, b int) int {\n\tret|\n}\n", raw: "func add(a, b int) int {\n\treturn a + b\n}", want: "urn a + b"},
		{name: "lines above again, other white space", language: "go", file: "func add(a, b int) int {\n\t|\n}\n", raw: "func add(a, b int) int {\n    return a + b\n}", want: "return a + b"},
		{name: "number again", language: "go", file: "port := 8|\n", raw: "8080", want: "080"},
		{name: "digit goes on", language: "go", file: "x := 1|\n", raw: "00", want: "00"},
		{name: "operand twice is meant", language: "go", file: "x := a + |\n", raw: "a + b", want: "a + b"},
		{name: "bracket again", language: "python", file: "print(|\n", raw: "(a, b)", want: "a, b)"},
		{name: "nested bracket", language: "json", file: "[|\n", raw: "[1, 2], [3, 4]]", want: "[1, 2], [3, 4]]"},
		{name: "comma again", language: "go", file: "f(a,|)", raw: ", b", want: " b"},
		{name: "double space", language: "go", file: "x := |\n", raw: " 5", want: "5"},
		{name: "statement again on a new line", language: "javascript", file: "  drawLine();|\n", raw: "\n  drawLine();\n  drawEnd();", want: "\n  drawEnd();"},

		// What follows is not repeated and brackets stay balanced.
		{name: "closing bracket behind the cursor", language: "go", file: "foo(|)\n", raw: "a, b)", want: "a, b"},
		{name: "own closing bracket", language: "go", file: "foo(|)\n", raw: "bar(x)", want: "bar(x)"},
		{name: "two calls open", language: "go", file: "foo(bar(|)\n", raw: "x)", want: "x)"},
		{name: "bracket and semicolon", language: "javascript", file: "foo(|);\n", raw: "a);", want: "a"},
		{name: "closed again before other text", language: "javascript", file: "foo(|)\n", raw: "a);", want: "a"},
		{name: "goes on behind the line", language: "javascript", file: "foo(|);\nbar();\n", raw: "a, b);\nnext();", want: "a, b"},
		{name: "condition only", language: "javascript", file: "if (|) {\n}\n", raw: "a > b) {\n  run();\n}", want: "a > b"},
		{name: "code behind the cursor", language: "typescript", file: "const |= getUser();\n", raw: "user = getUser();", want: "user "},
		{name: "code behind without its semicolon", language: "typescript", file: "const | = getUser();\n", raw: "user = getUser()", want: "user"},
		{name: "argument behind the cursor", language: "go", file: "f(|name, age)\n", raw: "first, name", want: "first, "},
		{name: "inside a word", language: "javascript", file: "con|le.log(1);\n", raw: "sole.log(1);", want: "so"},
		{name: "block closed below", language: "go", file: "func a() {\n\t|\n}\n", raw: "return 1\n}", want: "return 1"},
		{name: "inner block closed, outer below", language: "go", file: "func a() {\n\tif b {|\n}\n", raw: "\n\t\tx()\n\t}\n}", want: "\n\t\tx()\n\t}"},
		{name: "brace pair of the editor", language: "javascript", file: "function f() {\n  if (x) {|}\n}\n", raw: "\n    run();\n  }", want: "\n    run();\n  "},
		{name: "next line again", language: "go", file: "a()\n|\nb()\n", raw: "b()"},
		{name: "next line at the end of the answer", language: "go", file: "\tx := 1\n\t|\n\treturn x, nil\n}\n", raw: "x++\n\treturn x, nil", want: "x++"},
		{name: "rest of the file again", language: "go", file: "func a() {\n\t|\n}\n\nfunc b() {\n\ty()\n}\n", raw: "x()\n}\n\nfunc b() {\n\ty()\n}", want: "x()"},
		{name: "bracket without a partner", language: "go", file: "foo(a|\n", raw: "))", want: ")"},
		{name: "bracket in a comment proves nothing", language: "go", file: "// Steps:\n// 1|\n", raw: ") open the file", want: ") open the file"},
		{name: "case pattern", language: "shell", file: "case $1 in\n  start|\n", raw: ") run ;;", want: ") run ;;"},
		{name: "own block, then the line below again", language: "go", file: "func a() int {\n\t|\n\treturn x\n}\n", raw: "if y {\n\t\tz()\n\t}\n\treturn x\n}", want: "if y {\n\t\tz()\n\t}"},
		{name: "same line below, but the answer goes on", language: "go", file: "\t|\n\tif err != nil {\n\t\treturn err\n\t}\n", raw: "a, err := f()\n\tif err != nil {\n\t\treturn 0, err\n\t}\n\tb, err := g(a)", want: "a, err := f()\n\tif err != nil {\n\t\treturn 0, err\n\t}\n\tb, err := g(a)"},
		{name: "closes the block nobody closed", language: "go", file: "func a() {\n\tx()|\n", raw: "\n}", want: "\n}"},
		{name: "closers of a callback below", language: "javascript", file: "it('a', () => {\n  |\n})\n", raw: "expect(1).toBe(1);\n})", want: "expect(1).toBe(1);"},

		// Strings and comments.
		{name: "in a string", language: "go", file: "fmt.Println(\"Hello, |\")\n", raw: "world\")", want: "world"},
		{name: "string opened again", language: "python", file: "print(\"|\")\n", raw: "\"hello\")", want: "hello"},
		{name: "string opened again after words", language: "go", file: "fmt.Println(\"Hello, |\n", raw: "\"world\")", want: "world\")"},
		{name: "end of a string", language: "go", file: "fmt.Println(\"Hello|\n", raw: "\")", want: "\")"},
		{name: "in a comment", language: "go", file: "// add returns the |\nfunc add(a, b int) int {\n", raw: "sum of a and b.\nfunc add(a, b int) int {", want: "sum of a and b."},
		{name: "apostrophe in a comment", language: "go", file: "f(a) // don't|\n", raw: " do (this)", want: " do (this)"},
		{name: "apostrophe in an earlier line", language: "python", file: "# don't\nx = |\n", raw: "\"a\"", want: "\"a\""},

		// Indentation.
		{name: "indentation again", language: "python", file: "def f(x):\n    y = x\n    |\n", raw: "    return y", want: "return y"},
		{name: "line break and indentation again", language: "python", file: "def f(x):\n    |\n", raw: "\n    return x", want: "return x"},
		{name: "leaves the block", language: "python", file: "    return y\n    |\n", raw: "\n\ndef g():\n    pass", want: "\n\ndef g():\n    pass"},
		{name: "block from column zero", language: "python", file: "    |\n", raw: "if x:\n    run()\nelse:\n    stop()", want: "if x:\n        run()\n    else:\n        stop()"},
		{name: "block with the indentation of the file", language: "go", file: "\t|\n", raw: "if x {\n\t\trun()\n\t}", want: "if x {\n\t\trun()\n\t}"},
		{name: "above an existing line", language: "go", file: "\t|return x\n", raw: "x++", want: "x++"},
		{name: "statement above an existing line", language: "javascript", file: "  |return x;\n", raw: "x += 1;", want: "x += 1;\n  "},
		{name: "word before a word", language: "javascript", file: "  |load();\n", raw: "await", want: "await "},

		// HTML and JSX.
		{name: "closing tag behind the cursor", language: "html", file: "<div>|</div>\n", raw: "Hello</div>", want: "Hello"},
		{name: "own closing tag", language: "html", file: "<div id=\"a\">|</div>\n", raw: "<div>x</div>", want: "<div>x</div>"},
		{name: "list items", language: "html", file: "<ul>\n  <li>a</li>\n  |\n</ul>\n", raw: "<li>b</li>\n</ul>", want: "<li>b</li>"},
		{name: "attribute", language: "html", file: "<a href=\"|\">x</a>\n", raw: "/home\">x</a>", want: "/home"},
		{name: "Markdown list", language: "markdown", file: "- one\n- |\n- three\n", raw: "two\n- three", want: "two"},
		{name: "TSX list", language: "typescriptreact", file: "    {items.map((item) => (\n      |\n    ))}\n  </ul>\n", raw: "<li key={item.id}>{item.name}</li>\n    ))}", want: "<li key={item.id}>{item.name}</li>"},
		{name: "end of a block in TypeScript", language: "typescript", file: "  load() {\n    this.x = 1;\n    |\n  }\n}\n", raw: "return this.x;\n  }", want: "return this.x;"},

		// Limits and line endings.
		{name: "stopped by the limit", language: "go", file: "\t|\n", raw: "a()\n\tb()\n\tc(", want: "a()\n\tb()", cut: true},
		{name: "stopped in the first line", language: "go", file: "\t|\n", raw: "a(b, c", cut: true},
		{name: "line endings of the file", language: "go", file: "func a() {\r\n\t|\r\n}\r\n", raw: "x()\n\ty()\n}", want: "x()\r\n\ty()"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := cleanCodeStudioCompletion(studioCursor(test.language, test.file), test.raw, test.cut); got != test.want {
				t.Errorf("got  %q\nwant %q", got, test.want)
			}
		})
	}
}

func TestCleanCodeStudioCompletionIsShort(t *testing.T) {
	block := func(name string, lines int) string {
		return "func " + name + "() {\n" + strings.Repeat("\tx()\n", lines-2) + "}\n"
	}
	at := studioCursor("go", "package a\n\n|\n")
	if got, want := cleanCodeStudioCompletion(at, block("a", 7)+"\n"+block("b", 9), false), strings.TrimSpace(block("a", 7)); got != want {
		t.Errorf("a complete function has to end the suggestion:\n%s", got)
	}
	got := cleanCodeStudioCompletion(at, block("a", 40), false)
	if lines := strings.Count(got, "\n") + 1; lines != codeStudioCompletionMaxLines {
		t.Errorf("%d lines, want %d", lines, codeStudioCompletionMaxLines)
	}
	if got := cleanCodeStudioCompletion(at, "x := \""+strings.Repeat("ä", codeStudioCompletionMaxChars)+"\"", false); got != "" {
		t.Errorf("half a line of %d bytes was suggested", len(got))
	}
	// With the start of the file missing, a closer proves nothing.
	open := codeStudioCursor{Language: "go", Prefix: "\tx()\n", PrefixCut: true}
	if got := cleanCodeStudioCompletion(open, "}", false); got != "}" {
		t.Errorf("got %q", got)
	}
}
