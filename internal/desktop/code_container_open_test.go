package desktop

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

// codeOpenCases are the states in which a caller can find the container of Code Studio.
var codeOpenCases = map[string]func(*CodeContainerService, *codeUpdateDocker){
	"running": func(*CodeContainerService, *codeUpdateDocker) {},
	"stopped": func(_ *CodeContainerService, d *codeUpdateDocker) { d.find(codeUpdateOldID).State.Running = false },
	"missing": func(_ *CodeContainerService, d *codeUpdateDocker) { d.containers = slices.Delete(d.containers, 2, 3) },
	"network": func(s *CodeContainerService, _ *codeUpdateDocker) { s.cfg.CodeStudio.AllowNetwork = true },
	"bridge":  func(_ *CodeContainerService, d *codeUpdateDocker) { d.find(codeUpdateOldID).NetworkMode = "Default" },
	"workspace_folder": func(_ *CodeContainerService, d *codeUpdateDocker) {
		d.find(codeUpdateOldID).Mounts[0].Source += "/" + codeWorkspaceDirName
	},
	"another mount": func(_ *CodeContainerService, d *codeUpdateDocker) {
		d.find(codeUpdateOldID).Mounts[0].Destination = "/data"
	},
	"without programs": func(_ *CodeContainerService, d *codeUpdateDocker) {
		d.fail["no tools probe old"] = errors.New("an old image")
	},
	"without rights": func(_ *CodeContainerService, d *codeUpdateDocker) {
		d.fail["repair old"], d.fail["seed old"] = errors.New("read-only file system"), errors.New("no space left")
	},
}

// openCodeCase returns a workspace with a single file and AuraGo right after its own start.
func openCodeCase(t *testing.T, name string) (*CodeContainerService, *codeUpdateDocker, string) {
	t.Helper()
	svc, docker, workspace := newCodeUpdateService(t)
	codeOpenCases[name](svc, docker)
	return svc, docker, workspace
}

func codeWorkspaceNames(t *testing.T, folder string) []string {
	t.Helper()
	entries, err := os.ReadDir(folder)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, entry := range entries {
		names = append(names, entry.Name())
	}
	return names
}

func TestOpenContainerChangesNothing(t *testing.T) {
	for name, tc := range map[string]struct {
		reason string // "" is a container that can be used
		log    []string
	}{
		"running":          {},
		"stopped":          {"", []string{"start old"}},
		"missing":          {CodeContainerMissing, nil},
		"network":          {CodeContainerNetwork, nil},
		"bridge":           {CodeContainerNetwork, nil},
		"workspace_folder": {CodeContainerFolder, nil},
		"another mount":    {CodeContainerFolder, nil},
		"without programs": {},
		"without rights":   {},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, workspace := openCodeCase(t, name)
			for _, sample := range []string{"hello.go", "hello.py"} { // the examples of an earlier version, without the newer ones
				if err := os.WriteFile(filepath.Join(workspace, sample), []byte("mine"), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			want := tc.reason
			if name == "stopped" {
				want = CodeContainerStopped
			}
			if status := svc.Status(t.Context()); status.StartNeeded != want || status.Error != "" {
				t.Errorf("status = %+v, want start_needed %q", status, want)
			}
			for range 2 {
				id, err := svc.OpenContainer(t.Context())
				var notReady *CodeContainerNotReadyError
				if errors.As(err, &notReady); tc.reason != "" && (notReady == nil || notReady.Reason != tc.reason || id != "") {
					t.Errorf("opened %q, %v; want the reason %s", id, err, tc.reason)
				} else if tc.reason == "" && (err != nil || !strings.HasPrefix(codeUpdateOldID, id)) {
					t.Errorf("opened %q, %v", id, err)
				}
			}
			if !slices.Equal(docker.log, tc.log) || len(docker.execs) > 0 {
				t.Errorf("changes = %q and %q in the container, want %q", docker.log, docker.execs, tc.log)
			}
			if names := codeWorkspaceNames(t, workspace); len(names) != 3 {
				t.Errorf("the workspace has got other files: %q", names)
			}
			if tc.reason != "" && svc.IsRunning() {
				t.Error("the container counts as running")
			}
		})
	}
}

func TestEnsureContainerNeverReplaces(t *testing.T) {
	prepared := []string{"repair old", "seed old"}
	for name, tc := range map[string]struct {
		reason     string
		log, execs []string
	}{
		"running":          {"", nil, prepared},
		"stopped":          {"", []string{"start old"}, prepared},
		"missing":          {"", []string{"load aurago-code-studio", "create old", "start old"}, []string{"probe old", "repair old", "seed old"}},
		"network":          {CodeContainerNetwork, nil, nil},
		"bridge":           {CodeContainerNetwork, nil, nil},
		"workspace_folder": {CodeContainerFolder, nil, nil},
		"another mount":    {CodeContainerFolder, nil, nil},
		"without programs": {"", nil, prepared},
		"without rights":   {"", nil, prepared},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, _ := openCodeCase(t, name)
			for range 2 {
				id, err := svc.EnsureContainer(t.Context())
				var notReady *CodeContainerNotReadyError
				if errors.As(err, &notReady); tc.reason != "" && (notReady == nil || notReady.Reason != tc.reason) || tc.reason == "" && (err != nil || id == "") {
					t.Errorf("result = %q, %v; want the reason %q", id, err, tc.reason)
				}
			}
			if !slices.Equal(docker.log, tc.log) || !slices.Equal(docker.execs, tc.execs) {
				t.Errorf("changes = %q and %q in the container, want %q and %q", docker.log, docker.execs, tc.log, tc.execs)
			}
			docker.images[defaultCodeContainerImage] = codeUpdateNewImage
			if tc.reason == "" && !svc.UpdateAvailable(t.Context(), svc.Status(t.Context())) {
				t.Error("the newer image is not offered")
			}
		})
	}
}

func TestStartContainer(t *testing.T) {
	broken := errors.New("broken")
	again := []string{"stop old", "remove old", "create old", "start old"}
	for name, tc := range map[string]struct {
		state      string
		replace    bool
		prepare    func(*CodeContainerService, *codeUpdateDocker)
		code, left string
		log        []string
		phases     string
	}{
		"a running container":       {state: "running", left: CodeWorkspaceStarted},
		"one that fits stays":       {state: "running", replace: true, left: CodeWorkspaceStarted},
		"a stopped container":       {state: "stopped", replace: true, left: CodeWorkspaceStarted, log: []string{"start old"}, phases: "starting"},
		"none yet":                  {state: "missing", left: CodeWorkspaceStarted, log: []string{"load aurago-code-studio", "create old", "start old"}, phases: "loading starting"},
		"another network":           {state: "network", code: "not ready", left: CodeWorkspaceUnchanged},
		"another network, agreed":   {state: "network", replace: true, left: CodeWorkspaceStarted, log: again, phases: "ending starting"},
		"another workspace, agreed": {state: "workspace_folder", replace: true, left: CodeWorkspaceStarted, log: again, phases: "ending starting"},
		"it keeps its image": {state: "network", replace: true, prepare: func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.images[defaultCodeContainerImage] = codeUpdateNewImage
		}, left: CodeWorkspaceStarted, log: again, phases: "ending starting"},
		"its image is gone": {state: "network", replace: true, prepare: func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.gone = codeUpdateOldImage
			d.images[defaultCodeContainerImage] = codeUpdateNewImage
		}, left: CodeWorkspaceStarted, log: []string{"load aurago-code-studio", "stop old", "remove old", "create new", "start new"}, phases: "loading ending starting"},

		"no image": {state: "missing", prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["load aurago-code-studio"] = broken },
			code: "image_pull_failed", left: CodeWorkspaceUnchanged, log: []string{"load aurago-code-studio"}, phases: "loading"},
		"Docker does not say whether there is an image": {state: "missing", prepare: func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.fail["load aurago-code-studio"] = fmt.Errorf("%w: HTTP 500", ErrCodeDockerUnclear)
		}, code: "container_inspect_failed", left: CodeWorkspaceUnchanged, log: []string{"load aurago-code-studio"}, phases: "loading"},
		"its image is gone and no other comes": {state: "network", replace: true, prepare: func(_ *CodeContainerService, d *codeUpdateDocker) {
			d.gone, d.fail["load aurago-code-studio"] = codeUpdateOldImage, broken
		}, code: "image_pull_failed", left: CodeWorkspaceUnchanged, log: []string{"load aurago-code-studio"}, phases: "loading"},
		"Docker lists nothing": {state: "missing", prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["list"] = broken },
			code: "container_inspect_failed", left: CodeWorkspaceUnchanged},
		"the workspace folder is gone": {state: "network", replace: true, prepare: func(s *CodeContainerService, _ *codeUpdateDocker) {
			s.cfg.WorkspaceDir = filepath.Join(s.cfg.WorkspaceDir, "gone")
		}, code: "workspace_missing", left: CodeWorkspaceUnchanged},
		"it does not start": {state: "stopped", prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["start old"] = broken },
			code: "container_start_failed", left: CodeWorkspaceStopped, log: []string{"start old"}, phases: "starting"},
		"it cannot be created": {state: "missing", prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["create old"] = broken },
			code: "container_start_failed", left: CodeWorkspaceStopped, log: []string{"load aurago-code-studio", "create old"}, phases: "loading starting"},
		"the old one does not stop": {state: "network", replace: true, prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["stop old"] = broken },
			code: "container_stop_failed", left: CodeWorkspaceUnchanged, log: again[:1], phases: "ending"},
		"the new one cannot be created": {state: "network", replace: true, prepare: func(_ *CodeContainerService, d *codeUpdateDocker) { d.fail["create old"] = broken },
			code: "container_start_failed", left: CodeWorkspaceStopped, log: again[:3], phases: "ending starting"},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, workspace := openCodeCase(t, tc.state)
			if tc.prepare != nil {
				tc.prepare(svc, docker)
			}
			var phases []string
			left, err := svc.Start(t.Context(), tc.replace, func(phase string) { phases = append(phases, phase) })
			code := ""
			var failed *CodeContainerUpdateError
			var notReady *CodeContainerNotReadyError
			switch {
			case errors.As(err, &failed):
				code = failed.Code
			case errors.As(err, &notReady):
				code = "not ready"
			case err != nil:
				t.Errorf("an error without a code: %v", err)
			}
			if code != tc.code || left != tc.left || !reflect.DeepEqual(docker.log, tc.log) || strings.Join(phases, " ") != tc.phases {
				t.Errorf("got %q %q (%v)\n%q\n%q\nwant %q %q\n%q\n%q", code, left, err, docker.log, phases, tc.code, tc.left, tc.log, tc.phases)
			}

			// The user tries it again after the trouble.
			clear(docker.fail)
			svc.cfg.WorkspaceDir = workspace
			if _, err := svc.Start(t.Context(), true, withoutPhases); err != nil {
				t.Errorf("another try: %v", err)
			}
			now := docker.find(codeContainerName)
			if id, err := svc.OpenContainer(t.Context()); err != nil || now == nil || !strings.HasPrefix(now.ID, id) || !codeStudioNetworkMatches(now.NetworkMode, svc.cfg.CodeStudio.AllowNetwork) {
				t.Errorf("afterwards: %q %v, %+v", id, err, now)
			}
		})
	}
}

// The network is allowed while somebody works in the container. It goes on running as it is until the user agrees.
func TestStartContainerReplacesTheOneInUse(t *testing.T) {
	for name, tc := range map[string]struct {
		prepare func(*codeUpdateDocker)
		code    string
		log     []string
		keeps   bool // the old one is used as before
	}{
		"agreed": {log: []string{"stop old", "remove old", "create old", "start old"}},
		"its image is gone": {prepare: func(d *codeUpdateDocker) {
			d.gone, d.images[defaultCodeContainerImage] = codeUpdateOldImage, codeUpdateNewImage
		}, log: []string{"load aurago-code-studio", "stop old", "remove old", "create new", "start new"}},
		"no other image comes": {prepare: func(d *codeUpdateDocker) {
			d.gone, d.fail["load aurago-code-studio"] = codeUpdateOldImage, errors.New("broken")
		}, code: "image_pull_failed", log: []string{"load aurago-code-studio"}, keeps: true},
		"it does not stop": {prepare: func(d *codeUpdateDocker) { d.fail["stop old"] = errors.New("broken") },
			code: "container_stop_failed", log: []string{"stop old"}, keeps: true},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, _ := openCodeCase(t, "running")
			old, err := svc.EnsureContainer(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			works := func(when string) {
				t.Helper()
				for _, open := range []func(context.Context) (string, error){svc.OpenContainer, svc.EnsureContainer} {
					if id, err := open(t.Context()); err != nil || id != old {
						t.Errorf("%s: %q %v", when, id, err)
					}
				}
				if status := svc.Status(t.Context()); !status.Running || status.StartNeeded != CodeContainerNetwork || status.Network != "none" {
					t.Errorf("%s: %+v", when, status)
				}
			}
			svc.cfg.CodeStudio.AllowNetwork = true
			works("before the user agrees")
			if left, err := svc.Start(t.Context(), false, withoutPhases); err != nil || left != CodeWorkspaceStarted || len(docker.log) > 0 {
				t.Errorf("a start without the word of the user: %q %v after %q", left, err, docker.log)
			}

			if tc.prepare != nil {
				tc.prepare(docker)
			}
			left, err := svc.Start(t.Context(), true, withoutPhases)
			var failed *CodeContainerUpdateError
			if errors.As(err, &failed); err != nil && (failed == nil || failed.Code != tc.code || left != CodeWorkspaceUnchanged) || err == nil && tc.code != "" {
				t.Errorf("result = %q %v, want the code %q", left, err, tc.code)
			}
			if !slices.Equal(docker.log, tc.log) {
				t.Errorf("changes = %q, want %q", docker.log, tc.log)
			}
			if tc.keeps {
				works("afterwards")
				return
			}
			if status := svc.Status(t.Context()); !status.Running || status.StartNeeded != "" || status.Network != "bridge" {
				t.Errorf("afterwards: %+v", status)
			}
		})
	}
}

// Loading the image takes minutes. Meanwhile others get their answer, and nobody loads it twice.
func TestContainerIsMissingWhileItsImageLoads(t *testing.T) {
	svc, docker, _ := openCodeCase(t, "missing")
	loading, loaded := make(chan struct{}, 2), make(chan struct{})
	docker.before["load aurago-code-studio"] = func() {
		loading <- struct{}{}
		<-loaded
	}
	started := make(chan error, 2)
	go func() {
		_, err := svc.Start(t.Context(), false, withoutPhases)
		started <- err
	}()
	<-loading
	go func() {
		_, err := svc.EnsureContainer(t.Context())
		started <- err
	}()
	answered := make(chan struct{})
	go func() {
		defer close(answered)
		var notReady *CodeContainerNotReadyError
		if _, err := svc.OpenContainer(t.Context()); !errors.As(err, &notReady) || notReady.Reason != CodeContainerMissing {
			t.Errorf("a reader got %v", err)
		}
		if status := svc.Status(t.Context()); status.StartNeeded != CodeContainerMissing || status.Running {
			t.Errorf("status = %+v", status)
		}
		closed, cancel := context.WithCancel(t.Context())
		cancel()
		if _, err := svc.EnsureContainer(closed); !errors.Is(err, context.Canceled) {
			t.Errorf("somebody who has gone still waits: %v", err)
		}
	}()
	select {
	case <-answered:
	case <-time.After(5 * time.Second):
		t.Error("others wait for the image")
	}
	close(loaded)
	for range 2 {
		if err := <-started; err != nil {
			t.Error(err)
		}
	}
	if want := []string{"load aurago-code-studio", "create old", "start old"}; !slices.Equal(docker.log, want) {
		t.Errorf("changes = %q, want %q", docker.log, want)
	}
}

func TestStartContainerCanceled(t *testing.T) {
	t.Run("while the image loads", func(t *testing.T) {
		svc, docker, _ := openCodeCase(t, "missing")
		ctx, cancel := context.WithCancel(t.Context())
		docker.before["load aurago-code-studio"] = cancel
		left, err := svc.Start(ctx, false, withoutPhases)
		if err == nil || !strings.HasPrefix(err.Error(), "start_canceled: ") || left != CodeWorkspaceUnchanged || len(docker.log) != 1 {
			t.Errorf("result = %q %v after %q", left, err, docker.log)
		}
	})
	t.Run("between the containers", func(t *testing.T) {
		svc, docker, _ := openCodeCase(t, "network")
		ctx, cancel := context.WithCancel(t.Context())
		docker.before["stop old"] = cancel
		if left, err := svc.Start(ctx, true, withoutPhases); err != nil || left != CodeWorkspaceStarted {
			t.Errorf("the user was left without a container: %q %v after %q", left, err, docker.log)
		}
	})
}

func TestStatusDuringStart(t *testing.T) {
	svc, docker, _ := openCodeCase(t, "missing")
	docker.before["start old"] = func() {
		answer := make(chan CodeContainerStatus, 1)
		go func() { answer <- svc.Status(t.Context()) }()
		select {
		case status := <-answer:
			if status.State != "starting" || status.Running || status.StartNeeded != CodeContainerBusy {
				t.Errorf("status = %+v", status)
			}
		case <-time.After(5 * time.Second):
			t.Error("the status waits for the start")
		}
	}
	if _, err := svc.Start(t.Context(), false, withoutPhases); err != nil {
		t.Fatal(err)
	}
	if status := svc.Status(t.Context()); !status.Running || status.StartNeeded != "" {
		t.Errorf("afterwards: %+v", status)
	}
}

func TestReadOnlyDesktopGetsNoExamples(t *testing.T) {
	for _, readOnly := range []bool{true, false} {
		svc, docker, workspace := openCodeCase(t, "missing")
		service := &Service{codeContainer: svc}
		service.SetReadOnly(readOnly)
		if err := os.Remove(filepath.Join(workspace, "mine.go")); err != nil {
			t.Fatal(err)
		}
		if _, err := svc.Start(t.Context(), false, withoutPhases); err != nil {
			t.Fatal(err)
		}
		if names := codeWorkspaceNames(t, workspace); (len(names) == 0) != readOnly {
			t.Errorf("read-only %v: the workspace has %q", readOnly, names)
		}
		if slices.Contains(docker.execs, "seed old") == readOnly || !slices.Contains(docker.execs, "repair old") {
			t.Errorf("read-only %v: in the container ran %q", readOnly, docker.execs)
		}
	}
}

// After a while a request hears what is going on; a job that somebody watches goes on waiting.
func TestRequestsDoNotWaitForeverForTheContainer(t *testing.T) {
	for name, tc := range map[string]struct {
		state, step string
		requests    []string
	}{
		"while it stops":    {"network", "stop old", []string{"open", "ensure", "id", "hold"}},
		"while it loads":    {"missing", "load aurago-code-studio", []string{"ensure"}},
		"while it prepares": {"missing", "repair old", []string{"open", "ensure", "id", "hold"}},
	} {
		t.Run(name, func(t *testing.T) {
			svc, docker, _ := openCodeCase(t, tc.state)
			svc.patience = 30 * time.Millisecond
			reached, end := make(chan struct{}), make(chan struct{})
			docker.before[tc.step] = func() {
				close(reached)
				<-end
			}
			ends := make(chan error, 2)
			start := func() {
				_, err := svc.Start(t.Context(), true, withoutPhases)
				ends <- err
			}
			go start()
			<-reached
			go start()
			ask := map[string]func() error{
				"open":   func() error { _, err := svc.OpenContainer(t.Context()); return err },
				"ensure": func() error { _, err := svc.EnsureContainer(t.Context()); return err },
				"id":     func() error { _, err := svc.ContainerID(t.Context()); return err },
				"hold":   func() error { _, err := svc.HoldTerminal(t.Context(), codeUpdateOldID); return err },
			}
			for _, request := range tc.requests {
				var notReady *CodeContainerNotReadyError
				if err := ask[request](); !errors.As(err, &notReady) || notReady.Reason != CodeContainerBusy {
					t.Errorf("%s = %v", request, err)
				}
			}
			close(end)
			for range 2 {
				if err := <-ends; err != nil {
					t.Error(err)
				}
			}
			if id, err := svc.OpenContainer(t.Context()); err != nil || id == "" {
				t.Errorf("afterwards: %q %v", id, err)
			}
		})
	}
}
