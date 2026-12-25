package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// Where Aura's parts meet in the editor, without the stand-ins that each part has for the others in its own tests: a problem, a
// finding and the code of an answer become a proposal in the text, and Aura works in a file in which a proposal waits.
func newCodeStudioAuraInEditor(t *testing.T) *codeStudioChangesLab {
	t.Helper()
	lab := newCodeStudioChangesLab(t)
	lab.page.MustEvalOnNewDocument(desktopEventsFixture)
	lab.reload()
	lab.page.MustEval(auraStreamFixture)
	lab.handles()
	lab.page.MustEval(codeStudioAIKit)
	lab.do(`csInside.inlineEdit(csInside.startInlineEdit);
		const card=()=>kc.one('.cs-inline-card'), part=selector=>{const own=card()&&card().querySelector(selector);return own&&own.getClientRects().length?own.textContent:'';};
		window.ie={
			card, part, phase:()=>card()?card().dataset.phase:'', text:()=>ks.text(0,'/workspace/store.go'), field:()=>card().querySelector('.cs-inline-field'),
			button:name=>[...card().querySelectorAll('button')].find(item=>item.getClientRects().length&&item.textContent.trim()===name), status:()=>ks.root(0).querySelector('.cs-status').textContent,
			lines:(from,to)=>{csLines(ks.front(0).view,from,to);}, apply:()=>csAura.last().querySelector('[data-agent-apply]')
		};`)
	lab.open(0, codeStudioLabStore)
	return lab
}

func TestCodeStudioAuraFixesInEditorBrowser(t *testing.T) {
	lab := newCodeStudioAuraInEditor(t)
	lab.do(`csInside.within(()=>csInside.setProblems([
		{file:'/workspace/store.go',line:5,column:2,severity:'error',message:'undefined: seen',source:'compiler'},
		{file:'/workspace/store.go',line:6,column:2,severity:'warning',message:'save is deprecated',source:'vet'}]));
		window.ieStart=ie.text();window.ieFix=words=>kc.all('[data-row]').find(row=>row.textContent.includes(words)).querySelector('[data-problem-aura]').click();
		ie.lines(1);await ks.command(0,'ai-edit');await csWait(()=>document.activeElement===ie.field());ie.field().value='my own words';ie.field().dispatchEvent(new Event('input',{bubbles:true}));
		await ks.command(0,'showView','problems')`)
	lab.until("the rows", `kc.all('[data-problem-aura]').length>=2`)
	lab.do(`ieFix('undefined: seen')`)
	lab.until("the question", `csAI.of('edit').length===1`)
	lab.is("for the lines around the problem", `(({body})=>body.path==='/workspace/store.go'&&body.instruction==='Fix the reported problem'&&body.selection.includes('\tseen()')&&body.diagnostics.length===1&&body.diagnostics[0].line===5)(csAI.asked[0])`)
	lab.do(`const [ask]=csAI.asked;ask.answer({replacement:ask.body.selection.replace('\tseen()\n',''),note:'There is no seen().'})`)
	lab.until("the proposal", `ie.phase()==='result'`)
	lab.is("nothing is in the file yet", `ie.text()===ieStart`)
	lab.shot("proposal")

	// Another problem while it waits: the task is not lost, and neither is the proposal.
	lab.do(`ieFix('save is deprecated')`)
	lab.until("the draft in the panel", `csAura.box().value.includes(kc.word('fixTaskOne','Fix the problem in {{file}}.',{file:'`+"`store.go`"+`'}))`)
	lab.is("nobody was asked", `ie.phase()==='result'&&csAI.asked.length===1&&!csAura.turns.length`)
	lab.do(`csAura.type('')`)
	lab.click(`ie.button('Take over')`)
	lab.is("it is in the text", `ie.text()===ieStart.replace('\tseen()\n','')&&!ie.card()`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.is("one step back", `ie.text()===ieStart`)
	lab.press(input.ControlLeft, input.KeyI)
	lab.until("the words that were typed before the fix", `ie.field()&&ie.field().value==='my own words'`)
	lab.press(0, input.Escape)

	// The finding of a review stands below its line. A key in that line is only that key.
	lab.answer("review", codeStudioLabFindings())
	lab.review("staged")
	lab.click(`kc.finding('seen can fail')`)
	lab.until("its card", `kc.one('.cs-finding-card')`)
	lab.do(`const {view}=ks.front(0);view.focus();view.dispatch({selection:{anchor:view.state.doc.line(5).to}})`)
	lab.press(0, input.KeyX)
	lab.is("the line break behind it stays", `ie.text()===ieStart.replace('seen()','seen()x')`)
	lab.press(0, input.Backspace)
	lab.press(0, input.Enter)
	lab.is("Enter is one new line", `ie.text()===ieStart.replace('seen()\n','seen()\n\t\n')`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.do(`const {view}=ks.front(0);while(ie.text()!==ieStart){const before=ie.text();await ks.command(0,'undo');if(ie.text()===before)throw new Error('the text does not come back');}`)
	lab.do(`if(!kc.one('.cs-finding-card'))kc.finding('seen can fail').click()`)
	lab.click(`kc.one('.cs-finding-card [data-finding-action="fix"]')`)
	lab.until("the question about the finding", `csAI.of('edit').length===2&&ie.phase()==='waiting'`)
	lab.is("with its words as data", `(({instruction,diagnostics})=>instruction==='Fix the reported problem'&&diagnostics.length===1&&diagnostics[0].message.includes('seen can fail'))(csAI.asked[1].body)&&!kc.one('.cs-finding-card')`)
	lab.press(0, input.Escape)
	lab.is("Escape stops it", `csAI.asked[1].aborted&&ie.phase()==='input'&&ie.text()===ieStart`)
	lab.done()
}

func TestCodeStudioAuraAnswersInEditorBrowser(t *testing.T) {
	lab := newCodeStudioAuraInEditor(t)
	const code = "'So:\\n\\n```go\\nfunc Put() {\\n\\tseen()\\n}\\n```'"
	lab.do(`window.ieStart=ie.text();ie.lines(3,7);await csFrame();const turn=await csAura.ask('Make it shorter');turn.end(` + code + `)`)
	lab.click(`ie.apply()`)
	lab.until("the proposal", `ie.phase()==='result'`)
	lab.is("it says where it comes from", `ie.part('.cs-inline-text')==='Aura: Make it shorter'&&kc.all('.cm-line.cs-inline-old').length>0&&ie.text()===ieStart`)
	lab.shot("answer")
	lab.click(`ie.apply()`)
	lab.until("a second click does not throw it away", `ie.status().includes('Decide about the open change first')&&ie.phase()==='result'`)
	lab.click(`ie.button('Take over')`)
	lab.is("it is in the text", `ie.text()==='package orbit\n\nfunc Put() {\n\tseen()\n}\n'&&!ie.card()&&!csAI.asked.length`)
	lab.until("what is replaced is not offered again", `!ie.apply()||!ie.apply().getClientRects().length||ie.apply().disabled`)
	lab.press(input.ControlLeft, input.KeyZ)
	lab.is("one step back", `ie.text()===ieStart`)

	// An explanation and tests do not take the place of what they are about, and their lines go along once.
	lab.do(`ie.lines(3,7);await csFrame();await ks.command(0,'ai-explain')`)
	lab.until("the question", `csAura.turns.length===2`)
	lab.is("may read", `(({context})=>context.mode==='ask'&&context.attachments.length===1&&context.attachments[0].from===3&&context.attachments[0].to===7&&!context.selected_text&&!context.checkpoint_id)(csAura.turns[1].body)`)
	lab.do(`csAura.turns[1].end(` + code + `);await csAura.settle();await csFrame()`)
	lab.is("no code to take over", `csAura.last().innerText.includes('func Put()')&&!(ie.apply()&&ie.apply().getClientRects().length)`)
	lab.do(`ie.lines(3,7);await csFrame();await ks.command(0,'ai-test')`)
	lab.until("the task", `csAura.turns.length===3`)
	lab.is("may write, and the files as they are were kept first", `(({context})=>context.mode==='agent'&&context.checkpoint_id==='cp1'&&context.attachments.length===1)(csAura.turns[2].body)`)

	// While she works, a proposal waits in the same file. What she writes elsewhere leaves it, what she writes there ends it.
	lab.do(`ie.lines(4);await ks.command(0,'ai-edit');await csWait(()=>document.activeElement===ie.field());ie.field().value='Explain the lock';ie.field().dispatchEvent(new Event('input',{bubbles:true}))`)
	lab.press(0, input.Enter)
	lab.until("the question in the editor beside the turn", `csAI.of('edit').length===1`)
	lab.do(`csAI.asked[0].answer({replacement:'\t// Only one at a time.\n'+csAI.asked[0].body.selection,note:''})`)
	lab.until("the proposal", `ie.phase()==='result'`)
	lab.write("local", codeStudioLabStore, "// Package orbit.\n"+lab.disk("local", codeStudioLabStore))
	lab.do(`csEvents.tell('code_studio_file_changed',{workspace_id:'local',path:'/workspace/store.go'});csAura.turns[2].end('Done.')`)
	lab.until("what she has written", `ie.text()==='// Package orbit.\n'+ieStart`)
	lab.is("the proposal has moved along", `ie.phase()==='result'&&(({state:{doc}},{from,to})=>doc.sliceString(from,to)==='\tlock()')(ks.front(0).view,ks.front(0).inlineEdit)`)
	lab.click(`ie.button('Take over')`)
	lab.is("and goes where it belongs", `ie.text()==='// Package orbit.\n'+ieStart.replace('\tlock()','\t// Only one at a time.\n\tlock()')`)
	lab.done()
}
