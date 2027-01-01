package ui

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// codeStudioTextLab is the server of the tests about text that must not get lost: two workspaces whose files have versions,
// answers that wait until the test lets them go, and failures on demand. It lives outside of the page, so that a page can
// be loaded again or crash while the files stay.
type codeStudioTextLab struct {
	t       *testing.T
	page    *rod.Page
	fixture *codeStudioFixtureBackend
	mu      sync.Mutex
	files   map[string]map[string]string
	gates   []*codeStudioGate
	sent    []string
	// Old versions of /workspace/go.mod for the timeline: id and text.
	versions map[string]string
}

// codeStudioGate holds the next request of its kind.
type codeStudioGate struct {
	method, route string
	reached, open chan struct{}
	status        int
	once          sync.Once
}

const codeStudioLabRemote = "ws-1"

func newCodeStudioTextLab(t *testing.T) *codeStudioTextLab {
	t.Helper()
	lab := &codeStudioTextLab{t: t, files: map[string]map[string]string{
		"local": {
			"/workspace/README.md": "# Orbit\n", "/workspace/go.mod": "module orbit\n", "/workspace/Makefile": "all:\n",
			"/workspace/docs/README.md": "# Docs\n", "/workspace/docs/api.md": "satellites here\nand satellites there\n", "/workspace/.env": "TOKEN=1\n",
		},
		codeStudioLabRemote: {"/workspace/README.md": "# The other computer\n", "/workspace/remote.txt": "remote\n"},
	}}
	lab.page, lab.fixture = newCodeStudioBrowserOver(t, lab.over)
	t.Cleanup(lab.letAllGo)
	lab.ready(1)
	return lab
}

// leave closes a page that has unsaved text. The browser asks, and without an answer it waits for two minutes.
func (lab *codeStudioTextLab) leave(page *rod.Page) {
	lab.t.Helper()
	go page.EachEvent(func(*proto.PageJavascriptDialogOpening) bool {
		_ = proto.PageHandleJavaScriptDialog{Accept: true}.Call(page)
		return true
	})()
	page.MustClose()
}

func labSha(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// labTime gives every text a time of its own, so that the listing of a folder tells that a file is another one.
func labTime(text string) time.Time {
	seconds, _ := strconv.ParseInt(labSha(text)[:6], 16, 64)
	return time.Unix(1_790_000_000+seconds, 0).UTC()
}

// over answers what the tests are about and leaves everything else to the fixture.
func (lab *codeStudioTextLab) over(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		route, ok := strings.CutPrefix(r.URL.Path, "/api/code-studio/")
		if !ok || route == "terminal" || route == "lsp" || route == "status" || route == "drafts/key" {
			next.ServeHTTP(w, r)
			return
		}
		workspace := r.Header.Get("X-Code-Studio-Workspace")
		if workspace == "" {
			workspace = "local"
		}
		var body struct {
			Path        string  `json:"path"`
			Content     string  `json:"content"`
			OldPath     string  `json:"old_path"`
			NewPath     string  `json:"new_path"`
			Command     string  `json:"command"`
			Message     string  `json:"message"`
			ExpectedSha *string `json:"expected_sha"`
			CreateOnly  bool    `json:"create_only"`
			ID          string  `json:"id"`
			Replace     bool    `json:"replace"`
		}
		if r.Method != http.MethodGet && r.Body != nil {
			_ = json.NewDecoder(r.Body).Decode(&body)
		}
		path := r.URL.Query().Get("path")
		if path == "" {
			path = body.Path
		}
		if gate := lab.gateFor(r.Method, route); gate != nil {
			close(gate.reached)
			select {
			case <-gate.open:
			case <-r.Context().Done():
			}
			if gate.status != 0 {
				w.WriteHeader(gate.status)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "refused by the test"})
				return
			}
		}
		lab.mu.Lock()
		defer lab.mu.Unlock()
		lab.sent = append(lab.sent, strings.TrimSpace(r.Method+" "+route+" "+workspace+" "+path+body.Message))
		files := lab.files[workspace]
		answer := func(status int, value map[string]any) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(value)
		}
		entry := func(path string) map[string]any {
			return map[string]any{"name": filepath.Base(path), "path": path, "type": "file", "size": len(files[path]),
				"modified": labTime(files[path])}
		}
		switch {
		case route == "workspaces":
			answer(200, map[string]any{"status": "ok", "workspaces": []any{lab.remote()}})
		case strings.HasSuffix(route, "/connect"):
			answer(200, map[string]any{"status": "ok", "workspace": lab.remote()})
		case route == "files":
			names, folders := []any{}, map[string]bool{}
			known := path == "/workspace" || path == ""
			if path == "" {
				path = "/workspace"
			}
			for name := range files {
				rest, inside := strings.CutPrefix(name, path+"/")
				if !inside {
					continue
				}
				known = true
				if folder, _, deeper := strings.Cut(rest, "/"); deeper {
					folders[folder] = true
				} else {
					names = append(names, entry(name))
				}
			}
			if !known {
				answer(404, map[string]any{"error": "no such folder", "code": "file_not_found"})
				return
			}
			for folder := range folders {
				names = append(names, map[string]any{"name": folder, "path": path + "/" + folder, "type": "directory", "size": 0, "modified": time.Unix(1_790_000_000, 0).UTC()})
			}
			sort.Slice(names, func(i, j int) bool {
				return names[i].(map[string]any)["path"].(string) < names[j].(map[string]any)["path"].(string)
			})
			answer(200, map[string]any{"status": "ok", "path": path, "files": names})
		case route == "file" && r.Method == http.MethodGet:
			text, there := files[path]
			if !there {
				answer(404, map[string]any{"error": "no such file", "code": "file_not_found"})
				return
			}
			answer(200, map[string]any{"status": "ok", "path": path, "content": text, "sha": labSha(text), "size": len(text), "entry": entry(path)})
		case route == "file" && r.Method == http.MethodPut:
			now, there := files[path]
			current := ""
			if there {
				current = labSha(now)
			}
			if body.CreateOnly && there {
				answer(409, map[string]any{"error": "exists", "code": "file_exists"})
				return
			}
			if body.ExpectedSha != nil && *body.ExpectedSha != current {
				answer(409, map[string]any{"error": "changed", "code": "file_changed", "current_sha": current, "kept": true})
				return
			}
			files[path] = body.Content
			answer(200, map[string]any{"status": "ok", "path": path, "sha": labSha(body.Content), "size": len(body.Content), "entry": entry(path)})
		case route == "file" && r.Method == http.MethodPatch:
			kept := []any{}
			if _, taken := files[body.NewPath]; taken && !body.Replace {
				answer(409, map[string]any{"error": "exists", "code": "file_exists", "type": "file"})
				return
			} else if taken {
				kept = append(kept, map[string]any{"path": body.NewPath, "id": "replaced-1"})
			}
			for name, text := range files {
				if rest, inside := strings.CutPrefix(name, body.OldPath); inside && (rest == "" || rest[0] == '/') {
					delete(files, name)
					files[body.NewPath+rest] = text
				}
			}
			answer(200, map[string]any{"status": "ok", "kept": kept, "not_kept": map[string]any{"count": 0, "paths": []any{}}})
		case route == "file" && r.Method == http.MethodDelete:
			for name := range files {
				if rest, inside := strings.CutPrefix(name, path); inside && (rest == "" || rest[0] == '/') {
					delete(files, name)
				}
			}
			answer(200, map[string]any{"status": "ok", "kept": []any{}, "not_kept": map[string]any{"count": 0, "paths": []any{}}})
		case route == "download":
			text, there := files[path]
			if !there {
				answer(404, map[string]any{"error": "no such file", "code": "file_not_found"})
				return
			}
			w.Header().Set("Content-Type", "application/octet-stream")
			_, _ = w.Write([]byte(text))
		case route == "history":
			versions := []any{}
			for id, text := range lab.versions {
				if path == "/workspace/go.mod" {
					versions = append(versions, lab.version(id, text))
				}
			}
			answer(200, map[string]any{"status": "ok", "enabled": true, "versions": versions})
		case strings.HasPrefix(route, "history/") && r.Method == http.MethodGet:
			id := strings.TrimPrefix(route, "history/")
			version := lab.version(id, lab.versions[id])
			version["status"], version["content"] = "ok", lab.versions[id]
			answer(200, version)
		case route == "history/restore":
			if body.ExpectedSha != nil && *body.ExpectedSha != labSha(files["/workspace/go.mod"]) {
				answer(409, map[string]any{"error": "changed", "code": "file_changed"})
				return
			}
			files["/workspace/go.mod"] = lab.versions[body.ID]
			answer(200, map[string]any{"status": "ok", "path": "/workspace/go.mod", "sha": labSha(lab.versions[body.ID])})
		case route == "search":
			results := []any{}
			for name, text := range files {
				for index, line := range strings.Split(text, "\n") {
					if q := r.URL.Query().Get("q"); q != "" && strings.Contains(line, q) {
						results = append(results, map[string]any{"path": name, "line": index + 1, "preview": line})
					}
				}
			}
			answer(200, map[string]any{"status": "ok", "results": results})
		case route == "files/list":
			names := []string{}
			for name := range files {
				names = append(names, strings.TrimPrefix(name, "/workspace/"))
			}
			sort.Strings(names)
			writeCodeStudioFileList(w, names)
		case route == "git/repositories":
			answer(200, map[string]any{"status": "ok", "truncated": false, "repositories": []any{map[string]any{"path": "", "branch": "main", "head": strings.Repeat("1", 40)}}})
		case route == "git/status":
			answer(200, map[string]any{"status": "ok", "is_repo": true, "branch": "main", "tracking": map[string]any{"remotes": []any{}, "upstream": "", "ahead": 0, "behind": 0},
				"changes": []any{map[string]string{"path": "go.mod", "index": "M", "worktree": " "}}, "log": []any{map[string]string{"hash": strings.Repeat("1", 40), "message": "First"}}})
		case route == "git/graph":
			answer(200, map[string]any{"status": "ok", "head": strings.Repeat("1", 40), "branch": "main", "refs": []any{}, "more": false, "commits": []any{
				map[string]any{"hash": strings.Repeat("1", 40), "parents": []any{}, "author": "Ada", "date": "2026-12-20T10:00:00Z", "subject": "First", "refs": []any{}}}})
		case route == "git/show":
			answer(200, map[string]any{"status": "ok", "hash": strings.Repeat("1", 40), "subject": "First", "body": "", "files": []any{}})
		case route == "git/commit":
			answer(200, map[string]any{"status": "ok", "hash": strings.Repeat("2", 40)})
		default:
			answer(200, map[string]any{"status": "ok"})
		}
	})
}

func (lab *codeStudioTextLab) version(id, text string) map[string]any {
	return map[string]any{"id": id, "path": "/workspace/go.mod", "kind": "save", "sha": labSha(text), "size": len(text), "created_at": "2026-12-20T10:00:00Z"}
}

func (lab *codeStudioTextLab) remote() map[string]any {
	return map[string]any{"id": codeStudioLabRemote, "kind": "ssh", "device_id": "device-1", "device_name": "Build box", "host": "10.0.0.5", "port": 22, "user": "dev",
		"root": "/home/dev/orbit", "connected": true, "capabilities": map[string]any{"git": true, "grep": true, "lsp": map[string]any{}}}
}

/* ---- Answers that wait ---- */

func (lab *codeStudioTextLab) hold(method, route string) *codeStudioGate {
	gate := &codeStudioGate{method: method, route: route, reached: make(chan struct{}), open: make(chan struct{})}
	lab.mu.Lock()
	defer lab.mu.Unlock()
	lab.gates = append(lab.gates, gate)
	return gate
}

func (lab *codeStudioTextLab) gateFor(method, route string) *codeStudioGate {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	for index, gate := range lab.gates {
		if gate.method == method && strings.HasSuffix(route, gate.route) {
			lab.gates = append(lab.gates[:index:index], lab.gates[index+1:]...)
			return gate
		}
	}
	return nil
}

func (lab *codeStudioTextLab) arrived(gate *codeStudioGate) {
	lab.t.Helper()
	select {
	case <-gate.reached:
	case <-time.After(10 * time.Second):
		lab.fatal("no %s %s was sent", gate.method, gate.route)
	}
}

func (gate *codeStudioGate) letGo() { gate.once.Do(func() { close(gate.open) }) }

func (gate *codeStudioGate) refuse(status int) {
	gate.status = status
	gate.letGo()
}

func (lab *codeStudioTextLab) letAllGo() {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	for _, gate := range lab.gates {
		gate.letGo()
	}
}

/* ---- The disk ---- */

func (lab *codeStudioTextLab) disk(workspace, path string) string {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	text, there := lab.files[workspace][path]
	if !there {
		return "(no file)"
	}
	return text
}

func (lab *codeStudioTextLab) write(workspace, path, text string) {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	lab.files[workspace][path] = text
}

func (lab *codeStudioTextLab) remove(workspace, path string) {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	delete(lab.files[workspace], path)
}

func (lab *codeStudioTextLab) requests(prefix string) (found []string) {
	lab.mu.Lock()
	defer lab.mu.Unlock()
	for _, line := range lab.sent {
		if strings.HasPrefix(line, prefix) {
			found = append(found, line)
		}
	}
	return found
}

func (lab *codeStudioTextLab) untilDisk(workspace, path, text string) {
	lab.t.Helper()
	for end := time.Now().Add(10 * time.Second); lab.disk(workspace, path) != text; time.Sleep(40 * time.Millisecond) {
		if time.Now().After(end) {
			lab.fatal("%s on %s is %q, wanted %q", path, workspace, lab.disk(workspace, path), text)
		}
	}
}

/* ---- The page and the hands of the user ---- */

func (lab *codeStudioTextLab) fatal(format string, args ...any) {
	lab.t.Helper()
	lab.shot("failed")
	state, err := lab.page.Eval(`()=>JSON.stringify(typeof ks==='undefined'?{html:document.body.innerText.slice(0,300)}:ks.about())`)
	about := ""
	if err == nil {
		about = state.Value.Str()
	}
	lab.t.Fatalf(format+"\npage: "+about, args...)
}

func (lab *codeStudioTextLab) shot(name string) {
	dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if dir == "" {
		return
	}
	if picture, err := lab.page.Screenshot(false, nil); err == nil {
		_ = os.MkdirAll(dir, 0o755)
		_ = os.WriteFile(filepath.Join(dir, strings.ReplaceAll(lab.t.Name(), "/", "-")+"-"+name+".png"), picture, 0o644)
	}
}

// ready waits for the helpers of the lab and for the windows of the page.
func (lab *codeStudioTextLab) ready(windows int) {
	lab.t.Helper()
	lab.helpers()
	// The computer may have much else to do.
	lab.do(fmt.Sprintf(`await ks.until(()=>ks.windows().length===%d&&ks.windows().every(w=>w.booted),45000)`, windows))
}

func (lab *codeStudioTextLab) helpers() {
	lab.t.Helper()
	source, err := os.ReadFile("testdata/code-studio-text-lab.js")
	if err != nil {
		lab.t.Fatal(err)
	}
	lab.page.MustEval(`source=>{(0,eval)(source);}`, string(source))
}

func (lab *codeStudioTextLab) load(page *rod.Page, url string) {
	lab.t.Helper()
	lab.page = page
	page.MustNavigate(url).MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
}

func (lab *codeStudioTextLab) reload() {
	lab.t.Helper()
	url := lab.page.MustInfo().URL
	// Unsaved text makes the browser ask; the user leaves all the same.
	go lab.page.EachEvent(func(*proto.PageJavascriptDialogOpening) bool {
		_ = proto.PageHandleJavaScriptDialog{Accept: true}.Call(lab.page)
		return true
	})()
	lab.load(lab.page, url)
	lab.ready(1)
}

// crash ends the process of the page like a browser that breaks down, and opens the same address in a new tab.
func (lab *codeStudioTextLab) crash() {
	lab.t.Helper()
	old := lab.page
	url := old.MustInfo().URL
	crashed := make(chan struct{})
	go func() { _ = proto.PageCrash{}.Call(old.Timeout(3 * time.Second)); close(crashed) }()
	<-crashed
	page := old.Browser().MustPage().Timeout(120 * time.Second)
	page.MustSetViewport(1440, 920, 1, false)
	lab.load(page, url)
	lab.ready(1)
}

func (lab *codeStudioTextLab) is(name, js string) {
	lab.t.Helper()
	result, err := lab.page.Eval(`async()=>!!(` + js + `)`)
	if err != nil {
		lab.fatal("%s: %v", name, err)
	}
	if !result.Value.Bool() {
		lab.fatal("not so: %s", name)
	}
}

func (lab *codeStudioTextLab) until(what, js string) {
	lab.t.Helper()
	if _, err := lab.page.Eval(`async()=>{await ks.until(async()=>(` + js + `),12000);}`); err != nil {
		lab.fatal("waited in vain for %s: %v", what, err)
	}
}

func (lab *codeStudioTextLab) do(js string) {
	lab.t.Helper()
	if _, err := lab.page.Eval(`async()=>{` + js + `}`); err != nil {
		lab.fatal("%s: %v", js, err)
	}
}

// click presses the mouse on the middle of what the expression finds, where a user would hit it.
func (lab *codeStudioTextLab) click(element string) {
	lab.t.Helper()
	// A hand waits until the target stands still: a list that follows its end moves it a frame or two after it appeared.
	result, err := lab.page.Eval(`async()=>{const find=()=>{const e=(` + element + `);return e&&e.getClientRects().length?e:null;};let before='';for(let i=0;i<80;i++){const e=await csWait(find,8000),r=e.getBoundingClientRect(),now=[r.left,r.top,r.width,r.height].join();if(now===before)return [r.left+Math.min(r.width/2,60),r.top+Math.min(r.height/2,12)];before=now;await csFrame();await new Promise(done=>setTimeout(done,50));}throw new Error('it does not stand still');}`)
	if err != nil {
		lab.fatal("nothing to click at %s: %v", element, err)
	}
	at := result.Value.Arr()
	lab.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	lab.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	lab.frame()
}

func (lab *codeStudioTextLab) frame() {
	lab.t.Helper()
	lab.page.MustEval(`async()=>{await csFrame();}`)
}

// keys types a text like fingers do: one key after the other, to whatever has the focus.
func (lab *codeStudioTextLab) keys(text string) {
	lab.t.Helper()
	for _, key := range text {
		if key == '\n' {
			key = rune(input.Enter)
		}
		if err := lab.page.Keyboard.Type(input.Key(key)); err != nil {
			lab.fatal("typing: %v", err)
		}
	}
	lab.frame()
}

func (lab *codeStudioTextLab) press(modifier, key input.Key) {
	lab.t.Helper()
	if modifier != 0 {
		_ = lab.page.Keyboard.Press(modifier)
	}
	lab.page.Keyboard.MustType(key)
	if modifier != 0 {
		_ = lab.page.Keyboard.Release(modifier)
	}
	lab.frame()
}

// open opens a file in a window and puts the caret in front of its text.
func (lab *codeStudioTextLab) open(window int, path string) {
	lab.t.Helper()
	lab.do(fmt.Sprintf(`await ks.open(%d,%q)`, window, path))
	lab.caret(window)
}

func (lab *codeStudioTextLab) caret(window int) {
	lab.t.Helper()
	lab.click(fmt.Sprintf(`ks.editor(%d)`, window))
	lab.press(input.ControlLeft, input.Home)
}

// second opens another window of the studio beside the first one.
func (lab *codeStudioTextLab) second() {
	lab.t.Helper()
	lab.do(`codeStudioTest.openApp('code-studio',{forceNew:true});await csWait(()=>ks.windows().length===2&&ks.windows()[1].booted,15000);ks.beside();await csFrame();`)
}
