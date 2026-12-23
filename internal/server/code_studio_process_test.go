package server

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestCodeStudioProcessTag(t *testing.T) {
	first, err := newCodeStudioProcessTag(codeStudioProcessRun)
	if err != nil {
		t.Fatal(err)
	}
	second, err := newCodeStudioProcessTag(codeStudioProcessTunnel)
	if err != nil {
		t.Fatal(err)
	}
	if first.Boot != second.Boot || first.Nonce == second.Nonce {
		t.Fatalf("tags %s and %s: want one boot id and two nonces", first, second)
	}
	parsed, ok := parseCodeStudioProcessTag(first.String())
	if !ok || parsed != first || !parsed.ThisBoot() {
		t.Fatalf("parsed %+v %v, want %+v of this boot", parsed, ok, first)
	}
	old := first
	old.Boot = strings.Repeat("0", 32)
	if parsed, ok = parseCodeStudioProcessTag(old.String()); !ok || parsed.ThisBoot() {
		t.Fatalf("a tag of an earlier process: %+v %v", parsed, ok)
	}
	if _, err := newCodeStudioProcessTag("lsp"); err == nil {
		t.Fatal("an unknown kind must be refused")
	}
	for _, raw := range []string{"", first.Nonce, first.String() + "\n", first.String() + ".x", strings.ToUpper(first.String()),
		strings.Replace(first.String(), ".run.", ".lsp.", 1), codeStudioSessionEnv + "=" + first.String()} {
		if _, ok := parseCodeStudioProcessTag(raw); ok {
			t.Errorf("%q must not parse", raw)
		}
	}
}

// codeStudioSeamBackend records Exec; everything else is absent.
type codeStudioSeamBackend struct {
	codeStudioBackend
	argv  []string
	stdin []byte
}

func (b *codeStudioSeamBackend) Info() codeStudioWorkspaceInfo {
	return codeStudioWorkspaceInfo{Root: "/srv/my proj"}
}

func (b *codeStudioSeamBackend) Exec(_ context.Context, argv []string, _ string, stdin []byte, _ time.Duration) (codeStudioExecResult, error) {
	b.argv, b.stdin = argv, stdin
	return codeStudioExecResult{}, nil
}

func requireCodeStudioError(t *testing.T, err error, status int, code string) {
	t.Helper()
	var coded *codeStudioRemoteError
	if !errors.As(err, &coded) || coded.Status != status || coded.Code != code {
		t.Fatalf("error = %#v, want %d %s", err, status, code)
	}
}

func TestCodeStudioProcessesOfNamesAMissingFunction(t *testing.T) {
	_, err := codeStudioProcessesOf(&codeStudioSeamBackend{})
	requireCodeStudioError(t, err, http.StatusNotImplemented, "not_available")
	if !errors.Is(err, errCodeStudioUnsupported) {
		t.Fatalf("error = %v, want errCodeStudioUnsupported behind it", err)
	}
}

func TestCodeStudioGitInputAttachesStdin(t *testing.T) {
	b := &codeStudioSeamBackend{}
	if _, err := codeStudioGitInput(context.Background(), b, nil, time.Second, "hash-object", "-w", "--stdin"); err != nil {
		t.Fatal(err)
	}
	if want := []string{"git", "-C", "/srv/my proj", "--literal-pathspecs", "hash-object", "-w", "--stdin"}; !slices.Equal(b.argv, want) {
		t.Fatalf("argv = %q, want %q", b.argv, want)
	}
	if b.stdin == nil {
		t.Fatal("empty content must still attach stdin")
	}
}

type codeStudioSeamRuns struct {
	codeStudioRunService
	shutdowns chan struct{}
	block     chan struct{}
}

func (r *codeStudioSeamRuns) Shutdown(context.Context) error {
	r.shutdowns <- struct{}{}
	if r.block != nil {
		<-r.block
	}
	return nil
}

func TestCodeStudioRunServiceSlotAndShutdown(t *testing.T) {
	s := &Server{Logger: slog.Default()}
	_, err := s.codeStudioRuns.open(func() codeStudioRunService { return nil })
	requireCodeStudioError(t, err, http.StatusNotImplemented, "not_available")

	runs := &codeStudioSeamRuns{shutdowns: make(chan struct{}, 2), block: make(chan struct{})}
	defer close(runs.block)
	for range 2 {
		got, err := s.codeStudioRuns.open(func() codeStudioRunService { return runs })
		if err != nil || got != codeStudioRunService(runs) {
			t.Fatalf("open = %v, %v", got, err)
		}
	}
	// This service never returns: the server must still go on after the wait.
	start := time.Now()
	s.shutdownCodeStudioRuns(20 * time.Millisecond)
	if took := time.Since(start); took > 10*time.Second {
		t.Fatalf("shutdown took %v", took)
	}
	s.shutdownCodeStudioRuns(20 * time.Millisecond)
	if len(runs.shutdowns) != 1 {
		t.Fatalf("Shutdown ran %d times, want once", len(runs.shutdowns))
	}
	_, err = s.codeStudioRuns.open(func() codeStudioRunService { return runs })
	requireCodeStudioError(t, err, http.StatusServiceUnavailable, "shutting_down")
}

func TestServerShutdownEndsCodeStudioRuns(t *testing.T) {
	s := testCodeStudioServer(t)
	runs := &codeStudioSeamRuns{shutdowns: make(chan struct{}, 1)}
	if _, err := s.codeStudioRuns.open(func() codeStudioRunService { return runs }); err != nil {
		t.Fatal(err)
	}
	s.closeRuntimeResources()
	if len(runs.shutdowns) != 1 {
		t.Fatal("closeRuntimeResources did not end the runs")
	}
}

// The start line of a hostile host has an end, too.
func TestCodeStudioStartLineIsBounded(t *testing.T) {
	for name, first := range map[string]string{"no marker": "Welcome", "open marker": "[aurago-start n ok"} {
		t.Run(name, func(t *testing.T) {
			host := &endlessReader{first: first}
			_, _, err := awaitCodeStudioStart(host, "n", codeStudioProcessSpec{Argv: []string{"x"}})
			requireCodeStudioError(t, err, http.StatusConflict, codeStudioCodeStartRefused)
			if host.read > codeStudioLaunchNoiseLimit+8192 {
				t.Fatalf("read %d bytes", host.read)
			}
		})
	}
}

type endlessReader struct {
	first string
	read  int
}

func (r *endlessReader) Read(p []byte) (int, error) {
	n := copy(p, r.first)
	r.first = r.first[n:]
	for n < len(p) {
		p[n] = 'x'
		n++
	}
	if r.read += n; r.read > 1<<20 {
		return n, io.EOF
	}
	return n, nil
}
