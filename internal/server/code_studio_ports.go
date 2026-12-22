package server

import "net/http"

// Listening ports of the workspace and their isolated addresses.

// handlePorts is GET /api/code-studio/ports.
func (h codeStudioHandlers) handlePorts(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handlePortOpen is POST /api/code-studio/ports/{port}/open: an isolated address for one port.
func (h codeStudioHandlers) handlePortOpen(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) {
		writeCodeStudioNotAvailable(w)
	}
}
