package server

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/kaggle"
	"aurago/ui"
)

// TestKaggleWorkbenchBrowser walks through the app shell: rail, account, jobs tray, search, an item page and
// the way back, the keyboard, a dialog, both layouts and the first-run state.
func TestKaggleWorkbenchBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	translations, err := ui.Content.ReadFile("lang/kaggle/de.json")
	if err != nil {
		t.Fatal(err)
	}
	policy := config.DefaultKaggleConfig()
	policy.Enabled = true
	policy.ReadOnly = false
	policy.AllowDownload = true
	var disabled atomic.Bool
	mux := http.NewServeMux()
	mux.HandleFunc("/api/kaggle/", func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/kaggle/status":
			kaggleJSON(w, 200, map[string]any{
				"enabled": !disabled.Load(), "read_only": false, "configured": true,
				"storage_bytes": int64(0), "max_storage_bytes": int64(1) << 30,
				"policy": policy,
				"access": map[string]bool{"network": true, "write": true, "python": true, "docker": true},
			})
		case "/api/kaggle/test":
			kaggleJSON(w, 200, map[string]string{"account": "review-user"})
		case "/api/kaggle/capabilities":
			kaggleJSON(w, 200, map[string]any{"operations": kaggle.Catalog(), "definitions": kaggle.Definitions()})
		case "/api/kaggle/projects":
			kaggleJSON(w, 200, []any{})
		case "/api/kaggle/jobs":
			created := time.Now().Add(-time.Minute).UTC().Format(time.RFC3339)
			kaggleJSON(w, 200, []kaggle.Job{
				{ID: "run", Domain: "datasets", Operation: "download_dataset", Status: "running", Created: created},
				{ID: "queue", Domain: "notebooks", Operation: "save_kernel", Status: "queued", Created: created},
				{ID: "done", Domain: "datasets", Operation: "download_dataset", Status: "completed", Created: created},
			})
		case "/api/kaggle/operations":
			var request kaggle.Request
			if !decodeKaggle(w, r, &request) {
				return
			}
			dataset := map[string]any{"title": "Iris flowers", "ref": "review/iris", "subtitle": "Synthetic fixture"}
			switch request.Operation {
			case "list_datasets":
				kaggleJSON(w, 200, map[string]any{"data": map[string]any{"datasets": []any{dataset}}})
			case "get_dataset":
				kaggleJSON(w, 200, map[string]any{"data": dataset})
			default:
				kaggleJSON(w, 200, map[string]any{"data": map[string]any{}})
			}
		case "/api/kaggle/events":
			w.WriteHeader(204)
		default:
			kaggleJSON(w, 200, map[string]any{})
		}
	})
	assets := kaggleAppAssets(t)
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><html lang="de"><meta charset="utf-8"><style>body{margin:0;background:#10151f;color:#e8edf5}.host{height:760px;width:1100px}</style><body data-theme="standard"><div class="host" id="app"></div><script>window.I18N=%s;window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.calls=[];const real=window.fetch;window.fetch=(path,init)=>{if(String(path).endsWith('/operations'))calls.push(JSON.parse(init.body));return real(path,init)};
window.q=sel=>document.querySelector(sel);window.count=op=>calls.filter(c=>c.operation===op).length;window.press=(key,target)=>target.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));</script>%s<script>KaggleApp.render(document.getElementById('app'),'workbench',{t:k=>I18N[k]||k});</script></html>`, translations, assets)
	})
	mux.Handle("/", http.FileServer(http.FS(ui.Content.FS)))
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/fixture").Timeout(60 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	check := func(why, js string) {
		t.Helper()
		if !page.MustEval(js).Bool() {
			t.Fatal(why, page.MustEval(`()=>JSON.stringify(errors)`).Str())
		}
	}

	// The rail counts the running work and names the verified account; the account leads to the settings.
	page.MustWait(`()=>!!q('.kg-hero-search')&&q('.kg-account b').textContent==='review-user'&&!q('.kg-nav[data-page="jobs"] .kg-nav-count').hidden`)
	check("the rail does not count the active jobs", `()=>q('.kg-nav[data-page="jobs"] .kg-nav-count').textContent==='2'&&q('.kg-nav[data-page="jobs"] .kg-sr-only').textContent===I18N['kaggle.jobs_active_n'].replace('{0}','2')`)
	check("the account does not lead to the Kaggle settings", `()=>{const a=q('.kg-account');return a.tagName==='A'&&a.getAttribute('href')==='/config#kaggle'&&a.getAttribute('aria-label').includes(I18N['kaggle.kaggle_settings'])&&a.getAttribute('aria-label').includes(I18N['kaggle.connected'])}`)
	check("the account text runs past its box", `()=>{const text=q('.kg-account-text');q('.kg-account b').textContent='a-very-long-kaggle-account-name-that-never-ends';const ok=text.getBoundingClientRect().right<=q('.kg-rail').getBoundingClientRect().right+0.5;q('.kg-account b').textContent='review-user';return ok}`)

	// The tray shows only the running jobs and gives the focus back.
	page.MustEval(`()=>q('[data-action="tray"]').click()`)
	check("the tray does not list the two active jobs", `()=>!q('.kg-popover').hidden&&document.querySelectorAll('.kg-popover .kg-job').length===2&&q('.kg-popover').contains(document.activeElement)`)
	check("escape does not close the tray", `()=>{press('Escape',document.activeElement);return q('.kg-popover').hidden&&document.activeElement===q('[data-action="tray"]')}`)

	// Search from the start page, open the hit and come back to the same list without asking again.
	page.MustEval(`()=>{const input=q('.kg-hero-search input');input.value='iris';input.dispatchEvent(new Event('input',{bubbles:true}));q('[data-action="hero_search"]').click()}`)
	page.MustWait(`()=>!!q('.kg-browse .kg-card-open')`)
	check("the start page search does not reach Kaggle", `()=>calls.at(-1).operation==='list_datasets'&&calls.at(-1).parameters.search==='iris'&&q('.kg-nav[data-domain="datasets"]').getAttribute('aria-current')==='page'`)
	page.MustEval(`()=>{window.listed=count('list_datasets');q('.kg-browse .kg-card-open').click()}`)
	page.MustWait(`()=>q('.kg-item h1')?.textContent==='Iris flowers'&&!q('[data-action="download_to_project"]').disabled`)
	check("the item page does not link to the public Kaggle page", `()=>{const link=q('.kg-item [data-action="open_on_kaggle"]');return link.getAttribute('href')==='https://www.kaggle.com/datasets/review/iris'&&link.target==='_blank'&&link.rel.includes('noopener')}`)
	page.MustEval(`()=>q('[data-action="crumb_parent"]').click()`)
	page.MustWait(`()=>!!q('.kg-browse .kg-card-open')`)
	check("going back asked Kaggle again or lost the query", `()=>count('list_datasets')===listed&&q('.kg-browse input[type="search"]').value==='iris'`)

	// The search field answers to the keyboard.
	check("the search shortcut does not reach the query field", `()=>{q('.kg-view').focus();press('/',q('.kg-view'));return document.activeElement===q('.kg-browse input[type="search"]')}`)
	check("escape does not clear the query field", `()=>{press('Escape',document.activeElement);return document.activeElement.value===''}`)

	// A required field is marked, told once and keeps the dialog open.
	page.MustEval(`()=>q('.kg-nav[data-page="projects"]').click()`)
	page.MustWait(`()=>!!q('[data-action="new_project"]')&&!q('[data-action="new_project"]').disabled`)
	page.MustEval(`()=>{q('[data-action="new_project"]').focus();q('[data-action="new_project"]').click();q('[data-action="dialog_submit"]').click()}`)
	page.MustWait(`()=>q('dialog .kg-field-error').textContent===I18N['kaggle.required']`)
	check("the required field is not marked or told twice", `()=>{const input=q('dialog input');return q('dialog .kg-required').textContent.includes('*')&&input.getAttribute('aria-required')==='true'&&input.getAttribute('aria-invalid')==='true'&&q('dialog .kg-dialog-error').textContent===''&&document.activeElement===input}`)
	check("closing the dialog loses the focus", `()=>{q('[data-action="dialog_cancel"]').click();return !q('dialog')&&document.activeElement===q('[data-action="new_project"]')}`)

	// Both layouts stay inside the window in a dark and a light theme.
	for _, width := range []int{1100, 390} {
		page.MustEval(`width=>{q('#app').style.width=width+'px'}`, width)
		for _, theme := range []string{"standard", "fruity"} {
			page.MustEval(`theme=>{document.body.dataset.theme=theme}`, theme)
			for _, entry := range []string{`[data-page="home"]`, `[data-page="jobs"]`} {
				page.MustEval(`entry=>q('.kg-nav'+entry).click()`, entry)
				page.MustWait(`()=>!!q('.kg-view .kg-job')`)
				if !page.MustEval(`()=>q('.kg-scroll').scrollWidth<=q('.kg-scroll').clientWidth+1&&q('.kg-app').scrollWidth<=q('.kg-app').clientWidth+1`).Bool() {
					t.Fatal("horizontal overflow at", width, theme, entry)
				}
				if dir := os.Getenv("AURAGO_KAGGLE_SCREENSHOTS"); dir != "" {
					os.MkdirAll(dir, 0700)
					page.MustScreenshot(filepath.Join(dir, fmt.Sprintf("kaggle-%s-%d-%s.png", entry[12:16], width, theme)))
				}
			}
		}
	}
	check("the narrow window has no bottom bar", `()=>getComputedStyle(q('.kg-rail')).flexDirection==='row'&&q('.kg-rail').getBoundingClientRect().top>q('.kg-scroll').getBoundingClientRect().top`)

	// Switching the integration off in the settings turns the start page into its setup.
	page.MustEval(`()=>q('.kg-nav[data-page="home"]').click()`)
	disabled.Store(true)
	page.MustEval(`()=>document.dispatchEvent(new Event('visibilitychange'))`)
	page.MustWait(`()=>q('.kg-setup')?.dataset.setup==='disabled'&&q('.kg-setup [data-action="open_settings"]').getAttribute('href')==='/config#kaggle'`)

	check("browser errors", `()=>errors.length===0`)
	check("dispose leaves the app behind", `()=>{KaggleApp.dispose('workbench');return !q('dialog')&&!q('.kg-host')}`)
}
