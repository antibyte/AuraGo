package ui

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/gorilla/websocket"
)

// codeStudioFixtureBackend is an in-memory stand-in for the Docker-backed
// Code Studio API so the real shell, bundle, CodeMirror and xterm can run
// headless without a container.
type codeStudioFixtureBackend struct {
	// searchTruncated makes the fake search answer like the server at its 200-result cap.
	searchTruncated bool
	// lspHandler serves /api/code-studio/lsp after the upgrade (IDE package 2b). Nil closes with 4404 like an image
	// without language servers. Set it under mu.
	lspHandler func(conn *websocket.Conn, lang string)
	// lspSocket replaces lspHandler for tests that need to know the workspace of the request. Set it under mu.
	lspSocket func(conn *websocket.Conn, r *http.Request)
	// previewVersion counts workspace writes for the preview long-poll (HTML preview smoke). Guarded by mu.
	previewVersion int
	// gitTexts are the committed and staged texts by path. Without an entry Git says nothing about a file, so no editor has
	// change marks. Guarded by mu.
	gitTexts map[string]string

	mu          sync.Mutex
	files       map[string]string
	dirs        map[string]bool
	execs       []string
	execOutputs map[string]string
	inputs      []string
	chats       []map[string]interface{}

	runs     *csRunsFixture // has a mu of its own, which is locked after this one
	projects *csProjects    // guarded by the mu of the runs

	// draftsKey is what a test makes of the key for drafts: '' for the usual one, another word for another key, "none" for a
	// server without a vault, "readonly" for a desktop where nobody may write, "out" for somebody who is signed out. Guarded by
	// mu.
	draftsKey string
}

// codeStudioDraftsKey is the answer of the server for the key that locks what the browser keeps.
func codeStudioDraftsKey(which string) (int, map[string]string) {
	switch which {
	case "none":
		return http.StatusServiceUnavailable, map[string]string{"error": "no vault", "code": "drafts_key_unavailable"}
	case "readonly":
		return http.StatusForbidden, map[string]string{"error": "read-only", "code": "desktop_readonly"}
	case "out":
		return http.StatusUnauthorized, map[string]string{"error": "unauthorized"}
	}
	key := sha256.Sum256([]byte("drafts " + which))
	id := sha256.Sum256(key[:])
	return http.StatusOK, map[string]string{"key": base64.StdEncoding.EncodeToString(key[:]), "id": hex.EncodeToString(id[:8])}
}

func (b *codeStudioFixtureBackend) setDraftsKey(which string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.draftsKey = which
}

func newCodeStudioFixtureBackend() *codeStudioFixtureBackend {
	return &codeStudioFixtureBackend{
		files: map[string]string{
			"/workspace/main.go":             "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(\"hello from code studio\")\n}\n",
			"/workspace/README.md":           "# Demo\n\nEin kleines Projekt.\n",
			"/workspace/package.json":        "{\n  \"name\": \"demo\",\n  \"version\": \"1.0.0\"\n}\n",
			"/workspace/styles.css":          ".app { color: red; }\n",
			"/workspace/src/app.js":          "export function greet(name) {\n  return 'Hi ' + name;\n}\n",
			"/workspace/src/util/helpers.py": "def add(a, b):\n    return a + b\n",
			"/workspace/src/util/format.py":  "def fmt(v):\n    return str(v)\n",
		},
		dirs:        map[string]bool{"/workspace": true, "/workspace/src": true, "/workspace/src/util": true, "/workspace/docs": true},
		execOutputs: map[string]string{},
		runs:        newCsRunsFixture(),
		projects:    newCsProjects(),
	}
}

// commitText makes the last commit hold this text of a file.
func (b *codeStudioFixtureBackend) commitText(name, text string) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.gitTexts == nil {
		b.gitTexts = map[string]string{}
	}
	b.gitTexts[name] = text
}

func (b *codeStudioFixtureBackend) parent(path string) string {
	idx := strings.LastIndex(path, "/")
	if idx <= 0 {
		return "/"
	}
	return path[:idx]
}

func (b *codeStudioFixtureBackend) list(dir string) []map[string]interface{} {
	entries := []map[string]interface{}{}
	for path, content := range b.files {
		if b.parent(path) == dir {
			entries = append(entries, map[string]interface{}{"name": filepath.Base(path), "path": path, "type": "file", "size": len(content), "modified": time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC)})
		}
	}
	for path := range b.dirs {
		if path != dir && b.parent(path) == dir {
			entries = append(entries, map[string]interface{}{"name": filepath.Base(path), "path": path, "type": "directory", "size": 0, "modified": time.Date(2026, 9, 1, 12, 0, 0, 0, time.UTC)})
		}
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i]["path"].(string) < entries[j]["path"].(string) })
	return entries
}

// writeCodeStudioFileList answers GET /files/list as the server does: the names in pieces, one
// object in a line, and the line that says that these were all.
func writeCodeStudioFileList(w http.ResponseWriter, names []string) {
	w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
	lines := json.NewEncoder(w)
	for at := 0; at < len(names); at += 4 {
		_ = lines.Encode(map[string]interface{}{"paths": names[at:min(at+4, len(names))]})
		if flusher, ok := w.(http.Flusher); ok {
			flusher.Flush()
		}
	}
	_ = lines.Encode(map[string]interface{}{"status": "ok", "path": "/workspace", "count": len(names), "complete": true, "repositories": []string{""},
		"unreadable": map[string]interface{}{"count": 0, "paths": []string{}}, "invalid_names": 0})
}

func (b *codeStudioFixtureBackend) register(mux *http.ServeMux) {
	writeJSON := func(w http.ResponseWriter, v interface{}) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(v)
	}
	mux.HandleFunc("/api/i18n", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{"data": map[string]string{}})
	})
	mux.HandleFunc("/api/code-studio/drafts/key", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		status, body := codeStudioDraftsKey(b.draftsKey)
		b.mu.Unlock()
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	})
	mux.HandleFunc("/api/code-studio/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{"status": "ok", "code_studio": map[string]interface{}{"enabled": true, "running": true}})
	})
	mux.HandleFunc("/api/code-studio/files", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		dir := r.URL.Query().Get("path")
		if dir == "" {
			dir = "/workspace"
		}
		if !b.dirs[dir] {
			w.WriteHeader(400)
			writeJSON(w, map[string]string{"error": "no such directory: " + dir})
			return
		}
		writeJSON(w, map[string]interface{}{"status": "ok", "path": dir, "files": b.list(dir)})
	})
	mux.HandleFunc("/api/code-studio/files/list", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		names := []string{}
		for path := range b.files {
			names = append(names, strings.TrimPrefix(path, "/workspace/"))
		}
		b.mu.Unlock()
		sort.Strings(names)
		writeCodeStudioFileList(w, names)
	})
	mux.HandleFunc("/api/code-studio/file", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		switch r.Method {
		case http.MethodGet:
			path := r.URL.Query().Get("path")
			content, ok := b.files[path]
			if !ok {
				w.WriteHeader(404)
				writeJSON(w, map[string]string{"error": "no such file: " + path})
				return
			}
			writeJSON(w, map[string]interface{}{"status": "ok", "path": path, "content": content})
		case http.MethodPut:
			var body struct {
				Path, Content string
				CreateOnly    bool `json:"create_only"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			if _, exists := b.files[body.Path]; body.CreateOnly && (exists || b.dirs[body.Path]) {
				w.WriteHeader(http.StatusConflict)
				writeJSON(w, map[string]string{"error": "file already exists", "code": "file_exists"})
				return
			}
			b.files[body.Path] = body.Content
			b.previewVersion++
			writeJSON(w, map[string]interface{}{"status": "ok"})
		case http.MethodPatch:
			var body struct {
				OldPath string `json:"old_path"`
				NewPath string `json:"new_path"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			if content, ok := b.files[body.OldPath]; ok {
				delete(b.files, body.OldPath)
				b.files[body.NewPath] = content
			}
			writeJSON(w, map[string]interface{}{"status": "ok"})
		case http.MethodDelete:
			path := r.URL.Query().Get("path")
			delete(b.files, path)
			delete(b.dirs, path)
			writeJSON(w, map[string]interface{}{"status": "ok"})
		}
	})
	mux.HandleFunc("/api/code-studio/directory", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		var body struct{ Path string }
		_ = json.NewDecoder(r.Body).Decode(&body)
		b.dirs[body.Path] = true
		writeJSON(w, map[string]interface{}{"status": "ok"})
	})
	mux.HandleFunc("/api/code-studio/exec", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		var body struct{ Command string }
		_ = json.NewDecoder(r.Body).Decode(&body)
		b.execs = append(b.execs, body.Command)
		output := "hello from code studio\n"
		for prefix, canned := range b.execOutputs {
			if strings.HasPrefix(body.Command, prefix) {
				output = canned
				break
			}
		}
		writeJSON(w, map[string]interface{}{"status": "ok", "output": output, "exit_code": 0})
	})
	mux.HandleFunc("/api/code-studio/search", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		q := strings.ToLower(r.URL.Query().Get("q"))
		var pattern *regexp.Regexp
		if r.URL.Query().Get("regex") == "true" {
			pattern, _ = regexp.Compile("(?i)" + r.URL.Query().Get("q"))
		}
		results := []map[string]interface{}{}
		for path, content := range b.files {
			for i, line := range strings.Split(content, "\n") {
				if q != "" && (strings.Contains(strings.ToLower(line), q) || pattern != nil && pattern.MatchString(line)) {
					results = append(results, map[string]interface{}{"path": path, "line": i + 1, "preview": strings.TrimSpace(line)})
				}
			}
		}
		payload := map[string]interface{}{"status": "ok", "results": results}
		if b.searchTruncated {
			payload["truncated"] = true
		}
		writeJSON(w, payload)
	})
	mux.HandleFunc("/api/code-studio/git/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{"status": "ok", "branch": "main", "changes": []map[string]string{{"status": "M", "path": "main.go"}, {"status": "??", "path": "src/util/format.py"}}, "log": []map[string]string{{"hash": "abc1234", "message": "initial commit"}}})
	})
	mux.HandleFunc("/api/code-studio/git/graph", func(w http.ResponseWriter, r *http.Request) {
		commit := map[string]interface{}{"hash": "abc1234", "parents": []string{}, "author": "Ada Lovelace", "email": "ada@example.com", "date": "2026-12-01T10:00:00Z", "subject": "initial commit", "refs": []map[string]interface{}{{"type": "branch", "name": "main", "current": true}}}
		writeJSON(w, map[string]interface{}{"status": "ok", "commits": []interface{}{commit}, "head": "abc1234", "branch": "main", "default_hash": "abc1234", "revision": "1", "more": false, "next_skip": 1, "refs_truncated": false})
	})
	mux.HandleFunc("/api/code-studio/git/diff", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{"status": "ok", "diff": "diff --git a/main.go b/main.go\n--- a/main.go\n+++ b/main.go\n@@ -1,3 +1,4 @@\n package main\n+// changed\n-old line\n"})
	})
	mux.HandleFunc("/api/code-studio/git/file", func(w http.ResponseWriter, r *http.Request) {
		path, blob := r.URL.Query().Get("path"), strings.Repeat("a", 40)
		b.mu.Lock()
		content, known := b.gitTexts[path]
		b.mu.Unlock()
		if !known {
			http.NotFound(w, r)
			return
		}
		writeJSON(w, map[string]interface{}{"status": "ok", "path": path, "ref": r.URL.Query().Get("ref"), "commit": "", "blob": blob, "index_blob": blob, "mode": "100644", "size": len(content), "content": content,
			"binary": false, "truncated": false, "missing": false, "unchanged": false, "submodule": false, "conflicted": false})
	})
	mux.HandleFunc("/api/code-studio/git/commit", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, map[string]interface{}{"status": "ok", "hash": "deadbeefcafe"})
	})
	mux.HandleFunc("/api/desktop/chat/stream", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		defer b.mu.Unlock()
		var body map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&body)
		b.chats = append(b.chats, body)
		w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
		frame, _ := json.Marshal(map[string]string{"event": "final_response", "detail": "Hier ist ein Vorschlag:\n\n```go\npackage main\n\n// # not a heading\nfunc main() {\n\tx := a * b * c\n}\n```\n\n- Punkt eins\n- Punkt *zwei*\n\n1. erstens\n2. zweitens"})
		_, _ = fmt.Fprintf(w, "data: %s\n\ndata: [DONE]\n\n", frame)
	})
	upgrader := websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	mux.HandleFunc("/api/code-studio/terminal", func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.WriteMessage(websocket.TextMessage, []byte("dev@code-studio:/workspace$ "))
		for {
			_, payload, err := conn.ReadMessage()
			if err != nil {
				return
			}
			if strings.HasPrefix(string(payload), "{") {
				continue
			}
			b.mu.Lock()
			b.inputs = append(b.inputs, string(payload))
			b.mu.Unlock()
			_ = conn.WriteMessage(websocket.TextMessage, payload)
		}
	})
	// IDE package 2b: the language server bridge, one JSON-RPC message per text frame.
	mux.HandleFunc("/api/code-studio/lsp", func(w http.ResponseWriter, r *http.Request) {
		b.mu.Lock()
		handler, socket := b.lspHandler, b.lspSocket
		b.mu.Unlock()
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		if socket != nil {
			socket(conn, r)
			return
		}
		if handler != nil {
			handler(conn, r.URL.Query().Get("lang"))
			return
		}
		_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4404, "language server not installed"), time.Now().Add(time.Second))
		_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	})
	b.registerPreview(mux, writeJSON)
	b.runs.register(mux)
	b.registerProjects(mux)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, map[string]interface{}{}) })
}

const codeStudioBrowserFixture = `
window.fixtureErrors=[];
addEventListener('error',e=>fixtureErrors.push(e.error?.stack||e.message));
addEventListener('unhandledrejection',e=>fixtureErrors.push(String(e.reason)));
const consoleError=console.error.bind(console);console.error=(...args)=>{fixtureErrors.push('console.error: '+args.map(a=>a&&a.stack?a.stack:String(a)).join(' '));consoleError(...args);};
window.fixtureReady=(async()=>{
 const words=await (await fetch('/lang/desktop/de.json')).json();
 const tr=(key,vars)=>{let s=words[key]||key;Object.entries(vars||{}).forEach(([k,v])=>{s=s.split('{{'+k+'}}').join(String(v));});return s;};
 window.i18n={t:tr};window.t=tr;
 codeStudioTest.state.bootstrap={enabled:true,builtin_apps:[{id:'code-studio',name:'Code Studio',icon:'code-studio'}],apps:[],widgets:[],shortcuts:[],desktop_files:[],settings:{'appearance.theme':'standard','windows.restore_session':false,'windows.animations':false}};
 document.body.dataset.theme='standard';document.body.dataset.animations='false';
 document.getElementById('vd-disabled').hidden=true;
 new EventSource('/code-studio-run-events').onmessage=e=>codeStudioTest.handleDesktopEvent(JSON.parse(e.data));
 await codeStudioTest.loadIconManifest();codeStudioTest.openApp('code-studio');
})();
window.csRoot=()=>document.querySelector('[data-code-studio]');
window.csState=()=>window.CodeStudioApp&&window.CodeStudioApp.state;
window.csKey=(target,init)=>{const el=target||document.activeElement||document.body;el.dispatchEvent(new KeyboardEvent('keydown',Object.assign({bubbles:true,cancelable:true},init)));};
window.csWait=(fn,ms)=>new Promise((resolve,reject)=>{const start=Date.now();const tick=()=>{let v;try{v=fn();}catch(e){}if(v)return resolve(v);if(Date.now()-start>(ms||15000))return reject(new Error('timeout waiting'));setTimeout(tick,40);};tick();});
// Menus and layout are drawn once in the next frame, however many things asked for it.
window.csFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
window.csMenuItem=(menuId,itemId,windowId)=>{const entry=codeStudioTest.state.windowMenus.get(windowId||codeStudioTest.state.windows.keys().next().value);const menu=((entry&&entry.rawMenus)||[]).find(m=>m.id===menuId);return menu&&menu.items.find(i=>i.id===itemId);};
window.csMenuAction=(menuId,itemId)=>{const item=csMenuItem(menuId,itemId);if(item&&item.action){item.action();return true;}return false;};
// The deck lies in the title bar of the window, outside the app root.
window.csDeck=target=>(target||csState()).deck.element;
window.csRunButton=target=>csDeck(target).querySelector('[data-action="run"]');
// The run on the screen: its text, what is said below it, and the run itself.
window.csRunScreen=target=>{const s=(target||csState()).runScreens?.find(x=>x.id===(target||csState()).activeTerminalItem);if(!s||!s.term)return null;const b=s.term.buffer.normal,out=[];for(let y=0;y<b.length;y++)out.push(b.getLine(y).translateToString(true));const n=s.pane.querySelector('[data-run-note]');return {text:out.join('\n').trimEnd(),note:n.hidden?'':n.innerText.replace(/\s*\n+\s*/g,' | '),run:s.run,screen:s};};
window.csView=id=>csRoot().querySelector('.cs-view[data-view="'+id+'"]');
window.csShown=element=>!!element&&element.checkVisibility({visibilityProperty:true});
window.csTab=id=>csRoot().querySelector('[data-dock-tab="'+id+'"]');
// What lies locked in this browser, opened with the key of the server and not with what the page remembers.
window.csKept={
 storage:kind=>kind==='page'?sessionStorage:localStorage,
 fetch:window.fetch.bind(window),
 key:async()=>CodeStudioSealModel.importKey(crypto,await (await csKept.fetch('/api/code-studio/drafts/key')).json()),
 async value(kind,name){const raw=csKept.storage(kind).getItem(name),text=raw&&await CodeStudioSealModel.openNote(crypto,await csKept.key(),['value',kind,name],raw);return text?JSON.parse(text):null;},
 async sessions(kind='browser'){return CodeStudioSessionNames.join(JSON.parse(csKept.storage(kind).getItem('aurago.codeStudio.workspaceSessions.v1')||'{}'),await csKept.value(kind,'aurago.codeStudio.workspaceSessions.names'));}
};
// An entry of the open menu by its label.
window.csEntry=label=>[...document.querySelectorAll('.cs-menu-item')].find(el=>el.querySelector('.cs-menu-label').textContent===label);
`

func newCodeStudioBrowser(t *testing.T) (*rod.Page, *codeStudioFixtureBackend) {
	t.Helper()
	return newCodeStudioBrowserOver(t, func(next http.Handler) http.Handler { return next })
}

// newCodeStudioBrowserOver lets a test put a server of its own in front of the fixture.
func newCodeStudioBrowserOver(t *testing.T, over func(http.Handler) http.Handler) (*rod.Page, *codeStudioFixtureBackend) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		browserSmokeUnavailable(t, "Chrome or Edge required")
	}
	html := readDesktopAssetText(t, "desktop.html")
	html = regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(html, "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<script src="/js/desktop/core/module-loader.js"></script><script src="/code-studio-shell.js"></script><script src="/code-studio-fixture.js"></script></body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	shell = shell[:cut] + `window.codeStudioTest={state,openApp,loadIconManifest,closeWindow,applyDesktopSettings,renderTaskbar,handleDesktopEvent};})();`
	// csInner(name) reaches a function inside the bundle, for the window in front.
	studio := readDesktopAssetText(t, "js/desktop/bundles/code-studio.bundle.js")
	end := strings.LastIndex(studio, "})();")
	if end < 0 {
		t.Fatal("the end of the studio's bundle was not found")
	}
	studio = studio[:end] + "window.csInner=name=>(...args)=>runOnWindow(null,()=>eval(name)(...args));" + studio[end:]
	backend := newCodeStudioFixtureBackend()
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	backend.register(mux)
	for route, source := range map[string]string{"/fixture": html, "/code-studio-shell.js": shell, "/code-studio-fixture.js": codeStudioBrowserFixture, "/js/desktop/bundles/code-studio.bundle.js": studio} {
		route, source := route, source
		mux.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) {
			if route == "/fixture" {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
			} else {
				w.Header().Set("Content-Type", "text/javascript")
			}
			fmt.Fprint(w, source)
		})
	}
	srv := httptest.NewServer(over(mux))
	t.Cleanup(srv.Close)
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true).Set("disable-gpu").Set("enable-unsafe-swiftshader") // see launchSmokeBrowser
	// A desktop computer with a mouse. A machine without one, such as a runner of CI, reports no pointer that can hover, and
	// the page then behaves as on a touch screen: tests of a finger ask for it with touch emulation.
	launch.Set("blink-settings", "primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4")
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	t.Cleanup(launch.Cleanup)
	t.Cleanup(browser.MustClose)
	// The browser closes the page: page.Close would wait for an answer when unsaved text asks before it leaves.
	page := browser.MustPage().Timeout(120 * time.Second)
	page.MustSetViewport(1440, 920, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
	return page, backend
}

func TestDesktopCodeStudioBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	backend.commitText("main.go", "package main\n\nold line\n")
	snapshot := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0644); err != nil {
				t.Fatal(err)
			}
		}
	}
	check := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Errorf("%s: eval failed: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
			return
		}
		if !result.Value.Bool() {
			t.Errorf("%s; browser errors: %s", name, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
	}
	if _, err := page.Eval(`async()=>{await csWait(()=>csRoot()&&csRoot().querySelectorAll('.cs-tree-item').length>0,20000);}`); err != nil {
		snapshot("cs-00-boot-failed")
		t.Fatalf("Code Studio did not open: %v; errors=%s; windows=%s; html=%s", err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(), page.MustEval(`()=>JSON.stringify([...codeStudioTest.state.windows.keys()])`).Str(), page.MustEval(`()=>JSON.stringify({content:(document.querySelector('.vd-window-content')||document.body).innerHTML.slice(0,600),codeStudio:typeof window.CodeStudio,terminal:typeof window.Terminal,ready:window.AuraDesktopModules.appAssetsReady('code-studio'),scripts:[...document.querySelectorAll('script[data-aurago-lazy-src]')].map(s=>s.dataset.auragoLazySrc+':'+(s.dataset.auragoLoaded||'0'))})`).Str())
	}
	snapshot("cs-01-open")
	t.Log("state:", page.MustEval(`()=>({errors:fixtureErrors,files:csState().files.length,editorType:csState().editorType,container:csState().containerStatus})`).JSON("", ""))
	check("no browser errors after open", `()=>fixtureErrors.length===0`)

	// Open a file from the tree and make sure CodeMirror mounts.
	page.MustEval(`async()=>{[...csRoot().querySelectorAll('.cs-tree-item')].find(el=>el.dataset.filePath==='/workspace/main.go').click();await csWait(()=>csRoot().querySelector('.cm-editor'),10000);}`)
	snapshot("cs-02-editor")
	check("CodeMirror editor mounted", `()=>!!csRoot().querySelector('.cm-editor') && csState().openTabs.length===1`)
	check("active file is highlighted in the tree", `()=>{const row=[...csRoot().querySelectorAll('.cs-tree-item')].find(el=>el.dataset.filePath==='/workspace/main.go');return !!row && row.classList.contains('active');}`)

	// File actions must be discoverable on hover.
	page.MustElement(`.cs-tree-item[data-file-path="/workspace/README.md"]`).MustHover()
	check("tree file actions visible on hover", `()=>{const row=csRoot().querySelector('.cs-tree-item[data-file-path="/workspace/README.md"]');return csShown(row.querySelector('.cs-file-actions .cs-file-action'));}`)
	check("the tree is one tab stop, on the open file", `()=>{const stops=[...csRoot().querySelectorAll('.cs-tree-item')].filter(row=>row.tabIndex===0);return stops.length===1&&stops[0].dataset.filePath==='/workspace/main.go';}`)

	// Typing "?" inside the editor must not open the shortcut overlay.
	page.MustEval(`()=>{csRoot().querySelector('.cm-content').focus();csKey(csRoot().querySelector('.cm-content'),{key:'?'});}`)
	check("question mark in editor does not open shortcut overlay", `()=>!document.querySelector('.cs-shortcut-overlay')`)
	page.MustEval(`()=>{document.querySelectorAll('.cs-shortcut-overlay').forEach(el=>el.remove());}`)

	// Zoom shortcuts advertised in the menus must work.
	page.MustEval(`()=>{csRoot().querySelector('.cm-content').focus();csKey(csRoot().querySelector('.cm-content'),{key:'=',ctrlKey:true});}`)
	check("Ctrl+= zooms the editor", `()=>csState().editorFontSize===14`)
	page.MustEval(`()=>{csKey(csRoot().querySelector('.cm-content'),{key:'0',ctrlKey:true});}`)
	check("Ctrl+0 resets zoom", `()=>csState().editorFontSize===13`)

	// Another font size than the standard one shows in the status bar; its menu steps and resets the zoom and stays open.
	check("the standard font size takes no room in the status bar", `()=>!csRoot().querySelector('[data-status-zoom]')`)
	page.MustEval(`()=>{csKey(csRoot().querySelector('.cm-content'),{key:'-',ctrlKey:true});}`)
	check("Ctrl+- shrinks the editor font and the status bar names the size", `()=>csState().editorFontSize===12&&csRoot().querySelector('[data-status-zoom]').textContent.includes('12')`)
	page.MustEval(`async()=>{csRoot().querySelector('[data-status-zoom]').click();await csWait(()=>csEntry(t('codeStudio.zoomOut')),3000);csEntry(t('codeStudio.zoomOut')).click();}`)
	check("the font size menu shrinks the editor font", `()=>csState().editorFontSize===11`)
	page.MustEval(`()=>{for(let i=0;i<3;i++)csEntry(t('codeStudio.zoomIn')).click();}`)
	check("the font size menu grows the editor font", `()=>csState().editorFontSize===14&&csRoot().querySelector('[data-status-zoom]').textContent.includes('14')`)
	page.MustEval(`()=>{csEntry(t('codeStudio.zoomReset')).click();}`)
	check("the font size menu resets the zoom and stays", `()=>csState().editorFontSize===13&&!!csEntry(t('codeStudio.zoomIn'))`)
	page.MustEval(`async()=>{csKey(document.activeElement,{key:'Escape'});await csWait(()=>!document.querySelector('.cs-menu'),3000);}`)
	check("the item leaves the status bar with its menu", `()=>!csRoot().querySelector('[data-status-zoom]')`)

	// Zen mode must be exitable through its own button.
	page.MustEval(`()=>{csKey(csRoot().querySelector('.cm-content'),{key:'k',ctrlKey:true});}`)
	check("Ctrl+K enters zen mode", `()=>csRoot().dataset.zen==='true'`)
	snapshot("cs-03-zen")
	page.MustEval(`()=>{csRoot().querySelector('[data-zen-exit]').click();}`)
	check("zen exit button leaves zen mode", `()=>csRoot().dataset.zen==='false' && csState().zenMode===false`)

	// The Git view takes the left dock, beside the editor over the full height.
	page.MustEval(`async()=>{csRoot().querySelector('[data-activity="git"]').click();await csWait(()=>csRoot().querySelector('[data-git-file]'),10000);}`)
	snapshot("cs-04-git")
	check("the Git view fills the left dock beside the editor", `()=>{const dock=csRoot().querySelector('.cs-dock[data-dock="left"]'),d=dock.getBoundingClientRect(),git=csRoot().querySelector('[data-git-panel]').getBoundingClientRect(),center=csRoot().querySelector('.cs-center').getBoundingClientRect();return dock.contains(csRoot().querySelector('[data-git-panel]')) && Math.abs(d.top-center.top)<1 && Math.abs(d.height-center.height)<1 && git.bottom<=d.bottom+1 && git.height>d.height-60 && d.right<=center.left;}`)
	check("the file tree gives way to the Git view", `()=>csShown(csView('git')) && !csShown(csView('files'))`)
	check("git badge shows change count", `()=>csRoot().querySelector('[data-activity="git"] .cs-rail-badge')?.textContent==='2'`)
	page.MustEval(`async()=>{csRoot().querySelector('[data-git-file]').click();await csWait(()=>csRoot().querySelector('.cs-diff-body .cm-editor'),10000);}`)
	snapshot("cs-05-diff")
	check("the comparison can be closed back to the editor", `()=>{CodeStudioApp.command('close-tab');return !csRoot().querySelector('.cs-diff') && !!csRoot().querySelector('.cs-editor .cm-editor');}`)
	page.MustEval(`()=>{csRoot().querySelector('[data-activity="git"]').click();}`)
	check("a second press on the rail closes the left dock", `()=>csRoot().dataset.left==='closed' && !csShown(csView('git'))`)

	// Agent chat renders code blocks without mangling them.
	page.MustEval(`async()=>{CodeStudioApp.command('showView',['aura']);csState().aura.conversation.mode='ask';const form=csRoot().querySelector('[data-agent-form]');form.elements.message.value='Hilf mir';form.requestSubmit();await csWait(()=>csRoot().querySelector('.cs-agent-message.agent pre code'),10000);}`)
	snapshot("cs-06-agent")
	check("agent code block keeps its lines intact", `()=>{const code=csRoot().querySelector('.cs-agent-message.agent pre code');return !!code && code.textContent.includes('x := a * b * c') && code.textContent.includes('// # not a heading') && !code.querySelector('p,h1,em,strong');}`)
	check("agent markdown lists render as lists", `()=>csRoot().querySelectorAll('.cs-agent-message.agent ul li').length===2 && csRoot().querySelectorAll('.cs-agent-message.agent ol li').length===2`)
	check("the agent takes the right dock beside the editor", `()=>{const dock=csRoot().querySelector('.cs-dock[data-dock="right"]'),d=dock.getBoundingClientRect(),center=csRoot().querySelector('.cs-center').getBoundingClientRect();return dock.contains(csRoot().querySelector('[data-agent-panel]')) && Math.abs(d.top-center.top)<1 && Math.abs(d.height-center.height)<1 && d.left>=center.right;}`)
	page.MustEval(`()=>{csDeck().querySelector('[data-command="right-dock"]').click();}`)
	check("the deck closes the right dock", `()=>csRoot().dataset.right==='closed' && !csShown(csView('aura'))`)

	// Search in files shows its own empty state and results.
	page.MustEval(`async()=>{csRoot().querySelector('[data-activity="search"]').click();const form=csRoot().querySelector('[data-search-form]');form.elements.q.value='return';form.requestSubmit();await csWait(()=>csRoot().querySelectorAll('.cs-search-result').length>0,10000);}`)
	snapshot("cs-07-search")
	check("search results found", `()=>csRoot().querySelectorAll('.cs-search-result').length>=3`)
	page.MustEval(`()=>{csRoot().querySelector('[data-activity="files"]').click();}`)
	check("the rail brings the file tree back", `()=>csShown(csRoot().querySelector('.cs-tree-item'))`)

	// Modified tabs must not close silently.
	page.MustEval(`async()=>{const view=csState().openTabs[0].view;view.dispatch({changes:{from:0,insert:'// edit\n'}});await csWait(()=>csState().openTabs[0].modified,2000);csRoot().querySelector('.cs-tab-close').click();}`)
	check("closing a modified tab asks for confirmation", `()=>!!document.querySelector('.cs-modal-backdrop') && csState().openTabs.length===1`)
	snapshot("cs-08-close-confirm")
	page.MustEval(`()=>{const cancel=document.querySelector('.cs-modal-backdrop [data-cancel]');if(cancel)cancel.click();}`)
	check("cancel keeps the tab open", `()=>csState().openTabs.length===1 && !document.querySelector('.cs-modal-backdrop')`)

	// Split editor keeps both panes editable and stays in sync.
	page.MustEval(`async()=>{[...csRoot().querySelectorAll('.cs-tree-item')].find(el=>el.dataset.filePath==='/workspace/README.md').click();await csWait(()=>csState().openTabs.length===2,10000);}`)
	page.MustEval(`()=>csMenuAction('view','split-right')`)
	snapshot("cs-09-split")
	check("split right shows two live editors", `()=>csRoot().querySelectorAll('[data-editor] .cm-editor').length===2`)
	check("split panes stay in sync", `()=>{const tab=csState().openTabs[1];const views=tab.views||[];if(views.length!==2)return false;views[0].dispatch({changes:{from:0,insert:'SYNC '}});return views[1].state.doc.toString().startsWith('SYNC ');}`)
	page.MustEval(`()=>{[...csRoot().querySelectorAll('.cs-tab')][0].click();}`)
	check("switching tabs leaves split intact", `()=>csRoot().querySelectorAll('[data-editor] .cm-editor').length===2`)
	page.MustEval(`()=>csMenuAction('view','split-right')`)
	check("split can be closed again", `()=>csRoot().querySelectorAll('[data-editor] .cm-editor').length===1`)

	// Terminal is connected and survives toggling.
	check("terminal socket connected", `()=>!!csState().ws && csState().ws.readyState===1 && csRoot().querySelector('.xterm')!==null`)
	page.MustEval(`()=>{window.keptTerminal=csRoot().querySelector('.xterm');csDeck().querySelector('[data-command="bottom-dock"]').click();window.closedBottom=csRoot().dataset.bottom;csDeck().querySelector('[data-command="bottom-dock"]').click();}`)
	check("terminal survives toggling", `()=>closedBottom==='closed' && csRoot().dataset.bottom==='open' && csShown(csView('terminal')) && csRoot().querySelector('.xterm')===keptTerminal && csState().ws.readyState===1`)

	// Run starts the file as a program of the server, with its output beside the shells.
	page.MustEval(`async()=>{csRunButton().click();await csWait(()=>csRunScreen()?.text.includes('hello from code studio')&&csRunScreen().note);}`)
	snapshot("cs-10-run")
	backend.mu.Lock()
	inputs := strings.Join(backend.inputs, "")
	execs := append([]string{}, backend.execs...)
	backend.mu.Unlock()
	if commands := backend.runs.commands(); len(execs) != 0 || inputs != "" || len(commands) != 1 || commands[0] != "go run main.go" {
		t.Errorf("the run: commands=%q, typed into a shell=%q, execs=%v", commands, inputs, execs)
	}
	check("the shell is still there beside the run", `()=>csRoot().querySelectorAll('.cs-terminal-row').length===2 && csState().terminalSessions.length===1`)

	// Unsaved changes guard the window close (Run saved the file, so dirty it again first).
	page.MustEval(`async()=>{const tab=csState().openTabs[csState().activeTabIndex];tab.view.dispatch({changes:{from:0,insert:'// dirty\n'}});await csWait(()=>tab.modified&&csRoot().querySelector('.cs-status-unsaved'),2000);}`)
	check("status bar counts unsaved files", `()=>!!csRoot().querySelector('.cs-status-unsaved')`)
	page.MustEval(`()=>{codeStudioTest.closeWindow(codeStudioTest.state.windows.keys().next().value);}`)
	page.MustEval(`async()=>{await new Promise(r=>setTimeout(r,200));}`)
	check("window close with unsaved changes asks first", `()=>codeStudioTest.state.windows.size===1 && !!document.querySelector('.cs-modal-backdrop')`)
	snapshot("cs-10-close-window")
	page.MustEval(`()=>{const cancel=document.querySelector('.cs-modal-backdrop [data-cancel]');if(cancel)cancel.click();}`)

	t.Log("final:", page.MustEval(`()=>({errors:fixtureErrors})`).JSON("", ""))
	check("no browser errors at the end", `()=>fixtureErrors.length===0`)
}
