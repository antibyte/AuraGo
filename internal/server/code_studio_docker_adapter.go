package server

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

type codeStudioDockerAdapter struct {
	cfg    tools.DockerConfig
	logger *slog.Logger
}

var _ desktop.CodeContainerUpdater = codeStudioDockerAdapter{}

const legacyLocalCodeStudioImage = "aurago/code-studio:latest"
const publishedCodeStudioImage = "ghcr.io/antibyte/aurago-code-studio:latest"
const runtimeFallbackCodeStudioImage = "aurago/code-studio-runtime:latest"

func newCodeStudioDockerAdapter(cfg desktop.Config, logger *slog.Logger) codeStudioDockerAdapter {
	return codeStudioDockerAdapter{
		cfg: tools.DockerConfig{
			Host:         cfg.DockerHost,
			WorkspaceDir: cfg.WorkspaceDir,
		},
		logger: logger,
	}
}

func newOpenSCADDockerAdapter(cfg desktop.Config, logger *slog.Logger) codeStudioDockerAdapter {
	adapter := newCodeStudioDockerAdapter(cfg, logger)
	jobsRoot := strings.TrimSpace(cfg.DataDir)
	if jobsRoot == "" {
		dbPath := strings.TrimSpace(cfg.DBPath)
		if dbPath != "" {
			jobsRoot = filepath.Join(filepath.Dir(dbPath), "data")
		} else {
			jobsRoot = "data"
		}
	}
	jobsRoot = filepath.Join(jobsRoot, "openscad", "jobs")
	if abs, err := filepath.Abs(jobsRoot); err == nil {
		jobsRoot = abs
	}
	adapter.cfg.WorkspaceDir = filepath.Clean(jobsRoot)
	return adapter
}

func (a codeStudioDockerAdapter) ListContainers(ctx context.Context, all bool) ([]desktop.CodeDockerContainer, error) {
	raw := tools.DockerListContainers(a.cfg, all)
	var resp struct {
		Status     string `json:"status"`
		Message    string `json:"message"`
		Containers []struct {
			ID    string   `json:"id"`
			Names []string `json:"names"`
		} `json:"containers"`
	}
	if err := json.Unmarshal([]byte(raw), &resp); err != nil {
		return nil, fmt.Errorf("parse docker containers response: %w", err)
	}
	if resp.Status != "ok" {
		return nil, dockerAdapterError(resp.Message)
	}
	containers := make([]desktop.CodeDockerContainer, 0, len(resp.Containers))
	for _, container := range resp.Containers {
		containers = append(containers, desktop.CodeDockerContainer{ID: container.ID, Names: container.Names})
	}
	return containers, nil
}

func (a codeStudioDockerAdapter) InspectContainer(ctx context.Context, container string) (desktop.CodeDockerInspect, error) {
	// The workspace check compares the bind source with the host path, so this
	// in-process caller needs the full source the agent-facing inspect hides.
	raw := tools.DockerInspectContainerWithMountSources(a.cfg, container)
	var resp struct {
		Status  string `json:"status"`
		Message string `json:"message"`
		ID      string `json:"id"`
		Name    string `json:"name"`
		ImageID string `json:"image_id"`
		State   struct {
			Running  *bool `json:"Running"`
			ExitCode int   `json:"ExitCode"`
		} `json:"state"`
		ReadonlyRootfs bool              `json:"readonly_rootfs"`
		Tmpfs          map[string]string `json:"tmpfs"`
		NetworkMode    string            `json:"network_mode"`
		Mounts         []struct {
			Type        string `json:"type"`
			Source      string `json:"source"`
			Destination string `json:"destination"`
		} `json:"mounts"`
		Config struct {
			Cmd []string `json:"cmd"`
			Env []string `json:"env"`
		} `json:"config"`
	}
	if err := json.Unmarshal([]byte(raw), &resp); err != nil {
		return desktop.CodeDockerInspect{}, fmt.Errorf("parse docker inspect response: %w", err)
	}
	if resp.Status != "ok" {
		return desktop.CodeDockerInspect{}, dockerAdapterError(resp.Message)
	}
	if strings.TrimSpace(resp.ID) == "" || resp.State.Running == nil {
		return desktop.CodeDockerInspect{}, fmt.Errorf("incomplete docker inspect response")
	}
	mounts := make([]desktop.CodeDockerMount, 0, len(resp.Mounts))
	for _, mount := range resp.Mounts {
		mounts = append(mounts, desktop.CodeDockerMount{
			Type:        mount.Type,
			Source:      mount.Source,
			Destination: mount.Destination,
		})
	}
	return desktop.CodeDockerInspect{
		ID:             resp.ID,
		Name:           resp.Name,
		ImageID:        resp.ImageID,
		State:          desktop.CodeDockerState{Running: *resp.State.Running, ExitCode: resp.State.ExitCode},
		Mounts:         mounts,
		Env:            resp.Config.Env,
		Cmd:            resp.Config.Cmd,
		ReadonlyRootfs: resp.ReadonlyRootfs,
		Tmpfs:          resp.Tmpfs,
		NetworkMode:    resp.NetworkMode,
	}, nil
}

func (a codeStudioDockerAdapter) EnsureImage(ctx context.Context, image string) error {
	exists, err := a.imageExists(ctx, image)
	if err != nil {
		return err
	}
	if strings.EqualFold(image, legacyLocalCodeStudioImage) {
		if exists {
			return nil
		}
		if err := a.buildDefaultImage(ctx, image); err != nil {
			return fmt.Errorf("build default code studio image: %w", err)
		}
		return nil
	}
	if strings.EqualFold(image, publishedCodeStudioImage) {
		return a.refreshPublishedCodeStudioImage(ctx, image, exists)
	}
	if strings.EqualFold(image, runtimeFallbackCodeStudioImage) {
		if err := a.buildDefaultImage(ctx, image); err != nil {
			if exists {
				if a.logger != nil {
					a.logger.Warn("code studio runtime fallback image rebuild failed; using cached image", "image", image, "error", err)
				}
				return nil
			}
			return fmt.Errorf("build code studio runtime fallback image: %w", err)
		}
		return nil
	}
	if exists {
		return nil
	}
	return tools.PullImageWait(ctx, a.cfg, image, a.logger)
}

func (a codeStudioDockerAdapter) refreshPublishedCodeStudioImage(ctx context.Context, image string, exists bool) error {
	if a.logger != nil {
		a.logger.Info("Pulling published Code Studio image; Docker build API is not required", "image", image)
	}
	if err := tools.PullImageWait(ctx, a.cfg, image, a.logger); err != nil {
		if exists {
			if a.logger != nil {
				a.logger.Warn("published Code Studio image refresh failed; using cached image", "image", image, "error", err)
			}
			return nil
		}
		return err
	}
	return nil
}

func (a codeStudioDockerAdapter) imageExists(ctx context.Context, image string) (bool, error) {
	_, exists, err := a.LocalImage(ctx, image)
	return exists, err
}

// LocalImage is part of desktop.CodeContainerImages.
func (a codeStudioDockerAdapter) LocalImage(ctx context.Context, image string) (desktop.CodeDockerImage, bool, error) {
	ask := func() ([]byte, int, error) {
		return tools.DockerRequestContext(ctx, a.cfg, "GET", "/images/"+url.PathEscape(image)+"/json", "")
	}
	data, code, err := ask()
	if err == nil && code >= 500 { // Docker is busy, or just starting
		select {
		case <-time.After(time.Second):
			data, code, err = ask()
		case <-ctx.Done():
		}
	}
	if err != nil {
		return desktop.CodeDockerImage{}, false, fmt.Errorf("%w: inspect code studio image %s: %w", desktop.ErrCodeDockerUnclear, image, err)
	}
	if code == 404 {
		return desktop.CodeDockerImage{}, false, nil
	}
	if code != 200 {
		return desktop.CodeDockerImage{}, false, fmt.Errorf("%w: inspect code studio image %s returned HTTP %d: %s", desktop.ErrCodeDockerUnclear, image, code, strings.TrimSpace(string(data)))
	}
	var found struct {
		ID     string `json:"Id"`
		Config struct{ Env []string }
	}
	if err := json.Unmarshal(data, &found); err != nil {
		return desktop.CodeDockerImage{}, false, fmt.Errorf("parse code studio image %s: %w", image, err)
	}
	return desktop.CodeDockerImage{ID: found.ID, Env: found.Config.Env}, true, nil
}

// PullImage is part of desktop.CodeContainerUpdater.
func (a codeStudioDockerAdapter) PullImage(ctx context.Context, image string) error {
	if strings.EqualFold(image, legacyLocalCodeStudioImage) || strings.EqualFold(image, runtimeFallbackCodeStudioImage) {
		// AuraGo builds these itself. Whoever offered one under this name would be a stranger.
		return fmt.Errorf("%s is built on this host: %w", image, desktop.ErrCodeImageNotInRegistry)
	}
	if !strings.ContainsAny(image[strings.LastIndex(image, "/")+1:], ":@") {
		image += ":latest" // without it Docker loads every tag
	}
	err := tools.PullImageForce(ctx, a.cfg, image, a.logger)
	if tools.DockerImageNotInRegistry(err) {
		return fmt.Errorf("%w: %w", desktop.ErrCodeImageNotInRegistry, err)
	}
	return err
}

var dockerFullID = regexp.MustCompile(`^[0-9a-f]{64}$`)

// RemoveContainer is part of desktop.CodeContainerUpdater. Unlike ContainerAction it
// neither ends a running container nor removes its volumes.
func (a codeStudioDockerAdapter) RemoveContainer(ctx context.Context, id string) error {
	if !dockerFullID.MatchString(id) {
		return fmt.Errorf("remove container: %q is not a full container ID", id)
	}
	data, code, err := tools.DockerRequestContext(ctx, a.cfg, "DELETE", "/containers/"+id+"?v=false&force=false", "")
	if err != nil {
		return fmt.Errorf("remove container: %w", err)
	}
	if code != 204 && code != 404 {
		return fmt.Errorf("remove container returned HTTP %d: %s", code, strings.TrimSpace(string(data)))
	}
	return nil
}

func (a codeStudioDockerAdapter) buildDefaultImage(ctx context.Context, image string) error {
	dockerfile := filepath.Join("deploy", "docker", "Dockerfile.code-studio")
	if _, err := os.Stat(dockerfile); err != nil {
		return fmt.Errorf("code studio Dockerfile is missing at %s: %w", dockerfile, err)
	}
	if a.logger != nil {
		a.logger.Info("Building Code Studio image from local Dockerfile", "image", image, "dockerfile", dockerfile)
	}
	content, err := os.ReadFile(dockerfile)
	if err != nil {
		return fmt.Errorf("read code studio Dockerfile %s: %w", dockerfile, err)
	}
	files, haveSources := codeStudioWasBasBuildContext(".")
	if !haveSources {
		// A release install ships deploy/ only: build without the WasBas tools.
		stripped, ok := stripCodeStudioWasBasStage(content)
		if !ok {
			return fmt.Errorf("code studio Dockerfile %s has unbalanced %s markers", dockerfile, codeStudioWasBasStageStart)
		}
		content = stripped
		if a.logger != nil {
			a.logger.Info("Building the Code Studio image without the WasBas tools: the AuraGo sources are not part of this installation", "image", image)
		}
	}
	buildCtx, cancel := context.WithTimeout(ctx, 30*time.Minute)
	defer cancel()
	if err := tools.BuildImageContextWait(buildCtx, a.cfg, image, "Dockerfile", content, files, map[string]string{"TARGETARCH": codeStudioDockerTargetArch()}, a.logger); err != nil {
		return fmt.Errorf("docker API build failed: %w", err)
	}
	if a.logger != nil {
		a.logger.Info("Code Studio image built successfully", "image", image)
	}
	return nil
}

func codeStudioDockerTargetArch() string {
	switch runtime.GOARCH {
	case "amd64", "arm64":
		return runtime.GOARCH
	default:
		return "amd64"
	}
}

func (a codeStudioDockerAdapter) CreateContainer(ctx context.Context, req desktop.CodeDockerCreateRequest) (string, error) {
	var resources *tools.ContainerResources
	if req.Resources != nil {
		resources = &tools.ContainerResources{
			MemoryMB:  req.Resources.MemoryMB,
			CPUCores:  req.Resources.CPUCores,
			PidsLimit: req.Resources.PidsLimit,
		}
	}
	options := tools.ContainerCreateOptions{
		User:           req.User,
		SecurityOpt:    req.SecurityOpt,
		CapDrop:        req.CapDrop,
		CapAdd:         req.CapAdd,
		NetworkMode:    req.NetworkMode,
		ReadonlyRootfs: req.ReadonlyRootfs,
		Tmpfs:          req.Tmpfs,
	}
	raw := tools.DockerCreateContainerWithOptions(a.cfg, req.Name, req.Image, req.Env, req.Ports, req.Volumes, req.Cmd, req.Restart, resources, options)
	var resp struct {
		Status  string `json:"status"`
		Message string `json:"message"`
		ID      string `json:"id"`
	}
	if err := json.Unmarshal([]byte(raw), &resp); err != nil {
		return "", fmt.Errorf("parse docker create response: %w", err)
	}
	if resp.Status != "ok" {
		return "", dockerAdapterError(resp.Message)
	}
	return resp.ID, nil
}

func (a codeStudioDockerAdapter) ContainerAction(ctx context.Context, container, action string) error {
	raw := tools.DockerContainerAction(a.cfg, container, action, action == "remove" || action == "rm")
	var resp struct {
		Status  string `json:"status"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal([]byte(raw), &resp); err != nil {
		return fmt.Errorf("parse docker action response: %w", err)
	}
	if resp.Status != "ok" {
		return dockerAdapterError(resp.Message)
	}
	return nil
}

func (a codeStudioDockerAdapter) ExecContainer(ctx context.Context, container string, cmd []string, user string, timeout time.Duration) (desktop.CodeDockerExecResult, error) {
	result, err := a.exec(ctx, container, cmd, user, nil, timeout)
	if err != nil {
		return desktop.CodeDockerExecResult{}, err
	}
	return desktop.CodeDockerExecResult{ExitCode: result.ExitCode, Output: result.Output}, nil
}

func dockerAdapterError(message string) error {
	message = strings.TrimSpace(message)
	if message == "" {
		message = "docker request failed"
	}
	return fmt.Errorf("%s", message)
}
