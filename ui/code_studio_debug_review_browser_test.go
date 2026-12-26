package ui

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What the review of the debugger has found, in a real browser. Each of these was seen with the real adapters first; the
// conversations here are recorded ones, or a few lines of them put together anew.

type codeStudioDebugLine = map[string]any

// remadeCodeStudioDebug writes a changed copy of a recording and returns its name, as the player takes it.
func remadeCodeStudioDebug(t *testing.T, from string, change func([]codeStudioDebugLine) []codeStudioDebugLine) string {
	t.Helper()
	if !strings.Contains(from, "/") {
		from = "testdata/code-studio-debug/" + from
	}
	file, err := os.Open(filepath.FromSlash(from) + ".jsonl")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	var lines []codeStudioDebugLine
	scan := bufio.NewScanner(file)
	scan.Buffer(nil, 1<<26)
	for scan.Scan() {
		line := codeStudioDebugLine{}
		if err := json.Unmarshal(scan.Bytes(), &line); err != nil {
			t.Fatal(err)
		}
		lines = append(lines, line)
	}
	if err := scan.Err(); err != nil {
		t.Fatal(err)
	}
	var out strings.Builder
	for _, line := range change(lines) {
		row, err := json.Marshal(line)
		if err != nil {
			t.Fatal(err)
		}
		out.Write(append(row, '\n'))
	}
	name := filepath.Join(t.TempDir(), "remade")
	if err := os.WriteFile(name+".jsonl", []byte(out.String()), 0o600); err != nil {
		t.Fatal(err)
	}
	return filepath.ToSlash(name)
}

func codeStudioDebugMessage(line codeStudioDebugLine) map[string]any {
	message, _ := line["message"].(map[string]any)
	return message
}

// codeStudioDebugAsked is a question of the page and its answer, for a conversation that has none.
func codeStudioDebugAsked(command string, arguments, body map[string]any) []codeStudioDebugLine {
	return []codeStudioDebugLine{
		{"socket": 1, "from": "page", "message": map[string]any{"type": "request", "seq": 9001, "command": command, "arguments": arguments}},
		{"socket": 1, "from": "adapter", "message": map[string]any{"type": "response", "seq": 9002, "request_seq": 9001, "success": true, "command": command, "body": body}},
	}
}

func newCodeStudioDebugReview(t *testing.T, recording ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	d, fake := newCodeStudioDebugStart(t, recording...)
	d.page.MustEval(codeStudioDebugViewLab)
	t.Cleanup(func() {
		if t.Failed() {
			t.Log(d.page.MustEval(`()=>JSON.stringify({program:[lab.program()?.label,lab.program()?.state,lab.at()],card:lab.card(),said:csState().statusMessage,question:lab.question(),missing:lab.flat(lab.bar()),active:csInner('activeDebugPrograms')().map(p=>[p.label,p.state]),errors:window.fixtureErrors})`).String())
		}
	})
	return d, fake
}

// One program stands at a breakpoint, another one is started and runs to its end. The first is still there, so the keys, the
// bar and the bug are for it.
func TestCodeStudioDebugReviewOtherProgramStaysAtHandBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	d, fake := newCodeStudioDebugReview(t, "python-steps", madeCodeStudioDebug(t, `{"stops":0}`))
	d.step("the first program stops", `async()=>{
		await lab.open('/workspace/py/main.py');
		await lab.points({'/workspace/py/main.py':[19],'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		return lab.stops('main.py:19');
	}`)
	d.step("a second one runs to its end", `async()=>{
		window.first=lab.program();
		await lab.open('`+codeStudioDebugMain+`');
		lab.command('debug-current');
		await lab.wait('the second program',()=>csInner('shownDebugProgram')()!==first&&csInner('shownDebugProgram')()?.end);
		csInner('focusEditor')();
		return {ok:first.state==='paused'&&csInner('activeDebugPrograms')().length===1,first:first.state};
	}`)
	d.step("the view tells how the second one has ended, the controls are those of the first", `()=>({
		ok:lab.program()===first&&!!document.querySelector('.cs-debug-bar')&&lab.at()==='main.py:19'&&csInner('commandAvailable')('debug-over')&&!!lab.card(),card:lab.card(),at:lab.at()
	})`)
	d.key(input.ShiftLeft, input.F11)
	d.arrives(t, "the key steps the program that stands", func() bool { return len(fake.requests("stepOut")) == 1 }, func() string { return "it was not told" })
	d.step("the bar is there, and the view is for the program that steps", `()=>({
		ok:!!document.querySelector('.cs-debug-bar')&&csInner('shownDebugProgram')()===first&&lab.program()===first,status:lab.item()
	})`)
}

// Node says nothing about the code of its end. After a crash that is no success.
func TestCodeStudioDebugReviewNodeCrashIsNoSuccessBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugReview(t, "node-errors")
	d.step("an error that nobody catches", `async()=>{
		await lab.open('/workspace/web/src/errors.js');
		lab.command('debug-show');
		lab.bug().click();
		await lab.wait('the stop',()=>lab.program()?.stopped?.frame);
		return {ok:lab.program().stopped.reason==='exception',reason:lab.program().stopped.reason};
	}`)
	d.key(input.F5)
	d.step("the card of its end does not say that all is well", `async()=>{
		await lab.over();
		await lab.wait('the card',lab.card);
		const tone=document.querySelector('.cs-debug-card .cs-dot').dataset.csTone;
		return {ok:tone!=='success',tone,card:lab.card(),end:lab.program().end};
	}`)
}

// sys.exit(3) is no crash, and 3 is what everybody wants to know.
func TestCodeStudioDebugReviewExitCodeBrowser(t *testing.T) {
	name := remadeCodeStudioDebug(t, "python-steps", func(lines []codeStudioDebugLine) []codeStudioDebugLine {
		stops := func(reason string) int {
			for i, line := range lines {
				message := codeStudioDebugMessage(line)
				if body, _ := message["body"].(map[string]any); message["event"] == "stopped" && body["reason"] == reason {
					return i
				}
			}
			t.Fatalf("no stop for %s", reason)
			return 0
		}
		first, last := stops("breakpoint"), stops("exception")
		out := append(lines[:first:first], lines[last])
		out = append(out, codeStudioDebugAsked("exceptionInfo", map[string]any{"threadId": 1}, map[string]any{"exceptionId": "SystemExit", "description": "3", "breakMode": "unhandled"})...)
		return append(out, lines[last+1:]...)
	})
	d, _ := newCodeStudioDebugReview(t, name)
	d.step("the debugger stops at sys.exit(3)", `async()=>{
		await lab.open('/workspace/py/main.py');
		await lab.points({'/workspace/py/main.py':[19]});
		lab.command('debug-show');
		lab.bug().click();
		return lab.stops('main.py:29');
	}`)
	d.key(input.F5)
	d.step("the card names the code and speaks of no crash", `async()=>{
		await lab.over();
		await lab.wait('the card',lab.card);
		const crashed=lab.tr('codeStudio.debugCrashed','Crashed: {{reason}}',{reason:''}).trim();
		return {ok:lab.program().end.exitCode===3&&/\b3\b/.test(lab.card())&&!lab.card().includes(crashed),card:lab.card(),end:lab.program().end};
	}`)
}

// input() fails at once, because a debugged program has none. The card says that, and where the program can be answered.
func TestCodeStudioDebugReviewMissingInputBrowser(t *testing.T) {
	name := remadeCodeStudioDebug(t, "python-errors", func(lines []codeStudioDebugLine) []codeStudioDebugLine {
		for i, line := range lines {
			text, err := json.Marshal(line)
			if err != nil {
				t.Fatal(err)
			}
			changed := strings.NewReplacer("invalid literal for int() with base 10: 'again'", "EOF when reading a line", "ValueError", "EOFError").Replace(string(text))
			lines[i] = codeStudioDebugLine{}
			if err := json.Unmarshal([]byte(changed), &lines[i]); err != nil {
				t.Fatal(err)
			}
		}
		return lines
	})
	d, _ := newCodeStudioDebugReview(t, name)
	d.step("the card says why, and offers the terminal instead of a repair", `async()=>{
		await lab.open('/workspace/py/errors.py');
		lab.bug().click();
		const card=await lab.wait('the card',()=>document.querySelector('.cs-debug-exception'));
		const why=lab.tr('codeStudio.debugNoInput','While it is debugged the program has no input, so reading one fails at once.');
		return {ok:card.innerText.includes('EOFError')&&card.innerText.includes(why)&&!!card.querySelector('[data-act="terminal"]')&&!card.querySelector('[data-act="fix"]'),card:card.innerText};
	}`)
	d.step("there it runs without the debugger", `async()=>{
		document.querySelector('.cs-debug-exception [data-act="terminal"]').click();
		await lab.wait('the run',()=>csInner('studioRuns')().length===1);
		await lab.wait('the keyboard',()=>document.activeElement.closest('.xterm'));
		return {ok:!csInner('debugIsOn')()||csInner('debugProgram')().state==='ending',runs:csInner('studioRuns')().map(run=>run.command)};
	}`)
}

// Delve stops when it cannot evaluate a condition, and calls that a runtime error. The program is fine.
func TestCodeStudioDebugReviewBrokenConditionIsNoCrashBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	const problem = "error evaluating expression: could not find symbol value for nope"
	name := remadeCodeStudioDebug(t, madeCodeStudioDebug(t, `{"stops":1}`), func(lines []codeStudioDebugLine) []codeStudioDebugLine {
		var out []codeStudioDebugLine
		for _, line := range lines {
			message := codeStudioDebugMessage(line)
			if asked, _ := message["arguments"].(map[string]any); message["command"] == "setBreakpoints" && message["type"] == "request" {
				for _, point := range asked["breakpoints"].([]any) {
					point.(map[string]any)["condition"] = "nope > 1"
				}
			}
			if message["event"] != "stopped" {
				out = append(out, line)
				continue
			}
			message["body"] = map[string]any{"reason": "exception", "description": "runtime error", "threadId": 1, "text": problem, "allThreadsStopped": true}
			out = append(append(out, line), codeStudioDebugAsked("exceptionInfo", map[string]any{"threadId": 1}, map[string]any{"exceptionId": "runtime error", "description": problem, "breakMode": ""})...)
		}
		return out
	})
	d, _ := newCodeStudioDebugReview(t, name)
	d.step("a condition with a name that is not there", `async()=>{
		await lab.open('`+codeStudioDebugStore+`');
		await csInner('changeDebugStore')(store=>({...store,files:{'`+codeStudioDebugStore+`':[{id:'a',line:44,text:'',enabled:true,condition:'nope > 1',hit:'',log:''}]}}));
		await lab.open('`+codeStudioDebugMain+`');
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.wait('what it says',()=>document.querySelector('.cs-debug-exception')||lab.card());
		await lab.pause(400);
		const box=lab.flat(document.querySelector('.cs-debug-exception'));
		return {ok:!box.includes(lab.tr('codeStudio.debugCrashesHere','The program crashes here')),box};
	}`)
}

// js-debug takes a new value over and then answers from its memory, with the old one. The answer to setVariable is the truth.
func TestCodeStudioDebugReviewNewValueIsShownBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	d, fake := newCodeStudioDebugReview(t, madeCodeStudioDebug(t, `{"stops":1}`))
	d.step("a stop", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.seen('variables','i 1');
		lab.row('variables','i').focus();
		return {ok:true};
	}`)
	d.key(input.F2)
	d.step("another value", `async()=>{
		await lab.wait('the field',()=>document.querySelector('.cs-debug-field'));
		const field=document.querySelector('.cs-debug-field');
		field.value='99';
		field.dispatchEvent(new Event('input',{bubbles:true}));
		field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
		return {ok:true};
	}`)
	d.arrives(t, "the debugger is told", func() bool { return len(fake.requests("setVariable")) == 1 }, func() string { return "it was not told" })
	d.step("the row has the value that the debugger has confirmed", `async()=>{
		await lab.pause(900);
		return {ok:lab.words('variables').includes('i 99'),rows:lab.words('variables')};
	}`)
}

// The field belongs to the function in which it was opened.
func TestCodeStudioDebugReviewFieldStaysInItsFunctionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	name := remadeCodeStudioDebug(t, madeCodeStudioDebug(t, `{"stops":1}`), func(lines []codeStudioDebugLine) []codeStudioDebugLine {
		for _, line := range lines {
			body, _ := codeStudioDebugMessage(line)["body"].(map[string]any)
			variables, _ := body["variables"].([]any)
			if len(variables) == 1 && variables[0].(map[string]any)["name"] == "db" {
				body["variables"] = append(variables, map[string]any{"name": "i", "value": "7", "type": "int", "evaluateName": "i", "variablesReference": 0})
			}
		}
		return lines
	})
	d, fake := newCodeStudioDebugReview(t, name)
	d.step("a stop", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.seen('variables','i 1');
		lab.row('variables','i').focus();
		return {ok:true};
	}`)
	d.key(input.F2)
	d.step("something is typed, then the caller is chosen, then the field is sent", `async()=>{
		await lab.wait('the field',()=>document.querySelector('.cs-debug-field'));
		const field=()=>document.querySelector('.cs-debug-field');
		field().value='99';
		field().dispatchEvent(new Event('input',{bubbles:true}));
		lab.row('stack','main.main').click();
		await lab.seen('variables','db');
		await lab.pause(300);
		const there=!!field();
		if(there)field().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
		await lab.pause(300);
		return {ok:true,there};
	}`)
	for _, message := range fake.requests("setVariable") {
		t.Errorf("the value went to another function: %s", message.Arguments)
	}
	fake.takeMisfits()
}

// The debugger may put a breakpoint on the next line that has code. The list has to say where it is.
func TestCodeStudioDebugReviewMovedBreakpointInTheListBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	name := remadeCodeStudioDebug(t, madeCodeStudioDebug(t, `{"stops":1}`), func(lines []codeStudioDebugLine) []codeStudioDebugLine {
		for _, line := range lines {
			message := codeStudioDebugMessage(line)
			body, _ := message["body"].(map[string]any)
			if points, _ := body["breakpoints"].([]any); message["command"] == "setBreakpoints" && message["type"] == "response" && len(points) > 0 {
				points[0].(map[string]any)["line"] = 46
			}
		}
		return lines
	})
	d, _ := newCodeStudioDebugReview(t, name)
	d.step("a breakpoint that is moved to line 46", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		await lab.wait('a stop',()=>lab.program()?.stopped?.frame);
		await lab.pause(400);
		const row=[...document.querySelectorAll('.cs-breakpoint-list [data-row]')].find(r=>r.innerText.includes('store.go'));
		const words=row.innerText+' '+row.title+' '+row.getAttribute('aria-label');
		return {ok:/\b46\b/.test(words),words,mark:lab.program().breakpoint('`+codeStudioDebugStore+`:44')};
	}`)
}

// A program that runs can be paused with the first button of the bar, also when it has never stopped.
func TestCodeStudioDebugReviewBarOfARunningProgramBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugReview(t, "go-restart")
	d.step("a program that runs", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		lab.bug().click();
		await lab.wait('that it runs, it is '+lab.program()?.state,()=>lab.program()?.state==='running');
		await lab.pause(1500);
		const button=document.querySelector('.cs-debug-bar button');
		return {ok:lab.program().state==='running'&&!lab.program().stops&&button.title.includes(lab.tr('codeStudio.debugPause','Pause')),title:button.title,state:lab.program().state,stops:lab.program().stops};
	}`)
}

// A start that is refused has no values, and none that are being read.
func TestCodeStudioDebugReviewRefusedStartHasNoSpinnersBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugReview(t, "go-steps")
	fake.refuseWith(409, "debugger_limit")
	d.step("a refused start with an expression that is watched", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		lab.watch(['i * 2']);
		lab.bug().click();
		await lab.over();
		await lab.pause(1500);
		const rows=lab.rows('watch').map(row=>row.className);
		return {ok:rows.length===1&&!/is-busy|is-changed/.test(rows[0]),rows,card:lab.card()};
	}`)
}

// The same program once more: what is watched is asked again, and nothing of the last run stands there.
func TestCodeStudioDebugReviewRestartReadsWatchesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	made := madeCodeStudioDebug(t, `{"stops":1}`)
	d, fake := newCodeStudioDebugReview(t, made, made)
	d.step("a stop with an expression", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.watch(['i * 2']);
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.wait('its value',()=>/\d/.test(lab.words('watch')[0].replace('i * 2','')));
		return {ok:true,watch:lab.words('watch')};
	}`)
	first := len(fake.requests("evaluate"))
	d.step("the same once more", `async()=>{
		window.first=lab.program().startedAt;
		lab.command('debug-start');
		await lab.wait('the second run',()=>lab.program().startedAt!==first&&lab.program().state==='paused');
		return lab.stops('store.go:44');
	}`)
	d.arrives(t, "the expression is asked again", func() bool { return len(fake.requests("evaluate")) > first }, func() string { return "it was not asked" })
}

// The file gets another name while somebody writes a condition for one of its lines.
func TestCodeStudioDebugReviewConditionFollowsTheFileBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugReview(t, "go-steps")
	d.step("the condition is for the file as it is called now", `async()=>{
		const from='`+codeStudioDebugStore+`',to=from.replace('store.go','shelf.go');
		await lab.open(from);
		await lab.points({[from]:[44]});
		await csInner('editBreakpoint')(from,44,'condition');
		await lab.wait('the row',()=>document.querySelector('.cs-breakpoint-row input'));
		const input=document.querySelector('.cs-breakpoint-row input');
		input.value='i == 9';
		input.dispatchEvent(new Event('input',{bubbles:true}));
		csInner('pathHasMoved')('local',{path:from,name:'store.go',type:'file'},to);
		await lab.pause(300);
		document.querySelector('.cs-breakpoint-row [data-save]')?.click();
		await lab.pause(300);
		const {files}=csInner('debugStore')();
		return {ok:!(files[from]||[]).length&&files[to]?.[0].condition==='i == 9',files};
	}`)
}

// Names that people give to what nobody else should read.
func TestCodeStudioDebugReviewSecretNamesBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugReview(t, "go-steps")
	d.step("values with these names are covered", `()=>{
		const names=['password','apiKey','secret','DB_PASS','dbPass','smtp_pass','passwort','kennwort','access_key','accessKey','master_key','encryption_key','signing_key','jwt','bearer','session_id','dsn','connection_string','pin','otp','cvv'];
		const open=names.filter(name=>!CodeStudioDebugVariablesModel.isSecretName(name));
		return {ok:!open.length,open};
	}`)
}

const codeStudioDebugOtherWorkspace = `await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}])`

// The debugger is being installed, and the user goes to another computer meanwhile. Nothing may start there.
func TestCodeStudioDebugReviewInstallEndsElsewhereBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugReview(t, "go-steps")
	d.backend.mu.Lock()
	d.backend.projects.tools["dlv"] = false
	d.backend.mu.Unlock()
	d.runs.program("go install", csProgram{Steps: []csStep{{Out: "installing\r\n"}}})
	d.step("the installation is started", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		await csInner('checkTools')();
		lab.bug().click();
		const bar=await lab.wait('the bar',lab.bar);
		window.oldButtons=[...bar.querySelectorAll('button')];
		bar.querySelector('[data-key="install"]').click();
		await lab.wait('the run',()=>csInner('activeRuns')().length===1);
		return {ok:true};
	}`)
	d.step("another workspace", `async()=>{
		const went=(async()=>{`+codeStudioDebugOtherWorkspace+`;})();
		await Promise.race([went,lab.pause(1500)]);
		if(lab.question())document.querySelector('.cs-modal .is-danger,.cs-modal .is-primary').click();
		await went;
		await lab.wait('the workspace',()=>csState().phase==='ready'&&csState().workspaceId==='ws-1');
		return {ok:!lab.bar(),bar:lab.flat(lab.bar())};
	}`)
	d.backend.mu.Lock()
	d.backend.projects.tools["dlv"] = true
	d.backend.mu.Unlock()
	d.runs.mu.Lock()
	if last := d.runs.runs[len(d.runs.runs)-1]; true {
		d.runs.finish(last, "exited", 0, "")
	}
	d.runs.mu.Unlock()
	d.step("its end starts nothing, nor do the old buttons", `async()=>{
		await lab.pause(1500);
		oldButtons.forEach(button=>button.click());
		await lab.pause(1500);
		return {ok:!csInner('debugIsOn')()&&!csInner('debugIsPreparing')()&&!csInner('activeRuns')().length,runs:csInner('activeRuns')().length,program:lab.program()?.state};
	}`)
	d.count(t, "debuggers", fake.starts(), 0)
}

// Two windows on one workspace: what one of them debugs is none of the other's business, and its keys stay its own.
func TestCodeStudioDebugReviewTwoWindowsBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugReview(t, "go-steps")
	d.step("one window debugs, the other is opened", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		await lab.stops('store.go:44');
		window.one=csState();
		window.asked=lab.program();
		codeStudioTest.openApp('code-studio',{path:'/workspace/orbit',forceNew:true});
		await lab.wait('the second window',()=>CodeStudioApp.instances.size===2&&[...CodeStudioApp.instances.values()].every(own=>own.phase==='ready'));
		window.two=[...CodeStudioApp.instances.values()].find(own=>own!==one);
		const box=two.shell?.getBoundingClientRect?.()||document.querySelector('[data-window-id="'+two.windowId+'"]').getBoundingClientRect();
		window.at=[box.left+200,box.top+300];
		const hit=document.elementFromPoint(...at);
		hit.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
		hit.closest('[data-code-studio]').querySelector('button').focus();
		return {ok:csState()===two&&!csInner('debugIsOn')(),front:csState()===two};
	}`)
	d.key(input.F10)
	d.step("a step in the second window is none", `async()=>{
		await lab.pause(400);
		window.tale=[['key',asked.stops,document.activeElement.className,!!document.activeElement.closest('[data-code-studio]'),csState()===two]];
		CodeStudioApp.command('debug-stop',undefined,two.windowId);await lab.pause(300);
		tale.push(['stop',asked.stops,asked.state]);
		CodeStudioApp.command('debug-over',undefined,two.windowId);await lab.pause(300);
		tale.push(['over',asked.stops,asked.state]);
		return {ok:asked.state==='paused'&&asked.stops===1,state:asked.state,stops:asked.stops,tale};
	}`)
	d.count(t, "steps", len(fake.requests("next")), 0)
	d.count(t, "ends", len(fake.requests("disconnect")), 0)
	d.step("closing the second one asks about nothing and ends nothing", `async()=>{
		codeStudioTest.closeWindow(two.windowId);
		await lab.pause(600);
		return {ok:CodeStudioApp.instances.size===1&&asked.state==='paused'&&!lab.question(),question:lab.question(),state:asked.state,windows:CodeStudioApp.instances.size};
	}`)
	d.count(t, "ends after that", len(fake.requests("disconnect")), 0)
}

// The browsers of an iPhone send nothing for a finger that rests, so the page has to open the menu itself.
func TestCodeStudioLongPressOpensMenusBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	d, _ := newCodeStudioDebugReview(t, madeCodeStudioDebug(t, `{"stops":1}`))
	d.step("a value and a file", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.seen('variables','i 1');
		const touch=(target,type,x,y)=>{
			const point=new Touch({identifier:1,target,clientX:x,clientY:y});
			const event=new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[point],changedTouches:[point]});
			target.dispatchEvent(event);
			return event;
		};
		const menu=()=>document.querySelector('.cs-menu');
		const rest=async(target,moves=0)=>{
			const {left,top}=target.getBoundingClientRect();
			touch(target,'touchstart',left+20,top+5);
			if(moves)touch(target,'touchmove',left+20,top+5+moves);
			await lab.pause(750);
			const end=touch(target,'touchend',left+20,top+5+moves);
			const seen=!!menu();
			document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
			csInner('closeOverlays')?.();
			await lab.pause(100);
			return [seen,end.defaultPrevented];
		};
		const said={value:await rest(lab.row('variables','i')),scrolled:await rest(lab.row('variables','i'),40),code:await rest(document.querySelector('.cs-editor .cm-line'))};
		return {ok:said.value.join()==='true,true'&&said.scrolled.join()==='false,false'&&said.code.join()==='false,false',said};
	}`)
}
