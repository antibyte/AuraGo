package tools

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"aurago/internal/unkernel"
)

// BrowserLinuxBridge is what the browser_linux tool needs from the server's bridge hub (internal/unkernel.Hub): the
// last status of the active page and one request to it.
type BrowserLinuxBridge interface {
	Status() unkernel.PageStatus
	DoForTarget(ctx context.Context, target unkernel.BridgeTarget, op string, args any, timeout time.Duration) (json.RawMessage, error)
}

var browserLinuxPublished = struct {
	sync.RWMutex
	bridge BrowserLinuxBridge
}{}

// SetBrowserLinuxBridge publishes the server-owned bridge hub to the agent tool; nil withdraws it.
func SetBrowserLinuxBridge(b BrowserLinuxBridge) {
	browserLinuxPublished.Lock()
	defer browserLinuxPublished.Unlock()
	browserLinuxPublished.bridge = b
}

// WithdrawBrowserLinuxBridge removes b only if it is still the published bridge.
func WithdrawBrowserLinuxBridge(b BrowserLinuxBridge) {
	if b == nil {
		return
	}
	browserLinuxPublished.Lock()
	defer browserLinuxPublished.Unlock()
	if sameBrowserLinuxBridge(browserLinuxPublished.bridge, b) {
		browserLinuxPublished.bridge = nil
	}
}

// sameBrowserLinuxBridge compares two bridges; an implementation that cannot be compared is never the same.
func sameBrowserLinuxBridge(a, b BrowserLinuxBridge) (same bool) {
	defer func() {
		if recover() != nil {
			same = false
		}
	}()
	return a == b
}

func publishedBrowserLinuxBridge() BrowserLinuxBridge {
	browserLinuxPublished.RLock()
	defer browserLinuxPublished.RUnlock()
	return browserLinuxPublished.bridge
}

// BrowserLinuxAvailable reports whether the server has published its bridge. It does not depend on an open page, so
// the tool schema and the prompt do not change when the user opens or closes the Linux; the tool answers "not open".
func BrowserLinuxAvailable() bool { return publishedBrowserLinuxBridge() != nil }

// BrowserLinuxRequest is the argument set of the browser_linux tool.
type BrowserLinuxRequest struct {
	Operation      string `json:"operation"`
	Command        string `json:"command,omitempty"`
	Cwd            string `json:"cwd,omitempty"`
	Stdin          string `json:"stdin,omitempty"`
	AsRoot         bool   `json:"as_root,omitempty"`
	TimeoutSeconds int    `json:"timeout_seconds,omitempty"`
	Path           string `json:"path,omitempty"`
	Content        string `json:"content,omitempty"`
	ContentBase64  string `json:"content_base64,omitempty"`
}

// Limits of the tool (the page enforces its own as well).
const (
	browserLinuxMaxCommand    = 32 << 10
	browserLinuxMaxPath       = 4096
	browserLinuxMaxStdin      = 1 << 20
	browserLinuxMaxFile       = 5 << 20
	browserLinuxMaxAnswer     = 8 << 20
	browserLinuxDefaultExec   = 60
	browserLinuxMaxExec       = 600
	browserLinuxFileTimeout   = 30 * time.Second
	browserLinuxMaxErrMessage = 500
)

const (
	browserLinuxNotOpen     = "The browser Linux is not open. Ask the user to open the app \"Linux (unkernel)\" in the AuraGo desktop."
	browserLinuxAgentOff    = "The switch \"Agent may control\" is off in the browser Linux. Ask the user to turn it on in the AuraGo applet of the Linux's top bar."
	browserLinuxNotRunning  = "The Linux in the browser is not running (it is stopped or still starting). Ask the user to start it."
	browserLinuxBusy        = "The browser Linux is already running 4 agent requests. Wait for them to finish."
	browserLinuxReplaced    = "The selected browser Linux page changed. Start a new agent run to select the current page."
	browserLinuxPageGone    = "The browser Linux page closed during the request."
	browserLinuxTimedOut    = "The browser Linux did not answer in time; the request was cancelled."
	browserLinuxTooLarge    = "The request or its answer is larger than the browser Linux allows (5 MiB per file)."
	browserLinuxCancelled   = "The request was cancelled before the browser Linux answered."
	browserLinuxUnreadable  = "The browser Linux sent an answer the tool could not read."
	browserLinuxCouldNotDo  = "The browser Linux could not do it: "
	browserLinuxBadOp       = "operation must be one of status, exec, read_file, write_file."
	browserLinuxBadTimeout  = "timeout_seconds must be 1 to 600."
	browserLinuxNeedCommand = "command is required for exec."
)

// browserLinuxExecArgs is what the page gets for exec.
type browserLinuxExecArgs struct {
	Command   string `json:"command"`
	Cwd       string `json:"cwd"`
	Stdin     string `json:"stdin"`
	AsRoot    bool   `json:"as_root"`
	TimeoutMS int64  `json:"timeout_ms"`
}

type browserLinuxReadArgs struct {
	Path   string `json:"path"`
	AsRoot bool   `json:"as_root"`
}

type browserLinuxWriteArgs struct {
	Path          string `json:"path"`
	ContentBase64 string `json:"content_base64"`
	AsRoot        bool   `json:"as_root"`
}

// browserLinuxExecOut is the exec answer; the small fields come first, so a clipped answer keeps them.
type browserLinuxExecOut struct {
	Status        string `json:"status"`
	ExitCode      *int   `json:"exit_code"`
	Signal        *int   `json:"signal"`
	TimedOut      bool   `json:"timed_out"`
	DurationMS    int64  `json:"duration_ms"`
	StdoutOmitted int64  `json:"stdout_omitted"`
	StderrOmitted int64  `json:"stderr_omitted"`
	Stderr        string `json:"stderr"`
	Stdout        string `json:"stdout"`
}

type browserLinuxReadOut struct {
	Status        string  `json:"status"`
	Path          string  `json:"path"`
	Size          int64   `json:"size"`
	Content       *string `json:"content,omitempty"`
	ContentBase64 *string `json:"content_base64,omitempty"`
}

type browserLinuxWriteOut struct {
	Status string `json:"status"`
	Path   string `json:"path"`
	Bytes  int64  `json:"bytes"`
}

type browserLinuxStatusOut struct {
	Status       string `json:"status"`
	PageOpen     bool   `json:"page_open"`
	Mode         string `json:"mode"`
	Distro       string `json:"distro"`
	AgentAllowed bool   `json:"agent_allowed"`
	Network      bool   `json:"network"`
	Running      bool   `json:"running"`
}

// ExecuteBrowserLinux runs one browser_linux operation and returns its JSON answer; ok is false for an error answer
// (ErrorJSON). The caller wraps the answer as untrusted external data: it carries output of the user's guest.
func ExecuteBrowserLinux(ctx context.Context, req BrowserLinuxRequest) (string, bool) {
	out, err := ExecuteBrowserLinuxForTarget(ctx, BrowserLinuxPageStatus().Target, req)
	return out, err == nil
}

// BrowserLinuxPageStatus snapshots the status and activation of the published bridge's active guest.
func BrowserLinuxPageStatus() unkernel.PageStatus {
	if bridge := publishedBrowserLinuxBridge(); bridge != nil {
		return bridge.Status()
	}
	return unkernel.PageStatus{}
}

// ExecuteBrowserLinuxForTarget uses the activation selected by the caller before any approval or wait.
func ExecuteBrowserLinuxForTarget(ctx context.Context, target unkernel.BridgeTarget, req BrowserLinuxRequest) (string, error) {
	op := strings.ToLower(strings.TrimSpace(req.Operation))
	var (
		method  string
		args    any
		timeout time.Duration
	)
	switch op {
	case "status":
		return browserLinuxStatus(target)
	case "exec":
		a, seconds, problem := browserLinuxExecRequest(req)
		if problem != "" {
			return browserLinuxRefusal(problem)
		}
		method, args, timeout = "exec", a, time.Duration(seconds)*time.Second
	case "read_file":
		if problem := browserLinuxCheckPath(req.Path, "read_file"); problem != "" {
			return browserLinuxRefusal(problem)
		}
		method, args, timeout = "read_file", browserLinuxReadArgs{Path: req.Path, AsRoot: req.AsRoot}, browserLinuxFileTimeout
	case "write_file":
		a, problem := browserLinuxWriteRequest(req)
		if problem != "" {
			return browserLinuxRefusal(problem)
		}
		method, args, timeout = "write_file", a, browserLinuxFileTimeout
	default:
		return browserLinuxRefusal(browserLinuxBadOp)
	}
	bridge := publishedBrowserLinuxBridge()
	if bridge == nil {
		err := unkernel.ErrNoPage
		if target != (unkernel.BridgeTarget{}) {
			err = unkernel.ErrPageReplaced
		}
		return ErrorJSON(browserLinuxErrorSentence(err)), err
	}
	raw, err := bridge.DoForTarget(ctx, target, method, args, timeout)
	if err != nil {
		return ErrorJSON(browserLinuxErrorSentence(err)), err
	}
	if len(raw) > browserLinuxMaxAnswer {
		return browserLinuxRefusal(browserLinuxTooLarge)
	}
	out, err := browserLinuxAnswer(method, raw)
	if err != nil {
		return browserLinuxRefusal(browserLinuxUnreadable)
	}
	return out, nil
}

func browserLinuxRefusal(message string) (string, error) {
	return ErrorJSON(message), errors.New(message)
}

func browserLinuxStatus(target unkernel.BridgeTarget) (string, error) {
	out := browserLinuxStatusOut{Status: "ok"}
	st := BrowserLinuxPageStatus()
	if target != st.Target {
		if target != (unkernel.BridgeTarget{}) {
			return ErrorJSON(browserLinuxReplaced), unkernel.ErrPageReplaced
		}
	} else {
		out.PageOpen, out.Mode, out.Distro = st.Open, st.Mode, st.Distro
		out.AgentAllowed, out.Network, out.Running = st.AgentAllowed, st.Network, st.Running
	}
	s, err := browserLinuxEncode(out)
	if err != nil {
		return browserLinuxRefusal(browserLinuxUnreadable)
	}
	return s, nil
}

func browserLinuxExecRequest(req BrowserLinuxRequest) (browserLinuxExecArgs, int, string) {
	switch {
	case strings.TrimSpace(req.Command) == "":
		return browserLinuxExecArgs{}, 0, browserLinuxNeedCommand
	case len(req.Command) > browserLinuxMaxCommand:
		return browserLinuxExecArgs{}, 0, "command is longer than 32 KiB."
	case strings.ContainsRune(req.Command, 0):
		return browserLinuxExecArgs{}, 0, "command must not contain NUL bytes."
	case len(req.Cwd) > browserLinuxMaxPath:
		return browserLinuxExecArgs{}, 0, "cwd is longer than 4096 bytes."
	case strings.ContainsRune(req.Cwd, 0):
		return browserLinuxExecArgs{}, 0, "cwd must not contain NUL bytes."
	case len(req.Stdin) > browserLinuxMaxStdin:
		return browserLinuxExecArgs{}, 0, "stdin is larger than 1 MiB."
	case req.TimeoutSeconds < 0:
		return browserLinuxExecArgs{}, 0, browserLinuxBadTimeout
	}
	seconds := req.TimeoutSeconds
	if seconds == 0 {
		seconds = browserLinuxDefaultExec
	}
	if seconds > browserLinuxMaxExec {
		seconds = browserLinuxMaxExec
	}
	return browserLinuxExecArgs{Command: req.Command, Cwd: req.Cwd, Stdin: req.Stdin, AsRoot: req.AsRoot, TimeoutMS: int64(seconds) * 1000}, seconds, ""
}

func browserLinuxCheckPath(path, op string) string {
	switch {
	case strings.TrimSpace(path) == "":
		return "path is required for " + op + "."
	case len(path) > browserLinuxMaxPath:
		return "path is longer than 4096 bytes."
	case strings.ContainsRune(path, 0):
		return "path must not contain NUL bytes."
	}
	return ""
}

// browserLinuxWriteRequest checks write_file and turns its content into base64, the only form on the wire.
func browserLinuxWriteRequest(req BrowserLinuxRequest) (browserLinuxWriteArgs, string) {
	if problem := browserLinuxCheckPath(req.Path, "write_file"); problem != "" {
		return browserLinuxWriteArgs{}, problem
	}
	if (req.Content == "") == (req.ContentBase64 == "") {
		return browserLinuxWriteArgs{}, "write_file needs exactly one of content or content_base64."
	}
	var data []byte
	if req.Content != "" {
		if len(req.Content) > browserLinuxMaxFile {
			return browserLinuxWriteArgs{}, browserLinuxTooLarge
		}
		data = []byte(req.Content)
	} else {
		if base64.StdEncoding.DecodedLen(len(req.ContentBase64)) > browserLinuxMaxFile+2 {
			return browserLinuxWriteArgs{}, browserLinuxTooLarge
		}
		decoded, err := base64.StdEncoding.DecodeString(req.ContentBase64)
		if err != nil {
			return browserLinuxWriteArgs{}, "content_base64 is not valid base64."
		}
		if len(decoded) > browserLinuxMaxFile {
			return browserLinuxWriteArgs{}, browserLinuxTooLarge
		}
		data = decoded
	}
	return browserLinuxWriteArgs{Path: req.Path, ContentBase64: base64.StdEncoding.EncodeToString(data), AsRoot: req.AsRoot}, ""
}

// browserLinuxAnswer re-encodes a page result in the tool's field order.
func browserLinuxAnswer(op string, raw json.RawMessage) (string, error) {
	switch op {
	case "exec":
		var out browserLinuxExecOut
		if err := json.Unmarshal(raw, &out); err != nil {
			return "", err
		}
		out.Status = "ok"
		return browserLinuxEncode(out)
	case "read_file":
		var out browserLinuxReadOut
		if err := json.Unmarshal(raw, &out); err != nil {
			return "", err
		}
		out.Status = "ok"
		return browserLinuxEncode(out)
	default:
		var out browserLinuxWriteOut
		if err := json.Unmarshal(raw, &out); err != nil {
			return "", err
		}
		out.Status = "ok"
		return browserLinuxEncode(out)
	}
}

func browserLinuxEncode(v any) (string, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return "", err
	}
	return string(bytes.TrimRight(buf.Bytes(), "\n")), nil
}

// browserLinuxErrorSentence turns a bridge error into the sentence the agent relays to the user.
func browserLinuxErrorSentence(err error) string {
	var pe *unkernel.PageError
	switch {
	case errors.Is(err, unkernel.ErrOutcomeUnknown):
		return "The browser Linux may have executed the action. Check the original guest before trying again."
	case errors.Is(err, unkernel.ErrNoPage):
		return browserLinuxNotOpen
	case errors.Is(err, unkernel.ErrAgentOff):
		return browserLinuxAgentOff
	case errors.Is(err, unkernel.ErrNotRunning):
		return browserLinuxNotRunning
	case errors.Is(err, unkernel.ErrBusy):
		return browserLinuxBusy
	case errors.Is(err, unkernel.ErrPageReplaced):
		return browserLinuxReplaced
	case errors.Is(err, unkernel.ErrPageGone):
		return browserLinuxPageGone
	case errors.Is(err, unkernel.ErrTimeout):
		return browserLinuxTimedOut
	case errors.Is(err, unkernel.ErrTooLarge):
		return browserLinuxTooLarge
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return browserLinuxCancelled
	case errors.As(err, &pe):
		message := pe.Message
		if message == "" {
			message = pe.Code
		}
		return browserLinuxCouldNotDo + browserLinuxCut(message, browserLinuxMaxErrMessage)
	}
	return browserLinuxCouldNotDo + browserLinuxCut(err.Error(), browserLinuxMaxErrMessage)
}

// browserLinuxCut shortens s to at most limit bytes without splitting a character.
func browserLinuxCut(s string, limit int) string {
	if len(s) <= limit {
		return s
	}
	for limit > 0 && !utf8.RuneStart(s[limit]) {
		limit--
	}
	return s[:limit]
}
