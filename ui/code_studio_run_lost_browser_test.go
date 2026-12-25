package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What the page says and does when an answer of the server is lost, and when something of a program is left after its end, in a
// real browser. How the own start is recognised: lost-answer.test.cjs. What counts as left: run-model.test.cjs.

const codeStudioRunLostLab = `()=>{
	Object.assign(lab,{
		says:(key,english,params)=>csInner('tr')(key,english,params),
		notice:()=>{const n=csRoot().querySelector('.cs-notice-text');return n?n.innerText.replace(/\\s*\\n+\\s*/g,' | '):'';},
		going:()=>csInner('activeRuns')().length,
		shown:()=>csInner('shownRun')(),
		note:()=>{const n=[...csRoot().querySelectorAll('[data-run-note]')].find(csShown);return n?n.querySelector('.cs-terminal-note-text').textContent:'';},
		act:id=>[...csRoot().querySelectorAll('[data-run-note] [data-run-action="'+id+'"]')].find(csShown),
		// Allows the entry the first time.
		go:async()=>{lab.start().click();await lab.pause(150);if(lab.ask()){lab.ask().querySelector('[data-run-agree]').click();await lab.closed();}}
	});
	return true;
}`

func TestCodeStudioRunLostAnswerBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Server","command":"serve a"}`)
	d.runs.program("serve", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.page.MustEval(codeStudioRunLostLab)

	d.step("the entry is chosen", `async()=>{await lab.choose('serve a');await lab.wait('the button',()=>!lab.start().disabled);return {ok:true};}`)
	d.runs.lose("POST /runs")
	d.step("a start whose answer is lost runs, and nobody says that it does not", `async()=>{
		await lab.go();
		await lab.wait('the run',()=>lab.shown()&&lab.shown().state==='running'&&!lab.start().disabled);
		const rows=lab.names().filter(name=>name.startsWith('Server')),times=lab.says('codeStudio.runTimes','{{name}} was started {{count}} times',{name:'Server',count:lab.going()});
		return {ok:lab.going()===rows.length&&(lab.going()===1?!lab.notice():lab.notice().startsWith(times)),rows,going:lab.going(),notice:lab.notice()};
	}`)
	t.Logf("the browser has sent the start %d times", len(d.runs.commands()))
	d.step("one that was started twice ends with one click", `async()=>{
		const stop=csRoot().querySelector('[data-notice-action="stop-twin"]');
		if(stop)stop.click();
		await lab.wait('one of them',()=>lab.going()===1);
		return {ok:lab.shown().state==='running',runs:lab.runs()};
	}`)
	d.runs.lose("POST /runs/")
	d.step("a stop whose answer is lost has stopped it", `async()=>{
		lab.halt().click();
		await lab.wait('the end',()=>lab.going()===0);
		await lab.pause(300);
		return {ok:!lab.notice(),notice:lab.notice(),runs:lab.runs()};
	}`)

	d.runs.mu.Lock()
	d.runs.knows = true
	d.runs.mu.Unlock()
	before := len(d.runs.commands())
	d.runs.lose("POST /runs")
	d.step("a server that knows the request starts it once", `async()=>{
		await lab.go();
		await lab.wait('the run',()=>lab.shown()&&lab.shown().state==='running'&&!lab.start().disabled);
		return {ok:lab.going()===1&&!lab.notice(),going:lab.going(),notice:lab.notice()};
	}`)
	if got := len(d.runs.commands()) - before; got != 1 {
		t.Fatalf("started %d programs", got)
	}
	d.step("and it is stopped", `async()=>{lab.halt().click();await lab.wait('the end',()=>lab.going()===0);return {ok:true};}`)

	d.runs.setSilent(true)
	d.step("while nobody answers, nobody claims to know", `async()=>{
		await lab.go();
		await lab.wait('the notice',()=>lab.notice().startsWith(lab.says('codeStudio.runStartUnknown','Whether {{name}} was started is not known',{name:'Server'})));
		return {ok:!lab.names().some(name=>name.includes('Server')&&name!=='Server'),notice:lab.notice(),names:lab.names()};
	}`)
	d.runs.setSilent(false)
	d.step("then the page looks, and says what is true", `async()=>{
		csInner('refreshRuns')();
		await lab.wait('the answer',()=>lab.notice().startsWith(lab.says('codeStudio.runNotStartedNamed','{{name}} was not started',{name:'Server'})));
		return {ok:lab.going()===0,notice:lab.notice()};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioRunRestBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Server","command":"serve a"}`)
	left := &csLeft{Count: 3, Why: "root"}
	d.runs.program("serve", csProgram{Steps: []csStep{{Out: "ready\r\n"}}, Left: left})
	d.page.MustEval(codeStudioRunLostLab)
	starts := func(name string, want int) {
		t.Helper()
		if got := len(d.runs.commands()); got != want {
			t.Fatalf("%s: %d starts, want %d", name, got, want)
		}
	}

	d.step("a server runs", `async()=>{await lab.choose('serve a');await lab.go();await lab.wait('the run',()=>lab.going()===1&&!lab.start().disabled);lab.focus();return {ok:true};}`)
	d.key(input.F5)
	held := `async()=>{
		await lab.wait('the note',()=>lab.act('anyway')&&!lab.start().disabled);
		const says=lab.says('codeStudio.runHeld','Not started again');
		return {ok:lab.going()===0&&lab.note().startsWith(says)&&!lab.act('again'),note:lab.note(),runs:lab.runs()};
	}`
	d.step("a restart waits when something of the last one is left", held)
	starts("held", 1)
	d.step("the editor has the keyboard", `()=>{lab.focus();return {ok:true};}`)
	d.key(input.F5)
	d.step("F5 alone does not start it either", held)
	starts("held once more", 1)
	d.page.MustSetViewport(390, 660, 1, false)
	d.step("on a phone the way on can be seen whole", `async()=>{
		await lab.pause(400);
		const button=lab.act('anyway'),screen=button.closest('.cs-run-screen'),at=button.getBoundingClientRect(),room=screen.getBoundingClientRect();
		return {ok:!csShown(screen.querySelector('.cs-run-head'))&&at.height>20&&at.top>=room.top&&at.bottom<=room.bottom,at:[at.top,at.bottom],room:[room.top,room.bottom]};
	}`)
	d.page.MustSetViewport(1440, 920, 1, false)
	d.step("and back", `async()=>{await lab.pause(400);return {ok:!!lab.act('anyway')};}`)
	d.step("a click does, and the row of the rest stays", `async()=>{
		lab.act('anyway').click();
		await lab.wait('the run',()=>lab.going()===1&&lab.shown()?.state==='running');
		return {ok:lab.runs().length===2,runs:lab.runs()};
	}`)
	starts("anyway", 2)
	d.step("the end of all ended ones leaves it too", `async()=>{await csInner('removeEndedRuns')();await lab.pause(200);return {ok:lab.runs().length===2,runs:lab.runs()};}`)

	left.CanEnd = true
	d.step("where the server can end the rest, that is a button", `async()=>{
		lab.halt().click();
		const button=await lab.wait('the button',()=>lab.act('end-rest'));
		const both=!!lab.act('anyway');
		button.click();
		await lab.wait('the end of the rest',()=>lab.act('again'));
		return {ok:both&&lab.going()===0,note:lab.note()};
	}`)

	d.runs.program("serve", csProgram{Steps: []csStep{{Out: "ready\r\n", Lost: "connection_lost"}}})
	d.step("a run nobody knows the end of", `async()=>{
		lab.act('again').click();
		await lab.wait('its end',()=>lab.runs().includes('Server lost')&&!lab.start().disabled);
		lab.focus();
		return {ok:true};
	}`)
	starts("lost", 3)
	d.key(input.F5)
	d.step("keeps its row, and nothing starts beside it without a click", held)
	starts("held for the lost one", 3)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
