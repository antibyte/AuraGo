package desktop

import (
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"time"
)

// Renewing the container of Code Studio with the current image. Everything outside
// /workspace is lost, so it happens only when the user asks for it. The same holds for a
// container that no longer fits the settings (code_container_open.go).

const (
	codeUpdateSessionWait = 5 * time.Second
	codeUpdateLimit       = 5 * time.Minute
)

// The phases of an update or a start, as the page shows them.
const (
	CodeUpdateLoading  = "loading"  // the image comes; everything still works
	CodeUpdateEnding   = "ending"   // programs, terminals and the old container end
	CodeUpdateStarting = "starting" // the new container comes
)

// What an update has left behind.
const (
	CodeWorkspaceRenewed   = "workspace_renewed"   // the new container runs
	CodeWorkspaceCurrent   = "image_current"       // the container had this image already
	CodeWorkspaceUnchanged = "workspace_unchanged" // it failed before anything ended
	CodeWorkspaceRestored  = "workspace_restored"  // programs ended, a container with the old image runs
	CodeWorkspaceStopped   = "workspace_stopped"   // nothing runs, the next request starts the container
)

// ErrCodeImageNotInRegistry means that no registry offers an image to this host, so that
// asking again changes nothing.
var ErrCodeImageNotInRegistry = errors.New("no registry offers this image")

// ErrCodeDockerUnclear means that Docker did not say whether an image is on this host. That
// is no trouble with loading one.
var ErrCodeDockerUnclear = errors.New("docker gave no clear answer")

// codeImageFailure is the code for a failure of whoever wants an image on this host.
func codeImageFailure(err error) string {
	if errors.Is(err, ErrCodeDockerUnclear) {
		return "container_inspect_failed"
	}
	return "image_pull_failed"
}

// CodeContainerUpdater is what a Docker backend needs to renew the container.
type CodeContainerUpdater interface {
	CodeContainerImages
	// PullImage asks the registry even when the host has an image with this name.
	PullImage(ctx context.Context, name string) error
	// RemoveContainer removes the container with exactly this full ID. It refuses a name,
	// a short ID and a running container, and it leaves volumes alone.
	RemoveContainer(ctx context.Context, id string) error
}

// CodeContainerUpdateError says which step of an update or a start failed and what there is now.
type CodeContainerUpdateError struct {
	Code string
	Left string
	Err  error
}

func (e *CodeContainerUpdateError) Error() string { return e.Code + ": " + e.Err.Error() }
func (e *CodeContainerUpdateError) Unwrap() error { return e.Err }

func codeUpdateFailed(code, left string, err error) (string, error) {
	return left, &CodeContainerUpdateError{Code: code, Left: left, Err: err}
}

// codeUpdateNotBegun is an update that ended before it touched the container.
func codeUpdateNotBegun(ctx context.Context, code string, err error) (string, error) {
	if errors.Is(ctx.Err(), context.Canceled) { // the settings changed or the server stops
		code = "update_canceled"
	}
	return codeUpdateFailed(code, CodeWorkspaceUnchanged, err)
}

// Update loads the image and replaces the container if it has another one. phase hears
// about each step. ctx can break it off until the first program is ended; after that the
// update finishes or goes back. Settings that do not allow the container any more cancel it
// at every point; others are for the next container. The error is a CodeContainerUpdateError.
func (s *CodeContainerService) Update(ctx context.Context, phase func(string)) (string, error) {
	if s.HasLetGo() {
		return codeUpdateLetGo("update_canceled", nil)
	}
	s.asked.Store(true)
	ctx, done := s.whileInCharge(ctx)
	defer done()
	left, err := s.update(ctx, s.settings(), phase)
	if s.HasLetGo() {
		return codeUpdateLetGo("update_canceled", err)
	}
	return left, err
}

// codeUpdateLetGo is the result of a job whose container the settings have forbidden
// meanwhile. Whatever ran stops, and what the job was about to bring does not come.
func codeUpdateLetGo(code string, err error) (string, error) {
	return codeUpdateFailed(code, CodeWorkspaceStopped, errors.Join(errCodeContainerLetGo, err))
}

func (s *CodeContainerService) update(ctx context.Context, cfg CodeStudioConfig, phase func(string)) (string, error) {
	s.mu.RLock()
	docker, ok := s.docker.(CodeContainerUpdater)
	s.mu.RUnlock()
	name := codeStudioImage(cfg)
	if !ok {
		return codeUpdateFailed("image_pull_failed", CodeWorkspaceUnchanged, errors.New("the Docker backend cannot load images"))
	}
	phase(CodeUpdateLoading)
	pullErr := docker.PullImage(ctx, name)
	if pullErr != nil && !errors.Is(pullErr, ErrCodeImageNotInRegistry) {
		return codeUpdateNotBegun(ctx, "image_pull_failed", pullErr)
	}
	// An image that the owner built or loaded here is as good as one from a registry.
	image, found, err := docker.LocalImage(ctx, name)
	if err == nil && (!found || image.ID == "") {
		err = fmt.Errorf("image %s is not on this host", name)
	}
	if err != nil {
		return codeUpdateNotBegun(ctx, codeImageFailure(err), errors.Join(pullErr, err))
	}

	s.watched.Add(1) // before the lock, so that nobody who asks for the status waits for it
	defer s.watched.Add(-1)
	unlock, err := s.change(ctx, 0)
	if err != nil {
		return codeUpdateNotBegun(ctx, "container_stop_failed", err)
	}
	defer unlock()
	old, err := s.namedContainerLocked(ctx)
	if err == nil {
		err = ctx.Err()
	}
	if err != nil {
		return codeUpdateNotBegun(ctx, "container_inspect_failed", err)
	}
	if old.ImageID == image.ID {
		if pullErr != nil { // nobody knows whether there is a newer one
			return codeUpdateNotBegun(ctx, "image_pull_failed", pullErr)
		}
		return CodeWorkspaceCurrent, nil
	}
	return s.renewContainerLocked(ctx, docker, cfg, name, old, phase)
}

// renewContainerLocked replaces old, or starts the first container when old is empty.
func (s *CodeContainerService) renewContainerLocked(ctx context.Context, docker CodeContainerUpdater, cfg CodeStudioConfig, image string, old CodeDockerInspect, phase func(string)) (string, error) {
	if old.ID == "" {
		phase(CodeUpdateStarting)
		id, err := s.createCheckedContainerLocked(ctx, cfg, image)
		if err != nil {
			return codeUpdateFailed("container_start_failed", CodeWorkspaceStopped, err)
		}
		s.markRunning(id)
		return CodeWorkspaceRenewed, nil
	}
	ctx, done := s.toTheEnd(ctx)
	defer done()
	if left, err := s.endContainerLocked(ctx, docker, old, phase); err != nil {
		return left, err
	}
	phase(CodeUpdateStarting)
	id, err := s.createCheckedContainerLocked(ctx, cfg, image)
	if err != nil {
		return codeUpdateFailed("container_start_failed", s.restoreContainerLocked(ctx, cfg, old.ImageID), err)
	}
	s.markRunning(id)
	return CodeWorkspaceRenewed, nil
}

// endContainerLocked ends the programs of old and removes it, but not its volumes. With an
// error it returns what there is now.
func (s *CodeContainerService) endContainerLocked(ctx context.Context, docker CodeContainerUpdater, old CodeDockerInspect, phase func(string)) (string, error) {
	// Docker would make an empty folder in place of a missing one.
	if info, err := os.Stat(s.cfg.WorkspaceDir); err != nil || !info.IsDir() {
		return codeUpdateFailed("workspace_missing", CodeWorkspaceUnchanged, errors.Join(errors.New("the workspace folder is not there"), err))
	}
	phase(CodeUpdateEnding)
	if old.State.Running {
		if err := s.docker.ContainerAction(ctx, old.ID, "stop"); err != nil {
			now, inspectErr := s.docker.InspectContainer(ctx, old.ID)
			if inspectErr != nil {
				s.setState(StateStopped) // the next request looks again
				return codeUpdateFailed("container_stop_failed", CodeWorkspaceStopped, errors.Join(err, inspectErr))
			}
			if now.State.Running {
				return codeUpdateFailed("container_stop_failed", CodeWorkspaceUnchanged, err)
			}
		}
	}
	s.setState(StateStarting)
	s.waitForSessionsLocked()
	if err := docker.RemoveContainer(ctx, old.ID); err != nil {
		if left, findErr := s.namedContainerLocked(ctx); findErr != nil || left.ID != "" {
			s.setState(StateStopped)
			return codeUpdateFailed("container_remove_failed", CodeWorkspaceStopped, errors.Join(err, findErr))
		}
	}
	return "", nil
}

// namedContainerLocked returns the container with exactly the name of Code Studio, looked
// at under its full ID, or an empty value when there is none.
func (s *CodeContainerService) namedContainerLocked(ctx context.Context) (CodeDockerInspect, error) {
	containers, err := s.docker.ListContainers(ctx, true)
	if err != nil {
		return CodeDockerInspect{}, fmt.Errorf("list docker containers: %w", err)
	}
	at := slices.IndexFunc(containers, func(container CodeDockerContainer) bool {
		return slices.ContainsFunc(container.Names, func(name string) bool { return strings.TrimPrefix(name, "/") == codeContainerName })
	})
	if at < 0 {
		return CodeDockerInspect{}, nil
	}
	found, err := s.docker.InspectContainer(ctx, containers[at].ID)
	if err != nil {
		return CodeDockerInspect{}, fmt.Errorf("inspect code studio container: %w", err)
	}
	if found.ID == "" || !strings.HasPrefix(found.ID, containers[at].ID) || strings.TrimPrefix(found.Name, "/") != codeContainerName || found.ImageID == "" {
		return CodeDockerInspect{}, errors.New("docker answered with another container")
	}
	return found, nil
}

// waitForSessionsLocked gives the runs and terminals of the stopped container a moment to
// see that it has stopped. Without it they would find no container and could not say why
// they ended.
func (s *CodeContainerService) waitForSessionsLocked() {
	for end := time.Now().Add(codeUpdateSessionWait); time.Now().Before(end); time.Sleep(50 * time.Millisecond) {
		s.mu.RLock()
		active := s.activeSessions
		s.mu.RUnlock()
		if active <= 0 {
			return
		}
	}
}

// createCheckedContainerLocked starts a new container and looks whether it can be used. It
// adds no examples to the workspace. With an error it returns the ID of what it created.
func (s *CodeContainerService) createCheckedContainerLocked(ctx context.Context, cfg CodeStudioConfig, image string) (string, error) {
	id, err := s.createCodeStudioContainerLocked(ctx, cfg, image)
	if err != nil {
		return id, err
	}
	missing, err := s.defaultContainerRuntimeMissingLocked(ctx, cfg, id)
	if err == nil && missing {
		err = errors.New("the image lacks programs that code studio needs")
	}
	if err == nil {
		err = repairCodeStudioContainerWorkspace(ctx, s.docker, id)
	}
	return id, err
}

// restoreContainerLocked replaces the container that did not start with one of the old
// image, which is still on the host. It returns what is there afterwards.
func (s *CodeContainerService) restoreContainerLocked(ctx context.Context, cfg CodeStudioConfig, oldImageID string) string {
	err := s.discardFreshLocked(ctx)
	if err == nil {
		var id string
		if id, err = s.createCheckedContainerLocked(ctx, cfg, oldImageID); err == nil {
			s.markRunning(id)
			return CodeWorkspaceRestored
		}
	}
	s.logger.Warn("code studio could not go back to the old image", "error", err)
	s.setState(StateStopped)
	return CodeWorkspaceStopped
}

// UpdateAvailable reports whether the host has another image under the configured name
// than the container of status was made from. It loads nothing.
func (s *CodeContainerService) UpdateAvailable(ctx context.Context, status CodeContainerStatus) bool {
	s.mu.RLock()
	images, ok := s.docker.(CodeContainerImages)
	s.mu.RUnlock()
	if !ok || status.ContainerImageID == "" {
		return false
	}
	image, found, err := images.LocalImage(ctx, status.Image)
	return err == nil && found && image.ID != "" && image.ID != status.ContainerImageID
}
