package server

import "net/http"

// New projects: templates and Git clone.

// handleProjects is POST /api/code-studio/projects: writes a template into a folder.
func (h codeStudioHandlers) handleProjects(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopWrite) {
		writeCodeStudioNotAvailable(w)
	}
}

// handleClone is POST /api/code-studio/clone: answers with a run that clones.
func (h codeStudioHandlers) handleClone(w http.ResponseWriter, r *http.Request) {
	if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) {
		writeCodeStudioNotAvailable(w)
	}
}
