package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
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
	if moved < -3 || moved > 3 {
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

// Turns out of sight are not laid out, and their heights are guesses. The reader notices nothing of it: the wheel moves the text by
// what it says, over a code block as well, and earlier messages and a growing answer leave the place alone.
func TestCodeStudioAuraReaderStaysBrowser(t *testing.T) {
	const turns = 75
	lab := newCodeStudioAuraLab(t)
	id := "langeunterhaltung0000002"
	begin := time.Now().UTC().Add(-3 * time.Hour)
	long := &auraLabConversation{workspace: "local", id: id, title: "Lang", at: time.Now().UTC()}
	for n := 1; n <= turns; n++ {
		at := begin.Add(time.Duration(n) * time.Minute)
		answer := fmt.Sprintf("## Antwort %d\n\n%s\n\n```go\n%s```\n\nMerkwort%dende.", n, strings.Repeat("Ein Satz mit `code` und **fett**. ", 3+(n*7)%40), strings.Repeat("\tvalue := altitude(sat, 1)\n", 2+(n*13)%70), n)
		long.messages = append(long.messages, map[string]any{"role": "user", "content": fmt.Sprintf("Frage %d", n), "timestamp": at},
			map[string]any{"role": "assistant", "content": answer, "timestamp": at.Add(20 * time.Second)})
	}
	lab.auraMu.Lock()
	lab.conversations = append(lab.conversations, long)
	lab.auraMu.Unlock()
	helpers := `Object.assign(au,{
		question:n=>au.$$('.cs-agent-message.user').find(e=>e.textContent==='Frage '+n),
		offset:e=>e.getBoundingClientRect().top-au.log().getBoundingClientRect().top,
		mark(e){au.marked=e;au.was=au.offset(e)},
		moved:()=>Math.round(au.offset(au.marked)-au.was),
		quiet:async()=>{for(let n=0,last;n<12;){await csFrame();const now=au.log().scrollHeight+'/'+au.log().scrollTop;n=now===last?n+1:0;last=now}},
		middle(){const l=au.log().getBoundingClientRect();return au.$$('.cs-agent-message.agent .cs-code, .cs-agent-message.agent p').find(e=>{const r=e.getBoundingClientRect();return r.bottom>l.top+60&&r.top<l.bottom-60})},
	});`
	lab.do(helpers)
	lab.do(`au.open('` + id + `');`)
	lab.until("the last turn", `au.asked().at(-1)==='Frage 75'`)
	lab.do(`await au.quiet()`)
	still := func(name string, want int) {
		t.Helper()
		if moved := lab.page.MustEval(`()=>au.moved()`).Int(); moved < want-3 || moved > want+3 {
			t.Errorf("%s: the text has moved by %d pixels, not %d", name, moved, want)
		}
	}
	spot := lab.page.MustEval(`()=>{const r=au.log().getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}}`)
	lab.page.Mouse.MustMoveTo(spot.Get("x").Num(), spot.Get("y").Num())
	over := 0
	for n := 0; n < 14; n++ {
		lab.do(`await au.quiet();au.mark(au.middle())`)
		if lab.page.MustEval(`(x,y)=>!!document.elementFromPoint(x,y).closest('.cs-code')`, spot.Get("x").Num(), spot.Get("y").Num()).Bool() {
			over++
		}
		if err := lab.page.Mouse.Scroll(0, -200, 1); err != nil {
			t.Fatal(err)
		}
		lab.until("the wheel", `Math.abs(au.moved())>150`)
		lab.do(`await au.quiet()`)
		still(fmt.Sprintf("turn %d of the wheel", n+1), 200)
	}
	if over < 3 {
		t.Errorf("the mouse was over a code block %d times only", over)
	}

	// The earlier ones: with the mouse, then with the keyboard.
	lab.do(`au.log().scrollTop=0;await au.quiet();au.mark(au.question(16))`)
	lab.click(`au.$('.cs-aura-earlier button')`)
	lab.until("all of them", `au.asked().length===75`)
	lab.do(`await au.quiet()`)
	still("earlier messages, with the mouse", 0)
	lab.shot("1-earlier")
	lab.do(`au.question(40).scrollIntoView({block:'start'});await au.quiet()`)
	lab.wants("a jump arrives where it wanted to", `Math.abs(au.offset(au.question(40)))<3`)
	lab.wants("a search reads what is not laid out", `(getSelection().removeAllRanges(),window.find('Merkwort33ende'))`)
	lab.again()
	lab.do(helpers)
	lab.until("the same conversation", `au.asked().at(-1)==='Frage 75'`)
	lab.do(`await au.quiet();au.log().scrollTop=0;await au.quiet();au.$('.cs-aura-earlier button').focus();au.mark(au.question(16))`)
	lab.page.Keyboard.MustType(input.Enter)
	lab.until("all of them", `au.asked().length===75`)
	lab.do(`await au.quiet()`)
	still("earlier messages, with the keyboard", 0)

	// Somebody reads in the middle while an answer grows below.
	turn := lab.task("Und jetzt?")
	turn.say("Es beginnt.")
	lab.until("the answer", `au.aura().turns.at(-1).parts.filter(part=>part.kind==='text').map(part=>part.text).join('').includes('beginnt')`)
	lab.do(`au.question(50).scrollIntoView({block:'start'});await au.quiet();au.mark(au.question(50))`)
	turn.say("\n\n" + strings.Repeat("Noch ein Absatz.\n\n", 40))
	lab.until("more of it", `au.aura().turns.at(-1).parts.filter(part=>part.kind==='text').map(part=>part.text).join('').length>500`)
	lab.do(`await au.quiet()`)
	still("a growing answer", 0)
	turn.done()
	lab.idle()
	lab.clean()
}
