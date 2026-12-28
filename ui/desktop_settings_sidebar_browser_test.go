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
	wordsJSON, err := json.Marshal(words)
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
	page.Timeout(10 * time.Second).MustWait(`()=>document.querySelector('.vd-settings-nav')`)
	page.MustEval(`()=>{
    const windowEl=document.querySelector('#settings-window'),titlebar=windowEl.querySelector('.vd-window-titlebar');
    let toggle=document.querySelector('.vd-settings-hamburger');
    const openAndCheck=()=>{
        toggle=document.querySelector('.vd-settings-hamburger');
        toggle.click();
        const sidebar=document.querySelector('.vd-settings-sidebar'),nav=sidebar.querySelector('[data-section]'),label=nav.querySelector('.vd-settings-nav-title');
        const titleRect=titlebar.getBoundingClientRect(),labelRect=label.getBoundingClientRect();
        if(!sidebar.classList.contains('open')||toggle.getAttribute('aria-expanded')!=='true')throw Error('Mobile settings menu did not expose its expanded state');
        if(getComputedStyle(sidebar).position!=='absolute'||labelRect.top<titleRect.bottom||labelRect.bottom>windowEl.getBoundingClientRect().bottom)throw Error('The first settings category is clipped by the titlebar or window');
        const hit=document.elementFromPoint(labelRect.left+labelRect.width/2,labelRect.top+labelRect.height/2);
        if(!nav.contains(hit))throw Error('The first settings category is not directly hit-testable');
        return nav;
    };
    toggle.focus();
    let nav=openAndCheck();
    nav.click();
    toggle=document.querySelector('.vd-settings-hamburger');
    if(document.querySelector('.vd-settings-sidebar').classList.contains('open')||toggle.getAttribute('aria-expanded')!=='false'||document.activeElement!==toggle)throw Error('Category selection did not close the menu and restore its toggle focus');
    windowEl.classList.add('maximized');
    nav=openAndCheck();
    nav.focus();
    let escapedAtWindow=false;
    window.addEventListener('keydown',event=>{if(event.key==='Escape')escapedAtWindow=true;},{once:true});
    const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});
    nav.dispatchEvent(escape);
    if(!escape.defaultPrevented||escapedAtWindow||document.querySelector('.vd-settings-sidebar').classList.contains('open')||toggle.getAttribute('aria-expanded')!=='false'||document.activeElement!==toggle)throw Error('Escape did not close the menu and restore focus without reaching the shell');
}`)
}
