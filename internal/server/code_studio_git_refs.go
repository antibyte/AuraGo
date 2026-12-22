package server

import "net/http"

// Undo of a commit, remotes, tags and conflict resolution.

// handleGitUndoCommit is POST /api/code-studio/git/undo-commit.
func (h codeStudioHandlers) handleGitUndoCommit(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleGitRemote is GET /api/code-studio/git/remote (list) and POST (add, set-url, remove).
func (h codeStudioHandlers) handleGitRemote(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
			writeCodeStudioNotAvailable(w)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleGitTag is GET /api/code-studio/git/tag (list) and POST (create, delete, push).
func (h codeStudioHandlers) handleGitTag(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
			writeCodeStudioNotAvailable(w)
		}
		return
	}
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleGitResolve is POST /api/code-studio/git/resolve: one conflicted file.
func (h codeStudioHandlers) handleGitResolve(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}
