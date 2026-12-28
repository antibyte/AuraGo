package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

func TestGameMakerEventsReconnectBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	bin, ok := browserExecutable()
	if !ok {
		t.Fatal("Chrome or Edge required")
	}
	var connections atomic.Int32
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/connections", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, connections.Load()) })
	mux.HandleFunc("/api/game-maker/projects/bo/events", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		if connections.Add(1) == 1 {
			fmt.Fprint(w, "retry: 50\nid: 1\nevent: job_status\ndata: {\"id\":1,\"type\":\"job_status\",\"payload\":{\"status\":\"building\",\"job\":{\"id\":\"job\",\"status\":\"building\"}}}\n\n")
			fmt.Fprint(w, "id: 2\nevent: job_status\ndata: {\"id\":2,\"type\":\"job_status\",\"payload\":{\"status\":\"cancelled\",\"error\":\"Game creation exceeded its time limit.\"}}\n\n")
			fmt.Fprint(w, "event: stream_ready\ndata: {\"type\":\"stream_ready\"}\n\n")
			w.(http.Flusher).Flush()
			return
		}
		// A healthy reconnect with no new job events reproduces the stale badge.
		fmt.Fprint(w, ": heartbeat\n\n")
		w.(http.Flusher).Flush()
		<-r.Context().Done()
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, `<!doctype html><div id="app"></div>
<script>
window.state={windows:new Map([['fixture',{appId:'game-maker-studio'}]])};
window.contentEl=()=>document.getElementById('app');
window.t=key=>key;
window.desktopReadonly=()=>false;
window.registerWindowCleanup=()=>{};
</script>
<script src="/js/desktop/core/email-export-runtime.js"></script>
<script src="/js/desktop/apps/game-maker-studio-modals.js"></script>
<script src="/js/desktop/apps/game-maker-studio-api.js"></script>
<script src="/js/desktop/apps/game-maker-studio-projects.js"></script>
<script src="/js/desktop/apps/game-maker-studio-conversation.js"></script>
<script src="/js/desktop/apps/game-maker-studio-events.js"></script>
<script src="/js/desktop/apps/game-maker-studio-viewport.js"></script>
<script src="/js/desktop/apps/game-maker-studio-dialogs.js"></script>
<script src="/js/desktop/apps/game-maker-studio-jobs.js"></script>
<script src="/js/desktop/apps/game-maker-studio.js"></script>
<script>
const project={id:'bo',name:'bo',description:'Breakout',dimension:'2d',status:'draft',current_revision:0};
window.jobRequests=[];
GameMakerStudioApp.render(document.getElementById('app'),'fixture',{
 esc:value=>String(value??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),t:key=>key,
 api:async (path,opts)=>{
  if(path.endsWith('/jobs')) {window.jobRequests.push(JSON.parse(opts.body));return new Promise(resolve=>window.finishRetry=()=>resolve({id:'resumed',status:'queued'}));}
  return path.endsWith('/capabilities')?{enabled:true,allow_create:true,allow_edit:true,skills_ready:true,phaser_version:'4.3.0'}:path.endsWith('/projects')?{projects:[project]}:{project,messages:[]};
 }
});
</script>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	l := launcher.New().Bin(bin).Headless(true).NoSandbox(true)
	browser := rod.New().ControlURL(l.MustLaunch()).MustConnect()
	defer l.Cleanup()
	defer browser.Close()
	page := browser.MustPage(server.URL + "/fixture").MustWaitLoad()
	defer page.Close()
	if !page.MustHas("#app [data-email-export]") {
		t.Fatal("Game Maker Studio did not mount with the shared email export runtime")
	}
	if !page.MustEval(`()=>document.querySelector('#app [data-email-export]').disabled`).Bool() {
		t.Fatal("email export must stay disabled for an unpublished project")
	}
	if err := page.Timeout(10 * time.Second).Wait(rod.Eval(`async()=>Number(await(await fetch('/connections')).text())>=2&&GameMakerStudioApp.instances.get('fixture')?.reconnecting===false&&!!document.querySelector('[data-gm-retry]')`).ByPromise()); err != nil {
		t.Fatalf("%v; connections=%d; state=%s; DOM=%s", err, connections.Load(), page.MustEval(`()=>JSON.stringify({reconnecting:GameMakerStudioApp.instances.get('fixture').reconnecting,ready:GameMakerStudioApp.instances.get('fixture').eventSource.readyState})`).Str(), page.MustElement("body").MustText())
	}
	if got := page.MustElement("[data-gm-status]").MustText(); got != "game_maker.status_cancelled" {
		t.Fatal(got)
	}
	// The card explains the stop in the user's language; the backend wording
	// stays available as the technical report.
	if got := page.MustEval(`()=>document.querySelector('.gm-result-card .gm-result-details p').textContent`).Str(); got != "Game creation exceeded its time limit." {
		t.Fatal(got)
	}
	if page.MustHas("[data-gm-phases] .is-current") {
		t.Fatal("cancelled job still has an active phase")
	}
	// Retry starts a continuation even after reopening (lastPrompt is empty),
	// retains an unsent edit, and locks immediately against duplicate clicks.
	page.Timeout(5 * time.Second).MustElement("[data-gm-change-form] textarea").MustInput("Unsent creative change")
	page.MustElement("[data-gm-retry]").MustClick()
	page.MustEval(`()=>document.querySelector('[data-gm-retry]')?.click()`)
	if !page.MustEval(`()=>jobRequests.length===1&&jobRequests[0].resume===true&&document.querySelector('[data-gm-change-form] textarea').value==='Unsent creative change'`).Bool() {
		t.Fatal("retry did not directly submit one continuation or replaced the unsent edit")
	}
	page.MustEval(`()=>finishRetry()`)
	if err := page.Timeout(time.Second).Wait(rod.Eval(`()=>GameMakerStudioApp.instances.get('fixture').job?.id==='resumed'`)); err != nil {
		t.Fatal(err)
	}
	page.MustEval(`()=>GameMakerStudioApp.dispose('fixture')`)
}
