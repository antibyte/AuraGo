package server

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/agent"
	"aurago/internal/codehistory"
	"aurago/internal/desktop"
)

// A chat turn of Code Studio runs through the desktop chat. This file decides which
// conversation it belongs to, what it may do, and which checkpoint records it.

// codeStudioSessionPrefix starts the chat session of every Code Studio conversation. The
// session goes on with the workspace and the conversation. internal/agent knows the prefix
// too (isDesktopInnerVoiceSession).
const codeStudioSessionPrefix = "code-studio:"

var codeStudioConversationIDPattern = regexp.MustCompile(`^[a-z0-9]{8,32}$`)

func isCodeStudioChatContext(chat desktopChatContext) bool {
	return strings.EqualFold(strings.TrimSpace(chat.Source), "code-studio")
}

// chatWorkspaceID returns the workspace a Code Studio chat works in. Like everywhere else,
// no ID means the local one.
func (chat desktopChatContext) chatWorkspaceID() string {
	if id := strings.TrimSpace(chat.WorkspaceID); id != "" {
		return id
	}
	return codeStudioLocalWorkspaceID
}

// desktopChatSessionFor returns the chat session of a turn: a conversation of Code Studio
// has one of its own per workspace, all other windows share the one of the desktop.
func desktopChatSessionFor(chat desktopChatContext) string {
	ws := chat.chatWorkspaceID()
	if !isCodeStudioChatContext(chat) || !codeStudioChatWorkspaceIDPattern.MatchString(ws) ||
		!codeStudioConversationIDPattern.MatchString(chat.ConversationID) {
		return desktopChatSessionID
	}
	return codeStudioSessionPrefix + ws + ":" + chat.ConversationID
}

// isDesktopChatSession reports whether a session belongs to a chat of the desktop.
func isDesktopChatSession(sessionID string) bool {
	return sessionID == desktopChatSessionID || strings.HasPrefix(sessionID, codeStudioSessionPrefix)
}

// desktopChatActive reports whether a turn of any desktop chat runs or waits.
func desktopChatActive() bool {
	muSessionRequestLocks.Lock()
	defer muSessionRequestLocks.Unlock()
	for sessionID, lock := range sessionRequestLocks {
		if lock != nil && lock.refs > 0 && isDesktopChatSession(sessionID) {
			return true
		}
	}
	return false
}

// checkCodeStudioTurn refuses a turn that does not say clearly where it belongs or what it
// may do. Answering in the shared desktop chat would mix two conversations, and a mode
// this server does not know must not lead to a turn that may write.
func checkCodeStudioTurn(chat desktopChatContext) error {
	refuse := func(code, message string) error {
		return &codeStudioRemoteError{Status: http.StatusBadRequest, Code: code, Message: message}
	}
	switch mode := strings.ToLower(strings.TrimSpace(chat.Mode)); {
	case isCodeStudioChatContext(chat) && chat.ConversationID != "" && desktopChatSessionFor(chat) == desktopChatSessionID:
		return refuse("invalid_conversation", "This conversation has no valid ID.")
	case mode != "" && mode != codeStudioModeAgent && mode != codeStudioModeAsk:
		return refuse("invalid_mode", "This mode does not exist.")
	case mode == codeStudioModeAsk && !isCodeStudioChatContext(chat):
		return refuse("invalid_mode", "This mode only exists in Code Studio.")
	}
	return nil
}

const (
	codeStudioModeAgent = "agent"
	codeStudioModeAsk   = "ask"
)

// asksOnly reports whether the turn may only read.
func (chat desktopChatContext) asksOnly() bool {
	return isCodeStudioChatContext(chat) && strings.EqualFold(strings.TrimSpace(chat.Mode), codeStudioModeAsk)
}

// restrictCodeStudioAsk leaves the agent the tools that read a workspace. Two of them can
// write as well; the context of the turn (desktop.WithReadOnly) refuses that.
func restrictCodeStudioAsk(run *agent.RunConfig) {
	run.AllowedTools = []string{"virtual_desktop_files", "code_studio_workspace", "read_tool_output"}
	run.AllowedAgentSkills = []string{}
}

// buildCodeStudioAskContext tells the agent what it can do in the mode Ask. The routing of
// the ordinary desktop chat would only send it to tools it does not have there.
func buildCodeStudioAskContext(chat desktopChatContext) string {
	var b strings.Builder
	b.WriteString("The user asks about code in AuraGo Code Studio, in the mode Ask. You can read the workspace but change nothing in it: no file, no command, no app. Answer from the content supplied below and from what you read; name files with their path and line.")
	b.WriteString("\nIf the request needs a change, do not try it and do not announce it as done. Show the changed lines in your reply and say that the mode Agent can apply them.")
	switch ws := chat.codeStudioWorkspace; {
	case ws == nil:
		b.WriteString("\nRead with virtual_desktop_files: list_files, search_file, read_file_excerpt and read_file. A /workspace/<path> of this context is path <path> there.")
	case ws.Missing:
		b.WriteString("\nAuraGo cannot find the workspace of this window. Do not read files for it with any tool; tell the user to reopen the folder with Code Studio's workspace switcher.")
	default:
		b.WriteString("\nThe workspace is a folder on another host. Read it with code_studio_workspace and workspace_id \"" + ws.ID + "\": list_files, search, read_file_excerpt and read_file. A /workspace/<path> of this context is path <path> there; virtual_desktop_files does not reach this folder.")
	}
	writeCodeStudioEditorContext(&b, chat)
	return b.String()
}

// ---- the turn ----

// codeStudioTurnClaimWait is how long the start of a turn waits for a slow store. The user
// was promised an undo, so the turn does not start without it. A variable for the tests.
var codeStudioTurnClaimWait = 20 * time.Second

const codeStudioTurnLabel = 160 // characters of the request

// codeStudioCheckpointEvent is the event at the end of a turn with a checkpoint. Its
// payload has the fields of GET /checkpoints/{id} without the files.
const codeStudioCheckpointEvent = "code_studio_checkpoint"

type codeStudioTurnKey struct{}

// codeStudioTurn is an agent turn that Code Studio started and that may write. Its context
// carries it to the desktop (codeStudioTurnObserver) and to the SSH workspaces
// (codeStudioAgentWorkspace).
type codeStudioTurn struct {
	h    codeStudioHandlers
	main *codeStudioTurnRecorder // of the workspace of the conversation
}

func codeStudioTurnFrom(ctx context.Context) *codeStudioTurn {
	turn, _ := ctx.Value(codeStudioTurnKey{}).(*codeStudioTurn)
	return turn
}

// recorder returns the recorder for a change in a workspace. A checkpoint holds the files
// of one workspace: changes in another one only reach the local history and are counted.
func (t *codeStudioTurn) recorder(ws string) *codeStudioTurnRecorder {
	if ws == t.main.ws {
		return t.main
	}
	r := newCodeStudioTurnRecorder(t.h, ws, "")
	r.outer = t.main
	return r
}

// beginCodeStudioTurn returns the context for everything that the turn starts. The turn is
// nil unless Code Studio started it and it may write; its checkpoint is claimed then. An
// error has a code for the page, and the turn must not start.
func (s *Server) beginCodeStudioTurn(ctx context.Context, chat desktopChatContext, message string) (context.Context, *codeStudioTurn, error) {
	if chat.asksOnly() { // nothing to record
		attach := func(ctx context.Context) context.Context {
			return s.withClosedWorkspace(attachCodeStudioAsk(ctx), chat.chatWorkspaceID())
		}
		return agent.WithDelegatedValues(attach(ctx), attach), nil, nil
	}
	if !isCodeStudioChatContext(chat) {
		if chat.CheckpointID != "" {
			return ctx, nil, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "checkpoint_not_found", Message: "Only Code Studio has checkpoints."}
		}
		return ctx, nil, nil
	}
	h := newCodeStudioHandlers(s)
	turn := &codeStudioTurn{h: h, main: newCodeStudioTurnRecorder(h, chat.chatWorkspaceID(), strings.TrimSpace(chat.CheckpointID))}
	err := turn.enter(ctx)
	if err == nil && turn.main.id != "" {
		err = turn.claim(ctx, desktopChatSessionFor(chat), message)
	}
	if err != nil {
		codeStudioWorking.Delete(turn)
		return ctx, nil, err
	}
	return agent.WithDelegatedValues(turn.attach(ctx), turn.attach), turn, nil
}

// attachCodeStudioAsk gives a context the limits of the mode Ask.
func attachCodeStudioAsk(ctx context.Context) context.Context {
	return desktop.WithContentGuard(desktop.WithReadOnly(ctx), codeStudioSecretGuard{})
}

// attach makes a context report its changes to the turn, keeps the content of files with
// credentials from it and leaves the workspace and the desktop to their own tools. Co-agents
// get it as well.
func (t *codeStudioTurn) attach(ctx context.Context) context.Context {
	ctx = desktop.WithContentGuard(t.h.server.withClosedWorkspace(ctx, t.main.ws), codeStudioSecretGuard{})
	return desktop.WithMutationObserver(context.WithValue(ctx, codeStudioTurnKey{}, t), codeStudioTurnObserver{t})
}

// codeStudioWorking holds the turns that can change files right now. Nothing is brought back
// meanwhile, and no turn begins while files are being brought back: the undo would take the
// work of the turn for that of the user, or the turn would record the undo as its own work.
var codeStudioWorking sync.Map // of *codeStudioTurn

func (h codeStudioHandlers) agentWorksIn(ws string) (working bool) {
	codeStudioWorking.Range(func(turn, _ any) bool {
		t := turn.(*codeStudioTurn)
		working = t.h.server == h.server && t.main.ws == ws
		return !working
	})
	return working
}

// enter waits for an undo in the workspace of the turn. The undo looks for turns when it has
// its lock already, so one of the two always sees the other.
func (t *codeStudioTurn) enter(ctx context.Context) error {
	codeStudioWorking.Store(t, nil)
	ctx, cancel := context.WithTimeout(ctx, codeStudioTurnClaimWait)
	defer cancel()
	done, err := lockCodeStudioUndo(ctx, t.main.ws)
	if err != nil {
		return errCodeStudioUndoRunning
	}
	done()
	return nil
}

func (t *codeStudioTurn) claim(ctx context.Context, sessionID, message string) error {
	r := t.main
	used := &codeStudioRemoteError{Status: http.StatusConflict, Code: "checkpoint_used", Message: "This checkpoint belongs to another request."}
	if _, taken := codeStudioTurns.LoadOrStore(r.id, r); taken {
		return used
	}
	ctx, cancel := context.WithTimeout(ctx, codeStudioTurnClaimWait)
	defer cancel()
	store, err := t.h.server.codeStudioHistoryStore(ctx)
	if err == nil {
		if err = store.ClaimCheckpoint(ctx, r.ws, r.id); err == nil {
			label := strings.Join(strings.Fields(message), " ")
			if runes := []rune(label); len(runes) > codeStudioTurnLabel {
				label = string(runes[:codeStudioTurnLabel]) + "…"
			}
			err = store.NameCheckpoint(ctx, r.ws, r.id, codehistory.NewCheckpoint{Turn: sessionID, Label: label})
		}
	}
	if err == nil {
		return nil
	}
	codeStudioTurns.CompareAndDelete(r.id, r)
	switch {
	case errors.Is(err, codehistory.ErrNotFound):
		return &codeStudioRemoteError{Status: http.StatusNotFound, Code: "checkpoint_not_found", Message: "This checkpoint does not exist."}
	case errors.Is(err, codehistory.ErrCheckpointUsed), errors.Is(err, codehistory.ErrCheckpointSealed):
		return used
	}
	t.h.warnCodeStudioFiles("Code Studio could not start the checkpoint of an agent turn", "error", err)
	return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "checkpoint_unavailable",
		Message: "The checkpoint for this request could not be started.", Err: err}
}

// codeStudioShellTools change files without the desktop or an SSH workspace knowing. The
// checkpoint only says that such a tool ran.
var codeStudioShellTools = []string{"execute_shell", "execute_python", "execute_sandbox", "execute_sudo", "execute_remote_shell", "remote_execution",
	"run_tool", "execute_skill", "run_agent_skill_script"}

// codeStudioChangesUnseen also counts what the turn does on other machines. Reading there
// changes nothing.
func codeStudioChangesUnseen(call agent.ToolCall) bool {
	return slices.Contains(codeStudioShellTools, call.Action) ||
		slices.Contains(agent.RemoteFileTools, call.Action) && agent.DescribeAction(call, nil).Mutating
}

// watch lets the checkpoint know about the tools it cannot look into.
func (t *codeStudioTurn) watch(run *agent.RunConfig) {
	if t == nil || t.main.id == "" {
		return
	}
	hooks := agent.ExecutionHooks{}
	if run.ExecutionHooks != nil {
		hooks = *run.ExecutionHooks
	}
	earlier := hooks.BeforeTool
	hooks.BeforeTool = func(ctx context.Context, call agent.ToolCall) error {
		if codeStudioChangesUnseen(call) {
			t.main.noteCommand()
		}
		if earlier != nil {
			return earlier(ctx, call)
		}
		return nil
	}
	run.ExecutionHooks = &hooks
}

// finish seals the checkpoint, also after an abort, and returns what the page is told in
// the event "checkpoint". It returns nil for a turn without a checkpoint. It can be called
// more than once.
func (t *codeStudioTurn) finish(ctx context.Context) map[string]any {
	if t == nil {
		return nil
	}
	codeStudioWorking.Delete(t)
	c, complete := t.main.finish(ctx)
	switch {
	case t.main.id == "":
		return nil
	case !complete: // the page asks for it later
		return map[string]any{"id": t.main.id, "state": codehistory.CheckpointOpen}
	}
	return codeStudioCheckpointSummary(c)
}

// ended is finish for a caller that must not end the turn itself.
func (t *codeStudioTurn) ended() map[string]any {
	if t == nil {
		return nil
	}
	t.main.mu.Lock()
	finished := t.main.finished
	t.main.mu.Unlock()
	if !finished {
		return nil
	}
	return t.finish(context.Background())
}

// write lets the agent write a file of an SSH workspace and records it.
func (t *codeStudioTurn) write(ctx context.Context, b codeStudioBackend, vpath string, content []byte) error {
	r := t.recorder(b.Info().ID)
	r.changing.Lock()
	defer r.changing.Unlock()
	m := desktop.Mutation{Kind: desktop.MutationWrite, Path: codeStudioRelativePath(vpath)}
	var done func(codeStudioDisk, []byte)
	if err := withCodeStudioBackendDisk(ctx, b, false, func(d codeStudioDisk) error {
		m.Path = codeStudioDiskPath(d, m.Path)
		done = r.begin(d, m)
		return nil
	}); err != nil {
		done = r.begin(nil, m)
	}
	err := b.Write(ctx, vpath, content, false)
	written := content
	if err != nil {
		written = nil // look at what it left
	} else if written == nil {
		written = []byte{}
	}
	after, cancel := context.WithTimeout(context.WithoutCancel(ctx), codeStudioTurnRemote)
	defer cancel()
	// As a change, because it must not run a second time.
	if failed := withCodeStudioBackendDisk(after, b, true, func(d codeStudioDisk) error {
		done(d, written)
		return nil
	}); failed != nil {
		done(nil, nil)
	}
	return err
}
