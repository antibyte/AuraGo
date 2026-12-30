package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

type fakeCodeContainerDocker struct {
	inspectErr    error
	containers    []CodeDockerContainer
	inspectByName map[string]CodeDockerInspect
	ensuredImages []string
	creates       []CodeDockerCreateRequest
	actions       []string
	execs         []fakeCodeContainerExec
	execResults   []CodeDockerExecResult
}

type fakeCodeContainerExec struct {
	container string
	cmd       []string
	user      string
}

func TestCodeContainerEnsureStartedSeedsDefaultWorkspace(t *testing.T) {
	t.Parallel()

	workspace := t.TempDir()
	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: workspace,
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	readme := filepath.Join(workspace, "README.md")
	if _, err := os.Stat(readme); err != nil {
		t.Fatalf("default README was not created: %v", err)
	}
	mainGo := filepath.Join(workspace, "hello.go")
	if _, err := os.Stat(mainGo); err != nil {
		t.Fatalf("default Go example was not created: %v", err)
	}
}

func TestCodeContainerEnsureStartedSeedsWorkspaceWhenAlreadyRunning(t *testing.T) {
	t.Parallel()

	workspace := t.TempDir()
	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: workspace,
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake
	svc.state = StateRunning

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if _, err := os.Stat(filepath.Join(workspace, "README.md")); err != nil {
		t.Fatalf("default README was not created for already-running service: %v", err)
	}
}

func (f *fakeCodeContainerDocker) ListContainers(ctx context.Context, all bool) ([]CodeDockerContainer, error) {
	return append([]CodeDockerContainer(nil), f.containers...), nil
}

func (f *fakeCodeContainerDocker) InspectContainer(ctx context.Context, container string) (CodeDockerInspect, error) {
	if f.inspectErr != nil {
		return CodeDockerInspect{}, f.inspectErr
	}
	if f.inspectByName == nil {
		return CodeDockerInspect{}, nil
	}
	return f.inspectByName[container], nil
}

func TestCodeContainerEnsureStartedReconcilesCachedRunningState(t *testing.T) {
	for _, mode := range []string{"stopped", "removed", "inspect error"} {
		t.Run(mode, func(t *testing.T) {
			fake := &fakeCodeContainerDocker{}
			svc := NewCodeContainerService(Config{WorkspaceDir: t.TempDir(), CodeStudio: CodeStudioConfig{Enabled: true}}, nil)
			svc.SetDockerClient(fake)
			if err := svc.EnsureStarted(context.Background()); err != nil {
				t.Fatal(err)
			}
			fake.actions = nil
			switch mode {
			case "stopped":
				inspect := fake.inspectByName["created-1"]
				inspect.State.Running = false
				fake.inspectByName["created-1"] = inspect
			case "removed":
				fake.containers = nil
				delete(fake.inspectByName, "created-1")
			case "inspect error":
				fake.inspectErr = errors.New("daemon unavailable")
			}
			err := svc.EnsureStarted(context.Background())
			if mode == "inspect error" {
				if err == nil || svc.IsRunning() || len(fake.actions) != 0 {
					t.Fatalf("inspection failure must stop startup: err=%v actions=%v", err, fake.actions)
				}
				return
			}
			if err != nil || !svc.IsRunning() {
				t.Fatalf("recovery failed: %v", err)
			}
			if mode == "stopped" && !containsString(fake.actions, "created-1 start") {
				t.Fatal("externally stopped container was not restarted")
			}
			if mode == "removed" && (len(fake.creates) != 2 || !containsString(fake.actions, "created-2 start")) {
				t.Fatal("externally removed container was not recreated")
			}
		})
	}
}

func (f *fakeCodeContainerDocker) EnsureImage(ctx context.Context, image string) error {
	f.ensuredImages = append(f.ensuredImages, image)
	return nil
}

func (f *fakeCodeContainerDocker) CreateContainer(ctx context.Context, req CodeDockerCreateRequest) (string, error) {
	f.creates = append(f.creates, req)
	id := "created-" + strconv.Itoa(len(f.creates))
	name := req.Name
	if name == "" {
		name = codeContainerName
	}
	f.containers = append(f.containers, CodeDockerContainer{ID: id, Names: []string{"/" + name}})
	if f.inspectByName == nil {
		f.inspectByName = map[string]CodeDockerInspect{}
	}
	var mounts []CodeDockerMount
	for _, volume := range req.Volumes {
		separator := strings.LastIndex(volume, ":")
		if separator > 0 {
			mounts = append(mounts, CodeDockerMount{Source: volume[:separator], Destination: volume[separator+1:]})
		}
	}
	if req.Tmpfs["/tmp"] != "" {
		mounts = append(mounts, CodeDockerMount{Type: "tmpfs", Destination: "/tmp"})
	}
	var tmpfs map[string]string
	if len(req.Tmpfs) > 0 {
		tmpfs = make(map[string]string, len(req.Tmpfs))
		for key, value := range req.Tmpfs {
			tmpfs[key] = value
		}
	}
	f.inspectByName[id] = CodeDockerInspect{
		ID:             id,
		Name:           "/" + name,
		State:          CodeDockerState{Running: true},
		Mounts:         mounts,
		Env:            append([]string(nil), req.Env...),
		ReadonlyRootfs: req.ReadonlyRootfs,
		Tmpfs:          tmpfs,
		NetworkMode:    req.NetworkMode,
	}
	return id, nil
}

func (f *fakeCodeContainerDocker) ContainerAction(ctx context.Context, container, action string) error {
	f.actions = append(f.actions, container+" "+action)
	if action == "remove" || action == "rm" {
		f.containers = withoutCodeContainer(f.containers, container)
		return nil
	}
	if f.inspectByName != nil {
		inspect := f.inspectByName[container]
		inspect.State.Running = action == "start"
		if action == "start" && strings.HasPrefix(container, openSCADContainerName+"-oscad-") {
			// One-shot export containers exit as soon as they start. The shared
			// fake has no daemon to flip Running back off.
			inspect.State.Running = false
		}
		f.inspectByName[container] = inspect
	}
	return nil
}

func (f *fakeCodeContainerDocker) ExecContainer(ctx context.Context, container string, cmd []string, user string, timeout time.Duration) (CodeDockerExecResult, error) {
	index := len(f.execs)
	f.execs = append(f.execs, fakeCodeContainerExec{container: container, cmd: append([]string(nil), cmd...), user: user})
	if index < len(f.execResults) {
		return f.execResults[index], nil
	}
	return CodeDockerExecResult{ExitCode: 0}, nil
}

func withoutCodeContainer(containers []CodeDockerContainer, container string) []CodeDockerContainer {
	remaining := make([]CodeDockerContainer, 0, len(containers))
	for _, item := range containers {
		if item.ID == container {
			continue
		}
		drop := false
		for _, name := range item.Names {
			if strings.TrimPrefix(name, "/") == container {
				drop = true
				break
			}
		}
		if !drop {
			remaining = append(remaining, item)
		}
	}
	return remaining
}

func containsString(values []string, want string) bool {
	for _, value := range values {
		if value == want {
			return true
		}
	}
	return false
}

func TestCodeContainerEnsureStartedSeedsContainerWorkspaceAfterCreate(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if len(fake.execs) != 3 {
		t.Fatalf("container exec count = %d, want runtime check, workspace permission repair, and seed", len(fake.execs))
	}
	if fake.execs[1].container != "created-1" || fake.execs[1].user != "0:0" {
		t.Fatalf("container repair exec = %#v, want created-1 as root", fake.execs[1])
	}
	repair := strings.Join(fake.execs[1].cmd, " ")
	for _, want := range []string{
		"chown developer:developer /workspace",
		"chgrp -R developer /workspace/Games",
		"find /workspace/Games -type d -exec chmod 0775",
		"find /workspace/Games -type f -exec chmod 0664",
		"find /workspace/Games -type d -exec chmod a+rwx",
	} {
		if !strings.Contains(repair, want) {
			t.Fatalf("container repair command %q missing %q", repair, want)
		}
	}
	if fake.execs[2].container != "created-1" || fake.execs[2].user != "" {
		t.Fatalf("container seed exec = %#v, want created-1 as default user", fake.execs[2])
	}
	runtimeProbe := strings.Join(fake.execs[0].cmd, " ")
	for _, want := range []string{"command -v node", "command -v python3", "command -v go"} {
		if !strings.Contains(runtimeProbe, want) {
			t.Fatalf("runtime probe command %q missing %q", runtimeProbe, want)
		}
	}
	joined := strings.Join(fake.execs[2].cmd, " ")
	for _, want := range []string{"/workspace", "README.md", "hello.go", "hello.py", "Hello from Code Studio"} {
		if !strings.Contains(joined, want) {
			t.Fatalf("container seed command %q missing %q", joined, want)
		}
	}
}

func TestCodeContainerEnsureStartedCreatesContainerWithNoPortsAndLimits(t *testing.T) {
	t.Parallel()

	workspace := t.TempDir()
	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: workspace,
		DockerHost:   "npipe:////./pipe/docker_engine",
		CodeStudio: CodeStudioConfig{
			Enabled:         true,
			Image:           "custom/code-studio:test",
			AutoStopMinutes: 30,
			MaxMemoryMB:     2048,
			MaxCPUCores:     1,
		},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if !svc.IsRunning() {
		t.Fatal("service should report running after successful create/start")
	}
	if len(fake.creates) != 1 {
		t.Fatalf("create count = %d, want 1", len(fake.creates))
	}
	if len(fake.ensuredImages) != 1 || fake.ensuredImages[0] != "custom/code-studio:test" {
		t.Fatalf("ensured images = %#v, want custom image ensured before create", fake.ensuredImages)
	}
	req := fake.creates[0]
	if req.Image != "custom/code-studio:test" {
		t.Fatalf("image = %q, want custom image", req.Image)
	}
	if len(req.Ports) != 0 {
		t.Fatalf("ports = %#v, want no host ports", req.Ports)
	}
	if req.Restart != "no" {
		t.Fatalf("restart policy = %q, want no", req.Restart)
	}
	if req.NetworkMode != "none" {
		t.Fatalf("network mode = %q, want none", req.NetworkMode)
	}
	if req.User != "developer" {
		t.Fatalf("user = %q, want developer", req.User)
	}
	if len(req.SecurityOpt) != 1 || req.SecurityOpt[0] != "no-new-privileges:true" {
		t.Fatalf("security opts = %#v, want no-new-privileges", req.SecurityOpt)
	}
	if len(req.CapDrop) != 1 || req.CapDrop[0] != "ALL" {
		t.Fatalf("cap drop = %#v, want ALL", req.CapDrop)
	}
	if len(req.CapAdd) != 2 || req.CapAdd[0] != "CHOWN" || req.CapAdd[1] != "FOWNER" {
		t.Fatalf("cap add = %#v, want CHOWN and FOWNER for workspace permission repair", req.CapAdd)
	}
	if req.Resources == nil || req.Resources.MemoryMB != 2048 || req.Resources.CPUCores != 1 || req.Resources.PidsLimit != defaultCodeContainerPidsLimit {
		t.Fatalf("resources = %#v, want configured memory/cpu and default pids", req.Resources)
	}
	wantBind := workspace + ":" + codeWorkspaceInContainer
	if len(req.Volumes) != 1 || req.Volumes[0] != wantBind {
		t.Fatalf("volumes = %#v, want %q", req.Volumes, wantBind)
	}
}

func TestCodeContainerEnsureStartedCreatesBridgeContainerWhenNetworkAllowed(t *testing.T) {
	t.Parallel()

	workspace := t.TempDir()
	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: workspace,
		CodeStudio:   CodeStudioConfig{Enabled: true, AllowNetwork: true},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if len(fake.creates) != 1 {
		t.Fatalf("create count = %d, want 1", len(fake.creates))
	}
	req := fake.creates[0]
	if req.NetworkMode != "" {
		t.Fatalf("network mode = %q, want empty so Docker uses the default bridge", req.NetworkMode)
	}
	for _, volume := range req.Volumes {
		if strings.Contains(strings.ToLower(volume), "docker.sock") {
			t.Fatalf("volumes = %#v, want no docker socket", req.Volumes)
		}
	}
	if req.User != "developer" {
		t.Fatalf("user = %q, want developer", req.User)
	}
	if len(req.SecurityOpt) != 1 || req.SecurityOpt[0] != "no-new-privileges:true" {
		t.Fatalf("security opts = %#v, want no-new-privileges", req.SecurityOpt)
	}
	if len(req.CapDrop) != 1 || req.CapDrop[0] != "ALL" {
		t.Fatalf("cap drop = %#v, want ALL", req.CapDrop)
	}
	if len(req.CapAdd) != 2 || req.CapAdd[0] != "CHOWN" || req.CapAdd[1] != "FOWNER" {
		t.Fatalf("cap add = %#v, want CHOWN and FOWNER", req.CapAdd)
	}
	status := svc.Status(context.Background())
	if status.Network != "bridge" {
		t.Fatalf("status network = %q, want bridge", status.Network)
	}
}

func TestCodeContainerEnsureStartedKeepsBridgeWhenNetworkAllowed(t *testing.T) {
	t.Parallel()

	for _, mode := range []struct {
		name string
		mode string
	}{{"empty", ""}, {"default", "default"}, {"bridge", "bridge"}} {
		t.Run(mode.name, func(t *testing.T) {
			workspace := t.TempDir()
			fake := &fakeCodeContainerDocker{
				containers: []CodeDockerContainer{{ID: "bridge-1", Names: []string{"/" + codeContainerName}}},
				inspectByName: map[string]CodeDockerInspect{
					"bridge-1": {
						ID:          "bridge-1",
						Name:        "/" + codeContainerName,
						State:       CodeDockerState{Running: true},
						NetworkMode: mode.mode,
						Mounts: []CodeDockerMount{{
							Source:      workspace,
							Destination: codeWorkspaceInContainer,
						}},
					},
				},
			}
			svc := NewCodeContainerService(Config{
				WorkspaceDir: workspace,
				CodeStudio:   CodeStudioConfig{Enabled: true, AllowNetwork: true},
			}, nil)
			svc.docker = fake

			if err := svc.EnsureStarted(context.Background()); err != nil {
				t.Fatalf("EnsureStarted returned error: %v", err)
			}
			if containsString(fake.actions, "bridge-1 remove") || len(fake.creates) != 0 {
				t.Fatalf("actions = %#v creates = %d, want the bridged container kept", fake.actions, len(fake.creates))
			}
		})
	}
}

func TestCodeContainerEnsureStartedFallsBackToLocalRuntimeImageWhenDefaultStillMissingRuntime(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{
		execResults: []CodeDockerExecResult{
			{ExitCode: 127, Output: "go not found\npython3 not found\n"},
			{ExitCode: 0},
			{ExitCode: 0},
		},
	}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if len(fake.creates) != 2 {
		t.Fatalf("create count = %d, want default container plus local runtime fallback", len(fake.creates))
	}
	if fake.creates[0].Image != defaultCodeContainerImage {
		t.Fatalf("first image = %q, want default image", fake.creates[0].Image)
	}
	if fake.creates[1].Image != "aurago/code-studio-runtime:latest" {
		t.Fatalf("fallback image = %q, want local runtime fallback", fake.creates[1].Image)
	}
	if !containsString(fake.ensuredImages, defaultCodeContainerImage) {
		t.Fatalf("ensured images = %#v, want default image ensured", fake.ensuredImages)
	}
	if !containsString(fake.ensuredImages, "aurago/code-studio-runtime:latest") {
		t.Fatalf("ensured images = %#v, want local runtime fallback ensured", fake.ensuredImages)
	}
	if !containsString(fake.actions, "created-1 remove") {
		t.Fatalf("actions = %#v, want failed default container removal", fake.actions)
	}
}

func TestCodeContainerEnsureStartedStartsExistingStoppedContainer(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{
		containers: []CodeDockerContainer{{ID: "abc123", Names: []string{"/" + codeContainerName}}},
		inspectByName: map[string]CodeDockerInspect{
			"abc123": {ID: "abc123", Name: "/" + codeContainerName, State: CodeDockerState{Running: false}, NetworkMode: "none"},
		},
	}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		DockerHost:   "unix:///var/run/docker.sock",
		CodeStudio:   CodeStudioConfig{Enabled: true, AutoStopMinutes: 30},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}
	if len(fake.creates) != 0 {
		t.Fatalf("create count = %d, want existing container start only", len(fake.creates))
	}
	if len(fake.actions) != 1 || fake.actions[0] != "abc123 start" {
		t.Fatalf("actions = %#v, want abc123 start", fake.actions)
	}
}

func TestCodeContainerAutoStopTimerStopsAfterInactivity(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake
	svc.autoStopAfter = 20 * time.Millisecond

	if err := svc.EnsureStarted(context.Background()); err != nil {
		t.Fatalf("EnsureStarted returned error: %v", err)
	}

	deadline := time.After(500 * time.Millisecond)
	for {
		if !svc.IsRunning() {
			return
		}
		select {
		case <-deadline:
			t.Fatal("container did not auto-stop before deadline")
		default:
			time.Sleep(10 * time.Millisecond)
		}
	}
}

type codeContainerIdleStopDocker struct {
	*fakeCodeContainerDocker
	inspectCalls   int
	inspectErrorAt int
	stopError      error
	leaveRunning   bool
}

func (d *codeContainerIdleStopDocker) InspectContainer(ctx context.Context, container string) (CodeDockerInspect, error) {
	d.inspectCalls++
	if d.inspectErrorAt == d.inspectCalls {
		return CodeDockerInspect{}, errors.New("inspect failed")
	}
	return d.fakeCodeContainerDocker.InspectContainer(ctx, container)
}

func (d *codeContainerIdleStopDocker) ContainerAction(ctx context.Context, container, action string) error {
	if action == "stop" && d.stopError != nil {
		d.actions = append(d.actions, container+" "+action)
		return d.stopError
	}
	if action == "stop" && d.leaveRunning {
		d.actions = append(d.actions, container+" "+action)
		return nil
	}
	return d.fakeCodeContainerDocker.ContainerAction(ctx, container, action)
}

func TestCodeContainerIdleStopLogsOnlyAfterInspectConfirmsStop(t *testing.T) {
	const id = "0123456789abcdef0123456789abcdef"

	newService := func(t *testing.T) (*CodeContainerService, *codeContainerIdleStopDocker, *bytes.Buffer, uint64) {
		logOutput := new(bytes.Buffer)
		logger := slog.New(slog.NewJSONHandler(logOutput, nil))
		base := &fakeCodeContainerDocker{
			containers: []CodeDockerContainer{{ID: id, Names: []string{"/" + codeContainerName}}},
			inspectByName: map[string]CodeDockerInspect{
				id: {ID: id, Name: "/" + codeContainerName, State: CodeDockerState{Running: true}},
			},
		}
		docker := &codeContainerIdleStopDocker{fakeCodeContainerDocker: base}
		svc := NewCodeContainerService(Config{WorkspaceDir: t.TempDir(), CodeStudio: CodeStudioConfig{Enabled: true}}, logger)
		svc.autoStopAfter = 0
		svc.SetDockerClient(docker)
		svc.markRunning(id)
		return svc, docker, logOutput, svc.timerGeneration
	}
	stopLogged := func(output string) bool {
		return strings.Contains(output, `"msg":"Code Studio idle-timeout stop request completed"`)
	}

	t.Run("confirmed timer transition logs bounded evidence", func(t *testing.T) {
		svc, docker, logOutput, generation := newService(t)
		if err := svc.stopContainerLocked(context.Background(), generation); err != nil {
			t.Fatal(err)
		}
		output := logOutput.String()
		for _, want := range []string{`"reason":"idle_timeout"`, `"container_ref":"0123456789ab"`, `"request_result":"ok"`, `"inspected_running_before":true`, `"inspected_running_after":false`} {
			if !strings.Contains(output, want) {
				t.Fatalf("idle stop evidence lacks %s: %s", want, output)
			}
		}
		if strings.Contains(output, id) || len(docker.actions) != 1 {
			t.Fatalf("idle stop log leaked the full ID or missed the stop: actions=%v log=%s", docker.actions, output)
		}
		if svc.IsRunning() || svc.containerID != "" || !stopLogged(output) {
			t.Fatal("confirmed idle stop must clear the cached running container and record the request")
		}
	})

	t.Run("a short reference is pinned to the inspected full ID", func(t *testing.T) {
		svc, docker, logOutput, generation := newService(t)
		svc.containerID = id[:12]
		docker.inspectByName[id[:12]] = docker.inspectByName[id]
		if err := svc.stopContainerLocked(t.Context(), generation); err != nil {
			t.Fatal(err)
		}
		if len(docker.actions) != 1 || docker.actions[0] != id+" stop" || !stopLogged(logOutput.String()) {
			t.Fatalf("idle stop must use the inspected ID: actions=%v log=%s", docker.actions, logOutput.String())
		}
	})

	t.Run("already stopped is a no-op", func(t *testing.T) {
		svc, docker, logOutput, generation := newService(t)
		inspect := docker.inspectByName[id]
		inspect.State.Running = false
		docker.inspectByName[id] = inspect
		if err := svc.stopContainerLocked(context.Background(), generation); err != nil {
			t.Fatal(err)
		}
		if len(docker.actions) != 0 || stopLogged(logOutput.String()) {
			t.Fatalf("a no-op emitted a stop or success log: actions=%v log=%s", docker.actions, logOutput.String())
		}
	})

	t.Run("removed before inspection", func(t *testing.T) {
		svc, docker, logOutput, generation := newService(t)
		docker.containers = nil
		docker.inspectErrorAt = 1
		if err := svc.stopContainerLocked(t.Context(), generation); err != nil {
			t.Fatal(err)
		}
		if len(docker.actions) != 0 || stopLogged(logOutput.String()) || svc.IsRunning() {
			t.Fatal("missing container must be forgotten without requesting or attributing a stop")
		}
	})

	t.Run("stale timer and active lease do not stop", func(t *testing.T) {
		svc, docker, logOutput, generation := newService(t)
		svc.mu.Lock()
		svc.timerGeneration++
		svc.mu.Unlock()
		if err := svc.stopContainerLocked(context.Background(), generation); err != nil {
			t.Fatal(err)
		}
		if len(docker.actions) != 0 || stopLogged(logOutput.String()) {
			t.Fatalf("stale timer emitted a stop or success log: actions=%v log=%s", docker.actions, logOutput.String())
		}

		svc, docker, logOutput, _ = newService(t)
		release, err := svc.HoldTerminal(context.Background(), id)
		if err != nil {
			t.Fatal(err)
		}
		generation = svc.timerGeneration
		if err := svc.stopContainerLocked(context.Background(), generation); err != nil {
			t.Fatal(err)
		}
		release()
		if len(docker.actions) != 0 || stopLogged(logOutput.String()) {
			t.Fatalf("active lease emitted a stop or success log: actions=%v log=%s", docker.actions, logOutput.String())
		}
	})

	t.Run("manual stop does not claim an idle timeout", func(t *testing.T) {
		svc, docker, logOutput, _ := newService(t)
		if err := svc.Stop(context.Background()); err != nil {
			t.Fatal(err)
		}
		if len(docker.actions) != 1 || stopLogged(logOutput.String()) {
			t.Fatalf("manual stop was attributed to idle timeout: actions=%v log=%s", docker.actions, logOutput.String())
		}
	})

	t.Run("failed request or incomplete inspect gives no success log", func(t *testing.T) {
		for _, mode := range []string{"stop failed", "inspect before failed", "inspect after failed", "still running after request"} {
			t.Run(mode, func(t *testing.T) {
				svc, docker, logOutput, generation := newService(t)
				switch mode {
				case "stop failed":
					docker.stopError = errors.New("stop failed")
				case "inspect before failed":
					docker.inspectErrorAt = 1
				case "inspect after failed":
					docker.inspectErrorAt = 2
				case "still running after request":
					docker.leaveRunning = true
				}
				svc.autoStopAfter = time.Hour
				if err := svc.stopContainerLocked(t.Context(), generation); err == nil {
					t.Error("unconfirmed stop returned success")
				}
				if svc.stopTimer == nil {
					t.Error("idle stop timer was not rearmed")
				} else {
					svc.stopTimer.Stop()
				}
				if !svc.IsRunning() || svc.containerID != id {
					t.Error("an unconfirmed stop cleared the last known running state")
				}
				if mode == "inspect before failed" && len(docker.actions) != 0 {
					t.Fatal("sent a stop without confirming the container was running")
				}
				if stopLogged(logOutput.String()) {
					t.Fatalf("unconfirmed stop emitted a success log: %s", logOutput.String())
				}
			})
		}
	})
}

func TestCodeContainerStatusUsesDefaultsWithoutStartingContainer(t *testing.T) {
	t.Parallel()

	workspace := t.TempDir()
	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: workspace,
		CodeStudio:   CodeStudioConfig{Enabled: true},
	}, nil)
	svc.docker = fake

	status := svc.Status(context.Background())
	if !status.Enabled {
		t.Fatal("status should preserve enabled flag")
	}
	if status.State != "stopped" || status.Running {
		t.Fatalf("status state/running = %q/%v, want stopped/false", status.State, status.Running)
	}
	if status.Image != defaultCodeContainerImage {
		t.Fatalf("image = %q, want default image", status.Image)
	}
	if status.Image != "ghcr.io/antibyte/aurago-code-studio:latest" {
		t.Fatalf("default code studio image = %q, want published image", status.Image)
	}
	if status.WorkspaceHostPath != workspace {
		t.Fatalf("workspace host path = %q", status.WorkspaceHostPath)
	}
	if status.WorkspaceContainerPath != codeWorkspaceInContainer {
		t.Fatalf("workspace container path = %q", status.WorkspaceContainerPath)
	}
	if status.Resources.MemoryMB != defaultCodeContainerMemoryMB ||
		status.Resources.CPUCores != defaultCodeContainerCPUCores ||
		status.Resources.PidsLimit != defaultCodeContainerPidsLimit {
		t.Fatalf("resources = %+v, want safe defaults", status.Resources)
	}
	if status.Network != "none" {
		t.Fatalf("network = %q, want none", status.Network)
	}
	if status.ReadOnly {
		t.Fatal("read only should stay false")
	}
	raw, err := json.Marshal(status)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), "workspace_host_path") {
		t.Fatalf("status JSON exposes the host path: %s", raw)
	}
}

func TestCodeContainerStatusReflectsDockerRunningState(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{
		containers: []CodeDockerContainer{{ID: "running-1", Names: []string{"/" + codeContainerName}}},
		inspectByName: map[string]CodeDockerInspect{
			"running-1": {ID: "running-1", Name: "/" + codeContainerName, State: CodeDockerState{Running: true}},
		},
	}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio: CodeStudioConfig{
			Enabled:         true,
			Image:           "custom/code-studio:test",
			AutoStopMinutes: 45,
			MaxMemoryMB:     1024,
			MaxCPUCores:     1,
		},
	}, nil)
	svc.docker = fake

	status := svc.Status(context.Background())
	if status.ContainerID != "running-1" {
		t.Fatalf("container id = %q, want running-1", status.ContainerID)
	}
	if !status.Running || status.State != "running" {
		t.Fatalf("status state/running = %q/%v, want running/true", status.State, status.Running)
	}
	if status.Image != "custom/code-studio:test" {
		t.Fatalf("image = %q, want configured image", status.Image)
	}
	if status.AutoStopMinutes != 45 {
		t.Fatalf("auto stop = %d, want 45", status.AutoStopMinutes)
	}
	if status.Resources.MemoryMB != 1024 || status.Resources.CPUCores != 1 {
		t.Fatalf("resources = %+v, want configured resource limits", status.Resources)
	}
	if status.Network != "bridge" {
		t.Fatalf("network = %q, want bridge from an empty inspect mode", status.Network)
	}
}

func TestCodeContainerStatusReportsInspectedNetworkAndReadOnly(t *testing.T) {
	t.Parallel()

	cases := []struct {
		name        string
		mode        string
		allow       bool
		wantNetwork string
	}{
		{name: "none", mode: "none", allow: true, wantNetwork: "none"},
		{name: "host", mode: "host", allow: false, wantNetwork: "host"},
		{name: "bridge alias", mode: "Default", allow: false, wantNetwork: "bridge"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fake := &fakeCodeContainerDocker{
				containers: []CodeDockerContainer{{ID: "running-1", Names: []string{"/" + codeContainerName}}},
				inspectByName: map[string]CodeDockerInspect{
					"running-1": {ID: "running-1", Name: "/" + codeContainerName, State: CodeDockerState{Running: true}, NetworkMode: tc.mode},
				},
			}
			svc := NewCodeContainerService(Config{
				ReadOnly:     true,
				WorkspaceDir: t.TempDir(),
				CodeStudio:   CodeStudioConfig{Enabled: true, AllowNetwork: tc.allow},
			}, nil)
			svc.docker = fake

			status := svc.Status(context.Background())
			if !status.Running || status.Network != tc.wantNetwork || !status.ReadOnly {
				t.Fatalf("status running/network/read_only = %v/%q/%v, want true/%s/true", status.Running, status.Network, status.ReadOnly, tc.wantNetwork)
			}
			raw, err := json.Marshal(status)
			if err != nil {
				t.Fatal(err)
			}
			if !strings.Contains(string(raw), `"read_only":true`) || strings.Contains(string(raw), "workspace_host_path") {
				t.Fatalf("status JSON = %s", raw)
			}
		})
	}
}

func TestCodeContainerStatusUsesSingleInspect(t *testing.T) {
	t.Parallel()

	fake := &failLaterCodeContainerInspect{
		fakeCodeContainerDocker: fakeCodeContainerDocker{
			containers: []CodeDockerContainer{{ID: "running-1", Names: []string{"/" + codeContainerName}}},
			inspectByName: map[string]CodeDockerInspect{
				"running-1": {ID: "running-1", Name: "/" + codeContainerName, State: CodeDockerState{Running: true}, NetworkMode: "none"},
			},
		},
	}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio:   CodeStudioConfig{Enabled: true, AllowNetwork: true},
	}, nil)
	svc.docker = fake

	status := svc.Status(context.Background())
	if status.Error != "" || !status.Running || status.Network != "none" || fake.calls != 1 {
		t.Fatalf("status error/running/network = %q/%v/%q calls=%d, want empty/true/none and one inspect", status.Error, status.Running, status.Network, fake.calls)
	}
}

type failLaterCodeContainerInspect struct {
	fakeCodeContainerDocker
	calls int
}

func (f *failLaterCodeContainerInspect) InspectContainer(ctx context.Context, container string) (CodeDockerInspect, error) {
	f.calls++
	if f.calls > 1 {
		return CodeDockerInspect{}, errors.New("inspect unavailable")
	}
	return f.fakeCodeContainerDocker.InspectContainer(ctx, container)
}

func TestCodeContainerDisabledDoesNotTouchDocker(t *testing.T) {
	t.Parallel()

	fake := &fakeCodeContainerDocker{}
	svc := NewCodeContainerService(Config{
		WorkspaceDir: t.TempDir(),
		CodeStudio:   CodeStudioConfig{Enabled: false},
	}, nil)
	svc.docker = fake

	if err := svc.EnsureStarted(context.Background()); err == nil {
		t.Fatal("expected disabled error")
	}
	if len(fake.ensuredImages) != 0 || len(fake.creates) != 0 || len(fake.actions) != 0 {
		t.Fatalf("docker was touched despite disabled code studio: ensured=%v creates=%v actions=%v", fake.ensuredImages, fake.creates, fake.actions)
	}
}
