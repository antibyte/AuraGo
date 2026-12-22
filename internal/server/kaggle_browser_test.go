package server

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/kaggle"
	"aurago/internal/notebooks"
	"aurago/ui"
	"github.com/go-rod/rod/lib/input"
)

// The real Docker smoke qualifies Python state. This fixture deliberately sends
// events before the HTTP response to exercise browser correlation deterministically.
type kaggleBrowserRuntime struct{}

func (kaggleBrowserRuntime) EnsureImage(context.Context) error { return nil }
func (kaggleBrowserRuntime) Create(_ context.Context, id string, _ config.KaggleLocalConfig, _ bool) (string, error) {
	return id, nil
}
func (kaggleBrowserRuntime) Remove(context.Context, string) error { return nil }
func (kaggleBrowserRuntime) Cleanup(context.Context) error        { return nil }
func (kaggleBrowserRuntime) CopyIn(context.Context, string, *kaggle.Service, string, []string) error {
	return nil
}
func (kaggleBrowserRuntime) Attach(ctx context.Context, _ string) (io.ReadWriteCloser, error) {
	a, b := net.Pipe()
	go func() { <-ctx.Done(); b.Close() }()
	go func() {
		defer b.Close()
		enc := json.NewEncoder(b)
		enc.Encode(map[string]any{"protocol": 1, "kind": "ready"})
		scan := bufio.NewScanner(b)
		for scan.Scan() {
			var m map[string]any
			if json.Unmarshal(scan.Bytes(), &m) != nil {
				return
			}
			if m["command"] != "execute" {
				continue
			}
			event := map[string]any{"protocol": 1, "kind": "output", "execution_id": m["execution_id"], "revision": m["revision"], "cell_id": m["cell_id"], "output_type": "stream", "content": map[string]any{"name": "stdout", "text": "42\n"}}
			enc.Encode(event)
			// A protocol-v1 oversize frame retains only the execution ID.
			enc.Encode(map[string]any{"protocol": 1, "kind": "truncated", "execution_id": m["execution_id"]})
			event["kind"] = "done"
			delete(event, "content")
			enc.Encode(event)
		}
	}()
	return a, nil
}

func TestKaggleNotebookBrowser(t *testing.T) {
	auditFile := os.Getenv("AURAGO_KAGGLE_AUDIT_URL_FILE")
	if auditFile == "" && os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 for browser verification")
	}
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	cfg.Agent.AllowFilesystemWrite = true
	cfg.Agent.AllowPython = true
	cfg.Agent.AllowNetworkRequests = true
	cfg.Docker.Enabled = true
	cfg.Kaggle = config.DefaultKaggleConfig()
	cfg.Kaggle.Enabled = true
	cfg.Kaggle.ReadOnly = false
	cfg.Kaggle.Local.Enabled = true
	cfg.Kaggle.Local.AllowExecute = true
	s := &Server{Cfg: cfg}
	b, err := s.ensureKaggleServices()
	if err != nil {
		t.Fatal(err)
	}
	defer s.closeKaggleServices()
	b.Kernels.Close()
	b.Kernels = notebooks.NewKernels(context.Background(), b.Platform, b.Documents, kaggleBrowserRuntime{})
	p, err := b.Platform.CreateProject(context.Background(), "Browser fixture")
	if err != nil {
		t.Fatal(err)
	}
	raw := `{"nbformat":4,"nbformat_minor":5,"metadata":{"vendor":{"preserve":true}},"cells":[{"id":"one","cell_type":"code","source":"answer = 40","metadata":{},"outputs":[{"output_type":"display_data","metadata":{},"data":{"text/html":"<table><tr><td>Safe table</td></tr></table><script>fetch('/attack')</script><img src='/attack' onerror='parent.pwned=true'>","application/javascript":"fetch('/attack')"}}],"execution_count":null},{"id":"two","cell_type":"code","source":"print(answer + 2)","metadata":{},"outputs":[],"execution_count":null},{"id":"md","cell_type":"markdown","source":"![a](attachment:a.png)","metadata":{},"attachments":{"a.png":{"image/png":"eA=="}}}]}`
	if _, err = b.Documents.Save(context.Background(), p.ID, "fixture.ipynb", "*", []byte(raw)); err != nil {
		t.Fatal(err)
	}
	translations, err := ui.Content.ReadFile("lang/kaggle/de.json")
	if err != nil {
		t.Fatal(err)
	}
	assets := kaggleAppAssets(t)
	var attacks atomic.Int32
	mux := http.NewServeMux()
	mux.HandleFunc("/attack", func(w http.ResponseWriter, r *http.Request) { attacks.Add(1); w.WriteHeader(204) })
	mux.HandleFunc("/api/kaggle/", func(w http.ResponseWriter, r *http.Request) {
		// Manual review offers synthetic search results, never a provider call.
		if auditFile != "" {
			switch r.URL.Path {
			case "/api/kaggle/status":
				status := b.Platform.Status()
				status["configured"] = true
				kaggleJSON(w, 200, status)
				return
			case "/api/kaggle/test":
				kaggleJSON(w, 200, map[string]string{"account": "local-review-fixture"})
				return
			case "/api/kaggle/quotas":
				kaggleJSON(w, 200, map[string]any{"notebooks": map[string]int{"cpuHoursRemaining": 30}})
				return
			case "/api/kaggle/operations":
				var request kaggle.Request
				if !decodeKaggle(w, r, &request) {
					return
				}
				op, err := kaggle.Lookup(request.Domain, request.Operation)
				if err != nil || op.Grant != "read" {
					kaggleJSON(w, 403, map[string]string{"error": "Remote mutations are disabled in this local fixture"})
					return
				}
				if request.Operation == "get_kernel" {
					kaggleJSON(w, 200, map[string]any{"data": map[string]any{"blob": map[string]string{"source": raw}}})
					return
				}
				item := map[string]any{"title": "Iris flowers", "ref": "review/iris", "subtitle": "Synthetic local review data", "description": "Local fixture. External text stays inert: <script>alert(1)</script>"}
				lists := map[string]string{"list_datasets": "datasets", "list_models": "models", "list_kernels": "kernels", "list_competitions": "competitions"}
				if key := lists[request.Operation]; key != "" {
					kaggleJSON(w, 200, map[string]any{"data": map[string]any{key: []any{item}}})
					return
				}
				kaggleJSON(w, 200, map[string]any{"data": item})
				return
			}
		}
		if r.URL.Path == "/api/kaggle/runtime" && r.Method == "POST" {
			body, _ := io.ReadAll(r.Body)
			r.Body = io.NopCloser(strings.NewReader(string(body)))
			if strings.Contains(string(body), `"operation":"start"`) || strings.Contains(string(body), `"operation":"execute"`) || strings.Contains(string(body), `"operation":"restart"`) {
				record := httptest.NewRecorder()
				s.handleKaggle(record, r)
				time.Sleep(650 * time.Millisecond)
				for k, values := range record.Header() {
					w.Header()[k] = values
				}
				w.WriteHeader(record.Code)
				w.Write(record.Body.Bytes())
				return
			}
		}
		s.handleKaggle(w, r)
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><html lang="de"><meta charset="utf-8"><style>body{margin:0;background:#0d1420;color:#e8edf5}.host{height:760px;width:940px;margin:12px;display:inline-block;vertical-align:top}#b{width:360px}</style><body data-theme="standard"><div class="host" id="a"></div><div class="host" id="b"></div><script>window.I18N=%s;window.errors=[];window.addEventListener('error',e=>errors.push(e.message));window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));window.pwned=false;window.q=sel=>document.querySelector(sel);</script>%s<script>const ctx={t:k=>I18N[k]||k};KaggleApp.render(document.getElementById('a'),'a',ctx);KaggleApp.render(document.getElementById('b'),'b',ctx);</script></html>`, translations, assets)
	})
	mux.HandleFunc("/review", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;background:#0d1420;color:#e8edf5}header{padding:8px;color:#cbd5e1;font:12px system-ui}header a{color:#7dd3fc;margin:0 10px}.host{height:calc(100vh - 38px);width:100%%;max-width:100%%}body.narrow .host{width:390px}body[data-theme=fruity]{background:#edf0f5}</style><body><header>Lokale UI-Prüfung · keine Kaggle-Verbindung <a href="?theme=standard">Standard</a><a href="?theme=fruity">Fruity</a><a href="?theme=standard&narrow=1">Schmal</a></header><div class="host" id="a"></div><script>window.I18N=%s;const query=new URLSearchParams(location.search);document.body.dataset.theme=query.get('theme')==='fruity'?'fruity':'standard';document.body.classList.toggle('narrow',query.has('narrow'));window.errors=[];window.addEventListener('error',e=>errors.push(e.message));window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));</script>%s<script>KaggleApp.render(document.getElementById('a'),'review',{t:k=>I18N[k]||k});</script></html>`, translations, assets)
	})
	mux.Handle("/", http.FileServer(http.FS(ui.Content.FS)))
	origin := httptest.NewServer(mux)
	defer origin.Close()
	// Opt-in manual review uses the same real UI and local services as this test.
	// It never contacts Kaggle and stops after the reviewer writes <file>.stop.
	if auditFile != "" {
		if err := os.WriteFile(auditFile, []byte(origin.URL+"/review"), 0600); err != nil {
			t.Fatal(err)
		}
		deadline := time.NewTimer(30 * time.Minute)
		defer deadline.Stop()
		tick := time.NewTicker(time.Second)
		defer tick.Stop()
		for {
			select {
			case <-deadline.C:
				t.Fatal("manual review deadline reached")
			case <-tick.C:
				if _, err := os.Stat(auditFile + ".stop"); err == nil {
					return
				}
			}
		}
	}
	browser := personalRadioBrowser(t)
	page := browser.MustPage().Timeout(90 * time.Second)
	defer page.Close()
	page.MustNavigate(origin.URL + "/fixture").MustWaitLoad()
	// Both windows open the project through the rail; the narrow one has its navigation at the bottom.
	for _, step := range []struct{ click, ready string }{
		{`.kg-nav[data-page="projects"]`, `.kg-project .kg-card-open`},
		{`.kg-project .kg-card-open`, `.kg-file[data-file="fixture.ipynb"] .kg-file-open`},
	} {
		page.MustWait(`sel=>document.querySelectorAll(sel).length===2`, step.click)
		page.MustEval(`sel=>document.querySelectorAll(sel).forEach(node=>node.click())`, step.click)
		page.MustWait(`sel=>document.querySelectorAll(sel).length===2`, step.ready)
	}
	if !page.MustEval(`()=>getComputedStyle(q('#b .kg-rail')).flexDirection==='row'`).Bool() {
		t.Fatal("narrow window does not use horizontal navigation")
	}
	// Invalid and conflicting creation keeps the dialog open; a taken name gets a free one proposed.
	page.MustEval(`()=>{const button=q('#a [data-action="new_notebook"]');button.focus();button.click();q('#a [data-action="dialog_submit"]').click();}`)
	page.MustWait(`()=>q('#a dialog[open] .kg-field-error')?.textContent===I18N['kaggle.required']`)
	if !page.MustEval(`()=>{const d=q('#a dialog');return document.activeElement===d.querySelector('input')&&document.getElementById(d.getAttribute('aria-labelledby')).textContent===I18N['kaggle.new_notebook']}`).Bool() {
		t.Fatal("creation dialog lost its accessible name or invalid field focus")
	}
	page.MustElement("#a dialog input").MustInput("fixture.ipynb")
	page.MustEval(`()=>q('#a [data-action="dialog_submit"]').click()`)
	page.MustWait(`()=>q('#a dialog[open] .kg-dialog-error')?.textContent===I18N['kaggle.notebook_exists'].replace('{0}','fixture.ipynb')`)
	if got := page.MustElement("#a dialog input").MustProperty("value").Str(); got != "fixture-2" {
		t.Fatal("no free name proposed for a taken one:", got)
	}
	page.MustEval(`()=>q('#a [data-action="dialog_cancel"]').click()`)
	if !page.MustEval(`()=>document.activeElement===q('#a [data-action="new_notebook"]')`).Bool() {
		t.Fatal("dialog close lost the originating keyboard focus")
	}
	page.MustElement("#a .kg-file-open").MustClick()
	page.MustElement("#b .kg-file-open").MustClick()
	// Text cells are rendered; only the two code cells of each window are editors.
	page.MustWait(`()=>document.querySelectorAll('.cm-editor').length===4&&document.querySelectorAll('.kg-html-output').length===2`)
	if !page.MustEval(`()=>[...document.querySelectorAll('.cm-content')].every(e=>e.getAttribute('aria-label'))`).Bool() {
		t.Fatal("notebook editors have no accessible cell labels")
	}
	if !page.MustEval(`()=>[...document.querySelectorAll('.kg-html-output')].every(f=>f.getAttribute('sandbox')===''&&!f.srcdoc.includes('<script')&&!f.srcdoc.includes('onerror'))&&!window.pwned`).Bool() {
		t.Fatal("active notebook HTML")
	}
	if attacks.Load() != 0 {
		t.Fatal("notebook external content executed")
	}
	// A real CodeMirror edit, conditional save, and a stale second window.
	page.MustElement("#a .cm-content").MustKeyActions().Press(input.ControlLeft).Type(input.KeyA).Release(input.ControlLeft).MustDo()
	page.MustElement("#a .cm-content").MustInput("answer = 41")
	page.MustElement(`#a [data-action="save"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-state').textContent===I18N['kaggle.saved']`)
	page.MustElement("#b .cm-content").MustKeyActions().Press(input.ControlLeft).Type(input.KeyA).Release(input.ControlLeft).MustDo()
	page.MustElement("#b .cm-content").MustInput("answer = 99")
	page.MustEval(`()=>q('#b [data-action="save"]').click()`)
	page.MustWait(`()=>document.querySelector('#b .kg-nb-conflict:not([hidden])')?.textContent.includes(I18N['kaggle.nb_conflict'])`)
	if !page.MustEval(`()=>Object.keys(localStorage).some(k=>k.startsWith('aurago.kaggle.draft.')&&JSON.parse(localStorage[k]).dirty)`).Bool() {
		t.Fatal("conflicting draft lost")
	}
	// Both ways out of the conflict: drop the own changes, or save them over the newer version.
	page.MustEval(`()=>q('#b [data-action="conflict_load"]').click()`)
	page.MustElement(`dialog[open] [data-action="conflict_load_confirm"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#b .kg-nb-conflict').hidden&&document.querySelector('#b .cm-content').textContent.includes('answer = 41')`)
	if !page.MustEval(`()=>!Object.keys(localStorage).some(k=>k.startsWith('aurago.kaggle.draft.'))`).Bool() {
		t.Fatal("dropped draft still stored")
	}
	stale := func(window, text string) {
		page.MustElement(window + " .cm-content").MustKeyActions().Press(input.ControlLeft).Type(input.KeyA).Release(input.ControlLeft).MustDo()
		page.MustElement(window + " .cm-content").MustInput(text)
		page.MustEval(`w=>q(w+' [data-action="save"]').click()`, window)
	}
	stale("#b", "answer = 40")
	page.MustWait(`()=>document.querySelector('#b .kg-state').textContent===I18N['kaggle.saved']&&document.querySelector('#b .kg-savestate').dataset.dirty==='false'`)
	stale("#a", "answer = 41")
	page.MustWait(`()=>!!document.querySelector('#a .kg-nb-conflict:not([hidden])')`)
	page.MustElement(`#a [data-action="conflict_keep"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-nb-conflict').hidden&&document.querySelector('#a .kg-savestate').dataset.dirty==='false'`)
	if doc, err := b.Documents.Load(p.ID, "fixture.ipynb"); err != nil || !strings.Contains(string(doc.Content), "answer = 41") {
		t.Fatal("kept version is not the saved one", err)
	}
	// The ready/output events arrive before their POST responses.
	page.MustElement(`#a [data-action="local"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-state').textContent===I18N['kaggle.kernel_ready']`)
	page.MustElement(`#a [data-action="run_cell"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-outputs').textContent.includes('42')`)
	page.MustWait(`()=>document.querySelector('#a .kg-outputs').textContent.includes(I18N['kaggle.output_limited'])`)
	page.MustElement(`#a [data-action="restart"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-state').textContent.includes(I18N['kaggle.state_lost'])&&document.querySelector('#a .kg-state').textContent.includes(I18N['kaggle.kernel_ready'])`)
	page.MustElement(`#a [data-action="run_cell"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-outputs').textContent.includes('42')`)
	page.MustElement(`#a [data-action="save"]`).MustClick()
	page.MustWait(`()=>document.querySelector('#a .kg-state').textContent===I18N['kaggle.saved']`)
	for _, theme := range []string{"standard", "fruity"} {
		page.MustEval(`theme=>document.body.dataset.theme=theme`, theme)
		if !page.MustEval(`()=>q('#b .kg-app').scrollWidth<=q('#b .kg-app').clientWidth+1&&q('#b .kg-nb-scroll').scrollWidth<=q('#b .kg-nb-scroll').clientWidth+1`).Bool() {
			t.Fatal(theme, "horizontal overflow")
		}
		if dir := os.Getenv("AURAGO_KAGGLE_SCREENSHOTS"); dir != "" {
			os.MkdirAll(dir, 0700)
			page.MustScreenshot(filepath.Join(dir, "kaggle-"+theme+".png"))
		}
	}
	page.MustEval(`()=>{KaggleApp.dispose('a');KaggleApp.dispose('b');}`)
	page.MustWait(`()=>document.querySelectorAll('dialog[open]').length===0`)
	if got := page.MustEval(`()=>JSON.stringify(window.errors)`).Str(); got != "[]" {
		t.Fatal("browser errors", got)
	}
	doc, err := b.Documents.Load(p.ID, "fixture.ipynb")
	if err != nil || !strings.Contains(string(doc.Content), "vendor") || !strings.Contains(string(doc.Content), "attachments") || strings.Contains(string(doc.Content), "answer = 99") {
		t.Fatal("notebook preservation/conflict failed", err)
	}
	active := 0
	for _, session := range b.Kernels.List() {
		if session.Status == "idle" {
			active++
		} else if session.Status != "stopped" {
			t.Fatal("unexpected kernel state", session.Status)
		}
	}
	if active != 1 {
		t.Fatal("closing window stopped or duplicated kernel")
	}
}
