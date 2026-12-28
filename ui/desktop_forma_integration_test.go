package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestConfigFormaStudioBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview").Timeout(30 * time.Second)
	defer page.MustClose()
	openConfigSection(t, page, "forma")
	page.MustEval(`() => {
		const fetchConfig = window.fetch;
		window.fetch = (url, options = {}) => {
			if (String(url) === '/api/forma/selftest') {
				window.formaTestMethod = options.method;
				return Promise.resolve(new Response('{"status":"ok","triangles":12}', {headers:{'Content-Type':'application/json'}}));
			}
			if (String(url) === '/api/config' && options.method === 'PUT') window.formaConfigSaved = JSON.parse(options.body);
			return fetchConfig(url, options);
		};
	}`)
	for _, path := range []string{"enabled", "agent_read", "agent_write", "game_maker_enabled", "read_only"} {
		clickConfigSwitch(page, `[data-path="forma.`+path+`"]`)
	}
	page.MustElement(`[data-path="forma.model"]`).MustInput("example-model")
	if !page.MustEval(`async () => await saveConfig()`).Bool() {
		t.Fatal("Forma settings could not be saved")
	}
	if !page.MustEval(`() => {
		const saved = window.formaConfigSaved?.forma;
		return saved?.enabled === true && saved.read_only === false && saved.agent_read === true &&
			saved.agent_write === true && saved.game_maker_enabled === true && saved.model === "example-model";
	}`).Bool() {
		t.Fatal("Forma settings were not included in the config payload")
	}
	page.MustElement("#forma-selftest").MustClick()
	page.MustWait(`() => document.querySelector('#forma-selftest-result').textContent.includes('12 Dreiecke') && window.formaTestMethod === 'POST'`)
	page.MustSetViewport(390, 740, 1, true)
	if page.MustEval(`() => document.documentElement.scrollWidth > innerWidth + 1`).Bool() {
		t.Fatal("Forma settings overflow the narrow viewport")
	}
}

func TestDesktopFormaGameMakerPickerBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-game-maker-studio.css">
<div id="app" style="height:760px"></div>
<script src="/js/desktop/apps/game-maker-studio-api.js"></script>
<script src="/js/desktop/apps/game-maker-studio-preview.js"></script>
<script src="/js/desktop/apps/game-maker-studio-modals.js"></script>
<script src="/js/desktop/apps/game-maker-studio-forma.js"></script>
<script src="/js/desktop/apps/game-maker-studio-assets.js"></script>
<script src="/js/desktop/apps/game-maker-studio-projects.js"></script>
<script src="/js/desktop/apps/game-maker-studio-conversation.js"></script>
<script src="/js/desktop/apps/game-maker-studio-events.js"></script>
<script src="/js/desktop/apps/game-maker-studio-viewport.js"></script>
<script src="/js/desktop/apps/game-maker-studio-dialogs.js"></script>
<script src="/js/desktop/apps/game-maker-studio-jobs.js"></script>
<script src="/js/desktop/apps/game-maker-studio.js"></script>
<script>
window.jobs = [];
window.formaReads = 0;
const flat = {id:'flat', name:'Flat', dimension:'2d', provider_id:'local', model:'fixture', current_revision:0};
const spatial = {...flat, id:'spatial', name:'Spatial', dimension:'3d'};
GameMakerStudioApp.render(document.querySelector('#app'),'picker',{
    esc:v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),
    t:(key, vars)=>key==='forma.revision'?'Revision '+vars.number:key,
    api:async(path, options={})=>{
        if(path==='/api/game-maker/capabilities')return {
           enabled:true,allow_create:true,allow_edit:true,skills_ready:true,forma_models:true,
           providers:[{id:'local',model:'fixture'}],default_provider_id:'local',default_model:'fixture'
        };
        if(path==='/api/game-maker/asset-packs?index=1')return {packs:[]};
        if(path==='/api/game-maker/projects')return options.method==='POST'?spatial:{projects:[flat]};
        if(path==='/api/game-maker/projects/flat')return {project:flat, messages:[]};
        if(path==='/api/game-maker/projects/spatial')return {project:spatial, messages:[]};
        if(path.endsWith('/jobs')){
            jobs.push(JSON.parse(options.body));
            return {id:'job-'+jobs.length,status:'completed',phase:'done'};
        }
        if(path.startsWith('/api/forma/models?')){
            formaReads++;
            return {models:[{id:'chosen',name:'Chair',revision:4}]};
        }
        if(path==='/api/forma/models/chosen/revisions')return {revisions:[{revision:4},{revision:2}]};
        return {};
    }
});
</script>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(20 * time.Second).MustWaitLoad()
	defer page.MustClose()
	page.MustWait(`() => document.querySelector('[data-project-id="flat"]')?.getAttribute('aria-current') === 'true'`)
	page.MustElement(`[data-gm-action="assets"]`).MustClick()
	if page.MustEval(`() => document.querySelector('[data-asset-kind] option[value="forma"]') !== null || formaReads !== 0`).Bool() {
		t.Fatal("Forma library was exposed to a 2D game")
	}
	page.MustElement(`.gm-assets-modal [data-modal-close]`).MustClick()
	page.MustElement(`[data-gm-action="new"]`).MustClick()
	if page.MustEval(`() => !document.querySelector('[data-gm-create-forma]').hidden`).Bool() {
		t.Fatal("Forma picker was shown for 2D creation")
	}
	page.MustEval(`() => document.querySelector('input[value="3d"]').click()`)
	page.MustElement(`[data-gm-create-forma] > summary`).MustClick()
	chooseRevision := func() {
		t.Helper()
		page.MustEval(`() => document.querySelector('.gm-forma-card select').focus()`)
		page.MustWait(`() => !!document.querySelector('.gm-forma-card select option[value="2"]')`)
		page.MustElement(`.gm-forma-card select`).MustSelect("Revision 2")
		page.MustElement(`.gm-forma-card input[type="checkbox"]`).MustClick()
	}
	page.MustElement(".gm-forma-card")
	chooseRevision()
	page.MustElement(`[data-gm-create] input[name="name"]`).MustInput("Spatial")
	page.MustElement(`[data-gm-create] textarea`).MustInput("Make a place for the chair.")
	page.MustElement(`[data-gm-create] button[type="submit"]`).MustClick()
	page.MustWait(`() => jobs.length === 1 && document.querySelector('[data-project-id="spatial"]')?.getAttribute('aria-current') === 'true'`)
	if !page.MustEval(`() => JSON.stringify(jobs[0].forma_models) === '[{"model_id":"chosen","version":2}]'`).Bool() {
		t.Fatal("initial build lost the explicitly selected revision")
	}
	page.MustElement(`[data-gm-action="assets"]`).MustClick()
	page.MustElement(`[data-asset-kind]`).MustSelect("forma.title")
	page.MustElement(".gm-forma-card")
	chooseRevision()
	page.MustElement(`.gm-assets-modal [data-modal-close]`).MustClick()
	page.MustElement(`[data-gm-change-form] textarea`).MustInput("Move the chair.")
	page.MustElement(`[data-gm-change-form] button[type="submit"]`).MustClick()
	page.MustWait(`() => jobs.length === 2`)
	if !page.MustEval(`() => JSON.stringify(jobs[1].forma_models) === '[{"model_id":"chosen","version":2}]'`).Bool() {
		t.Fatal("change job lost the explicitly selected revision")
	}
}
