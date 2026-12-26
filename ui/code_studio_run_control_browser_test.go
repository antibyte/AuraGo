package ui

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// What happens around a start, in a real browser: the question before an entry of the project is started, several programs at
// once, a long calculation, the dialog that writes run.json, and what the user hears after coming back. The rules behind it:
// run-start-model.test.cjs, run-config.test.cjs and run-crash-model.test.cjs.

// csRunFile is .code-studio/run.json of the workspace with a version, as AuraGo has it. Everything else stays with the fixture.
type csRunFile struct {
	mu     sync.Mutex
	text   string
	writes int
	// meanwhile runs once between the reading and the next writing, as somebody else would.
	meanwhile func(text string) string
	slow      time.Duration // so long the next answer to a reading is on its way
}

func (f *csRunFile) set(entries ...string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.text = "{\n  \"version\": 1,\n  \"ours\": true,\n  \"entries\": [" + strings.Join(entries, ", ") + "]\n}\n"
}

func (f *csRunFile) raw(text string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.text = text
}

func (f *csRunFile) read() (text string, writes int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.text, f.writes
}

func (f *csRunFile) sha() string {
	sum := sha256.Sum256([]byte(f.text))
	return hex.EncodeToString(sum[:])
}

func (f *csRunFile) over(next http.Handler) http.Handler {
	const path = "/workspace/.code-studio/run.json"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer := func(status int, value map[string]any) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(value)
		}
		if r.URL.Path == "/api/code-studio/file" && r.Method == http.MethodGet && r.URL.Query().Get("path") == path {
			f.mu.Lock()
			text, sha, slow := f.text, f.sha(), f.slow
			f.slow = 0
			f.mu.Unlock()
			time.Sleep(slow)
			if text == "" {
				answer(http.StatusNotFound, map[string]any{"error": "no such file"})
				return
			}
			answer(http.StatusOK, map[string]any{"status": "ok", "path": path, "content": text, "sha": sha})
			return
		}
		if r.URL.Path == "/api/code-studio/file" && r.Method == http.MethodPut {
			var body struct {
				Path, Content string
				ExpectedSHA   string `json:"expected_sha"`
			}
			sent, _ := io.ReadAll(r.Body)
			if err := json.Unmarshal(sent, &body); err != nil || body.Path != path {
				r.Body = io.NopCloser(bytes.NewReader(sent))
				next.ServeHTTP(w, r)
				return
			}
			f.mu.Lock()
			defer f.mu.Unlock()
			if f.meanwhile != nil {
				f.text, f.meanwhile = f.meanwhile(f.text), nil
			}
			if f.text != "" && body.ExpectedSHA != f.sha() {
				answer(http.StatusConflict, map[string]any{"error": "changed", "code": "file_changed", "current_sha": f.sha()})
				return
			}
			f.text = body.Content
			f.writes++
			answer(http.StatusOK, map[string]any{"status": "ok", "sha": f.sha()})
			return
		}
		next.ServeHTTP(w, r)
	})
}

// csEntries returns the entries of the file, by id.
func (f *csRunFile) entries(t *testing.T) map[string]map[string]any {
	t.Helper()
	text, _ := f.read()
	var config struct {
		Ours    bool
		Entries []map[string]any
	}
	if err := json.Unmarshal([]byte(text), &config); err != nil {
		t.Fatalf("run.json: %v in %s", err, text)
	}
	if !config.Ours {
		t.Fatalf("a field nobody here knows is gone: %s", text)
	}
	byID := map[string]map[string]any{}
	for _, entry := range config.Entries {
		byID[fmt.Sprint(entry["id"])] = entry
	}
	return byID
}

const codeStudioRunControlLab = `()=>{
	const one=s=>document.querySelector(s);
	Object.assign(lab,{
		// The button with this text, as the page says it.
		button:(where,key,english)=>[...document.querySelectorAll(where+' button')].find(b=>b.textContent.trim()===csInner('tr')(key,english)),
		one,ask:()=>one('.cs-run-first'),form:()=>one('.cs-run-form'),menu:()=>one('.cs-run-menu'),
		field:name=>lab.form().querySelector('[name="'+name+'"]'),wrong:name=>{const p=lab.form().querySelector('[data-run-field="'+name+'"] > [data-run-error]');return p.hidden?'':p.textContent;},
		trouble:()=>{const p=lab.form().querySelector('[data-run-trouble]');return p.hidden?'':p.textContent;},
		save:()=>lab.form().querySelector('[data-run-save]').click(),
		own:id=>csInner('projectRunEntries')().find(e=>e.kind==='own'&&e.entry.id===id),
		again:()=>csInner('refreshProjects')({wait:true}),
		open:async id=>{csInner('openRunEntryDialog')(id?lab.own(id):null);return lab.wait('the dialog',lab.form);},
		closed:()=>lab.wait('the end of the dialog',()=>!document.querySelector('.cs-modal')),
		focus:()=>csState().openTabs[0].view.focus(),
		runs:()=>csInner('studioRuns')().map(r=>r.name+' '+r.state),
		dot:()=>!!csDeck().querySelector('.cs-run-dot.is-failed')
	});
	return true;
}`

// newCodeStudioRunControl opens the studio with main.go, and with these entries in run.json.
func newCodeStudioRunControl(t *testing.T, entries ...string) (codeStudioDockTest, *csRunFile) {
	t.Helper()
	file := &csRunFile{}
	if len(entries) > 0 {
		file.set(entries...)
	}
	d := newCodeStudioDockOver(t, file.over)
	d.dirs("/workspace/.code-studio")
	d.runControl()
	return d, file
}

func (d codeStudioDockTest) runControl() {
	d.page.MustEval(codeStudioRunLab)
	d.page.MustEval(codeStudioRunControlLab)
	d.step("the studio is ready", `async()=>{
		await csWait(()=>csState()?.booted&&csInner('projectsAreRead')(),20000);
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await lab.wait('the file',()=>csState().openTabs[0]?.view);
		await lab.again();
		lab.focus();
		return {ok:true};
	}`)
}

// comeBack leaves the page, lets something happen meanwhile, and opens it again in the same tab of the browser.
func (d codeStudioDockTest) comeBack(meanwhile func()) {
	address := d.page.MustInfo().URL
	d.page.MustNavigate("about:blank").MustWaitLoad()
	meanwhile()
	d.page.MustNavigate(address).MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.runControl()
}

// change does something with the newest run that the page hears of as of any other change.
func (f *csRunsFixture) change(do func(run *csRun)) {
	f.mu.Lock()
	defer f.mu.Unlock()
	run := f.runs[len(f.runs)-1]
	do(run)
	f.note(run)
}

func TestCodeStudioRunControlBrowser(t *testing.T) {
	d, file := newCodeStudioRunControl(t, `{"id":"a","name":"Demo","command":"demo one","env":{"TOKEN":"not-for-the-screen"}}`)
	d.runs.program("demo", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.runs.program("worker", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	started := func(name string, want ...string) {
		t.Helper()
		if got := d.runs.commands(); strings.Join(got, "|") != strings.Join(want, "|") {
			t.Fatalf("%s: started %q, want %q", name, got, want)
		}
	}

	d.step("an entry of the project is chosen", `async()=>{await lab.choose('demo one');lab.focus();return {ok:true};}`)
	d.key(input.F5)
	d.step("before the first start it shows what it is, and nobody starts it by accident", `async()=>{
		const box=await lab.wait('the question',lab.ask);
		const got={line:box.querySelector('[data-run-line]').textContent,focus:document.activeElement.hasAttribute('data-cancel'),names:box.innerText.includes('TOKEN'),secret:document.documentElement.outerHTML.includes('not-for-the-screen')};
		return {ok:got.line==='demo one'&&got.focus&&got.names&&!got.secret,...got};
	}`)
	d.key(input.F5)
	d.key(input.Escape)
	d.step("Escape starts nothing", `async()=>{await lab.closed();await lab.pause(200);return {ok:!lab.run()};}`)
	started("after Escape")
	d.key(input.F5)
	d.key(input.F5)
	d.key(input.F5)
	d.step("three times F5 asks once", `async()=>{
		await lab.wait('the question',lab.ask);
		const count=document.querySelectorAll('.cs-modal').length;
		lab.ask().querySelector('[data-run-agree]').click();
		await lab.wait('the output',()=>lab.text()==='ready');
		lab.focus();
		return {ok:count===1,count};
	}`)
	started("agreed", "demo one")
	d.key(input.F5)
	d.step("the second start does not ask", `async()=>{
		await lab.wait('the new one',()=>lab.runs().join()==='Demo running'&&lab.text()==='ready'&&csInner('studioRuns')()[0].id.endsWith('2'));
		return {ok:!lab.ask()&&lab.names().length===2,names:lab.names()};
	}`)
	started("again", "demo one", "demo one")

	file.set(`{"id":"a","name":"Demo","command":"demo two"}`, `{"id":"w","name":"Worker","command":"worker","again":"parallel"}`)
	d.step("the entry changes, for instance through a pull", `async()=>{await lab.again();lab.focus();return {ok:lab.own('a').command==='demo two'};}`)
	d.key(input.F5)
	d.step("which asks again, and the desktop becomes read-only meanwhile", `async()=>{
		const line=(await lab.wait('the question',lab.ask)).querySelector('[data-run-line]').textContent;
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		lab.ask().querySelector('[data-run-agree]').click();
		await lab.closed();await lab.pause(200);
		const runs=lab.runs().join();
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		return {ok:line==='demo two'&&runs==='Demo running',line,runs};
	}`)
	started("read-only", "demo one", "demo one")

	d.step("an entry that may run beside itself does, and each has a number", `async()=>{
		await lab.choose('worker');
		lab.start().click();
		(await lab.wait('the question',lab.ask)).querySelector('[data-run-agree]').click();
		for(const count of [1,2,3]){
			await lab.wait(count+' workers',()=>lab.runs().filter(r=>r==='Worker running').length===count&&!lab.start().disabled);
			if(count<3)lab.start().click();
		}
		return {ok:lab.names().slice(0,3).join()==='Worker (3),Worker (2),Worker (1)'&&csDeck().querySelector('.cs-run-count').textContent==='4',names:lab.names()};
	}`)
	d.step("the menu lists them, and a button in it stops one", `async()=>{
		const pick=csDeck().querySelector('[data-run-entry]');
		pick.focus();pick.click();
		const menu=await lab.wait('the menu',lab.menu);
		const stops=()=>[...menu.querySelectorAll('[data-key="stop"]')];
		const before=stops().length;
		stops()[1].click();
		await lab.wait('its end',()=>stops().length===3);
		return {ok:before===4&&!!lab.menu()&&lab.runs().filter(r=>r==='Worker stopped').length===1,before,runs:lab.runs()};
	}`)
	d.key(input.Home)
	d.key(input.ArrowRight)
	d.step("the keyboard reaches the buttons of a row", `()=>({ok:document.activeElement.dataset.key==='stop',at:document.activeElement.outerHTML.slice(0,200)})`)
	d.key(input.Escape)
	d.step("Escape closes it", `async()=>{await lab.wait('the end of the menu',()=>!lab.menu());return {ok:csDeck().contains(document.activeElement)};}`)

	d.step("a program goes on without its row", `async()=>{
		csRoot().querySelector('.cs-terminal-row button').click();
		(await lab.wait('the question',()=>document.querySelector('.cs-ask [data-choice="aside"]'))).click();
		await lab.wait('its row to go',()=>lab.names().filter(n=>n.startsWith('Worker')).length===2);
		return {ok:lab.runs().filter(r=>r==='Worker running').length===2,names:lab.names()};
	}`)
	d.step("all of them are stopped", `async()=>{await csInner('stopAllRuns')();await lab.wait('the end',()=>!lab.runs().some(r=>r.endsWith('running')));return {ok:true};}`)

	d.step("something calculates, and what was agreed to before is not asked again", `async()=>{
		await lab.choose('demo two');
		lab.start().click();
		await lab.wait('the output',()=>lab.text()==='ready'&&lab.runs().includes('Demo running'));
		return {ok:!lab.ask()};
	}`)
	d.runs.change(func(run *csRun) { run.StartedAt = time.Now().Add(-47 * time.Minute) })
	d.step("the time is known", `async()=>{await lab.wait('the time',()=>/47/.test(lab.run().screen.pane.querySelector('.cs-run-head').innerText));lab.focus();return {ok:true};}`)
	d.key(input.F5)
	d.step("F5 asks before it throws 47 minutes away", `async()=>{
		const box=await lab.wait('the question',()=>document.querySelector('.cs-ask [data-choice="beside"]')?.closest('.cs-modal'));
		const got={text:box.innerText,focus:document.activeElement.dataset.choice};
		box.querySelector('[data-choice="cancel"]').click();
		await lab.closed();await lab.pause(200);
		return {ok:/47/.test(got.text)&&got.focus==='cancel'&&lab.runs().filter(r=>r==='Demo running').length===1,...got};
	}`)
	d.step("another one starts beside it", `async()=>{
		lab.start().click();
		(await lab.wait('the question',()=>document.querySelector('.cs-ask [data-choice="beside"]'))).click();
		await lab.wait('both',()=>lab.runs().filter(r=>r==='Demo running').length===2);
		return {ok:lab.names()[0]==='Demo (2)',names:lab.names()};
	}`)
	d.step("and the next start replaces only the one on the screen", `async()=>{
		const old=csInner('activeRuns')().map(r=>r.id);
		await lab.wait('the button',()=>!lab.start().disabled);
		lab.start().click();
		await lab.wait('the new one',()=>{const now=csInner('activeRuns')().map(r=>r.id);return now.length===2&&!now.includes(old[0])&&now.includes(old[1]);});
		return {ok:!document.querySelector('.cs-modal')};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioRunEntryDialogBrowser(t *testing.T) {
	d, file := newCodeStudioRunControl(t, `{"id":"a","name":"Demo","command":"demo one","note":"kept"}`, `{"id":"b","name":"Other","command":"other"}`)
	d.runs.program("demo", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})

	d.step("what is wrong stands at its field, and nothing is written", `async()=>{
		await lab.open();
		const first=document.activeElement.name;
		lab.type(lab.field('name'),'demo');
		lab.type(lab.field('dir'),'/etc');
		lab.form().querySelector('[data-run-add]').click();
		const row=lab.form().querySelector('.cs-run-variable');
		lab.type(row.querySelector('[data-env-name]'),'2FAST');
		lab.save();
		const got={first,name:lab.wrong('name'),command:lab.wrong('command'),dir:lab.wrong('dir'),row:row.querySelector('[data-run-error]').textContent,focus:document.activeElement.name};
		return {ok:first==='name'&&!!got.name&&!!got.command&&!!got.dir&&!!got.row&&got.focus==='name',...got};
	}`)
	if _, writes := file.read(); writes != 0 {
		t.Fatalf("written %d times", writes)
	}
	d.step("the lines of an .env file become variables, and a missing folder is made", `async()=>{
		lab.type(lab.field('name'),'New one');
		lab.type(lab.field('command'),'demo new');
		lab.type(lab.field('dir'),'tools/new');
		const name=lab.form().querySelector('[data-env-name]');
		name.focus();name.value='';
		const data=new DataTransfer();data.setData('text/plain','# local\nPORT=80\nAPI_TOKEN="a b"\n');
		name.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
		const rows=[...lab.form().querySelectorAll('.cs-run-variable')].map(r=>[...r.querySelectorAll('input')].map(i=>i.value).join('=')).join();
		const loud=lab.form().querySelector('[data-run-secret]').classList.contains('is-warning');
		lab.save();
		const make=await lab.wait('the offer',()=>lab.form().querySelector('[data-run-field="dir"] .cs-run-link'));
		make.click();
		await lab.closed();
		await lab.wait('the choice',()=>csInner('selectedRunEntry')().command==='demo new');
		lab.focus();
		return {ok:rows==='PORT=80,API_TOKEN=a b'&&loud,rows,loud};
	}`)
	var made map[string]any
	for id, entry := range file.entries(t) {
		if id != "a" && id != "b" {
			made = entry
		}
	}
	if got := fmt.Sprintf("%v, %v, %v, %v, %v", made["name"], made["command"], made["cwd"], made["env"], made["again"]); got != "New one, demo new, tools/new, map[API_TOKEN:a b PORT:80], <nil>" {
		t.Fatalf("the new entry is %s", got)
	}
	d.key(input.F5)
	d.step("what was written here starts without a question", `async()=>{await lab.wait('the output',()=>lab.text()==='ready');return {ok:!lab.ask()};}`)
	if run, _ := d.runs.newest(); run.Cwd != "/workspace/tools/new" || strings.Join(run.EnvNames, ",") != "API_TOKEN,PORT" {
		t.Fatalf("started in %s with %v", run.Cwd, run.EnvNames)
	}

	// Somebody writes the file between the reading and the writing: the change is made in what stands there then.
	file.mu.Lock()
	file.meanwhile = func(text string) string {
		return strings.Replace(text, `"command": "other"`, `"command": "changed"`, 1)
	}
	file.mu.Unlock()
	d.step("a change of somebody else is not lost", `async()=>{
		await lab.open('a');
		lab.type(lab.field('command'),'demo mine');
		lab.save();
		await lab.closed();
		return {ok:lab.own('a').command==='demo mine'&&lab.own('b').command==='changed'};
	}`)
	if got := file.entries(t); fmt.Sprintf("%v, %v, %v", got["a"]["command"], got["a"]["note"], got["b"]["command"]) != "demo mine, kept, changed" {
		t.Fatalf("the file has %v", got)
	}

	// The projects are read again just then: what that reading has got is older than what is written.
	file.mu.Lock()
	file.slow = time.Second
	file.mu.Unlock()
	d.step("a reading that is late does not bring the old entry back", `async()=>{
		await lab.open('a');
		const reading=lab.again();await new Promise(done=>setTimeout(done,300));
		lab.type(lab.field('command'),'demo late');
		lab.save();
		await lab.closed();
		const seen=new Set(),watch=setInterval(()=>seen.add(lab.own('a').command),5);
		await reading;await new Promise(done=>setTimeout(done,100));clearInterval(watch);
		return {ok:[...seen].join()==='demo late',seen:[...seen]};
	}`)

	d.step("the dialog is open", `async()=>{await lab.open('a');lab.type(lab.field('command'),'demo ours');return {ok:true};}`)
	file.set(`{"id":"a","name":"Demo","command":"demo theirs"}`, `{"id":"b","name":"Other","command":"other"}`)
	d.step("two versions of the same entry are a question", `async()=>{
		lab.save();
		const theirs=await lab.wait('the question',()=>document.querySelector('.cs-ask [data-choice="theirs"]'));
		theirs.click();
		await lab.wait('the other one',()=>lab.form()&&lab.field('command').value==='demo theirs');
		lab.type(lab.field('command'),'demo last');
		return {ok:true};
	}`)
	file.set(`{"id":"b","name":"Other","command":"other"}`)
	d.step("so is one that somebody has deleted", `async()=>{
		lab.save();
		(await lab.wait('the question',()=>document.querySelector('.cs-ask [data-choice="mine"]'))).click();
		await lab.closed();
		return {ok:lab.own('a').command==='demo last'};
	}`)
	if got := file.entries(t); len(got) != 2 || got["a"]["command"] != "demo last" {
		t.Fatalf("the file has %v", got)
	}

	d.step("deleting can be taken back", `async()=>{
		await lab.open('a');
		lab.form().querySelector('[data-run-delete]').click();
		await lab.closed();
		const gone=!lab.own('a');
		const undo=await lab.wait('the way back',()=>lab.button('.cs-notice','codeStudio.undo','Undo'));
		undo.click();
		await lab.wait('the entry',()=>lab.own('a'));
		return {ok:gone&&lab.own('a').command==='demo last'};
	}`)

	_, before := file.read()
	d.step("the dialog is open again", `async()=>{await lab.open('a');lab.type(lab.field('command'),'demo typed');return {ok:true};}`)
	const broken = "{\n  \"version\": 1,\n  \"entries\": [\n    { \"id\": \"a\", \"command\": \"x\" },\n  ]\n}\n"
	file.raw(broken)
	d.step("a broken file is named with its line and stays as it is", `async()=>{
		lab.save();
		const said=await lab.wait('the reason',lab.trouble);
		lab.form().querySelector('[data-run-trouble] button').click();
		await lab.wait('the file',()=>csState().openTabs[csState().activeTabIndex].path.endsWith('run.json')&&csState().openTabs[csState().activeTabIndex].view);
		const {state}=csState().openTabs[csState().activeTabIndex].view;
		const line=await lab.wait('the line',()=>{const v=csState().openTabs[csState().activeTabIndex].view.state;const n=v.doc.lineAt(v.selection.main.head).number;return n>1?n:0;});
		return {ok:/5/.test(said)&&line===5,said,line};
	}`)
	if text, writes := file.read(); text != broken || writes != before {
		t.Fatalf("a broken file was written: %s", text)
	}
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioRunNewsBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t)
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	const start = `async()=>{
		lab.focus();lab.start().click();
		await lab.wait('the output',()=>lab.text()==='ready'&&csInner('activeRuns')().length===1);
		await lab.pause(100);
		return {ok:true};
	}`
	finish := func(state string, exit int, code string) func() {
		return func() {
			d.runs.change(func(run *csRun) { d.runs.finish(run, state, exit, code) })
		}
	}

	d.step("a program runs", start)
	d.comeBack(finish("exited", 3, ""))
	d.step("what ended meanwhile is said, and the dot stays until somebody looks", `async()=>{
		const notice=await lab.wait('the notice',()=>document.querySelector('.cs-notice'));
		const got={text:notice.innerText,dot:lab.dot(),names:lab.names()};
		lab.button('.cs-notice','codeStudio.runLook','Show').click();
		await lab.wait('the output',()=>lab.text()==='ready'&&lab.below());
		return {ok:/main\.go/.test(got.text)&&/3/.test(got.text)&&got.dot&&!lab.dot(),...got,after:lab.dot()};
	}`)
	d.comeBack(func() {})
	d.step("once", `async()=>{await lab.wait('the list',()=>lab.names().length===2);await lab.pause(400);return {ok:!document.querySelector('.cs-notice')&&!lab.dot()};}`)

	// Behind another window for a minute.
	d.step("a program runs behind another window", start)
	d.runs.change(func(run *csRun) { run.StartedAt = time.Now().Add(-time.Minute) })
	d.step("nobody looks", `async()=>{
		await lab.wait('the time',()=>csInner('runsNow')()-Date.parse(csInner('activeRuns')()[0].started_at)>50000);
		csState().context.isActive=()=>false;
		return {ok:!document.querySelector('.vd-toast')};
	}`)
	finish("exited", 0, "")()
	d.step("the desktop says it once, and a click leads to it", `async()=>{
		const toast=await lab.wait('the notification',()=>document.querySelector('.vd-toast'));
		await lab.pause(300);
		const got={count:document.querySelectorAll('.vd-toast').length,text:toast.innerText};
		csState().context.isActive=()=>true;
		await lab.command('new-terminal');
		await lab.wait('the shell',()=>!lab.run());
		toast.querySelector('.vd-toast-title, strong, div').click();
		await lab.wait('the run',()=>lab.below()&&!document.querySelector('.vd-toast'));
		return {ok:got.count===1&&/main\.go/.test(got.text),...got};
	}`)
	d.step("a short program is worth no notification", `async()=>{
		csState().context.isActive=()=>false;
		lab.start().click();
		await lab.wait('the output',()=>lab.text()==='ready'&&csInner('activeRuns')().length===1);
		return {ok:true};
	}`)
	finish("exited", 1, "")()
	d.step("but the dot says that it has failed", `async()=>{
		await lab.wait('the dot',lab.dot);await lab.pause(300);
		const quiet=!document.querySelector('.vd-toast');
		csState().context.isActive=()=>true;lab.focus();
		await lab.wait('the look',()=>!lab.dot());
		return {ok:quiet};
	}`)

	crash := "Traceback (most recent call last):\r\n  File \"/workspace/src/util/helpers.py\", line 2, in add\r\n    return a + b\r\nTypeError: unsupported operand\r\n"
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: crash}, {End: true, Exit: 1}}})
	d.step("what a failed program says about a file is a problem, and its message leads there", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		lab.start().click();
		await lab.wait('its end',()=>lab.below()&&csState().problems.length);
		await lab.command('panel-problems');
		const row=await lab.wait('the problem',()=>[...csRoot().querySelectorAll('.cs-problem-message')].find(e=>e.textContent.includes('unsupported operand')));
		const source=row.parentElement.querySelector('.cs-problem-source').textContent;
		row.dispatchEvent(new MouseEvent('click',{bubbles:true}));
		await lab.wait('the place',()=>{const tab=csState().openTabs[csState().activeTabIndex];return tab.path==='/workspace/src/util/helpers.py'&&tab.view&&tab.view.state.doc.lineAt(tab.view.state.selection.main.head).number===2;});
		return {ok:/main\.go/.test(source),source};
	}`)
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: crash}}})
	d.step("the next start takes it away, and a program that goes on has none", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		lab.start().click();
		await lab.wait('the output',()=>csInner('activeRuns')().length===1);
		await lab.wait('its output',()=>/TypeError/.test(lab.text())&&!csState().problems.length);
		await lab.pause(400);
		return {ok:!csState().problems.length};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// What other parts do for a run: Aura fixes it, the preview shows its page, the tools install its packages. They have their own
// tests; here stand-ins take their place and say what they were asked for.
func TestCodeStudioRunHelpBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Demo","command":"demo","preview":"open","env":{"TOKEN":"not-for-aura"}}`)
	d.runs.program("demo", csProgram{Steps: []csStep{{Out: "main.go:3: broken\r\n"}, {End: true, Exit: 3}}})
	d.step("Aura is offered a run that has failed", `async()=>{
		window.help={asked:[],opened:[],ports:[],bars:[]};
		csInner('(f=>{askAura=f;})')(a=>{help.asked.push(a);return true;});
		csInner('(f=>{openPort=f;})')((...a)=>{help.opened.push(JSON.stringify(a));});
		csInner('(f=>{portsOfRun=f;})')(()=>help.ports);
		await lab.choose('demo');
		lab.start().click();
		(await lab.wait('the question',lab.ask)).querySelector('[data-run-agree]').click();
		await lab.wait('its end',lab.below);
		help.fix=()=>lab.run().screen.pane.querySelector('[data-run-action="fix"]');
		// The last words are perhaps not drawn yet, and nobody asks twice.
		help.fix().click();help.fix().click();
		await lab.wait('the task',()=>help.asked.length);
		const [task]=help.asked,said=JSON.stringify(task);
		return {ok:help.asked.length===1&&task.mode==='agent'&&task.send&&task.attachments[0].text.includes('main.go:3: broken')&&/3/.test(said)&&!said.includes('not-for-aura'),task};
	}`)
	d.step("while she is there", `async()=>{
		const info=csState().containerInfo,before=info.ai;
		info.ai={agent_enabled:false};csInner('emit')('ai',{kind:'state'});
		const off=!help.fix()&&!!lab.run().screen.pane.querySelector('[data-run-action="again"]');
		info.ai=before;csInner('emit')('ai',{kind:'state'});
		return {ok:off&&!!help.fix()};
	}`)

	d.runs.program("demo", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.step("the page of a program is opened once for each start", `async()=>{
		const start=async()=>{
			const before=csInner('activeRuns')()[0]?.id;
			await lab.wait('the button',()=>!lab.start().disabled);
			lab.start().click();
			await lab.wait('the output',()=>lab.text()==='ready'&&csInner('activeRuns')().length===1&&csInner('activeRuns')()[0].id!==before);
			const early=help.opened.length;
			help.ports=[5173,9000];csInner('emit')('ports',{});csInner('emit')('ports',{});
			const opened=help.opened.length-early;
			help.ports=[];
			return opened;
		};
		const first=await start(),second=await start();
		return {ok:first===1&&second===1&&help.opened[0]==='[5173,{"target":"preview"}]',first,second,opened:help.opened};
	}`)

	d.step("missing packages are offered in the place of the run, which starts after that", `async()=>{
		csInner('(f=>{canSetUpTools=()=>true;showMissing=f;})')((host,what)=>{help.bars.push(what);host.textContent='packages';return ()=>{host.textContent='';};});
		CodeStudioToolsModel.missingPackages=()=>'node';
		await csInner('stopAllRuns')();
		await lab.wait('the button',()=>!lab.start().disabled&&!csInner('activeRuns')().length);
		lab.start().click();
		await lab.wait('the offer',()=>help.bars.length); // an offer has a "then" and must not be awaited
		const {packages,then}=help.bars[0];
		const waiting=!csInner('activeRuns')().length&&!!lab.names()[0];
		then({without:false});
		await lab.wait('the output',()=>csInner('activeRuns')().length===1&&lab.text()==='ready');
		return {ok:packages==='node'&&waiting&&help.bars.length===1,packages,waiting,bars:help.bars.length};
	}`)
	if got := len(d.runs.commands()); got != 4 {
		t.Fatalf("started %d times: %q", got, d.runs.commands())
	}
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// A project that another program has made while the studio was open: no change on the page tells of it.
func TestCodeStudioProjectMadeElsewhereBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t)
	made := func(files map[string]string) {
		d.backend.mu.Lock()
		defer d.backend.mu.Unlock()
		for file, text := range files {
			d.backend.put("/workspace/"+file, text)
		}
	}
	made(map[string]string{
		"far/away/package.json": `{"name":"away","type":"module","dependencies":{"left-pad":"1.3.0"}}`,
		"far/away/lib/more.js":  "export const more = 1;\n",
		"far/away/lib/main.js":  "import pad from \"left-pad\";\nconsole.log(pad(\"7\", 3));\n",
	})
	d.step("a file of it is started, and its packages are missing", `async()=>{
		await CodeStudioApp.openFile('/workspace/far/away/lib/main.js',true);
		const known=csInner('studioProjects')().some(p=>p.dir==='far/away');
		csInner('runCurrentFile')();
		const bar=await lab.wait('the bar',()=>csRoot().querySelector('.cs-missing'));
		return {ok:!known&&csInner('studioProjects')().some(p=>p.dir==='far/away')&&bar.innerText.includes('npm install'),known,bar:bar.innerText};
	}`)

	d.step("what was typed into another file of it is saved before, too", `async()=>{
		await CodeStudioApp.openFile('/workspace/far/away/lib/more.js',true);
		const more=csState().openTabs.find(tab=>tab.path.endsWith('/more.js')),view=csInner('focusedEditorView')(more);
		view.dispatch({changes:{from:0,insert:'// new\n'}});
		await CodeStudioApp.openFile('/workspace/far/away/lib/main.js',true);
		const typed=more.modified;
		csInner('runCurrentFile')();
		await lab.wait('the save',()=>!more.modified);
		return {ok:typed,typed};
	}`)
	d.backend.mu.Lock()
	if text := d.backend.files["/workspace/far/away/lib/more.js"]; !strings.HasPrefix(text, "// new\n") {
		t.Errorf("the other file on disk: %q", text)
	}
	d.backend.mu.Unlock()

	made(map[string]string{"near/package.json": `{"name":"near","scripts":{"dev":"node dev.js"}}`})
	d.step("the menu shows a new folder while it is open", `async()=>{
		const button=csDeck().querySelector('[data-run-entry]');
		button.click();
		const menu=await lab.wait('the menu',lab.menu);
		const before=menu.innerText.includes('npm run dev');
		await lab.wait('its entry',()=>lab.menu().innerText.includes('npm run dev'));
		return {ok:!before,before};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
