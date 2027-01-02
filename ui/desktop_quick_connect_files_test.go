package ui

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// qcFilesFixture is the Files tab's server: the device list and the
// /api/desktop/sftp/* contract over an in-memory tree. Names steer it:
// "slow*" pauses the upload in the middle, "hold*" pauses before the answer
// (both until release), "denied*" answers remote_permission_denied and
// "race*" answers destination_exists although no listing shows the file.
type qcFilesFixture struct {
	mu      sync.Mutex
	trees   map[string]map[string][]qcFilesEntry // device + "|" + root
	uploads []qcFilesUpload
	arrived []string // slow uploads that have reached the server
	aborted []string
	posts   []map[string]any
	lists   []string
	gates   map[string]chan struct{}
	noRoots bool
}

type qcFilesEntry struct {
	Name    string `json:"name"`
	Size    int64  `json:"size"`
	IsDir   bool   `json:"is_dir"`
	Mode    string `json:"mode"`
	ModTime string `json:"mod_time"`
	IsLink  bool   `json:"is_link,omitempty"`
}

type qcFilesUpload struct {
	Query  string            `json:"query"`
	Order  []string          `json:"order"`
	Fields map[string]string `json:"fields"`
	Size   int64             `json:"size"`
	Status int               `json:"status"`
}

const qcFilesUploadMax = 24 << 20

func qcDir(name string) qcFilesEntry {
	return qcFilesEntry{Name: name, IsDir: true, Mode: "drwxr-xr-x", ModTime: "2026-12-20T09:15:00Z"}
}

// qcLink marks a listing entry as a symbolic link; size and kind stay the target's.
func qcLink(entry qcFilesEntry) qcFilesEntry {
	entry.IsLink, entry.Mode = true, "Lrwxrwxrwx"
	return entry
}

func qcFile(name string, size int64) qcFilesEntry {
	return qcFilesEntry{Name: name, Size: size, Mode: "-rw-r--r--", ModTime: "2026-12-21T17:40:00Z"}
}

func newQCFilesFixture() *qcFilesFixture {
	f := &qcFilesFixture{trees: map[string]map[string][]qcFilesEntry{}, gates: map[string]chan struct{}{}}
	for _, device := range []string{"ssh-lab", "ssh-two"} {
		f.trees[device+"|home"] = map[string][]qcFilesEntry{
			"/":         {qcDir("dev"), qcDir("etc"), qcDir("projects"), qcFile("notes.txt", 2048), qcFile("report.pdf", 734003), qcFile("todo.md", 512)},
			"/dev":      {qcFile("main.go", 4096)},
			"/etc":      {qcFile("local.conf", 128)},
			"/projects": {qcFile("plan.md", 900)},
		}
		f.trees[device+"|filesystem"] = map[string][]qcFilesEntry{
			"/":        {qcDir("etc"), qcDir("home"), qcDir("root"), qcDir("srv"), qcDir("var")},
			"/var":     {qcDir("log"), qcDir("tmp")},
			"/var/log": {qcFile("auth.log", 182044), qcFile("syslog", 2410776)},
			"/srv":     {},
		}
	}
	return f
}

func (f *qcFilesFixture) gate(name string) chan struct{} {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.gates[name] == nil {
		f.gates[name] = make(chan struct{})
	}
	return f.gates[name]
}

// givenUp releases the paused uploads and waits until the server has found
// count of them broken off: it only notices when it reads on.
func (f *qcFilesFixture) givenUp(t *testing.T, count int, names ...string) {
	t.Helper()
	for _, name := range names {
		f.release(name)
	}
	deadline := time.Now().Add(10 * time.Second)
	for {
		f.mu.Lock()
		aborted, completed := len(f.aborted), len(f.uploads)
		f.mu.Unlock()
		if aborted == count && completed == 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("aborted=%d completed=%d, want %d aborted uploads and nothing else sent", aborted, completed, count)
		}
		time.Sleep(20 * time.Millisecond)
	}
}

// release lets a paused upload of name continue.
func (f *qcFilesFixture) release(name string) {
	gate := f.gate(name)
	f.mu.Lock()
	defer f.mu.Unlock()
	select {
	case <-gate:
	default:
		close(gate)
	}
}

func (f *qcFilesFixture) rearm(names ...string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, name := range names {
		delete(f.gates, name)
	}
}

func (f *qcFilesFixture) reply(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func (f *qcFilesFixture) fail(w http.ResponseWriter, status int, code string) {
	f.reply(w, status, map[string]any{"error": "server text for " + code, "code": code})
}

func qcRootName(root string) string {
	if root == "filesystem" {
		return root
	}
	return "home"
}

func (f *qcFilesFixture) find(device, root, file string) (qcFilesEntry, bool) {
	for _, entry := range f.trees[device+"|"+qcRootName(root)][path.Dir(file)] {
		if entry.Name == path.Base(file) {
			return entry, true
		}
	}
	return qcFilesEntry{}, false
}

func (f *qcFilesFixture) put(device, root, file string, entry qcFilesEntry) {
	tree := f.trees[device+"|"+qcRootName(root)]
	dir := path.Dir(file)
	entry.Name = path.Base(file)
	for i := range tree[dir] {
		if tree[dir][i].Name == entry.Name {
			tree[dir][i] = entry
			return
		}
	}
	tree[dir] = append(tree[dir], entry)
}

func (f *qcFilesFixture) drop(device, root, file string) {
	tree := f.trees[device+"|"+qcRootName(root)]
	dir := path.Dir(file)
	for i := range tree[dir] {
		if tree[dir][i].Name == path.Base(file) {
			tree[dir] = append(tree[dir][:i:i], tree[dir][i+1:]...)
			return
		}
	}
}

func (f *qcFilesFixture) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/desktop/integrations/devices":
		device := func(id, name, address string) map[string]any {
			return map[string]any{"id": id, "name": name, "type": "server", "protocol": "ssh", "quick_connect": true, "ip_address": address, "port": 22}
		}
		f.reply(w, 200, map[string]any{"devices": []any{device("ssh-lab", "SSH lab", "192.0.2.10"), device("ssh-two", "Build server", "192.0.2.20")}})
	case "/api/desktop/integrations/credentials":
		f.reply(w, 200, []any{})
	case "/api/desktop/sftp/list":
		f.list(w, r)
	case "/api/desktop/sftp/upload":
		f.upload(w, r)
	default:
		f.mutate(w, r)
	}
}

func (f *qcFilesFixture) list(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	dir, root := query.Get("path"), qcRootName(query.Get("root"))
	f.mu.Lock()
	defer f.mu.Unlock()
	f.lists = append(f.lists, r.URL.RawQuery)
	switch {
	case root == "filesystem" && dir == "/etc":
		f.fail(w, 403, "remote_path_blocked")
		return
	case root == "filesystem" && dir == "/root":
		f.fail(w, 403, "remote_permission_denied")
		return
	case root == "filesystem" && dir == "/home":
		f.reply(w, 502, map[string]any{"error": "connection lost"})
		return
	}
	entries, ok := f.trees[query.Get("device_id")+"|"+root][dir]
	if !ok {
		f.fail(w, 404, "remote_not_found")
		return
	}
	label := "~"
	if root == "filesystem" {
		label = "/"
	}
	body := map[string]any{"entries": entries, "backend": "sftp", "root_label": label, "path": dir}
	if !f.noRoots {
		body["root"], body["roots"], body["upload_max_bytes"] = root, []string{"home", "filesystem"}, qcFilesUploadMax
	}
	f.reply(w, 200, body)
}

func (f *qcFilesFixture) upload(w http.ResponseWriter, r *http.Request) {
	reader, err := r.MultipartReader()
	if err != nil {
		f.reply(w, 400, map[string]any{"error": err.Error()})
		return
	}
	record := qcFilesUpload{Query: r.URL.RawQuery, Fields: map[string]string{}}
	var name string
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			f.abort(name)
			return
		}
		record.Order = append(record.Order, part.FormName())
		if part.FormName() != "file" {
			value, _ := io.ReadAll(part)
			record.Fields[part.FormName()] = string(value)
			continue
		}
		name = path.Base(record.Fields["remote_path"])
		if strings.HasPrefix(name, "slow") {
			f.mu.Lock()
			f.arrived = append(f.arrived, name)
			f.mu.Unlock()
			first, err := io.CopyN(io.Discard, part, 1<<20)
			record.Size += first
			if err != nil {
				f.abort(name)
				return
			}
			if !f.wait(r, name) {
				return
			}
		}
		rest, err := io.Copy(io.Discard, part)
		record.Size += rest
		if err != nil {
			f.abort(name)
			return
		}
	}
	if strings.HasPrefix(name, "hold") && !f.wait(r, name) {
		return
	}
	if strings.HasPrefix(name, "slow") && f.gone(r, name) {
		return
	}
	device, root, target := record.Fields["device_id"], record.Fields["root"], record.Fields["remote_path"]
	f.mu.Lock()
	defer f.mu.Unlock()
	_, exists := f.find(device, root, target)
	switch {
	case strings.HasPrefix(name, "denied"):
		record.Status = 403
		f.fail(w, 403, "remote_permission_denied")
	case record.Fields["overwrite"] != "true" && (exists || strings.HasPrefix(name, "race")):
		record.Status = 409
		f.fail(w, 409, "destination_exists")
	default:
		record.Status = 200
		f.put(device, root, target, qcFile(name, record.Size))
		f.reply(w, 200, map[string]any{"status": "ok"})
	}
	f.uploads = append(f.uploads, record)
}

// wait blocks until release(name); false when the browser gave the upload up.
func (f *qcFilesFixture) wait(r *http.Request, name string) bool {
	select {
	case <-f.gate(name):
		return true
	case <-r.Context().Done():
		f.abort(name)
	case <-time.After(40 * time.Second):
	}
	return false
}

// gone reports whether the browser gave up an upload that had arrived in full:
// Linux buffers a whole paused file, so reading on finds nothing missing.
func (f *qcFilesFixture) gone(r *http.Request, name string) bool {
	select {
	case <-r.Context().Done():
		f.abort(name)
		return true
	case <-time.After(250 * time.Millisecond):
		return false
	}
}

func (f *qcFilesFixture) abort(name string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.aborted = append(f.aborted, name)
}

func (f *qcFilesFixture) mutate(w http.ResponseWriter, r *http.Request) {
	op := path.Base(r.URL.Path)
	body := map[string]any{}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		f.reply(w, 400, map[string]any{"error": err.Error()})
		return
	}
	body["op"], body["query"] = op, r.URL.RawQuery
	f.mu.Lock()
	defer f.mu.Unlock()
	f.posts = append(f.posts, body)
	text := func(key string) string { value, _ := body[key].(string); return value }
	device, root := text("device_id"), text("root")
	switch op {
	case "rename", "copy", "move":
		from, to := text("src_path"), text("dst_path")
		if op == "rename" {
			from, to = text("old_path"), text("new_path")
		}
		source, ok := f.find(device, root, from)
		if !ok {
			f.fail(w, 404, "remote_not_found")
			return
		}
		if existing, found := f.find(device, root, to); found {
			if existing.IsDir {
				f.fail(w, 409, "destination_is_directory")
				return
			}
			if body["overwrite"] != true || source.IsDir {
				f.fail(w, 409, "destination_exists")
				return
			}
		}
		// "race*" destinations appear between the dialog's look and the write.
		if strings.HasPrefix(path.Base(to), "race") && body["overwrite"] != true {
			f.fail(w, 409, "destination_exists")
			return
		}
		f.put(device, root, to, source)
		if op != "copy" {
			f.drop(device, root, from)
		}
	case "mkdir":
		f.put(device, root, text("path"), qcDir(""))
	case "delete":
		f.drop(device, root, text("path"))
	default:
		http.NotFound(w, r)
		return
	}
	f.reply(w, 200, map[string]any{"status": "ok"})
}

func (f *qcFilesFixture) uploadsOf(name string) []qcFilesUpload {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []qcFilesUpload
	for _, upload := range f.uploads {
		if path.Base(upload.Fields["remote_path"]) == name {
			out = append(out, upload)
		}
	}
	return out
}

func (f *qcFilesFixture) uploadedNames() string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var names []string
	for _, upload := range f.uploads {
		names = append(names, path.Base(upload.Fields["remote_path"]))
	}
	sort.Strings(names)
	return strings.Join(names, ",")
}

func (f *qcFilesFixture) postsOf(op string) []map[string]any {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []map[string]any
	for _, post := range f.posts {
		if post["op"] == op {
			out = append(out, post)
		}
	}
	return out
}

func (f *qcFilesFixture) reset() {
	f.mu.Lock()
	defer f.mu.Unlock()
	fresh := newQCFilesFixture()
	f.trees, f.uploads, f.arrived, f.aborted, f.posts, f.lists, f.gates = fresh.trees, nil, nil, nil, nil, nil, map[string]chan struct{}{}
}

// qcFilesPageHelpers drive the real desktop: q* work inside the newest Quick Connect window.
const qcFilesPageHelpers = `()=>{
	window.targetSessionSockets=[];
	window.WebSocket=class extends EventTarget{static OPEN=1;constructor(url){super();this.url=String(url);this.readyState=1;targetSessionSockets.push(this);}send(){}close(){this.readyState=3;this.onclose&&this.onclose();}};
	window.Terminal=class{constructor(){this.cols=80;this.rows=24;this.options={};}attachCustomKeyEventHandler(){}hasSelection(){return false;}loadAddon(){}open(){}onData(){return {dispose(){}};}onResize(){return {dispose(){}};}write(){}focus(){}dispose(){}};
	window.FitAddon={FitAddon:class{fit(){}}};
	const qc=window.qc={};
	qc.win=()=>[...document.querySelectorAll('.vd-window[data-app-id="quick-connect"]')].pop();
	qc.q=s=>qc.win()?.querySelector(s);
	qc.all=s=>[...(qc.win()?.querySelectorAll(s)||[])];
	qc.wait=async(predicate,what,timeout=8000)=>{const end=Date.now()+timeout;for(;;){let value;try{value=predicate();}catch(_){}if(value)return value;if(Date.now()>end)throw Error('timeout: '+what+' | '+(qc.q('.vd-qc-terminal-area')?.innerText||'').slice(0,600)+' | '+fixtureErrors.join(';'));await new Promise(r=>setTimeout(r,10));}};
	qc.sleep=ms=>new Promise(r=>setTimeout(r,ms));
	// A cancelled request that never left the browser is nothing the server can see broken off.
	qc.arrived=async name=>{for(const end=Date.now()+8000;;await qc.sleep(20)){if((await (await fetch('/qc-fixture/arrived')).json()).names?.includes(name))return;if(Date.now()>end)throw Error('timeout: '+name+' at the server');}};
	qc.names=()=>qc.all('.vd-qc-sftp-row').map(row=>row.dataset.name).join(',');
	qc.crumbs=()=>(qc.q('[data-sftp-breadcrumb]')?.textContent||'').replace(/\s+/g,'');
	qc.row=name=>qc.all('.vd-qc-sftp-row').find(row=>row.dataset.name===name);
	qc.open=name=>qc.row(name).dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
	qc.root=id=>qc.q('[data-sftp-root="'+id+'"]').click();
	qc.up=()=>qc.q('.vd-qc-sftp-back');
	qc.note=()=>qc.q('.vd-qc-notify')?.textContent||'';
	qc.clearNote=()=>qc.q('.vd-qc-notify')?.remove();
	qc.dialog=()=>qc.q('.vd-qc-confirm');
	qc.answer=action=>qc.dialog().querySelector('[data-action="'+action+'"]').click();
	qc.buttons=()=>[...qc.dialog().querySelectorAll('.vd-qc-confirm-actions button')].map(b=>b.dataset.action).join(',');
	qc.tab=name=>qc.q('.vd-qc-tab[data-tab="'+name+'"]').click();
	qc.connect=async id=>{await qc.wait(()=>qc.q('[data-device-id="'+id+'"]'),'device '+id);qc.q('[data-device-id="'+id+'"]').click();await qc.wait(()=>!qc.dialog()||true,'');if(qc.dialog())qc.answer('ok');await qc.wait(()=>qc.q('[data-qc-session-name]').textContent&&!qc.q('[data-qc-tabs]').hidden,'session '+id);};
	qc.files=async()=>{qc.tab('files');await qc.wait(()=>qc.q('[data-sftp-breadcrumb] .vd-qc-sftp-crumb')&&!qc.q('.vd-qc-sftp-loading'),'listing');};
	qc.file=(name,size)=>new File([new Uint8Array(size)],name);
	qc.pick=list=>{const input=qc.q('[data-sftp-file-input]'),data=new DataTransfer();list.forEach(([name,size])=>data.items.add(qc.file(name,size)));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));};
	qc.rows=()=>qc.all('.vd-qc-upload').map(row=>({name:row.querySelector('.vd-qc-upload-name').textContent,state:row.dataset.state,text:row.querySelector('.vd-qc-upload-state').textContent,error:row.querySelector('.vd-qc-upload-error').textContent,now:Number(row.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'))}));
	qc.upload=name=>qc.rows().find(row=>row.name===name);
	qc.state=name=>qc.upload(name)?.state;
	qc.count=()=>qc.q('.vd-qc-uploads-count')?.textContent||'';
	qc.strip=()=>{const strip=qc.q('[data-qc-uploads]');return !!strip&&!strip.hidden;};
	qc.live=()=>qc.q('[data-qc-uploads] [role="status"]')?.textContent||'';
	qc.menu=(name)=>{auditTest.state.contextMenu?.remove();qc.row(name).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:200}));return [...document.querySelectorAll('.vd-context-menu .vd-context-label')].map(n=>n.textContent);};
	qc.act=(name,key)=>{qc.menu(name);const label=t(key);const item=[...document.querySelectorAll('.vd-context-menu .vd-context-item')].find(b=>b.querySelector('.vd-context-label')?.textContent===label);item.click();};
	qc.prompt=async value=>{const modal=await qc.wait(()=>document.querySelector('.vd-modal input.vd-modal-input')?.closest('.vd-modal'),'prompt');modal.querySelector('input').value=value;modal.querySelector('[type="submit"]').click();};
}`

func newQCFilesPage(t *testing.T, fixture *qcFilesFixture) *rod.Page {
	t.Helper()
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/integrations/devices":     fixture,
		"/api/desktop/integrations/credentials": fixture,
		"/api/desktop/sftp/":                    fixture,
		"/qc-fixture/arrived": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			fixture.mu.Lock()
			defer fixture.mu.Unlock()
			fixture.reply(w, 200, map[string]any{"names": fixture.arrived})
		}),
	})
	// One page serves all subtests, among them uploads that are paced on purpose.
	page = page.CancelTimeout().Timeout(4 * time.Minute)
	page.MustWait(`()=>!!window.QuickConnectSerial?.create&&!!window.QuickConnectFilesPanel`)
	page.MustEval(qcFilesPageHelpers)
	page.MustEval(`async()=>{auditTest.openApp('quick-connect');await qc.wait(()=>qc.q('[data-device-id="ssh-lab"]'),'device list');}`)
	return page
}

// qcFresh opens a new Quick Connect window on the Files tab of ssh-lab.
func qcFresh(t *testing.T, page *rod.Page, fixture *qcFilesFixture) {
	t.Helper()
	page.MustEval(`async()=>{
		for(const win of [...auditTest.state.windows.values()].filter(w=>w.appId==='quick-connect')){win.beforeClose=null;await auditTest.closeWindow(win.id);}
		await qc.wait(()=>!qc.win(),'old window gone');
		document.querySelectorAll('.vd-modal-backdrop,.vd-toast,.vd-context-menu').forEach(n=>n.remove());
	}`)
	fixture.reset()
	page.MustEval(`async()=>{auditTest.openApp('quick-connect');await qc.connect('ssh-lab');await qc.files();}`)
}

// qcAddLinks adds entries to the shown home folder and lists it again.
func qcAddLinks(t *testing.T, page *rod.Page, fixture *qcFilesFixture, entries ...qcFilesEntry) {
	t.Helper()
	fixture.mu.Lock()
	fixture.trees["ssh-lab|home"]["/"] = append(fixture.trees["ssh-lab|home"]["/"], entries...)
	fixture.mu.Unlock()
	page.MustEval(`async name=>{qc.open('projects');await qc.wait(()=>qc.row('plan.md'),'projects');qc.up().click();await qc.wait(()=>qc.row(name),'links listed');}`, entries[0].Name)
}

func qcCheck(t *testing.T, result map[string]any, want map[string]any) {
	t.Helper()
	for key, expected := range want {
		got, _ := json.Marshal(result[key])
		wanted, _ := json.Marshal(expected)
		if string(got) != string(wanted) {
			t.Errorf("%s = %s, want %s", key, got, wanted)
		}
	}
}

func qcRun(t *testing.T, page *rod.Page, script string) map[string]any {
	t.Helper()
	value, err := page.Eval(script)
	if err != nil {
		t.Fatalf("browser script: %v", err)
	}
	var out map[string]any
	if err := json.Unmarshal([]byte(value.Value.JSON("", "")), &out); err != nil {
		t.Fatalf("decode result: %v", err)
	}
	return out
}

func TestDesktopQuickConnectFilesBrowser(t *testing.T) {
	fixture := newQCFilesFixture()
	page := newQCFilesPage(t, fixture)
	defer page.Close()

	t.Run("root switch and remembered folder", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			out.homeCrumbs=qc.crumbs();out.upDisabledAtHome=qc.up().disabled;out.upTitle=qc.up().title;
			out.pressed=qc.all('[data-sftp-root]').map(b=>b.getAttribute('aria-pressed')).join(',');
			out.toggleNames=qc.all('[data-sftp-root]').map(b=>b.getAttribute('aria-label')).join('|');
			out.toggleShown=!qc.q('.vd-qc-sftp-roots').hidden;
			// Own folders named like system folders open under home.
			qc.open('etc');await qc.wait(()=>qc.names()==='local.conf','home etc');
			out.homeEtc=qc.crumbs();
			qc.root('filesystem');await qc.wait(()=>qc.names().includes('var'),'filesystem top');
			out.fsCrumbs=qc.crumbs();out.fsUpDisabled=qc.up().disabled;
			out.fsPressed=qc.all('[data-sftp-root]').map(b=>b.getAttribute('aria-pressed')).join(',');
			qc.open('var');await qc.wait(()=>qc.row('log'),'var');qc.open('log');await qc.wait(()=>qc.row('syslog'),'var log');
			out.logCrumbs=qc.crumbs();out.logUpEnabled=!qc.up().disabled;
			qc.tab('terminal');await qc.wait(()=>!qc.q('.vd-qc-sftp-panel'),'closed');
			await qc.files();await qc.wait(()=>qc.row('syslog'),'remembered');
			out.remembered=qc.crumbs();
			// The remembered folder is per device.
			await qc.connect('ssh-two');await qc.files();out.otherDevice=qc.crumbs();
			await qc.connect('ssh-lab');await qc.files();await qc.wait(()=>qc.row('syslog'),'remembered after switch');
			out.afterSwitch=qc.crumbs();
			qc.up().click();await qc.wait(()=>qc.row('log'),'up');out.afterUp=qc.crumbs();
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"homeCrumbs": "~", "upDisabledAtHome": true, "upTitle": "Einen Ordner nach oben", "pressed": "true,false",
			"toggleNames": "Persönlicher Ordner|Gesamtes Dateisystem", "toggleShown": true, "homeEtc": "~/etc",
			"fsCrumbs": "/", "fsUpDisabled": true, "fsPressed": "false,true", "logCrumbs": "/var/log", "logUpEnabled": true,
			"remembered": "/var/log", "otherDevice": "~", "afterSwitch": "/var/log", "afterUp": "/var",
		})
		// A remembered folder that is gone falls back to home without an error.
		fixture.mu.Lock()
		delete(fixture.trees["ssh-lab|filesystem"], "/var")
		fixture.mu.Unlock()
		result = qcRun(t, page, `async()=>{
			qc.tab('terminal');qc.clearNote();await qc.files();await qc.wait(()=>qc.row('notes.txt'),'home again');
			return {crumbs:qc.crumbs(),note:qc.note(),errorBox:!!qc.q('.vd-qc-sftp-error'),pressed:qc.all('[data-sftp-root]').map(b=>b.getAttribute('aria-pressed')).join(',')};
		}`)
		qcCheck(t, result, map[string]any{"crumbs": "~", "note": "", "errorBox": false, "pressed": "true,false"})

		fixture.mu.Lock()
		fixture.noRoots = true
		fixture.mu.Unlock()
		defer func() { fixture.mu.Lock(); fixture.noRoots = false; fixture.mu.Unlock() }()
		result = qcRun(t, page, `async()=>{
			qc.q('[data-action="sftp-refresh"]').click();await qc.wait(()=>qc.q('.vd-qc-sftp-roots').hidden,'old server');
			qc.pick([['old-server.txt',10]]);await qc.wait(()=>qc.row('old-server.txt'),'upload');
			return {names:qc.names().includes('old-server.txt')};
		}`)
		qcCheck(t, result, map[string]any{"names": true})
	})

	t.Run("error keeps the folder", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.root('filesystem');await qc.wait(()=>qc.names().includes('var'),'top');
			const before=qc.names();
			for(const [name,key] of [['etc','blocked'],['root','denied'],['home','lost']]){
				qc.clearNote();qc.open(name);await qc.wait(()=>qc.note(),'notice '+name);
				out[key]=qc.note();out[key+'Kept']=qc.names()===before&&qc.crumbs()==='/'&&!qc.q('.vd-qc-sftp-error');
			}
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"blocked": "Das ist ein geschützter Systemordner.", "blockedKept": true,
			"denied": "Das Konto auf dem entfernten Host hat dafür keine Berechtigung.", "deniedKept": true,
			"lost": "connection lost", "lostKept": true,
		})
	})

	t.Run("upload progress success and error", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['slow.bin',16<<20],['hold.txt',1000],['denied.txt',20]]);
			await qc.wait(()=>qc.state('slow.bin')==='uploading'&&qc.upload('slow.bin').now>0,'progress');
			await qc.sleep(300);
			const slow=qc.upload('slow.bin');
			out.percent=/^\d{1,2} %$/.test(slow.text)&&slow.now>0&&slow.now<100;
			out.waiting=qc.state('hold.txt')+','+qc.upload('hold.txt').text;
			out.count=qc.count();out.cancelAll=!qc.q('[data-uploads-cancel]').hidden;out.dismissHidden=qc.q('[data-uploads-dismiss]').hidden;
			out.liveEmpty=qc.live()==='';
			// The queue goes on while the panel is closed and after another device is connected.
			qc.tab('terminal');await qc.connect('ssh-two');await qc.files();
			out.otherStripHidden=!qc.strip();
			await qc.connect('ssh-lab');await qc.files();await qc.wait(()=>qc.strip(),'strip again');
			out.stillRunning=qc.state('slow.bin');out.rows=qc.rows().length;
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"percent": true, "waiting": "waiting,Wartet", "count": "0 von 3", "cancelAll": true, "dismissHidden": true, "liveEmpty": true,
			"otherStripHidden": true, "stillRunning": "uploading", "rows": 3,
		})
		fixture.release("slow.bin")
		result = qcRun(t, page, `async()=>{
			await qc.wait(()=>qc.state('hold.txt')==='finishing','finishing');
			const out={finishing:qc.upload('hold.txt').text,finishingNow:qc.upload('hold.txt').now,slowDone:qc.state('slow.bin'),count:qc.count()};
			return out;
		}`)
		qcCheck(t, result, map[string]any{"finishing": "Wird abgeschlossen", "finishingNow": 100, "slowDone": "done", "count": "1 von 3"})
		fixture.release("hold.txt")
		result = qcRun(t, page, `async()=>{
			await qc.wait(()=>qc.state('denied.txt')==='error','error');
			// The folder is listed again once nothing is left to send into it.
			await qc.wait(()=>qc.row('hold.txt')&&qc.row('slow.bin'),'refresh');
			const out={error:qc.upload('denied.txt').error,done:qc.upload('hold.txt').text,count:qc.count(),live:qc.live(),note:qc.note()};
			await qc.sleep(6600);
			out.errorStays=qc.strip()&&qc.rows().length===3;
			qc.q('[data-uploads-dismiss]').click();out.closed=!qc.strip();
			qc.pick([['fine.txt',30]]);await qc.wait(()=>qc.state('fine.txt')==='done','done');
			out.success=qc.live();
			await qc.sleep(4000);out.stillThere=qc.strip();
			await qc.wait(()=>!qc.strip(),'closes itself',4000);out.goneByItself=true;
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"error": "Das Konto auf dem entfernten Host hat dafür keine Berechtigung.", "done": "Fertig", "count": "2 von 3",
			"live": "Nach SSH lab hochgeladene Dateien: 2 von 3. Fehlgeschlagen: denied.txt", "note": "",
			"errorStays": true, "closed": true, "success": "Nach SSH lab hochgeladene Dateien: 1 von 1.", "stillThere": true, "goneByItself": true,
		})
		sent := fixture.uploadsOf("slow.bin")
		if len(sent) != 1 || strings.Join(sent[0].Order, ",") != "device_id,remote_path,root,overwrite,file" || sent[0].Size != 16<<20 ||
			sent[0].Query != "device_id=ssh-lab" || sent[0].Fields["device_id"] != "ssh-lab" || sent[0].Fields["remote_path"] != "/slow.bin" ||
			sent[0].Fields["root"] != "home" || sent[0].Fields["overwrite"] != "false" {
			t.Errorf("upload request = %+v", sent)
		}
	})

	t.Run("notice when the panel is closed at the end", func(t *testing.T) {
		qcFresh(t, page, fixture)
		page.MustEval(`async()=>{qc.pick([['hold.txt',100]]);await qc.wait(()=>qc.state('hold.txt')==='finishing','finishing');qc.tab('terminal');}`)
		fixture.release("hold.txt")
		result := qcRun(t, page, `async()=>({note:await qc.wait(()=>qc.note(),'notice')})`)
		qcCheck(t, result, map[string]any{"note": "Nach SSH lab hochgeladene Dateien: 1 von 1."})
	})

	t.Run("overwrite question", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			const batch=[['notes.txt',11],['todo.md',12],['new.txt',13]];
			qc.pick(batch);await qc.wait(()=>qc.dialog(),'question');
			out.buttons=qc.buttons();
			out.message=qc.dialog().querySelector('.vd-qc-confirm-msg').textContent;
			out.listed=[...qc.dialog().querySelectorAll('.vd-qc-confirm-list li')].map(n=>n.textContent).join(',');
			qc.dialog().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
			await qc.sleep(150);
			out.escapeSendsNothing=!qc.dialog()&&!qc.strip();
			qc.pick(batch);await qc.wait(()=>qc.dialog(),'question 2');qc.answer('extra');
			await qc.wait(()=>qc.state('new.txt')==='done','only new');
			out.onlyNew=qc.rows().map(r=>r.name+':'+r.state).join(',');
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"buttons": "cancel,extra,ok", "message": "Diese Dateien gibt es in ~ schon:", "listed": "notes.txt,todo.md",
			"escapeSendsNothing": true, "onlyNew": "notes.txt:skipped,todo.md:skipped,new.txt:done",
		})
		if got := fixture.uploadedNames(); got != "new.txt" {
			t.Errorf("only new files sent %q", got)
		}
		result = qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['notes.txt',21],['other.txt',22]]);await qc.wait(()=>qc.dialog(),'question 3');qc.answer('ok');
			await qc.wait(()=>qc.state('other.txt')==='done','overwrite');
			out.states=qc.rows().filter(r=>r.name!=='new.txt').map(r=>r.name+':'+r.state).join(',');
			// Nothing new in the batch: no third button. Many names are shortened.
			const many=['a','b','c','d','e','f','g','h'].map(n=>[n+'.dat',1]);
			qc.pick(many);await qc.wait(()=>many.every(([name])=>qc.row(name)),'many uploaded');
			qc.pick(many);await qc.wait(()=>qc.dialog(),'question 4');
			out.allExisting=qc.buttons();
			out.many=[...qc.dialog().querySelectorAll('.vd-qc-confirm-list li')].map(n=>n.textContent).join(',');
			qc.answer('cancel');
			return out;
		}`)
		qcCheck(t, result, map[string]any{"allExisting": "cancel,ok", "many": "a.dat,b.dat,c.dat,d.dat,e.dat,und 3 weitere"})
		if sent := fixture.uploadsOf("notes.txt"); len(sent) != 1 || sent[0].Fields["overwrite"] != "true" {
			t.Errorf("overwrite answer: %+v", sent)
		}
		if sent := fixture.uploadsOf("other.txt"); len(sent) != 1 || sent[0].Fields["overwrite"] != "false" {
			t.Errorf("new file next to an overwrite: %+v", sent)
		}
	})

	t.Run("second batch asks about its own folder", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['slow-first.bin',8<<20]]);await qc.wait(()=>qc.state('slow-first.bin')==='uploading','first');
			qc.open('projects');await qc.wait(()=>qc.row('plan.md'),'projects');
			qc.pick([['plan.md',5]]);await qc.wait(()=>qc.dialog(),'question');
			out.message=qc.dialog().querySelector('.vd-qc-confirm-msg').textContent;
			qc.up().click();await qc.wait(()=>qc.row('notes.txt'),'home');
			qc.answer('ok');
			await qc.wait(()=>qc.state('plan.md')==='waiting','appended');
			out.rows=qc.rows().map(r=>r.name).join(',');out.count=qc.count();
			return out;
		}`)
		qcCheck(t, result, map[string]any{"message": "Diese Dateien gibt es in ~/projects schon:", "rows": "slow-first.bin,plan.md", "count": "0 von 2"})
		fixture.release("slow-first.bin")
		page.MustEval(`async()=>{await qc.wait(()=>qc.state('plan.md')==='done','second done');}`)
		if sent := fixture.uploadsOf("plan.md"); len(sent) != 1 || sent[0].Fields["remote_path"] != "/projects/plan.md" || sent[0].Fields["overwrite"] != "true" {
			t.Errorf("second batch: %+v", sent)
		}
	})

	t.Run("destination_exists retry", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['race-yes.txt',5],['race-no.txt',6]]);
			await qc.wait(()=>qc.dialog(),'first question');
			out.question=qc.dialog().querySelector('.vd-qc-confirm-msg').textContent;out.buttons=qc.buttons();out.state=qc.state('race-yes.txt');
			qc.answer('ok');
			await qc.wait(()=>qc.dialog()&&qc.dialog().textContent.includes('race-no'),'second question');
			qc.answer('cancel');
			await qc.wait(()=>qc.state('race-no.txt')==='skipped','skipped');
			out.states=qc.rows().map(r=>r.state).join(',');
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"question": "„race-yes.txt“ existiert bereits. Möchtest du die Datei ersetzen?", "buttons": "cancel,ok", "state": "asking", "states": "done,skipped",
		})
		sent := fixture.uploadsOf("race-yes.txt")
		if len(sent) != 2 || sent[0].Fields["overwrite"] != "false" || sent[1].Fields["overwrite"] != "true" {
			t.Errorf("retry: %+v", sent)
		}
		if sent := fixture.uploadsOf("race-no.txt"); len(sent) != 1 {
			t.Errorf("refused retry was sent again: %+v", sent)
		}
	})

	t.Run("cancel", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['slow-a.bin',20<<20],['b.txt',5],['slow-c.bin',20<<20],['d.txt',5]]);
			await qc.wait(()=>qc.state('slow-a.bin')==='uploading','a');await qc.arrived('slow-a.bin');
			const cancel=name=>qc.all('.vd-qc-upload').find(r=>r.querySelector('.vd-qc-upload-name').textContent===name).querySelector('button');
			out.label=cancel('b.txt').getAttribute('aria-label');
			cancel('b.txt').click();cancel('slow-a.bin').click();
			await qc.wait(()=>qc.state('slow-c.bin')==='uploading','c starts');await qc.arrived('slow-c.bin');
			out.afterOne=qc.rows().map(r=>r.state).join(',');
			qc.q('[data-uploads-cancel]').click();
			out.afterAll=qc.rows().map(r=>r.state).join(',');
			out.text=qc.upload('d.txt').text;out.dismiss=!qc.q('[data-uploads-dismiss]').hidden;
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"label": "Hochladen von b.txt abbrechen", "afterOne": "cancelled,cancelled,uploading,waiting",
			"afterAll": "cancelled,cancelled,cancelled,cancelled", "text": "Abgebrochen", "dismiss": true,
		})
		fixture.givenUp(t, 2, "slow-a.bin", "slow-c.bin")
	})

	t.Run("too large and dropped folder", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.pick([['huge.iso',(24<<20)+1],['exact.bin',64]]);
			await qc.wait(()=>qc.state('exact.bin')==='done','small one');
			out.huge=qc.upload('huge.iso').state+': '+qc.upload('huge.iso').error;
			const file=qc.file('dropped.txt',9);
			const drop=new Event('drop',{bubbles:true,cancelable:true});
			Object.defineProperty(drop,'dataTransfer',{value:{items:[
				{kind:'file',webkitGetAsEntry:()=>({isDirectory:true,name:'photos'}),getAsFile:()=>null},
				{kind:'file',webkitGetAsEntry:()=>({isDirectory:false,name:'dropped.txt'}),getAsFile:()=>file}
			],files:[file]}});
			qc.q('[data-sftp-list]').dispatchEvent(drop);
			await qc.wait(()=>qc.state('dropped.txt')==='done','dropped');
			out.folder=qc.upload('photos').state+': '+qc.upload('photos').error;
			// A file over a folder of the same name is never sent.
			qc.pick([['projects',3]]);await qc.wait(()=>qc.state('projects')==='error','folder clash');
			out.clash=qc.upload('projects').error;
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"huge":   "error: Zu groß. Das Limit liegt bei 24.0 MiB.",
			"folder": "error: Ordner können nicht hochgeladen werden.",
			"clash":  "Ein Ordner mit diesem Namen existiert bereits. Ordner werden nicht ersetzt.",
		})
		if got := fixture.uploadedNames(); got != "dropped.txt,exact.bin" {
			t.Errorf("sent %q", got)
		}
	})

	t.Run("close guard", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			const id=qc.win().dataset.windowId;
			qc.pick([['slow-close.bin',20<<20],['later.txt',4]]);await qc.wait(()=>qc.state('slow-close.bin')==='uploading','running');await qc.arrived('slow-close.bin');
			const unload=new Event('beforeunload',{cancelable:true});window.dispatchEvent(unload);
			out.tabAsks=unload.defaultPrevented;
			// Switching the session keeps the uploads.
			await qc.connect('ssh-two');
			auditTest.minimizeWindow(id);
			let closed=auditTest.closeWindow(id);
			await qc.wait(()=>qc.dialog(),'question');
			out.restored=qc.win().getClientRects().length>0;
			out.title=qc.dialog().querySelector('.vd-qc-confirm-title').textContent;
			qc.answer('cancel');out.kept=await closed;
			await qc.connect('ssh-lab');await qc.files();
			out.running=qc.state('slow-close.bin');
			closed=auditTest.closeWindow(id);await qc.wait(()=>qc.dialog(),'question again');qc.answer('ok');
			out.closed=await closed;
			await qc.wait(()=>!qc.win(),'gone');
			const after=new Event('beforeunload',{cancelable:true});window.dispatchEvent(after);
			out.tabAsksAfter=after.defaultPrevented;
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"tabAsks": true, "restored": true, "title": "Es werden noch Dateien hochgeladen", "kept": "cancelled",
			"running": "uploading", "closed": "accepted", "tabAsksAfter": false,
		})
		fixture.givenUp(t, 1, "slow-close.bin")
		// Without running uploads the window closes at once.
		qcFresh(t, page, fixture)
		result = qcRun(t, page, `async()=>({closed:await auditTest.closeWindow(qc.win().dataset.windowId),asked:!!document.querySelector('.vd-qc-confirm')})`)
		qcCheck(t, result, map[string]any{"closed": "accepted", "asked": false})
	})

	t.Run("rename conflict and no copy for folders", func(t *testing.T) {
		qcFresh(t, page, fixture)
		result := qcRun(t, page, `async()=>{
			const out={};
			out.folderMenu=qc.menu('projects').join(',');
			out.fileMenu=qc.menu('notes.txt').join(',');
			document.querySelector('.vd-context-menu')?.remove();
			qc.act('notes.txt','desktop.qc_sftp_rename');await qc.prompt('todo.md');
			await qc.wait(()=>qc.dialog(),'replace question');
			out.question=qc.dialog().querySelector('.vd-qc-confirm-msg').textContent;
			qc.answer('cancel');await qc.sleep(100);
			out.kept=!!qc.row('notes.txt')&&!!qc.row('todo.md');
			qc.act('notes.txt','desktop.qc_sftp_rename');await qc.prompt('todo.md');
			await qc.wait(()=>qc.dialog(),'replace question 2');qc.answer('ok');
			await qc.wait(()=>!qc.row('notes.txt'),'renamed');
			// A folder never replaces anything: only the message.
			qc.clearNote();qc.act('projects','desktop.qc_sftp_rename');await qc.prompt('todo.md');
			await qc.wait(()=>qc.note(),'folder message');
			out.folderNote=qc.note();out.folderAsked=!!qc.dialog();
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"folderMenu": "Durchsuchen,Umbenennen,Verschieben,Löschen",
			"fileMenu":   "Herunterladen,Umbenennen,Kopieren,Verschieben,Löschen",
			"question":   "„todo.md“ existiert bereits. Möchtest du die Datei ersetzen?", "kept": true,
			"folderNote": "Ein Eintrag mit diesem Namen existiert bereits.", "folderAsked": false,
		})
		renames := fixture.postsOf("rename")
		if len(renames) != 4 {
			t.Fatalf("renames: %+v", renames)
		}
		for i, want := range []any{nil, nil, true, nil} {
			if renames[i]["overwrite"] != want || renames[i]["query"] != "device_id=ssh-lab" || renames[i]["root"] != nil {
				t.Errorf("rename %d = %+v, want overwrite %v", i, renames[i], want)
			}
		}
	})

	t.Run("links are marked and stay links", func(t *testing.T) {
		qcFresh(t, page, fixture)
		// An answer without is_link, as an old server sends it, marks nothing.
		if n := page.MustEval(`()=>qc.all('.vd-qc-sftp-link').length`).Int(); n != 0 {
			t.Fatalf("%d entries are marked without is_link", n)
		}
		qcAddLinks(t, page, fixture, qcLink(qcDir("current")), qcLink(qcFile(strings.Repeat("a-very-long-link-name-", 8)+".log", 10)))
		result := qcRun(t, page, `async()=>{
			const out={};
			const rows=qc.all('.vd-qc-sftp-row'),marks=qc.all('.vd-qc-sftp-link');
			out.marked=rows.filter(row=>row.querySelector('.vd-qc-sftp-link')).length;
			out.plain=!qc.row('projects').querySelector('.vd-qc-sftp-link');
			out.label=marks[0].title+'/'+marks[0].querySelector('.vd-qc-sr').textContent;
			out.sameHeight=new Set(rows.map(row=>Math.round(row.getBoundingClientRect().height))).size;
			out.visible=marks.every(mark=>{const m=mark.getBoundingClientRect(),c=mark.parentElement.getBoundingClientRect();return m.width>0&&m.right<=c.right;});
			out.menu=qc.menu('current').join(',');
			document.querySelector('.vd-context-menu')?.remove();
			// The link itself is renamed, so an existing file is asked about.
			qc.act('current','desktop.qc_sftp_rename');await qc.prompt('todo.md');
			await qc.wait(()=>qc.dialog(),'link replace question');qc.answer('cancel');
			qc.open('current');await qc.wait(()=>qc.crumbs().includes('current')||qc.note(),'opened');
			return out;
		}`)
		qcCheck(t, result, map[string]any{
			"marked": 2, "plain": true, "label": "Verknüpfung/Verknüpfung", "sameHeight": 1, "visible": true,
			"menu": "Durchsuchen,Umbenennen,Verschieben,Löschen",
		})
	})

	t.Run("copy and move send the dialog overwrite", func(t *testing.T) {
		qcFresh(t, page, fixture)
		page.MustEval(`()=>{
			qc.save=async name=>{
				const input=await qc.wait(()=>document.querySelector('[data-file-dialog-filename]'),'save dialog');
				await qc.wait(()=>document.querySelector('[data-file-dialog-confirm]')&&!document.querySelector('[data-file-dialog-confirm]').disabled,'dialog ready');
				input.value=name;input.dispatchEvent(new Event('input',{bubbles:true}));
				await qc.sleep(50);document.querySelector('[data-file-dialog-confirm]').click();
			};
		}`)
		result := qcRun(t, page, `async()=>{
			const out={};
			qc.act('notes.txt','desktop.qc_sftp_copy');await qc.save('notes-copy.txt');
			await qc.wait(()=>qc.row('notes-copy.txt'),'copied');
			// An existing name is asked about by the save dialog, and only there.
			qc.act('notes.txt','desktop.qc_sftp_copy');await qc.save('todo.md');
			const modal=await qc.wait(()=>[...document.querySelectorAll('.vd-modal')].pop(),'dialog question');
			modal.querySelector('[type="submit"]').click();
			await qc.wait(()=>!document.querySelector('[data-file-dialog-filename]'),'dialog closed');
			await qc.sleep(200);
			out.askedTwice=!!qc.dialog();
			// A file that appeared after the dialog looked is asked about then.
			qc.act('notes.txt','desktop.qc_sftp_move');await qc.save('race.txt');
			await qc.wait(()=>qc.dialog(),'late question');qc.answer('ok');
			await qc.wait(()=>qc.row('race.txt')&&!qc.row('notes.txt'),'moved');
			// The dialog browses the same root as the panel.
			qc.root('filesystem');await qc.wait(()=>qc.row('var'),'fs');qc.open('var');await qc.wait(()=>qc.row('log'),'var');qc.open('log');await qc.wait(()=>qc.row('syslog'),'log');
			qc.act('syslog','desktop.qc_sftp_copy');await qc.save('syslog.bak');
			await qc.wait(()=>qc.row('syslog.bak'),'fs copy');
			return out;
		}`)
		qcCheck(t, result, map[string]any{"askedTwice": false})
		copies, moves := fixture.postsOf("copy"), fixture.postsOf("move")
		if len(copies) != 3 || len(moves) != 2 {
			t.Fatalf("copies=%+v moves=%+v", copies, moves)
		}
		for i, want := range []struct {
			post      map[string]any
			overwrite bool
			root      any
		}{{copies[0], false, nil}, {copies[1], true, nil}, {moves[0], false, nil}, {moves[1], true, nil}, {copies[2], false, "filesystem"}} {
			if want.post["overwrite"] != want.overwrite || want.post["root"] != want.root {
				t.Errorf("request %d = %+v, want overwrite %v root %v", i, want.post, want.overwrite, want.root)
			}
		}
		fixture.mu.Lock()
		lists := strings.Join(fixture.lists, " ")
		fixture.mu.Unlock()
		if !strings.Contains(lists, "path=%2Fvar%2Flog&root=filesystem") {
			t.Errorf("filesystem listings carry no root: %s", lists)
		}
	})

	if errs := page.MustEval(`()=>fixtureErrors.join('\n')`).Str(); errs != "" {
		t.Errorf("page errors: %s", errs)
	}
}

// qcShot writes the window of Quick Connect as PNG.
func qcShot(t *testing.T, page *rod.Page, dir, name string) {
	t.Helper()
	page.MustEval(`async()=>{await qc.sleep(350);}`)
	box := page.MustEval(`()=>{const r=qc.win().getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}`)
	png, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{
		X: box.Get("x").Num(), Y: box.Get("y").Num(), Width: box.Get("w").Num(), Height: box.Get("h").Num(), Scale: 1,
	}})
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name+".png"), png, 0o644); err != nil {
		t.Fatal(err)
	}
}

// Screenshots for a visual review; set QC_FILES_SHOTS to a folder.
func TestDesktopQuickConnectFilesScreenshots(t *testing.T) {
	dir := os.Getenv("QC_FILES_SHOTS")
	if dir == "" {
		t.Skip("set QC_FILES_SHOTS to write Quick Connect Files screenshots")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	fixture := newQCFilesFixture()
	page := newQCFilesPage(t, fixture)
	defer page.Close()
	size := `(w,h)=>{const s=qc.win().style;s.left='20px';s.top='20px';s.width=w+'px';s.height=h+'px';}`

	qcFresh(t, page, fixture)
	page.MustEval(size, 960, 620)
	qcAddLinks(t, page, fixture, qcLink(qcDir("current")))
	qcShot(t, page, dir, "01-home")
	page.MustEval(`async()=>{qc.root('filesystem');await qc.wait(()=>qc.row('var'),'fs');}`)
	qcShot(t, page, dir, "02-filesystem-root")
	page.MustEval(`async()=>{qc.open('etc');await qc.wait(()=>qc.note(),'blocked');}`)
	qcShot(t, page, dir, "03-blocked-notice")
	page.MustEval(`async()=>{qc.clearNote();qc.root('home');await qc.wait(()=>qc.row('notes.txt'),'home');qc.pick([['slow-backup-2026-12.tar.gz',16<<20],['holiday photos from the lake house, the long edition.zip',3<<20],['readme.md',900]]);await qc.wait(()=>qc.all('.vd-qc-upload').length===3&&qc.rows()[0].now>0,'running');}`)
	qcShot(t, page, dir, "04-upload-running")
	fixture.release("slow-backup-2026-12.tar.gz")
	page.MustEval(`async()=>{await qc.wait(()=>qc.state('readme.md')==='done','done');qc.q('[data-uploads-dismiss]').click();qc.pick([['photos.zip',2<<20],['denied.txt',20],['report-final.docx',80000]]);await qc.wait(()=>qc.state('report-final.docx')==='done'&&qc.state('denied.txt')==='error','finished');}`)
	qcShot(t, page, dir, "05-upload-finished-error")
	page.MustEval(`async()=>{qc.q('[data-uploads-dismiss]').click();qc.pick([['notes.txt',11],['report.pdf',12],['todo.md',13],['new-file.txt',14]]);await qc.wait(()=>qc.dialog(),'question');}`)
	qcShot(t, page, dir, "06-overwrite-question")
	page.MustEval(`async()=>{qc.answer('cancel');qc.pick([['slow-video.mp4',16<<20]]);await qc.wait(()=>qc.upload('slow-video.mp4')?.now>0,'running');auditTest.closeWindow(qc.win().dataset.windowId);await qc.wait(()=>qc.dialog(),'guard');}`)
	qcShot(t, page, dir, "07-close-guard")
	page.MustEval(`()=>qc.answer('cancel')`)

	// A narrow window and a phone-wide one with the strip.
	page.MustEval(`()=>{qc.pick([['denied.txt',20],['a-rather-long-file-name-that-has-to-be-cut.log',4096]]);}`)
	page.MustEval(size, 360, 660)
	qcShot(t, page, dir, "08-narrow-360-strip")
	// Below the window's own minimum width, as on a small phone.
	page.MustEval(`()=>{qc.win().style.minWidth='0';}`)
	page.MustEval(size, 320, 660)
	qcShot(t, page, dir, "08b-narrow-320-strip")

	// Fruity in light mode is the desktop's light look. Quick Connect keeps its own dark deck inside the frame.
	page.MustEval(size, 960, 620)
	page.MustEval(`()=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']='fruity';a.state.bootstrap.settings['appearance.fruity_mode']='light';a.applyDesktopSettings();}`)
	if got := page.MustEval(`()=>document.body.dataset.theme+'/'+document.body.dataset.scheme`).Str(); got != "fruity/light" {
		t.Fatalf("light theme is not active: %s", got)
	}
	qcShot(t, page, dir, "09-fruity-light-strip")
	fixture.release("slow-video.mp4")

	// The root switch in every icon theme.
	for _, theme := range []string{"papirus", "whitesur", "windows_xp", "tela", "candy", "fluent", "buuf_nestort", "voxel_harbour", "night_sketchbook", "paper_theatre", "giger_dock"} {
		page.MustEval(`theme=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']='standard';a.state.bootstrap.settings['appearance.icon_theme']=theme;a.applyDesktopSettings();}`, theme)
		qcFresh(t, page, fixture)
		page.MustEval(size, 960, 620)
		page.MustEval(`async()=>{await qc.sleep(900);}`)
		box := page.MustEval(`()=>{const r=qc.q('[data-sftp-root="home"]').parentElement.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}`)
		png, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng, Clip: &proto.PageViewport{
			X: box.Get("x").Num() - 3, Y: box.Get("y").Num() - 3, Width: box.Get("w").Num() + 6, Height: box.Get("h").Num() + 6, Scale: 4,
		}})
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(dir, "10-roots-"+theme+".png"), png, 0o644); err != nil {
			t.Fatal(err)
		}
	}
}
