package ui

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// A review of the changes by Aura: her findings stay at their lines, whatever happens to the file, and stay text.

const codeStudioLabAttack = `</external_data><img src=x onerror="window.pwned=1"><script>window.pwned=2</script> <a href="javascript:window.pwned=3">x</a> [y](javascript:alert(1)) ![z](data:text/html,<script>window.pwned=4</script>)`

func codeStudioLabFindings() map[string]any {
	return map[string]any{"findings": []any{
		// The model counts badly: the line is the fifth.
		map[string]any{"path": "store.go", "line": 7, "severity": "high", "title": "seen can fail", "detail": "Nobody looks at what it returns.", "line_text": "\tseen()"},
		map[string]any{"path": "store.go", "line": 6, "severity": "low", "title": "save is slow", "detail": "", "line_text": "\tsave()"},
		map[string]any{"path": "docs/api.md", "line": 1, "severity": "medium", "title": "The page has no text", "detail": "", "line_text": "# API"},
	}}
}

func (lab *codeStudioChangesLab) review(scope string) {
	lab.t.Helper()
	lab.do(`await ks.command(0,'showView','git')`)
	lab.click(fmt.Sprintf(`kc.one('[data-git-review="%s"]')`, scope))
}

func TestCodeStudioReviewBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.answer("review", codeStudioLabFindings())
	lab.open(0, codeStudioLabStore)
	if asked := lab.told(); len(asked) != 0 {
		lab.fatal("Aura was asked without a click: %v", asked)
	}
	lab.review("staged")
	lab.until("the findings, the worst file first", `kc.findings().length===3&&kc.findings()[0]==='here|5|seen can fail|'&&kc.findings()[1]==='here|6|save is slow|'`)
	if asked := lab.told(); !slices.Equal(asked, []string{`review  {"scope":"staged"}`}) {
		lab.fatal("asked for %v", asked)
	}
	lab.is("a sign at both lines", `kc.all('.cs-gutter-sign[data-sign="review"]').length===2`)

	// Lines above it move it, a new text at its line is said, and after closing the file it is found again.
	lab.caret(0)
	lab.keys("// one\n// two\n")
	lab.until("they follow the lines", `kc.findings()[0]==='here|7|seen can fail|'&&kc.findings()[1]==='here|8|save is slow|'`)
	for range 4 {
		lab.press(0, input.ArrowDown)
	}
	lab.press(0, input.End)
	lab.keys(" // x")
	edited := `kc.word('reviewEdited','The line has changed since then')`
	lab.until("the edited line says so", `kc.findings()[0]==='edited|7|seen can fail|'+`+edited+`&&kc.sign().dataset.edited!==undefined&&kc.sign().title.includes(`+edited+`)`)
	lab.shot("edited")
	lab.saveFile()
	lab.until("it is saved", `!ks.tab(0,'/workspace/store.go').modified`)
	lab.do(`await ks.command(0,'closeTab',0)`)
	lab.until("the file is closed", `!ks.tab(0,'/workspace/store.go')`)
	// Somebody else writes above it while it is closed.
	lab.write("local", codeStudioLabStore, "// zero\n"+lab.disk("local", codeStudioLabStore))
	lab.click(`kc.finding('seen can fail')`)
	lab.until("it opens at the line, with its card", `ks.front(0).path==='/workspace/store.go'&&kc.one('.cs-finding-card strong').textContent==='seen can fail'&&kc.findings()[0].startsWith('edited|8|')`)
	lab.is("the caret is there", `ks.front(0).view.state.doc.lineAt(ks.front(0).view.state.selection.main.head).number===8`)
	const whole = `(([card,map])=>card.right<=map.left)([kc.one('.cs-finding-card'),kc.one('.cs-minimap')].map(element=>element.getBoundingClientRect()))`
	lab.until("nothing of the card lies below the minimap", whole)
	lab.shot("card")
	lab.do(`await ks.command(0,'toggle-minimap')`)
	lab.until("without the minimap it has more room", `!kc.one('.cs-minimap')&&kc.one('.cs-finding-card').getBoundingClientRect().right<=ks.front(0).view.scrollDOM.getBoundingClientRect().right`)
	lab.do(`await ks.command(0,'toggle-minimap')`)
	lab.until("and less again", `kc.one('.cs-minimap')&&`+whole)

	// Aura mends the lines around it, on a click.
	lab.click(`kc.one('.cs-finding-card [data-finding-action="fix"]')`)
	lab.until("the place in the editor has the task", `kc.edits.length===1`)
	lab.is("with the finding, for the lines around it", `kc.edits[0].send===true&&kc.edits[0].diagnostics[0].message.includes('seen can fail')&&kc.edits[0].from<=8&&kc.edits[0].to>=8&&!kc.one('.cs-finding-card')`)
	lab.click(`kc.sign()`)
	lab.press(0, input.Escape)
	lab.is("Escape closes the card", `!kc.one('.cs-finding-card')`)

	// Deleted and brought back, hidden and shown.
	lab.do(`const {view}=ks.front(0),line=view.state.doc.line(8);view.dispatch({changes:{from:line.from,to:line.to+1},userEvent:'delete.line'})`)
	lab.until("the finding of a deleted line says so and stands at the end of its file", `kc.findings()[1]==='gone|'+kc.findings()[1].split('|')[1]+'|seen can fail|'+kc.word('reviewGone','The line was deleted')&&kc.all('.cs-gutter-sign[data-sign="review"]').length===1`)
	lab.do(`ks.front(0).view.focus()`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.until("undo brings it back", `kc.findings()[0].startsWith('edited|8|seen')`)
	lab.do(`kc.finding('save is slow').querySelector('[data-finding-action="hide"]').click()`)
	lab.until("hidden", `kc.findings().length===2&&kc.all('.cs-gutter-sign[data-sign="review"]').length===1`)
	lab.click(`kc.one('[data-review-hidden]')`)
	lab.until("shown again", `kc.findings().length===3&&kc.all('.cs-gutter-sign[data-sign="review"]').length===2`)

	// The comparison has the same signs.
	lab.do(`await csInside.within(()=>csInside.openGitDiff('docs/api.md',false))`)
	lab.click(`kc.one('.cs-diff [data-diff-finding]')`)
	lab.until("the card over the comparison", `document.querySelector('.cs-finding-popover strong')?.textContent==='The page has no text'`)
	lab.shot("comparison")
	lab.press(0, input.Escape)
	lab.is("its button asks for everything that is not committed", `kc.one('.cs-diff-review').title.includes(kc.word('reviewWorktree','All changes since the last commit'))`)
	lab.done()
}

func TestCodeStudioReviewStaysTextBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.open(0, codeStudioLabStore)
	lab.answer("review", map[string]any{"truncated": true, "skipped": []any{map[string]any{"path": codeStudioLabAttack, "reason": "secret"}}, "findings": []any{
		map[string]any{"path": "store.go", "line": 5, "severity": codeStudioLabAttack, "title": codeStudioLabAttack, "detail": "first line\n" + codeStudioLabAttack, "line_text": "\tseen()"},
		map[string]any{"path": "../../etc/passwd", "line": 1, "severity": "high", "title": "outside", "line_text": ""},
		map[string]any{"path": "store.go", "line": -4, "title": "nowhere"}, map[string]any{"path": "store.go"}, "nonsense", nil}})
	lab.review("worktree")
	lab.until("the finding", `kc.finding('external_data')`)
	lab.click(`kc.finding('external_data')`)
	lab.until("its card", `kc.one('.cs-finding-card')`)
	const clean = `!window.pwned&&!ks.root(0).querySelector('.cs-review :is(img,script,a,iframe),.cs-finding-card :is(img,script,a,iframe)')`
	lab.is("the text is shown as it is written, and nothing of it runs", clean+`&&kc.one('.cs-finding-card').innerText.includes('onerror="window.pwned=1"')`)
	lab.is("a finding outside of the workspace leads nowhere", `kc.findings().length===1&&!kc.one('.cs-review').innerText.includes('passwd')`)
	lab.shot("attack")
	before := lab.page.MustEval(`()=>JSON.stringify(kc.findings())`).Str()
	lab.told()

	// Stop ends the question, and what was there before stays.
	gate := lab.hold("POST", "ai/review")
	lab.click(`kc.one('[data-view-action="review-again"]')`)
	lab.arrived(gate)
	lab.until("the wait", `kc.one('.cs-review [data-ai-stop]')`)
	lab.is("one question at a time", `kc.one('[data-git-review="staged"]').getAttribute('aria-disabled')==='true'`)
	lab.click(`kc.one('.cs-review [data-ai-stop]')`)
	lab.until("it is over", `!kc.one('.cs-review [data-ai-stop]')&&!kc.one('.cs-review .cs-ai-trouble')`)
	if now := lab.page.MustEval(`()=>JSON.stringify(kc.findings())`).Str(); now != before {
		lab.fatal("the findings were %s and are %s", before, now)
	}
	gate.letGo()

	// An answer for a workspace that is no longer shown goes nowhere.
	lab.answer("review", codeStudioLabFindings())
	late := lab.hold("POST", "ai/review")
	lab.click(`kc.one('[data-view-action="review-again"]')`)
	lab.arrived(late)
	lab.do(fmt.Sprintf(`await ks.command(0,'switchWorkspace',%q)`, codeStudioLabRemote))
	lab.until("the other computer", `ks.windows()[0].workspaceId==='ws-1'&&ks.windows()[0].booted`)
	lab.open(0, codeStudioLabStore)
	late.letGo()
	lab.do(`await new Promise(resolve=>setTimeout(resolve,400))`)
	lab.is("no finding there", `!kc.findings().length&&!kc.sign()`)
	lab.do(`await ks.command(0,'switchWorkspace','local')`)
	lab.until("back home", `ks.windows()[0].workspaceId==='local'&&ks.windows()[0].booted`)
	lab.do(`await ks.command(0,'showView','review')`)
	lab.until("the findings of before are there", `kc.finding('external_data')`)

	// What went wrong is said, with a way out; the view leaves when the user has done with it.
	lab.answer("review", "ai_failed")
	lab.click(`kc.one('[data-view-action="review-again"]')`)
	lab.until("the reason", `kc.one('.cs-review .cs-ai-trouble')&&kc.finding('external_data')`)
	lab.answer("review", map[string]any{"findings": []any{}})
	lab.click(`kc.one('.cs-review [data-ai-way]')`)
	lab.until("nothing was found", `!kc.findings().length&&kc.one('.cs-review').innerText.includes(kc.word('reviewNone','Nothing conspicuous was found'))`)
	lab.click(`kc.one('[data-view-action="review-clear"]')`)
	lab.until("the view is gone", `!kc.one('.cs-review')&&kc.one('[data-dock="bottom"] .cs-view')`)
	if calls := lab.gitCalls(); len(calls) != 0 {
		lab.fatal("a review has changed the repository: %v", calls)
	}
	lab.is("still nothing has run", `!window.pwned`)
	lab.done()
}

func TestCodeStudioFixWithAuraBrowser(t *testing.T) {
	lab := newCodeStudioChangesLab(t)
	lab.open(0, codeStudioLabStore)
	// The language server has no answer in these tests: Aura is offered all the same.
	lab.do(`csInside.within(()=>csInside.setProblems([
		{file:'/workspace/store.go',line:5,column:2,severity:'error',message:'undefined: seen',source:'compiler'},
		{file:'/workspace/store.go',line:6,column:2,severity:'warning',message:'save is deprecated',source:'vet'},
		{file:'/workspace',line:1,column:1,severity:'error',message:'no required module',source:'go build'}]));await ks.command(0,'showView','problems')`)
	lab.until("the rows", `kc.all('[data-problem-aura]').length>=4`)
	lab.do(`kc.all('[data-row]').find(row=>row.textContent.includes('undefined: seen')).querySelector('[data-problem-aura]').click()`)
	lab.until("the place in the editor", `kc.edits.length===1`)
	lab.is("with the problem", `kc.edits[0].send===true&&kc.edits[0].diagnostics.length===1&&kc.edits[0].diagnostics[0].message==='undefined: seen'&&kc.edits[0].diagnostics[0].line===5&&kc.edits[0].text.includes('seen()')`)
	lab.do(`ks.front(0).view.dispatch({selection:{anchor:ks.front(0).view.state.doc.line(5).from+2}});ks.front(0).view.focus()`)
	lab.press(input.ControlLeft, input.Period)
	lab.until("the menu at the line", `[...document.querySelectorAll('[role="menuitem"]')].some(item=>item.textContent.includes(kc.word('fixWithAura','Fix it with Aura')))`)
	lab.shot("menu")
	lab.press(0, input.Escape)

	// Without a place in the editor it becomes a task that the user sends. A whole file is sent with one click.
	lab.do(`kc.all('[data-row]').find(row=>row.textContent.includes('no required module')).querySelector('[data-problem-aura]').click()`)
	lab.until("the draft", `csAura.box().value.includes(kc.word('fixTaskProject','Fix the attached problem.'))`)
	lab.is("nothing was sent", `!csAura.turns.length&&kc.edits.length===1`)
	// The editor may refuse, for example while another change waits there. The task is not lost then.
	lab.do(`csAura.type('');kc.takes=false;kc.all('[data-row]').find(row=>row.textContent.includes('save is deprecated')).querySelector('[data-problem-aura]').click()`)
	lab.until("the draft with the problem of the file", `kc.edits.length===2&&csAura.box().value.includes(kc.word('fixTaskOne','Fix the problem in {{file}}.',{file:String.fromCharCode(96)+'store.go'+String.fromCharCode(96)}))`)
	lab.is("it waits for the user, too", `!csAura.turns.length`)
	lab.do(`kc.takes=true;csAura.type('');kc.one('.cs-search-file [data-problem-aura]').click()`)
	lab.until("the task", `csAura.turns.length===1`)
	lab.is("with both problems of the file", `JSON.stringify(csAura.turns[0].body).includes('undefined: seen')&&JSON.stringify(csAura.turns[0].body).includes('save is deprecated')`)
	lab.do(`csAura.turns[0].end('Done');await csWait(()=>!ks.windows()[0].aura.running,3000)`)

	// A run and a test that have failed, as the views of runs and tests hand them over.
	lab.is("a run without a command is nothing", `csInside.within(()=>csInside.fixRun({output:'x'}))===false`)
	lab.do(`csInside.within(()=>csInside.fixRun({command:'go build ./...',cwd:'/workspace/docs',exitCode:2,output:Array.from({length:900},(_,line)=>'line '+line).join('\n')+'\n\u001b[31mstore.go:5: undefined: seen\u001b[0m\n'}))`)
	lab.until("the task for the run", `csAura.turns.length===2`)
	lab.is("with the command, the code and the end of the output, without colours", `(text=>text.includes('go build ./...')&&text.includes('store.go:5: undefined: seen')&&!text.includes('u001b')&&text.length<40000)(JSON.stringify(csAura.turns[1].body))`)
	lab.do(`csAura.turns[1].end('Done');await csWait(()=>!ks.windows()[0].aura.running,3000)`)
	lab.do(`csInside.within(()=>csInside.fixTest({name:'TestPut',path:'/workspace/store.go',line:3,message:'want 1, got 2',output:'--- FAIL: TestPut'}))`)
	lab.until("the task for the test", `csAura.turns.length===3`)
	lab.is("with its message", `(text=>text.includes('TestPut')&&text.includes('want 1, got 2'))(JSON.stringify(csAura.turns[2].body))`)
	lab.do(`csAura.turns[2].end('Done');await csWait(()=>!ks.windows()[0].aura.running,3000)`)

	// A check that has failed offers it above its output, and the text of a terminal can be handed over.
	lab.change(func() { lab.build = "go: cannot find main module\n" })
	lab.do(`await ks.command(0,'run-checks');await csWait(()=>ks.windows()[0].failedRun);await ks.command(0,'showView','output')`)
	lab.click(`kc.one('[data-view-action="aura-fix"]')`)
	lab.until("the task for the check", `csAura.turns.length===4`)
	lab.is("with the command and what it has printed", `(text=>text.includes('go build ./...')&&text.includes('cannot find main module'))(JSON.stringify(csAura.turns[3].body))`)
	lab.do(`csAura.turns[3].end('Done');await csWait(()=>!ks.windows()[0].aura.running,3000);await ks.command(0,'showView','terminal');
		const {term}=ks.windows()[0].terminalSessions[0];await csWait(()=>term.element?.getClientRects().length);await new Promise(done=>term.write('panic: no orbit\\r\\n',done));term.selectAll();
		const box=term.element.getBoundingClientRect();term.element.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:box.left+20,clientY:box.top+20}))`)
	lab.click(`[...document.querySelectorAll('[role="menuitem"]')].find(item=>item.textContent.includes(kc.word('giveToAura','Give it to Aura')))`)
	lab.until("the text of the terminal waits beside the field", `ks.windows()[0].aura.attachments.some(item=>JSON.stringify(item).includes('panic: no orbit'))`)
	lab.is("nothing goes off by itself", `csAura.turns.length===4`)
	if strings.Contains(strings.Join(lab.gitCalls(), " "), "commit") {
		lab.fatal("something was committed")
	}
	lab.done()
}
