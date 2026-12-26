package ui

import (
	"os"
	"testing"
)

// TestCodeStudioFilesBrowser works with the file tree like a user: names typed in place, files moved, dropped, deleted and
// brought back, names that are taken, the filter, the sections below, and a workspace that changes in the middle of it.
func TestCodeStudioFilesBrowser(t *testing.T) {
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
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	lab, err := os.ReadFile("testdata/code-studio-files-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`source=>{(0,eval)(source);}`, string(lab))

	step("the tree joins folders that hold one folder, and folders say what has changed in them", `async()=>{
        await CodeStudioApp.command('refresh',[],csState().windowId);
        await lab.wait('the joined row',()=>lab.row('cmd/orbit'));
        CodeStudioApp.command('git-refresh',[],csState().windowId);
        await lab.wait('the letters',()=>lab.row('internal')?.querySelector('[data-git-marker]'));
        const lines=lab.lines(), mark=name=>lab.row(name).querySelector('[data-git-marker]')?.textContent+lab.row(name).dataset.gitKind;
        return {ok:JSON.stringify(lines)===JSON.stringify(['cmd/orbit -','docs -','internal -','go.mod','README.md'])&&mark('internal')==='Mmodified'&&mark('docs')==='Uuntracked'&&!lab.row('go.mod').dataset.gitKind,
            lines,internal:mark('internal'),docs:mark('docs')};
    }`)

	step("one click opens a file in the tab for looking, two keep it, and a folder only opens and closes", `async()=>{
        lab.row('internal').click();await lab.wait('the folder',()=>lab.row('internal/store'));
        lab.row('internal/store').click();await lab.wait('the files',()=>lab.row('internal/store/store.go'));
        const row=lab.row('internal/store/store.go');
        row.click();await lab.wait('the file',()=>csState().openTabs[0]?.view);
        const preview=csState().openTabs[0].preview;
        row.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await lab.wait('the tab to stay',()=>!csState().openTabs[0].preview);
        const folder=lab.row('docs');folder.click();folder.click();folder.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
        await new Promise(resolve=>setTimeout(resolve,200));
        const active=lab.row('internal/store/store.go');
        const guides=lab.all('.cs-tree-rows > [data-guide]').map(item=>item.dataset.filePath.split('/').pop());
        return {ok:preview===true&&csState().openTabs.length===1&&lab.row('docs').getAttribute('aria-expanded')==='false'&&active.classList.contains('active')&&active.getAttribute('aria-current')==='true'&&guides.join()==='store.go,store_test.go',
            preview,guides,docs:lab.row('docs').getAttribute('aria-expanded')};
    }`)

	step("a new file gets its name in the tree, with new folders on the way, and never replaces one", `async()=>{
        lab.row('internal/store/store.go').focus();
        CodeStudioApp.command('new-file',[],csState().windowId);
        const field=await lab.field();
        const inFolder=field.closest('.cs-row').getAttribute('aria-level')==='3';
        lab.type(field,'store.go');const says=lab.get('.cs-tree-field-error').textContent;
        csKey(field,{key:'Enter'});await new Promise(resolve=>setTimeout(resolve,150));
        const refused=!!lab.get('[data-tree-name]')&&field.getAttribute('aria-invalid')==='true'&&!lab.take('PUT','file').length;
        // Somebody else has made this one a moment ago, so the tree does not know it.
        lab.trees.local.files.set('/workspace/internal/store/late.go','made elsewhere\n');
        lab.type(field,'late.go');csKey(field,{key:'Enter'});
        await lab.wait('the answer of the server',()=>!lab.get('[data-tree-name]').readOnly&&lab.get('.cs-tree-field-error').textContent);
        const kept=lab.text('internal/store/late.go')==='made elsewhere\n'&&document.activeElement===field&&field.value==='late.go';
        lab.type(field,'cache/memory.go');csKey(field,{key:'Enter'});
        await lab.wait('the new file',()=>lab.row('internal/store/cache/memory.go')&&csState().openTabs.some(tab=>tab.path.endsWith('/cache/memory.go')));
        const focused=document.activeElement===lab.row('internal/store/cache/memory.go')||csState().openTabs.at(-1).path.endsWith('memory.go');
        lab.row('internal/store/store.go').focus();
        CodeStudioApp.command('new-folder',[],csState().windowId);
        csKey(await lab.field(),{key:'Escape'});await csFrame();
        const back=!lab.get('[data-tree-name]')&&document.activeElement===lab.row('internal/store/store.go');
        return {ok:inFolder&&!!says&&refused&&kept&&focused&&back&&!lab.take('POST','directory').length,inFolder,says,refused,kept,focused,back};
    }`)

	step("F2 selects the name without its ending, and the open tab follows", `async()=>{
        await CodeStudioApp.openFile('/workspace/internal/store/store.go',true);
        lab.key('internal/store/store.go','F2');
        const field=await lab.field(), chosen=field.value.slice(field.selectionStart,field.selectionEnd);
        await lab.name('depot.go');
        await lab.wait('the new name',()=>lab.row('internal/store/depot.go'));
        const tab=csState().openTabs.find(item=>item.path==='/workspace/internal/store/depot.go');
        await lab.wait('the keyboard to return',()=>document.activeElement===lab.row('internal/store/depot.go'));
        // A click elsewhere takes the name too. A folder takes its open files with it.
        lab.key('internal/store','F2');
        const folder=await lab.field();lab.type(folder,'depot');folder.blur();
        await lab.wait('the folder to move',()=>lab.row('internal/depot/depot.go'));
        const follows=csState().openTabs.some(item=>item.path==='/workspace/internal/depot/depot.go');
        return {ok:chosen==='store'&&!!tab&&follows&&lab.text('internal/depot/depot.go').startsWith('package store')&&lab.text('internal/store/store.go')===undefined,chosen,tab:!!tab,follows,lines:lab.lines()};
    }`)

	step("deleting asks, closes the tab and can be undone", `async()=>{
        lab.take('DELETE','file');
        lab.key('internal/depot/depot.go','Delete');
        await lab.wait('the question',()=>document.querySelector('[data-choice="delete"]'));
        const quiet=!lab.take('DELETE','file').length;
        await lab.choose('delete');
        await lab.wait('the file to go',()=>!lab.row('internal/depot/depot.go'));
        const closed=!csState().openTabs.some(item=>item.path.endsWith('/depot.go'));
        await lab.undo();
        await lab.wait('the file to return',()=>lab.row('internal/depot/depot.go')&&csState().openTabs.some(item=>item.path.endsWith('/depot.go')));
        return {ok:quiet&&closed&&lab.text('internal/depot/depot.go').startsWith('package store'),quiet,closed};
    }`)

	step("cut and paste asks about a name that is taken, and undo gives both files back", `async()=>{
        lab.row('docs').click();await lab.wait('the folder',()=>lab.row('docs/store.go'));
        lab.trees.local.files.set('/workspace/store.go','the new text\n');
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the file',()=>lab.row('store.go'));
        const move=async choice=>{lab.key('store.go',{key:'x',ctrlKey:true});await csFrame();const cut=lab.row('store.go').classList.contains('is-cut');lab.key('docs',{key:'v',ctrlKey:true});await lab.choose(choice);return cut;};
        const cut=await move('keep');
        await lab.wait('the second file',()=>lab.row('docs/store-2.go'));
        const both=lab.text('docs/store.go')==='an old text\n'&&lab.text('docs/store-2.go')==='the new text\n';
        await lab.undo();await lab.wait('the way back',()=>lab.row('store.go')&&!lab.row('docs/store-2.go'));
        await move('replace');await lab.wait('the move',()=>!lab.row('store.go'));
        const replaced=lab.text('docs/store.go')==='the new text\n';
        await lab.undo();await lab.wait('both files',()=>lab.text('docs/store.go')==='an old text\n'&&lab.text('store.go')==='the new text\n');
        lab.take('PATCH','file');await move('skip');await new Promise(resolve=>setTimeout(resolve,150));
        const skipped=!lab.take('PATCH','file').length;
        // A folder cannot go into itself.
        lab.key('internal',{key:'x',ctrlKey:true});lab.key('internal/depot',{key:'v',ctrlKey:true});await new Promise(resolve=>setTimeout(resolve,150));
        return {ok:cut&&both&&replaced&&skipped&&!lab.take('PATCH','file').length,cut,both,replaced,skipped};
    }`)

	step("what somebody else made a moment ago is not replaced, and moving free names reads no folder", `async()=>{
        const files=lab.trees.local.files, sent=()=>lab.sent.filter(item=>['file','files','history'].includes(item.route)).map(item=>item.method+' '+item.route+(item.body.replace?'!':'')).join();
        const paste=async(name,folder)=>{lab.key(name,{key:'x',ctrlKey:true});await csFrame();lab.sent=[];lab.key(folder,{key:'v',ctrlKey:true});};
        files.set('/workspace/fresh.go','mine\n');await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the file',()=>lab.row('fresh.go'));
        // The tree does not know this one. The server refuses the move, then comes the question with its size.
        files.set('/workspace/docs/fresh.go','from somebody else\n');
        await paste('fresh.go','docs');
        const facts=(await lab.wait('the question',()=>document.querySelector('.cs-taken-facts'))).textContent, first=sent();
        const untouched=lab.text('docs/fresh.go')==='from somebody else\n'&&lab.text('fresh.go')==='mine\n';
        await lab.choose('replace');await lab.wait('the move',()=>lab.text('docs/fresh.go')==='mine\n');
        await lab.undo();await lab.wait('both files',()=>lab.text('docs/fresh.go')==='from somebody else\n'&&lab.text('fresh.go')==='mine\n');
        // Asked about what the tree shows, "Cancel" sends nothing at all.
        await lab.wait('the tree',()=>lab.row('fresh.go')&&lab.row('docs/fresh.go'));
        await paste('fresh.go','docs');await lab.choose('cancel');await new Promise(resolve=>setTimeout(resolve,150));
        const canceled=sent();
        files.delete('/workspace/docs/fresh.go');await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the free name',()=>!lab.row('docs/fresh.go'));
        await paste('fresh.go','docs');await lab.wait('the free move',()=>lab.text('docs/fresh.go')==='mine\n');
        const free=sent();
        await lab.wait('the row',()=>lab.row('docs/fresh.go'));
        files.delete('/workspace/docs/fresh.go');await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the tree',()=>!lab.row('docs/fresh.go'));
        return {ok:untouched&&first.startsWith('PATCH file,GET files')&&!first.includes('!')&&facts.includes('19')&&!canceled.includes('PATCH')&&free.startsWith('PATCH file')&&!free.includes('!'),facts,first,untouched,canceled,free};
    }`)

	step("renaming onto a name that the tree does not know leaves both files and says so", `async()=>{
        lab.trees.local.files.set('/workspace/late.txt','from somebody else\n');lab.sent=[];
        lab.key('store.go','F2');await lab.name('late.txt');
        await lab.wait('the answer',()=>lab.get('.cs-tree-field-error')?.textContent);
        const says=lab.get('.cs-tree-field-error').textContent, reads=lab.take('GET','files').length;
        csKey(lab.get('[data-tree-name]'),{key:'Escape'});await csFrame();
        const both=lab.text('late.txt')==='from somebody else\n'&&lab.text('store.go')==='the new text\n';
        lab.trees.local.files.delete('/workspace/late.txt');
        return {ok:says.includes('late.txt')&&both&&reads===0,says,both,reads};
    }`)

	step("what the history cannot take is named as lost", `async()=>{
        const files=lab.trees.local.files;files.set('/workspace/.env','NEW=1\n');files.set('/workspace/docs/.env','OLD=1\n');
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the file',()=>lab.row('.env')&&lab.row('docs/.env'));
        lab.key('.env',{key:'x',ctrlKey:true});await csFrame();lab.key('docs',{key:'v',ctrlKey:true});
        const warns=(await lab.wait('the question',()=>document.querySelector('.cs-taken [data-dialog-text]'))).textContent;
        await lab.choose('replace');await lab.wait('the move',()=>lab.text('docs/.env')==='NEW=1\n');
        const said=(await lab.wait('the notice',()=>document.querySelector('.cs-notice small'))).textContent;
        files.delete('/workspace/docs/.env');await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the tree',()=>!lab.row('docs/.env'));
        return {ok:!!warns&&said.includes('.env'),warns,said};
    }`)

	step("dragging marks the folder it would land in and moves there", `async()=>{
        lab.key('go.mod','Escape');
        const data=new DataTransfer(), row=lab.row('store.go');
        lab.drag('dragstart',row,data);
        const target=lab.row('docs/guide.md');
        const taken=lab.drag('dragover',target,data).defaultPrevented;await csFrame();
        const marked=lab.all('.is-drop').map(item=>item.dataset.filePath).join();
        lab.drag('dragover',lab.row('go.mod'),data);await csFrame();
        const none=lab.all('.is-drop').length;
        lab.drag('dragover',lab.row('cmd/orbit'),data);lab.drag('drop',lab.row('cmd/orbit'),data);lab.drag('dragend',row,data);
        await lab.wait('the move',()=>lab.row('cmd/orbit/store.go'));
        return {ok:taken&&marked==='/workspace/docs'&&none===0&&lab.all('.is-drop, .is-drop-inside').length===0&&lab.text('cmd/orbit/store.go')==='the new text\n',taken,marked,none};
    }`)

	step("dropped files ask once for all names that are taken, and undo returns what was replaced", `async()=>{
        lab.take('POST','upload');
        const data=lab.transfer([['store.go','dropped one\n'],['guide.md','dropped two\n'],['fresh.txt','dropped three\n']]);
        lab.drag('dragover',lab.row('docs/store.go'),data);lab.drag('drop',lab.row('docs/store.go'),data);
        await lab.wait('the question',()=>document.querySelector('.cs-taken input'));
        document.querySelector('.cs-taken input').click();await lab.choose('replace');
        await lab.wait('the files',()=>lab.row('docs/fresh.txt'));
        const sent=lab.take('POST','upload').map(item=>item.body.file.name+(item.body.create_only==='true'?'':'!')).sort().join();
        const arrived=['docs/store.go','docs/guide.md','docs/fresh.txt'].map(name=>lab.text(name)).join('');
        await lab.undo();
        await lab.wait('the old texts',()=>lab.text('docs/store.go')==='an old text\n'&&lab.text('docs/guide.md')==='# Guide\n');
        return {ok:sent==='fresh.txt,guide.md!,store.go!'&&arrived==='dropped one\ndropped two\ndropped three\n'&&!document.querySelector('.cs-taken'),sent,arrived};
    }`)

	step("files dropped on a folder that was never opened are asked about when the server refuses them", `async()=>{
        const files=lab.trees.local.files;['one','two'].forEach(name=>files.set('/workspace/closed/'+name+'.txt','old '+name+'\n'));
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the folder',()=>lab.row('closed'));
        lab.sent=[];const data=lab.transfer([['one.txt','new one\n'],['two.txt','new two\n'],['three.txt','new three\n']]);
        lab.drag('dragover',lab.row('closed'),data);lab.drag('drop',lab.row('closed'),data);
        const box=await lab.wait('the question',()=>document.querySelector('.cs-taken input'));
        const kept=lab.text('closed/one.txt')==='old one\n'&&lab.text('closed/two.txt')==='old two\n'&&lab.text('closed/three.txt')==='new three\n';
        box.click();await lab.choose('keep');
        await lab.wait('the files',()=>lab.row('closed/two-2.txt')&&lab.row('closed/one-2.txt'));
        const all=['one','two'].every(name=>lab.text('closed/'+name+'.txt')==='old '+name+'\n'&&lab.text('closed/'+name+'-2.txt')==='new '+name+'\n');
        const open=lab.take('POST','upload').every(item=>item.body.create_only==='true');
        [...files.keys()].filter(name=>name.startsWith('/workspace/closed/')).forEach(name=>files.delete(name));
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the tree',()=>!lab.row('closed'));
        return {ok:kept&&all&&open,kept,all,open};
    }`)

	step("a choice begins with the file that was clicked, also while its text is on the way", `async()=>{
        const before=csState().openTabs[csState().activeTabIndex]?.path,gate=lab.pause('GET','file');
        lab.row('README.md').click();await lab.wait('the request',()=>gate.reached);
        lab.row('go.mod').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));await csFrame();
        const names=()=>lab.all('.is-chosen').map(item=>item.dataset.filePath.slice(11)).join();
        const early=names(),still=csState().openTabs[csState().activeTabIndex]?.path===before;
        gate.release();await lab.wait('the file',()=>csState().openTabs[csState().activeTabIndex]?.path==='/workspace/README.md');await csFrame();
        const late=names();lab.key('go.mod','Escape');await csFrame();
        return {ok:!!before&&still&&early==='go.mod,README.md'&&late===early&&!names(),before,still,early,late,after:names()};
    }`)

	step("several rows are chosen and deleted together", `async()=>{
        lab.row('README.md').click();await csFrame();
        lab.row('go.mod').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));
        lab.row('docs/fresh.txt').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true}));await csFrame();
        const chosen=lab.all('.is-chosen').map(item=>item.dataset.filePath.slice(11)).join();
        // They come back, so Enter is enough.
        lab.key('go.mod','Delete');await lab.wait('the question',()=>document.activeElement.dataset.choice==='delete');document.activeElement.click();
        await lab.wait('the files to go',()=>!lab.row('go.mod')&&!lab.row('docs/fresh.txt'));
        const gone=['README.md','go.mod','docs/fresh.txt'].every(name=>lab.text(name)===undefined);
        await lab.undo();await lab.wait('the files to return',()=>lab.row('go.mod')&&lab.row('README.md'));
        return {ok:chosen==='docs/fresh.txt,go.mod,README.md'&&gone,chosen,gone};
    }`)

	step("letters filter the tree, Escape brings it back as it was", `async()=>{
        lab.key('cmd/orbit','ArrowLeft');await csFrame();
        const before=lab.lines().join('|');
        lab.key('go.mod','m');
        const field=await lab.wait('the filter',()=>lab.get('.cs-tree-filter input'));
        const typed=field.value==='m'&&document.activeElement===field;
        lab.type(field,'main');
        await lab.wait('the hit',()=>lab.row('cmd/orbit/main.go')&&!lab.row('go.mod'));
        const marks=lab.all('.cs-tree-rows mark').map(item=>item.textContent).join();
        lab.type(field,'nowhere');await lab.wait('the empty answer',()=>lab.get('[data-tree-do="search"]'));
        csKey(field,{key:'Escape'});await lab.wait('the whole tree',()=>lab.row('go.mod')&&!csShown(lab.get('.cs-tree-filter')));
        return {ok:typed&&marks==='main'&&lab.lines().join('|')===before,typed,marks,before,after:lab.lines().join('|')};
    }`)

	step("one folder can be shown alone, and new files go into it", `async()=>{
        lab.row('internal').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:200}));
        (await lab.wait('the menu',()=>csEntry(lab.word('codeStudio.showOnlyFolder','Show only this folder')))).click();
        await lab.wait('the folder alone',()=>csState().currentPath==='/workspace/internal'&&lab.row('internal/depot'));
        const lines=lab.lines(), chip=lab.get('.cs-tree-scope .cs-chip')?.textContent.trim();
        lab.get('.cs-tree-scope button').click();
        await lab.wait('everything',()=>csState().currentPath==='/workspace'&&lab.row('go.mod'));
        return {ok:lines[0]==='api -'&&chip==='internal'&&!csShown(lab.get('.cs-tree-scope')),lines,chip};
    }`)

	step("the outline follows the cursor, the timeline knows this save and the commits", `async()=>{
        await CodeStudioApp.openFile('/workspace/internal/depot/depot.go',true);
        lab.changes=[{path:'internal/depot/depot.go',index:' ',worktree:'M'}];CodeStudioApp.command('git-refresh',[],csState().windowId);
        const tab=csState().openTabs.find(item=>item.path.endsWith('/depot.go'));await lab.wait('the editor',()=>tab.view);
        if(lab.get('[data-section="outline"]').getAttribute('aria-expanded')!=='true')lab.get('[data-section="outline"]').click();
        await lab.wait('the outline',()=>lab.all('.cs-outline-name').length===3);
        const names=lab.all('.cs-outline-name').map(item=>item.textContent).join();
        tab.view.focus();tab.view.dispatch({selection:{anchor:tab.view.state.doc.toString().indexOf('println')}});
        await lab.wait('the symbol of the cursor',()=>lab.get('.cs-outline-item[aria-current="true"]')?.textContent.includes('Put'));
        if(lab.get('[data-section="timeline"]').getAttribute('aria-expanded')!=='true')lab.get('[data-section="timeline"]').click();
        await lab.wait('the commit',()=>lab.get('.cs-timeline-item[data-kind="commit"]')?.textContent.includes('Add the store'));
        tab.view.dispatch({changes:{from:0,insert:'// saved\n'}});await CodeStudioApp.saveCurrentFile();
        await lab.wait('the save',()=>lab.get('.cs-timeline-item')?.dataset.kind==='save');
        return {ok:names==='Store,Put,Open',names};
    }`)

	step("a workspace that changes stops the deleting, says so and keeps the way back", `async()=>{
        lab.take('DELETE','file');
        while(csState().openTabs.length)await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        ['docs/guide.md','docs/store.go','go.mod'].forEach(name=>lab.row(name).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,ctrlKey:true})));await csFrame();
        const gate=lab.pause('DELETE','file');
        lab.key('go.mod','Delete');await lab.choose('delete');await lab.wait('the first request',()=>gate.reached);
        const going=lab.go('ws-2');await lab.wait('the other workspace',()=>csState().workspaceId==='ws-2');
        gate.release();await going;
        await lab.wait('its files',()=>lab.row('other.txt'));
        const said=(await lab.notice()).textContent;
        await new Promise(resolve=>setTimeout(resolve,300));
        const requests=lab.take('DELETE','file'), untouched=lab.text('go.mod','ws-2')==='module other\n';
        const left=['docs/guide.md','docs/store.go','go.mod'].filter(name=>lab.text(name)===undefined).length;
        await lab.go('local');await lab.wait('the first workspace',()=>lab.row('internal'));
        await lab.wait('undo',()=>[...document.querySelectorAll('.cs-notice button')].some(button=>button.textContent.trim()));
        await lab.undo();
        await lab.wait('the file to return',()=>lab.text('docs/guide.md')!==undefined&&lab.text('docs/store.go')!==undefined);
        return {ok:requests.length===1&&requests[0].workspace==='local'&&untouched&&left===1&&/\d/.test(said),requests:requests.length,untouched,left,said};
    }`)

	step("five thousand files scroll with a handful of rows and keep their place", `async()=>{
        for(let index=0;index<5000;index+=1)lab.trees.local.files.set('/workspace/data/record-'+String(index).padStart(4,'0')+'.json','{}');
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the folder',()=>lab.row('data'));
        lab.row('data').click();await lab.wait('its files',()=>lab.all('.cs-tree-item').length>30&&csState().treeView.rows.length>5000);
        const scroller=lab.get('[data-file-tree]'), drawn=lab.all('.cs-tree-item').length;
        scroller.scrollTop=60000;await csFrame();await csFrame();
        const top=()=>{const edge=scroller.getBoundingClientRect().top;return lab.all('.cs-tree-item').find(row=>row.getBoundingClientRect().top>=edge).dataset.filePath;};
        const place=top(), middle=lab.all('.cs-tree-item').length;
        await CodeStudioApp.command('refresh',[],csState().windowId);await new Promise(resolve=>setTimeout(resolve,300));
        const kept=top()===place&&Math.abs(scroller.scrollTop-60000)<2;
        lab.row(place.slice(11)).focus();csKey(document.activeElement,{key:'ArrowDown'});await csFrame();
        const next=document.activeElement.dataset.filePath;
        return {ok:drawn<150&&middle<150&&kept&&next>place&&/record-2\d+/.test(place),drawn,middle,kept,place,next};
    }`)

	step("before a folder with a repository goes, the question names the commits that go with it", `async()=>{
        lab.get('.cs-tree').scrollTop=0;await lab.wait('the first rows',()=>lab.row('cmd/orbit'));
        const said=async()=>{
            lab.key('cmd/orbit','Delete');
            const ask=await lab.wait('the question',()=>document.querySelector('.cs-ask')),text=ask.textContent;
            ask.querySelector('[data-choice="cancel"]').click();await lab.wait('its end',()=>!document.querySelector('.cs-ask'));
            return text;
        };
        const lost=csInner('tr')('codeStudio.undoCommits','The Git commits of {{names}} are gone for good.',{names:'orbit'});
        const {list}=csState().gitReview.found,before=await said();
        list.push({path:'cmd/orbit',branch:'main',head:'',detached:false},{path:'cmd-other',branch:'main',head:'',detached:false});
        const after=await said();list.length-=2;
        return {ok:!before.includes(lost)&&after.includes(lost)&&!after.includes('cmd-other'),before,after};
    }`)

	step("a desktop that becomes read-only takes the name field away and says why nothing can be changed", `async()=>{
        const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
        lab.get('.cs-tree').scrollTop=0;await lab.wait('the first rows',()=>lab.row('cmd/orbit')).catch(error=>{throw Error(error.message+': '+lab.lines().slice(0,6));});
        lab.key('cmd/orbit','F2');lab.type(await lab.field(),'half typed');
        lab.sent=[];policy(true);await csFrame();await csFrame();
        const closed=!lab.get('[data-tree-name]');
        lab.key('cmd/orbit','F2');lab.key('cmd/orbit','Delete');await csFrame();
        const blocked=!lab.get('[data-tree-name]')&&!document.querySelector('[data-choice]')&&!lab.sent.some(item=>item.method!=='GET'&&item.route!=='exec');
        const add=lab.get('[data-view-action="new"]');
        const off=add.disabled||add.getAttribute('aria-disabled')==='true', why=add.title;
        policy(false);await csFrame();await csFrame();
        lab.key('cmd/orbit','F2');const again=!!await lab.field();csKey(lab.get('[data-tree-name]'),{key:'Escape'});
        return {ok:closed&&blocked&&off&&!!why&&again,closed,blocked,off,why,again,sent:lab.sent.map(item=>item.method+item.route)};
    }`)
	step("no browser errors", `()=>({ok:fixtureErrors.length===0,errors:fixtureErrors})`)
}
