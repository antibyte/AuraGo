package ui

import (
	"fmt"
	"testing"
	"time"
)

// A turn of the same conversation that runs in another tab of the browser or on another computer. This page only hears about it:
// over the event stream of the whole desktop, over the state of the files that is still open, and over the stored conversation.
// The server stores the question when the turn begins and the answer when it ends, so between the two there is a question
// without an answer.

// codeStudioAuraEvents stands in for the event stream of the desktop (js/shared/shared-core.js): it has to be there before the
// page looks for it.
const codeStudioAuraEvents = `(()=>{
	const typed=new Map(), legacy=new Set(), of=type=>typed.get(type)||typed.set(type,new Set()).get(type);
	window.AuraSSE={on:(type,fn)=>of(type).add(fn),off:(type,fn)=>of(type).delete(fn),onLegacy:fn=>legacy.add(fn),offLegacy:fn=>legacy.delete(fn)};
	window.auraEvent=(type,payload)=>[...of(type)].forEach(fn=>fn(payload));
	window.auraLegacy=event=>[...legacy].forEach(fn=>fn({data:JSON.stringify(event)}));
})()`

// auraElsewhere is a turn of another page.
type auraElsewhere struct {
	lab          *codeStudioAuraLab
	conversation *auraLabConversation
	checkpoint   map[string]any // nil in mode Ask
	session      string
}

// elsewhere begins one in a conversation that this page knows.
func (lab *codeStudioAuraLab) elsewhere(id, question string, agent bool) *auraElsewhere {
	lab.t.Helper()
	lab.auraMu.Lock()
	other := &auraElsewhere{lab: lab, session: "code-studio:local:" + id}
	for _, one := range lab.conversations {
		if one.id == id {
			other.conversation = one
		}
	}
	if other.conversation == nil {
		lab.auraMu.Unlock()
		lab.fatal("no conversation %s", id)
	}
	now := time.Now().UTC()
	other.conversation.messages = append(other.conversation.messages, map[string]any{"role": "user", "content": question, "timestamp": now})
	if agent {
		other.checkpoint = map[string]any{"id": fmt.Sprintf("cp%d", len(lab.checkpoints)+1), "state": "open", "label": question, "conversation_id": id, "created_at": now, "file_count": 1}
		lab.checkpoints = append(lab.checkpoints, other.checkpoint)
	}
	lab.auraMu.Unlock()
	other.works()
	return other
}

// works sends what every step of a turn sends to all pages.
func (other *auraElsewhere) works() {
	other.lab.t.Helper()
	other.lab.do(fmt.Sprintf(`auraEvent('agent_action',{session_id:%q,id:'e1',tool_name:'code_studio_workspace',state:'started'});await csFrame();`, other.session))
}

// ends stores the answer and closes the state of the files. told: the other pages hear of it at once.
func (other *auraElsewhere) ends(answer string, told bool) {
	other.lab.t.Helper()
	other.lab.auraMu.Lock()
	if answer != "" {
		other.conversation.messages = append(other.conversation.messages, map[string]any{"role": "assistant", "content": answer, "timestamp": time.Now().UTC()})
	}
	if other.conversation.running != nil {
		other.conversation.running, other.conversation.heldUntil = new(false), time.Now().Add(1500*time.Millisecond)
	}
	if other.checkpoint != nil {
		other.checkpoint["state"] = "sealed"
	}
	other.lab.auraMu.Unlock()
	if told {
		other.lab.do(fmt.Sprintf(`auraEvent('code_studio_checkpoint',{session_id:%q,state:'sealed'});auraLegacy({event:'done',session_id:%q});await csFrame();`, other.session, other.session))
	}
}

// wants says that something is not so, and the test goes on: what follows is worth to be known as well.
func (lab *codeStudioAuraLab) wants(name, js string) {
	lab.t.Helper()
	result, err := lab.page.Eval(`async()=>{const ok=!!(` + js + `);return [ok,ok?'':JSON.stringify(au.about())]}`)
	if err != nil {
		lab.t.Errorf("%s: %v", name, err)
		return
	}
	if parts := result.Value.Arr(); !parts[0].Bool() {
		lab.t.Errorf("not so: %s\npage: %s", name, parts[1].Str())
	}
}

func newCodeStudioAuraElsewhereLab(t *testing.T) (*codeStudioAuraLab, string) {
	t.Helper()
	lab := newCodeStudioAuraLab(t)
	lab.page.MustEvalOnNewDocument(codeStudioAuraEvents)
	turn := lab.task("Eins")
	turn.say("Die erste Antwort.")
	turn.done()
	lab.idle()
	lab.do(`await new Promise(r=>setTimeout(r,900))`) // the copy of the session
	lab.again()
	lab.until("the first turn", `au.asked().join()==='Eins'&&au.last().textContent.includes('Die erste Antwort.')`)
	return lab, text(turn.Context["conversation_id"])
}

// The page stands there while a turn runs elsewhere: it says so, it starts none of its own, Stop reaches the other one, and the
// answer comes when it is done.
func TestCodeStudioAuraElsewhereBrowser(t *testing.T) {
	lab, id := newCodeStudioAuraElsewhereLab(t)
	other := lab.elsewhere(id, "Zwei", true)
	lab.until("that Aura works elsewhere", `au.gate()==='elsewhere'`)
	lab.shot("1-works")
	known := lab.count()
	lab.write("dazwischen")
	lab.keys("\n")
	lab.wants("the words stay in the field", `au.box().value==='dazwischen'&&!au.aura().running&&au.gate()==='elsewhere'`)
	if sent := lab.count() - known; sent != 0 {
		t.Errorf("%d turns were sent beside the one that runs", sent)
	}
	lab.click(`au.$('.cs-aura-gate [data-gate-action="stop"]')`)
	lab.do(`await new Promise(r=>setTimeout(r,250));`)
	if stops := lab.called("stop "); len(stops) != 1 || stops[0] != "stop "+other.session {
		t.Errorf("stops %v, want %s", stops, other.session)
	}
	lab.shot("2-stop-pressed")
	lab.wants("the page answers a press on Stop", `au.$('.cs-aura-gate').textContent.includes(au.words('codeStudio.aiStopping','Stopping…'))||au.$('.cs-aura-gate [data-gate-action="stop"]')?.disabled||au.$('.cs-aura-gate [data-gate-action="stop"]')?.getAttribute('aria-disabled')==='true'`)
	other.ends("Die zweite Antwort.", true)
	lab.until("the end of it", `au.gate()===''`)
	lab.do(`await new Promise(r=>setTimeout(r,400));`)
	lab.shot("3-ended")
	lab.wants("question and answer of the other page", `au.asked().join()==='Eins,Zwei'&&au.last().textContent.includes('Die zweite Antwort.')&&au.turn().status==='done'`)
	lab.wants("the words that waited are still there", `au.box().value==='dazwischen'`)
	lab.click(`au.box()`)
	lab.keys("\n")
	next := lab.arrives(known)
	lab.expect("the next one goes into the same conversation", text(next.Context["conversation_id"]), id)
	next.say("Die dritte Antwort.")
	next.done()
	lab.idle()
	lab.wants("all three in their order", `au.asked().join()==='Eins,Zwei,dazwischen'&&au.last().textContent.includes('Die dritte Antwort.')`)
	lab.clean()
}

// Stopped from here before Aura had said anything: the server keeps no answer then, and the page knows why.
func TestCodeStudioAuraElsewhereStoppedBrowser(t *testing.T) {
	lab, id := newCodeStudioAuraElsewhereLab(t)
	other := lab.elsewhere(id, "Zwei", false)
	lab.until("that Aura works elsewhere", `au.gate()==='elsewhere'`)
	lab.click(`au.$('.cs-aura-gate [data-gate-action="stop"]')`)
	lab.do(`await new Promise(r=>setTimeout(r,250));`)
	other.ends("", true)
	lab.until("the end of it", `au.gate()===''&&au.asked().join()==='Eins,Zwei'`)
	lab.until("that it was stopped", `au.end().includes(au.words('codeStudio.auraStopped','Stopped'))`)
	lab.shot("stopped")
	lab.clean()
}

// The page is loaded while the turn runs, so it knows the question already. The answer has to come all the same.
func TestCodeStudioAuraElsewhereLoadedBrowser(t *testing.T) {
	for _, one := range []struct {
		name  string
		agent bool
	}{{"agent", true}, {"ask", false}} {
		t.Run(one.name, func(t *testing.T) {
			lab, id := newCodeStudioAuraElsewhereLab(t)
			other := lab.elsewhere(id, "Zwei", one.agent)
			lab.again()
			lab.until("the question of the other page", `au.asked().join()==='Eins,Zwei'`)
			other.works() // The stream goes on.
			lab.until("that Aura works elsewhere", `au.gate()==='elsewhere'`)
			lab.shot("1-loaded")
			lab.wants("nobody says that a turn is over which runs", `au.turn().status!=='interrupted'||!au.end()`)
			other.ends("Die zweite Antwort.", true)
			lab.until("the end of it", `au.gate()===''`)
			lab.do(`await new Promise(r=>setTimeout(r,400));`)
			lab.shot("2-ended")
			lab.wants("the answer of the other page", `au.asked().join()==='Eins,Zwei'&&au.last().textContent.includes('Die zweite Antwort.')&&au.turn().status==='done'`)
			lab.again()
			lab.until("both turns", `au.asked().join()==='Eins,Zwei'`)
			lab.wants("the answer after another load", `au.last().textContent.includes('Die zweite Antwort.')`)
			lab.clean()
		})
	}
}

// A long command says nothing for a minute. In mode Agent the open state of the files tells that the turn still runs, in mode
// Ask nothing does. Whatever the page makes of it, no answer may get lost.
func TestCodeStudioAuraElsewhereSilentBrowser(t *testing.T) {
	for _, one := range []struct {
		name         string
		agent, tells bool // tells: the server says itself whether a turn runs
	}{{"agent", true, false}, {"ask", false, false}, {"ask, and the server knows", false, true}} {
		t.Run(one.name, func(t *testing.T) {
			lab, id := newCodeStudioAuraElsewhereLab(t)
			other := lab.elsewhere(id, "Zwei", one.agent)
			if one.tells {
				lab.auraMu.Lock()
				other.conversation.running = new(true)
				lab.auraMu.Unlock()
			}
			lab.until("that Aura works elsewhere", `au.gate()==='elsewhere'`)
			lab.until("the question of the other page", `au.asked().join()==='Eins,Zwei'`)
			lab.do(`const now=Date.now.bind(Date);Date.now=()=>now()+50000;await new Promise(r=>setTimeout(r,6000));`)
			lab.shot("1-silent")
			if one.agent || one.tells {
				lab.wants("the page still knows that Aura works", `au.gate()==='elsewhere'&&!au.end()`)
			} else {
				lab.until("that the page does not know it, and a way to look", `au.gate()===''&&au.end().includes(au.words('codeStudio.auraDoubt','There is no answer yet. Whether Aura is still working on it, this page does not know.'))&&au.last().querySelector('[data-end-action="look"]')`)
				lab.shot("1-unsure")
			}
			other.works()
			lab.do(`await new Promise(r=>setTimeout(r,300));`)
			lab.wants("the next sign of life counts", `au.gate()==='elsewhere'`)
			other.ends("Die zweite Antwort.", true)
			lab.until("the end of it", `au.gate()===''`)
			lab.do(`await new Promise(r=>setTimeout(r,400));`)
			lab.shot("2-ended")
			lab.wants("the end stays one while the server still holds the turn", `au.gate()===''`)
			lab.wants("the answer of the other page", `au.asked().join()==='Eins,Zwei'&&au.last().textContent.includes('Die zweite Antwort.')`)
			lab.clean()
		})
	}
}
