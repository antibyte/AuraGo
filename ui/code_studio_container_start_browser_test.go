package ui

import (
	"encoding/json"
	"testing"

	"github.com/gorilla/websocket"
)

// TestCodeStudioContainerStartBrowser takes the workspace container away and gives it back. A small server in the page
// answers like internal/server/code_studio_start.go: 409 with a reason, 202 with a job, GET /status with its state.
func TestCodeStudioContainerStartBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	// A language server that only says that it is there.
	backend.mu.Lock()
	backend.lspHandler = func(conn *websocket.Conn, _ string) {
		for {
			var message struct {
				ID     json.RawMessage `json:"id"`
				Method string          `json:"method"`
			}
			if conn.ReadJSON(&message) != nil {
				return
			}
			if message.Method == "initialize" {
				_ = conn.WriteMessage(websocket.TextMessage, []byte(`{"jsonrpc":"2.0","id":`+string(message.ID)+`,"result":{"capabilities":{}}}`))
			}
		}
	}
	backend.mu.Unlock()
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
		if !result.Value.Get("ok").Bool() {
			t.Fatalf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
	}

	step("a window opens and asks for a start once", `async()=>{
		await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions[0]?.status==='open',20000);
		const real=window.fetch.bind(window);
		const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
		// state: what is wrong with the container. loads: how many status answers say that the image is loading.
		window.box={state:'running',loads:1,job:null,fail:null,jobs:0};
		window.remote={id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:false,grep:true,lsp:{}}};
		window.sent=[];
		window.take=part=>{const mine=sent.filter(r=>r.url.includes(part));sent=sent.filter(r=>!mine.includes(r));return mine;};
		const reason=()=>box.job&&!box.job.ended_at?'busy':box.state==='running'?'':box.state;
		const refusal=()=>json(409,{code:['network','workspace_folder'].includes(reason())?'container_replace_needed':'container_not_running',reason:reason(),error:'refused'});
		window.fetch=async(input,init)=>{
			const url=String(input),options=init||{},path=url.split('?')[0].replace('/api/code-studio/','');
			if(!url.startsWith('/api/code-studio/'))return real(input,init);
			const workspace=(options.headers||{})['X-Code-Studio-Workspace']||'local';
			sent.push({url,method:options.method||'GET',workspace,body:options.body&&typeof options.body==='string'?JSON.parse(options.body):null});
			if(path==='workspaces'||path==='workspaces/ws-1/connect')return json(200,{workspaces:[{id:'local',kind:'local'},remote],workspace:remote});
			if(path==='status'){
				if(box.job&&!box.job.ended_at&&box.loads--<=0){
					if(box.fail)Object.assign(box.job,{state:'failed',ended_at:'now',code:box.fail,message_code:'workspace_unchanged'});
					else{Object.assign(box.job,{state:'done',ended_at:'now',message_code:'workspace_started'});box.state='running';}
				}
				return json(200,{status:'ok',code_studio:{enabled:true,running:box.state==='running',start_needed:reason()},start:box.job});
			}
			if(path==='start'){
				if(reason()==='')return json(200,{status:'ok',running:true,start:null});
				if(['network','workspace_folder'].includes(reason())&&!(options.body&&JSON.parse(options.body).replace))return refusal();
				if(reason()!=='busy')box.job={kind:'start',state:'loading',started_at:'job '+(++box.jobs)};
				return json(202,{status:'ok',running:false,start:box.job});
			}
			if(workspace==='local'&&reason())return refusal();
			return real(input,init);
		};
		window.banner=()=>{const b=csRoot().querySelector('[data-ws-banner]');return b.hidden?'':b.dataset.wsBannerState;};
		window.press=id=>csRoot().querySelector('[data-ws-banner-action="'+id+'"]').click();
		return {ok:!csRoot().querySelector('.cs-container-page')&&csRoot().querySelector('[data-editor-cover]').hidden};
	}`)

	step("ten requests at once start the container once and all get their answer", `async()=>{
		Object.assign(box,{state:'missing',loads:2});sent=[];
		const all=await Promise.all(Array.from({length:10},(_,i)=>i%2?CodeStudioApp.api.file('/workspace/main.go'):CodeStudioApp.api.files('/workspace')));
		const starts=take('/start').length;
		await csWait(()=>!banner(),4000);
		return {ok:all.length===10&&all.every(Boolean)&&starts===1&&box.jobs===1,starts,jobs:box.jobs};
	}`)

	step("a start that fails says why and offers one more try, nobody else tries", `async()=>{
		Object.assign(box,{state:'missing',loads:0,fail:'image_pull_failed',jobs:0});sent=[];
		const codes=await Promise.all([1,2,3].map(()=>CodeStudioApp.api.files('/workspace').then(()=>'',e=>e.code)));
		await csWait(()=>banner()==='danger',4000);
		await CodeStudioApp.api.files('/workspace').catch(()=>{});
		const text=csRoot().querySelector('[data-ws-banner]').textContent, once=take('/start').length;
		// A new terminal is a wish of the user, so that tries again. It says itself why it has no shell.
		CodeStudioApp.command('new-terminal',[],csState().windowId);
		await csWait(()=>csState().terminalSessions.length===2&&csState().terminalSessions[1].status==='closed'&&banner()==='danger',9000);
		const wished=take('/start').length, note=csState().terminalSessions[1].end.text;
		const signs=()=>[...csRoot().querySelectorAll('[data-terminal-list] .cs-terminal-row')].map(row=>row.title.split('\n').length).join();
		const gone=signs();
		Object.assign(box,{fail:null,loads:0});press('again');
		await csWait(()=>!banner()&&box.state==='running'&&csState().terminalSessions.every(s=>s.status==='open'),9000);
		const back=signs();
		return {ok:gone.includes('2')&&back==='1,1'&&codes.every(c=>c==='image_pull_failed')&&once===1&&wished===1&&take('/start').length===1&&text.length>40&&text.includes(note)&&!text.includes('image_pull_failed'),codes,once,wished,text,note,gone,back};
	}`)

	step("a container that does not fit asks once; not now leaves a quiet notice with a button", `async()=>{
		Object.assign(box,{state:'network',loads:0,jobs:0});sent=[];
		const reading=CodeStudioApp.api.files('/workspace').then(()=>'',e=>e.code);
		const dialog=await csWait(()=>document.querySelector('.cs-ask'),4000);
		const facts=dialog.querySelectorAll('.cs-ask-list li').length, words=dialog.textContent;
		dialog.querySelector('[data-choice="cancel"]').click();
		const code=await reading;
		await CodeStudioApp.api.files('/workspace').catch(()=>{});await CodeStudioApp.api.file('/workspace/main.go').catch(()=>{});
		await new Promise(r=>setTimeout(r,200));
		const quiet=!document.querySelector('.cs-ask')&&banner()==='info';
		press('replace');
		(await csWait(()=>document.querySelector('.cs-ask [data-choice="replace"]'),4000)).click();
		await csWait(()=>!banner()&&box.state==='running',9000);
		const starts=take('/start').map(r=>!!(r.body&&r.body.replace)).join();
		return {ok:facts===3&&words.includes('/workspace')&&code==='container_replace_needed'&&quiet&&starts==='false,false,true',facts,code,quiet,starts};
	}`)

	step("two windows that open meanwhile share the start, and settings work before it is there", `async()=>{
		Object.assign(box,{state:'missing',loads:3,jobs:0,job:null});sent=[];
		window.first=csState();
		codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
		await csWait(()=>csState()!==first&&csRoot(),9000);
		codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
		await csWait(()=>CodeStudioApp.instances.size===3,9000);
		const root=[...CodeStudioApp.instances.values()].at(-1).root;
		const page=await csWait(()=>root.querySelector('.cs-container-page'),9000);
		const says=page.textContent;
		page.querySelector('[data-container-action="settings"]').click();
		await csWait(()=>root.querySelector('.cs-editor > .cs-kind'),4000);
		const above=!csShown(root.querySelector('[data-editor-cover]'));
		await csWait(()=>[...CodeStudioApp.instances.values()].every(s=>s.booted&&s.terminalSessions[0]?.status==='open'),20000);
		const starts=take('/start').length;
		return {ok:says.length>40&&above&&starts<=2&&box.jobs===1,says,above,starts,jobs:box.jobs};
	}`)

	// In the first round the window leaves before the server has refused the request, in the second one while it waits.
	step("a workspace that changes meanwhile repeats nothing in the wrong one", `async()=>{
		[...CodeStudioApp.instances.keys()].slice(1).forEach(id=>codeStudioTest.closeWindow(id));
		await csWait(()=>CodeStudioApp.instances.size===1,4000);
		const id=first.windowId, rounds=[];
		for(const wait of [0,400]){
			Object.assign(box,{state:'missing',loads:3,jobs:0});sent=[];
			const lost=CodeStudioApp.api.deletePath('/workspace/README.md').then(()=>'',e=>e.code);
			if(wait)await new Promise(r=>setTimeout(r,wait));
			const moved=await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:remote}],id);
			const code=await lost, soon=box.state==='missing';
			await CodeStudioApp.command('switchWorkspace',['local'],id);
			await csWait(()=>box.state==='running'&&first.booted&&first.workspaceId==='local',20000);
			const deletes=take('/file?').filter(r=>r.method==='DELETE').length;
			const there=await CodeStudioApp.api.file('/workspace/README.md').then(()=>true,()=>false);
			rounds.push({ok:moved&&code==='workspace_changed'&&soon&&deletes===1&&there&&box.jobs===1,moved,code,soon,deletes,there,jobs:box.jobs});
		}
		return {ok:rounds.every(r=>r.ok),rounds};
	}`)

	step("a connection that is refused asks why", `async()=>{
		Object.assign(box,{state:'stopped',loads:0,jobs:0});sent=[];
		const Real=window.WebSocket;let refused=0;
		window.WebSocket=class extends Real{constructor(url){super(box.state==='running'?url:url.replace('/terminal','/refused'));if(box.state!=='running')refused+=1;}};
		CodeStudioApp.command('new-terminal',[],first.windowId);
		await csWait(()=>refused&&box.state==='running'&&first.terminalSessions.every(s=>s.status==='open'),15000);
		window.WebSocket=Real;
		return {ok:take('/start').length===1&&refused===1,refused};
	}`)

	step("a language server waits for the container and comes back with it", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await csWait(()=>first.lsp?.connections.go?.state==='ready',9000);
		const Real=window.WebSocket, dials=[];
		window.WebSocket=class extends Real{constructor(url){super(box.state==='running'?url:url.replace('/lsp','/refused'));if(String(url).includes('/lsp'))dials.push(box.state);}};
		// Whoever asks for a file would bring the container back at once, so its start fails for now.
		Object.assign(box,{state:'stopped',loads:0,jobs:0,fail:'image_pull_failed'});sent=[];
		const conn=first.lsp.connections.go;conn.socket.close(3001,'gone');
		await csWait(()=>conn.cause==='container',9000);
		// Three tries would have been made by then.
		await new Promise(r=>setTimeout(r,8500));
		const quiet=!dials.length&&!conn.retryTimer, state=conn.state;
		await CodeStudioApp.api.files('/workspace').catch(()=>{});await csWait(()=>banner()==='danger',4000);
		const starts=take('/start').length;
		box.fail=null;press('again');
		await csWait(()=>first.lsp.connections.go.state==='ready',9000);
		window.WebSocket=Real;
		return {ok:starts===1&&quiet&&state==='disconnected'&&dials.join()==='running'&&!first.lsp.connections.go.cause,starts,quiet,state,dials};
	}`)

	step("a read-only desktop names who can help", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		Object.assign(box,{state:'workspace_folder',loads:0,jobs:0});sent=[];
		const code=await CodeStudioApp.api.files('/workspace').then(()=>'',e=>e.code);
		await csWait(()=>banner()==='warning',4000);
		const asked=!!document.querySelector('.cs-ask'), text=csRoot().querySelector('[data-ws-banner]').textContent;
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		// The browser reports refused requests and sockets by itself.
		const errors=fixtureErrors.filter(e=>!/status of 409|WebSocket/.test(e));
		return {ok:code==='container_replace_needed'&&!asked&&/administrator/i.test(text)&&!take('/start').some(r=>r.body)&&!errors.length,code,asked,text,errors};
	}`)
}
