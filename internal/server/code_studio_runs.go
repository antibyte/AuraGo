package server

import "net/http"

// Run service of Code Studio. The interface and the shutdown are in
// code_studio_run_service.go.

// newCodeStudioRunService creates the run service of s. nil means that this build has
// none; openCodeStudioRuns then answers not_available.
func newCodeStudioRunService(*Server) codeStudioRunService { return nil }

// handleRuns is GET /api/code-studio/runs (list) and POST (start).
func (h codeStudioHandlers) handleRuns(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) {
			writeCodeStudioNotAvailable(w)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleRun is DELETE /api/code-studio/runs/{id}: forgets a finished run. Like stopping,
// it stays allowed after a switch to read-only.
func (h codeStudioHandlers) handleRun(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodDelete, desktopScopeWrite, desktopStop) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleRunStop is POST /api/code-studio/runs/{id}/stop: ends the whole process group.
func (h codeStudioHandlers) handleRunStop(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopStop) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleRunStream is GET /api/code-studio/runs/{id}/stream?from=, a WebSocket.
func (h codeStudioHandlers) handleRunStream(w http.ResponseWriter, r *http.Request) {
	done, ok := h.permitSocket(w, r)
	if !ok {
		return
	}
	defer done()
	writeCodeStudioNotAvailable(w)
}
