package server

import "net/http"

// Tools the workspace has.

// handleTools is GET /api/code-studio/tools.
func (h codeStudioHandlers) handleTools(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}
