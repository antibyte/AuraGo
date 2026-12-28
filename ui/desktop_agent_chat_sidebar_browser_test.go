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

func TestDesktopAgentChatSidebarFocusBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/shared-utilities.css"><link rel="stylesheet" href="/css/desktop-app-chat.css"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#host{width:390px;height:700px}</style></head><body class="desktop-body" data-theme="standard"><div id="host"></div><script src="/js/desktop/apps/agent-chat.js"></script><script>
const host=document.querySelector('#host');window._activePersonaIconKey='custom';window.shellSawEscape=false;window.addEventListener('keydown',event=>{if(event.key==='Escape')window.shellSawEscape=true;});
const runtime={contentEl:()=>host,desktopText:key=>key,esc:value=>String(value??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),iconMarkup:()=>'',api:url=>Promise.resolve(String(url).startsWith('/history')?[]:{}),showDesktopNotification:()=>{}};
window.AgentChatApp.render('desktop-chat',{__desktopRuntime:runtime});
</script></body></html>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(15 * time.Second)
	defer page.Close()
	page.MustSetViewport(390, 844, 1, false)
	page.MustWaitLoad()
	page.Timeout(10 * time.Second).MustWait(`()=>document.querySelector('[data-chat-sidebar-toggle]')`)
	page.MustEval(`()=>{
    const sidebar=document.querySelector('.vd-chat-sidebar'),toggle=document.querySelector('[data-chat-sidebar-toggle]'),search=document.querySelector('[data-chat-sidebar-search]'),newChat=document.querySelector('[data-chat-new]'),backdrop=document.querySelector('[data-chat-sidebar-backdrop]'),chatMain=document.querySelector('.vd-chat-main');
    if(!sidebar.inert||sidebar.getAttribute('aria-hidden')!=='true'||toggle.getAttribute('aria-expanded')!=='false'||toggle.getAttribute('aria-controls')!==sidebar.id)throw Error('Closed chat sidebar must be inert and represented by its toggle');
    search.focus();if(document.activeElement===search)throw Error('Collapsed chat search remained in the focus order');
    newChat.focus();if(document.activeElement===newChat)throw Error('Collapsed New Chat remained in the focus order');
    toggle.focus();toggle.click();
    if(sidebar.inert||sidebar.getAttribute('aria-hidden')!=='false'||toggle.getAttribute('aria-expanded')!=='true'||document.activeElement!==search)throw Error('Opening the chat sidebar did not expose its state, controls and search focus');
    const activeConversation=sidebar.querySelector('.vd-chat-sidebar-item.active');
    if(activeConversation?.dataset.sessionId!=='virtual-desktop'||!chatMain.isConnected)throw Error('Opening the sidebar lost the current conversation');
    newChat.focus();if(document.activeElement!==newChat)throw Error('Open New Chat did not become reachable');
    search.focus();
    const escape=new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true});search.dispatchEvent(escape);
    if(!escape.defaultPrevented||window.shellSawEscape||!sidebar.inert||sidebar.getAttribute('aria-hidden')!=='true'||toggle.getAttribute('aria-expanded')!=='false'||document.activeElement!==toggle)throw Error('Escape did not close the chat sidebar and restore focus locally');
    toggle.click();
    if(document.activeElement!==search||sidebar.querySelector('.vd-chat-sidebar-item.active')?.dataset.sessionId!=='virtual-desktop'||!chatMain.isConnected)throw Error('Returning from the sidebar did not restore search access and the current conversation');
    toggle.click();backdrop.click();
    if(!sidebar.inert||document.activeElement!==toggle)throw Error('Backdrop close did not restore focus to the sidebar toggle');
}`)
	page.MustEval(`()=>window.AgentChatApp.dispose('desktop-chat')`)
}

func TestDesktopAgentChatSidebarSearchBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/shared-variables.css"><link rel="stylesheet" href="/shared-utilities.css"><link rel="stylesheet" href="/css/desktop-app-chat.css"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}#host{width:390px;height:700px}</style></head><body class="desktop-body" data-theme="standard"><div id="host"></div><script src="/js/desktop/apps/agent-chat.js"></script><script>
const host=document.querySelector('#host');window._activePersonaIconKey='custom';
const words={'desktop.chat_sidebar_no_results':'Keine passenden Unterhaltungen','desktop.chat_sidebar_search_reset':'Suche zurücksetzen','desktop.chat_sidebar_search_count':'Treffer: {{count}}'};
const runtime={contentEl:()=>host,desktopText:key=>words[key]||key,esc:value=>String(value??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),iconMarkup:()=>'',api:url=>Promise.resolve(String(url).startsWith('/history')?[]:{}),showDesktopNotification:()=>{}};
window.AgentChatApp.render('desktop-chat',{__desktopRuntime:runtime});
</script></body></html>`)
	})
	server := httptest.NewServer(mux)
	defer server.Close()
	page := newSmokeBrowser(t).MustPage(server.URL + "/fixture").Timeout(15 * time.Second)
	defer page.Close()
	page.MustSetViewport(390, 844, 1, false)
	page.MustWaitLoad()
	page.Timeout(10 * time.Second).MustWait(`()=>document.querySelector('[data-chat-sidebar-toggle]')`)
	page.MustEval(`()=>{
    const sidebar=document.querySelector('.vd-chat-sidebar'),toggle=document.querySelector('[data-chat-sidebar-toggle]'),search=document.querySelector('[data-chat-sidebar-search]');
    const empty=document.querySelector('[data-chat-sidebar-search-empty]'),reset=document.querySelector('[data-chat-sidebar-search-reset]'),status=document.querySelector('[data-chat-sidebar-search-status]');
    const chatMain=document.querySelector('.vd-chat-main'),active=sidebar.querySelector('.vd-chat-sidebar-item.active');
    toggle.click();
    if(document.activeElement!==search||!active||active.dataset.sessionId!=='virtual-desktop'||!chatMain.isConnected)throw Error('Sidebar search lost focus or the current conversation');
    for(let attempt=0;attempt<2;attempt++){
        search.value='zzQA2712-ohne-Treffer';search.dispatchEvent(new Event('input',{bubbles:true}));
        if(empty.hidden||!empty.textContent.includes('Keine passenden Unterhaltungen')||reset.getAttribute('aria-label')!=='Suche zurücksetzen')throw Error('An empty search did not explain how to recover');
        if(status.getAttribute('role')!=='status'||status.getAttribute('aria-live')!=='polite'||!status.textContent.toLowerCase().includes('zzqa2712-ohne-treffer'))throw Error('Search result changes were not announced');
        if(active.style.display!=='none'||!chatMain.isConnected||getComputedStyle(chatMain).display==='none')throw Error('Filtering the list hid the current conversation');
        reset.click();
        if(search.value!==''||!empty.hidden||active.style.display==='none'||document.activeElement!==search||!status.textContent.includes('Treffer: 1'))throw Error('Reset did not restore the current conversation and search focus');
    }
}`)
	page.MustEval(`()=>window.AgentChatApp.dispose('desktop-chat')`)
}

func TestDesktopAgentChatSidebarSearchTranslationCoverage(t *testing.T) {
	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{"desktop.chat_sidebar_no_results", "desktop.chat_sidebar_search_reset", "desktop.chat_sidebar_search_count"}
	for _, locale := range locales {
		data := readDesktopAssetText(t, fmt.Sprintf("lang/desktop/%s.json", locale))
		translations := map[string]string{}
		if err := json.Unmarshal([]byte(data), &translations); err != nil {
			t.Fatalf("%s: parse desktop locale: %v", locale, err)
		}
		for _, key := range keys {
			value := strings.TrimSpace(translations[key])
			if value == "" || value == key {
				t.Errorf("%s: missing translation for %s", locale, key)
			}
			if key == "desktop.chat_sidebar_search_count" && !strings.Contains(value, "{{count}}") {
				t.Errorf("%s: search count translation must preserve {{count}}", locale)
			}
		}
	}
}
