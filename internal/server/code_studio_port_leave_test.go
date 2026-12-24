package server

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"

	"golang.org/x/net/html"
)

const portTestPageAccept = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"

// portLeaveServer answers with the status and the Location that the address names.
func portLeaveServer(w http.ResponseWriter, r *http.Request) {
	status, _ := strconv.Atoi(r.FormValue("status"))
	w.Header().Set("Location", r.FormValue("to"))
	w.Header().Set("Set-Cookie", "state=1; Path=/")
	w.Header().Set("Link", "</a.css>; rel=preload")
	w.Header().Set("Cross-Origin-Opener-Policy", "same-origin")
	w.Header().Set("X-App", "1")
	w.WriteHeader(status)
	_, _ = fmt.Fprint(w, "text of the server")
}

// A browser that did not start from the page of the port reaches another host through a
// page of AuraGo. Whoever else asks gets the redirect.
func TestCodeStudioPortLeavesThroughAPage(t *testing.T) {
	server := portTestServer(t, portLeaveServer)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)
		const to = "https://login.example.com/authorize?a=1&b=2#c"
		opened, itself := "cross-site", "same-origin"
		if mode == codeStudioPortPath {
			opened, itself = itself, opened
		}
		ask := func(method string, status int, to string, headers ...string) (*http.Response, string) {
			t.Helper()
			return env.read(t, method, fmt.Sprintf("%s/go?status=%d&to=%s", o.base, status, url.QueryEscape(to)), append(o.headers, headers...)...)
		}
		type request struct {
			name    string
			method  string
			page    bool
			headers []string
		}
		for _, tc := range []request{
			{"opened by AuraGo", "GET", true, []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", opened, "Sec-Fetch-Dest", "iframe"}},
			{"typed", "GET", true, []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", "none", "Sec-Fetch-Dest", "document"}},
			{"through a service worker", "GET", true, []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", opened, "Sec-Fetch-Dest", "empty"}},
			{"by plain HTTP", "GET", true, []string{"Upgrade-Insecure-Requests", "1"}},
			{"an old Safari", "GET", true, []string{"Accept", portTestPageAccept}},
			{"a link of the page", "GET", false, []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", itself, "Sec-Fetch-Dest", "document", "Accept", portTestPageAccept, "Upgrade-Insecure-Requests", "1"}},
			{"a form", "POST", false, []string{"Upgrade-Insecure-Requests", "1", "Accept", portTestPageAccept}},
			{"fetch", "GET", false, []string{"Sec-Fetch-Mode", "cors", "Sec-Fetch-Site", itself, "Sec-Fetch-Dest", "empty", "Accept", portTestPageAccept}},
			{"a picture", "GET", false, []string{"Sec-Fetch-Mode", "no-cors", "Sec-Fetch-Site", opened, "Sec-Fetch-Dest", "image"}},
			{"fetch of HTML by plain HTTP", "GET", false, []string{"Accept", "text/html, application/xhtml+xml"}},
			{"curl", "GET", false, []string{"Accept", "*/*"}},
			{"a program", "GET", false, nil},
			{"HEAD", "HEAD", false, []string{"Accept", portTestPageAccept}},
		} {
			for _, status := range []int{301, 302, 303, 307, 308} {
				resp, body := ask(tc.method, status, to, tc.headers...)
				if !tc.page {
					if resp.StatusCode != status || resp.Header.Get("Location") != to || resp.Header.Get("X-App") != "1" || (tc.method != "HEAD" && body != "text of the server") {
						t.Errorf("%s, %d = %d %v %s", tc.name, status, resp.StatusCode, resp.Header, body)
					}
					continue
				}
				if got := portLeaveAddresses(t, body); resp.StatusCode != http.StatusOK || !slices.Equal(got, []string{to, to, to}) {
					t.Errorf("%s, %d = %d %q", tc.name, status, resp.StatusCode, got)
				}
				for _, name := range []string{"Location", "Refresh", "Link", "Cross-Origin-Opener-Policy", "X-App"} {
					if got := resp.Header.Values(name); len(got) > 0 {
						t.Errorf("%s, %d: %s = %q", tc.name, status, name, got)
					}
				}
				policy := codeStudioPortLeaveCSP
				if mode == codeStudioPortPath {
					policy = codeStudioPreviewCSP
				}
				if cookie := strings.HasPrefix(resp.Header.Get("Set-Cookie"), "state=1;"); cookie != (mode != codeStudioPortPath) ||
					resp.Header.Get("Content-Security-Policy") != policy || strings.Contains(policy, "allow-same-origin") ||
					resp.Header.Get("Content-Type") != "text/html; charset=utf-8" || resp.Header.Get("Cache-Control") != "no-store" || resp.Header.Get("Referrer-Policy") != "no-referrer" {
					t.Errorf("%s, %d: %v", tc.name, status, resp.Header)
				}
			}
		}

		browser := []string{"Sec-Fetch-Mode", "navigate", "Sec-Fetch-Site", opened}
		// The address stands in two attributes and in the text, and means there what it means
		// in a Location.
		for in, want := range map[string]string{
			`https://example.com/"><script>alert(1)</script>`:          "https://example.com/%22%3E%3Cscript%3Ealert(1)%3C/script%3E",
			`https://example.com/?a='x'&lt;b&amp;c=1;url=http://evil/`: "https://example.com/?a='x'&lt;b&amp;c=1;url=http://evil/",
			`https://u"s:p'w@example.com/`:                             "https://u%22s:p'w@example.com/",
			"https://example.com/</title></a>#</main>":                 "https://example.com/%3C/title%3E%3C/a%3E#%3C/main%3E",
			"https://b\u00fccher.example/\u00fc?\u00fc\xff#\u00fc":     "https://xn--bcher-kva.example/%C3%BC?%C3%BC%FF#%C3%BC",
			"https://example.com/\t a b":                               "https://example.com/%20a%20b",
			"//example.com:8443/x":                                     map[bool]string{true: "https", false: "http"}[mode == codeStudioPortGateway] + "://example.com:8443/x",
			"http://example.com":                                       "http://example.com/",
		} {
			if resp, body := ask("GET", 302, in, browser...); resp.StatusCode != http.StatusOK || !slices.Equal(portLeaveAddresses(t, body), []string{want, want, want}) {
				t.Errorf("%q = %d %q, want %q", in, resp.StatusCode, portLeaveAddresses(t, body), want)
			}
		}
		// What is no address of another host stays a redirect, and so does what is none.
		for _, in := range []string{"mailto:a@example.com", "app://callback?code=1", "javascript:alert(1)", "data:text/html,x"} {
			if resp, _ := ask("GET", 302, in, browser...); resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != in {
				t.Errorf("%q = %d %v", in, resp.StatusCode, resp.Header)
			}
		}
		if resp, _ := ask("GET", 302, o.base+"/next", browser...); resp.StatusCode != http.StatusFound || !strings.HasSuffix(resp.Header.Get("Location"), strings.TrimPrefix(o.base, env.origin)+"/next") {
			t.Errorf("the page itself = %d %v", resp.StatusCode, resp.Header)
		}
		if resp, body := ask("GET", 201, to, browser...); resp.StatusCode != http.StatusCreated || body != "text of the server" || resp.Header.Get("Location") != to {
			t.Errorf("no redirect = %d %v", resp.StatusCode, resp.Header)
		}
	})
}

// portLeaveAddresses returns where a page leads, in the order in which it says so: by
// itself, by its link and by the text of the link.
func portLeaveAddresses(t *testing.T, page string) (found []string) {
	t.Helper()
	document, err := html.Parse(strings.NewReader(page))
	if err != nil {
		t.Fatal(err)
	}
	for n := range document.Descendants() {
		if n.Type != html.ElementNode {
			continue
		}
		for _, a := range n.Attr {
			switch {
			case n.Data == "meta" && a.Key == "content" && strings.HasPrefix(a.Val, "0; url="):
				found = append(found, strings.TrimPrefix(a.Val, "0; url="))
			case n.Data == "a" && a.Key == "href":
				found = append(found, a.Val, n.FirstChild.Data)
			case a.Key == "src" || strings.HasPrefix(a.Key, "on"):
				t.Errorf("<%s %s=%q>", n.Data, a.Key, a.Val)
			}
		}
		if n.Data == "script" {
			t.Error("the page has a script")
		}
	}
	return found
}
