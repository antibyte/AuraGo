package desktop

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

// deafCodeDocker does what it is asked for although the caller has left meanwhile, as the
// real backend does for these calls. requests has everything that shall be created.
type deafCodeDocker struct {
	*codeUpdateDocker
	requests []CodeDockerCreateRequest
}

func (d *deafCodeDocker) CreateContainer(ctx context.Context, req CodeDockerCreateRequest) (string, error) {
	d.requests = append(d.requests, req)
	return d.codeUpdateDocker.CreateContainer(context.WithoutCancel(ctx), req)
}

func (d *deafCodeDocker) ContainerAction(ctx context.Context, id, action string) error {
	return d.codeUpdateDocker.ContainerAction(context.WithoutCancel(ctx), id, action)
}

type codeJob struct {
	state    string // of codeOpenCases
	canceled string
	run      func(*CodeContainerService) (string, error)
}

func startCodeJob(replace bool) func(*CodeContainerService) (string, error) {
	return func(s *CodeContainerService) (string, error) {
		return s.Start(context.Background(), replace, withoutPhases)
	}
}

func updateCodeJob(s *CodeContainerService) (string, error) {
	return s.Update(context.Background(), withoutPhases)
}

var codeJobs = map[string]codeJob{
	"start of the one that is there": {"stopped", "start_canceled", startCodeJob(false)},
	"start without one":              {"missing", "start_canceled", startCodeJob(false)},
	"replacement":                    {"network", "start_canceled", startCodeJob(true)},
	"update":                         {"running", "update_canceled", updateCodeJob},
	"update without one":             {"missing", "update_canceled", updateCodeJob},
	"update that goes back":          {"broken", "update_canceled", updateCodeJob},
}

// newCodeJob also returns the steps of the undisturbed job, each of which is a call to Docker.
func newCodeJob(t *testing.T, job codeJob) (*CodeContainerService, *deafCodeDocker) {
	t.Helper()
	state := job.state
	if state == "broken" {
		state = "running"
	}
	svc, docker, _ := openCodeCase(t, state)
	if job.state == "broken" {
		docker.fail["start new"] = errors.New("it does not start")
	}
	deaf := &deafCodeDocker{codeUpdateDocker: docker}
	svc.SetDockerClient(deaf)
	return svc, deaf
}

func codeJobSteps(t *testing.T, job codeJob) (steps []string, left string) {
	t.Helper()
	svc, docker := newCodeJob(t, job)
	left, err := job.run(svc)
	if err != nil && job.state != "broken" {
		t.Fatal(err)
	}
	steps = slices.Clone(docker.log)
	for _, exec := range docker.execs {
		if !slices.Contains(steps, exec) {
			steps = append(steps, exec)
		}
	}
	if len(steps) < 3 {
		t.Fatalf("only %q", steps)
	}
	return steps, left
}

func waitForContainerEnds(t *testing.T, ends *ContainerEnds) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	if err := ends.Wait(ctx); err != nil {
		t.Fatal("the container does not end")
	}
}

// Settings that do not allow the container any more can be saved in front of every call to
// Docker. Whatever the job is doing, nothing runs afterwards and nothing new is there.
func TestJobsBringNoForbiddenContainer(t *testing.T) {
	for name, job := range codeJobs {
		t.Run(name, func(t *testing.T) {
			steps, _ := codeJobSteps(t, job)
			for _, step := range steps {
				t.Run(step, func(t *testing.T) {
					svc, docker := newCodeJob(t, job)
					docker.before[step] = func() { svc.letGo(true) }
					left, err := job.run(svc)
					if err == nil || !strings.HasPrefix(err.Error(), job.canceled+": ") || left != CodeWorkspaceStopped {
						t.Errorf("result = %q %v", left, err)
					}
					waitForContainerEnds(t, svc.ends)
					after := docker.log[slices.Index(docker.log, step)+1:] // empty for an exec that is not in it
					if !slices.Contains(docker.log, step) {
						after = nil
					}
					if slices.ContainsFunc(after, func(line string) bool {
						return strings.HasPrefix(line, "create") || strings.HasPrefix(line, "start") || strings.HasPrefix(line, "load")
					}) {
						t.Errorf("it goes on: %q after %q", after, step)
					}
					for _, c := range docker.containers {
						if strings.TrimPrefix(c.Name, "/") != codeContainerName {
							if !c.State.Running {
								t.Errorf("another container was touched: %s", c.Name)
							}
							continue
						}
						if c.State.Running || c.ID != codeUpdateOldID {
							t.Errorf("container %s of image %s is left, running: %v", c.ID[:12], c.ImageID, c.State.Running)
						}
					}
					// Nobody gets it again through this service.
					changes := len(docker.log)
					if _, err := svc.EnsureContainer(t.Context()); !isBusy(err) {
						t.Errorf("a request afterwards: %v", err)
					}
					if status := svc.Status(t.Context()); status.StartNeeded != CodeContainerBusy || status.Running {
						t.Errorf("status = %+v", status)
					}
					if _, err := job.run(svc); err == nil || !strings.HasPrefix(err.Error(), job.canceled+": ") || len(docker.log) != changes {
						t.Errorf("another job: %v after %q", err, docker.log[changes:])
					}
				})
			}
		})
	}
}

func isBusy(err error) bool {
	var notReady *CodeContainerNotReadyError
	return errors.As(err, &notReady) && notReady.Reason == CodeContainerBusy
}

// stuckCodeDocker does not come to an end with the start of a container.
type stuckCodeDocker struct {
	*codeUpdateDocker
	starting chan struct{}
}

func (d *stuckCodeDocker) ContainerAction(ctx context.Context, id, action string) error {
	if action != "start" {
		return d.codeUpdateDocker.ContainerAction(ctx, id, action)
	}
	close(d.starting)
	<-ctx.Done()
	return ctx.Err()
}

// The next service waits for the end of this job, so it must not wait for Docker itself. Not
// even an update that has ended the programs of the user already does.
func TestLetGoEndsACallThatHangs(t *testing.T) {
	for _, name := range []string{"update", "replacement"} {
		t.Run(name, func(t *testing.T) {
			svc, deaf := newCodeJob(t, codeJobs[name])
			docker := &stuckCodeDocker{deaf.codeUpdateDocker, make(chan struct{})}
			svc.SetDockerClient(docker)
			result := make(chan error, 1)
			go func() { _, err := codeJobs[name].run(svc); result <- err }()
			<-docker.starting
			svc.letGo(true)
			waitForContainerEnds(t, svc.ends)
			if err := <-result; err == nil || !strings.HasPrefix(err.Error(), codeJobs[name].canceled+": ") {
				t.Errorf("result = %v", err)
			}
		})
	}
}

// Every other setting is for the next container. The job goes on with what it began with,
// and whoever saves the setting does not wait for it.
func TestJobsKeepTheirSettings(t *testing.T) {
	next := CodeStudioConfig{Enabled: true, Image: "example/tools:2", MaxMemoryMB: 512, AllowNetwork: true, AutoStopMinutes: 7}
	for name, job := range codeJobs {
		t.Run(name, func(t *testing.T) {
			steps, want := codeJobSteps(t, job)
			for _, step := range steps {
				t.Run(step, func(t *testing.T) {
					svc, docker := newCodeJob(t, job)
					began := svc.cfg.CodeStudio
					docker.before[step] = func() {
						saved := make(chan struct{})
						go func() { defer close(saved); svc.changeSettings(next) }()
						select {
						case <-saved:
						case <-time.After(5 * time.Second):
							t.Error("saving the setting waits for the job")
						}
					}
					if left, err := job.run(svc); left != want || err != nil && job.state != "broken" {
						t.Errorf("result = %q %v", left, err)
					}
					if !slices.Equal(docker.log, steps[:len(docker.log)]) {
						t.Errorf("changes = %q, want %q", docker.log, steps)
					}
					for _, request := range docker.requests {
						if request.NetworkMode != codeStudioContainerNetworkMode(began.AllowNetwork) || request.Resources.MemoryMB != defaultCodeContainerMemoryMB {
							t.Errorf("the container mixes the settings: %q, %d MB", request.NetworkMode, request.Resources.MemoryMB)
						}
					}
					needed := CodeContainerNetwork
					if began.AllowNetwork {
						needed = ""
					}
					if status := svc.Status(t.Context()); status.Image != next.Image || status.StartNeeded != needed || status.AutoStopMinutes != 7 || status.Resources.MemoryMB != 512 {
						t.Errorf("status = %+v", status)
					}
				})
			}
		})
	}
}

// A container that has run since an earlier AuraGo ends with the settings that allowed it.
// Nobody looks for one that nobody has asked for: it can belong to another AuraGo.
func TestLetGoOfAContainerNobodyHasUsed(t *testing.T) {
	for name, tc := range map[string]struct {
		asked, forbidden bool
		changes          []string
	}{
		"forbidden after a look": {true, true, []string{"stop old"}},
		"forbidden, never asked": {false, true, nil},
		"the shutdown":           {true, false, nil},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, _ := newCodeUpdateService(t)
			if tc.asked {
				svc.Status(t.Context())
			}
			looked := false
			docker.inspected = func(*CodeDockerInspect) { looked = true }
			svc.letGo(tc.forbidden)
			waitForContainerEnds(t, svc.ends)
			if !slices.Equal(docker.log, tc.changes) || looked != (tc.changes != nil) {
				t.Errorf("changes = %q, want %q; asked Docker: %v", docker.log, tc.changes, looked)
			}
		})
	}
}
