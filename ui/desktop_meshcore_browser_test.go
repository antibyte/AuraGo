package ui

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func meshCoreBrowserFixture(t *testing.T) string {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(`<!doctype html><html><head><link rel="stylesheet" href="/css/desktop-base.css"><link rel="stylesheet" href="/css/desktop-shell-overrides.css"><link rel="stylesheet" href="/css/desktop-app-meshcore.css"><style>body{margin:0}#host{width:1080px;height:720px;max-width:100vw}</style></head><body class="desktop-body" data-theme="standard" data-fruity-mode="light"><div id="host"></div><script src="/js/vendor/qrcode.min.js"></script><script src="/js/desktop/apps/meshcore-device.js"></script><script src="/js/desktop/apps/meshcore.js"></script></body></html>`))
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv.URL + "/fixture"
}

func TestDesktopMeshCoreBrowser(t *testing.T) {
	url := meshCoreBrowserFixture(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(url).Timeout(40 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	page.MustSetViewport(1100, 760, 1, false)
	page.MustEval(`async () => {
        window.translations=await (await fetch('/lang/desktop/de.json')).json();
        window.conv='a'.repeat(64);window.channel='b'.repeat(64);window.identity='c'.repeat(64);
        window.requests=[];window.messageRows=[{id:'protected',seq:1,conversation_id:conv,direction:'incoming',origin:'radio',text:'',at:1800000000,protected:true,review:'suspicious',parts:[]}, {id:'safe',seq:2,conversation_id:conv,direction:'incoming',origin:'radio',text:'Hallo aus dem Mesh! 👋',at:1800000001,protected:false,parts:[]}, {id:'agent',seq:3,conversation_id:conv,direction:'outgoing',origin:'agent',text:'Die nächste Wetterstation ist erreichbar.',at:1800000002,send_state:'delivered',parts:[{number:1,state:'delivered'},{number:2,state:'delivered'}]}];
        window.fetch=async (url,opt={})=>{
            requests.push({url:String(url),body:opt.body?JSON.parse(opt.body):null,signal:opt.signal});
            let value={ok:true};
            if(String(url).endsWith('/bootstrap')) value={enabled:true,history_days:90,history_messages:10000,channel_text_limit:126,status:{state:window.offline?'disconnected':'connected',identity_key:identity,name:'AuraGo Base'},conversations:[{id:conv,identity_key:identity,kind:'direct',target:'d'.repeat(64),name:'Bergstation',type:1,active:true,can_send:!window.offline,favorite:true,unread:2,protected:true,last_at:1800000002},{id:channel,identity_key:identity,kind:'channel',target:'e'.repeat(64),channel:0,channel_kind:'public',name:'Public',active:true,can_send:!window.offline,unread:0,last_at:1800000000,preview:'Guten Morgen!'}]};
            if(String(url).includes('/messages?')) {if(window.failHistory) throw Error('offline');if(window.holdHistory) await new Promise((resolve,reject)=>{window.releaseHistory=resolve;opt.signal.addEventListener('abort',()=>{window.abortObserved=true;reject(new DOMException('Aborted','AbortError'));});});value={messages:String(url).includes(channel)?[]:messageRows.slice().reverse()};}
            if(String(url).endsWith('/reveal')) value={text:'<img src=x onerror="window.injected=true">'};
            if(String(url).endsWith('/send')) {if(window.rejectSend){window.rejectSend=false;throw Error('lost response');}if(window.holdSend)await new Promise(resolve=>{window.releaseSend=resolve;});value={id:'manual-reserved'};}
            if(String(url).endsWith('/invitation'))value={invitation:'meshcore://channel/add?name=Team&secret='+'ab'.repeat(16)};
            return new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
        };
        window.startMessenger=()=>MeshCoreApp.render(document.getElementById('host'),'mesh-test',{t:key=>translations[key]||key,updateWindowContext:(_,ctx)=>window.savedContext=ctx});startMessenger();
    }`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.mc-conversation').length===2`)
	if !page.MustEval(`() => document.querySelectorAll('.mc-app-nav button').length===3 && document.querySelector('[data-mc-view="messages"]').getAttribute('aria-pressed')==='true' && getComputedStyle(document.querySelector('.mc-composer')).display==='none'`).Bool() {
		t.Fatal("initial navigation or empty conversation layout")
	}
	page.MustElement(`[data-mc-role="search"]`).MustInput("missing contact")
	page.MustElement(`[data-mc="clear-filters"]`).MustClick()
	if !page.MustEval(`() => document.querySelectorAll('.mc-conversation').length===2 && document.querySelector('[data-mc-role="search"]').value==='' && document.activeElement===document.querySelector('[data-mc-role="search"]')`).Bool() {
		t.Fatal("conversation search cannot be reset")
	}
	if !page.MustEval(`() => {const rows=[...document.querySelectorAll('.mc-conversation')];rows[0].focus();rows[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));return document.activeElement===rows[1] && rows[0].tabIndex===-1 && rows[1].tabIndex===0;}`).Bool() {
		t.Fatal("conversation keyboard navigation")
	}
	page.MustElement(`[data-mc="add-channel"]`).MustClick()
	if !page.MustEval(`() => document.querySelector('.mc-dialog select').value==='hashtag'`).Bool() {
		t.Fatal("new channel did not default to hashtag")
	}
	page.MustEval(`() => {const name=document.querySelector('.mc-dialog input[maxlength="31"]');name.value='#bot';name.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.mc-dialog .mc-primary').click();}`)
	waitForJSBool(t, page, `() => requests.some(r=>r.url.endsWith('/manage') && r.body?.name==='#bot')`)
	if !page.MustEval(`() => {const body=requests.find(r=>r.url.endsWith('/manage') && r.body?.name==='#bot')?.body;return body?.kind==='hashtag' && body.secret==='';}`).Bool() {
		t.Fatal("#bot was not submitted as a hashtag channel")
	}
	waitForJSBool(t, page, `() => !document.querySelector('.mc-dialog')`)
	page.MustElement(`[data-mc="add-channel"]`).MustClick()
	page.MustEval(`() => {document.querySelector('.mc-dialog input').value='#bot';document.querySelector('.mc-dialog .mc-primary').click();}`)
	waitForJSBool(t, page, `() => requests.filter(r=>r.url.endsWith('/manage') && r.body?.name==='#bot').length===2`)
	if !page.MustEval(`() => {const body=requests.filter(r=>r.url.endsWith('/manage')).at(-1)?.body;return body?.invitation==='' && body.kind==='hashtag' && body.name==='#bot';}`).Bool() {
		t.Fatal("#bot invitation shorthand was not submitted as a hashtag channel")
	}
	waitForJSBool(t, page, `() => !document.querySelector('.mc-dialog')`)
	page.MustElement(`[data-mc="add-channel"]`).MustClick()
	if !page.MustEval(`() => {const d=document.querySelector('.mc-dialog'),name=d.querySelector('input[maxlength="31"]'),type=d.querySelector('select');name.value='#bot';type.value='public';type.dispatchEvent(new Event('change'));const fixed=name.value==='Public' && name.disabled;type.value='hashtag';type.dispatchEvent(new Event('change'));return fixed && name.value==='#bot' && !name.disabled;}`).Bool() {
		t.Fatal("public channel name was editable or hashtag draft was lost")
	}
	page.MustElement(`.mc-dialog header button`).MustClick()
	page.MustElement(".mc-conversation").MustClick()
	waitForJSBool(t, page, `() => document.querySelectorAll('.mc-message').length===3`)
	page.MustElement(`.mc-chat-head [data-mc="search-history"]`).MustClick()
	page.MustElement(`[data-mc-role="query"]`).MustInput("Hallo")
	waitForJSBool(t, page, `() => requests.some(r=>r.url.includes('q=Hallo'))`)
	page.MustEval(`() => document.querySelector('[data-mc-role="query"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
	waitForJSBool(t, page, `() => document.querySelector('[data-mc-role="history-search"]').hidden && document.querySelector('[data-mc-role="query"]').value==='' && document.querySelectorAll('.mc-message').length===3`)
	if !page.MustEval(`() => savedContext.conversation_id===conv && document.querySelector('[data-message-id="protected"] .mc-message-text').textContent===translations['desktop.meshcore_protected']`).Bool() {
		t.Fatal("protected text/context")
	}
	themes := []struct{ name, mode string }{{"standard", "light"}, {"fruity", "light"}, {"fruity", "dark"}}
	for _, theme := range themes {
		page.MustEval(`(theme,mode)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=mode;}`, theme.name, theme.mode)
		failures := page.MustEval(`() => {
            const rgb=value=>value.match(/[\d.]+/g).map(Number);
            const blend=(fg,bg,opacity=1)=>fg.slice(0,3).map((v,i)=>v*(fg[3]??1)*opacity+bg[i]*(1-(fg[3]??1)*opacity));
            const luminance=color=>color.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
            const appBG=rgb(getComputedStyle(document.querySelector('.vd-meshcore')).backgroundColor);
            const failures=[];
            for(const bubble of document.querySelectorAll('.mc-message')) {
                const style=getComputedStyle(bubble);
                const backgrounds=(style.backgroundImage.match(/rgba?\([^)]+\)/g)||[style.backgroundColor]).map(color=>blend(rgb(color),appBG));
                for(const el of bubble.querySelectorAll('.mc-message-text,.mc-message-author,.mc-message-meta,.mc-part-states')) {
                    const textStyle=getComputedStyle(el);
                    for(const bg of backgrounds) {
                        const fg=blend(rgb(textStyle.color),bg,Number(textStyle.opacity));
                        const a=luminance(fg)+.05,b=luminance(bg)+.05,ratio=Math.max(a,b)/Math.min(a,b);
                        if(ratio<4.5) failures.push(bubble.dataset.messageId+' '+el.className+': '+ratio.toFixed(2));
                    }
                }
            }
            return failures.join('; ');
        }`).Str()
		if failures != "" {
			t.Errorf("unreadable MeshCore bubbles %s %s: %s", theme.name, theme.mode, failures)
		}
	}
	page.MustEval(`() => {document.body.dataset.theme='standard';document.body.dataset.fruityMode='light';}`)
	page.MustElement(`[data-message-id="protected"] button`).MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-message-id="protected"] .mc-message-text').textContent.startsWith('<img')`)
	if page.MustEval(`() => !!window.injected || !!document.querySelector('.mc-message img')`).Bool() {
		t.Fatal("message HTML executed")
	}
	page.MustEval(`() => {const text=document.querySelector('textarea[data-mc-role="compose"]');text.value='🌍'.repeat(80);text.dispatchEvent(new Event('input'));}`)
	if !page.MustEval(`() => document.querySelector('[data-mc-role="counter"]').textContent==='320 B · 3/3' && [...document.querySelectorAll('[data-mc-role="parts"] pre')].every(el=>new TextEncoder().encode(el.textContent).length<=133)`).Bool() {
		t.Fatal("UTF-8 packet preview")
	}
	page.MustEval(`() => {const text=document.querySelector('textarea[data-mc-role="compose"]');text.value='🌍'.repeat(100);text.dispatchEvent(new Event('input'));}`)
	if !page.MustEval(`() => document.querySelector('[data-mc-role="send"]').disabled`).Bool() {
		t.Fatal("four packets accepted")
	}
	page.MustEval(`() => {const text=document.querySelector('textarea[data-mc-role="compose"]');text.value='Entwurf';text.dispatchEvent(new Event('input'));text.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',shiftKey:true,bubbles:true}));text.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));MeshCoreApp.dispose('mesh-test');startMessenger();}`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.mc-conversation').length===2`)
	page.MustElement(".mc-conversation").MustClick()
	waitForJSBool(t, page, `() => document.querySelector('[data-mc-role="compose"]').value==='Entwurf'`)
	if page.MustEval(`() => requests.some(r=>r.url.endsWith('/send'))`).Bool() {
		t.Fatal("IME/Shift+Enter sent")
	}
	page.MustEval(`() => {window.rejectSend=true;document.querySelector('[data-mc-role="compose"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));}`)
	waitForJSBool(t, page, `() => !document.querySelector('[data-mc-role="error"]').hidden && !document.querySelector('[data-mc-role="send"]').disabled`)
	page.MustEval(`() => {window.holdSend=true;document.querySelector('[data-mc-role="send"]').click();document.querySelector('[data-mc-role="send"]').click();}`)
	waitForJSBool(t, page, `() => !!window.releaseSend`)
	if !page.MustEval(`() => {const calls=requests.filter(r=>r.url.endsWith('/send'));return calls.length===2 && calls[0].body.id===calls[1].body.id && calls[1].body.conversation===conv && document.querySelector('[data-mc-role="send"]').disabled}`).Bool() {
		t.Fatal("duplicate send or unstable retry ID")
	}
	page.MustEval(`() => {releaseSend();window.holdSend=false;}`)
	waitForJSBool(t, page, `() => document.querySelector('[data-mc-role="compose"]').value===''`)
	page.MustEval(`() => document.querySelectorAll('.mc-conversation')[1].click()`)
	waitForJSBool(t, page, `() => savedContext.conversation_id===channel && !document.querySelector('.mc-message')`)
	page.MustElement(`[data-mc="details"]`).MustClick()
	page.MustEval(`() => [...document.querySelectorAll('.mc-detail button')].find(b=>b.textContent===translations['desktop.meshcore_mute']).click()`)
	waitForJSBool(t, page, `() => requests.some(r=>r.body?.muted===true && r.body.conversation===channel)`)
	page.MustEval(`() => [...document.querySelectorAll('.mc-detail button')].find(b=>b.textContent===translations['desktop.meshcore_share']).click()`)
	if page.MustEval(`() => requests.some(r=>r.url.endsWith('/invitation'))`).Bool() {
		t.Fatal("invitation fetched without explicit reveal")
	}
	page.MustElement(`.mc-dialog .mc-primary`).MustClick()
	waitForJSBool(t, page, `() => !!document.querySelector('.mc-dialog textarea')`)
	if !page.MustEval(`() => !!document.querySelector('.mc-qr canvas, .mc-qr img') && !Object.values(localStorage).some(v=>v.includes('secret=') || v.includes('ab'.repeat(16)))`).Bool() {
		t.Fatal("QR missing or secret persisted")
	}
	page.MustElement(`.mc-dialog header button`).MustClick()
	waitForJSBool(t, page, `() => !document.querySelector('.mc-dialog')`)
	if page.MustEval(`() => !!document.querySelector('.mc-dialog') || document.body.textContent.includes('secret=')`).Bool() {
		t.Fatal("invitation remains after closing")
	}
	page.MustEval(`() => document.querySelectorAll('.mc-conversation')[0].click()`)
	waitForJSBool(t, page, `() => savedContext.conversation_id===conv && document.querySelectorAll('.mc-message').length===3`)
	// Incoming updates must not move a reader away from older messages.
	page.MustEval(`() => {messageRows=Array.from({length:30},(_,i)=>({id:'row'+i,seq:i+10,direction:Math.floor(i/3)%2?'incoming':'outgoing',origin:Math.floor(i/3)%2?'radio':'manual',text:'Nachricht '+i+'\nFunkverbindung zur Bergstation',at:1800000100+i,send_state:'device_accepted',parts:[]}));document.querySelector('[data-mc="refresh"]').click();}`)
	waitForJSBool(t, page, `() => document.querySelectorAll('.mc-message').length>=30 && !document.querySelector('[data-mc="refresh"]').disabled`)
	page.MustEval(`() => {const box=document.querySelector('[data-mc-role="messages"]');box.scrollTop=120;window.previousTop=box.scrollTop;messageRows.push({id:'latest',seq:99,direction:'incoming',origin:'radio',text:'Neue Nachricht',at:1800001000,parts:[]});document.dispatchEvent(new CustomEvent('aurago:meshcore-change',{detail:{conversation_id:conv}}));}`)
	waitForJSBool(t, page, `() => !!document.querySelector('[data-message-id="latest"]')`)
	if !page.MustEval(`() => Math.abs(document.querySelector('[data-mc-role="messages"]').scrollTop-previousTop)<2 && !document.querySelector('[data-mc="latest"]').hidden`).Bool() {
		t.Fatal("new message moved scroll")
	}
	page.MustElement(`[data-mc="latest"]`).MustClick()
	if !page.MustEval(`() => {const input=document.querySelector('[data-mc-role="compose"]'),box=document.querySelector('[data-mc-role="messages"]'),before=input.clientHeight;input.value='Zeile\n'.repeat(6);input.dispatchEvent(new Event('input'));const kept=input.clientHeight>before && box.scrollHeight-box.scrollTop-box.clientHeight<2;input.value='';input.dispatchEvent(new Event('input'));return kept;}`).Bool() {
		t.Fatal("growing composer obscured the latest message")
	}
	for _, theme := range themes {
		page.MustEval(`(theme,mode)=>{document.body.dataset.theme=theme;document.body.dataset.fruityMode=mode;}`, theme.name, theme.mode)
		for _, width := range []int{1080, 600, 390} {
			page.MustSetViewport(width, 760, 1, false)
			page.MustEval(`width=>{document.getElementById('host').style.width=width+'px';const box=document.querySelector('[data-mc-role="messages"]');box.scrollTop=box.scrollHeight;}`, width)
			page.MustEval(`() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`)
			if !page.MustEval(`() => {
                const rows=[...document.querySelectorAll('.mc-message')];
                return document.querySelector('.mc-incoming.mc-group-mid') && document.querySelector('.mc-outgoing.mc-group-mid') && rows.slice(1).every((row,i)=>{
                    const gap=row.getBoundingClientRect().top-rows[i].getBoundingClientRect().bottom;
                    const expected=row.matches('.mc-group-mid,.mc-group-end')?3:10;
                    return Math.abs(gap-expected)<0.1;
                });
            }`).Bool() {
				t.Fatalf("incorrect message spacing %s %s %d", theme.name, theme.mode, width)
			}
			if page.MustEval(`() => {const el=document.querySelector('.vd-meshcore');return el.scrollWidth>el.clientWidth+1}`).Bool() {
				t.Fatalf("overflow %s %s %d", theme.name, theme.mode, width)
			}
			if width < 700 && !page.MustEval(`() => getComputedStyle(document.querySelector('.mc-sidebar')).display==='none' && getComputedStyle(document.querySelector('.mc-chat')).display==='flex'`).Bool() {
				t.Fatal("narrow chat layout")
			}
			if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" && width != 600 {
				if err := os.MkdirAll(dir, 0755); err != nil {
					t.Fatal(err)
				}
				name := theme.name + "-" + theme.mode + "-wide.png"
				if width == 390 {
					name = theme.name + "-" + theme.mode + "-narrow.png"
				}
				if err := os.WriteFile(filepath.Join(dir, "meshcore-messenger-"+name), page.MustScreenshot(), 0644); err != nil {
					t.Fatal(err)
				}
			}
		}
	}
	page.MustElement(`[data-mc="back"]`).MustClick()
	if !page.MustEval(`() => getComputedStyle(document.querySelector('.mc-chat')).display==='none'`).Bool() {
		t.Fatal("narrow back navigation")
	}
	page.MustElement(".mc-conversation").MustClick()
	page.MustEval(`() => {window.offline=true;document.querySelector('[data-mc="refresh"]').click();}`)
	waitForJSBool(t, page, `() => document.querySelector('[data-mc-role="status"]').dataset.state==='disconnected'`)
	if !page.MustEval(`() => document.querySelector('[data-mc-role="send"]').disabled && document.querySelector('[data-mc="add-channel"]').disabled`).Bool() {
		t.Fatal("offline send/actions enabled")
	}
	page.MustEval(`() => {window.holdHistory=true;document.dispatchEvent(new CustomEvent('aurago:meshcore-change',{detail:{conversation_id:conv}}));}`)
	waitForJSBool(t, page, `() => !!window.releaseHistory`)
	page.MustEval(`() => MeshCoreApp.dispose('mesh-test')`)
	if !page.MustEval(`() => !!window.abortObserved`).Bool() {
		t.Fatal("dispose did not abort request")
	}
}

// A synchronized node can have thousands of peers but only a few active chats.
// Measure the hot path for diagnosis, and assert work bounds, not wall time.
func TestDesktopMeshCoreLargeListBrowser(t *testing.T) {
	url := meshCoreBrowserFixture(t)
	page := newSmokeBrowser(t).MustPage(url).Timeout(40 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	page.MustSetViewport(1100, 760, 1, false)
	result := page.MustEval(`async () => {
        const key = i => i.toString(16).padStart(64, '0');
        const conversations = Array.from({length:1328}, (_, i) => ({
            id:key(i + 1), identity_key:key(5000), target:key(6000 + i), kind:'direct', active:true,
            name:'Node ' + String(i).padStart(4,'0'), type:i < 300 ? 1 : 2, can_send:i < 300,
            favorite:false, muted:false, unread:i === 0 ? 1 : 0, last_at:i < 9 ? 1800000000 - i : 0
        }));
        const data = {enabled:true,status:{state:'connected',identity_key:key(5000)},conversations};
        const messages = Array.from({length:50}, (_,i) => ({
            id:'msg'+i, seq:i+1, direction:'incoming', origin:'radio', text:'Test '+i, at:1800000000+i
        }));
        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const rows = () => document.querySelectorAll('.mc-conversation');
        let requested, click;
        window.bootstrapReads = 0;
        window.historyReads = 0;
        window.fetch = async url => {
            if (url.endsWith('/bootstrap')) { window.bootstrapReads++; return Response.json(data); }
            if (url.includes('/messages?')) {
                window.historyReads++;
                requested = performance.now() - click;
                return Response.json({messages});
            }
            if (url.endsWith('/conversation')) conversations[0].unread = 0;
            return Response.json({ok:true});
        };
        const start = performance.now();
        MeshCoreApp.render(document.querySelector('#host'),'large',{t:k=>k});
        while (!rows().length) await frame();
        const list = document.querySelector('.mc-conversations');
        const height = list.scrollHeight, count = rows().length;
        const first = rows()[0], second = rows()[1];
        click = performance.now();
        first.click();
        while (document.querySelectorAll('.mc-message').length !== 50 || document.querySelector('.mc-has-unread')) await frame();
        const historyHeight = document.querySelector('.mc-messages').scrollHeight;
        return {count,height,historyHeight,initialMs:click-start,requestMs:requested,historyMs:performance.now()-click,
            retained:second.isConnected, total:document.querySelector('[data-mc-role="conversation-count"]').textContent};
    }`)
	t.Logf("Messenger list and first history page: %s", result.JSON("", ""))
	if result.Get("count").Int() > 60 || result.Get("total").Str() != "1328" || !result.Get("retained").Bool() {
		t.Fatal("opening or marking a chat read rebuilt the contact directory")
	}
	// Reopening an unchanged conversation used to leave the loading skeleton
	// in place because the previous message signature still matched.
	if !page.MustEval(`async () => {
        const id=document.querySelector('.mc-conversation[aria-current="true"]').dataset.conversation;
        const before=bootstrapReads, reads=historyReads;
        await MeshCoreApp.openConversation('large',{conversation_id:id});
        return bootstrapReads===before && historyReads===reads+1 &&
            document.querySelectorAll('.mc-message').length===50 && !document.querySelector('.mc-skeleton-list');
    }`).Bool() {
		t.Fatal("reopening a known chat reloaded the directory or left the history hidden")
	}
	page.MustEval(`() => {const list=document.querySelector('.mc-conversations'); list.scrollTop=list.scrollHeight;}`)
	waitForJSBool(t, page, `() => [...document.querySelectorAll('.mc-name')].some(n=>n.textContent==='Node 1327')`)
	if !page.MustEval(`() => {
        const list=document.querySelector('.mc-conversations'), last=[...list.querySelectorAll('.mc-conversation')].at(-1);
        const box=last.getBoundingClientRect(), viewport=list.getBoundingClientRect();
        if (box.top < viewport.top || box.bottom > viewport.bottom + 1) return false;
        last.focus();
        last.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
        return document.activeElement.querySelector('.mc-name')?.textContent==='Node 0000' && list.scrollTop < 10;
    }`).Bool() {
		t.Fatal("last contact unreachable or keyboard wrap failed")
	}
	page.MustEval(`() => {
        const input=document.querySelector('[data-mc-role="search"]');
        input.value='Node 1257'; input.dispatchEvent(new Event('input'));
    }`)
	if !page.MustEval(`() => document.querySelectorAll('.mc-conversation').length===1 && document.querySelector('.mc-name').textContent==='Node 1257'`).Bool() {
		t.Fatal("search skipped a contact outside the visible rows")
	}
	page.MustEval(`() => MeshCoreApp.dispose('large')`)
}
