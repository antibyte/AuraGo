package ui

import (
	"net/http"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// dockerManagerCockpitFixture is the Docker Manager fixture that also answers the container actions (restart, start, stop) and
// remembers them, so that a bulk run can be counted.
type dockerManagerCockpitFixture struct {
	*dockerManagerFixture
	actMu sync.Mutex
	acts  []string
}

var dockerManagerContainerAction = regexp.MustCompile(`^/api/docker-manager/hosts/([a-z_]+)/containers/([0-9a-z_-]+)/(start|stop|restart)$`)

func (f *dockerManagerCockpitFixture) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if match := dockerManagerContainerAction.FindStringSubmatch(r.URL.Path); match != nil && r.Method == http.MethodPost {
		f.actMu.Lock()
		f.acts = append(f.acts, match[3]+" "+match[1])
		f.actMu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ok"}`))
		return
	}
	f.dockerManagerFixture.ServeHTTP(w, r)
}

func (f *dockerManagerCockpitFixture) actions() []string {
	f.actMu.Lock()
	defer f.actMu.Unlock()
	return append([]string(nil), f.acts...)
}

// The cockpit end to end: the seven sections open without console errors, a drawer opens from the container grid of the overview,
// the table sorts by name, two selected containers are restarted in one run, a stack is drilled into on the map and left again, the
// operations bar is visible (and not clipped) when an operation runs and no host banner shows, and nothing scrolls sideways at 420 px.
func TestDesktopDockerManagerCockpitBrowser(t *testing.T) {
	fixture := &dockerManagerCockpitFixture{dockerManagerFixture: newDockerManagerFixture()}
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{"/api/docker-manager/": fixture}).CancelTimeout().Timeout(2 * time.Minute)
	page.MustEval(`()=>{localStorage.removeItem('docker-manager.ui.v1');return auditTest.openApp('docker-manager')}`)
	click := func(selector string) { page.MustEval(`s=>document.querySelector(s).click()`, selector) }

	// The app opens on the overview; the unreachable host is listed under "needs attention" and has no banner there.
	page.MustWait(`()=>document.querySelector('[data-action="pick-section"][data-section="overview"]')?.getAttribute('aria-current')==='page' && document.querySelectorAll('.dm-fcell[data-row-key]').length>=5`)
	if page.MustEval(`()=>document.querySelectorAll('.dm-banner').length`).Int() != 0 {
		t.Fatal("the overview lists an unreachable host under needs attention, not as a banner")
	}

	// A drawer from the container grid: the cell of a container opens its drawer, Escape closes it again.
	page.MustEval(`()=>document.querySelector('.dm-fcell[data-row-key*="shop-web"]').click()`)
	page.MustWait(`()=>!document.querySelector('[data-drawer]').hidden && document.querySelector('[data-drawer]').textContent.includes('shop-web')`)
	click(`[data-action="close-detail"]`)
	page.MustWait(`()=>document.querySelector('[data-drawer]').hidden`)

	// The seven sections, one after the other (stacks and containers are painted by the root, the others are mounted section bodies).
	for _, section := range []string{"map", "stacks", "containers", "images", "volumes", "networks", "overview"} {
		page.MustEval(`s=>document.querySelector('[data-action="pick-section"][data-section="'+s+'"]').click()`, section)
		page.MustWait(`s=>{const b=document.querySelector('[data-section-body="'+s+'"]');return (!b || (!b.hidden && b.getBoundingClientRect().height>0)) && document.querySelector('[data-action="pick-section"][data-section="'+s+'"]').getAttribute('aria-current')==='page'}`, section)
	}

	// Containers: sorting by name (aria-sort on the heading, rows in order), then two containers are selected and restarted in one run.
	click(`[data-action="pick-section"][data-section="containers"]`)
	page.MustWait(`()=>document.querySelectorAll('.dm-row').length===5`)
	// With grouping on, sorting applies inside the groups: switch it off to read one global order.
	page.MustWait(`()=>!!document.querySelector('[data-action="toggle-groupby"]')`)
	page.MustEval(`()=>{const b=document.querySelector('[data-action="toggle-groupby"]');if(b.getAttribute('aria-pressed')==='true')b.click()}`)
	page.MustWait(`()=>!document.querySelector('.dm-group-row')`)
	click(`[data-action="sort"][data-sort="name"]`)
	page.MustWait(`()=>!!document.querySelector('th[aria-sort="ascending"] [data-sort="name"]')`)
	if got := page.MustEval(`()=>{const names=[...document.querySelectorAll('.dm-row .dm-name')].map(e=>e.textContent);const sorted=[...names].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));return JSON.stringify([names.length>1, names.join('|')===sorted.join('|')])}`).String(); got != "[true,true]" {
		t.Fatalf("sorted by name = %s, want ascending names", got)
	}
	for _, name := range []string{"shop-web", "shop-db"} {
		page.MustEval(`n=>{const r=[...document.querySelectorAll('.dm-row')].find(e=>e.querySelector('.dm-name').textContent===n);r.querySelector('input[data-action="select-row"]').click()}`, name)
	}
	page.MustWait(`()=>!!document.querySelector('.dm-selbar') && /2/.test(document.querySelector('.dm-selbar-count').textContent)`)
	click(`.dm-selbar [data-action="bulk"][data-bulk="restart"]`)
	// More than one container: the run asks first.
	page.MustWait(`()=>!!document.querySelector('dialog[open] [data-dact="yes"]')`)
	click(`dialog[open] [data-dact="yes"]`)
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) && len(fixture.actions()) < 2 {
		time.Sleep(50 * time.Millisecond)
	}
	if got := strings.Join(fixture.actions(), ","); got != "restart local,restart local" {
		t.Fatalf("bulk restart requests = %q, want two restarts on Local", got)
	}
	page.MustWait(`()=>!document.querySelector('.dm-selbar-progress')`)

	// The map: a stack node leads into the stack level, the back button returns to the host level.
	click(`[data-action="pick-section"][data-section="map"]`)
	page.MustWait(`()=>!!document.querySelector('.dm-mp-node[data-kind="stack"]')`)
	page.MustEval(`()=>document.querySelector('.dm-mp-node[data-kind="stack"]').click()`)
	page.MustWait(`()=>!!document.querySelector('[data-mp-act="back"]') && !document.querySelector('.dm-mp-node[data-kind="stack"]')`)
	click(`[data-mp-act="back"]`)
	page.MustWait(`()=>!!document.querySelector('.dm-mp-node[data-kind="stack"]') && !document.querySelector('[data-mp-act="back"]')`)

	// Only Local in scope (no banner for Edge): a stack operation shows the operations bar, full height and not clipped.
	click(`.dm-host-btn[data-host-id="local"]`)
	click(`[data-action="pick-section"][data-section="stacks"]`)
	page.MustWait(`()=>!!document.querySelector('.dm-srow-main[data-stack-key="local/shop"]') && document.querySelectorAll('.dm-banner').length===0`)
	click(`.dm-srow-main[data-stack-key="local/shop"]`)
	page.MustWait(`()=>!!document.querySelector('[data-stack-pane] [data-action="stack-op"][data-op="restart"]')`)
	click(`[data-stack-pane] [data-action="stack-op"][data-op="restart"]`)
	page.MustWait(`()=>!!document.querySelector('li.dm-op')`)
	if got := page.MustEval(`()=>{const bar=document.querySelector('[data-ops] .dm-ops-bar');const r=bar.getBoundingClientRect(),m=document.querySelector('.dm-main').getBoundingClientRect();return JSON.stringify([r.height>=30,r.bottom<=m.bottom+1,document.querySelectorAll('.dm-banner').length])}`).String(); got != "[true,true,0]" {
		t.Fatalf("operations bar [visible, inside the window, banners] = %s, want [true,true,0]", got)
	}

	// 420 px: no horizontal page scroll on the overview and on the container list.
	click(`[data-action="close-stack"]`)
	page.MustSetViewport(420, 900, 1, false)
	for _, section := range []string{"overview", "containers", "stacks"} {
		page.MustEval(`s=>document.querySelector('[data-action="pick-section"][data-section="'+s+'"]').click()`, section)
		page.MustWait(`s=>{const b=document.querySelector('[data-section-body="'+s+'"]');return !b || !b.hidden}`, section)
		time.Sleep(300 * time.Millisecond)
		if got := page.MustEval(`()=>{const app=document.querySelector('[data-dm-app]');return JSON.stringify([document.documentElement.scrollWidth<=innerWidth+1, app.scrollWidth<=app.clientWidth+1])}`).String(); got != "[true,true]" {
			t.Fatalf("%s at 420 px [page fits, app fits] = %s, want no horizontal overflow", section, got)
		}
	}

	if errs := page.MustEval(`()=>window.fixtureErrors.join('|')`).String(); errs != "" {
		t.Fatalf("page errors: %s", errs)
	}
}
