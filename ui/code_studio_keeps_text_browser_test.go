package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// The promise of Code Studio: what somebody typed never gets lost. Each test here is one way in which it once did. They
// work with keys and clicks of the browser, with answers that are late or fail, and with two windows.

const codeStudioReadme = "/workspace/README.md"

func TestCodeStudioKeepsTextWhileConnectingBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	connect := lab.hold("POST", "/connect")
	lab.do(`ks.command(0,'switchWorkspace','ws-1')`)
	lab.arrived(connect)
	lab.until("a word about where the window is going", `ks.root(0).querySelector('[data-ws-banner]:not([hidden])')?.innerText.includes('Build box')&&ks.root(0).querySelector('[data-ws-banner-action="cancel"]')`)
	lab.shot("connecting")
	lab.keys("typed while connecting ")
	connect.letGo()
	lab.until("the question about the new text", `ks.choice('save')`)
	lab.is("the text and the workspace are still there", `ks.windows()[0].workspaceId==='local'&&ks.text(0,'/workspace/README.md').startsWith('typed while connecting ')`)
	lab.click(`ks.choice('save')`)
	lab.untilDisk("local", codeStudioReadme, "typed while connecting # Orbit\n")
	lab.until("the other workspace", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted`)

	// What was given up stays given up, what came after it is asked about.
	lab.do(`await ks.command(0,'switchWorkspace','local')`)
	lab.open(0, codeStudioReadme)
	lab.keys("one ")
	connect = lab.hold("POST", "/connect")
	lab.do(`ks.command(0,'switchWorkspace','ws-1')`)
	lab.click(`ks.choice('discard')`)
	lab.arrived(connect)
	lab.caret(0)
	lab.keys("two ")
	connect.letGo()
	lab.until("the question about the newer text", `ks.choice('save')`)
	lab.click(`ks.choice('cancel')`)
	lab.is("nothing is lost and nothing has changed", `ks.windows()[0].workspaceId==='local'&&ks.text(0,'/workspace/README.md').startsWith('two one typed')`)

	// Somebody who does not want to wait stays where they are, with their text.
	connect = lab.hold("POST", "/connect")
	lab.do(`ks.command(0,'switchWorkspace','ws-1')`)
	lab.click(`ks.choice('discard')`)
	lab.arrived(connect)
	lab.click(`ks.root(0).querySelector('[data-ws-banner-action="cancel"]')`)
	lab.until("the banner to go", `!ks.root(0).querySelector('[data-ws-banner]:not([hidden])')`)
	connect.letGo()
	time.Sleep(300 * time.Millisecond)
	lab.is("the window stays", `ks.windows()[0].workspaceId==='local'&&!ks.dialog()&&ks.text(0,'/workspace/README.md').startsWith('two one typed')&&!ks.windows()[0].workspaceSwitching`)
}

// Whoever chooses a workspace while the last choice is still on its way gets the new one, not silence.
func TestCodeStudioLastWorkspaceCountsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	files := lab.hold("GET", "files")
	lab.do(`ks.command(0,'switchWorkspace','ws-1')`)
	lab.arrived(files)
	lab.until("the other workspace opens", `ks.windows()[0].workspaceId==='ws-1'&&!ks.windows()[0].booted`)
	lab.do(`ks.command(0,'switchWorkspace','local')`)
	lab.until("the container, although the other one was not open yet", `ks.windows()[0].workspaceId==='local'&&ks.windows()[0].booted`)
	files.letGo()

	connect := lab.hold("POST", "/connect")
	lab.do(`window.first=ks.command(0,'switchWorkspace','ws-1');window.again=ks.command(0,'switchWorkspace','ws-1')`)
	lab.arrived(connect)
	lab.do(`await ks.command(0,'switchWorkspace','local')`)
	connect.letGo()
	lab.is("a connection under way is called off", `await first===false&&await again===false&&ks.windows()[0].workspaceId==='local'&&!ks.windows()[0].workspaceSwitching`)

	// Both choices in one breath: one window, one workspace, and it is the last one.
	lab.do(`ks.command(0,'switchWorkspace','ws-1');await ks.command(0,'switchWorkspace','local');await ks.command(0,'switchWorkspace','ws-1')`)
	lab.until("the last one", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted&&!ks.windows()[0].workspaceSwitching`)
	lab.is("nothing broke", `!ks.about().errors.length&&!ks.dialog()`)
}

func TestCodeStudioReplaceKeepsTextOfOtherWindowsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.second()
	lab.open(1, codeStudioReadme)
	lab.keys("in window two ")
	lab.open(1, "/workspace/docs/README.md")
	lab.click(`ks.row(0,'/workspace/docs')`)
	lab.until("the folder", `ks.row(0,'/workspace/docs/README.md')`)
	lab.do(`ks.row(0,'/workspace/docs/README.md').focus()`)
	lab.press(input.ControlLeft, input.KeyX)
	lab.do(`ks.row(0,'/workspace/go.mod').focus()`)
	lab.press(input.ControlLeft, input.KeyV)
	lab.until("the question about the name", `ks.choice('replace')`)
	lab.shot("question")
	lab.is("it says that the other window has unsaved text", `/other window|anderen Fenster/.test(ks.dialog().innerText)`)
	lab.click(`ks.choice('replace')`)
	lab.untilDisk("local", codeStudioReadme, "# Docs\n")
	lab.until("the move to end", `ks.notice(0)`)
	time.Sleep(400 * time.Millisecond)
	lab.shot("after")
	lab.is("the unsaved text is still in window two", `ks.windows()[1].openTabs.some(tab=>tab.modified&&ks.text(1,tab.path).startsWith('in window two '))`)
}

// The tree of a window does not know every name. Then the server refuses, and the question says the same.
func TestCodeStudioTakenNameOfTheServerBrowser(t *testing.T) {
	const path = "/workspace/docs/go.mod"
	lab := newCodeStudioTextLab(t)
	lab.second()
	lab.click(`ks.row(0,'/workspace/docs')`)
	lab.until("the folder", `ks.row(0,'/workspace/docs/README.md')`)
	lab.write("local", path, "module docs\n")
	module := lab.disk("local", "/workspace/go.mod")
	lab.open(1, path)
	lab.keys("in window two ")
	lab.click(`ks.row(0,'/workspace/go.mod')`)
	lab.is("the first window does not know the name", `!ks.row(0,'/workspace/docs/go.mod')`)
	lab.do(`ks.row(0,'/workspace/go.mod').focus()`)
	lab.press(input.ControlLeft, input.KeyX)
	lab.do(`ks.row(0,'/workspace/docs').focus()`)
	lab.press(input.ControlLeft, input.KeyV)
	lab.until("the question about the name", `ks.choice('replace')`)
	lab.shot("question")
	if asked := lab.requests("PATCH file"); len(asked) != 1 || lab.disk("local", path) != "module docs\n" {
		lab.fatal("the server was asked %d times and has %q", len(asked), lab.disk("local", path))
	}
	lab.is("it says that the other window has unsaved text", `/other window|anderen Fenster/.test(ks.dialog().innerText)`)
	lab.is("Enter would not replace anything", `document.activeElement.dataset.choice==='keep'`)
	lab.click(`ks.choice('replace')`)
	lab.untilDisk("local", path, module)
	lab.until("the move to end", `ks.notice(0)`)
	time.Sleep(400 * time.Millisecond)
	lab.is("the unsaved text is still in window two", `ks.windows()[1].openTabs.some(tab=>tab.modified&&ks.text(1,tab.path).startsWith('in window two module docs'))`)
}

// At the start the workspace of last time connects first. Whoever does not wait works in the local one; the answer that
// comes later changes nothing there.
func TestCodeStudioStartLeavesTextAloneBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, "/workspace/go.mod")
	lab.do(`await ks.command(0,'switchWorkspace','ws-1')`)
	lab.until("the other workspace", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted`)
	connect := lab.hold("POST", "/connect")
	lab.load(lab.page, lab.page.MustInfo().URL)
	lab.helpers()
	lab.arrived(connect)
	lab.shot("waiting")
	lab.click(`ks.root(0).querySelector('[data-ws-banner-action="local"]')`)
	lab.until("the local workspace", `ks.windows()[0].workspaceId==='local'&&ks.windows()[0].booted`)
	lab.open(0, codeStudioReadme)
	lab.keys("typed at the start ")
	lab.do(`window.csTabsBefore=ks.windows()[0].openTabs.slice()`)
	connect.letGo()
	time.Sleep(1200 * time.Millisecond)
	lab.is("the window is as it was", `ks.windows()[0].workspaceId==='local'&&ks.text(0,'/workspace/README.md').startsWith('typed at the start # Orbit')
		&&ks.windows()[0].openTabs.length===csTabsBefore.length&&csTabsBefore.every((tab,index)=>ks.windows()[0].openTabs[index]===tab)`)
	lab.keys("and later ")
	lab.is("typing goes on at the same place", `ks.text(0,'/workspace/README.md').startsWith('typed at the start and later # Orbit')`)
}

func TestCodeStudioDraftSurvivesCrashBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("an hour of work ")
	time.Sleep(2500 * time.Millisecond)
	lab.crash()
	lab.until("the text to come back", `ks.text(0,'/workspace/README.md')==='an hour of work # Orbit\n'`)
	lab.shot("back")
	lab.is("it is unsaved, and the disk is as it was", `ks.tab(0,'/workspace/README.md').modified`)
	if text := lab.disk("local", codeStudioReadme); text != "# Orbit\n" {
		t.Fatalf("the file was written: %q", text)
	}
}

func TestCodeStudioDesktopFilesAreLocalBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.do(`await ks.command(0,'switchWorkspace','ws-1')`)
	lab.open(0, codeStudioReadme)
	lab.do(`codeStudioTest.openApp('code-studio',{path:'/workspace/README.md'})`)
	lab.until("a window with the files of this computer", `ks.windows().length===2&&ks.windows()[1].booted&&ks.text(1,'/workspace/README.md')==='# Orbit\n'`)
	lab.is("the first window stays on the other computer", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[1].workspaceId==='local'&&ks.text(0,'/workspace/README.md')==='# The other computer\n'`)
	lab.do(`codeStudioTest.openApp('code-studio',{path:'/workspace/go.mod'})`)
	lab.until("the same window to take the next file", `ks.windows().length===2&&ks.text(1,'/workspace/go.mod')==='module orbit\n'`)

	// The same for a file dropped on the window with the other computer, also when that one has no such file.
	lab.do(`const dataTransfer=new DataTransfer(),target=ks.root(0).querySelector('[data-editor]');dataTransfer.setData('application/x-aurago-desktop-files',JSON.stringify({paths:['docs/api.md']}));
		for(const type of ['dragover','drop'])target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer}));`)
	lab.until("the dropped file in the window of this computer", `ks.front(1).path==='/workspace/docs/api.md'&&!ks.front(1).problem`)
	lab.is("the other computer was not asked", `ks.windows().length===2&&ks.windows()[0].openTabs.length===1`)
	if asked := lab.requests("GET file " + codeStudioLabRemote + " /workspace/docs/api.md"); len(asked) != 0 {
		t.Fatalf("the other computer was asked for a file of this one: %v", asked)
	}

	// A file that was never there is not said to be deleted.
	lab.do(`await CodeStudioApp.openFile('/workspace/never.txt',true,ks.windows()[0].windowId)`)
	lab.until("the plain answer", `ks.root(0).querySelector('[data-statusbar]').textContent.includes(t('codeStudio.problemNotHere',{name:'never.txt'}))||ks.root(0).querySelector('[data-statusbar]').textContent.includes('There is no never.txt here')`)
}

func TestCodeStudioLateQuestionLeavesFocusBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.second()
	lab.open(0, codeStudioReadme)
	lab.keys("one ")
	save := lab.hold("PUT", "file")
	lab.press(input.ControlLeft, input.KeyS)
	lab.arrived(save)
	lab.press(input.AltLeft, input.KeyW)
	lab.open(1, "/workspace/go.mod")
	lab.keys("typing ")
	save.refuse(500)
	lab.until("the question of the first window", `ks.choice('save')`)
	lab.keys("in window two ")
	lab.shot("question")
	lab.is("every key went to the second window", `ks.focus()===1&&ks.text(1,'/workspace/go.mod').startsWith('typing in window two ')`)
	lab.is("the question lies in its own window", `ks.frame(0).contains(ks.dialog())`)
	lab.click(`ks.dialog().querySelector('h2,p')`)
	lab.until("the question to have the keyboard once somebody goes there", `ks.dialog().contains(document.activeElement)&&document.activeElement.dataset.choice!=='discard'`)
	lab.press(0, input.Escape)
	lab.is("the text is still there", `!ks.dialog()&&ks.text(0,'/workspace/README.md').startsWith('one ')`)
}

func TestCodeStudioClosingWaitsForSaveBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("x")
	save := lab.hold("PUT", "file")
	lab.press(input.ControlLeft, input.KeyS)
	lab.arrived(save)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.is("the letter is gone again", `ks.text(0,'/workspace/README.md')==='# Orbit\n'`)
	lab.press(input.AltLeft, input.KeyW)
	lab.until("a word about the wait", `ks.notice(0)`)
	lab.shot("waits")
	lab.is("the tab waits for the save", `!!ks.tab(0,'/workspace/README.md')`)
	save.letGo()
	lab.until("the question, because the disk has another text now", `ks.choice('save')`)
	lab.click(`ks.choice('save')`)
	lab.until("the tab to close", `!ks.tab(0,'/workspace/README.md')`)
	if text := lab.disk("local", codeStudioReadme); text != "# Orbit\n" {
		t.Fatalf("the disk ends with %q, not with what was seen last", text)
	}
}

func TestCodeStudioCommitMessageIsKeptBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	message := `ks.root(0).querySelector('[data-git-commit-msg]')`
	show := func() {
		t.Helper()
		lab.do(`ks.command(0,'showView','git')`)
		lab.until("the message field", message+`?.getClientRects().length`)
	}
	show()
	lab.click(message)
	lab.keys("Explain why")
	lab.reload()
	show()
	lab.until("the message after a reload", message+`.value==='Explain why'`)
	// Nobody ever sees the message in the field of the other repository, not even for a moment.
	lab.do(`window.csWrongPlace=[];const look=()=>{const field=` + message + `;if(ks.windows()[0]?.workspaceId==='ws-1'&&field?.getClientRects().length&&field.value)csWrongPlace.push(field.value);window.csLooking=requestAnimationFrame(look);};look();
		await ks.command(0,'switchWorkspace','ws-1')`)
	show()
	lab.is("the other repository has none", message+`.value===''&&!csWrongPlace.length`)
	time.Sleep(600 * time.Millisecond)
	lab.is("and gets none later", message+`.value===''&&!csWrongPlace.length`)
	lab.do(`cancelAnimationFrame(csLooking)`)
	lab.do(`await ks.command(0,'switchWorkspace','local')`)
	show()
	lab.until("the message after a change of the workspace", message+`.value==='Explain why'`)
	lab.do(`const id=ks.windows()[0].windowId;await codeStudioTest.closeWindow(id);await csWait(()=>!ks.windows().length);codeStudioTest.openApp('code-studio');await csWait(()=>ks.windows().length===1&&ks.windows()[0].booted)`)
	show()
	lab.until("the message in a new window", message+`.value==='Explain why'`)

	// Correcting the last commit puts another text into the field. Both survive.
	lab.do(`ks.command(0,'git-amend')`)
	lab.until("the message of the last commit", message+`.value==='First'`)
	lab.click(message)
	lab.press(input.ControlLeft, input.End)
	lab.keys(" and better")
	time.Sleep(2500 * time.Millisecond)
	lab.crash()
	show()
	lab.until("the correction after a crash", message+`.value==='First and better'`)
	lab.do(`ks.root(0).querySelector('[data-git-amend-cancel]').click()`)
	lab.until("the message that was typed before it", message+`.value==='Explain why'`)
}

func TestCodeStudioSaveDuringRenameBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	rename := func(from, to string) *codeStudioGate {
		t.Helper()
		lab.do(`ks.row(0,'` + from + `').focus()`)
		lab.press(0, input.F2)
		lab.until("the name field", `ks.root(0).querySelector('[data-tree-name]')`)
		lab.press(input.ControlLeft, input.KeyA)
		lab.keys(to)
		gate := lab.hold("PATCH", "file")
		lab.press(0, input.Enter)
		lab.arrived(gate)
		return gate
	}
	lab.open(0, codeStudioReadme)
	gate := rename(codeStudioReadme, "NOTES.md")
	lab.caret(0)
	lab.keys("during the rename ")
	lab.press(input.ControlLeft, input.KeyS)
	gate.letGo()
	lab.untilDisk("local", "/workspace/NOTES.md", "during the rename # Orbit\n")
	lab.until("the tab to be saved", `!ks.tab(0,'/workspace/NOTES.md').modified`)
	if text := lab.disk("local", codeStudioReadme); text != "(no file)" {
		t.Fatalf("the old name is back: %q", text)
	}

	// Auto save has no key of its own that could be pressed again.
	lab.do(`localStorage.setItem('aurago.codeStudio.settings.v1',JSON.stringify({autoSave:'afterDelay'}))`)
	lab.reload()
	lab.open(0, "/workspace/NOTES.md")
	gate = rename("/workspace/NOTES.md", "LATER.md")
	lab.caret(0)
	lab.keys("auto ")
	time.Sleep(1500 * time.Millisecond)
	gate.letGo()
	lab.untilDisk("local", "/workspace/LATER.md", "auto during the rename # Orbit\n")
}

func TestCodeStudioReplaceSavesBackgroundTabsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.do(`localStorage.setItem('aurago.codeStudio.settings.v1',JSON.stringify({autoSave:'afterDelay'}))`)
	lab.reload()
	lab.open(0, "/workspace/docs/api.md")
	lab.open(0, codeStudioReadme)
	lab.do(`ks.command(0,'showView','search')`)
	lab.click(`ks.root(0).querySelector('[data-search-form]').elements.q`)
	lab.keys("satellites")
	lab.until("the results", `ks.root(0).querySelector('[data-search-replace-toggle]')&&/2/.test(ks.root(0).querySelector('[data-search-summary]').innerText)`)
	lab.do(`const form=ks.root(0).querySelector('[data-search-form]');if(!form.elements.replace.getClientRects().length)ks.root(0).querySelector('[data-search-replace-toggle]').click()`)
	lab.click(`ks.root(0).querySelector('[data-search-form]').elements.replace`)
	lab.keys("moons")
	lab.click(`ks.root(0).querySelector('[data-search-replace-all]')`)
	lab.click(`ks.dialog()&&(ks.choice('replace')||ks.dialog().querySelector('[data-confirm]'))`)
	lab.until("the background tab to have the new text", `ks.text(0,'/workspace/docs/api.md')==='moons here\nand moons there\n'`)
	lab.untilDisk("local", "/workspace/docs/api.md", "moons here\nand moons there\n")
	lab.until("the tab to be saved", `!ks.tab(0,'/workspace/docs/api.md').modified`)
}
