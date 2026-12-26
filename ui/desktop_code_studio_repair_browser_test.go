package ui

import "testing"

func TestDesktopCodeStudioMenuIconsBrowser(t *testing.T) {
	for _, theme := range []string{"standard", "fruity"} {
		for _, scheme := range []string{"light", "dark"} {
			if theme == "standard" && scheme == "light" {
				continue
			}
			t.Run(theme+"/"+scheme, func(t *testing.T) {
				page, _ := newCodeStudioBrowser(t)
				result, err := page.Eval(`async(theme,scheme)=>{
                    await csWait(()=>csState()?.phase==='ready'&&csRunButton());
                    const settings=codeStudioTest.state.bootstrap.settings;
                    settings['appearance.theme']=theme;
                    settings['appearance.fruity_mode']=scheme;
                    settings['appearance.icon_theme']=theme==='fruity'?'whitesur':'papirus';
                    codeStudioTest.applyDesktopSettings();
                    await codeStudioTest.loadIconManifest();
                    const target=csState();
                    await CodeStudioApp.openFile('/workspace/main.go',true,target.windowId);
                    const missing=[];
                    const check=(root,selector)=>{
                        const slots=[...root.querySelectorAll(selector)];
                        if(!slots.length)throw new Error('No icons found for '+selector);
                        for(const slot of slots){
                            if(!slot.firstElementChild||slot.querySelector('.vd-symbol-fallback,.vd-icon-letter'))missing.push(slot.closest('button')?.textContent.trim());
                        }
                    };
                    check(document,'.vd-window-menu-icon:not(.empty)');
                    csMenuAction('view','command-palette');
                    const palette=await csWait(()=>document.querySelector('.cs-command-palette-backdrop'));
                    await Promise.all([...palette.querySelectorAll('img')].map(img=>img.decode()));
                    check(palette,'.cs-cp-item-icon');
                    return {missing,errors:fixtureErrors};
                }`, theme, scheme)
				if err != nil {
					t.Fatal(err)
				}
				if len(result.Value.Get("missing").Arr()) != 0 || len(result.Value.Get("errors").Arr()) != 0 {
					t.Fatalf("menu icons: %s", result.Value.JSON("", "  "))
				}
			})
		}
	}
}

func TestDesktopCodeStudioLivePolicyAndDrafts(t *testing.T) {
	for _, fallback := range []bool{false, true} {
		t.Run(map[bool]string{false: "codemirror", true: "textarea"}[fallback], func(t *testing.T) {
			page, _ := newCodeStudioBrowser(t)
			result, err := page.Eval(`async(fallback)=>{
                await csWait(()=>csState()?.terminalSessions[0]?.ws?.readyState===1);
                const app=CodeStudioApp,target=csState(),id=target.windowId;
                if(fallback)target.editorType='textarea';
                await app.openFile('/workspace/main.go',true,id);
                app.command('splitEditor',['right'],id);
                const tab=target.openTabs[0],draft='// retained draft\n'+tab.content;
                if(fallback)tab.view.setValue(draft);else tab.view.dispatch({changes:{from:0,insert:'// retained draft\n'}});
                const oldSocket=target.ws;
                app.command('toggleGitPanel',[],id);
                await csWait(()=>target.root.querySelector('[data-git-commit-msg]'));
                const message=target.root.querySelector('[data-git-commit-msg]');message.value='retained commit draft';message.dispatchEvent(new Event('input'));
                const policy=value=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:value}}));
                policy(true);
                const locked=target.readOnly&&tab.views.length===2&&tab.views.every(v=>fallback?v.textarea.readOnly:v.state.readOnly);
                const blocked=await app.saveCurrentFile(id)===false;
                await app.command('createNewFile',[],id);await app.command('runCurrentFile',[],id);
                await csFrame();
                const newTerminal=()=>target.root.querySelector('[data-view-action="new-terminal"]');
                const controls=csMenuItem('run','run-current',id).disabled&&csMenuItem('file','save',id).disabled&&csRunButton(target).disabled&&newTerminal().disabled&&target.root.querySelector('[data-git-commit]').disabled;
                csDeck(target).querySelector('[data-deck-menu-id="edit"]').click();
                const menu=await csWait(()=>document.querySelector('.cs-popover [role="menu"], .cs-popover[role="menu"]'));
                const reasons=[...menu.querySelectorAll('.cs-menu-item[aria-disabled="true"]')].map(item=>[item.querySelector('.cs-menu-label')?.textContent||item.textContent.trim(),item.querySelector('.cs-menu-reason')?.textContent||'']);
                const reasoned=reasons.length>=8&&reasons.every(([,reason])=>!!reason)&&!reasons.some(([label])=>/^(Find|Fold|Unfold)/.test(label));
                csKey(menu,{key:'Escape'});
                await csWait(()=>!menu.isConnected);
                await csWait(()=>oldSocket.readyState===3);
                const preserved=tab.content===draft&&tab.modified&&target.gitCommitMessage==='retained commit draft'&&!document.querySelector('.cs-modal-backdrop');
                await app.refreshFiles('/workspace/src',id);
                const readable=target.files.some(f=>f.name==='app.js');
                policy(false);
                await csFrame();
                const unlocked=!target.readOnly&&tab.views.every(v=>fallback?!v.textarea.readOnly:!v.state.readOnly)&&!csMenuItem('file','save',id).disabled&&!csRunButton(target).disabled;
                const saved=await app.saveCurrentFile(id);
                newTerminal().click();
                await csWait(()=>target.terminalSessions[0]?.ws?.readyState===1);
                return {locked,blocked,controls,reasoned,reasons,preserved,readable,unlocked,saved,errors:fixtureErrors};
            }`, fallback)
			if err != nil {
				t.Fatal(err)
			}
			for _, key := range []string{"locked", "blocked", "controls", "reasoned", "preserved", "readable", "unlocked", "saved"} {
				if !result.Value.Get(key).Bool() {
					t.Fatalf("policy/drafts: %s", result.Value.JSON("", "  "))
				}
			}
			if len(result.Value.Get("errors").Arr()) != 0 {
				t.Fatal(result.Value.JSON("", "  "))
			}
		})
	}
}

func TestDesktopCodeStudioPersistentTerminalDOMAndCleanup(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
        // What registers itself while the window starts does not count.
        await csWait(()=>csState()?.booted&&csState().terminalSessions[0]?.ws?.readyState===1);
        const app=CodeStudioApp,target=csState(),first=target.terminalSessions[0],firstElement=first.term.element;
        for(let was=-1;was!==target.disposers.length;await new Promise(done=>setTimeout(done,300)))was=target.disposers.length;
        const baseline=target.disposers.length;
        target.root.querySelector('[data-view-action="new-terminal"]').click();
        await csWait(()=>target.terminalSessions[1]?.ws?.readyState===1);
        const second=target.terminalSessions[1],secondSocket=second.ws;
        for(let i=0;i<6;i++)target.root.querySelector('[data-terminal-tab="'+(i%2)+'"]').click();
        target.root.querySelector('[data-terminal-tab="0"]').click();
        const visible=first.term.element===firstElement&&firstElement.isConnected&&firstElement.getBoundingClientRect().height>0&&firstElement.getBoundingClientRect().width>0&&second.pane.hidden;
        target.root.querySelector('[data-terminal-tab="1"] [data-terminal-close]').click();
        await csWait(()=>secondSocket.readyState===3);
        const released=!second.pane.isConnected&&!second.dataSubscription&&target.disposers.length===baseline;
        const socket=first.ws;app.dispose(target.windowId);await csWait(()=>socket.readyState===3);
        return {visible,released,closed:!first.pane.isConnected,errors:fixtureErrors};
    }`)
	if err != nil || !result.Value.Get("visible").Bool() || !result.Value.Get("released").Bool() || !result.Value.Get("closed").Bool() || len(result.Value.Get("errors").Arr()) != 0 {
		t.Fatalf("terminal DOM/lifecycle: %v %v", err, result)
	}
}

func TestDesktopCodeStudioLateStatusKeepsCurrentPolicy(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
        await csWait(()=>window.CodeStudioApp&&csState()?.phase==='ready'&&csRunButton());
        const app=CodeStudioApp,fetchBefore=window.fetch,host=document.createElement('div');host.style.cssText='width:900px;height:600px';document.body.appendChild(host);
        let release,seen=false;
        window.fetch=(url,options)=>{
            if(String(url)==='/api/code-studio/status')return new Promise(resolve=>{seen=true;release=()=>resolve(new Response(JSON.stringify({status:'ok',code_studio:{enabled:true,running:true,read_only:false}}),{headers:{'Content-Type':'application/json'}}));});
            return fetchBefore(url,options);
        };
        try {
            const opening=app.render(host,'late-policy',{});
            await csWait(()=>seen);
            document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
            release();await opening;
            const target=app.instances.get('late-policy');
            // With a file open, only the policy can lock the button.
            await app.openFile('/workspace/main.go',true,'late-policy');
            const locked=target.readOnly&&target.containerInfo.read_only&&target.terminalSessions.length===0&&csRunButton(target).disabled;
            document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
            return {locked:locked&&!csRunButton(target).disabled,errors:fixtureErrors};
        } finally {window.fetch=fetchBefore;app.dispose('late-policy');host.remove();}
    }`)
	if err != nil || !result.Value.Get("locked").Bool() || len(result.Value.Get("errors").Arr()) != 0 {
		t.Fatalf("late status overwrote current policy: %v %v", err, result)
	}
}

func TestDesktopCodeStudioDiffTabPreservesSource(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	backend.commitText("main.go", "package main\n\nold line\n")
	result, err := page.Eval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,target=csState(),id=target.windowId;
        await app.openFile('/workspace/main.go',true,id);
        const source=target.openTabs[0],disk=(await app.api.file(source.path)).content;
        source.view.dispatch({changes:{from:0,insert:'// keep draft\n'},selection:{anchor:3}});
        const draft=source.content,fetchBefore=window.fetch;let writes=0;
        window.fetch=(url,opts)=>{
            if(opts?.method==='PUT')writes++;
            return fetchBefore(url,opts);
        };
        try {
            // Startup schedules a Git refresh. Opening the panel also refreshes
            // the active diff, so let both status reads finish before counting.
            await csWait(()=>target.gitIsRepo===true&&!target.gitRefreshTimer);
            const before=target.gitChanges;
            app.command('toggleGitPanel',[],id);
            await csWait(()=>target.gitChanges!==before&&target.root.querySelector('[data-git-file="main.go"]'));
            target.root.querySelector('[data-git-file="main.go"]').click();
            await csWait(()=>target.openTabs.at(-1)?.diff?.surface);
            const diff=target.openTabs.at(-1),shown=diff.diff.surface.editors.b.state.doc.toString()===draft;
            await app.command('runCurrentFile',[],id);
            // The same tab with the other pair: what is staged against the last commit.
            target.root.querySelector('.cs-diff-pair').click();
            (await csWait(()=>document.querySelectorAll('.cs-menu [role="menuitemradio"]')[1])).click();
            await csWait(()=>diff.staged&&diff.diff&&!diff.diff.live&&diff.diff.left);
            const safe=writes===0&&shown&&source.content===draft&&source.modified&&(await app.api.file(source.path)).content===disk;
            await app.openFile(source.path,true,id);
            return safe&&target.openTabs.length===2&&source.view.state.doc.toString()===draft&&source.view.state.selection.main.head===3&&fixtureErrors.length===0;
        } finally {window.fetch=fetchBefore;}
    }`)
	if err != nil || !result.Value.Bool() {
		t.Fatalf("diff edited or lost its source: %v %v", err, result)
	}
}

func TestDesktopCodeStudioOverlaysKeepWindowOwnership(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,first=csState();first.selectedDir='/workspace/src';first.expandedDirs.add('/workspace/src');
        const host=document.createElement('div');host.style.cssText='width:700px;height:500px';document.body.append(host);
        await app.render(host,'second-window',{});
        const second=app.instances.get('second-window');
        CodeStudioCommandPalette.open(first.windowId);
        await app.openFile('/workspace/README.md',true,second.windowId);
        const input=document.querySelector('.cs-command-palette input');input.value=t('codeStudio.newFolder');input.dispatchEvent(new Event('input'));
        document.querySelector('.cs-cp-item').click();
        const field=await csWait(()=>first.root.querySelector('[data-tree-name]'));
        if(second.root.querySelector('[data-tree-name]')||document.activeElement!==field)return false;
        field.value='owned-by-first';field.dispatchEvent(new Event('input',{bubbles:true}));csKey(field,{key:'Enter'});
        await csWait(()=>first.treeCache['/workspace/src']?.some(f=>f.name==='owned-by-first'));
        // A question keeps the keyboard to itself.
        const row=first.root.querySelector('.cs-tree-item[data-file-path="/workspace/main.go"]');row.focus();csKey(row,{key:'Delete'});
        const stops=[...(await csWait(()=>document.querySelector('.cs-modal-backdrop .cs-modal'))).querySelectorAll('button:not([disabled])')];
        stops[0].focus();csKey(stops[0],{key:'Tab',shiftKey:true});
        const focusTrapped=stops.length>1&&document.activeElement===stops.at(-1);
        csKey(document.activeElement,{key:'Escape'});await csWait(()=>!document.querySelector('.cs-modal-backdrop'));
        CodeStudioCommandPalette.open(first.windowId);
        app.dispose(second.windowId);
        const kept=!!document.querySelector('.cs-command-palette-backdrop');
        app.dispose(first.windowId);
        const cleaned=!document.querySelector('.cs-command-palette-backdrop');
        return focusTrapped&&kept&&cleaned&&fixtureErrors.length===0;
    }`)
	if err != nil || !result.Value.Bool() {
		t.Fatalf("overlay changed windows or leaked: %v %v", err, result)
	}
}

func TestDesktopCodeStudioRenderCostAndWindowWidth(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length);
        const app=CodeStudioApp,target=csState(),id=target.windowId,root=csRoot();
        await app.openFile('/workspace/main.go',true,id);
        const tab=target.openTabs[0],tabs=root.querySelector('[data-tabs]'),seen=[],observer=new MutationObserver(list=>seen.push(...list));
        observer.observe(tabs,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
        for(let i=0;i<20;i++)tab.view.dispatch({changes:{from:0,insert:'x'}});
        await csFrame(); // Tabs are drawn once per frame.
        // The element of the tab stays, only its look changes, and that once: it is modified now.
        const records=seen.map(record=>record.type+' '+record.target.className);observer.disconnect();
        const bounded=records.join()==='attributes cs-tab active modified';
        root.style.width='600px';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        // The width of the app decides, not the one of the browser: the docks give their room to the editor.
        const narrow=innerWidth>1000&&root.dataset.mode==='overlay-sides'&&root.dataset.left==='closed'&&root.dataset.right==='closed'&&getComputedStyle(root.querySelector('.cs-dock[data-dock="left"]')).position==='absolute'&&root.querySelector('[data-editor]').clientWidth>500;
        target.editorType='textarea';let highlights=0;window.hljs={highlight:(_text,options)=>{if(options.language==='css')highlights++;return {value:'preview'};}};
        await app.openFile('/workspace/styles.css',true,id);
        const fallback=target.openTabs[target.activeTabIndex];
        for(let i=0;i<20;i++)fallback.view.setValue('draft '+i);
        const immediate=fallback.content==='draft 19';
        await new Promise(r=>setTimeout(r,180));
        const bundled=highlights===1;
        fallback.view.setValue('discarded view');await app.command('closeTab',[target.activeTabIndex,true],id);
        await new Promise(r=>setTimeout(r,180));
        return bounded&&narrow&&immediate&&bundled&&highlights===1;
    }`)
	if err != nil || !result.Value.Bool() {
		t.Fatalf("render cost or app-width breakpoint: %v %v", err, result)
	}
}
