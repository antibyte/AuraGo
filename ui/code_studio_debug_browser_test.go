package ui

import (
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The debugger in the studio in a real browser, against the recordings of the real adapters: whom a key belongs to before,
// while and after something is debugged, and what is asked before a debugged program ends. What the client does with each
// message: dap-*.test.cjs and debug-*.test.cjs.

const (
	codeStudioDebugWorkspace = "testdata/code-studio-debug/workspace"
	codeStudioDebugStore     = "/workspace/orbit/internal/store/store.go"
	codeStudioDebugMain      = "/workspace/orbit/cmd/orbit/main.go"
)

const codeStudioDebugLab = `()=>{
	window.debugKeys=[];
	addEventListener('keydown',event=>setTimeout(()=>debugKeys.push(event.key+(event.defaultPrevented?' taken':' free')),0),true);
	Object.assign(lab,{
		tr:(...words)=>csInner('tr')(...words),
		open:async path=>{await csInner('openFile')(path,true);await lab.wait('the file',()=>csState().openTabs.some(tab=>tab.path===path&&tab.view));csInner('focusEditor')();},
		points:files=>csInner('changeDebugStore')(store=>({...store,files:Object.fromEntries(Object.entries(files).map(([path,lines])=>[path,lines.map(line=>({id:path+':'+line,line,text:'',enabled:true,condition:'',hits:'',log:''}))]))})),
		program:()=>csInner('debugProgram')(),
		at:()=>{const program=lab.program();return program?.stopped?.frame&&!program.stepping?csInner('debugPlace')(program.stopped.frame):'';},
		stops:async place=>{await lab.wait('a stop at '+place+', it is '+lab.at()+' '+lab.program()?.state,()=>lab.at()===place);return {ok:true};},
		item:()=>document.querySelector('.cs-status-debug')?.innerText.trim()||'',
		bug:()=>csDeck().querySelector('.cs-run-debug'),
		question:()=>document.querySelector('.cs-modal')?.innerText.replace(/\s*\n+\s*/g,' | ').trim()||'',
		answer:which=>document.querySelector('.cs-modal '+which).click(),
		stay:()=>[...document.querySelectorAll('.cs-modal button')].find(b=>!b.matches('.is-danger,.is-primary')&&b.innerText.trim()).click(),
		reload:()=>{const event=new Event('beforeunload',{cancelable:true});dispatchEvent(event);return event.defaultPrevented;}
	});
	return true;
}`

// newCodeStudioDebug opens the studio on the workspace of the recordings, with a bridge that plays those that are named, one
// for each start.
func newCodeStudioDebug(t *testing.T, recording ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	return newCodeStudioDebugWith(t, nil, recording...)
}

// newCodeStudioDebugWith does it with more files in the workspace.
func newCodeStudioDebugWith(t *testing.T, more map[string]string, recording ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	fake := newFakeCodeStudioDAP(t, map[string]any{"recording": recording, "anyBreakpoints": true, "loose": []string{"launch"}})
	d := newCodeStudioDockOver(t, fake.over)
	files := map[string]string{}
	err := filepath.WalkDir(codeStudioDebugWorkspace, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		text, err := os.ReadFile(path)
		files["/workspace"+strings.TrimPrefix(filepath.ToSlash(path), codeStudioDebugWorkspace)] = strings.ReplaceAll(string(text), "\r\n", "\n")
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	files["/workspace/py/pyproject.toml"] = "[project]\nname = \"orbit\"\n"
	maps.Copy(files, more)
	d.has(files)
	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.page.MustEval(codeStudioDebugLab)
	d.step("the studio is ready", `async()=>{
		await csWait(()=>csState()?.booted&&csState().terminalSessions[0]?.ready&&csInner('projectsAreRead')()&&!csInner('projectBook')().loading,20000);
		return {ok:true};
	}`)
	return d, fake
}

func (d codeStudioDockTest) debugs(t *testing.T, name, place string) {
	t.Helper()
	d.step(name, `()=>lab.stops('`+place+`')`)
}

// held sends what a keyboard sends of a key that is down, from one time to another: 0 is the press, the rest repeats it.
func (d codeStudioDockTest) held(t *testing.T, key input.Key, from, to int) {
	t.Helper()
	press := key.Encode(proto.InputDispatchKeyEventTypeKeyDown, 0)
	for i := from; i <= to; i++ {
		press.AutoRepeat = i > 0
		if err := press.Call(d.page); err != nil {
			t.Fatal(err)
		}
	}
}

func (d codeStudioDockTest) letGo(t *testing.T, key input.Key) {
	t.Helper()
	if err := key.Encode(proto.InputDispatchKeyEventTypeKeyUp, 0).Call(d.page); err != nil {
		t.Fatal(err)
	}
}

func TestCodeStudioDebugKeysBrowser(t *testing.T) {
	d, fake := newCodeStudioDebug(t, "go-steps")
	d.step("a program with a breakpoint in another file", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		return {ok:!lab.bug().disabled&&!lab.item()&&!lab.reload(),bug:lab.bug().title};
	}`)
	d.key(input.F11)
	d.key(input.F10)
	d.key(input.ShiftLeft, input.F11)
	d.step("while nothing is debugged, the keys of the steps belong to the desktop", `async()=>{
		await lab.pause(100);
		const keys=debugKeys.splice(0).filter(key=>!key.startsWith('Shift'));
		return {ok:keys.length===3&&keys.every(key=>key.endsWith(' free')),keys};
	}`)
	d.count(t, "sockets before anything is debugged", fake.starts(), 0)

	hold := `()=>{const book=csInner('projectBook')();book.loading=new Promise(done=>{lab.projectsKnown=()=>{book.loading=null;done();};});return {ok:true};}`
	d.step("the projects are being read", hold)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.key(input.F5)
	d.step("the start waits for them, which is seen", `async()=>{await lab.wait('the button',()=>lab.bug().classList.contains('is-active'));const text=lab.tr('codeStudio.debugProjectsRead','Looking for the project of the file first …');await lab.wait('the reason',()=>csState().statusMessage===text);return {ok:!lab.program()};}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("Shift+F5 calls it off", `async()=>{lab.projectsKnown();await lab.wait('the button',()=>!lab.bug().classList.contains('is-active'));await lab.pause(300);return {ok:!lab.program()&&!csState().statusMessage,said:csState().statusMessage};}`)
	d.count(t, "sockets after a start that was called off", fake.starts(), 0)
	d.started(t, "by F5 while it was prepared")

	d.step("they are read once more", hold)
	d.key(input.ControlLeft, input.ShiftLeft, input.F5)
	d.key(input.F5)
	d.step("now they are known", `()=>{lab.projectsKnown();return {ok:true};}`)
	d.debugs(t, "F5 behind the start starts nothing else, and it stops at the breakpoint", "store.go:44")
	d.count(t, "sockets", fake.starts(), 1)
	d.started(t, "beside the debugger")
	d.step("the status bar says where it stands, the button that it is on", `async()=>{
		const place=lab.tr('codeStudio.debugPausedAt','Paused in {{place}}',{place:'store.go:44'});
		await lab.wait('the place in the status bar',()=>lab.item()===place);
		return {ok:lab.bug().classList.contains('is-active')&&!!lab.reload(),item:lab.item(),active:lab.bug().className};
	}`)
	d.key(input.F10)
	d.debugs(t, "F10 goes over the line", "store.go:45")
	d.key(input.ShiftLeft, input.F11)
	d.debugs(t, "Shift+F11 goes out of the function", "main.go:18")
	d.step("every key was taken", `()=>{const keys=debugKeys.splice(0).filter(key=>/^F/.test(key));return {ok:keys.length>=3&&keys.every(key=>key.endsWith(' taken')),keys};}`)

	d.step("a breakpoint that is set while it stands still", `async()=>{
		await lab.points({'`+codeStudioDebugStore+`':[44],'`+codeStudioDebugMain+`':[18]});
		await lab.wait('the answer',()=>lab.program().breakpoint('`+codeStudioDebugMain+`:18')?.state==='active');
		return {ok:true};
	}`)
	d.key(input.F5)
	d.step("F5 goes on, to the next stop", `async()=>{await lab.wait('it',()=>lab.program().stops===4&&lab.at()==='main.go:18');return {ok:lab.program().stopped.reason==='breakpoint'};}`)
	d.key(input.F11)
	d.debugs(t, "F11 goes into a function, also of a library", "strings.go:668")
	d.key(input.ShiftLeft, input.F11)
	d.debugs(t, "and Shift+F11 out of it", "main.go:18")
	d.held(t, input.F5, 0, 1)
	d.step("the program ends while the key is still down", `async()=>{await lab.wait('the end',()=>lab.program()?.end);return {ok:lab.program().end.kind==='exit'&&!lab.item()&&!lab.reload(),end:lab.program().end,item:lab.item()};}`)
	d.held(t, input.F5, 1, 3)
	d.letGo(t, input.F5)
	d.step("and what it still sends belongs to nobody", `async()=>{await lab.pause(300);const keys=debugKeys.splice(0).filter(key=>/^F/.test(key));return {ok:keys.length>=5&&keys.every(key=>key.endsWith(' taken')),keys};}`)
	d.started(t, "a run by the rest of the key")
	d.step("no browser errors", `async()=>{await lab.pause(300);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
	d.count(t, "sockets at the end", fake.starts(), 1)
}

func TestCodeStudioDebugEndsBrowser(t *testing.T) {
	d, fake := newCodeStudioDebug(t, "python-steps")
	d.step("a debugged program", `async()=>{
		await lab.open('/workspace/py/main.py');
		await lab.points({'/workspace/py/main.py':[19]});
		lab.bug().click();
		return lab.stops('main.py:19');
	}`)
	d.step("a program in a shell and text that is not saved", `async()=>{
		lab.say('serve');
		await lab.wait('the program',()=>dockShells[dockShells.length-1].program);
		const {view}=csState().openTabs.find(tab=>tab.path.endsWith('main.py'));
		view.dispatch({changes:{from:view.state.doc.length,insert:'# mine\n'}});
		return {ok:lab.reload()};
	}`)
	d.step("another workspace asks one question about all three", `async()=>{
		const left=CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		await lab.wait('the question',lab.question);
		const text=lab.question();
		lab.stay();
		const went=await left;
		await lab.pause(200);
		return {ok:/main\.py/.test(text)&&/serve/.test(text)&&text.includes(lab.tr('codeStudio.endsDebugged','Debugged program: {{name}}',{name:'main.py'}))&&went===false&&!lab.question()&&lab.at()==='main.py:19',text,went,after:lab.question()};
	}`)
	d.step("closing the window asks once as well, and to stay changes nothing", `async()=>{
		codeStudioTest.closeWindow(csState().windowId);
		await lab.wait('the question',lab.question);
		const text=lab.question();
		lab.stay();
		await lab.pause(200);
		return {ok:text.includes(lab.tr('codeStudio.endsDebugged','Debugged program: {{name}}',{name:'main.py'}))&&!lab.question()&&CodeStudioApp.instances.size===1&&lab.at()==='main.py:19',text,after:lab.question()};
	}`)
	d.count(t, "disconnects so far", len(fake.requests("disconnect")), 0)
	d.step("whoever says so ends it", `async()=>{
		codeStudioTest.closeWindow(csState().windowId);
		await lab.wait('the question',lab.question);
		lab.answer('.is-danger');
		await lab.wait('the end of the window',()=>!CodeStudioApp.instances.size);
		return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};
	}`)
	d.arrives(t, "the end of the program", func() bool {
		fake.mu.Lock()
		defer fake.mu.Unlock()
		for _, socket := range fake.sockets {
			if !socket.closed {
				return false
			}
		}
		return true
	}, func() string { return "a socket is still open" })
	d.count(t, "sockets", fake.starts(), 1)
}
