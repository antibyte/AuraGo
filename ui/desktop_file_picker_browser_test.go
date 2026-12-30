package ui

import (
	"encoding/json"
	"net/http"
	"sync"
	"testing"
)

// The central file picker: the risks that decide whether it is trustworthy, not a feature sweep.
func TestDesktopFilePickerBrowser(t *testing.T) {
	var mu sync.Mutex
	puts := 0
	var created bool
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/files": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			files := []map[string]interface{}{}
			if r.URL.Query().Get("path") == "Documents" {
				files = []map[string]interface{}{
					{"name": "Sub", "path": "Documents/Sub", "type": "directory"},
					{"name": "a.txt", "path": "Documents/a.txt", "type": "file", "size": 5, "modified": "2026-12-01T10:00:00Z"},
					{"name": "b.txt", "path": "Documents/b.txt", "type": "file", "size": 7, "modified": "2026-12-02T10:00:00Z"},
					{"name": "notes.md", "path": "Documents/notes.md", "type": "file", "size": 9},
				}
				mu.Lock()
				if created {
					files = append(files, map[string]interface{}{"name": "NewDir", "path": "Documents/NewDir", "type": "directory"})
				}
				mu.Unlock()
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"files": files})
		}),
		"/api/desktop/directory": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			var body struct{ Path string }
			if r.Method != http.MethodPost || json.NewDecoder(r.Body).Decode(&body) != nil || body.Path != "Documents/NewDir" {
				http.Error(w, "unexpected create request", http.StatusBadRequest)
				return
			}
			mu.Lock()
			created = true
			mu.Unlock()
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
		}),
		"/api/desktop/file": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			mu.Lock()
			puts++
			mu.Unlock()
			if r.Header.Get("If-Match") == "" {
				w.WriteHeader(http.StatusPreconditionFailed)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{"code": "file_conflict", "conflict": map[string]string{"path": "Documents/a.txt", "version": `"v1"`}})
				return
			}
			w.Header().Set("ETag", `"v2"`)
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok", "path": "Documents/a.txt"})
		}),
		"/api/desktop/search": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"files": []map[string]interface{}{{"name": "report.txt", "path": "Documents/Sub/report.txt", "type": "file", "size": 3}}})
		}),
		"/api/desktop/download": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/plain")
			_, _ = w.Write([]byte("hello"))
		}),
		"/api/desktop/thumbnail": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNotFound) }),
	})
	closeDialog := func() {
		page.MustEval(`()=>{document.querySelector('.vd-file-dialog [data-file-dialog-cancel]')?.click()}`)
		page.MustWait(`()=>!document.querySelector('dialog.vd-file-dialog-backdrop')`)
	}
	rowsReady := func() {
		page.MustWait(`()=>!!document.querySelector('.vd-file-dialog-row[data-path="Documents/a.txt"]')`)
	}
	key := func(k string, shift bool) {
		page.MustEval(`([k,s])=>{(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:k,shiftKey:s,bubbles:true,cancelable:true}))}`, []interface{}{k, shift})
	}

	t.Run("keyboard selection and open result", func(t *testing.T) {
		page.MustEval(`()=>{window.pick=null;window.AuraDesktopFileDialogs.open({initialPath:'Documents',multiple:true}).then(r=>window.pick=r)}`)
		rowsReady()
		page.MustWait(`()=>document.activeElement&&document.activeElement.classList.contains('vd-file-dialog-row')`)
		key("ArrowDown", false)
		key("ArrowDown", true)
		key("Enter", false)
		page.MustWait(`()=>window.pick!==null`)
		if got := page.MustEval(`()=>JSON.stringify(window.pick.paths)+window.pick.canceled`).Str(); got != `["Documents/a.txt","Documents/b.txt"]false` {
			t.Fatalf("keyboard selection returned %s", got)
		}
	})

	t.Run("grid and list view persist", func(t *testing.T) {
		page.MustEval(`()=>{localStorage.removeItem('aurago.fileDialog.v1');window.AuraDesktopFileDialogs.open({initialPath:'Documents'})}`)
		rowsReady()
		page.MustElement(`.vd-file-dialog [data-fd-action="view"]`).MustClick()
		page.MustWait(`()=>document.querySelector('.vd-file-dialog-list').dataset.view==='grid'`)
		closeDialog()
		page.MustEval(`()=>{window.AuraDesktopFileDialogs.open({initialPath:'Documents'})}`)
		rowsReady()
		if page.MustEval(`()=>document.querySelector('.vd-file-dialog-list').dataset.view`).Str() != "grid" {
			t.Fatal("grid view was not remembered")
		}
		closeDialog()
		page.MustEval(`()=>localStorage.removeItem('aurago.fileDialog.v1')`)
	})

	t.Run("overwrite is asked once", func(t *testing.T) {
		page.MustEval(`()=>{window.saved=null;window.AuraDesktopFileDialogs.save({initialPath:'Documents',filename:'a.txt'}).then(r=>window.saved=r)}`)
		rowsReady()
		page.MustElement(`[data-file-dialog-confirm]`).MustClick()
		page.MustElement(`.vd-modal .vd-button-primary`).MustClick()
		page.MustWait(`()=>window.saved!==null`)
		if !page.MustEval(`()=>window.saved.overwrite===true&&window.saved.path==='Documents/a.txt'`).Bool() {
			t.Fatal("save over an existing file must report the overwrite")
		}
		got := page.MustEval(`async()=>{
			const answer=await Promise.race([
				window.auditTest.api('/api/desktop/file',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'Documents/a.txt',content:'x'})}).then(()=>'done'),
				new Promise(resolve=>setTimeout(()=>resolve('asked'),4000))]);
			return answer+':'+document.querySelectorAll('.vd-modal-backdrop').length;
		}`).Str()
		if got != "done:0" {
			t.Fatalf("the write after a confirmed overwrite asked again: %s", got)
		}
		mu.Lock()
		defer mu.Unlock()
		if puts != 2 {
			t.Fatalf("expected the 412 and the retry as replace, saw %d PUTs", puts)
		}
	})

	t.Run("project save selects ORA and enforces its extension", func(t *testing.T) {
		page.MustEval(`()=>{window.saved=null;window.AuraDesktopFileDialogs.save({
			initialPath:'Documents',defaultName:'New image.ora',defaultExtension:'ora',defaultFilterIndex:0,forceExtension:true,
			filters:[{label:'OpenRaster project (.ora)',extensions:['ora']}]
		}).then(r=>window.saved=r)}`)
		page.MustWait(`()=>document.querySelector('[data-file-dialog-filter]')?.value==='0'`)
		if got := page.MustEval(`()=>document.querySelector('[data-file-dialog-filter]').value`).Str(); got != "0" {
			t.Fatalf("the requested OpenRaster filter was not selected by default: %q", got)
		}
		if got := page.MustEval(`()=>document.querySelector('[data-file-dialog-filename]').value`).Str(); got != "New image.ora" {
			t.Fatalf("the project filename should include .ora by default: %q", got)
		}
		page.MustElement(`[data-file-dialog-filename]`).MustInput("Pixel draft")
		page.MustElement(`[data-file-dialog-confirm]`).MustClick()
		page.MustWait(`()=>window.saved!==null`)
		if got := page.MustEval(`()=>window.saved.path`).Str(); got != "Documents/Pixel draft.ora" {
			t.Fatalf("forced project extension produced %q", got)
		}
	})

	t.Run("save next to a subfolder search hit", func(t *testing.T) {
		page.MustEval(`()=>{window.saved=null;window.AuraDesktopFileDialogs.save({initialPath:'Documents',filename:'x.txt'}).then(r=>window.saved=r)}`)
		rowsReady()
		page.MustElement(`[data-file-dialog-search]`).MustInput("report")
		page.MustWait(`()=>!!document.querySelector('.vd-file-dialog-row[data-path="Documents/Sub/report.txt"]')`)
		page.MustElement(`.vd-file-dialog-row[data-path="Documents/Sub/report.txt"]`).MustClick()
		if page.MustEval(`()=>document.querySelector('[data-file-dialog-filename]').value`).Str() != "report.txt" {
			t.Fatal("selecting a hit must fill the name")
		}
		page.MustElement(`[data-file-dialog-confirm]`).MustClick()
		page.MustWait(`()=>window.saved!==null`)
		if got := page.MustEval(`()=>window.saved.path`).Str(); got != "Documents/Sub/report.txt" {
			t.Fatalf("a hit from a subfolder must save into its own folder, got %s", got)
		}
	})

	t.Run("data-vd-picker input opens the picker", func(t *testing.T) {
		page.MustEval(`()=>{const input=document.createElement('input');input.type='file';input.id='vd-test-input';input.accept='.txt';
			input.dataset.vdPicker='test';document.body.appendChild(input);window.changed=null;
			input.addEventListener('change',()=>{window.changed={name:input.files[0].name,count:input.files.length}});input.click()}`)
		rowsReady()
		// A cancelled chooser input inside the overlay bubbles its own cancel event; the picker must stay open.
		page.MustEval(`async()=>{const i=document.createElement('input');i.type='file';document.querySelector('dialog.vd-file-dialog-backdrop').appendChild(i);i.dispatchEvent(new Event('cancel',{bubbles:true}));i.remove();await new Promise(r=>setTimeout(r,150))}`)
		if !page.MustEval(`()=>!!document.querySelector('dialog.vd-file-dialog-backdrop[open]')`).Bool() {
			t.Fatal("a bubbling cancel of a file input closed the picker")
		}
		page.MustElement(`.vd-file-dialog-row[data-path="Documents/a.txt"]`).MustClick()
		page.MustElement(`[data-file-dialog-confirm]`).MustClick()
		page.MustWait(`()=>window.changed!==null`)
		if got := page.MustEval(`()=>window.changed.name+window.changed.count`).Str(); got != "a.txt1" {
			t.Fatalf("workspace choice did not reach the input: %s", got)
		}
	})

	t.Run("workspace folder creation refreshes open views independently", func(t *testing.T) {
		page.MustEval(`()=>{window.previousManager=window.FileManager;window.folderRefresh=[];
			window.FileManager={refreshLocalFileMetadata:async path=>{folderRefresh.push(path);throw Error('listing unavailable')}};
			window.AuraDesktopFileDialogs.open({initialPath:'Documents',mode:'select-folder'})}`)
		defer page.MustEval(`()=>{window.FileManager=window.previousManager}`)
		defer closeDialog()
		page.MustElement(`.vd-file-dialog-row[data-path="Documents/Sub"]`).MustWaitVisible()
		page.MustElement(`.vd-file-dialog [data-fd-action="newfolder"]`).MustClick()
		page.MustElement(`.vd-modal-input`).MustSelectAllText().MustInput("NewDir")
		page.MustElement(`.vd-modal [type="submit"]`).MustClick()
		page.MustElement(`.vd-file-dialog-row[data-path="Documents/NewDir"]`).MustWaitVisible()
		if !page.MustEval(`()=>folderRefresh.length===1 && folderRefresh[0]==='Documents/NewDir' && !document.querySelector('.vd-file-dialog').textContent.includes('listing unavailable') && !fixtureErrors.length`).Bool() {
			t.Fatal("folder creation must update the local parent once, independently of other windows' listing errors")
		}
	})

	t.Run("embed with a custom source reports changes", func(t *testing.T) {
		page.MustEval(`()=>{window.log=[];const host=document.createElement('div');host.id='embed-host';host.style.cssText='position:fixed;top:20px;left:20px;z-index:99999;height:320px;width:640px';document.body.appendChild(host);
			window.embedded=window.AuraDesktopFileDialogs.embed(host,{mode:'folder',initialPath:'/home',
				source:{id:'test',style:'absolute',rootLabel:'/',list:async path=>path==='/home'?[{name:'dir',path:'/home/dir',type:'directory'},{name:'f.txt',path:'/home/f.txt',type:'file'}]:[]},
				onChange:info=>window.log.push({path:info.path,target:info.target,count:info.selection.length})})}`)
		page.MustWait(`()=>window.log.length>0&&window.log[window.log.length-1].path==='/home'`)
		page.MustElement(`#embed-host .vd-file-dialog-row[data-path="/home/dir"]`).MustClick()
		page.MustWait(`()=>window.log[window.log.length-1].target==='/home/dir'`)
		if !page.MustEval(`()=>{window.embedded.destroy();return document.querySelector('#embed-host').children.length===0}`).Bool() {
			t.Fatal("destroy must empty the host")
		}
	})
}
