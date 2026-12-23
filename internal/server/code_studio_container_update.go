package server

import (
	"context"
	"errors"
	"net/http"
	"sync"
	"time"

	"aurago/internal/desktop"
)

// Renewing the container of the local workspace when the user asks for it. The steps are in
// internal/desktop/code_container_update.go. This file admits the update, answers at once
// and keeps what GET /status shows of it.

// codeStudioUpdateMaxTime bounds the download of the image, which has several gigabytes.
const codeStudioUpdateMaxTime = 30 * time.Minute

const (
	codeStudioUpdateDone   = "done"
	codeStudioUpdateFailed = "failed"
)

// codeStudioContainerUpdate is the running or the last update as the page sees it. While it
// runs, State is one of the phases of internal/desktop.
type codeStudioContainerUpdate struct {
	State string `json:"state"`
	// Code says which step of a failed update failed.
	Code string `json:"code,omitempty"`
	// MessageCode says what the update has left behind, also after a failure.
	MessageCode string     `json:"message_code,omitempty"`
	StartedAt   time.Time  `json:"started_at"`
	EndedAt     *time.Time `json:"ended_at"`
}

type codeStudioContainerUpdates struct {
	mu   sync.Mutex
	last *codeStudioContainerUpdate // replaced, never changed
}

func (u *codeStudioContainerUpdates) get() *codeStudioContainerUpdate {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.last
}

// begin returns nil while an update runs.
func (u *codeStudioContainerUpdates) begin() *codeStudioContainerUpdate {
	u.mu.Lock()
	defer u.mu.Unlock()
	if u.last != nil && u.last.EndedAt == nil {
		return nil
	}
	u.last = &codeStudioContainerUpdate{State: desktop.CodeUpdateLoading, StartedAt: time.Now().UTC()}
	return u.last
}

func (u *codeStudioContainerUpdates) change(change func(*codeStudioContainerUpdate)) {
	u.mu.Lock()
	defer u.mu.Unlock()
	next := *u.last
	change(&next)
	u.last = &next
}

func (h codeStudioHandlers) handleContainerUpdate(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeAdmin, desktopWrite) {
		return
	}
	update, err := h.startContainerUpdate(r)
	if err != nil {
		h.writeProjectError(w, r, err)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	writeJSON(w, map[string]any{"update": update})
}

func (h codeStudioHandlers) startContainerUpdate(r *http.Request) (*codeStudioContainerUpdate, error) {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return nil, err
	}
	if workspace != codeStudioLocalWorkspaceID {
		return nil, codeStudioProjectError(http.StatusConflict, "local_only", "Only the local workspace runs in a container of AuraGo.")
	}
	svc, _, err := h.server.getDesktopService(r.Context())
	if err != nil {
		return nil, codeStudioUnavailableError{err}
	}
	// Changed settings and the shutdown end the update as long as it has ended nothing.
	allowed, cancel, err := h.server.beginCodeStudioProcesses(nil, codeStudioUpdateMaxTime)
	if err != nil {
		return nil, err
	}
	ctx, release, err := h.server.admitDockerBackground(allowed, svc.Config().DockerHost)
	if err != nil {
		cancel()
		return nil, err
	}
	update := h.server.codeStudioUpdates.begin()
	if update == nil {
		release()
		cancel()
		return nil, codeStudioProjectError(http.StatusConflict, "container_busy", "The container is already being renewed.")
	}
	go func() {
		defer cancel()
		defer release()
		h.server.renewCodeStudioContainer(ctx, svc.CodeContainer())
	}()
	return update, nil
}

func (s *Server) renewCodeStudioContainer(ctx context.Context, container *desktop.CodeContainerService) {
	left, err := container.Update(ctx, func(phase string) {
		s.codeStudioUpdates.change(func(update *codeStudioContainerUpdate) { update.State = phase })
	})
	s.codeStudioUpdates.change(func(update *codeStudioContainerUpdate) {
		now := time.Now().UTC()
		update.State, update.MessageCode, update.EndedAt = codeStudioUpdateDone, left, &now
		var failed *desktop.CodeContainerUpdateError
		if errors.As(err, &failed) {
			update.State, update.Code = codeStudioUpdateFailed, failed.Code
		}
	})
	if s.Logger == nil {
		return
	}
	if err != nil {
		s.Logger.Warn("Code Studio container was not renewed", "result", left, "error", codeStudioGitScrub(err.Error()))
		return
	}
	s.Logger.Info("Code Studio container update finished", "result", left)
}
