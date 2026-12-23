package desktop

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	codeContainerName                 = "aurago-code-studio"
	defaultCodeContainerImage         = "ghcr.io/antibyte/aurago-code-studio:latest"
	runtimeFallbackCodeContainerImage = "aurago/code-studio-runtime:latest"
	codeWorkspaceInContainer          = "/workspace"
	codeWorkspaceDirName              = "code-studio-workspace"
	defaultCodeContainerMemoryMB      = 4096
	defaultCodeContainerCPUCores      = 2
	defaultCodeContainerPidsLimit     = 1024
	defaultCodeContainerStopAfter     = 30 * time.Minute
)

type ContainerState int

const (
	StateStopped ContainerState = iota
	StateStarting
	StateRunning
	StateError
)

type CodeContainerService struct {
	cfg             Config
	logger          *slog.Logger
	docker          CodeContainerDocker
	mu              sync.RWMutex
	lifecycleMu     sync.RWMutex
	renewing        atomic.Bool // Update holds or awaits lifecycleMu
	containerID     string
	activeSessions  int
	timerGeneration uint64
	state           ContainerState
	lastActivity    time.Time
	stopTimer       *time.Timer
	autoStopAfter   time.Duration
}

// CodeContainerDocker is the Docker backend used by Code Studio.
type CodeContainerDocker interface {
	ListContainers(ctx context.Context, all bool) ([]CodeDockerContainer, error)
	InspectContainer(ctx context.Context, container string) (CodeDockerInspect, error)
	EnsureImage(ctx context.Context, image string) error
	CreateContainer(ctx context.Context, req CodeDockerCreateRequest) (string, error)
	ContainerAction(ctx context.Context, container, action string) error
	ExecContainer(ctx context.Context, container string, cmd []string, user string, timeout time.Duration) (CodeDockerExecResult, error)
}

// CodeDockerContainer is the subset of Docker container metadata Code Studio needs.
type CodeDockerContainer struct {
	ID    string
	Names []string
}

// CodeDockerState is the subset of Docker inspect state Code Studio needs.
type CodeDockerState struct {
	Running  bool `json:"Running"`
	ExitCode int  `json:"ExitCode"`
}

// CodeDockerInspect is the subset of Docker inspect data Code Studio needs.
// Env, ReadonlyRootfs and Tmpfs let OpenSCAD tell a hardened probe from an
// older container that still bind-mounts the job tree.
type CodeDockerInspect struct {
	ID             string            `json:"id"`
	Name           string            `json:"name"`
	ImageID        string            `json:"image_id,omitempty"`
	State          CodeDockerState   `json:"state"`
	Mounts         []CodeDockerMount `json:"mounts,omitempty"`
	Env            []string          `json:"env,omitempty"`
	ReadonlyRootfs bool              `json:"readonly_rootfs,omitempty"`
	Tmpfs          map[string]string `json:"tmpfs,omitempty"`
	NetworkMode    string            `json:"network_mode,omitempty"`
}

type CodeDockerMount struct {
	Source      string `json:"source"`
	Destination string `json:"destination"`
	Type        string `json:"type,omitempty"`
}

// CodeDockerExecResult is the subset of Docker exec output Code Studio needs.
type CodeDockerExecResult struct {
	ExitCode int
	Output   string
}

// CodeDockerCreateRequest describes the container Code Studio wants to create.
type CodeDockerCreateRequest struct {
	Name           string
	Image          string
	Env            []string
	Ports          map[string]string
	Volumes        []string
	Cmd            []string
	Restart        string
	NetworkMode    string
	User           string
	SecurityOpt    []string
	CapDrop        []string
	CapAdd         []string
	Resources      *CodeContainerResources
	ReadonlyRootfs bool
	Tmpfs          map[string]string
}

// CodeContainerResources holds Docker resource limits for Code Studio.
type CodeContainerResources struct {
	MemoryMB  int
	CPUCores  int
	PidsLimit int
}

// CodeContainerStatus is safe to expose through the future Code Studio status API.
type CodeContainerStatus struct {
	Enabled                bool                   `json:"enabled"`
	State                  string                 `json:"state"`
	Running                bool                   `json:"running"`
	ContainerID            string                 `json:"container_id,omitempty"`
	Image                  string                 `json:"image"`
	ContainerImageID       string                 `json:"-"` // what the container was made from
	WorkspaceHostPath      string                 `json:"-"`
	WorkspaceContainerPath string                 `json:"workspace_container_path"`
	AutoStopMinutes        int                    `json:"auto_stop_minutes"`
	ActiveTerminalSessions int                    `json:"active_terminal_sessions"`
	LastActivity           time.Time              `json:"last_activity,omitempty"`
	Resources              CodeContainerResources `json:"resources"`
	Network                string                 `json:"network"`
	ReadOnly               bool                   `json:"read_only"`
	Error                  string                 `json:"error,omitempty"`
}

func NewCodeContainerService(cfg Config, logger *slog.Logger) *CodeContainerService {
	if logger == nil {
		logger = slog.Default()
	}
	return &CodeContainerService{
		cfg:           cfg,
		logger:        logger,
		docker:        missingCodeContainerDocker{},
		state:         StateStopped,
		autoStopAfter: defaultCodeContainerStopAfter,
	}
}

// SetDockerClient installs the concrete Docker backend used by lazy startup.
func (s *CodeContainerService) SetDockerClient(docker CodeContainerDocker) {
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()
	s.containerID = ""
	if docker == nil {
		s.docker = missingCodeContainerDocker{}
		return
	}
	s.docker = docker
}

func (s *CodeContainerService) EnsureStarted(ctx context.Context) error {
	_, err := s.EnsureContainer(ctx)
	return err
}

// The lifecycle lock serializes startup, not ordinary file requests.
func (s *CodeContainerService) startContainerLocked(ctx context.Context) error {
	s.setState(StateStarting)
	codeWorkspaceDir, err := s.ensureWorkspaceLocked()
	if err != nil {
		s.setState(StateError)
		return err
	}

	containerID, running, err := s.findContainerLocked(ctx)
	if err != nil {
		s.setState(StateError)
		return err
	}
	if containerID != "" {
		currentMount, err := s.usesCurrentWorkspaceMountLocked(ctx, containerID, codeWorkspaceDir)
		if err != nil {
			s.setState(StateError)
			return err
		}
		if !currentMount {
			if err := s.docker.ContainerAction(ctx, containerID, "remove"); err != nil {
				s.setState(StateError)
				return fmt.Errorf("replace legacy code studio container: %w", err)
			}
			containerID = ""
			running = false
		}
	}
	if containerID != "" {
		networkOK, err := s.usesDesiredNetworkLocked(ctx, containerID)
		if err != nil {
			s.setState(StateError)
			return err
		}
		if !networkOK {
			if err := s.docker.ContainerAction(ctx, containerID, "remove"); err != nil {
				s.setState(StateError)
				return fmt.Errorf("replace code studio container for network mode: %w", err)
			}
			containerID = ""
			running = false
		}
	}
	if containerID != "" {
		if !running {
			if err := s.docker.ContainerAction(ctx, containerID, "start"); err != nil {
				s.setState(StateError)
				return fmt.Errorf("start code studio container: %w", err)
			}
			if err := s.waitForRunningLocked(ctx, containerID); err != nil {
				s.setState(StateError)
				return err
			}
		}
		runtimeMissing, err := s.defaultContainerRuntimeMissingLocked(ctx, containerID)
		if err != nil {
			s.setState(StateError)
			return err
		}
		if runtimeMissing {
			if err := s.docker.ContainerAction(ctx, containerID, "remove"); err != nil {
				s.setState(StateError)
				return fmt.Errorf("replace code studio container with missing runtime tools: %w", err)
			}
			containerID = ""
			running = false
		}
	}
	if containerID != "" {
		if err := seedCodeStudioContainerWorkspace(ctx, s.docker, containerID); err != nil {
			if removeErr := s.docker.ContainerAction(ctx, containerID, "remove"); removeErr != nil {
				s.setState(StateError)
				return fmt.Errorf("replace code studio container after workspace seed failure: %w", removeErr)
			}
			containerID = ""
			running = false
		} else {
			s.markRunning(containerID)
			return nil
		}
	}

	image := codeStudioImage(s.cfg.CodeStudio)
	if err := s.docker.EnsureImage(ctx, image); err != nil {
		s.setState(StateError)
		return fmt.Errorf("prepare code studio image %s: %w", image, err)
	}

	createdID, err := s.createCodeStudioContainerLocked(ctx, image, codeWorkspaceDir)
	if err != nil {
		s.setState(StateError)
		return err
	}
	runtimeMissing, err := s.defaultContainerRuntimeMissingLocked(ctx, createdID)
	if err != nil {
		s.setState(StateError)
		return err
	}
	if runtimeMissing {
		if err := s.docker.ContainerAction(ctx, createdID, "remove"); err != nil {
			s.setState(StateError)
			return fmt.Errorf("remove code studio container with missing runtime tools: %w", err)
		}
		fallbackImage := runtimeFallbackCodeContainerImage
		if err := s.docker.EnsureImage(ctx, fallbackImage); err != nil {
			s.setState(StateError)
			return fmt.Errorf("prepare code studio runtime fallback image %s: %w", fallbackImage, err)
		}
		createdID, err = s.createCodeStudioContainerLocked(ctx, fallbackImage, codeWorkspaceDir)
		if err != nil {
			s.setState(StateError)
			return err
		}
		runtimeMissing, err = s.containerRuntimeMissingLocked(ctx, createdID)
		if err != nil {
			s.setState(StateError)
			return err
		}
		if runtimeMissing {
			s.setState(StateError)
			return fmt.Errorf("code studio runtime fallback image %s is missing required runtime tools", fallbackImage)
		}
	}
	if err := seedCodeStudioContainerWorkspace(ctx, s.docker, createdID); err != nil {
		s.setState(StateError)
		return err
	}
	s.markRunning(createdID)
	return nil
}

// createCodeStudioContainerLocked also returns the ID of a container that did not start.
func (s *CodeContainerService) createCodeStudioContainerLocked(ctx context.Context, image, codeWorkspaceDir string) (string, error) {
	createdID, err := s.docker.CreateContainer(ctx, CodeDockerCreateRequest{
		Name:        codeContainerName,
		Image:       image,
		Env:         s.newContainerEnv(ctx, image),
		Ports:       map[string]string{},
		Volumes:     []string{codeWorkspaceDir + ":" + codeWorkspaceInContainer},
		Cmd:         []string{"sleep", "infinity"},
		Restart:     "no",
		NetworkMode: codeStudioContainerNetworkMode(s.cfg.CodeStudio.AllowNetwork),
		User:        "developer",
		SecurityOpt: []string{"no-new-privileges:true"},
		CapDrop:     []string{"ALL"},
		CapAdd:      []string{"CHOWN", "FOWNER"},
		Resources:   codeStudioResourcesPtr(s.cfg.CodeStudio),
	})
	if err != nil {
		return "", fmt.Errorf("create code studio container: %w", err)
	}
	if createdID == "" {
		createdID = codeContainerName
	}
	if err := s.docker.ContainerAction(ctx, createdID, "start"); err != nil {
		return createdID, fmt.Errorf("start code studio container: %w", err)
	}
	if err := s.waitForRunningLocked(ctx, createdID); err != nil {
		return createdID, err
	}
	return createdID, nil
}

func (s *CodeContainerService) defaultContainerRuntimeMissingLocked(ctx context.Context, containerID string) (bool, error) {
	if !strings.EqualFold(codeStudioImage(s.cfg.CodeStudio), defaultCodeContainerImage) {
		return false, nil
	}
	return s.containerRuntimeMissingLocked(ctx, containerID)
}

func (s *CodeContainerService) containerRuntimeMissingLocked(ctx context.Context, containerID string) (bool, error) {
	// A login shell resets the image PATH and hides /usr/local/go/bin.
	result, err := s.docker.ExecContainer(ctx, containerID, []string{"sh", "-c", buildCodeStudioRuntimeProbeScript()}, "", 30*time.Second)
	if err != nil {
		return false, fmt.Errorf("check code studio container runtime tools: %w", err)
	}
	if result.ExitCode == 0 {
		return false, nil
	}
	if s.logger != nil {
		s.logger.Warn("code studio default container missing required runtime tools", "container", containerID, "output", strings.TrimSpace(result.Output))
	}
	return true, nil
}

func buildCodeStudioRuntimeProbeScript() string {
	return strings.Join([]string{
		"command -v node >/dev/null 2>&1 || { echo 'node not found'; exit 127; }",
		"command -v python3 >/dev/null 2>&1 || { echo 'python3 not found'; exit 127; }",
		"command -v go >/dev/null 2>&1 || { echo 'go not found'; exit 127; }",
		"command -v gcc >/dev/null 2>&1 || { echo 'gcc not found'; exit 127; }",
	}, "\n")
}

func (s *CodeContainerService) ensureWorkspaceLocked() (string, error) {
	workspaceDir := s.cfg.WorkspaceDir
	if strings.TrimSpace(workspaceDir) == "" {
		return "", fmt.Errorf("desktop workspace directory is required")
	}
	codeWorkspaceDir := workspaceDir
	if err := os.MkdirAll(codeWorkspaceDir, 0o700); err != nil {
		return "", fmt.Errorf("create code studio workspace: %w", err)
	}
	_ = os.Chmod(codeWorkspaceDir, 0o700)
	if err := seedCodeStudioWorkspace(codeWorkspaceDir); err != nil {
		return "", fmt.Errorf("seed code studio workspace: %w", err)
	}
	return codeWorkspaceDir, nil
}

// codeStudioExtraSamples are the examples that join an existing sample workspace.
// A workspace that still carries the original Go and Python samples receives the
// missing files; unrelated projects stay untouched.
var codeStudioExtraSamples = []string{"hello.c", "hello.js", "hello.ts"}

func seedCodeStudioWorkspace(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	files := defaultCodeStudioWorkspaceFiles()
	if len(entries) > 0 {
		// Add the newer examples to existing sample workspaces without filling unrelated projects.
		for _, name := range []string{"hello.go", "hello.py"} {
			info, err := os.Lstat(filepath.Join(dir, name))
			if err != nil || !info.Mode().IsRegular() {
				return nil
			}
		}
		files = map[string]string{}
		for _, name := range codeStudioExtraSamples {
			files[name] = defaultCodeStudioWorkspaceFiles()[name]
		}
	}
	for name, content := range files {
		file, err := os.OpenFile(filepath.Join(dir, name), os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
		if errors.Is(err, os.ErrExist) {
			continue
		}
		if err != nil {
			return fmt.Errorf("create code studio example %s: %w", name, err)
		}
		_, writeErr := file.WriteString(content)
		if err := errors.Join(writeErr, file.Close()); err != nil {
			return fmt.Errorf("write code studio example %s: %w", name, err)
		}
	}
	return nil
}

func seedCodeStudioContainerWorkspace(ctx context.Context, docker CodeContainerDocker, containerID string) error {
	if strings.TrimSpace(containerID) == "" {
		return fmt.Errorf("code studio container id is required")
	}
	if err := repairCodeStudioContainerWorkspace(ctx, docker, containerID); err != nil {
		return err
	}
	script := buildCodeStudioContainerSeedScript()
	result, err := docker.ExecContainer(ctx, containerID, []string{"sh", "-c", script}, "", 30*time.Second)
	if err != nil {
		return fmt.Errorf("seed code studio container workspace: %w", err)
	}
	if result.ExitCode != 0 {
		return fmt.Errorf("seed code studio container workspace failed: %s", strings.TrimSpace(result.Output))
	}
	return nil
}

func repairCodeStudioContainerWorkspace(ctx context.Context, docker CodeContainerDocker, containerID string) error {
	script := buildCodeStudioContainerWorkspaceRepairScript()
	result, err := docker.ExecContainer(ctx, containerID, []string{"sh", "-c", script}, "0:0", 30*time.Second)
	if err != nil {
		return fmt.Errorf("repair code studio container workspace permissions: %w", err)
	}
	if result.ExitCode != 0 {
		return fmt.Errorf("repair code studio container workspace permissions failed: %s", strings.TrimSpace(result.Output))
	}
	return nil
}

func buildCodeStudioContainerWorkspaceRepairScript() string {
	return strings.Join([]string{
		"set -eu",
		"mkdir -p /workspace",
		"chown developer:developer /workspace 2>/dev/null || true",
		"if [ ! -w /workspace ]; then",
		"  chmod 0777 /workspace 2>/dev/null || true",
		"fi",
		"if [ -d /workspace/Games ]; then",
		"  if chgrp -R developer /workspace/Games 2>/dev/null; then",
		"    find /workspace/Games -type d -exec chmod 0775 {} + 2>/dev/null || true",
		"    find /workspace/Games -type f -exec chmod 0664 {} + 2>/dev/null || true",
		"  else",
		"    find /workspace/Games -type d -exec chmod a+rwx {} + 2>/dev/null || true",
		"    find /workspace/Games -type f -exec chmod a+rw {} + 2>/dev/null || true",
		"  fi",
		"fi",
		"if [ ! -w /workspace ]; then",
		"  echo 'workspace is not writable after permission repair'",
		"  exit 1",
		"fi",
	}, "\n")
}

func buildCodeStudioContainerSeedScript() string {
	var b strings.Builder
	b.WriteString("set -eu\n")
	b.WriteString("mkdir -p /workspace\n")
	b.WriteString("seed_all=false\n")
	b.WriteString("if [ -z \"$(find /workspace -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)\" ]; then seed_all=true; fi\n")
	names := make([]string, 0, len(defaultCodeStudioWorkspaceFiles()))
	for name := range defaultCodeStudioWorkspaceFiles() {
		names = append(names, name)
	}
	sort.Strings(names)
	for _, name := range names {
		condition := "[ \"$seed_all\" = true ]"
		if slices.Contains(codeStudioExtraSamples, name) {
			condition = "{ " + condition + " || { [ -f /workspace/hello.go ] && [ ! -L /workspace/hello.go ] && [ -f /workspace/hello.py ] && [ ! -L /workspace/hello.py ]; }; }"
		}
		fmt.Fprintf(&b, "if %s && [ ! -e /workspace/%s ] && [ ! -L /workspace/%s ]; then\n", condition, name, name)
		b.WriteString("(set -C; cat > /workspace/")
		b.WriteString(name)
		b.WriteString(" <<'AURAGO_CODE_STUDIO_SAMPLE'\n")
		b.WriteString(defaultCodeStudioWorkspaceFiles()[name])
		if !strings.HasSuffix(defaultCodeStudioWorkspaceFiles()[name], "\n") {
			b.WriteString("\n")
		}
		b.WriteString("AURAGO_CODE_STUDIO_SAMPLE\n")
		b.WriteString(")\nfi\n")
	}
	return b.String()
}

func defaultCodeStudioWorkspaceFiles() map[string]string {
	return map[string]string{
		"README.md": "# Code Studio Workspace\n\nThis workspace is mounted at `/workspace` inside the Code Studio container.\n\nOpen hello.go, hello.py, hello.c, hello.js or hello.ts and use Run. C source is compiled as C17 with GCC; JavaScript runs on Node; TypeScript runs through tsx. Compiler errors and program output appear in the terminal.\n\nTry running:\n\n```sh\ngo run hello.go\npython3 hello.py\ngcc -std=c17 -Wall -Wextra hello.c -o /tmp/hello-c && /tmp/hello-c\nnode hello.js\ntsx hello.ts\n```\n",
		"hello.go":  "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"Hello from Code Studio\")\n}\n",
		"hello.py":  "print(\"Hello from Code Studio\")\n",
		"hello.c":   "#include <stdio.h>\n\nint main(void) {\n    puts(\"Hello from Code Studio\");\n    return 0;\n}\n",
		"hello.js":  "console.log(\"Hello from Code Studio\");\n",
		"hello.ts":  "const greeting: string = \"Hello from Code Studio\";\n\nconsole.log(greeting);\n",
	}
}

func (s *CodeContainerService) Stop(ctx context.Context) error {
	s.lifecycleMu.Lock()
	defer s.lifecycleMu.Unlock()
	return s.stopContainerLocked(ctx, 0)
}

func (s *CodeContainerService) IsRunning() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state == StateRunning
}

func (s *CodeContainerService) State() ContainerState {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.state
}

func (s *CodeContainerService) ContainerID(ctx context.Context) (string, error) {
	s.lifecycleMu.RLock()
	defer s.lifecycleMu.RUnlock()
	s.mu.RLock()
	id := s.containerID
	s.mu.RUnlock()
	if id != "" {
		return id, nil
	}
	id, _, err := s.findContainerLocked(ctx)
	if err != nil {
		return "", err
	}
	if id == "" {
		return "", fmt.Errorf("code studio container not found")
	}
	return id, nil
}

// Status returns cached service state plus best-effort Docker state. It waits for a start
// in progress, but not for Update, whose progress it accompanies.
func (s *CodeContainerService) Status(ctx context.Context) CodeContainerStatus {
	if !s.lifecycleMu.TryRLock() {
		if s.renewing.Load() {
			status := s.knownStatus()
			status.ContainerID, status.Running, status.State = "", false, StateStarting.String()
			return status
		}
		s.lifecycleMu.RLock()
	}
	defer s.lifecycleMu.RUnlock()
	status := s.knownStatus()
	if status.ContainerID == "" {
		containers, err := s.docker.ListContainers(ctx, true)
		if err != nil {
			status.Error = err.Error()
			return status
		}
		for _, container := range containers {
			if codeContainerMatches(container) {
				status.ContainerID = container.ID
				break
			}
		}
	}
	status.Running = false
	status.State = StateStopped.String()
	if status.ContainerID != "" {
		inspect, err := s.docker.InspectContainer(ctx, status.ContainerID)
		if err != nil {
			status.Error = err.Error()
			return status
		}
		status.Running = inspect.State.Running
		if status.Running {
			status.State = StateRunning.String()
		}
		status.Network = codeStudioReportedNetwork(inspect.NetworkMode)
		status.ContainerImageID = inspect.ImageID
	}
	return status
}

func (s *CodeContainerService) knownStatus() CodeContainerStatus {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return CodeContainerStatus{
		Enabled:                s.cfg.CodeStudio.Enabled,
		ContainerID:            s.containerID,
		State:                  s.state.String(),
		Running:                s.state == StateRunning,
		Image:                  codeStudioImage(s.cfg.CodeStudio),
		WorkspaceHostPath:      s.cfg.WorkspaceDir,
		WorkspaceContainerPath: codeWorkspaceInContainer,
		AutoStopMinutes:        s.cfg.CodeStudio.AutoStopMinutes,
		LastActivity:           s.lastActivity,
		ActiveTerminalSessions: s.activeSessions,
		Resources:              codeStudioResources(s.cfg.CodeStudio),
		Network:                codeStudioStatusNetwork(s.cfg.CodeStudio.AllowNetwork),
		ReadOnly:               s.cfg.ReadOnly,
	}
}

func (s *CodeContainerService) findContainer(ctx context.Context) (string, bool, error) {
	s.lifecycleMu.RLock()
	defer s.lifecycleMu.RUnlock()
	return s.findContainerLocked(ctx)
}

// codeStudioContainerNetworkMode is the Docker HostConfig.NetworkMode for a
// new Code Studio container. An empty mode lets Docker select its default bridge.
func codeStudioContainerNetworkMode(allowNetwork bool) string {
	if allowNetwork {
		return ""
	}
	return "none"
}

// codeStudioStatusNetwork reports that choice as none or bridge while the
// container is not running.
func codeStudioStatusNetwork(allowNetwork bool) string {
	if allowNetwork {
		return "bridge"
	}
	return "none"
}

// codeStudioReportedNetwork maps an inspected Docker network mode onto the
// status value. Empty, default and bridge are Docker's bridge. Any other mode
// stays visible as itself.
func codeStudioReportedNetwork(inspected string) string {
	mode := strings.ToLower(strings.TrimSpace(inspected))
	switch mode {
	case "none":
		return "none"
	case "", "default", "bridge":
		return "bridge"
	default:
		return mode
	}
}

// codeStudioNetworkMatches reports whether an inspected mode is the one the
// grant asks for. Docker reports the default bridge as empty, "default" or
// "bridge". Only "none" matches a container that must stay off the network.
func codeStudioNetworkMatches(inspected string, allowNetwork bool) bool {
	mode := strings.ToLower(strings.TrimSpace(inspected))
	if allowNetwork {
		switch mode {
		case "", "default", "bridge":
			return true
		default:
			return false
		}
	}
	return mode == "none"
}

func (s *CodeContainerService) usesDesiredNetworkLocked(ctx context.Context, containerID string) (bool, error) {
	inspect, err := s.docker.InspectContainer(ctx, containerID)
	if err != nil {
		return false, fmt.Errorf("inspect code studio container network: %w", err)
	}
	return codeStudioNetworkMatches(inspect.NetworkMode, s.cfg.CodeStudio.AllowNetwork), nil
}

func (s *CodeContainerService) usesCurrentWorkspaceMountLocked(ctx context.Context, containerID, expectedWorkspaceDir string) (bool, error) {
	inspect, err := s.docker.InspectContainer(ctx, containerID)
	if err != nil {
		return false, fmt.Errorf("inspect code studio container mounts: %w", err)
	}
	if len(inspect.Mounts) == 0 {
		return true, nil
	}
	for _, mount := range inspect.Mounts {
		if path.Clean(strings.TrimSpace(mount.Destination)) != codeWorkspaceInContainer {
			continue
		}
		source := strings.TrimSpace(mount.Source)
		if codeStudioHostPathMatches(source, expectedWorkspaceDir) {
			return true, nil
		}
		if codeStudioHostPathLooksLegacy(source) {
			return false, nil
		}
		return true, nil
	}
	return false, nil
}

func codeStudioHostPathMatches(source, expected string) bool {
	source = filepath.Clean(strings.TrimSpace(source))
	expected = filepath.Clean(strings.TrimSpace(expected))
	if source == "" || expected == "" {
		return false
	}
	if strings.EqualFold(source, expected) {
		return true
	}
	sourceAbs, sourceErr := filepath.Abs(source)
	expectedAbs, expectedErr := filepath.Abs(expected)
	return sourceErr == nil && expectedErr == nil && strings.EqualFold(filepath.Clean(sourceAbs), filepath.Clean(expectedAbs))
}

func codeStudioHostPathLooksLegacy(source string) bool {
	source = filepath.ToSlash(filepath.Clean(strings.TrimSpace(source)))
	return path.Base(source) == codeWorkspaceDirName || strings.HasSuffix(source, "/"+codeWorkspaceDirName)
}

func (s ContainerState) String() string {
	switch s {
	case StateStopped:
		return "stopped"
	case StateStarting:
		return "starting"
	case StateRunning:
		return "running"
	case StateError:
		return "error"
	default:
		return "unknown"
	}
}

func (s *CodeContainerService) touchLocked() {
	s.lastActivity = time.Now()
	s.resetAutoStopTimerLocked()
}

func (s *CodeContainerService) resetAutoStopTimerLocked() {
	s.timerGeneration++
	generation := s.timerGeneration
	if s.stopTimer != nil {
		s.stopTimer.Stop()
	}
	timeout := s.autoStopAfter
	if s.cfg.CodeStudio.AutoStopMinutes > 0 {
		timeout = time.Duration(s.cfg.CodeStudio.AutoStopMinutes) * time.Minute
	}
	if timeout <= 0 || s.activeSessions > 0 || s.state != StateRunning {
		s.stopTimer = nil
		return
	}
	s.stopTimer = time.AfterFunc(timeout, func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		s.lifecycleMu.Lock()
		defer s.lifecycleMu.Unlock()
		if err := s.stopContainerLocked(ctx, generation); err != nil {
			s.logger.Warn("code studio auto-stop failed", "error", err)
		}
	})
}

func (s *CodeContainerService) findContainerLocked(ctx context.Context) (string, bool, error) {
	containers, err := s.docker.ListContainers(ctx, true)
	if err != nil {
		return "", false, fmt.Errorf("list docker containers: %w", err)
	}
	for _, container := range containers {
		if !codeContainerMatches(container) {
			continue
		}
		inspect, err := s.docker.InspectContainer(ctx, container.ID)
		if err != nil {
			return "", false, fmt.Errorf("inspect code studio container: %w", err)
		}
		return container.ID, inspect.State.Running, nil
	}
	return "", false, nil
}

func (s *CodeContainerService) waitForRunningLocked(ctx context.Context, containerID string) error {
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()
	deadline := time.After(30 * time.Second)
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-deadline:
			return fmt.Errorf("timeout waiting for code studio container to start")
		case <-ticker.C:
			inspect, err := s.docker.InspectContainer(ctx, containerID)
			if err == nil && inspect.State.Running {
				return nil
			}
		}
	}
}

func codeContainerMatches(container CodeDockerContainer) bool {
	if container.ID == codeContainerName {
		return true
	}
	for _, name := range container.Names {
		if strings.TrimPrefix(name, "/") == codeContainerName {
			return true
		}
	}
	return false
}

func codeStudioImage(cfg CodeStudioConfig) string {
	image := strings.TrimSpace(cfg.Image)
	if image == "" {
		return defaultCodeContainerImage
	}
	return image
}

func codeStudioResources(cfg CodeStudioConfig) CodeContainerResources {
	return CodeContainerResources{
		MemoryMB:  codeStudioMemoryMB(cfg),
		CPUCores:  codeStudioCPUCores(cfg),
		PidsLimit: defaultCodeContainerPidsLimit,
	}
}

func codeStudioResourcesPtr(cfg CodeStudioConfig) *CodeContainerResources {
	resources := codeStudioResources(cfg)
	return &resources
}

func codeStudioMemoryMB(cfg CodeStudioConfig) int {
	if cfg.MaxMemoryMB > 0 {
		return cfg.MaxMemoryMB
	}
	return defaultCodeContainerMemoryMB
}

func codeStudioCPUCores(cfg CodeStudioConfig) int {
	if cfg.MaxCPUCores > 0 {
		return cfg.MaxCPUCores
	}
	return defaultCodeContainerCPUCores
}

type missingCodeContainerDocker struct{}

func (missingCodeContainerDocker) ListContainers(ctx context.Context, all bool) ([]CodeDockerContainer, error) {
	return nil, fmt.Errorf("code studio Docker backend is not configured")
}

func (missingCodeContainerDocker) InspectContainer(ctx context.Context, container string) (CodeDockerInspect, error) {
	return CodeDockerInspect{}, fmt.Errorf("code studio Docker backend is not configured")
}

func (missingCodeContainerDocker) EnsureImage(ctx context.Context, image string) error {
	return fmt.Errorf("code studio Docker backend is not configured")
}

func (missingCodeContainerDocker) CreateContainer(ctx context.Context, req CodeDockerCreateRequest) (string, error) {
	return "", fmt.Errorf("code studio Docker backend is not configured")
}

func (missingCodeContainerDocker) ContainerAction(ctx context.Context, container, action string) error {
	return fmt.Errorf("code studio Docker backend is not configured")
}

func (missingCodeContainerDocker) ExecContainer(ctx context.Context, container string, cmd []string, user string, timeout time.Duration) (CodeDockerExecResult, error) {
	return CodeDockerExecResult{}, fmt.Errorf("code studio Docker backend is not configured")
}
