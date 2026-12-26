package server

import (
	"context"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/desktop"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

// inAgentWorkspace puts the desktop and the workdir where an installation has them.
func (b *studioTurnBench) inAgentWorkspace() (workdir, files string) {
	b.t.Helper()
	root := filepath.Join(b.t.TempDir(), "agent_workspace")
	workdir, files = filepath.Join(root, "workdir"), filepath.Join(root, "virtual_desktop")
	if err := os.MkdirAll(workdir, 0o755); err != nil {
		b.t.Fatal(err)
	}
	b.server.Cfg.Directories.WorkspaceDir, b.server.Cfg.VirtualDesktop.WorkspaceDir = workdir, files
	svc, _, err := b.server.getDesktopService(b.t.Context()) // another one, for the changed folder
	if err != nil {
		b.t.Fatal(err)
	}
	for name, content := range map[string]string{"project/.env": "PASSWORD=hunter2", "project/note.txt": "hunter2 in a note"} {
		if err := svc.WriteFile(b.t.Context(), name, content, desktop.SourceUser); err != nil {
			b.t.Fatal(err)
		}
	}
	return workdir, files
}

// callTool runs a turn in which the model calls one tool, and returns what it gets back.
func (b *studioTurnBench) callTool(chat map[string]any, tool string, args map[string]any) string {
	b.t.Helper()
	calls, result := 0, ""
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
	b.turn(b.t.Context(), "Please look at this.", chat)
	return result
}

func TestCodeStudioTurnClosesTheDesktopForOtherTools(t *testing.T) {
	b := newStudioTurnBench(t)
	workdir, files := b.inAgentWorkspace()
	if err := os.WriteFile(filepath.Join(workdir, "attached.txt"), []byte("attached words"), 0o644); err != nil {
		t.Fatal(err)
	}
	read := func(file string) map[string]any { return map[string]any{"operation": "read_file", "file_path": file} }
	for _, file := range []string{"../virtual_desktop/project/.env", filepath.Join(files, "project", "note.txt")} {
		result := b.callTool(studioChat(codeStudioLocalWorkspaceID, "conversationaa"), "filesystem", read(file))
		if strings.Contains(result, "hunter2") || !strings.Contains(result, "virtual_desktop_files with the path project/") {
			t.Errorf("local workspace, %s: %q", file, result)
		}
	}
	if result := b.callTool(studioChat(b.one, "conversationab"), "filesystem", read("../virtual_desktop/project/note.txt")); strings.Contains(result, "hunter2") || !strings.Contains(result, "code_studio_workspace") {
		t.Errorf("SSH workspace: %q", result)
	}
	write := map[string]any{"operation": "write_file", "file_path": "../virtual_desktop/project/note.txt", "content": "changed"}
	if result := b.callTool(studioChat(codeStudioLocalWorkspaceID, "conversationac"), "filesystem", write); !strings.Contains(result, "virtual_desktop_files") {
		t.Errorf("write: %q", result)
	}
	if content, _ := os.ReadFile(filepath.Join(files, "project", "note.txt")); string(content) != "hunter2 in a note" {
		t.Errorf("the file has %q", content)
	}
	if result := b.callTool(studioChat(codeStudioLocalWorkspaceID, "conversationad"), "filesystem", read("attached.txt")); !strings.Contains(result, "attached words") {
		t.Errorf("a file in the workdir: %q", result)
	}
	if result := b.callTool(studioChat(codeStudioLocalWorkspaceID, "conversationae"), "virtual_desktop_files", map[string]any{"operation": "read_file", "path": "project/note.txt"}); !strings.Contains(result, "in a note") {
		t.Errorf("the tool of the desktop: %q", result)
	}
	if result := b.callTool(map[string]any{"source": "agent-chat"}, "filesystem", read("../virtual_desktop/project/note.txt")); !strings.Contains(result, "in a note") {
		t.Errorf("outside of Code Studio: %q", result)
	}
}

// Also for Ask and for the co-agents, which get the values of the turn through the agent.
func TestCodeStudioTurnContextsCloseTheDesktop(t *testing.T) {
	b := newStudioTurnBench(t)
	_, files := b.inAgentWorkspace()
	for _, mode := range []string{codeStudioModeAsk, codeStudioModeAgent} {
		for ws, tool := range map[string]string{codeStudioLocalWorkspaceID: "virtual_desktop_files with the path project/x", b.one: "code_studio_workspace"} {
			ctx, _, err := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "code-studio", WorkspaceID: ws, Mode: mode}, "Why?")
			if err != nil {
				t.Fatal(err)
			}
			for name, ctx := range map[string]context.Context{"turn": ctx, "co-agent": agent.DelegatedValues(ctx)(t.Context())} {
				closed := tools.ClosedFolderFrom(ctx)
				if !closed.Holds(filepath.Join(files, "project")) {
					t.Errorf("%s, %s, %s: the desktop is open", mode, ws, name)
				} else if answer := closed.Answer("../virtual_desktop/project/x", "project/x"); !strings.Contains(answer, tool) {
					t.Errorf("%s, %s, %s: %q", mode, ws, name, answer)
				}
			}
		}
	}
	ctx, _, err := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "agent-chat"}, "Why?")
	if err != nil || tools.ClosedFolderFrom(ctx) != nil {
		t.Errorf("an ordinary chat of the desktop: %v, %v", tools.ClosedFolderFrom(ctx), err)
	}
}

// The checkpoint names the tools that it cannot look into. They are the ones that may still
// get to the closed folder.
func TestCodeStudioNotesTheToolsThatAreNotClosed(t *testing.T) {
	noted, open := slices.Sorted(slices.Values(codeStudioShellTools)), slices.Sorted(slices.Values(agent.ShellAndPythonTools))
	if !slices.Equal(noted, open) {
		t.Errorf("the checkpoint notes %v, but these can still use the desktop: %v", noted, open)
	}
}

// A tool that changes files on another machine counts as well. Reading there does not.
func TestCodeStudioNotesChangesOnOtherMachines(t *testing.T) {
	for _, tc := range []struct {
		tool, operation string
		want            bool
	}{
		{"transfer_remote_file", "", true},
		{"remote_control_files", "write_file", true}, {"remote_control_files", "json_edit", true}, {"remote_control_files", "read_file", false},
		{"remote_control_shell", "execute_command", true}, {"remote_control_desktop", "desktop_input", true},
		{"remote_control", "edit_file", true}, {"remote_control", "list_files", false}, {"remote_control_devices", "list_devices", false},
		{"execute_remote_shell", "", true}, {"filesystem", "write_file", false},
	} {
		if got := codeStudioChangesUnseen(agent.ToolCall{Action: tc.tool, Operation: tc.operation}); got != tc.want {
			t.Errorf("%s %s = %v", tc.tool, tc.operation, got)
		}
	}
}
