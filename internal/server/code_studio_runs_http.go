package server

import (
	"net/http"
)

// runService returns the registry of this server.
func (h codeStudioHandlers) runService() (*codeStudioRuns, error) {
	service, err := h.server.openCodeStudioRuns()
	if err != nil {
		return nil, err
	}
	if runs, ok := service.(*codeStudioRuns); ok {
		return runs, nil
	}
	return nil, codeStudioProcessesMissing("Runs are not available.")
}

// runWorkspace returns the workspace whose runs the caller asks for. It does not open
// the workspace: looking at runs must not start the container.
func (h codeStudioHandlers) runWorkspace(r *http.Request) (string, error) {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return "", err
	}
	if workspace != codeStudioLocalWorkspaceID && !codeStudioRemoteCallerAllowed(h.server, r) {
		return "", codeStudioRemoteScopeError()
	}
	return workspace, nil
}

// handleRuns is GET /api/code-studio/runs (list) and POST (start).
func (h codeStudioHandlers) handleRuns(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		if h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) {
			h.startRun(w, r)
		}
		return
	}
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	workspace, err := h.runWorkspace(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	runs, err := h.runService()
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	writeJSON(w, map[string]interface{}{"runs": runs.List(workspace)})
}

func (h codeStudioHandlers) startRun(w http.ResponseWriter, r *http.Request) {
	var spec codeStudioRunSpec
	if err := decodeJSONRequest(w, r, &spec, h.server); err != nil {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_json", Message: "Invalid JSON"})
		return
	}
	// Before the backend, which starts the container.
	if _, err := checkCodeStudioRunSpec(spec); err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	runs, err := h.runService()
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	run, err := runs.Start(r.Context(), b, spec)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	writeCodeStudioRun(w, http.StatusCreated, run)
}

func writeCodeStudioRun(w http.ResponseWriter, status int, run codeStudioRun) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	writeJSON(w, run)
}

// handleRun is DELETE /api/code-studio/runs/{id}: forgets a finished run. Like stopping,
// it stays allowed after a switch to read-only.
func (h codeStudioHandlers) handleRun(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodDelete, desktopScopeWrite, desktopStop) {
		return
	}
	workspace, err := h.runWorkspace(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	runs, err := h.runService()
	if err == nil {
		err = runs.Forget(workspace, r.PathValue("id"))
	}
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleRunStop is POST /api/code-studio/runs/{id}/stop: ends the whole process group.
func (h codeStudioHandlers) handleRunStop(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopStop) {
		return
	}
	workspace, err := h.runWorkspace(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	runs, err := h.runService()
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	run, err := runs.Stop(workspace, r.PathValue("id"))
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	writeCodeStudioRun(w, http.StatusAccepted, run)
}
