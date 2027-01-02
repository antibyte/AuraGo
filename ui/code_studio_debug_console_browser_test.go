package ui

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The debug console in a real browser, with programs made by debug-console.fixture.cjs: how the window stays usable while a
// program writes, what an expression does and when, what Aura gets to see of a stop, and what a paused server looks like. How
// lines, colours and gaps come about: debug-ansi.test.cjs, debug-console-model.test.cjs, debug-explain-model.test.cjs.

const codeStudioDebugConsoleLab = `()=>{
	const lines=()=>[...csRoot().querySelectorAll('.cs-debug-line')];
	const text=line=>[...line.querySelectorAll('.cs-debug-words,.cs-debug-row')].map(e=>e.textContent).join(' ').trim();
	Object.assign(lab,{
		lines,texts:()=>lines().map(text),
		says:async words=>{await lab.wait('"'+words+'" in the console, the end is '+lab.texts().slice(-4).join(' / ').slice(0,400),()=>lab.texts().some(line=>line.includes(words)));return {ok:true};},
		field:()=>lab.get('.cs-debug-entry textarea'),
		choices:()=>lab.all('.cs-debug-choices:not([hidden]) .cs-row-label').map(e=>e.textContent),
		result:words=>[...csRoot().querySelectorAll('.cs-debug-line.is-result')].findLast(line=>text(line).includes(words)),
		console:()=>{lab.command('debug-console-show');return lab.wait('the console',()=>csShown(lab.get('.cs-debug-console')));},
		posts:[]
	});
	const real=window.fetch;
	window.fetch=(url,options)=>{if(options?.method&&options.method!=='GET')lab.posts.push(options.method+' '+url);return real(url,options);};
	return true;
}`

func newCodeStudioDebugConsole(t *testing.T, made ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	names := make([]string, 0, len(made))
	for _, options := range made {
		names = append(names, madeCodeStudioDebugBy(t, "debug-console.fixture.cjs", options))
	}
	d, fake := newCodeStudioDebug(t, names...)
	d.page.MustEval(codeStudioDebugViewLab)
	d.page.MustEval(codeStudioDebugConsoleLab)
	d.step("a program with a breakpoint in another file", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		return {ok:true};
	}`)
	return d, fake
}

// evaluated returns what was sent as typed into the console.
func (f *fakeCodeStudioDAP) evaluated(t *testing.T) []string {
	t.Helper()
	var typed []string
	for _, request := range f.requests("evaluate") {
		var asked struct{ Expression, Context string }
		if err := json.Unmarshal(request.Arguments, &asked); err != nil {
			t.Fatal(err)
		}
		if asked.Context == "repl" {
			typed = append(typed, asked.Expression)
		}
	}
	return typed
}

func (d codeStudioDockTest) writes(t *testing.T, text string) {
	t.Helper()
	if err := d.page.InsertText(text); err != nil {
		t.Fatal(err)
	}
}

// codeStudioDebugOdd is what a program can write to make trouble. Only its colours may do anything.
func codeStudioDebugOdd() string {
	const esc = "\x1b"
	output := []any{
		esc + "[1;32mready" + esc + "[0m on http://localhost:8080\n",
		"bad " + esc + "]52;c;aHVudGVyMg==\x07clip " + esc + "]8;;https://evil.example/\x07link" + esc + "]8;;\x07 " + esc + "[2J" + esc + "[Hcursor " + esc + "]0;my title\x07" + esc + "[c<img src=x onerror=\"window.debugHurt=1\"><b>bold</b>\n",
		"turned " + "\u202e" + "gnp.exe\n",
		"half a colour " + esc + "[3", "1mis one\n" + esc + "[0m",
		map[string]any{"category": "stderr", "output": "no cache\n"},
		"10%", "\r60%", "\r100%\n",
		map[string]any{"category": "stdout", "output": "3 satellites\n", "source": map[string]any{"name": "store.go", "path": codeStudioDebugStore}, "line": 31},
	}
	text, _ := json.Marshal(map[string]any{"stops": 3, "output": output})
	return string(text)
}

func TestCodeStudioDebugConsoleBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugConsole(t, `{"stops":1,"flood":100000}`, codeStudioDebugOdd())

	d.step("a program that is about to write 100,000 lines", `async()=>{lab.bug().click();await lab.stops('store.go:44');await lab.says('store.go:44');await lab.open('`+codeStudioDebugMain+`');csInner('focusEditor')();return {ok:lab.layout()==='debug'};}`)
	d.step("the browser measures every key until its letter is on the screen", `()=>{
		lab.keys=[];
		new PerformanceObserver(list=>list.getEntries().forEach(entry=>{if(entry.name==='keydown')lab.keys.push(entry.duration);})).observe({type:'event',durationThreshold:16});
		// Of the keys since the last call, once all letters so far are there. Faster ones than 16 ms are not told.
		lab.times=async(letters,keys)=>{
			const doc=()=>csState().openTabs.find(tab=>tab.path==='`+codeStudioDebugMain+`').view.state.doc.toString();
			await lab.wait('the letters',()=>doc().includes('q'.repeat(letters)));
			await lab.pause(200);
			const told=lab.keys.splice(0),sorted=[...told,...Array(Math.max(0,keys-told.length)).fill(16)].sort((a,b)=>a-b);
			return {middle:sorted[Math.floor(sorted.length/2)],worst:sorted.at(-1)};
		};
		return {ok:!!document.activeElement.closest('.cm-editor')};
	}`)
	types := func() (typed int) {
		for typed < 40 {
			d.key(input.KeyQ)
			typed++
			if d.page.MustEval(`()=>!!lab.program().end`).Bool() {
				break
			}
		}
		return typed
	}
	// This catches a console that blocks the editor, not how often it draws. Runners differ (48 to 128 ms in the middle for the
	// same code), so the keys while it writes are judged against the same keys while the program stands.
	rest := types()
	d.step("the editor answers while the program stands", fmt.Sprintf(`async()=>{lab.rest=await lab.times(%[1]d,%[1]d);return {ok:true};}`, rest))
	d.key(input.F5)
	typed := types()
	d.step("the editor answers while it writes", fmt.Sprintf(`async()=>{
		const flood=lab.flood=await lab.times(%d,%d);
		return {ok:flood.middle<Math.max(160,3*lab.rest.middle)&&flood.worst<500,rest:lab.rest,flood};
	}`, rest+typed, typed))
	t.Logf("%d keys, median/worst: %s", typed, d.page.MustEval(`()=>[lab.rest,lab.flood].map(times=>times.middle+'/'+times.worst+' ms').join(' at rest, ')+' while it writes'`).Str())
	d.step("it ends as if nobody had read along, and the gap has its number", `async()=>{
		await csWait(()=>lab.program().end,60000);
		await lab.console();
		await lab.says('line 100000 of the flood');
		await lab.wait('all lines',()=>!lab.get('.cs-debug-block.is-waiting'));
		const {book}=csInner('shownDebugPage')(),gone=lab.get('.cs-debug-console-gone').textContent,numbers=lab.texts().map(line=>/^line (\d+) of/.exec(line)).filter(Boolean).map(found=>+found[1]);
		return {ok:lab.program().end.kind==='exit'&&lab.lines().length<=5000&&book.dropped>=95000&&gone===lab.tr('codeStudio.debugLeftOut','{{count}} lines were left out',{count:csInner('formatNumber')(book.dropped)})
			&&numbers.at(-1)===100000&&numbers.every((n,i)=>!i||n===numbers[i-1]+1),end:lab.program().end.kind,lines:lab.lines().length,dropped:book.dropped,gone,first:numbers[0]};
	}`)

	d.step("the next program", `async()=>{const before=lab.program();await lab.open('`+codeStudioDebugMain+`');lab.bug().click();await lab.wait('another program, there is '+lab.question(),()=>lab.program()!==before);await lab.stops('store.go:44');await lab.says('3 satellites');return {ok:!!lab.get('.cs-debug-line.is-start')};}`)
	d.step("what it writes is text, and only colours come from it", `()=>{
		const texts=lab.texts(),has=words=>texts.includes(words),view=lab.get('.cs-debug-console');
		const line=words=>lab.lines().find(l=>l.textContent.includes(words)),odd=line('bad clip');
		return {ok:has('bad clip link cursor <img src=x onerror="window.debugHurt=1"><b>bold</b>')&&!odd.querySelector('img,b,a')&&!window.debugHurt&&!document.title.includes('my title')&&dockClip.writes===0
			&&!view.textContent.includes(String.fromCharCode(27))&&line('ready on').querySelector('.is-bold.is-color-2')?.textContent==='ready'&&line('half a colour').querySelector('.is-color-1')?.textContent==='is one'
			&&has('100%')&&!texts.some(text=>text.includes('60%'))&&line('no cache').matches('.is-stderr')&&line('3 satellites').querySelector('.cs-debug-place').textContent==='store.go:31'
			&&line('gnp.exe').querySelector('.cs-sign')?.title.startsWith('U+202E')&&!view.textContent.includes(String.fromCharCode(0x202e))
			&&[...view.querySelectorAll('a[href]')].length===0,texts:texts.slice(-9)};
	}`)

	d.step("somebody types", `()=>{lab.field().focus();return {ok:!lab.field().readOnly};}`)
	d.writes(t, "sa")
	d.step("names are suggested", `async()=>{await lab.wait('the names',()=>lab.choices().includes('sat'));return {ok:true};}`)
	d.key(input.Tab)
	d.step("Tab takes one", `()=>({ok:lab.field().value==='sat'&&!lab.choices().length,value:lab.field().value})`)
	if typed := fake.evaluated(t); len(typed) != 0 {
		t.Fatalf("before Enter nothing is evaluated, but %q was", typed)
	}
	before := len(fake.requests("variables"))
	d.key(input.Enter)
	d.step("Enter evaluates it, and its parts can be opened", `async()=>{
		await lab.wait('the value',()=>lab.result('store.Satellite'));
		const row=lab.result('store.Satellite').querySelector('.cs-debug-row');
		row.click();
		await lab.wait('its parts',()=>/Altitude\s*535/.test(lab.result('store.Satellite').textContent));
		return {ok:!lab.field().value&&row.getAttribute('aria-expanded')==='true'};
	}`)
	d.arrives(t, "the values are read again, because an expression can change them", func() bool { return len(fake.requests("variables")) >= before+2 }, func() string { return fmt.Sprint(len(fake.requests("variables")) - before) })
	d.writes(t, "name")
	d.key(input.ShiftLeft, input.Enter)
	d.writes(t, `+ "!"`)
	d.key(input.Enter)
	d.step("Shift+Enter makes a second line", `()=>lab.says('"hubble!"')`)
	d.writes(t, "apiToken")
	d.step("suggestions are open", `async()=>{await lab.wait('the names',()=>lab.get('.cs-debug-entry textarea').value==='apiToken');await lab.pause(300);return {ok:true};}`)
	d.key(input.Enter)
	d.step("Enter takes none of them, and what looks like a password is covered here too", `async()=>{await lab.wait('the value',()=>lab.result('•'));return {ok:!csRoot().outerHTML.includes('sk-live')};}`)
	if typed := fake.evaluated(t); strings.Join(typed, "|") != "sat|name\n+ \"!\"|apiToken" {
		t.Fatalf("evaluated: %q", typed)
	}
	d.key(input.ArrowUp)
	d.key(input.ArrowUp)
	d.step("Up goes back through what was evaluated", `()=>({ok:lab.field().value==='name\n+ "!"',value:lab.field().value})`)
	d.key(input.ArrowUp)
	d.step("in several lines it first goes up in them", `()=>({ok:lab.field().value==='name\n+ "!"'&&lab.field().selectionStart<=4,at:lab.field().selectionStart})`)
	d.key(input.ArrowUp)
	d.key(input.ArrowDown)
	d.key(input.ArrowDown)
	d.key(input.ArrowDown)
	d.key(input.ArrowDown)
	d.step("and Down comes back to the empty field", `()=>({ok:!lab.field().value,value:lab.field().value})`)

	d.key(input.F10)
	d.step("after a step what was opened is only text", `async()=>{
		await lab.wait('the second stop',()=>lab.program().stops===2&&lab.program().stopped?.frame);
		const orbit=()=>[...lab.result('store.Satellite').querySelectorAll('.cs-debug-row')].find(row=>row.textContent.startsWith('Orbit'));
		await lab.wait('the old value',()=>!orbit().hasAttribute('aria-expanded'));
		return {ok:lab.result('store.Satellite').textContent.includes('535')&&orbit().title.endsWith(lab.tr('codeStudio.debugNotOpenable','cannot be opened any more')),title:orbit().title};
	}`)
	// The satellite and its orbit. The Debug view may still be reading the variables of the new stop.
	ofOldValue := func() int {
		count := 0
		for _, request := range fake.requests("variables") {
			if strings.Contains(string(request.Arguments), "1001") || strings.Contains(string(request.Arguments), "1002") {
				count++
			}
		}
		return count
	}
	asked := ofOldValue()
	d.step("and a click on it asks for nothing", `async()=>{for(const row of lab.result('store.Satellite').querySelectorAll('.cs-debug-row'))row.click();await lab.pause(200);lab.field().focus();return {ok:true};}`)
	d.count(t, "questions about an old value", ofOldValue()-asked, 0)

	d.key(input.ControlLeft, input.KeyF)
	d.writes(t, "satell")
	d.step("Ctrl+F filters the console and not the file", `async()=>{
		await lab.wait('the lines, there are '+lab.lines().length,()=>lab.lines().length<8);
		const texts=lab.texts();
		return {ok:texts.length===2&&texts.every(line=>/satell/i.test(line))&&!lab.all('.cs-find-widget').some(csShown),texts};
	}`)
	d.key(input.Escape)
	d.step("everything can be copied, as it is and without its colours", `async()=>{
		await lab.wait('all lines',()=>lab.lines().length>100);
		lab.get('.cs-debug-console-scroll').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:400,clientY:600}));
		const label=lab.tr('codeStudio.copyAll','Copy everything'),item=await lab.wait('the menu',()=>[...document.querySelectorAll('[role="menuitem"]')].find(e=>e.textContent.includes(label)));
		item.click();
		await lab.wait('the copy',()=>dockClip.writes===1);
		return {ok:dockClip.text.includes('ready on http://localhost:8080\n')&&dockClip.text.includes('line 100000 of')&&!dockClip.text.includes(String.fromCharCode(27)),end:dockClip.text.slice(-200)};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugAuraBrowser(t *testing.T) {
	d, _ := newCodeStudioDebugConsole(t, `{"stops":2,"odd":true,"secret":true}`, `{"stops":1,"question":"listening on http://localhost:8080\n"}`)
	d.page.MustEval(auraStreamFixture)
	d.page.MustEval(codeStudioPortLab)

	d.step("a program stops at an error with a password in it", `async()=>{
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.says(lab.tr('codeStudio.debugPausedWhy','Paused in {{place}}: {{reason}}',{place:'store.go:44',reason:'panic: login failed'}));
		const html=document.documentElement.outerHTML;
		return {ok:!html.includes('hunter2')&&!document.title.includes('login'),line:lab.texts().at(-1),leaks:html.match(/.{80}hunter2/g)};
	}`)
	d.step("the explanation is prepared, and nothing is sent", `async()=>{
		lab.posts=[];
		lab.command('debug-explain');
		await lab.wait('the chips',()=>csState().aura.attachments.filter(item=>item.stop).length===4);
		await lab.pause(400);
		const {attachments,draft}=csState().aura;
		lab.task=draft;
		return {ok:!csAura.turns.length&&!lab.posts.some(post=>/chat|agent|checkpoint/.test(post))&&csAura.box().value===draft&&draft.length>20&&!/login|store|hunter2/.test(draft),draft,posts:lab.posts,labels:attachments.map(item=>item.label)};
	}`)
	d.step("each chip shows word for word what would go along", `async()=>{
		lab.chips=[...csView('aura').querySelectorAll('.cs-chip')].filter(chip=>chip.auraItem.item?.stop);
		lab.words={};
		const missing=[];
		for(const chip of lab.chips){
			const {item,text}=chip.auraItem;
			chip.querySelector('.cs-aura-chip-show').click();
			const pop=await lab.wait('what is in it',()=>document.querySelector('.cs-aura-chip-popover'));
			lab.words[text]=pop.querySelector('pre').textContent;
			if(lab.words[text]!==item.text)missing.push(text);
			if(item.left?.length)lab.words[text+' left']=pop.querySelector('.cs-aura-chip-note').textContent;
			csInner('closeOverlays')(csState().windowId);
			await lab.wait('its end',()=>!document.querySelector('.cs-aura-chip-popover'));
		}
		const all=JSON.stringify([lab.words,csState().aura.attachments,document.body.innerHTML]);
		const values=Object.entries(lab.words).find(([,words])=>words.includes('count int = 40'))||[];
		return {ok:lab.chips.length===4&&!missing.length&&!/hunter2|sk-live/.test(all)&&values.length===2&&/apiToken, settings/.test(lab.words[values[0]+' left'])&&/store\.go:44/.test(JSON.stringify(lab.words)),missing,words:lab.words,leaks:(all.match(/.{60}(hunter2|sk-live)/g)||[]).slice(0,4)};
	}`)
	d.step("one is taken out, and the rest goes when the user sends it", `async()=>{
		const [error,code,stack]=lab.chips.map(chip=>chip.auraItem.text);
		lab.chips[0].querySelector('.cs-aura-chip-out').click();
		await lab.wait('three chips',()=>csState().aura.attachments.length===3);
		csView('aura').querySelector('[data-agent-form]').requestSubmit();
		await lab.wait('the message',()=>csAura.turns.length===1);
		const {body}=csAura.turns[0],sent=JSON.stringify(body),{attachments}=body.context;
		csAura.turns[0].end('It has no password.');
		return {ok:body.context.mode==='ask'&&attachments.length===3&&attachments.some(item=>item.text===lab.words[code])&&attachments.some(item=>item.text===lab.words[stack])&&!sent.includes(lab.words[error])&&!/hunter2|sk-live/.test(sent)&&body.message.startsWith(lab.task),message:body.message,sent:sent.slice(0,1500)};
	}`)

	d.step("nobody looks at the window", `()=>{csState().context.isActive=()=>false;csInner('focusEditor')();return {ok:!document.querySelector('.vd-toast')};}`)
	d.key(input.F10)
	d.step("the desktop says where it has stopped, and nothing about why", `async()=>{
		await lab.wait('the second stop',()=>lab.program().stops===2&&lab.program().stopped?.frame);
		const toast=await lab.wait('the notification',()=>document.querySelector('.vd-toast')),text=toast.innerText;
		const title=lab.tr('codeStudio.debugPausedAt','Paused in {{place}}',{place:lab.at()});
		csState().context.isActive=()=>true;
		lab.open('`+codeStudioDebugMain+`');
		await lab.pause(200);
		toast.querySelector('.vd-toast-title, strong, div').click();
		await lab.wait('the line',()=>csState().openTabs.find(tab=>tab.path===csState().activeTab||tab===csInner('activeTab')())?.path==='`+codeStudioDebugStore+`');
		return {ok:text.includes(title)&&!/panic|login|password|hunter2|hubble/.test(text)&&!document.querySelector('.vd-toast'),text};
	}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("it is over", `async()=>{await lab.over();return {ok:true};}`)

	d.step("a server stands still at the debugger", `async()=>{const before=lab.program();await lab.open('`+codeStudioDebugMain+`');lab.bug().click();await lab.wait('another program, there is '+lab.question(),()=>lab.program()!==before);await lab.stops('store.go:44');return {ok:!document.querySelector('.vd-toast')};}`)
	session := d.page.MustEval(`()=>lab.program().id`).Str()
	serves := func(paused bool) {
		d.runs.mu.Lock()
		defer d.runs.mu.Unlock()
		d.runs.debugged = &csDebuggedPort{port: 8080, session: session, paused: paused}
	}
	serves(true)
	d.step("its port is offered like that of a run", `async()=>{await lab.wait('the offer, there is '+lab.status(),()=>/main\.go.*8080/.test(lab.status()));lab.get('.cs-status-ports').click();return {ok:true};}`)
	d.step("its page waits, and the preview says why instead of an error", `async()=>{
		const words=lab.tr('codeStudio.portPaused','The program is paused. The page is waiting.');
		await lab.wait('the line, there is '+lab.line(),()=>lab.line().includes(words));
		await lab.wait('the late answer',()=>csState().portPage.outlasted);
		return {ok:!lab.card()&&!lab.cover()&&lab.line().includes(words)&&!!lab.get('[data-port-continue]'),card:lab.card(),cover:lab.cover(),line:lab.line(),stage:lab.stage()};
	}`)
	serves(false)
	d.step("the way on is beside it, and then the page comes by itself", `async()=>{
		lab.get('[data-port-continue]').click();
		await lab.wait('that it goes on',()=>lab.program().state==='running');
		await lab.ready();
		return {ok:!lab.get('[data-port-continue]')&&!lab.card(),line:lab.line()};
	}`)
	d.key(input.ShiftLeft, input.F5)
	d.runs.mu.Lock()
	d.runs.debugged = nil
	d.runs.mu.Unlock()
	d.step("when it has ended, its page says so", `async()=>{await lab.over();CodeStudioApp.command('showView',['preview']);await lab.wait('the cover',()=>lab.cover());return {ok:true,cover:lab.cover()};}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);const errors=window.fixtureErrors.filter(e=>!/502/.test(e));return {ok:!errors.length,errors};}`)
}
