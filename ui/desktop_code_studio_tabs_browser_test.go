package ui

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDesktopCodeStudioTabNavigation(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	backend.mu.Lock()
	backend.files["/workspace/docs/app.js"] = "const release = 'alpha';\n"
	backend.mu.Unlock()
	check := func(label, script string) {
		t.Helper()
		result, err := page.Eval(`async()=>{
			await csWait(()=>csState()?.terminalSessions.length,20000);
			const app=CodeStudioApp, target=csState(), id=target.windowId, root=csRoot();
			const command=(name,...args)=>app.command(name,args,id);
			const open=path=>app.openFile('/workspace/'+path,true,id);
			const current=()=>target.openTabs[target.activeTabIndex];
			const el=selector=>root.querySelector(selector);
			const picker=()=>document.querySelector('.cs-popover [data-tab-picker], .cs-popover[data-tab-picker]');
			const input=()=>picker().querySelector('input');
			const filter=s=>{input().value=s;input().dispatchEvent(new Event('input',{bubbles:true}));};
			const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
			` + script + `
		}`)
		if err != nil || !result.Value.Bool() {
			t.Fatalf("%s: %v, state: %s", label, err, page.MustEval(`()=>JSON.stringify({
				tabs:csState().openTabs.map(tab=>[tab.path,tab.pinned,tab.modified]),
				active:csState().activeTabIndex, closed:csState().tabNavigation.closed,
				errors:fixtureErrors
			})`).Str())
		}
	}
	snapshot := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0644); err != nil {
				t.Fatal(err)
			}
		}
	}

	check("selection history follows edits, back and forward", `
		await open('main.go');
		const tab=current();
		tab.view.dispatch({selection:{anchor:2,head:6}});
		command('jumpToLine',5,1);
		tab.view.dispatch({changes:{from:0,insert:'// draft\n'}});
		const position=tab.view.state.selection.main.head;
		command('navigate-back');
		const previous=tab.view.state.selection.main;
		if(previous.anchor!==11||previous.head!==15)return false;
		csKey(tab.view.contentDOM,{key:'ArrowRight',altKey:true});
		await csFrame();
		return tab.view.state.selection.main.head===position && csMenuItem('go','navigate-forward',id).disabled && !csMenuItem('go','navigate-back',id).disabled;
	`)
	check("cross-file navigation, a new branch and duplicate names", `
		await open('src/app.js');
		current().view.dispatch({selection:{anchor:7,head:12}});
		await open('docs/app.js');
		command('navigate-back');
		if(current().path!=='/workspace/src/app.js'||current().view.state.selection.main.head!==12)return false;
		await open('README.md');
		const labels=[...root.querySelectorAll('.cs-tab-context')].map(e=>e.textContent);
		await csFrame();
		return csMenuItem('go','navigate-forward',id).disabled && labels.join(',')==='src,docs' && target.openTabs[0].modified;
	`)
	check("pinning from the picker preserves the editor, and filtering uses paths", `
		const active=current(),view=active.view;
		view.focus();csKey(view.contentDOM,{ctrlKey:true,shiftKey:true,key:'E'});
		filter('src app');
		if(picker().querySelectorAll('[data-pick]').length!==1)return false;
		picker().querySelector('[data-pin]').click();
		filter('');
		await tick();
		const session=JSON.parse(localStorage.getItem('aurago.codeStudio.workspaceSessions.v1')).local;
		return target.openTabs[0].pinned && current()===active && current().view===view
			&& session.pinnedTabs.join()==='/workspace/src/app.js' && !JSON.stringify(session).includes('draft');
	`)
	snapshot("cs-tabs-standard")
	check("the picker handles no match, arrows, Enter and Escape", `
		filter('unknown-xyz');csKey(input(),{key:'Enter'});
		if(!picker()||picker().querySelector('[data-pick]'))return false;
		filter('app.js');csKey(input(),{key:'ArrowDown'});csKey(input(),{key:'Enter'});
		if(picker()||current().path!=='/workspace/docs/app.js')return false;
		el('[data-tab-toggle]').click();csKey(input(),{key:'Escape'});
		return !picker() && el('[data-tab-toggle]').getAttribute('aria-expanded')==='false' && root.contains(document.activeElement);
	`)
	check("close saved protects pins and unsaved buffers and records no contents", `
		current().view.dispatch({selection:{anchor:3,head:7}});
		el('[data-tab-toggle]').click();picker().querySelector('[data-close-saved]').click();
		const closed=target.tabNavigation.closed;
		return target.openTabs.length===2 && target.openTabs[0].pinned && target.openTabs[1].modified
			&& closed.length===2 && closed[0].path==='/workspace/docs/app.js'
			&& closed.every(item=>Object.keys(item).sort().join()==='anchor,head,path');
	`)
	check("reopen reads the saved file, clamps selection and preserves the draft", `
		await app.api.writeFile('/workspace/docs/app.js','new');
		const view=current().view;
		view.focus();
		csKey(view.contentDOM,{altKey:true,shiftKey:true,key:'T'});
		await csWait(()=>current().path==='/workspace/docs/app.js');
		return current().content==='new' && current().view.state.selection.main.head===3
			&& target.openTabs[1].modified && target.tabNavigation.closed.length===1;
	`)
	check("the picker and active tab fit a narrow light workspace", `
		const settings=codeStudioTest.state.bootstrap.settings;
		settings['appearance.theme']='fruity';settings['appearance.fruity_mode']='light';
		settings['appearance.icon_theme']='whitesur';codeStudioTest.applyDesktopSettings();
		await codeStudioTest.loadIconManifest();
		root.closest('.vd-window').style.width='600px';
		await open('package.json');await open('styles.css');await open('src/util/format.py');
		el('[data-tab-toggle]').click();await tick();
		const panel=picker().closest('.cs-popover').getBoundingClientRect();
		const tabs=el('[data-tabs]').getBoundingClientRect(), tab=el('.cs-tab.active').getBoundingClientRect();
		return panel.width>180 && panel.left>=0 && panel.right<=innerWidth && panel.top>=0 && panel.bottom<=innerHeight
			&& tab.right<=tabs.right+1 && tab.left>=tabs.left-1 && picker().scrollWidth<=picker().clientWidth+1;
	`)
	snapshot("cs-tabs-fruity-narrow")
	check("cancel keeps the dirty file, discard forgets edits, pins survive bulk close", `
		csKey(input(),{key:'Escape'});
		const closing=command('closeAllTabs');
		const question=()=>csWait(()=>document.querySelector('.cs-modal-backdrop [data-choice="save"]'));
		const ask=(await question()).closest('.cs-modal-backdrop');
		if(document.activeElement!==ask.querySelector('[data-choice="save"]'))return false;
		ask.querySelector('[data-cancel]').click();
		if(await closing||!target.openTabs.some(tab=>tab.modified))return false;
		const discard=command('closeAllTabs');
		(await question()).closest('.cs-modal-backdrop').querySelector('[data-choice="discard"]').click();
		await discard;
		if(target.openTabs.length!==1||!current().pinned)return false;
		el('[data-tab-toggle]').click();filter('main.go');
		csKey(input(),{key:'Enter'});await csWait(()=>current().path==='/workspace/main.go');
		return !current().modified && current().content.startsWith('package main') && !fixtureErrors.length;
	`)
	check("saving enables close saved and reopening works from the keyboard after close", `
		const tab=current();
		tab.view.dispatch({changes:{from:0,insert:'// saved\n'}});
		const closeSaved=()=>codeStudioTest.state.windowMenus.get(id).rawMenus.find(menu=>menu.id==='file').items.find(item=>item.id==='close-saved');
		await csFrame();
		if(!closeSaved().disabled||!await command('saveCurrentFile'))return false;
		await csFrame();
		if(closeSaved().disabled)return false;
		const button=el('.cs-tab.active');
		button.focus();button.querySelector('[data-close]').click();
		if(!root.contains(document.activeElement)||!current().pinned)return false;
		csKey(document.activeElement,{altKey:true,shiftKey:true,key:'T'});
		await csWait(()=>current().path===tab.path);
		return current().content.startsWith('// saved') && !current().modified;
	`)
	check("pins survive reopening the app but history belongs to its window", `
		codeStudioTest.closeWindow(id);
		await csWait(()=>!app.instances.has(id));
		codeStudioTest.openApp('code-studio');
		await csWait(()=>csState()?.terminalSessions.length,20000);
		const restored=csState();
		return restored.openTabs[0].pinned && restored.openTabs[0].path==='/workspace/src/app.js'
			&& !restored.tabNavigation.back.length && !restored.tabNavigation.closed.length && !fixtureErrors.length;
	`)
}

func TestDesktopCodeStudioTabSplitAndFallback(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
		await csWait(()=>csState()?.terminalSessions.length,20000);
		const target=csState(), app=CodeStudioApp, id=target.windowId;
		const command=(name,...args)=>app.command(name,args,id);
		await app.openFile('/workspace/main.go',true,id);
		await command('openToSide','/workspace/README.md');
		const [left,right]=target.openTabs;
		const primary=left.view, secondary=right.view;
		command('navigateTabHistory',-1);
		if(target.activeTabIndex!==0||left.view!==primary||right.view!==secondary)return false;
		command('navigateTabHistory',1);
		if(target.activeTabIndex!==1||left.view!==primary||right.view!==secondary)return false;
		await command('closeAllTabs');
		target.editorType='textarea';
		await app.openFile('/workspace/README.md',true,id);
		const area=target.openTabs[0].view.textarea;
		area.setSelectionRange(2,5);
		await app.openFile('/workspace/main.go',true,id);
		command('navigateTabHistory',-1);
		const restored=target.openTabs[0].view.textarea;
		return restored.selectionStart===2&&restored.selectionEnd===5&&!fixtureErrors.length;
	}`)
	if err != nil || !result.Value.Bool() {
		t.Fatalf("split or textarea history: %v, browser errors: %s", err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
	}
}
