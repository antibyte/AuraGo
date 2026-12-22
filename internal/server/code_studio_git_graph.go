package server

import "net/http"

// Commit graph.

// handleGitGraph is GET /api/code-studio/git/graph.
func (h codeStudioHandlers) handleGitGraph(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}
