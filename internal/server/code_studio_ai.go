package server

import "net/http"

// AI routes of Code Studio. They need the write scope because every call costs money;
// review and pull request text change nothing and stay usable on a read-only desktop.

// handleAIComplete is POST /api/code-studio/ai/complete: ghost text at the cursor.
func (h codeStudioHandlers) handleAIComplete(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleAIEdit is POST /api/code-studio/ai/edit: rewrites one selection.
func (h codeStudioHandlers) handleAIEdit(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleAICommitMessage is POST /api/code-studio/ai/commit-message: a message for the staged diff.
func (h codeStudioHandlers) handleAICommitMessage(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleAIReview is POST /api/code-studio/ai/review: findings for a diff.
func (h codeStudioHandlers) handleAIReview(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleAIPullRequest is POST /api/code-studio/ai/pull-request: title, body and compare link.
func (h codeStudioHandlers) handleAIPullRequest(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}
