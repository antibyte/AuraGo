package server

import "net/http"

// Local history of files, stored by internal/codehistory.

// handleHistory is GET /api/code-studio/history?path=: the versions of one file.
func (h codeStudioHandlers) handleHistory(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleHistoryVersion is GET /api/code-studio/history/{id}: the content of one version.
func (h codeStudioHandlers) handleHistoryVersion(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleHistoryRestore is POST /api/code-studio/history/restore.
func (h codeStudioHandlers) handleHistoryRestore(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}
