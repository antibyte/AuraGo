package tools

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"time"

	"aurago/internal/config"
)

func TestEmailWatcherStopCancelsTLSHandshakeAndCanRestart(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	cfg := &config.Config{EmailAccounts: []config.EmailAccount{{
		ID: "fixture", IMAPHost: "127.0.0.1", IMAPPort: listener.Addr().(*net.TCPAddr).Port,
		Username: "fixture", Password: "fixture", WatchEnabled: true,
	}}}
	watcher := NewEmailWatcher(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil)
	defer watcher.Stop()
	for run := 0; run < 2; run++ {
		accepted, closed := make(chan struct{}), make(chan struct{})
		go func() {
			conn, acceptErr := listener.Accept()
			if acceptErr != nil {
				close(accepted)
				close(closed)
				return
			}
			defer conn.Close()
			close(accepted)
			_, _ = io.Copy(io.Discard, conn) // Never complete the TLS handshake.
			close(closed)
		}()
		ctx, cancel := context.WithCancel(context.Background())
		watcher.StartContext(ctx)
		select {
		case <-accepted:
		case <-time.After(3 * time.Second):
			cancel()
			t.Fatal("watcher never opened IMAP connection")
		}
		if run == 1 {
			cancel() // Parent shutdown must have the same effect as explicit Stop.
		}
		done := make(chan struct{})
		go func() {
			var wg sync.WaitGroup
			for i := 0; i < 8; i++ {
				wg.Add(1)
				go func() { defer wg.Done(); watcher.Stop() }()
			}
			wg.Wait()
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(2 * time.Second):
			cancel()
			t.Fatal("Stop did not join blocked IMAP worker")
		}
		cancel()
		select {
		case <-closed:
		case <-time.After(time.Second):
			t.Fatal("IMAP socket remained open after Stop")
		}
	}
}

func TestEmailWatcherDoesNotPollWithoutAgentAccess(t *testing.T) {
	listener, connections := countingIMAPListener(t)
	deny := false
	cfg := &config.Config{EmailAccounts: []config.EmailAccount{{
		ID: "private", IMAPHost: "127.0.0.1", IMAPPort: listener.Addr().(*net.TCPAddr).Port,
		Username: "user", Password: "password", WatchEnabled: true, AgentAccess: &deny,
	}}}
	watcher := NewEmailWatcher(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil)
	watcher.pollAllAccounts(context.Background())
	if got := connections(); got != 0 {
		t.Fatalf("connections = %d for an account with agent_access=false", got)
	}
	if len(watcher.lastUIDs) != 0 {
		t.Fatalf("UIDs recorded without agent access: %v", watcher.lastUIDs)
	}
}

// countingIMAPListener closes every connection at once, so a poll fails fast.
// The second result connects once itself and returns how many connections were
// accepted before that one.
func countingIMAPListener(t *testing.T) (net.Listener, func() int) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	accepted := make(chan string, 16)
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			accepted <- conn.RemoteAddr().String()
			_ = conn.Close()
		}
	}()
	t.Cleanup(func() { _ = listener.Close() })
	return listener, func() int {
		t.Helper()
		probe, err := net.Dial("tcp", listener.Addr().String())
		if err != nil {
			t.Fatal(err)
		}
		defer probe.Close()
		for count := 0; ; count++ {
			select {
			case remote := <-accepted:
				if remote == probe.LocalAddr().String() {
					return count
				}
			case <-time.After(3 * time.Second):
				t.Fatal("listener did not accept the probe connection")
			}
		}
	}
}

// The watcher's loopback is an internal turn: it carries the internal
// follow-up header and the per-process token like the other loopbacks, so the
// server labels it internal and accepts it when web auth is enabled.
func TestEmailWatcherNotificationIsAnInternalLoopback(t *testing.T) {
	type seen struct{ followUp, token string }
	got := make(chan seen, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		got <- seen{r.Header.Get("X-Internal-FollowUp"), r.Header.Get("X-Internal-Token")}
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	_, port, err := net.SplitHostPort(server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.Server.Port, _ = strconv.Atoi(port)
	watcher := NewEmailWatcher(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil)
	watcher.internalToken = "email-loopback-token"
	watcher.notifyAgent(context.Background(), "fixture")
	select {
	case h := <-got:
		if h.followUp != "true" || h.token != "email-loopback-token" {
			t.Fatalf("loopback headers = %+v, want internal follow-up with the process token", h)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("notification was not sent")
	}

	// The server start path hands the token to the watcher it starts.
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedPort := closed.Addr().(*net.TCPAddr).Port
	_ = closed.Close()
	watchCfg := &config.Config{EmailAccounts: []config.EmailAccount{{
		ID: "fixture", IMAPHost: "127.0.0.1", IMAPPort: closedPort,
		Username: "fixture", Password: "fixture", WatchEnabled: true,
	}}}
	started := StartEmailWatcherContext(context.Background(), func() *config.Config { return watchCfg }, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil, "started-token")
	if started == nil {
		t.Fatal("watcher with a watch-enabled account was not started")
	}
	defer started.Stop()
	if started.internalToken != "started-token" {
		t.Fatalf("started watcher token = %q, want the process token", started.internalToken)
	}
}

func TestEmailWatcherNotificationHonorsCancellation(t *testing.T) {
	entered, cancelled := make(chan struct{}), make(chan struct{})
	headerCh := make(chan http.Header, 1)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.Copy(io.Discard, r.Body)
		headerCh <- r.Header.Clone()
		close(entered)
		<-r.Context().Done()
		close(cancelled)
	}))
	defer server.Close()
	_, port, err := net.SplitHostPort(server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.Server.Port, _ = strconv.Atoi(port)
	watcher := NewEmailWatcher(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil)
	watcher.SetInternalToken("internal-secret")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan struct{})
	go func() { defer close(done); watcher.notifyAgent(ctx, "fixture") }()
	select {
	case <-entered:
	case <-time.After(3 * time.Second):
		t.Fatal("notification was not sent")
	}
	select {
	case headers := <-headerCh:
		if headers.Get("X-Internal-FollowUp") != "true" || headers.Get("X-Internal-Token") != "internal-secret" {
			t.Fatalf("notification internal-auth headers = %#v", headers)
		}
	case <-time.After(time.Second):
		t.Fatal("notification headers were not observed")
	}
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("notification did not stop on cancellation")
	}
	select {
	case <-cancelled:
	case <-time.After(time.Second):
		t.Fatal("notification transport remained open")
	}
}

func TestEmailWatcherFollowsSavedAccounts(t *testing.T) {
	listener, connections := countingIMAPListener(t)
	current := &config.Config{}
	watcher := StartEmailWatcherContext(context.Background(), func() *config.Config { return current }, slog.New(slog.NewTextHandler(io.Discard, nil)), nil, nil, "")
	if watcher == nil {
		t.Fatal("no watcher without accounts, so an account saved later is never watched")
	}
	// The polls below run on this goroutine, which owns the UID state only while
	// the loop is stopped.
	watcher.Stop()

	if got := watcher.pollInterval(); got != 120*time.Second {
		t.Fatalf("interval without accounts = %v, want 120s", got)
	}
	save := func(change func(*config.EmailAccount)) {
		account := config.EmailAccount{
			ID: "saved", IMAPHost: "127.0.0.1", IMAPPort: listener.Addr().(*net.TCPAddr).Port,
			Username: "fixture", Password: "fixture", WatchEnabled: true, WatchInterval: 45, WatchFolder: "INBOX",
		}
		if change != nil {
			change(&account)
		}
		current = &config.Config{EmailAccounts: []config.EmailAccount{account}}
	}

	save(nil)
	watcher.pollAllAccounts(context.Background())
	if got := connections(); got == 0 {
		t.Fatal("the saved account was not polled")
	}
	if got := watcher.pollInterval(); got != 45*time.Second {
		t.Fatalf("interval = %v, want 45s", got)
	}

	known := func() bool { return watcher.lastUIDs["saved"][91] }
	remember := func() { watcher.lastUIDs["saved"] = map[uint32]bool{91: true} }

	remember()
	save(nil)
	watcher.pollAllAccounts(context.Background())
	if !known() {
		t.Fatal("known UIDs were dropped although the mailbox is the same")
	}
	save(func(a *config.EmailAccount) { a.WatchFolder = "Archive" })
	watcher.pollAllAccounts(context.Background())
	if known() {
		t.Fatal("known UIDs of the previous folder were kept")
	}
	remember()
	save(func(a *config.EmailAccount) { a.WatchEnabled = false })
	watcher.pollAllAccounts(context.Background())
	if known() {
		t.Fatal("known UIDs were kept after watching was switched off")
	}
}
