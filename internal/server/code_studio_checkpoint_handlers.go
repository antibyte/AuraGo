package server

import "net/http"

// Agent checkpoints, stored by internal/codehistory.

// handleCheckpoints is POST /api/code-studio/checkpoints: opens a checkpoint for one agent turn.
func (h codeStudioHandlers) handleCheckpoints(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleCheckpoint is GET /api/code-studio/checkpoints/{id}[?path=] and DELETE (keep the
// changes).
func (h codeStudioHandlers) handleCheckpoint(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodDelete {
		if h.permit(w, r, http.MethodDelete, desktopScopeWrite, desktopWrite) {
			writeCodeStudioNotAvailable(w)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleCheckpointRestore is POST /api/code-studio/checkpoints/{id}/restore.
func (h codeStudioHandlers) handleCheckpointRestore(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}
