package ui

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopHomeDashSwitcherBrowser(t *testing.T) {
	fixture := newHomeDashFixture(t)
	for i := 0; i < 2; i++ {
		reply := httptest.NewRecorder()
		fixture.create(reply, []byte(`{"template":"system","name":"Board"}`))
		if reply.Code != http.StatusCreated {
			t.Fatalf("seed board %d: %d", i, reply.Code)
		}
	}
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{"/api/desktop/homedash/": fixture}).CancelTimeout().Timeout(90 * time.Second)
	t.Cleanup(fixture.shutdown)
	page.MustSetViewport(1280, 720, 1, false)
	page.MustEval(`words => {
		Object.assign(window.fixtureWords, JSON.parse(words));
		document.documentElement.lang = 'de';
		auditTest.openApp('homedash');
	}`, readDesktopAssetText(t, "lang/homedash/de.json"))
	page.MustWait(`()=>document.querySelectorAll('.hdx-card-open').length===2`)
	page.MustElement(".hdx-card-open").MustClick()
	page.MustWait(`()=>!!document.querySelector('.hdx-app[data-hdx-view=dashboard] .hdx-switch:not([hidden])')`)
	// The switcher's pseudo-element extends its hit area over the title.
	// Use a real pointer on the button. A synthetic click runs promises after dispatch.
	point := page.MustEval(`() => {
		const b = document.querySelector('.hdx-switch'), r = b.getBoundingClientRect();
		const x = r.x + r.width / 2, y = r.y + r.height / 2;
		if (document.elementFromPoint(x, y)?.closest('.hdx-switch') !== b) throw Error('switcher covered');
		return {x, y};
	}`)
	page.Mouse.MustMoveTo(point.Get("x").Num(), point.Get("y").Num()).MustClick(proto.InputMouseButtonLeft)
	const ready = `() => {
		const items = [...document.querySelectorAll('.vd-context-menu [data-context-action^="dashboard-"]')];
		return !!document.querySelector('.hdx-switch[aria-expanded="true"]') && items.length===2 && items.every(e=>e.getBoundingClientRect().width>0) &&
			items[0].innerText.includes('1/2') && items[1].innerText.includes('2/2');
	}`
	page.Timeout(6 * time.Second).MustWait(ready)
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>!document.querySelector('.vd-context-menu')`)
	if !page.MustEval(`()=>document.activeElement.matches('.hdx-switch[aria-expanded="false"]')`).Bool() {
		t.Fatal("Escape did not return focus to the dashboard switcher")
	}
	page.Keyboard.MustType(input.Enter)
	page.Timeout(6 * time.Second).MustWait(ready)
	if !page.MustEval(`()=>document.activeElement.matches('.vd-context-menu [data-context-action^="dashboard-"]')`).Bool() {
		t.Fatal("keyboard did not enter the switcher")
	}
	page.Keyboard.MustType(input.ArrowDown, input.Enter)
	page.MustWait(`()=>document.querySelector('.hdx-title')?.textContent.includes('2/2')`)
	if n := fixture.mutations(); n != 0 {
		t.Errorf("switching sent %d writes", n)
	}
}
