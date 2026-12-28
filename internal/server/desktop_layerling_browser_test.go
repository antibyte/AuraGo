package server

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/forma"
	"aurago/internal/i18n"
	"aurago/internal/layerling"
	"aurago/ui"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// Exercises the real Desktop loader/channel, real CAD/WASM, broker and rooted files.
func TestLayerlingDesktopBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	var bin string
	for _, candidate := range []string{`C:\Program Files\Google\Chrome\Application\chrome.exe`, `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`, "chromium"} {
		if p, e := exec.LookPath(candidate); e == nil {
			bin = p
			break
		}
	}
	if bin == "" {
		t.Skip("Chrome or Edge required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Minute)
	defer cancel()
	control, err := launcher.New().Context(ctx).Bin(bin).Headless(true).NoSandbox(true).Set("enable-unsafe-swiftshader").Launch()
	if err != nil {
		t.Fatal(err)
	}
	browser := rod.New().ControlURL(control)
	if err = browser.Connect(); err != nil {
		t.Fatal(err)
	}
	defer browser.Close()
	s := newDesktopFilesystemTestServer(t)
	s.Cfg.VirtualDesktop.Layerling.Enabled = true
	s.Cfg.VirtualDesktop.Layerling.AgentAccess = "write"
	s.Cfg.VirtualDesktop.AllowAgentControl = true
	s.Cfg.Tools.VirtualDesktop.Enabled = true
	s.Cfg.Forma.Enabled = true
	s.Cfg.Forma.ReadOnly = true
	t.Cleanup(s.closeForma)
	i18n.Load(ui.Content, slog.Default())
	read := func(p string) string {
		b, e := ui.Content.ReadFile(p)
		if e != nil {
			t.Fatal(e)
		}
		return string(b)
	}
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(read("desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	scripts := `<script type="application/json" id="aurago-template-data">__DATA__</script><script src="/js/shared/template-data.js"></script><script>window._auragoSharedInitialized=true;</script><script src="/js/shared/shared-core.js"></script><script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/layerling-shell.js"></script><script src="/layerling-fixture.js"></script>`
	html = strings.Replace(html, "</body>", scripts+"</body>", 1)
	shell := read("js/desktop/bundles/main.bundle.js")
	if !strings.Contains(shell, "if (options && options.allowPopups) sandboxFlags.push('allow-popups');") || !strings.Contains(shell, "allowSameOrigin: true, allowDownloads: true, allowPopups: true") {
		t.Fatal("generated Desktop bundle does not include Layerling's scoped second-view popup permission")
	}
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("shell seam missing")
	}
	shell = shell[:cut] + `ensureSDKFrameLifecycleObserver();window.addEventListener('message',handleSDKChannelHandshake);const oldOfficeContext=officeAppContext;officeAppContext=c=>({...oldOfficeContext(c),confirmDialog:async()=>true,loadBootstrap:async()=>{}});window.cadTest={state,openApp,loadIconManifest,closeWindow,buildWindowAIContext};})();`
	mux := http.NewServeMux()
	h := registerLayerlingRoutes(mux, s)
	h.assets = os.DirFS("../../ui/js/vendor/layerling")
	s.registerFormaRoutes(mux)
	formaAccess, err := s.openForma(ctx, formaStudio, false)
	if err != nil {
		t.Fatal(err)
	}
	formaCases := []struct {
		unit, box string
		mm        [3]float64
		fit       bool
	}{
		{"mm", "7, 11, 13", [3]float64{7, 11, 13}, false},
		{"cm", "3.2, 2, 1", [3]float64{32, 20, 10}, false},
		{"m", "0.065, 0.034, 0.022", [3]float64{65, 34, 22}, false},
		{"m", "4.5, 1.01, 0.98", [3]float64{4500, 1010, 980}, true},
	}
	var formaModel forma.Revision
	for _, tc := range formaCases {
		source := fmt.Sprintf("units(%q)\npart = box(%s)", tc.unit, tc.box)
		build, err := formaAccess.engine.Build(ctx, source)
		if err != nil {
			t.Fatal(err)
		}
		formaModel, err = formaAccess.library.Save(ctx, formaOwnerScope, forma.SaveRequest{
			ID: formaModel.ID, ExpectedRevision: formaModel.Revision, Name: "Forma handoff", Source: source, Build: build,
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	const coloredSource = `units("m")
chassis = box(4.5, 1.01, 0.5) | move(0, 0, 0.25) | color(0, 0, 1)
roof = box(1.2, 0.8, 0.45) | move(0.4, 0, 0.725) | color(1, 0, 0)`
	coloredBuild, err := formaAccess.engine.Build(ctx, coloredSource)
	if err != nil {
		t.Fatal(err)
	}
	colored, err := formaAccess.library.Save(ctx, formaOwnerScope, forma.SaveRequest{
		Name: "Colored Forma parts", Source: coloredSource, Build: coloredBuild,
	})
	if err != nil {
		t.Fatal(err)
	}
	mux.Handle("/", http.FileServer(http.FS(ui.Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		data := uiTemplateData("de", "desktop")
		fmt.Fprint(w, strings.Replace(html, "__DATA__", fmt.Sprint(data["TemplateDataJSON"]), 1))
	})
	mux.HandleFunc("/api/i18n", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"data":%s}`, getI18NJSONForSections(normalizeLang(r.URL.Query().Get("lang")), strings.Split(r.URL.Query().Get("sections"), ",")...))
	})
	mux.HandleFunc("/layerling-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/layerling-fixture.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, layerlingBrowserFixture)
	})
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage().Timeout(7 * time.Minute)
	defer page.Close()
	var networkMu sync.Mutex
	var external []string
	networkCtx, networkCancel := context.WithCancel(ctx)
	defer networkCancel()
	go page.Context(networkCtx).EachEvent(func(event *proto.NetworkRequestWillBeSent) {
		url := event.Request.URL
		if (strings.HasPrefix(url, "http:") || strings.HasPrefix(url, "https:")) && !strings.HasPrefix(url, origin.URL+"/") {
			networkMu.Lock()
			external = append(external, url)
			networkMu.Unlock()
		}
	})()
	page.MustSetViewport(1440, 1000, 1, false)
	page.MustNavigate(origin.URL + "/fixture").MustWaitLoad()
	deadline := time.Now().Add(70 * time.Second)
	for time.Now().Before(deadline) {
		if page.MustEval(`()=>!!window.LayerlingApp && [...cadTest.state.windows.values()].some(w=>LayerlingApp.editorId(w.id))`).Bool() {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
	owner := layerling.WithOwner(ctx, h.broker, "local-desktop", func() bool { return true })
	list, e := layerling.Execute(owner, "list_editors", "", json.RawMessage(`{}`))
	if e != nil {
		t.Fatal(e)
	}
	var editors []struct {
		ID       string `json:"editor_id"`
		WindowID string `json:"window_id"`
	}
	json.Unmarshal(list, &editors)
	if len(editors) != 1 {
		t.Fatalf("editor startup: %s; errors %s; status %s; frame %s", list, page.MustEval(`()=>JSON.stringify(cadErrors)`).Str(), page.MustEval(`()=>document.querySelector('.vd-layerling-status')?.textContent`).Str(), page.MustEval(`()=>document.querySelector('.vd-layerling-frame')?.contentDocument?.body?.innerText?.slice(0,1200)||'no frame'`).Str())
	}
	id := editors[0].ID
	firstID, firstWindow := id, editors[0].WindowID
	if !page.MustEval(`id=>cadTest.state.windows.get(id).maximized`, firstWindow).Bool() {
		t.Fatal("first start not maximized")
	}
	frame := page.MustElement(".vd-layerling-frame").MustFrame()
	frame.MustWait(`()=>[...document.querySelectorAll('button')].some(button=>/second view|zweite ansicht|zweites fenster/i.test([button.getAttribute('aria-label'),button.title,button.innerText].join(' ')))`)
	var secondViewButton *rod.Element
	for _, button := range frame.MustElements("button") {
		label, title := button.MustAttribute("aria-label"), button.MustAttribute("title")
		searchText := button.MustText()
		if label != nil {
			searchText += " " + *label
		}
		if title != nil {
			searchText += " " + *title
		}
		if strings.Contains(strings.ToLower(searchText), "second view") || strings.Contains(strings.ToLower(searchText), "zweite ansicht") || strings.Contains(strings.ToLower(searchText), "zweites fenster") {
			secondViewButton = button
			break
		}
	}
	if secondViewButton == nil {
		t.Fatalf("Layerling second-view control was not found; buttons: %s", frame.MustEval(`()=>JSON.stringify([...document.querySelectorAll('button')].map(button=>[button.getAttribute('aria-label'),button.title,button.innerText]))`).Str())
	}
	secondViewButton.MustClick()
	var secondView *rod.Page
	var observedPages []string
	popupDeadline := time.Now().Add(15 * time.Second)
	for secondView == nil && time.Now().Before(popupDeadline) {
		pages, err := browser.Pages()
		if err != nil {
			t.Fatal(err)
		}
		observedPages = observedPages[:0]
		for _, candidate := range pages {
			if info, err := candidate.Info(); err == nil {
				observedPages = append(observedPages, info.URL)
				if strings.HasSuffix(info.URL, "/api/desktop/layerling/ui/view.html") {
					secondView = candidate
					break
				}
			}
		}
		if secondView == nil {
			time.Sleep(100 * time.Millisecond)
		}
	}
	if secondView == nil {
		t.Fatalf("Layerling's second-view button did not open its separate view page; pages=%q", observedPages)
	}
	defer secondView.Close()
	secondView.Timeout(20 * time.Second).MustWait(`()=>document.readyState==='complete'`)
	secondView.MustWait(`()=>[...document.querySelectorAll('canvas')].some(canvas=>canvas.isConnected&&canvas.getBoundingClientRect().width>0&&canvas.getBoundingClientRect().height>0)`)
	if !page.MustEval(`id=>!!LayerlingApp.editorId(id)&&document.querySelector('.vd-layerling-frame')?.offsetWidth>0`, firstWindow).Bool() {
		t.Fatal("opening the second view replaced or hid the original Layerling editor")
	}
	command := func(op string, args interface{}) map[string]interface{} {
		t.Helper()
		raw, _ := json.Marshal(args)
		result, err := layerling.Execute(owner, op, id, raw)
		if err != nil {
			t.Fatalf("%s: %v; browser %s", op, err, page.MustEval(`()=>JSON.stringify(cadErrors)`).Str())
		}
		var v map[string]interface{}
		if json.Unmarshal(result, &v) != nil {
			t.Fatalf("%s result: %s", op, result)
		}
		return v
	}
	scene := func() map[string]interface{} { return command("get_scene", map[string]interface{}{}) }
	if scene()["shapeCount"] != float64(0) {
		t.Fatal("new editor not empty")
	}
	for index, tc := range formaCases {
		page.MustEval(`(modelId,revision)=>cadTest.openApp('layerling',{forceNew:true,formaImport:{modelId,revision}})`, formaModel.ID, index+1)
		page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.context?.formaImport && LayerlingApp.editorId(w.id))`)
		formaWindow := page.MustEval(`()=>[...cadTest.state.windows.values()].find(w=>w.context?.formaImport).id`).Str()
		id = page.MustEval(`id=>LayerlingApp.editorId(id)`, formaWindow).Str()
		imported := scene()
		shapes, ok := imported["shapes"].([]interface{})
		if !ok || len(shapes) != 1 {
			t.Fatalf("expected one Forma mesh from %s in the new editor: %+v", tc.unit, imported)
		}
		part, _ := shapes[0].(map[string]interface{})
		dimensions, _ := part["dimensions"].(map[string]interface{})
		scale := 1.0
		if tc.fit {
			workspace, _ := imported["workspace"].(map[string]interface{})
			width, _ := workspace["width"].(float64)
			depth, _ := workspace["depth"].(float64)
			scale = math.Min(width/tc.mm[0], depth/tc.mm[1])
			if !(scale > 0 && scale < 1) {
				t.Fatalf("invalid workplane for oversized Forma fixture: %v", workspace)
			}
		}
		for axis, key := range []string{"width", "depth", "height"} {
			size, ok := dimensions[key].(float64)
			want := tc.mm[axis] * scale
			if !ok || math.Abs(size-want) > 0.01 {
				t.Fatalf("Forma import from %s has %s %v mm, want %v", tc.unit, key, size, want)
			}
		}
		if tc.fit {
			position, _ := part["position"].(map[string]interface{})
			if position["x"] != float64(0) || position["z"] != float64(0) {
				t.Fatalf("Forma fit is not centered on the workplane: %v", position)
			}
			status := page.MustEval(`id=>cadTest.state.windows.get(id).element.querySelector('.vd-layerling-status')?.textContent`, formaWindow).Str()
			if !strings.Contains(status, "4,44") {
				t.Fatalf("Forma fit must disclose the localized scale in the editor: %q", status)
			}
		}
		if !page.MustEval(`async id=>{
			const target = cadTest.state.windows.get(id);
			const files = await (await fetch('/api/desktop/layerling/files?path=Documents/Layerling')).json();
			return !target.context.path && files.files.length === 0;
		}`, formaWindow).Bool() {
			t.Fatal("Forma transfer created a workspace file")
		}
		page.MustEval(`async id=>{await cadTest.closeWindow(id);}`, formaWindow)
	}
	page.MustEval(`(modelId,revision)=>cadTest.openApp('layerling',{forceNew:true,formaImport:{modelId,revision,format:'3mf'}})`, colored.ID, colored.Revision)
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.context?.formaImport?.format==='3mf' && LayerlingApp.editorId(w.id))`)
	partsWindow := page.MustEval(`()=>[...cadTest.state.windows.values()].find(w=>w.context?.formaImport?.format==='3mf').id`).Str()
	id = page.MustEval(`id=>LayerlingApp.editorId(id)`, partsWindow).Str()
	readParts := func() map[string]map[string]interface{} {
		t.Helper()
		view := scene()
		shapes, ok := view["shapes"].([]interface{})
		if !ok || len(shapes) != 2 {
			status := page.MustEval(`id=>cadTest.state.windows.get(id).element.querySelector('.vd-layerling-status').textContent`, partsWindow).Str()
			t.Fatalf("expected two named 3MF bodies: %v, status %q", view, status)
		}
		parts := make(map[string]map[string]interface{})
		for _, raw := range shapes {
			part := raw.(map[string]interface{})
			name := part["name"].(string)
			for _, suffix := range []string{"chassis", "roof"} {
				if strings.HasSuffix(name, " "+suffix) {
					parts[suffix] = part
				}
			}
		}
		if len(parts) != 2 {
			t.Fatalf("the 3MF part names were lost: %v", shapes)
		}
		return parts
	}
	parts := readParts()
	if parts["chassis"]["color"] != "#0000ff" || parts["roof"]["color"] != "#ff0000" {
		t.Fatalf("the 3MF parts lost their Forma colors: %+v", parts)
	}
	basePos := parts["chassis"]["position"].(map[string]interface{})
	roofPos := parts["roof"]["position"].(map[string]interface{})
	if width := parts["chassis"]["dimensions"].(map[string]interface{})["width"].(float64); math.Abs(width-180) > 0.01 ||
		math.Abs(roofPos["x"].(float64)-basePos["x"].(float64)-16) > 0.01 ||
		math.Abs(roofPos["elevation"].(float64)-20) > 0.01 {
		t.Fatalf("the 3MF fit changed the relative placement or expected size: %+v", parts)
	}
	command("update_object", map[string]interface{}{"id": parts["roof"]["id"], "color": "#00ff00"})
	parts = readParts()
	if parts["roof"]["color"] != "#00ff00" || parts["chassis"]["color"] != "#0000ff" {
		t.Fatalf("the Layerling agent could not recolor the roof independently: %+v", parts)
	}
	page.MustEval(`async id=>{await cadTest.closeWindow(id);}`, partsWindow)
	id = firstID
	if scene()["shapeCount"] != float64(0) {
		t.Fatal("Forma import changed the existing editor")
	}
	fullscreen := page.MustElement(`[data-action="fullscreen"]`)
	page.MustEval(`()=>document.querySelector('.vd-layerling').requestFullscreen=()=>Promise.reject(new Error('fixture denial'))`)
	fullscreen.MustClick()
	page.MustWait(`()=>document.querySelector('.vd-layerling-status.is-error')?.textContent.includes('Vollbildmodus')`)
	if page.MustEval(`()=>!!document.fullscreenElement`).Bool() {
		t.Fatal("denied fullscreen request changed the display mode")
	}
	page.MustEval(`()=>delete document.querySelector('.vd-layerling').requestFullscreen`)
	fullscreen.MustClick()
	page.MustWait(`()=>document.fullscreenElement?.matches('.vd-layerling') && document.querySelector('[data-action="fullscreen"]').getAttribute('aria-pressed')==='true'`)
	if fullscreen.MustText() != "Vollbild beenden" {
		t.Fatal("fullscreen exit control not localized")
	}
	page.MustEval(`id=>cadTest.state.windows.get(id).element.querySelector('[data-action="save"]').click()`, firstWindow)
	page.MustElement("[data-file-dialog-filename]").MustSelectAllText().MustInput("First.lyl")
	// The native picker lives in the browser's top layer, outside the fullscreen subtree.
	// Check the actual click target while the editor is still fullscreen.
	if !page.MustEval(`() => {
		const field = document.querySelector('dialog.vd-file-dialog-backdrop:modal [data-file-dialog-filename]');
		if (!field || !document.fullscreenElement?.matches('.vd-layerling')) return false;
		const r = field.getBoundingClientRect();
		return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === field;
	}`).Bool() {
		t.Fatal("save dialog hidden behind fullscreen")
	}
	// Browser-driven exits (including Esc) must keep an open dialog usable and focused.
	page.MustEval(`()=>document.exitFullscreen()`)
	page.MustWait(`()=>!document.fullscreenElement && document.querySelector('.vd-file-dialog-backdrop').parentElement===document.body && document.querySelector('[data-action="fullscreen"]').getAttribute('aria-pressed')==='false'`)
	if !page.MustEval(`()=>document.activeElement.matches('[data-file-dialog-filename]')`).Bool() {
		t.Fatal("fullscreen exit lost file dialog focus")
	}
	page.MustElement("[data-file-dialog-confirm]").MustClick()
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.context?.path==='Documents/Layerling/First.lyl')`)
	fullscreen.MustClick()
	page.MustWait(`()=>!!document.fullscreenElement`)
	fullscreen.MustClick()
	page.MustWait(`()=>!document.fullscreenElement`)
	if page.MustEval(`id=>LayerlingApp.editorId(id)`, firstWindow).Str() != firstID {
		t.Fatal("fullscreen toggle replaced the connected editor")
	}
	command("create_shape", map[string]interface{}{"kind": "box", "name": "Block", "width": 30, "depth": 20, "height": 10})
	state := scene()
	shapes, ok := state["shapes"].([]interface{})
	if !ok || len(shapes) != 1 {
		t.Fatalf("shape creation: %v", state)
	}
	block := shapes[0].(map[string]interface{})["id"].(string)
	command("update_object", map[string]interface{}{"id": block, "width": 32})
	command("create_shape", map[string]interface{}{"kind": "cylinder", "name": "Bore", "width": 5, "depth": 5, "height": 20, "elevation": -5})
	shapes = scene()["shapes"].([]interface{})
	var bore string
	for _, shape := range shapes {
		v := shape.(map[string]interface{})
		if v["name"] == "Bore" {
			bore = v["id"].(string)
		}
	}
	command("boolean_cut", map[string]interface{}{"solidIds": []string{block}, "holeIds": []string{bore}})
	shapes = scene()["shapes"].([]interface{})
	block = shapes[0].(map[string]interface{})["id"].(string)
	command("apply_edge_treatment", map[string]interface{}{"id": block, "kind": "fillet", "edgeIds": "top", "amount": 0.5})
	command("save_project", map[string]interface{}{"path": "Documents/Layerling/browser.lyl"})
	for _, format := range []string{"stl", "obj", "3mf", "step", "png"} {
		command("export_model", map[string]interface{}{"path": "Documents/Layerling/browser." + format, "format": format})
	}
	preview := command("capture_image", map[string]interface{}{})
	if !strings.HasPrefix(fmt.Sprint(preview["artifact"]), layerlingBase+"preview/") {
		t.Fatal("preview leaked image bytes")
	}
	page.MustEval(`()=>cadTest.openApp('layerling',{forceNew:true})`)
	deadline = time.Now().Add(40 * time.Second)
	for time.Now().Before(deadline) {
		list, _ = layerling.Execute(owner, "list_editors", "", json.RawMessage(`{}`))
		json.Unmarshal(list, &editors)
		if len(editors) == 2 {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
	if len(editors) != 2 {
		t.Fatalf("second editor: %s", list)
	}
	for _, editor := range editors {
		if editor.ID != id {
			id = editor.ID
			break
		}
	}
	if scene()["shapeCount"] != float64(0) {
		t.Fatal("editor state leaked")
	}
	command("open_project", map[string]interface{}{"path": "Documents/Layerling/browser.lyl"})
	if scene()["shapeCount"] == float64(0) {
		t.Fatal("saved project did not reopen")
	}
	secondID := id
	var secondWindow string
	for _, editor := range editors {
		if editor.ID == id {
			secondWindow = editor.WindowID
		}
	}
	// A stale agent save must fail; the user's conflict modal offers cancel and copy.
	id = firstID
	command("create_shape", map[string]interface{}{"kind": "box", "name": "Concurrent"})
	command("save_project", map[string]interface{}{"path": "Documents/Layerling/browser.lyl"})
	id = secondID
	command("create_shape", map[string]interface{}{"kind": "sphere", "name": "Other window"})
	if _, err := layerling.Execute(owner, "save_project", id, json.RawMessage(`{"path":"Documents/Layerling/browser.lyl"}`)); err == nil {
		t.Fatal("stale agent save overwrote project")
	}
	clickSave := func() {
		page.MustEval(`id=>cadTest.state.windows.get(id).element.querySelector('[data-action="save"]').click()`, secondWindow)
	}
	secondFullscreen := page.MustElement(fmt.Sprintf(`[data-window-id="%s"] [data-action="fullscreen"]`, secondWindow))
	secondFullscreen.MustClick()
	page.MustWait(`()=>!!document.fullscreenElement`)
	clickSave()
	page.MustElement(".vd-modal [data-cancel]").MustFocus()
	if !page.MustEval(`()=>document.fullscreenElement.contains(document.querySelector('.vd-modal-backdrop'))`).Bool() {
		t.Fatal("conflict dialog hidden behind fullscreen")
	}
	page.MustEval(`()=>document.exitFullscreen()`)
	page.MustWait(`()=>document.querySelector('.vd-modal-backdrop').parentElement===document.body && document.activeElement.matches('.vd-modal [data-cancel]')`)
	page.MustElement(".vd-modal [data-cancel]").MustClick()
	secondFullscreen.MustClick()
	page.MustWait(`()=>!!document.fullscreenElement`)
	clickSave()
	page.MustElement(".vd-modal [data-choice=copy]").MustClick()
	page.MustElement("[data-file-dialog-filename]").MustSelectAllText().MustInput("manual.lyl")
	page.MustElement("[data-file-dialog-confirm]").MustClick()
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.context?.path==='Documents/Layerling/manual.lyl')`)
	for _, format := range []string{"stl", "obj", "3mf", "step"} {
		command("import_model", map[string]interface{}{"path": "Documents/Layerling/browser." + format})
	}
	svg := `<svg xmlns="http://www.w3.org/2000/svg" width="20mm" height="20mm" viewBox="0 0 20 20"><path d="M0 0H20V20H0Z"/></svg>`
	page.MustEval(`async data=>{const r=await fetch('/api/desktop/layerling/file?path=Documents/Layerling/shape.svg',{method:'PUT',headers:{'If-None-Match':'*'},body:data});if(!r.ok)throw Error('SVG fixture');}`, svg)
	command("import_model", map[string]interface{}{"path": "Documents/Layerling/shape.svg"})
	command("save_project", map[string]interface{}{"path": "Documents/Layerling/imports.lyl"})
	for _, badPath := range []string{"Documents/Layerling/missing.lyl", "Documents/Layerling/broken.lyl"} {
		if strings.HasSuffix(badPath, "broken.lyl") {
			page.MustEval(`async()=>{const r=await fetch('/api/desktop/layerling/file?path=Documents/Layerling/broken.lyl',{method:'PUT',headers:{'If-None-Match':'*'},body:'invalid project'});if(!r.ok)throw Error('Invalid project fixture');}`)
		}
		args, _ := json.Marshal(map[string]string{"path": badPath})
		if _, err := layerling.Execute(owner, "open_project", id, args); err == nil {
			t.Fatal("invalid project accepted", badPath)
		}
	}
	if !page.MustEval(`async()=>{for(const file of ['guide/','anleitung/']){const r=await fetch('/api/desktop/layerling/ui/'+file);if(!r.ok||!(await r.text()).includes('/api/desktop/layerling/ui/assets/'))return false;}return (await navigator.serviceWorker.getRegistrations()).length===0;}`).Bool() {
		t.Fatal("offline guides or service worker isolation failed")
	}
	// Real close guards finish saving; reopening must preserve the imported scene.
	count := scene()["shapeCount"]
	page.MustEval(`async id=>{await cadTest.closeWindow(id);}`, secondWindow)
	page.MustWait(`()=>!document.fullscreenElement`)
	page.MustEval(`()=>cadTest.openApp('layerling',{path:'Documents/Layerling/imports.lyl',forceNew:true})`)
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.context?.path==='Documents/Layerling/imports.lyl'&&LayerlingApp.editorId(w.id))`)
	id = page.MustEval(`()=>{const w=[...cadTest.state.windows.values()].find(w=>w.context?.path==='Documents/Layerling/imports.lyl');return LayerlingApp.editorId(w.id);}`).Str()
	if scene()["shapeCount"] != count {
		t.Fatal("close/reopen lost shapes")
	}
	// Restore an unsaved browser draft using the persisted Desktop window key.
	page.MustEval(`()=>cadTest.openApp('layerling',{forceNew:true,sessionRestore:{key:'cad-recovery-fixture'}})`)
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.sessionKey==='cad-recovery-fixture'&&LayerlingApp.editorId(w.id))`)
	id = page.MustEval(`()=>LayerlingApp.editorId([...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-fixture').id)`).Str()
	command("create_shape", map[string]interface{}{"kind": "box", "name": "Recovery"})
	page.MustEval(`async()=>{await cadTest.closeWindow([...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-fixture').id);}`)
	page.MustEval(`()=>cadTest.openApp('layerling',{forceNew:true,sessionRestore:{key:'cad-recovery-fixture'}})`)
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.sessionKey==='cad-recovery-fixture'&&LayerlingApp.editorId(w.id))`)
	id = page.MustEval(`()=>LayerlingApp.editorId([...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-fixture').id)`).Str()
	if scene()["shapeCount"] != float64(1) {
		t.Fatal("draft recovery failed")
	}
	page.MustEval(`async()=>{await cadTest.closeWindow([...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-fixture').id);}`)
	page.MustEval(`()=>cadTest.openApp('layerling',{forceNew:true,sessionRestore:{key:'cad-recovery-picker'}})`)
	page.MustWait(`()=>[...cadTest.state.windows.values()].some(w=>w.sessionKey==='cad-recovery-picker'&&LayerlingApp.editorId(w.id))`)
	id = page.MustEval(`()=>LayerlingApp.editorId([...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-picker').id)`).Str()
	page.MustEval(`()=>[...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-picker').element.querySelector('[data-action="recover"]').click()`)
	page.MustElement(".vd-modal [data-choice]").MustClick()
	page.MustWait(`()=>![...document.querySelectorAll('.vd-layerling-status')].some(el=>el.textContent.includes('geladen'))`)
	if scene()["shapeCount"] != float64(1) {
		t.Fatal("closed-window draft picker failed")
	}
	// All themes and viewport sizes exercise the actual embedded app.
	if err = os.MkdirAll("../../reports/layerling", 0700); err != nil {
		t.Fatal(err)
	}
	for _, theme := range []string{"standard", "fruity"} {
		for _, mode := range []string{"light", "dark"} {
			for _, width := range []int{1440, 760} {
				page.MustSetViewport(width, 900, 1, false)
				want := "dark"
				if theme == "fruity" && mode == "light" {
					want = "light"
				}
				// The editor reads fruityMode, while the surrounding desktop materials use scheme.
				page.MustEval(`(theme, fruityMode, scheme) => {
					Object.assign(document.body.dataset, {theme, fruityMode, scheme});
				}`, theme, mode, want)
				page.MustWait(`theme=>[...document.querySelectorAll('.vd-layerling-frame')].every(f=>f.contentDocument.documentElement.dataset.theme===theme)`, want)
				if !page.MustEval(`()=>[...document.querySelectorAll('.vd-layerling')].every(el=>el.scrollWidth<=el.clientWidth+1)`).Bool() {
					t.Fatal("horizontal overflow", theme, mode, width)
				}
				page.MustScreenshot(fmt.Sprintf("../../reports/layerling/%s-%s-%d.png", theme, mode, width))
				activeWindow := page.MustEval(`()=>[...cadTest.state.windows.values()].find(w=>w.sessionKey==='cad-recovery-picker').id`).Str()
				control := page.MustElement(fmt.Sprintf(`[data-window-id="%s"] [data-action="fullscreen"]`, activeWindow))
				control.MustClick()
				page.MustWait(`()=>!!document.fullscreenElement`)
				if !page.MustEval(`()=>{const el=document.fullscreenElement,r=el.getBoundingClientRect(),frame=el.querySelector('iframe').getBoundingClientRect();return r.x===0 && r.y===0 && Math.abs(r.width-innerWidth)<2 && Math.abs(r.height-innerHeight)<2 && el.scrollWidth<=el.clientWidth+1 && frame.height>innerHeight*0.6;}`).Bool() {
					t.Fatal("fullscreen editor does not fill viewport", theme, mode, width)
				}
				page.MustScreenshot(fmt.Sprintf("../../reports/layerling/fullscreen-%s-%s-%d.png", theme, mode, width))
				control.MustClick()
				page.MustWait(`()=>!document.fullscreenElement`)
			}
		}
	}
	page.MustEval(`()=>document.documentElement.lang='fr'`)
	page.MustWait(`()=>[...document.querySelectorAll('.vd-layerling-frame')].every(f=>f.contentDocument.documentElement.lang==='en')`)
	page.MustEval(`()=>document.documentElement.lang='de'`)
	page.MustWait(`()=>[...document.querySelectorAll('.vd-layerling-frame')].every(f=>f.contentDocument.documentElement.lang==='de')`)
	// Unsupported GPU browsers retain a clear local message and no unusable editor.
	page.MustEval(`()=>{window.cadGetContext=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){return kind==='webgl2'?null:cadGetContext.call(this,kind,...args)};cadTest.openApp('layerling',{forceNew:true});}`)
	page.MustWait(`()=>[...document.querySelectorAll('.vd-layerling-status')].some(el=>el.textContent.includes('WebGL 2'))`)
	page.MustEval(`()=>HTMLCanvasElement.prototype.getContext=cadGetContext`)
	networkMu.Lock()
	defer networkMu.Unlock()
	if len(external) != 0 {
		t.Fatalf("external resource requests: %v", external)
	}
	if page.MustEval(`()=>cadErrors.length`).Int() != 0 {
		t.Fatalf("browser errors: %s", page.MustEval(`()=>JSON.stringify(cadErrors)`).Str())
	}
}

const layerlingBrowserFixture = `
window.cadErrors=[];addEventListener('error',e=>cadErrors.push(e.message));addEventListener('unhandledrejection',e=>cadErrors.push(String(e.reason)));
const realFetch=window.fetch.bind(window);window.fetch=(url,options)=>String(url).startsWith('/api/')&&!String(url).startsWith('/api/desktop/layerling/')&&!String(url).startsWith('/api/forma/')&&!String(url).startsWith('/api/i18n?')?Promise.resolve(new Response('{}')):realFetch(url,options);
(async()=>{document.documentElement.lang='de';cadTest.state.bootstrap={enabled:true,builtin_apps:[{id:'layerling',name:'Layerling',icon:'layerling',metadata:{open_maximized:'true'}}],apps:[],widgets:[],shortcuts:[],desktop_files:[],settings:{'appearance.theme':'standard','windows.restore_session':false}};document.body.dataset.theme='standard';document.body.dataset.animations='false';document.getElementById('vd-disabled').hidden=true;await cadTest.loadIconManifest();cadTest.openApp('layerling');})();
`
