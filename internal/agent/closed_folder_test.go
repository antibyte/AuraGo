package agent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/codegraph"
	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/services"
	"aurago/internal/tools"
)

const closedSecret = "closed-folder-secret"

type closedFolderBench struct {
	*testing.T
	dc      *DispatchContext
	desktop string
	ctx     context.Context // with the folder closed
}

func newClosedFolderBench(t *testing.T) closedFolderBench {
	t.Helper()
	root := filepath.Join(t.TempDir(), "agent_workspace")
	for name, content := range map[string]string{
		"virtual_desktop/project/.env":      "KEY=" + closedSecret,
		"virtual_desktop/project/note.txt":  closedSecret + "\nsecond line",
		"virtual_desktop/project/data.json": `{"key":"` + closedSecret + `"}`,
		"virtual_desktop/project/data.yaml": "key: " + closedSecret,
		"virtual_desktop/project/data.toml": `key = "` + closedSecret + `"`,
		"virtual_desktop/project/data.xml":  "<key>" + closedSecret + "</key>",
		"virtual_desktop/project/main.go":   "package main\n\nfunc hidden() {} // " + closedSecret,
		"workdir/attachments/note.txt":      "attached words",
		"workdir/draft.txt":                 "draft",
		"shared/readme.txt":                 "shared words",
	} {
		file := filepath.Join(root, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	cfg := &config.Config{}
	cfg.Directories.WorkspaceDir = filepath.Join(root, "workdir")
	cfg.Directories.DataDir = filepath.Join(filepath.Dir(root), "data")
	cfg.Directories.SkillsDir, cfg.Directories.ToolsDir = t.TempDir(), t.TempDir()
	cfg.Agent.AllowFilesystemWrite = true
	cfg.Agent.ToolOutputLimit = 50000
	cfg.LLM.ProviderType = "custom"
	cfg.WorkspaceSearch.Enabled = true
	if err := os.MkdirAll(cfg.Directories.DataDir, 0o755); err != nil {
		t.Fatal(err)
	}
	useRuntimePermissionsForTest(t, cfg)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	desktop := filepath.Join(root, "virtual_desktop")
	return closedFolderBench{T: t, desktop: desktop, dc: &DispatchContext{Cfg: cfg, Logger: logger, SessionID: t.Name()},
		ctx: tools.WithClosedFolder(context.Background(), tools.ClosedFolder{Path: desktop, Answer: func(named, file string) string {
			return "use virtual_desktop_files for " + file
		}})}
}

func (b closedFolderBench) refuses(tool string, params map[string]any) bool {
	return checkClosedFolder(b.ctx, ToolCall{Action: tool, Params: params}, b.dc) != nil
}

func (b closedFolderBench) content() string {
	b.Helper()
	var all strings.Builder
	err := filepath.WalkDir(b.desktop, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := os.ReadFile(path)
		all.WriteString(path + ": " + string(content) + "\n")
		return err
	})
	if err != nil {
		b.Fatal(err)
	}
	return all.String()
}

// textAboutFiles are the text arguments whose description speaks of files. Somebody looked
// at them: none is a path that a tool opens.
var textAboutFiles = map[string]string{
	"adguard.content": "", "ansible.body": "", "browser_linux.content": "", "code_studio_workspace.content": "",
	"game_maker_file.content": "", "game_maker_file.query": "", "github.content": "", "gog_docs.replace": "", "gog_drive.replace": "a file ID",
	"homepage_file.content": "", "kaggle_models.body": "", "kaggle_runtime.notebook_json": "", "koofr.content": "",
	"local_wikipedia.title": "a page", "office_document.content": "", "onedrive.content": "", "qr_code.csv": "",
	"remote_control_files.content": "", "truenas.query": "a dataset on the NAS", "virtual_desktop_files.content": "",
	"wasbas.code": "", "webdav.content": "", "workspace_search.query": "compared with names in the index",
}

// Every argument of every tool, so that a new tool or argument is part of it by itself.
func TestClosedFolderCoversEveryToolArgument(t *testing.T) {
	b := newClosedFolderBench(t)
	aboutFiles := regexp.MustCompile(`(?i)\b(path|paths|file|files|folder|directory|json)\b`)
	arguments := 0
	reviewed, harmless := map[string]bool{}, map[string]bool{}
	for tool, parameters := range everyToolSchema(t) {
		eachTextArgument(parameters, nil, func(at []string, description string) {
			name := strings.TrimSuffix(at[len(at)-1], "[]")
			key := tool + "." + name
			text := textArguments[strings.ToLower(name)]
			if text && name != "_todo" && aboutFiles.MatchString(description) {
				reviewed[key] = true
				if _, known := textAboutFiles[key]; !known {
					t.Errorf("%s counts as text, but it is about files: %q. If the tool opens it, take the name out of textArguments, otherwise add it to textAboutFiles.", key, description)
				}
			}
			if slices.Contains(desktopServiceTools, tool) || slices.Contains(ShellAndPythonTools, tool) {
				return
			}
			arguments++
			if !b.refuses(tool, argumentsWith(at, "../virtual_desktop/project/.env")) {
				t.Errorf("%s takes a file of the closed folder in %s", tool, strings.Join(at, "."))
			}
			if refused := b.refuses(tool, argumentsWith(at, filepath.Join(b.desktop, "new.txt"))); refused == text {
				t.Errorf("%s with a new file in %s: refused %v", tool, strings.Join(at, "."), refused)
			}
			sample := tool // these checks look at many folders
			if text {
				sample = "text " + name
			}
			if harmless[sample] {
				return
			}
			harmless[sample] = true
			if b.refuses(tool, argumentsWith(at, "attachments/note.txt")) {
				t.Errorf("%s refuses a file of the workdir in %s", tool, strings.Join(at, "."))
			}
			// Elsewhere a path between other words may be a part of a command.
			if text && b.refuses(tool, argumentsWith(at, "Please look at ../virtual_desktop/project later.")) {
				t.Errorf("%s refuses a sentence in %s", tool, strings.Join(at, "."))
			}
		})
	}
	if arguments < 500 {
		t.Fatalf("only %d arguments found", arguments)
	}
	for key := range textAboutFiles {
		if !reviewed[key] {
			t.Errorf("%s is gone from the tools; remove it from textAboutFiles", key)
		}
	}
}

func everyToolSchema(t *testing.T) map[string]map[string]any {
	t.Helper()
	var flags ToolFeatureFlags
	all := reflect.ValueOf(&flags).Elem()
	for i := range all.NumField() {
		if all.Field(i).Kind() == reflect.Bool {
			all.Field(i).SetBool(true)
		}
	}
	found := map[string]map[string]any{}
	for _, tool := range append(BuildNativeToolSchemas("", nil, flags, nil), builtinToolSchemas(flags)...) {
		if tool.Function == nil {
			continue
		}
		raw, err := json.Marshal(tool.Function.Parameters)
		var parameters map[string]any
		if err != nil || json.Unmarshal(raw, &parameters) != nil {
			t.Fatalf("schema of %s: %v", tool.Function.Name, err)
		}
		found[tool.Function.Name] = parameters
	}
	return found
}

// eachTextArgument calls visit for every text in a schema that is not one of a fixed set.
// at is the way there, with [] behind the name of a list.
func eachTextArgument(schema map[string]any, at []string, visit func(at []string, description string)) {
	properties, _ := schema["properties"].(map[string]any)
	for name, inner := range properties {
		if inner, ok := inner.(map[string]any); ok {
			eachTextArgument(inner, append(slices.Clone(at), name), visit)
		}
	}
	if items, ok := schema["items"].(map[string]any); ok && len(at) > 0 {
		at = slices.Clone(at)
		at[len(at)-1] += "[]"
		eachTextArgument(items, at, visit)
	}
	if schema["enum"] == nil && len(at) > 0 && strings.Contains(fmt.Sprint(schema["type"]), "string") {
		visit(at, fmt.Sprint(schema["description"]))
	}
}

func argumentsWith(at []string, value any) map[string]any {
	for _, name := range slices.Backward(at) {
		for strings.HasSuffix(name, "[]") {
			name, value = strings.TrimSuffix(name, "[]"), []any{value}
		}
		value = map[string]any{name: value}
	}
	return value.(map[string]any)
}

// The parser also puts arguments into the fields of a ToolCall.
func TestClosedFolderCoversTheFieldsOfACall(t *testing.T) {
	b := newClosedFolderBench(t)
	// Not arguments: what the parser and the dispatcher note about the call.
	notes := []string{"TransportAction", "PreparationError", "DispatchStatus", "RawJSON", "NativeCallID", "NativeArgsError", "NativeArgsRaw", "FilePathParam", "Action"}
	fields := reflect.TypeOf(ToolCall{})
	for i := range fields.NumField() {
		field := fields.Field(i)
		if !field.IsExported() || slices.Contains(notes, field.Name) {
			continue
		}
		call := ToolCall{Action: "filesystem"}
		value := reflect.ValueOf(&call).Elem().Field(i)
		switch {
		case field.Type.Kind() == reflect.String:
			value.SetString("../virtual_desktop/project/.env")
		case field.Type == reflect.TypeOf([]string{}):
			value.Set(reflect.ValueOf([]string{"../virtual_desktop/project/.env"}))
		default:
			continue
		}
		if checkClosedFolder(b.ctx, call, b.dc) == nil {
			t.Errorf("ToolCall.%s does not count", field.Name)
		}
	}
}

func TestClosedFolderReadsArgumentsWithMoreInThem(t *testing.T) {
	b := newClosedFolderBench(t)
	for _, value := range []any{
		`["draft.txt","../virtual_desktop/project/note.txt"]`,
		`{"files":[{"path":"../virtual_desktop/project/note.txt"}]}`,
		"draft.txt, ../virtual_desktop/project/note.txt",
		"-f ../virtual_desktop/project/compose.yml up -d",
		"src=../virtual_desktop/project/note.txt dest=/tmp/x",
		"../virtual_desktop:/data:ro",
		"file=@../virtual_desktop/project/note.txt",
		"ATTACH DATABASE '../virtual_desktop/project/data.db' AS other",
		map[string]any{"../virtual_desktop/project/new.txt": "text"},
		[]any{map[string]any{"deep": []any{"../virtual_desktop"}}},
	} {
		if !b.refuses("docker", map[string]any{"value": value}) {
			t.Errorf("%v is not refused", value)
		}
	}
	for _, value := range []any{"SELECT 1 / 2 FROM a", "https://example.org/a/../b", "a/b:/c", "10.0.0.0/8, 192.168.1.0/24", "**/*.go", 12, true, nil} {
		if b.refuses("docker", map[string]any{"value": value}) {
			t.Errorf("%v is refused", value)
		}
	}
}

// Without its limits the check of such a call would take minutes.
func TestClosedFolderCheckOfLargeArguments(t *testing.T) {
	b := newClosedFolderBench(t)
	var words strings.Builder
	for i := range 20_000 {
		fmt.Fprintf(&words, "word%d/of/a/list and more, ", i%500)
	}
	picture := strings.Repeat("iVBORw0KGgoAAAANSUhEUgAAAAUA/AAAFCAYAAACNbyblAAAAHElEQVQI12P4", 50_000)
	started := time.Now()
	for _, value := range []string{words.String(), picture, picture + "==", `{"data":"` + picture + `"}`} {
		if b.refuses("docker", map[string]any{"value": value, "content": value}) {
			t.Error("a large argument is refused")
		}
	}
	if took := time.Since(started); took > 30*time.Second {
		t.Errorf("it took %v", took)
	}
	if !b.refuses("docker", map[string]any{"value": strings.Repeat("a/../", 20_000) + "../virtual_desktop/project/note.txt"}) ||
		!b.refuses("docker", map[string]any{"value": words.String() + "../virtual_desktop/project/note.txt"}) {
		t.Error("a path in a large argument is not found")
	}
}

// The tools themselves, through the dispatcher of the agent.
func TestClosedFolderStopsTheFileTools(t *testing.T) {
	b := newClosedFolderBench(t)
	search, err := services.NewWorkspaceSearchService(b.dc.Cfg, nil, b.dc.Logger)
	if err != nil {
		t.Fatal(err)
	}
	defer search.Close()
	if err := search.Rescan(context.Background()); err != nil {
		t.Fatal(err)
	}
	b.dc.WorkspaceSearch = search
	note := "../virtual_desktop/project/note.txt"
	run := func(ctx context.Context, tool string, params map[string]any) ToolDispatchResult {
		operation, _ := params["operation"].(string)
		file, _ := params["file_path"].(string)
		return DispatchToolCallResult(ctx, &ToolCall{Action: tool, Operation: operation, FilePath: file, Params: maps.Clone(params)}, b.dc, "fixture")
	}
	before := b.content()

	// These give the content away if nobody stops them: the test would notice.
	reads := []struct {
		tool   string
		params map[string]any
	}{
		{"filesystem", map[string]any{"operation": "read_file", "file_path": note}},
		{"file_reader_advanced", map[string]any{"operation": "head", "file_path": note, "line_count": 5}},
		{"smart_file_read", map[string]any{"operation": "sample", "file_path": note}},
		{"file_search", map[string]any{"operation": "grep", "file_path": note, "pattern": "closed"}},
		{"text_diff", map[string]any{"operation": "diff_files", "file1": "draft.txt", "file2": note}},
		{"json_editor", map[string]any{"operation": "get", "file_path": "../virtual_desktop/project/data.json", "json_path": "key"}},
		{"yaml_editor", map[string]any{"operation": "get", "file_path": "../virtual_desktop/project/data.yaml", "json_path": "key"}},
		{"toml_editor", map[string]any{"operation": "get", "file_path": "../virtual_desktop/project/data.toml", "toml_path": "key"}},
		{"xml_editor", map[string]any{"operation": "get", "file_path": "../virtual_desktop/project/data.xml", "xpath": "/key"}},
	}
	for _, read := range reads {
		if got := run(context.Background(), read.tool, read.params); !strings.Contains(got.Output, closedSecret) {
			t.Errorf("%s without a closed folder: %s", read.tool, got.Output)
		}
		got := run(b.ctx, read.tool, read.params)
		if strings.Contains(got.Output, closedSecret) || got.Status != ToolResultDenied || !strings.Contains(got.Output, "virtual_desktop_files") {
			t.Errorf("%s: %s %s", read.tool, got.Status, got.Output)
		}
	}
	for _, params := range []map[string]any{
		{"operation": "grep", "query": closedSecret},
		{"operation": "find", "query": "note.txt"},
		{"operation": "glob", "glob": "**/*.txt"},
		{"operation": "recent"},
	} {
		if got := run(context.Background(), "workspace_search", params); !strings.Contains(got.Output, "virtual_desktop/project") {
			t.Errorf("workspace_search %v without a closed folder: %s", params, got.Output)
		}
		if got := run(b.ctx, "workspace_search", params); strings.Contains(got.Output, "virtual_desktop") || got.IsError {
			t.Errorf("workspace_search %v: %s", params, got.Output)
		}
	}
	if got := run(b.ctx, "workspace_search", map[string]any{"operation": "grep", "query": "shared words"}); !strings.Contains(got.Output, "shared/readme.txt") {
		t.Errorf("workspace_search lost the other files: %s", got.Output)
	}

	for _, write := range []struct {
		tool   string
		params map[string]any
	}{
		{"filesystem", map[string]any{"operation": "write_file", "file_path": note, "content": "changed"}},
		{"filesystem", map[string]any{"operation": "write_file", "file_path": "../virtual_desktop/project/new.txt", "content": "new"}},
		{"filesystem", map[string]any{"operation": "copy", "file_path": note, "destination": "copy.txt"}},
		{"filesystem", map[string]any{"operation": "copy", "file_path": "draft.txt", "destination": note}},
		{"filesystem", map[string]any{"operation": "move", "file_path": "../virtual_desktop/project", "destination": "taken"}},
		{"filesystem", map[string]any{"operation": "delete", "file_path": "../virtual_desktop"}},
		{"filesystem", map[string]any{"operation": "copy_batch", "items": []any{map[string]any{"file_path": note, "destination": "copy.txt"}}}},
		{"filesystem", map[string]any{"operation": "delete_batch", "items": []any{map[string]any{"file_path": note}}}},
		{"file_editor", map[string]any{"operation": "str_replace", "file_path": note, "old": "second", "new": "changed"}},
		{"file_editor", map[string]any{"operation": "str_replace_glob", "file_path": "../virtual_desktop/project/*.txt", "old": "second", "new": "changed"}},
		{"json_editor", map[string]any{"operation": "set", "file_path": "../virtual_desktop/project/data.json", "json_path": "key", "set_value": "changed"}},
		{"archive", map[string]any{"operation": "create", "file_path": "copy.zip", "destination": "../virtual_desktop/project"}},
		{"archive", map[string]any{"operation": "extract", "file_path": "draft.zip", "destination": "../virtual_desktop/project"}},
		{"invoke_tool", map[string]any{"tool_name": "filesystem", "arguments": map[string]any{"operation": "read_file", "file_path": note}}},
		{"execute_skill", map[string]any{"skill": "pdf_extractor", "params": map[string]any{"filepath": "../virtual_desktop/project/plan.pdf"}}},
	} {
		if got := run(b.ctx, write.tool, write.params); got.Status != ToolResultDenied || !strings.Contains(got.Output, "virtual_desktop_files") {
			t.Errorf("%s %v: %s %s", write.tool, write.params, got.Status, got.Output)
		}
	}
	if after := b.content(); after != before {
		t.Errorf("the folder changed:\n%s", after)
	}
	for _, name := range []string{"copy.txt", "copy.zip", "taken"} {
		if _, err := os.Lstat(filepath.Join(b.dc.Cfg.Directories.WorkspaceDir, name)); err == nil {
			t.Errorf("%s left the folder", name)
		}
	}

	// What the person attached lies in the workdir.
	for _, tool := range []string{"filesystem", "file_reader_advanced", "smart_file_read"} {
		operation := map[string]string{"filesystem": "read_file", "file_reader_advanced": "head", "smart_file_read": "sample"}[tool]
		if got := run(b.ctx, tool, map[string]any{"operation": operation, "file_path": "attachments/note.txt", "line_count": 5}); !strings.Contains(got.Output, "attached words") {
			t.Errorf("%s with an attachment: %s", tool, got.Output)
		}
	}
	if got := run(b.ctx, "filesystem", map[string]any{"operation": "write_file", "file_path": "result.txt", "content": "../virtual_desktop/project has it"}); got.IsError {
		t.Errorf("a file in the workdir: %s", got.Output)
	}
}

type graphGuard struct{ desktop.ContentGuard }

func (graphGuard) CheckRead(file string, content []byte) error {
	if file == "keys.go" && strings.Contains(string(content), closedSecret) {
		return errors.New("guarded")
	}
	return nil
}

// The graph of the project shows lines of its files without the service of the desktop.
func TestCodeGraphAsksTheContentGuard(t *testing.T) {
	project := codegraph.Project{ID: "project", Root: t.TempDir()}
	source := "package keys\n\nfunc loadKey() string { return \"" + closedSecret + "\" }\n\nfunc loadName() string { return \"name\" }\n"
	if err := os.WriteFile(filepath.Join(project.Root, "keys.go"), []byte(source), 0o644); err != nil {
		t.Fatal(err)
	}
	graph := codegraph.New(t.Context(), nil, nil, nil)
	defer graph.Close()
	dc := &DispatchContext{Cfg: &config.Config{}, CodeGraph: graph, CodeProject: project}
	dc.Cfg.CodeGraph.Enabled = true
	call := ToolCall{Action: "code_graph", Params: map[string]any{"operation": "outline", "file": "keys.go"}}
	if got := dispatchCodeGraph(t.Context(), call, dc); !strings.Contains(got, closedSecret) {
		t.Fatalf("without a guard: %s", got)
	}
	got := dispatchCodeGraph(desktop.WithContentGuard(t.Context(), graphGuard{}), call, dc)
	if strings.Contains(got, closedSecret) || !strings.Contains(got, "loadKey") || !strings.Contains(got, "func loadName()") {
		t.Errorf("with a guard: %s", got)
	}
}

func TestClosedFolderAboveIsNotDeleted(t *testing.T) {
	b := newClosedFolderBench(t)
	inner := filepath.Join(b.desktop, "project", "inner")
	b.ctx = tools.WithClosedFolder(context.Background(), tools.ClosedFolder{Path: inner, Answer: func(named, file string) string { return "closed " + file }})
	if err := os.MkdirAll(inner, 0o755); err != nil {
		t.Fatal(err)
	}
	for operation, refused := range map[string]bool{"delete": true, "move": true, "delete_batch": true, "list_dir": false, "stat": false} {
		if got := b.refuses("filesystem", map[string]any{"operation": operation, "file_path": "../virtual_desktop"}); got != refused {
			t.Errorf("%s of a folder above: refused %v", operation, got)
		}
	}
	if !b.refuses("golangci_lint", map[string]any{"path": "../..."}) || b.refuses("golangci_lint", map[string]any{"path": "./..."}) {
		t.Error("golangci_lint above the folder")
	}
}

func TestClosedFolderBehindLinksAndShortNames(t *testing.T) {
	b := newClosedFolderBench(t)
	link := filepath.Join(b.dc.Cfg.Directories.WorkspaceDir, "shortcut")
	if err := os.Symlink(b.desktop, link); err != nil {
		if runtime.GOOS != "windows" {
			t.Skip(err)
		}
		if out, err := exec.Command("cmd", "/c", "mklink", "/J", link, b.desktop).CombinedOutput(); err != nil {
			t.Skipf("%v %s", err, out)
		}
	}
	for _, file := range []string{"shortcut/project/note.txt", "shortcut/project/new.txt", "shortcut/../virtual_desktop/project/note.txt"} {
		got := DispatchToolCallResult(b.ctx, &ToolCall{Action: "filesystem", Operation: "read_file", FilePath: file, Params: map[string]any{"operation": "read_file", "file_path": file}}, b.dc, "fixture")
		if got.Status != ToolResultDenied || strings.Contains(got.Output, closedSecret) {
			t.Errorf("%s: %s", file, got.Output)
		}
	}
}

func TestClosedFolderInAComposeFile(t *testing.T) {
	b := newClosedFolderBench(t)
	closed := tools.ClosedFolderFrom(b.ctx)
	file := filepath.Join(b.dc.Cfg.Directories.WorkspaceDir, "stack", "compose.yml")
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		t.Fatal(err)
	}
	for text, want := range map[string]bool{
		"services:\n  web:\n    env_file: ../../virtual_desktop/project/.env\n":         true,
		"include:\n  - path: \"../../virtual_desktop/project/compose.yml\"\n":           true,
		"services:\n  web:\n    volumes:\n      - ../../virtual_desktop:/data:ro\n":     true,
		"services:\n  web:\n    image: nginx:1.29\n    volumes:\n      - ./html:/www\n": false,
	} {
		if err := os.WriteFile(file, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, _, found := closedPathInComposeFile(closed, file); found != want {
			t.Errorf("found %v in %q", found, text)
		}
	}
}
