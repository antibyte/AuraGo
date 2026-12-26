package server

import (
	"net/http"

	"aurago/internal/desktop"
)

// Renewing the container of the local workspace when the user asks for it. The steps are in
// internal/desktop/code_container_update.go.

func (h codeStudioHandlers) handleContainerUpdate(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeAdmin, desktopWrite) {
		return
	}
	container, host, err := h.localContainer(r)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	update, err := h.server.startContainerJob(codeStudioJobUpdate, desktop.CodeUpdateLoading, desktopWrite, host, container.Update)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	writeJSON(w, map[string]any{"update": update})
}
