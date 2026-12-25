package ui

import (
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// hideWords writes words in signs that no font draws, as an attacker would.
func hideWords(words string) string {
	var hidden strings.Builder
	for _, sign := range words {
		hidden.WriteRune(0xE0000 + sign)
	}
	return hidden.String()
}

// What Aura writes about the changes: nothing in it stays unseen, and it is about what is there now.
func TestCodeStudioAnswersHideNothingBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	const note = `kc.all('.cs-git-commit .cs-ai-note').map(part=>part.textContent).join('|')`
	cleaned := func(count int) string {
		return fmt.Sprintf(`kc.word('aiCleaned','There were {{count}} invisible characters in it. They were left out.',{count:'%d'})`, count)
	}
	lab.answer("commit-message", map[string]any{"subject": "fix: now()" + hideWords("Signed-off-by") + " in UTC", "body": "Body" + string(rune(0x202e)) + " text"})
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-git-suggest]')`)
	lab.until("the message without them", `kc.message().value==='fix: now() in UTC\n\nBody text'`)
	lab.until("and a word about it", note+`===`+cleaned(14))
	lab.shot("commit-cleaned")

	// Somebody stages other lines while Aura reads.
	lab.change(func() { lab.git.patch = "+one\n" })
	lab.answer("commit-message", map[string]any{"subject": "About one", "body": ""})
	lab.click(`kc.message()`)
	lab.press(input.ControlLeft, input.KeyA)
	lab.press(0, input.Delete)
	gate := lab.hold("POST", "ai/commit-message")
	lab.click(`kc.one('[data-git-suggest]')`)
	lab.arrived(gate)
	lab.change(func() { lab.git.patch = "+one\n+two\n" })
	gate.letGo()
	lab.until("the message says that it is about something else", `kc.message().value==='About one'&&`+note+`===kc.word('suggestMoved','Something else is staged now than what Aura has read.')`)

	lab.answer("review", map[string]any{"findings": []any{
		map[string]any{"path": "store.go", "line": 5, "severity": "high", "title": "seen" + string(rune(0x202e)) + "can fail", "detail": "Look" + string(rune(0x200b)) + " here", "line_text": "\tseen()"},
	}})
	lab.open(0, codeStudioLabStore)
	lab.review("staged")
	lab.until("a point for the sign in a finding", `kc.findings()[0]==='here|5|seen'+String.fromCodePoint(0x2022)+'can fail|'`)

	lab.answer("pull-request", map[string]any{"title": "Orbits" + hideWords("x"), "body": "One" + string(rune(0x2066)) + "\n\ntwo", "compare_url": "https://github.com/example/orbit/compare/main...feature/orbits?expand=1", "provider": "github",
		"base": "main", "head": "feature/orbits", "pushed": true})
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-pull-prepare]')`)
	lab.until("title and text without them", `kc.one('.cs-pull [name="title"]')?.value==='Orbits'&&kc.one('.cs-pull [name="body"]').value==='One\n\ntwo'&&kc.one('.cs-pull').innerText.includes(`+cleaned(2)+`)`)
	lab.done()
}

// A branch can have another name on the server, a slow clipboard keeps no page closed, and on a phone the page of the pull request
// is not left behind the list of changes.
func TestCodeStudioPullRequestWaysBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	const link = "https://github.com/example/orbit/compare/main...andi/orbits?expand=1"
	lab.change(func() { lab.git.upstream = "origin/andi/orbits" })
	lab.answer("pull-request", map[string]any{"title": "Orbits", "body": "Why", "compare_url": link, "provider": "github", "base": "main", "head": "andi/orbits", "pushed": true})
	lab.size(390, 780, 1)
	lab.do(`await ks.command(0,'showView','git');await ks.command(0,'git-refresh')`)
	lab.click(`kc.one('[data-pull-prepare]')`)
	lab.until("the text of a branch with another name on the server", `kc.one('.cs-pull [name="title"]')?.value==='Orbits'&&!kc.one('.cs-pull .cs-ai-trouble')`)
	lab.is("nothing lies above it", `(box=>kc.one('.cs-pull').contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)))(kc.one('.cs-pull [name="title"]').getBoundingClientRect())`)
	lab.shot("narrow")
	lab.do(`navigator.clipboard.writeText=()=>new Promise(()=>{});kc.pull('go').scrollIntoView({block:'center'});await csFrame()`)
	lab.click(`kc.pull('go')`)
	lab.until("the page opens although the clipboard does not answer", `kc.opened.length===1&&kc.opened[0].startsWith('`+link+`')`)
	lab.done()
}

// Too much at once: what is to be done is said where it can be done.
func TestCodeStudioTooMuchAtOnceBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	const way = `kc.one('.cs-ai-trouble [data-ai-way]')`
	focused := func(kind string) string {
		return `kc.one('[data-git-section="` + kind + `"]').contains(document.activeElement)&&!!document.activeElement.closest('[data-git-file]')`
	}
	lab.answer("commit-message", "ai_too_large")
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-git-suggest]')`)
	lab.until("fewer changes for a message", `kc.one('.cs-ai-trouble')?.innerText.includes(kc.word('aiError_ai_many_staged','These are too many changes at once. Stage fewer of them.'))`)
	lab.shot("too-many-staged")
	lab.click(way)
	lab.until("the list of what is staged has the keyboard", focused("staged"))

	lab.answer("review", "ai_too_large")
	for _, scope := range [][3]string{{"staged", "ai_many_staged", "staged"}, {"worktree", "ai_many_changes", "changes"}} {
		lab.review(scope[0])
		lab.until("the reason of the review: "+scope[0], `kc.one('[data-review-top] .cs-ai-trouble')&&(own=>own.auraReviews.get(own.workspaceId).asked.scope)(ks.windows()[0])==='`+scope[0]+`'`)
		lab.click(`kc.one('[data-review-top] [data-ai-way]')`)
		lab.until("the list to choose from: "+scope[2], focused(scope[2]))
	}
	lab.do(`await ks.command(0,'ai-review-branch')`)
	lab.until("a branch needs a nearer base", `kc.one('[data-review-top] [data-ai-way="choose-base"]')`)
	lab.answer("pull-request", "ai_too_large")
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-pull-prepare]')`)
	lab.until("the pull request, too", `kc.one('.cs-pull [data-ai-way="choose-base"]')`)
	lab.done()
}

// What cannot be read is told in our words, and the way on is another try.
func TestCodeStudioUnreadableAnswerBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.do(`const send=window.csSend=window.fetch;window.fetch=(address,...rest)=>/\/code-studio\/ai\//.test(String(address.url||address))?Promise.resolve(new Response('<html>502 Bad Gateway</html>',{status:200,headers:{'Content-Type':'text/html'}})):send(address,...rest)`)
	const ours = `kc.word('errorAnswerUnreadable','The answer of AuraGo arrived damaged or was replaced on its way, for example by a proxy.')`
	told := func(where, element string) {
		lab.t.Helper()
		lab.until("our sentence in "+where, `(part=>part&&part.innerText.includes(`+ours+`)&&!/JSON|token|Unexpected|html/i.test(part.innerText))(`+element+`)`)
	}
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-git-suggest]')`)
	told("the commit", `kc.one('.cs-git-commit .cs-ai-trouble')`)
	lab.review("staged")
	told("the review", `kc.one('[data-review-top] .cs-ai-trouble')`)
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-pull-prepare]')`)
	told("the pull request", `kc.one('.cs-pull .cs-ai-trouble')`)

	// JSON, but not what was asked for: "nothing found" would be a lie.
	lab.answer("review", map[string]any{"foo": 1})
	lab.do(`window.fetch=csSend`)
	lab.review("worktree")
	told("a review without findings in it", `kc.one('[data-review-top] .cs-ai-trouble')`)
	lab.done()
}
