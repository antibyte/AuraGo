package ui

import (
	"net/http"
	"strings"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The bottom dock of Code Studio in a real browser: terminals, problems and output.

// codeStudioDockShell answers behind the terminal socket like a shell with a screen, so that a test can end it with any
// code. The clipboard is a plain variable: the one of the computer belongs to whoever runs the tests.
const codeStudioDockShell = `
window.dockShells=[];window.dockKind='shell';window.dockClip={text:'untouched',writes:0};
Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
	writeText:async text=>{dockClip.text=text;dockClip.writes++;},readText:async()=>dockClip.text}});
(()=>{
	const Real=window.WebSocket,E=String.fromCharCode(27);
	const enc=text=>new TextEncoder().encode(text).buffer;
	window.WebSocket=function(url,protocols){
		if(!String(url).includes('/api/code-studio/terminal'))return protocols===undefined?new Real(url):new Real(url,protocols);
		const socket={url:String(url),readyState:0,sent:[],texts:[],line:'',program:'',
			prompt(){socket.program='';socket.out(E+'[?2004h'+'dev@box:/workspace$ ');},
			out(text){if(socket.readyState===1&&socket.onmessage)socket.onmessage({data:enc(text)});},
			end(code,reason){if(socket.readyState===3)return;socket.readyState=3;if(socket.onclose)socket.onclose({code,reason:reason||''});},
			close(){if(socket.readyState<2){socket.readyState=2;setTimeout(()=>socket.end(1000),0);}},
			send(data){
				if(typeof data==='string'){socket.texts.push(data);return;}
				const text=new TextDecoder().decode(data);socket.sent.push(text);
				if(text.startsWith(E+'[200~')){socket.line+=text.slice(6,-6);socket.out(text.slice(6,-6).replace(/\r/g,'\r\n'));return;}
				for(const key of text){
					if(key==='\x03'){socket.line='';socket.out('^C\r\n');socket.prompt();}
					else if(key==='\r'||key==='\n'){
						const line=socket.line;socket.line='';socket.out('\r\n'+E+'[?2004l');
						if(line==='exit')socket.end(1006);
						else if(line.startsWith('echo ')){socket.out(line.slice(5).replace(/\\n/g,'\r\n').replace(/\\e/g,E).replace(/\\a/g,String.fromCharCode(7))+'\r\n');socket.prompt();}
						else if(line)socket.program=line;
						else socket.prompt();
					}else if(key==='\x7f'){socket.line=socket.line.slice(0,-1);socket.out('\b \b');}
					else if(key>=' '){socket.line+=key;socket.out(key);}
				}
			}};
		dockShells.push(socket);
		setTimeout(()=>{
			if(dockKind==='refuse'){socket.end(1006);return;}
			socket.readyState=1;if(socket.onopen)socket.onopen({});
			if(dockKind==='line'){if(socket.onmessage)socket.onmessage({data:'{"type":"line"}'});return;}
			socket.prompt();
		},15);
		return socket;
	};
	Object.assign(window.WebSocket,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});
})();`

const codeStudioDockLab = `()=>{
	const get=s=>csRoot().querySelector(s);
	window.lab={
		get,all:s=>[...csRoot().querySelectorAll(s)],
		wait:(label,fn)=>csWait(fn,8000).catch(()=>{throw Error('waited in vain for '+label);}),
		pause:ms=>new Promise(r=>setTimeout(r,ms)),
		shell:()=>dockShells[dockShells.length-1],
		session:()=>csState().terminalSessions[csState().activeTerminalSession],
		names:()=>[...csRoot().querySelectorAll('.cs-terminal-row')].map(r=>r.querySelector('.cs-row-label').textContent),
		note:()=>{const n=lab.session().pane.querySelector('.cs-terminal-note');return n.hidden?'':n.innerText.replace(/\s*\n+\s*/g,' | ');},
		stop:()=>csShown(get('[data-view-action="stop"]')),
		screen:()=>{const b=lab.session().term.buffer.active,out=[];for(let y=0;y<b.length;y++){const t=b.getLine(y).translateToString(true);if(t)out.push(t);}return out;},
		say(text){const t=lab.session().term;t.input(text);t.input('\r');},
		// Where a text stands on the screen, the answer and not the typed line above it.
		spot(text){const t=lab.session().term,b=t.buffer.active,box=t.element.querySelector('.xterm-screen').getBoundingClientRect();
			for(let y=t.rows-1;y>=0;y--){const at=b.getLine(b.viewportY+y).translateToString(true).indexOf(text);if(at>=0)return [box.left+(at+text.length/2)*box.width/t.cols,box.top+(y+.5)*box.height/t.rows];}
			throw Error(text+' is not on the screen');},
		paste(text){const data=new DataTransfer();data.setData('text/plain',text);lab.session().term.textarea.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));},
		type(element,value){element.focus();element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));},
		command:(id,...args)=>CodeStudioApp.command(id,args),
		dialog:()=>document.querySelector('.cs-modal')
	};
	return true;
}`

type codeStudioDockTest struct {
	page    *rod.Page
	backend *codeStudioFixtureBackend
	runs    *csRunsFixture
	dirs    func(paths ...string) // folders the workspace has as well
	step    func(name, js string)
	key     func(keys ...input.Key)
}

// newCodeStudioDock opens the studio with the shell above.
func newCodeStudioDock(t *testing.T) codeStudioDockTest {
	t.Helper()
	return newCodeStudioDockOver(t, func(next http.Handler) http.Handler { return next })
}

func newCodeStudioDockOver(t *testing.T, over func(http.Handler) http.Handler) codeStudioDockTest {
	t.Helper()
	page, backend := newCodeStudioBrowserOver(t, over)
	backend.mu.Lock()
	backend.files["/workspace/src/util/long.py"] = strings.Repeat("print('line')\n", 60)
	backend.mu.Unlock()
	page.MustEvalOnNewDocument(codeStudioDockShell)
	page.MustReload().MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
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
	// All but the last key are held.
	key := func(keys ...input.Key) {
		t.Helper()
		actions := page.KeyActions()
		if held := keys[:len(keys)-1]; len(held) > 0 {
			actions = actions.Press(held...)
		}
		actions.Type(keys[len(keys)-1]).MustDo()
	}
	page.MustEval(codeStudioDockLab)
	step("the first shell starts", `async()=>{
		await csWait(()=>csState()?.booted&&csState().terminalSessions[0]?.ready,20000);
		return {ok:dockShells.length===1};
	}`)
	dirs := func(paths ...string) {
		backend.mu.Lock()
		defer backend.mu.Unlock()
		for _, path := range paths {
			backend.dirs[path] = true
		}
	}
	return codeStudioDockTest{page: page, backend: backend, runs: backend.runs, dirs: dirs, step: step, key: key}
}

func (d codeStudioDockTest) pointAt(text string) {
	at := d.page.MustEval(`text=>lab.spot(text)`, text).Arr()
	d.page.Mouse.MustMoveTo(at[0].Num()-3, at[1].Num())
	d.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
}

// hold keeps Ctrl down while the mouse works.
func (d codeStudioDockTest) hold(down bool) {
	change := d.page.Keyboard.Release
	if down {
		change = d.page.Keyboard.Press
	}
	if err := change(input.ControlLeft); err != nil {
		panic(err)
	}
}

func TestCodeStudioTerminalSessionsBrowser(t *testing.T) {
	d := newCodeStudioDock(t)

	d.step("one shell, in a size that fits, needs no list", `()=>{
		const {term,pane}=lab.session(),q=new URL(dockShells[0].url,location.href).searchParams,box=pane.querySelector('.cs-terminal-host').getBoundingClientRect(),letters=pane.querySelector('.xterm-screen').getBoundingClientRect();
		const got={cols:term.cols,rows:term.rows,list:lab.get('[data-terminal-list]').hidden,asked:[q.get('cols'),q.get('rows')],fits:letters.right<=box.right+1&&letters.bottom<=box.bottom+1};
		return {ok:got.list&&got.fits&&term.cols>=20&&term.rows>=5&&got.asked.join()===[term.cols,term.rows].join(),...got};
	}`)
	d.step("the shortcut comes from the registered command", `()=>{
		const table=csInner('() => commandTable')(),show=csInner('shortcutText');
		const seen=[['terminal','panel-terminal'],['problems','panel-problems'],['output','panel-output']].map(([view,command])=>[csTab(view).title,table.get(command).shortcut?show(table.get(command).shortcut):'']);
		return {ok:seen.every(([title,keys])=>title.includes(keys))&&seen[0][1]!==''&&seen[1][1]!=='',seen};
	}`)
	d.step("the list comes with the second shell, and a split shares the width", `async()=>{
		lab.command('new-terminal');
		await lab.wait('the second',()=>dockShells.length===2&&lab.session().ready);
		const listed=!lab.get('[data-terminal-list]').hidden,names=lab.names().length;
		lab.command('terminal-split');
		await lab.wait('the third',()=>dockShells.length===3&&lab.session().ready);
		await lab.pause(150);
		const shown=lab.all('.cs-terminal-pane').filter(csShown),widths=shown.map(p=>p.offsetWidth),marks=lab.all('.cs-terminal-row').map(r=>r.dataset.split||'');
		return {ok:listed&&names===2&&shown.length===2&&Math.abs(widths[0]-widths[1])<=2&&marks.join()===',first,last'&&csState().terminalSessions.every(s=>s.term.cols>=20),listed,names,widths,marks};
	}`)
	d.step("the line between them listens to the keyboard", `()=>{const sash=lab.all('.cs-terminal-sash').find(csShown);sash.focus();return {ok:document.activeElement===sash};}`)
	d.key(input.ShiftLeft, input.ArrowLeft)
	d.step("one side is wider then", `async()=>{
		await lab.pause(200);
		const [a,b]=lab.all('.cs-terminal-pane').filter(csShown).map(p=>p.offsetWidth),told=lab.shell().texts.filter(t=>t.includes('resize')).map(t=>JSON.parse(t).cols);
		return {ok:Math.abs(b-a-128)<=4&&told.at(-1)===lab.session().term.cols,a,b,told};
	}`)

	d.step("into the list", `()=>{const row=lab.get('[data-terminal-tab="2"]');row.focus();return {ok:document.activeElement===row&&row.tabIndex===0&&lab.get('[data-terminal-tab="0"]').tabIndex===-1};}`)
	d.key(input.ArrowUp)
	d.step("the arrow shows the next one and stays in the list", `()=>({ok:csState().activeTerminalSession===1&&document.activeElement===lab.get('[data-terminal-tab="1"]')})`)
	d.key(input.F2)
	d.page.MustInsertText("Server")
	d.key(input.Enter)
	d.step("renamed", `()=>({ok:lab.names()[1]==='Server'&&document.activeElement===lab.get('[data-terminal-tab="1"]'),names:lab.names()})`)
	d.key(input.F2)
	d.page.MustInsertText("Other")
	d.key(input.Escape)
	d.step("Escape keeps the name", `()=>({ok:lab.names()[1]==='Server',names:lab.names()})`)
	d.key(input.Delete)
	d.step("Delete closes it and tells the server", `async()=>{
		await lab.wait('the end',()=>dockShells[1].readyState===3);
		return {ok:lab.names().length===2&&!lab.names().includes('Server')&&dockShells[1].texts.some(t=>t.includes('"end"')),names:lab.names(),texts:dockShells[1].texts};
	}`)

	d.step("closing the dock ends nothing and changes no size", `async()=>{
		lab.command('panel-terminal');
		if(!csShown(lab.session().pane)){lab.command('panel-terminal');await csFrame();}
		lab.say('echo still here');
		await lab.wait('the answer',()=>lab.screen().includes('still here'));
		await lab.pause(200); // The size after closing the shell beside it goes out with a delay.
		const element=lab.session().term.element,size=[lab.session().term.cols,lab.session().term.rows].join(),told=lab.shell().texts.length,shells=dockShells.length;
		csInner('hideDock')('bottom');
		await lab.pause(250);
		const hidden=!csShown(lab.session().pane);
		csInner('showView')('terminal');
		await lab.pause(250);
		const seen={hidden,shown:csShown(element),same:lab.session().term.element===element,text:lab.screen().includes('still here'),size:[size,[lab.session().term.cols,lab.session().term.rows].join()],told:lab.shell().texts.slice(told),shells:dockShells.length-shells};
		return {ok:seen.hidden&&seen.shown&&seen.same&&seen.text&&seen.size[0]===seen.size[1]&&!seen.told.length&&!seen.shells,...seen};
	}`)
	d.step("the command that toggles it leads back to the editor", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await lab.wait('the editor',()=>lab.get('.cm-content'));
		lab.session().term.focus();
		lab.command('panel-terminal');
		await csFrame();
		const focus=document.activeElement;
		csInner('showView')('terminal');
		return {ok:!!focus.closest('.cm-editor'),focus:focus.className};
	}`)

	d.step("a new theme changes the colours at once", `async()=>{
		const before=lab.session().term.options.theme.background,settings=codeStudioTest.state.bootstrap.settings;
		settings['appearance.theme']='windows_xp';codeStudioTest.applyDesktopSettings();
		await lab.wait('new colours',()=>lab.session().term.options.theme.background!==before);
		const all=csState().terminalSessions.map(s=>s.term.options.theme.background+s.term.options.theme.foreground);
		settings['appearance.theme']='standard';codeStudioTest.applyDesktopSettings();
		await lab.wait('the old colours',()=>lab.session().term.options.theme.background===before);
		return {ok:new Set(all).size===1,all,before};
	}`)
	d.step("a narrow window shows one screen, and never one without columns", `async()=>{
		lab.command('terminal-split');
		await lab.wait('its shell',()=>lab.session().ready);
		const win=csRoot().closest('.vd-window'),was=win.style.width;
		Object.assign(win.style,{minWidth:'0',width:'380px'});
		await lab.pause(400);
		const shown=lab.all('.cs-terminal-pane').filter(csShown).length,cols=csState().terminalSessions.map(s=>s.term.cols),told=dockShells.flatMap(s=>s.texts).filter(t=>t.includes('resize')).map(t=>JSON.parse(t).cols);
		win.style.width=was;
		await lab.pause(300);
		return {ok:shown===1&&cols.every(c=>c>=10)&&told.every(c=>c>=10)&&lab.all('.cs-terminal-pane').filter(csShown).length===2,shown,cols,told};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioTerminalInputBrowser(t *testing.T) {
	d := newCodeStudioDock(t)

	d.step("a selection", `async()=>{
		lab.say('echo copy me');
		await lab.wait('the answer',()=>lab.screen().includes('copy me'));
		lab.session().term.focus();lab.session().term.selectLines(1,1);lab.shell().sent.length=0;
		return {ok:lab.session().term.hasSelection()};
	}`)
	d.key(input.ControlLeft, input.KeyC)
	d.step("Ctrl+C copies it and interrupts nothing", `async()=>{
		await lab.wait('the clipboard',()=>dockClip.text==='copy me');
		return {ok:!lab.shell().sent.length&&!lab.session().term.hasSelection(),sent:lab.shell().sent};
	}`)
	d.step("Stop waits for something to stop", `async()=>{
		// The end of a command shows when the screen has been still for a moment.
		await lab.wait('the end of the echo',()=>!csInner('commandAvailable')('stop-run'));
		const before=lab.stop(),command=csInner('commandAvailable')('stop-run');
		lab.say('serve');
		await lab.wait('Stop',lab.stop);
		lab.session().term.focus();lab.shell().sent.length=0;
		return {ok:!before&&!command,before,command};
	}`)
	d.key(input.ControlLeft, input.KeyC)
	d.step("without a selection Ctrl+C interrupts, and Stop goes", `async()=>{
		await lab.wait('no Stop',()=>!lab.stop());
		return {ok:lab.shell().sent.join()==='\x03'&&dockClip.writes===1,sent:lab.shell().sent,writes:dockClip.writes};
	}`)
	d.step("the button does the same", `async()=>{
		lab.say('serve');
		await lab.wait('Stop',lab.stop);
		lab.shell().sent.length=0;
		lab.get('[data-view-action="stop"]').click();
		await lab.wait('no Stop',()=>!lab.stop());
		return {ok:lab.shell().sent.join()==='\x03'};
	}`)

	d.step("several lines wait in a shell that knows pasted text", `async()=>{
		lab.shell().sent.length=0;
		lab.paste('echo one\r\necho two\n');
		await lab.pause(100);
		const sent=lab.shell().sent.slice(),asked=!!lab.dialog();
		lab.shell().line='';lab.say('');
		return {ok:!asked&&sent.length===1&&sent[0]==='\x1b[200~echo one\recho two\x1b[201~',sent:sent.map(s=>JSON.stringify(s)),asked};
	}`)
	d.step("elsewhere they are shown first, and nothing is sent without a yes", `async()=>{
		lab.say('cat');
		await lab.wait('the program',()=>!lab.session().term.modes.bracketedPasteMode);
		lab.shell().sent.length=0;
		lab.paste('one\ntwo');
		const box=await lab.wait('the question',lab.dialog),text=box.innerText,before=lab.shell().sent.length;
		[...box.querySelectorAll('button')].find(b=>b.innerText.trim()===csInner('tr')('desktop.cancel','Cancel')).click();
		await lab.wait('its end',()=>!lab.dialog());
		await lab.pause(50);
		const refused=lab.shell().sent.length;
		lab.paste('one\ntwo');
		(await lab.wait('the question',lab.dialog)).querySelector('.is-primary').click();
		await lab.wait('the text',()=>lab.shell().sent.length);
		return {ok:!before&&!refused&&text.includes('one')&&text.includes('two')&&lab.shell().sent.join('')==='one\rtwo',text,refused,sent:lab.shell().sent};
	}`)
	d.step("control characters are taken out of pasted text", `async()=>{
		lab.shell().sent.length=0;
		lab.paste('a\x1b[201~\x03b');
		await lab.pause(80);
		const sent=lab.shell().sent.join('');
		lab.session().term.input('\x03');
		return {ok:sent==='a[201~b',sent:JSON.stringify(sent)};
	}`)
	d.step("no program writes into the clipboard", `async()=>{
		await lab.wait('the prompt',()=>!lab.stop());
		dockClip.text='mine';const writes=dockClip.writes;
		lab.say('echo \\e]52;c;aGFja2Vk\\adone');
		await lab.wait('the answer',()=>lab.screen().includes('done'));
		return {ok:dockClip.text==='mine'&&dockClip.writes===writes,clip:dockClip};
	}`)

	d.step("lines with places", `async()=>{
		window.opened=[];window.open=(...args)=>{opened.push(args);return null;};
		lab.say('echo src/util/long.py:42:3: wrong\\nat (/workspace/main.go:2)\\nopen http://localhost:8080/api. now\\nno/such/thing.xyz\\n\\e]8;;https://example.com/other\\e\\words\\e]8;;\\e\\');
		await lab.wait('the lines',()=>lab.screen().some(l=>l.startsWith('no/such')));
		return {ok:true};
	}`)
	d.pointAt("long.py:42")
	d.step("a link says what it opens and how", `async()=>{
		await lab.wait('the tooltip',()=>lab.session().pane.title.includes('src/util/long.py:42:3'));
		return {ok:/\n.+/.test(lab.session().pane.title),title:lab.session().pane.title};
	}`)
	d.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	d.step("a plain click only selects", `async()=>{await lab.pause(150);return {ok:!csState().openTabs.length};}`)
	d.hold(true)
	d.pointAt("long.py:42")
	d.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	d.hold(false)
	d.step("with Ctrl it opens the file at the place", `async()=>{
		await lab.wait('the file',()=>csState().openTabs[0]?.path==='/workspace/src/util/long.py'&&csState().openTabs[0].view);
		await lab.wait('the line',()=>{const {state}=csState().openTabs[0].view,head=state.selection.main.head,line=state.doc.lineAt(head);return line.number===42&&head-line.from===2;});
		return {ok:true};
	}`)
	for _, link := range []struct{ text, url string }{{"localhost:8080", "http://localhost:8080/api"}, {"words", "https://example.com/other"}} {
		d.hold(true)
		d.pointAt(link.text)
		d.page.MustEval(`async url=>{await lab.wait('the tooltip of '+url,()=>lab.session().pane.title.startsWith(url+'\n'));}`, link.url)
		d.page.Mouse.MustClick(proto.InputMouseButtonLeft)
		d.hold(false)
	}
	// localhost is the workspace, where a tab of the browser leads nowhere.
	d.step("addresses open outside, without the full stop behind them, but not those of the workspace", `async()=>{
		await lab.wait('the page',()=>opened.length);
		return {ok:opened.length===1&&opened[0].join()==='https://example.com/other,_blank,noopener,noreferrer',opened};
	}`)
	d.step("other addresses do nothing", `()=>{csInner('openWebAddress')('javascript:alert(1)');csInner('openWebAddress')('file:///etc/passwd');return {ok:opened.length===1};}`)

	d.step("into the terminal", `()=>{lab.say('echo ab1\\nab2\\nab3');lab.session().term.focus();return {ok:true};}`)
	d.key(input.ControlLeft, input.KeyF)
	d.page.MustInsertText("ab")
	d.step("the search begins at the end", `async()=>{
		await lab.wait('the count',()=>/^6\D+6$/.test(lab.get('.cs-terminal-find .cs-find-count').textContent));
		window.row=lab.session().term.getSelectionPosition().start.y;
		return {ok:document.activeElement===lab.get('.cs-terminal-find input')};
	}`)
	d.key(input.Enter)
	d.step("Enter goes up", `async()=>{
		await lab.wait('the one above',()=>/^5\D+6$/.test(lab.get('.cs-terminal-find .cs-find-count').textContent));
		return {ok:lab.session().term.getSelectionPosition().start.y<row};
	}`)
	d.key(input.Escape)
	d.step("Escape goes back", `()=>({ok:!lab.get('.cs-terminal-find')&&document.activeElement===lab.session().term.textarea})`)
	d.step("clear leaves the prompt", `async()=>{
		lab.command('terminal-clear');
		await lab.pause(60);
		return {ok:lab.screen().length===1&&lab.screen()[0].startsWith('dev@box'),screen:lab.screen()};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioTerminalEndsBrowser(t *testing.T) {
	d := newCodeStudioDock(t)

	d.step("signed out: says so, offers the way in, never comes back by itself", `async()=>{
		lab.say('serve');
		await lab.wait('Stop',lab.stop);
		lab.shell().end(4401,'login ended');
		await lab.wait('the note',lab.note);
		const seen={note:lab.note(),actions:lab.all('[data-terminal-action]').map(b=>b.dataset.terminalAction),stop:lab.stop(),command:csInner('commandAvailable')('stop-run')};
		await lab.pause(1500);
		return {ok:/abgemeldet|signed out/i.test(seen.note)&&seen.actions.join()==='sign-in,connect'&&!seen.stop&&!seen.command&&dockShells.length===1&&lab.screen().some(l=>l.endsWith('serve')),...seen,shells:dockShells.length};
	}`)
	d.step("a new shell goes on below the old text", `async()=>{
		lab.get('[data-terminal-action="connect"]').click();
		await lab.wait('the shell',()=>dockShells.length===2&&lab.session().ready);
		const screen=lab.screen();
		return {ok:!lab.note()&&screen.length===3&&screen[0].endsWith('serve')&&screen[2].startsWith('dev@box'),screen};
	}`)
	d.step("a setting forbids it: the reason, and no new try", `async()=>{
		lab.shell().end(4403,'the desktop is read-only');
		await lab.wait('the note',lab.note);
		const note=lab.note();
		await lab.pause(1500);
		return {ok:/schreibgesch|read-only/i.test(note)&&dockShells.length===2,note};
	}`)
	d.step("changed settings: it returns once", `async()=>{
		lab.get('[data-terminal-action="connect"]').click();
		await lab.wait('the shell',()=>dockShells.length===3&&lab.session().ready);
		lab.shell().end(1012,'settings changed');
		await lab.wait('the return',()=>dockShells.length===4&&lab.session().ready);
		lab.shell().end(1012,'settings changed');
		await lab.wait('the note',lab.note);
		await lab.pause(1500);
		return {ok:dockShells.length===4&&!!lab.get('[data-terminal-action="connect"]'),note:lab.note(),shells:dockShells.length};
	}`)
	d.step("the keyboard can connect as well", `()=>{lab.session().term.focus();return {ok:true};}`)
	d.key(input.Enter)
	d.step("a broken connection and an ended shell are two things", `async()=>{
		await lab.wait('the shell',()=>dockShells.length===5&&lab.session().ready);
		lab.shell().end(1006);
		await lab.wait('the note',lab.note);
		const lost=lab.note();
		lab.get('[data-terminal-action="connect"]').click();
		await lab.wait('the shell',()=>dockShells.length===6&&lab.session().ready);
		lab.say('exit');
		await lab.wait('the note',lab.note);
		return {ok:lost!==lab.note()&&!lab.stop(),lost,left:lab.note()};
	}`)
	d.step("a server that refuses", `async()=>{
		dockKind='refuse';
		lab.get('[data-terminal-action="connect"]').click();
		await lab.wait('the note',()=>dockShells.length===7&&lab.get('[data-terminal-action="connect"]'));
		return {ok:!!lab.note(),note:lab.note()};
	}`)
	d.step("a shell without a screen can stop nothing and says what is different", `async()=>{
		dockKind='line';
		lab.get('[data-terminal-action="connect"]').click();
		await lab.wait('the note',()=>lab.session().lineMode&&lab.note());
		lab.say('make');
		await lab.pause(400);
		return {ok:!lab.stop()&&!lab.get('[data-terminal-action]'),note:lab.note()};
	}`)

	// The seams for what other parts run.
	d.step("a prepared command waits for the user", `async()=>{
		dockKind='shell';
		lab.command('new-terminal');
		await lab.wait('the shell',()=>lab.session().ready);
		const prepare=csInner('prepareInTerminal'),first=lab.shell();
		first.sent.length=0;
		const said=[await prepare('go install example.com/x@latest'),await prepare('one\ntwo'),await prepare('x\x1b[A')],sent=first.sent.join('');
		const focus=document.activeElement===lab.session().term.textarea;
		// The shell without a screen has nothing half typed yet; after that both have, and the third needs a new one.
		const line=dockShells.at(-2);line.sent.length=0;
		await prepare('second');
		await lab.wait('the free shell',()=>line.sent.join('')==='second');
		await prepare('third');
		await lab.wait('a new shell',()=>lab.shell()!==first&&lab.shell().sent.join('')==='third');
		return {ok:said.join()==='true,false,false'&&sent==='go install example.com/x@latest'&&focus&&first.sent.join('')===sent&&line.sent.join('')==='second',said,sent,focus,line:line.sent};
	}`)
	d.step("a row of another part stands above the shells and has a screen of its own", `async()=>{
		const calls=[],add=csInner('addTerminalItem'),show=csInner('showTerminalItem');
		const row=add({id:'run-1',order:1,sign:'run',tone:'success',label:'orbit',trailing:':8080',mount(host){calls.push('mount');host.innerHTML='<button>inside</button>';this.host_=host;},
			show(){calls.push('show');},hide(){calls.push('hide');},focus(){calls.push('focus');this.host_.firstChild.focus();},close(){row.remove();},dispose(){calls.push('dispose');}});
		await csFrame();
		const first=lab.all('.cs-terminal-row')[0],looks=[first.dataset.terminalItem,first.querySelector('.cs-terminal-row-end').textContent,calls.length];
		show('run-1',{focus:true});
		await csFrame();
		const inside=[document.activeElement.textContent,lab.all('.cs-terminal-pane').filter(csShown).length];
		row.update({label:'a server whose name is longer than its row'});
		await csFrame();
		const port=lab.all('.cs-terminal-row')[0].querySelector('.cs-terminal-row-end'),name=port.previousElementSibling;
		const whole=port.scrollWidth<=port.clientWidth&&name.scrollWidth>name.clientWidth;
		row.update({trailing:'2',tone:'danger'});
		await csFrame();
		const changed=lab.all('.cs-terminal-row')[0].querySelector('.cs-terminal-row-end').textContent;
		lab.get('[data-terminal-tab="0"]').click();
		await csFrame();
		const back=lab.all('.cs-terminal-pane').filter(csShown).length;
		show('run-1');
		lab.all('.cs-terminal-row')[0].querySelector('[data-terminal-close]').click();
		await csFrame();
		return {ok:looks.join()==='run-1,:8080,0'&&inside.join()==='inside,0'&&whole&&changed==='2'&&back===1&&!lab.get('[data-terminal-item]')&&calls.join()==='mount,show,focus,hide,show,dispose'&&lab.all('.cs-terminal-pane').filter(csShown).length===1,looks,inside,whole,changed,back,calls};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioProblemsAndOutputBrowser(t *testing.T) {
	d := newCodeStudioDock(t)

	d.step("nothing is wrong, and it says so quietly", `async()=>{
		const before=window.fetch;
		window.check={output:'',code:0,gate:null};
		window.fetch=async(url,options)=>{
			const body=typeof options?.body==='string'&&String(url).includes('/api/code-studio/exec')?JSON.parse(options.body):{};
			if(!/^python3 -m py_compile/.test(body.command||''))return before(url,options);
			const {output,code,gate}=check;
			if(gate)await gate;
			return new Response(JSON.stringify({status:'ok',output,exit_code:code}),{status:200,headers:{'Content-Type':'application/json'}});
		};
		await CodeStudioApp.openFile('/workspace/src/util/long.py',true);
		await lab.wait('the file',()=>csState().openTabs[0]?.view);
		csInner('showView')('problems');
		await csFrame();
		return {ok:csShown(lab.get('[data-problems-empty]'))&&!csShown(lab.get('[data-problems-bar]'))&&!csTab('problems').querySelector('.cs-count')?.textContent};
	}`)
	d.step("a slow check says that it is running", `async()=>{
		check.gate=new Promise(r=>check.open=r);
		check.output='src/util/long.py:42:3: error: wrong name\nsrc/util/long.py:7:1: warning: not used\n/workspace/main.go:2:1: note: declared here\nerror: no place\n';check.code=1;
		lab.command('run-checks');
		const once=!lab.get('[data-problems-empty] .cs-loader');
		await lab.wait('the sign',()=>lab.get('[data-problems-empty] .cs-loader'));
		check.open();check.gate=null;
		await lab.wait('the problems',()=>csState().problems.length===4||csState().problems.length===3);
		return {ok:once};
	}`)
	d.step("problems by file, with names from the project on and their place", `async()=>{
		await csFrame();
		const heads=lab.all('.cs-problems-list .cs-search-file').map(r=>r.querySelector('strong').textContent+'|'+r.querySelector('.cs-row-label').textContent+'|'+r.querySelector('.cs-count').textContent);
		const rows=lab.all('.cs-problem').map(r=>r.dataset.severity+' '+r.querySelector('.cs-problem-place').textContent),text=lab.get('.cs-problems-list').innerText;
		return {ok:heads.includes('long.py|src/util|2')&&heads.includes('main.go||1')&&!text.includes('/workspace')&&rows.indexOf('warning 7:1')<rows.indexOf('error 42:3')&&rows.includes('info 2:1'),heads,rows};
	}`)
	d.step("the filter and the kinds", `async()=>{
		const kind=k=>lab.get('[data-problems-kind="'+k+'"]'),rows=()=>lab.all('.cs-problem').length,numbers=['error','warning','info'].map(k=>kind(k).textContent.trim()).join();
		const all=rows();
		lab.type(lab.get('[data-problems-filter]'),'wrong');await csFrame();
		const found=rows();
		lab.type(lab.get('[data-problems-filter]'),'nothing like this');await csFrame();
		const none=csShown(lab.get('[data-problems-empty]'));
		lab.get('[data-problems-empty] button').click();await csFrame();
		kind('warning').click();await csFrame();
		const without=rows(),pressed=kind('warning').getAttribute('aria-pressed');
		kind('warning').click();await csFrame();
		return {ok:found===1&&none&&rows()===all&&without===all-1&&pressed==='false',numbers,all,found,none,without};
	}`)
	d.step("from the filter into the list", `()=>{const f=lab.get('[data-problems-filter]');f.focus();return {ok:document.activeElement===f};}`)
	d.key(input.ArrowDown)
	d.step("the first row", `()=>({ok:document.activeElement===lab.get('.cs-problems-list .cs-row')})`)
	d.step("Left folds a file, and new problems keep the row", `async()=>{const head=lab.all('.cs-problems-list .cs-search-file').find(r=>r.innerText.includes('long.py'));head.focus();return {ok:true};}`)
	d.key(input.ArrowLeft)
	d.step("folded", `()=>({ok:document.activeElement.getAttribute('aria-expanded')==='false'&&!lab.all('.cs-problem').some(r=>r.innerText.includes('wrong'))})`)
	d.key(input.ArrowRight)
	d.key(input.ArrowDown)
	d.key(input.ArrowDown)
	d.key(input.Enter)
	d.step("Enter goes to the place", `async()=>{
		await lab.wait('the line',()=>{const {state,hasFocus}=csState().openTabs[0].view;return hasFocus&&state.doc.lineAt(state.selection.main.head).number===42;});
		return {ok:true};
	}`)
	d.step("Escape leads from the list to the filter and on to the editor", `()=>{lab.all('.cs-problem')[0].focus();return {ok:true};}`)
	d.key(input.Escape)
	d.step("in the filter", `()=>({ok:document.activeElement===lab.get('[data-problems-filter]')})`)
	d.key(input.Escape)
	d.step("in the editor", `()=>({ok:csState().openTabs[0].view.hasFocus})`)
	d.step("only a language server has corrections, and they open at the place", `async()=>{
		const row=text=>lab.all('.cs-problem').find(r=>r.innerText.includes(text)),before=!!row('wrong').querySelector('[data-problem-fix]');
		csInner('replaceProblemsForFile')('/workspace/src/util/long.py','pyright',[{file:'/workspace/src/util/long.py',line:9,column:2,severity:'error',message:'from the server',source:'pyright'}]);
		await csFrame();
		const fix=row('from the server').querySelector('[data-problem-fix]');
		fix.click();
		await lab.wait('the line',()=>{const {state}=csState().openTabs[0].view;return state.doc.lineAt(state.selection.main.head).number===9;});
		return {ok:!before&&!!fix.getAttribute('aria-label')};
	}`)

	d.step("the output names the time and the check once, and opens places", `async()=>{
		csInner('showView')('output');
		await csFrame();
		const lines=lab.all('.cs-output-line'),times=lines.map(l=>l.querySelector('.cs-output-time').textContent),sources=lines.map(l=>l.querySelector('.cs-output-source').textContent);
		csInner('jumpToLine')(1);
		lab.all('.cs-output-link')[0].click();
		await lab.wait('the line',()=>{const {state}=csState().openTabs[0].view;return state.doc.lineAt(state.selection.main.head).number===42;});
		return {ok:lines.length===4&&/\d\d?:\d\d:\d\d/.test(times[0])&&sources[0]==='py_compile'&&!times.slice(1).join('')&&!sources.slice(1).join(''),times,sources};
	}`)
	d.step("a check that fails without a place is not called clean", `async()=>{
		csInner('showView')('problems');
		csInner('clearProblems')();
		check.output='\x1b[31mpython3: not found\x1b[0m\n';check.code=127;
		lab.command('run-checks');
		const button=await lab.wait('the way to the output',()=>!csState().diagnosticsRunning&&lab.get('[data-problems-empty] button'));
		const text=lab.get('[data-problems-empty]').innerText;
		button.click();
		await csFrame();
		const last=lab.all('.cs-output-text').at(-1).textContent;
		return {ok:text.includes('py_compile')&&csShown(csView('output'))&&last==='python3: not found',text,last};
	}`)
	d.step("clear empties the output", `async()=>{
		lab.get('[data-view-action="clear"]').click();
		await csFrame();
		return {ok:!lab.all('.cs-output-line').length&&csShown(lab.get('[data-output-empty]'))&&lab.get('[data-view-action="clear"]').disabled};
	}`)
	d.step("five thousand problems draw only what is in sight", `async()=>{
		csInner('showView')('problems');
		check.output=Array.from({length:5200},(_,i)=>'dir'+i%90+'/file'+i%700+'.py:'+(i+1)+':1: error: number '+i).join('\n');check.code=1;
		lab.command('run-checks');
		await lab.wait('the problems',()=>csState().problems.length===5000);
		await csFrame();
		const drawn=lab.all('.cs-problems-list .cs-row').length,scroller=lab.get('.cs-problems-scroll');
		scroller.scrollTop=scroller.scrollHeight;
		await lab.pause(120);
		return {ok:drawn>3&&drawn<120&&csShown(lab.get('[data-problems-cut]')),drawn};
	}`)
	d.step("a check of the workspace before finds nothing in the next one", `async()=>{
		csInner('clearProblems')();
		check.output='src/util/long.py:1:1: error: late';check.gate=new Promise(r=>check.open=r);
		lab.command('run-checks');
		await lab.pause(50);
		await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		check.open();check.gate=null;
		await lab.pause(200);
		return {ok:csState().workspaceId==='ws-1'&&!csState().problems.length&&!csState().diagnosticsRunning&&!csState().outputLines.length,problems:csState().problems.length,output:csState().outputLines.length};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// Programs in the shells end with their window, so leaving the workspace asks first. A run belongs to the server: it takes no
// shell away and goes on without anybody looking.
func TestCodeStudioTerminalKeepsRunningProgramsBrowser(t *testing.T) {
	d := newCodeStudioDock(t)
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})

	d.step("a run leaves half a command in a shell alone", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await lab.wait('the file',()=>csState().openTabs[0]?.view);
		csState().terminalSessions[0].term.input('git comm');
		lab.command('run-current');
		await lab.wait('its output',()=>csRunScreen()?.text==='ready');
		const names=lab.names();
		lab.all('.cs-terminal-row')[1].click();
		await lab.wait('the shell',()=>csShown(csState().terminalSessions[0].pane)&&!csRunScreen());
		return {ok:dockShells.length===1&&dockShells[0].line==='git comm'&&names[0]==='main.go'&&names.length===2,names,line:dockShells[0].line};
	}`)
	d.step("another workspace asks before the programs in the shells end", `async()=>{
		dockShells[0].line='';lab.say('serve');
		await lab.wait('the program',()=>dockShells[0].program&&csState().runSession);
		const go=()=>CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		let left=go();
		const box=await lab.wait('the question',lab.dialog),text=box.innerText;
		[...box.querySelectorAll('button')].find(b=>!b.matches('.is-danger,.is-primary')&&b.innerText.trim()).click();
		const stayed=await left===false&&csState().workspaceId!=='ws-1'&&dockShells[0].readyState===1;
		left=go();
		(await lab.wait('the question',lab.dialog)).querySelector('.is-danger').click();
		const went=await left;
		return {ok:text.includes('10.0.0.5')&&/serve/.test(text)&&!/go run/.test(text)&&stayed&&went===true&&csState().workspaceId==='ws-1'&&dockShells[0].readyState>1&&!lab.names().includes('main.go'),text,stayed,went,names:lab.names()};
	}`)
	d.step("the run went on, and is in front again when the workspace comes back", `async()=>{
		await CodeStudioApp.command('switchWorkspace',['local']);
		const screen=await lab.wait('the run',()=>csRunScreen()?.text==='ready'&&csRunScreen());
		return {ok:screen.run.state==='running'&&!screen.note,note:screen.note};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
