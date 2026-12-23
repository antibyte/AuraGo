package ui

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The session shell of Quick Connect in the real desktop (German): phone
// layout, terminal comfort, sign-in questions, device dialog and filters.
// QC_SHOTS=<dir> also writes screenshots.

type qcSessionFixture struct {
	mu       sync.Mutex
	saveCode string
}

func (f *qcSessionFixture) setSaveCode(code string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.saveCode = code
}

func (f *qcSessionFixture) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	reply := func(value any) { _ = json.NewEncoder(w).Encode(value) }
	device := func(id, name, protocol, address string, port int, credential string) map[string]any {
		return map[string]any{"id": id, "name": name, "type": "server", "protocol": protocol, "quick_connect": true, "ip_address": address, "port": port, "credential_id": credential}
	}
	switch {
	case r.URL.Path == "/api/desktop/integrations/devices" && r.Method == http.MethodGet:
		reply(map[string]any{"devices": []any{
			device("nas", "nas-01", "ssh", "10.0.0.12", 22, "cred"),
			device("pi", "pi-zero", "ssh", "10.0.0.31", 22, "cred"),
			device("build", "build-box mit einem sehr langen Namen im Regal hinten links", "ssh", "10.0.0.44", 2222, ""),
			device("vnc", "win-desk", "vnc", "10.0.0.40", 5900, "cred"),
			device("rdp", "win-office", "rdp", "10.0.0.50", 3389, "cred"),
			device("router", "router", "ssh", "10.0.0.1", 22, "cred"),
			device("backup", "backup", "ssh", "10.0.0.13", 22, "cred"),
			device("media", "media", "ssh", "10.0.0.14", 22, "cred"),
		}})
	case r.URL.Path == "/api/desktop/integrations/credentials" && r.Method == http.MethodGet:
		reply([]any{map[string]any{"id": "cred", "name": "nas-01", "type": "ssh", "username": "root", "has_password": true}})
	case r.URL.Path == "/api/desktop/settings":
		reply(map[string]any{"settings": map[string]any{"quick_connect.serial_profiles": `{"version":1,"profiles":[{"id":"usb","name":"USB-Adapter","source":"browser","port":"","options":{"baud_rate":115200}}]}`}})
	default:
		f.mu.Lock()
		code := f.saveCode
		f.mu.Unlock()
		w.WriteHeader(http.StatusBadRequest)
		reply(map[string]any{"error": "backend said " + code, "code": code})
	}
}

const qcSessionHelpers = `()=>{
	window.sockets=[];window.rfbs=[];
	window.WebSocket=class extends EventTarget{
		static CONNECTING=0;static OPEN=1;static CLOSING=2;static CLOSED=3;
		constructor(url){super();this.url=String(url);this.readyState=1;this.sent=[];if(this.url.includes('/api/desktop/ssh'))sockets.push(this);}
		send(value){this.sent.push(typeof value==='string'?value:new TextDecoder().decode(value));}
		close(){if(this.readyState===3)return;this.readyState=3;if(this.onclose)this.onclose();}
	};
	const qc=window.qc={};
	qc.win=()=>[...document.querySelectorAll('.vd-window[data-app-id="quick-connect"]')].pop();
	qc.q=s=>qc.win()?.querySelector(s);
	qc.all=s=>[...(qc.win()?.querySelectorAll(s)||[])];
	qc.sleep=ms=>new Promise(r=>setTimeout(r,ms));
	qc.wait=async(predicate,what,timeout=6000)=>{const end=Date.now()+timeout;for(;;){let value;try{value=predicate();}catch(_){}if(value)return value;if(Date.now()>end)throw Error('timeout: '+what+' | '+(qc.q('.vd-quick-connect')?.innerText||'').slice(0,500)+' | '+fixtureErrors.join(';'));await qc.sleep(10);}};
	qc.row=id=>qc.q('[data-device-id="'+id+'"]');
	qc.open=async()=>{auditTest.openApp('quick-connect');await qc.wait(()=>qc.row('nas')&&qc.q('[data-serial-profile="usb"]'),'lists');};
	qc.close=async()=>{const win=[...auditTest.state.windows.values()].find(w=>w.appId==='quick-connect');await auditTest.closeWindow(win.id);await qc.wait(()=>!qc.win(),'closed');};
	qc.socket=()=>sockets[sockets.length-1];
	qc.server=message=>qc.socket().onmessage({data:JSON.stringify(message)});
	qc.output=text=>qc.socket().onmessage({data:new TextEncoder().encode(text).buffer});
	qc.connect=async(id,text)=>{const before=sockets.length;qc.row(id).click();await qc.wait(()=>qc.q('.vd-qc-confirm')||sockets.length>before,'socket');if(sockets.length===before){qc.q('.vd-qc-confirm [data-action="ok"]').click();await qc.wait(()=>sockets.length>before,'socket');}await qc.server({type:'connected'});if(text)await qc.output(text);await qc.sleep(120);};
	qc.size=()=>qc.q('[data-qc-status-size]').textContent;
	qc.listShown=()=>!qc.q('.vd-qc-sidebar').hidden;
	qc.covered=()=>qc.q('.vd-qc-terminal-area').inert;
	qc.button=()=>qc.q('[data-qc-list-toggle]');
	qc.field=(name,value)=>{const node=qc.q('.vd-qc-modal [name="'+name+'"]');node.value=value;node.dispatchEvent(new Event(node.tagName==='SELECT'?'change':'input',{bubbles:true}));};
	qc.error=name=>{const node=qc.q('[data-qc-error="'+name+'"]');return node.hidden?'':node.textContent;};
	qc.save=()=>qc.q('.vd-qc-modal [data-action="save"]').click();
	qc.end=()=>qc.q('.vd-qc-disconnected .vd-qc-placeholder-text')?.textContent||'';
	qc.detail=()=>qc.q('.vd-qc-disconnected .vd-qc-placeholder-detail')?.textContent||'';
}`

func newQCSessionPage(t *testing.T, fixture *qcSessionFixture, width, height int, touch bool) *rod.Page {
	t.Helper()
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/integrations/": fixture,
		"/api/desktop/settings":      fixture,
	}).CancelTimeout().Timeout(4 * time.Minute)
	page.MustSetViewport(width, height, 1, touch)
	if touch {
		if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	page.MustWait(`()=>!!window.AuraDesktopModules`)
	page.MustEval(qcSessionHelpers)
	page.MustEval(`async()=>qc.open()`)
	return page
}

func qcSessionShot(t *testing.T, page *rod.Page, name string) {
	t.Helper()
	dir := os.Getenv("QC_SHOTS")
	if dir == "" {
		return
	}
	for _, theme := range []string{"standard", "fruity"} {
		page.MustEval(`async theme=>{const a=auditTest;a.state.bootstrap.settings['appearance.theme']=theme;a.state.bootstrap.settings['appearance.fruity_mode']='light';document.documentElement.dataset.theme='light';a.applyDesktopSettings();await document.fonts.ready;await qc.sleep(250);}`, theme)
		if err := os.WriteFile(filepath.Join(dir, name+"__"+theme+".png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustEval(`async()=>{auditTest.state.bootstrap.settings['appearance.theme']='standard';auditTest.applyDesktopSettings();await qc.sleep(150);}`)
}

func qcExpect(t *testing.T, result map[string]any, keys ...string) {
	t.Helper()
	for _, key := range keys {
		if ok, _ := result[key].(bool); !ok {
			dump, _ := json.Marshal(result)
			t.Errorf("%s failed: %s", key, dump)
		}
	}
}

func qcEval(page *rod.Page, js string) map[string]any {
	result := map[string]any{}
	for key, value := range page.MustEval(js).Map() {
		result[key] = value.Val()
	}
	return result
}

func TestDesktopQuickConnectPhoneListBrowser(t *testing.T) {
	page := newQCSessionPage(t, &qcSessionFixture{}, 390, 844, true)
	result := qcEval(page, `async()=>{
		const out={};
		const box=qc.q('.vd-qc-lists').getBoundingClientRect();
		out.visibleRows=qc.all('.vd-qc-device').filter(row=>row.getBoundingClientRect().bottom<=box.bottom).length;
		out.sixRows=out.visibleRows>=6;
		out.listFirst=qc.listShown()&&qc.covered()&&qc.button().disabled&&getComputedStyle(qc.q('.vd-quick-connect')).getPropertyValue('--qc-layout').trim()==='stacked';
		const line=node=>node.getBoundingClientRect();
		out.oneLineHeader=Math.abs(line(qc.q('.vd-qc-search input')).top+line(qc.q('.vd-qc-search input')).height/2-line(qc.q('[data-qc-add-server]')).top-line(qc.q('[data-qc-add-server]')).height/2)<3;
		out.touchTarget=line(qc.button()).height>=40;
		return out;
	}`)
	qcExpect(t, result, "sixRows", "listFirst", "oneLineHeader", "touchTarget")
	qcSessionShot(t, page, "phone-list")

	result = qcEval(page, `async()=>{
		const out={};
		await qc.connect('nas','root@nas-01:~# uptime\r\n 10:14 up 3 days\r\nroot@nas-01:~# ');
		out.opened=!qc.listShown()&&!qc.covered()&&!qc.button().disabled&&qc.button().getAttribute('aria-expanded')==='false';
		const size=qc.size(),sent=qc.socket().sent.length;
		const width=qc.q('.vd-qc-term-container').clientWidth;
		qc.button().click();await qc.sleep(150);
		out.listOver=qc.listShown()&&qc.covered()&&qc.button().getAttribute('aria-expanded')==='true';
		out.keepsSize=qc.size()===size&&qc.socket().sent.length===sent&&qc.q('.vd-qc-term-container').clientWidth===width&&width>0;
		const list=qc.q('.vd-qc-sidebar').getBoundingClientRect(),body=qc.q('.vd-qc-body').getBoundingClientRect();
		out.covers=Math.abs(list.width-body.width)<1&&Math.abs(list.height-body.height)<1;
		qc.button().click();await qc.sleep(100);
		out.back=!qc.listShown()&&!qc.covered()&&qc.size()===size;
		qc.button().click();await qc.sleep(50);
		qc.row('nas').click();await qc.sleep(100);
		out.runningRowLeadsBack=!qc.listShown()&&sockets.length===1&&!qc.q('.vd-qc-confirm');
		return out;
	}`)
	qcExpect(t, result, "opened", "listOver", "keepsSize", "covers", "back", "runningRowLeadsBack")
	qcSessionShot(t, page, "phone-session")

	result = qcEval(page, `async()=>{
		const out={};
		qc.server({type:'auth_prompt',code:'question',reason:'next_step',host:'10.0.0.12:22',username:'root',name:'Zwei-Faktor',instruction:'Please enter the code of your authenticator app to continue.',prompts:[{text:'Verification code:',echo:false}]});
		await qc.wait(()=>qc.q('.vd-qc-login'),'dialog');
		out.dialogFits=qc.q('.vd-qc-login').getBoundingClientRect().right<=innerWidth;
		return out;
	}`)
	qcExpect(t, result, "dialogFits")
	qcSessionShot(t, page, "phone-signin")

	result = qcEval(page, `async()=>{
		const out={};
		qc.q('.vd-qc-login [data-action="cancel"]').click();await qc.sleep(20);
		qc.button().click();await qc.sleep(50);
		qc.q('[data-qc-filter="serial"]').click();await qc.sleep(50);
		out.filterStaysInList=qc.listShown()&&qc.q('.vd-qc-serial-content').hidden;
		out.quietCards=!qc.q('.vd-qc-serial-profile.active')&&!qc.q('.vd-qc-serial-profile.selected');
		qc.q('[data-serial-create]').click();await qc.sleep(100);
		out.editorReachable=!qc.listShown()&&!qc.q('.vd-qc-serial-content').hidden&&qc.q('[data-serial-profile-form]').getClientRects().length>0;
		qc.button().click();await qc.sleep(30);
		qc.q('[data-serial-profile="usb"]').click();await qc.sleep(100);
		qc.button().click();await qc.sleep(30);
		out.selectedMark=!!qc.q('.vd-qc-serial-profile.selected:not(.active)');
		out.statusBarFits=qc.q('.vd-qc-statusbar').scrollWidth<=qc.q('.vd-qc-statusbar').clientWidth;
		out.errors=fixtureErrors.length===0;
		out.messages=fixtureErrors.join(';');
		return out;
	}`)
	qcExpect(t, result, "filterStaysInList", "quietCards", "editorReachable", "selectedMark", "statusBarFits", "errors")

	page.MustSetViewport(340, 700, 1, true)
	result = qcEval(page, `async()=>{
		await qc.sleep(200);
		const bar=qc.q('.vd-qc-statusbar');
		return {fits:bar.scrollWidth<=bar.clientWidth+1&&qc.q('[data-qc-phosphor-toggle]').getBoundingClientRect().right<=bar.getBoundingClientRect().right+1,filters:qc.all('.vd-qc-filter').every(button=>button.scrollWidth<=button.clientWidth+1)};
	}`)
	qcExpect(t, result, "fits", "filters")
}

func TestDesktopQuickConnectListBesideSessionBrowser(t *testing.T) {
	page := newQCSessionPage(t, &qcSessionFixture{}, 1280, 900, false)
	result := qcEval(page, `async()=>{
		const out={};
		const width=px=>{qc.win().style.width=px+'px';qc.win().style.left='20px';};
		width(1000);await qc.sleep(150);
		await qc.connect('nas','root@nas-01:~# ');
		out.beside=qc.listShown()&&!qc.covered()&&!qc.button().disabled;
		const cols=()=>Number(qc.size().split(String.fromCharCode(215))[0]);
		const narrow=cols();
		qc.button().click();await qc.sleep(200);
		out.hidden=!qc.listShown()&&!qc.covered()&&cols()>narrow;
		return out;
	}`)
	qcExpect(t, result, "beside", "hidden")
	qcSessionShot(t, page, "hidden-list-1000")
	result = qcEval(page, `async()=>{
		const out={};
		const width=px=>{qc.win().style.width=px+'px';};
		const cols=qc.size();
		width(500);await qc.sleep(600);
		out.stackedKeepsSession=!qc.listShown()&&!qc.covered()&&!qc.q('.vd-qc-tab-content').hidden;
		qc.button().click();await qc.sleep(100);
		out.stackedList=qc.listShown()&&qc.covered()&&document.activeElement===qc.row('nas');
		width(1000);await qc.sleep(600);
		out.wideAgain=!qc.listShown()&&!qc.covered()&&qc.size()===cols;
		// "/" brings the list up and focuses the search.
		qc.button().focus();
		qc.button().dispatchEvent(new KeyboardEvent('keydown',{key:'/',bubbles:true,cancelable:true}));
		out.slashOpens=qc.listShown()&&document.activeElement===qc.q('.vd-qc-search input');
		qc.button().click();await qc.sleep(50);
		await qc.close();await qc.open();
		out.remembered=!qc.listShown()&&qc.button().getAttribute('aria-expanded')==='false';
		qc.button().click();
		out.shownAgain=qc.listShown()&&localStorage.getItem('aurago.quickConnect.list')==='shown';
		out.errors=fixtureErrors.length===0;
		return out;
	}`)
	qcExpect(t, result, "stackedKeepsSession", "stackedList", "wideAgain", "slashOpens", "remembered", "shownAgain", "errors")
}

func TestDesktopQuickConnectTerminalComfortBrowser(t *testing.T) {
	page := newQCSessionPage(t, &qcSessionFixture{}, 1280, 900, false)
	press := func(keys ...input.Key) {
		actions := page.KeyActions()
		if len(keys) > 1 {
			actions = actions.Press(keys[:len(keys)-1]...)
		}
		actions.Type(keys[len(keys)-1]).MustDo()
		time.Sleep(80 * time.Millisecond)
	}
	result := qcEval(page, `async()=>{
		const out={};
		qc.win().style.width='1000px';qc.win().style.left='20px';
		await qc.connect('nas','alpha beta\r\nbeta gamma\r\nbeta\r\nroot@nas-01:~# ');
		const shown=s=>!qc.q(s).hidden;
		out.buttons=shown('[data-qc-find]')&&shown('[data-qc-term-menu]')&&shown('[data-qc-disconnect]')&&qc.q('[data-qc-disconnect]').textContent.trim()==='Trennen';
		qc.q('.vd-qc-term-container .xterm-screen').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:500,clientY:300}));
		await qc.sleep(50);
		const labels=[...document.querySelectorAll('.vd-context-menu:not(.vd-context-menu-closing) .vd-context-label')].map(node=>node.textContent);
		out.menu=['desktop.copy','desktop.fm.paste','desktop.fm.select_all','desktop.qc_term_find','desktop.qc_term_text_larger','desktop.qc_disconnect'].every(key=>labels.includes(t(key)));
		out.labels=labels.join('|');
		return out;
	}`)
	qcExpect(t, result, "buttons", "menu")
	qcSessionShot(t, page, "terminal-menu")
	page.MustEval(`()=>{document.querySelectorAll('.vd-context-menu').forEach(node=>node.remove());qc.q('.xterm-helper-textarea').focus();}`)

	press(input.ControlLeft, input.ShiftLeft, input.KeyF)
	// Real keystrokes: every one searches, and the newest match stays current.
	press(input.KeyB)
	press(input.KeyE)
	press(input.KeyT)
	press(input.KeyA)
	result = qcEval(page, `()=>({counter:qc.q('.vd-qc-find-count').textContent==='3 von 3',text:qc.q('.vd-qc-find-count').textContent,nothingSent:qc.socket().sent.every(data=>data.startsWith('{'))})`)
	qcExpect(t, result, "counter", "nothingSent")
	press(input.Enter)
	result = qcEval(page, `()=>({older:qc.q('.vd-qc-find-count').textContent==='2 von 3',count:qc.q('.vd-qc-find-count').textContent,focus:document.activeElement.className})`)
	qcExpect(t, result, "older")
	press(input.ShiftLeft, input.Enter)
	result = qcEval(page, `()=>({newer:qc.q('.vd-qc-find-count').textContent==='3 von 3',count:qc.q('.vd-qc-find-count').textContent})`)
	qcExpect(t, result, "newer")
	qcSessionShot(t, page, "terminal-find")
	press(input.Escape)

	before := page.MustEval(`()=>({size:qc.size(),sent:qc.socket().sent.length})`)
	press(input.ControlLeft, input.Equal)
	press(input.ControlLeft, input.Equal)
	result = map[string]any{}
	result["larger"] = page.MustEval(`(size,sent)=>{const messages=qc.socket().sent.slice(sent).map(data=>JSON.parse(data));return qc.size()!==size&&messages.length===2&&messages.every(m=>m.type==='resize')&&localStorage.getItem('aurago.quickConnect.fontSize')==='16';}`, before.Get("size").Str(), before.Get("sent").Int()).Val()
	press(input.ControlLeft, input.Digit0)
	result["reset"] = page.MustEval(`size=>qc.size()===size&&localStorage.getItem('aurago.quickConnect.fontSize')===null`, before.Get("size").Str()).Val()
	qcExpect(t, result, "larger", "reset")

	page.MustEval(`()=>{qc.socket().sent.length=0;}`)
	press(input.ControlLeft, input.KeyC)
	result = qcEval(page, `()=>({interrupt:qc.socket().sent.join('')===String.fromCharCode(3)})`)
	qcExpect(t, result, "interrupt")
	page.MustEval(`async()=>{qc.socket().sent.length=0;window.copied='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{copied=text;},readText:async()=>''}});
		qc.q('.vd-qc-term-container .xterm-screen').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:500,clientY:300}));await qc.sleep(30);
		[...document.querySelectorAll('.vd-context-menu .vd-context-item')].find(node=>node.textContent.includes(t('desktop.fm.select_all'))).click();await qc.sleep(30);}`)
	press(input.ControlLeft, input.KeyC)
	result = qcEval(page, `()=>({copies:copied.includes('beta gamma'),noInterrupt:qc.socket().sent.length===0})`)
	qcExpect(t, result, "copies", "noInterrupt")

	press(input.F5)
	result = qcEval(page, `()=>({f5:qc.socket().sent.join('')===String.fromCharCode(27)+'[15~'})`)
	qcExpect(t, result, "f5")

	press(input.ControlLeft, input.ShiftLeft, input.KeyL)
	result = qcEval(page, `()=>({listHidden:!qc.listShown()})`)
	qcExpect(t, result, "listHidden")
	press(input.ControlLeft, input.ShiftLeft, input.KeyL)
	result = qcEval(page, `()=>({listBack:qc.listShown()})`)
	qcExpect(t, result, "listBack")
	page.MustEval(`()=>qc.q('.xterm-helper-textarea').focus()`)
	press(input.ControlLeft, input.ShiftLeft, input.KeyE)
	result = qcEval(page, `async()=>{await qc.sleep(100);return {files:!!qc.q('.vd-qc-sftp-panel')&&qc.q('[data-tab="files"]').getAttribute('aria-selected')==='true'&&qc.q('[data-qc-find]').hidden}}`)
	qcExpect(t, result, "files")
	press(input.ControlLeft, input.ShiftLeft, input.KeyE)
	result = qcEval(page, `()=>({terminal:!qc.q('.vd-qc-sftp-panel')&&!qc.q('[data-qc-find]').hidden})`)
	qcExpect(t, result, "terminal")

	result = qcEval(page, `async()=>{
		const out={};
		const size=qc.size();
		qc.q('[data-qc-disconnect]').click();await qc.sleep(200);
		out.ended=qc.end()===t('desktop.qc_disconnected')&&qc.socket().readyState===3&&qc.q('[data-qc-statusbar]').dataset.state==='disconnected'&&qc.q('[data-qc-disconnect]').hidden;
		out.outputStays=qc.q('.vd-qc-term-container').getBoundingClientRect().bottom<=qc.q('.vd-qc-disconnected').getBoundingClientRect().top+1;
		out.reconnectFocused=document.activeElement===qc.q('.vd-qc-disconnected [data-action="reconnect"]');
		out.noNewTerminal=!qc.q('[data-action="new-terminal"]');
		// Disconnect also while connecting; an open question closes with it.
		const count=sockets.length;
		qc.q('.vd-qc-disconnected [data-action="reconnect"]').click();
		await qc.wait(()=>sockets.length>count,'reconnect');
		qc.server({type:'host_key_prompt',code:'unknown_host_key',host:'10.0.0.12:22',key_type:'ssh-ed25519',fingerprint:'SHA256:abc'});
		await qc.wait(()=>qc.q('.vd-qc-confirm'),'host key');
		qc.q('[data-qc-disconnect]').click();await qc.sleep(50);
		out.connectingEnds=!qc.q('.vd-qc-confirm')&&qc.socket().readyState===3&&qc.end()===t('desktop.qc_disconnected')&&qc.socket().sent.length===0;
		out.errors=fixtureErrors.length===0;
		out.messages=fixtureErrors.join(';');
		return out;
	}`)
	qcExpect(t, result, "ended", "outputStays", "reconnectFocused", "noNewTerminal", "connectingEnds", "errors")
}

func TestDesktopQuickConnectSignInBrowser(t *testing.T) {
	page := newQCSessionPage(t, &qcSessionFixture{}, 1280, 900, false)
	result := qcEval(page, `async()=>{
		const out={};
		const dialog=()=>qc.q('.vd-qc-login'),text=()=>dialog().textContent;
		const prompt=(reason,extra)=>qc.server({type:'auth_prompt',code:'password',reason,host:'10.0.0.12:22',username:'root',prompts:[{text:'',echo:false}],...extra});
		const answer=value=>{dialog().querySelector('input').value=value;dialog().querySelector('[data-action="ok"]').click();};
		const last=()=>JSON.parse(qc.socket().sent.at(-1));
		await qc.connect('nas');
		let pending=prompt('missing');await qc.wait(dialog,'missing');
		out.missing=text().includes(t('desktop.qc_login_missing'))&&text().includes('root@10.0.0.12:22');
		answer('geheim');await pending;
		out.answered=JSON.stringify(last())===JSON.stringify({type:'auth_answer',answers:['geheim']});
		pending=prompt('rejected');await qc.wait(dialog,'rejected');
		out.rejected=text().includes(t('desktop.qc_login_rejected'))&&dialog().querySelector('input').value==='';
		answer('x');await pending;
		pending=prompt('next_step',{code:'question',name:'',instruction:'Open your app.',prompts:[{text:'Verification code:',echo:false}]});await qc.wait(dialog,'question');
		out.question=text().includes('Open your app.')&&text().includes('Verification code:')&&text().includes(t('desktop.qc_login_server_asks').replace('{{host}}','10.0.0.12:22'));
		dialog().querySelector('[data-action="cancel"]').click();await pending;
		out.cancelled=JSON.stringify(last())===JSON.stringify({type:'auth_answer',cancel:true});
		await qc.server({type:'disconnected',code:'auth_cancelled'});qc.socket().close();await qc.sleep(50);
		out.cancelScreen=qc.end()===t('desktop.qc_login_cancelled')&&!qc.detail()&&qc.q('[data-qc-statusbar]').dataset.state==='disconnected';
		qc.q('[data-action="reconnect"]').click();await qc.wait(()=>sockets.length===2,'again');
		const open=prompt('missing');await qc.wait(dialog,'open');
		const sent=qc.socket().sent.length;
		qc.socket().close();await open;await qc.sleep(30);
		out.closesWithConnection=!dialog()&&qc.socket().sent.length===sent;
		qc.q('[data-action="reconnect"]').click();await qc.wait(()=>sockets.length===3,'third');
		await qc.server({type:'error',code:'ssh_unreachable',message:'dial tcp 10.0.0.12:22: i/o timeout'});qc.socket().close();await qc.sleep(50);
		out.translated=qc.end()===t('desktop.qc_ssh_err_unreachable')&&!qc.end().includes('dial tcp');
		out.detail=qc.detail()==='Technische Angabe: dial tcp 10.0.0.12:22: i/o timeout';
		out.noEditForNetwork=!qc.q('[data-action="edit-device"]');
		qc.q('[data-action="reconnect"]').click();await qc.wait(()=>sockets.length===4,'fourth');
		await qc.output('Welcome\r\n');
		await qc.server({type:'error',code:'ssh_auth_failed',message:'ssh: unable to authenticate'});qc.socket().close();await qc.sleep(50);
		out.auth=qc.end()===t('desktop.qc_ssh_err_auth')&&!!qc.q('[data-action="edit-device"]')&&qc.q('[data-qc-statusbar]').dataset.state==='error';
		out.errors=fixtureErrors.length===0;
		out.messages=fixtureErrors.join(';');
		return out;
	}`)
	qcExpect(t, result, "missing", "answered", "rejected", "question", "cancelled", "cancelScreen", "closesWithConnection", "translated", "detail", "noEditForNetwork", "auth", "errors")
	qcSessionShot(t, page, "end-screen-detail")
	result = qcEval(page, `()=>{qc.q('[data-action="edit-device"]').click();return {edit:qc.q('.vd-qc-modal [name="name"]').value==='nas-01'};}`)
	qcExpect(t, result, "edit")
}

func TestDesktopQuickConnectDeviceDialogBrowser(t *testing.T) {
	fixture := &qcSessionFixture{}
	page := newQCSessionPage(t, fixture, 1280, 900, false)
	result := qcEval(page, `async()=>{
		const out={};
		qc.q('[data-qc-add-server]').click();
		out.askHint=!qc.q('[data-qc-password-hint]').hidden;
		qc.field('port','');
		qc.save();await qc.sleep(20);
		out.allFour=qc.error('name')===t('desktop.qc_field_name_required')&&qc.error('host')===t('desktop.qc_field_host_required')&&qc.error('username')===t('desktop.qc_field_username_required')&&qc.error('port')===t('desktop.qc_field_port_invalid');
		const name=qc.q('.vd-qc-modal [name="name"]');
		out.focusFirst=document.activeElement===name&&name.getAttribute('aria-invalid')==='true'&&document.getElementById(name.getAttribute('aria-describedby')).textContent===qc.error('name');
		const toggle=qc.q('[data-action="toggle-pw"]');
		out.eye=toggle.title===t('desktop.qc_show_password');toggle.click();out.eye=out.eye&&toggle.getAttribute('aria-label')===t('desktop.qc_hide_password');
		return out;
	}`)
	qcExpect(t, result, "askHint", "allFour", "focusFirst", "eye")
	qcSessionShot(t, page, "dialog-errors")
	result = qcEval(page, `async()=>{
		const out={};
		qc.field('name','Neu');
		out.clears=qc.error('name')===''&&!qc.q('.vd-qc-modal [name="name"]').hasAttribute('aria-invalid')&&qc.error('host')!=='';
		qc.field('host','10.0.0.99');qc.field('username','root');qc.field('port','70000');
		qc.save();await qc.sleep(20);
		out.portRange=qc.error('port')===t('desktop.qc_field_port_invalid');
		qc.field('protocol','vnc');
		out.protocolPort=qc.q('.vd-qc-modal [name="port"]').value==='70000'&&qc.q('[data-qc-password-hint]').hidden;
		qc.field('port','');qc.field('protocol','ssh');
		out.defaultPort=qc.q('.vd-qc-modal [name="port"]').value==='22'&&qc.error('port')==='';
		return out;
	}`)
	qcExpect(t, result, "clears", "portRange", "protocolPort", "defaultPort")
	fixture.setSaveCode("host_required")
	result = qcEval(page, `async()=>{
		qc.save();await qc.wait(()=>qc.error('host'),'server field');
		return {marked:qc.error('host')===t('desktop.qc_field_host_required')&&document.activeElement===qc.q('.vd-qc-modal [name="host"]')&&qc.q('[data-qc-save-error]').hidden};
	}`)
	qcExpect(t, result, "marked")
	fixture.setSaveCode("something_new")
	result = qcEval(page, `async()=>{
		qc.save();await qc.wait(()=>!qc.q('[data-qc-save-error]').hidden,'save error');
		const box=qc.q('[data-qc-save-error]');
		await qc.sleep(30);
		return {stays:box.getAttribute('role')==='alert'&&box.textContent.includes(t('desktop.qc_save_error'))&&box.querySelector('.vd-qc-placeholder-detail').textContent==='Technische Angabe: backend said something_new'&&!qc.q('.vd-qc-notify')&&!qc.q('.vd-qc-modal [data-action="save"]').disabled,errors:fixtureErrors.length===0};
	}`)
	qcExpect(t, result, "stays", "errors")
}

func TestDesktopQuickConnectFiltersFitAllLanguagesBrowser(t *testing.T) {
	page := newQCSessionPage(t, &qcSessionFixture{}, 1280, 900, false)
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		words := readDesktopAssetText(t, "lang/desktop/"+lang+".json")
		cut := page.MustEval(`async source=>{
			window.fixtureWords=JSON.parse(source);
			await qc.close();await qc.open();await document.fonts.ready;
			const sidebar=qc.q('.vd-qc-sidebar'),buttons=qc.all('.vd-qc-filter');
			const bad=buttons.filter(button=>{const span=button.firstElementChild;return span.scrollWidth>span.clientWidth||button.offsetTop!==buttons[0].offsetTop||button.getBoundingClientRect().right>sidebar.getBoundingClientRect().right;});
			return (sidebar.offsetWidth===264?'':'width '+sidebar.offsetWidth+' ')+bad.map(button=>button.textContent).join(',');
		}`, words).Str()
		if strings.TrimSpace(cut) != "" {
			t.Errorf("%s: filters do not fit: %s", lang, cut)
		}
	}
}
