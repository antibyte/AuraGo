package ui

import (
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The keyboard belongs to the user, also beside a page that wants it. Clicks and keys are real ones. Who may have it when:
// port-model.test.cjs.
func TestCodeStudioPortKeyboardBrowser(t *testing.T) {
	d, pages := newCodeStudioPorts(t)
	pages.set("localhost", "")
	d.runs.program("go run", csProgram{Steps: []csStep{{Port: 8080}}})
	d.step("a page is open", `async()=>{
		lab.start().click();
		await lab.wait('the port',()=>/8080/.test(lab.status()));
		csInner('openPort')(8080,{path:'/admin'});await lab.ready();
		window.portBlurs=0;window.addEventListener('blur',event=>{if(event.target===window)portBlurs++;},true);
		return {ok:true};
	}`)
	keys := func() string {
		text := ""
		pages.mu.Lock()
		defer pages.mu.Unlock()
		for _, entry := range pages.seen {
			if key, found := strings.CutPrefix(entry, "key "); found {
				key, _, _ = strings.Cut(key, "&")
				text += key
			}
		}
		return text
	}
	read := func(want string) {
		t.Helper()
		d.arrives(t, "the keys "+want, func() bool { return keys() == want }, func() string {
			return keys() + d.page.MustEval(`()=>' and in AuraGo '+csState().openTabs[0].view.state.doc.toString().slice(0,80)+', grabs '+lab.grabs()+', '+lab.stage()+' '+document.activeElement.className`).Str()
		})
	}
	inPage := func() {
		t.Helper()
		d.page.MustEval(`()=>lab.mouse(true)`)
		d.click(`lab.frame()`, 200, 200)
		// The next key can be faster than the browser, which first tells the desktop. No hand is.
		if !d.page.MustEval(`()=>csWait(()=>document.activeElement===lab.frame(),8000).then(()=>true,()=>false)`).Bool() {
			t.Fatalf("a click into the page has not left the keyboard there: %s", d.page.MustEval(`()=>'grabs '+lab.grabs()+', '+lab.stage()+' '+lab.card()`).Str())
		}
	}
	inEditor := func() {
		d.page.MustEval(`()=>lab.mouse(false)`)
		d.click(`csRoot().querySelector('.cm-content')`, 60, 8)
	}

	// The user goes back and forth as he likes, also right after a load.
	for range 3 {
		inPage()
		d.page.Keyboard.MustType(input.KeyA)
		inEditor()
		d.page.Keyboard.MustType(input.KeyB)
	}
	read("aaa")
	// In a busy desktop the mouse has left the page before anybody can look who has the keyboard.
	d.page.MustEval(`()=>window.addEventListener('blur',()=>lab.mouse(false),{once:true})`)
	inPage()
	d.page.Keyboard.MustType(input.KeyA)
	read("aaaa")
	inEditor()
	d.step("a click into the page and back is nothing to be guarded against", `()=>{
		const text=csState().openTabs[0].view.state.doc.toString();
		return {ok:lab.grabs()===0&&lab.stage()==='ready'&&!lab.card()&&(text.match(/b/g)||[]).length>=3,grabs:lab.grabs()};
	}`)
	d.step("while somebody types and the mouse rests over the page, a pane tells when it moves", `async()=>{
		lab.mouse(true);csState().openTabs[0].view.focus();return {ok:!lab.get('.cs-port-pane')};
	}`)
	d.page.Keyboard.MustType(input.KeyB)
	d.step("it is gone with the first move", `async()=>{
		const pane=lab.get('.cs-port-pane'),move=x=>pane.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:x,clientY:300}));
		move(1000);const there=pane.isConnected;move(1001);
		return {ok:there&&!pane.isConnected,there};
	}`)

	// A browser lets the page take it only for five seconds after a click into it.
	grab := func(name, place, stays string) {
		t.Helper()
		for try := 0; ; try++ {
			inPage()
			d.page.MustEval(`async place=>{
				lab.mouse(false);window.portPlace=(0,eval)(place);portPlace.focus();await csWait(()=>document.activeElement===portPlace,3000);
				if('selectionStart' in portPlace&&portPlace.value)portPlace.setSelectionRange(2,3);
				window.portBlurs=0;lab.page('take');await lab.pause(400);
			}`, place)
			if d.page.MustEval(`()=>portBlurs>0`).Bool() {
				break
			}
			if try == 5 {
				t.Fatalf("%s: the browser has not let the page take the keyboard", name)
			}
		}
		d.step(name, stays)
	}
	silent := `()=>({ok:document.activeElement===portPlace&&lab.grabs()===1&&lab.stage()==='ready'&&!lab.card()&&!lab.line()&&!document.querySelector('.cs-notice'),grabs:lab.grabs(),at:document.activeElement.className})`
	grab("the first time it only comes back, without a word", `lab.get('[data-port-path]')`, silent)
	d.step("to the place and the selection, in a field that selects everything", `()=>({ok:portPlace.selectionStart===2&&portPlace.selectionEnd===3,at:[portPlace.selectionStart,portPlace.selectionEnd]})`)
	d.page.Keyboard.MustType(input.KeyX)
	d.step("the next key arrives there", `()=>({ok:portPlace.value==='/axmin',value:portPlace.value})`)

	held := `()=>({ok:document.activeElement===portPlace&&lab.stage()==='error'&&!lab.frames().length&&lab.steps().join()==='show,tab'&&lab.card().includes(csInner('tr')('codeStudio.portKeyboardTitle','The page tried to take the keyboard')),card:lab.card(),steps:lab.steps(),at:document.activeElement.className})`
	grab("the second time the page goes", `csRoot().querySelector('.cm-content')`, held)
	d.page.Keyboard.MustType(input.KeyC)
	opened := pages.count("POST")
	pages.restart()
	d.step("nothing but a click brings it back", `async()=>{
		csInner('followPorts')(undefined,true);csInner('lookForAllPorts')();await lab.pause(2600);
		return {ok:!lab.frames().length&&lab.stage()==='error'&&csState().openTabs[0].view.state.doc.toString().includes('c')};
	}`)
	d.count(t, "addresses for a page that was sent away", pages.count("POST")-opened, 0)
	d.click(`lab.get('[data-port-stage] [data-port-step="show"]')`)
	d.step("a click does", `async()=>{await lab.ready();return {ok:lab.grabs()===0};}`)

	// The count has begun anew. In every other place it is the same.
	d.step("a terminal has the keyboard", `()=>{csInner('switchTerminalSession')(csState().activeTerminalSession||0);return {ok:true};}`)
	grab("in a terminal", `lab.session().term.textarea`, silent)
	d.step("a dialog is open", `async()=>{CodeStudioApp.command('port-open');await lab.wait('the dialog',()=>document.querySelector('.cs-modal input'));document.querySelector('.cs-modal input').value='';return {ok:true};}`)
	d.step("in a dialog", `async()=>{
		// Nobody can click into the page behind it, but the click before still counts for the browser.
		window.portPlace=document.querySelector('.cs-modal input');portPlace.focus();window.portBlurs=0;lab.page('take');await lab.pause(400);
		return {ok:document.activeElement===portPlace&&(portBlurs===0||lab.stage()==='error'),blurs:portBlurs,stage:lab.stage()};
	}`)
	if got := keys(); got != "aaaa" {
		t.Fatalf("the page has read %q", got)
	}
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
