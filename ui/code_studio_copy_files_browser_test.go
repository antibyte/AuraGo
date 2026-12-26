package ui

import (
	"os"
	"testing"
)

// TestCodeStudioCopyFilesBrowser copies in the file tree like a user: with the keyboard, the menu, the mouse and a finger, in
// one window and from one window to another, and takes copies back.
func TestCodeStudioCopyFilesBrowser(t *testing.T) {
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

	step("a copy lands in the folder under the cursor, gets the keyboard and says where it is", `async()=>{
        const files=lab.trees.local.files;
        lab.rest=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        lab.fresh=async name=>{await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait(name,()=>lab.row(name));};
        lab.copies=()=>lab.take('POST','file/copy').map(item=>[item.body.path,item.body.new_path].map(path=>path.slice(11)).join(' > ')+(item.body.replace?'!':'')).join();
        // The text of the notice, which is what a screen reader says.
        lab.said=async part=>{await lab.wait('the notice with '+part,()=>document.querySelector('.cs-notice')?.textContent.includes(part));return document.querySelector('.cs-notice').textContent;};
        lab.menu=async name=>{lab.row(name).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:200}));await lab.wait('the menu',()=>document.querySelector('.cs-menu-item'));
            return Object.fromEntries([...document.querySelectorAll('.cs-menu-item')].map(item=>[item.dataset.menuId||item.textContent.trim(),item]));};
        lab.close=async()=>{csKey(document.activeElement,{key:'Escape'});await lab.wait('the end of the menu',()=>!document.querySelector('.cs-menu-item'));};
        await lab.fresh('go.mod');lab.row('docs').click();await lab.wait('the folder',()=>lab.row('docs/guide.md'));
        lab.key('go.mod',{key:'c',ctrlKey:true});await csFrame();
        const mark=lab.row('go.mod').classList.contains('is-cut');
        lab.sent=[];lab.key('docs/guide.md',{key:'v',ctrlKey:true});
        await lab.wait('the copy',()=>lab.row('docs/go.mod'));
        const sent=lab.copies(), said=await lab.said('go.mod');
        await lab.wait('the keyboard on the copy',()=>document.activeElement===lab.row('docs/go.mod'));
        const both=files.get('/workspace/go.mod')===files.get('/workspace/docs/go.mod');
        await lab.undo();await lab.wait('the copy to go',()=>!lab.row('docs/go.mod'));
        return {ok:!mark&&sent==='go.mod > docs/go.mod'&&said.includes('docs')&&both&&lab.text('go.mod')==='module orbit\n'&&lab.text('docs/go.mod')===undefined,mark,sent,said,both};
    }`)

	step("beside the original nobody is asked, whatever names are there", `async()=>{
        lab.trees.local.files.set('/workspace/go copy.mod','other\n');lab.sent=[];
        const paste=()=>lab.key('README.md',{key:'v',ctrlKey:true});
        lab.key('go.mod',{key:'c',ctrlKey:true});paste();
        // The tree has not seen "go copy.mod" yet, so the server refuses the first name.
        await lab.wait('the second name',()=>lab.row('go copy 2.mod'));const first=lab.copies();
        paste();await lab.wait('the third',()=>lab.row('go copy 3.mod'));const second=lab.copies();
        const quiet=!document.querySelector('.cs-taken');
        lab.key('internal',{key:'ArrowDown',shiftKey:true,altKey:true});
        await lab.wait('the folder beside it',()=>lab.row('internal copy'));
        const folder=lab.copies(), deep=lab.text('internal copy/store/store.go')===lab.text('internal/store/store.go');
        await lab.undo();await lab.wait('the folder to go',()=>!lab.row('internal copy'));
        ['go copy.mod','go copy 2.mod','go copy 3.mod'].forEach(name=>lab.trees.local.files.delete('/workspace/'+name));
        return {ok:first==='go.mod > go copy.mod,go.mod > go copy 2.mod'&&second==='go.mod > go copy 3.mod'&&quiet&&folder==='internal > internal copy'&&deep&&lab.text('internal/store/store.go')!==undefined,first,second,quiet,folder,deep};
    }`)

	step("undo leaves a copy alone that somebody has changed since", `async()=>{
        await lab.fresh('internal');
        const duplicate=async()=>{lab.key('internal',{key:'ArrowDown',shiftKey:true,altKey:true});await lab.wait('the copy',()=>lab.row('internal copy'));await lab.said('internal copy');};
        const files=lab.trees.local.files, clear=async()=>{[...files.keys()].filter(name=>name.startsWith('/workspace/internal copy/')).forEach(name=>files.delete(name));await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the end of it',()=>!lab.row('internal copy'));};
        await duplicate();files.set('/workspace/internal copy/store/store.go','mine\n');lab.trees.local.times.set('/workspace/internal copy/store/store.go',new Date().toISOString());
        await lab.undo();await lab.rest(300);
        const written=lab.text('internal copy/store/store.go')==='mine\n'&&lab.row('internal copy')&&document.querySelector('.cs-notice').textContent.includes('internal copy');
        await clear();
        await duplicate();files.set('/workspace/internal copy/store/extra.go','mine\n');
        await lab.undo();await lab.rest(300);const more=lab.text('internal copy/store/extra.go')==='mine\n';await clear();
        // A text that is only in its tab counts as well.
        await duplicate();await CodeStudioApp.openFile('/workspace/internal copy/store/store.go',true);
        const tab=csState().openTabs.find(item=>item.path.endsWith('copy/store/store.go'));await lab.wait('the editor',()=>tab.view);
        csState().editorSettings&&(csState().editorSettings.autosave='off');tab.view.dispatch({changes:{from:0,insert:'// not saved\n'}});await csFrame();
        lab.sent=[];CodeStudioApp.command('undo-removal',[],csState().windowId);await lab.rest(400);
        const typed=!lab.take('DELETE','file').length&&csState().openTabs.includes(tab)&&tab.view.state.doc.toString().startsWith('// not saved');
        while(csState().openTabs.length)await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        await clear();
        return {ok:!!written&&more&&typed,written:!!written,more,typed};
    }`)

	step("a name that is taken asks as a move does, and undo returns what was replaced", `async()=>{
        lab.trees.local.files.set('/workspace/store.go','the new text\n');await lab.fresh('store.go');
        lab.key('store.go',{key:'c',ctrlKey:true});lab.key('docs',{key:'v',ctrlKey:true});
        await lab.choose('replace');await lab.wait('the copy',()=>lab.text('docs/store.go')==='the new text\n');
        const stays=lab.text('store.go')==='the new text\n';
        await lab.undo();await lab.wait('the old text',()=>lab.text('docs/store.go')==='an old text\n');
        lab.sent=[];lab.key('docs',{key:'v',ctrlKey:true});await lab.choose('keep');await lab.wait('both',()=>lab.row('docs/store-2.go'));
        const both=lab.copies();
        await lab.undo();await lab.wait('one of them',()=>!lab.row('docs/store-2.go'));
        lab.key('docs',{key:'c',ctrlKey:true});lab.sent=[];lab.key('docs/guide.md',{key:'v',ctrlKey:true});await lab.rest(150);
        return {ok:stays&&both.endsWith('store.go > docs/store-2.go')&&!lab.copies(),stays,both};
    }`)

	step("what is not in the copy is named", `async()=>{
        lab.copying={skipped:{count:2,paths:['/workspace/docs/socket','/workspace/docs/pipe']},changed:{count:1,paths:['/workspace/docs/guide.md']}};
        await CodeStudioApp.openFile('/workspace/docs/store.go',true);const tab=csState().openTabs[0];await lab.wait('the editor',()=>tab.view);
        tab.view.dispatch({changes:{from:0,insert:'later '}});await csFrame();
        lab.key('docs',{key:'ArrowDown',shiftKey:true,altKey:true});await lab.wait('the copy',()=>lab.row('docs copy'));
        const said=await lab.said('docs copy');lab.copying={};
        await CodeStudioApp.command('closeTab',[0,true],csState().windowId);
        await lab.undo();await lab.wait('the copy to go',()=>!lab.row('docs copy'));
        return {ok:said.includes('socket, pipe')&&said.includes('guide.md')&&said.includes('store.go'),said};
    }`)

	step("a copy that is not complete is no copy: what is missing is named, and what may be left of it", `async()=>{
        // The words of each refusal: the notice before it is closed first.
        const refused=async answer=>{
            document.querySelector('.cs-notice > .cs-iconbtn')?.click();await lab.wait('no notice',()=>!document.querySelector('.cs-notice'));
            lab.copying=answer;lab.key('docs',{key:'ArrowDown',shiftKey:true,altKey:true});
            return (await lab.wait('the notice',()=>document.querySelector('.cs-notice'))).textContent;
        };
        const full=await refused({status:507,code:'disk_full',missing:{count:5,paths:['/workspace/docs/big.bin','/workspace/docs/store.go']},left:['/workspace/.aurago-copy-1f']});
        const failed=await refused({status:502,code:'copy_failed'}), rest=await refused({status:502,code:'copy_failed',left:['/workspace/.aurago-copy-2f']});
        const ended=await refused({status:503,code:'interrupted'}), unsure=await refused({status:503,code:'interrupted',may_have_changed:true});
        const none=!lab.row('docs copy'), done=await refused({left:['/workspace/.aurago-copy-3f']});
        lab.copying={};await lab.wait('the copy',()=>lab.row('docs copy'));
        await lab.undo();await lab.wait('the copy to go',()=>!lab.row('docs copy'));
        return {ok:full.includes('big.bin, store.go')&&full.includes('3')&&full.includes('copy-1f')&&rest.includes('copy-2f')&&!rest.startsWith(failed)&&unsure.includes(lab.word('codeStudio.lostNothing','The answer got lost. Looking again shows that nothing has changed.'))&&ended.includes(lab.word('codeStudio.errorInterrupted','AuraGo has interrupted this. Try again.'))&&none&&done.includes('copy-3f'),full,failed,rest,ended,unsure,none,done};
    }`)

	step("an undo that takes long says so, and one that nobody answered can be tried again", `async()=>{
        lab.key('internal',{key:'ArrowDown',shiftKey:true,altKey:true});await lab.wait('the copy',()=>lab.row('internal copy'));await lab.said('internal copy');
        const word=(key,english)=>lab.word('codeStudio.'+key,english), gate=lab.pause('DELETE','file');
        await lab.undo();await lab.wait('the request',()=>gate.reached);
        const runs=await lab.said(word('undoRuns','Undoing…')), turns=csShown(document.querySelector('.cs-notice .cs-loader'));
        // The container is busy: nothing was changed, and the way back stays.
        lab.refusing={method:'DELETE',route:'file',status:503,code:'workspace_unavailable'};gate.release();
        const said=await lab.said(word('undoNothing','Nothing was undone')), again=document.querySelector('.cs-notice [data-notice-action="again"]');
        const kept=!!lab.row('internal copy'), sign=!!document.querySelector('.cs-notice .cs-loader');
        lab.refusing=null;again.click();await lab.wait('the copy to go',()=>!lab.row('internal copy'));
        const done=await lab.said('internal copy'), over=!document.querySelector('.cs-notice [data-notice-action="again"]');
        return {ok:turns&&kept&&!sign&&over&&lab.text('internal/store/store.go')!==undefined,runs,turns,said,kept,sign,done,over};
    }`)

	step("a copy that takes long says so and can be stopped", `async()=>{
        const gate=lab.pause('POST','file/copy');
        lab.key('internal',{key:'ArrowDown',shiftKey:true,altKey:true});
        await lab.wait('the request',()=>gate.reached);
        const strip=await lab.wait('the strip',()=>csShown(lab.get('[data-tree-job]'))&&lab.get('[data-tree-job]'));
        const text=strip.textContent;strip.querySelector('button').click();gate.release();
        await lab.wait('the end',()=>!csShown(lab.get('[data-tree-job]')));await lab.rest(150);
        return {ok:text.includes('internal')&&!lab.row('internal copy')&&!document.querySelector('.cs-notice .is-danger'),text};
    }`)

	step("what is cut looks cut until Escape, and the menu says what it does", `async()=>{
        lab.key('internal',{key:'x',ctrlKey:true});await csFrame();
        const cut=lab.row('internal').classList.contains('is-cut-top')&&!!lab.row('internal').getAttribute('aria-description');
        let menu=await lab.menu('docs');const paste=menu['tree-paste'].textContent;await lab.close();
        lab.key('internal','Escape');await csFrame();
        const back=!lab.row('internal').classList.contains('is-cut');
        menu=await lab.menu('docs');const none=!menu['tree-paste'], all=['tree-cut','tree-copy','tree-duplicate','download'].every(id=>menu[id]);await lab.close();
        return {ok:cut&&paste.includes('internal')&&back&&none&&all,cut,paste,back,none,all};
    }`)

	step("the commands of the menu Edit work on the row the keyboard was on", `async()=>{
        const run=id=>CodeStudioApp.command(id,[],csState().windowId);
        lab.row('go.mod').focus();run('tree-copy');lab.row('docs').focus();lab.sent=[];run('tree-paste');
        await lab.wait('the copy',()=>lab.row('docs/go.mod'));const pasted=lab.copies();
        await lab.wait('the keyboard on it',()=>document.activeElement===lab.row('docs/go.mod'));
        run('tree-duplicate');await lab.wait('one more',()=>lab.row('docs/go copy.mod'));const doubled=lab.copies();
        await lab.said('go copy.mod');await lab.undo();await lab.wait('it to go',()=>!lab.row('docs/go copy.mod'));
        lab.row('docs/go.mod').focus();run('tree-cut');lab.row('internal').focus();run('tree-paste');
        await lab.wait('the way there',()=>lab.row('internal/go.mod')&&!lab.row('docs/go.mod'));
        lab.trees.local.files.delete('/workspace/internal/go.mod');await lab.fresh('internal');
        return {ok:pasted==='go.mod > docs/go.mod'&&doubled==='docs/go.mod > docs/go copy.mod',pasted,doubled};
    }`)

	step("a folder is downloaded as ZIP, with its repository only where there is one", `async()=>{
        lab.downloads=[];
        let menu=await lab.menu('docs');const plain=!menu['download-git'];menu.download.click();await lab.rest(50);
        lab.trees.local.files.set('/workspace/docs/.git/HEAD','ref\n');await lab.fresh('docs');await lab.wait('the repository',()=>csState().fileTree.withGit.has('/workspace/docs'));
        menu=await lab.menu('docs');menu['download-git'].click();await lab.rest(50);
        menu=await lab.menu('go.mod');const file=!menu['download-git'];menu.download.click();await lab.rest(50);
        lab.trees.local.files.delete('/workspace/docs/.git/HEAD');await lab.fresh('docs');
        const seen=lab.downloads.map(([name,query])=>name+' '+decodeURIComponent(query)).join();
        return {ok:plain&&file&&seen==='docs.zip ?path=/workspace/docs,docs.zip ?path=/workspace/docs&git=1,go.mod ?path=/workspace/go.mod',plain,file,seen};
    }`)

	step("with Ctrl a drag copies, and it says which of the two will happen", `async()=>{
        const row=()=>lab.row('go.mod'), data=new DataTransfer();lab.sent=[];
        const over=(target,ctrlKey)=>{const box=target.getBoundingClientRect();const event=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:data,ctrlKey,clientX:box.left+40,clientY:box.top+8});target.dispatchEvent(event);return document.querySelector('.cs-drop-word').textContent;};
        lab.drag('dragstart',row(),data);
        const move=over(lab.row('docs'),false), copy=over(lab.row('docs'),true), here=over(lab.row('README.md'),false), beside=over(lab.row('README.md'),true);
        const word=document.querySelector('.cs-drop-word').getBoundingClientRect(), root=csRoot().getBoundingClientRect();
        const box=lab.row('docs').getBoundingClientRect();
        over(lab.row('docs'),true);lab.row('docs').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data,ctrlKey:true,clientX:box.left+40,clientY:box.top+8}));lab.drag('dragend',row(),data);
        await lab.wait('the copy',()=>lab.row('docs/go.mod'));
        const sent=lab.copies(), gone=!document.querySelector('.cs-drop-word'), stays=!!row();
        await lab.undo();await lab.wait('the copy to go',()=>!lab.row('docs/go.mod'));
        return {ok:new Set([move,copy,here,beside]).size===4&&move.includes('docs')&&copy.includes('docs')&&word.right<=root.right&&word.bottom<=root.bottom&&sent==='go.mod > docs/go.mod'&&gone&&stays,move,copy,here,beside,sent,gone,stays};
    }`)

	step("strange names are copied as they are", `async()=>{
        const names=['-rf "x" $(id) '+String.fromCharCode(10)+' .txt','ü'.repeat(125)+'.md','u'+String.fromCharCode(0x308)+'.txt','end '];
        const files=lab.trees.local.files;names.forEach(name=>files.set('/workspace/odd/'+name,name));
        await lab.fresh('odd');lab.row('odd').click();
        const find=path=>lab.all('.cs-tree-item').find(row=>row.dataset.filePath===path);
        const result=[];
        for(const name of names){
            const before=new Set(files.keys()), row=await lab.wait('the row',()=>find('/workspace/odd/'+name));
            row.focus();csKey(row,{key:'ArrowDown',shiftKey:true,altKey:true});
            const made=await lab.wait('its copy',()=>[...files.keys()].find(path=>!before.has(path)));
            await lab.wait('the row of it',()=>find(made));
            result.push([files.get(made)===name,new TextEncoder().encode(made.split('/').pop()).length<=255,made.split('/').pop()]);
        }
        [...files.keys()].filter(path=>path.startsWith('/workspace/odd/')).forEach(path=>files.delete(path));
        await CodeStudioApp.command('refresh',[],csState().windowId);await lab.wait('the end of it',()=>!lab.row('odd'));
        return {ok:result.every(([text,short])=>text&&short)&&result[2][2].normalize('NFC')!==result[2][2],result};
    }`)

	step("another window of the workspace pastes it, one of another workspace says why it cannot", `async()=>{
        const first=csState();
        codeStudioTest.openApp('code-studio',{forceNew:true});
        await csWait(()=>CodeStudioApp.instances.size===2&&[...CodeStudioApp.instances.values()].every(item=>item.booted&&item.phase==='ready'),20000);
        const second=[...CodeStudioApp.instances.values()].find(item=>item!==first);
        const row=(instance,name)=>instance.root.querySelector('.cs-tree-item[data-file-path="/workspace/'+name+'"]');
        CodeStudioApp.command('showView',['files'],second.windowId);
        await lab.wait('its tree',()=>row(second,'go.mod'));
        const press=(instance,name,init)=>{const element=row(instance,name);element.focus();csKey(element,init);};
        press(first,'go.mod',{key:'x',ctrlKey:true});await csFrame();
        const both=row(first,'go.mod').classList.contains('is-cut')&&row(second,'go.mod').classList.contains('is-cut');
        press(first,'go.mod',{key:'c',ctrlKey:true});lab.sent=[];
        press(second,'docs',{key:'v',ctrlKey:true});
        await lab.wait('the copy in both',()=>row(second,'docs/go.mod')&&row(first,'docs/go.mod'));
        const sent=lab.copies();
        await lab.wait('undo',()=>second.root.querySelector('[data-notice-action="undo"]')).then(button=>button.click());
        await lab.wait('the end of it',()=>!row(second,'docs/go.mod')&&!row(first,'docs/go.mod'));
        // The workspace of the second window becomes another one: the same path means another file there.
        press(first,'go.mod',{key:'c',ctrlKey:true});
        CodeStudioApp.command('switchWorkspace',['ws-2',{connected:true,workspace:{id:'ws-2',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}],second.windowId);
        await lab.wait('the other workspace',()=>second.workspaceId==='ws-2'&&row(second,'other.txt'));
        lab.sent=[];press(second,'other.txt',{key:'v',ctrlKey:true});await lab.rest(200);
        const none=!lab.copies();
        const other=row(second,'other.txt');other.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:120,clientY:200}));
        const item=await lab.wait('the menu',()=>document.querySelector('.cs-menu-item[data-menu-id="tree-paste"]'));
        const why=document.getElementById(item.getAttribute('aria-describedby'))?.textContent||'';
        const off=item.disabled||item.getAttribute('aria-disabled')==='true';
        csKey(document.activeElement,{key:'Escape'});
        return {ok:both&&sent==='go.mod > docs/go.mod'&&none&&off&&why.includes('go.mod'),both,sent,none,off,why};
    }`)

	step("a window that leaves the workspace while a copy is made keeps the way back for later", `async()=>{
        const [first,second]=[...CodeStudioApp.instances.values()];
        const row=(instance,name)=>instance.root.querySelector('.cs-tree-item[data-file-path="/workspace/'+name+'"]');
        const go=(instance,id)=>CodeStudioApp.command('switchWorkspace',id==='local'?['local']:[id,{connected:true,workspace:{id,kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}],instance.windowId);
        const gate=lab.pause('POST','file/copy');
        const element=row(first,'docs');element.focus();csKey(element,{key:'ArrowDown',shiftKey:true,altKey:true});
        await lab.wait('the request',()=>gate.reached);
        const going=go(first,'ws-2');await lab.wait('the other workspace',()=>first.workspaceId==='ws-2');gate.release();await going;
        await lab.wait('its files',()=>row(first,'other.txt'));await lab.rest(300);
        const made=lab.text('docs copy/guide.md')==='# Guide\n', here=lab.text('docs copy/guide.md','ws-2')===undefined;
        await go(first,'local');
        const undo=await lab.wait('undo',()=>first.root.querySelector('[data-notice-action="undo"]'));undo.click();
        await lab.wait('the copy to go',()=>lab.text('docs copy/guide.md')===undefined);
        codeStudioTest.closeWindow(second.windowId);await csWait(()=>CodeStudioApp.instances.size===1,8000);
        return {ok:made&&here&&lab.text('docs/guide.md')==='# Guide\n',made,here};
    }`)

	step("a read-only desktop copies nothing and says why, but still downloads", `async()=>{
        const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
        policy(true);await csFrame();await csFrame();lab.sent=[];
        lab.key('go.mod',{key:'c',ctrlKey:true});lab.key('docs',{key:'v',ctrlKey:true});lab.key('docs',{key:'x',ctrlKey:true});lab.key('docs',{key:'ArrowDown',shiftKey:true,altKey:true});await lab.rest(200);
        const nothing=!lab.sent.some(item=>item.method!=='GET')&&!lab.row('docs').classList.contains('is-cut');
        const menu=await lab.menu('docs');
        const off=id=>menu[id].disabled||menu[id].getAttribute('aria-disabled')==='true', why=id=>!!document.getElementById(menu[id].getAttribute('aria-describedby'))?.textContent;
        const locked=['tree-cut','tree-copy','tree-duplicate'].every(id=>off(id)&&why(id)), open=!off('download');
        await lab.close();policy(false);await csFrame();
        return {ok:nothing&&locked&&open,nothing,locked,open};
    }`)

	step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
