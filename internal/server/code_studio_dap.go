package server

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"time"

	"aurago/internal/desktop"

	"github.com/gorilla/websocket"
)

// Debug adapter bridge of Code Studio. A page opens one WebSocket per debug session:
//
//	GET /api/code-studio/dap?adapter=go|python|node&session=<32 hex>&cwd=/workspace/<project>
//
// The bridge starts the debug adapter in the workspace and passes messages on, one DAP message
// per text frame. js-debug debugs every process of a program in a session of its own. For each
// the page opens one more socket with a new session and parent=<the session whose socket
// carried the startDebugging request>. The bridge adds nothing to the protocol but answers to
// requests it refuses and "output" events that tell what went wrong; all of them have "seq":0.
//
// The parts of code_studio_dap_*.go: sessions counts the sessions, session starts and ends one,
// adapters has the start scripts, children adds the processes of js-debug, relay is a way to it
// over its own input and output, page is the socket, link moves the messages, rules decides what
// may pass, paths translates the paths of an SSH workspace, and sources remembers the files
// outside of it that the adapter has named.

const (
	codeStudioDAPMessageLimit = 8 << 20
	codeStudioDAPMaxTime      = 4 * time.Hour
	codeStudioDAPCloseWait    = 3 * time.Second

	// The close codes are those of the language servers. codeStudioSocket has its own.
	codeStudioDAPCloseMissing     = codeStudioLSPCloseNotInstalled
	codeStudioDAPCloseLimit       = codeStudioLSPCloseTooMany
	codeStudioDAPCloseStartFailed = codeStudioLSPCloseStartFailed
)

// codeStudioDAPEnd is how a socket ends. It is the cause of a canceled context too. The code
// and the reason, in English, go to the page before the close frame; an end without a code
// needs no explanation.
type codeStudioDAPEnd struct {
	Close  int
	Code   string
	Reason string
	Tool   string // that is missing
	Detail string // what the workspace printed
	// Refused is why Tool was not started although it is there. A pointer: ends are compared.
	Refused *codeStudioDebugDoubt
}

func (e codeStudioDAPEnd) Error() string { return e.Reason }

// wholePage reports whether the end holds for all sockets of the page: they belong to one
// browser and one login.
func (e codeStudioDAPEnd) wholePage() bool {
	return e == codeStudioDAPNoAccess || e == codeStudioDAPPageLost
}

var (
	codeStudioDAPOver     = codeStudioDAPEnd{Close: websocket.CloseNormalClosure, Reason: "debug session ended"}
	codeStudioDAPPageGone = codeStudioDAPEnd{Close: websocket.CloseGoingAway, Reason: "the page has left"}
	codeStudioDAPPageLost = codeStudioDAPEnd{Close: websocket.CloseGoingAway, Reason: "the page does not answer"}
	codeStudioDAPShutdown = codeStudioDAPEnd{Close: websocket.CloseGoingAway, Code: codeStudioRunCauseShutdown,
		Reason: "The debugger was ended because AuraGo is shutting down."}
	// codeStudioSocket tells the page more about it.
	codeStudioDAPNoAccess = codeStudioDAPEnd{Close: websocket.CloseNormalClosure, Reason: "the access has ended"}
	codeStudioDAPTimeout  = codeStudioDAPEnd{Close: websocket.ClosePolicyViolation, Code: codeStudioRunCauseTime,
		Reason: "The debugger was ended because it ran for 4 hours."}
)

// codeStudioDAPCause tells why ctx has ended.
func (s *Server) codeStudioDAPCause(ctx context.Context) codeStudioDAPEnd {
	cause := context.Cause(ctx)
	var end codeStudioDAPEnd
	switch {
	case errors.As(cause, &end):
		return end
	case errors.Is(cause, context.DeadlineExceeded):
		return codeStudioDAPTimeout
	case s.integrationCtx != nil && s.integrationCtx.Err() != nil:
		return codeStudioDAPShutdown
	}
	return codeStudioDAPNoAccess
}

// codeStudioDAPStartFailure tells the page why there is no debugger.
func codeStudioDAPStartFailure(err error) codeStudioDAPEnd {
	end := codeStudioDAPEnd{Close: codeStudioDAPCloseStartFailed, Code: "debugger_start_failed", Reason: "The debugger could not be started."}
	if errors.As(err, &end) {
		return end
	}
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) {
		end.Code, end.Reason = coded.Code, coded.Message
		if coded.Status == http.StatusTooManyRequests {
			end.Close = codeStudioDAPCloseLimit
		}
	}
	var missing codeStudioDAPMissingTool
	if errors.As(err, &missing) {
		end.Close, end.Tool = codeStudioDAPCloseMissing, missing.Tool
	}
	var unsafe codeStudioDAPUnsafeTool
	if errors.As(err, &unsafe) {
		end.Close, end.Tool, end.Refused = codeStudioDAPCloseMissing, unsafe.Tool, unsafe.Doubt
	}
	var refusal *codeStudioStartRefusal
	if errors.As(err, &refusal) {
		end.Detail = refusal.Detail
	}
	return end
}

type codeStudioDAPRequest struct {
	adapter codeStudioDAPAdapter
	session string
	parent  string // "" for the session that starts the program
	cwd     string // the folder the adapter starts in; Delve builds from there
}

var codeStudioDAPSessionID = regexp.MustCompile(`^[0-9a-f]{32}$`)

func codeStudioDAPRequestOf(r *http.Request) (codeStudioDAPRequest, error) {
	query := r.URL.Query()
	adapter, known := codeStudioDAPAdapters[query.Get("adapter")]
	request := codeStudioDAPRequest{adapter: adapter, session: query.Get("session"), parent: query.Get("parent")}
	switch {
	case !known:
		return request, codeStudioInvalidRequest("adapter must be go, python or node.")
	case !codeStudioDAPSessionID.MatchString(request.session):
		return request, codeStudioInvalidRequest("session must be 32 lowercase hex characters.")
	case request.parent != "" && !codeStudioDAPSessionID.MatchString(request.parent):
		return request, codeStudioInvalidRequest("parent must be 32 lowercase hex characters.")
	}
	var err error
	if request.cwd, err = sanitizeCodeStudioPath(query.Get("cwd")); err != nil {
		return request, errCodeStudioInvalidPath
	}
	return request, nil
}

// codeStudioDAPUpgrader reads with a buffer of its own. With that of the HTTP server a lost
// connection ends the context of the request, just as the end of the access does.
var codeStudioDAPUpgrader = websocket.Upgrader{CheckOrigin: desktop.SameHostWebSocketOrigin, Error: refuseCodeStudioUpgrade, ReadBufferSize: 4096}

// handleDAP is GET /api/code-studio/dap. A browser cannot read the answer to a refused
// upgrade, so whatever a user can act on is told on the open socket.
func (h codeStudioHandlers) handleDAP(w http.ResponseWriter, r *http.Request) {
	done, ok := h.permitSocket(w, r)
	if !ok {
		return
	}
	defer done()
	request, err := codeStudioDAPRequestOf(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	b, err := h.backendFor(r)
	var coded *codeStudioRemoteError
	if errors.As(err, &coded) && coded.Status < http.StatusConflict { // not allowed, or no such workspace
		writeCodeStudioBackendError(w, err)
		return
	}
	conn, upgradeErr := codeStudioDAPUpgrader.Upgrade(w, r, nil)
	if upgradeErr != nil {
		return
	}
	page := h.server.openCodeStudioDAPPage(r.Context(), conn)
	switch {
	case err != nil:
		h.codeStudioLogger().Warn("Code Studio could not open the workspace for a debugger", "adapter", request.adapter.name, "error", err)
		page.end(codeStudioDAPStartFailure(err))
	case request.parent != "":
		page.end(h.server.joinCodeStudioDebugger(page, b, request))
	default:
		page.end(h.server.debugCodeStudioProgram(page, b, request))
	}
}
