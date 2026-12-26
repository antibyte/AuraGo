package ui

import (
	"os"
	"testing"
)

// TestCodeStudioOneRequestForAChangeBrowser counts what an action asks the server for until everything is quiet. Tree, tabs,
// Git, tasks, search and the list of files all hear of a change through one event, so nothing is asked for twice, and a second
// window on the same workspace asks once more at most and not for what it already knows.
func TestCodeStudioOneRequestForAChangeBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
		if !result.Value.Get("ok").Bool() {
			t.Errorf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	source, err := os.ReadFile("testdata/code-studio-files-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`source=>{(0,eval)(source);}`, string(source))

	step("the tree, an open file and the tasks are there", `async()=>{
        const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        lab.name=item=>[item.method,item.route,item.query,item.body.action||'',item.body.path||'',item.body.new_path||'',item.body.file?.name||'',item.body.paths||'',item.body.id||''].join(' ').trim();
        // Quiet: nothing was asked for longer than the slowest listener waits.
        lab.asked=async action=>{
            lab.sent=[];await action();
            for(let seen=-1;seen!==lab.sent.length;){seen=lab.sent.length;await pause(1200);}
            const names=lab.sent.map(lab.name), times=new Map();
            names.forEach(name=>times.set(name,(times.get(name)||0)+1));
            const most=Math.max(0,...times.values());
            return {names,most,count:part=>names.filter(name=>name.startsWith(part)).length,twice:[...times].filter(([,count])=>count>1)};
        };
        lab.tracked=new Set([...lab.trees.local.files.keys()].map(name=>name.slice(11)).filter(name=>name!=='docs/guide.md'));
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the tree',()=>lab.row('go.mod'));
        lab.row('internal').click();await lab.wait('a folder',()=>lab.row('internal/store'));
        lab.row('internal/store').click();await lab.wait('its files',()=>lab.row('internal/store/store.go'));
        lab.row('docs').click();await lab.wait('the other folder',()=>lab.row('docs/guide.md'));
        await CodeStudioApp.openFile('/workspace/internal/store/store.go',true);
        CodeStudioApp.command('toggleGitPanel',[],csState().windowId);await lab.wait('Git',()=>csState().gitChanges.length===2);
        CodeStudioApp.command('toggleGitPanel',[],csState().windowId);
        await lab.asked(async()=>{});
        return {ok:true};
    }`)

	step("a new file", `async()=>{
        const result=await lab.asked(async()=>{
            lab.row('docs/guide.md').focus();CodeStudioApp.command('new-file',[],csState().windowId);
            const field=await lab.field();lab.type(field,'fresh.md');csKey(field,{key:'Enter'});
            await lab.wait('its row',()=>lab.row('docs/fresh.md'));
        });
        return {ok:result.most===1&&result.count('GET files ?path=%2Fworkspace%2Fdocs')===1&&result.count('GET git/status')===1&&result.count('PUT file')===1,...result};
    }`)

	step("another name", `async()=>{
        const result=await lab.asked(async()=>{
            lab.key('internal/store/store.go','F2');const field=await lab.field();lab.type(field,'depot.go');csKey(field,{key:'Enter'});
            await lab.wait('its row',()=>lab.row('internal/store/depot.go'));
        });
        // Its text is the same, so nobody reads it again.
        return {ok:result.most===1&&!result.count('GET file ')&&!result.count('GET search')&&result.count('GET files ?')===1&&result.count('GET git/status')===1,...result};
    }`)

	step("moving into another folder, and back", `async()=>{
        const there=await lab.asked(async()=>{
            lab.key('internal/store/depot.go',{key:'x',ctrlKey:true});await csFrame();lab.key('docs',{key:'v',ctrlKey:true});
            await lab.wait('its row',()=>lab.row('docs/depot.go'));
        });
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the way back',()=>lab.row('internal/store/depot.go')&&!lab.row('docs/depot.go'));});
        const good=result=>result.most===1&&!result.count('GET file ')&&result.count('GET files ?')===2&&result.count('GET git/status')===1;
        return {ok:good(there)&&good(back),there,back};
    }`)

	step("copying, and the way back", `async()=>{
        const there=await lab.asked(async()=>{
            lab.key('internal/store/depot.go',{key:'c',ctrlKey:true});await csFrame();lab.key('docs',{key:'v',ctrlKey:true});
            await lab.wait('its row',()=>lab.row('docs/depot.go'));
        });
        // Before the copy goes, its folder is read to see that nobody has changed it.
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the copy to go',()=>!lab.row('docs/depot.go'));});
        const files='GET files ?path=%2Fworkspace%2Fdocs';
        return {ok:there.most===1&&there.count('POST file/copy')===1&&there.count('GET files ?')===1&&!there.count('GET file ')&&there.count('GET git/status')===1
            &&back.count('GET files ?')===2&&!back.twice.some(([name])=>name!==files)&&!back.count('GET file ')&&back.count('GET git/status')===1,there,back};
    }`)

	step("deleting, and the way back", `async()=>{
        const gone=await lab.asked(async()=>{
            lab.key('docs/store.go','Delete');await lab.choose('delete');await lab.wait('the row to go',()=>!lab.row('docs/store.go'));
        });
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the row',()=>lab.row('docs/store.go'));});
        return {ok:gone.most===1&&!gone.count('GET search')&&!gone.count('GET file ')&&gone.count('GET files ?')===1&&back.most===1&&back.count('GET files ?')===1&&back.count('GET git/status')===1,gone,back};
    }`)

	step("dropped files, one of them in place of an open one", `async()=>{
        const depot=csState().openTabs.find(tab=>tab.path.endsWith('/depot.go')), text=()=>(depot.view?depot.view.state.doc.toString():'');
        await CodeStudioApp.openFile(depot.path,true);await lab.wait('its editor',()=>text());
        await lab.asked(async()=>{});
        const result=await lab.asked(async()=>{
            const data=lab.transfer([['depot.go','dropped\n'],['new.go','new\n']]);
            lab.drag('dragover',lab.row('internal/store/depot.go'),data);lab.drag('drop',lab.row('internal/store/depot.go'),data);
            await lab.choose('replace');await lab.wait('the new row',()=>lab.row('internal/store/new.go'));
            await lab.wait('the text in the tab',()=>text()==='dropped\n');
        });
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the old text',()=>text().startsWith('package store'));});
        return {ok:result.most===1&&result.count('GET file ')===1&&result.count('GET files ?')===1&&result.count('GET git/status')===1&&back.most===1&&back.count('GET file ')===1,result,back};
    }`)

	step("discarding the changes of an open file, and the way back", `async()=>{
        lab.tracked.add('internal/store/depot.go');lab.changes=[{path:'internal/store/depot.go',index:' ',worktree:'M'}];
        CodeStudioApp.command('toggleGitPanel',[],csState().windowId);CodeStudioApp.command('git-refresh',[],csState().windowId);
        const row=await lab.wait('the change',()=>lab.all('[data-git-section="changes"] [data-git-file]').find(item=>item.textContent.includes('depot.go')));
        await lab.asked(async()=>{});
        const depot=csState().openTabs.find(tab=>tab.path.endsWith('/depot.go')), text=()=>depot.view.state.doc.toString();
        const result=await lab.asked(async()=>{
            row.querySelector('[data-git-discard]').click();(await lab.wait('the question',()=>document.querySelector('[data-confirm]'))).click();
            await lab.wait('the committed text',()=>text()===lab.committed);
        });
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the text',()=>text().startsWith('package store'));});
        // The list is read once more between the question and the request: it cannot be done again when a file has changed since.
        return {ok:result.twice.map(String).join()==='GET git/status,2'&&result.count('GET file ')===1&&back.most===1&&back.count('GET git/status')===1,result,back};
    }`)

	step("putting changes aside and bringing them back", `async()=>{
        const depot=csState().openTabs.find(tab=>tab.path.endsWith('/depot.go')), text=()=>depot.view.state.doc.toString();
        lab.changes=[{path:'internal/store/depot.go',index:' ',worktree:'M'}];
        CodeStudioApp.command('git-refresh',[],csState().windowId);await lab.asked(async()=>{});
        const good=result=>result.count('GET git/status')===1&&!result.twice.some(([name])=>name!=='GET git/stash');
        const aside=await lab.asked(async()=>{CodeStudioApp.command('git-stash',[],csState().windowId);await lab.wait('the committed text',()=>text()===lab.committed);});
        const back=await lab.asked(async()=>{await lab.undo();await lab.wait('the text',()=>text().startsWith('package store'));});
        // To know its own stash the action itself reads the list before and after it. The view reads it once more.
        return {ok:good(aside)&&aside.count('GET git/stash')===3&&good(back)&&back.count('GET git/stash')===1,aside,back};
    }`)

	step("another branch", `async()=>{
        const depot=csState().openTabs.find(tab=>tab.path.endsWith('/depot.go'));
        lab.changes=[];lab.differs=['internal/store/depot.go'];
        CodeStudioApp.command('git-refresh',[],csState().windowId);await lab.asked(async()=>{});
        CodeStudioApp.command('git-switch-branch',[],csState().windowId);
        const item=await lab.wait('the branch',()=>[...document.querySelectorAll('.cs-menu-item')].find(entry=>entry.textContent.trim().startsWith('feature')));
        const result=await lab.asked(async()=>{item.click();await lab.wait('the text of the branch',()=>depot.view.state.doc.toString()==='on feature\n'&&csState().gitBranch==='feature');});
        CodeStudioApp.command('toggleGitPanel',[],csState().windowId);
        await lab.wait('the new file',()=>lab.row('docs/feature.md'));
        return {ok:result.most===1&&result.count('GET git/status')===1,result};
    }`)

	step("a command in a terminal, and one that only looks", `async()=>{
        const depot=csState().openTabs.find(tab=>tab.path.endsWith('/depot.go')), {files}=lab.trees.local;
        const ended=command=>csInner('emit')('run-exit',{session:csState().terminalSessions[0],command});
        // Git and the tasks each have a list of the repositories, and a command can have made one.
        const written=await lab.asked(async()=>{
            files.set('/workspace/internal/store/depot.go','from the terminal\n');files.set('/workspace/docs/made.md','# Made\n');
            ended('make');
            await lab.wait('what the command has written',()=>depot.view.state.doc.toString()==='from the terminal\n'&&lab.row('docs/made.md'));
        });
        const looked=await lab.asked(async()=>ended('ls -la'));
        return {ok:written.twice.every(([name])=>name==='GET git/repositories')&&written.count('GET git/status')===1&&!looked.count('GET file')&&looked.most<=1,written,looked};
    }`)

	step("a second window on the same workspace follows, and asks once itself", `async()=>{
        const first=csState();
        codeStudioTest.openApp('code-studio',{forceNew:true});
        await csWait(()=>CodeStudioApp.instances.size===2&&[...CodeStudioApp.instances.values()].every(item=>item.booted&&item.phase==='ready'),20000);
        const second=[...CodeStudioApp.instances.values()].find(item=>item!==first);
        const row=(instance,name)=>instance.root.querySelector('.cs-tree-item[data-file-path="/workspace/'+name+'"]');
        CodeStudioApp.command('showView',['files'],second.windowId);
        await lab.wait('the tree of the second window',()=>row(second,'docs'));
        if(!row(second,'docs/fresh.md'))row(second,'docs').click();
        await lab.wait('its folder',()=>row(second,'docs/fresh.md'));
        await lab.asked(async()=>{});
        const renamed=await lab.asked(async()=>{
            const old=row(first,'docs/fresh.md');old.focus();csKey(old,{key:'F2'});
            const field=await lab.wait('the field',()=>first.root.querySelector('[data-tree-name]'));lab.type(field,'plan.md');csKey(field,{key:'Enter'});
            await lab.wait('both windows',()=>row(first,'docs/plan.md')&&row(second,'docs/plan.md'));
        });
        const open=async instance=>{
            row(instance,'docs/plan.md').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
            return lab.wait('the tab',()=>instance.openTabs.find(tab=>tab.path==='/workspace/docs/plan.md'&&tab.view));
        };
        const theirs=await open(second), mine=await open(first);
        await lab.asked(async()=>{});
        const saved=await lab.asked(async()=>{
            mine.view.dispatch({changes:{from:0,insert:'a new line\n'}});
            await CodeStudioApp.command('save',[],first.windowId);
            await lab.wait('the text in the other window',()=>theirs.view.state.doc.toString()==='a new line\n');
        });
        return {ok:renamed.most<=2&&!renamed.count('GET file ')&&renamed.count('GET files ?')===2&&renamed.count('GET git/status')===2
            &&saved.count('PUT file')===1&&saved.count('GET file ')===1&&saved.count('GET git/status')<=2&&saved.count('GET search')<=1,renamed,saved};
    }`)

	step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
