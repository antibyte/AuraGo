package ui

import (
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What the parts of the AI in Code Studio stand on: files that something else has written, and work that is running.

// desktopEventsFixture stands in for the event stream of the desktop.
const desktopEventsFixture = `(()=>{
	let listeners=[];
	window.AuraSSE={on:(type,fn)=>{if(type==='virtual_desktop_event')listeners.push(fn);},off:(_type,fn)=>{listeners=listeners.filter(item=>item!==fn);}};
	window.csEvents={count:()=>listeners.length,tell:(type,payload)=>listeners.slice().forEach(fn=>fn({id:'e',type,payload}))};
})()`

func TestCodeStudioFilesWrittenElsewhereBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.page.MustEvalOnNewDocument(desktopEventsFixture)
	lab.reload()
	lab.second()
	const apiFile, remoteFile = "/workspace/docs/api.md", "/workspace/remote.txt"
	reads := func(workspace, path string) int { return len(lab.requests("GET file " + workspace + " " + path)) }
	tell := func(event, payload string) { lab.do(fmt.Sprintf(`csEvents.tell(%q,%s)`, event, payload)) }
	shows := func(window int, path, text string) {
		t.Helper()
		lab.until(fmt.Sprintf("%q in window %d", text, window), fmt.Sprintf(`ks.text(%d,%q)===%q`, window, path, text))
	}

	// Clean tabs in both windows. In the first one there is something to undo, and the caret stands in the text.
	lab.open(1, codeStudioReadme)
	lab.open(0, codeStudioReadme)
	lab.keys("My ")
	lab.press(input.ControlLeft, input.KeyS)
	lab.untilDisk("local", codeStudioReadme, "My # Orbit\n")
	shows(1, codeStudioReadme, "My # Orbit\n")
	lab.is("one reader for both windows", `csEvents.count()===1`)
	before := reads("local", codeStudioReadme)
	lab.write("local", codeStudioReadme, "Line of Aura\nMy # Orbit\n")
	tell("desktop_changed", `{operation:'write_file',path:'README.md'}`)
	shows(0, codeStudioReadme, "Line of Aura\nMy # Orbit\n")
	shows(1, codeStudioReadme, "Line of Aura\nMy # Orbit\n")
	if count := reads("local", codeStudioReadme) - before; count != 1 {
		lab.fatal("one change was read %d times", count)
	}
	lab.is("nothing is unsaved", `!ks.windows().some(w=>w.openTabs.some(tab=>tab.modified))`)
	lab.keys("own ")
	shows(0, codeStudioReadme, "Line of Aura\nMy own # Orbit\n")
	for range 3 {
		lab.press(input.ControlLeft, input.KeyZ)
	}
	shows(0, codeStudioReadme, "# Orbit\n")

	// The first window has unsaved text now: it keeps it and asks, the other one follows.
	lab.write("local", codeStudioReadme, "Second line of Aura\n")
	tell("desktop_changed", `{operation:'move_path',old_path:'elsewhere.md',new_path:'README.md'}`)
	shows(1, codeStudioReadme, "Second line of Aura\n")
	lab.until("the question about the file", `ks.docNotice(0)`)
	lab.is("the text stays", `ks.text(0,'/workspace/README.md')==='# Orbit\n'&&!ks.docNotice(1)`)
	lab.shot("unsaved")

	// New files, deleted ones, and a tab behind the others.
	lab.open(1, apiFile)
	lab.write("local", "/workspace/plan.md", "# Plan\n")
	lab.remove("local", codeStudioReadme)
	tell("desktop_changed", `{operation:'write_file',path:'plan.md'}`)
	tell("desktop_changed", `{operation:'delete_path',path:'README.md'}`)
	lab.until("both in the tree", `ks.row(0,'/workspace/plan.md')&&!ks.row(0,'/workspace/README.md')&&ks.row(1,'/workspace/plan.md')&&!ks.row(1,'/workspace/README.md')`)
	lab.until("the tab knows that its file is gone", `ks.tab(1,'/workspace/README.md').conflict?.kind==='deleted'`)
	lab.do(`ks.command(1,'closeTab',ks.windows()[1].openTabs.indexOf(ks.tab(1,'/workspace/README.md')))`)
	lab.until("it closes without a question, because nobody has typed in it", `!ks.tab(1,'/workspace/README.md')&&!ks.dialog()`)

	// The second window goes to another computer. A file of the same name there is another file.
	lab.do(`await ks.command(1,'switchWorkspace','ws-1')`)
	lab.until("the other computer", `ks.windows()[1].workspaceId==='ws-1'&&ks.windows()[1].booted`)
	lab.open(1, codeStudioReadme)
	lab.open(1, remoteFile)
	before = reads("local", codeStudioReadme)
	lab.write("ws-1", codeStudioReadme, "# Written by Aura\n")
	tell("code_studio_file_changed", `{workspace_id:'ws-1',path:'/workspace/README.md'}`)
	shows(1, codeStudioReadme, "# Written by Aura\n")
	lab.is("the local file is another one", `ks.text(0,'/workspace/README.md')==='# Orbit\n'`)
	if count := reads("local", codeStudioReadme) - before; count != 0 {
		lab.fatal("the file of the other workspace was read %d times", count)
	}
	// A command names no file: what is in front and what is behind it can both be other ones.
	lab.write("ws-1", codeStudioReadme, "# Written by a command\n")
	lab.write("ws-1", remoteFile, "remote, too\n")
	tell("code_studio_file_changed", `{workspace_id:'ws-1',path:''}`)
	shows(1, remoteFile, "remote, too\n")
	shows(1, codeStudioReadme, "# Written by a command\n")
	lab.caret(1)
	lab.keys("mine ")
	lab.write("ws-1", remoteFile, "theirs\n")
	tell("code_studio_file_changed", `{workspace_id:'ws-1',path:'/workspace/remote.txt'}`)
	lab.until("the question on the other computer", `ks.docNotice(1)`)
	lab.is("the text stays there, too", `ks.text(1,'/workspace/remote.txt')==='mine remote, too\n'`)

	lab.do(`ks.windows().forEach(w=>w.openTabs.forEach(tab=>{tab.modified=false;}));ks.windows().map(w=>w.windowId).forEach(id=>codeStudioTest.closeWindow(id));await csWait(()=>!ks.windows().length,5000)`)
	lab.is("without a window nobody listens", `csEvents.count()===0`)
	if errors := lab.page.MustEval(`()=>fixtureErrors.join('; ')`).Str(); strings.TrimSpace(errors) != "" {
		t.Fatal(errors)
	}
}

func TestCodeStudioRunningAIWorkBrowser(t *testing.T) {
	page, check, _, _ := newCodeStudioSurface(t, 1400, 840)
	page.MustEval(auraStreamFixture)
	page.MustEval(`()=>{window.csWork={item:()=>csRoot().querySelector('[data-status-item="ai-work"]'),list:()=>[...document.querySelectorAll('.cs-ai-work > li')]};}`)

	check("a task of Aura stands in the status bar with its name and its time", `async()=>{
		if(csWork.item())return 'it says so before anything runs';
		await csAura.ask('Räum den Speicher auf\nund zwar gründlich');
		const item=await csWait(csWork.item,3000);
		item.click();await csWait(()=>csWork.list().length,3000);await csSurface.frame();
		const [row]=csWork.list(),[label,time,stop]=row.children;
		return csWork.list().length===1&&label.textContent==='Räum den Speicher auf'&&/\d/.test(time.textContent)&&!stop.disabled&&item.getAttribute('aria-expanded')==='true'?'':row.outerHTML;
	}`)
	check("Stop there ends the request and closes the list", `async()=>{
		csWork.list()[0].querySelector('.cs-btn').click();
		await csWait(()=>csAura.turns.at(-1).stopped&&!csWork.item()&&!csWork.list().length,3000);
		return csState().aura.running?'the task still runs':csAura.last().querySelector('.cs-aura-end')?'':'the panel does not say that it was stopped';
	}`)
	check("the list closes by itself when the work is done, and the editor has the keyboard", `async()=>{
		const turn=await csAura.ask('Noch etwas');
		(await csWait(csWork.item,3000)).click();await csWait(()=>csWork.list().length,3000);
		turn.end('Fertig');await csWait(()=>!csWork.list().length&&!csWork.item(),3000);
		return document.activeElement===document.body?'nobody has the keyboard':'';
	}`)
	check("a window that closes ends what it has started", `async()=>{
		const turn=await csAura.ask('Bau weiter');
		codeStudioTest.closeWindow(csState().windowId);
		(await csWait(()=>document.querySelector('.cs-modal [data-choice="end"]'),3000)).click();await csWait(()=>!CodeStudioApp.instances.size,5000);
		return turn.aborted?'':'the task goes on without its window';
	}`)
	if errors := page.MustEval(`()=>fixtureErrors.join('; ')`).Str(); errors != "" {
		t.Fatal(errors)
	}
}
