package ui

import (
	"os"
	"testing"

	"github.com/go-rod/rod"
)

// codeStudioStep runs one step of a test and goes on after a failure, so that every step says for itself what is wrong.
func codeStudioStep(t *testing.T, page *rod.Page) func(name, js string) {
	return func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors.splice(0))`).Str()
		if err != nil {
			t.Errorf("%s: %v; browser errors: %s", name, err, errors)
		} else if !result.Value.Get("ok").Bool() || errors != "[]" {
			t.Errorf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), errors)
		}
	}
}

const codeStudioTwoOpenFiles = `[{path:'src/a.txt',index:' ',worktree:'M'},{path:'src/b.txt',index:' ',worktree:'M'}]`

// openCodeStudioPlaceLab shows the repository of testdata/code-studio-history-lab.js and a second one in the folder lib.
func openCodeStudioPlaceLab(t *testing.T) codeStudioDockTest {
	t.Helper()
	d := openCodeStudioGitLab(t)
	d.backend.mu.Lock()
	d.backend.dirs["/workspace/lib"] = true
	d.backend.files["/workspace/lib/lib.py"] = "print('lib')\n"
	d.backend.mu.Unlock()
	d.page.MustEval(`()=>Object.assign(lab,{
        // Everything as at the beginning: no question, no notice, one branch, no work.
        async begin(changes){
            for(const button of document.querySelectorAll('.cs-modal [data-cancel],.cs-modal [data-choice="cancel"]'))button.click();
            await csFrame();document.querySelector('.cs-notice > .cs-iconbtn')?.click();
            if(csState().workspaceId!=='local')await lab.go('local');
            Object.assign(lab,{sent:[],lost:[],refusals:[],outcomes:[],operation:null,branch:'feature/map',changes:changes||[],others:[]});
            lab.run('showView','git');await lab.look();
            await lab.wait('the changes',()=>csState().gitBranch===lab.branch&&csState().gitChanges.length===lab.changes.length);
        },
        async go(id){
            await CodeStudioApp.command('switchWorkspace',id==='local'?['local']:[id,{connected:true,workspace:{id,kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}],csState().windowId);
            await lab.wait('the workspace '+id,()=>csState().workspaceId===id);
        },
        act:async(path,what)=>(await lab.wait(what+' at '+path,()=>lab.get('[data-git-file="'+path+'"] [data-git-'+what+']'))).click(),
        confirm:()=>[...document.querySelectorAll('.cs-modal [data-confirm],.cs-modal [data-choice="go"]')].at(-1),
        says:(key,english,vars)=>(lab.notice()+' '+lab.notes()).includes(lab.word(key,english,vars)),
        async merge(){lab.run('git-merge');(await lab.wait('the branches',()=>[...document.querySelectorAll('[role="menuitem"]')].find(entry=>entry.textContent.trim()==='main'))).click();return lab.question();}
    })`)
	d.step = codeStudioStep(t, d.page)
	return d
}

// TestCodeStudioGitKeepsToItsPlaceBrowser answers Git's questions after something has changed since they were asked: the
// workspace, the repository, the branch. Nothing may be done to anything else than what the question was about, and the user
// reads why.
func TestCodeStudioGitKeepsToItsPlaceBrowser(t *testing.T) {
	step := openCodeStudioPlaceLab(t).step

	step("a question goes with the workspace it was asked in", `async()=>{
        await lab.begin(`+codeStudioTwoOpenFiles+`);
        await lab.act('src/a.txt','discard');await lab.dialog('[data-confirm]');
        await lab.go('ws-1');await csFrame();
        const left=lab.confirm();if(left)left.click();
        await new Promise(resolve=>setTimeout(resolve,600));
        const sent=lab.posts('git/discard').length;
        return {ok:!left&&!sent&&lab.says('questionGivenUp','The question was closed, and nothing was changed'),left:!!left,sent,notice:lab.notice()};
    }`)

	step("a merge is for the branch that the question named", `async()=>{
        await lab.begin();
        const says=await lab.merge();
        lab.refs.push({type:'branch',name:'elsewhere',hash:lab.head()});lab.branch='elsewhere';const before=lab.head();
        lab.confirm().click();
        await lab.wait('the request',()=>lab.ops().length);await lab.free();await lab.wait('a word about it',()=>lab.notice()||lab.notes().trim());
        const got={head:lab.head()===before,branch:lab.ops()[0].branch,said:lab.says('nothingChanged','Nothing was changed'),names:lab.notice().includes('elsewhere')&&lab.notice().includes('feature/map'),notice:lab.notice()};
        lab.branch='feature/map';lab.refs.pop();
        return {ok:got.head&&got.branch==='feature/map'&&got.said&&got.names&&says.includes('main'),...got};
    }`)

	step("the commits that follow a conflict stay with their branch, and say which one that is", `async()=>{
        await lab.begin();lab.outcomes.push({conflicts:['src/a.txt']});
        lab.run('git-history');await lab.wait('the commits',()=>lab.row('map3'));await lab.still();
        await lab.choose(['old1','old2']);lab.run('git-revert');await lab.question();await lab.press('go');
        await lab.wait('the conflict',()=>lab.operation);await lab.free();
        // The first one is ended in the terminal, and there the branch is changed as well.
        lab.operation=null;lab.changes=[];lab.commitElsewhere('Ended in the terminal');
        lab.refs.push({type:'branch',name:'elsewhere',hash:lab.head()});lab.branch='elsewhere';await lab.look();
        const starts=()=>lab.ops().filter(op=>op.action==='start').length;
        const notes=lab.notes(), goOn=lab.get('[data-git-do="continue"]');
        if(goOn){goOn.click();await new Promise(resolve=>setTimeout(resolve,600));}
        const got={starts:starts(),goOn:!!goOn,names:notes.includes('feature/map'),notes};
        lab.branch='feature/map';lab.refs.pop();await lab.look();
        const back=[...lab.all('[data-git-notes] button')].map(button=>button.dataset.gitDo);
        lab.get('[data-git-do="abort"]')?.click();await lab.wait('that they are left out',()=>!lab.notes().trim());
        return {ok:got.starts===1&&got.names&&back.length>1,...got,back};
    }`)

	step("the view stays in the repository where something was just done", `async()=>{
        await lab.begin();lab.others=['lib'];
        await CodeStudioApp.openFile('/workspace/lib/lib.py',true);
        lab.run('git-refresh');
        const chooser=await lab.wait('the choice of repositories',()=>{const button=lab.get('[data-git-repository]');return button&&!button.disabled&&button;});
        if(csState().gitRepository!==''){chooser.click();const chosen=()=>csState().gitRepository===''||lab.wait('it',()=>csState().gitRepository==='',3000).catch(()=>false);(await lab.wait('the folder itself',()=>[...document.querySelectorAll('[role^="menuitem"]')].find(item=>!item.textContent.includes('lib')))).click();if(!await chosen())return {ok:false,chosen:false,now:csState().gitRepository};}
        await lab.wait('its answer',()=>csState().gitIsRepo===true);await lab.free();
        lab.outcomes.push({conflicts:['src/a.txt']});await lab.merge();lab.confirm().click();
        await lab.wait('the conflict',()=>lab.operation);await lab.free();await new Promise(resolve=>setTimeout(resolve,900));
        const after=csState().gitRepository, waits=lab.notes();
        // Some time later the user opens a file of the other one.
        lab.operation=null;lab.changes=[];await lab.look();csState().gitReview.acted=0;
        await CodeStudioApp.openFile('/workspace/main.go',true);await CodeStudioApp.openFile('/workspace/lib/lib.py',true);
        const follows=await lab.wait('that it follows an opened file',()=>csState().gitRepository==='lib'||csState().gitRepository==='/workspace/lib').catch(()=>false);
        return {ok:after===''&&!!waits.trim()&&!!follows,after,waits,follows:!!follows,now:csState().gitRepository};
    }`)
}

// TestCodeStudioGitSaysWhatIsTrueBrowser commits, discards and takes back while the list of files changes or an answer of the
// server gets lost on the way.
func TestCodeStudioGitSaysWhatIsTrueBrowser(t *testing.T) {
	step := openCodeStudioPlaceLab(t).step

	step("a commit of all takes the files that the question named", `async()=>{
        await lab.begin(`+codeStudioTwoOpenFiles+`);
        lab.type(lab.get('[data-git-commit-msg]'),'Only what I saw');await csFrame();
        lab.get('[data-git-commit]').click();await lab.wait('the question',lab.confirm);
        lab.changes=[...lab.changes,{path:'secret.txt',index:'?',worktree:'?'}];
        lab.confirm().click();
        await lab.wait('the commit',()=>lab.posts('git/commit').length&&lab.get('[data-git-commit-msg]').value==='');await lab.free();await csFrame();
        const [sent]=lab.posts('git/commit'), left=lab.changes.map(item=>item.path).join();
        return {ok:left==='secret.txt'&&!sent.add_all&&sent.paths?.join()==='src/a.txt,src/b.txt'&&sent.branch==='feature/map'&&lab.notice().includes('secret.txt'),sent,left,notice:lab.notice()};
    }`)

	step("a commit whose answer got lost is said to be there", `async()=>{
        await lab.begin([{path:'src/a.txt',index:'M',worktree:' '}]);
        lab.type(lab.get('[data-git-commit-msg]'),'It arrived');await csFrame();
        lab.lost.push({route:'git/commit',done:true});lab.get('[data-git-commit]').click();
        await lab.wait('the commit',()=>lab.posts('git/commit').length);await lab.wait('what is said',()=>lab.get('[data-git-commit-msg]').value===''||lab.notice()||lab.notes().trim());await lab.free();
        const got={notice:lab.notice(),notes:lab.notes(),box:lab.get('[data-git-commit-msg]').value,commits:lab.posts('git/commit').length};
        lab.type(lab.get('[data-git-commit-msg]'),'');
        return {ok:got.commits===1&&got.box===''&&!lab.get('[data-git-notes] [role="alert"]')&&!got.notes.trim(),...got};
    }`)

	step("after a lost answer the list is read again, and nothing is claimed that did not happen", `async()=>{
        await lab.begin(`+codeStudioTwoOpenFiles+`);
        lab.lost.push({route:'git/discard',done:false});await lab.act('src/a.txt','discard');(await lab.wait('the question',lab.confirm)).click();
        await lab.wait('the request',()=>lab.posts('git/discard').length);await lab.free();
        await lab.wait('what is said',()=>lab.notes().trim());const nothing=lab.says('gitLostNothing','The list was read again: nothing has changed.');
        await lab.begin(`+codeStudioTwoOpenFiles+`);
        lab.lost.push({route:'git/discard',done:true});await lab.act('src/a.txt','discard');(await lab.wait('the question',lab.confirm)).click();
        await lab.wait('the request',()=>lab.posts('git/discard').length);await lab.free();await lab.wait('what is said',()=>lab.notice()||lab.notes().trim());
        const done=lab.notice().includes(lab.word('gitDiscarded','Discarded: {{names}}',{names:'a.txt'}));
        return {ok:nothing&&done&&!lab.notes().trim(),nothing,done,notice:lab.notice(),notes:lab.notes()};
    }`)

	step("taking back the last commit is for the branch that is shown", `async()=>{
        await lab.begin();lab.commitElsewhere('Only here');await lab.look();
        const top=lab.commits[0].hash;
        await lab.wait('that it can be taken back',()=>{lab.run('git-undo-commit');return lab.posts('git/undo-commit').length||lab.asked();});
        if(lab.asked())lab.confirm().click();
        await lab.wait('the request',()=>lab.posts('git/undo-commit').length);await lab.free();
        const [sent]=lab.posts('git/undo-commit');
        return {ok:sent.branch==='feature/map'&&sent.head===top,sent};
    }`)
}

// TestCodeStudioFilesKeepToTheirPlaceBrowser changes files between the moment something was worked out for them and the moment
// it is done, takes files away under open tabs, and loses the answers of the server. The files are testdata/code-studio-files-lab.js.
func TestCodeStudioFilesKeepToTheirPlaceBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	source, err := os.ReadFile("testdata/code-studio-files-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`source=>{(0,eval)(source);}`, string(source))
	step := codeStudioStep(t, page)
	page.MustEval(`async()=>{
        const at=(line,from,to,newText)=>({range:{start:{line,character:from},end:{line,character:to}},newText});
        Object.assign(lab,{
            // As a language server answers it: the name "store" of two files.
            rename:()=>({changes:{'file:///workspace/internal/store/store.go':[at(0,8,13,'depot')],'file:///workspace/internal/store/store_test.go':[at(0,8,13,'depot')]}}),
            says:(key,english)=>[...document.querySelectorAll('.cs-notice,.cs-modal,.cs-doc-notice')].map(box=>box.textContent).join(' ').includes(lab.word('codeStudio.'+key,english)),
            tab:name=>csState().openTabs.find(tab=>tab.path==='/workspace/'+name),
            rest:()=>new Promise(resolve=>setTimeout(resolve,600))
        });
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the tree',()=>lab.row('go.mod'));
    }`)

	step("a rename writes nothing when one of its files has changed since, and is worked out again", `async()=>{
        const files=['internal/store/store.go','internal/store/store_test.go'], put=(name,text)=>lab.trees.local.files.set('/workspace/'+name,text);
        const old=files.map(name=>lab.text(name));let again=0;
        const apply=()=>csInner('lspActApplyWorkspaceEdit')(csState(),lab.rename(),{mode:'rename',title:'depot',again:()=>{again+=1;apply();}});
        apply();const button=await lab.wait('the preview',()=>document.querySelector('[data-lsp-apply]'));
        await lab.rest();put(files[1],'// A line above it.\n'+old[1]);lab.take('PUT','file');button.click();
        await lab.wait('what comes of it',()=>document.querySelector('[data-lsp-again],[data-lsp-close]')||!document.querySelector('.cs-modal'));await lab.rest();
        const wrote=lab.take('PUT','file').map(item=>item.body.path), named=document.querySelector('.cs-lsp-dialog .is-moved .cs-lsp-dialog-path')?.textContent||'', texts=files.map(name=>lab.text(name));
        put(files[1],old[1]);
        const repeat=document.querySelector('[data-lsp-again]');
        if(repeat){repeat.click();(await lab.wait('the new preview',()=>document.querySelector('[data-lsp-apply]'))).click();await lab.wait('its end',()=>!document.querySelector('.cs-modal'));}
        else document.querySelector('[data-lsp-close]')?.click();
        const all=files.every(name=>lab.text(name).startsWith('package depot'));
        files.forEach((name,index)=>put(name,old[index]));
        return {ok:!wrote.length&&texts[0]===old[0]&&named.includes('store_test.go')&&again===1&&all,wrote,named,again,all,texts};
    }`)

	step("a tab that nobody typed in is not unsaved because its file has gone", `async()=>{
        await CodeStudioApp.openFile('/workspace/docs/guide.md',true);
        lab.trees.local.files.delete('/workspace/docs/guide.md');CodeStudioApp.command('refresh',[],csState().windowId);
        await lab.wait('that the tab knows',()=>csRoot().querySelector('.cs-doc-notice'));lab.take('PUT','file');
        const unsaved=lab.tab('docs/guide.md').modified, said=lab.says('fileGoneTitle','guide.md');
        CodeStudioApp.command('save-all',[],csState().windowId);await lab.rest();
        const wrote=lab.take('PUT','file').length, asks=!!document.querySelector('.cs-modal');
        document.querySelector('.cs-modal [data-cancel],.cs-modal [data-choice="cancel"]')?.click();await csFrame();
        CodeStudioApp.command('close-tab',[],csState().windowId);await lab.rest();
        const asked=!!document.querySelector('.cs-modal'), left=!!lab.tab('docs/guide.md');
        return {ok:!unsaved&&!wrote&&!asks&&!asked&&!left,unsaved,wrote,asks,asked,left,said};
    }`)

	step("a move whose answer got lost is looked up, and can be undone", `async()=>{
        await CodeStudioApp.command('refresh',[],csState().windowId);
        lab.lost.push('PATCH file');
        lab.key('README.md',{key:'x',ctrlKey:true});await csFrame();lab.key('docs',{key:'v',ctrlKey:true});
        const notice=await lab.notice();const says=notice.textContent;
        const there=lab.text('docs/README.md')!==undefined&&lab.text('README.md')===undefined;
        const undo=notice.querySelector('.cs-btn');if(undo)undo.click();
        const back=await lab.wait('the way back',()=>lab.text('README.md')!==undefined).catch(()=>false);
        return {ok:there&&!!undo&&back&&!says.includes(lab.word('codeStudio.nothingMoved','Nothing was moved')),there,undo:!!undo,back:!!back,says};
    }`)
}
