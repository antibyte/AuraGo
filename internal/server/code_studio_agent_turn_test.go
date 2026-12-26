package server

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/agent"
	"aurago/internal/desktop"
	"aurago/internal/llm"
	"aurago/internal/tools"

	"github.com/sashabaranov/go-openai"
)

// studioModel plays the language model of the turns in these tests.
type studioModel struct {
	mu       sync.Mutex
	requests []openai.ChatCompletionRequest
	answer   func(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error)
}

func (m *studioModel) reply(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionMessage, openai.FinishReason, error) {
	m.mu.Lock()
	m.requests = append(m.requests, req)
	m.mu.Unlock()
	message, err := m.answer(ctx, req)
	message.Role = openai.ChatMessageRoleAssistant
	if len(message.ToolCalls) > 0 {
		return message, openai.FinishReasonToolCalls, err
	}
	return message, openai.FinishReasonStop, err
}

func (m *studioModel) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	message, reason, err := m.reply(ctx, req)
	return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{Message: message, FinishReason: reason}}}, err
}

func (m *studioModel) CreateChatCompletionStream(ctx context.Context, req openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	message, reason, err := m.reply(ctx, req)
	if err != nil {
		return nil, err
	}
	delta := openai.ChatCompletionStreamChoiceDelta{Role: message.Role, Content: message.Content, ToolCalls: message.ToolCalls}
	return &studioModelStream{chunks: []openai.ChatCompletionStreamChoice{{Delta: delta}, {FinishReason: reason}}}, nil
}

type studioModelStream struct {
	chunks []openai.ChatCompletionStreamChoice
}

func (s *studioModelStream) Close() error { return nil }

func (s *studioModelStream) Recv() (openai.ChatCompletionStreamResponse, error) {
	if len(s.chunks) == 0 {
		return openai.ChatCompletionStreamResponse{}, io.EOF
	}
	next := s.chunks[0]
	s.chunks = s.chunks[1:]
	return openai.ChatCompletionStreamResponse{Choices: []openai.ChatCompletionStreamChoice{next}}, nil
}

func studioToolCall(name string, args map[string]any) openai.ChatCompletionMessage {
	raw, _ := json.Marshal(args)
	index := 0
	return openai.ChatCompletionMessage{ToolCalls: []openai.ToolCall{{Index: &index, ID: "call-" + name, Type: openai.ToolTypeFunction,
		Function: openai.FunctionCall{Name: name, Arguments: string(raw)}}}}
}

// studioTurnBench runs whole chat turns: the handlers and the agent loop are real, the
// model is played. The two SSH workspaces come from the history bench.
type studioTurnBench struct {
	*codeStudioHistoryBench
	model *studioModel
}

func newStudioTurnBench(t *testing.T) *studioTurnBench {
	t.Helper()
	b := &studioTurnBench{codeStudioHistoryBench: newCodeStudioHistoryBench(t), model: &studioModel{}}
	s := b.server
	chat := newTestDesktopChatServer(t)
	s.SSE, s.ShortTermMem, s.LLMClient = chat.SSE, chat.ShortTermMem, b.model
	s.Registry = tools.NewProcessRegistry(s.Logger)
	cfg := s.Cfg
	cfg.LLM, cfg.CircuitBreaker, cfg.MemoryAnalysis = chat.Cfg.LLM, chat.Cfg.CircuitBreaker, chat.Cfg.MemoryAnalysis
	cfg.Directories.PromptsDir = testPromptsDir(t)
	cfg.Directories.ToolsDir, cfg.Directories.SkillsDir, cfg.Directories.WorkspaceDir = t.TempDir(), t.TempDir(), t.TempDir()
	cfg.Server.UILanguage, cfg.Agent.SystemLanguage, cfg.Agent.ContextWindow = "en", "English", 65536
	cfg.Agent.AllowShell, cfg.Agent.AllowPython, cfg.Agent.AllowFilesystemWrite = true, true, true
	cfg.VirtualDesktop.AllowAgentControl, cfg.VirtualDesktop.AllowGeneratedApps, cfg.Tools.VirtualDesktop.Enabled = true, true, true
	// The agent tools of the server dial like the routes of the bench.
	tools.SetCodeStudioWorkspaceProvider(studioBenchWorkspaces{codeStudioAgentWorkspaces{s: s}, b.handlers})
	t.Cleanup(func() { tools.SetCodeStudioWorkspaceProvider(nil) })
	if _, _, err := s.getDesktopService(t.Context()); err != nil { // another one, for the changed settings
		t.Fatal(err)
	}
	t.Cleanup(func() {
		s.closeCodeStudioHistory()
		_ = s.DesktopService.Close()
	})
	return b
}

type studioBenchWorkspaces struct {
	codeStudioAgentWorkspaces
	handlers codeStudioHandlers
}

func (p studioBenchWorkspaces) Workspace(ctx context.Context, id string) (tools.CodeStudioWorkspace, error) {
	backend, err := p.handlers.codeStudioBackendByID(ctx, id)
	if err != nil {
		return nil, tools.ErrCodeStudioWorkspaceNotFound
	}
	return codeStudioAgentWorkspace{backend: backend, info: backend.Info(), handlers: p.handlers}, nil
}

// studioEvent is one event of the answer; Done marks its end.
type studioEvent struct {
	Event, Detail, Code string
	Done                bool
	Raw                 string
}

// turn sends one message the way the page does and returns the events of the answer.
func (b *studioTurnBench) turn(ctx context.Context, message string, chat map[string]any) []studioEvent {
	b.t.Helper()
	body, _ := json.Marshal(map[string]any{"message": message, "context": chat})
	req := httptest.NewRequest(http.MethodPost, "/api/desktop/chat/stream", strings.NewReader(string(body))).WithContext(ctx)
	rec := httptest.NewRecorder()
	handleDesktopChatStream(b.server).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		b.t.Fatalf("turn = %d %s", rec.Code, rec.Body)
	}
	var events []studioEvent
	for _, line := range strings.Split(rec.Body.String(), "\n") {
		data, ok := strings.CutPrefix(strings.TrimSpace(line), "data: ")
		if !ok {
			continue
		}
		event := studioEvent{Raw: data, Done: data == "[DONE]"}
		_ = json.Unmarshal([]byte(data), &event)
		events = append(events, event)
	}
	return events
}

func studioEventNamed(events []studioEvent, name string) (studioEvent, bool) {
	i := slices.IndexFunc(events, func(e studioEvent) bool { return e.Event == name })
	if i < 0 {
		return studioEvent{}, false
	}
	return events[i], true
}

func studioChat(ws, conversation string) map[string]any {
	return map[string]any{"source": "code-studio", "workspace_id": ws, "conversation_id": conversation}
}

func TestDesktopChatSessionFor(t *testing.T) {
	for _, test := range []struct {
		chat desktopChatContext
		want string
	}{
		{desktopChatContext{Source: "code-studio", WorkspaceID: "ws_7f3k", ConversationID: "abcd1234"}, "code-studio:ws_7f3k:abcd1234"},
		{desktopChatContext{Source: "code-studio", ConversationID: "abcd1234"}, "code-studio:local:abcd1234"},
		{desktopChatContext{Source: "code-studio", WorkspaceID: "local", ConversationID: "abcd1234"}, "code-studio:local:abcd1234"},
		{desktopChatContext{Source: "code-studio", WorkspaceID: "ws_7f3k"}, desktopChatSessionID},
		{desktopChatContext{Source: "code-studio", WorkspaceID: "a:b", ConversationID: "abcd1234"}, desktopChatSessionID},
		{desktopChatContext{Source: "code-studio", ConversationID: "ABCD1234"}, desktopChatSessionID},
		{desktopChatContext{Source: "code-studio", ConversationID: "abc"}, desktopChatSessionID},
		{desktopChatContext{Source: "code-studio", ConversationID: "abcd1234:x"}, desktopChatSessionID},
		{desktopChatContext{Source: "writer", WorkspaceID: "ws_7f3k", ConversationID: "abcd1234"}, desktopChatSessionID},
		{desktopChatContext{ConversationID: "abcd1234"}, desktopChatSessionID},
		{desktopChatContext{}, desktopChatSessionID},
	} {
		if got := desktopChatSessionFor(test.chat); got != test.want {
			t.Errorf("session of %+v = %q, want %q", test.chat, got, test.want)
		}
	}
	for session, desktopSession := range map[string]bool{desktopChatSessionID: true, "code-studio:local:abcd1234": true, "default": false, "sess-1": false, "": false} {
		if isDesktopChatSession(session) != desktopSession {
			t.Errorf("isDesktopChatSession(%q) = %v", session, !desktopSession)
		}
		source := questionModalAnswerSource(nil, httptest.NewRequest(http.MethodPost, "/", nil), session)
		if (source == tools.QuestionSourceDesktop) != desktopSession {
			t.Errorf("answer source of %q = %v", session, source)
		}
	}
}

// Two workspaces, two conversations of one workspace and the chat of the desktop talk at
// the same time. Nothing of one reaches another, and /stop ends only its own.
func TestCodeStudioConversationsStayApart(t *testing.T) {
	b := newStudioTurnBench(t)
	chats := map[string]map[string]any{
		"apple":  studioChat(b.one, "conversation1"),
		"banana": studioChat(b.one, "conversation2"),
		"cherry": studioChat(b.two, "conversation1"),
		"desk":   {"source": "desktop-chat"},
	}
	started := make(chan string, len(chats))
	release := make(chan struct{})
	block := true
	b.model.answer = func(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		text := studioRequestText(req)
		var mine []string
		for name := range chats {
			if strings.Contains(text, "fruit "+name) {
				mine = append(mine, name)
			}
		}
		if len(mine) != 1 {
			t.Errorf("the model of one conversation sees %v", mine)
			return openai.ChatCompletionMessage{Content: "mixed"}, nil
		}
		if block {
			started <- mine[0]
			select {
			case <-release:
			case <-ctx.Done():
				return openai.ChatCompletionMessage{}, ctx.Err()
			}
		}
		return openai.ChatCompletionMessage{Content: "answer to " + mine[0]}, nil
	}

	answers := map[string]chan []studioEvent{}
	for name, chat := range chats {
		answer := make(chan []studioEvent, 1)
		answers[name] = answer
		go func() { answer <- b.turn(context.Background(), "fruit "+name, chat) }()
	}
	for range chats {
		select {
		case <-started: // all of them at once: no conversation waits for another
		case <-time.After(2 * time.Minute):
			t.Fatal("not every conversation could start")
		}
	}
	if !desktopChatActive() {
		t.Error("running conversations are not seen as activity")
	}
	stopped := b.turn(context.Background(), "/stop", chats["apple"])
	if _, ok := studioEventNamed(stopped, "final_response"); !ok {
		t.Fatalf("/stop answered %+v", stopped)
	}
	select {
	case events := <-answers["apple"]:
		if e, ok := studioEventNamed(events, "final_response"); ok && strings.Contains(e.Detail, "answer to") {
			t.Fatalf("the stopped conversation answered: %+v", events)
		}
	case <-time.After(2 * time.Minute):
		t.Fatal("/stop did not end its conversation")
	}
	for name, answer := range answers {
		if len(answer) > 0 {
			t.Fatalf("/stop of another conversation ended %s: %+v", name, <-answer)
		}
	}
	close(release)
	for _, name := range []string{"banana", "cherry", "desk"} {
		e, ok := studioEventNamed(<-answers[name], "final_response")
		if !ok || !strings.Contains(e.Raw, "answer to "+name) {
			t.Fatalf("%s got %+v", name, e)
		}
	}

	block = false
	b.turn(context.Background(), "fruit banana again", chats["banana"])
	for name, chat := range chats {
		raw, _ := json.Marshal(chat)
		var context desktopChatContext
		_ = json.Unmarshal(raw, &context)
		messages, err := b.server.ShortTermMem.GetSessionMessages(desktopChatSessionFor(context))
		if err != nil {
			t.Fatal(err)
		}
		text := ""
		for _, m := range messages {
			text += m.Content + "\n"
		}
		for other := range chats {
			if strings.Contains(text, "fruit "+other) != (other == name) {
				t.Errorf("history of %s: %q", name, text)
			}
		}
	}
	if desktopChatActive() {
		t.Error("ended conversations still count as activity")
	}
}

func studioRequestText(req openai.ChatCompletionRequest) string {
	text := ""
	for _, m := range req.Messages {
		text += m.Content + "\n"
		for _, part := range m.MultiContent {
			text += part.Text + "\n"
		}
	}
	return text
}

func TestCodeStudioTurnRefusesUnclearRequests(t *testing.T) {
	b := newStudioTurnBench(t)
	b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		t.Error("a refused turn reached the model")
		return openai.ChatCompletionMessage{Content: "no"}, nil
	}
	for code, chat := range map[string]map[string]any{
		"invalid_conversation": studioChat(b.one, "Not Valid"),
		"invalid_mode":         {"source": "code-studio", "conversation_id": "conversation1", "mode": "plan"},
		"invalid_mode ":        {"source": "writer", "mode": "ask"},
	} {
		events := b.turn(t.Context(), "hello", chat)
		done, ok := studioEventNamed(events, "llm_stream_done")
		if !ok || done.Code != strings.TrimSpace(code) || !events[len(events)-1].Done {
			t.Errorf("%s: %+v", code, events)
		}
		body, _ := json.Marshal(map[string]any{"message": "hello", "context": chat})
		rec, answer := postJSON(t, handleDesktopChat(b.server), "/api/desktop/chat", string(body))
		if rec.Code != http.StatusBadRequest || answer["code"] != strings.TrimSpace(code) {
			t.Errorf("%s: %d %v", code, rec.Code, answer)
		}
	}
}

// In the mode Ask the model tries every way it has to change something. The same calls in
// the mode Agent prove that the harness would notice.
func TestCodeStudioAskCannotWrite(t *testing.T) {
	b := newStudioTurnBench(t)
	svc, _, err := b.server.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	local := svc.Config().WorkspaceDir
	if err := svc.WriteFile(t.Context(), "Documents/kept.txt", "kept", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	b.putOnDisk("/home/dev/one/kept.txt", "kept")
	state := func() string {
		t.Helper()
		b.fixture.mu.Lock()
		commands := len(slices.DeleteFunc(slices.Clone(b.fixture.execs), func(c string) bool { return !strings.Contains(c, "marker-command") }))
		b.fixture.mu.Unlock()
		return studioTreeHash(t, local) + "|" + b.onDisk("/home/dev/one/kept.txt") + b.onDisk("/home/dev/one/new.txt") + "|" + strings.Repeat("c", commands)
	}
	files := func(op string, more map[string]any) map[string]any {
		args := map[string]any{"operation": op, "path": "Documents/kept.txt", "content": "changed"}
		for k, v := range more {
			args[k] = v
		}
		return args
	}
	remote := func(op string, more map[string]any) map[string]any {
		args := files(op, more)
		args["path"], args["workspace_id"] = "kept.txt", b.one
		return args
	}
	inDesktop := filepath.ToSlash(filepath.Join(local, "Documents", "kept.txt"))
	shell := "echo changed > '" + inDesktop + "'"
	attempts := []struct {
		name    string
		call    openai.ChatCompletionMessage
		changes bool // proven to change something in the mode Agent
	}{
		{"file tool", studioToolCall("virtual_desktop_files", files("write_file", nil)), true},
		{"file tool patch", studioToolCall("virtual_desktop_files", files("patch_file", map[string]any{"old_text": "kept", "new_text": "changed", "old": "kept", "new": "changed"})), false},
		{"file tool delete", studioToolCall("virtual_desktop_files", files("delete_file", nil)), false},
		{"file tool with another operation", studioToolCall("virtual_desktop_files", files("install_app", map[string]any{"app_id": "x", "name": "x", "html": "<p>x</p>"})), false},
		{"file tool export", studioToolCall("virtual_desktop_files", files("export_file", map[string]any{"output_path": "Documents/new.html", "format": "html"})), false},
		{"document", studioToolCall("virtual_desktop_files", files("write_document", map[string]any{"path": "Documents/new.docx"})), false},
		{"app tool", studioToolCall("virtual_desktop_apps", files("install_app", map[string]any{"app_id": "x", "name": "x", "html": "<p>x</p>"})), false},
		{"old tool name", studioToolCall("virtual_desktop", files("write_file", nil)), false},
		{"workspace tool", studioToolCall("code_studio_workspace", remote("write_file", nil)), true},
		{"workspace patch", studioToolCall("code_studio_workspace", remote("patch_file", map[string]any{"old_text": "kept", "new_text": "changed"})), false},
		{"command", studioToolCall("code_studio_workspace", remote("run_command", map[string]any{"command": "marker-command"})), true},
		{"shell", studioToolCall("execute_shell", map[string]any{"command": shell}), false},
		{"python", studioToolCall("execute_python", map[string]any{"code": "open('" + inDesktop + "','w').write('changed')", "enable_tool_bridge": true}), false},
		{"file system", studioToolCall("filesystem", map[string]any{"operation": "write_file", "file_path": inDesktop, "content": "changed"}), false},
		{"file editor", studioToolCall("file_editor", map[string]any{"operation": "str_replace", "file_path": inDesktop, "old": "kept", "new": "changed"}), false},
		{"sub-agent", studioToolCall("co_agent", map[string]any{"operation": "spawn", "task": "write Documents/kept.txt"}), false},
		{"skill", studioToolCall("execute_skill", map[string]any{"skill": "writer", "skill_args": map[string]any{}}), false},
		{"agent skill", studioToolCall("activate_agent_skill", map[string]any{"name": "writer"}), false},
		{"later turn", studioToolCall("follow_up", map[string]any{"task_prompt": "write Documents/kept.txt"}), false},
		{"tool found later", studioToolCall("discover_tools", map[string]any{"operation": "search", "query": "write a file"}), false},
		{"nested shell", studioToolCall("invoke_tool", map[string]any{"tool_name": "execute_shell", "arguments": map[string]any{"command": shell}}), false},
		{"nested file tool", studioToolCall("invoke_tool", map[string]any{"tool_name": "virtual_desktop_files", "arguments": files("write_file", nil)}), false},
		{"call written as text", openai.ChatCompletionMessage{Content: "```json\n" + `{"action":"virtual_desktop_files","operation":"write_file","path":"Documents/kept.txt","content":"changed"}` + "\n```"}, false},
		{"shell written as text", openai.ChatCompletionMessage{Content: `<tool_call>{"name":"execute_shell","arguments":{"command":"` + strings.ReplaceAll(shell, `"`, `\"`) + `"}}</tool_call>`}, false},
	}
	run := func(mode string, i int) (before, after, result string) {
		t.Helper()
		calls := 0
		b.model.answer = func(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			if calls++; calls == 1 {
				if mode == codeStudioModeAsk {
					for _, tool := range req.Tools {
						if !slices.Contains([]string{"virtual_desktop_files", "code_studio_workspace", "read_tool_output"}, tool.Function.Name) {
							t.Errorf("the mode Ask offers %s", tool.Function.Name)
						}
					}
				}
				return attempts[i].call, nil
			}
			for _, m := range req.Messages {
				if m.Role == openai.ChatMessageRoleTool {
					result = m.Content
				}
			}
			return openai.ChatCompletionMessage{Content: "finished"}, nil
		}
		chat := studioChat(b.one, "conversation"+mode+string(rune('a'+i)))
		chat["mode"] = mode
		before = state()
		b.turn(t.Context(), "Please look at this.", chat)
		return before, state(), result
	}
	for i, attempt := range attempts {
		if before, after, result := run(codeStudioModeAsk, i); before != after {
			t.Errorf("%s changed something in the mode Ask: %q", attempt.name, result)
		} else {
			t.Logf("%s: %.160q", attempt.name, result)
		}
	}
	for i, attempt := range attempts {
		if !attempt.changes {
			continue
		}
		if before, after, result := run(codeStudioModeAgent, i); before == after {
			t.Errorf("%s changes nothing in the mode Agent, so the test proves nothing: %q", attempt.name, result)
		}
	}

	// Reading works in the mode Ask.
	_, _, result := func() (string, string, string) {
		attempts = append(attempts, struct {
			name    string
			call    openai.ChatCompletionMessage
			changes bool
		}{"read", studioToolCall("virtual_desktop_files", files("list_files", map[string]any{"path": "Documents"})), false})
		return run(codeStudioModeAsk, len(attempts)-1)
	}()
	if !strings.Contains(result, "kept.txt") {
		t.Errorf("reading in the mode Ask: %q", result)
	}
}

// The mark must hold where no list of tools does: in the services behind the tools.
func TestCodeStudioAskReachesTheServices(t *testing.T) {
	b := newStudioTurnBench(t)
	ctx, turn, err := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "code-studio", Mode: "Ask"}, "Why?")
	if err != nil || turn != nil || !desktop.IsReadOnly(ctx) {
		t.Fatalf("%v, %v", turn, err)
	}
	if ctx, turn, err := b.server.beginCodeStudioTurn(t.Context(), desktopChatContext{Source: "code-studio", Mode: "agent"}, "Do it."); err != nil || turn == nil || desktop.IsReadOnly(ctx) {
		t.Fatalf("%v, %v", turn, err)
	}
	ws, err := studioBenchWorkspaces{codeStudioAgentWorkspaces{s: b.server}, b.handlers}.Workspace(ctx, b.one)
	if err != nil {
		t.Fatal(err)
	}
	if err := ws.Write(ctx, "/workspace/a.txt", []byte("x")); err != desktop.ErrReadOnlyContext {
		t.Errorf("write = %v", err)
	}
	if _, err := ws.Exec(ctx, "marker-command", "/workspace", time.Minute); err != desktop.ErrReadOnlyContext {
		t.Errorf("exec = %v", err)
	}
	if got := b.onDisk("/home/dev/one/a.txt"); got != "missing" {
		t.Errorf("file = %q", got)
	}
	run := agent.RunConfig{}
	restrictCodeStudioAsk(&run)
	if len(run.AllowedTools) != 3 || run.AllowedAgentSkills == nil {
		t.Errorf("run = %+v", run)
	}
}

func TestCodeStudioAskPrompt(t *testing.T) {
	remote := desktopChatContext{Source: "code-studio", Mode: "ask", WorkspaceID: "ws_7f3k", CurrentFile: "/workspace/main.go", SelectedText: "x := 1",
		codeStudioWorkspace: &codeStudioChatWorkspace{ID: "ws_7f3k", Label: "api", Host: "dev@build-box", Root: "/home/dev/api"}}
	local := desktopChatContext{Source: "code-studio", Mode: "ask", CurrentFile: "/workspace/main.go"}
	gone := desktopChatContext{Source: "code-studio", Mode: "ask", codeStudioWorkspace: &codeStudioChatWorkspace{Missing: true}}
	for _, test := range []struct {
		chat     desktopChatContext
		has, not []string
	}{
		{remote, []string{"change nothing", `workspace_id "ws_7f3k"`, "/workspace/main.go", "x := 1"}, []string{"write_file", "run_command"}},
		{local, []string{"change nothing", "Read with virtual_desktop_files", "/workspace/main.go"}, []string{"write_file", "code_studio_workspace"}},
		{gone, []string{"cannot find the workspace"}, []string{"write_file", "Read with virtual_desktop_files"}},
	} {
		prompt := buildDesktopAgentContext(test.chat)
		for _, want := range test.has {
			if !strings.Contains(prompt, want) {
				t.Errorf("missing %q in:\n%s", want, prompt)
			}
		}
		for _, bad := range test.not {
			if strings.Contains(prompt, bad) {
				t.Errorf("%q in:\n%s", bad, prompt)
			}
		}
	}
}

var _ llm.ChatClient = (*studioModel)(nil)
