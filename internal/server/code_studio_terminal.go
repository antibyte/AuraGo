package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	pathpkg "path"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/tools"

	"github.com/gorilla/websocket"
)

const codeStudioTerminalInputLimit = 64 * 1024

func (h codeStudioHandlers) runLineTerminal(socket *codeStudioSocket, containerID string) {
	defer socket.leave()
	ctx, conn := socket.ctx, socket.conn
	conn.SetReadLimit(codeStudioTerminalInputLimit)
	conn.SetPongHandler(func(string) error {
		return conn.SetReadDeadline(time.Now().Add(dockerManagerTerminalServeOptions.PongWait))
	})
	go func() {
		ticker := time.NewTicker(dockerManagerTerminalServeOptions.PingInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if err := conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(containerTerminalPingWriteWait)); err != nil {
					socket.leave()
					return
				}
			}
		}
	}()
	session := newCodeStudioTerminalSession(codeStudioWorkspaceRoot)
	if err := conn.WriteMessage(websocket.TextMessage, []byte(session.prompt())); err != nil {
		return
	}
	for ctx.Err() == nil {
		_ = conn.SetReadDeadline(time.Now().Add(dockerManagerTerminalServeOptions.PongWait))
		messageType, payload, err := conn.ReadMessage()
		if err != nil {
			return
		}
		if messageType != websocket.TextMessage && messageType != websocket.BinaryMessage {
			continue
		}
		var msg struct {
			Type string `json:"type"`
		}
		if json.Unmarshal(payload, &msg) == nil && msg.Type == "resize" {
			continue
		}
		input := string(payload)
		for socket.passes() {
			line, echo, complete, err := session.consume(input)
			input = ""
			if err != nil {
				_ = conn.WriteMessage(websocket.TextMessage, []byte(err.Error()+"\r\n"))
				return
			}
			if echo != "" {
				if err := conn.WriteMessage(websocket.TextMessage, []byte(echo)); err != nil {
					return
				}
			}
			if !complete {
				break
			}
			output := h.executeTerminalLine(socket.open, containerID, session, line)
			if socket.open.Err() != nil {
				break
			}
			output = strings.ReplaceAll(strings.ReplaceAll(output, "\r\n", "\n"), "\n", "\r\n")
			if err := conn.WriteMessage(websocket.TextMessage, []byte(output+session.prompt())); err != nil {
				return
			}
		}
	}
}

func (h codeStudioHandlers) executeTerminalLine(ctx context.Context, containerID string, session *codeStudioTerminalSession, line string) string {
	if line == "" || ctx.Err() != nil {
		return ""
	}
	command := "cd " + shellQuote(session.cwd) + " && " + line
	cdTarget, isCD := codeStudioCDTarget(line)
	if isCD {
		if !pathpkg.IsAbs(cdTarget) {
			cdTarget = pathpkg.Join(session.cwd, cdTarget)
		}
		next, err := sanitizeCodeStudioPath(pathpkg.Clean(cdTarget))
		if err != nil {
			return err.Error() + "\n"
		}
		command = "cd " + shellQuote(next) + " && pwd -P"
	}
	result, err := h.docker.Exec(ctx, containerID, []string{"sh", "-c", command}, codeStudioMaxExecTime)
	if err != nil {
		return err.Error() + "\n"
	}
	output := result.Output
	if isCD && result.ExitCode == 0 {
		physical, err := sanitizeCodeStudioPath(strings.TrimSuffix(strings.TrimSuffix(output, "\n"), "\r"))
		if err != nil || physical == "" || strings.TrimSpace(output) == "" {
			return "directory is outside the workspace or unavailable\n"
		}
		session.cwd = physical
	}
	if output != "" && !strings.HasSuffix(output, "\n") {
		output += "\n"
	}
	if result.ExitCode != 0 {
		output += fmt.Sprintf("exit %d\n", result.ExitCode)
	}
	return output
}

// Only a literal, single-argument cd changes the persistent session directory.
// Compound commands and shell expansions execute normally in their own shell.
func codeStudioCDTarget(line string) (string, bool) {
	if line == "cd" {
		return codeStudioWorkspaceRoot, true
	}
	if !strings.HasPrefix(line, "cd ") && !strings.HasPrefix(line, "cd\t") {
		return "", false
	}
	arg := strings.TrimSpace(line[2:])
	if arg == "" || arg == "--" {
		return codeStudioWorkspaceRoot, true
	}
	if strings.HasPrefix(arg, "-- ") || strings.HasPrefix(arg, "--\t") {
		arg = strings.TrimSpace(arg[2:])
	}
	if len(arg) >= 2 && arg[0] == '\'' && arg[len(arg)-1] == '\'' && !strings.Contains(arg[1:len(arg)-1], "'") {
		return arg[1 : len(arg)-1], true
	}
	if len(arg) >= 2 && arg[0] == '"' && arg[len(arg)-1] == '"' && !strings.ContainsAny(arg[1:len(arg)-1], "\"$`\\") {
		return arg[1 : len(arg)-1], true
	}
	if strings.ContainsAny(arg, " \t\r\n'\"\\;&|<>$`(){}[]*?!#") || strings.HasPrefix(arg, "-") || strings.HasPrefix(arg, "~") {
		return "", false
	}
	return arg, true
}

type codeStudioTerminalSession struct {
	cwd     string
	line    []byte
	pending string
	skipLF  bool
}

func newCodeStudioTerminalSession(cwd string) *codeStudioTerminalSession {
	path, err := sanitizeCodeStudioPath(cwd)
	if err != nil {
		path = codeStudioWorkspaceRoot
	}
	return &codeStudioTerminalSession{cwd: path}
}

func (s *codeStudioTerminalSession) prompt() string { return s.cwd + " $ " }

func (s *codeStudioTerminalSession) consume(input string) (string, string, bool, error) {
	if len(s.pending)+len(s.line)+len(input) > codeStudioTerminalInputLimit {
		return "", "", false, fmt.Errorf("terminal input exceeds %d bytes", codeStudioTerminalInputLimit)
	}
	s.pending += input
	var output strings.Builder
	for len(s.pending) > 0 {
		if !utf8.FullRuneInString(s.pending) {
			break
		}
		r, size := utf8.DecodeRuneInString(s.pending)
		s.pending = s.pending[size:]
		if s.skipLF {
			s.skipLF = false
			if r == '\n' {
				continue
			}
		}
		switch r {
		case '\r', '\n':
			s.skipLF = r == '\r'
			line := strings.TrimSpace(string(s.line))
			s.line = s.line[:0]
			output.WriteString("\r\n")
			return line, output.String(), true, nil
		case '\b', 0x7f:
			if len(s.line) > 0 {
				_, size := utf8.DecodeLastRune(s.line)
				s.line = s.line[:len(s.line)-size]
				output.WriteString("\b \b")
			}
		case 3:
			s.line = s.line[:0]
			output.WriteString("^C\r\n" + s.prompt())
		default:
			s.line = utf8.AppendRune(s.line, r)
			output.WriteRune(r)
		}
	}
	return "", output.String(), false, nil
}

// codeStudioTerminalLineModeMessage tells the page that this socket is the
// line-mode fallback. The PTY path never sends it. Keystrokes and output stay
// on binary frames; this text frame is not a shell command.
const codeStudioTerminalLineModeMessage = `{"type":"line"}`

// serveCodeStudioTerminal attaches a TTY exec, or the line terminal when that
// exec cannot be created. Closing the socket does not end the shell.
func (h codeStudioHandlers) serveCodeStudioTerminal(ctx context.Context, conn *websocket.Conn, containerID string) {
	socket := newCodeStudioSocket(ctx, conn)
	defer socket.leave()
	adapter, ok := h.docker.(codeStudioDockerAdapter)
	if !ok {
		h.fallbackCodeStudioLineTerminal(socket, containerID, errors.New("code studio docker adapter is unavailable"))
		return
	}
	session, err := openCodeStudioTerminalSession(socket.open, adapter.cfg, containerID)
	if err != nil {
		h.fallbackCodeStudioLineTerminal(socket, containerID, err)
		return
	}
	serveContainerTerminalSession(socket.ctx, conn, socket.terminal(session))
}

func (h codeStudioHandlers) fallbackCodeStudioLineTerminal(socket *codeStudioSocket, containerID string, cause error) {
	h.codeStudioLogger().Warn("code studio terminal fell back to line mode", "error", cause)
	_ = socket.conn.WriteMessage(websocket.TextMessage, []byte(codeStudioTerminalLineModeMessage))
	h.runLineTerminal(socket, containerID)
}

func (h codeStudioHandlers) codeStudioLogger() *slog.Logger {
	if h.server != nil && h.server.Logger != nil {
		return h.server.Logger
	}
	return slog.Default()
}

// codeStudioTerminalExecPayload is the Code Studio TTY exec. It adds the
// container user and workspace to a fresh admin payload and does not change
// containerTerminalExecPayload.
func codeStudioTerminalExecPayload(cmd []string, nonce string) map[string]interface{} {
	payload := containerTerminalExecPayload(cmd, nonce)
	payload["User"] = "developer"
	payload["WorkingDir"] = codeStudioWorkspaceRoot
	return payload
}

const codeStudioShellRetry = 300 * time.Millisecond

// openCodeStudioTerminalSession starts a non-login shell. Bash is preferred.
// A busy Docker refuses a single request now and then, so bash gets a second
// chance: the user would keep the poorer shell for as long as the terminal
// lives. After that /bin/sh, so a missing bash does not hide the image PATH
// behind a login profile.
func openCodeStudioTerminalSession(ctx context.Context, cfg tools.DockerConfig, containerID string) (*dockerContainerTerminalSession, error) {
	var failed error
	for i, shell := range []string{"/bin/bash", "/bin/bash", "/bin/sh"} {
		if i == 1 {
			select {
			case <-ctx.Done():
			case <-time.After(codeStudioShellRetry):
			}
		}
		if ctx.Err() != nil && failed != nil {
			break
		}
		session, err := startCodeStudioTerminalSession(ctx, cfg, containerID, []string{shell})
		if err == nil {
			if i > 0 {
				slog.Default().Warn("code studio terminal needed another try", "shell", shell, "error", failed)
			}
			return session, nil
		}
		failed = errors.Join(failed, fmt.Errorf("%s: %w", shell, err))
	}
	return nil, failed
}

func startCodeStudioTerminalSession(ctx context.Context, cfg tools.DockerConfig, containerID string, cmd []string) (*dockerContainerTerminalSession, error) {
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		return nil, fmt.Errorf("create terminal session tag: %w", err)
	}
	payload := codeStudioTerminalExecPayload(cmd, nonce)
	payload["Env"] = joinCodeStudioEnv(codeStudioContainerEnv(ctx, cfg, containerID), payload["Env"].([]string))
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("encode code studio terminal exec: %w", err)
	}
	data, code, err := tools.DockerRequestContext(ctx, cfg, http.MethodPost, "/containers/"+url.PathEscape(containerID)+"/exec", string(body))
	if err != nil {
		return nil, err
	}
	if code != http.StatusCreated {
		return nil, fmt.Errorf("docker terminal create failed: %s", strings.TrimSpace(string(data)))
	}
	var created struct {
		ID string `json:"Id"`
	}
	if err := json.Unmarshal(data, &created); err != nil || created.ID == "" {
		return nil, fmt.Errorf("parse docker terminal exec id: %w", err)
	}
	stream, err := openDockerExecStartStream(ctx, cfg, created.ID)
	if err != nil {
		return nil, err
	}
	session := &dockerContainerTerminalSession{
		cfg:         cfg,
		execID:      created.ID,
		stream:      stream,
		containerID: containerID,
		nonce:       nonce,
	}
	_ = session.Resize(ctx, 120, 30)
	return session, nil
}
