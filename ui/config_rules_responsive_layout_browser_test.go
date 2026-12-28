package ui

import (
	"encoding/json"
	"testing"
	"time"
)

func TestConfigRulesMetadataAdaptsToPanelWidthBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOriginWith(t, "en", true, nil) + "/config#overview").Timeout(60 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`async()=>{
 const originalFetch=window.fetch;
 const json=body=>new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});
 window.fetch=(url,options={})=>{
  const path=String(url);
  if(path==='/api/config/rules'&&String(options.method||'GET').toUpperCase()==='GET')return Promise.resolve(json({enabled:true,rules:[{id:'sample',title:'Sample',enabled:true}],candidates:{}}));
  if(path==='/api/config/rules/sample')return Promise.resolve(json({rule:{id:'sample',title:'Sample',enabled:true,priority:10,body:'Synthetic rule body'},design:''}));
  return originalFetch(url,options);
 };
 try{await selectSection('rules',{scrollBehavior:'auto'});return 'ok';}
 finally{window.fetch=originalFetch;}
}`).String()
	for _, width := range []int{900, 901, 1024, 1280, 1920} {
		page.MustSetViewport(width, 768, 1, false)
		page.MustEval(`()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
		var metrics struct {
			ViewportWidth int     `json:"viewportWidth"`
			PageWidth     int     `json:"pageWidth"`
			MetaWidth     float64 `json:"metaWidth"`
			MetaScroll    float64 `json:"metaScroll"`
			MetaMinTrack  float64 `json:"metaMinTrack"`
			MetaTracks    int     `json:"metaTracks"`
			FieldWidth    float64 `json:"fieldWidth"`
			HelpWidth     float64 `json:"helpWidth"`
			HelpHeight    float64 `json:"helpHeight"`
			LabelWidth    float64 `json:"labelWidth"`
			LabelScroll   float64 `json:"labelScroll"`
			HelpTop       float64 `json:"helpTop"`
			ToggleBottom  float64 `json:"toggleBottom"`
		}
		if err := json.Unmarshal([]byte(page.MustEval(`()=>{
            const meta=document.querySelector('.rules-grid-meta');
            const field=document.querySelector('.rules-toggle-field');
            const help=field?.querySelector('.field-help');
            const label=field?.querySelector('.field-label');
            const toggle=field?.querySelector('.toggle-wrap');
            const rect=element=>element?.getBoundingClientRect();
            const tracks=getComputedStyle(meta).gridTemplateColumns.split(' ').filter(Boolean).map(value=>parseFloat(value));
            return JSON.stringify({viewportWidth:innerWidth,pageWidth:document.documentElement.scrollWidth,metaWidth:meta?.clientWidth||0,metaScroll:meta?.scrollWidth||0,metaMinTrack:tracks.length?Math.min(...tracks):0,metaTracks:tracks.length,fieldWidth:rect(field)?.width||0,helpWidth:rect(help)?.width||0,helpHeight:rect(help)?.height||0,labelWidth:rect(label)?.width||0,labelScroll:label?.scrollWidth||0,helpTop:rect(help)?.top||0,toggleBottom:rect(toggle)?.bottom||0});
        }`).String()), &metrics); err != nil {
			t.Fatalf("read rules layout at %dpx: %v", width, err)
		}
		if metrics.PageWidth > width+1 || metrics.MetaWidth < 160 || metrics.MetaScroll > metrics.MetaWidth+1 || metrics.MetaTracks < 1 || metrics.MetaTracks > 4 || metrics.MetaMinTrack < 160 || metrics.FieldWidth < 120 || metrics.HelpWidth < 160 || metrics.HelpWidth < metrics.FieldWidth-2 || metrics.HelpHeight > 180 || metrics.LabelWidth < 60 || metrics.LabelScroll > metrics.LabelWidth+1 || metrics.HelpTop < metrics.ToggleBottom-1 {
			t.Fatalf("rules toggle/help layout at %dpx is cramped or clipped: %+v", width, metrics)
		}
		if metrics.ViewportWidth != width {
			t.Fatalf("viewport stayed at %dpx, expected %dpx", metrics.ViewportWidth, width)
		}
	}
}
