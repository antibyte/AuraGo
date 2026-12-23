package server

import (
	"bufio"
	"bytes"
	"errors"
	"io"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/iotest"
	"time"
)

const rewriteTestPrefix = "/code-studio-port/tok"

var rewriteTestURLs = codeStudioPortURLs{prefix: rewriteTestPrefix, port: 5173,
	base: codeStudioPortAddress{scheme: "http", host: "localhost", port: "5173", path: "/dir/page"}}

func TestCodeStudioPortURLs(t *testing.T) {
	const p = rewriteTestPrefix
	hosted := codeStudioPortURLs{origin: "http://cs-1.localhost:8080", port: 5173}
	for _, tc := range []struct{ in, path, host string }{
		{"/", p + "/", "/"},
		{"/a/b?c=/d#e", p + "/a/b?c=/d#e", "/a/b?c=/d#e"},
		{" \n/a", p + "/a", " \n/a"},
		{p + "/a", p + "/a", p + "/a"},
		{p, p, p},
		{p + "x", p + p + "x", p + "x"},
		{"a/b", "a/b", "a/b"},
		{"../a", "../a", "../a"},
		{"", "", ""},
		{"#top", "#top", "#top"},
		{"?q=1", "?q=1", "?q=1"},
		{"//cdn.example/x", "//cdn.example/x", "//cdn.example/x"},
		{`/\evil.example`, `/\evil.example`, `/\evil.example`},
		{"https://example.org/a", "https://example.org/a", "https://example.org/a"},
		{"data:text/plain,/a", "data:text/plain,/a", "data:text/plain,/a"},
		{"javascript:x('/a')", "javascript:x('/a')", "javascript:x('/a')"},
		{"http://localhost:5173/a?b", p + "/a?b", hosted.origin + "/a?b"},
		{"HTTPS://LocalHost:5173", p + "/", hosted.origin + "/"},
		{"http://localhost:5173?x", p + "/?x", hosted.origin + "/?x"},
		{"http://127.0.0.1:5173/", p + "/", hosted.origin + "/"},
		{"http://[::1]:5173/v6", p + "/v6", hosted.origin + "/v6"},
		{"//0.0.0.0:5173/any", p + "/any", hosted.origin + "/any"},
		{"http://localhost:5174/a", "http://localhost:5174/a", "http://localhost:5174/a"},
		{"http://localhost/a", "http://localhost/a", "http://localhost/a"},
		{"http://localhost:5173@evil.example/", "http://localhost:5173@evil.example/", "http://localhost:5173@evil.example/"},
		{"http://localhost.evil.example:5173/", "http://localhost.evil.example:5173/", "http://localhost.evil.example:5173/"},
	} {
		if got := rewriteTestURLs.page(tc.in); got != tc.path {
			t.Errorf("path: page(%q) = %q, want %q", tc.in, got, tc.path)
		}
		if got := hosted.page(tc.in); got != tc.host {
			t.Errorf("host: page(%q) = %q, want %q", tc.in, got, tc.host)
		}
	}
	if got := (codeStudioPortURLs{prefix: p, port: 80}).page("http://localhost/a"); got != p+"/a" {
		t.Errorf("port 80: %q", got)
	}
	for in, want := range map[string]string{
		`a{b:url(/x.png)} c{d:URL( "/y.woff2" ) url('z')}`: `a{b:url(` + p + `/x.png)} c{d:URL( "` + p + `/y.woff2" ) url('z')}`,
		`@import "/a.css"; @import url(/b.css);`:           `@import "` + p + `/a.css"; @import url(` + p + `/b.css);`,
		`a{b:url(data:image/png;base64,/9j/4)}`:            `a{b:url(data:image/png;base64,/9j/4)}`,
		`.w-1\/2{width:50%} /* url */`:                     `.w-1\/2{width:50%} /* url */`,
	} {
		if got := rewriteTestURLs.css(in); got != want {
			t.Errorf("css(%q) = %q, want %q", in, got, want)
		}
	}
	for in, want := range map[string]string{
		"/a.png 1x, /b.png 2x":           p + "/a.png 1x, " + p + "/b.png 2x",
		"/a.png,/b.png 2x":               p + "/a.png,/b.png 2x", // one address with a comma
		"/a.png, /b,c.png 100w ,c.png":   p + "/a.png, " + p + "/b,c.png 100w ,c.png",
		"/_next/image?url=%2Fa&w=1 640w": p + "/_next/image?url=%2Fa&w=1 640w",
		"  ":                             "  ",
		"":                               "",
	} {
		if got := rewriteTestURLs.srcset(in); got != want {
			t.Errorf("srcset(%q) = %q, want %q", in, got, want)
		}
	}
}

func rewriteTestHTML(t *testing.T, in string, document bool, read func(io.Reader) io.Reader) string {
	t.Helper()
	var out bytes.Buffer
	buffered := bufio.NewWriter(&out)
	h := &codeStudioPortHTML{urls: rewriteTestURLs, out: buffered, document: document}
	if err := h.copy(t.Context(), read(strings.NewReader(in))); err != nil {
		t.Fatalf("copy(%q): %v", in, err)
	}
	_ = buffered.Flush()
	return out.String()
}

func TestCodeStudioPortHTML(t *testing.T) {
	const p = rewriteTestPrefix
	const shim = `<script src="` + p + `/__aurago/port.js" data-prefix="` + p + `" data-port="5173"></script>`
	const ownMap = `<script type="importmap">{"imports":{"/":"` + p + `/","` + p + `/":"` + p + `/"}}</script>`
	for name, tc := range map[string]struct{ in, want string }{
		"vite": {
			"<!DOCTYPE html>\n<html lang=en>\n<head>\n<script type=\"module\" src=\"/@vite/client\"></script>\n<link rel='icon' href=/v.svg></head><body><div id=app></div></body></html>\n",
			"<!DOCTYPE html>\n<html lang=en>\n<head>" + shim + "\n" + ownMap + "<script type=\"module\" src=\"" + p + "/@vite/client\"></script>\n<link rel='icon' href=\"" + p + "/v.svg\"></head><body><div id=app></div></body></html>\n",
		},
		"no head":            {"<p>x</p>", shim + "<p>x</p>"},
		"text only":          {"\n hello", shim + "\n hello"},
		"body only":          {"<body class=a><img src=/a.png>", shim + ownMap + `<body class=a><img src="` + p + `/a.png">`},
		"map before </head>": {"<head><title></title></head>", "<head>" + shim + "<title></title>" + ownMap + "</head>"},
		"modulepreload":      {`<head><link rel=modulepreload href="/m.js">`, "<head>" + shim + ownMap + `<link rel=modulepreload href="` + p + `/m.js">`},
		"inline import()":    {`<head><script>import("/a.js")</script>`, "<head>" + shim + ownMap + `<script>import("/a.js")</script>`},
		"plain script":       {`<head><script>if(a<b)x("</b>")</script>`, "<head>" + shim + `<script>if(a<b)x("</b>")</script>`},
		"empty script":       {`<head><script></script><script src=/a.js></script>`, "<head>" + shim + `<script></script><script src="` + p + `/a.js"></script>`},
		"own import map": {
			`<head><script type="importmap">{"imports":{"vue":"/v.js"},"scopes":{"/s/":{"a":"/a.js"}},"integrity":{"/v.js":"sha384-x"}}</script><script type=module>import "vue"</script>`,
			"<head>" + shim + `<script type="importmap">{"imports":{"/":"` + p + `/","` + p + `/":"` + p + `/","vue":"` + p + `/v.js"},"integrity":{"` + p + `/v.js":"sha384-x"},"scopes":{"` + p + `/s/":{"a":"` + p + `/a.js"}}}</script><script type=module>import "vue"</script>`,
		},
		"broken import map": {`<head><script type=importmap>{"imports":</script>`, "<head>" + shim + ownMap + `<script type=importmap>{"imports":</script>`},
		"policy of the page": {
			`<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><meta http-equiv=refresh content="0; url=/n">`,
			"<head>" + shim + `<meta http-equiv=refresh content="0; url=` + p + `/n">`,
		},
		"refresh follows the base": {
			`<head><meta http-equiv=refresh content="5"><meta http-equiv=refresh content="1;URL='../../n?a=1&amp;b'"><base href="/app/x/"><base href="/no/"><meta content="0,url=n" http-equiv=" Refresh ">`,
			"<head>" + shim + `<meta http-equiv=refresh content="5"><meta http-equiv=refresh content="1; url=` + p + `/n?a=1&amp;b"><base href="` + p + `/app/x/"><base href="` + p + `/no/"><meta content="0; url=` + p + `/app/x/n" http-equiv=" Refresh ">`,
		},
		"the token stays": {
			`<head><meta name=referrer content=unsafe-url><a ping="/p" href="https://x.example/" referrerpolicy=unsafe-url>`,
			"<head>" + shim + `<meta name=referrer content="no-referrer"><a  href="https://x.example/" referrerpolicy="no-referrer">`,
		},
		"integrity": {
			`<head><link href="/a.css" integrity="sha256-x" crossorigin="use-credentials"><script src="https://cdn.example/a.js" integrity="sha256-y"></script>`,
			"<head>" + shim + `<link href="` + p + `/a.css"  crossorigin="anonymous"><script src="https://cdn.example/a.js" integrity="sha256-y"></script>`,
		},
		"every attribute": {
			`<p><form action="/f"><button formaction='/g'></button></form><video poster=/v.png></video><object data=/o></object><i data=/o style="background:url(/b.png)"></i>` +
				`<img srcset="/a 1x, /b 2x" SRC="/a&amp;b?c=&quot;" src="/second"/><svg><use xlink:href="/s.svg#i"/></svg><style>a{b:url(/c)}</style>`,
			shim + `<p><form action="` + p + `/f"><button formaction="` + p + `/g"></button></form><video poster="` + p + `/v.png"></video><object data="` + p + `/o"></object><i data=/o style="background:url(` + p + `/b.png)"></i>` +
				`<img srcset="` + p + `/a 1x, ` + p + `/b 2x" SRC="` + p + `/a&amp;b?c=&#34;" src="/second"/><svg><use xlink:href="` + p + `/s.svg#i"/></svg><style>a{b:url(` + p + `/c)}</style>`,
		},
		"text is not markup": {
			"<head></head><!-- <a href=/x> --><textarea><a href=/x></textarea><pre>/x &amp; \x00\xff</pre>",
			"<head>" + shim + ownMap + "</head><!-- <a href=/x> --><textarea><a href=/x></textarea><pre>/x &amp; \x00\xff</pre>",
		},
		"case of names stays": {`<HTML><HEAD><LINK HREF="a"></HEAD><BODY onLoad=x()>`, `<HTML><HEAD>` + shim + `<LINK HREF="a">` + ownMap + `</HEAD><BODY onLoad=x()>`},
	} {
		t.Run(name, func(t *testing.T) {
			whole := rewriteTestHTML(t, tc.in, true, func(r io.Reader) io.Reader { return r })
			if whole != tc.want {
				t.Errorf("got\n%s\nwant\n%s", whole, tc.want)
			}
			if bytewise := rewriteTestHTML(t, tc.in, true, iotest.OneByteReader); bytewise != whole {
				t.Errorf("in single bytes:\n%s", bytewise)
			}
		})
	}
	if got := rewriteTestHTML(t, `<li><a href="/x">x</a><script type=module>1</script>`, false, iotest.OneByteReader); got != `<li><a href="`+p+`/x">x</a><script type=module>1</script>` {
		t.Errorf("HTML for a script of the page = %s", got)
	}
}

// The text comes from a program nobody has checked: no input may end AuraGo or lose bytes.
func TestCodeStudioPortHTMLWithHostileInput(t *testing.T) {
	for _, text := range []string{`{"imports":null}`, `{"imports":null,"scopes":null,"integrity":null}`, `{"scopes":{"/":null}}`, `{"imports":{"a":null,"b":7}}`, `null`, `[]`, `1`, `{"imports":[]}`} {
		got := rewriteTestHTML(t, "<head><script type=importmap>"+text+"</script>", true, iotest.OneByteReader)
		if strings.Count(got, `"imports"`) == 0 || !strings.Contains(got, rewriteTestPrefix+"/") {
			t.Errorf("import map %s: %s", text, got)
		}
	}
	if merged, ok := rewriteTestURLs.importMap(`{"imports":{"a":"/</script><script>x()</script>"}}`); !ok || strings.Contains(merged, "</script") {
		t.Errorf("an address ends the script: %s", merged)
	}

	// Without a prefix no address changes, so every byte must come back.
	parts := []string{"<", ">", "</", "/>", "a", " href", "=", `"`, "'", "/", "&amp;", "<script", "</script>", "<style>", "</style", "<!--", "-->", "<head", "<body>",
		"<svg", " src=/x", " srcset='a 1x,", ",", "\x00", "\xff", "\xef\xbb\xbf", "\r\n", "é", "İ", "K", " integrity=x", "<title>", "<![CDATA[", "<?", "<textarea>", " type=importmap", "{\"imports\":null}"}
	random := rand.New(rand.NewPCG(1, 2))
	for range 20_000 {
		var in strings.Builder
		for range 1 + random.IntN(12) {
			in.WriteString(parts[random.IntN(len(parts))])
		}
		var out bytes.Buffer
		buffered := bufio.NewWriter(&out)
		if err := (&codeStudioPortHTML{out: buffered}).copy(t.Context(), strings.NewReader(in.String())); err != nil {
			t.Fatalf("%q: %v", in.String(), err)
		}
		_ = buffered.Flush()
		if out.String() != in.String() {
			t.Fatalf("changed\n%q\nto\n%q", in.String(), out.String())
		}
		rewriteTestHTML(t, in.String(), true, func(r io.Reader) io.Reader { return r }) // must not panic
	}

	large := "<head></head><script>" + strings.Repeat("0123456789abcdef", (codeStudioPortRewriteLimit+9<<20)/16) + "</script><a href=/x>end</a>"
	got := rewriteTestHTML(t, large, false, func(r io.Reader) io.Reader { return r })
	if len(got) != len(large) || got != large {
		t.Errorf("a script beyond the limit: %d bytes came back of %d", len(got), len(large))
	}
}

func rewriteTestResponse(header http.Header, status int, body io.ReadCloser) *http.Response {
	return &http.Response{StatusCode: status, Header: header, Body: body, ContentLength: 5}
}

func TestCodeStudioPortRewriteBody(t *testing.T) {
	const html, css = `<a href="/x">`, `a{b:url(/x)}`
	const htmlOut, cssOut = `<a href="` + rewriteTestPrefix + `/x">`, `a{b:url(` + rewriteTestPrefix + `/x)}`
	for name, tc := range map[string]struct {
		method, media, encoding string
		status                  int
		in, want                string
		untouched               bool
	}{
		"html":             {"GET", "text/html; charset=utf-8", "", 200, html, htmlOut, false},
		"html of an error": {"GET", "TEXT/HTML", "identity", 500, html, htmlOut, false},
		"css":              {"GET", "text/css", "", 200, css, cssOut, false},
		"javascript":       {"GET", "text/javascript", "", 200, html, html, true},
		"no type":          {"GET", "", "", 200, html, html, true},
		"encoded":          {"GET", "text/html", "gzip", 200, html, html, true},
		"utf-16":           {"GET", "text/html; charset=UTF-16LE", "", 200, html, html, true},
		"utf-16 by mark":   {"GET", "text/html", "", 200, "\xff\xfe<\x00a\x00 \x00h\x00", "\xff\xfe<\x00a\x00 \x00h\x00", false},
		"a part":           {"GET", "text/html", "", 206, html, html, true},
		"head":             {"HEAD", "text/html", "", 200, "", "", false},
		"not modified":     {"GET", "text/html", "", 304, "", "", false},
	} {
		t.Run(name, func(t *testing.T) {
			header := http.Header{"Content-Length": {"5"}, "Etag": {`"x"`}, "Accept-Ranges": {"bytes"}}
			if tc.media != "" {
				header.Set("Content-Type", tc.media)
			}
			if tc.encoding != "" {
				header.Set("Content-Encoding", tc.encoding)
			}
			resp := rewriteTestResponse(header, tc.status, io.NopCloser(strings.NewReader(tc.in)))
			rewriteTestURLs.rewriteBody(t.Context(), httptest.NewRequest(tc.method, "/", nil), resp)
			got, err := io.ReadAll(resp.Body)
			if err != nil || string(got) != tc.want {
				t.Errorf("body = %q %v, want %q", got, err, tc.want)
			}
			if kept := header.Get("Etag") != "" && header.Get("Content-Length") != "" && resp.ContentLength == 5; kept != tc.untouched {
				t.Errorf("headers = %v, length %d", header, resp.ContentLength)
			}
		})
	}

	t.Run("large css passes", func(t *testing.T) {
		large := strings.Repeat("a{b:url(/x)}\n", codeStudioPortRewriteLimit/13+10)
		var out bytes.Buffer
		if err := rewriteTestURLs.copyCSS(t.Context(), &out, strings.NewReader(large)); err != nil || out.String() != large {
			t.Errorf("%d bytes of %d, %v", out.Len(), len(large), err)
		}
	})
	t.Run("a cut answer is no whole page", func(t *testing.T) {
		broken := errors.New("cut")
		for _, media := range []string{"text/html", "text/css"} {
			resp := rewriteTestResponse(http.Header{"Content-Type": {media}}, 200, io.NopCloser(io.MultiReader(strings.NewReader("a"), iotest.ErrReader(broken))))
			rewriteTestURLs.rewriteBody(t.Context(), httptest.NewRequest("GET", "/", nil), resp)
			if got, err := io.ReadAll(resp.Body); !errors.Is(err, broken) || string(got) != "a" {
				t.Errorf("%s: %q %v", media, got, err)
			}
		}
	})
	t.Run("a page in parts is shown in parts", func(t *testing.T) {
		read, write := io.Pipe()
		resp := rewriteTestResponse(http.Header{"Content-Type": {"text/html"}}, 200, read)
		rewriteTestURLs.rewriteBody(t.Context(), httptest.NewRequest("GET", "/", nil), resp)
		arrived := make(chan string)
		go func() {
			chunk := make([]byte, 100)
			n, _ := resp.Body.Read(chunk)
			arrived <- string(chunk[:n])
		}()
		_, _ = io.WriteString(write, "<p>first</p>")
		select {
		case got := <-arrived:
			if got != "<p>first</p>" {
				t.Errorf("first part = %q", got)
			}
		case <-time.After(5 * time.Second):
			t.Fatal("the first part waits for the rest")
		}
		// The browser leaves: the source ends too, and with it the goroutine.
		_ = resp.Body.Close()
		if _, err := io.WriteString(write, "x"); err == nil {
			t.Error("the server is still read")
		}
	})
	t.Run("a panic ends the answer only", func(t *testing.T) {
		resp := rewriteTestResponse(http.Header{"Content-Type": {"text/html"}}, 200, panickingBody{})
		rewriteTestURLs.rewriteBody(t.Context(), httptest.NewRequest("GET", "/", nil), resp)
		if _, err := io.ReadAll(resp.Body); !errors.Is(err, errCodeStudioPortRewrite) {
			t.Errorf("error = %v", err)
		}
	})
}

type panickingBody struct{}

func (panickingBody) Read([]byte) (int, error) { panic("hostile") }
func (panickingBody) Close() error             { return nil }

func TestCodeStudioPortNavigation(t *testing.T) {
	for _, tc := range []struct {
		dest, upgrade string
		want          bool
	}{
		{"document", "", true}, {"iframe", "", true}, {"empty", "1", false}, {"script", "", false},
		{"", "1", true}, {"", "", false}, // plain HTTP on another machine: browsers send no Sec-Fetch-Dest
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Sec-Fetch-Dest", tc.dest)
		r.Header.Set("Upgrade-Insecure-Requests", tc.upgrade)
		if got := codeStudioPortNavigation(r); got != tc.want {
			t.Errorf("%+v = %t", tc, got)
		}
	}
}
