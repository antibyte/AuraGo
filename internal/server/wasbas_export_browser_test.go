package server

import (
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Exercise the actual editor, compiler, asset gate, generated HTML and nested opaque runner.
// Capture the download URL synchronously, before the exporter schedules its revocation.
func TestWasBasExportBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>{
		window.downloads=[];
		const click=HTMLAnchorElement.prototype.click;
		HTMLAnchorElement.prototype.click=function(){
			if(!this.download||!this.href.startsWith("blob:"))return click.call(this);
			const item={name:this.download,url:this.href};
			downloads.push(item);
			fetch(this.href).then(res=>res.text()).then(html=>{
				const doc=new DOMParser().parseFromString(html,"text/html");
				item.html=html;
				item.payload=JSON.parse(doc.getElementById("package").textContent);
			});
		};
		auditTest.openApp('wasbas');
	}`)
	click := func(name string) {
		t.Helper()
		wbnbClick(t, page, "click "+name, wbnbRoot+` [data-wb="`+name+`"]`)
	}
	wbnbWait(t, page, "the gallery is ready", `()=>!!document.querySelector('.wb-app [data-id=pulse]')`)
	page.MustEval(`()=>{
		const filter=document.querySelector('.wb-search input');
		filter.value="pulse";
		filter.dispatchEvent(new Event('input'));
	}`)
	wbnbWait(t, page, "the sidebar filters projects and examples", `()=>document.querySelectorAll('.wb-side li:not([hidden])').length===1`)
	wbnbClick(t, page, "open a sound example", wbnbRoot+` [data-id="pulse"]`)
	wbnbWait(t, page, "the example opens without a project", `()=>document.querySelector('.wb-app')?.dataset.example==='pulse' && !document.querySelector('.wb-app').dataset.project`)
	if !page.MustEval(`()=>{
		const handle=document.querySelector('[data-wb=divider]');
		const before=Number(handle.getAttribute('aria-valuenow'));
		handle.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
		return Number(handle.getAttribute('aria-valuenow'))===before+5;
	}`).Bool() {
		t.Fatal("the editor split must be keyboard adjustable")
	}
	click("toggle-console")
	wbnbWait(t, page, "the console folds", `()=>document.querySelector('.wb-app').dataset.folded==='true'`)
	click("console-tab")
	wbnbWait(t, page, "a tab reopens the console", `()=>document.querySelector('.wb-app').dataset.folded==='false'`)
	click("export")
	wbnbWait(t, page, "list both sound files", `()=>document.querySelectorAll('.wb-asset-list input:checked').length===2`)
	page.MustEval(`()=>document.querySelector('.wb-asset-list input').click()`)
	click("download")
	wbnbWait(t, page, "capture the compiled package", `()=>!!downloads[0]?.payload`)
	if !page.MustEval(`()=>{
		const {name,payload:p}=downloads[0];
		return name==='pulse.html' && Object.keys(p.assets).join()==='assets/nova.wav' &&
			atob(p.assets['assets/nova.wav']).startsWith('RIFF') && p.scalar.wasm_b64 &&
			(!WasBasIDE.supportsSIMD() || p.simd.wasm_b64!==p.scalar.wasm_b64) &&
			!p.licenses && !p.document.includes('loadedScripts.add("vendor/three-core.iife.js")') && !p.scalar.debug_map;
	}`).Bool() {
		t.Fatal("incorrect standalone name, assets or SIMD fallback")
	}

	click("new-project")
	wbnbWait(t, page, "project dialog", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal .vd-modal-input').value='ExportTest';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "new project", `()=>document.querySelector('.wb-app')?.dataset.project==='WasBas/ExportTest'`)
	click("view-preview")
	click("export")
	click("cancel-export")
	wbnbWait(t, page, "cancel keeps the view and downloads nothing", `()=>!document.querySelector('.wb-export') && document.querySelector('.wb-app').dataset.view==='preview' && downloads.length===1`)
	click("view-code")
	wbnbSetText(t, page, "invalid source", "Print (1 +\n")
	click("export")
	click("download")
	wbnbWait(t, page, "failed build reveals diagnostics without downloading", `()=>!document.querySelector('.wb-export') && document.querySelector('.wb-problem') && downloads.length===1`)

	wbnbSetText(t, page, "unsaved program", `' private editor comment
Dim runs As Integer = CInt(Val(LoadData("runs"))) + 1
SaveData "runs", Str(runs)
Print "</script><script>window.injected = true</script>"
`)
	click("export")
	page.MustEval(`()=>document.querySelector('.wb-export input').value='Offline'`)
	click("download")
	wbnbWait(t, page, "capture the unsaved program", `()=>!!downloads[1]?.payload`)
	if !page.MustEval(`()=>{
		const item=downloads[1];
		return item.name==='Offline.html' && item.payload.storage!==downloads[0].payload.storage &&
			!item.html.includes('private editor comment') && !!document.querySelector('.wb-tab[data-dirty=true]') &&
			!document.querySelector('[data-wb=save]').disabled;
	}`).Bool() {
		t.Fatal("export must preserve unsaved changes and exclude source text and existing saves")
	}
	page.MustEval(`()=>{
		const app=document.createElement('iframe');
		app.id='exported';
		app.src=downloads[1].url;
		document.body.appendChild(app);
		window.player=()=>app.contentDocument;
		window.runs=()=>Number(JSON.parse(localStorage.getItem(downloads[1].payload.storage)||'{}').data?.runs);
	}`)
	wbnbWait(t, page, "standalone program executes and stores data", `()=>runs()===1`)
	if !page.MustEval(`()=>{
		const frame=player().querySelector('iframe');
		return !player().defaultView.injected && frame.hasAttribute('srcdoc') &&
			frame.getAttribute('sandbox')==='allow-scripts allow-pointer-lock' &&
			!player().querySelector('script[src],link[href]') &&
			!player().defaultView.performance.getEntriesByType('resource').some(e=>/^https?:/.test(e.name));
	}`).Bool() {
		t.Fatal("standalone player must stay self-contained and isolate the program")
	}
	page.MustEval(`()=>player().getElementById('restart').click()`)
	wbnbWait(t, page, "the next run reads the same local save", `()=>runs()===2`)

	// An exported program that asks for the microphone or the camera carries wasbas-devices.js: the consent bar
	// appears in the export page, Deny answers False, and the page holds the hidden camera button.
	t.Run("devices", func(t *testing.T) {
		click("view-code")
		wbnbSetText(t, page, "device program", "Print CamRequest(): Print MicOn()\n")
		click("export")
		page.MustEval(`()=>document.querySelector('.wb-export input').value='Devices'`)
		click("download")
		wbnbWait(t, page, "capture the device export", `()=>!!downloads.find(d=>d.name==='Devices.html')?.html`)
		html := page.MustEval(`()=>downloads.find(d=>d.name==='Devices.html').html`).String()
		path := filepath.Join(t.TempDir(), "devices.html")
		if err := os.WriteFile(path, []byte(html), 0o600); err != nil {
			t.Fatal(err)
		}
		exported := page.Browser().MustPage()
		defer exported.Close()
		exported.MustEvalOnNewDocument(`(()=>{
			window.wbSeen={out:'',exit:''};
			window.addEventListener('message',e=>{
				const m=e.data||{};
				if(m.type==='wb:stdout')wbSeen.out+=m.text;
				else if(m.type==='wb:exit')wbSeen.exit=m.status;
			},true);
		})()`)
		fileURL := (&url.URL{Scheme: "file", Path: "/" + strings.TrimPrefix(filepath.ToSlash(path), "/")}).String()
		exported.MustNavigate(fileURL).MustWaitLoad()
		// MicOn only reads the state; CamRequest is the call that opens the consent bar.
		wbnbWait(t, exported, "the camera consent bar appears", `()=>!!document.querySelector('.wb-consent[data-kind="cam"]')`)
		exported.MustElement(`.wb-consent[data-kind="cam"] [data-act="deny"]`).MustClick()
		wbnbWait(t, exported, "the exported program ends", `()=>!!window.wbSeen.exit`)
		out := strings.Fields(exported.MustEval(`()=>wbSeen.out`).String())
		if len(out) != 2 || out[0] != "False" || out[1] != "False" {
			t.Fatalf("stdout after Deny = %q, want False False", out)
		}
		if !exported.MustEval(`()=>!!document.getElementById('cam')`).Bool() {
			t.Fatal("the export page must hold a #cam button")
		}
	})

	// Programs that use the AI models cannot be exported until stage 4: the dialog shows the refusal text and
	// no file is produced.
	t.Run("ai", func(t *testing.T) {
		click("view-code")
		wbnbSetText(t, page, "ai program", "Print AiReady()\n")
		before := page.MustEval(`()=>downloads.length`).Int()
		click("export")
		page.MustEval(`()=>document.querySelector('.wb-export input').value='AiRefused'`)
		click("download")
		wbnbWait(t, page, "the refusal text is shown", `()=>{
			const status=document.querySelector('.wb-export [data-error="true"]');
			return !!status && status.textContent.length>0 && !status.textContent.includes('wasbas.export.ai_later');
		}`)
		if page.MustEval(`()=>downloads.length`).Int() != before || page.MustEval(`()=>downloads.some(d=>d.name==='AiRefused.html')`).Bool() {
			t.Fatal("an AI program must not produce an export file")
		}
	})
}
