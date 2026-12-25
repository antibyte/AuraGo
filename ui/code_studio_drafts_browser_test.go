package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// The copies of unsaved text that the browser keeps: how they come back, and who may not touch them.

func TestCodeStudioDraftComesBackBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, "/workspace/go.mod")
	lab.keys("mine ")
	lab.open(0, "/workspace/docs/api.md")
	lab.keys("gone ")
	lab.open(0, codeStudioReadme)
	lab.keys("kept ")

	// The page goes right after the last key. Meanwhile somebody else changes one file and deletes another one.
	lab.write("local", "/workspace/go.mod", "module other\n")
	lab.remove("local", "/workspace/docs/api.md")
	lab.reload()
	lab.until("the text to come back", `ks.text(0,'/workspace/README.md')==='kept # Orbit\n'&&ks.tab(0,'/workspace/README.md').modified`)
	lab.until("the quiet notice", `ks.docNotice(0)?.dataset.csTone==='quiet'`)
	lab.shot("back")
	lab.is("it asks for nothing and takes no keyboard", `ks.docNotice(0).getAttribute('role')==='status'&&!ks.dialog()&&!ks.docNotice(0).contains(document.activeElement)`)

	lab.do(`await ks.open(0,'/workspace/go.mod')`)
	lab.until("the bar of a file that is another one on disk", `ks.tab(0,'/workspace/go.mod').conflict?.kind==='changed'&&ks.docNotice(0)`)
	lab.shot("changed")
	lab.is("both texts are there", `ks.text(0,'/workspace/go.mod')==='mine module orbit\n'`)
	lab.click(`ks.docNotice(0).querySelector('[data-notice="compare"]')`)
	lab.until("the comparison with what the disk has now", `ks.front(0).kind==='diff'&&ks.front(0).diff?.surface&&ks.front(0).diff.left.doc.toString()==='module other\n'&&ks.front(0).diff.surface.editors.b.state.doc.toString()==='mine module orbit\n'`)
	lab.shot("compare")
	lab.press(input.AltLeft, input.KeyW)

	lab.do(`await ks.open(0,'/workspace/docs/api.md')`)
	lab.until("the text of a file that was deleted", `ks.tab(0,'/workspace/docs/api.md').conflict?.kind==='deleted'&&ks.text(0,'/workspace/docs/api.md').startsWith('gone ')`)
	lab.shot("deleted")

	// Discard is one step of undo.
	lab.do(`await ks.open(0,'/workspace/README.md')`)
	lab.click(`ks.docNotice(0).querySelector('[data-notice="discard"]')`)
	lab.until("the text on disk", `ks.text(0,'/workspace/README.md')==='# Orbit\n'&&!ks.tab(0,'/workspace/README.md').modified`)
	lab.until("its copy to go", `(await ks.drafts()).every(([path])=>path!=='/workspace/README.md')`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.is("undo brings it back", `ks.text(0,'/workspace/README.md')==='kept # Orbit\n'`)
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", codeStudioReadme, "kept # Orbit\n")
	lab.until("a saved file to have no copy", `(await ks.drafts()).every(([path])=>path!=='/workspace/README.md')`)
}

// A busy browser drops what a page sends to the database right before it goes. Here the database never confirms anything.
func TestCodeStudioDraftOfTheLastMomentBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("first ")
	lab.until("a copy", `(await ks.drafts()).some(([,text])=>text==='first # Orbit\n')`)
	lab.do(`const real=IDBDatabase.prototype.transaction,nothing=()=>({});IDBDatabase.prototype.transaction=function(stores,mode){return mode==='readwrite'?{objectStore:()=>({put:nothing,get:nothing,delete:nothing}),commit(){}}:real.call(this,stores,mode);}`)
	lab.keys("then the last ")
	lab.reload()
	lab.until("the text of the last moment", `ks.text(0,'/workspace/README.md')==='first then the last # Orbit\n'&&ks.tab(0,'/workspace/README.md').modified`)
	left := `Object.keys(localStorage).filter(key=>key.startsWith('aurago.codeStudio.draftsLeft.'))`
	lab.is("the database has it now, and only the database", `!`+left+`.length&&(await ks.drafts()).some(([,text])=>text==='first then the last # Orbit\n')`)

	// Who stays leaves nothing behind.
	lab.caret(0)
	lab.keys("more ")
	lab.do(`dispatchEvent(new Event('pagehide'))`)
	lab.until("the second place to be empty again", `!`+left+`.length&&(await ks.drafts()).some(([,text])=>text.includes('more '))`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

func TestCodeStudioDraftsOfTwoPagesBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.second()
	lab.open(0, codeStudioReadme)
	lab.keys("one ")
	lab.open(1, codeStudioReadme)
	lab.keys("two ")
	// Two windows of one page share the copy: what was typed last comes back after a crash.
	lab.until("the copy of the last text", `JSON.stringify(await ks.drafts())==='[["/workspace/README.md","two # Orbit\\n"]]'`)
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", codeStudioReadme, "two # Orbit\n")
	lab.until("the copy of the first window, whose text is still on screen", `ks.text(0,'/workspace/README.md')==='one # Orbit\n'&&JSON.stringify(await ks.drafts())==='[["/workspace/README.md","one # Orbit\\n"]]'`)

	// Another tab of the browser reads the file from disk and leaves the text of the first one alone.
	first := lab.page
	page := first.Browser().MustPage().Timeout(120 * time.Second)
	page.MustSetViewport(1440, 920, 1, false)
	lab.load(page, first.MustInfo().URL)
	lab.ready(1)
	lab.open(0, codeStudioReadme)
	time.Sleep(2 * time.Second)
	lab.is("no text is in two places", `ks.text(0,'/workspace/README.md')==='two # Orbit\n'&&!ks.tab(0,'/workspace/README.md').modified`)
	lab.keys("three ")
	lab.until("two copies", `(await ks.drafts()).length===2`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.until("one copy", `(await ks.drafts()).length===1`)
	lab.is("the copy of the first page stays", `(await ks.drafts())[0][1]==='one # Orbit\n'`)

	// The first page is closed for good. Its text comes back where the workspace is opened next.
	first.MustClose()
	lab.reload()
	lab.until("the text of the closed page", `ks.text(0,'/workspace/README.md')==='one # Orbit\n'&&ks.tab(0,'/workspace/README.md').conflict?.kind==='changed'`)
	lab.shot("closed-page")
}

func TestCodeStudioDraftsStayPrivateBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	stored := `ks.root(0).querySelector('[data-setting="draftsStored"]')`
	lab.write("local", "/workspace/.env", "TOKEN=old\n")
	lab.open(0, "/workspace/.env")
	lab.keys("# ")
	lab.open(0, codeStudioReadme)
	lab.keys("private ")
	time.Sleep(1600 * time.Millisecond)
	lab.is("a file with secrets has no copy", `JSON.stringify((await ks.drafts()).map(([path])=>path))==='["/workspace/README.md"]'`)

	lab.do(`ks.command(0,'open-settings')`)
	lab.until("the settings to count it", stored+`&&!`+stored+`.disabled`)
	lab.do(stored + `.scrollIntoView({block:'center'})`)
	lab.shot("settings")
	lab.click(stored)
	lab.until("the question", `ks.choice('delete')`)
	lab.is("no key deletes by accident", `document.activeElement.dataset.choice!=='delete'`)
	lab.click(`ks.choice('delete')`)
	lab.until("no copy to be left", stored+`.disabled&&!(await ks.drafts()).length`)
	lab.is("the text is still in its tab", `ks.text(0,'/workspace/README.md').startsWith('private ')`)

	// Switched off: nothing new is kept.
	lab.click(`ks.root(0).querySelector('[data-setting="drafts"]')`)
	lab.open(0, codeStudioReadme)
	lab.keys("very ")
	time.Sleep(1600 * time.Millisecond)
	lab.is("nothing is kept", `!(await ks.drafts()).length`)

	// A private window may refuse the storage. Everything else works.
	lab.page.MustEvalOnNewDocument(`Object.defineProperty(window,'indexedDB',{value:{open(){throw new DOMException('no','SecurityError')}}});localStorage.removeItem('aurago.codeStudio.settings.v1')`)
	lab.reload()
	lab.open(0, codeStudioReadme)
	lab.keys("without a storage ")
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", codeStudioReadme, "without a storage # Orbit\n")
	lab.do(`ks.command(0,'open-settings')`)
	lab.until("one line that says so", `ks.root(0).querySelector('[data-draft-trouble="unavailable"]')`)
	lab.shot("unavailable")
	lab.is("no error", `!window.fixtureErrors.length`)
}
