package server

import (
	"cmp"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
)

// A setting is saved while a job of the container is at work and Docker does not answer.

type containerTestSetting struct {
	name    string
	network string // of the containers before the setting is saved, "" is none
	change  func(cfg *config.Config)
	ends    bool   // the container is not allowed any more
	needed  string // start_needed after the job, when the container stays
}

var containerTestSettings = []containerTestSetting{
	{name: "idle time, memory and image", change: func(cfg *config.Config) {
		studio := &cfg.VirtualDesktop.CodeStudio
		studio.AutoStopMinutes, studio.MaxMemoryMB, studio.Image = 90, 512, "example/tools:2"
	}},
	{name: "network on", needed: "network", change: func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = true }},
	{name: "network off", network: "bridge", ends: true, change: func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = false }},
	{name: "another folder", ends: true, change: func(cfg *config.Config) {
		cfg.VirtualDesktop.WorkspaceDir = filepath.Join(filepath.Dir(cfg.VirtualDesktop.WorkspaceDir), "other")
	}},
	{name: "another Docker host", ends: true}, // the test brings it
	{name: "Code Studio off", ends: true, change: func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false }},
	{name: "desktop off", ends: true, change: func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = false }},
}

// containerTestJobs has the phases in which a setting can be saved: the call to Docker that
// hangs then, or what the job has come to.
var containerTestJobs = []struct {
	kind         codeStudioJobKind
	state        string // of startTestStates
	path, body   string
	left, failed string
	phases       []string
}{
	{codeStudioJobUpdate, "running", "container/update", "", "workspace_renewed", "update_canceled",
		[]string{"/images/create", "/stop", "/containers/create", "/start", "done", "failed"}},
	{codeStudioJobStart, "missing", "start", "", "workspace_started", "start_canceled", []string{"/images/create", "/containers/create", "/start"}},
	{codeStudioJobStart, "workspace_folder", "start", `{"replace":true}`, "workspace_started", "start_canceled", []string{"/stop"}},
}

func TestCodeStudioSettingsDuringContainerJobs(t *testing.T) {
	for _, job := range containerTestJobs {
		for _, phase := range job.phases {
			for _, setting := range containerTestSettings {
				t.Run(job.path+" "+job.state+phase+" "+setting.name, func(t *testing.T) {
					u := newStartTest(t, job.state)
					u.network = setting.network
					for _, c := range u.containers {
						c.network = setting.network
					}
					other := &updateTestEngine{workspace: u.workspace, image: "sha256:new", registry: "sha256:new", network: setting.network,
						pulling: make(chan struct{}), containers: map[string]*updateTestContainer{}}
					close(other.pulling)
					if setting.change == nil {
						srv := httptest.NewServer(other)
						t.Cleanup(srv.Close)
						setting.change = func(cfg *config.Config) { cfg.Docker.Host = "tcp://" + strings.TrimPrefix(srv.URL, "http://") }
					}
					configureServer(u.s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = setting.network != "" })
					u.startNeeded(t) // a page looks at it
					close(u.pulling)
					u.mu.Lock()
					if phase == "failed" {
						u.pullError = "dial tcp: no route to host"
					}
					reached, release := make(chan struct{}), make(chan struct{})
					var once sync.Once
					u.before = func(path string) {
						if strings.HasSuffix(path, phase) {
							once.Do(func() { close(reached); <-release })
						}
					}
					u.mu.Unlock()
					var released sync.Once
					goOn := func() { released.Do(func() { close(release) }) }
					t.Cleanup(goOn)
					if w := u.send(http.MethodPost, job.path, job.body, nil); w.Code != http.StatusAccepted {
						t.Fatalf("%s = %d %s", job.path, w.Code, w.Body)
					}
					current := func() *codeStudioContainerJob { return u.s.codeStudioContainerJobs.get(job.kind) }
					running := strings.HasPrefix(phase, "/")
					if running {
						<-reached
					} else {
						waitForTest(t, func() bool { return current().EndedAt != nil }, "the job does not end")
						if current().State != phase {
							t.Fatalf("the job is %+v", current())
						}
					}

					// Neither the setting nor anybody in the desktop waits for Docker.
					quick := func(what string, limit time.Duration, ask func()) {
						t.Helper()
						// Time the call itself and keep Fatalf on the test goroutine.
						watchdog := time.AfterFunc(5*time.Second, goOn)
						defer func() {
							if !watchdog.Stop() {
								t.Errorf("%s waits for Docker", what)
							}
						}()
						began := time.Now()
						ask()
						if took := time.Since(began); took > limit {
							t.Errorf("%s took %v", what, took)
						}
					}
					quick("saving", time.Second, func() { configureServer(u.s, setting.change) })
					enabled := u.s.ConfigSnapshot().VirtualDesktop.Enabled
					request := func() {
						svc, _, err := u.s.getDesktopService(t.Context())
						if (err == nil) != enabled || (svc != nil) != enabled {
							t.Fatalf("desktop enabled=%t, service present=%t, error=%v", enabled, svc != nil, err)
						}
					}
					quick("the first request with the new service", 2*time.Second, request)
					quick("an ordinary request", 100*time.Millisecond, request)
					var status map[string]any
					if !strings.HasSuffix(setting.name, " off") || setting.name == "network off" {
						quick("the status", time.Second, func() { status = u.call(t, http.MethodGet, "status", http.StatusOK)["code_studio"].(map[string]any) })
						// What the job holds is busy, for the same service and for the next one.
						if held := running && phase != "/images/create" && setting.name != "another Docker host"; held != (status["start_needed"] == "busy") {
							// A container that is about to stop is busy as well, for a moment.
							if held || !setting.ends {
								t.Errorf("start_needed = %v while the job is at %s", status["start_needed"], phase)
							}
						}
					}

					goOn()
					waitForTest(t, func() bool { return current().EndedAt != nil }, "the job does not end")
					waitForTest(t, func() bool { return u.s.desktopContainerEnds.Wait(t.Context()) == nil }, "the container does not end")
					after := current()
					switch {
					case !running: // it is as it was
						if after.State != phase {
							t.Errorf("the finished job has changed: %+v", after)
						}
					case setting.ends && (after.State != "failed" || after.Code != job.failed):
						t.Errorf("job = %+v, want %s", after, job.failed)
					case !setting.ends && (after.State != "done" || after.MessageCode != job.left):
						t.Errorf("job = %+v, want %s", after, job.left)
					}
					u.wantContainers(t, !setting.ends, setting.network)
					if u.mu.Lock(); setting.ends && running && u.containers[updateTestNewID+"1"] != nil {
						t.Errorf("the container that is not allowed any more is still there: %q", u.changes)
					}
					u.mu.Unlock()

					// The page goes on: what was switched off comes on again, and the workspace starts.
					if setting.ends {
						configureServer(u.s, func(cfg *config.Config) {
							cfg.VirtualDesktop.Enabled, cfg.VirtualDesktop.CodeStudio.Enabled = true, true
						})
						at := u.updateTestEngine
						if setting.name == "another Docker host" {
							at = other
						}
						cfg := u.s.ConfigSnapshot()
						at.mu.Lock()
						at.before, at.pullError, at.workspace = nil, "", cfg.VirtualDesktop.WorkspaceDir
						at.network = ""
						if cfg.VirtualDesktop.CodeStudio.AllowNetwork {
							at.network = "bridge"
						}
						at.mu.Unlock()
						if w := u.send(http.MethodPost, "start", `{"replace":true}`, nil); w.Code != http.StatusOK && w.Code != http.StatusAccepted {
							t.Fatalf("start = %d %s", w.Code, w.Body)
						}
						waitForTest(t, func() bool {
							start := u.s.codeStudioContainerJobs.get(codeStudioJobStart)
							return start == nil || start.EndedAt != nil
						}, "the next start does not end")
						(&updateTest{updateTestEngine: at}).wantContainers(t, true, at.network)
						if needed := u.startNeeded(t); needed != "" {
							t.Errorf("start_needed = %q after the next start", needed)
						}
					} else if needed := u.startNeeded(t); needed != setting.needed {
						t.Errorf("start_needed = %q, want %q", needed, setting.needed)
					}
				})
			}
		}
	}
}

// wantContainers checks that at most one container has the name, and that it runs if it may.
func (u *updateTest) wantContainers(t *testing.T, running bool, network string) {
	t.Helper()
	u.mu.Lock()
	defer u.mu.Unlock()
	count := 0
	for id, c := range u.containers {
		if c.name != "aurago-code-studio" {
			if !c.running {
				t.Errorf("another container was touched: %q", u.changes)
			}
			continue
		}
		count++
		if c.running != running || running && cmp.Or(c.network, "none") != cmp.Or(network, "none") {
			t.Errorf("container %s runs: %v, network %q; changes %q", id[:4], c.running, c.network, u.changes)
		}
	}
	if count > 1 || running && count == 0 {
		t.Errorf("%d containers: %q", count, u.changes)
	}
}

// Without Code Studio the desktop has nothing to give up: every app goes on with its service.
func TestDesktopServiceStaysWithoutCodeStudio(t *testing.T) {
	u := newStartTest(t, "running")
	configureServer(u.s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
	first, hub, err := u.s.getDesktopService(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if again, sameHub, err := u.s.getDesktopService(t.Context()); err != nil || again != first || sameHub != hub {
		t.Errorf("the next request gets another service: %v", err)
	}
}

// Switched off and on again: the programs have ended, but there is one container with one
// owner, and nobody uses it before the first one has stopped.
func TestCodeStudioContainerOffAndOnAgain(t *testing.T) {
	for _, asked := range []bool{true, false} {
		name := "nobody asks in between"
		if asked {
			name = "somebody asks in between"
		}
		t.Run(name, func(t *testing.T) {
			u := newStartTest(t, "running")
			close(u.pulling)
			stopping, stop := make(chan struct{}, 1), make(chan struct{})
			u.stopping = func() { stopping <- struct{}{}; <-stop }
			var stopped sync.Once
			t.Cleanup(func() { stopped.Do(func() { close(stop) }) })
			first := u.s.DesktopService.CodeContainer()
			id, err := first.EnsureContainer(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			release, err := first.HoldTerminal(t.Context(), id)
			if err != nil {
				t.Fatal(err)
			}
			for _, on := range []bool{false, true, false, true} {
				configureServer(u.s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = on })
				if asked {
					if _, _, err := u.s.getDesktopService(t.Context()); err != nil {
						t.Fatal(err)
					}
				}
			}
			<-stopping
			if needed := u.startNeeded(t); needed != desktop.CodeContainerBusy {
				t.Errorf("start_needed = %q while the first container stops", needed)
			}
			second := u.s.DesktopService.CodeContainer()
			if second == first {
				t.Fatal("the service that has ended its container goes on")
			}
			if w := u.send(http.MethodPost, "start", "", nil); w.Code != http.StatusAccepted {
				t.Fatalf("start = %d %s", w.Code, w.Body)
			}
			time.Sleep(500 * time.Millisecond) // the job goes on in the background
			start, _ := u.call(t, http.MethodGet, "status", http.StatusOK)["start"].(map[string]any)
			if changes, _ := u.seen(); len(changes) > 0 || start["ended_at"] != nil {
				t.Errorf("the next container does not wait: %v, %q", start, changes)
			}
			release() // the program ends with its container
			stopped.Do(func() { close(stop) })
			if start := u.started(t); start["state"] != "done" {
				t.Errorf("start = %v", start)
			}
			u.wantContainers(t, true, "")
			want := []string{"POST /containers/" + updateTestOldID[:12] + "/stop?t=10", "POST /containers/" + updateTestOldID[:12] + "/start"}
			if changes, _ := u.seen(); strings.Join(changes, "\n") != strings.Join(want, "\n") {
				t.Errorf("changes = %q, want %q", changes, want)
			}
			id, err = second.EnsureContainer(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			leave, err := second.HoldTerminal(t.Context(), id)
			if err != nil {
				t.Fatal(err)
			}
			defer leave()
			if status := second.Status(t.Context()); status.ActiveTerminalSessions != 1 || !status.Running {
				t.Errorf("status = %+v", status)
			}
		})
	}
}

// AuraGo must not end before its container has stopped, although the desktop has long closed.
func TestShutdownWaitsForTheContainer(t *testing.T) {
	u := newStartTest(t, "running")
	close(u.pulling)
	stopping, stop := make(chan struct{}), make(chan struct{})
	u.stopping = func() { close(stopping); <-stop }
	if _, err := u.s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil {
		t.Fatal(err)
	}
	ended := make(chan struct{})
	go func() { defer close(ended); u.s.closeRuntimeResources() }()
	<-stopping
	select {
	case <-ended:
		t.Error("AuraGo has ended while its container still stops")
	case <-time.After(300 * time.Millisecond):
	}
	close(stop)
	select {
	case <-ended:
	case <-time.After(10 * time.Second):
		t.Fatal("the shutdown does not end")
	}
	u.wantContainers(t, false, "")
}
