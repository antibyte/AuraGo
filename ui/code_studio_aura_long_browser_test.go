package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

// A conversation of more turns than the panel shows at once (AURA_SHOWN, 60): how it opens, the way back to its first turn,
// the next message, and what a new load of the page brings.
func TestCodeStudioAuraLongConversationBrowser(t *testing.T) {
	const turns, shown = 75, 60
	lab := newCodeStudioAuraLab(t)
	id := "langeunterhaltung0000001"
	begin := time.Now().UTC().Add(-3 * time.Hour)
	long := &auraLabConversation{workspace: "local", id: id, title: "Lang", at: time.Now().UTC()}
	for n := 1; n <= turns; n++ {
		at := begin.Add(time.Duration(n) * time.Minute)
		long.messages = append(long.messages, map[string]any{"role": "user", "content": fmt.Sprintf("Frage %d", n), "timestamp": at},
			map[string]any{"role": "assistant", "content": fmt.Sprintf("Antwort %d.\n\n%s", n, strings.Repeat("Ein Satz, der etwas Platz braucht. ", 12)), "timestamp": at.Add(20 * time.Second)})
	}
	lab.auraMu.Lock()
	lab.conversations = append(lab.conversations, long)
	lab.auraMu.Unlock()

	lab.do(`au.open('` + id + `');`)
	lab.until("the last turn", `au.asked().at(-1)==='Frage 75'`)
	lab.wants("the latest ones, and a way to the others", fmt.Sprintf(`au.asked().length===%d&&au.asked()[0]==='Frage 16'&&/15/.test(au.$('.cs-aura-earlier').textContent)`, shown))
	lab.wants("it stands at its end", `(l=>l.scrollHeight-l.scrollTop-l.clientHeight<4)(au.log())`)
	lab.shot("1-opened")

	// Back to the first one. What the reader looks at stays where it is.
	lab.do(`au.log().scrollTop=0;au.log().dispatchEvent(new Event('scroll'));await csFrame();await csFrame();const q=au.$$('.cs-agent-message.user').find(e=>e.textContent==='Frage 16');au.before=q.getBoundingClientRect().top;`)
	lab.shot("2-top")
	lab.click(`au.$('.cs-aura-earlier button')`)
	lab.until("all of them", fmt.Sprintf(`au.asked().length===%d&&au.asked()[0]==='Frage 1'`, turns))
	lab.do(`await csFrame();await csFrame();au.after=au.$$('.cs-agent-message.user').find(e=>e.textContent==='Frage 16').getBoundingClientRect().top;`)
	lab.shot("3-earlier")
	moved := lab.page.MustEval(`()=>Math.round(au.after-au.before)`).Int()
	if moved < -80 || moved > 80 { // the button itself may go
		t.Errorf("the place of the reader has moved by %d pixels", moved)
	}
	lab.wants("no button is left, and the keyboard is in the conversation", `!au.$('.cs-aura-earlier')&&au.view().contains(document.activeElement)&&document.activeElement!==document.body`)
	lab.do(`au.log().scrollTop=0;au.log().dispatchEvent(new Event('scroll'));await csFrame();`)
	lab.wants("the first turn can be read", `(r=>r.top>=au.log().getBoundingClientRect().top-1&&r.height>0)(au.$$('.cs-agent-message.user')[0].getBoundingClientRect())`)

	// Another message, from the end of it.
	turn := lab.task("Frage 76")
	lab.expect("the same conversation", text(turn.Context["conversation_id"]), id)
	turn.say("Antwort 76.")
	lab.until("the answer in sight", `au.last().textContent.includes('Antwort 76.')&&(l=>l.scrollHeight-l.scrollTop-l.clientHeight<4)(au.log())`)
	turn.done()
	lab.idle()
	lab.wants("nothing has gone from the top", `au.asked().length===76&&au.asked()[0]==='Frage 1'`)
	lab.do(`await new Promise(r=>setTimeout(r,900))`) // the copy of the session

	lab.again()
	lab.until("the conversation after a new load", `au.asked().at(-1)==='Frage 76'`)
	lab.wants("the latest ones again, each one once", fmt.Sprintf(`au.asked().length===%d&&au.asked()[0]==='Frage 17'&&new Set(au.asked()).size===%d&&au.last().textContent.includes('Antwort 76.')`, shown, shown))
	lab.wants("at its end", `(l=>l.scrollHeight-l.scrollTop-l.clientHeight<4)(au.log())`)

	// Somebody reads the oldest shown turn while the next answer comes: it does not go away from under the eyes.
	turn = lab.task("Frage 77")
	turn.say("Antwort 77 beginnt.")
	lab.until("the answer", `au.last().textContent.includes('Antwort 77')`)
	lab.do(`au.log().scrollTop=0;au.log().dispatchEvent(new Event('scroll'));await csFrame();au.top=au.asked()[0];`)
	turn.say(" Und weiter.")
	lab.until("more of it", `au.last().textContent.includes('Und weiter.')`)
	lab.wants("the reader stays at the top", `au.log().scrollTop<4&&au.asked()[0]===au.top`)
	turn.done()
	lab.idle()
	lab.shot("4-end")
	lab.clean()
}
