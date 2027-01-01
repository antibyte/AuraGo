package ui

import (
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

// The command search and the shortcuts of Code Studio in a real browser, with real key presses: what is found and chosen,
// what happens while results arrive late, how it is left, and which keys belong to the terminal.

const codeStudioCommandFixture = `()=>{
	const all=selector=>[...document.querySelectorAll(selector)];
	const label=row=>row?row.querySelector('.cs-cp-item-label').textContent:'';
	window.cp={
		box:()=>document.querySelector('.cs-command-palette'),
		input:()=>document.querySelector('.cs-command-palette input'),
		rows:()=>all('.cs-cp-item').map(label),
		heads:()=>all('.cs-cp-section-label').map(e=>e.textContent),
		chosen:()=>label(document.querySelector('.cs-cp-item.selected')),
		pressed:()=>all('.cs-cp-mode[aria-pressed="true"]').map(e=>e.dataset.cpMode).join(),
		type(text){const input=cp.input();input.value=text;input.dispatchEvent(new Event('input',{bubbles:true}));},
		until:(text,ms)=>csWait(()=>cp.rows().includes(text),ms||5000),
		active:()=>{const tab=csState().openTabs[csState().activeTabIndex];return tab?tab.path:'';}
	};
	// Requests of the search wait until the test lets them go.
	const original=window.fetch;
	window.held=null;
	window.fetch=async(url,options)=>{
		if(held&&String(url).startsWith('/api/code-studio/search')){const own=held;await new Promise(done=>own.push(done));}
		return original(url,options);
	};
	window.unhandled=[];
	document.addEventListener('keydown',event=>{if(!event.defaultPrevented&&event.ctrlKey&&event.key!=='Control')unhandled.push(event.key);});
	return true;
}`

func pressCodeStudioKeys(page *rod.Page, keys ...input.Key) {
	actions := page.KeyActions()
	for _, key := range keys[:len(keys)-1] {
		actions = actions.Press(key)
	}
	actions.Type(keys[len(keys)-1]).MustDo()
}

// Wider than the panel, as they are found in real projects.
var longCodeStudioName = strings.Repeat("AbstractAuthenticationExceptionProviderFactory", 3) + "Test.java"

func TestCodeStudioCommandSearchBrowser(t *testing.T) {
	page, check, _, backend := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(codeStudioCommandFixture)
	page.MustEval(`name=>{window.longName=name;}`, longCodeStudioName)
	backend.mu.Lock()
	backend.files["/workspace/internal/store/store.go"] = "package store\n\ntype Store struct{}\n\nfunc (s *Store) Put(id string) {\n}\n" + strings.Repeat("\n// filler\n", 60) + "\nfunc TestLast() {\n}\n"
	backend.files["/workspace/internal/store/store_test.go"] = "package store\n\nfunc TestPutGet() {\n}\n"
	backend.files["/workspace/internal/api/"+longCodeStudioName] = "class A {}\n"
	backend.files["/workspace/internal/api/input.go"] = "package api\n\nfunc decode() {\n}\n"
	backend.mu.Unlock()
	check("three open files", `async()=>{
		for(const path of ['/workspace/README.md','/workspace/main.go','/workspace/internal/store/store.go'])await CodeStudioApp.openFile(path);
		csState().openTabs.at(-1).view.focus();return '';
	}`)

	pressCodeStudioKeys(page, input.ControlLeft, input.KeyP)
	check("recent files on top, the one before first", `async()=>{
		await csWait(()=>cp.box(),5000);
		if(cp.input().value!==''||document.activeElement!==cp.input())return 'the field is not empty and focused';
		return cp.chosen()==='main.go'&&cp.rows()[1]==='README.md'&&!cp.rows().slice(0,2).includes('store.go')?'':JSON.stringify(cp.rows());
	}`)
	check("a file nobody has opened is found by parts of its path", `async()=>{
		cp.type('api/in');await cp.until('input.go',8000);return cp.chosen()==='input.go'?'':cp.chosen();
	}`)
	check("a long name keeps its ending and its folder", `async()=>{
		cp.type('exceptionprovider');await csWait(()=>cp.chosen()===longName,8000);
		const row=document.querySelector('.cs-cp-item.selected'),ending=row.querySelector('.cs-cp-item-label > .cs-cut-name > :last-child'),folder=row.querySelector('.cs-cp-item-path');
		if(!longName.endsWith(ending.textContent)||!ending.textContent.endsWith('.java')||ending.scrollWidth>ending.clientWidth)return 'the ending is cut: '+ending.textContent;
		if(folder.clientWidth<100||row.scrollWidth>row.clientWidth)return 'the folder has no room';
		cp.type('api/in');await cp.until('input.go',8000);return '';
	}`)
	check("hits are marked in the name and in the folder", `()=>{
		const row=document.querySelector('.cs-cp-item.selected'),marks=part=>[...row.querySelectorAll(part+' mark')].map(e=>e.textContent).join();
		return marks('.cs-cp-item-label')==='in'&&marks('.cs-cp-item-path')==='api'?'':row.innerHTML;
	}`)

	check("late symbols move nothing", `async()=>{
		held=[];cp.type('store');
		await csWait(()=>cp.chosen()==='store.go',3000);
		await csWait(()=>held.length,3000);
		const row=()=>document.querySelector('.cs-cp-item.selected').getBoundingClientRect().top,before=[row(),cp.rows()];
		const waiting=held;held=null;waiting.forEach(done=>done());
		await new Promise(done=>setTimeout(done,400));
		if(cp.chosen()!=='store.go'||Math.abs(row()-before[0])>0.5)return 'the chosen row moved: '+JSON.stringify([before,row(),cp.rows()]);
		return cp.rows().at(-1).includes('store')&&document.querySelectorAll('.cs-cp-item.is-ai').length===1?'':'Aura is not last: '+JSON.stringify(cp.rows());
	}`)
	check("symbols of the project come first where they fit best", `async()=>{
		cp.type('put');await cp.until('TestPutGet');
		return cp.chosen()==='Put'&&cp.rows()[1]==='TestPutGet'&&cp.rows().includes('input.go')?'':JSON.stringify([cp.chosen(),cp.rows()]);
	}`)
	check("Enter before the answer counts for what arrives", `async()=>{
		held=[];cp.type('#testputg');await csWait(()=>held.length,3000);
		csKey(cp.input(),{key:'Enter'});
		if(!cp.box())return 'it ran too early';
		const waiting=held;held=null;waiting.forEach(done=>done());
		await csWait(()=>!cp.box()&&cp.active().endsWith('store_test.go'),6000);
		const view=csState().openTabs[csState().activeTabIndex].view;
		await csWait(()=>view.state.doc.lineAt(view.state.selection.main.head).number===3,3000);return '';
	}`)

	pressCodeStudioKeys(page, input.ControlLeft, input.ShiftLeft, input.KeyP)
	check("commands, with their categories and their shortcuts", `async()=>{
		await csWait(()=>cp.box(),5000);
		return cp.input().value==='>'&&cp.pressed()==='commands'&&cp.heads().length>5&&cp.rows().length>50&&document.querySelectorAll('.cs-cp-item > .cs-kbd:not(.cs-cp-enter)').length>25?'':JSON.stringify([cp.input().value,cp.heads(),cp.rows().length]);
	}`)
	page.Keyboard.MustType(input.Backspace)
	check("without the prefix it searches files again", `async()=>{await csWait(()=>cp.input()&&cp.input().value===''&&cp.pressed()==='',3000);return cp.rows().includes('main.go')?'':JSON.stringify(cp.rows());}`)
	check("the prefixes can be clicked and keep the text", `async()=>{
		cp.type('sto');
		const chip=mode=>document.querySelector('[data-cp-mode="'+mode+'"]');
		chip('symbols').click();if(cp.input().value!=='@sto'||cp.pressed()!=='symbols')return 'symbols: '+cp.input().value;
		chip('project').click();if(cp.input().value!=='#sto')return 'project: '+cp.input().value;
		chip('project').click();if(cp.input().value!=='sto'||cp.pressed())return 'back: '+cp.input().value;
		return document.activeElement===cp.input()?'':'the field lost the keyboard';
	}`)
	check("an input method keeps its keys", `()=>{
		csKey(cp.input(),{key:'Enter',isComposing:true});csKey(cp.input(),{key:'Enter',keyCode:229});csKey(cp.input(),{key:'Escape',isComposing:true});return cp.box()?'':'it closed';
	}`)
	check("nothing found names the next steps", `async()=>{
		for(const [text,rows] of [['qqzzy',2],['>qqzzy',2],['@qqzzy',2],['#qqzzy',2]]){
			cp.type(text);await csWait(()=>document.querySelector('.cs-cp-empty')&&cp.rows().length===rows,5000);
			if(!cp.chosen())return text+': nothing is chosen';
		}
		cp.type(':');return document.querySelector('.cs-cp-empty').textContent.includes('1')?'':'the hint for lines is missing';
	}`)
	check("Escape", `()=>{csKey(cp.input(),{key:'Escape'});return cp.box()?'it is still open':csState().root.contains(document.activeElement)?'':'the keyboard is lost';}`)

	check("the editor follows a line and goes back", `async()=>{
		await CodeStudioApp.openFile('/workspace/internal/store/store.go');
		const view=csState().openTabs[csState().activeTabIndex].view;view.scrollDOM.scrollTop=0;await csFrame();
		CodeStudioApp.command('go-to-symbol');await csWait(()=>cp.rows().includes('TestLast'),5000);
		if(view.scrollDOM.scrollTop>5)return 'it scrolled without a choice';
		cp.type('@last');await csWait(()=>view.scrollDOM.scrollTop>300,3000);
		csKey(cp.input(),{key:'Escape'});await csWait(()=>view.scrollDOM.scrollTop<5,3000);
		return view.state.selection.main.head===0?'':'the cursor moved';
	}`)
	check("Ctrl+Enter opens beside", `async()=>{
		CodeStudioApp.command('go-to-file');cp.type('input.go');await cp.until('input.go');
		csKey(cp.input(),{key:'Enter',ctrlKey:true});
		await csWait(()=>csState().splitMode&&cp.active().endsWith('input.go'),5000);
		CodeStudioApp.command('toggle-split');return '';
	}`)
	check("a place as a compiler writes it", `async()=>{
		CodeStudioApp.command('go-to-file');cp.type('internal/store/store.go:5:18');await csWait(()=>cp.chosen()==='store.go',5000);
		csKey(cp.input(),{key:'Enter'});
		await csWait(()=>{const {view}=csState().openTabs[csState().activeTabIndex];return cp.active().endsWith('store.go')&&view.state.doc.lineAt(view.state.selection.main.head).number===5;},5000);return '';
	}`)
	check("a used command comes first the next time", `async()=>{
		CodeStudioApp.command('command-palette');cp.type('>zen');csKey(cp.input(),{key:'Enter'});
		if(!csState().zenMode)return 'zen mode did not start';
		CodeStudioApp.command('zen');CodeStudioApp.command('command-palette');
		return cp.rows()[0].toLowerCase().includes('zen')?'':cp.rows()[0];
	}`)
	check("a sentence goes to Aura", `async()=>{
		cp.type('wie wird der Store sortiert?');
		if(!document.querySelector('.cs-cp-item.selected.is-ai'))return 'Aura is not chosen';
		csKey(cp.input(),{key:'Enter'});await csWait(()=>csState().aura.turns.length>0,5000);
		return csState().aura.turns[0].user.text==='wie wird der Store sortiert?'?'':csState().aura.turns[0].user.text;
	}`)
	check("on a read-only desktop it says why", `async()=>{
		await csWait(()=>!csState().aura.running,8000);
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		CodeStudioApp.command('command-palette');cp.type('>wie geht das?');
		policy(true);
		const row=document.querySelector('.cs-cp-item.is-ai'),reason=row.querySelector('.cs-cp-item-end')?.textContent||'';
		csKey(cp.input(),{key:'Enter',shiftKey:true});const open=!!cp.box();
		policy(false);
		if(row.getAttribute('aria-disabled')!=='true'||!reason||!open)return JSON.stringify([row.outerHTML,open]);
		if(document.querySelector('.cs-cp-item.is-ai').hasAttribute('aria-disabled'))return 'it stays grey';
		csKey(cp.input(),{key:'Escape'});return '';
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

// The list of all files comes in pieces. What is there can be found while the rest is on its way, and a list that broke off
// says so and takes nothing away from the one before.
func TestCodeStudioProjectIndexBrowser(t *testing.T) {
	page, check, _, backend := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(codeStudioCommandFixture)
	page.MustEval(`()=>{
		// index.next answers the next question for the names: index.say([...names]) and index.end({...}) send lines, index.cut() ends the
		// answer in the middle of one.
		const original=window.fetch;
		window.index={asked:0,next:false,signal:null};
		window.fetch=(url,options)=>{
			if(String(url)!=='/api/code-studio/files/list')return original(url,options);
			index.asked++;index.signal=options.signal;
			if(!index.next)return original(url,options);
			index.next=false;
			const write=text=>index.lines.enqueue(new TextEncoder().encode(text));
			const body=new ReadableStream({start(lines){index.lines=lines;}});
			options.signal?.addEventListener('abort',()=>{try{index.lines.error(new DOMException('Aborted','AbortError'));}catch(_){}});
			index.say=names=>write(JSON.stringify({paths:names})+'\n');
			index.end=more=>{write(JSON.stringify({status:'ok',path:'/workspace',count:0,complete:true,repositories:[''],unreadable:{count:0,paths:[]},invalid_names:0,...more})+'\n');index.lines.close();};
			index.cut=()=>{write('{"paths":["src/ha');index.lines.close();};
			return Promise.resolve(new Response(body,{headers:{'Content-Type':'application/x-ndjson'}}));
		};
		// Until the list of the window has gone: another window that opens before that would keep it.
		window.leave=async()=>{
			codeStudioTest.closeWindow(csState().windowId);await csWait(()=>!CodeStudioApp.instances.size,5000);
			const forgets=performance.now();await csWait(()=>performance.now()-forgets>50,5000);
		};
		window.reopen=async next=>{
			index.next=next;index.asked=0;
			await leave();
			codeStudioTest.openApp('code-studio');await csWait(()=>csState()?.phase==='ready',20000);
		};
		window.note=()=>document.querySelector('[data-cp-note]');
		window.wait=(what,done)=>csWait(done,8000).catch(()=>{throw new Error('no '+what+': '+JSON.stringify([index.asked,cp.rows(),note()?.outerHTML]));});
	}`)
	check("the names of the first piece are found before the last one comes", `async()=>{
		await reopen(true);
		CodeStudioApp.command('go-to-file');cp.type('format');
		await wait('question',()=>index.asked===1);
		index.say(['src/util/formats.py','src/old-format.py','docs/größe "neu".md']);
		await wait('old-format.py',()=>cp.rows().includes('old-format.py'));
		if(cp.chosen())return 'something is chosen while a better name can still come: '+cp.chosen();
		if(!/3/.test(note().textContent))return 'nobody says that the list is not whole: '+note().outerHTML;
		index.say(['format','a/format.js']);
		await wait('five names',()=>/5/.test(note().textContent));
		index.end();
		await wait('choice',()=>cp.chosen()==='format');
		await wait('end of the note',()=>!note().textContent);
		cp.type('größe');await wait('größe "neu".md',()=>cp.rows().includes('größe "neu".md'));
		return '';
	}`)
	check("close", `()=>{csKey(cp.input(),{key:'Escape'});return '';}`)
	check("a name that the list of before does not know waits for the new one, and so does Enter", `async()=>{
		const names=['src/util/formats.py','src/old-format.py','docs/größe "neu".md','format','a/format.js'];
		const ask=async text=>{
			index.next=true;index.asked=0;
			CodeStudioApp.command('refresh');CodeStudioApp.command('go-to-file');cp.type(text);await wait('question',()=>index.asked===1);
			return cp.chosen();
		};
		let early=await ask('newcomer');
		if(early)return 'chosen while the file can still come: '+early;
		index.say([...names,'src/newcomer.js']);index.end();await wait('the new file',()=>cp.chosen()==='newcomer.js');
		csKey(cp.input(),{key:'Escape'});
		early=await ask('nowhere');index.say(names);index.end();await wait('a way on',()=>cp.chosen());
		if(early)return 'chosen while the file can still come: '+early;
		csKey(cp.input(),{key:'Escape'});
		await ask('helpers');csKey(cp.input(),{key:'Enter'});
		if(!cp.box())return 'Enter has run something before the list was there';
		index.say([...names,'src/util/helpers.py']);index.end();await csWait(()=>!cp.box()&&cp.active().endsWith('/helpers.py'),5000);
		CodeStudioApp.command('refresh');index.next=true;index.asked=0;CodeStudioApp.command('go-to-file');await wait('question',()=>index.asked===1);
		index.say(names);index.end();await csWait(()=>!csInner('projectIndex')().loading,5000);csKey(cp.input(),{key:'Escape'});
		return '';
	}`)
	check("a list that breaks off leaves the one before as it is", `async()=>{
		index.next=true;index.asked=0;
		CodeStudioApp.command('refresh');CodeStudioApp.command('go-to-file');cp.type('format');
		await wait('question',()=>index.asked===1);
		index.say(['src/util/format.py']);index.cut();
		await new Promise(done=>setTimeout(done,300));
		if(!['format','format.js','old-format.py'].every(name=>cp.rows().includes(name)))return 'names are missing: '+cp.rows();
		csKey(cp.input(),{key:'Escape'});
		// It is read again as soon as somebody asks.
		index.asked=0;CodeStudioApp.command('go-to-file');
		await wait('question',()=>index.asked===1);
		csKey(cp.input(),{key:'Escape'});return '';
	}`)
	check("the first list that breaks off is used as far as it goes, and says so", `async()=>{
		await reopen(true);
		CodeStudioApp.command('go-to-file');cp.type('util');
		await wait('question',()=>index.asked===1);
		index.say(['src/util/format.py']);index.cut();
		await wait('format.py',()=>cp.rows().includes('format.py'));
		await wait('note',()=>/1/.test(note().textContent)&&note().title);
		csKey(cp.input(),{key:'Escape'});return '';
	}`)
	check("folders that nobody may open are named", `async()=>{
		await reopen(true);
		CodeStudioApp.command('go-to-file');cp.type('util');
		await wait('question',()=>index.asked===1);
		index.say(['src/util/format.py']);index.end({unreadable:{count:4,paths:['/workspace/secret','/workspace/keys']}});
		await wait('folders',()=>/secret, keys/.test(note().title));
		csKey(cp.input(),{key:'Escape'});return '';
	}`)
	check("nobody reads on for a window that is gone", `async()=>{
		await reopen(true);
		await wait('question',()=>index.asked===1);
		index.say(['a.txt']);const signal=index.signal;
		codeStudioTest.closeWindow(csState().windowId);await csWait(()=>signal.aborted,3000);
		codeStudioTest.openApp('code-studio');await csWait(()=>csState()?.phase==='ready',20000);
		CodeStudioApp.command('go-to-file');cp.type('helpers');await wait('helpers.py',()=>cp.rows().includes('helpers.py'));
		csKey(cp.input(),{key:'Escape'});return '';
	}`)
	check("nor for one that closes before it has started", `async()=>{
		await leave();
		const real=window.fetch;let open;const started=new Promise(done=>{open=done;});
		window.fetch=async(url,options)=>{if(String(url).startsWith('/api/code-studio/files?'))await started;return real(url,options);};
		index.next=true;index.asked=0;
		codeStudioTest.openApp('code-studio');await csWait(()=>csState()?.phase==='ready',20000);
		CodeStudioApp.command('go-to-file');cp.type('a.txt');await wait('question',()=>index.asked===1);
		index.say(['a.txt']);await wait('a.txt',()=>cp.rows().includes('a.txt'));
		const booted=csState().booted,signal=index.signal;
		await leave();window.fetch=real;open();
		if(booted||!signal.aborted)return booted?'the window has started already':'the list is still being read';
		codeStudioTest.openApp('code-studio');await csWait(()=>csState()?.phase==='ready',20000);return '';
	}`)
	check("a read-only desktop has the list too, and runs no command for it", `async()=>{
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		policy(true);
		CodeStudioApp.command('refresh');index.asked=0;
		CodeStudioApp.command('go-to-file');cp.type('format');await wait('format.py',()=>cp.rows().includes('format.py'));
		await wait('question',()=>index.asked===1);
		csKey(cp.input(),{key:'Escape'});policy(false);return '';
	}`)
	check("a list that cannot be read is said, and a new try reads it", `async()=>{
		const original=window.fetch;let refused=false;
		const broken=()=>Promise.resolve(new Response(JSON.stringify({error:'the container is not running'}),{status:502}));
		window.fetch=(url,options)=>{
			if(String(url)==='/api/code-studio/files/list'){refused=true;return broken();}
			return refused&&String(url).startsWith('/api/code-studio/files')?broken():original(url,options);
		};
		await leave();
		codeStudioTest.openApp('code-studio');await csWait(()=>csState()?.phase==='ready',20000);
		CodeStudioApp.command('go-to-file');cp.type('qqzzy');
		await csWait(()=>refused&&cp.rows().length===3,8000).catch(()=>{});
		window.fetch=original;
		const note=document.querySelector('[data-cp-note]'),sentence=document.querySelector('.cs-cp-empty');
		if(cp.rows().length!==3||!sentence){const {files,loading,error,changed,growing}=csInner('projectIndex')();return 'no way out: '+JSON.stringify([cp.rows(),{files:files&&files.count,loading:!!loading,error,changed,growing,refused}]);}
		if(!note.textContent||note.textContent.includes('container')||!note.title.includes('Container')||note.title.includes('running'))return 'the reason is missing, or it is the text of the server: '+note.outerHTML;
		const claimed=sentence.textContent;await csWait(()=>document.querySelector('[data-cp-status]').textContent===claimed,3000);
		document.querySelector('.cs-cp-item').click();
		await csWait(()=>cp.rows().length===2&&!note.textContent,8000);
		if(document.querySelector('.cs-cp-empty').textContent===claimed)return 'both states say the same: '+claimed;
		cp.type('format.py');return cp.chosen()==='format.py'?'':JSON.stringify(cp.rows());
	}`)
	check("close again", `()=>{csKey(cp.input(),{key:'Escape'});return '';}`)
	backend.mu.Lock()
	backend.files["/workspace/src/brandnew.js"] = "export const fresh = 1;\n"
	backend.mu.Unlock()
	check("a new file is found as soon as it was open, without a new list", `async()=>{
		await CodeStudioApp.openFile('/workspace/src/brandnew.js');await CodeStudioApp.openFile('/workspace/main.go');
		CodeStudioApp.command('go-to-file');cp.type('brandn');
		return cp.chosen()==='brandnew.js'?'':JSON.stringify(cp.rows());
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}

func TestCodeStudioShortcutsBrowser(t *testing.T) {
	page, check, _, backend := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(codeStudioCommandFixture)
	typed := func() string {
		time.Sleep(150 * time.Millisecond)
		backend.mu.Lock()
		defer backend.mu.Unlock()
		return strings.Join(backend.inputs, "")
	}
	check("two files", `async()=>{await CodeStudioApp.openFile('/workspace/README.md');await CodeStudioApp.openFile('/workspace/main.go');csState().openTabs[1].view.focus();return '';}`)

	pressCodeStudioKeys(page, input.ControlLeft, input.Backquote)
	check("the key left of 1 leads to the terminal", `async()=>{await csWait(()=>csView('terminal').contains(document.activeElement),3000);return '';}`)
	before := typed()
	for _, key := range []input.Key{input.KeyS, input.KeyK, input.KeyB, input.KeyO, input.KeyD, input.KeyR} {
		pressCodeStudioKeys(page, input.ControlLeft, key)
	}
	if got := strings.TrimPrefix(typed(), before); got != "\x13\x0b\x02\x0f\x04\x12" {
		t.Fatalf("the shell got %q instead of its keys", got)
	}
	check("and nothing else happened", `()=>csState().zenMode||csRoot().dataset.left==='closed'||document.querySelector('.cs-command-palette,.cs-modal,#vd-spotlight-backdrop')||unhandled.length?'the studio or the desktop took a key: '+unhandled:''`)
	pressCodeStudioKeys(page, input.ControlLeft, input.KeyP)
	check("Ctrl+P works in the terminal", `async()=>{await csWait(()=>cp.box(),3000);csKey(cp.input(),{key:'Escape'});return csView('terminal').contains(document.activeElement)?'':'the keyboard did not return to the terminal';}`)
	pressCodeStudioKeys(page, input.ControlLeft, input.ShiftLeft, input.KeyE)
	check("Ctrl+Shift+E switches tabs from the terminal and Escape leads back", `async()=>{
		const picker=()=>document.querySelector('[data-tab-picker]');
		await csWait(()=>picker()&&picker().contains(document.activeElement),3000);csKey(document.activeElement,{key:'Escape'});
		await csWait(()=>!picker()&&csView('terminal').contains(document.activeElement),3000);return '';
	}`)
	pressCodeStudioKeys(page, input.ControlLeft, input.KeyJ)
	check("Ctrl+J hides it and leads back to the editor", `async()=>{await csWait(()=>csRoot().dataset.bottom==='closed',3000);await csFrame();return csState().openTabs[1].view.hasFocus?'':'the keyboard is at '+document.activeElement.className;}`)
	pressCodeStudioKeys(page, input.ControlLeft, input.KeyJ)
	check("and shows it again", `async()=>{await csWait(()=>csView('terminal').contains(document.activeElement),3000);return '';}`)
	pressCodeStudioKeys(page, input.ControlLeft, input.Backquote)
	check("the same key leads back", `async()=>{await csWait(()=>csState().openTabs[1].view.hasFocus,3000);return '';}`)

	check("a German keyboard", `async()=>{
		const editor=csState().openTabs[1].view.contentDOM,text=()=>csState().openTabs[1].view.state.doc.toString();
		// The keyboard of this computer may be another one. A key typed by itself tells the page which one it has.
		csKey(editor,{key:'ß',code:'Minus'});
		csKey(editor,{key:'#',code:'Backslash',ctrlKey:true});if(!text().startsWith('// '))return 'Ctrl+# does not comment: '+text().slice(0,30);
		csKey(editor,{key:'#',code:'Backslash',ctrlKey:true});if(text().startsWith('// '))return 'the comment stays';
		csKey(editor,{key:'ö',code:'Semicolon',ctrlKey:true});await csWait(()=>csView('terminal').contains(document.activeElement),3000);
		csKey(document.activeElement,{key:'ö',code:'Semicolon',ctrlKey:true});await csWait(()=>csState().openTabs[1].view.hasFocus,3000);
		csKey(editor,{key:'<',code:'IntlBackslash',ctrlKey:true});await csWait(()=>csState().splitMode,3000);
		csKey(document.activeElement,{key:'<',code:'IntlBackslash',ctrlKey:true});await csWait(()=>!csState().splitMode,3000);return '';
	}`)
	check("AltGr types and never runs a command", `()=>{
		const zen=csState().zenMode;csKey(csState().openTabs[1].view.contentDOM,{key:'@',code:'KeyQ',ctrlKey:true,altKey:true,modifierAltGraph:true});
		return csState().zenMode===zen&&!cp.box()?'':'a command ran';
	}`)
	check("a key that cannot do anything says why", `async()=>{
		const say=async key=>{csState().statusMessage='';csKey(csState().openTabs[1].view.contentDOM,{key,code:key});await csWait(()=>csState().statusMessage,3000);return csState().statusMessage;};
		const problem=await say('F8'),match=await say('F3');
		const reason=text=>text.split(': ')[1];
		return reason(problem)&&reason(match)&&reason(problem)!==reason(match)?'':JSON.stringify([problem,match]);
	}`)
	check("the comment that came and went is no change", `()=>csState().openTabs[1].modified?'the file counts as changed':''`)
	check("the changed file has the keyboard", `()=>{
		const tab=csState().openTabs[1];tab.view.dispatch({changes:{from:0,insert:'// typed'+String.fromCharCode(10)}});tab.view.focus();
		return tab.modified&&tab.view.hasFocus?'':'it is not changed or not focused';
	}`)
	pressCodeStudioKeys(page, input.ControlLeft, input.KeyS)
	check("Ctrl+S saves in the editor", `async()=>{await csWait(()=>!csState().openTabs[1].modified,3000);return '';}`)
	pressCodeStudioKeys(page, input.AltLeft, input.KeyW)
	check("Alt+W closes the tab", `async()=>{await csWait(()=>csState().openTabs.length===1,3000);return '';}`)
	pressCodeStudioKeys(page, input.AltLeft, input.ShiftLeft, input.KeyT)
	check("and Alt+Shift+T opens it again", `async()=>{await csWait(()=>csState().openTabs.length===2,3000);return '';}`)

	check("the overview finds names, other words and keys", `async()=>{
		CodeStudioApp.command('shortcuts');
		const field=await csWait(()=>document.querySelector('[data-shortcut-search]'),3000);
		if(document.activeElement!==field)return 'the field is not focused';
		const search=text=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));return [...document.querySelectorAll('.cs-shortcut-row')];};
		const all=search('').length,list=document.querySelector('[data-shortcut-list]');
		if(list.scrollWidth>list.clientWidth||list.scrollHeight<=list.clientHeight)return 'the list does not scroll down but to the side';
		const keys=search(document.querySelector('.cs-shortcut-row .cs-kbd > span').textContent.split(' ')[0].toLowerCase()); // Ctrl or Strg
		if(keys.length<20||keys.length>=all)return 'keys: '+keys.length+' of '+all;
		if(document.querySelector('.cs-shortcut-row dt mark'))return 'a name is marked for a hit in the key';
		if(!keys.every(row=>row.querySelector('.is-hit')))return 'a key is not marked';
		if(search('vollbild').length!==1)return 'other words do not count';
		if(search('zen-modus').length!==1||document.querySelector('.cs-shortcut-row mark').textContent!=='Zen-Modus')return 'the name is not marked';
		if(search('qqzzy').length||!document.querySelector('.cs-shortcut-empty .cs-kbd'))return 'the empty state has no way on';
		if(!document.querySelector('[data-shortcut-count]').textContent)return 'a screen reader does not hear that nothing fits';
		csKey(field,{key:'Escape'});if(field.value||!field.isConnected)return 'the first Escape clears the search';
		csKey(field,{key:'Escape'});return document.querySelector('.cs-shortcut-overlay')?'it is still open':'';
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}
