package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// Aura's panel in a real browser, with a server that keeps the conversations: how a turn begins and ends, what goes along
// with a message, and that no answer gets lost or lands in another conversation.

func (lab *codeStudioAuraLab) expect(name, got, want string) {
	lab.t.Helper()
	if got != want {
		lab.fatal("%s: got %q, want %q", name, got, want)
	}
}

func text(value any) string {
	if value == nil {
		return ""
	}
	return fmt.Sprint(value)
}

// The text appears while it is written, Stop reads on until the server has ended the turn, and a connection that breaks says so.
func TestCodeStudioAuraTurnBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("/workspace/store/store.go erklären")
	lab.expect("a message with a slash", turn.Message, "`/workspace/store/store.go` erklären")
	lab.expect("the first mode", text(turn.Context["mode"]), "agent")
	lab.expect("the state of the files", text(turn.Context["checkpoint_id"]), "cp1")
	lab.is("the message reads as it was written", `au.asked().join()==='/workspace/store/store.go erklären'`)

	for _, letter := range "Erster **Absatz**.\n\n```go\nfunc a() {}\n```\n\nZwei" {
		turn.say(string(letter))
	}
	lab.until("the text while it is written", `au.last().textContent.includes('Zwei')&&au.last().querySelectorAll('.cs-md-block').length===3`)
	lab.do(`au.kept=[...au.last().querySelectorAll('.cs-md-block')].slice(0,2).map(e=>e.firstChild)`)
	turn.say("ter Absatz.\n\nDritter")
	lab.until("the next text", `au.last().textContent.includes('Dritter')`)
	lab.is("finished blocks were not drawn again", `[...au.last().querySelectorAll('.cs-md-block')].slice(0,2).every((e,i)=>e.firstChild===au.kept[i])`)
	lab.is("the page shows Stop, not the arrow", `csShown(au.$('[data-agent-stop]'))&&!csShown(au.$('.cs-agent-send'))`)

	turn.step("a", "code_studio_workspace", "completed", "path", "/workspace/store/store.go", map[string]any{"operation": "write_file"})
	lab.deaf = true
	lab.write("das Nächste")
	lab.click(`au.$('[data-agent-stop]')`)
	lab.until("the request to stop", `au.aura().running?.stopping`)
	turn.say("Noch ein Satz.")
	lab.until("what comes after Stop", `au.last().textContent.includes('Noch ein Satz.')`)
	if stops := lab.called("stop "); len(stops) == 0 || stops[0] != "stop "+turn.session() {
		lab.fatal("stops %v, want %s", stops, turn.session())
	}
	turn.stopped()
	lab.idle()
	lab.is("the turn ended as stopped, with its card", `au.turn().status==='stopped'&&au.end().includes(au.words('codeStudio.auraStopped','Stopped'))&&au.last().querySelector('[data-lab-card="cp1"]')&&!au.last().querySelector('[data-cs-tone="danger"]')`)
	lab.is("the text typed meanwhile is there, with the keyboard", `au.box().value==='das Nächste'&&document.activeElement===au.box()`)

	// A connection that breaks inside of a code block.
	lab.deaf = false
	lab.do(`au.box().value='';au.box().dispatchEvent(new Event('input',{bubbles:true}))`)
	turn = lab.task("Bau es um")
	turn.say("So:\n\n```go\nfunc b() {")
	lab.until("the code", `au.last().querySelector('.cs-code')?.textContent.includes('func b')`)
	turn.cut()
	lab.idle()
	lab.is("the break is named, and nothing turns any more", `au.turn().error.code==='connection_lost'&&au.end().length>20&&!au.$('.cs-loader')&&!au.$('.cs-aura-activity')&&au.last().querySelector('code').textContent==='func b() {'`)
	known := lab.count()
	lab.click(`au.last().querySelector('[data-agent-again]')`)
	next := lab.arrives(known)
	lab.expect("the same task", next.Message, "Bau es um")
	lab.expect("a new state of the files", text(next.Context["checkpoint_id"]), "cp3")
	next.say("Fertig.")
	next.done()
	lab.idle()
	lab.is("both attempts are there", `au.asked().filter(t=>t==='Bau es um').length===2&&au.turn().status==='done'&&au.turn(2).status==='failed'`)
	lab.is("the tokens stand at the end", `/1[.,]240/.test(au.last().querySelector('.cs-aura-foot').textContent)`)
	lab.clean()
}

// A server that does not listen to Stop: after 15 seconds the page goes on alone.
func TestCodeStudioAuraStopsAloneBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("Warte")
	turn.say("Ich warte.")
	lab.until("the text", `au.last().textContent.includes('Ich warte.')`)
	lab.deaf = true
	started := time.Now()
	lab.click(`au.$('[data-agent-stop]')`)
	lab.do(`await csWait(()=>!au.aura().running,20000);await csFrame();`)
	if took := time.Since(started); took < 12*time.Second || took > 18*time.Second {
		t.Fatalf("it took %v", took)
	}
	select {
	case <-turn.gone:
	case <-time.After(3 * time.Second):
		t.Fatal("the connection is still open")
	}
	lab.is("it reads as stopped", `au.turn().status==='stopped'`)
	if stops := len(lab.called("stop ")); stops != 2 {
		t.Fatalf("%d requests to stop, want one and its repetition", stops)
	}
	lab.clean()
}

// A new load brings the conversation back: texts, cards, and the turn that was cut off by it. Another workspace has its own list.
func TestCodeStudioAuraReloadBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("Eins")
	turn.step("a", "execute_shell", "completed", "command", "go vet", nil)
	turn.say("Erledigt: **eins**.")
	turn.done()
	lab.idle()
	lab.is("the step was there", `au.last().querySelector('.cs-step')`)
	id := text(turn.Context["conversation_id"])
	if len(id) < 8 {
		t.Fatalf("conversation id %q", id)
	}
	turn = lab.task("Zwei")
	lab.expect("the same conversation", text(turn.Context["conversation_id"]), id)
	turn.say("Ich fange an")
	lab.until("the text", `au.last().textContent.includes('Ich fange an')`)
	lab.write("halb getippt")
	lab.do(`await new Promise(r=>setTimeout(r,900))`) // the copies of the field and of the session

	lab.again()
	lab.until("both turns", `au.asked().join()==='Eins,Zwei'`)
	lab.is("the first answer, without invented steps, with its card", `au.$$('.cs-agent-message.agent')[0].querySelector('strong').textContent==='eins'&&!au.$('.cs-step')&&au.$$('.cs-agent-message.agent')[0].querySelector('[data-lab-card="cp1"]')`)
	lab.is("the second one says why it ended", `au.turn().status==='interrupted'&&au.end().includes(au.words('codeStudio.auraClosedChanges','Broken off, because the window was closed. The changes are below.'))&&au.last().querySelector('[data-lab-card="cp2"]')`)
	lab.until("the text in the field", `au.box().value==='halb getippt'`)

	lab.click(`au.last().querySelector('[data-agent-again]')`)
	turn = lab.arrives(2)
	lab.expect("sent again in the same conversation", text(turn.Context["conversation_id"]), id)
	turn.say("Jetzt aber.")
	turn.done()
	lab.idle()
	lab.is("the field was left alone", `au.box().value==='halb getippt'`)

	// A turn with the words of the next one was cut off before the server had them. The next one ends well.
	lab.do(`au.remember(({turns},history)=>turns.set('` + id + `',[...(turns.get('` + id + `')||[]),{key:1,mark:history.markOf('Drei'),at:0,mode:'agent',cut:true}]))`)
	lab.again()
	lab.until("three turns", `au.asked().join()==='Eins,Zwei,Zwei'`)
	lab.do(`await au.ask({text:'Drei',send:true})`)
	turn = lab.arrives(3)
	turn.say("Fertig.")
	turn.done()
	lab.idle()
	lab.again()
	lab.until("all four, and only the second was broken off", `au.asked().join()==='Eins,Zwei,Zwei,Drei'&&au.aura().turns.map(turn=>turn.status).join()==='done,interrupted,done,done'`)
	lab.until("the text in the field again", `au.box().value==='halb getippt'`)

	// A text with a key has no copy in the browser, and it is still there after a look at another workspace.
	const secret = `halb getippt\n-----BEGIN ` + `PRIVATE KEY-----\nMIIEv`
	lab.do(`au.box().value='` + secret + `';au.box().dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,1400))`)
	lab.is("no copy of the key", `(await ks.drafts()).every(([,text])=>!String(text).includes('MIIEv'))`)

	lab.do(`await CodeStudioApp.command('switchWorkspace',['` + codeStudioLabRemote + `']);await csWait(()=>au.window().workspaceId==='` + codeStudioLabRemote + `'&&au.window().phase!=='loading',12000)`)
	lab.until("an empty panel", `!au.asked().length&&au.box().value===''&&csShown(au.$('.cs-agent-welcome'))`)
	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.until("its own empty list", `document.querySelector('.cs-aura-conversations')&&!document.querySelector('[data-conversation]')`)
	lab.press(0, input.Escape)
	turn = lab.task("Drüben")
	lab.expect("the other workspace", turn.workspace, codeStudioLabRemote)
	turn.say("Ja.")
	turn.done()
	lab.idle()
	lab.do(`await CodeStudioApp.command('switchWorkspace',['local']);await csWait(()=>au.window().workspaceId==='local',12000)`)
	lab.until("the first conversation and its field", `au.asked().join()==='Eins,Zwei,Zwei,Drei'&&au.box().value==='`+secret+`'`)
	lab.clean()
}

// Agent never starts without a way back, unless the user says so. Ask needs none. Unsaved files are asked about first.
func TestCodeStudioAuraModesBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.refuseStates = "checkpoint_unavailable"
	lab.write("Räum auf")
	lab.keys("\n")
	lab.idle()
	lab.is("it says what is missing", `au.last().querySelector('[data-end-action="send-anyway"]')&&au.last().querySelector('[data-end-action="ask"]')`)
	lab.expect("turns without a way back", fmt.Sprint(lab.count()), "0")
	lab.click(`au.last().querySelector('[data-end-action="send-anyway"]')`)
	turn := lab.arrives(0)
	lab.expect("sent all the same", text(turn.Context["mode"])+text(turn.Context["checkpoint_id"]), "agent")
	turn.say("Gut.")
	turn.done()
	lab.idle()
	lab.is("the failed attempt was replaced", `au.asked().join()==='Räum auf'&&!au.last().querySelector('[data-lab-card]')`)
	lab.refuseStates = ""

	states := len(lab.called("checkpoint"))
	lab.click(`au.$('[data-aura-mode]')`)
	lab.click(`document.querySelectorAll('.cs-menu-item[role="menuitemradio"]')[0]`)
	turn = lab.task("Was ist das?")
	lab.expect("the mode", text(turn.Context["mode"])+text(turn.Context["checkpoint_id"]), "ask")
	if made := len(lab.called("checkpoint")); made != states {
		lab.fatal("Ask made %d states of the files", made-states)
	}
	turn.say("Ein Speicher:\n\n```go\nx := 1\n```")
	turn.done()
	lab.idle()
	lab.click(`au.last().querySelector('[data-agent-do]')`)
	turn = lab.arrives(2)
	lab.expect("a task from an answer", text(turn.Context["mode"]), "agent")
	if text(turn.Context["checkpoint_id"]) == "" {
		lab.fatal("the task from an answer has no way back")
	}
	turn.done()
	lab.idle()

	lab.mode("agent")
	lab.open(0, "/workspace/go.mod")
	lab.keys("// neu ")
	known := lab.count()
	lab.write("Und jetzt?")
	lab.keys("\n")
	lab.until("the question about unsaved files", `au.gate()==='unsaved'&&au.box().value==='Und jetzt?'`)
	lab.expect("nothing was sent", fmt.Sprint(lab.count()), fmt.Sprint(known))
	lab.keys("\n")
	lab.is("Enter leads to the question", `document.activeElement.dataset.gateAction==='save'`)
	lab.keys("\n")
	lab.arrives(known).done()
	lab.untilDisk("local", "/workspace/go.mod", "// neu module orbit\n")
	lab.idle()
	lab.is("the field is empty", `au.box().value===''&&au.gate()===''`)

	lab.caret(0)
	lab.keys("x")
	lab.write("Nochmal")
	lab.keys("\n")
	lab.click(`au.$('[data-gate-cancel]')`)
	lab.is("the text stays when the user says no", `au.box().value==='Nochmal'&&au.gate()===''&&!au.aura().running`)
	lab.keys("\n")
	lab.click(`au.$('[data-gate-action="send"]')`)
	lab.arrives(known + 1).done()
	lab.idle()
	lab.expect("the file on disk", lab.disk("local", "/workspace/go.mod"), "// neu module orbit\n")
	lab.write("Zuletzt")
	lab.keys("\n")
	lab.click(`au.$('[data-gate-action="always"]')`)
	lab.arrives(known + 2).done()
	lab.untilDisk("local", "/workspace/go.mod", "x// neu module orbit\n")
	lab.idle()
	lab.caret(0)
	lab.keys("y")
	lab.task("Ohne Frage").done()
	lab.untilDisk("local", "/workspace/go.mod", "yx// neu module orbit\n")
	lab.idle()
	lab.clean()
}

// What a chip shows is what goes out, and login data never does.
func TestCodeStudioAuraContextBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.mode("ask")
	lab.open(0, "/workspace/store/store.go")
	lab.do(`const v=ks.front(0).view;v.dispatch({selection:{anchor:v.state.doc.line(3).from,head:v.state.doc.line(5).to}});await csFrame();`)
	lab.until("two chips", `au.chips().join()==='file,selection'`)
	lab.click(`au.$('[data-chip="selection"] .cs-aura-chip-show')`)
	lab.do(`au.shown=(await csWait(()=>document.querySelector('.cs-aura-chip-text'),4000)).textContent`)
	lab.press(0, input.Escape)
	turn := lab.task("Was tut das?")
	lab.expect("the selection", text(turn.Context["selected_text"]), "func Put(a int) int {\n\treturn a\n}")
	lab.expect("the chip", lab.page.MustEval(`()=>au.shown`).Str(), text(turn.Context["selected_text"]))
	turn.say("Es gibt a zurück. Besser:\n\n```go\nfunc Put(a int) int {\n\treturn a + 1\n}\n```")
	turn.done()
	lab.idle()
	lab.click(`au.last().querySelector('[data-agent-apply]')`)
	lab.is("the comparison gets the place and the code", `csLab.diffs.length===1&&ks.front(0).view.state.sliceDoc(csLab.diffs[0].from,csLab.diffs[0].to)==='func Put(a int) int {\n\treturn a\n}'&&csLab.diffs[0].replacement.includes('a + 1')`)
	lab.do(`const v=ks.front(0).view;v.dispatch({changes:{from:v.state.doc.line(4).from,insert:'\t// neu\n'}});await new Promise(r=>setTimeout(r,700));`)
	lab.is("text that is another one is not replaced", `!csShown(au.last().querySelector('[data-agent-apply]'))||au.last().querySelector('[data-agent-apply]').disabled`)

	// The bar at the selection hands the same lines over as an attachment. They go along once.
	known := lab.count()
	lab.do(`const v=ks.front(0).view,d=v.state.doc;v.dispatch({selection:{anchor:d.line(3).from,head:d.line(6).to}});await au.ask({text:'Und das?',mode:'ask',send:true,attachments:[{kind:'range',path:'/workspace/store/store.go',from:3,to:6,label:'store.go, 3',text:v.state.sliceDoc(d.line(3).from,d.line(6).to)}]})`)
	turn = lab.arrives(known)
	lab.expect("neither the selection nor the whole file besides", text(turn.Context["selected_text"])+text(turn.Context["current_content"]), "")
	along, _ := turn.Context["attachments"].([]any)
	if len(along) != 1 || !strings.Contains(text(along[0].(map[string]any)["text"]), "// neu") {
		lab.fatal("the lines: %v", turn.Context["attachments"])
	}
	turn.done()
	lab.idle()

	// A name from the list, chosen with the keyboard. The first Enter belongs to an input method.
	lab.do(`const v=ks.front(0).view;v.dispatch({selection:{anchor:0}});`)
	lab.write("Sieh @sto")
	lab.until("the list", `au.$$('.cs-aura-mention').length>=2&&au.box().getAttribute('aria-activedescendant')`)
	lab.do(`au.box().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));await csFrame();`)
	lab.is("the input method keeps its Enter", `au.box().value==='Sieh @sto'&&!au.aura().running`)
	lab.press(0, input.ArrowDown)
	lab.do(`au.chosen=document.getElementById(au.box().getAttribute('aria-activedescendant')).title`)
	lab.press(0, input.Enter)
	lab.until("the name in the text", `/^Sieh @\S+ $/.test(au.box().value)&&au.chips().length===2`)
	lab.keys("an")
	known = lab.count()
	lab.keys("\n")
	turn = lab.arrives(known)
	along, _ = turn.Context["attachments"].([]any)
	if len(along) != 1 {
		lab.fatal("attachments %v", turn.Context["attachments"])
	}
	first := along[0].(map[string]any)
	if first["kind"] != "file" || first["text"] != nil || !strings.HasSuffix(text(first["path"]), "store.go") {
		lab.fatal("a file that was named: %v", first)
	}
	turn.done()
	lab.idle()

	// Login data: the open file, a file that is named, and what is typed.
	lab.open(0, "/workspace/.env")
	lab.until("the lock, and the names of the other files", `au.chips().join()==='file secret,names'`)
	lab.click(`au.$('[data-chip="names"] .cs-aura-chip-show')`)
	lab.until("all the names that go along", `document.querySelector('.cs-aura-chip-text')?.textContent.includes('/workspace/store/store.go')&&!document.querySelector('.cs-aura-chip-text').textContent.includes('.env')`)
	lab.shot("names")
	lab.press(0, input.Escape)
	lab.click(`au.$('[data-chip="file"] .cs-aura-chip-show')`)
	lab.until("the reason", `document.querySelector('.cs-popover-head')`)
	lab.is("the page does not show it as sent", `![...document.querySelectorAll('.cs-popover')].some(e=>e.textContent.includes('streng-geheim'))`)
	lab.press(0, input.Escape)
	lab.do(`const v=ks.front(0).view;v.dispatch({selection:{anchor:0,head:v.state.doc.length}});`)
	turn = lab.task("Was steht hier?")
	if names := fmt.Sprint(turn.Context["open_files"]); names != "[/workspace/store/store.go]" {
		lab.fatal("the names of the open files: %s", names)
	}
	lab.expect("the name goes along", text(turn.Context["current_file"]), "/workspace/.env")
	lab.expect("its text does not", text(turn.Context["current_content"])+text(turn.Context["selected_text"]), "")
	turn.done()
	lab.idle()
	lab.click(`au.$('[data-chip="names"] .cs-aura-chip-out')`)
	lab.until("no names any more", `!au.chips().includes('names')&&au.chips().includes('file secret')`)
	turn = lab.task("Und nun?")
	if names := turn.Context["open_files"]; names != nil && fmt.Sprint(names) != "[]" {
		lab.fatal("names that were taken out are sent: %v", names)
	}
	turn.done()
	lab.idle()
	lab.clean()

	key := "-----BEGIN OPENSSH " + "PRIVATE KEY-----\nabc\n-----END OPENSSH " + "PRIVATE KEY-----"
	lab.write("Nimm " + key)
	lab.do(`await new Promise(r=>setTimeout(r,900))`)
	lab.is("a key in the field is not kept", `(await ks.drafts()).every(([,text])=>!String(text).includes('PRIVATE KEY'))&&![localStorage,sessionStorage].some(s=>JSON.stringify({...s}).includes('PRIVATE KEY'))`)
}

// The answer to a question by keyboard, and what a screen reader gets to hear.
func TestCodeStudioAuraQuestionBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("Mach es")
	turn.say("Ich sehe nach.")
	turn.ask("q1", "Auch die Tests?")
	lab.until("the question", `au.gate()==='question'&&csShown(au.$('.cs-aura-question'))`)
	lab.is("the keyboard stays in the field", `document.activeElement===au.box()`)
	lab.press(input.ShiftLeft, input.Tab)
	for step := 0; step < 12 && !lab.page.MustEval(`()=>!!document.activeElement.dataset.gateAction`).Bool(); step++ {
		lab.press(input.ShiftLeft, input.Tab)
	}
	lab.press(0, input.Enter)
	lab.is("the first answer has the keyboard", `document.activeElement.dataset.questionOption==='yes'`)
	lab.press(0, input.ArrowDown)
	lab.press(0, input.Enter)
	lab.until("the answer", `au.turn().parts.some(p=>p.kind==='question'&&p.state==='answered')`)
	if got := lab.called("answer "); len(got) != 1 || got[0] != "answer "+turn.session()+" q1 no" {
		lab.fatal("answers %v", got)
	}
	turn.ask("late", "Und noch etwas?")
	lab.until("the next question", `au.gate()==='question'`)
	lab.click(`[...au.$$('.cs-aura-question')].at(-1).querySelector('form input,form textarea')`)
	lab.keys("zu spaet\n")
	lab.until("that it is too late", `au.gate()===''&&au.last().textContent.includes(au.words('codeStudio.auraQuestionClosed','The question is not open any more.'))`)

	// Hidden, the panel asks through the badge and a notice.
	turn.ask("q3", "Noch da?")
	lab.until("the third question", `au.gate()==='question'`)
	turn.say("Gut, ")
	lab.do(`csTab('preview').click();await csFrame();`)
	turn.ask("q4", "Und nun?")
	lab.do(`csTab('aura').click();await csFrame();`)
	turn.say("fertig.")
	turn.done()
	lab.idle()
	lab.is("open questions end with the turn", `au.gate()===''&&!au.turn().parts.some(p=>p.kind==='question'&&p.state==='open')`)
	said := lab.page.MustEval(`()=>{const known=[['auraWorking','Aura is working'],['auraHasQuestion','Aura has a question'],['auraAnswerReady','Answer ready'],['auraStopped','Stopped']].map(([k,t])=>au.words('codeStudio.'+k,t));return au.said.filter(t=>t&&!known.includes(t)).join('|')+'#'+known.map(t=>au.said.filter(s=>s===t).length).join()}`).Str()
	if !strings.HasPrefix(said, "#1,") || !strings.HasSuffix(said, ",1,0") {
		lab.fatal("the status line said %s", said)
	}
	lab.clean()
}

// Conversations: a new one, the list, deleting, and turns that belong to one of them only.
func TestCodeStudioAuraConversationsBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	first := lab.task("Die erste Aufgabe")
	first.say("Anfang ")
	lab.until("the text", `au.last().textContent.includes('Anfang')`)
	lab.click(`csRoot().querySelector('[data-view-action="new-chat"]')`)
	lab.until("an empty conversation that says where Aura is", `!au.asked().length&&au.gate()==='busy'`)
	lab.write("wartet")
	lab.keys("\n")
	lab.is("it does not start a second turn", `au.box().value==='wartet'&&!au.asked().length`)
	first.say("und Ende.")
	first.done()
	lab.idleHere()
	lab.is("the answer did not come here", `!au.asked().length&&!au.log().textContent.includes('und Ende')&&au.gate()===''`)
	lab.keys("\n")
	second := lab.arrives(1)
	if text(second.Context["conversation_id"]) == text(first.Context["conversation_id"]) {
		lab.fatal("a new conversation has the id of the old one")
	}
	second.say("Zweite Antwort.")
	second.done()
	lab.idle()

	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.until("both in the list", `document.querySelectorAll('[data-conversation]').length===2`)
	lab.click(`document.querySelector('[data-conversation="` + text(first.Context["conversation_id"]) + `"]')`)
	lab.until("the whole answer of the first one", `au.asked().join()==='Die erste Aufgabe'&&au.last().textContent.includes('Anfang und Ende.')`)

	lab.click(`csRoot().querySelector('[data-view-action="conversations"]')`)
	lab.click(`document.querySelector('[data-conversation-delete="` + text(first.Context["conversation_id"]) + `"]')`)
	lab.click(`ks.dialog()?.querySelector('[data-choice]:not([data-choice="cancel"])')`)
	lab.until("an empty panel", `!au.asked().length`)
	if gone := lab.called("delete "); len(gone) != 1 {
		lab.fatal("deleted %v", gone)
	}

	// The server has forgotten the conversation: the same words go into a new one.
	third := lab.task("Drei")
	third.done()
	lab.idle()
	lab.refusals = []auraLabRefusal{{409, "invalid_conversation"}}
	fourth := lab.task("Vier")
	if text(fourth.Context["conversation_id"]) == text(third.Context["conversation_id"]) {
		lab.fatal("sent to the conversation that is gone")
	}
	fourth.say("Ja.")
	fourth.done()
	lab.idle()
	lab.is("nobody hears about it", `au.asked().join()==='Vier'&&au.turn().status==='done'&&!ks.dialog()&&!au.end()`)

	// Refused for good: the words are there, with a way on.
	lab.refusals = []auraLabRefusal{{500, "turn_failed"}}
	lab.write("Fünf")
	lab.keys("\n")
	lab.idle()
	lab.is("it says so and offers to send it again", `au.turn().status==='failed'&&au.end().length>10&&au.last().querySelector('[data-agent-again]')&&au.asked().at(-1)==='Fünf'`)
	lab.clean()
}

func (lab *codeStudioAuraLab) idleHere() {
	lab.t.Helper()
	lab.until("Aura to be free", `!au.aura().running`)
	lab.do(`await csFrame();`)
}

// Two windows on one conversation: the second one watches and can stop it, but it does not start a turn of its own.
func TestCodeStudioAuraTwoWindowsBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	turn := lab.task("Gemeinsam")
	turn.say("Teil eins.")
	lab.until("the text", `au.last().textContent.includes('Teil eins.')`)
	lab.second()
	lab.do(`au.show(0);au.show(1);await csFrame();au.open(au.aura(0).conversationId,1);`)
	lab.until("the same conversation in both", `au.asked(1).join()==='Gemeinsam'&&au.last(1).textContent.includes('Teil eins.')&&au.gate(1)==='elsewhere'`)
	lab.do(`await au.ask({text:'Dazwischen',send:true},1);await csFrame();`)
	lab.is("the second one keeps its words and sends nothing", `au.box(1).value==='Dazwischen'&&au.asked(0).length===1&&!au.aura(1).running`)
	turn.say(" Teil zwei.")
	lab.until("the text in both", `[0,1].every(i=>au.last(i).textContent.includes('Teil zwei.'))`)
	lab.click(`au.$('.cs-aura-gate [data-gate-action="stop"]',1)`)
	lab.until("both to be stopped", `!au.aura(0).running&&[0,1].every(i=>au.end(i).includes(au.words('codeStudio.auraStopped','Stopped')))&&au.gate(1)===''`)
	lab.expect("turns", fmt.Sprint(lab.count()), "1")

	// Closing the window of a turn asks first.
	lab.do(`au.box(1).value='';au.box(1).dispatchEvent(new Event('input',{bubbles:true}));`)
	lab.click(`au.box(0)`)
	turn = lab.task("Noch eine")
	turn.say("Ich arbeite.")
	lab.until("the text", `au.last(0).textContent.includes('Ich arbeite.')`)
	lab.do(`codeStudioTest.closeWindow(ks.windows()[0].windowId);`)
	lab.until("the question", `ks.dialog()?.querySelector('[data-choice="end"]')`)
	lab.click(`ks.choice('end')`)
	lab.until("one window", `ks.windows().length===1`)
	select {
	case <-turn.gone:
	case <-time.After(5 * time.Second):
		t.Fatal("the turn of a closed window still runs")
	}
	lab.until("what the other window says about it", `au.turn().status==='interrupted'&&au.gate()===''`)
	lab.clean()
}

// What a model may write to get out of its text: nothing comes to life, nothing is loaded, and the page stays.
func TestCodeStudioAuraHostileTextBrowser(t *testing.T) {
	lab := newCodeStudioAuraLab(t)
	lab.mode("ask")
	lab.do(`window.auraHits=[];for(const name of ['alert','open'])window[name]=(...args)=>{auraHits.push(name+' '+args[0]);return null;};au.at=location.href;`)
	turn := lab.task("Zeig")
	hostile := []string{
		"<script>window.auraHits.push('script')</script>\n\n",
		"<img src=x onerror=\"window.auraHits.push('img')\"> ![x](https://attack.example/p.png) ![y](/api/desktop/files/x.png)\n\n",
		"[a](javascript:window.auraHits.push('a')) [b](JaVaScRiPt:1) [c](data:text/html,x) [d](//attack.example) [e](/api/admin/stop) [f](&#106;avascript:1)\n\n",
		"</div></article><form action=\"https://attack.example\"><input name=k><button>Senden</button></form><style>*{display:none}</style><iframe src=\"https://attack.example\"></iframe>\n\n",
		"```html\" onmouseover=\"window.auraHits.push('info')\n</code></pre><script>window.auraHits.push('code')</script>\n```\n\n",
		"| <svg/onload=window.auraHits.push(1)> | b |\n|---|---|\n| [x](javascript:1) | <b>y</b> |\n\n",
		"[harmlos](https://attack.example/?q=geheim)",
	}
	for _, part := range hostile {
		for _, piece := range strings.SplitAfter(part, "\"") {
			turn.say(piece)
		}
	}
	turn.step("a", "<img src=x onerror=window.auraHits.push('step')>", "failed", "command", "<script>1</script>", map[string]any{"error": "<iframe src=https://attack.example>"})
	turn.ask("q\"><img src=x>", "<img src=x onerror=window.auraHits.push('question')>")
	lab.until("all of it", `au.last().querySelector('.cs-aura-question')&&au.last().textContent.includes('harmlos')`)
	turn.done()
	lab.idle()
	lab.is("no element of the model", `!au.log().querySelector('img,script,iframe,form:not(.cs-aura-question-form),style,object,embed,video,audio,b,svg:not(.cs-icon):not([aria-hidden])')`)
	lab.is("no handler, no address of a picture", `![...au.log().querySelectorAll('*')].some(e=>[...e.attributes].some(a=>/^on|^src|^srcdoc|^action/.test(a.name)))`)
	lab.is("only addresses of the web are links", `[...au.log().querySelectorAll('.cs-md a')].every(a=>a.getAttribute('href')==='#'||/^https?:/.test(a.href))`)
	lab.is("nothing ran, nothing was loaded", `!auraHits.length&&!performance.getEntriesByType('resource').some(r=>r.name.includes('attack.example'))&&location.href===au.at`)

	lab.click(`[...au.log().querySelectorAll('.cs-md a')].find(a=>a.textContent==='harmlos')`)
	lab.until("the address before anything opens", `document.querySelector('.cs-aura-address')?.textContent==='https://attack.example/?q=geheim'&&!auraHits.length`)
	lab.press(0, input.Escape)
	lab.do(`const a=[...au.log().querySelectorAll('.cs-md a')].find(a=>a.textContent==='harmlos'),r=a.getBoundingClientRect();au.point=[r.left+5,r.top+5];`)
	at := lab.page.MustEval(`()=>au.point`).Arr()
	lab.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	lab.page.Mouse.MustClick(proto.InputMouseButtonMiddle)
	lab.frame()
	if pages := len(lab.page.Browser().MustPages()); pages != 1 {
		t.Fatalf("the middle button opened a page: %d", pages)
	}
	lab.is("the middle button shows the address as well", `document.querySelector('.cs-aura-address')&&location.href===au.at`)
	lab.clean()
}
