package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
)

// The pages of ports on an origin of their own, in front of the fixture of code_studio_projects_fixture_test.go. In the modes
// "localhost" and "gateway" the address is that of a second server on this computer, as it is behind AuraGo. In "gateway" it
// works once. In "path" the page stays with the fixture.
type csPortPages struct {
	mu     sync.Mutex
	next   http.Handler
	server *httptest.Server
	mode   string
	wrong  string // an address the answer has instead of the right one
	grants map[string]*csPortGrant
	seen   []string // "GET /ports", "POST 8080 /path", "page 8080 /path", "note <what the page says of itself>"
}

type csPortGrant struct {
	port, workspace string
	once, used      bool
}

func newCsPortPages(t *testing.T) *csPortPages {
	p := &csPortPages{mode: "path", grants: map[string]*csPortGrant{}}
	p.server = httptest.NewServer(http.HandlerFunc(p.page))
	t.Cleanup(p.server.Close)
	return p
}

func (p *csPortPages) set(mode, wrong string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.mode, p.wrong = mode, wrong
}

func (p *csPortPages) count(prefix string) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	count := 0
	for _, entry := range p.seen {
		if strings.HasPrefix(entry, prefix) {
			count++
		}
	}
	return count
}

func (p *csPortPages) last(prefix string) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, entry := range slices.Backward(p.seen) {
		if strings.HasPrefix(entry, prefix) {
			return entry
		}
	}
	return ""
}

func (p *csPortPages) note(entry string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.seen = append(p.seen, entry)
}

// ports asks the fixture. A program that was started again has another number there, as it has on a real computer.
func (p *csPortPages) ports(workspace string) (int, map[string]any) {
	request := httptest.NewRequest("GET", "/api/code-studio/ports", nil)
	request.Header.Set("X-Code-Studio-Workspace", workspace)
	recorder := httptest.NewRecorder()
	p.next.ServeHTTP(recorder, request)
	answer := map[string]any{}
	_ = json.Unmarshal(recorder.Body.Bytes(), &answer)
	entries, _ := answer["ports"].([]any)
	for i, entry := range entries {
		run, _ := strconv.ParseInt(fmt.Sprint(entry.(map[string]any)["run_id"]), 16, 64)
		entry.(map[string]any)["pid"] = 4000 + run*10 + int64(i)
	}
	return recorder.Code, answer
}

func csListens(answer map[string]any, port string) bool {
	entries, _ := answer["ports"].([]any)
	return slices.ContainsFunc(entries, func(entry any) bool { return fmt.Sprint(entry.(map[string]any)["port"]) == port })
}

func (p *csPortPages) over(next http.Handler) http.Handler {
	p.next = next
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		port, opens := strings.CutPrefix(strings.TrimSuffix(r.URL.Path, "/open"), "/api/code-studio/ports/")
		p.mu.Lock()
		mode, wrong := p.mode, p.wrong
		p.mu.Unlock()
		switch {
		case r.URL.Path == "/api/code-studio/ports":
			p.note("GET /ports")
			status, answer := p.ports(csWorkspaceOf(r))
			if status == 200 {
				answer["mode"] = mode
				if mode != "path" {
					answer["mode_reason"] = map[string]string{"localhost": "local_browser"}[mode]
				}
			}
			csAnswer(w, status, answer)
		case opens && r.Method == "POST":
			text, _ := io.ReadAll(r.Body)
			r.Body = io.NopCloser(bytes.NewReader(text))
			var asked struct{ Path string }
			_ = json.Unmarshal(text, &asked)
			p.note("POST " + port + " " + asked.Path)
			recorder := httptest.NewRecorder()
			next.ServeHTTP(recorder, r)
			answer := map[string]any{}
			_ = json.Unmarshal(recorder.Body.Bytes(), &answer)
			if recorder.Code == 200 && mode != "path" {
				p.mu.Lock()
				name := fmt.Sprintf("cs-%032x", len(p.grants)+1)
				p.grants[name] = &csPortGrant{port: port, workspace: csWorkspaceOf(r), once: mode == "gateway"}
				p.mu.Unlock()
				own, _ := url.Parse(p.server.URL)
				answer["url"] = "http://" + name + ".localhost:" + own.Port() + asked.Path
				answer["mode"], answer["limits"], answer["single_use"] = mode, []string{"script_cookies"}, mode == "gateway"
			}
			if recorder.Code == 200 && wrong != "" {
				answer["url"] = wrong
			}
			csAnswer(w, recorder.Code, answer)
		default:
			next.ServeHTTP(w, r)
		}
	})
}

// page is the program behind a port. Whatever is sent to it, it sends to the window around it, so that a test can let it say
// anything. In a tab of its own it tells whether it knows who has opened it.
func (p *csPortPages) page(w http.ResponseWriter, r *http.Request) {
	name, _, _ := strings.Cut(r.Host, ".")
	p.mu.Lock()
	grant := p.grants[name]
	spent := grant == nil || grant.once && grant.used
	if grant != nil && r.URL.Path != "/note" && r.URL.Path != "/favicon.ico" {
		grant.used = true
	}
	p.mu.Unlock()
	if r.URL.Path == "/note" || r.URL.Path == "/favicon.ico" {
		if r.URL.Path == "/note" {
			p.note("note " + r.URL.RawQuery)
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	code := ""
	if spent {
		code = "port_expired"
	} else if _, answer := p.ports(grant.workspace); !csListens(answer, grant.port) {
		code = "port_refused"
	}
	if code != "" {
		w.WriteHeader(http.StatusBadGateway)
		fmt.Fprintf(w, `<h1>%s</h1><script>if(parent!==window)parent.postMessage({type:"aurago:port-error",code:%q},"*")</script>`, code, code)
		return
	}
	p.note("page " + grant.port + " " + r.URL.RequestURI())
	fmt.Fprintf(w, `<!doctype html><title>Port %s</title><h1>Port %[1]s</h1><input><script>
addEventListener("message",event=>parent.postMessage(event.data,"*"));
if(parent===window)new Image().src="/note?opener="+(window.opener===null?"none":"there")+"&path="+location.pathname;
</script>`, grant.port)
}
