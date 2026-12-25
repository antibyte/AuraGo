package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"

	"github.com/sashabaranov/go-openai"
)

// Saving settings ends work of Code Studio only when Code Studio itself is not allowed any
// more (codeStudioAccess.refusal). What takes a permission away is tested in
// TestCodeStudioSocketsEndWithTheAccess.

type codeStudioTestSetting struct {
	name   string
	change func(cfg *config.Config)
}

// codeStudioForeignSettings are saved one after the other. None is a reason to end anything.
var codeStudioForeignSettings = []codeStudioTestSetting{
	{"FindIt for the agent", func(cfg *config.Config) { cfg.FindIt.AgentAccess = !cfg.FindIt.AgentAccess }},
	{"FindIt off", func(cfg *config.Config) { cfg.FindIt.Enabled = false }},
	{"Detective off", func(cfg *config.Config) { cfg.Detective.Enabled = false }},
	{"generated apps", func(cfg *config.Config) {
		cfg.VirtualDesktop.AllowGeneratedApps = !cfg.VirtualDesktop.AllowGeneratedApps
	}},
	{"OpenSCAD", func(cfg *config.Config) { cfg.VirtualDesktop.OpenSCAD.MaxMemoryMB += 256 }},
	{"another data folder", func(cfg *config.Config) { cfg.Directories.DataDir += "-new" }},
}

func configureServer(s *Server, change func(cfg *config.Config)) {
	next := *s.ConfigSnapshot()
	change(&next)
	s.CfgMu.Lock()
	defer s.CfgMu.Unlock()
	s.replaceConfigSnapshot(&next)
}

// allowForeignFeatures switches on what codeStudioForeignSettings switch off.
func allowForeignFeatures(t *testing.T, s *Server) {
	t.Helper()
	configureServer(s, func(cfg *config.Config) {
		cfg.FindIt.Enabled, cfg.Detective.Enabled, cfg.Detective.ReadOnly = true, true, false
		cfg.VirtualDesktop.AllowAgentControl = true
	})
	t.Cleanup(func() { // these settings lead to other services
		if s.DesktopService != nil {
			_ = s.DesktopService.Close()
		}
	})
}

// stoppingDocker counts how often the workspace container is stopped.
type stoppingDocker struct {
	fakeServerCodeContainerDocker
	mu    sync.Mutex
	stops int
}

func (d *stoppingDocker) ContainerAction(_ context.Context, _, action string) error {
	d.mu.Lock()
	defer d.mu.Unlock()
	if action == "stop" {
		d.stops++
	}
	return nil
}

func (d *stoppingDocker) stopped() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.stops
}

func TestCodeStudioProgramsSurviveOtherSettings(t *testing.T) {
	for _, socket := range accessTestSockets {
		t.Run(socket, func(t *testing.T) {
			a, url := newAccessTest(t, socket)
			allowForeignFeatures(t, a.Server)
			conn := a.dial(t, url, a.withCookie())
			a.requireInput(t, conn, "before")
			settings := slices.Clone(codeStudioForeignSettings)
			if socket == "SSH terminal" { // no Docker is involved
				settings = append(settings, codeStudioTestSetting{"Docker off", func(cfg *config.Config) { cfg.Docker.Enabled = false }})
			}
			for _, setting := range settings {
				a.configure(setting.change)
				if _, _, err := a.getDesktopService(t.Context()); err != nil { // as any request does
					t.Fatal(err)
				}
				time.Sleep(2 * codeStudioAccessCheck)
				if err := a.send(conn, setting.name); err != nil {
					t.Fatalf("%s: %v", setting.name, err)
				}
				waitCodeStudioLSP(t, "the input after "+setting.name, func() bool { return strings.Contains(a.input(), setting.name) })
			}
		})
	}
}

// Any changed setting of the desktop leads to a new desktop service. The container with the
// programs goes over to it.
func TestCodeStudioContainerSurvivesOtherSettings(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	docker := &stoppingDocker{fakeServerCodeContainerDocker: fakeServerCodeContainerDocker{
		containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{
			"code-1": {ID: "code-1", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}}}}
	service := s.DesktopService
	service.CodeContainer().SetDockerClient(docker)
	id, err := service.CodeContainer().EnsureContainer(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	release, err := service.CodeContainer().HoldTerminal(t.Context(), id)
	if err != nil {
		t.Fatal(err)
	}
	defer release()
	allowForeignFeatures(t, s)
	settings := append(slices.Clone(codeStudioForeignSettings),
		codeStudioTestSetting{"idle time", func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AutoStopMinutes = 90 }},
		codeStudioTestSetting{"memory", func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.MaxMemoryMB = 4096 }},
		codeStudioTestSetting{"image", func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Image = "example/tools:1" }},
		codeStudioTestSetting{"network on", func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = true }})
	for _, setting := range settings {
		configureServer(s, setting.change)
		next, _, err := s.getDesktopService(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		if docker.stopped() > 0 || !next.CodeContainer().IsRunning() {
			t.Fatalf("%s: the container was stopped", setting.name)
		}
	}
	if s.DesktopService == service {
		t.Fatal("no setting led to a new service, so the test proves nothing")
	}
	if status := s.DesktopService.CodeContainer().Status(t.Context()); status.AutoStopMinutes != 90 || status.Resources.MemoryMB != 4096 ||
		status.Image != "example/tools:1" || status.ActiveTerminalSessions != 1 {
		t.Errorf("status = %+v", status)
	}
	// The programs would go on with what they have lost.
	configureServer(s, func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.AllowNetwork = false })
	if _, _, err := s.getDesktopService(t.Context()); err != nil {
		t.Fatal(err)
	}
	if err := s.desktopContainerEnds.Wait(t.Context()); err != nil || docker.stopped() != 1 {
		t.Errorf("%d stops after the network has been switched off: %v", docker.stopped(), err)
	}
}

// Requests are work, too: the answer of a model, a turn of the agent, a new image.
func TestCodeStudioRequestsSurviveOtherSettings(t *testing.T) {
	change := func(t *testing.T, s *Server) {
		t.Helper()
		for _, setting := range codeStudioForeignSettings {
			configureServer(s, setting.change)
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Run("AI request", func(t *testing.T) {
		h, model, _ := studioAIHandlers(t, studioEditAnswer("b", "ok"))
		model.hold = make(chan struct{})
		allowForeignFeatures(t, h.server)
		rec, done := httptest.NewRecorder(), make(chan struct{})
		request := studioAIRequest(t, studioBody{"selection": "a", "instruction": "x"})
		go func() { defer close(done); h.handleAIEdit(rec, request) }()
		model.waitFor(t, 1)
		change(t, h.server)
		close(model.hold)
		<-done
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"replacement":"b"`) {
			t.Errorf("answer = %d %s", rec.Code, rec.Body)
		}
	})
	t.Run("agent", func(t *testing.T) {
		b := newStudioTurnBench(t)
		allowForeignFeatures(t, b.server)
		b.model.answer = func(ctx context.Context, _ openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
			change(t, b.server)
			return openai.ChatCompletionMessage{Content: "finished"}, ctx.Err()
		}
		events := b.turn(t.Context(), "Go", studioChat("local", "conversation1"))
		if answer, _ := studioEventNamed(events, "final_response"); answer.Detail != "finished" {
			t.Errorf("events = %+v", events)
		}
	})
	t.Run("container update", func(t *testing.T) {
		u := newUpdateTest(t)
		allowForeignFeatures(t, u.s)
		u.call(t, http.MethodPost, "container/update", http.StatusAccepted)
		change(t, u.s)
		close(u.pulling)
		if update := u.wait(t); update["state"] != "done" {
			t.Errorf("update = %v", update)
		}
	})
}

// Every other feature keeps what it had: its work ends with the permission, and nothing of
// it is published afterwards, also if its own context has ended before.
func TestOtherSettingsStillEndOtherDesktopWork(t *testing.T) {
	for _, name := range []string{"FindIt off", "Detective off"} {
		setting := codeStudioForeignSettings[slices.IndexFunc(codeStudioForeignSettings, func(s codeStudioTestSetting) bool { return s.name == name })]
		t.Run(name, func(t *testing.T) {
			s := testCodeStudioServer(t)
			allowForeignFeatures(t, s)
			other, endOther, err := s.beginDesktopRun(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			defer endOther()
			ended, end, err := s.beginDesktopRun(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			end()
			studio, endStudio, err := s.beginDesktopRun(withCodeStudioWork(t.Context()))
			if err != nil {
				t.Fatal(err)
			}
			defer endStudio()
			publish := func(ctx context.Context) error {
				return publishDesktopResult(context.WithoutCancel(ctx), func() error { return nil })
			}
			configureServer(s, setting.change)
			if other.Err() == nil || !errors.Is(publish(other), context.Canceled) || !errors.Is(publish(ended), context.Canceled) {
				t.Error("the work of another feature goes on")
			}
			if studio.Err() != nil || publish(studio) != nil {
				t.Error("the work of Code Studio has ended")
			}
			configureServer(s, func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
			if studio.Err() == nil || !errors.Is(publish(studio), context.Canceled) {
				t.Error("the work of Code Studio goes on although the desktop is read-only")
			}
		})
	}
}
