package ui

import "testing"

const codeStudioLabBasic = "/workspace/maze.bas"

// A BASIC file has colours, folds and its own comments, like every other language of the studio.
func TestCodeStudioBasicLanguageBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.write("local", codeStudioLabBasic, "' Draws a maze.\nConst ROWS = 9\nDim title As String = \"maze\"\n\nSub Draw(x As Integer)\n    If x > ROWS Then\n        Print title; Len(title)\n    End If\nEnd Sub\n\nDraw 1\n")
	lab.open(0, codeStudioLabBasic)
	const colour = `((line,word)=>{const row=ks.front(0).view.dom.querySelectorAll('.cm-line')[line-1];const part=[...row.querySelectorAll('span')].find(span=>span.textContent.trim()===word&&!span.children.length);return part?getComputedStyle(part).color:'none';})`
	lab.until("keywords, types, texts, numbers and comments have colours of their own",
		`new Set([[1,"' Draws a maze."],[2,'Const'],[2,'9'],[3,'"maze"']].map(at=>`+colour+`(...at)).concat(getComputedStyle(ks.front(0).view.contentDOM).color)).size===5&&`+colour+`(5,'Sub')===`+colour+`(2,'Const')`)
	lab.do(`ks.front(0).view.focus();ks.front(0).view.dispatch({selection:{anchor:ks.front(0).view.state.doc.line(5).from}});await ks.command(0,'fold')`)
	lab.until("a Sub folds up to its end", `!!ks.front(0).view.dom.querySelector('.cm-foldPlaceholder')&&!ks.front(0).view.contentDOM.innerText.includes('End If')&&ks.front(0).view.contentDOM.innerText.includes('End Sub')`)
	lab.do(`await ks.command(0,'unfold');ks.front(0).view.dispatch({selection:{anchor:ks.front(0).view.state.doc.line(2).from}});await ks.command(0,'toggle-comment')`)
	lab.until("its comments begin with an apostrophe", `ks.front(0).view.state.doc.line(2).text==="' Const ROWS = 9"`)
	lab.shot("basic")
	lab.leave(lab.page)
}
