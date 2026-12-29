package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestDesktopSettingsMobileSidebarBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	words := readDesktopAssetText(t, "lang/desktop/de.json")
	wordsJSON, err := json.Marshal(json.RawMessage(words))
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		html := `<!doctype html><html lang="de"><link rel="stylesheet" href="/fonts/fonts.css"><link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/shared-utilities.css"><link rel="stylesheet" href="/shared-components.css"><link rel="stylesheet" href="/css/desktop-shell.bundle.css"><link rel="stylesheet" href="/css/desktop-app-common.css"><link rel="stylesheet" href="/css/desktop-app-settings.css"><style>#settings-window{left:16px;top:105px;width:calc(100vw - 32px);height:calc(100vh - 125px)}#settings{min-width:0;min-height:0}</style><body class="desktop-body" data-theme="standard"><div id="settings-window" class="vd-window active"><div class="vd-window-titlebar"><span>Einstellungen</span></div><div id="settings" class="vd-window-content"></div></div><script src="/js/desktop/core/settings-catalog-runtime.js"></script><script src="/js/desktop/apps/settings.js"></script><script>
const words=__WORDS__,settings={'agent.provider':'local','agent.show_chat_button':'true'};
const theme={id:'standard',scheme:'dark',schemeSetting:'',cursorTheme:'',accent:'user',soundTheme:'crystal'};
const ctx={t:key=>words[key]||key,esc:value=>String(value).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),iconMarkup:()=>'',settingValue:key=>settings[key]||'',settingBool:key=>settings[key]==='true',desktopReadonly:()=>false,currentDesktopTheme:()=>theme,desktopThemes:()=>[theme],state:{bootstrap:{workspace:{root:'/workspace'},readonly:false,allow_agent_control:true,installed_apps:Array(4),widgets:[],providers:[{id:'local',name:'Lokaler KI-Assistent',model:'Qwen'}]}}};
SettingsApp.render(document.querySelector('#settings'),{...ctx,category:'system'});
</script></body></html>`
		fmt.Fprint(w, strings.Replace(html, "__WORDS__", string(wordsJSON), 1))
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(15 * time.Second)
	defer page.Close()
	page.MustSetViewport(390, 844, 1, false)
	page.MustWaitLoad()
	page.Timeout(10 * time.Second).MustWait(`()=>!!document.querySelector('.vd-settings-nav')`)
	page.MustEval(`async()=>{
    const windowEl=document.querySelector('#settings-window'),titlebar=windowEl.querySelector('.vd-window-titlebar');
    let toggle=document.querySelector('.vd-settings-hamburger');
    const openAndCheck=async()=>{
        toggle=document.querySelector('.vd-settings-hamburger');
        toggle.click();
        const sidebar=document.querySelector('.vd-settings-sidebar'),nav=sidebar.querySelector('[data-section]'),label=nav.querySelector('.vd-settings-nav-title');
        await Promise.all(sidebar.getAnimations().map(animation=>animation.finished));
        const titleRect=titlebar.getBoundingClientRect(),labelRect=label.getBoundingClientRect();
        if(!sidebar.classList.contains('open')||toggle.getAttribute('aria-expanded')!=='true')throw Error('Mobile settings menu did not expose its expanded state');
        if(document.activeElement!==nav)throw Error('Opening the mobile settings menu must put focus on its first visible category');
        if(getComputedStyle(sidebar).position!=='absolute'||labelRect.top<titleRect.bottom||labelRect.bottom>windowEl.getBoundingClientRect().bottom)throw Error('The first settings category is clipped by the titlebar or window');
        const hit=document.elementFromPoint(labelRect.left+labelRect.width/2,labelRect.top+labelRect.height/2);
        if(!nav.contains(hit))throw Error('The first settings category is not directly hit-testable');
        return nav;
    };
    toggle.focus();
    let nav=await openAndCheck();
    nav.click();
    toggle=document.querySelector('.vd-settings-hamburger');
    if(document.querySelector('.vd-settings-sidebar').classList.contains('open')||toggle.getAttribute('aria-expanded')!=='false'||document.activeElement!==toggle)throw Error('Category selection did not close the menu and restore its toggle focus');
    windowEl.classList.add('maximized');
    nav=await openAndCheck();
}`)
	// The browser may clear focus before dispatching the next media-query change.
	for round := range 4 {
		if round > 0 {
			page.MustEval(`async()=>{
    document.querySelector('.vd-settings-hamburger').click();
    await Promise.all(document.querySelector('.vd-settings-sidebar').getAnimations().map(animation=>animation.finished));
}`)
		}
		page.MustSetViewport(1280, 844, 1, false)
		page.Timeout(5 * time.Second).MustWait(`()=>{
    const sidebar=document.querySelector('.vd-settings-sidebar'),toggle=document.querySelector('.vd-settings-hamburger');
    return !sidebar.classList.contains('open')&&getComputedStyle(sidebar).visibility==='visible'&&toggle.getAttribute('aria-expanded')==='false'&&document.activeElement?.matches('.vd-settings-nav[data-section]');
}`)
		page.MustSetViewport(390, 844, 1, false)
		page.Timeout(5 * time.Second).MustWait(`()=>{
    const sidebar=document.querySelector('.vd-settings-sidebar'),toggle=document.querySelector('.vd-settings-hamburger');
    return !sidebar.classList.contains('open')&&getComputedStyle(sidebar).visibility==='hidden'&&document.activeElement===toggle;
}`)
	}
	page.MustEval(`()=>{
    const sidebar=document.querySelector('.vd-settings-sidebar'),toggle=document.querySelector('.vd-settings-hamburger'),search=document.querySelector('.vd-settings-search-input');
    toggle.click();
    const nav=sidebar.querySelector('[data-section]');
    if(document.activeElement!==nav||toggle.getAttribute('aria-expanded')!=='true')throw Error('The mobile menu did not enter at its visible first category');
    nav.focus();
    let escapedAtWindow=false;
    window.addEventListener('keydown',event=>{if(event.key==='Escape')escapedAtWindow=true;},{once:true});
    const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
    search.focus();search.dispatchEvent(escape);
    if(!escape.defaultPrevented||escapedAtWindow||sidebar.classList.contains('open')||toggle.getAttribute('aria-expanded')!=='false'||document.activeElement!==toggle)throw Error('Escape did not close the menu and restore focus without reaching the shell');
}`)
}
