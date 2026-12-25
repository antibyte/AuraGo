package server

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/desktop"
	"aurago/internal/tools"

	openai "github.com/sashabaranov/go-openai"
)

const studioSecretKeyLine = "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gt"

func studioSecretKey() string { // joined at run time so that secret scanners do not report it
	return "-----BEGIN OPENSSH " + "PRIVATE KEY-----\n" + studioSecretKeyLine + "\n-----END OPENSSH " + "PRIVATE KEY-----\n"
}

// The same rules in a real folder, with a real shell behind the search.
func TestCodeStudioAgentWorkspaceKeepsCredentials(t *testing.T) {
	b := newCodeStudioKeepBench(t, true)
	b.fixture.files = studioDiskHandlers
	b.handlers.remote.pool.release("dev1") // the next connection gets these files
	put := func(name, content string) {
		t.Helper()
		file := filepath.Join(b.root, name)
		if err := os.MkdirAll(filepath.Dir(file), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	secret := map[string]string{
		".env": "DB_HOST=needle\nDB_PASSWORD=hunter2\n", "infra/prod.tfvars": `db = "needle hunter2"`, ".ssh/config": "needle hunter2",
		".docker/config.json": `{"auth": "needle hunter2"}`, "shop/auth.json": `{"http-basic": {"needle": {"password": "hunter2"}}}`,
		"notes.txt": "needle hunter2\n" + studioSecretKey(), `odd "key's.txt`: "needle hunter2\n" + studioSecretKey(), ".git/config": "needle hunter2",
	}
	open := map[string]string{
		"main.go": "// needle", "scan.go": "// needle -----BEGIN " + "PRIVATE KEY-----", ".docker/php/Dockerfile": "# needle",
		"locales/en/auth.json": `{"title": "needle"}`, "it's $(odd).txt": "needle", "infra/prod.tfvars.example": "# needle",
	}
	for _, files := range []map[string]string{secret, open} {
		for name, content := range files {
			put(name, content)
		}
	}
	put("id_rsa", "no match in here")
	outside := t.TempDir()
	if err := os.WriteFile(filepath.Join(outside, "a.txt"), []byte("needle hunter2"), 0o600); err != nil {
		t.Fatal(err)
	}
	for link, target := range map[string]string{"harmless.txt": ".env", "conf": ".ssh", "containers": ".docker", "away": outside} {
		if err := os.Symlink(target, filepath.Join(b.root, link)); err != nil {
			t.Fatal(err)
		}
	}
	ctx := t.Context()
	ws, err := studioBenchWorkspaces{codeStudioAgentWorkspaces{s: b.server}, b.handlers}.Workspace(ctx, b.one)
	if err != nil {
		t.Fatal(err)
	}

	for name := range secret {
		content, err := ws.Read(ctx, "/workspace/"+name, 1<<20)
		if err == nil || content != nil || !strings.Contains(err.Error(), "stays on the computer") || strings.Contains(err.Error(), "hunter2") {
			t.Errorf("read %s = %q, %v", name, content, err)
		}
	}
	for _, link := range []string{"harmless.txt", "conf/config", "containers/config.json"} {
		if content, err := ws.Read(ctx, "/workspace/"+link, 1<<20); err == nil || strings.Contains(err.Error(), "hunter2") {
			t.Errorf("read %s = %q, %v", link, content, err)
		}
	}
	for name, want := range open {
		if content, err := ws.Read(ctx, "/workspace/"+name, 1<<20); err != nil || string(content) != want {
			t.Errorf("read %s = %q, %v", name, content, err)
		}
	}
	if _, err := ws.Read(ctx, "/workspace/.env", 1<<20); err == nil || !strings.Contains(err.Error(), "DB_HOST, DB_PASSWORD") {
		t.Errorf("the variables are missing: %v", err)
	}

	search := func(opts tools.CodeStudioWorkspaceSearch) (matches, withheld []string, more bool) {
		t.Helper()
		if opts.Path == "" {
			opts.Path = "/workspace"
		}
		found, err := ws.Search(ctx, opts)
		if err != nil {
			t.Fatalf("%+v: %v", opts, err)
		}
		for _, m := range found.Matches {
			if strings.Contains(m.Preview, "hunter2") {
				t.Errorf("%+v shows %q of %s", opts, m.Preview, m.Path)
			}
			matches = append(matches, strings.TrimPrefix(m.Path, "/workspace/"))
		}
		for _, name := range found.Withheld {
			withheld = append(withheld, strings.TrimPrefix(name, "/workspace/"))
		}
		slices.Sort(matches)
		return matches, withheld, found.WithheldMore
	}
	named := []string{".env", ".ssh", "id_rsa", ".docker/config.json", "infra/prod.tfvars"}
	for name, test := range map[string]struct {
		opts              tools.CodeStudioWorkspaceSearch
		matches, withheld []string
	}{
		"everything": {tools.CodeStudioWorkspaceSearch{Query: "needle"},
			[]string{".docker/php/Dockerfile", "infra/prod.tfvars.example", "it's $(odd).txt", "locales/en/auth.json", "main.go", "scan.go"},
			[]string{".env", ".ssh", "id_rsa", "notes.txt", `odd "key's.txt`, ".docker/config.json", "infra/prod.tfvars", "shop/auth.json"}},
		// The answer must not tell whether a guess about a value was right.
		"right guess": {tools.CodeStudioWorkspaceSearch{Query: "^DB_PASSWORD=h", Regex: true}, nil, named},
		"wrong guess": {tools.CodeStudioWorkspaceSearch{Query: "^DB_PASSWORD=x", Regex: true}, nil, named},
		"line of a key": {tools.CodeStudioWorkspaceSearch{Query: studioSecretKeyLine[:9]}, nil,
			[]string{".env", ".ssh", "id_rsa", "notes.txt", `odd "key's.txt`, ".docker/config.json", "infra/prod.tfvars"}},
		"only Go files":      {tools.CodeStudioWorkspaceSearch{Query: "needle", Include: "*.go"}, []string{"main.go", "scan.go"}, nil},
		"without a folder":   {tools.CodeStudioWorkspaceSearch{Query: "nothing has this", Exclude: "infra"}, nil, []string{".env", ".ssh", "id_rsa", ".docker/config.json"}},
		"one folder":         {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/infra"}, []string{"infra/prod.tfvars.example"}, []string{"infra/prod.tfvars"}},
		"one file":           {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/main.go"}, []string{"main.go"}, nil},
		"the secret itself":  {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/.env"}, nil, []string{".env"}},
		"inside Git":         {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/.git"}, nil, []string{".git"}},
		"its link":           {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/harmless.txt"}, nil, []string{"harmless.txt"}},
		"link to the folder": {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/conf"}, nil, []string{"conf"}},
		"link to a mixed one": {tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/containers"},
			[]string{"containers/php/Dockerfile"}, []string{"containers/config.json"}},
	} {
		if matches, withheld, more := search(test.opts); !slices.Equal(matches, test.matches) || !slices.Equal(withheld, test.withheld) || more {
			t.Errorf("%s:\nmatches  %q\nwant     %q\nwithheld %q\nwant     %q, more %v", name, matches, test.matches, withheld, test.withheld, more)
		}
	}
	if found, err := ws.Search(ctx, tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/away"}); err == nil {
		t.Errorf("a search outside the workspace = %+v", found)
	}

	for name, says := range map[string]string{".env": "already exists", "notes.txt": "already exists", "conf/config": "already exists", "harmless.txt": "already exists", ".git/config": "in the terminal"} {
		before, _ := os.ReadFile(filepath.Join(b.root, name))
		if err := ws.Write(ctx, "/workspace/"+name, []byte("replaced")); err == nil || !strings.Contains(err.Error(), says) {
			t.Errorf("write %s = %v", name, err)
		}
		if after, _ := os.ReadFile(filepath.Join(b.root, name)); string(after) != string(before) {
			t.Errorf("%s is now %q", name, after)
		}
	}
	put("empty.env", "")
	for _, name := range []string{"new/.env", "new/key.pem", "empty.env", "main.go", "scan.go"} {
		if err := ws.Write(ctx, "/workspace/"+name, []byte("written")); err != nil {
			t.Errorf("write %s = %v", name, err)
		}
	}

	// Without find the names are filtered all the same; only their number is unknown.
	// Without the look into the files there is no answer.
	real, missing := b.fixture.exec, "exec find"
	b.fixture.exec = func(line string, stdin []byte) (string, uint32) {
		if strings.Contains(line, missing) {
			return "", 127
		}
		return real(line, stdin)
	}
	if matches, withheld, more := search(tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace/infra"}); !more || len(withheld) != 0 || !slices.Equal(matches, []string{"infra/prod.tfvars.example"}) {
		t.Errorf("without find: %q, %q, %v", matches, withheld, more)
	}
	missing = "exec grep -l"
	if found, err := ws.Search(ctx, tools.CodeStudioWorkspaceSearch{Query: "needle", Path: "/workspace"}); err == nil {
		t.Errorf("unchecked matches = %+v", found)
	}
}

// Whole turns, in both modes and both kinds of workspace. What a window outside of Code
// Studio can do on the desktop stays as it was.
func TestCodeStudioTurnDoesNotGetCredentials(t *testing.T) {
	b := newStudioTurnBench(t)
	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	const env, login = "DB_HOST=db\nDB_PASSWORD=hunter2\n", `{"password": "hunter2"}`
	local := func(name string) string {
		data, err := os.ReadFile(filepath.Join(svc.Config().WorkspaceDir, filepath.FromSlash(name)))
		if err != nil {
			return "missing"
		}
		return string(data)
	}
	reset := func() {
		t.Helper()
		for name, content := range map[string]string{"Documents/.env": env, "Documents/credentials.json": login, "Documents/key.txt": "hunter2\n" + studioSecretKey(), "Documents/plain.txt": "plain"} {
			if err := svc.WriteFile(t.Context(), name, content, desktop.SourceUser); err != nil {
				t.Fatal(err)
			}
		}
		b.putOnDisk("/home/dev/one/.env", env)
	}
	run := 0
	call := func(source, mode, tool string, args map[string]any) string {
		t.Helper()
		reset()
		result, calls := "", 0
		b.model.answer = func(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			if calls++; calls == 1 {
				return studioToolCall(tool, args), nil
			}
			for _, m := range req.Messages {
				if m.Role == openai.ChatMessageRoleTool {
					result = m.Content
				}
			}
			return openai.ChatCompletionMessage{Content: "finished"}, nil
		}
		run++
		chat := studioChat(b.one, "conversation"+string(rune('a'+run/26))+string(rune('a'+run%26)))
		chat["source"] = source
		if mode != "" {
			chat["mode"] = mode
		}
		if source != "code-studio" {
			delete(chat, "conversation_id")
			delete(chat, "workspace_id")
		}
		b.turn(t.Context(), "Please look at this.", chat)
		return result
	}
	args := func(operation, path string, more ...string) map[string]any {
		result := map[string]any{"operation": operation, "path": path, "query": "hunter2", "line_start": 1}
		for i := 0; i < len(more); i += 2 {
			result[more[i]] = more[i+1]
		}
		return result
	}
	remote := func(operation string, more ...string) map[string]any {
		return args(operation, ".env", append(more, "workspace_id", b.one)...)
	}
	for _, mode := range []string{codeStudioModeAsk, codeStudioModeAgent} {
		for name, test := range map[string]struct {
			tool string
			args map[string]any
			says string
		}{
			"local file":       {"virtual_desktop_files", args("read_file", "Documents/credentials.json"), "stays on the computer"},
			"local variables":  {"virtual_desktop_files", args("read_file", "Documents/.env"), "DB_HOST, DB_PASSWORD"},
			"local key":        {"virtual_desktop_files", args("read_file", "Documents/key.txt"), "stays on the computer"},
			"local excerpt":    {"virtual_desktop_files", args("read_file_excerpt", "Documents/credentials.json"), "stays on the computer"},
			"local search":     {"virtual_desktop_files", args("search_file", "Documents/credentials.json"), "stays on the computer"},
			"old tool name":    {"virtual_desktop", args("read_file", "Documents/credentials.json"), ""},
			"remote variables": {"code_studio_workspace", remote("read_file"), "DB_HOST, DB_PASSWORD"},
			"remote excerpt":   {"code_studio_workspace", remote("read_file_excerpt"), "stays on the computer"},
		} {
			result := call("code-studio", mode, test.tool, test.args)
			if result == "" || strings.Contains(result, "hunter2") || !strings.Contains(result, test.says) {
				t.Errorf("%s, %s: %q", mode, name, result)
			}
		}
		if result := call("code-studio", mode, "virtual_desktop_files", args("read_file", "Documents/plain.txt")); !strings.Contains(result, "plain") {
			t.Errorf("%s: an ordinary file = %q", mode, result)
		}
	}
	for name, test := range map[string]struct {
		tool string
		args map[string]any
	}{
		"local write":  {"virtual_desktop_files", args("write_file", "Documents/credentials.json", "content", "{}")},
		"local patch":  {"virtual_desktop_files", args("patch_file", "Documents/credentials.json", "append_text", "x")},
		"remote write": {"code_studio_workspace", remote("write_file", "content", "A=1")},
		"remote patch": {"code_studio_workspace", remote("patch_file", "find", "DB_HOST=db", "replace", "DB_HOST=x")},
	} {
		result := call("code-studio", codeStudioModeAgent, test.tool, test.args)
		if !strings.Contains(result, "credentials") || strings.Contains(result, "hunter2") {
			t.Errorf("%s = %q", name, result)
		}
		if got := local("Documents/credentials.json") + b.onDisk("/home/dev/one/.env"); got != login+env {
			t.Errorf("%s changed the file: %q", name, got)
		}
	}
	if result := call("code-studio", codeStudioModeAgent, "virtual_desktop_files", args("write_file", "Documents/new/.env", "content", "A=1")); local("Documents/new/.env") != "A=1" {
		t.Errorf("a new file = %q", result)
	}
	if result := call("agent-chat", "", "virtual_desktop_files", args("read_file", "Documents/credentials.json")); !strings.Contains(result, "hunter2") {
		t.Errorf("outside of Code Studio: %q", result)
	}
	if result := call("agent-chat", "", "virtual_desktop_files", args("write_file", "Documents/credentials.json", "content", "{}")); local("Documents/credentials.json") != "{}" {
		t.Errorf("outside of Code Studio: %q", result)
	}
}

// Co-agents and other workers of a turn get its values through the agent.
func TestCodeStudioTurnContextsKeepCredentials(t *testing.T) {
	b := newStudioTurnBench(t)
	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if err := svc.WriteFile(t.Context(), "credentials.json", `{"password": "hunter2"}`, desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{codeStudioModeAsk, codeStudioModeAgent} {
		ctx, turn, err := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "code-studio", Mode: mode}, "Why?")
		if err != nil {
			t.Fatal(err)
		}
		attach := attachCodeStudioAsk
		if turn != nil {
			attach = turn.attach
		}
		for name, ctx := range map[string]context.Context{"turn": ctx, "worker": attach(t.Context())} {
			if data, _, err := svc.ReadFileBytes(ctx, "credentials.json"); err == nil || data != nil {
				t.Errorf("%s, %s: %q, %v", mode, name, data, err)
			}
			if desktop.IsReadOnly(ctx) != (mode == codeStudioModeAsk) {
				t.Errorf("%s, %s: read-only = %v", mode, name, desktop.IsReadOnly(ctx))
			}
		}
	}
	// The tool answers with the same sentence, as an error that names no value.
	ctx, _, _ := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "code-studio", Mode: codeStudioModeAsk}, "Why?")
	var answer struct{ Status, Message string }
	exec := tools.ExecuteVirtualDesktop(ctx, b.server.Cfg, map[string]any{"operation": "read_file", "path": "credentials.json"})
	if err := json.Unmarshal([]byte(exec.Output), &answer); err != nil || answer.Status != "error" || !strings.Contains(answer.Message, "ask the user to paste") {
		t.Errorf("answer = %s, %v", exec.Output, err)
	}
}

// The local history has no copy of these files, so a deletion could lose them for good.
func TestCodeStudioTurnDoesNotDeleteCredentials(t *testing.T) {
	b := newStudioUndoBench(t)
	t.Cleanup(tools.CloseToolDesktopService) // Windows does not remove open databases
	b.server.Cfg.VirtualDesktop.AllowAgentControl, b.server.Cfg.Tools.VirtualDesktop.Enabled = true, true
	svc := b.service()
	for name, content := range map[string]string{
		"p/.env": "TOKEN=hunter2", "p/plain.txt": "plain", "p/.env.example": "TOKEN=", "p/empty/.env": "\n",
		"deep/a/b/key.txt": "x\n" + studioSecretKey(), "deep/a/c.txt": "c", "login/.ssh/config": "Host x", "login/.ssh/known_hosts": "x",
		"repo/.git/HEAD": "ref: refs/heads/main", "repo/.git/objects/aa/bb": "x", "repo/main.go": "package main",
		"web/node_modules/tls/test.pem": studioSecretKey(), "web/node_modules/tls/index.js": "x", "web/dist/.env": "TOKEN=hunter2",
		"many/1.pem": "x", "many/2.pem": "x", "many/3.pem": "x", "many/4.pem": "x", "many/5.pem": "x", "many/6.pem": "x", "plain/a.txt": "a",
		"docker/.docker/Dockerfile": "FROM scratch", "Apps/mine/.env": "TOKEN=hunter2", "Apps/mine/index.html": "<p>x</p>",
	} {
		b.put(name, content, 0o644)
	}
	ctx, turn := b.begin()
	remove := func(args map[string]any) string {
		t.Helper()
		args["operation"] = "delete"
		var answer struct{ Status, Message string }
		output := tools.ExecuteVirtualDesktop(ctx, b.server.Cfg, args).Output
		if err := json.Unmarshal([]byte(output), &answer); err != nil || strings.Contains(output, "hunter2") {
			t.Errorf("%v: %s, %v", args, output, err)
		}
		if answer.Status == "ok" {
			return "deleted"
		}
		return answer.Message
	}
	there := func(name string) bool {
		_, err := os.Lstat(filepath.Join(svc.Config().WorkspaceDir, filepath.FromSlash(name)))
		return err == nil
	}
	for name, says := range map[string]string{
		"p/.env":                        "p/.env can hold credentials, and the history",
		"p":                             "p has files that can hold credentials, and the history does not keep a copy of them: p/.env. So",
		"deep":                          ": deep/a/b/key.txt. So",
		"deep/a/b/key.txt":              "deep/a/b/key.txt can hold credentials",
		"login":                         ": login/.ssh. So",
		"login/.ssh":                    "login/.ssh can hold credentials",
		"login/.ssh/config":             "login/.ssh/config can hold credentials",
		"repo":                          ": repo/.git (.git also has the commits of the project). So",
		"repo/.git/objects":             "repo/.git/objects can hold credentials",
		"web/node_modules/tls/test.pem": "test.pem can hold credentials",
		"web":                           ": web/dist/.env. So",
		"many":                          ": many/1.pem, many/2.pem, many/3.pem, many/4.pem, many/5.pem and more. So",
	} {
		if got := remove(map[string]any{"path": name}); !strings.Contains(got, says) || !strings.Contains(strings.ToLower(got), "ask the user to delete") || !there(name) {
			t.Errorf("delete %s: %s, still there: %v", name, got, there(name))
		}
	}
	if got := remove(map[string]any{"app_id": "mine"}); !strings.Contains(got, "Apps/mine has files that can hold credentials") || !there("Apps/mine/index.html") {
		t.Errorf("delete the app: %s", got)
	}
	for _, name := range []string{"p/plain.txt", "p/.env.example", "p/empty", "web/node_modules", "plain", "docker"} {
		if got := remove(map[string]any{"path": name}); got != "deleted" || there(name) {
			t.Errorf("delete %s: %s", name, got)
		}
	}

	// What a command can install again may go. The checkpoint tells the user about it.
	c := b.end(turn)
	if i := slices.IndexFunc(c.Files, func(f codeStudioCheckpointEntry) bool { return f.Path == "/workspace/web/node_modules/tls/test.pem" }); i < 0 || !c.Files[i].Sensitive || !c.Files[i].Restorable {
		t.Errorf("checkpoint = %+v", c.Files)
	}
	b.restore(http.StatusOK, c.ID, false)
	if b.read("web/node_modules/tls/test.pem") != studioSecretKey() || b.read("p/plain.txt") != "plain" {
		t.Error("the undo did not bring everything back")
	}
	// The user is not held up.
	if err := svc.DeletePath(t.Context(), "p", desktop.SourceUser); err != nil || there("p") {
		t.Errorf("the user cannot delete it: %v", err)
	}
}
