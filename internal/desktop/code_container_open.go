package desktop

import (
	"context"
	"errors"
	"fmt"
	"path"
	"strings"
	"time"
)

// Opening the container of Code Studio. Everything outside /workspace is lost with a
// container, so nobody replaces one without the word of the user, and whoever only wants to
// read something does not even create one.

// codeContainerGrant says how far a caller may go to get a running container.
type codeContainerGrant int

const (
	codeContainerOpen    codeContainerGrant = iota // start the one that is there
	codeContainerCreate                            // and create one when there is none
	codeContainerReplace                           // and replace one that does not fit the settings
)

// What has to happen before the container can be used.
const (
	CodeContainerStopped = "stopped"          // it only has to start
	CodeContainerMissing = "missing"          // there is none
	CodeContainerFolder  = "workspace_folder" // it has the folder of an earlier AuraGo as /workspace
	CodeContainerNetwork = "network"          // its access to the network is not the one in the settings
	CodeContainerBusy    = "busy"             // somebody is starting, stopping or renewing it
)

// CodeContainerNotReadyError says what has to happen first, and that the caller must not do it.
type CodeContainerNotReadyError struct{ Reason string }

func (e *CodeContainerNotReadyError) Error() string {
	return "the code studio container is not ready: " + e.Reason
}

// CodeWorkspaceStarted is what Start leaves behind; see also the results of Update.
const CodeWorkspaceStarted = "workspace_started"

func withoutPhases(string) {}

// OpenContainer returns the ID of the running container to somebody who only reads. It
// starts the container that is there and changes nothing else. If that is not enough, the
// error is a CodeContainerNotReadyError.
func (s *CodeContainerService) OpenContainer(ctx context.Context) (string, error) {
	return s.containerForRequest(ctx, codeContainerOpen)
}

// EnsureContainer also creates the container when there is none, and prepares the workspace
// for writing. The ID is the one verified by this acquisition; callers must not rediscover a
// possibly different container before executing their operation.
func (s *CodeContainerService) EnsureContainer(ctx context.Context) (string, error) {
	return s.containerForRequest(ctx, codeContainerCreate)
}

// containerForRequest says busy when the settings change meanwhile: the next request gets
// the container of the next service.
func (s *CodeContainerService) containerForRequest(ctx context.Context, grant codeContainerGrant) (string, error) {
	work, done := s.whileInCharge(ctx)
	defer done()
	id, err := s.acquireContainer(work, grant, s.patience, withoutPhases)
	if s.HasLetGo() {
		return "", codeContainerWaited(ctx)
	}
	return id, err
}

// Start is EnsureContainer for a job that somebody watches: phase hears about each step, and
// Status does not wait for it. With replace, which is the word of the user, a container that
// does not fit the settings is replaced; one that fits stays. Settings that do not allow the
// container any more cancel it at every point; others are for the next container. The error
// is a CodeContainerNotReadyError or a CodeContainerUpdateError.
func (s *CodeContainerService) Start(ctx context.Context, replace bool, phase func(string)) (string, error) {
	grant := codeContainerCreate
	if replace {
		grant = codeContainerReplace
	}
	s.watched.Add(1)
	defer s.watched.Add(-1)
	ctx, done := s.whileInCharge(ctx)
	defer done()
	_, err := s.acquireContainer(ctx, grant, 0, phase)
	if s.HasLetGo() {
		return codeUpdateLetGo("start_canceled", err)
	}
	if err == nil {
		return CodeWorkspaceStarted, nil
	}
	failed := &CodeContainerUpdateError{Code: "container_start_failed", Left: CodeWorkspaceUnchanged, Err: err}
	var notReady *CodeContainerNotReadyError
	switch {
	case errors.Is(ctx.Err(), context.Canceled): // the settings changed or the server stops
		_ = errors.As(err, &failed)
		return codeUpdateFailed("start_canceled", failed.Left, err)
	case errors.As(err, &notReady):
		return CodeWorkspaceUnchanged, err
	}
	_ = errors.As(err, &failed)
	return failed.Left, failed
}

func (s *CodeContainerService) acquireContainer(ctx context.Context, grant codeContainerGrant, patience time.Duration, phase func(string)) (string, error) {
	cfg := s.settings()
	if !cfg.Enabled {
		return "", fmt.Errorf("code studio is disabled")
	}
	unlock, err := s.read(ctx, patience)
	if err != nil {
		return "", err
	}
	id, err := s.usedContainerLocked(ctx, cfg, grant)
	if grant > codeContainerOpen && !s.isPrepared() {
		id = ""
	}
	unlock()
	if err != nil || id != "" {
		return id, err
	}
	if grant > codeContainerOpen {
		waiting, cancel := withPatience(ctx, patience)
		defer cancel()
		select { // one at a time, so that an image is loaded once
		case s.creating <- struct{}{}:
			defer func() { <-s.creating }()
		case <-waiting.Done():
			return "", codeContainerWaited(ctx)
		}
	}
	for loaded := ""; ; {
		id, image, err := s.openContainer(ctx, cfg, grant, patience, loaded, phase)
		if image == "" {
			return id, err
		}
		phase(CodeUpdateLoading)
		if err := s.loadImage(ctx, image); err != nil {
			return "", err
		}
		loaded = image
	}
}

// loadImage holds no lock: it takes minutes, and meanwhile the status and whoever only
// reads get their answer.
func (s *CodeContainerService) loadImage(ctx context.Context, image string) error {
	s.mu.RLock()
	docker := s.docker
	s.mu.RUnlock()
	if err := docker.EnsureImage(ctx, image); err != nil {
		return &CodeContainerUpdateError{Code: codeImageFailure(err), Left: CodeWorkspaceUnchanged,
			Err: fmt.Errorf("prepare code studio image %s: %w", image, err)}
	}
	return nil
}

// openContainer returns the ID of the running container, or the name of the image that it
// needs on the host to go on. loaded is the one that the caller has loaded.
func (s *CodeContainerService) openContainer(ctx context.Context, cfg CodeStudioConfig, grant codeContainerGrant, patience time.Duration, loaded string, phase func(string)) (id, image string, err error) {
	unlock, err := s.change(ctx, patience)
	if err != nil {
		return "", "", err
	}
	defer unlock()
	// Another caller may have completed startup while we waited.
	if id, err = s.usedContainerLocked(ctx, cfg, grant); err != nil {
		return "", "", err
	}
	if id == "" {
		used, _ := s.runningContainerLocked(ctx)
		s.setState(StateStarting)
		id, image, err = s.startContainerLocked(ctx, cfg, grant, loaded, phase)
		var notReady *CodeContainerNotReadyError
		var failed *CodeContainerUpdateError
		switch {
		case id != "" && err == nil:
			s.markRunning(id)
		case used != "" && (image != "" || errors.As(err, &failed) && failed.Left == CodeWorkspaceUnchanged):
			s.markRunning(used) // whoever works in it goes on
			return "", image, err
		case err != nil && !errors.As(err, &notReady):
			s.setState(StateError)
			return "", "", err
		default:
			s.setState(StateStopped)
			return "", image, err
		}
	}
	if grant > codeContainerOpen {
		s.prepareWorkspaceLocked(ctx, id)
	}
	return id, "", nil
}

// usedContainerLocked returns the ID of the container that this service has started or found, or "". When the settings have
// changed since then, everybody goes on in it until the user agrees to replace it.
func (s *CodeContainerService) usedContainerLocked(ctx context.Context, cfg CodeStudioConfig, grant codeContainerGrant) (string, error) {
	id, err := s.runningContainerLocked(ctx)
	if err != nil || id == "" || grant != codeContainerReplace {
		return id, err
	}
	container, err := s.docker.InspectContainer(ctx, id)
	if err != nil {
		return "", &CodeContainerUpdateError{Code: "container_inspect_failed", Left: CodeWorkspaceUnchanged, Err: err}
	}
	if s.startNeeded(cfg, id, container) != "" {
		return "", nil
	}
	return id, nil
}

// startContainerLocked does what grant allows; its results are those of openContainer.
func (s *CodeContainerService) startContainerLocked(ctx context.Context, cfg CodeStudioConfig, grant codeContainerGrant, loaded string, phase func(string)) (id, image string, err error) {
	id, found, err := s.findContainerLocked(ctx)
	if err != nil {
		return "", "", &CodeContainerUpdateError{Code: "container_inspect_failed", Left: CodeWorkspaceUnchanged, Err: err}
	}
	switch need := s.startNeeded(cfg, id, found); {
	case need == "":
		return id, "", nil
	case need == CodeContainerStopped:
		phase(CodeUpdateStarting)
		if err := s.startAndWaitLocked(ctx, id); err != nil {
			return "", "", &CodeContainerUpdateError{Code: "container_start_failed", Left: CodeWorkspaceStopped, Err: err}
		}
		return id, "", nil
	case need == CodeContainerMissing && grant >= codeContainerCreate:
		return s.createFirstContainerLocked(ctx, cfg, loaded, phase)
	case need != CodeContainerMissing && grant == codeContainerReplace:
		return s.replaceContainerLocked(ctx, cfg, loaded, phase)
	default:
		return "", "", &CodeContainerNotReadyError{Reason: need}
	}
}

// startNeeded returns what has to happen before this container can be used, or "". Without
// an ID there is none. The programs in it do not count: it is used as it is.
func (s *CodeContainerService) startNeeded(cfg CodeStudioConfig, id string, container CodeDockerInspect) string {
	switch {
	case id == "":
		return CodeContainerMissing
	case !codeStudioWorkspaceMounted(container.Mounts, s.cfg.WorkspaceDir):
		return CodeContainerFolder
	case !codeStudioNetworkMatches(container.NetworkMode, cfg.AllowNetwork):
		return CodeContainerNetwork
	case !container.State.Running:
		return CodeContainerStopped
	}
	return ""
}

// codeStudioWorkspaceMounted recognises only the folder of an earlier AuraGo as another one:
// when AuraGo itself runs in a container, Docker knows the right folder by another path.
func codeStudioWorkspaceMounted(mounts []CodeDockerMount, folder string) bool {
	for _, mount := range mounts {
		if path.Clean(strings.TrimSpace(mount.Destination)) == codeWorkspaceInContainer {
			source := strings.TrimSpace(mount.Source)
			return codeStudioHostPathMatches(source, folder) || !codeStudioHostPathLooksLegacy(source)
		}
	}
	return len(mounts) == 0
}

// createFirstContainerLocked creates the container when there is none.
func (s *CodeContainerService) createFirstContainerLocked(ctx context.Context, cfg CodeStudioConfig, loaded string, phase func(string)) (id, image string, err error) {
	if loaded == "" {
		return "", codeStudioImage(cfg), nil
	}
	phase(CodeUpdateStarting)
	failed := func(err error) (string, string, error) {
		return "", "", &CodeContainerUpdateError{Code: "container_start_failed", Left: CodeWorkspaceStopped, Err: err}
	}
	id, err = s.createCodeStudioContainerLocked(ctx, cfg, loaded)
	if err != nil {
		return failed(err)
	}
	// Without a registry an old copy of the default image can be all there is.
	missing, err := s.defaultContainerRuntimeMissingLocked(ctx, cfg, id)
	switch {
	case err != nil:
		return failed(err)
	case !missing:
		return id, "", nil
	case loaded == runtimeFallbackCodeContainerImage:
		return failed(fmt.Errorf("code studio runtime fallback image %s is missing required runtime tools", loaded))
	}
	if err := s.docker.ContainerAction(ctx, id, "remove"); err != nil {
		return failed(fmt.Errorf("remove code studio container with missing runtime tools: %w", err))
	}
	s.fresh = ""
	return "", runtimeFallbackCodeContainerImage, nil
}

// replaceContainerLocked makes the container again as the settings want it. It keeps its
// image, because other settings are no reason to get other programs.
func (s *CodeContainerService) replaceContainerLocked(ctx context.Context, cfg CodeStudioConfig, loaded string, phase func(string)) (id, image string, err error) {
	unchanged := func(code string, err error) (string, string, error) {
		return "", "", &CodeContainerUpdateError{Code: code, Left: CodeWorkspaceUnchanged, Err: err}
	}
	docker, ok := s.docker.(CodeContainerUpdater)
	if !ok {
		return unchanged("container_remove_failed", errors.New("the Docker backend cannot replace the container"))
	}
	old, err := s.namedContainerLocked(ctx)
	if err == nil && old.ID == "" {
		err = errors.New("the container has another name")
	}
	if err != nil {
		return unchanged("container_inspect_failed", err)
	}
	image = old.ImageID
	if _, found, err := docker.LocalImage(ctx, image); err != nil || !found { // somebody has deleted it
		if image = loaded; image == "" {
			return "", codeStudioImage(cfg), nil
		}
	}
	if err := ctx.Err(); err != nil {
		return "", "", err
	}

	ctx, done := s.toTheEnd(ctx)
	defer done()
	if _, err := s.endContainerLocked(ctx, docker, old, phase); err != nil {
		return "", "", err
	}
	phase(CodeUpdateStarting)
	if id, err = s.createCodeStudioContainerLocked(ctx, cfg, image); err != nil {
		return "", "", &CodeContainerUpdateError{Code: "container_start_failed", Left: CodeWorkspaceStopped, Err: err}
	}
	return id, "", nil
}

func (s *CodeContainerService) startAndWaitLocked(ctx context.Context, id string) error {
	if s.HasLetGo() {
		return errCodeContainerLetGo
	}
	if err := s.docker.ContainerAction(ctx, id, "start"); err != nil {
		return fmt.Errorf("start code studio container: %w", err)
	}
	return s.waitForRunningLocked(ctx, id)
}

func (s *CodeContainerService) isPrepared() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.prepared
}

func (s *CodeContainerService) setPrepared() {
	s.mu.Lock()
	s.prepared = true
	s.mu.Unlock()
}

// prepareWorkspaceLocked lets the user of the container write to the workspace and adds the
// examples, once after every start. The container can be used without either of them, so a
// failure only goes to the log. A read-only desktop gets no examples.
func (s *CodeContainerService) prepareWorkspaceLocked(ctx context.Context, id string) {
	if s.isPrepared() {
		return
	}
	var seeded error
	if !s.readOnly.Load() {
		seeded = seedCodeStudioWorkspace(s.cfg.WorkspaceDir)
	}
	err := errors.Join(seeded, repairCodeStudioContainerWorkspace(ctx, s.docker, id))
	if !s.readOnly.Load() {
		err = errors.Join(err, seedCodeStudioContainerWorkspace(ctx, s.docker, id))
	}
	if ctx.Err() != nil {
		return // whoever comes next does it
	}
	if err != nil {
		s.logger.Warn("code studio could not prepare its workspace completely", "container", id, "error", err)
	}
	s.setPrepared()
}
