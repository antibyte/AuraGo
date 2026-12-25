package ui

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The card of Aura's changes. The promise behind "Reset": nothing that the user wrote is ever lost by it.

const codeStudioLabClock, codeStudioLabOrbits = "/workspace/clock.go", "/workspace/docs/orbits.md"

func TestCodeStudioChangeCardBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.open(0, codeStudioLabStore)
	lab.card()
	lab.is("the card names what is on disk", `kc.title()===kc.word('changesFiles','{{count}} files changed',{count:4})&&kc.state()==='changed'`)
	lab.is("every file with its kind and its numbers", `JSON.stringify(['store.go','clock.go','old.go','orbits.md'].map(kc.told))===JSON.stringify([
		'changed||+1|','created|'+kc.word('changedNew','new')+'|+3|','deleted|'+kc.word('changedDeleted','deleted')+'|−3|','moved|'+kc.word('changedMoved','was {{path}}',{path:'orbits.md'})+'||'])`)

	// The comparisons show the file as it is, and one change of it can be taken back.
	lab.click(`kc.button('review')`)
	lab.until("four comparisons with the first one in front", `kc.tabs().length===5&&ks.front(0).diff&&ks.front(0).path==='/workspace/store.go'&&kc.diff()`)
	lab.is("before the task and now", `kc.diff()[0].includes('lock()\n\tsave()')&&kc.diff()[1].includes('lock()\n\tseen()\n\tsave()')`)
	lab.shot("compared")
	lab.click(`kc.one('.cs-diff [data-diff-act="revert"]')`)
	lab.until("the change is gone", `kc.diff()[1]===kc.diff()[0]&&ks.text(0,'/workspace/store.go')===kc.diff()[0]`)
	lab.do(`ks.front(0).diff.surface.editors.b.focus()`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.until("and back", `kc.diff()[1].includes('seen()')&&ks.text(0,'/workspace/store.go').includes('seen()')`)

	// The card follows what others do to the files, also in the comparisons.
	lab.open(0, codeStudioLabStore)
	lab.keys("// mine\n")
	lab.saveFile()
	lab.until("the row says that it was changed since", `kc.told('store.go').includes(kc.word('changedSince','changed since then'))`)
	lab.click(`kc.all('.cs-tab')[1]`)
	lab.until("the comparison has the new line and says that it is not only from Aura", `kc.diff()&&kc.diff()[1].startsWith('// mine\n')&&kc.one('.cs-diff').innerText.includes(kc.word('diffOwnChanges','Also holds your changes'))`)
	lab.shot("own-changes")

	// The timeline of the file knows the task, and leads to the same comparison.
	lab.open(0, codeStudioLabStore)
	lab.do(`const head=ks.root(0).querySelector('[data-section="timeline"]');if(head.getAttribute('aria-expanded')!=='true')head.click()`)
	const turn = `kc.all('.cs-timeline-item[data-kind="aura"]')`
	lab.until("the task in the timeline", turn+`.length===1&&`+turn+`[0].textContent.includes('Set Seen')`)
	lab.shot("timeline")
	lab.click(turn + `[0]`)
	lab.until("the comparison that is open already", `kc.tabs().length===5&&ks.front(0).diff&&ks.front(0).path==='/workspace/store.go'&&kc.diff()&&!kc.diff()[0].includes('seen()')&&kc.diff()[1].startsWith('// mine\n')`)

	disk := lab.disk("local", codeStudioLabStore)
	lab.click(`kc.button('keep')`)
	lab.until("the card says that everything stays", `kc.state()==='kept'&&!kc.rows().length`)
	lab.wantDisk("after keeping", map[string]string{"store.go": disk, "clock.go": "package orbit\n\nvar now = 1\n", "old.go": "(no file)"})
	if len(lab.resets) != 0 || lab.state != "forgotten" {
		lab.fatal("keeping asked for %v and left the state %s", lab.resets, lab.state)
	}
	lab.done()
}

func TestCodeStudioResetBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.open(0, codeStudioLabClock)
	lab.open(0, codeStudioLabStore)
	lab.card()
	lab.click(`kc.button('reset')`)
	lab.until("the question", `ks.choice('reset')`)
	lab.is("it names every file and what happens to it", `['store.go','clock.go','old.go','orbits.md'].every(name=>kc.question().includes(name))&&document.activeElement===ks.choice('cancel')`)
	lab.click(`ks.choice('cancel')`)
	if len(lab.resets) != 0 {
		lab.fatal("a question that was cancelled has sent %v", lab.resets)
	}
	lab.reset("reset")
	lab.until("the card is done", `kc.state()==='reset'`)
	lab.wantDisk("after the reset", codeStudioLabBefore())
	lab.until("the open file follows", `ks.text(0,'/workspace/store.go').includes('lock()\n\tsave()')&&!ks.tab(0,'/workspace/store.go').modified`)
	lab.until("the tree, too", `ks.row(0,'/workspace/old.go')&&ks.row(0,'/workspace/orbits.md')&&!ks.row(0,'/workspace/clock.go')`)
	lab.until("the tab of a file that is gone keeps its text and knows it", `!ks.tab(0,'/workspace/clock.go')||ks.tab(0,'/workspace/clock.go').conflict?.kind==='deleted'`)
	lab.shot("done")
	lab.done()
}

func TestCodeStudioResetKeepsOwnWorkBrowser(t *testing.T) {
	before := codeStudioLabBefore()
	keeps := func(name string, run func(lab *codeStudioChangesLab)) {
		t.Run(name, func(t *testing.T) {
			lab := newCodeStudioChangesLab(t)
			run(lab)
			lab.done()
		})
	}
	// What a reset did to the disk, apart from the files named.
	others := func(lab *codeStudioChangesLab, when string, but ...string) {
		lab.t.Helper()
		wanted := map[string]string{}
		for path, text := range before {
			if !slices.Contains(but, path) {
				wanted[path] = text
			}
		}
		lab.wantDisk(when, wanted)
	}

	keeps("text that is not saved", func(lab *codeStudioChangesLab) {
		lab.second()
		lab.open(1, codeStudioLabOrbits)
		lab.keys("My orbits ")
		lab.open(0, codeStudioLabStore)
		lab.keys("// mine\n")
		lab.card()
		lab.click(`kc.button('reset')`)
		lab.until("the question names both tabs, also the one of the other window", `ks.choice('reset')&&kc.question().includes(kc.word('resetUnsaved','What is not saved stays in its tab: {{names}}.',{names:'store.go, orbits.md'}))`)
		lab.shot("question")
		lab.click(`ks.choice('reset')`)
		lab.until("the card is done", `kc.state()==='reset'`)
		others(lab, "after the reset")
		lab.is("the text of the first window stays, unsaved", `ks.text(0,'/workspace/store.go').startsWith('// mine\n')&&ks.text(0,'/workspace/store.go').includes('seen()')&&ks.tab(0,'/workspace/store.go').modified`)
		lab.is("the text of the second window, too", `ks.text(1,'/workspace/docs/orbits.md')==='My orbits # Orbits\n'&&ks.tab(1,'/workspace/docs/orbits.md').modified`)
		lab.until("both know that the disk has something else", `ks.docNotice(0)&&ks.docNotice(1)`)
		lab.shot("unsaved")
	})

	keeps("a file edited after the task", func(lab *codeStudioChangesLab) {
		lab.open(0, codeStudioLabStore)
		lab.card()
		lab.caret(0)
		lab.keys("// mine\n")
		lab.saveFile()
		lab.until("it is saved", `!ks.tab(0,'/workspace/store.go').modified`)
		mine := lab.disk("local", codeStudioLabStore)
		lab.reset("reset")
		lab.until("the question about it", `ks.choice('all')&&kc.question().includes(kc.word('resetConflictTitleOne','{{name}} was changed since then',{name:'store.go'}))`)
		lab.wantDisk("while the question is open", map[string]string{"store.go": mine, "clock.go": "package orbit\n\nvar now = 1\n", "old.go": "(no file)"})
		lab.click(`ks.choice('unchanged')`)
		lab.until("the others are done", `kc.rows().filter(row=>row.dataset.state==='reset').length===3`)
		others(lab, "after the reset of the others", "store.go")
		lab.wantDisk("a file that was edited stays", map[string]string{"store.go": mine})
		lab.shot("others")

		lab.reset("reset", "all")
		lab.until("the card is done", `kc.state()==='reset'`)
		others(lab, "after the reset of everything")
		if !slices.Contains(lab.kept(), codeStudioLabStore+"\x00"+mine) {
			lab.fatal("the history has only %q", lab.kept())
		}
		lab.click(`ks.notice(0).querySelector('[data-notice-action="undo"]')`)
		lab.untilDisk("local", codeStudioLabStore, mine)
		lab.until("the tab has it, too", `ks.text(0,'/workspace/store.go').startsWith('// mine\n')`)
	})

	keeps("a file that Aura has deleted", func(lab *codeStudioChangesLab) {
		lab.write("local", "/workspace/old.go", "package orbit\n\n// old\n")
		lab.do(`await CodeStudioApp.command('refreshFiles',['/workspace'],ks.windows()[0].windowId)`)
		lab.open(0, "/workspace/old.go")
		lab.keys("// mine\n")
		lab.remove("local", "/workspace/old.go")
		lab.card()
		lab.click(`kc.row('old.go').querySelector('.cs-iconbtn')`)
		lab.click(`ks.choice('reset')`)
		lab.untilDisk("local", "/workspace/old.go", before["old.go"])
		lab.until("only this file was reset", `kc.told('old.go').startsWith('reset|')&&kc.told('store.go').startsWith('changed|')`)
		lab.is("the text in its tab stays", `ks.text(0,'/workspace/old.go')==='// mine\npackage orbit\n\n// old\n'&&ks.tab(0,'/workspace/old.go').modified`)

		// Somebody has made a file of this name in the meantime: it does not go without a question.
		lab.change(func() { lab.rows[2].restored = false; lab.files["local"]["/workspace/old.go"] = "// new\n" })
		lab.do(`await kc.mount()`)
		lab.until("the row says so", `kc.row('old.go')&&kc.told('old.go').includes(kc.word('changedSince','changed since then'))`)
		lab.click(`kc.row('old.go').querySelector('.cs-iconbtn')`)
		lab.click(`ks.choice('reset')`)
		lab.until("the question", `ks.choice('all')&&!ks.choice('unchanged')`)
		lab.click(`ks.choice('cancel')`)
		lab.wantDisk("after the cancelled question", map[string]string{"old.go": "// new\n"})
	})

	keeps("a file that Aura has moved", func(lab *codeStudioChangesLab) {
		lab.open(0, codeStudioLabOrbits)
		lab.keys("Mine ")
		lab.saveFile()
		lab.untilDisk("local", codeStudioLabOrbits, "Mine # Orbits\n")
		lab.keys("and more ")
		lab.card()
		lab.reset("reset")
		lab.until("the question names the new place", `ks.choice('all')&&kc.question().includes('orbits.md')`)
		lab.click(`ks.choice('all')`)
		lab.until("the card is done", `kc.state()==='reset'`)
		others(lab, "after the reset")
		if !slices.Contains(lab.kept(), codeStudioLabOrbits+"\x00Mine # Orbits\n") {
			lab.fatal("the history has only %q", lab.kept())
		}
		lab.is("what was not saved stays", `ks.text(0,'/workspace/docs/orbits.md')==='Mine and more # Orbits\n'&&ks.tab(0,'/workspace/docs/orbits.md').modified`)
	})

	keeps("a file that is too large for the history", func(lab *codeStudioChangesLab) {
		large := "package orbit\n\n// mine, and very large\n"
		lab.change(func() { lab.files["local"][codeStudioLabClock], lab.tooLarge[codeStudioLabClock] = large, true })
		lab.card()
		lab.reset("reset")
		lab.until("the question names it, without a tick", `ks.dialog().querySelector('[data-tick]')&&!ks.dialog().querySelector('[data-tick]').checked&&kc.question().includes(kc.word('resetLostTitle','Of these there is no copy afterwards.'))`)
		lab.shot("question")
		lab.click(`ks.choice('all')||ks.choice('unchanged')`)
		lab.until("the others are done", `kc.rows().filter(row=>row.dataset.state==='reset').length===3`)
		others(lab, "without the tick", "clock.go")
		lab.wantDisk("without the tick", map[string]string{"clock.go": large})
		lab.reset("reset")
		lab.until("nothing can be done without the tick", `ks.choice('all')&&ks.choice('all').disabled`)
		lab.click(`ks.dialog().querySelector('[data-tick]')`)
		lab.click(`ks.choice('all')`)
		lab.until("the card is done", `kc.state()==='reset'`)
		others(lab, "with the tick")
	})

	keeps("the SSH connection breaks in the middle", func(lab *codeStudioChangesLab) {
		lab.overSSH()
		lab.open(0, codeStudioLabClock)
		lab.keys("// not saved\n")
		lab.change(func() { lab.breaksAt = 2 })
		lab.card()
		lab.reset("reset")
		lab.until("the card says what was reached", `kc.told('store.go').startsWith('reset|')&&kc.rows().filter(row=>!row.querySelector('small').hidden).length===3&&kc.notes()`)
		lab.is("the button is back and nothing is lost from view", `!kc.button('reset').hasAttribute('aria-disabled')&&kc.state()==='changed'`)
		lab.wantDisk("after the break", map[string]string{"store.go": before["store.go"], "clock.go": "package orbit\n\nvar now = 1\n", "old.go": "(no file)", "docs/orbits.md": "# Orbits\n"})
		lab.is("the reason names the other computer, and the text that is not saved stays", `kc.told('clock.go').includes('dev@10.0.0.5')&&kc.notes().split('dev@10.0.0.5').length===2&&ks.text(0,'/workspace/clock.go').startsWith('// not saved\n')&&ks.tab(0,'/workspace/clock.go').modified`)
		lab.shot("broken")
		// What is written between the two attempts is asked for: trying again is not an order to overwrite.
		lab.write(codeStudioLabRemote, codeStudioLabClock, "// mine\n")
		lab.click(`kc.one('.cs-changes-notes .cs-btn')`)
		lab.until("the question", `ks.choice('all')&&kc.question().includes('clock.go')`)
		lab.click(`ks.choice('unchanged')`)
		lab.until("the rest is done", `kc.rows().filter(row=>row.dataset.state==='reset').length===3`)
		others(lab, "after the second attempt", "clock.go")
		lab.wantDisk("after the second attempt", map[string]string{"clock.go": "// mine\n"})
		for _, body := range lab.resets {
			if strings.Contains(body, "force") {
				lab.fatal("nobody has agreed to %s", body)
			}
		}

		// A request that fails as a whole has changed nothing, and says so.
		gate := lab.hold("POST", "/restore")
		lab.reset("reset")
		lab.arrived(gate)
		gate.refuse(502)
		lab.until("the reason", `kc.notes().includes('dev@10.0.0.5')&&kc.state()==='changed'&&!kc.button('reset').hasAttribute('aria-disabled')`)
		lab.wantDisk("after the refused request", map[string]string{"clock.go": "// mine\n"})
		lab.is("the text that is not saved is still there", `ks.text(0,'/workspace/clock.go').startsWith('// not saved\n')&&ks.tab(0,'/workspace/clock.go').modified`)
	})
}

func TestCodeStudioResetAnswersBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.change(func() {
		lab.rows[2].lost = true
		lab.refuses = map[string]string{codeStudioLabStore: "permission_denied", codeStudioLabClock: "file_changed", codeStudioLabOrbits: "write_failed"}
	})
	lab.card()
	reason := func(name string) string {
		return lab.page.MustEval(`name=>kc.told(name).split('|')[3]`, name).Str()
	}
	if reason("old.go") == "" {
		lab.fatal("nobody says that the old content was never kept")
	}
	lab.reset("reset")
	lab.until("the reasons in the rows", `['store.go','clock.go','orbits.md'].every(name=>kc.told(name).split('|')[3])`)
	seen := map[string]string{}
	for _, name := range []string{"store.go", "clock.go", "old.go", "orbits.md"} {
		text := reason(name)
		if other, twice := seen[text]; twice || strings.Contains(text, "_") {
			lab.fatal("%s has the reason %q, like %s", name, text, other)
		}
		seen[text] = name
	}
	lab.shot("reasons")

	// While the server works the window goes to another workspace, where there is a file of the same name.
	lab.change(func() { lab.refuses = map[string]string{}; lab.rows[2].lost = false })
	lab.do(`await kc.mount()`)
	lab.open(0, codeStudioLabStore)
	gate := lab.hold("POST", "/restore")
	lab.reset("reset")
	lab.arrived(gate)
	lab.do(fmt.Sprintf(`await ks.command(0,'switchWorkspace',%q)`, codeStudioLabRemote))
	lab.until("the other computer", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted`)
	lab.open(0, codeStudioLabStore)
	gate.letGo()
	lab.untilDisk("local", codeStudioLabStore, codeStudioLabBefore()["store.go"])
	lab.do(`await new Promise(resolve=>setTimeout(resolve,400))`)
	lab.is("the file of the other computer is untouched", `ks.text(0,'/workspace/store.go')==='package other\n'&&!ks.tab(0,'/workspace/store.go').conflict`)
	lab.do(`await ks.command(0,'switchWorkspace','local')`)
	lab.until("back home", `ks.windows()[0].workspaceId==='local'&&ks.windows()[0].booted`)
	lab.do(`await kc.mount()`)
	lab.until("the card knows what has happened", `kc.state()==='reset'`)

	// A card of a task that the server has forgotten, and a window that closes while it answers.
	lab.change(func() { lab.state = "forgotten" })
	lab.do(`kc.id='cp2';await kc.mount()`)
	lab.until("the card says so", `kc.state()==='gone'`)
	lab.change(func() { lab.state = "sealed" })
	late := lab.hold("GET", "checkpoints/cp3")
	lab.do(`kc.id='cp3';await kc.mount()`)
	lab.arrived(late)
	lab.do(`await codeStudioTest.closeWindow(ks.windows()[0].windowId);await csWait(()=>!ks.windows().length,5000)`)
	late.letGo()
	lab.do(`await new Promise(resolve=>setTimeout(resolve,300))`)
	lab.done()
}
