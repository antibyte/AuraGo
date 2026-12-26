package desktop

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

const (
	codeUpdateOldImage = "sha256:old"
	codeUpdateNewImage = "sha256:new"
)

type codeUpdateContainer struct{ CodeDockerInspect }

// codeUpdateDocker is a Docker host with images, a registry and containers. log has every
// call that changes something.
type codeUpdateDocker struct {
	mu         sync.Mutex
	registry   map[string]string // name to ID
	images     map[string]string
	gone       string // the ID of an image that was deleted
	containers []*codeUpdateContainer
	created    int
	fail       map[string]error  // by the line of the log, or list and inspect
	before     map[string]func() // runs before the call has its effect
	log        []string
	execs      []string // what ran in a container
	inspected  func(*CodeDockerInspect)
}

func codeUpdateID(n int) string { return fmt.Sprintf("%012x%052x", 0xc0de0000+n, n) }

func newCodeUpdateDocker(workspace string) *codeUpdateDocker {
	d := &codeUpdateDocker{
		registry: map[string]string{defaultCodeContainerImage: codeUpdateNewImage},
		images:   map[string]string{defaultCodeContainerImage: codeUpdateOldImage},
		fail:     map[string]error{}, before: map[string]func(){},
	}
	for i, name := range []string{"aurago-code-studio-2", "my-aurago-code-studio", codeContainerName, "postgres"} {
		c := &codeUpdateContainer{}
		c.ID, c.Name, c.ImageID, c.NetworkMode = codeUpdateID(100+i), "/"+name, codeUpdateOldImage, "none"
		c.State.Running = true
		c.Mounts = []CodeDockerMount{{Type: "bind", Source: workspace, Destination: codeWorkspaceInContainer}}
		d.containers = append(d.containers, c)
	}
	return d
}

var codeUpdateOldID = codeUpdateID(102)

func (d *codeUpdateDocker) find(id string) *codeUpdateContainer {
	for _, c := range d.containers {
		if len(id) >= 12 && strings.HasPrefix(c.ID, id) || strings.TrimPrefix(c.Name, "/") == id {
			return c
		}
	}
	return nil
}

// call logs a change and returns the error it shall fail with. The caller holds no lock.
func (d *codeUpdateDocker) call(ctx context.Context, line string) error {
	d.mu.Lock()
	d.log = append(d.log, line)
	before, err := d.before[line], d.fail[line]
	d.mu.Unlock()
	if before != nil {
		before()
	}
	return errors.Join(err, ctx.Err())
}

// say names a container in the log by its image, so that the lines do not depend on IDs.
func (d *codeUpdateDocker) say(action, id string) string {
	d.mu.Lock()
	defer d.mu.Unlock()
	c := d.find(id)
	if c == nil {
		return action + " unknown " + id
	}
	if c.Name != "/"+codeContainerName {
		return action + " THE WRONG CONTAINER " + c.Name
	}
	return action + " " + strings.TrimPrefix(c.ImageID, "sha256:")
}

func (d *codeUpdateDocker) ListContainers(context.Context, bool) ([]CodeDockerContainer, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var all []CodeDockerContainer
	for _, c := range d.containers {
		all = append(all, CodeDockerContainer{ID: c.ID[:12], Names: []string{c.Name}}) // the list has short IDs
	}
	return all, d.fail["list"]
}

func (d *codeUpdateDocker) InspectContainer(_ context.Context, id string) (CodeDockerInspect, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	c := d.find(id)
	if err := d.fail["inspect"]; err != nil || c == nil {
		return CodeDockerInspect{}, errors.Join(err, errors.New("no answer about "+id))
	}
	found := c.CodeDockerInspect
	if d.inspected != nil {
		d.inspected(&found)
	}
	return found, nil
}

func (d *codeUpdateDocker) EnsureImage(ctx context.Context, name string) error {
	return d.call(ctx, "load "+strings.TrimSuffix(path.Base(name), ":latest"))
}

func (d *codeUpdateDocker) LocalImage(_ context.Context, name string) (CodeDockerImage, bool, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if strings.HasPrefix(name, "sha256:") {
		return CodeDockerImage{ID: name}, name != d.gone, nil
	}
	id, ok := d.images[name]
	return CodeDockerImage{ID: id}, ok, d.fail["image"]
}

func (d *codeUpdateDocker) PullImage(ctx context.Context, name string) error {
	if err := d.call(ctx, "pull"); err != nil {
		return err
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	id, ok := d.registry[name]
	if !ok {
		return fmt.Errorf("%w: %s", ErrCodeImageNotInRegistry, name)
	}
	if id != "" {
		d.images[name] = id
	}
	return nil
}

func (d *codeUpdateDocker) CreateContainer(ctx context.Context, req CodeDockerCreateRequest) (string, error) {
	image := req.Image
	d.mu.Lock()
	if id, ok := d.images[image]; ok {
		image = id
	}
	taken := d.find(req.Name) != nil
	d.mu.Unlock()
	if err := d.call(ctx, "create "+strings.TrimPrefix(image, "sha256:")); err != nil {
		return "", err
	}
	if taken {
		return "", errors.New("the name is taken")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.created++
	c := &codeUpdateContainer{}
	c.ID, c.Name, c.ImageID, c.NetworkMode = codeUpdateID(d.created), "/"+req.Name, image, req.NetworkMode
	source, _ := strings.CutSuffix(req.Volumes[0], ":"+codeWorkspaceInContainer)
	c.Mounts = []CodeDockerMount{{Type: "bind", Source: source, Destination: codeWorkspaceInContainer}}
	d.containers = append(d.containers, c)
	return c.ID, nil
}

func (d *codeUpdateDocker) ContainerAction(ctx context.Context, id, action string) error {
	err := d.call(ctx, d.say(action, id))
	d.mu.Lock()
	defer d.mu.Unlock()
	c := d.find(id)
	if err != nil || c == nil {
		return errors.Join(err, errors.New(action+" failed"))
	}
	switch action {
	case "start":
		c.State.Running = true
	case "stop":
		c.State.Running = false
	default: // removes running containers and volumes: never part of an update
		d.log = append(d.log, "FORCED "+action)
	}
	return nil
}

func (d *codeUpdateDocker) RemoveContainer(ctx context.Context, id string) error {
	if len(id) != 64 {
		return errors.New("only a full ID is safe: " + id)
	}
	err := d.call(ctx, d.say("remove", id))
	d.mu.Lock()
	defer d.mu.Unlock()
	c := d.find(id)
	if err != nil || c == nil || c.State.Running {
		return errors.Join(err, errors.New("not removed"))
	}
	d.containers = slices.DeleteFunc(d.containers, func(other *codeUpdateContainer) bool { return other == c })
	return nil
}

func (d *codeUpdateDocker) ExecContainer(_ context.Context, id string, cmd []string, user string, _ time.Duration) (CodeDockerExecResult, error) {
	line := d.say("probe", id)
	switch {
	case user != "":
		line = d.say("repair", id)
	case strings.Contains(cmd[2], "seed_all"):
		line = d.say("seed", id)
	}
	d.mu.Lock()
	before := d.before[line]
	d.mu.Unlock()
	if before != nil {
		before()
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	d.execs = append(d.execs, line)
	if d.fail["no tools "+line] != nil {
		return CodeDockerExecResult{ExitCode: 127, Output: "go not found"}, nil
	}
	return CodeDockerExecResult{}, d.fail[line]
}

func newCodeUpdateService(t *testing.T) (*CodeContainerService, *codeUpdateDocker, string) {
	t.Helper()
	workspace := t.TempDir()
	if err := os.WriteFile(filepath.Join(workspace, "mine.go"), []byte("package mine"), 0o600); err != nil {
		t.Fatal(err)
	}
	docker := newCodeUpdateDocker(workspace)
	svc := NewCodeContainerService(Config{WorkspaceDir: workspace, CodeStudio: CodeStudioConfig{Enabled: true}}, nil)
	svc.SetDockerClient(docker)
	return svc, docker, workspace
}

// runningCodeUpdateService also has the old container in use.
func runningCodeUpdateService(t *testing.T) (*CodeContainerService, *codeUpdateDocker, string) {
	t.Helper()
	svc, docker, workspace := newCodeUpdateService(t)
	if err := svc.EnsureStarted(t.Context()); err != nil {
		t.Fatal(err)
	}
	if len(docker.log) > 0 {
		t.Fatalf("the old container is not taken over as it is: %q", docker.log)
	}
	return svc, docker, workspace
}

func TestCodeContainerUpdate(t *testing.T) {
	broken := errors.New("broken")
	renewed := []string{"pull", "stop old", "remove old", "create new", "start new"}
	restored := []string{"stop new", "remove new", "create old", "start old"}
	for name, tc := range map[string]struct {
		prepare    func(*CodeContainerService, *codeUpdateDocker)
		code, left string
		log        []string // the changes, in their order
		phases     string
	}{
		"a newer image": {nil, "", CodeWorkspaceRenewed, renewed, "loading ending starting"},
		"a container that is not running": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.find(codeUpdateOldID).State.Running = false },
			"", CodeWorkspaceRenewed, []string{"pull", "remove old", "create new", "start new"}, "loading ending starting"},
		"no container yet": {func(s *CodeContainerService, d *codeUpdateDocker) {
			d.containers = slices.Delete(d.containers, 2, 3)
			s.setState(StateStopped)
		}, "", CodeWorkspaceRenewed, []string{"pull", "create new", "start new"}, "loading starting"},
		"the same image": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.registry[defaultCodeContainerImage] = codeUpdateOldImage
		},
			"", CodeWorkspaceCurrent, []string{"pull"}, "loading"},
		"an image that was only built here": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			delete(d.registry, defaultCodeContainerImage)
			d.images[defaultCodeContainerImage] = codeUpdateNewImage
		}, "", CodeWorkspaceRenewed, renewed, "loading ending starting"},

		// A failure at each step.
		"the download fails": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["pull"] = broken
			d.images[defaultCodeContainerImage] = codeUpdateNewImage // from an earlier download: still no reason to end anything
		}, "image_pull_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"no registry has the image and nothing is new": {func(_ *CodeContainerService, d *codeUpdateDocker) { delete(d.registry, defaultCodeContainerImage) },
			"image_pull_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"the image is not there after the download": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.registry[defaultCodeContainerImage] = ""
			delete(d.images, defaultCodeContainerImage)
		}, "image_pull_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker does not show the image": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["image"] = broken },
			"image_pull_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker lists no containers": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["list"] = broken },
			"container_inspect_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker does not show the container": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["inspect"] = broken },
			"container_inspect_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker shows a container with another name": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.inspected = func(found *CodeDockerInspect) { found.Name = "/postgres" }
		}, "container_inspect_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker shows a container with another ID": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.inspected = func(found *CodeDockerInspect) { found.ID = codeUpdateID(103) }
		}, "container_inspect_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"Docker does not say which image the container has": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.inspected = func(found *CodeDockerInspect) { found.ImageID = "" }
		}, "container_inspect_failed", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"the workspace folder is gone": {func(s *CodeContainerService, _ *codeUpdateDocker) {
			s.cfg.WorkspaceDir = filepath.Join(s.cfg.WorkspaceDir, "gone")
		}, "workspace_missing", CodeWorkspaceUnchanged, []string{"pull"}, "loading"},
		"the old container does not stop": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["stop old"] = broken },
			"container_stop_failed", CodeWorkspaceUnchanged, []string{"pull", "stop old"}, "loading ending"},
		"the old container stops with an error": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["stop old"] = broken
			d.before["stop old"] = func() { d.find(codeUpdateOldID).State.Running = false }
		}, "", CodeWorkspaceRenewed, renewed, "loading ending starting"},
		"nobody knows whether the old container has stopped": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["stop old"] = broken
			d.before["stop old"] = func() { d.fail["inspect"] = broken }
		}, "container_stop_failed", CodeWorkspaceStopped, []string{"pull", "stop old"}, "loading ending"},
		"the old container cannot be removed": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["remove old"] = broken },
			"container_remove_failed", CodeWorkspaceStopped, []string{"pull", "stop old", "remove old"}, "loading ending"},
		"the old container goes with an error": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["remove old"] = broken
			d.before["remove old"] = func() { d.containers = slices.Delete(d.containers, 2, 3) }
		}, "", CodeWorkspaceRenewed, renewed, "loading ending starting"},
		"the new container cannot be created": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["create new"] = broken },
			"container_start_failed", CodeWorkspaceRestored, []string{"pull", "stop old", "remove old", "create new", "create old", "start old"}, "loading ending starting"},
		"the new container does not start": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["start new"] = broken },
			"container_start_failed", CodeWorkspaceRestored, slices.Concat(renewed, restored), "loading ending starting"},
		"the new image lacks programs": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["no tools probe new"] = broken },
			"container_start_failed", CodeWorkspaceRestored, slices.Concat(renewed, restored), "loading ending starting"},
		"the workspace is not writable in the new container": {func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["repair new"] = broken },
			"container_start_failed", CodeWorkspaceRestored, slices.Concat(renewed, restored), "loading ending starting"},
		"the old image does not start either": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["start new"], d.fail["start old"] = broken, broken
		}, "container_start_failed", CodeWorkspaceStopped, slices.Concat(renewed, restored), "loading ending starting"},
		"the failed container cannot be removed": {func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["start new"], d.fail["remove new"] = broken, broken
		}, "container_start_failed", CodeWorkspaceStopped, slices.Concat(renewed, restored[:2]), "loading ending starting"},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, workspace := runningCodeUpdateService(t)
			if tc.prepare != nil {
				tc.prepare(svc, docker)
			}
			var phases []string
			left, err := svc.Update(t.Context(), func(phase string) { phases = append(phases, phase) })
			var failed *CodeContainerUpdateError
			if errors.As(err, &failed); left != tc.left || (err == nil) != (tc.code == "") || err != nil && (failed == nil || failed.Code != tc.code || failed.Left != tc.left) {
				t.Errorf("result = %q, %v; want %q with the code %q", left, err, tc.left, tc.code)
			}
			if !reflect.DeepEqual(docker.log, tc.log) {
				t.Errorf("changes:\n got %q\nwant %q", docker.log, tc.log)
			}
			if got := strings.Join(phases, " "); got != tc.phases {
				t.Errorf("phases = %q, want %q", got, tc.phases)
			}

			// Whatever has happened: the trouble is over, and the normal start works.
			clear(docker.fail)
			clear(docker.before)
			docker.log, docker.inspected, svc.cfg.WorkspaceDir = nil, nil, workspace
			id, err := svc.EnsureContainer(t.Context())
			now := docker.find(codeContainerName)
			if err != nil || now == nil || !strings.HasPrefix(now.ID, id) || !now.State.Running {
				t.Fatalf("afterwards the workspace does not start: %q %v, %+v", id, err, now)
			}
			if tc.left == CodeWorkspaceUnchanged && (now.ID != codeUpdateOldID || len(docker.log) > 0) {
				t.Errorf("the container was not left alone: %s, then %q", now.ID, docker.log)
			}
			if tc.left == CodeWorkspaceRenewed && now.ImageID != codeUpdateNewImage || tc.left == CodeWorkspaceRestored && now.ImageID != codeUpdateOldImage {
				t.Errorf("the container has the image %s", now.ImageID)
			}
			if (tc.left == CodeWorkspaceRenewed || tc.left == CodeWorkspaceRestored) && len(docker.log) > 0 {
				t.Errorf("the container did not run yet: %q", docker.log)
			}
			for i, other := range []string{"aurago-code-studio-2", "my-aurago-code-studio", "", "postgres"} {
				if c := docker.find(other); other != "" && (c == nil || c.ID != codeUpdateID(100+i) || !c.State.Running) {
					t.Errorf("the container %s was touched", other)
				}
			}
			if data, err := os.ReadFile(filepath.Join(workspace, "mine.go")); err != nil || string(data) != "package mine" {
				t.Errorf("the workspace was touched: %q %v", data, err)
			}
		})
	}
}

func TestCodeContainerUpdateCanceled(t *testing.T) {
	t.Run("before anything ended", func(t *testing.T) {
		svc, docker, _ := runningCodeUpdateService(t)
		ctx, cancel := context.WithCancel(t.Context())
		docker.before["pull"] = cancel
		left, err := svc.Update(ctx, func(string) {})
		if left != CodeWorkspaceUnchanged || err == nil || !strings.HasPrefix(err.Error(), "update_canceled: ") {
			t.Errorf("result = %q %v", left, err)
		}
		if want := []string{"pull"}; !slices.Equal(docker.log, want) {
			t.Errorf("changes = %q, want %q", docker.log, want)
		}
	})
	t.Run("while it waits for the container", func(t *testing.T) {
		svc, docker, _ := runningCodeUpdateService(t)
		ctx, cancel := context.WithCancel(t.Context())
		docker.inspected = func(*CodeDockerInspect) { cancel() }
		left, err := svc.Update(ctx, func(string) {})
		if left != CodeWorkspaceUnchanged || err == nil || !strings.HasPrefix(err.Error(), "update_canceled: ") || len(docker.log) != 1 {
			t.Errorf("result = %q %v after %q", left, err, docker.log)
		}
	})
	t.Run("between the containers", func(t *testing.T) {
		svc, docker, _ := runningCodeUpdateService(t)
		ctx, cancel := context.WithCancel(t.Context())
		docker.before["stop old"] = cancel
		if left, err := svc.Update(ctx, func(string) {}); left != CodeWorkspaceRenewed || err != nil {
			t.Errorf("the workspace was left without a container: %q %v after %q", left, err, docker.log)
		}
	})
}

// The runs and terminals still need the stopped container to say why they ended.
func TestCodeContainerUpdateWaitsForSessions(t *testing.T) {
	svc, docker, _ := runningCodeUpdateService(t)
	id, err := svc.EnsureContainer(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	release, err := svc.HoldTerminal(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	docker.before["stop old"] = func() {
		time.AfterFunc(150*time.Millisecond, func() {
			docker.mu.Lock()
			docker.log = append(docker.log, "session ended")
			docker.mu.Unlock()
			release()
		})
	}
	if _, err := svc.Update(t.Context(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	if want := []string{"pull", "stop old", "session ended", "remove old", "create new", "start new"}; !slices.Equal(docker.log, want) {
		t.Errorf("order = %q, want %q", docker.log, want)
	}
}

func TestCodeContainerStatusDuringUpdate(t *testing.T) {
	svc, docker, _ := runningCodeUpdateService(t)
	if status := svc.Status(t.Context()); !status.Running || svc.UpdateAvailable(t.Context(), status) {
		t.Errorf("before a download: %+v", status)
	}
	docker.before["remove old"] = func() {
		answer := make(chan CodeContainerStatus, 1)
		go func() { answer <- svc.Status(t.Context()) }()
		select {
		case status := <-answer:
			if status.Running || status.State != "starting" || status.ContainerID != "" || svc.UpdateAvailable(t.Context(), status) {
				t.Errorf("status = %+v", status)
			}
		case <-time.After(5 * time.Second):
			t.Error("the status waits for the end of the update")
		}
	}
	docker.before["stop old"] = func() { // the image is here, the container is still the old one
		if !svc.UpdateAvailable(t.Context(), CodeContainerStatus{Image: defaultCodeContainerImage, ContainerImageID: codeUpdateOldImage}) {
			t.Error("the newer image on the host is not reported")
		}
	}
	if _, err := svc.Update(t.Context(), func(string) {}); err != nil {
		t.Fatal(err)
	}
	if status := svc.Status(t.Context()); !status.Running || status.ContainerImageID != codeUpdateNewImage || svc.UpdateAvailable(t.Context(), status) {
		t.Errorf("afterwards: %+v", status)
	}
}

func TestCodeContainerUpdateAvailable(t *testing.T) {
	svc, docker, _ := runningCodeUpdateService(t)
	docker.images[defaultCodeContainerImage] = codeUpdateNewImage // something else has loaded it
	if !svc.UpdateAvailable(t.Context(), svc.Status(t.Context())) {
		t.Error("the newer image on the host is not reported")
	}
	docker.fail["image"] = errors.New("broken")
	if svc.UpdateAvailable(t.Context(), svc.Status(t.Context())) {
		t.Error("an unknown image is reported as newer")
	}
	delete(docker.fail, "image")
	docker.containers = slices.Delete(docker.containers, 2, 3)
	svc.setState(StateStopped)
	if svc.UpdateAvailable(t.Context(), svc.Status(t.Context())) {
		t.Error("an update is offered without a container")
	}
	if len(docker.log) > 0 {
		t.Errorf("the question has changed something: %q", docker.log)
	}
	old, _, _ := newCodeUpdateService(t)
	old.SetDockerClient(&fakeCodeContainerDocker{})
	if left, err := old.Update(t.Context(), func(string) {}); err == nil || left != CodeWorkspaceUnchanged {
		t.Errorf("a backend that cannot load images: %q %v", left, err)
	}
}
