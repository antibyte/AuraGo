package server

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"sync"
	"time"
)

// Process seam of Code Studio: runs, debug adapters and port tunnels start their
// processes through codeStudioProcessBackend and find them again by their tag.

// codeStudioSessionEnv tags every process of one run, debug session or tunnel.
// Children inherit it, so ending and port detection find the whole group.
const codeStudioSessionEnv = "AURAGO_STUDIO_SESSION"

// codeStudioWorkspaceEnv names the workspace that started a program on an SSH host, where
// two workspaces can share one account.
const codeStudioWorkspaceEnv = "AURAGO_STUDIO_WORKSPACE"

type codeStudioProcessKind string

const (
	codeStudioProcessRun    codeStudioProcessKind = "run"
	codeStudioProcessDAP    codeStudioProcessKind = "dap"
	codeStudioProcessTunnel codeStudioProcessKind = "tun"
	codeStudioProcessAgent  codeStudioProcessKind = "agent" // a command of the agent
)

// codeStudioProcessTag is the value of AURAGO_STUDIO_SESSION: <boot>.<kind>.<nonce>.
// It is a name, not a secret: every process of the same user can read it.
type codeStudioProcessTag struct {
	Boot string // the server process that started it
	Kind codeStudioProcessKind
	// Nonce is 32 hex characters. The nonce of a run is its run ID, so a listening
	// port leads to its run without asking the run service.
	Nonce string
}

var codeStudioProcessTagPattern = regexp.MustCompile(`^([0-9a-f]{32})\.(run|dap|tun|agent)\.([0-9a-f]{32})$`)

// codeStudioBootID identifies this server process. Processes with another boot part
// were left behind by an earlier one.
var codeStudioBootID = sync.OnceValues(newContainerTerminalNonce)

func newCodeStudioProcessTag(kind codeStudioProcessKind) (codeStudioProcessTag, error) {
	switch kind {
	case codeStudioProcessRun, codeStudioProcessDAP, codeStudioProcessTunnel, codeStudioProcessAgent:
	default:
		return codeStudioProcessTag{}, fmt.Errorf("unknown code studio process kind %q", kind)
	}
	boot, err := codeStudioBootID()
	if err != nil {
		return codeStudioProcessTag{}, fmt.Errorf("create code studio boot id: %w", err)
	}
	nonce, err := newContainerTerminalNonce()
	if err != nil {
		return codeStudioProcessTag{}, fmt.Errorf("create code studio process tag: %w", err)
	}
	return codeStudioProcessTag{Boot: boot, Kind: kind, Nonce: nonce}, nil
}

// parseCodeStudioProcessTag reads the value of AURAGO_STUDIO_SESSION. Workspace code
// can set the variable itself, so anything but the exact format is refused.
func parseCodeStudioProcessTag(raw string) (codeStudioProcessTag, bool) {
	match := codeStudioProcessTagPattern.FindStringSubmatch(raw)
	if match == nil {
		return codeStudioProcessTag{}, false
	}
	return codeStudioProcessTag{Boot: match[1], Kind: codeStudioProcessKind(match[2]), Nonce: match[3]}, true
}

func (t codeStudioProcessTag) String() string {
	return t.Boot + "." + string(t.Kind) + "." + t.Nonce
}

// ThisBoot reports whether this server process created the tag.
func (t codeStudioProcessTag) ThisBoot() bool {
	boot, err := codeStudioBootID()
	return err == nil && t.Boot == boot
}

// codeStudioProcessBackend is a workspace that can start, find and end managed
// processes. It is separate from codeStudioBackend so that a backend without them
// still compiles; codeStudioProcessesOf asserts it.
type codeStudioProcessBackend interface {
	codeStudioBackend
	// StartManaged starts spec. ctx bounds the start only: the process outlives it
	// and ends through EndManaged.
	StartManaged(ctx context.Context, spec codeStudioProcessSpec) (codeStudioManaged, error)
	// EndManaged ends every process of the tag's group and returns what is left.
	EndManaged(ctx context.Context, tag string) (left codeStudioLeft, err error)
	// ListenPorts returns the listening TCP ports of the workspace, including those of
	// tunnels, debuggers and language servers; the caller filters them.
	ListenPorts(ctx context.Context) ([]codeStudioPort, error)
	// DialPort connects to a loopback port of the workspace and tries hosts in this order;
	// without them 127.0.0.1 and ::1. ctx bounds the start only, Close ends the connection.
	DialPort(ctx context.Context, port int, hosts ...string) (net.Conn, error)
	// DialSocket is DialPort for a Unix socket. An SSH host that forwards none answers with
	// codeStudioCodeNoSockets.
	DialSocket(ctx context.Context, path string) (net.Conn, error)
}

// codeStudioMayRun reports whether a program can run although its start has failed with err.
// The answer of the workspace can be missing, or the request had ended before it came. Such a
// program has no owner any more, so whoever wanted to start it has to end it by its tag.
func codeStudioMayRun(err error) bool {
	var coded *codeStudioRemoteError
	switch {
	case err == nil || errors.As(err, new(codeStudioSSHSessionOpenError)):
		return false
	case !errors.As(err, &coded):
		return true
	}
	switch coded.Code {
	case codeStudioCodeStartRefused, codeStudioCodeStartTimeout, codeStudioCodeCanceled, codeStudioCodeConnectionLost, codeStudioCodeSilent:
		return true
	}
	return false
}

// codeStudioStrayError is the failure of a program of which nobody knows whether it has ended.
// It can also begin a moment after somebody has looked for it.
type codeStudioStrayError struct{ error }

func (e codeStudioStrayError) Unwrap() error { return e.error }

// execCodeStudioOwned is b.Exec for a command that must not go on without its request. When
// the answer is missing, the command is ended before this returns.
func execCodeStudioOwned(ctx context.Context, b codeStudioBackend, argv []string, vcwd string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error) {
	processes, ok := b.(codeStudioProcessBackend)
	if !ok || len(argv) == 0 {
		return b.Exec(ctx, argv, vcwd, stdin, timeout)
	}
	tag, err := newCodeStudioProcessTag(codeStudioProcessDAP) // hidden in the list of ports
	if err != nil {
		return codeStudioExecResult{}, err
	}
	result, err := b.Exec(ctx, append([]string{"env", codeStudioSessionEnv + "=" + tag.String()}, argv...), vcwd, stdin, timeout)
	if codeStudioMayRun(err) || err == nil && result.ExitCode < 0 {
		endCodeStudioStream(processes, tag)
	}
	return result, err
}

type codeStudioProcessSpec struct {
	Argv []string
	Cwd  string   // virtual path below /workspace; "" is the workspace root
	Env  []string // NAME=value, added to the environment of the workspace
	TTY  bool
	// Cols and Rows are the first terminal size and count only with TTY.
	Cols, Rows int
	Tag        string // codeStudioProcessTag.String()
}

// codeStudioManaged is the transport of one managed process: Read is its output
// (with TTY the merged terminal stream), Write its input.
type codeStudioManaged interface {
	io.ReadWriteCloser // Close drops the transport, not the process
	CloseWrite() error
	Resize(ctx context.Context, cols, rows int) error
	Stderr() io.Reader // nil with TTY; otherwise the caller must drain it
	// Wait returns when the leading process has ended. A nil code means that the exit
	// code is unknown; it is never invented.
	Wait(ctx context.Context) (code *int, err error)
}

// codeStudioPort is one listening TCP port. Addresses are the bound addresses as text
// ("127.0.0.1", "::", ...).
type codeStudioPort struct {
	Port      int      `json:"port"`
	Addresses []string `json:"addresses"`
	PID       int      `json:"pid"`
	Process   string   `json:"process"`
	RunID     string   `json:"run_id,omitempty"`
	// DebugSession is the session of the program that is being debugged there, see
	// codeStudioDAPSessions.byTag. A port has a run, a debug session or neither.
	DebugSession string `json:"debug_session,omitempty"`

	Tag      string   `json:"-"` // raw AURAGO_STUDIO_SESSION of the listener, "" without one
	Hosts    []string `json:"-"` // loopback addresses that lead to it, best first; none if it takes no local connections
	Internal bool     `json:"-"` // of a tunnel, a debugger or a language server
}

// codeStudioProcessesOf returns the process side of a workspace, or a 501 error with
// the code not_available for one that cannot manage processes.
func codeStudioProcessesOf(b codeStudioBackend) (codeStudioProcessBackend, error) {
	if processes, ok := b.(codeStudioProcessBackend); ok {
		return processes, nil
	}
	return nil, &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable,
		Message: "This workspace cannot start processes.", Err: errCodeStudioUnsupported}
}
