package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// Suggestions and proposals are drawn between the lines and are no part of the text. The browser changes the page first and
// CodeMirror reads the text from it, so only a real key shows whether a row beside the caret takes something of the text along.
func TestCodeStudioRealKeysBesideDrawnRowsBrowser(t *testing.T) {
	_, check, _, press := newCodeStudioGhost(t)
	check("a file", `
		await open('main.go');
		csAI.auto=ask=>ask.route==='complete'?{text:'for a {\n\t\tone()\n\t}'}:null;
		// A place is a text with | for the caret.
		window.csPut=place=>{
			const at=place.indexOf('|');
			view().focus();
			view().dispatch({changes:{from:0,to:view().state.doc.length,insert:place.replace('|','')},selection:{anchor:at},userEvent:'input.type'});
		};
		return '';
	`)
	keys := []struct {
		name string
		key  input.Key
	}{{"the first letter", input.KeyF}, {"another letter", input.KeyX}, {"a space", input.Space}, {"Enter", input.Enter}, {"Backspace", input.Backspace}, {"Delete", input.Delete}}
	for place, text := range map[string]string{
		"an empty line":       `'package main\n\nfunc main() {\n\ta()\n\t|\n\tb()\n}\n'`,
		"behind some code":    `'package main\n\nfunc main() {\n\tx := |\n}\n'`,
		"the end of the file": `'package main\n\nfunc main() {\n\t|'`,
	} {
		for _, key := range keys {
			check(place+", "+key.name+", without a suggestion", `await turn(false);csPut(`+text+`);return same('suggestions',ghost(),'');`)
			press(key.key)
			check(place+", "+key.name+", with one", `
				await csFrame();
				window.csPlain=[text(),caret()];
				await turn(true);
				csPut(`+text+`);
				await csWait(()=>ghost().includes('\n'));
				return '';
			`)
			press(key.key)
			check(place+", "+key.name+", changes the same", `await csFrame();return same('text and caret',[text(),caret()],csPlain);`)
		}
	}
	for name, line := range map[string]string{"in the middle of the proposal": "2", "at its end": "4"} {
		check(name, `
			await turn(false);
			if(main().inlineEdit){csKey(el('.cs-inline-field'),{key:'Escape',code:'Escape'});csKey(el('.cs-inline-field')||view().contentDOM,{key:'Escape',code:'Escape'});}
			csPut('one\ntwo\nthree\nfour\nfive\nsix\n|');
			csLines(view(),1,4);
			command('ai-edit');
			const field=await csWait(()=>el('.cs-inline-field')), count=csAI.of('edit').length;
			field.value='Louder';field.dispatchEvent(new Event('input',{bubbles:true}));
			csKey(field,{key:'Enter',code:'Enter',keyCode:13});
			(await csAI.next('edit',count+1)).answer({replacement:'one\nTWO\n2\nthree\nFOUR\n4',note:''});
			await csWait(()=>all('.cs-inline-row').length===4);
			view().focus();
			view().dispatch({selection:{anchor:view().state.doc.line(`+line+`).to}});
			return '';
		`)
		press(input.KeyX)
		check(name+" a letter is only a letter", `
			await csFrame();
			const lines=['one','two','three','four','five','six',''];
			lines[`+line+`-1]+='x';
			return same('text',text().split('\n'),lines)||same('state',main().inlineEdit.model.phase,'stale');
		`)
	}
	check("nothing went wrong on the way", `return same('errors',fixtureErrors,[]);`)
}
