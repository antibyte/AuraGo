package ui

import (
	"os"
	"testing"
)

// TestCodeStudioGitOperationsBrowser merges, rebases, picks and reverts like a user: the question before, several commits in a
// row, conflicts and what follows them, the side of a merge commit, files that are in the way, and a desktop where nothing may
// be changed. The repository is testdata/code-studio-history-lab.js; lab.outcomes says what the next requests come to.
func TestCodeStudioGitOperationsBrowser(t *testing.T) {
	d := openCodeStudioGitLab(t)

	d.step("the history of one branch is asked for by its name, and a branch that is gone says so", `async()=>{
        const before=lab.sent.length;
        csInner('setGitHistoryFilter')({branch:'main'});
        await lab.wait('the branch',()=>lab.row('main3')&&!lab.row('map3'));await lab.still();
        const asked=lab.sent.slice(before).filter(item=>item.route==='git/graph').map(item=>item.query.get('branch')+' '+item.query.get('scope'));
        const at=lab.refs.findIndex(ref=>ref.name==='main'), [gone]=lab.refs.splice(at,1);
        csInner('loadGitHistory')();const button=await lab.wait('the way back',()=>lab.history().gone&&lab.get('[data-git-history-note] button'));
        lab.refs.splice(at,0,gone);button.click();
        await lab.wait('all commits',()=>lab.row('map3')&&lab.row('main3'));await lab.still();
        return {ok:asked.length>0&&asked.every(item=>item==='main null')&&!lab.history().filter.branch,asked};
    }`)

	d.step("a clone without its older commits says so and loads them", `async()=>{
        lab.shallow=true;csInner('loadGitHistory')();
        await lab.wait('that it is known',()=>lab.history().shallow);await lab.still();
        const box=lab.get('[data-git-history-scroll]');
        const button=await lab.wait('the button at the end',()=>{box.scrollTop=box.scrollHeight;return !lab.history().loading&&lab.get('[data-git-history-note] button');});
        const says=lab.get('[data-git-history-note]').textContent;button.click();
        await lab.wait('the request',()=>lab.posts('git/fetch').length);await lab.free();await lab.still();
        lab.run('git-history-head');await lab.wait('the first row',()=>lab.row('map3'));
        return {ok:lab.posts('git/fetch')[0].unshallow===true&&!lab.history().shallow&&says.includes(lab.word('gitShallow','This copy only has the newest commits. The older ones are on the server.')),says,posts:lab.posts('git/fetch')};
    }`)

	d.step("three chosen commits are picked from the oldest on, each on the one before", `async()=>{
        await lab.choose(['main3','fix1']);
        const count=lab.get('[data-view-action="history-chosen"]')?.textContent;
        lab.run('git-cherry-pick');const says=await lab.question();
        await lab.press('go');
        await lab.wait('both',()=>lab.ops().length===2);await lab.wait('the notice',()=>lab.notice().includes(lab.counted('gitPickDone',['','','{{count}} commits taken over'],2)));await lab.free();
        const [first,second]=lab.ops();
        return {ok:/2/.test(count)&&says.includes('fix1')&&says.indexOf('fix1')<says.indexOf('main3')&&first.hash===lab.at('fix1')&&second.hash===lab.at('main3')&&first.head===lab.at('map3')&&second.head===lab.commits[1].hash
            &&!lab.notes().trim()&&!lab.history().chosen?.size,count,says,ops:lab.ops(),notes:lab.notes()};
    }`)

	d.step("the way back is offered until another commit follows", `async()=>{
        const offered=lab.back();
        lab.commitElsewhere('Made in the terminal');lab.run('git-refresh');
        await lab.wait('that the offer is gone',()=>!lab.back());await lab.free();
        return {ok:offered};
    }`)

	d.step("a conflict in the middle waits, and going on does the commits that follow", `async()=>{
        lab.sent.length=0;lab.outcomes.push({conflicts:['src/a.txt','src/b.txt']});
        await lab.choose(['old3','old1','old2']);
        lab.run('git-revert');const says=await lab.question();await lab.press('go');
        await lab.wait('the banner',()=>lab.notes().includes(lab.word('gitManyConflicts','{{count}} files still have conflicts.',{count:2})));await lab.free();
        const banner=lab.notes(), only=lab.ops().length;
        lab.run('git-continue');await csFrame();const early=lab.ops().length;
        lab.changes=[{path:'src/a.txt',index:'M',worktree:' '},{path:'src/b.txt',index:'M',worktree:' '}];lab.run('git-refresh');
        await lab.wait('that all are resolved',()=>lab.notes().includes(lab.word('gitNoConflict','There are no conflicts left.')));await lab.free();
        await lab.press('continue');
        await lab.wait('the other commits',()=>lab.ops().length===4);await lab.wait('the notice',()=>lab.notice().includes(lab.counted('gitRevertDone',['','','{{count}} commits taken back'],3)));await lab.free();
        const ops=lab.ops();
        return {ok:says.indexOf('old1')<says.indexOf('old2')&&says.indexOf('old2')<says.indexOf('old3')&&banner.includes(lab.counted('gitStepsFollow',['','','After it {{count}} more commits follow.'],2))&&only===1&&early===1
            &&ops.map(op=>op.action).join()==='start,continue,start,start'&&ops.filter(op=>op.hash).map(op=>op.hash).join()===['old1','old2','old3'].map(lab.at).join()&&!lab.notes().trim(),says,banner,only,early,ops,notes:lab.notes()};
    }`)

	d.step("giving up asks first, and a conflict that is left out goes on with the next commit", `async()=>{
        lab.sent.length=0;lab.changes=[];lab.outcomes.push({conflicts:['src/a.txt']},{conflicts:['src/b.txt']});
        await lab.choose(['old5','old6']);
        lab.run('git-revert');await lab.question();await lab.press('go');
        await lab.wait('the first conflict',()=>lab.operation&&lab.notes().includes(lab.counted('gitStepsFollow',['After it 1 more commit follows.','',''],1)));await lab.free();
        await lab.press('skip');await lab.wait('the question',()=>document.querySelector('[data-confirm]'));await lab.press('yes');
        await lab.wait('the second conflict',()=>lab.ops().length===3&&lab.operation&&!lab.notes().includes(lab.counted('gitStepsFollow',['After it 1 more commit follows.','',''],1)));await lab.free();
        const skip=!!lab.get('[data-git-do="skip"]');
        await lab.press('abort');await lab.wait('the question',()=>document.querySelector('[data-confirm]'));
        const waits=lab.ops().length;
        await lab.press('yes');
        await lab.wait('the end',()=>!lab.operation&&!lab.notes().trim());await lab.free();
        return {ok:waits===3&&!skip&&lab.ops().map(op=>op.action).join()==='start,skip,start,abort',ops:lab.ops(),skip,notes:lab.notes()};
    }`)

	d.step("a merge commit asks in words which side it is about", `async()=>{
        lab.sent.length=0;await lab.choose(['main2']);lab.run('git-revert');
        const says=await lab.question();
        const names=[...document.querySelectorAll('.cs-modal [data-choice]')].map(button=>button.textContent.trim());
        await lab.press('side');await lab.wait('the request',()=>lab.ops().length);await lab.free();
        return {ok:lab.ops()[0].parent===1&&!/parent|\b1\b/i.test(names.join(' '))&&names.length===3&&says.includes('fix1')&&says.includes('old0'),says,names,ops:lab.ops()};
    }`)

	d.step("files in the way are named, and only those that a stash takes along offer one", `async()=>{
        lab.sent.length=0;lab.changes=[{path:'src/open.txt',index:' ',worktree:'M'}];lab.run('git-refresh');await lab.wait('the change',()=>csState().gitChanges.length===1);await lab.free();
        const refuse=paths=>lab.outcomes.push({refuse:'git_would_overwrite',more:{files:{count:paths.length,paths}}});
        refuse(['src/open.txt','build/secret.cfg']);
        await lab.choose(['old8']);lab.run('git-cherry-pick');if(await lab.wait('a question or the answer',()=>lab.asked()||lab.ops().length)&&lab.asked())await lab.press('go');
        await lab.wait('the note',()=>lab.notes().includes(lab.counted('gitInTheWay',['','','{{count}} files are in the way'],2)));await lab.free();
        const both=lab.notes(), names=lab.all('[data-git-note-file]').map(file=>file.textContent), stash=!!lab.get('[data-git-do="stash"]');
        refuse(['src/open.txt']);await lab.press('again');
        await lab.wait('one file',()=>lab.notes().includes(lab.counted('gitInTheWay',['1 file is in the way','',''],1)));await lab.free();
        const again=lab.ops().length, offered=!!lab.get('[data-git-do="stash"]');
        lab.changes=[];lab.run('git-refresh');await lab.free();
        return {ok:names.length===2&&names[1].includes('secret.cfg')&&!stash&&offered&&again===2&&lab.ops()[1].hash===lab.ops()[0].hash,both,names,stash,offered,again};
    }`)

	d.step("nothing to do is an answer and no error", `async()=>{
        lab.sent.length=0;lab.outcomes.push({nothing:true});
        await lab.choose(['old9']);lab.run('git-cherry-pick');if(await lab.wait('a question or the answer',()=>lab.asked()||lab.ops().length)&&lab.asked())await lab.press('go');
        await lab.wait('the answer',()=>lab.ops().length);await lab.free();await lab.wait('the notice',()=>lab.notice());
        return {ok:!lab.get('[data-git-notes] [role="alert"]')&&lab.notice().includes(lab.word('gitNothingToDo','Nothing to do'))&&!lab.back(),notice:lab.notice(),notes:lab.notes()};
    }`)

	d.step("a rebase of commits that a server has warns before it, and goes when it is wanted", `async()=>{
        lab.sent.length=0;lab.refs.push({type:'remote',name:'origin/feature/map',hash:lab.head()});
        lab.run('git-rebase');const item=await lab.wait('the branches',()=>[...document.querySelectorAll('[role="menuitem"]')].find(entry=>entry.textContent.trim()==='main'));item.click();
        const says=await lab.question(), danger=!!document.querySelector('.cs-modal .cs-btn.is-danger');
        const early=lab.ops().length;await lab.press('go');
        await lab.wait('the request',()=>lab.ops().length);await lab.free();
        const {kind,ref,hash}=lab.ops()[0];lab.refs.pop();
        return {ok:danger&&!early&&kind==='rebase'&&ref==='main'&&hash===lab.at('main3')&&says.includes(lab.word('gitRebasePublished','Some of this is already on the server. There it stays as it was, so the next push is refused unless it is forced, and others get these commits twice.')),says,danger,op:lab.ops()[0]};
    }`)

	d.step("an answer that comes after the window went to another workspace says nothing there", `async()=>{
        lab.sent.length=0;document.querySelector('.cs-notice [data-notice-close]')?.click();
        lab.run('git-refresh');await lab.free();await lab.choose(['old11','old12']);
        const gate=lab.hold={method:'POST',route:'git/operation'};gate.open=new Promise(open=>gate.release=open);
        lab.run('git-cherry-pick');await lab.question();await lab.press('go');
        await lab.wait('the request',()=>gate.reached);
        const id=csState().windowId;
        const moved=CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}],id);
        await lab.wait('the other workspace',()=>csState().workspaceId==='ws-1');
        gate.release();await moved;await csFrame();await csFrame();
        const notice=lab.notice(), sent=lab.ops().length;
        await CodeStudioApp.command('switchWorkspace',['local'],id);await lab.wait('the way back',()=>csState().workspaceId==='local'&&csState().gitBranch===lab.branch);
        return {ok:sent===1&&!lab.back()&&!!notice&&!notice.includes(lab.counted('gitPickDone',['','','{{count}} commits taken over'],2))&&!notice.includes(lab.counted('gitPickDone',['1 commit taken over','',''],1)),sent,notice};
    }`)

	d.step("where nothing may be changed the history still reads, and nothing begins", `async()=>{
        await lab.free();lab.sent.length=0;
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));await csFrame();
        lab.run('git-history');await lab.wait('the commits',()=>lab.row('old1'));await lab.still();
        await lab.choose(['old1','old2']);
        lab.row('old1').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:600}));
        const items=await lab.wait('the menu',()=>{const found=[...document.querySelectorAll('[role="menuitem"]')].filter(item=>/Cherry-pick|Revert/.test(item.textContent));return found.length>1&&found;});
        const locked=items.every(item=>item.getAttribute('aria-disabled')==='true'||item.disabled);
        csKey(document.activeElement,{key:'Escape'});
        for(const id of ['git-merge','git-rebase','git-cherry-pick','git-revert','git-continue','git-skip','git-abort'])await lab.run(id);
        await csFrame();const box=lab.asked(), posts=lab.sent.filter(item=>item.method==='POST').length;
        document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
        return {ok:locked&&!box&&!posts,locked,box,posts,items:items.map(item=>item.outerHTML.slice(0,200))};
    }`)

	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// openCodeStudioGitLab shows the Git view and the history of the repository in testdata/code-studio-history-lab.js.
func openCodeStudioGitLab(t *testing.T) codeStudioDockTest {
	t.Helper()
	d := newCodeStudioDock(t)
	source, err := os.ReadFile("testdata/code-studio-history-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	d.page.MustEval(`source=>{(0,eval)(source);}`, string(source))

	d.step("the Git view and the history are there", `async()=>{
        Object.assign(lab,{
            ops:()=>lab.posts('git/operation'), changes:[],
            notes:()=>lab.get('[data-git-notes]').textContent, notice:()=>document.querySelector('.cs-notice')?.textContent||'',
            // Words come from the studio itself: the desktop of this test speaks German where a text is translated.
            word:(key,english,vars)=>csInner('tr')('codeStudio.'+key,english,vars), counted:(key,texts,count)=>csInner('countedText')('codeStudio.'+key,texts,count),
            press:async mark=>{const at={go:'[data-choice="go"]',side:'[data-choice="1"]',yes:'[data-confirm]'}[mark]||'[data-git-do="'+mark+'"]';(await lab.wait('the button '+mark,()=>[...document.querySelectorAll(at)].find(button=>!button.disabled))).click();await csFrame();},
            back:()=>!!document.querySelector('.cs-notice [data-notice-action="way-back"]'),
            choose:async names=>{for(const [index,name] of names.entries())(await lab.wait('the row '+name,()=>lab.row(name))).dispatchEvent(new MouseEvent('click',{bubbles:true,ctrlKey:index>0}));await csFrame();},
            free:()=>lab.wait('that Git is free',()=>!csState().gitReview.busy),
            question:async()=>(await lab.dialog('[data-dialog-title]')).closest('.cs-modal').textContent,
            asked:()=>!!document.querySelector('.cs-modal')
        });
        lab.run('toggleGitPanel');await lab.wait('the old answer',()=>csState().gitIsRepo!==null||csState().gitReview.error);
        lab.run('git-refresh');await lab.wait('the repository',()=>csState().gitIsRepo===true&&csState().gitBranch===lab.branch);
        lab.run('git-history');await lab.wait('the commits',()=>lab.row('map3'));await lab.still();
        return {ok:true};
    }`)
	return d
}
