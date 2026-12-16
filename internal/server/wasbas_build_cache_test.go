package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/service"
)

func TestWasBasBuildCacheScopeAndInputs(t *testing.T) {
	s := newWasBasTestServer(true)
	c := newWasBasBuildCache()
	calls := 0
	c.build = func(_ context.Context, p *project.Project, profile ir.Profile, simd bool) service.BuildResponse {
		calls++
		return service.BuildResponse{OK: true, Entry: p.Entry, Profile: profile.String()}
	}
	handler := c.handler(s)
	nonce := strings.Repeat("a", 32)
	cookie := func() string {
		return signSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour), nonce)
	}
	session := cookie()
	a, b := service.File{Path: "src/a.bas", Text: "Print 1"}, service.File{Path: "src/b.bas", Text: "Print 2"}
	req := wasbasBuildRequest{Entry: a.Path, Files: []service.File{a, b}}
	send := func(status, wantCalls int) []byte {
		t.Helper()
		data, err := json.Marshal(req)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(http.MethodPost, wasbasBuildPath, bytes.NewReader(data))
		r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: session})
		r.Header.Set("X-WasBas-Client", strings.Repeat("c", 32))
		w := httptest.NewRecorder()
		handler(w, r)
		if w.Code != status || calls != wantCalls {
			t.Fatalf("status %d builds %d, want %d/%d (%s)", w.Code, calls, status, wantCalls, w.Body)
		}
		if status == http.StatusOK && w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("cache header changed")
		}
		return w.Body.Bytes()
	}
	first := send(200, 1)
	session = signSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(2*time.Hour), nonce)
	req.Profile, req.SIMD = "ide", true
	req.Files = []service.File{b, a}
	req.Files[1].Path = "src\\a.bas"
	if !bytes.Equal(first, send(200, 1)) {
		t.Fatal("changed response on cache hit")
	}
	session = "invalid"
	send(401, 1)
	nonce = strings.Repeat("b", 32)
	session = cookie()
	send(200, 2)
	req.Profile = "release"
	send(200, 3)
	req.SIMD = false
	send(200, 4)
	req.Entry = b.Path
	send(200, 5)
	req.Files[0].Text += "\n"
	send(200, 6)
	req.Files = append(req.Files, service.File{Path: "wasbas.json", Text: "{}"})
	send(200, 7)
	req.Files = append(req.Files, a)
	send(400, 7)
}

func TestWasBasBuildCacheSharedCancellation(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		c := newWasBasBuildCache()
		p := project.Single("main.bas", "Print 1")
		started := make(chan context.Context, 3)
		finish := make(chan struct{})
		c.build = func(ctx context.Context, _ *project.Project, _ ir.Profile, _ bool) service.BuildResponse {
			started <- ctx
			select {
			case <-finish:
			case <-ctx.Done():
			}
			return service.BuildResponse{OK: true}
		}
		start := func(ctx context.Context, scope byte) <-chan []byte {
			done := make(chan []byte, 1)
			go func() { done <- c.response(ctx, [32]byte{scope}, p, ir.ProfileIDERun, false) }()
			return done
		}
		ctx, cancel := context.WithCancel(t.Context())
		first := start(ctx, 1)
		work := <-started
		second := start(t.Context(), 1)
		synctest.Wait()
		cancel()
		if <-first != nil || work.Err() != nil || len(started) != 0 {
			t.Fatal("cancelling one waiter interrupted shared work or duplicated it")
		}
		other, stop := context.WithCancel(t.Context())
		third := start(other, 2)
		separate := <-started
		stop()
		if <-third != nil || separate.Err() == nil {
			t.Fatal("last waiter did not cancel its own work")
		}
		retry := start(t.Context(), 2)
		synctest.Wait()
		if len(started) != 1 {
			t.Fatal("abandoned flight was reused")
		}
		close(finish)
		if len(<-second) == 0 || len(<-retry) == 0 {
			t.Fatal("missing response")
		}
		synctest.Wait()
		if len(c.active) != 0 || len(c.recent) != 2 {
			t.Fatal("incorrect flight cleanup")
		}
	})
}

func TestWasBasBuildCacheWindowAndBearer(t *testing.T) {
	s, read, write := testDesktopPermissionServer(t)
	s.Cfg.Auth.Enabled = false
	c := newWasBasBuildCache()
	calls := 0
	c.build = func(ctx context.Context, p *project.Project, profile ir.Profile, simd bool) service.BuildResponse {
		calls++
		return service.BuildTarget(ctx, p, profile, simd)
	}
	handler := c.handler(s)
	body := wasbasProjectBody(t, "Print 42\n", nil)
	var first []byte
	send := func(window, token string, status, count int) {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, wasbasBuildPath, strings.NewReader(body))
		r.Header.Set("X-WasBas-Client", window)
		if token != "" {
			r.Header.Set("Authorization", "Bearer "+token)
		}
		w := httptest.NewRecorder()
		handler(w, r)
		if w.Code != status || calls != count {
			t.Fatalf("status %d builds %d, want %d/%d", w.Code, calls, status, count)
		}
		if status == http.StatusOK {
			if first == nil {
				first = w.Body.Bytes()
			} else if !bytes.Equal(first, w.Body.Bytes()) {
				t.Fatal("response changed for identical project")
			}
		}
	}
	a, b := strings.Repeat("a", 32), strings.Repeat("b", 32)
	send(a, "", 200, 1)
	send(a, "", 200, 1)
	send(b, "", 200, 2)
	send("", "", 200, 3)
	send("", "", 200, 4)
	send(a, read, 200, 5)
	send(b, read, 200, 5)
	send(b, write, 403, 5)
}

func TestWasBasBuildCacheFailedResponse(t *testing.T) {
	c := newWasBasBuildCache()
	calls := 0
	c.build = func(context.Context, *project.Project, ir.Profile, bool) service.BuildResponse {
		calls++
		switch calls {
		case 1:
			panic("service failure outside the compiler")
		case 2:
			return service.BuildResponse{OK: true, DebugMap: json.RawMessage("invalid")}
		default:
			return service.BuildResponse{OK: true}
		}
	}
	handler := c.handler(newWasBasTestServer(false))
	for _, status := range []int{500, 500, 200, 200} {
		r := httptest.NewRequest(http.MethodPost, wasbasBuildPath, strings.NewReader(wasbasProjectBody(t, "Print 1\n", nil)))
		r.Header.Set("X-WasBas-Client", strings.Repeat("d", 32))
		w := httptest.NewRecorder()
		handler(w, r)
		if w.Code != status || strings.Contains(w.Body.String(), "service failure") {
			t.Fatalf("got %d, want %d", w.Code, status)
		}
	}
	if calls != 3 {
		t.Fatalf("need two failed responses and one cached success, got %d builds", calls)
	}
}

func TestWasBasBuildCacheExpiryAndEviction(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		c := newWasBasBuildCache()
		calls := 0
		c.build = func(context.Context, *project.Project, ir.Profile, bool) service.BuildResponse {
			calls++
			return service.BuildResponse{OK: calls > 1}
		}
		get := func(scope byte) []byte {
			return c.response(t.Context(), [32]byte{scope}, project.Single("main.bas", "Print 1"), ir.ProfileIDERun, false)
		}
		if bytes.Equal(get(0), get(0)) || calls != 2 {
			t.Fatal("compile errors must not be cached")
		}
		for i := 1; i < wasbasBuildEntries; i++ {
			get(byte(i))
		}
		get(0) // Refresh LRU position without extending the TTL.
		get(wasbasBuildEntries)
		get(0)
		if calls != wasbasBuildEntries+2 || len(c.recent) != wasbasBuildEntries {
			t.Fatal("entry bound or LRU broken")
		}
		get(1)
		if calls != wasbasBuildEntries+3 {
			t.Fatal("oldest entry was not evicted")
		}
		time.Sleep(wasbasBuildTTL + time.Second)
		synctest.Wait()
		if c.bytes != 0 || len(c.recent) != 0 {
			t.Fatal("idle cache retained expired responses")
		}
		c.mu.Lock()
		defer c.mu.Unlock()
		c.remember([32]byte{1}, make([]byte, 1, wasbasBuildBytes+1))
		if c.bytes != 0 {
			t.Fatal("oversized backing array cached")
		}
		c.remember([32]byte{2}, make([]byte, 1, wasbasBuildBytes))
		c.remember([32]byte{3}, []byte{1})
		if c.bytes != 1 || len(c.recent) != 1 {
			t.Fatal("byte limit not enforced")
		}
		c.remove(0)
	})
}
