package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

// What Aura, a model or the server gives is only drawn. A part that cannot be drawn is its own text, and the parts beside it, the
// end of the turn, the next message and a conversation from before are as they always are.
func TestCodeStudioAuraBrokenPartsBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.do(`au.breaks('KAPUTT')`)
	turn := lab.task("Frage mit KAPUTT darin")
	lab.until("the question as it was written", `au.asked().join()==='Frage mit KAPUTT darin'`)
	turn.step("a", "execute_shell", "completed", "command", "echo KAPUTT", nil)
	turn.step("b", "execute_shell", "completed", "command", "go vet", nil)
	turn.say("Davor **fett**.\n\nSiehe [KAPUTT](KAPUTT.md) hier.\n\n```go\nKAPUTT()\n```\n\nDanach **auch**.")
	lab.until("the parts beside it", `[...au.last().querySelectorAll('strong')].map(e=>e.textContent).join()==='fett,auch'`)
	lab.is("the broken parts are their text", `['KAPUTT.md','KAPUTT()'].every(text=>au.last().querySelector('.cs-md').textContent.includes(text))&&au.last().textContent.includes('echo KAPUTT')&&au.last().textContent.includes('go vet')`)
	turn.send(map[string]any{"type": "question_user", "payload": map[string]any{"question_id": "q", "question": "Womit KAPUTT?", "allow_free_text": true, "timeout_seconds": 90,
		"options": []any{map[string]string{"value": "KAPUTT-1", "label": "Eins"}, map[string]string{"value": "zwei", "label": "Zwei"}}}})
	lab.until("the question with both answers in sight", `(q=>q&&q.textContent.includes('Womit KAPUTT?')&&q.textContent.includes('Eins')&&[...q.querySelectorAll('button')].some(b=>b.textContent.includes('Zwei')))(au.last().querySelector('.cs-aura-question'))`)
	lab.shot("1-question")
	lab.click(`[...au.last().querySelectorAll('.cs-aura-question button')].find(b=>b.textContent.includes('Zwei'))`)
	lab.do(`await csWait(()=>!au.aura().running?.turn.parts.some(p=>p.kind==='question'&&p.open),5000).catch(()=>{});`)
	if answers := lab.called("answer "); len(answers) != 1 || !strings.HasSuffix(answers[0], " q zwei") {
		lab.fatal("answers %v", answers)
	}
	turn.done()
	lab.idle()
	lab.is("the turn has its end", `au.turn().status==='done'&&au.last().querySelector('.cs-aura-foot')&&!au.$('.cs-loader')`)

	lab.is("every place was broken", `['link','code','step','option','sum'].filter(name=>!au.broke.has(name)).join()===''`)

	// The next turn is an ordinary one.
	turn = lab.task("Weiter")
	turn.say("Zweite **Antwort**.")
	turn.done()
	lab.idle()
	lab.is("the next message", `au.asked().length===2&&au.last().querySelector('strong').textContent==='Antwort'`)
	lab.do(`await new Promise(r=>setTimeout(r,900))`) // the copy of the session

	// Broken from the first moment: the conversation opens, and so does the list with its name.
	lab.again()
	lab.do(`au.breaks('KAPUTT');au.forget();await csFrame();`)
	id := text(turn.Context["conversation_id"])
	lab.do(`au.open('` + id + `');`)
	lab.until("the stored conversation", `au.asked().join()==='Frage mit KAPUTT darin,Weiter'&&au.$$('strong').map(e=>e.textContent).join()==='fett,auch,Antwort'`)
	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.until("its name in the list", `document.querySelector('.cs-aura-conversations')?.textContent.includes('Frage mit KAPUTT darin')`)
	lab.shot("2-stored")
	lab.is("the places were broken here too", `['link','code','conversation'].filter(name=>!au.broke.has(name)).join()===''`)
	lab.do(`au.mended()`)
	lab.clean()
}

// Texts that would keep the browser busy for seconds are plain text of which the beginning is there, and all of it on request.
func TestCodeStudioAuraLargeAnswersBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.mode("ask")
	fill := func(part string, size int) string { return strings.Repeat(part, size/len(part)+1)[:size] }
	table := "|" + strings.Repeat("a|", 2000) + "\n|" + strings.Repeat("-|", 2000) + "\n" + strings.Repeat("|x|\n", 30)
	for index, one := range []struct{ name, text string }{
		{"tables", strings.Repeat(table+"\n\n", 10)}, {"half calls", "Vorher.\n\n" + fill("<invoke ", 100000)}, {"a line", "Vorher.\n\n" + fill("x", 1000000) + "\n\nNachher."}, {"words", strings.Repeat(fill("y", 3000)+"\n\n", 60)},
	} {
		lab.do(`window.longest=0;window.stood=performance.now();window.beat=setInterval(()=>{const now=performance.now();longest=Math.max(longest,now-stood);stood=now;},10);`)
		turn := lab.task(fmt.Sprintf("Nummer %d", index))
		for at := 0; at < len(one.text); at += 20000 {
			turn.say(one.text[at:min(len(one.text), at+20000)])
		}
		turn.done()
		lab.idle()
		took := lab.page.MustEval(`()=>{clearInterval(beat);return Math.round(longest)}`).Int()
		nodes := lab.page.MustEval(`()=>au.last().querySelectorAll('*').length`).Int()
		t.Logf("%s: %d ms at most, %d elements", one.name, took, nodes)
		// Without the limits it is 3 to 32 seconds and up to 620000 elements; a busy computer needs some room.
		if nodes > 13000 || took > 1500 {
			lab.fatal("%s: the page stood still for %d ms and has %d elements", one.name, took, nodes)
		}
	}
	lab.is("a part of the long line", `(t=>t.length>1000&&t.length<100000)(au.$$('.cs-agent-message.agent')[2].textContent)&&au.$$('.cs-agent-message.agent')[2].textContent.includes('Nachher.')`)
	lab.do(`const more=au.$$('.cs-agent-message.agent')[2].querySelector('.cs-long-more');more.scrollIntoView();await csFrame();`)
	lab.shot("1-more")
	lab.click(`au.$$('.cs-agent-message.agent')[2].querySelector('.cs-long-more')`)
	lab.do(`await csWait(()=>au.$$('.cs-agent-message.agent')[2].querySelector('.cs-long-more').hidden,60000);`)
	lab.is("all of it, sign for sign", `[...au.$$('.cs-agent-message.agent')[2].querySelectorAll('.cs-md-plain')].map(e=>[...e.querySelectorAll(':scope>div')].map(d=>d.textContent).join('')).join('').replace(/[^x]/g,'').length===1000000`)

	// The same from the store of the server.
	lab.do(`await new Promise(r=>setTimeout(r,900));window.longest=0`)
	lab.again()
	started := time.Now()
	lab.until("the conversation", `au.asked().length===4`)
	t.Logf("opened after %v", time.Since(started))
	if nodes := lab.page.MustEval(`()=>au.view().querySelectorAll('*').length`).Int(); nodes > 14000 {
		lab.fatal("%d elements", nodes)
	}
	lab.clean()
}
