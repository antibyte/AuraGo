package ui

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"testing"
	"time"

	"aurago/internal/office"
	"aurago/internal/qrcode"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopSheetsAppBrowser(t *testing.T) {
	testSheetsAppBrowser(t, testSheetsAppWorkflows)
}

func TestDesktopSheetsAddressNavigationBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustSetViewport(390, 844, 1, false)
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');
  await app.state.load('Documents/AddressNavigation.xlsx','blank');
  if(!app.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  const address=document.querySelector('[data-address]');address.value='B4';address.focus();
 }`)
		page.Keyboard.MustType(input.Enter)
		page.MustWait(`()=>{
  const app=SheetsApp.instances.get('test'),selection=app.state.selection(),mount=document.querySelector('[data-engine]');
  const grid=mount.querySelector('[id^="univer-sheet-main-canvas"]');
  return selection.startRow===3&&selection.startColumn===1&&mount.contains(document.activeElement)&&grid&&
    (!grid.dataset.uUnitId||grid.dataset.uUnitId===app.book.getId())&&document.querySelector('[data-notice]').hidden;
 }`)
		page.Keyboard.MustType(input.ArrowRight)
		page.MustWait(`()=>{const range=SheetsApp.instances.get('test').state.selection();return range.startRow===3&&range.startColumn===2;}`)
		page.Keyboard.MustType(input.ArrowDown)
		page.MustWait(`()=>{const range=SheetsApp.instances.get('test').state.selection();return range.startRow===4&&range.startColumn===2;}`)
		page.MustSetViewport(1280, 720, 1, false)
		page.MustEval(`()=>{const address=document.querySelector('[data-address]');address.value='A1';address.focus();}`)
		page.Keyboard.MustType(input.Enter)
		page.MustWait(`()=>{const range=SheetsApp.instances.get('test').state.selection();return range.startRow===0&&range.startColumn===0&&document.querySelector('[data-engine]').contains(document.activeElement);}`)
		page.Keyboard.MustType(input.ArrowRight)
		page.MustWait(`()=>{const range=SheetsApp.instances.get('test').state.selection();return range.startRow===0&&range.startColumn===1;}`)
	})
}

func TestDesktopSheetsAddressNavigationDoesNotStealFocusBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');
  await app.state.load('Documents/AddressNavigation.xlsx','blank');
  if(!app.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  const address=document.querySelector('[data-address]');address.value='B4';address.focus();
 }`)
		page.Keyboard.MustType(input.Enter)
		page.MustEval(`()=>document.querySelector('[data-formula]').focus()`)
		page.MustWait(`()=>!!document.querySelector('[data-engine] [id^="univer-sheet-main-canvas"]')`)
		if got := page.MustEval(`()=>document.activeElement===document.querySelector('[data-formula]')`).Bool(); !got {
			t.Fatal("address navigation stole focus after the user moved to the formula field")
		}
	})
}

func TestDesktopSheetsBlankStartupDoesNotAutoSaveBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustWait(`()=>{
  const app=SheetsApp.instances.get('test');
  return !!app?.book&&document.querySelector('[data-loading]').hidden;
 }`)
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test'),url='/api/desktop/office/workbook?path='+encodeURIComponent(app.path);
  await new Promise(resolve=>setTimeout(resolve,1200));
  if(app.session.dirty)throw Error('A new blank workbook became dirty during startup');
  const before=await fetch(url);if(before.status!==404)throw Error('A blank workbook was written without user input: '+before.status);
  await app.act('save');
  const after=await fetch(url);if(!after.ok)throw Error('Explicit Save did not create the blank workbook: '+after.status);
  app.book.getActiveSheet().getRange('A1').setValue('User data');await app.session.save();
  if(app.session.dirty)throw Error('The edited workbook stayed dirty after Save');
 }`)
	})
}

// Preserved charts and unsupported conditional rules cannot follow structural edits. The editor
// locks structure and the conditional-formatting controls instead of failing the next save.
func TestDesktopSheetsLockedWorkbookBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');if(!app.session)throw Error(document.querySelector('[data-notice-text]').textContent);
  const check=(yes,message)=>{if(!yes)throw Error(message)},wait=()=>new Promise(resolve=>setTimeout(resolve,120));
  await app.state.load('Documents/NativeChart.xlsx');
  if(!app.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  check(app.state.aux.charts.length===1&&app.state.aux.charts[0].readonly,'Preserved chart missing');
  check(app.state.conditionsLocked===true,'Conditions must be locked');
  const notice=document.querySelector('[data-notice]');
  check(!notice.hidden&&notice.dataset.error!=='true','Limitations notice missing');
  check(document.querySelector('[data-notice] [data-action="retry"]').hidden,'Info notice must not offer Retry');
  await app.act('format');
  check(!document.querySelector('[data-panel-action="addCondition"]'),'Conditional formatting must be read-only');
  const sheet=app.book.getActiveSheet();
  sheet.getRange('A2').setValue('marker');await wait();
  sheet.insertRows(0,1);await wait();
  check(sheet.getRange('A2').getRawValue()==='marker','Structural edit was not blocked');
  check(document.querySelector('[data-notice-text]').textContent.length>0,'Missing structure notice');
  await app.state.save();check(!app.session.dirty,'Locked workbook could not be saved');
 }`)
	})
}

func TestDesktopSheetsCsvCancelBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');if(!app.session)throw Error(document.querySelector('[data-notice-text]').textContent);
  const check=(yes,message)=>{if(!yes)throw Error(message)},until=async condition=>{for(let i=0;i<200;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,25));}throw Error('CSV dialog timed out');};
  const path=app.path,book=app.book;
  const pending=app.state.load('Documents/cancel.csv');
  await until(()=>document.querySelector('.sheets-import-dialog'));
  document.querySelector('.sheets-import-dialog button[value="cancel"]').click();
  await pending;
  check(app.book===book&&app.path===path,'Cancelling the CSV import replaced the open workbook');
  check(document.querySelector('[data-loading]').hidden,'Cancelling the CSV import showed the load failure state');
  await app.state.save();check(!app.session.dirty,'Current workbook could not be saved after CSV cancel');
 }`)
	})
}

func TestDesktopSheetsLoadRecoveryBrowser(t *testing.T) {
	testSheetsAppBrowser(t, testSheetsLoadRecovery)
}

func TestDesktopSheetsVersionedAssetsBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');
  if(!app.session)throw Error(document.querySelector('[data-notice-text]').textContent);
  const legacy=await import('/js/vendor/sheets/engine.js');
  if(legacy.locales['en-US']['engine-formula'])throw Error('Legacy locale fixture was not loaded');
  await app.act('function');
  for(const name of ['SUM','AVERAGE','AVG']){
    if(!document.querySelector('[data-functions] [data-function="'+name+'"] small')?.textContent)throw Error('Missing function help: '+name);
  }
  const workers=performance.getEntriesByType('resource').filter(entry=>new URL(entry.name).pathname==='/js/vendor/sheets/worker.js');
  if(!workers.length||workers.some(entry=>new URL(entry.name).searchParams.get('v')!==BUILD_VERSION))throw Error('Unversioned formula worker');
  SheetsApp.dispose('test');
 }`)
	})
}

func TestDesktopSheetsDisposePendingFormulaProgressBrowser(t *testing.T) {
	testSheetsAppBrowser(t, func(t *testing.T, page *rod.Page) {
		page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');
  await app.state.prepareOutput();
  await app.api.executeCommand('formula.mutation.set-formula-calculation-notification',{stageInfo:{stage:1}},{onlyLocal:true});
  SheetsApp.dispose('test');
  await new Promise(resolve=>setTimeout(resolve,1100));
  if(sheetErrors.length)throw Error(sheetErrors.join('\n'));
 }`)
	})
}

func seedSheetsLockedWorkbook(t *testing.T, files map[string][]byte, versions map[string]int) {
	t.Helper()
	workbook := office.EditorWorkbook{
		ID: "native", Name: "Native", AppVersion: "1.0.4", Locale: "en-US",
		SheetOrder: []string{"s1"},
		Sheets: map[string]*office.EditorSheet{"s1": {
			ID: "s1", Name: "Data", RowCount: 100, ColumnCount: 10,
			DefaultRowHeight: 26, DefaultColumnWidth: 112,
			CellData: map[int]map[int]*office.EditorCell{
				0: {0: {Value: "Name", Type: 1}, 1: {Value: "Amount", Type: 1}},
				1: {0: {Value: "Rent", Type: 1}, 1: {Value: 1250.5, Type: 2}},
			},
			RowData: map[int]office.EditorDimension{}, ColumnData: map[int]office.EditorDimension{},
			MergeData: []office.EditorRange{}, Freeze: office.EditorFreeze{Row: -1, Column: -1},
			ZoomRatio: 1, ShowGridlines: 1,
		}},
		Styles: map[string]json.RawMessage{},
	}
	data, err := office.ApplyWorkbookEditorPatch(nil, office.WorkbookEditorPatch{SchemaVersion: 2, Workbook: workbook, Charts: []office.EditorChart{}, Images: []office.EditorImage{}})
	if err != nil {
		t.Fatal(err)
	}
	files["Documents/NativeChart.xlsx"] = data
	versions["Documents/NativeChart.xlsx"] = 1
}

func testSheetsAppBrowser(t *testing.T, check func(*testing.T, *rod.Page)) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome required")
	}
	var mu sync.Mutex
	files := map[string][]byte{}
	versions := map[string]int{}
	seedSheetsLockedWorkbook(t, files, versions)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/api/qr/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.URL.Path == "/api/qr/presets" {
			json.NewEncoder(w).Encode(qrcode.Presets())
			return
		}
		if r.URL.Path != "/api/qr/render" {
			http.NotFound(w, r)
			return
		}
		body, err := io.ReadAll(r.Body)
		var spec qrcode.QRSpec
		if err == nil {
			spec, err = qrcode.ParseConfig(r.Context(), body)
		}
		var result qrcode.Result
		if err == nil {
			result, err = qrcode.Render(r.Context(), spec)
		}
		if err != nil {
			w.WriteHeader(422)
			json.NewEncoder(w).Encode(map[string]string{"error": "QR render failed"})
			return
		}
		metadata, _ := json.Marshal(result.Metadata)
		w.Header().Set("X-QR-Metadata", string(metadata))
		w.Header().Set("X-QR-Width", fmt.Sprint(result.Metadata.Width))
		w.Header().Set("X-QR-Height", fmt.Sprint(result.Metadata.Height))
		w.Header().Set("X-QR-Verified", fmt.Sprint(result.Metadata.Verified))
		w.Header().Set("Content-Type", result.Metadata.MIME)
		w.Write(result.Data)
	})
	mux.HandleFunc("/js/vendor/sheets/engine.js", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("v") != "" {
			http.ServeFile(w, r, "js/vendor/sheets/engine.js")
			return
		}
		// Model a cached pre-1.0 bundle whose function catalog lived under sheets-formula.
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, `export * from '/js/vendor/sheets/engine.js?v=sheets-test';
import {locales as current} from '/js/vendor/sheets/engine.js?v=sheets-test';
const english={...current['en-US']};
english['sheets-formula']={...english['sheets-formula'],functionList:english['engine-formula'].functionList};
delete english['engine-formula'];
export const locales={...current,'en-US':english};`)
	})
	mux.HandleFunc("/api/desktop/office/workbook", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		path := r.URL.Query().Get("path")
		w.Header().Set("Content-Type", "application/json")
		if r.Method == "PATCH" {
			expected := fmt.Sprintf("%q", fmt.Sprint(versions[path]))
			if (versions[path] > 0 && r.Header.Get("If-Match") != expected) || (versions[path] == 0 && r.Header.Get("If-None-Match") != "*") {
				w.WriteHeader(412)
				fmt.Fprint(w, `{"error":"Conflict"}`)
				return
			}
			var patch struct {
				office.WorkbookEditorPatch
				SourceData []byte `json:"source_data"`
				SourcePath string `json:"source_path"`
			}
			if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
				w.WriteHeader(400)
				json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
			original := files[path]
			if versions[path] == 0 {
				if len(patch.SourceData) > 0 {
					original = patch.SourceData
				} else if patch.SourcePath != "" {
					original = files[patch.SourcePath]
				}
			}
			saved, err := office.ApplyWorkbookEditorPatch(original, patch.WorkbookEditorPatch)
			if err != nil {
				w.WriteHeader(400)
				json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
			files[path] = saved
			versions[path]++
		}
		if versions[path] == 0 {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("ETag", fmt.Sprintf("%q", fmt.Sprint(versions[path])))
		if r.Method == "GET" {
			doc, err := office.DecodeEditorWorkbook(files[path])
			if err != nil {
				w.WriteHeader(400)
				json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
				return
			}
			if path == "Documents/NativeChart.xlsx" {
				found := false
				for _, chart := range doc.Charts {
					if chart.ID == "native-chart" {
						found = true
					}
				}
				if !found {
					doc.Charts = append(doc.Charts, office.EditorChart{ID: "native-chart", Sheet: "s1", Type: "column", Title: "Native", Range: "A1:B2", Anchor: "D1", Width: 400, Height: 300, Legend: true, Readonly: true})
				}
				locked := false
				for _, limitation := range doc.Limitations {
					if limitation == "conditions_preserved" {
						locked = true
					}
				}
				if !locked {
					doc.Limitations = append(doc.Limitations, "conditions_preserved")
				}
			}
			// An answer cached before Univer 1.7 still carries the old locale id, which the
			// engine rejects; the app has to replace it before createWorkbook.
			doc.Workbook.Locale = "enUS"
			json.NewEncoder(w).Encode(struct {
				office.WorkbookEditorDocument
				SourceData []byte `json:"source_data"`
			}{doc, files[path]})
		} else {
			json.NewEncoder(w).Encode(map[string]interface{}{"source_data": files[path]})
		}
	})
	mux.HandleFunc("/api/desktop/download", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("path") != "Documents/cancel.csv" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		fmt.Fprint(w, "name;amount\nRent;1250\nFood;400\n")
	})
	mux.HandleFunc("/api/desktop/office/workbook/assist", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			SourceRevision uint64             `json:"source_revision"`
			Range          office.EditorRange `json:"range"`
		}
		if e := json.NewDecoder(r.Body).Decode(&body); e != nil {
			http.Error(w, "invalid", 400)
			return
		}
		json.NewEncoder(w).Encode(map[string]interface{}{"explanation": "Use SUM for the selected cells.", "source_revision": body.SourceRevision, "changes": []interface{}{map[string]interface{}{"row": body.Range.StartRow, "column": body.Range.StartColumn, "formula": "=SUM(2,3)"}}})
	})
	mux.HandleFunc("/sheets-app-fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/js/vendor/sheets/engine.css"><link rel="stylesheet" href="/css/desktop-app-sheets.css">
<style>html,body{margin:0;height:100%;font-family:system-ui}body{--vd-text:#e4e8f0;--vd-theme-app-bg:#141922;--vd-theme-panel-bg:#1b202a;--vd-theme-chrome-bg:#1d2430;--vd-theme-control-bg:#252d3a;--vd-theme-border:#ffffff1a;--vd-theme-muted:#a7b1c3;--vd-accent:#9abfff}body[data-fruity-mode=light]{--vd-text:#212b3c;--vd-theme-app-bg:#e2e7ee;--vd-theme-panel-bg:#e5e9ef;--vd-theme-chrome-bg:#d7dfe9;--vd-theme-control-bg:#f8fafc;--vd-theme-border:#65748c40;--vd-theme-muted:#536279;--vd-accent:#2169bd}#host{height:100%}</style></head><body class="desktop-body" data-theme="default"><div id="host"></div>
<script>window.BUILD_VERSION='sheets-test';window.sheetErrors=[];addEventListener('error',e=>sheetErrors.push(e.error?.stack||e.message));addEventListener('unhandledrejection',e=>sheetErrors.push(e.reason?.stack||String(e.reason)));</script>
<script src="/js/shared/lazy-assets.js"></script>
<script src="/js/desktop/core/module-loader.js"></script>
<script src="/chart.min.js"></script><script src="/js/desktop/core/print-runtime.js"></script><script src="/js/desktop/apps/writer-session.js"></script><script src="/js/desktop/apps/sheets-data.js"></script><script src="/js/desktop/apps/sheets-panels.js"></script><script src="/js/desktop/apps/sheets-charts.js"></script><script src="/js/desktop/apps/sheets-images.js"></script><script src="/js/desktop/apps/sheets.js"></script>
<script>window.ready=(async()=>{const labels=await(await fetch('/lang/desktop/en.json')).json();window.sheetsContext={t:(key,params)=>String(labels[key]||key).replace(/\{\{(\w+)\}\}/g,(_,x)=>params?.[x]??''),promptDialog:async(title,value)=>value,confirmDialog:async()=>true,setWindowBeforeClose:(id,fn)=>window.closeGuard=fn,setWindowMenus:(id,menus)=>window.menus=menus,saveFileDialog:async()=>({path:'Documents/copy.xlsx'}),openFileDialog:async()=>({path:SheetsApp.instances.get('test').path})};SheetsApp.render(document.getElementById('host'),'test',sheetsContext);})();</script></body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/sheets-app-fixture").Timeout(60 * time.Second)
	defer page.Close()
	page.MustSetViewport(1366, 768, 1, false)
	page.MustWaitLoad()
	page.MustWait(`()=>!!SheetsApp.instances.get('test')?.session||document.querySelector('[data-notice]')?.dataset.error==='true'`)
	check(t, page)
}

func testSheetsAppWorkflows(t *testing.T, page *rod.Page) {
	t.Helper()
	result := page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');if(!app.session)throw Error(document.querySelector('[data-notice-text]').textContent);
  const sheet=app.book.getActiveSheet();sheet.getRange('A1:B3').setValues([['Name','Amount'],['Rent',1250.5],['Food',400]]);
  sheet.getRange('B4').setValue({f:'=SUM(B2:B3)'});
  await app.session.save();if(app.session.error)throw app.session.error;
  await app.state.load('Documents/Budget.xlsx','budget');
  if(!app.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  await app.session.save();if(app.session.error)throw app.session.error;
  await app.state.load('Documents/Budget.xlsx');
  if(!app.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  if(document.querySelector('[data-save-state]').textContent!=='Saved')throw Error('Normal load must report Saved: '+document.querySelector('[data-save-state]').textContent);
  await app.act('format');
  return {path:app.path,chartCount:document.querySelectorAll('.sheets-chart').length,notice:document.querySelector('[data-notice-text]').textContent,saved:!app.session.dirty,panel:{hidden:document.querySelector('[data-right]').hidden,rect:document.querySelector('[data-right]').getBoundingClientRect().toJSON(),text:document.querySelector('[data-right]').textContent.slice(0,120)}};
 }`)
	t.Logf("Sheets app: %s", result.JSON("", ""))
	page.MustWait(`()=>SheetsApp.instances.get('test').book.getActiveSheet().getRange('B11').getRawValue()===2340`)
	t.Logf("Formula values %s", page.MustEval(`()=>SheetsApp.instances.get('test').book.getActiveSheet().getRange('D5:D9').getRawValues()`).JSON("", ""))
	resources := page.MustEval(`async()=>{
        const app=SheetsApp.instances.get('test'),s=app.book.getActiveSheet(),api=app.api;
        s.getRange('A14:A16').setDataValidation(api.newDataValidation().requireValueInList(['Yes','No']).setAllowInvalid(false).build());
        s.getRange('B14:B16').setValues([[1],[10],[30]]);
        s.addConditionalFormattingRule(s.getRange('B14:B16').createConditionalFormattingRule().whenNumberGreaterThan(5).setBackground('#dcefe6').build());
        s.getRange('A14').createOrUpdateNote({note:'Check this',width:220,height:140,show:false});
        app.book.insertDefinedName('SampleRange',"'"+s.getSheetName()+"'!$B$14:$B$16");
        s.getRange('A3:D11').createFilter();
        return app.book.save();
    }`)
	out := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if out == "" {
		out = "../reports/sheets"
	}
	if err := os.MkdirAll(out, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(out+"/native-snapshot.json", []byte(resources.JSON("", "  ")), 0644); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{const app=SheetsApp.instances.get('test');await app.session.save();if(app.session.error)throw app.session.error;await app.act('closeRight');await app.act('format');await new Promise(resolve=>setTimeout(resolve,250));}`)
	if result.Get("chartCount").Int() != 1 {
		t.Fatal("Chart missing")
	}
	for _, variant := range []struct {
		Name  string
		Theme string
		Mode  string
	}{{"standard", "default", ""}, {"fruity-dark", "fruity", "dark"}, {"fruity-light", "fruity", "light"}} {
		page.MustEval(`(theme,mode)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=mode;}`, variant.Theme, variant.Mode)
		shot, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(out+"/"+variant.Name+"-1366.png", shot, 0644); err != nil {
			t.Fatal(err)
		}
	}
	testSheetsAppChrome(t, page)
	testSheetsAppInteractions(t, page)
	testSheetsClipboardAIPrint(t, page)
	testSheetsSessions(t, page)
	testSheetsNativeTyping(t, page)
	testSheetsLargeWorkbook(t, page)
	page.MustEval(`()=>SheetsApp.dispose('test')`)
}

// The chrome polish: the view switcher mirrors the open panel, the alignment buttons carry their own
// artwork, the overflow menu holds the actions that stay out of the toolbar, and the keyboard owns
// undo, redo and the text formats the edit menu advertises.
func testSheetsAppChrome(t *testing.T, page *rod.Page) {
	t.Helper()
	value := page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test'),sheet=app.book.getActiveSheet(),root=document.querySelector('.sheets-app');
  const check=(yes,message)=>{if(!yes)throw Error(message)},wait=()=>new Promise(r=>setTimeout(r,120));
  const press=(key,opts={})=>root.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:!!opts.ctrl,shiftKey:!!opts.shift,bubbles:true,cancelable:true}));
  await app.act('closeRight');
  check(root.querySelector('[data-panel="format"]').getAttribute('aria-pressed')==='false','A closed panel leaves the view unpressed');
  await app.act('format');
  check(root.querySelector('[data-panel="format"]').getAttribute('aria-pressed')==='true','The open panel presses its view');
  await app.act('closeRight');
  check(root.querySelector('[data-panel="format"]').getAttribute('aria-pressed')==='false','Closing the panel clears the view');
  const artwork=[...root.querySelectorAll('[data-action="left"] svg.sheets-align-icon path,[data-action="center"] svg.sheets-align-icon path,[data-action="right"] svg.sheets-align-icon path')].map(path=>path.getAttribute('d'));
  check(artwork.length===3&&new Set(artwork).size===3,'The three alignments need their own artwork: '+JSON.stringify(artwork));
  sheet.getRange('T30').activate();
  sheet.getRange('T30').setValue('first');await wait();
  sheet.getRange('T30').setValue('second');await wait();
  const nativeUndoTargets=[root.querySelector('[data-address]'),root.querySelector('[data-formula]'),document.createElement('div')];
  nativeUndoTargets[2].contentEditable='true';root.append(nativeUndoTargets[2]);
  for(const target of nativeUndoTargets){
    for(const key of ['z','y']){
      const event=new KeyboardEvent('keydown',{key,ctrlKey:true,bubbles:true,cancelable:true});
      target.dispatchEvent(event);await wait();
      check(!event.defaultPrevented&&sheet.getRange('T30').getRawValue()==='second','Text editing must keep its native '+key+' history');
    }
  }
  nativeUndoTargets[2].remove();
  press('z',{ctrl:true});await wait();
  check(sheet.getRange('T30').getRawValue()==='first','Ctrl+Z undoes one step: '+sheet.getRange('T30').getRawValue());
  press('y',{ctrl:true});await wait();
  check(sheet.getRange('T30').getRawValue()==='second','Ctrl+Y redoes the step: '+sheet.getRange('T30').getRawValue());
  press('b',{ctrl:true});await wait();
  check(sheet.getRange('T30').getCellStyleData()?.bl===1,'Ctrl+B bolds the selection');
  press('b',{ctrl:true});await wait();
  check(sheet.getRange('T30').getCellStyleData()?.bl!==1,'Ctrl+B toggles bold off');
  const selection=root.querySelector('[data-selection]').textContent;
  check(/Rows: \d+ . Columns: \d+/.test(selection),'The selection size names both dimensions: '+selection);
  root.querySelector('[data-action="more"]').click();await wait();
  const menu=root.querySelector('[data-more-menu]');
  check(!menu.hidden,'The overflow menu opens');
  const actions=[...menu.querySelectorAll('button')].map(item=>item.dataset.action);
  check(actions.join(',')==='print,xlsx,csv,sheetMenu','The overflow menu holds the hidden actions: '+actions.join(','));
  return {viewState:true,alignArtwork:true,overflowMenu:true,keyboardUndo:true,keyboardBold:true,selectionText:selection};
}`)
	t.Logf("Sheets chrome: %s", value.JSON("", ""))
	out := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if out == "" {
		out = "../reports/sheets"
	}
	if err := os.MkdirAll(out, 0755); err != nil {
		t.Fatal(err)
	}
	shot, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(out+"/overflow-menu.png", shot, 0644); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{const root=document.querySelector('.sheets-app');root.querySelector('[data-left]').click();await new Promise(r=>setTimeout(r,120));const menu=root.querySelector('[data-more-menu]');if(!menu.hidden)throw Error('A click outside must close the overflow menu');}`)
}

func testSheetsLoadRecovery(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test');app.book.getActiveSheet().getRange('A1').setValue('Existing saved workbook');await app.state.save();
  if(app.session.dirty||(await fetch('/api/desktop/office/workbook?path='+encodeURIComponent(app.path))).status!==200)throw Error('Recovery fixture failed to explicitly save its existing workbook');
  window.savedSheetPath=app.path;
  SheetsApp.dispose('test');window.restoredSheetContext={path:'Documents/deleted.xlsx'};
  SheetsApp.render(document.getElementById('host'),'test',{...sheetsContext,...restoredSheetContext,
    updateWindowContext:(id,patch)=>Object.assign(restoredSheetContext,patch),
    openFileDialog:async()=>({path:savedSheetPath})});
 }`)
	page.MustWait(`()=>document.querySelector('[data-notice]')?.dataset.error==='true'`)
	page.MustEval(`()=>{
  const check=(yes,message)=>{if(!yes)throw Error(message)},app=SheetsApp.instances.get('test');
  check(!app.book&&!app.session,'Failed load must not keep an editor or save queue');
  check(document.querySelector('[data-save-state]').dataset.state==='error','Failed load still reports loading');
  check(restoredSheetContext.path==='','Deleted path must not be restored again');
  check(!document.querySelector('[data-load-actions]').hidden,'New and Open must be reachable after a load failure');
  check(document.querySelector('[data-notice] [data-action="saveAs"]').hidden,'Failed load offers Save As without a workbook');
 }`)
	out := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if out == "" {
		out = "../reports/sheets"
	}
	if err := os.MkdirAll(out, 0755); err != nil {
		t.Fatal(err)
	}
	for _, width := range []int{1366, 390} {
		page.MustSetViewport(width, 768, 1, width < 821)
		for _, theme := range []string{"default", "fruity"} {
			page.MustEval(`theme=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=theme==='fruity'?'light':'';}`, theme)
			page.MustEval(`()=>{
  for(const button of document.querySelectorAll('[data-load-actions] button')){
    const r=button.getBoundingClientRect();
    if(r.width<=0||r.height<44||r.left<0||r.right>innerWidth||r.bottom>innerHeight)throw Error('Load recovery action is unreachable');
  }
 }`)
			page.MustScreenshot(fmt.Sprintf("%s/load-recovery-%s-%d.png", out, theme, width))
		}
	}
	page.MustElement(`[data-load-actions] [data-action="new"]`).MustClick()
	page.MustWait(`()=>!!SheetsApp.instances.get('test')?.session&&document.querySelector('[data-loading]').hidden`)
	page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test'),check=(yes,message)=>{if(!yes)throw Error(message)};
  const deletedPath='Documents/deleted.xlsx',newPath=app.path;
  check(newPath!==deletedPath,'New workbook reused deleted path');
  check(restoredSheetContext.path==='','New workbook registered its path before explicit save');
  check((await fetch('/api/desktop/office/workbook?path='+encodeURIComponent(newPath))).status===404,'Blank workbook was written before explicit save');
  app.book.getActiveSheet().getRange('A1').setValue('Recovered');
  check(restoredSheetContext.path==='','New workbook changed its registered path before explicit save');
  await app.state.save();
  check(!app.session.dirty&&restoredSheetContext.path===newPath,'Explicit save did not register the new workbook path');
  check((await fetch('/api/desktop/office/workbook?path='+encodeURIComponent(deletedPath))).status===404,'Deleted file was recreated');
  check((await fetch('/api/desktop/office/workbook?path='+encodeURIComponent(newPath))).status===200,'Explicit save did not create the new workbook');
  await app.state.load(deletedPath);
 }`)
	page.MustElement(`[data-load-actions] [data-action="open"]`).MustClick()
	page.MustEval(`async()=>{
  const end=Date.now()+10000;
  while(Date.now()<end){const app=SheetsApp.instances.get('test');if(app?.path===savedSheetPath&&app.session)return;await new Promise(resolve=>setTimeout(resolve,25));}
  const app=SheetsApp.instances.get('test');throw Error('Open after New did not restore the prior workbook: '+JSON.stringify({path:app?.path,savedSheetPath,session:!!app?.session,loading:document.querySelector('[data-loading]')?.dataset.state,notice:document.querySelector('[data-notice-text]')?.textContent,contextPath:restoredSheetContext.path,errors:sheetErrors}));
 }`)
	page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test'),nativeFetch=window.fetch;
  window.fetch=async(input,options)=>String(input).includes('representation=editor-v2')&&options?.method!=='PATCH'
    ?new Response(JSON.stringify({error:'Temporarily unavailable'}),{status:503,headers:{'Content-Type':'application/json'}}):nativeFetch(input,options);
  try{await app.state.load(savedSheetPath);}finally{window.fetch=nativeFetch;}
  if(restoredSheetContext.path!==savedSheetPath)throw Error('Temporary errors must retain the retry path');
 }`)
	page.MustElement(`[data-notice] [data-action="retry"]`).MustClick()
	page.MustWait(`()=>!!SheetsApp.instances.get('test')?.session&&document.querySelector('[data-loading]').hidden`)
	page.MustEval(`()=>{
  if(!document.querySelector('[data-notice]').hidden)throw Error('Retry left a stale error');
  if(sheetErrors.length)throw Error(sheetErrors.join('\n'));
 }`)
	t.Log("Sheets load recovery: missing startup file, New/save, Open and retry passed")
}

func testSheetsAppInteractions(t *testing.T, page *rod.Page) {
	t.Helper()
	value := page.MustEval(`async()=>{
  const app=SheetsApp.instances.get('test'),s=app.book.getActiveSheet(),api=app.api,root=document.querySelector('.sheets-app');
  const check=(yes,message)=>{if(!yes)throw Error(message)},wait=()=>new Promise(r=>setTimeout(r,80));
  app.session.suspend();
  const before=app.state.aux.charts[0].range;s.insertRows(4,1);await wait();check(app.state.aux.charts[0].range==='A4:C10','Chart range did not follow row insertion');
  await api.undo();await wait();check(app.state.aux.charts[0].range===before,'Chart range undo');
  const target=s.getRange('B5');target.activate();await app.act('closeRight');await app.act('format');
  root.querySelector('[data-field="border"]').value='all';root.querySelector('[data-panel-action="setBorder"]').click();await wait();check(target.getCellStyleData()?.bd?.t,'Border control');
  root.querySelector('[data-field="pattern"]').value='0.000';root.querySelector('[data-panel-action="setNumberFormat"]').click();await wait();check(target.getNumberFormat()==='0.000','Number format control');
  s.getRange('K2:L4').setValues([['C',3],['A',1],['B',2]]);s.getRange('K2:L4').activate();await app.act('data');
  root.querySelector('[data-panel-action="sort"]').click();await wait();check(s.getRange('K2').getRawValue()==='A','Sort control: '+JSON.stringify({values:s.getRange('K2:L4').getRawValues(),selection:app.state.selection(),notice:root.querySelector('[data-notice-text]').textContent}));
  await app.act('closeRight');await app.act('navigation');check(!root.querySelector('[data-left]').hidden,'Navigation panel');
  root.querySelector('[data-name-range]').click();await wait();check(s.getActiveRange().getA1Notation().includes('B14'),'Named range navigation');
  await app.act('closeLeft');s.getRange('L2').activate();const scroll=s.getScrollState();await app.act('bold');await wait();check(s.getRange('L2').getCellStyleData().bl===1,'Bold selection');check(JSON.stringify(s.getScrollState())===JSON.stringify(scroll),'Toolbar moved scroll');
  await app.act('search');root.querySelector('[data-field="query"]').value='Housing';root.querySelector('[data-panel-action="searchRun"]').click();await wait();check(root.querySelector('[data-search-results]').textContent.includes('Housing'),'Search results');
  root.querySelector('[data-field="replacement"]').value='Home';root.querySelector('[data-panel-action="replaceOne"]').click();await wait();check(s.getRange('A5').getRawValue()==='Home','Replace');await api.undo();await wait();check(s.getRange('A5').getRawValue()==='Housing','Replace undo');
  root.querySelector('[data-field="query"]').value='';root.querySelector('[data-panel-action="replaceAll"]').click();await wait();
  const emptyReplace=s.getRange('A5').getRawValue();check((emptyReplace==='Home'||emptyReplace==='Housing')&&String(emptyReplace).length<20,'Empty replace query corrupted cells: '+JSON.stringify(emptyReplace));
  if(emptyReplace==='Home')await api.undo();await wait();check(s.getRange('A5').getRawValue()==='Housing','Empty replace undo');
  s.getRange('P2').setValue({f:'=$B5+C$5+$C$5'});await s.getRange('P2').autoFill(s.getRange('P2:P4'),'COPY');
  const prepared=await app.state.prepareOutput();check(prepared.workbook.sheetOrder.length===1,'Snapshot');check(prepared.workbook.sheets[s.getSheetId()].cellData[3][15].f==='=$B7+C$5+$C$5','Shared formula expansion');
  s.getRange('P6').setValue({f:'=AVG(B5:B9)'});await app.state.prepareOutput();check(s.getRange('P6').getRawValue()===468,'AVG alias');
  await api.executeCommand('sheet.operation.set-selections',{unitId:app.book.getId(),subUnitId:s.getSheetId(),selections:[s.getRange('M20').getRange(),s.getRange('O20').getRange()].map(range=>({range,primary:{actualRow:range.startRow,actualColumn:range.startColumn,startRow:range.startRow,endRow:range.endRow,startColumn:range.startColumn,endColumn:range.endColumn,isMerged:false},style:null}))});await app.act('bold');check(s.getRange('M20').getCellStyleData().bl===1&&s.getRange('O20').getCellStyleData().bl===1,'Disjoint formatting');await api.undo();check(s.getRange('M20').getCellStyleData()?.bl!==1&&s.getRange('O20').getCellStyleData()?.bl!==1,'Disjoint one-step undo');
  const linked=app.book.insertSheet('References');linked.getRange('A1').setValue({f:"='"+s.getSheetName()+"'!B5"});app.book.setActiveSheet(s);const oldName=s.getSheetName();s.setName('Renamed');await app.state.prepareOutput();check(linked.getRange('A1').getFormula().includes('Renamed'),'Cross-sheet rename');s.setName(oldName);app.book.deleteSheet(linked);
  s.getRange('R20:V20').setValues([[{f:'=S20+1'},{f:'=R20+1'},{f:'=R20+1'},{f:'=U20+1'},{f:'=SUM(1,2)'}]]);await app.state.prepareOutput();check(s.getRange('R20:U20').getRawValues()[0].every(x=>x==='#REF!'),'Circular reference errors: '+JSON.stringify(s.getRange('R20:V20').getRawValues()));check(s.getRange('V20').getRawValue()===3,'Cycle affected unrelated formula');s.getRange('S20').setValue(1);await app.state.prepareOutput();check(s.getRange('R20').getRawValue()===2&&s.getRange('T20').getRawValue()===3,'Breaking cycle must restore calculation');s.getRange('R20:V20').clear();
  s.getRange('W100:X102').setValues([['h1','h2'],[1,2],[3,4]]);s.getRange('W100:X102').activate();
  const collapsing=app.state.charts.add('column');check(!!collapsing,'Collapse chart missing');
  s.deleteRows(100,2);await wait();
  check(!app.state.aux.charts.some(c=>c.id===collapsing),'Collapsed chart was kept');
  await api.undo();await wait();check(app.state.aux.charts.some(c=>c.id===collapsing),'Undo did not restore the collapsed chart');
  await api.redo();await wait();check(!app.state.aux.charts.some(c=>c.id===collapsing),'Redo kept the collapsed chart');
  await app.state.prepareOutput();await new Promise(resolve=>setTimeout(resolve,2000));
  const revisionBefore=app.state.dataRevision,computedBefore=app.state.charts.computed,selectionEvents=[],selectionOff=app.api.addEvent(app.api.Event.CommandExecuted,event=>{if(event.type===2)selectionEvents.push(event.id);});
  s.getRange('M30').activate();await wait();s.getRange('N30').activate();await wait();selectionOff.dispose();
  check(app.state.dataRevision===revisionBefore,'Selection bumped data revision '+revisionBefore+' -> '+app.state.dataRevision+' '+JSON.stringify(selectionEvents));
  check(app.state.charts.computed===computedBefore,'Selection changes recomputed chart data '+computedBefore+' -> '+app.state.charts.computed);
  s.getRange('B5').setValue(99);for(let i=0;i<100&&app.state.charts.computed<=computedBefore;i++)await wait();check(app.state.charts.computed>computedBefore,'Cell edit did not recompute chart data');
  app.state.charts.select(app.state.aux.charts[0].id);await app.act('chart');
  root.querySelector('[data-field="chartRange"]').value='';root.querySelector('[data-panel-action="updateChart"]').click();await wait();
  check(app.state.aux.charts[0].range!=='','Empty chart range was accepted');app.state.notice('');await app.act('closeRight');
  s.getRange('A40').activate();await app.act('format');root.querySelector('[data-field="note"]').value='note text';await app.state.save();check(s.getRange('A40').getNote()?.note==='note text','Pending note not saved');await app.act('closeRight');
  app.session.resume();await app.session.save();check(!app.session.dirty,'Save after interactions');
  const revision=app.session.revision;await app.state.prepareOutput();await wait();check(revision===app.session.revision,'Recalculation marked document dirty');
  const error=root.querySelector('[data-notice]');check(error.hidden||error.dataset.error!=='true',root.querySelector('[data-notice-text]').textContent);
  return {chartReferences:true,formatting:true,sort:true,searchUndo:true,navigation:true,stableFocus:true,stableSave:true};
 }`)
	t.Logf("Sheets workflows: %s", value.JSON("", ""))
}

func testSheetsNativeTyping(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{await SheetsApp.instances.get('test').state.save();SheetsApp.dispose('test');document.documentElement.lang='de';SheetsApp.render(document.getElementById('host'),'test',sheetsContext);}`)
	// The new instance has a session before its workbook exists (the load first reads the draft index), so wait
	// for the loaded book and the hidden loading screen; a click before that reaches no workbook.
	page.MustWait(`()=>{if(sheetErrors.length)throw Error(sheetErrors.join('\n'));const a=SheetsApp.instances.get('test');return !!a?.session&&!!a.book&&document.querySelector('[data-loading]').hidden&&!document.querySelector('[data-u-comp="workbench-skeleton-toolbar"]');}`)
	for _, entry := range []struct {
		Cell, Text string
		Value      interface{}
	}{
		{"A1", "1.234,50", 1234.5}, {"A2", "00123", "00123"}, {"A3", "10.09.2026", 46275},
	} {
		// Right after the reload Univer's own skeleton header can still cover the grid for a moment, and a double
		// click on it never starts editing: click only once the grid canvas is the element under the point.
		rect := page.MustEval(`async cell=>{const a=SheetsApp.instances.get('test');a.session.suspend();const r=a.book.getActiveSheet().getRange(cell);r.activate();await new Promise(resolve=>setTimeout(resolve,150));const c=r.getCellRect(),m=document.querySelector('[data-engine]').getBoundingClientRect(),p={x:m.left+c.left+20,y:m.top+c.top+10};for(let i=0;i<100&&!document.elementFromPoint(p.x,p.y)?.id?.startsWith('univer-sheet-main-canvas');i++)await new Promise(resolve=>setTimeout(resolve,50));return p;}`, entry.Cell)
		page.Mouse.MustMoveTo(rect.Get("x").Num(), rect.Get("y").Num())
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
		if err := page.Mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
			t.Fatal(err)
		}
		page.MustWait(`()=>SheetsApp.instances.get('test').book.isCellEditing()`)
		if err := (proto.InputInsertText{Text: entry.Text}).Call(page); err != nil {
			t.Fatal(err)
		}
		got := page.MustEval(`async cell=>{const a=SheetsApp.instances.get('test');await a.book.endEditingAsync(true);return a.book.getActiveSheet().getRange(cell).getRawValue();}`, entry.Cell)
		if fmt.Sprint(got.Val()) != fmt.Sprint(entry.Value) {
			t.Fatalf("German native input %s: got %v want %v", entry.Text, got.Val(), entry.Value)
		}
	}
	page.MustEval(`async()=>{const a=SheetsApp.instances.get('test');a.session.resume();await a.state.save();}`)
	t.Log("German native input: decimal, date and leading zeros passed")
}
func testSheetsLargeWorkbook(t *testing.T, page *rod.Page) {
	t.Helper()
	result := page.MustEval(`async()=>{
  const a=SheetsApp.instances.get('test'),template=SheetsData.template,doc=template('blank',key=>key),s=doc.workbook.sheets[doc.workbook.sheetOrder[0]];
  s.rowCount=10050;s.columnCount=26;s.cellData={};
  for(let r=0;r<10000;r++){const cells={};for(let c=0;c<19;c++)cells[c]={v:r+c,t:2};cells[19]={f:'=SUM(A'+(r+1)+':S'+(r+1)+')',t:2};s.cellData[r]=cells;}
  SheetsData.template=()=>doc;const start=performance.now();await a.state.load('Documents/Performance.xlsx','blank');SheetsData.template=template;a.session.suspend();const loaded=performance.now()-start;
  if(!a.book)throw Error(document.querySelector('[data-notice-text]').textContent);
  const calculate=performance.now();await a.state.prepareOutput();const recalculation=performance.now()-calculate;
  const sheet=a.book.getActiveSheet();if(sheet.getRange('T10000').getRawValue()!==190152)throw Error('Large workbook formula result '+sheet.getRange('T10000').getRawValue());
  const input=performance.now();sheet.getRange('A10000').setValue(10);const inputMs=performance.now()-input;
  const scroll=performance.now();sheet.scrollToCell(9990,0);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const scrollMs=performance.now()-scroll;
  sheet.getRange('A1:T10000').activate();await new Promise(r=>setTimeout(r,150));
  const refresh=performance.now();a.state.refresh();const refreshMs=performance.now()-refresh;
  if(!document.querySelector('[data-stats]').textContent.includes('Rows: 10000'))throw Error('Large selection stats '+document.querySelector('[data-stats]').textContent);
  if(loaded>20000||inputMs>1500||recalculation>10000||scrollMs>1500||refreshMs>500)throw Error(JSON.stringify({loaded,inputMs,recalculation,scrollMs,refreshMs}));
  return {rows:10000,columns:20,loadedMs:Math.round(loaded),recalculationMs:Math.round(recalculation),inputMs:Math.round(inputMs),scrollMs:Math.round(scrollMs),refreshMs:Math.round(refreshMs)};
 }`)
	t.Logf("Sheets performance: %s", result.JSON("", ""))
}

func testSheetsClipboardAIPrint(t *testing.T, page *rod.Page) {
	t.Helper()
	if err := (proto.BrowserGrantPermissions{Origin: page.MustInfo().URL, Permissions: []proto.BrowserPermissionType{proto.BrowserPermissionTypeClipboardReadWrite, proto.BrowserPermissionTypeClipboardSanitizedWrite}}).Call(page.Browser()); err != nil {
		t.Fatal(err)
	}
	result := page.MustEval(`async()=>{
  const a=SheetsApp.instances.get('test'),s=a.book.getActiveSheet(),root=document.querySelector('.sheets-app'),wait=()=>new Promise(r=>setTimeout(r,100)),check=(yes,message)=>{if(!yes)throw Error(message)};
  a.session.suspend();await a.act('closeLeft');await a.act('closeRight');
  s.getRange('A20:B21').setValues([[10,{f:'=A20*2'}],[30,40]]);await a.state.prepareOutput();s.getRange('A20:B21').activate();await a.act('copy');s.getRange('D20').activate();await a.act('paste');await a.state.prepareOutput();check(s.getRange('E20').getFormula()==='=D20*2','Clipboard relative formula: '+JSON.stringify(s.getRange('D20:E21').getCellDatas()));check(s.getRange('E20').getRawValue()===20,'Clipboard calculation');
  s.getRange('G20').activate();await a.act('pasteValues');check(s.getRange('H20').getRawValue()===20&&!s.getRange('H20').getFormula(),'Paste values');
  s.getRange('K20').activate();await a.act('pasteTranspose');await a.state.prepareOutput();check(s.getRange('K21').getFormula()==='=J21*2','Transpose relative formula: '+s.getRange('K21').getFormula());check(s.getRange('L20').getRawValue()===30,'Transpose value');
  s.getRange('A25').setValue('move me');s.getRange('A25').activate();await a.act('cut');s.getRange('D25').activate();await a.act('paste');check(s.getRange('D25').getRawValue()==='move me'&&!s.getRange('A25').getRawValue(),'Cut paste');await a.api.undo();check(s.getRange('A25').getRawValue()==='move me','Cut undo');
  s.getRange('B5').activate();const before=s.getRange('B5').getRawValue();await a.act('assist');root.querySelector('[data-panel-action="askAI"]').click();for(let i=0;i<30&&!root.querySelector('[data-panel-action="applyAI"]');i++)await wait();
  const apply=root.querySelector('[data-panel-action="applyAI"]');check(apply&&!apply.disabled,'AI preview');apply.click();await a.state.prepareOutput();check(s.getRange('B5').getRawValue()===5,'AI apply');await a.api.undo();check(s.getRange('B5').getRawValue()===before,'AI one-step undo');
  root.querySelector('[data-panel-action="askAI"]').click();for(let i=0;i<30&&!root.querySelector('[data-panel-action="applyAI"]');i++)await wait();const staleApply=root.querySelector('[data-panel-action="applyAI"]');check(staleApply&&!staleApply.disabled,'Second AI proposal was not active before the cell edit');const sourceRevision=a.state.revision;s.getRange('A30').setValue('changed');const staleDeadline=performance.now()+5000;while((a.state.revision===sourceRevision||!staleApply.disabled)&&performance.now()<staleDeadline)await new Promise(resolve=>setTimeout(resolve,25));check(s.getRange('A30').getRawValue()==='changed'&&a.state.revision!==sourceRevision&&staleApply.disabled,'AI proposal stayed live after a cell edit');
  await a.act('print');root.querySelector('[data-field="printArea"]').value='A1:J12';root.querySelector('[data-field="repeatRows"]').value='1';
  window.printProbe=null;const observer=new MutationObserver(records=>{for(const record of records)for(const frame of record.addedNodes)if(frame.matches?.('.sheets-print-frame')){const hook=()=>{frame.contentWindow.print=()=>{window.printProbe={text:frame.contentDocument.body.textContent,rows:frame.contentDocument.querySelectorAll('tr').length,headers:frame.contentDocument.querySelectorAll('thead tr').length,charts:frame.contentDocument.querySelectorAll('figure img').length};};};hook();frame.addEventListener('load',hook);}});observer.observe(document.body,{childList:true});
  root.querySelector('[data-panel-action="printNow"]').click();for(let i=0;i<30&&!window.printProbe;i++)await wait();observer.disconnect();check(window.printProbe?.rows===12&&window.printProbe.headers===1,'Print rows and headers: '+JSON.stringify(window.printProbe));check(window.printProbe.charts===1,'Print chart');check(window.printProbe.text.includes('Monthly budget'),'Print current document');document.querySelector('.sheets-print-frame')?.remove();
  await a.act('closeRight');a.session.resume();await a.state.save();return {clipboard:true,transpose:true,cutUndo:true,aiUndo:true,aiStale:true,print:window.printProbe};
 }`)
	t.Logf("Clipboard, AI and print: %s", result.JSON("", ""))
}

func testSheetsSessions(t *testing.T, page *rod.Page) {
	t.Helper()
	result := page.MustEval(`async()=>{
 const a=SheetsApp.instances.get('test'),wait=()=>new Promise(r=>setTimeout(r,50)),check=(yes,message)=>{if(!yes)throw Error(message)};
 await a.state.save();a.session.suspend();
 const extra=document.createElement('div');extra.style.cssText='width:900px;height:600px;position:fixed;top:0;left:0;z-index:-1';document.body.append(extra);
 SheetsApp.render(extra,'second',{...sheetsContext,path:a.path});
 for(let i=0;i<100&&!SheetsApp.instances.get('second')?.book;i++)await wait();
 const b=SheetsApp.instances.get('second');check(b?.book,'Second workbook');b.session.suspend();
 a.book.getActiveSheet().getRange('A35').setValue('first window');await a.state.save();
 b.book.getActiveSheet().getRange('A35').setValue('second window');
 let conflicted=false;try{await b.state.save()}catch(e){conflicted=e.status===412}check(conflicted&&b.session.dirty,'Conflict must not mark clean');
 const draftEntry=(await OfficeSession.drafts('sheets')).find(item=>item.path===a.path);check(draftEntry&&await OfficeSession.draft('get',draftEntry.key,undefined,'sheets'),'Conflict draft retained');
 await b.act('saveAs');check(b.path==='Documents/copy.xlsx','Conflict copy');
 const copy=await(await fetch('/api/desktop/office/workbook?path=Documents/copy.xlsx')).json();check(copy.workbook.sheets[copy.workbook.sheetOrder[0]].cellData[34][0].v==='second window','Copied current state');check(copy.charts.length===1,'Copy retained chart');
 SheetsApp.dispose('second');extra.remove();
 const host=document.createElement('div');host.style.cssText='width:800px;height:600px;position:fixed;top:0;left:0;z-index:-1';document.body.append(host);
 SheetsApp.render(host,'recovery',{...sheetsContext,path:a.path});
 for(let i=0;i<100&&!SheetsApp.instances.get('recovery')?.book;i++)await wait();
 const recovered=SheetsApp.instances.get('recovery');check(recovered?.book,'Recovery workbook');recovered.session.suspend();
 check(recovered.book.getActiveSheet().getRange('A35').getRawValue()==='second window','Explicit draft restore');
 let conflict=false;try{await recovered.state.save()}catch(e){conflict=e.status===412}check(conflict,'Recovered stale original must stay protected');
 SheetsApp.dispose('recovery');host.remove();const cleanup=(await OfficeSession.drafts('sheets')).find(item=>item.path===a.path);if(cleanup)await OfficeSession.draft('delete',cleanup.key,undefined,'sheets');
 const nativeFetch=window.fetch;let release,started;const began=new Promise(r=>started=r);
 window.fetch=async(...args)=>{if(args[1]?.method==='PATCH'){started();await new Promise(r=>release=r)}return nativeFetch(...args)};
 a.book.getActiveSheet().getRange('A36').setValue('captured');const saving=a.state.save();await began;
 a.book.getActiveSheet().getRange('A36').setValue('newer');release();await saving;window.fetch=nativeFetch;
 check(a.session.dirty,'Old save acknowledged newer input');await a.state.save();check(!a.session.dirty,'Newer input saved');
 const all=await(await fetch('/api/desktop/office/workbook?path='+encodeURIComponent(a.path))).json();check(all.workbook.sheets[all.workbook.sheetOrder[0]].cellData[35][0].v==='newer','Saved latest value');
 a.state.ctx.saveFileDialog=async()=>({path:'Documents/copy.xlsx'});
 a.book.getActiveSheet().getRange('A1').setValue('overwritten');
 await a.act('saveAs');check(a.path==='Documents/copy.xlsx','Overwrite target path');
 const overwritten=await(await fetch('/api/desktop/office/workbook?path=Documents/copy.xlsx')).json();
 check(overwritten.workbook.sheets[overwritten.workbook.sheetOrder[0]].cellData[0][0].v==='overwritten','Save As overwrote the existing file');
 return {twoWindows:true,copy:true,recovery:true,revisionRace:true,overwrite:true};
 }`)
	t.Logf("Sheets save lifecycle: %s", result.JSON("", ""))
}
