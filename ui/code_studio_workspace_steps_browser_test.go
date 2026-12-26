package ui

import "testing"

// An action of several requests belongs to the window and to the workspace it began in. With a second window open, or after
// the window changed to another workspace in the middle, the same path would be a file on another computer: the action stops,
// says how far it came, and what it did can be undone after switching back.
func TestCodeStudioStepsStayInTheirWorkspaceBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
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

	step("two windows on two workspaces", `async()=>{
        const ready=count=>CodeStudioApp.instances.size===count&&[...CodeStudioApp.instances.values()].every(s=>s.root&&s.root.querySelector('.cs-tree-item')&&s.terminalSessions[0]);
        await csWait(()=>ready(1),20000);
        const before=window.fetch, a=[...CodeStudioApp.instances.values()][0];
        const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}});
        const file=/^\/workspace\/part-\d\.txt$/;
        window.lab={
            a, sent:[], gate:null, changes:[], stashes:[],
            get:s=>a.root.querySelector(s),
            wait:(label,fn)=>csWait(fn,8000).catch(()=>{throw Error('waited in vain for '+label);}),
            type(element,value){element.focus();element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));},
            confirm:async()=>(await lab.wait('a question',()=>document.querySelector('.cs-modal [data-confirm]'))).click(),
            // What was sent under a name since the last look, and to which workspace.
            take(name){const list=lab.sent.filter(r=>r.name===name);lab.sent=lab.sent.filter(r=>r.name!==name);return list;},
            // Holds the next request of a name until release().
            hold(name){const gate={name,reached:false};gate.open=new Promise(resolve=>gate.release=resolve);return lab.gate=gate;},
            go:id=>CodeStudioApp.command('switchWorkspace',id==='local'?['local']:[id,{connected:true,workspace:{id,kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}],a.windowId),
            notice:()=>lab.get('.cs-notice-text')?.textContent||''
        };
        window.fetch=async(url,options)=>{
            const target=new URL(String(url),location.origin), path=target.pathname.replace('/api/code-studio/',''), q=target.searchParams;
            const method=options&&options.method||'GET', body=typeof options?.body==='string'?JSON.parse(options.body):{};
            const name=path==='file'?(file.test(q.get('path')||body.path)?(method==='PUT'?'write':'read'):''):
                path==='search'||path==='history/restore'?path:path.startsWith('git/')?(method==='POST'?path+'!':path):'';
            if(!name&&path!=='history')return before(url,options);
            if(name)lab.sent.push({name,workspace:(options&&options.headers||{})['X-Code-Studio-Workspace']||'local',body});
            if(lab.gate&&lab.gate.name===name&&!lab.gate.reached){lab.gate.reached=true;await lab.gate.open;}
            if(path==='history')return json({status:'ok',enabled:true,versions:[]});
            if(name==='search')return json({status:'ok',results:[0,1,2].map(i=>({path:'/workspace/part-'+i+'.txt',line:1,preview:'alpha beta'}))});
            if(name==='read')return json({status:'ok',content:'alpha beta\n',sha:'before'});
            if(name==='write')return json({status:'ok',sha:'after'});
            if(name==='git/repositories')return json({status:'ok',repositories:[{path:'',branch:'main',head:''}]});
            if(name==='git/status')return json({status:'ok',is_repo:true,branch:'main',changes:lab.changes,log:[{hash:'1',short:'1',author:'Ada',date:'2026-11-20T10:00:00+01:00',message:'Add engine'}],tracking:{remotes:[]}});
            if(name==='git/stash')return json({status:'ok',stashes:lab.stashes});
            if(name==='git/diff')return json({status:'ok',diff:'',truncated:false});
            if(name==='git/graph')return json({status:'ok',commits:[],more:false});
            if(name==='git/discard!'){
                lab.changes=lab.changes.filter(item=>!body.paths.includes(item.path));
                return json({status:'ok',kept:body.paths.slice(0,6).map(path=>({path:'/workspace/'+path,id:'version-'+path,sha:''})),not_kept:{count:0,paths:[]}});
            }
            return json({status:'ok',exit_code:0,output:''});
        };
        // The window that was opened last is the one a request without a window would go to.
        codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
        await csWait(()=>ready(2),20000);
        lab.b=[...CodeStudioApp.instances.values()].find(s=>s!==a);
        lab.b.workspaceId='ws-other';
        return {ok:true};
    }`)

	step("replacing and its undo stay with their window", `async()=>{
        lab.get('[data-activity="search"]').click();
        lab.type(lab.get('[data-search-form]').elements.q,'alpha');
        await lab.wait('the results',()=>lab.a.root.querySelectorAll('.cs-search-result').length===3);
        lab.get('[data-search-replace-toggle]').click();
        lab.type(lab.get('[data-search-replace-input]'),'omega');
        await lab.wait('the button',()=>!lab.get('[data-search-replace-all]').disabled);
        lab.sent=[];
        lab.get('[data-search-replace-all]').click();
        await lab.confirm();
        const undo=await lab.wait('undo',()=>lab.get('[data-notice-action="undo"]'));
        const read=lab.take('read'),written=lab.take('write');
        undo.click();
        await lab.wait('the old texts',()=>lab.sent.filter(r=>r.name==='write').length===3);
        const back=lab.take('write'),all=[...read,...written,...back];
        return {ok:read.length===3&&written.length===3&&all.every(r=>r.workspace==='local')&&back.every(r=>r.body.content==='alpha beta\n'),all:all.map(r=>r.name+' '+r.workspace)};
    }`)

	step("undoing a discard stays with its window", `async()=>{
        lab.changes=Array.from({length:6},(_,i)=>({path:'file-'+i+'.go',index:' ',worktree:'M'}));
        lab.get('[data-activity="git"]').click();
        await lab.wait('the changes',()=>lab.a.root.querySelectorAll('[data-git-file]').length===6&&!lab.a.gitReview.busy);
        lab.get('[data-git-section="changes"] [data-git-discard-all]').click();
        await lab.confirm();
        (await lab.wait('undo',()=>lab.get('[data-notice-action="undo"]'))).click();
        await lab.wait('all versions',()=>lab.sent.filter(r=>r.name==='history/restore').length===6);
        const sent=lab.take('history/restore').map(r=>r.workspace);
        return {ok:sent.every(id=>id==='local'),sent};
    }`)

	step("another workspace stops replacing, and the undo waits", `async()=>{
        lab.get('[data-activity="search"]').click();
        await lab.wait('the button',()=>lab.a.root.querySelectorAll('.cs-replace-match').length===3&&!lab.get('[data-search-replace-all]').disabled);
        lab.sent=[];
        const gate=lab.hold('write');
        lab.get('[data-search-replace-all]').click();
        await lab.confirm();
        await lab.wait('the first file',()=>gate.reached);
        const moved=lab.go('ws-1');
        await lab.wait('the other workspace',()=>lab.a.workspaceId==='ws-1');
        gate.release();
        await moved;
        await lab.wait('the message',()=>/1\D+3/.test(lab.notice()));
        const written=lab.take('write'),read=lab.take('read'),button=!!lab.get('[data-notice-action="undo"]');
        await lab.go('local');
        const undo=await lab.wait('undo after the way back',()=>lab.get('[data-notice-action="undo"]'));
        const text=lab.notice();
        undo.click();
        await lab.wait('the old text',()=>lab.sent.some(r=>r.name==='write'));
        await csFrame();
        const back=lab.take('write');
        return {ok:written.length===1&&read.length===1&&written[0].workspace==='local'&&!button&&/1\D+3/.test(text)&&back.length===1&&back[0].workspace==='local'&&back[0].body.path===written[0].body.path,
            written,read,button,text,back};
    }`)

	// A stash is brought back and then deleted: the second request belongs to the workspace of the first.
	step("another workspace stops deleting a stash", `async()=>{
        lab.changes=[];lab.stashes=[{hash:'aaaa',message:'On main: half',date:'2026-11-20T10:00:00+01:00',ref:'stash@{0}'}];
        lab.get('[data-activity="git"]').click();
        CodeStudioApp.command('git-refresh',[],lab.a.windowId);
        const section=await lab.wait('the section',()=>{const s=lab.get('[data-git-section="stash"]');return s&&!s.hidden&&s;});
        if(section.querySelector('[data-git-section-toggle]').getAttribute('aria-expanded')!=='true')section.querySelector('[data-git-section-toggle]').click();
        const row=await lab.wait('the stash',()=>!lab.a.gitReview.busy&&section.querySelector('[data-git-stash-view]'));
        row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:200,clientY:300}));
        const [,pop]=await lab.wait('its menu',()=>{const items=document.querySelectorAll('.cs-menu-item');return items.length===4&&items;}); // Show, apply and delete, apply, delete
        lab.sent=[];
        const gate=lab.hold('git/stash!');
        pop.click();
        await lab.wait('the first request',()=>gate.reached);
        const moved=lab.go('ws-1');
        await lab.wait('the other workspace',()=>lab.a.workspaceId==='ws-1');
        gate.release();
        await moved;
        await lab.wait('the message',()=>lab.notice());
        const run=lab.take('git/stash!').map(r=>[r.workspace,r.body.action,r.body.hash].join(' '));
        await lab.go('local');
        return {ok:run.join()==='local apply aaaa',run};
    }`)

	step("another workspace stops a long discard", `async()=>{
        lab.changes=Array.from({length:1500},(_,i)=>({path:'data/'+i+'.json',index:' ',worktree:'M'}));lab.stashes=[];
        lab.get('[data-activity="git"]').click();
        CodeStudioApp.command('git-refresh',[],lab.a.windowId);
        await lab.wait('the changes',()=>lab.a.gitChanges.length===1500&&!lab.a.gitReview.busy);
        lab.sent=[];
        const gate=lab.hold('git/discard!');
        lab.get('[data-git-section="changes"] [data-git-discard-all]').click();
        await lab.confirm();
        await lab.wait('the first part',()=>gate.reached);
        const moved=lab.go('ws-1');
        await lab.wait('the other workspace',()=>lab.a.workspaceId==='ws-1');
        gate.release();
        await moved;
        await lab.wait('the message',()=>/1\D?500/.test(lab.notice()));
        const sent=lab.take('git/discard!').map(r=>r.workspace);
        await lab.go('local');
        const undo=await lab.wait('undo after the way back',()=>lab.get('[data-notice-action="undo"]'));
        undo.click();
        await lab.wait('the kept versions',()=>lab.sent.filter(r=>r.name==='history/restore').length===6);
        const back=lab.take('history/restore').map(r=>r.workspace);
        return {ok:sent.join()==='local'&&back.every(id=>id==='local'),sent,back};
    }`)

	step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
