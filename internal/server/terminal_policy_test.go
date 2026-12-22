package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func TestDockerTerminalRevocationClosesConnectionWithoutEndingShell(t *testing.T) {
	for _, policy := range []string{"read_only", "disabled", "host"} {
		t.Run(policy, func(t *testing.T) {
			s := testContainerServer(true, false)
			session := newFakeContainerTerminalSession()
			defer replaceContainerTerminalBackend(&fakeContainerTerminalBackend{running: true, session: session})()
			defer replaceContainerProtection(containerProtection{})()
			ts := httptest.NewServer(handleContainerAction(s))
			defer ts.Close()
			conn, _, err := websocket.DefaultDialer.Dial("ws"+ts.URL[len("http"):]+"/api/containers/demo/terminal", nil)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			next := *s.ConfigSnapshot()
			switch policy {
			case "read_only":
				next.Docker.ReadOnly = true
			case "disabled":
				next.Docker.Enabled = false
			case "host":
				next.Docker.Host = "unix:///changed.sock"
			}
			s.CfgMu.Lock()
			s.replaceConfigSnapshot(&next)
			s.CfgMu.Unlock()
			select {
			case <-session.closed:
			case <-time.After(3 * time.Second):
				t.Fatal("revoked session stayed open")
			}
			if got := session.writtenBeforeClose(); len(got) != 0 {
				t.Fatalf("revocation sent shell input: %q", got)
			}
		})
	}
}

func TestDockerTerminalRejectsStaleHostAndDisabledWrites(t *testing.T) {
	for _, tc := range []struct {
		enabled, readonly bool
		host              string
		status            int
	}{
		{false, false, "", 503}, {true, true, "", 403}, {true, false, "old-host", 409},
	} {
		s := testContainerServer(tc.enabled, tc.readonly)
		w := httptest.NewRecorder()
		done, admitted := s.admitDockerTerminal(w, httptest.NewRequest(http.MethodGet, "/", nil), tc.host)
		if admitted {
			done()
			t.Fatal("unauthorized terminal admitted")
		}
		if w.Code != tc.status {
			t.Fatalf("status=%d want=%d", w.Code, tc.status)
		}
	}
}

func TestDockerBackgroundAdmissionEndsWithThePolicy(t *testing.T) {
	for _, policy := range []string{"read_only", "disabled", "host"} {
		t.Run(policy, func(t *testing.T) {
			s := testContainerServer(true, false)
			ctx, done, err := s.admitDockerBackground(context.Background(), " ")
			if err != nil {
				t.Fatal(err)
			}
			defer done()
			next := *s.ConfigSnapshot()
			switch policy {
			case "read_only":
				next.Docker.ReadOnly = true
			case "disabled":
				next.Docker.Enabled = false
			case "host":
				next.Docker.Host = "unix:///changed.sock"
			}
			s.CfgMu.Lock()
			s.replaceConfigSnapshot(&next)
			s.CfgMu.Unlock()
			if ctx.Err() == nil {
				t.Fatal("background work survived the revocation")
			}
		})
	}
}

func TestDockerBackgroundAdmissionIsRefused(t *testing.T) {
	for _, tc := range []struct {
		enabled, readonly bool
		host              string
		status            int
		code              string
	}{
		{false, false, "", 503, "docker_disabled"}, {true, true, "", 403, "docker_readonly"}, {true, false, "old-host", 409, "docker_host_changed"},
	} {
		s := testContainerServer(tc.enabled, tc.readonly)
		ctx, done, err := s.admitDockerBackground(context.Background(), tc.host)
		if ctx != nil || done != nil {
			t.Fatalf("%s: work was admitted", tc.code)
		}
		requireCodeStudioError(t, err, tc.status, tc.code)
	}
	ended, cancel := context.WithCancel(context.Background())
	cancel()
	_, _, err := testContainerServer(true, false).admitDockerBackground(ended, "")
	requireCodeStudioError(t, err, http.StatusRequestTimeout, "canceled")
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("ended parent: %v, want the cause behind it", err)
	}
}
