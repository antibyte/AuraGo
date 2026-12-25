package ui

import "testing"

// Plan C smoke: the workspace UI against a page-side stub of the plan A workspace API. The chip opens the menu, the
// connect dialog trusts an unknown host key through POST /remote/trust, browses and opens a folder; afterwards scoped requests and the terminal
// socket carry the workspace, the subtitle and terminal tab show user@host, git is gated, a lost connection shows the
// banner and keeps a failed save dirty, and switching back with a dirty tab asks first.
func TestDesktopCodeStudioWorkspaceBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	errs := func() string { return page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str() }
	run := func(name, js string) {
		t.Helper()
		if _, err := page.Eval(js); err != nil {
			t.Fatalf("%s: %v; state: %s; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify({ws:csState()&&csState().workspaceId,status:csState()&&csState().workspaceStatus,requests:window.wsStub?wsStub.requests.slice(-8):[]})`).Str(), errs())
		}
	}

	run("boot and stub", `async()=>{
		await csWait(()=>csRoot()&&csRoot().querySelectorAll('.cs-tree-item').length>0,20000);
		const stub=window.wsStub={offline:false,trusted:false,workspaces:[],requests:[],toasts:[],created:null};
		const json=(status,body)=>Promise.resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));
		const real=window.fetch.bind(window);
		window.fetch=(input,init)=>{
			const url=String(input),opts=init||{},headers=opts.headers||{},ws=headers['X-Code-Studio-Workspace']||'';
			stub.requests.push({url,method:opts.method||'GET',ws});
			const path=url.split('?')[0],q=new URLSearchParams(url.split('?')[1]||'');
			if(path==='/api/code-studio/remote/devices')return json(200,{devices:[{id:'dev-1',name:'Build box',host:'10.0.0.5',port:22,username:'dev'}]});
			if(path==='/api/code-studio/remote/trust'&&opts.method==='POST'){const t=JSON.parse(opts.body);if(t.device_id!=='dev-1'||t.fingerprint!=='SHA256:fixture')return json(409,{code:'host_key_mismatch',error:'mismatch'});stub.trusted=true;stub.trustCalls=(stub.trustCalls||0)+1;return json(200,{status:'ok'});}
			if(path==='/api/code-studio/remote/browse'){
				if(!stub.trusted)return json(409,{code:'unknown_host_key',error:'unknown host key',host:'10.0.0.5',key_type:'ssh-ed25519',fingerprint:'SHA256:fixture'});
				stub.trusted=true;
				const p=q.get('path')||'/home/dev';
				return json(200,{path:p,entries:p==='/home/dev'?[{name:'notes.txt',type:'file'},{name:'.cache',type:'directory'},{name:'proj',type:'directory',is_git:true}]:[{name:'src',type:'directory'}]});
			}
			if(path==='/api/code-studio/workspaces'&&opts.method==='POST'){
				const body=JSON.parse(opts.body);stub.created=body;
				const w={id:'ws-1',kind:'ssh',device_id:body.device_id,device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:body.root,label:'',last_used_at:new Date().toISOString(),capabilities:{git:false,grep:true,lsp:{go:false,python:false,typescript:false,cpp:false}}};
				stub.workspaces=[w];return json(200,{workspace:w});
			}
			if(path==='/api/code-studio/workspaces')return json(200,{workspaces:[{id:'local',kind:'local'}].concat(stub.workspaces)});
			if(/^\/api\/code-studio\/workspaces\/[^/]+\/connect$/.test(path))return stub.offline?json(502,{code:'ssh_unavailable',error:'connection refused'}):json(200,{workspace:stub.workspaces[0]});
			if(stub.gone&&ws==='ws-1')return json(404,{code:'workspace_not_found',error:'workspace not found'});
			if(stub.offline&&ws==='ws-1')return json(502,{code:'ssh_unavailable',error:'connection lost'});
			// The remote folder has no name of its own, so the window shows the name of the folder.
			if(ws==='ws-1'&&path==='/api/code-studio/file'&&/\/(package\.json|go\.mod|Cargo\.toml)$/.test(q.get('path')||''))return json(400,{code:'file_not_found',error:'no such file'});
			return real(input,init);
		};
		csState().context.notify=p=>{stub.toasts.push(p);};
		const chip=csRoot().querySelector('[data-status-remote]');
		if(!chip||chip.dataset.remoteState!=='local'||csRoot().querySelector('[data-statusbar] .cs-status-item')!==chip)throw new Error('local chip is not first');
		if(!csShown(csDeck().querySelector('[data-ws-switcher]')))throw new Error('switcher missing');
		return true;
	}`)

	run("menu keyboard", `async()=>{
		const chip=csRoot().querySelector('[data-status-remote]');
		chip.focus();csKey(chip,{key:'Enter'});chip.click();
		const menu=await csWait(()=>document.querySelector('.cs-ws-menu'),3000);
		const active=()=>menu.querySelector('.cs-menu-item.is-active');
		if(!menu.contains(document.activeElement))throw new Error('the menu did not take the keyboard');
		if(active()?.getAttribute('aria-checked')!=='true')throw new Error('opened by keyboard, the menu does not start at the current workspace');
		csKey(document.activeElement,{key:'ArrowDown'});
		if(active()!==csEntry(t('codeStudio.workspaceConnect')))throw new Error('ArrowDown did not reach connect: '+active().textContent);
		csKey(document.activeElement,{key:'Escape'});
		await csWait(()=>!document.querySelector('.cs-ws-menu'),2000);
		await csWait(()=>document.activeElement&&document.activeElement.matches('[data-status-remote]'),2000);
		return true;
	}`)

	run("connect dialog", `async()=>{
		csRoot().querySelector('[data-status-remote]').click();
		(await csWait(()=>csEntry(t('codeStudio.workspaceConnect')),3000)).click();
		const dialog=await csWait(()=>document.querySelector('.cs-wsd[role="dialog"][aria-modal="true"]'),3000);
		const host=await csWait(()=>dialog.querySelector('[data-wsd-host="dev-1"]'),5000);
		if(!host.textContent.includes('dev@10.0.0.5:22'))throw new Error('host address missing');
		if(!dialog.contains(document.activeElement))throw new Error('focus is not inside the dialog');
		const search=dialog.querySelector('[data-wsd-search]');
		search.value='zzz';search.dispatchEvent(new Event('input',{bubbles:true}));
		await csWait(()=>dialog.querySelector('[data-wsd-no-match]'),2000);
		search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
		(await csWait(()=>dialog.querySelector('[data-wsd-host="dev-1"]'),2000)).click();
		const trust=await csWait(()=>dialog.querySelector('[data-wsd-trust]'),5000);
		if(!dialog.querySelector('.cs-wsd-trust').textContent.includes('SHA256:fixture'))throw new Error('fingerprint missing');
		// A quick Enter must not trust a key that nobody has read: the keyboard is in the field that compares it.
		if(document.activeElement!==dialog.querySelector('[data-wsd-compare]'))throw new Error('the comparison is not focused');
		csKey(document.activeElement,{key:'Enter'});
		await new Promise(resolve=>setTimeout(resolve,50));
		if(wsStub.trustCalls)throw new Error('Enter alone trusted the key');
		trust.click();
		const embedHost=dialog.querySelector('[data-wsd-embed]');
		const proj=await csWait(()=>embedHost.querySelector('.vd-file-dialog-row[data-path="/home/dev/proj"]'),5000);
		if(embedHost.hidden)throw new Error('central picker hidden after trust');
		if(!proj.textContent.includes('git'))throw new Error('git badge missing');
		if(!dialog.querySelector('[data-wsd-embed] .vd-file-dialog-row[data-path="/home/dev/notes.txt"]'))throw new Error('files are not listed dimmed');
		proj.click();
		await csWait(()=>dialog.querySelector('[data-wsd-target]').textContent==='dev@10.0.0.5:/home/dev/proj',2000);
		csKey(dialog,{key:'Enter'});
		await csWait(()=>!document.querySelector('.cs-wsd')&&csState().workspaceId==='ws-1',8000);
		if(wsStub.trustCalls!==1)throw new Error('trust endpoint calls '+wsStub.trustCalls);
			if(wsStub.created.root!=='/home/dev/proj'||wsStub.created.trust_host_key!=='SHA256:fixture')throw new Error('create body '+JSON.stringify(wsStub.created));
		return true;
	}`)

	run("remote chrome, requests and sockets", `async()=>{
		await csWait(()=>csRoot().querySelectorAll('.cs-tree-item').length>0&&wsStub.requests.some(r=>r.url.startsWith('/api/code-studio/files')&&r.ws==='ws-1'),8000);
		const chip=csRoot().querySelector('[data-status-remote]'),sw=csDeck().querySelector('[data-ws-switcher]');
		if(chip.dataset.remoteState!=='connected'||!chip.textContent.includes('Build box'))throw new Error('chip '+chip.outerHTML.slice(0,160));
		// The folder gives the name, before and after the project was read: no file in it has one.
		await csWait(()=>csInner('projectsAreRead')(),5000);
		if(sw.textContent.trim()!=='proj'||!sw.title.includes('dev@10.0.0.5'))throw new Error('switcher '+sw.textContent);
		if(csRoot().closest('.vd-window').querySelector('.vd-window-subtitle').textContent!=='dev@10.0.0.5:~/proj')throw new Error('subtitle');
		if(JSON.parse(localStorage.getItem('aurago.codeStudio.workspace.v1')).id!=='ws-1')throw new Error('active workspace not stored');
		if(wsStub.requests.some(r=>r.url.startsWith('/api/code-studio/workspaces')&&r.ws))throw new Error('workspace API must stay unscoped');
		const socket=await csWait(()=>csState().terminalSessions[0]&&csState().terminalSessions[0].ws,5000);
		if(!socket.url.includes('ws=ws-1'))throw new Error('terminal socket '+socket.url);
		if(!csRoot().querySelector('[data-terminal-tab="0"]').textContent.includes('dev@10.0.0.5'))throw new Error('terminal tab label');
		return true;
	}`)

	run("git gated by capabilities", `async()=>{
		csRoot().querySelector('[data-activity="git"]').click();
		const box=await csWait(()=>csRoot().querySelector('[data-ws-git-missing]'),5000);
		if(!box.textContent.includes('dev@10.0.0.5'))throw new Error('host missing in the git empty state');
		if(wsStub.requests.some(r=>r.url.startsWith('/api/code-studio/git/')&&r.ws==='ws-1'))throw new Error('git was called on a host without git');
		csRoot().querySelector('[data-activity="git"]').click();
		return true;
	}`)

	run("offline save keeps the tab dirty, banner reconnects", `async()=>{
		const id=csState().windowId;
		await CodeStudioApp.openFile('/workspace/main.go',true,id);
		await csWait(()=>csState().openTabs.length===1&&csState().openTabs[0].view,8000);
		csState().openTabs[0].view.dispatch({changes:{from:0,insert:'// remote edit\n'}});
		await csWait(()=>csState().openTabs[0].modified,2000);
		wsStub.offline=true;
		await CodeStudioApp.saveCurrentFile(id);
		await csWait(()=>{const b=csRoot().querySelector('[data-ws-banner]');return b&&!b.hidden&&b.dataset.wsBannerState==='lost';},5000);
		if(!csState().openTabs[0].modified)throw new Error('a failed save cleared the dirty flag');
		const notice=await csWait(()=>csRoot().querySelector('[data-editor] .cs-doc-notice'),2000);
		if(!notice.textContent.includes('main.go')||!notice.querySelector('[data-notice="save"]'))throw new Error('the editor does not say that the save failed: '+notice.textContent);
		if(csRoot().querySelector('[data-status-remote]').dataset.remoteState!=='lost')throw new Error('chip not lost');
		wsStub.offline=false;
		const button=csRoot().querySelector('[data-ws-banner-action="reconnect"]');
		if(button)button.click();
		await csWait(()=>csRoot().querySelector('[data-ws-banner]').hidden&&csRoot().querySelector('[data-status-remote]').dataset.remoteState==='connected',12000);
		return true;
	}`)

	run("dirty switch asks first", `async()=>{
		const ask=async()=>{await csFrame();csDeck().querySelector('[data-ws-switcher]').click();(await csWait(()=>document.querySelector('.cs-ws-menu [role="menuitemradio"][aria-checked="false"]'),3000)).click();return csWait(()=>document.querySelector('.cs-ask'),3000);};
		(await ask()).querySelector('[data-choice="cancel"]').click();
		await csWait(()=>!document.querySelector('.cs-ask'),2000);
		if(csState().workspaceId!=='ws-1')throw new Error('cancel switched anyway');
		wsStub.offline=true;
		(await ask()).querySelector('[data-choice="save"]').click();
		const stays=await csWait(()=>csRoot().querySelector('.cs-notice'),8000);
		if(csState().workspaceId!=='ws-1'||!csState().openTabs[0].modified)throw new Error('switched although nothing was saved');
		if(!stays.querySelector('[data-cs-tone="warning"]')||!stays.querySelector('small').textContent)throw new Error('the notice does not say why the workspace stays: '+stays.textContent);
		wsStub.offline=false;
		(await ask()).querySelector('[data-choice="discard"]').click();
		await csWait(()=>csState().workspaceId==='local'&&csRoot().querySelector('[data-status-remote]').dataset.remoteState==='local',8000);
		if(csRoot().querySelector('.cs-notice'))throw new Error('the notice about the old workspace stays');
		const before=wsStub.requests.length;
		await CodeStudioApp.refreshFiles('/workspace',csState().windowId);
		const files=wsStub.requests.slice(before).filter(r=>r.url.startsWith('/api/code-studio/files'));
		if(!files.length||files.some(r=>r.ws))throw new Error('local requests still carry a workspace');
		const sessions=JSON.parse(localStorage.getItem('aurago.codeStudio.workspaceSessions.v1'));
		if(!sessions['ws-1']||!sessions['ws-1'].openTabs.includes('/workspace/main.go'))throw new Error('ws-1 session not kept');
		if(csRoot().closest('.vd-window').querySelector('.vd-window-subtitle').textContent!=='')throw new Error('subtitle not cleared');
		return true;
	}`)

	// The answer is about the folder that is gone, so it has to be read after the window has changed to the container.
	run("a folder that is no longer saved", `async()=>{
		csDeck().querySelector('[data-ws-switcher]').click();
		(await csWait(()=>document.querySelector('.cs-ws-menu [role="menuitemradio"][aria-checked="false"]'),3000)).click();
		await csWait(()=>csState().workspaceId==='ws-1'&&csRoot().querySelector('[data-status-remote]').dataset.remoteState==='connected',8000);
		wsStub.gone=true;
		CodeStudioApp.refreshFiles('/workspace',csState().windowId);
		await csWait(()=>csState().workspaceId==='local',8000);
		const notice=await csWait(()=>csRoot().querySelector('.cs-notice'),8000);
		if(!notice.querySelector('[data-cs-tone="danger"]')||!notice.querySelector('small').textContent)throw new Error('no cause and remedy: '+notice.textContent);
		if(csRoot().querySelectorAll('.cs-notice').length!==1||wsStub.toasts.length)throw new Error('the message came more than once');
		if(csState().workspaces.some(ws=>ws.id==='ws-1'))throw new Error('the folder is still in the list');
		if(fixtureErrors.length)throw new Error('browser errors '+JSON.stringify(fixtureErrors));
		return true;
	}`)
}
