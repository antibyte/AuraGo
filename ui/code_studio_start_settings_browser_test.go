package ui

import (
	"fmt"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The names in these checks are data attributes and paths, so they hold in every language.
const codeStudioStartFixture = `()=>{
	window.csStart={
		page:()=>csRoot().querySelector('.cs-start'),
		rows:id=>[...csRoot().querySelectorAll('[data-start-section="'+id+'"] .cs-start-row')],
		tab:()=>csState().openTabs[csState().activeTabIndex],
		run:(name,...args)=>CodeStudioApp.command(name,args,csState().windowId),
		settings:()=>JSON.parse(localStorage.getItem('aurago.codeStudio.settings.v1')||'{}'),
		sessions:()=>csKept.sessions()
	};
	return '';
}`

func TestCodeStudioStartPageBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("helpers", codeStudioStartFixture)
	check("home shows the page with a headline, a sentence and no empty list", `async()=>{
		const id=csState().windowId;
		await CodeStudioApp.openFile('/workspace/main.go',true,id);await CodeStudioApp.openFile('/workspace/README.md',true,id);
		// The sentence comes with the answer of Git, a moment after the lists.
		csStart.run('home');await csWait(()=>csStart.page()&&!csRoot().querySelector('.cs-start-side.is-waiting')&&csStart.page().querySelector('.cs-start-line').textContent,8000);await csFrame();
		const page=csStart.page(),problems=[];
		if(!page.querySelector('.cs-start-title').textContent||!page.querySelector('.cs-start-line').textContent)problems.push('no headline or no sentence');
		for(const section of page.querySelectorAll('[data-start-section]'))if(csShown(section)!==!!section.querySelector('.cs-start-row'))problems.push(section.dataset.startSection+' is '+(csShown(section)?'shown empty':'hidden with rows'));
		if(csStart.rows('recent').map(row=>row.children[1].textContent).join()!=='README.md,main.go')problems.push('recent files: '+csStart.rows('recent').map(row=>row.textContent));
		if(!page.contains(document.activeElement)||document.activeElement.tagName!=='TEXTAREA')problems.push('the keyboard is in '+document.activeElement.outerHTML.slice(0,80));
		return problems.join('; ');
	}`)
	check("Escape goes back to the file", `async()=>{
		csStart.rows('recent')[0].focus();csKey(document.activeElement,{key:'Escape'});await csFrame();
		return !csStart.page()&&csStart.tab().path==='/workspace/README.md'&&csState().openTabs.every(tab=>tab.kind!=='start')?'':'still there';
	}`)
	check("the first row takes the focus", `async()=>{csStart.run('home');await csFrame();csStart.rows('recent')[0].focus();return '';}`)
	page.Keyboard.MustType(input.ArrowDown)
	check("the arrow key goes to the next row", `()=>document.activeElement===csStart.rows('recent')[1]?'':document.activeElement.outerHTML.slice(0,120)`)
	page.Keyboard.MustType(input.Enter)
	check("Enter opens the file, the page goes and the keyboard is in the text", `async()=>{
		await csWait(()=>csStart.tab().path==='/workspace/main.go'&&csStart.tab().view&&document.activeElement.classList.contains('cm-content'),8000);
		return csState().openTabs.some(tab=>tab.kind==='start')?'the start tab stayed':'';
	}`)
	check("a half-written task survives, and read-only says why nothing can be sent", `async()=>{
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		csStart.run('home');await csFrame();
		const box=()=>csStart.page().querySelector('textarea');
		box().value='half a task';box().dispatchEvent(new Event('input',{bubbles:true}));
		csStart.run('home');await csFrame();csStart.run('home');await csFrame();
		if(box().value!=='half a task')return 'the text is gone';
		policy(true);await csFrame();
		const off=box().disabled&&csShown(csStart.page().querySelector('.cs-start-note'));
		policy(false);await csFrame();
		return !off?'read-only can still be typed into':box().disabled||box().value!=='half a task'?'not usable again':'';
	}`)
	check("without the right to use the desktop Aura still answers, without a model she does not", `async()=>{
		const info=csState().containerInfo||(csState().containerInfo={}),before=info.ai,note=csStart.page().querySelector('.cs-start-note'),box=csStart.page().querySelector('textarea');
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		// The page is drawn again when the desktop may be written to again.
		const as=async ai=>{info.ai=ai;policy(true);policy(false);await csFrame();return box.disabled+' '+csShown(note);};
		const asks=await as({available:true,agent_enabled:false}),off=await as({available:false,agent_enabled:true});
		await as(before);
		return asks==='false false'&&off==='true true'?'':'only questions: '+asks+', no model: '+off;
	}`)
	check("without a tab the page has the window for itself", `async()=>{
		csStart.run('close-all');await csWait(()=>!csState().openTabs.length,8000);await csFrame();
		return csShown(csStart.page())&&csState().layout.scene==='start'&&!csShown(csRoot().querySelector('.cs-tab-bar'))?'':'scene '+csState().layout.scene;
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioSettingsTabBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	check("helpers", codeStudioStartFixture)
	check("the settings are one tab with the keyboard in the search", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true,csState().windowId);
		csStart.run('open-settings');csStart.run('open-settings');await csFrame();
		const tabs=csState().openTabs.filter(tab=>tab.kind==='settings').length,sections=csRoot().querySelectorAll('[data-settings-section]').length;
		if(tabs!==1||sections!==6)return tabs+' tabs, '+sections+' sections';
		if(csRoot().querySelector('[data-cs-settings] :is(input[type="password"],textarea)'))return 'there is a field for a secret';
		return document.activeElement.matches('[data-settings-search]')?'':'the keyboard is elsewhere';
	}`)
	check("a setting acts at once and goes back alone", `async()=>{
		const row=csRoot().querySelector('[data-setting-row="lineHeight"]'),back=row.querySelector('.cs-settings-back');
		const line=()=>getComputedStyle(document.body).getPropertyValue('--cs-code-line').trim(),before=line();
		if(csShown(back))return 'the arrow is there without a change';
		csRoot().querySelector('[data-setting="tabSize"] [data-value="2"]').click();
		row.querySelector('[data-value="2"]').click();await csFrame();
		if(line()===before||csStart.settings().lineHeight!==2||!csShown(back))return 'nothing happened: '+line();
		back.click();await csFrame();
		return line()===before&&csStart.settings().tabSize===2&&!csShown(back)?'':'after the arrow: '+line()+', '+JSON.stringify(csStart.settings());
	}`)
	check("the search shows only what it finds", `async()=>{
		const field=csRoot().querySelector('[data-settings-search]'),name=csRoot().querySelector('[data-setting-row="lineHeight"] .cs-settings-label').textContent.trim();
		const shown=()=>[...csRoot().querySelectorAll('[data-setting-row]')].filter(csShown).map(row=>row.dataset.settingRow),all=shown().length;
		const search=async text=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));await csFrame();return shown();};
		const found=await search(name),none=await search('qqqq');
		field.focus();csKey(field,{key:'Escape'});await csFrame();
		return found.includes('lineHeight')&&found.length<all&&!none.length&&!field.value&&shown().length===all?'':JSON.stringify([name,found,none,field.value,shown().length,all]);
	}`)
	check("a theme card takes the focus", `()=>{csRoot().querySelector('.cs-theme-card[aria-checked="true"]').focus();return '';}`)
	page.Keyboard.MustType(input.ArrowRight)
	check("moving over the cards shows a theme without storing it", `()=>document.body.dataset.csColors==='aura'&&(csStart.settings().colorTheme||'desktop')==='desktop'?'':document.body.dataset.csColors+' '+csStart.settings().colorTheme`)
	page.Keyboard.MustType(input.Escape)
	check("Escape brings the old one back", `()=>!document.body.dataset.csColors&&csState().openTabs.some(tab=>tab.kind==='settings')?'':'it is '+document.body.dataset.csColors`)
	check("the command opens a list over the code", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true,csState().windowId);csStart.run('color-theme');
		await csWait(()=>document.activeElement.dataset.colorTheme==='desktop',5000);return '';
	}`)
	page.Keyboard.MustType(input.ArrowDown)
	page.Keyboard.MustType(input.ArrowDown)
	check("it previews", `()=>document.body.dataset.csColors==='nordlicht'?'':'it is '+document.body.dataset.csColors`)
	page.Keyboard.MustType(input.Escape)
	check("Escape brings the old one back and the keyboard to the code", `async()=>{await csFrame();return !document.body.dataset.csColors&&document.activeElement.classList.contains('cm-content')?'':document.body.dataset.csColors+' '+document.activeElement.className;}`)
	check("open the list again", `async()=>{csStart.run('color-theme');await csWait(()=>document.activeElement.dataset.colorTheme==='desktop',5000);return '';}`)
	page.Keyboard.MustType(input.ArrowDown)
	page.Keyboard.MustType(input.Enter)
	check("Enter takes it", `async()=>{await csFrame();return document.body.dataset.csColors==='aura'&&csStart.settings().colorTheme==='aura'?'':JSON.stringify(csStart.settings());}`)
	check("another page changes the settings", `async()=>{
		const key='aurago.codeStudio.settings.v1';localStorage.setItem(key,JSON.stringify({...csStart.settings(),colorTheme:'moos'}));
		dispatchEvent(new StorageEvent('storage',{key,storageArea:localStorage}));await csFrame();
		return document.body.dataset.csColors==='moos'?'':'it is '+document.body.dataset.csColors;
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioSessionTabsBrowser(t *testing.T) {
	const files = 45
	page, check, ready, backend := newCodeStudioSurface(t, 1400, 840)
	backend.mu.Lock()
	backend.dirs["/workspace/many"] = true
	for i := 0; i < files; i++ {
		backend.files[fmt.Sprintf("/workspace/many/f%02d.go", i)] = fmt.Sprintf("package many\n\nconst F%d = %d\n", i, i)
	}
	backend.mu.Unlock()
	open := func() {
		t.Helper()
		page.MustReload().MustWaitLoad()
		page.MustEval(`async()=>{await fixtureReady;}`)
		ready()
		check("helpers", codeStudioStartFixture)
	}
	// Which files of the folder were asked for since the page was loaded.
	const reads = `const reads=()=>performance.getEntriesByType('resource').map(entry=>new URL(entry.name)).filter(url=>url.pathname==='/api/code-studio/file').map(url=>url.searchParams.get('path')).filter(path=>path.includes('/many/')&&!path.endsWith('/many/'));`
	// A new tab of the browser has no copy of its own yet and starts with the shared one. This one would keep its own tabs.
	check("store 45 tabs and one of a file that is gone, for a new tab of the browser", `count=>{
		const openTabs=Array.from({length:count},(_,i)=>'/workspace/many/f'+String(i).padStart(2,'0')+'.go');openTabs.splice(3,0,'/workspace/many/gone.go');
		const key='aurago.codeStudio.workspaceSessions.v1',stored=JSON.stringify({local:{openTabs,pinnedTabs:[openTabs[0]],activeTabIndex:31,updatedAt:Date.now()}});
		addEventListener('pagehide',()=>{sessionStorage.removeItem(key);localStorage.setItem(key,stored);});
		return '';
	}`, files)
	open()
	check("all of them are back, and only the one on screen was read", `async count=>{
		`+reads+`
		await csWait(()=>csState().openTabs.length===count&&csStart.tab().view,8000);
		const text=csStart.tab().view.state.doc.toString();
		return csStart.tab().path==='/workspace/many/f30.go'&&text.includes('F30 = 30')&&csState().openTabs[0].pinned&&reads().join()==='/workspace/many/f30.go'?'':csStart.tab().path+' read '+reads().join();
	}`, files)
	check("a tab is read when it is opened, and saving all writes nothing", `async count=>{
		`+reads+`
		const id=csState().windowId,puts=[],original=window.fetch;
		window.fetch=(url,options)=>{if(options&&options.method==='PUT')puts.push(String(url));return original(url,options);};
		try{
			csRoot().querySelector('[data-tab="7"]').click();
			await csWait(()=>csStart.tab().path==='/workspace/many/f07.go'&&csStart.tab().view,8000);
			csStart.run('save-all');await csFrame();
		}finally{window.fetch=original;}
		return reads().length===2&&!puts.length&&csState().openTabs.length===count?'':'read '+reads().join()+', wrote '+puts.join();
	}`, files)
	check("a second window has its own tabs", `async count=>{
		const first=csState();
		codeStudioTest.openApp('code-studio',{path:'/workspace/README.md',forceNew:true});
		await csWait(()=>CodeStudioApp.instances.size===2&&[...CodeStudioApp.instances.values()].every(target=>target.booted),20000);
		const second=[...CodeStudioApp.instances.values()].find(target=>target!==first);
		await CodeStudioApp.openFile('/workspace/README.md',true,second.windowId);
		for(const end=Date.now()+5000;(await csStart.sessions())['local#2']?.openTabs.join()!=='/workspace/README.md';)if(Date.now()>end)return 'the tabs of the second window are not stored';
		const recent=first.recentFiles[0];
		if((await csStart.sessions()).local.openTabs.length!==count||first.openTabs.length!==count)return 'the first window lost tabs';
		if(recent!=='/workspace/README.md')return 'the recent files are not shared: '+recent;
		codeStudioTest.closeWindow(second.windowId);await csWait(()=>CodeStudioApp.instances.size===1,5000);
		return (await csStart.sessions()).local.openTabs.length===count?'':'closing the second window took the tabs of the first';
	}`, files)
	open()
	check("after a reload the tabs of the window that stayed are there", `count=>csState().openTabs.length===count&&csStart.tab().path==='/workspace/many/f07.go'?'':csState().openTabs.length+' tabs, '+csStart.tab()?.path`, files)
	check("a file chosen while the tabs come back is opened", `async()=>{
		const target=csState(),id=target.windowId,original=window.fetch,held=[];
		let hold=true;
		window.fetch=async(url,options)=>{
			if(hold&&String(url).startsWith('/api/code-studio/file?'))await new Promise(resolve=>held.push([String(url),resolve]));
			return original(url,options);
		};
		const release=name=>held.filter(([url])=>url.includes(name)).forEach(([,resolve])=>resolve());
		try{
			const start=CodeStudioApp.render(target.root,id,target.context);
			await csWait(()=>held.some(([url])=>url.includes('f07')),20000);
			const opened=CodeStudioApp.openFile('/workspace/README.md',true,id);
			await csWait(()=>held.some(([url])=>url.includes('README')),5000);
			release('f07');await start;
			release('README');await opened;
			return csStart.tab()?.path==='/workspace/README.md'?'':'in front is '+csStart.tab()?.path;
		}finally{hold=false;held.forEach(([,resolve])=>resolve());window.fetch=original;}
	}`)
	check("the field for Aura fits its text at every width", `async()=>{
		const page=csRoot().querySelector('.cs-start');
		if(!page)csStart.run('home');
		await csWait(()=>csRoot().querySelector('.cs-start-aura textarea')?.offsetParent,5000);
		const box=csRoot().querySelector('.cs-start-aura textarea'),fits=()=>Math.abs(box.offsetHeight-box.scrollHeight)<2;
		const settled=async()=>{for(let i=0;i<6;i++)await csFrame();};
		await settled();const line=box.offsetHeight;
		box.closest('.cs-start').style.width='330px';await settled();
		if(box.offsetHeight<=line||!fits())return 'narrow: '+box.offsetHeight+' for '+box.scrollHeight;
		box.closest('.cs-start').style.width='';await settled();
		return box.offsetHeight===line&&fits()?'':'wide again: '+box.offsetHeight+' instead of '+line;
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}
