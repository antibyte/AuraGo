package server

import (
	"bytes"
	"compress/zlib"
	"encoding/base64"
	"encoding/binary"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestWasBasNativeExportGate(t *testing.T) {
	s := wasbasInstallServer(t)
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	const page = `<script type="application/json" id="package">{"native":true,"scalar":{"wasm_b64":"AGFzbQEAAAA="}}</script>`
	request := func(target, name, origin, body string, want int) {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/wasbas/export?format=native&target="+target, strings.NewReader(body))
		req.Header.Set("Origin", origin)
		req.Header.Set("X-WasBas-Name", name)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("got %d, want %d", w.Code, want)
		}
		if want == 200 && (w.Header().Get("Cache-Control") != "no-store" || !bytes.HasPrefix(w.Body.Bytes(), []byte("MZ"))) {
			t.Fatal("invalid Windows download")
		}
	}
	const local = "http://example.com"
	request("windows_amd64", "App", "https://other.invalid", page, 403)
	s.Cfg.VirtualDesktop.ReadOnly = true
	request("windows_amd64", "App", local, page, 403)
	s.Cfg.VirtualDesktop.ReadOnly = false
	request("windows_amd64", "App", local, page, 200)
	request("windows_amd64", "App", local, "not a player", 400)
	request("../other", "App", local, page, 400)
	request("darwin_arm64", "..%2fApp", local, page, 400)
}

func TestWasBasNativeExportBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	page := wbnbPage(t, wasbasInstallServer(t))
	page.MustEval(`()=>{
		HTMLAnchorElement.prototype.click=async function(){
			const blob=await (await fetch(this.href)).blob();
			const reader=new FileReader();
			reader.onload=()=>window.download={name:this.download,base64:reader.result.split(',')[1]};
			reader.readAsDataURL(blob);
		};
		auditTest.openApp('wasbas');
	}`)
	click := func(name string) {
		t.Helper()
		wbnbClick(t, page, name, wbnbRoot+` [data-wb="`+name+`"]`)
	}
	wbnbWait(t, page, "the gallery", `()=>!!document.querySelector('.wb-app [data-id=pulse]')`)
	wbnbClick(t, page, "open preview", wbnbRoot+` [data-id="pulse"]`)
	wbnbWait(t, page, "a preview", `()=>document.querySelector('.wb-app')?.dataset.example==='pulse'`)
	click("view-code")
	wbnbSetText(t, page, "unsaved native program", `' PRIVATE EDITOR COMMENT
Dim runs As Integer = CInt(Val(LoadData("runs"))) + 1
SaveData "runs", Str(runs)
Print "WasBas Native OK"
Print "Launch"; runs
`)
	for i, target := range []string{"windows_amd64", "linux_amd64", "darwin_arm64", "android"} {
		if i == 2 {
			page.MustSetViewport(390, 844, 1, true)
		}
		click("export")
		wbnbWait(t, page, "assets loaded", `()=>document.querySelectorAll('.wb-asset-list input:checked').length===2`)
		if !page.MustEval(`(platform)=>{
			window.download=null;
			const d=document.querySelector('.wb-export');
			const mode=d.querySelector('[data-wb=type]'), target=d.querySelector('[data-wb=target]');
			const change=(el,value)=>{el.value=value;el.dispatchEvent(new Event('change'))};
			change(mode,'native'); change(target,'android');
			change(mode,'backend');
			if(target.options.length!==6||target.value==='android')return false;
			change(mode,'native'); change(target,platform);
			d.querySelectorAll('.wb-asset-list input').forEach(box=>box.click());
			const name=d.querySelector('[data-wb=filename]');
			name.value='x'.repeat(99)+'🌳';
			change(target,platform);
			if(!name.value.startsWith('x'.repeat(99)+'.'))return false;
			name.value='Wälder & Meer';
			return target.value===platform && target.options.length===7 && d.scrollWidth<=d.clientWidth+1 &&
				!d.querySelector('[data-wb=requirements]').hidden;
		}`, target).Bool() {
			t.Fatalf("invalid dialog for %s", target)
		}
		click("download")
		wbnbWait(t, page, "native download or error", `()=>!!window.download||!!document.querySelector('.wb-progress[data-error=true]')`)
		if !page.MustEval(`()=>!!window.download`).Bool() {
			t.Fatal(target, page.MustEval(`()=>document.querySelector('.wb-progress').textContent`).String())
		}
		data, err := base64.StdEncoding.DecodeString(page.MustEval(`()=>download.base64`).String())
		if err != nil {
			t.Fatal(err)
		}
		filename := page.MustEval(`()=>download.name`).String()
		if filename != "Wälder & Meer"+[]string{".exe", ".zip", ".zip", ".apk"}[i] ||
			!bytes.HasPrefix(data, []byte([]string{"MZ", "PK", "PK", "PK"}[i])) {
			t.Fatal(target, filename)
		}
		t.Logf("%s: %d bytes", target, len(data))
		if i != 0 {
			continue
		}
		end := len(data) - 28
		r, err := zlib.NewReader(bytes.NewReader(data[end-int(binary.LittleEndian.Uint32(data[end+16:])) : end]))
		if err != nil {
			t.Fatal(err)
		}
		document, err := io.ReadAll(r)
		r.Close()
		if err != nil || bytes.Contains(document, []byte("PRIVATE EDITOR COMMENT")) ||
			bytes.Contains(document, []byte("nova.wav")) || !bytes.Contains(document, []byte(`"native":true`)) ||
			!bytes.Contains(document, []byte("data-wb-native")) {
			t.Fatal("invalid offline player")
		}
		page.MustEval(`(html)=>{
			const iframe=document.createElement('iframe');
			iframe.id='native-preview';
			iframe.srcdoc=html;
			document.body.appendChild(iframe);
		}`, string(document))
		wbnbWait(t, page, "compiled program runs in a nested sandbox", `()=>{
			const doc=document.querySelector('#native-preview').contentDocument;
			const key=doc.getElementById('package')?.textContent;
			return key && Number(JSON.parse(localStorage.getItem(JSON.parse(key).storage)||'{}').data?.runs)===1 &&
				doc.querySelector('details:not([open]) #status') &&
				doc.querySelector('iframe').getAttribute('sandbox')==='allow-scripts allow-pointer-lock';
		}`)
		page.MustEval(`()=>document.querySelector('#native-preview').remove()`)
	}
}
