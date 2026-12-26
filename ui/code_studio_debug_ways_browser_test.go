package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// What stands between the wish to debug something and its start, in a real browser: a project without an entry in each language,
// a file that cannot be saved, a desktop that is read-only, a run that does not end, another workspace in the meantime, and an
// SSH server without a debugger. The usual ways are in code_studio_debug_start_browser_test.go.

func TestCodeStudioDebugLanguagesBrowser(t *testing.T) {
	// node-steps has two starts, so it comes last.
	d, fake := newCodeStudioDebug(t, "go-steps", "python-steps", "node-typescript", "node-steps")
	d.page.MustEval(codeStudioDebugStartLab)
	for _, file := range []struct{ path, language, at, stops string }{
		{codeStudioDebugStore, "Go", "44", "store.go:44"},
		{"/workspace/py/main.py", "Python", "19", "main.py:19"},
		{"/workspace/web/src/typed.ts", "TypeScript", "10", "typed.ts:10"},
		{"/workspace/web/src/main.js", "JavaScript", "7", "main.js:7"},
	} {
		open := file.path
		if file.language == "Go" {
			open = codeStudioDebugMain // the breakpoint is in a package that this program uses
		}
		d.step(file.language+": nothing was ever set up for this project", `async()=>{
			await lab.open('`+open+`');
			await lab.points({'`+file.path+`':[`+file.at+`]});
			csInner('selectRunEntry')(csInner('runEntries')()[0]);
			csInner('focusEditor')();
			return {ok:!csInner('debugIsOn')()};
		}`)
		d.key(input.ControlLeft, input.ShiftLeft, input.F5)
		d.debugs(t, file.language+" from the keyboard", file.stops)
		launch := fake.launched(t)
		if program, _ := launch["program"].(string); program == "" || !strings.HasPrefix(open, program) {
			t.Fatalf("%s: started %v", file.language, launch)
		}
		d.step(file.language+" ends", `async()=>{csInner('debugProgram')().stop();await lab.wait('the end',()=>!csInner('debugIsOn')());return {ok:!lab.question()};}`)
	}
	d.started(t, "no run beside it")
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// A project that another program has made while the studio was open: the debugger needs its folder and its packages.
func TestCodeStudioDebugProjectMadeElsewhereBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugStart(t, "node-steps") // the player needs one, though nothing starts here
	d.backend.mu.Lock()
	d.backend.put("/workspace/far/away/package.json", `{"name":"away","type":"module","dependencies":{"left-pad":"1.3.0"}}`)
	d.backend.put("/workspace/far/away/lib/main.js", "import pad from \"left-pad\";\nconsole.log(pad(\"7\", 3));\n")
	d.backend.mu.Unlock()
	d.step("its file is debugged as a part of it, and its packages are missing", `async()=>{
		await lab.open('/workspace/far/away/lib/main.js');
		const known=csInner('studioProjects')().some(p=>p.dir==='far/away');
		csInner('debugCurrentFile')();
		const bar=await lab.wait('the bar',()=>csRoot().querySelector('.cs-missing'));
		return {ok:!known&&csInner('studioProjects')().some(p=>p.dir==='far/away')&&bar.innerText.includes('npm install')&&!csInner('debugIsOn')(),known,bar:bar.innerText};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// The debugger builds what is on disk. A file that is only on the screen would leave it with the old text, and without the
// breakpoints of the lines that were typed into.
func TestCodeStudioDebugSavesEverythingBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps", "go-steps")
	d.page.MustEval(`()=>{
		lab.store=()=>csState().openTabs.find(tab=>tab.path.endsWith('/store.go'));
		lab.type=words=>{const view=csInner('focusedEditorView')(lab.store());view.dispatch({changes:{from:view.state.doc.line(44).to,insert:words}});return lab.store().modified;};
		return true;
	}`)
	onDisk := func(words string) {
		t.Helper()
		d.backend.mu.Lock()
		text := d.backend.files[codeStudioDebugStore]
		d.backend.mu.Unlock()
		if !strings.Contains(text, words) {
			t.Fatalf("%q is not on disk: %q", words, strings.Split(text, "\n")[43])
		}
	}
	d.step("something is typed into another file than the one that is started", `async()=>{
		await lab.open('`+codeStudioDebugStore+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		const typed=lab.type(' // one');
		await lab.open('`+codeStudioDebugMain+`');
		csInner('debugCurrentFile')();
		return {ok:typed};
	}`)
	d.debugs(t, "the program stops in the line that was typed into", "store.go:44")
	onDisk("// one")
	d.step("something is typed where it stands, and it is started again", `async()=>{
		const before=lab.program();
		await lab.open('`+codeStudioDebugStore+`');
		const typed=lab.type(' // two');
		csInner('debugAgain')();
		await lab.wait('the save',()=>!lab.store().modified);
		await lab.wait('the next start',()=>lab.program()&&(lab.program()!==before||lab.program().starts>1||lab.program().stopped));
		return {ok:typed};
	}`)
	d.debugs(t, "it stops there again", "store.go:44")
	onDisk("// one // two")
	d.count(t, "starts", fake.starts(), 2)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugObstaclesBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps", "go-steps", "go-steps")
	d.step("a file that cannot be saved is named, and nothing starts", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		const real=window.fetch;
		window.fetchAgain=()=>{window.fetch=real;};
		window.fetch=(url,options={})=>(/code-studio\/file(\?|$)/.test(String(url))&&options.method==='PUT'?Promise.resolve(new Response(JSON.stringify({error:'full',code:'disk_full'}),{status:507,headers:{'Content-Type':'application/json'}})):real(url,options));
		const {view}=csState().openTabs.find(tab=>tab.path.endsWith('main.go'));
		view.dispatch({changes:{from:view.state.doc.length,insert:'// mine\n'}});
		csInner('debugCurrentFile')();
		await lab.wait('that it is over',()=>!csInner('debugIsPreparing')());
		await lab.pause(200);
		const page=document.body.innerText;
		return {ok:!csInner('debugIsOn')()&&/main\.go/.test(lab.said()+[...document.querySelectorAll('.cs-notice,.cs-toast,[role=alert],[role=status]')].map(e=>e.innerText).join(' '))&&csState().openTabs.find(tab=>tab.path.endsWith('main.go')).modified,said:lab.said(),notices:[...document.querySelectorAll('.cs-notice,.cs-toast,[role=alert],[role=status]')].map(e=>e.innerText)};
	}`)
	d.count(t, "sockets of a start without its file", fake.starts(), 0)
	d.step("it can be saved again", `async()=>{fetchAgain();return {ok:true};}`)

	d.step("read-only: the button says so and nothing starts", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		await lab.pause(100);
		const why=lab.tr('codeStudio.readOnlyReason','The desktop is read-only.');
		csInner('debugCurrentFile')();csInner('runCommand')('debug-start');
		await lab.pause(200);
		return {ok:lab.bug().disabled&&lab.bug().title.includes(why)&&lab.said().includes(why)&&!csInner('debugIsPreparing')(),title:lab.bug().title,said:lab.said()};
	}`)
	d.count(t, "sockets of a read-only desktop", fake.starts(), 0)
	d.step("it becomes read-only while the question is open", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		await lab.choose('Orbit');
		lab.bug().click();
		await lab.wait('the question',lab.question);
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		await lab.pause(100);
		document.querySelector('.cs-modal [data-run-agree]')?.click();
		await lab.pause(400);
		const ok=!csInner('debugIsOn')()&&!csInner('debugIsPreparing')();
		document.querySelector('.cs-modal [data-cancel]')?.click();
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		await lab.wait('no question',()=>!lab.question());
		return {ok,said:lab.said()};
	}`)
	d.count(t, "sockets after that", fake.starts(), 0)

	d.runs.program("go run", csProgram{StopFails: true})
	d.step("a run that does not end", `async()=>{
		csInner('runEntry')(lab.entry('Orbit'));
		await lab.wait('the question or the run',()=>lab.question()||csInner('activeRuns')().length);
		if(lab.question())lab.answer('[data-run-agree]');
		await lab.wait('the run',()=>csInner('activeRuns')().length===1);
		lab.bug().click();
		await lab.wait('that it is held',()=>csState().runHeld);
		await lab.wait('that nothing is prepared',()=>!csInner('debugIsPreparing')());
		return {ok:!csInner('debugIsOn')()&&lab.said().includes('Orbit'),said:lab.said()};
	}`)
	d.count(t, "sockets beside a run that has the port", fake.starts(), 0)
	d.runs.mu.Lock()
	d.runs.finish(d.runs.runs[len(d.runs.runs)-1], "exited", 143, "")
	d.runs.mu.Unlock()
	d.step("once it is over", `async()=>{await lab.wait('its end',()=>!csInner('activeRuns')().length);lab.bug().click();return lab.stops('store.go:44');}`)
	d.step("ended", `async()=>{csInner('debugProgram')().stop();await lab.wait('the end',()=>!csInner('debugIsOn')());return {ok:true};}`)
	d.count(t, "sockets", fake.starts(), 1)

	d.step("another workspace while the question is open", `async()=>{
		await lab.open('/workspace/orbit/.code-studio/run.json');
		const {view}=csState().openTabs.find(tab=>tab.path.endsWith('run.json'));
		const at=view.state.doc.toString().indexOf('--all');
		view.dispatch({changes:{from:at,to:at+5,insert:'--other'}});
		lab.bug().click();
		await lab.wait('the question',lab.question);
		const agree=document.querySelector('.cs-modal [data-run-agree]');
		await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		agree.click();
		await lab.pause(500);
		return {ok:csState().workspaceId==='ws-1'&&!csInner('debugIsOn')()&&!csInner('debugIsPreparing')(),workspace:csState().workspaceId,question:lab.question()};
	}`)
	d.count(t, "nothing starts on the other computer", fake.starts(), 1)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// Without the debugger the file in front is the same program: Go builds it from its whole folder, tests are tests, and a file
// that belongs to no program says so instead of failing.
func TestCodeStudioRunCurrentFileBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugStart(t, "go-steps")
	started := func(what string, want ...string) {
		t.Helper()
		if got := d.runs.commands(); !slices.Equal(got, want) {
			t.Fatalf("%s: started %q, want %q", what, got, want)
		}
	}
	d.step("a program of several files", `async()=>{
		await lab.open('/workspace/orbit/cmd/orbit/main.go');
		lab.command('run-current');
		await lab.wait('the run',()=>csInner('studioRuns')().length===1);
		return {ok:true};
	}`)
	started("its folder", "go run ./cmd/orbit")
	d.step("a package", `async()=>{
		await lab.open('/workspace/orbit/internal/store/store.go');
		lab.command('run-current');
		const why=lab.tr('codeStudio.debugNoGoProgram','This Go file does not belong to a program of its own (package main).');
		await lab.wait('why not',()=>lab.said()===why);
		await lab.pause(200);
		return {ok:csInner('studioRuns')().length===1};
	}`)
	started("no program", "go run ./cmd/orbit")
	d.step("a script that is built alone", `async()=>{
		await lab.open('/workspace/orbit/tools/version.go');
		lab.command('run-current');
		await lab.wait('the run',()=>csInner('studioRuns')().length===2);
		return {ok:true};
	}`)
	started("the file", "go run ./cmd/orbit", "go run tools/version.go")
	d.backend.mu.Lock()
	d.backend.put("/workspace/orbit/tools/check.sh", "#!/bin/bash -eu\nmake test\n")
	d.backend.mu.Unlock()
	d.step("a script of a shell", `async()=>{
		await lab.open('/workspace/orbit/tools/check.sh');
		lab.command('run-current');
		await lab.wait('the run',()=>csInner('studioRuns')().length===3);
		return {ok:true};
	}`)
	started("with the shell of its first line", "go run ./cmd/orbit", "go run tools/version.go", "bash -eu tools/check.sh")
	d.step("tests", `async()=>{
		await lab.open('/workspace/orbit/internal/store/store_test.go');
		lab.command('run-current');
		await lab.wait('the tests',()=>csInner('studioRuns')().length===4);
		return {ok:true};
	}`)
	if got := d.runs.commands(); len(got) != 4 || !strings.Contains(got[3], "go test") {
		t.Fatalf("a file of tests: started %q", got)
	}
}

func TestCodeStudioDebugServerBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-steps")
	folder := func(refused map[string]any) {
		d.backend.mu.Lock()
		defer d.backend.mu.Unlock()
		d.backend.projects.tools["dlv"] = false
		about := map[string]any{"folder": "/home/dev/.local/share/aurago", "adapters": map[string]any{
			"dlv": map[string]any{"version": "1.28.0", "needs": []string{"go"}, "command": "sh -c 'the command of the server for dlv'"},
		}}
		if refused != nil {
			about["refused"] = refused
		}
		d.backend.projects.debuggers = about
	}
	folder(nil)
	d.runs.program("the command of the server", csProgram{Steps: []csStep{{Out: "installing\r\n"}}})
	d.runs.program("chmod", csProgram{Steps: []csStep{{Out: "ok\r\n"}, {End: true}}})
	d.step("a server without a debugger names its own command", `async()=>{
		await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		await lab.wait('the workspace',()=>csState().phase==='ready'&&csState().workspaceId==='ws-1'&&csInner('projectsAreRead')());
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		await csInner('checkTools')();
		csInner('debugCurrentFile')();
		const bar=await lab.wait('the bar',lab.bar);
		return {ok:lab.flat(bar).includes('the command of the server for dlv')&&!csInner('activeRuns')().length,text:lab.flat(bar)};
	}`)
	d.count(t, "sockets", fake.starts(), 0)
	d.step("somebody else could change its folder: nothing is started from there", `async()=>{csInner('takeDebugMissing')();return {ok:!lab.bar()};}`)
	folder(map[string]any{"reason": "writable", "path": "/home/dev/.local", "command": "chmod go-w '/home/dev/.local'"})
	d.step("it says so, with the command that corrects it", `async()=>{
		await csInner('checkTools')();
		csInner('debugCurrentFile')();
		const bar=await lab.wait('the bar',lab.bar);
		const text=lab.flat(bar);
		return {ok:text.includes("chmod go-w '/home/dev/.local'")&&text.includes(lab.tr('codeStudio.debugRepair','Correct the permissions'))&&!text.includes('the command of the server'),text};
	}`)
	folder(nil)
	d.step("corrected: what is still missing is offered next", `async()=>{
		lab.bar().querySelector('[data-key="install"]').click();
		await lab.wait('the next one',()=>lab.bar()&&lab.flat(lab.bar()).includes('the command of the server for dlv'));
		return {ok:!csInner('debugIsOn')(),text:lab.flat(lab.bar())};
	}`)
	d.step("and installed by a click", `async()=>{
		lab.bar().querySelector('[data-key="install"]').click();
		await lab.wait('the run',()=>csInner('activeRuns')().length===1);
		return {ok:true};
	}`)
	d.backend.mu.Lock()
	d.backend.projects.tools["dlv"] = true
	d.backend.mu.Unlock()
	d.runs.mu.Lock()
	d.runs.finish(d.runs.runs[len(d.runs.runs)-1], "exited", 0, "")
	d.runs.mu.Unlock()
	d.debugs(t, "then the program is debugged", "store.go:44")
	d.count(t, "once", fake.starts(), 1)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// From a result to the debugger: a test that has failed, a run that has failed.
func TestCodeStudioDebugResultsBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugStart(t, "go-tests", "go-steps")
	d.page.MustEval(codeStudioTestsLab)
	result := strings.ReplaceAll(csGoLines("example.com/orbit/internal/store", "ok TestPutGet", "no TestFails 30 fails on purpose"), "many_test.go", "store_test.go")
	d.runs.program("go test", csPrints(result, 1, 10*time.Millisecond, 1))
	d.step("a test has failed", `async()=>{
		await lab.open('/workspace/orbit/internal/store/store_test.go');
		csInner('showView')('tests');
		await lab.wait('the tests',()=>lab.node('TestFails'));
		csInner('runTests')({tests:[lab.book().model.testOf(lab.node('TestFails')),lab.book().model.testOf(lab.node('TestPutGet'))]});
		await lab.wait('its result',()=>lab.stands('TestFails')==='failed');
		await lab.wait('the row',()=>lab.row('TestFails'));
		const [,debug]=lab.row('TestFails').querySelectorAll('button.cs-iconbtn');
		return {ok:!!debug&&!debug.hidden&&debug.title===lab.tr('codeStudio.debugNamed','Debug: {{name}}',{name:'TestFails'}),title:debug?.title};
	}`)
	d.step("its row starts it in the debugger", `async()=>{
		const [,debug]=lab.row('TestFails').querySelectorAll('button.cs-iconbtn');debug.click();
		await lab.wait('the program',()=>lab.program());
		await lab.wait('its end',()=>lab.program().end);
		return {ok:lab.program().label.includes('TestFails'),label:lab.program().label};
	}`)
	wantCodeStudioLaunch(t, "this test alone", fake.launched(t), map[string]any{"mode": "test", "args": []string{"-test.v", "-test.run", "^TestFails$"}})
	stops := 0
	for _, message := range fake.requests("setBreakpoints") {
		if text := string(message.Arguments); strings.Contains(text, "store_test.go") && strings.Contains(text, `"line":30`) {
			stops++
		}
	}
	if stops == 0 {
		t.Fatal("it was not to stop where the test has failed")
	}
	d.step("its result stays the one of the run, and no breakpoint was left behind", `async()=>({ok:lab.stands('TestFails')==='failed'&&!Object.values(csInner('debugStore')().files).flat().length,points:csInner('debugStore')().files})`)
	d.step("the card of a whole test file does not offer the same file once more, but another one", `async()=>{
		const before=lab.program(),row=name=>lab.tr('codeStudio.debugCardFile','Current file: {{name}}',{name});
		csInner('debugCurrentFile')();
		await lab.wait('the program',()=>lab.program()!==before&&lab.program().can.stop);
		lab.program().stop();
		await lab.wait('its end',()=>lab.program().end);
		csInner('showView')('debug');
		await lab.wait('the card',()=>lab.card().includes('store_test.go'));
		const own=lab.card();
		await lab.open('`+codeStudioDebugMain+`');
		await lab.wait('the other file',()=>lab.card().includes(row('main.go')));
		return {ok:!own.includes(row('store_test.go')),own};
	}`)
	fake.takeMisfits() // The test is another one than the recorded one, and see TestCodeStudioDebugChoiceBrowser for the folder.

	d.runs.program("cmd/crash", csProgram{Steps: []csStep{{Out: "panic: no fuel\r\n"}, {End: true, Exit: 2}}})
	d.step("a run has failed: the debugger is offered beside it", `async()=>{
		await lab.open('/workspace/orbit/cmd/crash/main.go');
		csInner('runEntry')(lab.entry('cmd/crash'));
		await lab.wait('the end of the run',()=>csInner('studioRuns')().some(run=>run.command.includes('cmd/crash')&&run.state==='exited'));
		await lab.wait('the button',()=>csRunScreen()?.screen.pane.querySelector('[data-run-action="debug"]'));
		const text=csRunScreen().screen.pane.querySelector('[data-run-action="debug"]').innerText.trim();
		return {ok:text===lab.tr('codeStudio.debugRepeat','Repeat with the debugger'),text};
	}`)
	d.step("and starts the same program", `async()=>{
		const before=lab.program();
		csRunScreen().screen.pane.querySelector('[data-run-action="debug"]').click();
		await lab.wait('the program',()=>lab.program()!==before&&lab.program());
		return {ok:lab.program().label.includes('cmd/crash'),label:lab.program().label};
	}`)
	d.arrives(t, "the launch", func() bool { return fake.launched(t)["program"] == "/workspace/orbit/cmd/crash" }, func() string { return "another program" })
	fake.takeMisfits()
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// The environment of a project came with a copy or a clone, and its Python is not there. The recording is made here, with the
// words the real adapter has for it.
func TestCodeStudioDebugBrokenPythonBrowser(t *testing.T) {
	const words = `Failed to spawn launcher: [Errno 2] No such file or directory: '/workspace/py/.venv/bin/python'`
	recording := filepath.Join(t.TempDir(), "python-broken")
	lines := []any{map[string]any{"recording": "python-broken"}}
	say := func(from string, message map[string]any) {
		lines = append(lines, map[string]any{"socket": 1, "from": from, "message": message})
	}
	lines = append(lines, map[string]any{"socket": 1, "open": map[string]any{"adapter": "python", "cwd": "/workspace/py", "session": strings.Repeat("0", 31) + "1"}})
	for _, line := range readFakeDAPLines(t, "python-steps")[:3] {
		if line.Message != nil {
			lines = append(lines, map[string]any{"socket": 1, "from": line.From, "message": line.Message})
		}
	}
	say("page", map[string]any{"seq": 2, "type": "request", "command": "launch", "arguments": map[string]any{}})
	say("adapter", map[string]any{"seq": 5, "type": "response", "request_seq": 2, "success": false, "command": "launch", "message": words})
	say("page", map[string]any{"seq": 3, "type": "request", "command": "disconnect", "arguments": map[string]any{"terminateDebuggee": true}})
	say("adapter", map[string]any{"seq": 6, "type": "response", "request_seq": 3, "success": true, "command": "disconnect"})
	lines = append(lines, map[string]any{"socket": 1, "close": map[string]any{"code": 1000, "reason": "debug session ended"}})
	var text strings.Builder
	for _, line := range lines {
		if err := json.NewEncoder(&text).Encode(line); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(recording+".jsonl", []byte(text.String()), 0o600); err != nil {
		t.Fatal(err)
	}

	d, fake := newCodeStudioDebugWith(t, map[string]string{"/workspace/py/.venv/pyvenv.cfg": "home = /usr/bin\n", "/workspace/py/requirements.txt": "httpx\n"}, filepath.ToSlash(recording), "python-steps")
	d.page.MustEval(codeStudioDebugStartLab)
	d.runs.program("venv", csProgram{Steps: []csStep{{Out: "making it\r\n"}}})
	d.step("the environment does not start: it is made anew after a click", `async()=>{
		await lab.open('/workspace/py/main.py');
		await lab.points({'/workspace/py/main.py':[19]});
		csInner('debugCurrentFile')();
		const bar=await lab.wait('the bar',lab.bar);
		return {ok:/\.venv/.test(lab.flat(bar))&&/venv --clear|-m venv/.test(lab.flat(bar))&&!csInner('activeRuns')().length,text:lab.flat(bar)};
	}`)
	d.count(t, "sockets", fake.starts(), 1)
	d.step("the click", `async()=>{lab.bar().querySelector('[data-key="install"]').click();await lab.wait('the run',()=>csInner('activeRuns')().length===1);return {ok:true};}`)
	d.runs.mu.Lock()
	d.runs.finish(d.runs.runs[len(d.runs.runs)-1], "exited", 0, "")
	d.runs.mu.Unlock()
	d.debugs(t, "then the program is debugged", "main.py:19")
	d.count(t, "sockets", fake.starts(), 2)
	d.step("and the bar is gone", `async()=>{await lab.pause(200);return {ok:!lab.bar()&&window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// The end of a Node program that nobody has caught: js-debug does not name its code, but the program has said why.
func TestCodeStudioDebugNodeCrashBrowser(t *testing.T) {
	d, _ := newCodeStudioDebug(t, "node-errors")
	d.step("it stops where nothing catches the error", `async()=>{
		await lab.open('/workspace/web/src/errors.js');
		csInner('debugCurrentFile')();
		await lab.wait('the stop',()=>csInner('debugProgram')()?.stopped?.reason==='exception'&&document.querySelector('.cs-debug-exception'));
		return {ok:csInner('currentLayout')()==='debug'};
	}`)
	d.step("after that it has crashed, and is not simply over", `async()=>{
		csInner('debugProgram')().resume();
		await lab.wait('the end',()=>!csInner('debugIsOn')());
		await lab.pause(200);
		const {end}=csInner('debugProgram')(),box=document.querySelector('.cs-debug-card'),card=box?.innerText||'';
		const lines=[...document.querySelectorAll('.cs-debug-console .cs-debug-line-text,.cs-debug-console [data-line]')].map(e=>e.textContent).join('\n')||document.querySelector('.cs-debug-console')?.innerText||'';
		const tone=box?.querySelector('.cs-debug-card-head .cs-dot').getAttribute('data-cs-tone');
		return {ok:end.kind==='exit'&&end.crashed&&end.exitCode===null&&tone==='warning'&&card.includes(lab.tr('codeStudio.debugCrashed','Crashed: {{reason}}',{reason:'SyntaxError: Unexpected token'}))
			&&csInner('currentLayout')()==='debug'&&/Error/.test(lines)&&!/Debugger attached|Waiting for the debugger/.test(lines),end,tone,card,lines:lines.slice(-600)};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// The server takes two programs of a workspace. The third one names both, and either can make room for it.
func TestCodeStudioDebugThirdProgramBrowser(t *testing.T) {
	d, fake := newCodeStudioDebug(t, "python-steps", "node-typescript", "go-steps", "go-steps")
	for _, file := range []struct{ path, at, stops string }{{"/workspace/py/main.py", "19", "main.py:19"}, {"/workspace/web/src/typed.ts", "10", "typed.ts:10"}} {
		d.step(file.stops, `async()=>{
			await lab.open('`+file.path+`');
			await lab.points({'`+file.path+`':[`+file.at+`]});
			csInner('debugCurrentFile')();
			return lab.stops('`+file.stops+`');
		}`)
	}
	before := fake.starts()
	fake.set(map[string]any{"disorder": map[string]any{"close": map[string]any{"after": 0, "code": 4429, "say": "debugger_limit"}}})
	d.step("the third one says how many are possible, and names the others", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		csInner('debugCurrentFile')();
		await lab.wait('the refusal',()=>csInner('shownDebugProgram')()?.end?.code==='debugger_limit');
		const atHand=csInner('debugProgram')();
		await lab.pause(100);
		const buttons=[...document.querySelectorAll('.cs-debug-card-actions button')],names=buttons.map(button=>button.innerText.trim());
		const rows=[...document.querySelectorAll('.cs-debug-program')].map(row=>row.innerText.replace(/\s+/g,' ').trim());
		const make=name=>lab.tr('codeStudio.debugEndAndStart','End {{name}} and start',{name});
		return {ok:atHand.state==='paused'&&names[0]===make('main.py')&&names[1]===make('typed.ts')&&names.length===3&&!buttons.some(button=>button.classList.contains('is-primary'))
			&&rows.length===3&&rows[2].endsWith(lab.tr('codeStudio.debugNeverRan','Not started')),names,rows};
	}`)
	d.count(t, "sockets of the refused start", fake.starts()-before, 1)
	d.step("the refused one stays in view while somebody works in the editor", `async()=>{
		const refused=csInner('shownDebugProgram')();
		csState().openTabs.find(tab=>tab===csInner('activeTab')()).view.focus();
		csInner('runCommand')('breakpoint-toggle');csInner('runCommand')('breakpoint-toggle');
		await lab.pause(400); // The card waits a moment until it looks again.
		const rows=[...document.querySelectorAll('.cs-debug-program.is-active')].map(row=>row.innerText.trim()),names=document.querySelectorAll('.cs-debug-card-actions button').length;
		return {ok:csInner('shownDebugProgram')()===refused&&rows.length===1&&rows[0].startsWith('main.go')&&names===3,rows,names};
	}`)
	fake.set(map[string]any{"disorder": map[string]any{}})
	d.step("one is ended, and only then the new one starts", `async()=>{
		const [python,node]=csInner('activeDebugPrograms')();
		document.querySelector('.cs-debug-card-actions button').click();
		const started=await lab.stops('store.go:44');
		const [,go]=csInner('activeDebugPrograms')();
		return {ok:started.ok&&python.end.kind==='stopped'&&node.state==='paused'&&go.label==='main.go'&&csInner('debugProgram')()===go,python:python.end,node:node.state,go:go?.label};
	}`)
	d.count(t, "sockets of both starts", fake.starts()-before, 2)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}
