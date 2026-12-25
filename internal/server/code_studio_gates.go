package server

import (
	"context"
	"net/http"

	"aurago/internal/desktop"
)

// Gates shared by the Code Studio routes for AI, runs, ports, debugging, tools,
// projects, history, checkpoints and the Git additions.

const codeStudioCodeNotAvailable = "not_available"

// permit answers 401, 403 or 405 unless the caller holds scope, the desktop policy
// allows op, the request uses method and Code Studio is switched on. Stopping stays
// allowed. The operation is named here because requirePermission derives it from the path
// and would treat a run as a plain write.
func (h codeStudioHandlers) permit(w http.ResponseWriter, r *http.Request, method, scope string, op desktopOperation) bool {
	if !requireDesktopOperation(h.server, w, r, scope, op) || !requireCodeStudioMethod(w, r, method) {
		return false
	}
	if op != desktopStop && !h.requireCodeStudioOn(w) {
		return false
	}
	h.server.admitCodeStudioRequest(r, op)
	return true
}

func (h codeStudioHandlers) requireCodeStudioOn(w http.ResponseWriter) bool {
	if err := h.server.codeStudioOn(); err != nil {
		writeCodeStudioBackendError(w, err)
		return false
	}
	return true
}

func requireCodeStudioMethod(w http.ResponseWriter, r *http.Request, method string) bool {
	if r.Method == method {
		return true
	}
	w.Header().Set("Allow", method)
	writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusMethodNotAllowed,
		Code: "method_not_allowed", Message: "Method not allowed"})
	return false
}

// permitSocket is the gate of every WebSocket that reaches a process. Its order is
// permission, read-only, Docker admission (local workspace only), session, origin,
// method, access. Backend, container lease and upgrade follow in the
// handler, which wraps the connection with newCodeStudioSocket. The caller must run done
// when the socket ends. The request context ends with the access and with the admission.
func (h codeStudioHandlers) permitSocket(w http.ResponseWriter, r *http.Request) (done context.CancelFunc, ok bool) {
	if !requireDesktopOperation(h.server, w, r, desktopScopeWrite, desktopExecute) || h.rejectReadOnly(w) {
		return nil, false
	}
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return nil, false
	}
	release := func() {}
	if workspace == codeStudioLocalWorkspaceID {
		var admitted bool
		if release, admitted = h.server.admitDockerTerminal(w, r); !admitted {
			return nil, false
		}
	}
	switch {
	case !h.isAuthenticated(r):
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusUnauthorized,
			Code: "unauthorized", Message: "unauthorized"})
	case !desktop.SameHostWebSocketOrigin(r):
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusForbidden,
			Code: "forbidden_origin", Message: "forbidden websocket origin"})
	case requireCodeStudioMethod(w, r, http.MethodGet):
		access := h.server.codeStudioAccessOf(r, workspace)
		if refused := access.refusal(); refused != nil {
			writeCodeStudioRemoteError(w, refused)
			break
		}
		ctx, leave := access.hold(r.Context())
		*r = *r.WithContext(ctx)
		return func() { leave(); release() }, true
	}
	release()
	return nil, false
}

// writeCodeStudioNotAvailable is the answer of a route whose function this build does
// not contain.
func writeCodeStudioNotAvailable(w http.ResponseWriter) {
	writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusNotImplemented,
		Code: codeStudioCodeNotAvailable, Message: "This function is not available."})
}
