package server

import (
	"context"
	"errors"
	"net/http"

	"aurago/internal/desktop"
)

// Getting the container of the local workspace ready. Whoever only reads may start the one
// that is there. Everything else that uses the workspace may create it, too. It is replaced
// only here, after the user has agreed. The steps are in internal/desktop/code_container_open.go.

// Why the workspace cannot be used yet. After the first one the page sends POST /start; after
// the second one it asks the user before it does so with "replace": true.
const (
	codeStudioContainerNotRunning = "container_not_running"
	codeStudioReplaceNeeded       = "container_replace_needed"
)

// codeStudioStartNeeded is the answer to a request that must not do itself what is needed.
// reason is one of internal/desktop.
func codeStudioStartNeeded(reason string) error {
	refusal := &codeStudioRemoteError{Status: http.StatusConflict, Code: codeStudioContainerNotRunning, Reason: reason,
		Message: "The workspace container is not running."}
	switch reason {
	case desktop.CodeContainerBusy:
		refusal.Message = "The workspace container is just being started, stopped or renewed. Try again in a moment."
	case desktop.CodeContainerFolder:
		refusal.Code, refusal.Message = codeStudioReplaceNeeded, "The workspace container uses another folder and has to be replaced."
	case desktop.CodeContainerNetwork:
		refusal.Code, refusal.Message = codeStudioReplaceNeeded, "The network access of the workspace container does not match the settings. It has to be replaced."
	}
	return refusal
}

// codeStudioContainerError gives an error of the container service the code and the sentence
// for the page. What Docker said stays inside for the log.
func codeStudioContainerError(err error) error {
	var notReady *desktop.CodeContainerNotReadyError
	var failed *desktop.CodeContainerUpdateError
	switch {
	case errors.As(err, &notReady):
		return codeStudioStartNeeded(notReady.Reason)
	case errors.As(err, &failed):
		message := "The workspace container could not be started."
		switch failed.Code {
		case "image_pull_failed":
			message = "The image of the workspace container could not be loaded."
		case "container_inspect_failed":
			message = "Docker did not say which containers there are."
		}
		return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: failed.Code, Message: message, Err: err}
	}
	return codeStudioUnavailableError{err}
}

// codeStudioMayCreate reports whether r may create the container: when it is more than a
// question. A socket only counts behind permitSocket, because every page can open one to
// any address.
func codeStudioMayCreate(r *http.Request) bool {
	_, socket := r.Context().Value(codeStudioAccessKey{}).(*codeStudioAccess)
	return socket || desktopMethodOperation(r.Method) != desktopRead
}

// handleStart is POST /api/code-studio/start. Opening the workspace changes none of its
// files, so a read-only desktop allows it. Replacing the container ends its programs and
// loses everything outside /workspace, so that needs the same rights as an update.
func (h codeStudioHandlers) handleStart(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopRead) {
		return
	}
	var body struct {
		Replace bool `json:"replace"`
	}
	if err := decodeOptionalJSONRequest(w, r, &body, h.server); err != nil {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_json", Message: "Invalid JSON"})
		return
	}
	if body.Replace && !requireDesktopOperation(h.server, w, r, desktopScopeAdmin, desktopWrite) {
		return
	}
	job, err := h.startContainer(r, body.Replace)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if job != nil {
		w.WriteHeader(http.StatusAccepted)
	}
	writeJSON(w, map[string]any{"status": "ok", "running": job == nil, "start": job})
}

// startContainer returns no job when the container runs. One that is only stopped starts
// within the request; nothing has to be loaded for it.
func (h codeStudioHandlers) startContainer(r *http.Request, replace bool) (*codeStudioContainerJob, error) {
	container, host, err := h.localContainer(r)
	if err != nil {
		return nil, err
	}
	ctx, release, err := h.server.admitDockerBackground(r.Context(), host)
	if err != nil {
		return nil, err
	}
	defer release()
	status := container.Status(ctx)
	if status.Error != "" {
		return nil, codeStudioContainerError(&desktop.CodeContainerUpdateError{Code: "container_inspect_failed", Err: errors.New(status.Error)})
	}
	op := desktopRead
	if replace {
		op = desktopWrite
	}
	switch status.StartNeeded {
	case "", desktop.CodeContainerStopped:
		if _, err := container.EnsureContainer(ctx); err != nil {
			return nil, codeStudioContainerError(err)
		}
		return nil, nil
	case desktop.CodeContainerFolder, desktop.CodeContainerNetwork:
		if !replace {
			return nil, codeStudioStartNeeded(status.StartNeeded)
		}
	}
	return h.server.startContainerJob(codeStudioJobStart, desktop.CodeUpdateStarting, op, host, func(ctx context.Context, phase func(string)) (string, error) {
		return container.Start(ctx, replace, phase)
	})
}
