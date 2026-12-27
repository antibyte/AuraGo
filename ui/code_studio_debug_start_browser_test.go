package ui

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// From a start entry, the file in front or a test to a program that is being debugged, in a real browser: what is asked, what
// ends before, what the debugger is told, and that the bug never does nothing. What becomes of each kind of line and file:
// debug-launch*.test.cjs. That the adapters do what is meant with it was tried with the real ones, see DEBUG.md.

const codeStudioDebugStartLab = `()=>{
	const flat=element=>element?element.innerText.replace(/\s*\n+\s*/g,' | ').trim():'';
	Object.assign(lab,{
		flat,
		entry:name=>csInner('projectRunEntries')().find(entry=>entry.label===name),
		choose:async name=>{await lab.wait('the entry '+name,()=>lab.entry(name));csInner('selectRunEntry')(lab.entry(name));},
		menu:()=>document.querySelector('.cs-debug-menu'),
		items:()=>[...lab.menu().querySelectorAll('[role^="menuitem"]')].map(item=>item.querySelector('.cs-menu-label')?.innerText.trim()||flat(item)),
		pick:text=>{const item=[...lab.menu().querySelectorAll('[role^="menuitem"]')].find(entry=>entry.innerText.includes(text));if(!item)throw new Error('no '+text+' in '+lab.items().join(' | '));item.click();},
		card:()=>flat(document.querySelector('.cs-debug-card:not([hidden])')),
		bar:()=>document.querySelector('.cs-debug-missing .cs-missing'),
		said:()=>csState().statusMessage||'',
		logged:()=>CodeStudioDebugConsoleModel.textOfAll(csInner('debugPageOf')(lab.program()).book)
	});
	return true;
}`

const codeStudioDebugEntries = `{"version":1,"entries":[
	{"id":"words","name":"Orbit","command":"ORBIT_MODE=debug go run -tags=extra ./cmd/orbit --all \"a b\" '$HOME;x' \"\"","env":{"TOKEN":"not-for-the-screen"}},
	{"id":"make","name":"Fleet","command":"make fleet"},
	{"id":"two","name":"Build and start","command":"go build ./... && go run ./cmd/orbit"},
	{"id":"tests","name":"Everything","command":"go test ./..."}
]}`

func newCodeStudioDebugStart(t *testing.T, recording ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	d, fake := newCodeStudioDebugWith(t, map[string]string{"/workspace/orbit/.code-studio/run.json": codeStudioDebugEntries}, recording...)
	d.page.MustEval(codeStudioDebugStartLab)
	return d, fake
}

// launched returns what the debugger was told with the last start. The processes js-debug starts below it are not meant.
func (f *fakeCodeStudioDAP) launched(t *testing.T) map[string]any {
	t.Helper()
	all := f.requests("launch")
	for _, message := range slices.Backward(all) {
		launch := map[string]any{}
		if err := json.Unmarshal(message.Arguments, &launch); err != nil {
			t.Fatal(err)
		}
		if launch["__pendingTargetId"] == nil {
			return launch
		}
	}
	t.Fatal("nothing was launched")
	return nil
}

func wantCodeStudioLaunch(t *testing.T, name string, launch map[string]any, want map[string]any) {
	t.Helper()
	for part, value := range want {
		got, _ := json.Marshal(launch[part])
		wanted, _ := json.Marshal(value)
		if string(got) != string(wanted) {
			t.Fatalf("%s: %s = %s, want %s", name, part, got, wanted)
		}
	}
}

func TestCodeStudioDebugStartBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps", "go-steps", "go-steps", "go-steps")
	d.runs.program("go run", csProgram{})
	d.step("an entry that somebody has written into the project", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.choose('Orbit');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		return {ok:lab.bug().title.includes('Orbit')&&!lab.bug().hasAttribute('aria-haspopup'),title:lab.bug().title};
	}`)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.step("is shown before its first start, with the names of its variables only", `async()=>{
		await lab.wait('the question',lab.question);
		const text=lab.question();
		return {ok:text.includes("'$HOME;x'")&&text.includes('TOKEN')&&!text.includes('not-for')&&document.querySelectorAll('.cs-modal').length===1,text};
	}`)
	d.count(t, "sockets before the answer", fake.starts(), 0)
	d.step("agreed", `()=>{lab.answer('[data-run-agree]');return {ok:true};}`)
	d.debugs(t, "it is debugged", "store.go:44")
	d.count(t, "starts after three presses", fake.starts(), 1)
	launch := fake.launched(t)
	wantCodeStudioLaunch(t, "every word arrives as it is", launch, map[string]any{
		"mode": "debug", "program": "/workspace/orbit/cmd/orbit", "cwd": "/workspace/orbit", "args": []string{"--all", "a b", "$HOME;x", ""}, "buildFlags": []string{"-tags=extra"},
		"env": map[string]string{"ORBIT_MODE": "debug", "TOKEN": "not-for-the-screen"},
	})
	d.started(t, "no run beside it")
	d.step("the value of a variable stands nowhere", `()=>({ok:!document.documentElement.outerHTML.includes('not-for-the-screen')})`)

	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.step("from the start: nobody is asked twice", `async()=>{await lab.wait('the second start',()=>lab.program().stops===0||lab.program().state!=='paused');await lab.wait('the stop',()=>lab.at()==='store.go:44');return {ok:!lab.question()};}`)
	d.count(t, "sockets after the restart", fake.starts(), 2)

	d.step("the entry is another one now", `async()=>{
		await lab.open('/workspace/orbit/.code-studio/run.json');
		const {view}=csState().openTabs.find(tab=>tab.path.endsWith('run.json'));
		const at=view.state.doc.toString().indexOf('--all');
		view.dispatch({changes:{from:at,to:at+5,insert:'--none'}});
		csInner('runCommand')('debug-start');
		await lab.wait('the question',lab.question);
		const text=lab.question();
		return {ok:text.includes('--none')&&text.includes('Orbit'),text};
	}`)
	d.step("and whoever says no has ended it", `async()=>{
		lab.answer('[data-cancel]');
		await lab.wait('the end',()=>!csInner('debugIsOn')());
		await lab.pause(200);
		return {ok:!lab.question()&&!lab.bug().disabled,card:lab.card()};
	}`)
	d.count(t, "sockets after no", fake.starts(), 2)

	d.step("the same entry runs normally", `async()=>{
		csInner('runEntry')(lab.entry('Orbit'));
		await lab.wait('the question',lab.question);
		lab.answer('[data-run-agree]');
		await lab.wait('the run',()=>csInner('activeRuns')().length===1);
		return {ok:true};
	}`)
	d.step("the debugger ends it first and says so", `async()=>{
		const [run]=csInner('activeRuns')();
		lab.bug().click();
		await lab.stops('store.go:44');
		const said=lab.logged(),note=lab.tr('codeStudio.debugRunEnded','The running start of {{name}} was ended.',{name:'orbit · Orbit'});
		return {ok:csInner('activeRuns')().length===0&&csInner('findRun')(run.id)?.state==='stopped'&&!lab.question()&&said.includes('\norbit · Orbit\n'+note+'\nBuilding '),said,note,state:csInner('findRun')(run.id)?.state};
	}`)
	wantCodeStudioLaunch(t, "with what was typed", fake.launched(t), map[string]any{"args": []string{"--none", "a b", "$HOME;x", ""}})
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugChoiceBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps", "go-tests", "go-tests")
	d.step("a new project whose start is still being looked for: the former entry is not meant", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.choose('Orbit');
		csInner('showView')('debug');
		await lab.wait('the card',()=>lab.card().includes('Orbit'));
		window.found=csInner('holdRunChoice')('fresh-shop',{waits:true});
		await lab.pause(100);
		const why=lab.tr('codeStudio.runChoosing','Still looking for what starts {{name}}.',{name:'fresh-shop'});
		return {ok:lab.bug().disabled&&lab.bug().title.includes(why)&&lab.bug().title.indexOf(why)===lab.bug().title.lastIndexOf(why)&&lab.card().includes(why)&&!lab.card().includes('Orbit'),title:lab.bug().title,card:lab.card()};
	}`)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.step("neither the key nor the button starts it, the file in front still can be", `async()=>{
		await lab.pause(200);
		const nothing=!csInner('debugIsOn')()&&!csInner('debugIsPreparing')();
		csInner('runCommand')('debug-pick');
		await lab.wait('the menu',lab.menu);
		const items=lab.items(),header=lab.menu().querySelector('.cs-menu-header').innerText;
		lab.menu().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
		return {ok:nothing&&header.includes('fresh-shop')&&items[0].includes('main.go'),items,header};
	}`)
	d.count(t, "sockets of a start that is not meant", fake.starts(), 0)
	d.step("as soon as it is known it can be debugged", `async()=>{
		found(lab.entry('Orbit'));
		await lab.pause(100);
		return {ok:!lab.bug().disabled&&lab.card().includes('Orbit'),title:lab.bug().title,card:lab.card()};
	}`)
	d.step("an entry that no debugger can take", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		await lab.choose('Fleet');
		const {title}=lab.bug();
		lab.bug().click();
		await lab.wait('the menu',lab.menu);
		const [header]=lab.menu().querySelectorAll('.cs-menu-header');
		const items=lab.items();
		return {ok:/Fleet/.test(header.innerText)&&/Make/.test(header.innerText)&&title.includes(header.innerText.trim())&&items[0]===lab.tr('codeStudio.debugCardFile','Current file: {{name}}',{name:'main.go'})&&items.includes(lab.tr('codeStudio.debugRunWithout','Run without the debugger')),header:header.innerText,title,items};
	}`)
	d.count(t, "sockets of a click that only asks", fake.starts(), 0)
	d.key(input.Escape)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.debugs(t, "the key takes the file in front", "store.go:44")
	d.step("and says why", `()=>({ok:/Fleet/.test(lab.said())&&/main\.go/.test(lab.said()),said:lab.said()})`)
	wantCodeStudioLaunch(t, "the package of the file", fake.launched(t), map[string]any{"program": "/workspace/orbit/cmd/orbit", "args": []string{}})
	d.step("ended", `async()=>{csInner('debugProgram')().stop();await lab.wait('the end',()=>!csInner('debugIsOn')());return {ok:true};}`)

	d.step("a line that is no simple command says which part of it", `async()=>{
		await lab.choose('Build and start');
		lab.bug().click();
		await lab.wait('the menu',lab.menu);
		const text=lab.menu().querySelector('.cs-menu-header').innerText;
		const items=lab.items();
		lab.pick(lab.tr('codeStudio.runEditEntry','Edit launch entry…'));
		await lab.wait('the dialog',()=>document.querySelector('.cs-modal'));
		const dialog=lab.question();
		document.querySelector('.cs-modal [data-cancel]').click();
		return {ok:text.includes('&&')&&dialog.includes('&&'),text,items,dialog};
	}`)
	d.step("the tests of several packages: which one", `async()=>{
		await lab.wait('no dialog',()=>!document.querySelector('.cs-modal'));
		await lab.choose('Everything');
		lab.bug().click();
		await lab.wait('the packages',()=>lab.menu()&&lab.items().includes('internal/store'));
		const items=lab.items();
		const before=csInner('debugProgram')();
		lab.pick('internal/store');
		await lab.wait('the end of its tests',()=>csInner('debugProgram')()!==before&&csInner('debugProgram')()?.end);
		csInner('showView')('debug');
		const card=await lab.wait('the card',lab.card);
		const dot=csRoot().querySelector('.cs-debug-card .cs-dot').dataset.csTone;
		return {ok:dot==='danger'&&items[0]==='internal/store'&&csInner('debugProgram')().end.exitCode===1&&card.includes(lab.tr('codeStudio.debugTestsFailed','Not all tests passed'))&&lab.logged().includes(lab.tr('codeStudio.debugTestsFailed','Not all tests passed')),items,card,dot,said:lab.logged()};
	}`)
	wantCodeStudioLaunch(t, "one package", fake.launched(t), map[string]any{"mode": "test", "program": "/workspace/orbit/internal/store", "cwd": "/workspace/orbit/internal/store", "args": []string{"-test.v"}})

	d.step("above a test", `async()=>{
		await lab.open('/workspace/orbit/internal/store/store_test.go');
		await lab.points({'/workspace/orbit/internal/store/store_test.go':[12]});
		const button=await lab.wait('the word above the test',()=>[...document.querySelectorAll('.cs-lens button')].find(item=>item.innerText.trim()===lab.tr('codeStudio.debugStart','Debug')));
		button.click();
		await lab.stops('store_test.go:12');
		return {ok:lab.program().label.includes('TestPutGet'),label:lab.program().label};
	}`)
	wantCodeStudioLaunch(t, "this test alone", fake.launched(t), map[string]any{"mode": "test", "program": "/workspace/orbit/internal/store", "cwd": "/workspace/orbit/internal/store", "args": []string{"-test.v", "-test.run", "^TestPutGet$"}})
	d.step("the last one is known after a reload", `async()=>{
		csInner('debugProgram')().resume();
		await lab.wait('the end',()=>lab.program().end);
		await lab.pause(400);
		return {ok:csInner('debugLastLabel')().includes('TestPutGet')&&csInner('debugStore')().last.startsWith('tests:'),last:csInner('debugStore')().last};
	}`)
	d.step("without a file and without an entry there is still something to choose", `async()=>{
		csInner('selectRunEntry')(csInner('runEntries')()[0]);
		await csInner('runCommand')('close-all');
		await lab.wait('no file',()=>!csState().openTabs.length);
		const disabled=lab.bug().disabled;
		lab.bug().click();
		await lab.wait('the menu',lab.menu);
		return {ok:!disabled&&lab.items().length>1,items:lab.items(),header:lab.menu().querySelector('.cs-menu-header')?.innerText};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
	d.started(t, "nothing ran beside the debugger")
	// The recorder started Delve in the package, the page starts it in the project, where go test ./internal/store is typed. The
	// program gets the folder of its package in both. Anything else that does not fit is an error, as ever.
	for _, misfit := range fake.takeMisfits() {
		if misfit != "go-tests: the folder is /workspace/orbit, recorded is /workspace/orbit/internal/store" {
			t.Errorf("no recording fits: %s", misfit)
		}
	}
}

// An entry in the run.json of the workspace can start a program of any project below it.
func TestCodeStudioDebugEntryElsewhereBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugWith(t, map[string]string{
		"/workspace/.code-studio/run.json": `{"version":1,"entries":[
			{"id":"shop","name":"Shop","command":"npm run start","cwd":"shop"},
			{"id":"report","name":"Report","command":"python main.py \"Jo Ann's list\" 'two  words'","cwd":"py"}]}`,
		"/workspace/shop/package.json": `{"name":"shop","type":"module","scripts":{"start":"node index.js"},"dependencies":{"left-pad":"1.3.0"}}`,
		"/workspace/shop/index.js":     "import 'left-pad';\n",
	}, "python-start-fails")
	d.page.MustEval(codeStudioDebugStartLab)
	d.step("the packages of its own project are missing", `async()=>{
		await lab.open('/workspace/shop/index.js');
		await lab.choose('Shop');
		lab.bug().click();
		await lab.wait('the question',lab.question);
		lab.answer('[data-run-agree]');
		const text=lab.flat(await lab.wait('the bar',lab.bar));
		return {ok:/npm (ci|install)/.test(text)&&text.includes('shop'),text};
	}`)
	d.count(t, "sockets while they are missing", fake.starts(), 0)
	d.step("a Python that is not there is named by the card and in the console", `async()=>{
		await lab.choose('Report');
		lab.bug().click();
		await lab.wait('the question',()=>lab.question()?.includes('main.py'));
		lab.answer('[data-run-agree]');
		await lab.wait('the end',()=>csInner('debugProgram')()?.end);
		await lab.wait('the console',()=>lab.logged().includes('not-here'));
		const card=lab.card(),said=lab.logged();
		const words=lab.tr('codeStudio.debugError_program_missing','This workspace has no program “{{tool}}”, so nothing was started.',{tool:'not-here'});
		return {ok:card.includes(words)&&!!document.querySelector('[data-debug-action="entry"]')&&said.split('Failed to spawn launcher').length===2&&said.trimEnd().endsWith(words),card,said,words};
	}`)
	wantCodeStudioLaunch(t, "every word arrives", fake.launched(t), map[string]any{
		"cwd": "/workspace/py", "program": "/workspace/py/main.py", "python": []string{"python"}, "args": []string{"Jo Ann's list", "two  words"},
	})
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugMissingBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps", "go-build-error")
	tools := func(there bool) {
		d.backend.mu.Lock()
		defer d.backend.mu.Unlock()
		d.backend.projects.tools["dlv"] = there
		d.backend.projects.imageOutdated = !there
	}
	tools(false)
	d.runs.program("go install", csProgram{Steps: []csStep{{Out: "installing\r\n"}}})
	d.step("an older image without a replacement offers to install Delve or check again", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		await csInner('checkTools')();
		lab.bug().click();lab.bug().click();
		const bar=await lab.wait('the bar',lab.bar);
		const text=lab.flat(bar);
		const actions=[...bar.querySelectorAll('.cs-missing-actions button:enabled')].map(button=>button.dataset.key);
		return {ok:actions.join()==='install,check'&&/Go/.test(text)&&/Delve/.test(text)&&/go install github\.com\/go-delve\/delve\/cmd\/dlv@v1\.28\.0/.test(text)&&/\.local\/share\/aurago/.test(text)&&!lab.card()&&!csInner('activeRuns')().length,text,actions,card:lab.card()};
	}`)
	d.count(t, "sockets while it is missing", fake.starts(), 0)
	d.started(t, "before the click")
	d.step("the click installs it where everybody can see it", `async()=>{
		const button=lab.bar().querySelector('[data-key="install"]');button.click();button.click();
		await lab.wait('the run',()=>csInner('activeRuns')().length===1);
		const [run]=csInner('activeRuns')();
		return {ok:run.kind==='task'&&csInner('debugProgram')()===null,kind:run.kind};
	}`)
	tools(true)
	d.runs.mu.Lock()
	d.runs.finish(d.runs.runs[len(d.runs.runs)-1], "exited", 0, "")
	d.runs.mu.Unlock()
	d.debugs(t, "then the debugging that was asked for goes on by itself", "store.go:44")
	d.count(t, "sockets", fake.starts(), 1)
	if got := d.runs.commands(); len(got) != 1 || !strings.HasPrefix(got[0], "sh -c 'umask 022;") {
		t.Fatalf("started %q", got)
	}
	d.step("and the bar is gone", `()=>({ok:!lab.bar()})`)
	d.step("ended", `async()=>{csInner('debugProgram')().stop();await lab.wait('the end',()=>!csInner('debugIsOn')());return {ok:true};}`)

	d.step("a program that does not build", `async()=>{
		await lab.open('/workspace/orbit/cmd/broken/main.go');
		csInner('debugCurrentFile')();
		await lab.wait('the end',()=>csInner('debugProgram')()?.end?.code==='build_failed');
		await lab.wait('its problems',()=>csState().problems.length);
		return {ok:csState().problems.every(({file,source})=>file==='/workspace/orbit/cmd/broken/main.go'&&source.includes('main.go')),problems:csState().problems,output:csInner('debugProgram')().end.output};
	}`)
	wantCodeStudioLaunch(t, "the folder of the program", fake.launched(t), map[string]any{"program": "/workspace/orbit/cmd/broken"})
	d.step("another file of the same name can be debugged, the one that was not once more", `async()=>{
		const row=lab.tr('codeStudio.debugCardFile','Current file: {{name}}',{name:'main.go'});
		const own=lab.card();
		await lab.open('`+codeStudioDebugMain+`');
		await lab.wait('the row',()=>lab.card().includes(row));
		return {ok:!own.includes(row),own,card:lab.card()};
	}`)
	d.step("the card leads to the first one", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		const button=await lab.wait('the button',()=>document.querySelector('[data-debug-action="problems"]'));
		button.click();
		const [first]=csState().problems;
		await lab.wait('the line',()=>{const tab=csInner('activeTab')();return tab?.path===first.file&&tab.view&&tab.view.state.doc.lineAt(tab.view.state.selection.main.head).number===first.line;});
		return {ok:first.line===4,first};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}
