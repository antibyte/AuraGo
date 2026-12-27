package ui

import (
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/proto"
)

// Little room, little storage and colours of the system: what is asked for is seen, and a page keeps what is its own.

func (lab *codeStudioTextLab) size(width, height int, scale float64) {
	lab.t.Helper()
	lab.page.MustSetViewport(width, height, scale, false)
	lab.do(`await csFrame();await new Promise(resolve=>setTimeout(resolve,250));await csFrame()`)
}

func (lab *codeStudioTextLab) another() *rod.Page {
	page := lab.page.Browser().MustPage().Timeout(120 * time.Second)
	page.MustSetViewport(1440, 920, 1, false)
	return page
}

func TestCodeStudioPagesKeepTheirTabsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	first := lab.page
	lab.open(0, codeStudioReadme)
	second := lab.another()
	lab.load(second, first.MustInfo().URL)
	lab.ready(1)
	lab.is("a new page starts with what was open last", `ks.front(0).path==='/workspace/README.md'`)
	lab.open(0, "/workspace/go.mod")
	lab.do(`await ks.command(0,'close-tab')`)
	lab.do(`await ks.command(0,'close-tab')`)
	lab.open(0, "/workspace/Makefile")
	time.Sleep(400 * time.Millisecond)

	lab.page = first
	lab.reload()
	lab.is("the first page has its own tab", `ks.windows()[0].openTabs.map(tab=>tab.path).join()==='/workspace/README.md'`)
	lab.page = second
	lab.reload()
	lab.is("and the second page as well", `ks.windows()[0].openTabs.map(tab=>tab.path).join()==='/workspace/Makefile'`)
}

func TestCodeStudioSmallWindowBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)

	// The browser at 200 percent on a small screen.
	lab.do(`codeStudioTest.maximizeWindow?.(ks.windows()[0].windowId)`)
	lab.do(`Object.assign(ks.frame(0).style,{left:'0',top:'0',width:'100%',height:'calc(100vh - 54px)'});ks.command(0,'showView','problems')`)
	lab.size(800, 500, 1)
	lab.shot("zoom")
	lab.is("ten lines of code are seen", `(()=>{const e=ks.editor(0).closest('.cm-scroller').getBoundingClientRect();return e.height/parseFloat(getComputedStyle(ks.editor(0).querySelector('.cm-line')).lineHeight)>=10;})()`)
	lab.is("the dock is still there", `csShown(ks.root(0).querySelector('.cs-view[data-view="problems"]'))`)
	lab.do(`ks.command(0,'open-settings');await csWait(()=>ks.root(0).querySelector('.cs-settings-frame'),8000)`)
	lab.shot("zoom-settings")
	lab.is("the narrow section picker reaches the last section", `(()=>{const root=ks.root(0),pick=root.querySelector('.cs-settings-picker');if(!csShown(pick))return false;pick.selectedIndex=pick.options.length-1;pick.dispatchEvent(new Event('change'));return root.querySelector('.cs-settings-nav .cs-row:last-child').getAttribute('aria-current')==='true';})()`)
	lab.is("the settings are one page", `(()=>{const frame=ks.root(0).querySelector('.cs-settings-frame'),end=[...frame.querySelectorAll('[data-setting]')].pop();const box=[...frame.querySelectorAll('*'),frame].filter(e=>e.scrollHeight>e.clientHeight+4&&/auto|scroll/.test(getComputedStyle(e).overflowY));return box.length===1&&box[0].contains(end);})()`)

	// On a phone the view that was asked for is the one that is seen.
	lab.do(`await ks.open(0,'/workspace/README.md')`)
	lab.size(390, 780, 2)
	seen := `(view=>{const e=ks.root(0).querySelector('.cs-view[data-view="'+view+'"]');if(!csShown(e))return false;const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!hit&&e.contains(hit);})`
	lab.do(`ks.command(0,'showView','preview')`)
	lab.until("the preview over the code", seen+`('preview')`)
	lab.do(`ks.command(0,'showView','problems')`)
	lab.until("the problems in front of it", seen+`('problems')&&!`+seen+`('preview')`)
	lab.shot("phone")
	lab.is("the search label fits and retains its full description", `(()=>{const hint=ks.frame(0).querySelector('.cs-deck-short');return csShown(hint)&&hint.scrollWidth<=hint.clientWidth+1&&hint.parentElement.getAttribute('aria-label').length>hint.textContent.length;})()`)
}

func TestCodeStudioForcedColorsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.do(`await ks.open(0,'/workspace/go.mod');ks.command(0,'showView','problems')`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "forced-colors", Value: "active"}, {Name: "prefers-color-scheme", Value: "dark"}}}).Call(lab.page); err != nil {
		t.Fatal(err)
	}
	lab.frame()
	lab.do(`await new Promise(resolve=>setTimeout(resolve,400))`)
	lab.shot("code")
	// What is on differs from what is off in a way that forced colours keep.
	differs := `((on,off)=>{const look=e=>{const s=getComputedStyle(e),b=getComputedStyle(e,'::before');return [s.backgroundColor,s.color,s.borderColor,s.outline,b.backgroundColor].join('|');};on=ks.root(0).querySelector(on)||ks.windows()[0].deck.element.querySelector(on);off=ks.root(0).querySelector(off)||ks.windows()[0].deck.element.querySelector(off);if(!on||!off)throw new Error('missing');return look(on)!==look(off);})`
	for name, pair := range map[string]string{
		"tab of a dock": `('.cs-dock-tab[aria-selected="true"]','.cs-dock-tab[aria-selected="false"]')`,
		"Code/Review":   `('[data-deck-layout][aria-pressed="true"]','[data-deck-layout][aria-pressed="false"]:not([hidden])')`,
		"rail":          `('[data-activity][aria-pressed="true"]','[data-activity][aria-pressed="false"]')`,
		"file tab":      `('.cs-tab.active','.cs-tab:not(.active)')`,
	} {
		lab.is(name, differs+pair)
	}
	lab.do(`ks.command(0,'open-settings');await csWait(()=>ks.root(0).querySelector('[data-setting="drafts"]'),8000);ks.root(0).querySelector('[data-setting="drafts"]').scrollIntoView({block:'center'})`)
	lab.frame()
	lab.shot("settings")
	lab.is("section of the settings", differs+`('.cs-settings-nav .cs-row[aria-current="true"]','.cs-settings-nav .cs-row:not([aria-current="true"])')`)
	lab.is("a switch that is on", `(()=>{const e=ks.root(0).querySelector('[data-setting="drafts"]'),look=()=>JSON.stringify(['','::before','::after'].map(part=>{const s=getComputedStyle(e,part||null);return [s.backgroundColor,s.borderColor,s.transform,s.translate,s.left];})),on=look();e.click();const off=look();e.click();return on!==off;})()`)
}

func TestCodeStudioFullStorageIsSaidOnceBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.do(`window.refused=0;Storage.prototype.setItem=function(){window.refused+=1;throw new DOMException('full','QuotaExceededError');}`)
	lab.open(0, codeStudioReadme)
	lab.until("the notice", `ks.notice(0)&&window.refused>0`)
	lab.shot("notice")
	lab.do(`ks.notice(0).querySelector('button[aria-label]').click();await csFrame()`)
	lab.open(0, "/workspace/go.mod")
	lab.do(`ks.command(0,'showView','problems')`)
	time.Sleep(900 * time.Millisecond)
	lab.is("it is not said again", `!ks.notice(0)&&!window.fixtureErrors.length`)
}

func TestCodeStudioDockHeadsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.do(`const real=window.fetch;window.fetch=async(url,options)=>{const answer=await real(url,options);if(!String(url).includes('/git/status'))return answer;const body=await answer.json();body.tracking={remotes:['origin'],upstream:'origin/main',ahead:12,behind:3};body.log=[{hash:'1'.repeat(40),message:'first'}];return new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}});};ks.command(0,'showView','git');ks.command(0,'git-refresh')`)
	lab.until("the numbers of the sync", `ks.root(0).querySelector('[data-view-action="git-sync"]')?.textContent.includes('12')`)
	lab.is("every tab list has a name of its own", `(()=>{const names=[...ks.root(0).querySelectorAll('[role="tablist"]')].filter(csShown).map(e=>e.getAttribute('aria-label')||e.getAttribute('aria-labelledby'));return names.length>1&&names.every(Boolean)&&new Set(names).size===names.length;})()`)
	lab.shot("git-264")
	lab.is("the name of the view is written out beside the button", `(()=>{const title=ks.root(0).querySelector('.cs-dock[data-dock="left"] .cs-dock-title');return title.textContent===t('codeStudio.gitPanel')&&title.scrollWidth<=title.clientWidth;})()`)

	// The user makes the dock as narrow as it goes: the button gives up its word first, never the numbers.
	at := lab.page.MustEval(`()=>{const r=ks.root(0).querySelector('[data-dock-resize="left"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}`).Arr()
	lab.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num()).MustDown(proto.InputMouseButtonLeft).MustMoveTo(at[0].Num()-20, at[1].Num()).MustMoveTo(at[0].Num()-140, at[1].Num()).MustUp(proto.InputMouseButtonLeft)
	lab.frame()
	lab.shot("git-least")
	lab.is("the button is shorter", `(()=>{const head=ks.root(0).querySelector('.cs-dock[data-dock="left"] .cs-dock-head'),part=name=>head.querySelector('[data-view-action="git-sync"] > .cs-action-'+name);return head.getBoundingClientRect().width<250&&!csShown(part('text'))&&csShown(part('icon'))&&csShown(part('more'))&&part('more').textContent.includes('12')&&head.querySelector('.cs-dock-title').title===t('codeStudio.gitPanel');})()`)
}

// The switch for animations of the desktop does what the one of the operating system does.
func TestCodeStudioStandsStillBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(lab.page); err != nil {
		t.Fatal(err)
	}
	lab.do(`window.moving=new Set();const look=()=>{document.getAnimations().forEach(a=>{const target=a.effect&&a.effect.target;if(target&&target.closest('.code-studio,.cs-deck,[class^="cs-"]'))moving.add((a.animationName||a.transitionProperty)+' '+String(target.className.baseVal??target.className).split(' ')[0]);});requestAnimationFrame(look);};look()`)
	round := func(on string) string {
		lab.do(`document.body.dataset.animations='` + on + `';await csFrame();moving.clear()`)
		gate := lab.hold("GET", "file")
		lab.do(`ks.open(0,'/workspace/docs/api.md');await new Promise(resolve=>setTimeout(resolve,700))`)
		gate.letGo()
		lab.until("the file", `ks.front(0).path==='/workspace/docs/api.md'&&ks.front(0).view`)
		lab.do(`for(const [name,...args] of [['find'],['command-palette'],['showView','problems'],['showView','search'],['hideDock','left'],['showView','files'],['open-settings'],['go-to-line']]){ks.command(0,name,...args);await new Promise(resolve=>setTimeout(resolve,220));}
			csKey(document.activeElement,{key:'Escape'});ks.root(0).querySelector('[data-setting="drafts"]')?.click();await new Promise(resolve=>setTimeout(resolve,300));ks.root(0).querySelector('[data-setting="drafts"]')?.click();await new Promise(resolve=>setTimeout(resolve,300));
			await CodeStudioApp.command('close-all',[],ks.windows()[0].windowId);await csFrame()`)
		return lab.page.MustEval(`()=>[...moving].sort().join(', ')`).Str()
	}
	if moving := round("true"); !strings.Contains(moving, "cs-opening") {
		t.Fatalf("this test sees no animations: %q", moving)
	}
	if moving := round("false"); moving != "" {
		t.Fatalf("with the switch off this still moves: %s", moving)
	}
}
