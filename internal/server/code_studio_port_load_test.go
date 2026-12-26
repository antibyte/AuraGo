package server

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// What an answer may cost AuraGo.

// The run with the race detector sets its own values.
var (
	loadTestSize  = 1 << 20
	loadTestLimit = 5 * time.Second // a busy machine can take a second
)

func loadTestText(unit string) string { return strings.Repeat(unit, loadTestSize/len(unit)+1) }

func loadTestNumbered(format string, count int) string {
	var text strings.Builder
	for i := 0; i < count || (count == 0 && text.Len() < loadTestSize); i++ {
		_, _ = fmt.Fprintf(&text, format, i)
	}
	return text.String()
}

// loadTestPages are pages of loadTestSize that are as expensive as possible.
func loadTestPages() map[string]string {
	many := "<a" + loadTestNumbered(" a%d=/1", 900) + ">"
	inputs := map[string]string{
		"different attributes":       "<a" + loadTestNumbered(" a%d", 0) + ">",
		"different with values":      "<a" + loadTestNumbered(` data-%d="/x"`, 0) + ">",
		"one attribute":              "<a" + loadTestText(" href=/a") + ">",
		"attributes up to the limit": loadTestText(many),
		"a tag that does not end":    "<a" + loadTestNumbered(" a%d", 0),
		"a value that does not end":  `<a href="` + loadTestText("/a "),
		"slashes":                    "<a " + loadTestText("/") + ">",
		"equal signs":                "<a " + loadTestText("= ") + ">",
		"entities":                   `<a href="/` + loadTestText("&") + `">`,
		"entity without an end":      `<a href="/&` + loadTestText("a") + `">`,
		"small tags":                 loadTestText("<a href=/b>"),
		"open signs":                 loadTestText("<"),
		"end tags":                   loadTestText("</a"),
		"comments":                   loadTestText("<!--"),
		"declarations":               loadTestText("<!"),
		"scripts":                    loadTestText("<script>"),
		"script with comments":       "<script>" + loadTestText("<!--<script>"),
		"styles":                     loadTestText("<style>"),
		"text areas":                 loadTestText("<textarea></textarea"),
		"sections":                   "<svg>" + loadTestText("<![CDATA["),
		"import map":                 `<head><script type=importmap>{"imports":{` + loadTestNumbered(`"a%d":"/b",`, 0) + `"b":"/"}}</script>`,
		"deep import map":            `<head><script type=importmap>` + loadTestText("[") + `</script>`,
		"bases":                      loadTestText("<base href=../a>"),
		"refreshes":                  loadTestText(`<meta http-equiv=refresh content="0;url=../a">`),
	}
	for name, text := range map[string]string{
		"addresses": loadTestText("url(/a)"), "address with spaces": "url(" + loadTestText(" "), "starts": loadTestText("url("), "quotes": loadTestText(`url("`),
		"imports": loadTestText("@import "), "import with spaces": "@import" + loadTestText(" "), "words": loadTestText("u"), "own addresses": loadTestText("url(http://localhost:5173)"),
	} {
		inputs["css: "+name] = "<style>" + text + "</style>"
		inputs["style: "+name] = "<a style='" + text + "'>"
	}
	for name, text := range map[string]string{
		"commas": loadTestText(","), "no spaces": loadTestText("/a,"), "images": loadTestText("/a 1x, "), "spaces": loadTestText(" "), "commas after one": "/a" + loadTestText(","),
		"descriptor": "/a " + loadTestText("x"), "address": loadTestText("/a"), "own addresses": loadTestText("http://localhost:5173 1x,"),
	} {
		inputs["srcset: "+name] = `<img srcset="` + text + `">`
	}
	for name, text := range map[string]string{
		"digits": loadTestText("1"), "spaces": "0" + loadTestText(" "), "steps up": "0;url=" + loadTestText("/.."), "encoded steps": "0;url=/" + loadTestText("%2e%2E/"),
		"folders": "0;url=" + loadTestText("/a"), "slashes": "0;url=" + loadTestText("/"), "backslashes": "0;url=" + loadTestText(`\`), "host": "0;url=http://" + loadTestText("a."),
		"foreign host": "0;url=http://" + loadTestText("ä"), "signs": "0;url=http://" + loadTestText("@"), "colons": "0;url=http://" + loadTestText(":"), "scheme": "0;url=" + loadTestText("a"),
		"quotes": "0;url=/" + loadTestText("%22'"), "numbers": "0;url=http://" + loadTestText("1."), "tabs": "0;url=" + loadTestText("\t/"), "question marks": "0;url=" + loadTestText("?"),
	} {
		inputs["refresh: "+name] = `<meta http-equiv=refresh content="` + text + `">`
	}
	return inputs
}

// Every megabyte may cost about the same, whatever is in it. Before there was a limit, a
// tag with 40,000 attributes in 200 KB took 15 seconds.
func TestCodeStudioPortRewriteCost(t *testing.T) {
	slowest, which := time.Duration(0), ""
	for name, in := range loadTestPages() {
		var out bytes.Buffer
		buffered := bufio.NewWriter(&out)
		start := time.Now()
		err := (&codeStudioPortHTML{urls: rewriteTestURLs, out: buffered, document: true}).copy(t.Context(), strings.NewReader(in))
		took := time.Since(start)
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
		t.Logf("%-32s %7d bytes %8.1f ms", name, len(in), float64(took.Microseconds())/1000)
		if took > slowest {
			slowest, which = took, name
		}
	}
	t.Logf("slowest: %s, %v", which, slowest)
	if slowest > loadTestLimit {
		t.Errorf("%s took %v", which, slowest)
	}

	// Beyond the limit a tag passes as it is.
	attributes := strings.Repeat(" a", codeStudioPortAttributes-1)
	if got, want := rewriteTestHTML(t, "<a"+attributes+" href=/x>", false, func(r io.Reader) io.Reader { return r }), `<a`+attributes+` href="`+rewriteTestPrefix+`/x">`; got != want {
		t.Errorf("a tag at the limit has changed to %q", got[len(got)-60:])
	}
	if in := "<a" + attributes + " a href=/x>"; rewriteTestHTML(t, in, false, func(r io.Reader) io.Reader { return r }) != in {
		t.Error("a tag beyond the limit has changed")
	}
}

// endlessPage never stops sending.
type endlessPage struct {
	unit   string
	reads  atomic.Int64
	closed atomic.Bool
}

func (p *endlessPage) Read(chunk []byte) (int, error) {
	p.reads.Add(1)
	n := 0
	for n+len(p.unit) <= len(chunk) {
		n += copy(chunk[n:], p.unit)
	}
	if n == 0 {
		n = copy(chunk, p.unit)
	}
	return n, nil
}

func (p *endlessPage) Close() error { p.closed.Store(true); return nil }

func rewriteTestGoroutines() int {
	stacks := make([]byte, 4<<20)
	return strings.Count(string(stacks[:runtime.Stack(stacks, true)]), "server.codeStudioPortURLs.rewriteBody.func")
}

func TestCodeStudioPortRewriteEndsWithItsRequest(t *testing.T) {
	for _, tc := range []struct{ name, media, unit string }{
		{"tags", "text/html", "<a href=/b>"},
		{"one long tag", "text/html", "<a a=b c=d e=f "},
		{"a script", "text/html", "<script>x"},
		{"css", "text/css", "a{b:url(/c)}"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			page := &endlessPage{unit: tc.unit}
			resp := rewriteTestResponse(http.Header{"Content-Type": {tc.media}}, 200, page)
			rewriteTestURLs.rewriteBody(ctx, httptest.NewRequest("GET", "/", nil), resp)
			read := make(chan error, 1)
			go func() { // a browser that takes nothing after the start
				_, err := io.ReadFull(resp.Body, make([]byte, 1000))
				for err == nil && ctx.Err() == nil {
					time.Sleep(time.Millisecond)
				}
				_, err = io.Copy(io.Discard, resp.Body)
				read <- err
			}()
			time.Sleep(100 * time.Millisecond)
			start := time.Now()
			cancel()
			select {
			case err := <-read:
				if !errors.Is(err, context.Canceled) {
					t.Errorf("the reader got %v", err)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("the reader waits")
			}
			waitCodeStudioLSP(t, "the end of the work", func() bool { return rewriteTestGoroutines() == 0 })
			t.Logf("ended after %v and %d reads", time.Since(start).Round(time.Millisecond), page.reads.Load())
		})
	}
}

// loadTestServer sends raw bytes. sent counts those that AuraGo took.
func loadTestServer(t *testing.T, send func(conn net.Conn)) *httptest.Server {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				if _, err := http.ReadRequest(bufio.NewReader(conn)); err == nil {
					send(conn)
				}
			}()
		}
	}()
	return &httptest.Server{Listener: ln}
}

func TestCodeStudioPortHeadersHaveALimit(t *testing.T) {
	const end = "Content-Length: 2\r\n\r\nok"
	for name, tc := range map[string]struct {
		answer string
		status int
	}{
		"200 KB":           {"HTTP/1.1 200 OK\r\nX-Large: " + strings.Repeat("a", 200<<10) + "\r\n" + end, 200},
		"one large header": {"HTTP/1.1 200 OK\r\nX-Large: " + strings.Repeat("a", 9<<20) + "\r\n" + end, 502},
		"tiny headers":     {"HTTP/1.1 200 OK\r\n" + loadTestNumbered("a%d:\r\n", 1_000_000) + end, 502},
		"many headers":     {"HTTP/1.1 200 OK\r\n" + loadTestNumbered("a%d:\r\n", codeStudioPortHeaders) + end, 502},
		"enough headers":   {"HTTP/1.1 200 OK\r\n" + loadTestNumbered("a%d:\r\n", codeStudioPortHeaders-1) + end, 200},
		"cookies":          {"HTTP/1.1 200 OK\r\n" + loadTestNumbered("Set-Cookie: a%d=\r\n", codeStudioPortHeaders) + end, 502},
		"early hints":      {strings.Repeat("HTTP/1.1 103 Early Hints\r\nLink: </a>\r\n\r\n", 200_000) + "HTTP/1.1 200 OK\r\n" + end, 502},
		"a long status":    {"HTTP/1.1 200 " + strings.Repeat("a", 9<<20) + "\r\n" + end, 502},
	} {
		t.Run(name, func(t *testing.T) {
			var sent atomic.Int64
			server := loadTestServer(t, func(conn net.Conn) {
				for rest := tc.answer; rest != ""; {
					n, err := io.WriteString(conn, rest[:min(len(rest), 16<<10)])
					sent.Add(int64(n))
					if rest = rest[n:]; err != nil {
						return
					}
				}
			})
			env := newPortTestEnv(t, server)
			resp, body := env.get(t, env.open(t, codeStudioPortPath, server), "/")
			if resp.StatusCode != tc.status || (tc.status != 200 && !strings.Contains(body, `code:"port_headers_too_large"`)) {
				t.Errorf("answer = %d %s", resp.StatusCode, body)
			}
			t.Logf("AuraGo took at most %d KB", sent.Load()>>10)
		})
	}
}

// As many tiny headers as fit, on as many connections as one grant has, all held open.
func TestCodeStudioPortHeadersInMemory(t *testing.T) {
	headers := "HTTP/1.1 200 OK\r\n"
	for i := 0; len(headers) < codeStudioPortHeaderLimit-64; i += 2000 {
		var more strings.Builder
		for j := i; j < i+2000 && len(headers)+more.Len() < codeStudioPortHeaderLimit-64; j++ {
			_, _ = fmt.Fprintf(&more, "%x:\r\n", j)
		}
		headers += more.String()
	}
	var waiting atomic.Int32
	release := make(chan struct{})
	server := loadTestServer(t, func(conn net.Conn) {
		_, _ = io.WriteString(conn, headers) // without the empty line at the end
		waiting.Add(1)
		<-release
	})
	defer close(release)
	env := newPortTestEnv(t)
	env.docker.set(func() { env.docker.listening = []string{portsTestRow("127.0.0.1", portTestPort(server), 1000, 10)} })
	o := env.open(t, codeStudioPortPath, server)
	heap := func() float64 {
		runtime.GC()
		var stats runtime.MemStats
		runtime.ReadMemStats(&stats)
		return float64(stats.HeapAlloc) / (1 << 20)
	}
	before := heap()
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	for range 16 {
		go func() {
			r, _ := http.NewRequestWithContext(ctx, http.MethodGet, o.base+"/", nil)
			if resp, err := env.client.Do(r); err == nil {
				_ = resp.Body.Close()
			}
		}()
	}
	waitCodeStudioLSP(t, "16 answers", func() bool { return waiting.Load() == 16 })
	time.Sleep(500 * time.Millisecond)
	used := heap() - before
	t.Logf("16 answers with %d headers each hold %.0f MB", strings.Count(headers, "\n")-1, used)
	if used > 400 {
		t.Errorf("16 answers hold %.0f MB", used)
	}
}

// The request side has the limits of AuraGo's own server, the same for all of its pages:
// one megabyte and Go's 500 headers.
func TestCodeStudioPortRequestHeadersHaveALimit(t *testing.T) {
	var arrived atomic.Int64
	server := portTestServer(t, func(_ http.ResponseWriter, r *http.Request) { arrived.Store(int64(len(r.Header))) })
	env := newPortTestEnv(t, server)
	path := strings.TrimPrefix(env.open(t, codeStudioPortPath, server).base, env.origin)
	send := func(headers string) (string, time.Duration) {
		t.Helper()
		conn, err := net.Dial("tcp", strings.TrimPrefix(env.origin, "http://"))
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(time.Minute))
		start := time.Now()
		go func() {
			_, _ = io.WriteString(conn, "GET "+path+"/ HTTP/1.1\r\nHost: "+strings.TrimPrefix(env.origin, "http://")+"\r\nConnection: close\r\n"+headers+"\r\n")
		}()
		resp, err := http.ReadResponse(bufio.NewReader(conn), nil)
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		return resp.Status[:3], time.Since(start)
	}
	for _, tc := range []struct{ name, headers, status string }{
		{"400 headers", loadTestNumbered("a%d:\r\n", 400), "200"},
		{"200 KB", "X-Large: " + strings.Repeat("a", 200<<10) + "\r\n", "200"},
		{"60000 headers", loadTestNumbered("a%d:\r\n", 60_000), "431"},
		{"3 MB", "X-Large: " + strings.Repeat("a", 3<<20) + "\r\n", "431"},
	} {
		arrived.Store(0)
		status, took := send(tc.headers)
		t.Logf("%s: %s in %v, %d arrived", tc.name, status, took.Round(time.Millisecond), arrived.Load())
		if status != tc.status || (status == "200") != (arrived.Load() > 0) {
			t.Errorf("%s: %s, want %s", tc.name, status, tc.status)
		}
	}
}
