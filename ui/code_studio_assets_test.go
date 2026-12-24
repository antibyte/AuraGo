package ui

import (
	"strings"
	"testing"
)

func TestCodeStudioEditorBundleIsEmbedded(t *testing.T) {
	t.Parallel()

	bundle, err := Content.ReadFile("js/vendor/codemirror-bundle.esm.js")
	if err != nil {
		t.Fatalf("Code Studio CodeMirror bundle missing from embedded UI: %v", err)
	}
	text := string(bundle)
	for _, want := range []string{"EditorView", "EditorState", "javascript", "python", "go", "rust"} {
		if !strings.Contains(text, want) {
			t.Fatalf("Code Studio CodeMirror bundle does not contain %q", want)
		}
	}
}

func TestJavaScriptLibraryAuditWiring(t *testing.T) {
	t.Parallel()

	skillsHTML := readEmbeddedText(t, "skills.html")
	if strings.Contains(skillsHTML, "codemirror6.min.js") {
		t.Fatal("skills page still loads legacy CodeMirror bundle")
	}

	skillsJS := readEmbeddedText(t, "js/skills/main.js")
	if !strings.Contains(skillsJS, "import('/js/vendor/codemirror-bundle.esm.js')") {
		t.Fatal("skills editor does not lazy-load the shared CodeMirror ESM bundle")
	}

	if _, err := Content.ReadFile("js/vendor/codemirror6.min.js"); err == nil {
		t.Fatal("legacy CodeMirror bundle is still embedded")
	}

	indexHTML := readEmbeddedText(t, "index.html")
	if strings.Contains(indexHTML, "mermaid-renderer.js") {
		t.Fatal("chat page still loads the duplicate Mermaid renderer")
	}
	if strings.Contains(indexHTML, `src="/chart.min.js"`) {
		t.Fatal("chat page should lazy-load Chart.js instead of loading it up front")
	}
	for _, want := range []string{
		"/js/chat/bundles/chat-vendor.bundle.js",
		"/js/chat/bundles/chat-runtime.bundle.js",
	} {
		if !strings.Contains(indexHTML, want) {
			t.Fatalf("chat page missing %q", want)
		}
	}

	desktopHTML := readEmbeddedText(t, "desktop.html")
	if !strings.Contains(desktopHTML, "/js/shared/render-markdown.js") {
		desktopLoader := readEmbeddedText(t, "js/desktop/core/module-loader.js")
		if !strings.Contains(desktopLoader, "/js/shared/render-markdown.js") {
			t.Fatal("desktop lazy asset registry does not load the shared Markdown renderer")
		}
	}

	chatJS := readEmbeddedText(t, "js/chat/chat-messages.js")
	for _, want := range []string{"window.AuraMarkdown", "window.ChatChartRenderer.processBlocks"} {
		if !strings.Contains(chatJS, want) {
			t.Fatalf("chat renderer missing %q", want)
		}
	}

	sharedCoreJS := readEmbeddedText(t, "js/shared/chat-core.js")
	desktopChatJS := readEmbeddedText(t, "js/desktop/chat-renderer.js")
	if !strings.Contains(sharedCoreJS, "window.AuraMarkdown") ||
		!strings.Contains(desktopChatJS, "window.AuraChatCore.createMarkdownRenderer()") {
		t.Fatal("desktop chat renderer does not use the shared Markdown renderer")
	}
}

func readEmbeddedText(t *testing.T, path string) string {
	t.Helper()
	raw, err := Content.ReadFile(path)
	if err != nil {
		t.Fatalf("read embedded %s: %v", path, err)
	}
	return string(raw)
}

// The shared CodeMirror bundle keeps every export the other editors use and adds YAML and the lint pieces of the Docker Manager.
func TestCodeMirrorBundleExportsYAMLAndLint(t *testing.T) {
	t.Parallel()

	bundle, err := Content.ReadFile("js/vendor/codemirror-bundle.esm.js")
	if err != nil {
		t.Fatalf("CodeMirror bundle missing from embedded UI: %v", err)
	}
	text := string(bundle)
	start := strings.LastIndex(text, "\nexport {")
	if start < 0 {
		t.Fatal("CodeMirror bundle has no export list")
	}
	list := strings.TrimSpace(text[start:])
	list = strings.TrimSuffix(strings.TrimPrefix(list, "export {"), "};")
	exported := map[string]bool{}
	for _, name := range strings.Split(list, ",") {
		name = strings.TrimSpace(name)
		// Rollup writes "local as exported" when a local name clashes; the exported name follows "as".
		if alias := strings.LastIndex(name, " as "); alias >= 0 {
			name = strings.TrimSpace(name[alias+len(" as "):])
		}
		exported[name] = true
	}
	for _, want := range []string{
		"EditorView", "EditorState", "Compartment", "keymap", "lineNumbers", "history", "defaultKeymap", "indentWithTab", "javascript", "python", "go", "rust", "cpp", "json", "html", "css", "markdown",
		"oneDark", "syntaxHighlighting", "defaultHighlightStyle", "autocompletion", "closeBrackets", "lintKeymap",
		"yaml", "linter", "lintGutter", "setDiagnostics",
		// Code Studio IDE package 1A: folding, gutters for blame, more languages and the palette's editor commands.
		"foldGutter", "foldKeymap", "codeFolding", "foldCode", "unfoldCode", "bracketMatching", "indentOnInput", "StreamLanguage",
		"gutter", "GutterMarker", "isolateHistory", "selectNextOccurrence", "moveLineUp", "moveLineDown", "copyLineUp", "copyLineDown", "toggleComment", "deleteLine",
		"sql", "java", "php", "xml", "shell", "dockerFile", "toml",
		// Code Studio IDE package 2b: the LSP client core and the state pieces its workspace needs.
		"LSPClient", "LSPPlugin", "Workspace", "serverCompletion", "hoverTooltips", "signatureHelp", "showSignatureHelp",
		"serverDiagnostics", "jumpToDefinition", "jumpToDefinitionKeymap", "Text", "ChangeSet",
		// WasBas IDE (P2-26): hover docs, decorations, state fields, the language services and completion snippets.
		"hoverTooltip", "Decoration", "ViewPlugin", "WidgetType", "StateField", "StateEffect", "RangeSet",
		"indentService", "LanguageSupport", "syntaxTree", "foldService", "StringStream", "snippetCompletion", "startCompletion",
		// Code Studio overhaul: syntax colours from CSS variables, the editor services of stage 2 and the diff view.
		"HighlightStyle", "tags", "tagHighlighter", "highlightTree", "highlightingFor", "ensureSyntaxTree", "syntaxTreeAvailable",
		"foldable", "foldedRanges", "getIndentUnit", "matchBrackets", "layer", "RectangleMarker", "showTooltip", "tooltips",
		"gutterLineClass", "gutterWidgetClass", "lineNumberMarkers", "scrollPastEnd", "RangeSetBuilder", "Annotation",
		"Transaction", "EditorSelection", "Facet", "ifNotIn", "completionStatus", "snippet",
		"MergeView", "unifiedMergeView", "getChunks", "goToNextChunk", "goToPreviousChunk", "getOriginalDoc",
		"originalDocChangeEffect", "uncollapseUnchanged", "Chunk", "diff", "presentableDiff",
		// Marks that come back with undo, and what a suggestion of the model has to know about lists and snippets.
		"invertedEffects", "closeCompletion", "hasNextSnippetField", "hasPrevSnippetField",
	} {
		if !exported[want] {
			t.Errorf("CodeMirror bundle does not export %q", want)
		}
	}
}
