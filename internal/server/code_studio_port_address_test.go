package server

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"aurago/internal/config"
)

// portRedirectTests are addresses that a server names on its page /app/page?q=1. AuraGo is
// https://aurago.example.org, and the page has the scheme of AuraGo. inside is where the
// address leads on the server, "blocked" stands for one that leads to AuraGo or to another
// port of its host, "" for one that no browser follows. All others leave as they are given.
var portRedirectTests = []struct{ in, inside, outside string }{
	{in: "/api/x", inside: "/api/x"},
	{in: "next?a=/b#c", inside: "/app/next?a=/b#c"},
	{in: "?a=2", inside: "/app/page?a=2"},
	{in: "#top", inside: "/app/page?q=1#top"},
	{in: ".", inside: "/app/"},
	{in: "/a/..", inside: "/"},
	{in: "/a//b/./c", inside: "/a//b/c"},
	{in: "http://localhost:5173/a?b", inside: "/a?b"},
	{in: "//127.0.0.1:5173", inside: "/"},
	{in: "http://[::1]:5173/v6", inside: "/v6"},
	{in: "/a b\"<>c", inside: "/a%20b%22%3C%3Ec"},

	// the four of the review, and what browsers take for the same
	{in: "../../api/x", inside: "/api/x"},
	{in: "/../../../api/x", inside: "/api/x"},
	{in: "/%2e%2e/%2E./.%2e/%2e/api/x", inside: "/api/x"},
	{in: `..\..\api\x`, inside: "/api/x"},
	{in: `/a/..\..\../api/x`, inside: "/api/x"},
	{in: "/.\t./.\n.\r/api/x", inside: "/api/x"},
	{in: " \x01/../api/x\x1f ", inside: "/api/x"},
	{in: "/..%2f..%2fapi/x", inside: "/..%2f..%2fapi/x"}, // one segment for a browser
	{in: "https:../../api/x", inside: "/api/x"},
	{in: "https:/api/x", inside: "/api/x"},
	{in: "https:aurago.example.org/api/x", inside: "/app/aurago.example.org/api/x"},

	{in: "https://aurago.example.org/api/x", outside: "aurago"},
	{in: "HTTPS://AuraGo.Example.ORG:0443/api/x", outside: "aurago"},
	{in: "https://user:pass@aurago.example.org/api/x", outside: "aurago"},
	{in: "https://localhost:5173@aurago.example.org/api/x", outside: "aurago"},
	{in: "https://%61urago.example.org/api/x", outside: "aurago"},
	{in: "https://aurago\u3002example\u3002org/api/x", outside: "aurago"},
	{in: "https://\uff41urago.example.org/api/x", outside: "aurago"},
	{in: "https://aurago.exam\u00adple.org/api/x", outside: "aurago"},
	{in: "//aurago.example.org/api/x", outside: "aurago"},
	{in: `/\aurago.example.org/api/x`, outside: "aurago"},
	{in: `\\aurago.example.org\api\x`, outside: "aurago"},
	{in: "/\t/aurago.example.org/api/x", outside: "aurago"},
	{in: "ht\ntps:/\t/aurago.example.org/api/x", outside: "aurago"},
	{in: `https:\\aurago.example.org/api/x`, outside: "aurago"},
	{in: "https://///aurago.example.org/api/x", outside: "aurago"},
	{in: "https://aurago.example.org/a/../api/x", outside: "aurago"},

	{in: "http:aurago.example.org/api/x", outside: "blocked"}, // another scheme, so a host follows
	{in: "http:/aurago.example.org/api/x", outside: "blocked"},
	{in: "http://aurago.example.org/api/x", outside: "blocked"},
	{in: "https://aurago.example.org:8443/api/x", outside: "blocked"},
	{in: "https://aurago.example.org./api/x", outside: "aurago"},

	{in: "https://example.com/a?b#c", outside: "https://example.com/a?b#c"},
	{in: "//cdn.example/x", outside: "https://cdn.example/x"},
	{in: "https://example.com/../../a", outside: "https://example.com/a"},
	{in: "https://example.org/", outside: "https://example.org/"}, // the site of AuraGo, but another host
	{in: "https://user:p@ss@example.com:8443/", outside: "https://user:p%40ss@example.com:8443/"},
	{in: "http://localhost:5174/a", outside: "http://localhost:5174/a"},
	{in: "mailto:a@example.com?subject=x", outside: "mailto:a@example.com?subject=x"},
	{in: "my-app://callback/a", outside: "my-app://callback/a"},

	{in: "https://"}, {in: "https://?x"}, {in: "https://a b/"}, {in: "https://a%zz/"}, {in: "https://a%2fb/"}, {in: "https://[::1/"}, {in: "https://[1]/"},
	{in: "https://a:b/"}, {in: "https://a:99999/"}, {in: "https://1.2.3.4.5/"}, {in: "https://1.2.3.256/"}, {in: "https://0x1ffffffff/"}, {in: "https://1.2.x.4/"},
}

func TestCodeStudioPortRedirectAddresses(t *testing.T) {
	const prefix, origin = "/code-studio-port/tok", "https://app-1.guest.example.net"
	aurago, _ := codeStudioPortAddress{}.resolve("https://aurago.example.org")
	base := codeStudioPortAddress{scheme: "https", host: "localhost", port: "5173", path: "/app/page", query: "?q=1"}
	path := codeStudioPortURLs{prefix: prefix, port: 5173, base: base, home: aurago, names: []string{aurago.host}}
	gateway := codeStudioPortURLs{origin: origin, port: 5173, base: base, home: aurago, names: []string{aurago.host}}
	check := func(mode string, urls codeStudioPortURLs, in, want string) {
		t.Helper()
		got, err := urls.follow(in)
		switch err {
		case errCodeStudioPortRedirect:
			got = "blocked"
		case errCodeStudioPortAddress:
			got = "invalid"
		}
		if got != want {
			t.Errorf("%s: %q leads to %q, want %q", mode, in, got, want)
		}
	}
	for _, tc := range portRedirectTests {
		inPath, hosted := prefix+tc.inside, origin+tc.inside
		switch {
		case tc.outside == "aurago":
			inPath, hosted = prefix+"/api/x", "blocked"
		case tc.outside != "":
			inPath, hosted = tc.outside, tc.outside
		case tc.inside == "":
			inPath, hosted = "invalid", "invalid"
		}
		check("path", path, tc.in, inPath)
		check("gateway", gateway, tc.in, hosted)
	}
	check("path", path, prefix+"/a?b", prefix+"/a?b") // a server that knows its prefix
	check("path", path, prefix, prefix)
	check("path", path, prefix+"/../../api/x", prefix+"/api/x")
	check("path", path, prefix+"2/api/x", prefix+prefix+"2/api/x")
	check("gateway", gateway, "/.//evil.example/", origin+"//evil.example/")

	// On this machine, every name of it can be AuraGo.
	local := codeStudioPortURLs{origin: "http://cs-1.localhost:8088", port: 5173, local: true, base: base}
	local.base.scheme = "http"
	for in, want := range map[string]string{
		"http://localhost:5173/a": local.origin + "/a", "http://127.0.0.1:5173/a": local.origin + "/a", "http:../a": local.origin + "/a", local.origin + "/a": local.origin + "/a",
		"http://localhost:8088/api/x": "blocked", "http://localhost:3000/": "blocked", "https://localhost/": "blocked", "http://LOCALHOST./": "blocked", "//localhost:8088/": "blocked",
		"http://127.0.0.1:8088/": "blocked", "http://127.9.8.7/": "blocked", "http://127.1/": "blocked", "http://2130706433/": "blocked", "http://0x7f.0.0.1/": "blocked",
		"http://0177.0.0.01./": "blocked", "http://0:8088/": "blocked", "http://[::1]:8088/": "blocked", "http://[::]:8088/": "blocked", "http://[::ffff:127.0.0.1]:8088/": "blocked", "http://[0:0:0:0:0:ffff:7f00:1]/": "blocked",
		"http://128.0.0.1/": "http://128.0.0.1/", "http://localhost.example/": "http://localhost.example/", "http://1.localhost.example/": "http://1.localhost.example/",
	} {
		check("localhost", local, in, want)
	}
	// Path mode on this machine, for a browser that has no hosts below localhost.
	machine, _ := codeStudioPortAddress{}.resolve("http://127.0.0.1:8088")
	safari := codeStudioPortURLs{prefix: prefix, port: 5173, local: true, base: local.base, home: machine, names: []string{machine.host}}
	check("path on this machine", safari, "http://localhost:8088/api/x", prefix+"/api/x")
	check("path on this machine", safari, "http://[::1]:3000/", "blocked")
}

// AuraGo has the name that the browser uses, whatever a proxy makes of it.
func TestCodeStudioPortKnowsAuraGo(t *testing.T) {
	s := &Server{Cfg: &config.Config{}}
	for _, tc := range []struct{ host, origin, home, names string }{
		{"127.0.0.1:8088", "https://Aura.Test", "https://aura.test/", "aura.test 127.0.0.1"},
		{"aura.test.:8443", "https://aura.test.:8443", "https://aura.test.:8443/", "aura.test"},
		{"localhost:8088", "http://localhost:8088", "http://localhost:8088/", "localhost"},
		{"localhost:8088", "", "http://localhost:8088/", "localhost"},
		{"localhost:8088", "null", "http://localhost:8088/", "localhost"},
	} {
		r := httptest.NewRequest(http.MethodPost, "/", nil)
		r.Host = tc.host
		if tc.origin != "" {
			r.Header.Set("Origin", tc.origin)
		}
		user := s.codeStudioPortUserOf(r, codeStudioLocalWorkspaceID)
		if got := user.home.String(); got != tc.home || strings.Join(user.names, " ") != tc.names {
			t.Errorf("%s from %q is %q with the names %q", tc.host, tc.origin, got, user.names)
		}
		again := user.after(&codeStudioPortUser{names: []string{"other.test", user.names[0]}, password: true})
		if len(again.names) != len(user.names)+1 || !again.password {
			t.Errorf("opened again: %+v", again)
		}
	}
}

func TestCodeStudioPortRefresh(t *testing.T) {
	const p = rewriteTestPrefix
	for in, want := range map[string]string{
		"5": "5", " 5 ; ": "5", "5; url=/next": "5; url=" + p + "/next", "0;URL='/next?a=1'": "0; url=" + p + "/next?a=1",
		"0, /next": "0; url=" + p + "/next", "0 /next": "0; url=" + p + "/next", "0; http://localhost:5173": "0; url=" + p + "/",
		"1; url=next": "1; url=" + p + "/dir/next", "1.5;url=../../../api": "1.5; url=" + p + "/api", "0; url = \" /a\" x": "0; url=" + p + "/a",
		"0; url=": "0; url=" + p + "/dir/page", "0;urls": "0; url=" + p + "/dir/urls", "0; url='/a\"b": "0; url=" + p + "/a%22b", "0; url=https://example.com/a": "0; url=https://example.com/a",
		"": "invalid", "x": "invalid", "; url=/a": "invalid", "5x; url=/a": "invalid", "0; url=http://": "invalid",
	} {
		got, err := rewriteTestURLs.refresh(in)
		if err != nil {
			got = "invalid"
		}
		if got != want {
			t.Errorf("refresh(%q) = %q, want %q", in, got, want)
		}
	}
}

// The same through the whole proxy: what arrives in the browser never names AuraGo.
func TestCodeStudioPortRedirectsStayAway(t *testing.T) {
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		status := http.StatusFound
		for name, values := range r.URL.Query() {
			if name == "status" {
				_, _ = fmt.Sscan(values[0], &status)
				continue
			}
			w.Header()[name] = values
		}
		w.WriteHeader(status)
		_, _ = io.WriteString(w, "answer")
	})
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)
		aurago, prefix := env.origin, codeStudioPortPrefix+o.token()
		if mode == codeStudioPortGateway {
			aurago = portTestGateway
		}
		_, authority, _ := strings.Cut(aurago, "://")
		scheme := strings.TrimSuffix(aurago, "://"+authority)
		answer := func(query ...string) (*http.Response, string) {
			t.Helper()
			var all []string
			for i := 0; i < len(query); i += 2 {
				all = append(all, query[i]+"="+strings.NewReplacer("%", "%25", "&", "%26", "#", "%23", "+", "%2B", ";", "%3B", " ", "%20", "\t", "%09", `\`, "%5C").Replace(query[i+1]))
			}
			return env.get(t, o, "/app/page?"+strings.Join(all, "&"))
		}
		inside := func(path string) string {
			if mode == codeStudioPortPath {
				return prefix + path
			}
			return o.base + path
		}
		for _, location := range []string{
			"../../api/x", "/../../../api/x", "/%2e%2e/%2E%2e/api/x", `..\..\api\x`, "/.\t./api/x", scheme + ":../../api/x",
			aurago + "/api/x", "//" + authority + "/api/x", `/\` + authority + "/api/x", `\\` + authority + "/api/x", "/\t/" + authority + "/api/x", strings.ToUpper(aurago) + "/api/x", scheme + ":///" + authority + "/api/x",
		} {
			named := strings.Contains(strings.ToLower(location), authority)
			for name, value := range map[string]string{"Location": location, "Refresh": "0; url=" + location} {
				status, want := "302", inside("/api/x")
				if name == "Refresh" {
					status, want = "200", "0; url="+want
				}
				resp, body := answer(name, value, "status", status)
				if named && mode != codeStudioPortPath {
					if resp.StatusCode != http.StatusForbidden || !strings.Contains(body, `code:"port_redirect_blocked"`) || resp.Header.Get(name) != "" {
						t.Errorf("%s %q = %d %v %s", name, value, resp.StatusCode, resp.Header, body)
					}
				} else if got := resp.Header.Get(name); got != want || fmt.Sprint(resp.StatusCode) != status {
					t.Errorf("%s %q = %d %q, want %q", name, value, resp.StatusCode, got, want)
				}
			}
		}
		// A cookie belongs to all ports of a host.
		host := authority
		if at := strings.LastIndexByte(host, ':'); at >= 0 {
			host = host[:at]
		}
		if resp, body := answer("Location", "http://"+host+":1/"); resp.StatusCode != http.StatusForbidden || !strings.Contains(body, `code:"port_redirect_blocked"`) {
			t.Errorf("another port of AuraGo's host = %d %v", resp.StatusCode, resp.Header)
		}
		if resp, body := answer("Location", "http://"); resp.StatusCode != http.StatusBadGateway || !strings.Contains(body, `code:"port_redirect_invalid"`) {
			t.Errorf("no address = %d %s", resp.StatusCode, body)
		}
		if resp, _ := answer("Location", "https://example.com/a?b"); resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != "https://example.com/a?b" {
			t.Errorf("a foreign host = %d %v", resp.StatusCode, resp.Header)
		}
		if resp, body := answer("Location", "http://"+host+":1/", "status", "201"); resp.StatusCode != http.StatusCreated || body != "answer" || resp.Header.Get("Location") != "" {
			t.Errorf("an answer that no browser follows = %d %s %v", resp.StatusCode, body, resp.Header)
		}
		if resp, _ := answer("Location", "/a", "Location", "/b"); len(resp.Header.Values("Location")) > 2 || resp.Header.Get("Location") != inside("/a") {
			t.Errorf("two addresses = %q", resp.Header.Values("Location"))
		}
		if mode == codeStudioPortPath {
			resp, _ := answer("Link", `<../../a.css>; rel=preload, <`+aurago+`/b.css>; rel=preload, <https://cdn.example/c>`, "status", "200")
			if got, want := resp.Header.Get("Link"), "<"+prefix+"/a.css>; rel=preload, <"+prefix+"/b.css>; rel=preload, <https://cdn.example/c>"; got != want {
				t.Errorf("link = %q, want %q", got, want)
			}
		}
	})
}
