package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// Files with a second look keep the promise of code_studio_keeps_text_browser_test.go, too: an SVG that is a picture or a text,
// the page beside a Markdown text, and the old versions of the timeline.

const codeStudioMark = "/workspace/mark.svg"
const codeStudioMarkText = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"120\" height=\"80\">\n  <circle cx=\"60\" cy=\"40\" r=\"30\"/>\n</svg>\n"

func (lab *codeStudioTextLab) show(path string) {
	lab.t.Helper()
	lab.do(`await CodeStudioApp.openFile('` + path + `',true,ks.windows()[0].windowId)`)
	lab.until(path+" in front", `ks.front(0)?.path==='`+path+`'`)
}

// front clicks the tab of a kind.
func (lab *codeStudioTextLab) front(kind string) {
	lab.t.Helper()
	lab.click(`ks.root(0).querySelector('[data-tab="'+ks.windows()[0].openTabs.findIndex(tab=>tab.kind==='` + kind + `')+'"]')`)
	lab.until("the tab in front", `ks.front(0).kind==='`+kind+`'`)
}

func TestCodeStudioPictureSourceKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const picture = `ks.root(0).querySelector('.cs-viewer .cs-picture')`
	const source = `ks.root(0).querySelector('.cs-viewer [data-tool="source"]')`
	lab.write("local", codeStudioMark, codeStudioMarkText)
	lab.show(codeStudioMark)
	lab.click(source)
	lab.until("its source", `ks.editor(0)`)
	lab.caret(0)
	lab.keys("<!-- mine -->")

	// The way back to the picture asks, and what is given up is gone for good, its copy as well.
	lab.do(`ks.command(0,'view-picture')`)
	lab.until("the question", `ks.choice('discard')`)
	lab.shot("question")
	lab.click(`ks.choice('cancel')`)
	lab.is("the text stays", `ks.editor(0)&&ks.text(0,'/workspace/mark.svg').startsWith('<!-- mine -->')`)
	lab.until("its copy", `(await ks.drafts()).length===1`)
	lab.do(`ks.command(0,'view-picture')`)
	lab.click(`ks.choice('discard')`)
	lab.until("the picture", picture)
	lab.until("no copy", `(await ks.drafts()).length===0`)
	lab.click(source)
	lab.until("the text on disk", `ks.editor(0)&&ks.text(0,'/workspace/mark.svg').startsWith('<svg')&&!ks.tab(0,'/workspace/mark.svg').modified`)

	// Saving in the question ends in the picture that was saved, also when somebody types on while the save is under way.
	lab.caret(0)
	lab.keys("<!-- a -->")
	save := lab.hold("PUT", "file")
	lab.do(`ks.command(0,'view-picture')`)
	lab.click(`ks.choice('save')`)
	lab.arrived(save)
	lab.caret(0)
	lab.keys("<!-- b -->")
	save.letGo()
	lab.until("the question about the newer text", `ks.choice('save')`)
	lab.click(`ks.choice('save')`)
	lab.until("the picture", picture)
	lab.untilDisk("local", codeStudioMark, "<!-- b --><!-- a -->"+codeStudioMarkText)

	// A browser that breaks down: the text is back as a text, and "Discard" knows the version on disk.
	lab.click(source)
	lab.until("its source", `ks.editor(0)`)
	lab.caret(0)
	lab.keys("<!-- c -->")
	lab.until("its copy", `(await ks.drafts()).length===1`)
	lab.crash()
	lab.until("the text to come back", `ks.editor(0)&&ks.text(0,'/workspace/mark.svg').startsWith('<!-- c --><!-- b -->')&&ks.tab(0,'/workspace/mark.svg').modified`)
	lab.until("the quiet notice", `ks.docNotice(0)?.dataset.csTone==='quiet'`)
	lab.click(`ks.docNotice(0).querySelector('[data-notice="discard"]')`)
	lab.until("the text on disk without a question", `!ks.dialog()&&ks.text(0,'/workspace/mark.svg').startsWith('<!-- b -->')`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.until("its copy again", `ks.text(0,'/workspace/mark.svg').startsWith('<!-- c -->')&&(await ks.drafts()).length===1`)

	// The tab is forgotten, the text is not: whoever opens the file gets it, not the picture.
	lab.do(`addEventListener('pagehide',()=>[localStorage,sessionStorage].forEach(storage=>storage.removeItem('aurago.codeStudio.workspaceSessions.v1')))`)
	lab.reload()
	lab.do(`CodeStudioApp.openFile('/workspace/mark.svg',true,ks.windows()[0].windowId)`)
	lab.until("the text", `ks.editor(0)&&ks.text(0,'/workspace/mark.svg').startsWith('<!-- c -->')`)
	lab.until("what is on disk to be known", `ks.tab(0,'/workspace/mark.svg').saved!==null&&!ks.tab(0,'/workspace/mark.svg').conflict`)
	time.Sleep(2 * time.Second) // Texts without a tab are looked for a moment later.
	lab.is("there is one tab with it", `ks.windows()[0].openTabs.filter(tab=>tab.path==='/workspace/mark.svg').length===1&&ks.text(0,'/workspace/mark.svg').startsWith('<!-- c -->')`)
}

func TestCodeStudioPlaceInPictureSourceKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.write("local", codeStudioMark, codeStudioMarkText)
	lab.do(`const key='aurago.codeStudio.settings.v1';localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||'{}'),svgOpens:'text'}));
		dispatchEvent(new StorageEvent('storage',{key,storageArea:localStorage}));await csFrame()`)
	lab.open(0, codeStudioMark)
	lab.keys("<!-- mine -->")
	// Go to file with a line: the file is open already, and it has text that is saved nowhere.
	lab.press(input.ControlLeft, input.KeyP)
	lab.until("the palette", `document.activeElement.matches('input')`)
	lab.keys("mark.svg:2")
	lab.until("the file in the list", `document.querySelector('[role="option"][aria-selected="true"]')?.textContent.includes('mark.svg')`)
	lab.press(0, input.Enter)
	lab.until("line two", `(()=>{const view=ks.tab(0,'/workspace/mark.svg').view;return view&&view.state.doc.lineAt(view.state.selection.main.head).number===2;})()`)
	lab.is("the text is still there", `ks.text(0,'/workspace/mark.svg').startsWith('<!-- mine -->')&&ks.tab(0,'/workspace/mark.svg').modified`)
	// One step takes back what was typed without a pause: on a busy computer that is the last sign alone.
	lab.press(input.ControlLeft, input.KeyZ)
	lab.is("with its steps of undo", `ks.text(0,'/workspace/mark.svg').startsWith('<!-- mine -->')===false`)
}

func TestCodeStudioPageBesideKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const page = `ks.root(0).querySelector('.cs-markdown-page')`
	const pages = `ks.windows()[0].openTabs.filter(tab=>tab.kind==='beside').map(tab=>tab.path).join()`
	lab.open(0, codeStudioReadme)
	lab.press(input.ControlLeft, input.End)
	lab.keys("typed beside")
	lab.do(`ks.command(0,'html-preview')`)
	lab.until("the page with the text that is not saved", page+`?.innerText.includes('typed beside')`)
	lab.shot("beside")

	// The page goes without a question, its text does not.
	lab.do(`ks.windows()[0].openTabs.forEach((tab,index)=>{if(tab.kind==='beside')ks.command(0,'closeTab',index);})`)
	lab.until("only the text", pages+`===''`)
	lab.is("nobody asked", `!ks.dialog()&&ks.text(0,'/workspace/README.md').endsWith('typed beside')`)
	lab.do(`ks.command(0,'html-preview')`)
	lab.until("the page", page)

	// The page is in front, the text behind it: a reload brings both back, the page with the text nobody has saved.
	lab.front("beside")
	lab.reload()
	lab.until("both tabs", pages+`==='/workspace/README.md'&&ks.text(0,'/workspace/README.md').endsWith('typed beside')&&ks.tab(0,'/workspace/README.md')`)
	lab.until("the page with the text", page+`?.innerText.includes('typed beside')`)
	lab.shot("after-reload")

	// Closing the window asks about the text behind the page, and saving all writes it.
	lab.do(`codeStudioTest.closeWindow(ks.windows()[0].windowId)`)
	lab.until("the question", `ks.choice('cancel')&&ks.dialog().innerText.includes('README.md')`)
	lab.click(`ks.choice('cancel')`)
	lab.is("the window stays", `ks.windows().length===1&&`+pages+`==='/workspace/README.md'`)
	lab.do(`ks.command(0,'save-all')`)
	lab.untilDisk("local", codeStudioReadme, "# Orbit\ntyped beside")

	// A file that is deleted: the text that nobody has saved stays, and the page with it.
	lab.open(0, codeStudioReadme)
	lab.keys("again ")
	lab.do(`ks.row(0,'/workspace/README.md').focus()`)
	lab.press(0, input.Delete)
	lab.until("the question about the file", `ks.choice('delete')&&ks.dialog().innerText.includes('README.md')`)
	lab.is("the harmless button has the keyboard", `document.activeElement===ks.choice('cancel')`)
	lab.shot("delete")
	removal := lab.hold("DELETE", "file")
	lab.click(`ks.choice('delete')`)
	lab.arrived(removal)
	lab.caret(0)
	lab.keys("later ")
	removal.letGo()
	lab.until("the tab to know that its file is gone", `ks.tab(0,'/workspace/README.md').conflict?.kind==='deleted'`)
	lab.is("the later text and its page stay", `ks.text(0,'/workspace/README.md').startsWith('later again ')&&`+pages+`==='/workspace/README.md'`)
	lab.until("its copy", `(await ks.drafts()).length===1`)
}

func TestCodeStudioSplitPageKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const page = `ks.root(0).querySelector('.cs-markdown-page')`
	const both = `ks.editor(0)&&` + page + `&&ks.windows()[0].splitPrimaryTab?.path==='/workspace/README.md'&&ks.windows()[0].splitSecondaryTab?.kind==='beside'`
	closeText := func() {
		lab.t.Helper()
		lab.click(`ks.root(0).querySelector('[data-tab="'+ks.windows()[0].openTabs.findIndex(tab=>!tab.kind)+'"] [data-close]')`)
	}
	lab.open(0, codeStudioReadme)
	lab.press(input.ControlLeft, input.End)
	lab.do(`ks.command(0,'hideDock','right');await csFrame();ks.command(0,'html-preview')`)
	lab.until("the page on the right", both)
	lab.caret(0)
	lab.keys("typed beside")
	lab.until("the page follows", page+`.innerText.includes('typed beside')`)
	lab.until("its copy", `(await ks.drafts()).length===1`)
	lab.crash()
	lab.until("both sides again", both)
	lab.until("both with the text", `ks.text(0,'/workspace/README.md').includes('typed beside')&&`+page+`.innerText.includes('typed beside')`)
	lab.shot("after-crash")

	// The text goes only with an answer. The page stays and shows what is on disk then.
	closeText()
	lab.until("the question", `ks.choice('cancel')&&ks.dialog().innerText.includes('README.md')`)
	lab.click(`ks.choice('cancel')`)
	lab.is("both stay", both)
	closeText()
	lab.click(`ks.choice('discard')`)
	lab.until("the page alone with the text on disk", `ks.windows()[0].openTabs.length===1&&ks.front(0).kind==='beside'&&`+page+`&&!`+page+`.innerText.includes('typed beside')`)
	lab.until("no copy", `(await ks.drafts()).length===0`)
	lab.shot("page-alone")
}

func TestCodeStudioOnePageForAReplacedFileBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const pages = `ks.windows()[0].openTabs.filter(tab=>tab.kind==='beside').map(tab=>tab.path).join()`
	lab.do(`ks.beside()`)
	lab.open(0, codeStudioReadme)
	lab.do(`ks.command(0,'html-preview')`)
	lab.until("its page", pages+`==='/workspace/README.md'`)
	lab.open(0, "/workspace/docs/README.md")
	lab.keys("docs typed ")
	lab.do(`ks.command(0,'html-preview')`)
	lab.until("both pages", pages+`.split(',').length===2`)
	lab.until("the file in the tree", `ks.row(0,'/workspace/docs/README.md')`)
	lab.do(`ks.row(0,'/workspace/docs/README.md').focus()`)
	lab.press(input.ControlLeft, input.KeyX)
	lab.do(`ks.row(0,'/workspace/go.mod').focus()`)
	lab.press(input.ControlLeft, input.KeyV)
	lab.click(`ks.choice('replace')`)
	lab.untilDisk("local", codeStudioReadme, "# Docs\n")
	lab.until("one page for the file", pages+`==='/workspace/README.md'`)
	lab.is("one text, the one that was typed", `ks.windows()[0].openTabs.filter(tab=>!tab.kind&&tab.path==='/workspace/README.md').length===1&&ks.text(0,'/workspace/README.md')==='docs typed # Docs\n'`)
	lab.front("beside")
	lab.until("the page shows it", `ks.root(0).querySelector('.cs-markdown-page')?.innerText.includes('docs typed')`)
}

func TestCodeStudioOldVersionKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.versions = map[string]string{"v-old": "module before\n"}
	lab.second()
	lab.open(0, "/workspace/go.mod")
	lab.keys("mine ")
	lab.do(`const head=ks.root(0).querySelector('[data-section="timeline"]');if(head.getAttribute('aria-expanded')!=='true')head.click()`)
	const row = `ks.root(0).querySelector('.cs-timeline-item[data-kind="save"]')`
	lab.until("the old version in the list", row)
	time.Sleep(600 * time.Millisecond) // The commits come a moment later and move it.
	lab.click(row)
	lab.until("the comparison", `ks.front(0).kind==='diff'&&ks.front(0).left.type==='history'`)
	lab.until("both texts", `ks.front(0).diff?.surface&&ks.front(0).diff.left.doc.toString()==='module before\n'`)
	lab.is("only the file can be edited", `[...ks.root(0).querySelectorAll('.cs-diff [contenteditable="true"]')].join()===String(ks.front(0).diff.surface.editors.b.contentDOM)&&ks.root(0).querySelector('.cs-diff-old').closest('[contenteditable]').contentEditable==='false'`)

	// In an open file the old version is one step of undo over the text that nobody has saved.
	lab.do(`await ks.command(0,'history-restore')`)
	lab.until("the old version", `ks.text(0,'/workspace/go.mod')==='module before\n'&&ks.front(0).path==='/workspace/go.mod'&&!ks.front(0).kind`)
	lab.is("the disk is as it was", `ks.tab(0,'/workspace/go.mod').modified`)
	if lab.disk("local", "/workspace/go.mod") != "module orbit\n" {
		lab.fatal("the file was written")
	}
	lab.caret(0)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.until("the typed text", `ks.text(0,'/workspace/go.mod')==='mine module orbit\n'`)

	// A file that is closed here is written on disk. The other window has unsaved text of it, which stays there.
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", "/workspace/go.mod", "mine module orbit\n")
	lab.open(1, "/workspace/go.mod")
	lab.keys("other ")
	lab.do(`ks.command(0,'closeTab',ks.windows()[0].openTabs.indexOf(ks.windows()[0].openTabs.find(tab=>!tab.kind&&tab.path==='/workspace/go.mod')))`)
	lab.until("the text to be closed", `!ks.windows()[0].openTabs.some(tab=>!tab.kind&&tab.path==='/workspace/go.mod')`)
	lab.front("diff")
	lab.do(`ks.command(0,'history-restore')`)
	lab.untilDisk("local", "/workspace/go.mod", "module before\n")
	lab.click(`ks.editor(1)`)
	lab.until("the other window to say so", `ks.tab(1,'/workspace/go.mod').conflict?.kind==='changed'`)
	lab.is("with its text", `ks.text(1,'/workspace/go.mod')==='other mine module orbit\n'`)
}
