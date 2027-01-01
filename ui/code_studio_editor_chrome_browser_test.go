package ui

import (
	"sync/atomic"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/gorilla/websocket"
)

// codeStudioEditorKit answers file requests like the server does (sha, expected_sha, 409 file_changed) on top of the
// fixture's plain store, and can take the server away. editorDisk changes a file behind the editor's back.
const codeStudioEditorKit = `async()=>{
	await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions[0]?.ws?.readyState===1,20000);
	const plain=window.fetch.bind(window), base='/api/code-studio/file';
	const sha=text=>{let h=7;for(const c of text)h=(h*31+c.codePointAt(0))>>>0;return 'sha-'+text.length+'-'+h;};
	const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
	const read=async path=>{const r=await plain(base+'?path='+encodeURIComponent(path));return r.ok?(await r.json()).content:null;};
	window.editorDisk={
		down:'', puts:0, read,
		write:(path,content)=>plain(base,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({path,content})})
	};
	window.fetch=async(resource,options={})=>{
		const url=new URL(typeof resource==='string'?resource:resource.url,location.href), method=(options.method||'GET').toUpperCase();
		if(url.pathname!==base)return plain(resource,options);
		if(editorDisk.down==='503')return json(503,{error:'the container does not answer'});
		if(method==='GET'){
			const path=url.searchParams.get('path'), content=await read(path);
			return content===null?json(400,{error:'no such file: '+path}):json(200,{status:'ok',path,content,binary:false,size:content.length,sha:sha(content),entry:{path,size:content.length,modified:'2026-09-01T12:00:00Z'}});
		}
		if(method!=='PUT')return plain(resource,options);
		const body=JSON.parse(options.body), before=await read(body.path);
		if(body.expected_sha!==undefined&&before!==null&&body.expected_sha!==sha(before))
			return json(409,{error:'the file has changed',code:'file_changed',current_sha:sha(before),kept:true});
		editorDisk.puts++;
		await editorDisk.write(body.path,body.content);
		return json(200,{status:'ok',path:body.path,size:body.content.length,sha:sha(body.content)});
	};
	const root=csRoot(), target=csState();
	window.ed={
		el:selector=>root.querySelector(selector), all:selector=>[...root.querySelectorAll(selector)],
		tab:path=>target.openTabs.find(tab=>tab.path==='/workspace/'+path), current:()=>target.openTabs[target.activeTabIndex],
		open:path=>CodeStudioApp.openFile('/workspace/'+path,true,target.windowId),
		command:(name,...args)=>CodeStudioApp.command(name,args,target.windowId),
		type:(path,text)=>ed.tab(path).view.dispatch({changes:{from:0,insert:text},userEvent:'input.type'}),
		save:()=>CodeStudioApp.saveCurrentFile(target.windowId),
		choice:id=>csWait(()=>document.querySelector('.cs-modal-backdrop [data-choice="'+id+'"]')),
		notice:()=>ed.el('.cs-doc-notice'),
		// Through the menu of a folder in the crumbs; folders inside it open in the same menu.
		pick:async(folder,...names)=>{
			const part=await csWait(()=>ed.all('[data-crumb="folder"]').find(part=>part.textContent.trim()===folder));
			(part.matches('button')?part:part.querySelector('button')).click();
			for(const name of names)(await csWait(()=>[...document.querySelectorAll('.cs-menu-item')].find(item=>item.querySelector('.cs-menu-label').textContent===name))).click();
			await csWait(()=>ed.current()&&ed.current().path.endsWith('/'+names.at(-1)));
			await csFrame();
		},
		names:()=>target.openTabs.map(tab=>tab.path.replace('/workspace/','')).join(),
		same:(name,got,want)=>JSON.stringify(got)===JSON.stringify(want)?'':name+': '+JSON.stringify(got)+', want '+JSON.stringify(want)
	};
}`

func newCodeStudioEditor(t *testing.T) (*rod.Page, *codeStudioFixtureBackend, func(name, js string)) {
	t.Helper()
	page, backend := newCodeStudioBrowser(t)
	if _, err := page.Eval(codeStudioEditorKit); err != nil {
		t.Fatalf("editor kit: %v", err)
	}
	check := func(name, js string) {
		t.Helper()
		result, err := page.Eval(`async()=>{const {el,all,tab,current,open,command,type,save,choice,notice,pick,names,same}=ed, target=csState();` + js + `}`)
		problem := ""
		if err == nil {
			problem = result.Value.Str()
		}
		if err != nil || problem != "" {
			t.Fatalf("%s: %s %v; browser errors: %s", name, problem, err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
	}
	return page, backend, check
}

// The selection lies below the text of the editor. A theme that makes selected text white means its own dark ground.
func TestCodeStudioEditorSelectionKeepsTextColorsBrowser(t *testing.T) {
	_, _, check := newCodeStudioEditor(t)
	check("selected text keeps its colour in every theme", `
		await open('README.md');
		tab('README.md').view.dispatch({selection:{anchor:0,head:5}});
		const settings=codeStudioTest.state.bootstrap.settings, wrong=[];
		for(const theme of ['standard','fruity','amiga','windows_xp','electronic_dreams','green_slime','voxel_world','orbit','minimal','crazy']){
			settings['appearance.theme']=theme;codeStudioTest.applyDesktopSettings();
			await csFrame();
			if(document.body.dataset.theme!==theme)wrong.push(theme+' was not set');
			for(const part of [el('.cs-editor .cm-line'),el('.cs-editor .cm-line span')].filter(Boolean)){
				const own=getComputedStyle(part).color, selected=getComputedStyle(part,'::selection');
				if(selected.color!==own)wrong.push(theme+': '+selected.color+' instead of '+own);
				if(!/, 0\)$|transparent/.test(selected.backgroundColor))wrong.push(theme+': a second ground '+selected.backgroundColor);
			}
		}
		return wrong.join('; ');
	`)
}

// Whatever happens to a file outside or to the server, text in the editor stays and a save is only claimed when it happened.
func TestCodeStudioEditorKeepsFilesSafeBrowser(t *testing.T) {
	_, _, check := newCodeStudioEditor(t)
	check("the dot goes when the text is the saved one again", `
		await open('README.md');
		type('README.md','x');
		await csFrame(); // Tabs are drawn once per frame.
		if(!tab('README.md').modified||!el('.cs-tab.active').classList.contains('modified'))return 'the change is not shown';
		tab('README.md').view.dispatch({changes:{from:0,to:1}});
		await csFrame();
		return tab('README.md').modified||el('.cs-tab.active').classList.contains('modified')?'still marked as changed':'';
	`)
	check("a save does not write over a change from outside", `
		type('README.md','MINE ');
		await editorDisk.write('/workspace/README.md','THEIRS\n');
		const saved=await save();
		await csWait(notice);
		return same('result',[saved,await editorDisk.read('/workspace/README.md'),tab('README.md').modified,tab('README.md').content.startsWith('MINE ')],[false,'THEIRS\n',true,true]);
	`)
	check("the user takes over the other text and gets the own one back with undo", `
		el('[data-notice="reload"]').click();
		await csWait(()=>tab('README.md').content==='THEIRS\n'&&!notice());
		if(tab('README.md').modified)return 'the reloaded file counts as changed';
		command('undo');
		return tab('README.md').content.startsWith('MINE ')&&tab('README.md').modified?'':'undo did not bring the own text back: '+tab('README.md').content;
	`)
	check("a deliberate save replaces the text it has shown", `
		const saved=await save();
		return same('result',[saved,(await editorDisk.read('/workspace/README.md')).startsWith('MINE '),tab('README.md').modified],[true,true,false]);
	`)
	check("a failed save says so and works again later", `
		type('README.md','LATER ');
		editorDisk.down='503';
		const failed=await save();
		await csWait(notice);
		if(failed||!tab('README.md').modified||!notice().textContent.includes('README.md'))return 'the failure is not shown: '+notice().textContent;
		editorDisk.down='';
		el('[data-notice="save"]').click();
		await csWait(()=>!notice()&&!tab('README.md').modified);
		return (await editorDisk.read('/workspace/README.md')).startsWith('LATER ')?'':'the text is not on the disk';
	`)
	check("a file that cannot be read keeps its tab and can be tried again", `
		editorDisk.down='503';
		await open('styles.css');
		await csWait(()=>el('.cs-problem-page'));
		if(!tab('styles.css').problem||await save())return 'a page with a reason can be saved';
		editorDisk.down='';
		el('[data-problem-retry]').click();
		await csWait(()=>tab('styles.css')&&!tab('styles.css').problem&&tab('styles.css').view);
		return same('text',tab('styles.css').content,'.app { color: red; }\n');
	`)
	check("a missing file opens no tab and leaves the editors alone", `
		const before=names();
		await open('nope.go');
		await command('openToSide','/workspace/nope.go');
		return same('tabs',[names(),target.splitMode||'none',all('.code-studio-split-divider').length],[before,'none',0]);
	`)
	check("closing asks, and a save that fails closes nothing", `
		type('styles.css','/* mine */ ');
		const closing=command('closeTab',target.openTabs.indexOf(tab('styles.css')));
		const safe=await choice('save');
		if(document.activeElement!==safe)return 'the first focus is on '+document.activeElement.textContent;
		editorDisk.down='503';
		safe.click();
		await csWait(()=>notice()&&!document.querySelector('.cs-modal-backdrop'));
		if(!tab('styles.css')||!tab('styles.css').modified)return 'the tab with the unsaved text is gone';
		editorDisk.down='';
		const again=command('closeTab',target.openTabs.indexOf(tab('styles.css')));
		(await choice('save')).click();
		await csWait(()=>!tab('styles.css'));
		return (await editorDisk.read('/workspace/styles.css')).startsWith('/* mine */ ')?'':'closed without saving';
	`)
	check("a clean file follows the disk when the window comes back", `
		await open('src/app.js');
		await editorDisk.write('/workspace/src/app.js','export const now = 1;\n');
		current().checkedAt=0;
		window.dispatchEvent(new Event('focus'));
		await csWait(()=>current().view.state.doc.toString()==='export const now = 1;\n');
		return current().modified?'counts as changed':fixtureErrors.join();
	`)
}

func TestCodeStudioEditorTabsAndCrumbsBrowser(t *testing.T) {
	page, _, check := newCodeStudioEditor(t)
	check("one preview tab, kept by typing", `
		await open('main.go');
		await open('src/util/format.py');
		await pick('src','app.js');
		if(!el('.cs-tab.active').classList.contains('is-preview'))return 'a file from the crumbs is no preview';
		await pick('src','util','helpers.py');
		if(names()!=='main.go,src/util/format.py,src/util/helpers.py')return 'the preview was not replaced: '+names();
		type('src/util/helpers.py','# ');
		await csFrame();
		if(all('.cs-tab.is-preview').length)return 'typing did not keep the tab';
		await pick('src','app.js');
		return same('tabs',names(),'main.go,src/util/format.py,src/util/helpers.py,src/app.js');
	`)
	check("tabs move by command and close with the middle button", `
		await command('move-tab-left');
		if(names()!=='main.go,src/util/format.py,src/app.js,src/util/helpers.py')return 'order: '+names();
		all('.cs-tab')[1].dispatchEvent(new MouseEvent('auxclick',{bubbles:true,cancelable:true,button:1}));
		await csWait(()=>!tab('src/util/format.py'));
		return same('tabs',names(),'main.go,src/app.js,src/util/helpers.py');
	`)
	check("the last crumb is the symbol at the caret", `
		await open('main.go');
		const line=current().view.state.doc.line(6);
		current().view.dispatch({selection:{anchor:line.from+3}});
		const symbol=await csWait(()=>el('.cs-crumb-part[data-crumb="symbol"]'));
		return symbol.textContent.includes('main')?'':'symbol: '+symbol.textContent;
	`)
	check("thousands of symbols open at the caret, with only the rows in sight", `
		await editorDisk.write('/workspace/src/many.go','package a\n'+Array.from({length:3000},(_,i)=>'func F'+i+'() {}\n').join(''));
		await open('src/many.go');
		const view=current().view;
		view.dispatch({selection:{anchor:view.state.doc.line(2002).from+6}});
		const part=await csWait(()=>all('.cs-crumb-part[data-crumb="symbol"]').find(part=>part.textContent.trim()==='F2000'));
		(part.matches('button')?part:part.querySelector('button')).click();
		const list=await csWait(()=>document.querySelector('.cs-popover .cs-symbol-list'));
		const input=list.parentElement.querySelector('input'), chosen=()=>list.querySelector('.is-selected');
		const seen=()=>{const row=chosen().getBoundingClientRect(),box=list.getBoundingClientRect();return row.top>=box.top-1&&row.bottom<=box.bottom+1;};
		if(!chosen().textContent.includes('F2000')||!seen())return 'starts at '+chosen().textContent.trim()+', in sight: '+seen();
		if(list.querySelectorAll('[data-symbol]').length>120)return 'rows: '+list.querySelectorAll('[data-symbol]').length;
		list.scrollTop=list.scrollHeight;
		await csWait(()=>[...list.querySelectorAll('.cs-row-label')].at(-1).textContent==='F2999');
		csKey(input,{key:'ArrowDown'});
		if(!chosen().textContent.includes('F2001')||!seen())return 'arrow down: '+chosen().textContent.trim()+', in sight: '+seen();
		input.value='f1234';input.dispatchEvent(new Event('input',{bubbles:true}));
		if(list.querySelectorAll('[data-symbol]').length!==1)return 'the filter leaves '+list.querySelectorAll('[data-symbol]').length;
		csKey(input,{key:'Enter'});
		await csWait(()=>!document.querySelector('.cs-popover'));
		return same('line',view.state.doc.lineAt(view.state.selection.main.head).number,1236);
	`)
	check("structs and interfaces fold in Go", `
		await editorDisk.write('/workspace/src/fold.go','package a\n\ntype S struct {\n\tA struct {\n\t\tB int\n\t}\n}\n\ntype I interface {\n\tM()\n}\n\ntype E struct{}\n');
		await open('src/fold.go');
		const {state:text}=current().view, folds=[];
		for(let i=1;i<=text.doc.lines;i++){const line=text.doc.line(i),fold=target.cmModule.foldable(text,line.from,line.to);if(fold)folds.push(i+'-'+text.doc.lineAt(fold.to).number);}
		return same('folds',folds.join(),'3-7,4-6,9-11');
	`)
	check("a divider that the keyboard moves", `
		await command('openToSide','/workspace/README.md');
		await csWait(()=>el('.code-studio-split-divider'));
		el('.code-studio-split-divider').focus();
		return el('.code-studio-split-divider').getAttribute('aria-valuenow')==='50'?'':'starts at '+el('.code-studio-split-divider').getAttribute('aria-valuenow');
	`)
	page.Keyboard.MustType(input.ArrowRight, input.ArrowRight)
	check("arrows", `const now=Number(el('.code-studio-split-divider').getAttribute('aria-valuenow'));return now>50&&now<70?'':'value '+now;`)
	page.Keyboard.MustType(input.End)
	check("End, and the panes follow", `
		const panes=all('.code-studio-split-pane').map(pane=>pane.offsetWidth);
		return el('.code-studio-split-divider').getAttribute('aria-valuenow')==='80'&&panes[0]>panes[1]*3?'':'panes '+panes;
	`)
	page.Keyboard.MustType(input.Enter)
	check("Enter for half and half", `return same('value',[target.splitRatio,document.activeElement===el('.code-studio-split-divider'),fixtureErrors],[0.5,true,[]]);`)
}

func TestCodeStudioEditorFindAndStatusBrowser(t *testing.T) {
	page, backend, check := newCodeStudioEditor(t)
	const text = "one two\\nsatellite Satellite\\n  one\\nöne one\\n"
	check("find counts, wraps and marks the scroll bar", `
		await editorDisk.write('/workspace/docs/find.txt','`+text+`');
		await open('docs/find.txt');
		current().view.focus();
		command('find');
		const input=await csWait(()=>el('[data-find-input]'));
		input.value='one';input.dispatchEvent(new Event('input',{bubbles:true}));
		await csWait(()=>/1.*3/.test(el('[data-find-count]').textContent));
		const lines=source=>CodeStudioApp.editor.editorMarks(current().view.state,source).map(mark=>mark.line+'-'+mark.toLine).join(' ');
		const marks=[all('.cs-find-match').length,all('.cs-find-current').length,lines('search'),lines('search-current')];
		if(marks.join()!=='3,1,1-1 3-4,1-1')return 'marks: '+marks;
		csKey(input,{key:'Enter',shiftKey:true});
		return /3.*3/.test(el('[data-find-count]').textContent)?'':'count: '+el('[data-find-count]').textContent;
	`)
	check("whole word knows letters with marks, and a pattern replaces its groups", `
		el('[data-find-option="whole"]').click();
		if(!/3/.test(el('[data-find-count]').textContent))return 'whole word: '+el('[data-find-count]').textContent;
		el('[data-find-option="whole"]').click();
		el('[data-find-option="regex"]').click();
		const input=el('[data-find-input]');
		input.value='^(\\w+) (two)$';input.dispatchEvent(new Event('input',{bubbles:true}));
		el('[data-find-replace-toggle]').click();
		const field=await csWait(()=>el('[data-find-replace]'));
		field.value='$2 $1';field.dispatchEvent(new Event('input',{bubbles:true}));
		el('[data-find-replace-all]').click();
		if(!current().view.state.doc.toString().startsWith('two one\n'))return 'text: '+current().view.state.doc.toString();
		const message=()=>el('.cs-status-message');
		if(!/1/.test((message()||{}).textContent))return 'nothing says what was replaced';
		csKey(el('[data-find-input]'),{key:'Escape'});
		if(!el('[data-find-widget]').hidden||all('.cs-find-match, .cs-find-current').length)return 'the find bar stays';
		await csWait(()=>!message(),6000);
		return el('.cs-status [role="status"]').textContent?'the message stays for screen readers':'';
	`)
	check("the file decides how it is indented", `
		await editorDisk.write('/workspace/docs/two.yaml','a:\n  b:\n    c: 1\n');
		await open('docs/two.yaml');
		const two=el('[data-status-indent]').textContent;
		await open('main.go');
		const tabs=el('[data-status-indent]').textContent;
		current().view.dispatch({selection:{anchor:0}});
		current().view.focus();
		return /2/.test(two)&&/Tab/.test(tabs)?'':'indentation: '+two+', '+tabs;
	`)
	page.Keyboard.MustType(input.Tab)
	check("a Go file gets a tab", `
		if(!current().view.state.doc.toString().startsWith('\tpackage'))return JSON.stringify(current().view.state.doc.sliceString(0,12));
		command('undo');
		return '';
	`)
	var dials int32
	backend.mu.Lock()
	backend.lspHandler = func(conn *websocket.Conn, _ string) {
		code, reason := 4403, "Docker is read-only."
		if atomic.AddInt32(&dials, 1) > 1 {
			code, reason = 4401, "The login has ended."
		}
		_ = conn.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, reason), time.Now().Add(time.Second))
		// Until the browser has answered: a connection that breaks before looks like a lost one, and that is tried again.
		_ = conn.SetReadDeadline(time.Now().Add(2 * time.Second))
		for {
			if _, _, err := conn.ReadMessage(); err != nil {
				return
			}
		}
	}
	backend.mu.Unlock()
	check("a language server that is not allowed says why and is left alone", `
		const item=()=>el('[data-status-lsp="go"]');
		(await csWait(item)).click();
		await csWait(()=>item()&&item().dataset.lspState==='stopped');
		const why=item().title;
		await new Promise(done=>setTimeout(done,1500));
		if(item().dataset.lspState!=='stopped'||!/Docker/.test(why))return item().dataset.lspState+': '+why;
		item().click();
		await csWait(()=>/abgemeldet/.test(item().title));
		item().click();
		await csWait(()=>csEntry('Anmelden'));
		csKey(document.activeElement,{key:'Escape'});
		return fixtureErrors.join();
	`)
	if got := atomic.LoadInt32(&dials); got != 2 {
		t.Fatalf("language server sockets = %d, want 2: the first and the one the user asked for", got)
	}
}

// Tab walks in a circle through a dialog, past controls that a narrow window hides, and never out of it.
func TestCodeStudioEditorDialogsKeepTheFocusBrowser(t *testing.T) {
	page, _, check := newCodeStudioEditor(t)
	page.MustSetViewport(390, 844, 1, false)
	check("open a file with unsaved text", `
		await csWait(()=>csRoot().dataset.mode==='overlay-sides');
		await open('README.md');
		type('README.md','MINE ');
		window.trap={
			dialog:()=>[...document.querySelectorAll('[aria-modal="true"]')].filter(csShown).at(-1),
			// Hidden controls at both ends, like a dialog with more actions than fit.
			async ready(){
				const dialog=await csWait(trap.dialog);
				await csWait(()=>dialog.contains(document.activeElement));
				const hidden=()=>Object.assign(document.createElement('button'),{type:'button',textContent:'hidden',style:'display:none'});
				dialog.prepend(hidden());dialog.append(hidden());
				trap.out='';
			},
			step(){
				const active=document.activeElement;
				if(!trap.dialog().contains(active)||!csShown(active))trap.out=trap.out||(active.className||active.tagName);
				trap.seen.add(active);
				return active===trap.first;
			},
			missed:()=>[...trap.dialog().querySelectorAll('button,input,select,textarea,a[href],[tabindex]')]
				.filter(control=>!control.disabled&&control.tabIndex>=0&&csShown(control)&&!trap.seen.has(control)).map(control=>control.textContent.trim()||control.className||control.name)
		};
		return '';
	`)
	for _, dialog := range []struct{ name, open string }{
		{"the question before closing", `command('closeTab',target.openTabs.indexOf(tab('README.md')));`},
		{"the question before resetting the settings", `command('open-settings');csRoot().querySelector('[data-setting="tabSize"] [data-value="2"]').click();csRoot().querySelector('[data-settings-reset]').click();`},
		{"the list of shortcuts", `command('shortcuts');`},
	} {
		check(dialog.name, dialog.open+`await trap.ready();return '';`)
		for _, back := range []bool{false, true} {
			page.MustEval(`()=>{trap.first=document.activeElement;trap.seen=new Set([trap.first]);}`)
			round := false
			for step := 0; step < 60 && !round; step++ {
				if back {
					page.KeyActions().Press(input.ShiftLeft).Type(input.Tab).MustDo()
				} else {
					page.Keyboard.MustType(input.Tab)
				}
				round = page.MustEval(`()=>trap.step()`).Bool()
			}
			if state := page.MustEval(`()=>JSON.stringify([trap.out,trap.missed()])`).Str(); state != `["",[]]` || !round {
				t.Fatalf("%s, backwards %v: came round %v, left for and missed %s", dialog.name, back, round, state)
			}
		}
		page.Keyboard.MustType(input.Escape)
		check(dialog.name+" closes", `await csWait(()=>!trap.dialog());return fixtureErrors.join();`)
	}
}
