package server

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/httpstream"
	"aurago/internal/security"
)

// longReadingTest is a workspace behind a login, whose find and tar begin and then wait.
type longReadingTest struct {
	*accessTest
	url, workspace string
	ended          chan time.Time // the handler of a request has returned
}

func newLongReadingTest(t *testing.T, b *codeStudioKeepBench) *longReadingTest {
	t.Helper()
	l := &longReadingTest{accessTest: &accessTest{runTestServer: &runTestServer{Server: b.server}}, workspace: b.one, ended: make(chan time.Time, 1)}
	tokens, err := security.NewTokenManager(b.server.Vault, filepath.Join(t.TempDir(), "tokens.bin"))
	if err != nil {
		t.Fatal(err)
	}
	b.server.TokenManager = tokens
	token, meta, err := tokens.Create("studio", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	l.token, l.id = token, meta.ID
	if err := os.MkdirAll(l.Cfg.Directories.DataDir, 0o700); err != nil { // for the revoked sessions
		t.Fatal(err)
	}
	l.initConfigSnapshot()
	l.configure(func(cfg *config.Config) { cfg.Auth.Enabled, cfg.Auth.SessionSecret = true, strings.Repeat("s", 32) })
	l.login(time.Hour)
	server := httptest.NewServer(httpstream.WithWriteTimeout(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() { l.ended <- time.Now() }()
		b.mux.ServeHTTP(w, r)
	}), 2*time.Minute))
	t.Cleanup(server.Close)
	l.url = server.URL
	return l
}

// open sends a request and returns when its answer begins.
func (l *longReadingTest) open(t *testing.T, path string, bearer bool) io.Reader {
	t.Helper()
	select {
	case <-l.ended: // of a test that has failed
	default:
	}
	request, err := http.NewRequestWithContext(t.Context(), http.MethodGet, l.url+"/api/code-studio/"+path+"&ws="+l.workspace, nil)
	if err != nil {
		t.Fatal(err)
	}
	if bearer {
		request.Header.Set("Authorization", "Bearer "+l.token)
	} else {
		request.AddCookie(l.cookie)
	}
	answer, err := (&http.Client{Transport: &http.Transport{}}).Do(request)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = answer.Body.Close() })
	if answer.StatusCode != http.StatusOK {
		t.Fatalf("%s = %d", path, answer.StatusCode)
	}
	return answer.Body
}

func (l *longReadingTest) requireEnd(t *testing.T, since time.Time) {
	t.Helper()
	select {
	case at := <-l.ended:
		if took := at.Sub(since); took > 3*time.Second { // below 1 s, but test machines are busy
			t.Errorf("the request ended after %s", took)
		} else {
			t.Logf("the request ended after %s", took.Round(time.Millisecond))
		}
	case <-time.After(10 * time.Second):
		t.Error("the request goes on")
	}
}

func (l *longReadingTest) logout(t *testing.T) {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
	r.AddCookie(l.cookie)
	if !revokeRequestSession(l.Server, r) {
		t.Fatal("the session was not revoked")
	}
}

func TestCodeStudioLongReadingEndsWithTheLogin(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/a")
		archive := filepath.Join(filepath.Dir(b.root), "real.tar")
		if output, err := exec.Command("tar", "-cf", archive, "-C", filepath.Join(b.root, "src"), ".").CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, output)
		}
		bin := t.TempDir()
		pid := filepath.Join(bin, "pid")
		for name, script := range map[string]string{
			"find": "case $* in *-print0*) printf './first.txt\\000'; echo $$ >" + pid + "; exec sleep 300 ;; esac",
			"tar":  "case $1 in --help) exit ;; esac\nhead -c 1024 " + archive + "; echo $$ >" + pid + "; exec sleep 300",
		} {
			if err := os.WriteFile(filepath.Join(bin, name), []byte("#!/bin/sh\n"+script+"\n"), 0o755); err != nil {
				t.Fatal(err)
			}
		}
		t.Setenv("PATH", bin+string(os.PathListSeparator)+os.Getenv("PATH"))
		l := newLongReadingTest(t, b)
		for _, event := range []struct {
			name, code string
			bearer     bool
			local      bool // only in the container
			begin, end func(t *testing.T)
		}{
			{name: "logout", code: "unauthorized", end: l.logout},
			{name: "expired login", code: "unauthorized", begin: func(*testing.T) { l.login(3 * time.Second) },
				end: func(t *testing.T) {
					time.Sleep(time.Until(signedSessionExpiry(l.ConfigSnapshot().Auth.SessionSecret, l.cookie.Value)))
				}},
			{name: "Code Studio off", code: "code_studio_disabled", end: func(*testing.T) {
				l.configure(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
			}},
			{name: "revoked token", code: "unauthorized", bearer: true, end: func(t *testing.T) {
				if err := l.TokenManager.Delete(l.id); err != nil {
					t.Fatal(err)
				}
			}},
			// Docker starts no program there from then on.
			{name: "Docker read-only", code: "docker_readonly", local: true, end: func(*testing.T) {
				l.configure(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
			}},
		} {
			if event.local && b.one != codeStudioLocalWorkspaceID {
				continue
			}
			for _, path := range []string{"files/list?path=/workspace", "download?path=/workspace/src"} {
				t.Run(event.name+"/"+path[:4], func(t *testing.T) {
					l.configure(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled, cfg.Docker.ReadOnly = true, false })
					l.login(time.Hour)
					if event.bearer {
						token, meta, err := l.TokenManager.Create("studio", []string{desktopScopeAdmin}, nil)
						if err != nil {
							t.Fatal(err)
						}
						l.token, l.id = token, meta.ID
					}
					if event.begin != nil {
						event.begin(t)
					}
					_ = os.Remove(pid)
					body := l.open(t, path, event.bearer)
					for deadline := time.Now().Add(20 * time.Second); ; time.Sleep(20 * time.Millisecond) {
						if text, _ := os.ReadFile(pid); len(text) > 0 {
							break
						}
						if time.Now().After(deadline) {
							t.Fatal("the program does not begin")
						}
					}
					event.end(t)
					l.requireEnd(t, time.Now())
					if t.Failed() {
						return
					}
					text, err := io.ReadAll(body)
					if path[:4] == "down" {
						if err == nil {
							t.Error("a part of the folder looks like all of it")
						}
					} else {
						lines := strings.Split(strings.TrimSpace(string(text)), "\n")
						var last codeStudioFileListEnd
						if json.Unmarshal([]byte(lines[len(lines)-1]), &last) != nil || err != nil || last.Complete || last.Reason != codeStudioListFailed || last.Code != event.code {
							t.Errorf("%v: %s", err, text)
						}
					}
					waitForStudioProgram(t, pid)
				})
			}
		}
	})
}

// A page that takes nothing keeps no request open, and what is read-only can be read.
func TestCodeStudioLongReadingEndsInAWrite(t *testing.T) {
	onBothWorkspaces(t, func(t *testing.T, b *codeStudioKeepBench) {
		studioPut(t, b.root, "src/big.mp4")
		if err := os.Truncate(filepath.Join(b.root, "src/big.mp4"), 1<<30); err != nil {
			t.Fatal(err)
		}
		l := newLongReadingTest(t, b)
		l.configure(func(cfg *config.Config) {
			cfg.VirtualDesktop.ReadOnly, cfg.Docker.ReadOnly = true, b.one != codeStudioLocalWorkspaceID
		})
		reader, meta, err := l.TokenManager.Create("reader", []string{desktopScopeRead}, nil)
		if err != nil {
			t.Fatal(err)
		}
		paths := []string{"download?path=/workspace/src"}
		if b.one != codeStudioLocalWorkspaceID { // the program that reads a file in the container is in its image
			paths = append(paths, "download?path=/workspace/src/big.mp4")
		}
		for _, path := range paths {
			l.login(time.Hour)
			l.open(t, path, false)
			select {
			case <-l.ended:
				t.Fatalf("%s ends by itself", path)
			case <-time.After(4 * codeStudioAccessCheck):
			}
			l.logout(t)
			l.requireEnd(t, time.Now())
		}
		if b.one != codeStudioLocalWorkspaceID {
			return // needs an administrator
		}
		l.token = reader
		l.open(t, "download?path=/workspace/src", true)
		select {
		case <-l.ended:
			t.Fatal("a token that may only read ends the download")
		case <-time.After(4 * codeStudioAccessCheck):
		}
		if err := l.TokenManager.Delete(meta.ID); err != nil {
			t.Fatal(err)
		}
		l.requireEnd(t, time.Now())
	})
}
