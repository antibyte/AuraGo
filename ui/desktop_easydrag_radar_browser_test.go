package ui

import (
	"github.com/go-rod/rod/lib/input"
	"testing"
)

func TestDesktopEasyDragRadarBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	s := startEasyDragSmoke(t, "/testdata/easydrag-radar-fixture.js")
	page := s.page
	page.MustElement(".ed-flow-card h3").MustClick()
	s.wait(`()=>!!document.querySelector('.ed-node[data-node-id="n_zeitplan"]')`)
	page.MustEval(`()=>edFixture.editor().bus.emit('open-detail',{nodeId:'n_zeitplan'})`)
	s.wait(`()=>!!document.querySelector('.ed-detail [data-param="event"] select')`)
	if !page.MustEval(`() => {
   const select=document.querySelector('.ed-detail [data-param="event"] select');
   if(select.value!=='radar_down')return false;
   select.value='radar_recovered';
   select.dispatchEvent(new Event('change',{bubbles:true}));
   return true;
 }`).Bool() {
		t.Fatal("missing initial Radar trigger")
	}
	page.Keyboard.MustType(input.Escape)
	s.wait(`()=>edFixture.flow().rec.draft.nodes[0].params.event==='radar_recovered'`)
	s.markTested()
	page.MustElement(`[data-ed-cmd="publish"]`).MustClick()
	s.wait(`()=>!!document.querySelector('.ed-modal [data-ed-action="publish"]')`)
	page.MustElement(`.ed-modal [data-ed-action="publish"]`).MustClick()
	s.wait(`()=>edFixture.flow().rec.live?.nodes[0].params.event==='radar_recovered'`)
	s.failOnPageErrors("publish Radar recovery")
}
