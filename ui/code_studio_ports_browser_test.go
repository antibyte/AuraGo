package ui

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The ports of programs and their pages in the preview, in a real browser. Which rights a frame gets for which address, what a
// message may say and what is offered: port-model.test.cjs.

const codeStudioPortLab = `()=>{
	const part=s=>csDeck()&&lab.get('[data-port-stage] '+s);
	Object.assign(lab,{
		start:()=>csDeck().querySelector('[data-action="run"]'),
		status:()=>lab.get('.cs-status-ports')?.innerText.trim()||'',
		stage:()=>lab.get('[data-port-stage]')?.dataset.status||'',
		frame:()=>lab.get('.cs-port-frame.is-shown'),frames:()=>lab.all('.cs-port-frame'),
		cover:()=>{const c=part('.cs-port-cover');return c&&csShown(c)?c.innerText:'';},
		card:()=>{const c=part('.cs-hp-card');return c&&csShown(c)?c.innerText.replace(/\s+/g,' ').trim():'';},
		steps:()=>[...csRoot().querySelectorAll('[data-port-stage] [data-port-step]')].filter(csShown).map(b=>b.dataset.portStep),
		line:()=>{const l=lab.get('.cs-port-line');return l&&csShown(l)?l.innerText.trim():'';},
		rows:()=>lab.all('.cs-port-row').map(r=>r.dataset.key),
		grabs:()=>[...(csState().portKeyboard||new Map()).values()].flat().length,
		// A mouse that is controlled from outside goes straight to the page. A real one is seen by the desktop first.
		mouse:(over,x=0)=>{const f=lab.frame(),b=f.getBoundingClientRect(),to=lab.get('.cs-port-pane')||f;(over?to:document.body).dispatchEvent(new PointerEvent('pointerover',{bubbles:true,pointerType:'mouse',clientX:b.x+(over?20+x:-20),clientY:b.y+20}));},
		// The page sends it back to the window around it.
		page:message=>lab.frame().contentWindow.postMessage(message,'*'),
		ready:()=>lab.wait('the page',()=>lab.stage()==='ready'&&!lab.cover()&&lab.get('[data-port-stage]').getAttribute('aria-busy')==='false'&&lab.frame()),
		said:code=>csInner('codeText')('port',{code,status:500})
	});
	window.portLoads=0;
	document.addEventListener('load',event=>{if(event.target.matches?.('.cs-port-frame'))portLoads++;},true);
	return true;
}`

func newCodeStudioPorts(t *testing.T) (codeStudioDockTest, *csPortPages) {
	t.Helper()
	pages := newCsPortPages(t)
	d := newCodeStudioDockOver(t, pages.over)
	d.page.MustEval(codeStudioPortLab)
	d.step("a file is open", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await lab.wait('the file',()=>csState().openTabs[0]?.view);
		csState().openTabs[0].view.focus();
		return {ok:true};
	}`)
	return d, pages
}

// click is a real one in the middle of an element, or at a place in it.
func (d codeStudioDockTest) click(element string, at ...float64) {
	box := d.page.MustEval(`()=>{const b=(` + element + `).getBoundingClientRect();return [b.x,b.y,b.width/2,b.height/2]}`).Arr()
	x, y := box[2].Num(), box[3].Num()
	if len(at) == 2 {
		x, y = at[0], at[1]
	}
	d.page.Mouse.MustMoveTo(box[0].Num()+x, box[1].Num()+y).MustClick(proto.InputMouseButtonLeft)
}

// arrives waits for something the server is told.
func (d codeStudioDockTest) arrives(t *testing.T, name string, done func() bool, about func() string) {
	t.Helper()
	for until := time.Now().Add(8 * time.Second); !done(); time.Sleep(50 * time.Millisecond) {
		if time.Now().After(until) {
			t.Fatalf("waited in vain for %s: %s", name, about())
		}
	}
}

func (d codeStudioDockTest) count(t *testing.T, name string, got, want int) {
	t.Helper()
	if got != want {
		t.Fatalf("%s: %d, want %d", name, got, want)
	}
}

func TestCodeStudioPortsBrowser(t *testing.T) {
	d, pages := newCodeStudioPorts(t)
	time.Sleep(2500 * time.Millisecond)
	d.count(t, "requests while nothing runs and nothing is shown", pages.count("GET /ports"), 0)

	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "ready on http://localhost:8080\r\n"}, {Port: 8080}, {Port: 5432}, {Port: 45000}}})
	d.step("a port is offered in one sentence, and the keyboard stays", `async()=>{
		lab.start().click();
		const said=await lab.wait('the offer',()=>/main\.go.*8080/.test(lab.status())&&lab.status());
		return {ok:!!document.activeElement.closest('.cm-editor')&&!lab.frame()&&!document.querySelector('.cs-notice'),said};
	}`)
	d.step("the view lists the others too, but offers only the one", `async()=>{
		CodeStudioApp.command('ports-show');
		await lab.wait('the rows',()=>lab.rows().length===3);
		const kept=JSON.parse(sessionStorage.getItem('aurago.codeStudio.portsOffered'));
		return {ok:lab.rows().join()==='5432,8080,45000'&&lab.get('.cs-status-ports').dataset.statusPorts==='8080'&&kept.length===1&&kept[0].endsWith('|8080'),rows:lab.rows(),kept};
	}`)
	d.step("a click opens the page beside the editor, with no more rights than its address allows", `async()=>{
		csState().openTabs[0].view.focus();
		const history=window.history.length;
		lab.get('.cs-status-ports').click();
		const at=performance.now();
		await lab.wait('a sign',()=>lab.stage()==='loading'||lab.stage()==='ready');
		const took=performance.now()-at,frame=await lab.ready();
		const got={sandbox:frame.getAttribute('sandbox'),referrer:frame.getAttribute('referrerpolicy'),allow:frame.getAttribute('allow'),status:lab.status(),line:!!lab.line(),took,grown:window.history.length-history};
		return {ok:got.sandbox==='allow-scripts allow-forms allow-popups allow-downloads'&&got.referrer==='no-referrer'&&got.allow===null&&got.status===':8080'&&got.line&&took<100&&got.grown===0
			&&!!document.activeElement.closest('.cm-editor')&&!document.title.includes('code-studio-port'),...got};
	}`)
	d.step("no dock, view, source or layout loads it again", `async()=>{
		const frame=lab.frame(),loads=portLoads;
		for(const id of ['right-dock','right-dock','bottom-dock','bottom-dock','sidebar','sidebar','layout-review','layout-code','zen','zen']){lab.command(id);await lab.pause(60);}
		CodeStudioApp.command('showView',['aura']);await lab.pause(60);
		CodeStudioApp.command('showView',['preview']);await lab.pause(60);
		csInner('showPreviewSource')('page');await lab.pause(60);csInner('showPreviewSource')('port');await lab.pause(60);
		await csInner('openPort')(8080);await lab.pause(200);
		return {ok:frame===lab.frame()&&csShown(frame)&&portLoads===loads,loads:portLoads-loads};
	}`)
	from := d.page.MustEval(`()=>{const b=lab.get('[data-dock-resize="right"]').getBoundingClientRect();window.portWide=lab.get('.cs-dock[data-dock="right"]').offsetWidth;return [b.x+b.width/2,b.y+300]}`).Arr()
	d.page.Mouse.MustMoveTo(from[0].Num(), from[1].Num()).MustDown(proto.InputMouseButtonLeft)
	for step := 1; step <= 8; step++ {
		d.page.Mouse.MustMoveTo(from[0].Num()-float64(12*step), from[1].Num())
	}
	for step := 1; step <= 6; step++ {
		d.page.Mouse.MustMoveTo(from[0].Num()-96+float64(6*step), from[1].Num())
	}
	d.page.Mouse.MustUp(proto.InputMouseButtonLeft)
	d.step("the splitter follows the pointer over the page as well", `()=>{
		const wide=lab.get('.cs-dock[data-dock="right"]').offsetWidth-portWide;
		return {ok:Math.abs(wide-60)<=2&&portLoads===1,wide,loads:portLoads};
	}`)

	pages.set("gateway", "")
	d.step("what is covered while the program starts again", `()=>{
		window.portSeen=[];window.portBefore=lab.frame();
		window.portWatch=setInterval(()=>{const s=lab.cover()+lab.card();if(s&&portSeen.at(-1)!==s)portSeen.push(s);},20);
		csState().openTabs[0].view.focus();
		return {ok:!lab.cover()};
	}`)
	d.key(input.F5)
	d.step("the page comes back by itself, now from an origin of its own", `async()=>{
		await lab.wait('another frame',()=>lab.frame()&&lab.frame()!==portBefore);
		const frame=await lab.ready();clearInterval(portWatch);
		const got={seen:portSeen,frames:lab.frames().length,sandbox:frame.getAttribute('sandbox'),host:new URL(frame.src).host};
		window.portHost=got.host;
		return {ok:got.seen.length>=1&&got.seen.every(text=>/main\.go/.test(text))&&got.frames===1&&got.sandbox.endsWith(' allow-same-origin')&&got.host!==location.host&&lab.status()!==''&&!lab.line()
			&&!!document.activeElement.closest('.cm-editor'),...got};
	}`)
	d.step("a page asks for something in front of the desktop", `()=>{lab.page('ask');return {ok:!!lab.frame()};}`)
	asked := func() string { return pages.last("note") }
	d.arrives(t, "the answer it did not get", func() bool { return asked() == "note asked=null" }, asked)
	d.step("the button beside it says where such windows work", `async()=>{
		lab.get('[data-port-action="info"]').click();
		const info=await lab.wait('the popover',()=>document.querySelector('.cs-port-info')),got={text:info.innerText,steps:[...info.querySelectorAll('button')].map(b=>b.innerText.trim())};
		document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		await lab.wait('its end',()=>!document.querySelector('.cs-port-info'));csState().openTabs[0].view.focus();
		return {ok:/alert\(\)/.test(got.text)&&got.steps.at(-1)===csInner('tr')('codeStudio.portOwnTab','Open in its own tab'),...got};
	}`)
	d.step("after a second start it is not offered again", `async()=>{
		const kept=JSON.parse(sessionStorage.getItem('aurago.codeStudio.portsOffered'));
		return {ok:kept.length===1&&lab.status()===':8080',status:lab.status(),kept};
	}`)
	opened := pages.count("POST")
	d.step("reload asks for a new address, because each works once", `async()=>{
		const before=lab.frame();
		lab.get('[data-port-action="reload"]').click();
		await lab.wait('another frame',()=>lab.frame()&&lab.frame()!==before);
		const frame=await lab.ready();
		return {ok:new URL(frame.src).host!==portHost&&!lab.card(),card:lab.card()};
	}`)
	d.count(t, "addresses for one reload", pages.count("POST")-opened, 1)

	d.step("a message of anybody else does nothing", `async()=>{
		const frame=lab.frame(),message={type:'aurago:port-error',code:'port_refused'};
		window.postMessage(message,'*');
		const other=document.createElement('iframe');other.setAttribute('sandbox','allow-scripts');
		other.srcdoc='<script>parent.postMessage({type:"aurago:port-error",code:"port_refused"},"*")<'+'/script>';
		document.body.append(other);
		await lab.pause(500);other.remove();
		return {ok:lab.frame()===frame&&lab.stage()==='ready'&&!lab.card()&&!lab.line(),card:lab.card(),line:lab.line()};
	}`)
	d.step("nor does one of the page with a code nobody knows", `async()=>{
		const frame=lab.frame();
		for(const data of [{type:'aurago:port-error',code:'<b>forged</b>'},{type:'aurago:port-error',code:'constructor'},{type:'aurago:port-error',code:['port_refused']},{type:'other',code:'port_refused'},'port_refused',null])lab.page(data);
		await lab.pause(400);
		return {ok:lab.frame()===frame&&lab.stage()==='ready'&&!lab.card()&&!lab.line()&&!csRoot().innerText.includes('forged'),card:lab.card(),line:lab.line()};
	}`)
	d.step("with a known code it is one text of the studio", `async()=>{
		lab.page({type:'aurago:port-error',code:'port_not_http',message:'<b>forged</b>',url:'https://evil.example/'});
		await lab.wait('the reason',lab.card);
		return {ok:lab.card().includes(lab.said('port_not_http'))&&!/forged|evil/.test(csRoot().innerText)&&lab.frames().length===0,card:lab.card()};
	}`)

	d.step("the program ends", `async()=>{
		csInner('openPort')(8080);await lab.ready();
		csState().openTabs[0].view.focus();
		return {ok:true};
	}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("its page stays under a cover that says so, and one button starts it again", `async()=>{
		await lab.wait('the cover',()=>lab.cover()&&lab.steps().length);
		const got={cover:lab.cover(),steps:lab.steps(),inert:lab.frame().inert,status:lab.status()},before=lab.frame();
		lab.get('[data-port-stage] [data-port-step="start"]').click();
		await lab.wait('another frame',()=>lab.frame()&&lab.frame()!==before);
		await lab.ready();
		return {ok:got.steps.join()==='start'&&got.inert&&got.status==='',...got};
	}`)
	d.step("the empty preview offers what answers before a file to look for", `async()=>{
		csInner('showPreviewSource')('page');
		const card=await lab.wait('the card',()=>csRoot().querySelector('[data-hp-card]:not([hidden])'));
		const got={title:card.querySelector('[data-hp-card-title]').innerText,buttons:[...card.querySelectorAll('button')].map(b=>b.innerText.trim()),main:card.querySelectorAll('.is-primary').length};
		card.querySelector('.is-primary').click();
		await lab.wait('the page of the port',()=>csInner('previewSourceId')()==='port');
		return {ok:got.title.includes('8080')&&got.buttons[0]===csInner('tr')('codeStudio.previewShowPort','Show port {{port}}',{port:8080})&&got.main===1,...got};
	}`)
	d.step("a text that is marked in the editor does not hold the buttons above the output", `async()=>{
		csInner('showPreviewSource')('page');csInner('showView')('terminal');
		const view=csState().openTabs[0].view;
		view.dispatch({selection:{anchor:0,head:4}});view.focus();
		await lab.wait('the marked text',()=>String(document.getSelection()));
		const at=(await lab.wait('the button',()=>csRoot().querySelector('[data-run-head="port"]:not([hidden])'))).getBoundingClientRect();
		window.portButton=[at.x+at.width/2,at.y+at.height/2];
		return {ok:at.width>0};
	}`)
	button := d.page.MustEval(`()=>portButton`).Arr()
	d.page.Mouse.MustMoveTo(button[0].Num(), button[1].Num()).MustClick(proto.InputMouseButtonLeft)
	d.step("and a click on one of them works", `async()=>{
		await lab.wait('the page of the port',()=>csInner('previewSourceId')()==='port');
		return {ok:true};
	}`)
	d.step("no address in a storage", `()=>{
		const all=JSON.stringify([{...localStorage},{...sessionStorage}]);
		return {ok:!/code-studio-port|cs-0/.test(all)&&!/code-studio-port|cs-0/.test(csRoot().innerText+document.title),all};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// Links in a terminal and the tab of the browser. Both begin with a real click.
func TestCodeStudioPortLinksBrowser(t *testing.T) {
	d, pages := newCodeStudioPorts(t)
	pages.set("localhost", "")
	d.runs.program("go run", csProgram{Steps: []csStep{{Port: 8080}}})
	d.step("a shell names an address of the workspace", `async()=>{
		lab.start().click();
		await lab.wait('the port',()=>/8080/.test(lab.status()));
		csInner('switchTerminalSession')(csState().activeTerminalSession||0);
		lab.say('echo see http://localhost:8080/admin?x=1 now');
		await lab.wait('the line',()=>lab.screen().some(line=>line.startsWith('see http')));
		return {ok:true};
	}`)
	d.step("an address that hides where it leads", `async()=>{
		lab.say('echo or http://localhost:8080@elsewhere.example/x now');
		await lab.wait('the line',()=>lab.screen().some(line=>line.startsWith('or http')));
		return {ok:true};
	}`)
	d.pointAt("8080@else")
	d.step("is said beside it", `async()=>{
		const title=await lab.wait('the tooltip',()=>lab.session().pane.title);
		return {ok:title.split('\n')[0]==='http://localhost:8080@elsewhere.example/x'&&/ elsewhere\.example$/.test(title.split('\n')[1]),title};
	}`)
	d.pointAt("8080/admin")
	d.hold(true)
	d.pointAt("8080/admin")
	d.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	d.hold(false)
	d.step("Ctrl and a click show it in the preview", `async()=>{
		const frame=await lab.ready();
		return {ok:new URL(frame.src).pathname==='/admin'&&lab.get('[data-port-path]').value==='/admin?x=1'&&new URL(frame.src).hostname.endsWith('.localhost'),field:lab.get('[data-port-path]').value};
	}`)
	if got := pages.last("page"); got != "page 8080 /admin?x=1" {
		t.Fatalf("the program was asked for %q", got)
	}

	d.step("the path field takes no address", `async()=>{
		const frame=lab.frame(),input=lab.get('[data-port-path]'),form=lab.get('.cs-port-address'),wrong=[];
		for(const text of ['//evil.example','/\\evil.example','\\\\evil.example','http://evil.example/','javascript:alert(1)','/a/../../b']){
			lab.type(input,text);form.requestSubmit();await lab.pause(60);
			if(!lab.line()||lab.frame()!==frame||lab.stage()!=='ready')wrong.push(text);
		}
		lab.type(input,'/kept');form.requestSubmit();
		await lab.wait('the path',()=>lab.frame()&&new URL(lab.frame().src).pathname==='/kept');
		await lab.ready();
		return {ok:!wrong.length&&!lab.line(),wrong,line:lab.line()};
	}`)

	tabs := func() int { return len(d.page.Browser().MustPages()) }
	before := tabs()
	outside := func() {
		t.Helper()
		at := d.page.MustEval(`()=>{const b=lab.all('.cs-dock[data-dock="right"] [data-view-action]').find(b=>csShown(b)&&!b.disabled&&b.dataset.viewAction!=='mode').getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]}`).Arr()
		d.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num()).MustClick(proto.InputMouseButtonLeft)
	}
	waitFor := func(name string, done func() bool) {
		t.Helper()
		d.arrives(t, name, done, func() string { return fmt.Sprintf("%d tabs, before %d; %q", tabs(), before, pages.last("note")) })
	}
	d.step("the browser blocks the tab", `()=>{window.portOpen=window.open;window.open=()=>null;return {ok:true};}`)
	outside()
	d.step("the notice asks for a click and not for pop-ups", `async()=>{
		const notice=await lab.wait('the notice',()=>document.querySelector('.cs-notice'));window.open=portOpen;
		const [tab,preview]=[...notice.querySelectorAll('[data-notice-action],button')].filter(b=>b.innerText.trim());
		window.portTab=tab;
		return {ok:tab.innerText.trim()===csInner('tr')('codeStudio.portOwnTab','Open in its own tab')&&!!preview&&!/pop-?up/i.test(notice.innerText),text:notice.innerText};
	}`)
	d.click(`portTab`)
	waitFor("the tab", func() bool { return tabs() == before+1 && pages.last("note") != "" })
	if got := pages.last("note"); got != "note opener=none&path=/kept&from=" || pages.count("from ") > 0 {
		t.Fatalf("the page in its own tab says %q, and was told %q", got, pages.last("from "))
	}
	d.runs.fail("POST /ports", http.StatusBadGateway, "port_timeout")
	outside()
	d.step("a tab without an address is closed, and the reason stands here", `async()=>{
		const notice=await lab.wait('the notice',()=>document.querySelector('.cs-notice')?.innerText);
		return {ok:notice.includes(lab.said('port_timeout'))&&lab.stage()==='ready',notice};
	}`)
	waitFor("the closed tab", func() bool { return tabs() == before+1 })
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioPortErrorsBrowser(t *testing.T) {
	d, pages := newCodeStudioPorts(t)
	pages.set("localhost", "")
	d.runs.program("go run", csProgram{Steps: []csStep{{Port: 8080}}})
	d.step("a program that has been running for a while", `async()=>{
		lab.start().click();
		await lab.wait('the port',()=>/8080/.test(lab.status()));
		// Errors of a program that has just started are waited out, see portIsYoung().
		csState().runBookProbe=csInner('activeRuns')()[0];
		const real=Date.parse;Date.parse=text=>real(text)-(text===csState().runBookProbe.started_at?60000:0);
		return {ok:!!csState().runBookProbe};
	}`)
	for _, c := range []struct {
		status      int
		code, steps string
	}{
		{409, "port_not_listening", "output,retry"}, {409, "port_not_loopback", "output,retry"}, {502, "port_refused", "output,retry"}, {502, "port_https", "output"}, {502, "port_not_http", "output"},
		{502, "port_headers_too_large", "output"}, {502, "port_redirect_invalid", "output"}, {502, "port_redirect_blocked", "output"}, {504, "port_timeout", "retry"}, {502, "port_connection_lost", "retry"},
		{409, "container_changed", "retry"}, {410, "port_expired", "reopen"}, {409, "port_forwarding_disabled", "retry"}, {503, "ports_busy", "retry"}, {429, "ports_too_many", "retry"},
		{503, "ports_unavailable", "retry"}, {502, "tunnel_unavailable", "retry"}, {501, "ports_unsupported", ""}, {400, "invalid_port", ""}, {403, "access_revoked", "sign-in,retry"}, {500, "a_new_code", "retry"},
	} {
		d.runs.fail("POST /ports", c.status, c.code)
		d.step(c.code, fmt.Sprintf(`async()=>{
			csInner('openPort')(8080,{path:'/%[1]s'});
			await lab.wait('the reason',()=>lab.stage()==='error'&&lab.card());
			const text=lab.said('%[1]s');
			return {ok:text.length>20&&lab.card().includes(text)&&!lab.card().includes('%[1]s')&&lab.steps().join()==='%[2]s'&&lab.frames().length===0,card:lab.card(),steps:lab.steps()};
		}`, c.code, c.steps))
	}
	d.step("another try shows the page", `async()=>{lab.get('[data-port-stage] [data-port-step="retry"]').click();await lab.ready();return {ok:!lab.card()};}`)
	d.runs.fail("POST /ports", 400, "invalid_path")
	d.step("what is wrong with the path stands below it, and the page stays", `async()=>{
		const input=lab.get('[data-port-path]');lab.type(input,'/other');lab.get('.cs-port-address').requestSubmit();
		await lab.wait('the reason',lab.line);
		return {ok:lab.line().includes(lab.said('invalid_path'))&&lab.stage()==='ready'&&!!lab.frame()&&!lab.card(),line:lab.line()};
	}`)
	opened := pages.count("POST")
	d.step("a page says nothing about the login and the rules, whatever it sends", `async()=>{
		const heads=[...csRoot().querySelectorAll('.cs-dock-head')],drawn=[];
		csInner('openPort')(8080,{path:'/says/unauthorized'});const frame=await lab.ready();
		const watch=new MutationObserver(list=>drawn.push(...list));
		for(let still=false,i=0;!still&&i<20;i++){ // what still comes of the opening is drawn before the watch begins
			const late=[],wait=new MutationObserver(list=>late.push(...list));
			heads.forEach(head=>wait.observe(head,{subtree:true,childList:true,attributes:true}));
			await lab.pause(500);wait.disconnect();still=!late.length;
		}
		heads.forEach(head=>watch.observe(head,{subtree:true,childList:true,attributes:true}));
		for(let i=0;i<400;i++)lab.page({type:'aurago:port-error',code:['unauthorized','desktop_readonly','docker_disabled'][i%3]});
		await lab.pause(3000);watch.disconnect();
		const what=drawn.slice(0,6).map(m=>[m.type,m.attributeName,String(m.target.className),m.target.textContent.slice(0,40),...[...m.addedNodes].map(n=>String(n.className||n.data))].join('|'));
		return {ok:lab.frame()===frame&&lab.stage()==='ready'&&!lab.card()&&!lab.line()&&!drawn.length,card:lab.card(),line:lab.line(),drawn:drawn.length,what};
	}`)
	d.count(t, "loads of a page that sends rules", pages.count("POST")-opened, 1)
	d.step("a flood of notes is one line, and nothing else is drawn", `async()=>{
		const heads=[...csRoot().querySelectorAll('.cs-dock-head')],drawn=[],lines=[];
		csInner('openPort')(8080,{path:'/flood'});const frame=await lab.ready();
		const watch=new MutationObserver(list=>drawn.push(...list)),lineWatch=new MutationObserver(list=>lines.push(list.length));
		heads.forEach(head=>watch.observe(head,{subtree:true,childList:true,attributes:true}));
		lineWatch.observe(lab.get('.cs-port-line'),{childList:true});
		for(let i=0;i<400;i++)lab.page({type:'aurago:port-error',code:['forbidden_origin','no_service_worker'][i%2]});
		lab.page({type:'aurago:port-error',code:'port_https'}); // too many in this second, so nobody looks at it
		await lab.wait('the line',lab.line);await lab.pause(400);watch.disconnect();lineWatch.disconnect();
		return {ok:lab.frame()===frame&&!lab.card()&&!drawn.length&&lines.length<=2,card:lab.card(),drawn:drawn.length,lines:lines.length};
	}`)
	d.step("a page that lets the desktop do nothing else is taken away", `async()=>{
		csInner('openPort')(8080,{path:'/storm'});await lab.ready();
		lab.page('storm');await lab.wait('the card',()=>lab.stage()==='error');
		return {ok:!lab.frames().length&&lab.steps().join()==='show,tab'&&lab.card().includes(csInner('tr')('codeStudio.portFloodTitle','The page held up the desktop')),card:lab.card(),steps:lab.steps()};
	}`)
	opened = pages.count("POST")
	d.step("and comes back with a click only", `async()=>{
		csInner('followPorts')(undefined,true);await lab.pause(2600);const stayed=lab.stage()==='error'&&!lab.frames().length;
		lab.get('[data-port-stage] [data-port-step="show"]').click();await lab.ready();
		return {ok:stayed&&!lab.card(),stayed,card:lab.card()};
	}`)
	d.count(t, "addresses for a page that has flooded the desktop", pages.count("POST")-opened, 1)
	d.step("codes the page brings with it", `async()=>{
		const wrong=[];
		for(const [code,steps] of [['port_https','output'],['port_timeout','retry'],['port_expired','reopen'],['port_connection_lost','retry']]){
			csInner('openPort')(8080,{path:'/'+code});await lab.ready();
			lab.page({type:'aurago:port-error',code});
			await lab.wait('the reason for '+code,()=>lab.stage()==='error');
			if(!lab.card().includes(lab.said(code))||lab.steps().join()!==steps||lab.frames().length)wrong.push([code,lab.card(),lab.steps()]);
		}
		for(const code of ['forbidden_origin','no_service_worker']){
			csInner('openPort')(8080,{path:'/'+code});const frame=await lab.ready();
			lab.page({type:'aurago:port-error',code});
			await lab.wait('the line for '+code,lab.line);
			if(!lab.line().includes(lab.said(code))||lab.frame()!==frame||lab.card())wrong.push([code,lab.line(),lab.card()]);
		}
		return {ok:!wrong.length,wrong};
	}`)

	opened = pages.count("POST")
	d.step("loads nobody has asked for end after five, then there is a button", `async()=>{
		const real=Date.parse;Date.parse=text=>real(text)+(text===csState().runBookProbe.started_at?60000:0); // young again
		csInner('openPort')(8080,{path:'/says/port_connection_lost'});
		await csWait(()=>lab.stage()==='error',40000);
		const steps=lab.steps();await lab.pause(2600);Date.parse=real;
		return {ok:steps.join()==='retry'&&lab.stage()==='error'&&!lab.frames().length&&csState().portPage.tries===5,steps,tries:csState().portPage.tries};
	}`)
	d.count(t, "addresses for a page that is lost each time", pages.count("POST")-opened, 6)
	d.step("a page that is there, loaded five times by itself", `async()=>{
		csInner('openPort')(8080,{path:'/'});await lab.ready();
		csState().portPage.tries=5;window.portBefore=lab.frame();return {ok:true};
	}`)
	pages.restart()
	d.step("a program that keeps restarting does not take it along each time, but a click does", `async()=>{
		csInner('followPorts')(undefined,true);
		await lab.wait('the cover',()=>/main\.go/.test(lab.cover())&&lab.steps().length);
		const got={cover:lab.cover(),steps:lab.steps(),same:lab.frame()===portBefore};
		lab.get('[data-port-stage] [data-port-step="reload"]').click();
		await lab.wait('another frame',()=>lab.frame()&&lab.frame()!==portBefore);await lab.ready();
		return {ok:got.steps.join()==='reload'&&got.same&&csState().portPage.tries===0,...got};
	}`)

	// An address with the origin of AuraGo would give the page everything the user may do.
	own := d.page.MustEval(`()=>location.origin`).Str()
	for _, address := range []string{own + "/desktop", strings.ToUpper(own[:7]) + own[7:] + "/", "/desktop", "https://user@" + own[7:] + "/", "javascript:alert(1)", "data:text/html,x", "blob:" + own + "/x"} {
		pages.set("gateway", address)
		d.step("never shown: "+address, `async()=>{
			csInner('openPort')(8080,{path:'/'+Math.random()});
			await lab.wait('the refusal',()=>lab.stage()==='error'&&lab.card());
			return {ok:lab.frames().length===0&&!/javascript|blob:|data:|desktop/.test(lab.card()),card:lab.card()};
		}`)
	}
	pages.set("path", "https://elsewhere.example/code-studio-port/0")
	d.step("nor another origin where it should be our own", `async()=>{
		csInner('openPort')(8080,{path:'/elsewhere'});
		await lab.wait('the refusal',()=>lab.stage()==='error'&&lab.card());
		return {ok:lab.frames().length===0&&!lab.card().includes('elsewhere')};
	}`)
	pages.set("localhost", "")

	d.step("the page is there", `async()=>{csInner('openPort')(8080,{path:'/'});await lab.ready();return {ok:true};}`)
	d.runs.setReadOnly(true)
	d.step("a desktop that becomes read-only takes it away and says why", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		await lab.wait('the reason',lab.card);
		return {ok:lab.card().includes(lab.said('desktop_readonly'))&&lab.frames().length===0&&await csInner('openPort')(8080)===false};
	}`)
	d.runs.setReadOnly(false)
	d.step("and gives it back", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		await lab.ready();return {ok:true};
	}`)
	d.runs.fail("GET /ports", http.StatusUnauthorized, "unauthorized")
	d.step("so does the end of the login", `async()=>{
		await lab.wait('the reason',lab.card);
		return {ok:lab.card().includes(lab.said('unauthorized'))&&lab.frames().length===0&&lab.steps().join()==='sign-in,retry',card:lab.card(),steps:lab.steps()};
	}`)
	asked := pages.count("GET /ports") + pages.count("POST")
	time.Sleep(2500 * time.Millisecond)
	d.count(t, "requests after the login has ended", pages.count("GET /ports")+pages.count("POST")-asked, 0)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// A list that was asked for before a start and arrives after it does not know the new run. The studio took that for its end,
// which the cover of a page showed for a moment.
func TestCodeStudioLateRunListBrowser(t *testing.T) {
	d, _ := newCodeStudioPorts(t)
	d.runs.program("go run", csProgram{Steps: []csStep{{Port: 8080}}})
	d.step("a program runs", `async()=>{lab.start().click();await lab.wait('the port',()=>/8080/.test(lab.status()));return {ok:true};}`)
	// The end of a run that is started again comes with the list too, so the first round starts another one beside it.
	for _, name := range []string{"beside another run", "with no other run"} {
		d.step("a late answer ends nothing: "+name, `async()=>{
			const real=window.fetch,seen=[];let release;const held=new Promise(done=>{release=done;});let holding=true,waiting=0;
			window.fetch=async(url,options={})=>{
				const answer=await real(url,options);
				if(holding&&/\/api\/code-studio\/runs$/.test(String(url))&&(options.method||'GET')==='GET'){waiting++;await held;}
				return answer;
			};
			const before=new Set(csInner('studioRuns')().map(run=>run.id));
			csInner('on')('runs',({runs})=>seen.push(...runs.filter(run=>!before.has(run.id)).map(run=>run.state)));
			const others=csInner('activeRuns')().length;
			csInner('refreshRuns')();
			await lab.wait('the held answer',()=>waiting);
			csInner('runCurrentFile')({fresh:true});
			await lab.wait('the new run',()=>seen.includes('running'));
			holding=false;release();
			await lab.pause(600);
			window.fetch=real;
			const list=csInner('studioRuns')();
			const got={seen:[...new Set(seen)],active:csInner('activeRuns')().length};
			for(const run of csInner('activeRuns')())await csInner('stopRun')(run.id);
			await lab.wait('the end',()=>!csInner('activeRuns')().length);
			// An answer from before that still has them, and it brings none of them back.
			const old=JSON.parse(JSON.stringify(csInner('studioRuns')()));
			for(const run of old)await csInner('forgetRun')(run.id);
			window.fetch=async(url,options={})=>/\/api\/code-studio\/runs$/.test(String(url))&&(options.method||'GET')==='GET'?new Response(JSON.stringify({runs:old}),{status:200,headers:{'Content-Type':'application/json'}}):real(url,options);
			await csInner('refreshRuns')();
			window.fetch=real;
			const back=csInner('studioRuns')().length;
			return {ok:got.seen.join()==='running'&&got.active===others+1&&list.length>0&&back===0,others,back,...got};
		}`)
	}
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
