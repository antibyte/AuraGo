package ui

import "testing"

func TestDesktopCodeStudioCreatePreservesExistingFile(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result := page.MustEval(`async()=>{
        await csWait(()=>csRoot()?.querySelector('.cs-tree-item'));
        const app=CodeStudioApp,id=csState().windowId;
        await app.openFile('/workspace/main.go',true,id);
        const tab=csState().openTabs[0],before=(await app.api.file(tab.path)).content;
        const creating=app.command('createNewFile',[],id);
        const field=await csWait(()=>csRoot().querySelector('[data-tree-name]'));
        // The tree refuses a name it knows. A file made elsewhere since the last look is refused by the server.
        const name=value=>{field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));csKey(field,{key:'Enter'});};
        await app.api.writeFile('/workspace/elsewhere.go','made elsewhere\n');
        for(const taken of ['main.go','elsewhere.go']){name(taken);await csWait(()=>!field.readOnly&&field.getAttribute('aria-invalid')==='true');field.removeAttribute('aria-invalid');}
        csKey(field,{key:'Escape'});await creating;
        if((await app.api.file('/workspace/elsewhere.go')).content!=='made elsewhere\n')return false;
        return (await app.api.file(tab.path)).content===before && tab.view.state.doc.toString()===before && fixtureErrors.length===0;
    }`)
	if !result.Bool() {
		t.Fatal("New File changed an existing document")
	}
}

func TestDesktopCodeStudioSaveOwnership(t *testing.T) {
	cases := []struct{ name, script string }{
		{"save keeps later edits dirty", `
            const saving=app.saveCurrentFile(id);await csWait(()=>releases.length===1);
            tab.view.dispatch({changes:{from:0,insert:'// later\n'}});
            releases.shift()();await saving;
            const disk=await app.api.file(tab.path);
            return tab.modified && tab.content.includes('// later') && !disk.content.includes('// later');`},
		{"save all keeps later edits after switching tabs", `
            const saving=app.command('saveAllFiles',[],id);await csWait(()=>releases.length===1);
            tab.view.dispatch({changes:{from:0,insert:'// later\n'}});
            await app.openFile('/workspace/README.md',true,id);
            releases.shift()();await saving;
            return tab.modified && tab.content.includes('// later') && !(await app.api.file(tab.path)).content.includes('// later');`},
		{"overlapping saves are serialized", `
            const first=app.saveCurrentFile(id);await csWait(()=>releases.length===1);
            tab.view.dispatch({changes:{from:0,insert:'// later\n'}});
            const second=app.saveCurrentFile(id);await Promise.resolve();await Promise.resolve();
            const serialized=releases.length===1;
            releases.shift()();await first;await csWait(()=>releases.length===1);
            releases.shift()();await second;
            return serialized && !tab.modified && (await app.api.file(tab.path)).content===tab.content;`},
		{"run starts what was there when it was asked for", `
            const running=app.command('runCurrentFile',[],id);await csWait(()=>releases.length===1);
            tab.view.dispatch({changes:{from:0,insert:'// later\n'}});
            const early=runs;
            releases.shift()();await running;
            const saved=(await app.api.file('/workspace/main.go')).content;
            return early===0 && runs===1 && releases.length===0 && tab.modified && saved.startsWith('// snapshot\n') && !saved.includes('// later');`},
		{"closed document cannot complete a run", `
            const running=app.command('runCurrentFile',[],id);await csWait(()=>releases.length===1);
            await app.command('closeTab',[0,true],id);
            releases.shift()();await running;
            return runs===0 && target.openTabs.length===0;`},
		{"rename waits for pending saves", `
            const saving=app.saveCurrentFile(id);await csWait(()=>releases.length===1);
            csKey(csRoot().querySelector('[data-file-path="/workspace/main.go"]'),{key:'F2'});
            const field=await csWait(()=>csRoot().querySelector('[data-tree-name]'));
            field.value='renamed.go';field.dispatchEvent(new Event('input',{bubbles:true}));csKey(field,{key:'Enter'});await csWait(()=>!!tab.pathMutation);
            const waited=mutations===0;
            releases.shift()();await saving;await csWait(()=>tab.path==='/workspace/renamed.go');
            return waited && (await app.api.file(tab.path)).content===tab.content && (await fetch('/api/code-studio/file?path=%2Fworkspace%2Fmain.go')).status===404;`},
		{"delete waits for pending saves", `
            const saving=app.saveCurrentFile(id);await csWait(()=>releases.length===1);
            csKey(csRoot().querySelector('[data-file-path="/workspace/main.go"]'),{key:'Delete'});
            (await csWait(()=>document.querySelector('.cs-modal-backdrop [data-choice="delete"]'))).click();await csWait(()=>!!tab.pathMutation);
            const waited=mutations===0;
            releases.shift()();await saving;await csWait(()=>!target.openTabs.includes(tab));
            return waited && (await fetch('/api/code-studio/file?path=%2Fworkspace%2Fmain.go')).status===404;`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			page, _ := newCodeStudioBrowser(t)
			result, err := page.Eval(`async()=>{
                await csWait(()=>csState()?.terminalSessions.length);
                const app=CodeStudioApp,target=csState(),id=target.windowId;
                await app.openFile('/workspace/main.go',true,id);
                const tab=target.openTabs[0];tab.view.dispatch({changes:{from:0,insert:'// snapshot\n'}});
                const originalFetch=window.fetch,releases=[];let runs=0,mutations=0;
                window.fetch=async(url,opts)=>{
                    if(String(url)==='/api/code-studio/file'&&opts?.method==='PUT')await new Promise(r=>releases.push(r));
                    if(String(url)==='/api/code-studio/runs'&&opts?.method==='POST')runs++;
                    if(opts?.method==='PATCH'||opts?.method==='DELETE')mutations++;
                    return originalFetch(url,opts);
                };
                try {` + tc.script + `} finally {window.fetch=originalFetch;releases.forEach(r=>r());}
            }`)
			if err != nil || !result.Value.Bool() {
				t.Fatalf("save ownership failed: %v", err)
			}
		})
	}
}

func TestDesktopCodeStudioFailedSaveStopsRun(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,id=csState().windowId;
        await app.openFile('/workspace/main.go',true,id);
        const tab=csState().openTabs[0];tab.view.dispatch({changes:{from:0,insert:'// unsaved\n'}});
        const originalFetch=window.fetch;let runs=0;
        window.fetch=async(url,opts)=>{
            if(String(url)==='/api/code-studio/file'&&opts?.method==='PUT')return new Response(JSON.stringify({error:'disk full'}),{status:500});
            if(String(url)==='/api/code-studio/runs'&&opts?.method==='POST')runs++;
            return originalFetch(url,opts);
        };
        try {await app.command('runCurrentFile',[],id);return runs===0 && tab.modified;}
        finally {window.fetch=originalFetch;}
    }`).Bool() {
		t.Fatal("Run executed after a failed save")
	}
}

func TestDesktopCodeStudioAsyncWindows(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        // Reading the project asks for the same folder.
        await csWait(()=>csState()?.terminalSessions.length&&csInner('projectsAreRead')());
        const app=CodeStudioApp,first=csState(),originalFetch=window.fetch;
        let releaseList,releaseStatus,listWaiting=false,statusWaiting=false,second;
        window.fetch=async(url,opts)=>{
            if(String(url)==='/api/code-studio/files?path=%2Fworkspace%2Fsrc'&&!listWaiting){
                listWaiting=true;await new Promise(r=>{releaseList=r;});
            }
            if(String(url)==='/api/code-studio/status'){
                statusWaiting=true;await new Promise(r=>{releaseStatus=r;});
            }
            return originalFetch(url,opts);
        };
        try {
            await app.openFile('/workspace/src/util/helpers.py',true,first.windowId);
            await csWait(()=>listWaiting);codeStudioTest.openApp('code-studio',{forceNew:true});
            await csWait(()=>statusWaiting);second=[...app.instances.values()].find(item=>item!==first);
            releaseList();await csWait(()=>!!first.treeCache['/workspace/src/util']);
            return first.expandedDirs.has('/workspace/src/util')&&!second.expandedDirs.has('/workspace/src/util');
        } finally {
            window.fetch=originalFetch;releaseList?.();releaseStatus?.();
            if(second){await csWait(()=>second.phase==='ready');codeStudioTest.closeWindow(second.windowId);}
        }
    }`).Bool() {
		t.Fatal("async work modified another window")
	}
}

func TestDesktopCodeStudioIgnoresStaleRequests(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        // Reading the project asks for the same folder.
        await csWait(()=>csState()?.terminalSessions.length&&csInner('projectsAreRead')());
        const app=CodeStudioApp,target=csState(),id=target.windowId,originalFetch=window.fetch;
        let release;
        window.fetch=async(url,opts)=>{
            if(String(url)==='/api/code-studio/files?path=%2Fworkspace%2Fsrc')await new Promise(r=>{release=r;});
            return originalFetch(url,opts);
        };
        try {
            const old=app.refreshFiles('/workspace/src',id);await csWait(()=>release);
            await app.refreshFiles('/workspace',id);release();await old;
            const current=target.currentPath==='/workspace'&&target.files.some(f=>f.path==='/workspace/main.go');
            release=null;
            const disposed=app.refreshFiles('/workspace/src',id);await csWait(()=>release);
            // The tree changes to the folder at once. What answers after the window is gone changes nothing any more.
            const files=target.files,listed=target.treeCache['/workspace/src'];
            app.dispose(id);release();await disposed;
            return current && !app.instances.has(id) && target.files===files && target.treeCache['/workspace/src']===listed;
        } finally {window.fetch=originalFetch;release?.();}
    }`).Bool() {
		t.Fatal("stale or disposed request changed the explorer")
	}
}

// The code of an answer can take the place of what the question was about, and of nothing else. What the comparison in the editor
// does with it is a test of its own.
func TestDesktopCodeStudioSuggestions(t *testing.T) {
	const (
		reply   = "So:\n\n```go\nfunc Put(a int) int { return a + 1 }\n```"
		offered = `!!au.last().querySelector('[data-agent-apply]:not(:disabled)')`
		pick    = `v.dispatch({selection:{anchor:v.state.doc.line(3).from,head:v.state.doc.line(5).to}});await csFrame();`
	)
	lab := newCodeStudioAuraLab(t)
	lab.mode("ask")
	lab.open(0, "/workspace/store/store.go")
	begin := func(action string) *auraLabTurn {
		t.Helper()
		known := lab.count()
		lab.do(`CodeStudioApp.command('` + action + `',[],au.window().windowId)`)
		return lab.arrives(known)
	}
	ask := func(action string) {
		t.Helper()
		turn := begin(action)
		turn.say(reply)
		turn.done()
		lab.idle()
	}
	take := func(what, condition string) {
		t.Helper()
		lab.do(`csLab.diffs=[]`)
		lab.click(`au.last().querySelector('[data-agent-apply]')`)
		lab.until(what, `csLab.diffs.length===1&&csLab.diffs[0].path==='/workspace/store/store.go'&&csLab.diffs[0].replacement.includes('a + 1')&&`+condition)
	}

	lab.do(`const v=ks.front(0).view;` + pick)
	for _, action := range []string{"tests", "explain"} {
		ask(action)
		lab.is(action+" does not replace the selected lines", `!(`+offered+`)&&!!au.last().querySelector('[data-agent-copy]')`)
	}
	ask("refactor")
	take("the selected lines", `csLab.diffs[0].old==='func Put(a int) int {\n\treturn a\n}'&&!csLab.diffs[0].second`)

	lab.do(`const v=ks.front(0).view;v.dispatch({selection:{anchor:0}});await csFrame();`)
	for _, action := range []string{"tests", "explain"} {
		ask(action)
		lab.is(action+" does not replace the file", `!(`+offered+`)&&!!au.last().querySelector('[data-agent-copy]')`)
	}
	ask("refactor")
	lab.open(0, "/workspace/README.md")
	take("the whole file of the question, not the one in front", `csLab.diffs[0].from===0&&csLab.diffs[0].old===ks.text(0,'/workspace/store/store.go')&&ks.front(0).path==='/workspace/store/store.go'`)
	lab.is("the file that was in front stays as it is", `ks.text(0,'/workspace/README.md')==='# Orbit\n'&&!ks.tab(0,'/workspace/README.md').modified`)
	lab.do(`const v=ks.front(0).view;v.dispatch({changes:{from:0,insert:'// changed\n'}});`)
	lab.until("no offer for a text that is another one", `!(`+offered+`)&&!!au.last().querySelector('[data-agent-copy]')`)
	lab.do(`ks.front(0).view.dispatch({changes:{from:0,to:11}});`)
	lab.until("the offer comes back with the text", offered)

	lab.do(`CodeStudioApp.command('splitEditor',['right'],au.window().windowId);await csWait(()=>ks.front(0).secondaryView,4000);const v=ks.front(0).secondaryView;v.focus();` + pick)
	ask("comments")
	lab.do(`ks.front(0).secondaryView.focus();`)
	take("the selected lines of the second pane", `csLab.diffs[0].old.startsWith('func Put')&&csLab.diffs[0].second`)

	turn := begin("refactor")
	turn.say("```go\nold reply\n```")
	lab.until("the text", `au.last().textContent.includes('old reply')`)
	lab.click(`au.$('[data-agent-stop]')`)
	turn.stopped()
	lab.idle()
	lab.is("half an answer is not offered", `au.turn().status==='stopped'&&!(`+offered+`)`)
	ask("comments")
	take("the newer one", `!csLab.diffs[0].replacement.includes('old reply')`)

	lab.do(`CodeStudioApp.command('splitEditor',['right'],au.window().windowId);const v=ks.front(0).view;v.focus();v.dispatch({selection:{anchor:0},changes:{from:v.state.doc.length,insert:'// long\n'.repeat(12000)}});await csFrame();`)
	ask("refactor")
	lab.is("a file of which Aura has seen only a part is not replaced", `!(`+offered+`)&&au.turn().request.along.context.current_content.length<ks.text(0,'/workspace/store/store.go').length`)
	lab.clean()
}

func TestDesktopCodeStudioEditorRetention(t *testing.T) {
	for _, split := range []bool{false, true} {
		t.Run(map[bool]string{false: "single", true: "split"}[split], func(t *testing.T) {
			page, _ := newCodeStudioBrowser(t)
			if !page.MustEval(`async(split)=>{
                await csWait(()=>csState()?.terminalSessions.length);
                const app=CodeStudioApp,target=csState(),id=target.windowId;
                await app.api.writeFile('/workspace/README.md',Array.from({length:160},(_,i)=>'line '+i).join('\n'));
                await app.openFile('/workspace/README.md',true,id);
                const tab=target.openTabs[0],before=tab.content;
                if(split)app.command('splitEditor',['right'],id);
                const view=split?tab.secondaryView:tab.view;
                view.dispatch({changes:{from:0,insert:'marker\n'},selection:{anchor:3}});
                await csWait(()=>view.scrollDOM.scrollHeight>1000).catch(()=>{throw new Error('long document did not lay out');});
                view.scrollDOM.scrollTop=500;
                await new Promise(r=>requestAnimationFrame(r));
                const scrollTop=view.scrollDOM.scrollTop;
                await app.openFile('/workspace/styles.css',true,id);
                document.body.dataset.theme='fruity';document.body.dataset.fruityMode='light';
                await app.openFile(tab.path,true,id);
                const restored=split?tab.secondaryView:tab.view;
                const selection=restored.state.selection.main.head===3;
                await csWait(()=>Math.abs(restored.scrollDOM.scrollTop-scrollTop)<2).catch(()=>{throw new Error('scroll restore '+JSON.stringify({expected:scrollTop,actual:restored.scrollDOM.scrollTop,saved:(split?tab.secondaryEditorSnapshot:tab.editorSnapshot)?.top}));});
                if(split){restored.focus();csKey(restored.contentDOM,{ctrlKey:true,key:'z',code:'KeyZ'});}
                else target.cmModule.undo(tab.view);
                const undone=tab.content===before && (!split||tab.secondaryView.state.doc.toString()===before);
                const exhausted=!target.cmModule.undo(tab.view);
                return selection && undone && exhausted;
            }`, split).Bool() {
				t.Fatal("editor selection or undo was lost across tab/theme changes")
			}
		})
	}
}

// An open editor swaps its syntax palette and dark flag when the desktop colour scheme changes, and the
// window's observer is gone once the window is disposed.
func TestDesktopCodeStudioEditorFollowsSchemeLive(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,target=csState(),id=target.windowId,body=document.body,settle=()=>new Promise(r=>setTimeout(r,60));
        body.dataset.scheme='dark';
        await app.openFile('/workspace/README.md',true,id);
        const view=target.openTabs[0].view,dark=()=>view.state.facet(target.cmModule.EditorView.darkTheme),darkClasses=view.themeClasses;
        if(!dark())return false;
        body.dataset.scheme='light';await settle();
        const lightClasses=view.themeClasses;
        if(dark()||lightClasses===darkClasses||!view.dom.className.includes(lightClasses))return false;
        body.dataset.scheme='dark';await settle();
        if(!dark()||view.themeClasses!==darkClasses)return false;
        app.dispose(id);body.dataset.scheme='light';
        return target.schemeObserver.takeRecords().length===0;
    }`).Bool() {
		t.Fatal("an open Code Studio editor kept its palette after the colour scheme changed, or its observer outlived the window")
	}
}

func TestDesktopCodeStudioTextareaRetention(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,target=csState(),id=target.windowId;target.editorType='textarea';
        await app.openFile('/workspace/README.md',true,id);
        const tab=target.openTabs[0];tab.view.setValue('unsaved text');tab.view.textarea.setSelectionRange(2,5);
        await app.openFile('/workspace/styles.css',true,id);await app.openFile(tab.path,true,id);
        return tab.modified && tab.content==='unsaved text' && tab.view.textarea.selectionStart===2 && tab.view.textarea.selectionEnd===5;
    }`).Bool() {
		t.Fatal("textarea remount lost dirty state or selection")
	}
}

func TestDesktopCodeStudioDirectoryLaunch(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const first=csState(),originalFetch=window.fetch;let directoryReads=0;
        window.fetch=(url,opts)=>{
            if(String(url)==='/api/code-studio/file?path=%2Fworkspace%2Fsrc')directoryReads++;
            return originalFetch(url,opts);
        };
        try {
            codeStudioTest.openApp('code-studio',{path:'/workspace/src'});
            await csWait(()=>first.currentPath==='/workspace/src'&&first.files.some(f=>f.name==='app.js'));
            codeStudioTest.openApp('code-studio',{path:'/workspace/src',forceNew:true});
            await csWait(()=>[...CodeStudioApp.instances.values()].some(s=>s!==first&&s.currentPath==='/workspace/src'&&s.terminalSessions.length));
            const second=[...CodeStudioApp.instances.values()].find(s=>s!==first);
            await CodeStudioApp.openPath('/workspace/src/app.js',true,second.windowId);
            return directoryReads===0 && second.openTabs[second.activeTabIndex].path==='/workspace/src/app.js' && fixtureErrors.length===0;
        } finally {window.fetch=originalFetch;}
    }`).Bool() {
		t.Fatal("opening a directory attempted to read it as a file")
	}
}

func TestDesktopCodeStudioTerminalRouting(t *testing.T) {
	for _, closeOrigin := range []bool{false, true} {
		t.Run(map[bool]string{false: "switch", true: "close"}[closeOrigin], func(t *testing.T) {
			page, _ := newCodeStudioBrowser(t)
			if !page.MustEval(`async(closeOrigin)=>{
                await csWait(()=>csState()?.terminalSessions[0]?.ws?.readyState===1);
                const app=CodeStudioApp,target=csState(),id=target.windowId;
                await app.openFile('/workspace/src/app.js',true,id);
                csRoot().querySelector('[data-view-action="new-terminal"]').click();
                await csWait(()=>target.terminalSessions[1]?.ws?.readyState===1);
                const origin=target.terminalSessions[1],first=target.terminalSessions[0];
                const aliases=target.terminal===origin.term&&target.ws===origin.ws&&target.fitAddon===origin.fitAddon;
                const text=term=>Array.from({length:term.buffer.active.length},(_,i)=>term.buffer.active.getLine(i).translateToString()).join('');
                const marker='hello from code studio';
                await app.command('runCurrentFile',[],id);
                await csWait(()=>csRunScreen()?.text.includes(marker));
                const alone=![first,origin].some(session=>text(session.term).includes(marker))&&target.terminal===origin.term;
                csRoot().querySelector(closeOrigin?'[data-terminal-tab="1"] [data-terminal-close]':'[data-terminal-tab="0"]').click();
                await new Promise(r=>requestAnimationFrame(r));
                return aliases && alone && target.terminal===first.term && target.runScreens.length===1 && fixtureErrors.length===0;
            }`, closeOrigin).Bool() {
				t.Fatal("Run output or terminal aliases followed the wrong session")
			}
		})
	}
}

func TestDesktopCodeStudioGitDiffPath(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	if !page.MustEval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const originalFetch=window.fetch,path=' spaced Grüße.txt ';let requested;
        window.fetch=(url,opts)=>{
            if(String(url)==='/api/code-studio/git/status')return Promise.resolve(new Response(JSON.stringify({branch:'main',changes:[{status:'M',path}],log:[]})));
            if(String(url).startsWith('/api/code-studio/git/file?')&&new URL(url,location.href).searchParams.get('ref')===':0')requested=new URL(url,location.href).searchParams.get('path');
            return originalFetch(url,opts);
        };
        try {
            CodeStudioApp.command('toggleGitPanel',[],csState().windowId);
            await csWait(()=>csRoot().querySelector('[data-git-file]'));
            csRoot().querySelector('[data-git-file]').click();
            await csWait(()=>requested&&csRoot().querySelector('.cs-diff'));
            return requested===path && fixtureErrors.length===0;
        } finally {window.fetch=originalFetch;}
    }`).Bool() {
		t.Fatal("Git diff UI changed the filename")
	}
}
