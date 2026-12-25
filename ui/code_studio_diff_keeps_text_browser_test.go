package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What happens in a comparison is text of the file: it has a draft, comes back after a crash and is never written over.

const (
	codeStudioDiffFile = `ks.windows()[0].openTabs.find(tab=>!tab.kind&&tab.path==='/workspace/go.mod')`
	codeStudioDiffNew  = `ks.front(0).diff?.surface?.editors.b.state.doc.toString()`
	codeStudioDiffOld  = `ks.front(0).diff?.left?.doc.toString()`
	codeStudioDiffBack = `[...ks.root(0).querySelectorAll('.cs-diff [data-diff-act="revert"]')]`
)

func TestCodeStudioDiffKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const orbit = "module orbit\n\ngo 1.27\n\nrequire a v1\n"
	lab.versions = map[string]string{"v-old": "module before\n\ngo 1.27\n\nrequire b v2\n"}
	lab.write("local", "/workspace/go.mod", orbit)
	draft := func(text string) {
		t.Helper()
		lab.until("the draft of "+text, `(await ks.drafts()).some(([path,text])=>path==='/workspace/go.mod'&&text===`+"`"+text+"`"+`)`)
	}
	shows := func(what, text string) {
		t.Helper()
		lab.until(what, `ks.front(0).kind==='diff'&&`+codeStudioDiffNew+`===`+"`"+text+"`"+`&&`+codeStudioDiffFile+`?.content===`+"`"+text+"`"+`&&`+codeStudioDiffFile+`.modified`)
	}

	// The old version beside a file that nobody has open.
	lab.open(0, "/workspace/go.mod")
	lab.do(`const head=ks.root(0).querySelector('[data-section="timeline"]');if(head.getAttribute('aria-expanded')!=='true')head.click()`)
	const row = `ks.root(0).querySelector('.cs-timeline-item[data-kind="save"]')`
	lab.until("the old version in the list", row)
	time.Sleep(600 * time.Millisecond) // The commits come a moment later and move it.
	lab.click(row)
	lab.until("the comparison", codeStudioDiffBack+`.length===2`)
	lab.do(`ks.command(0,'closeTab',ks.windows()[0].openTabs.indexOf(` + codeStudioDiffFile + `))`)
	lab.front("diff")
	lab.until("the file to be closed", `!`+codeStudioDiffFile+`&&`+codeStudioDiffBack+`.length===2`)

	// One block comes over from the other side. The page breaks down before anybody has saved.
	const taken = "module orbit\n\ngo 1.27\n\nrequire b v2\n"
	lab.click(codeStudioDiffBack + `[1]`)
	shows("the block in the file", taken)
	draft(taken)
	lab.crash()
	shows("the block after the crash", taken)
	lab.shot("crash")

	// The page goes right after the last key.
	lab.click(`ks.front(0).diff.surface.editors.b.contentDOM`)
	lab.press(input.ControlLeft, input.Home)
	lab.keys("my ")
	lab.reload()
	shows("the last key after a reload", "my "+taken)
	if lab.disk("local", "/workspace/go.mod") != orbit {
		lab.fatal("the file was written")
	}
	lab.click(`ks.front(0).diff.surface.editors.b.contentDOM`)
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", "/workspace/go.mod", "my "+taken)
	lab.until("a saved file to have no copy", `!(await ks.drafts()).length`)

	// Somebody else writes the file while the page is away: what the disk has now is one side, the typed text the other.
	const other = "module other\n\ngo 1.27\n\nrequire c v3\n"
	lab.press(input.ControlLeft, input.Home)
	lab.keys("all ")
	lab.write("local", "/workspace/go.mod", other)
	lab.reload()
	lab.click(`ks.docNotice(0)?.querySelector('[data-notice="compare"]')`)
	lab.until("both texts", codeStudioDiffOld+`===`+"`"+other+"`"+`&&`+codeStudioDiffNew+`===`+"`all my "+taken+"`")
	lab.until("the notice above them, which does not lead to itself", `ks.docNotice(0).querySelector('[data-notice="overwrite"]')&&!ks.docNotice(0).querySelector('[data-notice="compare"]')`)
	lab.shot("conflict")
	const mixed = "all my module orbit\n\ngo 1.27\n\nrequire c v3\n"
	lab.click(codeStudioDiffBack + `[1]`)
	shows("a block from the disk", mixed)
	lab.reload()
	shows("it after a reload", mixed)
	lab.until("the text of the disk beside it", codeStudioDiffOld+`===`+"`"+other+"`")

	// The disk changes once more while the comparison is on screen.
	const again = "module again\n\ngo 1.27\n\nrequire c v3\n"
	lab.write("local", "/workspace/go.mod", again)
	time.Sleep(2600 * time.Millisecond) // The disk is not asked twice in a row.
	lab.do(`window.dispatchEvent(new Event('focus'))`)
	lab.until("the newest text of the disk", codeStudioDiffOld+`===`+"`"+again+"`")
	lab.is("the typed text stays", codeStudioDiffNew+`===`+"`"+mixed+"`")
	lab.click(`ks.docNotice(0).querySelector('[data-notice="overwrite"]')`)
	lab.untilDisk("local", "/workspace/go.mod", mixed)
	lab.until("nothing to be left", `!`+codeStudioDiffFile+`.modified&&!`+codeStudioDiffFile+`.conflict&&!(await ks.drafts()).length`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

// Another tab of the browser was closed with unsaved text. A comparison that shows the file finds this text and not only the disk.
func TestCodeStudioDiffFindsTextOfAClosedPageBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	first := lab.page
	page := first.Browser().MustPage().Timeout(120 * time.Second)
	page.MustSetViewport(1440, 920, 1, false)
	lab.load(page, first.MustInfo().URL)
	lab.ready(1)
	lab.open(0, "/workspace/docs/api.md")
	second := lab.page

	lab.page = first
	lab.page.MustActivate()
	lab.open(0, "/workspace/go.mod")
	lab.keys("closed ")
	lab.until("its copy", `(await ks.drafts()).some(([path,text])=>path==='/workspace/go.mod'&&text.startsWith('closed '))`)
	go first.EachEvent(func(*proto.PageJavascriptDialogOpening) bool {
		_ = proto.PageHandleJavaScriptDialog{Accept: true}.Call(first) // The user leaves all the same.
		return true
	})()
	first.MustClose()

	lab.page = second
	lab.page.MustActivate()
	lab.do(`ks.command(0,'compare-with')`)
	lab.until("the list of files", `document.querySelector('.cs-command-palette input')`)
	lab.keys("go.mod")
	lab.until("the file in it", `document.querySelector('.cs-cp-item')?.innerText.includes('go.mod')`)
	lab.press(0, input.Enter)
	lab.until("the text that was never saved", codeStudioDiffNew+`==='closed module orbit\n'&&`+codeStudioDiffFile+`?.modified`)
	lab.shot("closed-page")
	lab.click(`ks.front(0).diff.surface.editors.b.contentDOM`)
	lab.press(input.ControlLeft, input.Home)
	lab.keys("still ")
	lab.reload()
	lab.until("both texts of both pages", `ks.front(0).kind==='diff'&&`+codeStudioDiffNew+`==='still closed module orbit\n'`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

// A file takes the place of another one whose text is unsaved in a comparison. The comparison goes on with the file that lies
// there now, and the text of before is kept under a free name.
func TestCodeStudioDiffOfAReplacedFileBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("root ")
	lab.do(`ks.command(0,'compare-saved')`)
	lab.until("the comparison with the disk", codeStudioDiffOld+`==='# Orbit\n'&&`+codeStudioDiffNew+`==='root # Orbit\n'`)
	lab.open(0, "/workspace/docs/README.md")
	lab.keys("docs ")
	lab.front("diff")
	lab.until("the file in the tree", `ks.row(0,'/workspace/docs/README.md')`)
	lab.do(`ks.row(0,'/workspace/docs/README.md').focus()`)
	lab.press(input.ControlLeft, input.KeyX)
	lab.do(`ks.row(0,'/workspace/go.mod').focus()`)
	lab.press(input.ControlLeft, input.KeyV)
	lab.click(`ks.choice('replace')`)
	lab.untilDisk("local", codeStudioReadme, "# Docs\n")
	lab.until("the other file in the comparison", codeStudioDiffOld+`==='# Docs\n'&&`+codeStudioDiffNew+`==='docs # Docs\n'`)
	lab.click(`ks.front(0).diff.surface.editors.b.contentDOM`)
	lab.press(input.ControlLeft, input.Home)
	lab.keys("new ")
	const texts = `JSON.stringify(ks.windows()[0].openTabs.filter(tab=>!tab.kind&&tab.modified).map(tab=>tab.content).sort())`
	lab.is("every text is in its own tab", texts+`===JSON.stringify(['new docs # Docs\n','root # Orbit\n'])`)
	lab.is("no error", `!window.fixtureErrors.length`)
}

// The comparison took the text of an SVG from its tab. That tab is closed, and the file is opened again as a picture beside the
// comparison: what is typed there then turns the picture into the editor of this text.
func TestCodeStudioDiffBesideAPictureKeepsTextBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const files = `ks.windows()[0].openTabs.filter(tab=>!tab.kind&&tab.path==='/workspace/mark.svg')`
	const diff = `ks.windows()[0].openTabs.find(tab=>tab.kind==='diff').diff`
	const shown = diff + `?.surface?.editors.b.state.doc.toString()`
	lab.write("local", codeStudioMark, codeStudioMarkText)
	lab.show(codeStudioMark)
	lab.click(`ks.root(0).querySelector('.cs-viewer [data-tool="source"]')`)
	lab.until("its source", `ks.editor(0)&&`+files+`[0].content.startsWith('<svg')`)
	lab.open(0, "/workspace/README.md")
	lab.open(0, "/workspace/go.mod")
	lab.do(`ks.command(0,'compare-with')`)
	lab.until("the list of files", `document.querySelector('.cs-command-palette input')`)
	lab.keys("mark.svg")
	lab.until("the file in it", `document.querySelector('.cs-cp-item')?.innerText.includes('mark.svg')`)
	lab.press(0, input.Enter)
	lab.until("the comparison", shown+`?.startsWith('<svg')`)
	lab.do(`ks.command(0,'split-right')`)
	lab.until("two halves", `ks.root(0).querySelectorAll('.code-studio-split-pane').length===2`)
	lab.do(`ks.command(0,'closeTab',ks.windows()[0].openTabs.indexOf(` + files + `[0]))`)
	lab.until("the tab to be closed", files+`.length===0&&`+diff+`&&ks.windows()[0].splitMode==='right'`)
	lab.click(`ks.root(0).querySelector('[data-split-pane="primary"] .cm-content')`)
	lab.do(`await CodeStudioApp.openFile('/workspace/mark.svg',true,ks.windows()[0].windowId)`)
	lab.until("the picture beside the comparison", `ks.root(0).querySelector('[data-split-pane="primary"] .cs-viewer .cs-picture')&&`+diff+`.surface`)
	lab.shot("picture")
	lab.click(diff + `.surface.editors.b.contentDOM`)
	lab.press(input.ControlLeft, input.Home)
	lab.keys("<!-- typed -->")
	const typed = "`<!-- typed -->" + codeStudioMarkText + "`"
	lab.until("the editor of the typed text beside it", files+`.length===1&&`+files+`[0].content===`+typed+`&&`+files+`[0].modified&&`+shown+`===`+typed+`&&ks.root(0).querySelector('[data-split-pane="primary"] .cm-content')`)
	lab.shot("typed")
	lab.reload()
	lab.until("the typed text after a reload", files+`.length===1&&`+files+`[0].content===`+typed+`&&`+files+`[0].modified`)
	lab.is("no error", `!window.fixtureErrors.length`)
}
