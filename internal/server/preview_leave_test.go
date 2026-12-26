package server

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"
)

// eachPreview runs test with a Store app on its own host and with a virtual computer below a
// path of AuraGo. base is the address of the page, ask a request of its browser. itself is
// what the browser says about a request that the page has started, if AuraGo can tell.
func eachPreview(t *testing.T, app http.HandlerFunc, test func(t *testing.T, base, itself string, ask func(method, address string, headers ...string) (*http.Response, string))) {
	run := func(name, itself string, open func(t *testing.T, server *httptest.Server) (http.Handler, string, http.Header)) {
		t.Run(name, func(t *testing.T) {
			server := httptest.NewServer(app)
			t.Cleanup(server.Close)
			handler, base, login := open(t, server)
			test(t, base, itself, func(method, address string, headers ...string) (*http.Response, string) {
				t.Helper()
				r := httptest.NewRequest(method, address, nil)
				r.Header = login.Clone()
				for i := 0; i < len(headers); i += 2 {
					r.Header.Add(headers[i], headers[i+1])
				}
				w := httptest.NewRecorder()
				handler.ServeHTTP(w, r)
				body, err := io.ReadAll(w.Result().Body)
				if err != nil {
					t.Fatal(err)
				}
				return w.Result(), string(body)
			})
		})
	}
	run("store app", "same-origin", func(t *testing.T, server *httptest.Server) (http.Handler, string, http.Header) {
		_, handler, _, host, cookie := testPreviewGateway(t, server)
		return handler, "https://" + host + "/", http.Header{"Cookie": {cookie.String()}}
	})
	run("virtual computer", "", func(t *testing.T, server *httptest.Server) (http.Handler, string, http.Header) {
		s, _, _ := testDesktopPermissionServer(t)
		s.Cfg.VirtualComputers = virtualComputersTestConfig(server.URL).VirtualComputers
		token, _, err := s.TokenManager.Create("preview", []string{desktopScopeAdmin}, nil)
		if err != nil {
			t.Fatal(err)
		}
		mux := http.NewServeMux()
		registerVirtualComputersRoutes(mux, s)
		return mux, "https://aurago.example.org/api/virtual-computers/machines/vm-1/web/8080/", http.Header{"Authorization": {"Bearer " + token}}
	})
}

// The browser adds the login of AuraGo to a redirect of a page that AuraGo has opened. It
// therefore leaves a Store app or a virtual computer through the page in between.
func TestPreviewLeavesThroughAPage(t *testing.T) {
	eachPreview(t, portLeaveServer, func(t *testing.T, base, itself string, ask func(string, string, ...string) (*http.Response, string)) {
		opened := []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", "cross-site"}
		if itself == "" {
			opened[3] = "same-origin"
		}
		leave := func(method string, status int, to string, headers ...string) (*http.Response, string) {
			t.Helper()
			return ask(method, fmt.Sprintf("%sgo?status=%d&to=%s", base, status, url.QueryEscape(to)), headers...)
		}
		away := []string{"https://login.example.com/authorize?a=1", "https://aurago.example.org/api/config", "http://127.0.0.1:8080/"}
		if itself == "" { // the root of the host is AuraGo here
			away = append(away, "https://aurago.example.org/api/virtual-computers/machines/vm-1/web/80801/")
		}
		for _, to := range away {
			for _, status := range []int{301, 302, 303, 307, 308} {
				resp, body := leave("GET", status, to, opened...)
				if got := portLeaveAddresses(t, body); resp.StatusCode != http.StatusOK || !slices.Equal(got, []string{to, to, to}) {
					t.Errorf("%s, %d = %d %q", to, status, resp.StatusCode, got)
				}
				if h := resp.Header; h.Get("Location")+h.Get("X-App") != "" || h.Get("Content-Security-Policy") != codeStudioPortLeaveCSP || !strings.HasPrefix(h.Get("Set-Cookie"), "state=1;") {
					t.Errorf("%s, %d: %v", to, status, h)
				}
			}
		}
		stays := func(name string, resp *http.Response, want string) {
			t.Helper()
			if resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != want || resp.Header.Get("X-App") != "1" {
				t.Errorf("%s = %d %v", name, resp.StatusCode, resp.Header)
			}
		}
		if itself != "" {
			resp, _ := leave("GET", 302, away[0], "Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", itself)
			stays("a link of the page", resp, away[0])
		}
		for name, request := range map[string][]string{
			"a form": {"POST", "Sec-Fetch-Mode", "navigate"}, "a script": {"GET", "Sec-Fetch-Mode", "cors"}, "a program": {"GET"},
		} {
			resp, _ := leave(request[0], 302, away[0], request[1:]...)
			stays(name, resp, away[0])
		}
		for _, to := range []string{base + "next?a=1", "app://callback?code=1"} {
			resp, _ := leave("GET", 302, to, opened...)
			stays(to, resp, to)
		}
	})
}

// An app that has its sign-in on another host sends the browser there and gets it back.
func TestPreviewSignsInOnAnotherHost(t *testing.T) {
	const provider = "https://login.example.com/authorize?state=7"
	app := func(w http.ResponseWriter, r *http.Request) {
		_, path, _ := strings.Cut(r.URL.Path, "/app/")
		state, _ := r.Cookie("state")
		login, _ := r.Cookie("login")
		switch {
		case path == "back" && state != nil && state.Value == r.FormValue("state"):
			http.SetCookie(w, &http.Cookie{Name: "login", Value: "1", Path: "/"})
			w.Header().Set("Location", "./")
			w.WriteHeader(http.StatusFound)
		case path == "" && login != nil:
			_, _ = io.WriteString(w, "signed in")
		case path == "":
			http.SetCookie(w, &http.Cookie{Name: "state", Value: "7", Path: "/"})
			http.Redirect(w, r, provider, http.StatusFound)
		default:
			http.NotFound(w, r)
		}
	}
	eachPreview(t, app, func(t *testing.T, base, itself string, ask func(string, string, ...string) (*http.Response, string)) {
		var cookies []string
		open := func(address, from string) (*http.Response, string) {
			t.Helper()
			headers := []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", from}
			for _, cookie := range cookies {
				headers = append(headers, "Cookie", cookie)
			}
			resp, body := ask("GET", address, headers...)
			for _, cookie := range resp.Cookies() {
				cookies = append(cookies, cookie.Name+"="+cookie.Value)
			}
			return resp, body
		}
		resp, body := open(base+"app/", "same-site")
		if got := portLeaveAddresses(t, body); resp.StatusCode != http.StatusOK || !slices.Contains(got, provider) {
			t.Fatalf("to the provider = %d %q", resp.StatusCode, got)
		}
		resp, _ = open(base+"app/back?state=7", "cross-site")
		page, _ := url.Parse(base + "app/back")
		next, err := page.Parse(resp.Header.Get("Location"))
		if err != nil || resp.StatusCode != http.StatusFound || next.String() != base+"app/" {
			t.Fatalf("back from the provider = %d %v", resp.StatusCode, resp.Header)
		}
		if resp, body = open(next.String(), "cross-site"); resp.StatusCode != http.StatusOK || body != "signed in" {
			t.Fatalf("signed in = %d %s", resp.StatusCode, body)
		}
	})
}
