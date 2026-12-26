package agent

import (
	"encoding/json"
	"io"
	"log/slog"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/memory"
	"aurago/internal/security"
)

func TestAgentActionTarget(t *testing.T) {
	type args = map[string]interface{}
	for name, test := range map[string]struct {
		call ToolCall
		want string // kind and text
	}{
		"desktop file":       {ToolCall{Action: "virtual_desktop_files", Operation: "read_file", Params: args{"path": "Documents/a b.txt"}}, "path /workspace/Documents/a b.txt"},
		"file from the call": {ToolCall{Action: "virtual_desktop_files", Operation: "write_file", FilePath: "a.txt", Content: "hunter2"}, "path /workspace/a.txt"},
		"with the root":      {ToolCall{Action: "virtual_desktop_files", Params: args{"operation": "patch_file", "file_path": "/workspace/src//a.go"}}, "path /workspace/src/a.go"},
		"whole workspace":    {ToolCall{Action: "virtual_desktop_files", Operation: "list_files"}, "path /workspace"},
		"backslashes":        {ToolCall{Action: "virtual_desktop_files", Operation: "read_file", Params: args{"path": `src\a.go`}}, "path /workspace/src/a.go"},
		"another place":      {ToolCall{Action: "virtual_desktop_files", Operation: "read_file", Params: args{"path": "/etc/passwd"}}, "path /etc/passwd"},
		"way out":            {ToolCall{Action: "virtual_desktop_files", Operation: "read_file", Params: args{"path": "../a.go"}}, "path ../a.go"},
		"drive":              {ToolCall{Action: "virtual_desktop_files", Operation: "read_file", Params: args{"path": `C:\a.go`}}, "path C:/a.go"},
		"search in a file":   {ToolCall{Action: "virtual_desktop_files", Operation: "search_file", Params: args{"path": "a.go", "query": "func  main"}}, "query func main"},
		"open a file":        {ToolCall{Action: "virtual_desktop_apps", Operation: "open_in_app", Params: args{"app_id": "code-studio", "path": "a.go"}}, "path /workspace/a.go"},
		"open an app":        {ToolCall{Action: "virtual_desktop_apps", Operation: "open_app", Params: args{"app_id": "writer"}}, ""},
		"status":             {ToolCall{Action: "virtual_desktop_files", Operation: "status"}, ""},
		"remote file":        {ToolCall{Action: "code_studio_workspace", Operation: "write_file", Params: args{"workspace_id": "ws_1", "path": "src/a.go", "content": "hunter2"}}, "path /workspace/src/a.go"},
		"remote search":      {ToolCall{Action: "code_studio_workspace", Operation: "search", Params: args{"path": "src", "query": "TODO"}}, "query TODO"},
		"remote command":     {ToolCall{Action: "code_studio_workspace", Operation: "run_command", Params: args{"command": "go test ./...", "cwd": "src"}}, "command go test ./..."},
		"index search":       {ToolCall{Action: "workspace_search", Operation: "grep", Params: args{"query": "TODO"}}, "query TODO"},
		"index glob":         {ToolCall{Action: "workspace_search", Operation: "glob", Params: args{"glob": "**/*.go"}}, "query **/*.go"},
		"index status":       {ToolCall{Action: "workspace_search", Operation: "status"}, ""},
		"file search":        {ToolCall{Action: "file_search", Operation: "grep", Params: args{"pattern": "TODO", "file_path": "a.go"}}, "query TODO"},
		"shell":              {ToolCall{Action: "execute_shell", Command: "ls -la"}, "command ls -la"},
		"nested shell":       {ToolCall{Action: "invoke_tool", Params: args{"tool_name": "execute_shell", "arguments": args{"command": "ls -la"}}}, "command ls -la"},
		"sudo":               {ToolCall{Action: "execute_sudo", Params: args{"command": "apt update"}}, "command apt update"},
		"another host":       {ToolCall{Action: "remote_execution", Params: args{"server_id": "nas", "command": "uptime"}}, "command uptime"},
		"python":             {ToolCall{Action: "execute_python", Code: "print('hunter2')", Params: args{"code": "print('hunter2')"}}, ""},
		"another tool":       {ToolCall{Action: "send_email", Params: args{"path": "a", "query": "b", "command": "c"}}, ""},
		"file by heredoc":    {ToolCall{Action: "execute_shell", Command: "cat > a.txt <<'EOF'\nhunter2\nEOF"}, "command cat > a.txt <<'EOF' …"},
		"old line breaks":    {ToolCall{Action: "execute_shell", Command: "ls\rhunter2"}, "command ls …"},
		"token in a command": {ToolCall{Action: "execute_shell", Command: `curl -H "Authorization: Bearer hunter2" https://x.org`}, `command curl -H "Authorization: [redacted]" https://x.org`},
		"password option":    {ToolCall{Action: "code_studio_workspace", Operation: "run_command", Params: args{"command": "deploy --password hunter2"}}, "command deploy --password [redacted]"},
		"key in a search":    {ToolCall{Action: "workspace_search", Operation: "grep", Params: args{"query": "sk-" + strings.Repeat("ab12", 8)}}, "query [redacted]"},
		"turned direction":   {ToolCall{Action: "execute_shell", Command: "rm a" + string(rune(0x202e)) + "b\tc" + string(rune(0x1b)) + "[0m"}, "command rm a b c [0m"},
		"nothing visible":    {ToolCall{Action: "execute_shell", Command: " \n\t"}, ""},
	} {
		got := ""
		if target := agentActionTarget(toolCallForExecutionTracking(test.call)); target != nil {
			got = target.Kind + " " + target.Text
		}
		if got != test.want {
			t.Errorf("%s: %q, want %q", name, got, test.want)
		}
	}
}

// A secret that the cut would split is gone before.
func TestAgentActionTargetIsShort(t *testing.T) {
	release := security.RegisterScopedSensitiveExact("registered secret value")
	defer release()
	for _, tail := range []string{" --token hunter2hunter2hunter2", " registered secret value", " " + strings.Repeat("ü", 300)} {
		for pad := 170; pad < 200; pad++ {
			target := agentActionTarget(ToolCall{Action: "execute_shell", Command: strings.Repeat("a", pad) + tail})
			if n := utf8.RuneCountInString(target.Text); n > 200 || strings.Contains(target.Text, "hunter") || strings.Contains(target.Text, "regis") {
				t.Fatalf("%d characters: %q", n, target.Text)
			}
		}
	}
}

// The target is in every event of the step and nowhere in the audit log.
func TestAgentActionEventsNameTheTarget(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stm, err := memory.NewSQLiteMemory(":memory:", logger)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = stm.Close() })
	broker := &actionLedgerCaptureBroker{}
	ledger := newAgentActionLedger(stm, logger, broker, "sess-1", "web_chat")
	action, err := ledger.ProposeTool("turn-1", ToolCall{Action: "execute_shell", Command: "make marker-target TOKEN=hunter2"})
	if err == nil {
		if action, err = ledger.Accept(action, ""); err == nil {
			if action, err = ledger.Start(action); err == nil {
				_, err = ledger.CompleteTool(action, toolExecutionResult{Content: "done", Outcome: ExecutionOutcomeSuccess}, 5)
			}
		}
	}
	if err != nil || len(broker.jsonMessages) != 4 {
		t.Fatalf("%d events (%v)", len(broker.jsonMessages), err)
	}
	for _, raw := range broker.jsonMessages {
		var event struct {
			Payload map[string]any `json:"payload"`
		}
		if err := json.Unmarshal([]byte(raw), &event); err != nil {
			t.Fatal(err)
		}
		target, _ := event.Payload["target"].(map[string]any)
		if len(target) != 2 || target["kind"] != "command" || target["text"] != "make marker-target TOKEN=[redacted]" || strings.Contains(raw, "hunter2") {
			t.Errorf("event: %s", raw)
		}
	}
	page, err := stm.SearchAuditEvents(memory.AuditFilter{Type: agentActionAuditEventType, Limit: 10})
	if err != nil || len(page.Entries) != 1 {
		t.Fatalf("%d entries (%v)", len(page.Entries), err)
	}
	if text, _ := json.Marshal(page.Entries[0]); strings.Contains(string(text), "marker-target") {
		t.Errorf("the audit log has the command: %s", text)
	}
	// A step without a target has no field for it.
	if _, err := ledger.ProposeTool("turn-1", ToolCall{Action: "execute_python", Code: "1"}); err != nil || strings.Contains(broker.jsonMessages[4], `"target"`) {
		t.Errorf("%s (%v)", broker.jsonMessages[4], err)
	}
}
