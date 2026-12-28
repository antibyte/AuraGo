package ui

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/detective"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/launcher"
)

func TestDetectiveTranslations(t *testing.T) {
	var reference map[string]string
	for _, lang := range []string{"en", "de", "cs", "da", "el", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		b, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var labels map[string]string
		if err = json.Unmarshal(b, &labels); err != nil {
			t.Fatal(err)
		}
		if reference == nil {
			reference = labels
		}
		for k := range reference {
			if strings.HasPrefix(k, "desktop.detective_") && labels[k] == "" {
				t.Errorf("%s missing %s", lang, k)
			}
		}
	}
}

func TestDesktopDetectiveBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome required")
	}
	var mu sync.Mutex
	c := detective.Case{ID: "case_fixture", Request: detective.Request{Topic: "Wie lässt sich Regenwasser im Garten nutzen?", Effort: "normal"}, Run: detective.Run{Status: "running", Phase: "research", Profile: detective.Profiles()["normal"]}}
	exists := false
	starts := 0
	failExport := false
	failNextStart := false
	pendingEvent := false
	readOnlyCaps := false
	lastRunBody := ""
	var archive []detective.Report
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/api/desktop/detective/", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		path := strings.TrimPrefix(r.URL.Path, "/api/desktop/detective/")
		switch path {
		case "capabilities":
			providers := []map[string]string{{"id": "p", "name": "Fixture", "model": "model"}, {"id": "backup", "name": "Ersatzanbieter", "model": "backup-model"}}
			json.NewEncoder(w).Encode(map[string]any{"enabled": true, "ready": true, "read_only": readOnlyCaps, "profiles": detective.Profiles(), "tools": []string{"ddg_search", "web_scraper"}, "providers": providers, "provider_id": "p"})
		case "cases":
			if r.Method == "POST" {
				exists = true
				_ = json.NewDecoder(r.Body).Decode(&c.Request)
				c.AutoUpdate.AutoUpdateSettings = c.Request.AutoUpdate
				if failNextStart {
					c.Run.Status = "draft"
					c.Sources = nil
					c.Findings = nil
					c.Reports = nil
				}
				w.WriteHeader(http.StatusCreated)
				json.NewEncoder(w).Encode(c)
			} else {
				items := []detective.Case{}
				if exists {
					items = append(items, c)
				}
				json.NewEncoder(w).Encode(map[string]any{"cases": items})
			}
		case "cases/case_fixture":
			json.NewEncoder(w).Encode(c)
		case "cases/case_fixture/events", "cases/case_fixture/state":
			events := []detective.Event{{ID: 1, Kind: "plan", Text: "Primärquellen zur Nutzung prüfen", At: time.Now()}}
			if pendingEvent {
				pendingEvent = false
				events = append(events, detective.Event{ID: 2, Kind: "plan", Text: "Lauf angehalten", At: time.Now()})
			}
			// The app polls one round trip for status and new events (…/state?after=).
			if path == "cases/case_fixture/state" {
				json.NewEncoder(w).Encode(map[string]any{"live": fixtureLive(c), "events": events})
				return
			}
			json.NewEncoder(w).Encode(map[string]any{"events": events})
		case "cases/case_fixture/live":
			json.NewEncoder(w).Encode(fixtureLive(c))
		case "cases/case_fixture/model":
			var selection map[string]string
			if r.Method != http.MethodPut || json.NewDecoder(r.Body).Decode(&selection) != nil {
				http.Error(w, "invalid model request", http.StatusBadRequest)
				return
			}
			c.Request.ProviderID, c.Request.Model = selection["provider_id"], selection["model"]
			json.NewEncoder(w).Encode(selection)
		case "cases/case_fixture/auto-update":
			_ = json.NewDecoder(r.Body).Decode(&c.AutoUpdate.AutoUpdateSettings)
			c.AutoUpdate.NextRunAt = time.Now().UTC().Add(time.Duration(c.AutoUpdate.IntervalHours) * time.Hour)
			json.NewEncoder(w).Encode(c)
		case "cases/case_fixture/report":
			revision, _ := strconv.Atoi(r.URL.Query().Get("revision"))
			for _, report := range append(append([]detective.Report{}, archive...), c.Reports...) {
				if report.Revision == revision {
					json.NewEncoder(w).Encode(report)
					return
				}
			}
			http.NotFound(w, r)
		case "cases/case_fixture/reports":
			before, _ := strconv.Atoi(r.URL.Query().Get("before"))
			for i := len(archive) - 1; i >= 0; i-- {
				if before == 0 || archive[i].Revision < before {
					page := detective.ArchivePage{Reports: []detective.Report{archive[i]}}
					if i > 0 {
						page.Next = int64(archive[i].Revision)
					}
					json.NewEncoder(w).Encode(page)
					return
				}
			}
			json.NewEncoder(w).Encode(detective.ArchivePage{})
		case "cases/case_fixture/sources":
			json.NewEncoder(w).Encode(detective.ArchivePage{Sources: c.Sources})
		case "cases/case_fixture/source":
			for _, source := range c.Sources {
				if source.ID == r.URL.Query().Get("id") {
					json.NewEncoder(w).Encode(source)
					return
				}
			}
			http.NotFound(w, r)
		case "cases/case_fixture/run":
			raw, _ := io.ReadAll(r.Body)
			lastRunBody = string(raw)
			var data map[string]string
			_ = json.Unmarshal(raw, &data)
			if data["action"] == "start" && failNextStart {
				failNextStart = false
				w.WriteHeader(http.StatusInternalServerError)
				json.NewEncoder(w).Encode(map[string]string{"error": "research could not start"})
				return
			}
			switch data["action"] {
			case "start", "continue":
				starts++
				c.Run.Status = "running"
			case "stop":
				c.Run.Status = "cancelled"
			case "finish":
				c.Run.Status = "completed"
				c.Run.Phase = "finished"
				src := detective.Source{ID: "src_1", Title: "Umweltamt – Regenwasser", URL: "https://example.org/water", Status: "read", Excerpt: "Regenwasser kann für die Gartenbewässerung genutzt werden.", RetrievedAt: time.Now()}
				c.Sources = []detective.Source{src}
				c.Reports = []detective.Report{{Revision: 1, Title: c.Request.Topic, Summary: "Regenwasser lässt sich im Garten sammeln und für die Bewässerung verwenden.", CreatedAt: time.Now(), Blocks: []detective.Block{{Type: "paragraph", Text: "Ein abgedeckter Speicher schützt das gesammelte Wasser. <script>window.injected=true</script>", Evidence: []string{"ev_1"}}, {Type: "table", Rows: [][]string{{"Nutzung", "Einordnung"}, {"Bewässerung", "Belegt"}}, Evidence: []string{"ev_1"}}}, Sources: c.Sources, Findings: []detective.Finding{{ID: "ev_1", SourceID: "src_1"}}}}
			}
			json.NewEncoder(w).Encode(c)
		case "cases/case_fixture/export":
			if failExport {
				w.WriteHeader(http.StatusBadRequest)
				// The documented {error, code} refusal: the app translates the code
				// instead of the English sentence.
				json.NewEncoder(w).Encode(map[string]string{"error": "The selected PDF font cannot display this script.", "code": "pdf_unsupported_font"})
				return
			}
			a, err := detective.Export(c.Reports[0], r.URL.Query().Get("format"))
			if err != nil {
				http.Error(w, err.Error(), 500)
				return
			}
			w.Header().Set("Content-Type", a.MIME)
			w.Write(a.Data)
		default:
			http.NotFound(w, r)
		}
	})
	mux.HandleFunc("/detective-fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html")
		fmt.Fprint(w, `<!doctype html><html lang="de"><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-detective.css"><style>html,body{margin:0;height:100%;font-family:system-ui}body{--vd-text:#e4e8f0;--vd-theme-app-bg:#11161d;--vd-theme-panel-bg:#1b202a;--vd-theme-chrome-bg:#1d2430;--vd-theme-control-bg:#252d3a;--vd-theme-control-hover:#333e4f;--vd-theme-border:#ffffff25;--vd-theme-muted:#a7b1c3;--vd-accent:#a994fc;--vd-theme-accent-soft:#a994fc22;--vd-coral:#e97c75}body[data-mode=light]{--vd-text:#212b3c;--vd-theme-app-bg:#f8fafc;--vd-theme-panel-bg:#e5e9ef;--vd-theme-chrome-bg:#d7dfe9;--vd-theme-control-bg:#f8fafc;--vd-theme-border:#65748c40;--vd-theme-muted:#536279;--vd-accent:#6552b5;--vd-theme-accent-soft:#6552b520}body[data-theme=fruity]{--vd-accent:#cb8144}#host{height:100%}</style><div id="host"></div><script>window.errors=[];window.calls=0;addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));</script><script src="/js/desktop/apps/detective-views.js"></script><script src="/js/desktop/apps/detective.js"></script><script>window.ready=(async()=>{const labels=await(await fetch('/lang/desktop/de.json')).json();window.ctx={t:k=>labels[k]||k,confirmDialog:async()=>true,api:async(path,opts)=>{calls++;const r=await fetch(path,opts);const j=await r.json();if(!r.ok)throw new Error(j.error);return j}};DetectiveApp.render(document.querySelector('#host'),'test',ctx)})();</script></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(srv.URL + "/detective-fixture").Timeout(120 * time.Second)
	defer page.Close()
	page.MustSetViewport(1440, 900, 1, false)
	page.MustWaitLoad()
	page.MustElement(`[name=topic]`).MustInput(c.Request.Topic)
	page.MustElement(`[name=auto_enabled]`).MustClick()
	page.MustElement(`.dt-form [type=submit]`).MustClick()
	page.MustElement(`[data-do=stop]`).MustClick()
	mu.Lock()
	c.Request.Model = "old-override"
	mu.Unlock()
	page.MustElement(`[data-do=change-model]`).MustClick()
	page.MustElement(`.dt-model-dialog[open] [name=provider_id]`).MustSelect("Ersatzanbieter")
	if !page.MustEval(`()=>{const model=document.querySelector('.dt-model-dialog [name=model]');return model.value===''&&model.placeholder==='backup-model'}`).Bool() {
		t.Fatal("model switch kept the former provider's override")
	}
	page.MustElement(`.dt-model-dialog [type=submit]`).MustClick()
	if !strings.Contains(page.MustElement(`.dt-model-feedback:not(:empty)`).MustText(), "Modell gespeichert") {
		t.Fatal("case did not confirm the saved model")
	}
	mu.Lock()
	providerSaved := c.Request.ProviderID == "backup" && c.Request.Model == "" && c.Run.Status == "cancelled"
	mu.Unlock()
	if !providerSaved {
		t.Fatal("switch did not persist the provider on the stopped case")
	}
	page.MustElement(`[data-do=continue]`).MustClick()
	page.MustElement(`[data-do=finish]`).MustClick()
	page.MustElement(`.dt-report table`)
	mu.Lock()
	if !c.AutoUpdate.Enabled || c.AutoUpdate.IntervalHours != 24 || c.AutoUpdate.Effort != "quick" || c.AutoUpdate.ReportStyle != "append" {
		mu.Unlock()
		t.Fatal("new case lost automatic update defaults")
	}
	mu.Unlock()
	page.MustElement(`.dt-auto-panel > summary`).MustClick()
	page.MustEval(`()=>{const unit=document.querySelector('[name=auto_unit]'); unit.value='hours'; unit.dispatchEvent(new Event('change',{bubbles:true})); const n=document.querySelector('[name=auto_interval]'); n.value='6'; n.dispatchEvent(new Event('input',{bubbles:true})); const style=document.querySelector('[name=auto_style]'); style.value='rewrite'; style.dispatchEvent(new Event('change',{bubbles:true})); n.focus();}`)
	time.Sleep(4 * time.Second)
	if !page.MustEval(`()=>{const n=document.querySelector('[name=auto_interval]');return n.value==='6'&&document.activeElement===n&&document.querySelector('[name=auto_style]').value==='rewrite'}`).Bool() {
		t.Fatal("polling discarded automatic update settings or focus")
	}
	page.MustElement(`[data-do=auto-save]`).MustClick()
	waitDetectiveQuiet(t, page)
	mu.Lock()
	if c.AutoUpdate.IntervalHours != 6 || c.AutoUpdate.ReportStyle != "rewrite" {
		mu.Unlock()
		t.Fatal("automatic update settings were not saved")
	}
	c.AutoUpdate.Outcome = "permission_blocked"
	mu.Unlock()
	// The app backs off to a 10 s poll for a finished case, so wait for the poll
	// instead of guessing a duration.
	if !page.MustEval(`async () => {
		for (let i = 0; i < 60; i++) {
			await new Promise(resolve => setTimeout(resolve, 500));
			const save = document.querySelector('[data-do=auto-save]');
			const pause = document.querySelector('[data-do=auto-pause]');
			const settings = document.querySelector('.dt-auto-settings');
			if (save && save.disabled && pause && !pause.disabled && settings && settings.disabled) return true;
		}
		return false;
	}`).Bool() {
		t.Fatal("live permission revocation did not disable settings or kept pause blocked")
	}
	mu.Lock()
	c.AutoUpdate.Outcome = "scheduled"
	mu.Unlock()
	page.MustEval(`()=>document.querySelector('[data-tab=report]').focus()`)
	page.Keyboard.MustType(input.ArrowRight, input.Enter)
	if !page.MustEval(`()=>{const tab=document.querySelector('[data-tab=sources]');return tab?.getAttribute('aria-selected')==='true'&&tab.tabIndex===0&&document.activeElement===tab&&document.querySelectorAll('[role=tab][tabindex="0"]').length===1}`).Bool() {
		t.Fatal("keyboard tab activation did not keep focus on the active tab")
	}
	page.Keyboard.MustType(input.End)
	if !page.MustEval(`()=>document.querySelector('[data-tab=history]')?.getAttribute('aria-selected')==='true'&&document.activeElement===document.querySelector('[data-tab=history]')`).Bool() {
		t.Fatal("End did not activate and focus the last tab")
	}
	page.Keyboard.MustType(input.Home)
	page.Keyboard.MustType(input.ArrowLeft)
	if !page.MustEval(`()=>document.querySelector('[data-tab=history]')?.getAttribute('aria-selected')==='true'&&document.activeElement===document.querySelector('[data-tab=history]')`).Bool() {
		t.Fatal("Home or wrapped ArrowLeft did not move focus with the selected tab")
	}
	page.MustElement(`[data-tab=sources]`).MustClick()
	page.MustElement(`.dt-source summary`).MustClick()
	if !page.MustEval(`()=>document.querySelector('.dt-source').open`).Bool() {
		t.Fatal("source did not expand")
	}
	page.MustElement(`[data-tab=report]`).MustClick()
	if page.MustEval(`()=>!!window.injected`).Bool() {
		t.Fatal("source/report injection executed")
	}
	mu.Lock()
	finished := c
	c.Run.Status = "running"
	c.Run.Usage.ActiveMS = 1000
	c.Sources = []detective.Source{
		{ID: "src_a", Title: "Quelle A", URL: "https://example.org/a", Status: "read", Excerpt: "Auszug A", RetrievedAt: time.Now()},
		{ID: "src_b", Title: "Quelle B", URL: "https://example.org/b", Status: "read", Excerpt: "Auszug B", RetrievedAt: time.Now()},
	}
	c.Findings = nil
	c.Reports = nil
	mu.Unlock()
	page.MustEval(`()=>DetectiveApp.render(document.querySelector('#host'),'test',ctx)`)
	page.MustElement(`.dt-case`)
	waitDetectiveQuiet(t, page)
	page.MustElement(`.dt-case`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-tab=report]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustEval(`()=>{const n=document.querySelector('.dt-content');const mark=document.createElement('i');mark.id='dt-stay';n.appendChild(mark);const bar=document.querySelector('.dt-export');const pin=document.createElement('i');pin.id='dt-export-stay';bar.appendChild(pin)}`)
	mu.Lock()
	c.Run.Usage.ActiveMS = 2000
	mu.Unlock()
	time.Sleep(4 * time.Second)
	if !page.MustEval(`()=>!!document.querySelector('.dt-content > #dt-stay')`).Bool() {
		t.Fatal("empty report content was replaced during live poll")
	}
	if !page.MustEval(`()=>!!document.querySelector('.dt-export > #dt-export-stay')`).Bool() {
		t.Fatal("export bar was rebuilt without a revision change")
	}
	mu.Lock()
	c.Reports = finished.Reports
	c.Findings = finished.Findings
	mu.Unlock()
	time.Sleep(4 * time.Second)
	for _, format := range []string{"md", "pdf", "docx"} {
		href := page.MustEval(`format => document.querySelector('a.dt-download[href*="format='+format+'"]')?.getAttribute('href') || ''`, format).Str()
		if !strings.Contains(href, "revision=1") {
			t.Fatal("export link did not follow the visible revision", format, href)
		}
	}
	if selected := page.MustEval(`()=>document.querySelector('.dt-revision')?.value || ''`).Str(); selected != "1" {
		t.Fatal("revision select did not follow the visible revision", selected)
	}
	mu.Lock()
	c.Sources = []detective.Source{
		{ID: "src_a", Title: "Quelle A", URL: "https://example.org/a", Status: "read", Excerpt: "Auszug A", RetrievedAt: time.Now()},
		{ID: "src_c", Title: "Quelle Neu", URL: "https://example.org/c", Status: "read", Excerpt: "Auszug Neu", RetrievedAt: time.Now()},
	}
	mu.Unlock()
	time.Sleep(4 * time.Second)
	waitDetectiveQuiet(t, page)
	switch page.MustEval(`()=>{document.querySelector('[data-tab=sources]').click(); const text=document.querySelector('.dt-content')?.textContent || ''; if (text.includes('Quelle Neu')) return 'early'; if (!text.includes('Quelle B')) return 'missing'; return 'ok'}`).Str() {
	case "early":
		t.Fatal("report-tab poll loaded the new source before Sources was opened")
	case "missing":
		t.Fatal("sources tab did not keep the previous excerpts")
	}
	time.Sleep(4 * time.Second)
	if !page.MustEval(`()=>(document.querySelector('.dt-content')?.textContent || '').includes('Quelle Neu')`).Bool() {
		t.Fatal("opening Sources did not load the new source title")
	}
	page.MustElement(`[data-tab=sources]`).MustClick()
	page.MustElement(`.dt-source[data-id="src_a"] summary`).MustClick()
	if !page.MustEval(`()=>document.querySelector('.dt-source[data-id="src_a"]').open`).Bool() {
		t.Fatal("src_a did not expand")
	}
	mu.Lock()
	c.Run.Status = "waiting_for_user"
	c.Run.Reason = "budget_exhausted"
	mu.Unlock()
	time.Sleep(4 * time.Second)
	if !page.MustEval(`()=>!!document.querySelector('.dt-answer')`).Bool() {
		t.Fatal("answer field missing while waiting for the user")
	}
	if reason := page.MustElement(`.dt-status > p`).MustText(); reason != "Budget aufgebraucht" {
		t.Fatal("reason did not follow the run", reason)
	}
	page.MustEval(`()=>{const box=document.querySelector('.dt-answer');box.focus();box.value='Regenfass'}`)
	mu.Lock()
	c.Run.Usage.ActiveMS = 3500
	mu.Unlock()
	time.Sleep(4 * time.Second)
	if !page.MustEval(`()=>{const box=document.querySelector('.dt-answer');return !!(box&&document.activeElement===box&&box.value==='Regenfass')}`).Bool() {
		t.Fatal("focused answer was replaced while still waiting")
	}
	mu.Lock()
	c.Run.Status = "cancelled"
	c.Run.Reason = "user_stopped"
	c.Run.Usage.ActiveMS = 5000
	pendingEvent = true
	mu.Unlock()
	time.Sleep(4 * time.Second)
	status := page.MustElement(`.dt-status`).MustText()
	if !strings.Contains(status, "Gestoppt") || strings.Contains(status, "Recherche läuft") {
		t.Fatal("status did not follow the run", status)
	}
	if page.MustEval(`()=>!!document.querySelector('[data-do=stop]')`).Bool() {
		t.Fatal("stop remained after the run was cancelled")
	}
	if page.MustEval(`()=>!!document.querySelector('.dt-answer')`).Bool() {
		t.Fatal("answer field remained after the run left waiting_for_user")
	}
	if reason := page.MustElement(`.dt-status > p`).MustText(); reason != "Vom Nutzer gestoppt" {
		t.Fatal("reason did not follow the run", reason)
	}
	if sources := page.MustEval(`()=>document.querySelectorAll('.dt-source').length`).Int(); sources != 2 {
		t.Fatal("sources were discarded", sources)
	}
	if !page.MustEval(`()=>{const n=document.querySelector('.dt-source[data-id="src_a"]');return !!(n&&n.open)}`).Bool() {
		t.Fatal("src_a disclosure did not survive the poll")
	}
	event1 := page.MustEval(`()=>[...document.querySelectorAll('.dt-activity li')].filter(li=>li.textContent.includes('Primärquellen zur Nutzung prüfen')).length`).Int()
	event2 := page.MustEval(`()=>[...document.querySelectorAll('.dt-activity li')].filter(li=>li.textContent.includes('Lauf angehalten')).length`).Int()
	if event2 != 1 || event1 != 1 {
		t.Fatal("activity entries", event1, event2)
	}
	mu.Lock()
	c.Reports = finished.Reports
	c.Findings = finished.Findings
	mu.Unlock()
	page.MustElement(`[data-case="case_fixture"]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-tab=report]`).MustClick()
	page.MustElement(`.dt-report`)
	selectedWord := page.MustEval(`() => {
		const root = document.querySelector('.dt-report');
		const needle = 'Speicher';
		const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
		let node;
		while ((node = walker.nextNode())) {
			const at = node.textContent.indexOf(needle);
			if (at < 0) continue;
			const range = document.createRange();
			range.setStart(node, at);
			range.setEnd(node, at + needle.length);
			const sel = window.getSelection();
			sel.removeAllRanges();
			sel.addRange(range);
			return sel.toString();
		}
		return '';
	}`).Str()
	if selectedWord != "Speicher" {
		t.Fatal("could not select report text", selectedWord)
	}
	mu.Lock()
	c.Run.Usage.ActiveMS = 8000
	mu.Unlock()
	time.Sleep(4 * time.Second)
	if got := page.MustEval(`()=>window.getSelection().toString()`).Str(); got != "Speicher" {
		t.Fatal("report selection was discarded", got)
	}
	if !page.MustEval(`()=>{const s=document.querySelector('.dt-revision'); if(!s) return false; s.value='1'; s.dispatchEvent(new Event('change',{bubbles:true})); return document.querySelector('.dt-revision')?.value==='1'}`).Bool() {
		t.Fatal("could not select revision 1")
	}
	mu.Lock()
	older := finished.Reports[0]
	newer := older
	newer.Revision = 2
	newer.Summary = "Neuere Fassung bleibt ungewählt"
	newer.Blocks = []detective.Block{{Type: "paragraph", Text: "Nur die neuere Fassung enthält diesen Satz."}}
	c.Reports = []detective.Report{older, newer}
	mu.Unlock()
	page.MustWait(`()=>document.querySelectorAll('.dt-revision option').length===2`)
	reportText := page.MustElement(`.dt-report`).MustText()
	if !strings.Contains(reportText, "Speicher") || strings.Contains(reportText, "Neuere Fassung") {
		t.Fatal("selected revision report was replaced", reportText)
	}
	if options := page.MustEval(`()=>[...document.querySelectorAll('.dt-revision option')].map(o=>o.value).join(',')`).Str(); options != "1,2" {
		t.Fatal("new revision was not listed", options)
	}
	if selected := page.MustEval(`()=>document.querySelector('.dt-revision')?.value || ''`).Str(); selected != "1" {
		t.Fatal("selected revision was cleared", selected)
	}
	for _, format := range []string{"md", "pdf", "docx"} {
		value := page.MustEval(`async(format)=>{const r=await fetch('/api/desktop/detective/cases/case_fixture/export?format='+format+'&revision=1');return r.ok&&(await r.arrayBuffer()).byteLength>100}`, format)
		if !value.Bool() {
			t.Fatal("download failed", format)
		}
	}
	mu.Lock()
	failExport = true
	mu.Unlock()
	page.MustElement(`a.dt-download[href*="format=pdf"]`).MustClick()
	page.MustElement(`.dt-error:not([hidden])`)
	if !strings.Contains(page.MustElement(`.dt-error`).MustText(), "PDF kann einen Teil dieses Berichts nicht darstellen") || !strings.HasSuffix(page.MustInfo().URL, "/detective-fixture") {
		t.Fatal("failed download replaced the Desktop or hid its error")
	}
	mu.Lock()
	failExport = false
	mu.Unlock()
	mu.Lock()
	failNextStart = true
	mu.Unlock()
	page.MustElement(`[data-do=new]`).MustClick()
	page.MustElement(`[name=topic]`).MustInput("Neuer Fall")
	page.MustElement(`.dt-form [type=submit]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`.dt-error:not([hidden])`)
	draft := page.MustElement(`.dt-case.is-selected`).MustText()
	if !strings.Contains(draft, "Entwurf") || !strings.Contains(draft, "Neuer Fall") {
		t.Fatal("draft case was not selected", draft)
	}
	mu.Lock()
	c = finished
	failNextStart = false
	mu.Unlock()
	page.MustElement(`[data-case="case_fixture"]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`.dt-report`)
	mu.Lock()
	readOnlyCaps = true
	c.Run.Status = "running"
	c.Run.Phase = "research"
	mu.Unlock()
	page.MustEval(`()=>{DetectiveApp.dispose('test');DetectiveApp.render(document.querySelector('#host'),'test',ctx)}`)
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-do=stop]:not([disabled])`)
	page.MustElement(`.dt-auto-panel > summary`).MustClick()
	page.MustElement(`[data-do=auto-pause]:not([disabled])`).MustClick()
	waitDetectiveQuiet(t, page)
	mu.Lock()
	if c.AutoUpdate.Enabled {
		mu.Unlock()
		t.Fatal("read-only mode prevented pausing automatic updates")
	}
	mu.Unlock()
	if page.MustEval(`()=>!!document.querySelector('[data-do=finish]')?.disabled`).Bool() == false {
		t.Fatal("finish stayed enabled while read-only")
	}
	page.MustElement(`[data-do=stop]`).MustClick()
	waitDetectiveQuiet(t, page)
	mu.Lock()
	readOnlyCaps = false
	c.Run.Status = "draft"
	c.Reports = nil
	mu.Unlock()
	page.MustEval(`()=>{DetectiveApp.dispose('test');DetectiveApp.render(document.querySelector('#host'),'test',ctx)}`)
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-do=start]`)
	if page.MustEval(`()=>!!document.querySelector('[data-do=deepen]')`).Bool() {
		t.Fatal("draft offered deepen")
	}
	mu.Lock()
	c.Run.Status = "cancelled"
	c.Request.Effort = "quick"
	mu.Unlock()
	page.MustEval(`()=>{DetectiveApp.dispose('test');DetectiveApp.render(document.querySelector('#host'),'test',ctx)}`)
	waitDetectiveQuiet(t, page)
	page.MustEval(`()=>{const effort=document.querySelector('.dt-effort'); if(effort) effort.value='maximum'}`)
	page.MustElement(`[data-do=continue]`).MustClick()
	waitDetectiveQuiet(t, page)
	mu.Lock()
	posted := lastRunBody
	c = finished
	mu.Unlock()
	if strings.Contains(posted, `"effort"`) {
		t.Fatal("continue posted an effort", posted)
	}
	page.MustEval(`()=>{DetectiveApp.dispose('test');DetectiveApp.render(document.querySelector('#host'),'test',ctx)}`)
	waitDetectiveQuiet(t, page)
	page.MustElement(`.dt-report`)
	page.MustElement(`[data-tab=report]`).MustClick()
	mu.Lock()
	addition := finished.Reports[0]
	addition.Revision, addition.BaseRevision = 2, 1
	addition.Summary = "Neue Messung im Oktober"
	addition.Blocks = []detective.Block{{Type: "paragraph", Text: "Eine neue belegte Messung.", Evidence: []string{"ev_1"}}}
	archive = []detective.Report{finished.Reports[0], addition}
	c.Reports = []detective.Report{addition}
	mu.Unlock()
	page.MustElement(`[data-case=case_fixture]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-tab=history]`).MustClick()
	page.MustElement(`[data-do=history-more]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-do=history-more]`).MustClick()
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-revision="1"]`).MustClick()
	waitDetectiveQuiet(t, page)
	if !strings.Contains(page.MustElement(`.dt-report`).MustText(), "Speicher") || !strings.Contains(*page.MustElement(`a.dt-download`).MustAttribute("href"), "revision=1") {
		t.Fatal("archive selection did not bind the report and export")
	}
	page.MustEval(`()=>{const s=document.querySelector('.dt-revision');s.value='2';s.dispatchEvent(new Event('change',{bubbles:true}))}`)
	waitDetectiveQuiet(t, page)
	page.MustElement(`[data-base-revision="1"]`).MustClick()
	waitDetectiveQuiet(t, page)
	if count := page.MustEval(`()=>document.querySelectorAll('.dt-report').length`).Int(); count != 2 {
		t.Fatal("append base was not loaded", count)
	}
	page.MustElement(`.dt-auto-panel > summary`).MustClick()
	dir := filepath.Join("..", "reports", "detective")
	os.MkdirAll(dir, 0755)
	for _, theme := range []string{"standard", "fruity"} {
		for _, mode := range []string{"light", "dark"} {
			page.MustEval(`(theme,mode)=>{document.body.dataset.theme=theme;document.body.dataset.mode=mode}`, theme, mode)
			for _, width := range []int{1440, 420} {
				page.MustSetViewport(width, 900, 1, false)
				page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("%s-%s-%d.png", theme, mode, width)))
				if page.MustEval(`()=>document.querySelector('.dt-app').scrollWidth>innerWidth+1`).Bool() {
					t.Fatal("horizontal overflow", theme, mode, width)
				}
			}
		}
	}
	for i := 0; i < 3; i++ {
		page.MustEval(`()=>{DetectiveApp.dispose('test');DetectiveApp.render(document.querySelector('#host'),'test',ctx)}`)
		page.MustElement(`.dt-report`)
	}
	page.MustEval(`()=>DetectiveApp.dispose('test')`)
	time.Sleep(100 * time.Millisecond)
	before := page.MustEval(`()=>calls`).Int()
	time.Sleep(3300 * time.Millisecond)
	if page.MustEval(`()=>calls`).Int() != before {
		t.Fatal("polling leaked after dispose")
	}
	if errors := page.MustEval(`()=>errors`).Arr(); len(errors) > 0 {
		t.Fatal(errors)
	}
	mu.Lock()
	defer mu.Unlock()
	if starts != 3 {
		t.Fatal("unexpected starts", starts)
	}
}

func waitDetectiveQuiet(t *testing.T, page *rod.Page) {
	t.Helper()
	if !page.MustEval(`async () => {
		let last = -1;
		for (let i = 0; i < 40; i++) {
			await new Promise(resolve => setTimeout(resolve, 100));
			if (calls === last) return true;
			last = calls;
		}
		return false;
	}`).Bool() {
		t.Fatal("detective fixture did not settle")
	}
}

func fixtureLive(c detective.Case) detective.LiveView {
	view := detective.LiveView{
		ID: c.ID, UpdatedAt: c.UpdatedAt, Status: c.Run.Status, Phase: c.Run.Phase, Reason: c.Run.Reason,
		Effort: c.Request.Effort, Topic: c.Request.Topic, Usage: c.Run.Usage, Profile: c.Run.Profile,
		Sources: len(c.Sources), Findings: len(c.Findings),
		AutoUpdate: c.AutoUpdate,
	}
	if n := len(c.Reports); n > 0 {
		view.LatestRevision = c.Reports[n-1].Revision
	}
	if n := len(c.Sources); n > 0 {
		view.LatestSourceID = c.Sources[n-1].ID
	}
	return view
}

// A Desktop notification names a case; the shell must hand that context to the running
// app, and the app must select it (audit 4.19).
func TestDesktopDetectiveOpensTheNotifiedCase(t *testing.T) {
	read := func(path string) string {
		t.Helper()
		b, err := os.ReadFile(filepath.Join("js", "desktop", path))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	shell := read(filepath.Join("core", "window-shell-runtime.js"))
	if !strings.Contains(shell, "appId === 'detective' && context && context.case_id") {
		t.Fatal("the shell does not route a detective notification context")
	}
	if !strings.Contains(shell, "window.DetectiveApp.open(existing.id, context)") {
		t.Fatal("the shell does not call DetectiveApp.open")
	}
	// The context must survive both launch-context sanitizers on its way through the
	// notification center, or the recorded entry and the click carry none (audit 2026-11-22 F1).
	center := read(filepath.Join("core", "notification-center-runtime.js"))
	if !strings.Contains(center, "appId === 'detective' && typeof context.case_id === 'string' && /^case_[a-z0-9]{1,64}$/.test(context.case_id)") {
		t.Fatal("the notification center record path drops the detective case context")
	}
	chrome := read(filepath.Join("core", "shell-chrome-runtime.js"))
	if !strings.Contains(chrome, "payload.appId === 'detective' && /^case_[a-z0-9]{1,64}$/.test(c.case_id || '')") {
		t.Fatal("the notification click path drops the detective case context")
	}
	app := read(filepath.Join("apps", "detective.js"))
	for _, want := range []string{
		"async function selectCase(id)",
		"state.selectCase = selectCase",
		"typeof st.selectCase !== 'function'",
		"window.DetectiveApp = {render, dispose, open}",
		"ctx.context?.case_id || ctx.launch?.case_id",
		// The raw export download bypasses ctx.api, so its refusal body travels on the
		// error itself and v.errorText can translate the code (audit 2026-11-22 F4).
		"throw Object.assign(new Error((problem && problem.error) || tr('error')), {body: problem || {}})",
		// The visible time unit is translated like every other visible string (audit 2026-11-22 F6).
		"tr('minutes')",
	} {
		if !strings.Contains(app, want) {
			t.Fatalf("detective.js lacks %q", want)
		}
	}
}

// The Detective surface follows the shell's accessibility contract: one h1 per view,
// real tab semantics, a live region around the status line only, and no window.confirm
// fallback (audit 4.21/4.22).
func TestDesktopDetectiveAccessibilityMarkers(t *testing.T) {
	read := func(path string) string {
		t.Helper()
		b, err := os.ReadFile(filepath.Join("js", "desktop", "apps", path))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	app := read("detective.js")
	for _, want := range []string{
		"<h1>${e(c.request.topic)}</h1>",
		"<div aria-live=\"polite\">",
		"<section class=\"dt-status\">",
		"role=\"tab\"",
		"aria-selected=\"${state.tab === tab}\"",
		"tabindex=\"${state.tab === tab ? '0' : '-1'}\"",
		"aria-controls=\"dt-panel-${state.id}\"",
		"id=\"dt-tab-${state.id}-${tab}\"",
		"role=\"tablist\"",
		"role=\"tabpanel\" id=\"dt-panel-${state.id}\"",
		"ev.key === 'ArrowRight'",
		"ev.key === 'ArrowLeft'",
		"activateTab(tabs[next].dataset.tab)",
		"aria-labelledby=\"dt-tab-${state.id}-${state.tab}\"",
		"if (typeof ctx.confirmDialog !== 'function') { error(new Error(tr('unavailable'))); return; }",
	} {
		if !strings.Contains(app, want) {
			t.Fatalf("detective.js lacks %q", want)
		}
	}
	if strings.Contains(app, "window.confirm") {
		t.Fatal("detective.js still falls back to window.confirm")
	}
	if strings.Contains(app, "aria-pressed=\"${state.tab === tab}\"") {
		t.Fatal("tabs still use aria-pressed instead of aria-selected")
	}
	views := read("detective-views.js")
	if !strings.Contains(views, "<h2>${esc(r.title)}</h2>") {
		t.Fatal("the report title is not an h2")
	}
	if !strings.Contains(views, "<h3>${esc(b.text)}</h3>") {
		t.Fatal("report block headings are not h3")
	}
}
