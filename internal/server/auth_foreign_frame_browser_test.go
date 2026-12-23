package server

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// Frames of the desktop load, move on, reload and go back. Whenever Chrome adds the login
// to one of them, AuraGo must take it.
func TestOwnFramesKeepTheirLoginInABrowser(t *testing.T) {
	browser := previewGatewayBrowser(t)
	env := newPortTestEnv(t)
	type request struct{ path, site, dest string }
	var mu sync.Mutex
	sent, taken := map[request]int{}, map[request]int{}
	count := func(in map[request]int, r *http.Request) {
		if cookie, err := r.Cookie(sessionCookieName); err == nil && cookie.Value == env.session {
			mu.Lock()
			defer mu.Unlock()
			in[request{r.URL.Path, r.Header.Get("Sec-Fetch-Site"), r.Header.Get("Sec-Fetch-Dest")}]++
		}
	}
	watch := func(r *http.Request) { count(sent, r) }
	env.watch.Store(&watch)

	// Long enough that the viewer of Chrome can ask for parts of it.
	document := testPDF(4 << 20)
	env.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		w.Header().Del("X-Frame-Options")
		w.Header().Set("Content-Security-Policy", "frame-ancestors 'self'")
		if strings.HasSuffix(r.URL.Path, ".pdf") {
			w.Header().Set("Content-Type", "application/pdf")
			http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(document))
			return
		}
		w.Header().Set("Content-Type", "text/html")
		_, _ = fmt.Fprintf(w, `<!doctype html><title>own</title><script>parent.postMessage(location.pathname, '*')</script><a href="/next">next</a><form action="/form"></form>`)
	})
	env.mux.HandleFunc("/moved", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		http.Redirect(w, r, "/after", http.StatusFound)
	})
	env.mux.HandleFunc("/top", func(w http.ResponseWriter, r *http.Request) {
		count(taken, r)
		w.Header().Set("Content-Security-Policy", "")
		_, _ = io.WriteString(w, `<!doctype html><title>AuraGo</title><body><script>window.seen=[];addEventListener('message',(e)=>seen.push(e.data))</script>`)
	})

	page := browser.MustPage("about:blank")
	defer page.MustClose()
	if err := page.SetCookies([]*proto.NetworkCookieParam{{Name: sessionCookieName, Value: env.session, URL: env.origin, HTTPOnly: true, SameSite: proto.NetworkCookieSameSiteStrict}}); err != nil {
		t.Fatal(err)
	}
	page.MustNavigate(env.origin + "/top").MustWaitLoad()
	step := func(script string, messages int) {
		t.Helper()
		page.MustEval(`(script) => (0, eval)(script)`, script)
		waitPreviewBrowser(t, page, fmt.Sprintf(`() => seen.length >= %d`, messages))
	}
	step(`window.add=(tag,src,sandbox)=>{const f=document.createElement(tag);if(sandbox!==undefined)f.sandbox=sandbox;f[tag==='object'?'data':'src']=src;document.body.append(f);return f;};window.own=add('iframe','/first')`, 1)
	step(`own.contentWindow.document.querySelector('a').click()`, 2)
	step(`own.contentWindow.document.querySelector('form').submit()`, 3)
	step(`own.contentWindow.location.reload()`, 4)
	step(`own.contentWindow.location.href='/moved'`, 5)
	step(`own.contentWindow.history.back()`, 6)
	step(`add('iframe','/scripts-only','allow-scripts')`, 7)
	step(`add('object','/object');add('embed','/embed')`, 9)
	step(`own.src='/again'`, 10)
	page.MustEval(`() => { add('iframe', '/framed.pdf'); add('embed', '/embedded.pdf'); add('object', '/object.pdf'); }`)
	waitCodeStudioLSP(t, "the documents", func() bool {
		mu.Lock()
		defer mu.Unlock()
		found := 0
		for r := range taken {
			if strings.HasSuffix(r.path, ".pdf") {
				found++
			}
		}
		return found >= 3
	})
	time.Sleep(time.Second) // the viewer asks for the rest

	mu.Lock()
	defer mu.Unlock()
	for r, n := range sent {
		if taken[r] != n {
			t.Errorf("%+v came %d times with the login, AuraGo took it %d times", r, n, taken[r])
		}
	}
	if len(sent) < 12 {
		t.Errorf("only %d kinds of requests: %+v", len(sent), sent)
	}
	t.Logf("requests with the login: %+v", sent)
}

// testPDF returns a document of one page with about size bytes that the page does not use.
func testPDF(size int) []byte {
	var out bytes.Buffer
	var at []int
	out.WriteString("%PDF-1.4\n")
	for i, object := range []string{"<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>",
		fmt.Sprintf("<</Length %d>>stream\n%s\nendstream", size, strings.Repeat("x", size))} {
		at = append(at, out.Len())
		_, _ = fmt.Fprintf(&out, "%d 0 obj\n%s\nendobj\n", i+1, object)
	}
	xref := out.Len()
	_, _ = fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(at)+1)
	for _, offset := range at {
		_, _ = fmt.Fprintf(&out, "%010d 00000 n \n", offset)
	}
	_, _ = fmt.Fprintf(&out, "trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n", len(at)+1, xref)
	return out.Bytes()
}
