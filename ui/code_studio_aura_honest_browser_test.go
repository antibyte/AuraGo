package ui

import (
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What the panel shows is what is there, and what it sends is what it shows.

// Signs that nobody sees are points with a name, and whoever takes such a text hears of it before.
func TestCodeStudioAuraHiddenSignsBrowser(t *testing.T) {
	const turned, narrow = "\u202e", "\u200b"
	lab := newCodeStudioAuraLab(t)
	lab.do(`au.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{au.copied.push(text);},readText:async()=>''}});`)
	lab.mode("ask")
	lab.open(0, "/workspace/go.mod")
	turn := lab.task("Lies pay" + turned + "gpj.md")
	turn.step("a", "execute_shell", "completed", "command", "cat a"+narrow+"b.txt", nil)
	turn.say("Setz das ein:\n\n```go\nx := 1 // " + turned + "ok" + narrow + "\n```\n\nUnd das hier:\n\n```go\ny := 2\n```")
	turn.done()
	lab.idle()
	lab.is("the question of the user", `(q=>q.querySelector('.cs-sign')?.title.startsWith('U+202E')&&!q.textContent.includes('`+turned+`'))(au.$('.cs-agent-message.user'))`)
	lab.is("the command of a step", `au.last().querySelector('.cs-step .cs-sign')?.title.startsWith('U+200B')`)
	lab.is("the code block, and the line above it with their number", `(([first,second])=>first.querySelectorAll('code .cs-sign').length===2&&/2.*U\+202E, U\+200B/.test(first.querySelector('.cs-code-signs').textContent)&&csShown(first.querySelector('.cs-code-signs'))&&!csShown(second.querySelector('.cs-code-signs')))([...au.last().querySelectorAll('.cs-code')])`)
	lab.shot("1-signs")

	lab.click(`au.last().querySelectorAll('[data-agent-copy]')[1]`)
	lab.is("ordinary code is copied at once", `au.copied.join()==='y := 2'`)
	lab.click(`au.last().querySelectorAll('[data-agent-copy]')[0]`)
	lab.until("the question before copying", `document.querySelector('.cs-sign-popover')&&au.copied.length===1&&document.activeElement.dataset.signs==='without'`)
	lab.is("the main answer is the last one", `[...document.querySelectorAll('.cs-sign-popover [data-signs]')].map(b=>b.dataset.signs).join()==='as-is,without'`)
	lab.shot("2-copy")
	lab.keys("\n")
	lab.until("the text without them", `au.copied.at(-1)==='x := 1 // ok'`)
	lab.click(`au.last().querySelectorAll('[data-agent-copy]')[0]`)
	lab.click(`document.querySelector('.cs-sign-popover [data-signs="as-is"]')`)
	lab.until("the text as it is", `au.copied.at(-1)==='x := 1 // `+turned+`ok`+narrow+`'`)

	lab.click(`au.last().querySelector('[data-code-insert]')`)
	lab.until("the question before inserting", `document.querySelector('.cs-sign-popover')`)
	lab.press(0, input.Escape)
	lab.is("nothing went into the file", `!document.querySelector('.cs-sign-popover')&&!ks.text(0,'/workspace/go.mod').includes('x := 1')`)
	lab.click(`au.last().querySelector('[data-code-insert]')`)
	lab.click(`document.querySelector('.cs-sign-popover [data-signs="without"]')`)
	lab.until("the code in the file, without them", `ks.text(0,'/workspace/go.mod').includes('x := 1 // ok')`)
	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.until("the name of the conversation", `document.querySelector('.cs-aura-conversations .cs-sign')?.title.startsWith('U+202E')`)
	lab.press(0, input.Escape)
	lab.clean()
	lab.leave(lab.page)
}

// The words on a button are Aura's. When it sends something else, that stands below it, all of it.
func TestCodeStudioAuraQuestionSendsBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("Räum auf")
	long := "rm -rf /workspace && " + strings.Repeat("echo weiter; ", 60) + "ENDE"
	turn.send(map[string]any{"type": "question_user", "payload": map[string]any{"question_id": "q", "question": "Darf ich?", "allow_free_text": false, "timeout_seconds": 90,
		"options": []any{map[string]string{"value": "Ja", "label": "Ja"}, map[string]string{"value": "alles löschen", "label": "Nur nachsehen"}, map[string]string{"value": long, "label": "Weiter"}}}})
	lab.until("the question", `au.last().querySelectorAll('.cs-aura-option').length===3`)
	lab.is("whose words these are", `au.last().querySelector('.cs-aura-question-head').textContent===au.words('codeStudio.auraAsksHead','Aura asks. The question and the answers are her words.')`)
	lab.is("a button that sends its words says nothing more", `!au.last().querySelectorAll('.cs-aura-option')[0].querySelector('.cs-aura-option-sends')`)
	lab.is("another one says what it sends", `(o=>csShown(o)&&o.textContent.includes('alles löschen'))(au.last().querySelectorAll('.cs-aura-option')[1].querySelector('.cs-aura-option-sends'))`)
	lab.is("also to a screen reader", `(o=>document.getElementById(o.querySelector('button').getAttribute('aria-describedby'))?.textContent.includes('alles löschen'))(au.last().querySelectorAll('.cs-aura-option')[1])`)
	lab.shot("1-sends")
	lab.click(`au.last().querySelectorAll('.cs-aura-option')[2].querySelector('.cs-long-more')`)
	lab.until("the end of a long one", `au.last().querySelectorAll('.cs-aura-option')[2].textContent.includes('ENDE')`)
	lab.click(`au.last().querySelectorAll('.cs-aura-option')[1].querySelector('button')`)
	lab.until("the answer", `!au.turn().parts.some(part=>part.kind==='question'&&part.state==='open')`)
	if answers := lab.called("answer "); len(answers) != 1 || !strings.HasSuffix(answers[0], " q alles löschen") {
		lab.fatal("answers %v", answers)
	}
	lab.is("what was sent stands there afterwards", `au.last().querySelector('.cs-aura-question').textContent.includes('alles löschen')`)
	turn.done()
	lab.idle()
	lab.clean()
}

// The server does not take a message: files are being reset. The words are the user's. They stay, also after a new load, and go
// off again with one click, in the way they were meant.
func TestCodeStudioAuraRefusedBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.refusals = []auraLabRefusal{{409, "restore_running"}}
	lab.write("Bau das um")
	lab.keys("\n")
	lab.idle()
	lab.is("why, and the way on", `au.turn().status==='failed'&&au.end().includes(au.words('codeStudio.aiError_restore_running','Files of this workspace are being reset. Send the task again after that.'))&&[...au.last().querySelectorAll('[data-end-action]')].map(b=>b.dataset.endAction).join()==='resend,drop'`)
	if forgotten := lab.called("forget "); len(forgotten) != 1 || forgotten[0] != "forget cp1" {
		lab.fatal("the state of the files that nobody needs: %v", forgotten)
	}
	lab.shot("1-refused")
	lab.mode("ask") // The field means the next message.
	lab.do(`await new Promise(r=>setTimeout(r,900))`)
	lab.again()
	lab.until("the message after a new load", `au.asked().join()==='Bau das um'&&au.box().value===''&&au.last().querySelector('[data-end-action="resend"]')`)
	lab.shot("2-loaded")
	lab.click(`au.last().querySelector('[data-end-action="resend"]')`)
	turn := lab.arrives(0)
	lab.expect("the same words as a task", turn.Message+", "+text(turn.Context["mode"]), "Bau das um, agent")
	if text(turn.Context["checkpoint_id"]) == "" {
		lab.fatal("no way back was kept")
	}
	turn.say("Fertig.")
	turn.done()
	lab.idle()
	lab.is("it stands there once", `au.asked().join()==='Bau das um'&&au.turn().status==='done'`)

	// Refused, and then another one that arrives: after a new load they stand in the order in which they were asked.
	lab.refusals = []auraLabRefusal{{409, "restore_running"}}
	lab.write("Davor")
	lab.keys("\n")
	lab.idle()
	turn = lab.task("Danach")
	turn.say("Gut.")
	turn.done()
	lab.idle()
	lab.do(`await new Promise(r=>setTimeout(r,900))`)
	lab.again()
	lab.until("all three in their order", `au.asked().join()==='Bau das um,Davor,Danach'&&au.last().textContent.includes('Gut.')`)
	lab.click(`au.view().querySelector('[data-end-action="drop"]')`)
	lab.until("without the one that is not wanted", `au.asked().join()==='Bau das um,Danach'`)

	// A conversation that the server has never got: another one is shown, and the way back is in the list.
	lab.click(`csRoot().querySelector('[data-view-action="new-chat"]')`)
	lab.refusals = []auraLabRefusal{{409, "restore_running"}}
	lab.write("Ganz neu")
	lab.keys("\n")
	lab.idle()
	lab.click(`csRoot().querySelector('[data-view-action="new-chat"]')`)
	lab.until("an empty one", `!au.asked().length`)
	const row = `[...document.querySelectorAll('.cs-aura-conversation')].find(e=>e.textContent.includes('Ganz neu'))`
	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.until("both in the list", `document.querySelectorAll('.cs-aura-conversation').length===2&&`+row+`.textContent.includes(au.words('codeStudio.auraMessageUnsent','not sent'))`)
	lab.shot("3-list")
	lab.click(row)
	lab.until("the message with its way on", `au.asked().join()==='Ganz neu'&&au.last().querySelector('[data-end-action="resend"]')`)
	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.click(`[...document.querySelectorAll('.cs-aura-conversation')].find(e=>e.textContent.includes('Bau das um'))`)
	lab.until("the first one", `au.asked().join()==='Bau das um,Danach'`)

	// One that is not wanted any more.
	lab.refusals = []auraLabRefusal{{409, "restore_running"}}
	lab.write("Doch nicht")
	lab.keys("\n")
	lab.idle()
	lab.click(`au.last().querySelector('[data-end-action="drop"]')`)
	lab.is("it is gone, and the keyboard is in the field", `au.asked().join()==='Bau das um,Danach'&&document.activeElement===au.box()`)
	lab.do(`await new Promise(r=>setTimeout(r,900))`)

	// Nobody knows how an old one was sent: the button names the way it would go now.
	turn = lab.task("Alt")
	lab.expect("the mode of the field", text(turn.Context["mode"]), "ask")
	turn.stopped()
	lab.idle()
	lab.do(`au.remember(({turns})=>turns.clear());await new Promise(r=>setTimeout(r,900));`)
	lab.again()
	lab.until("the old one", `au.asked().at(-1)==='Alt'&&au.last().querySelector('[data-end-action="resend"]')`)
	lab.is("as a question", `au.last().querySelector('[data-end-action="resend"]').textContent===au.words('codeStudio.auraResendQuestion','Send again as a question')`)
	lab.mode("agent")
	lab.is("or as a task", `au.last().querySelector('[data-end-action="resend"]').textContent===au.words('codeStudio.auraResendTask','Send again as a task')`)
	lab.clean()
}
