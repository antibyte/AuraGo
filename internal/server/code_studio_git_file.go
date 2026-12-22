package server

import "net/http"

// Exact file content at a Git ref, and staging by content.

// handleGitFile is GET /api/code-studio/git/file?ref=&path=&known=.
func (h codeStudioHandlers) handleGitFile(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleGitStageContent is POST /api/code-studio/git/stage-content: the new index content of one file.
func (h codeStudioHandlers) handleGitStageContent(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}
