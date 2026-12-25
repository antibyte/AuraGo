package ui

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// Aura writes messages for commits and texts for pull requests. She only proposes: what the user has typed stays, and nothing is
// committed, pushed or opened without a click.

// only fails when the repository was changed by anything else than what is named.
func (lab *codeStudioChangesLab) only(allowed ...string) {
	lab.t.Helper()
	for _, call := range lab.gitCalls() {
		if name, _, _ := strings.Cut(call, " "); !slices.Contains(allowed, name) {
			lab.fatal("the repository was changed: %s", call)
		}
	}
}

func TestCodeStudioCommitProposalBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	message := func(subject, body string) map[string]any { return map[string]any{"subject": subject, "body": body} }
	field := func(what, text string) {
		lab.t.Helper()
		lab.until(what, fmt.Sprintf(`kc.message().value===%q`, text))
	}
	const suggest, card = `kc.one('[data-git-suggest]')`, `kc.one('.cs-git-suggested')`
	empty := func() {
		lab.t.Helper()
		lab.click(`kc.message()`)
		lab.press(input.ControlLeft, input.KeyA)
		lab.press(0, input.Delete)
		field("an empty field", "")
	}
	lab.change(func() { lab.git.repositories = []string{"", "lib"} })
	// The page may have read the list of repositories before there were two.
	lab.do(`ks.windows()[0].gitReview.found.loaded=0;await ks.command(0,'showView','git');await ks.command(0,'git-refresh')`)
	lab.until("both repositories", `ks.windows()[0].gitReview.found.list.length===2`)
	lab.answer("commit-message", message("Set Seen", "Put notes when a satellite was seen."))
	lab.click(suggest)
	field("the proposal in the empty field", "Set Seen\n\nPut notes when a satellite was seen.")
	if asked := lab.told(); !slices.Equal(asked, []string{"commit-message  {}"}) {
		lab.fatal("asked for %v", asked)
	}

	// What somebody has typed stays. A click takes the proposal, and Ctrl+Z or the notice gives the old text back.
	empty()
	lab.keys("Mine")
	lab.answer("commit-message", message("Second", codeStudioLabAttack))
	lab.click(suggest)
	lab.until("the proposal below the field", card+`&&`+card+`.innerText.includes('onerror="window.pwned=1"')`)
	lab.is("the text stays, and the proposal is only text", `kc.message().value==='Mine'&&!window.pwned&&!`+card+`.querySelector('img,script,a')`)
	lab.shot("beside")
	lab.click(`kc.one('[data-git-use]')`)
	lab.until("the proposal is taken", `kc.message().value.startsWith('Second\n\n')&&!`+card)
	lab.press(input.ControlLeft, input.KeyZ)
	field("Ctrl+Z in the field", "Mine")
	lab.click(suggest)
	lab.click(`kc.one('[data-git-use]')`)
	lab.until("taken again", `kc.message().value.startsWith('Second')`)
	lab.click(`ks.notice(0).querySelector('[data-notice-action="message-back"]')`)
	field("the notice brings it back", "Mine")

	// Typed while Aura was reading.
	empty()
	lab.answer("commit-message", message("Third", ""))
	gate := lab.hold("POST", "ai/commit-message")
	lab.click(suggest)
	lab.arrived(gate)
	lab.click(`kc.message()`)
	lab.keys("Typed meanwhile")
	gate.letGo()
	lab.until("the proposal waits", card)
	field("the typed text", "Typed meanwhile")

	// Stopped: nothing comes, nothing is said.
	stopped := lab.hold("POST", "ai/commit-message")
	lab.click(suggest)
	lab.arrived(stopped)
	lab.click(`kc.one('.cs-git-commit [data-ai-stop]')`)
	lab.until("it is over", `!kc.one('.cs-git-commit [data-ai-stop]')&&!kc.one('.cs-git-commit .cs-ai-trouble')&&!`+card)
	stopped.letGo()

	// The window goes to another repository: the proposal waits in its own one.
	empty()
	lab.answer("commit-message", message("For the root", ""))
	away := lab.hold("POST", "ai/commit-message")
	lab.click(suggest)
	lab.arrived(away)
	lab.do(`await csInside.within(()=>csInside.withGitRepository('lib',()=>{}))`)
	lab.until("the other repository", `ks.windows()[0].gitRepository==='lib'`)
	away.letGo()
	lab.do(`await new Promise(resolve=>setTimeout(resolve,400))`)
	lab.is("nothing lands there", `kc.message().value===''&&!`+card)
	lab.do(`await csInside.within(()=>csInside.withGitRepository('',()=>{}))`)
	lab.until("the proposal is where it belongs", `ks.windows()[0].gitRepository===''&&kc.message().value==='For the root'`)

	// Nothing is staged: the way out stages and asks in one click.
	empty()
	lab.change(func() { lab.git.staged, lab.git.changed = nil, []string{"store.go", "docs/api.md"} })
	lab.do(`await ks.command(0,'git-refresh')`)
	lab.until("nothing is staged", `kc.one('[data-git-review="worktree"]')&&!kc.one('[data-git-review="staged"]')`)
	lab.told()
	lab.click(suggest)
	lab.until("the reason", `kc.one('.cs-git-commit [data-ai-way]')`)
	if asked := lab.told(); len(asked) != 0 {
		lab.fatal("there is nothing to read, but asked for %v", asked)
	}
	lab.only("nothing")
	lab.shot("nothing-staged")
	lab.click(`kc.one('.cs-git-commit [data-ai-way]')`)
	field("staged and proposed", "For the root")
	lab.only("stage")

	// After the commit a proposal is about something that is done.
	empty()
	lab.keys("Mine")
	lab.click(suggest)
	lab.until("the proposal", card)
	lab.change(func() { lab.git.head = strings.Repeat("b", 40) })
	lab.do(`await ks.command(0,'git-refresh')`)
	lab.until("it is gone, the text stays", `!`+card+`&&kc.message().value==='Mine'`)
	lab.only("stage")
	lab.is("nothing has run", `!window.pwned&&!kc.opened.length`)
	lab.done()
}

func TestCodeStudioPullRequestBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	const link = "https://github.com/example/orbit/compare/main...feature/orbits?expand=1"
	pull := func(more map[string]any) map[string]any {
		answer := map[string]any{"title": "Draw orbits to scale", "body": "## Why\n\nLow orbits lay on each other.", "compare_url": link, "provider": "github", "base": "main", "head": "feature/orbits", "pushed": true}
		for name, value := range more {
			answer[name] = value
		}
		return answer
	}
	again := func(answer any, choices ...string) {
		lab.t.Helper()
		lab.answer("pull-request", answer)
		lab.click(`kc.pull('again')`)
		for _, choice := range choices {
			lab.click(fmt.Sprintf(`ks.dialog().querySelector(%q)`, choice))
		}
		lab.until("the answer", `!kc.one('.cs-pull [data-ai-stop]')`)
	}
	lab.answer("pull-request", pull(nil))
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(`kc.one('[data-pull-prepare]')`)
	lab.until("title and text", `kc.one('.cs-pull [name="title"]')?.value==='Draw orbits to scale'&&kc.one('.cs-pull [name="body"]').value.startsWith('## Why')&&kc.pull('base').textContent.trim()==='main'`)
	lab.is("nothing was opened or copied", `!kc.opened.length&&!kc.copied.length&&kc.pull('push').hidden&&kc.pull('host').hidden`)
	lab.shot("ready")

	// The draft belongs to the branch, also when its tab is closed, and it is the text of the user.
	lab.click(`kc.one('.cs-pull [name="title"]')`)
	lab.press(0, input.End)
	lab.keys(" again")
	lab.do(`await ks.command(0,'closeTab',ks.windows()[0].activeTabIndex)`)
	lab.until("closed", `!kc.one('.cs-pull')`)
	lab.told()
	lab.click(`kc.one('[data-pull-prepare]')`)
	lab.until("the draft", `kc.one('.cs-pull [name="title"]')?.value==='Draw orbits to scale again'`)
	if asked := lab.told(); len(asked) != 0 {
		lab.fatal("a draft that is there was written anew: %v", asked)
	}
	lab.click(`kc.pull('go')`)
	lab.until("one page, with the title, and the text in the clipboard", `kc.opened.length===1&&kc.copied.length===1&&kc.copied[0].startsWith('## Why')`)
	lab.is("its address", `kc.opened[0]==='`+link+`&title=Draw+orbits+to+scale+again _blank noopener,noreferrer'`)

	// Another base: Aura writes anew after a question, and the text of the user comes back with one click.
	lab.click(`kc.pull('base')`)
	lab.click(`[...document.querySelectorAll('[role="menuitemradio"]')].find(item=>item.textContent.includes('develop'))`)
	lab.answer("pull-request", pull(map[string]any{"title": "Other", "base": "develop"}))
	lab.click(`ks.dialog().querySelector('[data-confirm]')`)
	lab.until("the new text", `kc.one('.cs-pull [name="title"]').value==='Other'&&kc.pull('base').textContent.trim()==='develop'`)
	if asked := lab.told(); !slices.Equal(asked, []string{`pull-request  {"base":"develop"}`}) {
		lab.fatal("asked for %v", asked)
	}
	lab.click(`ks.notice(0).querySelector('[data-notice-action="pull-back"]')`)
	lab.until("the text of before", `kc.one('.cs-pull [name="title"]').value==='Draw orbits to scale again'`)

	// Not pushed: the page would be empty. The push is the one of the Git view, which asks itself.
	lab.change(func() { lab.git.upstream = "" })
	lab.do(`await ks.command(0,'git-refresh')`)
	again(pull(map[string]any{"pushed": false}), "[data-confirm]")
	lab.until("the hint", `!kc.pull('push').hidden&&kc.pull('go').getAttribute('aria-disabled')==='true'`)
	lab.click(`kc.pull('go')`)
	lab.is("no page", `kc.opened.length===1`)
	lab.only("nothing")
	lab.shot("not-pushed")
	lab.click(`kc.pull('upload')`)
	lab.do(`await new Promise(resolve=>setTimeout(resolve,300));const dialog=ks.dialog();if(dialog)(dialog.querySelector('[data-confirm]')||dialog.querySelector('.is-primary')).click()`)
	lab.until("pushed", `kc.pull('push').hidden&&!kc.pull('go').hasAttribute('aria-disabled')`)
	lab.only("sync")

	// A server that nobody knows, and links that are none.
	again(pull(map[string]any{"compare_url": "", "provider": "", "compare_urls": map[string]any{"github": "https://git.example.org/x/compare/main...y", "gitlab": "https://git.example.org/x/-/merge_requests/new", "gitea": "javascript:window.pwned=1"}}))
	lab.until("the choice", `!kc.pull('host').hidden&&kc.pull('go').getAttribute('aria-disabled')==='true'`)
	lab.click(`kc.one('[data-pull-provider="gitlab"]')`)
	lab.until("the host is named", `kc.pull('go').textContent.includes('git.example.org')&&!kc.pull('go').hasAttribute('aria-disabled')`)
	lab.click(`kc.one('[data-pull-provider="gitea"]')`)
	lab.do(`kc.pull('go').click()`)
	again(pull(map[string]any{"title": codeStudioLabAttack, "body": codeStudioLabAttack, "compare_url": "javascript:window.pwned=1", "provider": "github"}))
	lab.until("the attack as text", `kc.one('.cs-pull [name="title"]').value.includes('onerror')`)
	lab.is("no page can be opened", `kc.pull('go').hidden&&kc.opened.length===1&&!window.pwned&&!kc.one('.cs-pull').querySelector('img,script,a')`)

	// Another branch is checked out while Aura reads: the text is about that one and does not land here.
	before := lab.page.MustEval(`()=>kc.one('.cs-pull [name="title"]').value`).Str()
	gate := lab.hold("POST", "ai/pull-request")
	lab.answer("pull-request", pull(map[string]any{"title": "Of another branch", "head": "other"}))
	lab.click(`kc.pull('again')`)
	lab.arrived(gate)
	lab.change(func() { lab.git.branch = "other" })
	gate.letGo()
	lab.until("the reason", `kc.one('.cs-pull .cs-ai-trouble')?.innerText.includes('feature/orbits')&&kc.one('.cs-pull [data-ai-way="again"]').getAttribute('aria-disabled')==='true'`)
	lab.shot("other-branch")
	if now := lab.page.MustEval(`()=>kc.one('.cs-pull [name="title"]').value`).Str(); now != before {
		lab.fatal("the text of another branch has landed in the draft: %q", now)
	}
	lab.change(func() { lab.git.branch = "feature/orbits" })
	lab.do(`await ks.command(0,'git-refresh')`)
	lab.until("the way on, back at the branch", `!kc.one('.cs-pull [data-ai-way="again"]').hasAttribute('aria-disabled')`)

	// No base is known: the user chooses one.
	again("ai_no_base")
	lab.told()
	lab.answer("pull-request", pull(map[string]any{"title": "With a base"}))
	lab.click(`kc.one('.cs-pull [data-ai-way]')`)
	lab.click(`[...document.querySelectorAll('[role="menuitemradio"]')].find(item=>item.textContent.includes('main'))`)
	lab.until("the text", `kc.one('.cs-pull [name="title"]').value==='With a base'&&!kc.one('.cs-pull .cs-ai-trouble')`)
	if asked := lab.told(); !slices.Equal(asked, []string{`pull-request  {"base":"main"}`}) {
		lab.fatal("asked for %v", asked)
	}
	// A window that closes ends the question.
	last := lab.hold("POST", "ai/pull-request")
	lab.click(`kc.pull('again')`)
	lab.arrived(last)
	lab.do(`await codeStudioTest.closeWindow(ks.windows()[0].windowId);await csWait(()=>!ks.windows().length,5000)`)
	last.letGo()
	lab.do(`await new Promise(resolve=>setTimeout(resolve,300))`)
	lab.only("sync")
	lab.done()
}
