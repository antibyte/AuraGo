package ui

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
)

const foreignMarkup = `<img src=x onerror=window.pwned=1>`

// foreignNames puts markup behind every name and text of an answer, as a project of somebody else could have it.
func foreignNames(value any) any {
	switch value := value.(type) {
	case []any:
		for index := range value {
			value[index] = foreignNames(value[index])
		}
	case map[string]any:
		for key, item := range value {
			text, isText := item.(string)
			if isText && (key == "name" || key == "detail" || key == "containerName" || key == "value") {
				value[key] = text + foreignMarkup
			} else {
				value[key] = foreignNames(item)
			}
		}
	}
	return value
}

// TestCodeStudioForeignTextBrowser shows what language servers, checks and programs print. It is text of somebody else:
// nothing in it becomes an element of the page, runs or opens by itself.
func TestCodeStudioForeignTextBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	server := newRecordedLSP(t, "go")
	recording := server.answers["go"]
	path := server.text(t, "go", "path")
	for _, key := range []string{"documentSymbol", "workspaceSymbol", "inlayHint", "prepareCallHierarchy", "incomingCalls", "outgoingCalls"} {
		var value any
		if err := json.Unmarshal(recording[key], &value); err != nil {
			t.Fatal(err)
		}
		recording[key], _ = json.Marshal(foreignNames(value))
	}
	quoted, _ := json.Marshal(foreignMarkup)
	mark := string(quoted[1 : len(quoted)-1])
	recording["hover"] = json.RawMessage(`{"contents":{"kind":"markdown","value":"**Highest** ` + mark + ` [press](javascript:window.pwned=2) ![p](x)\n\n<svg onload=window.pwned=3>"}}`)
	recording["completion"] = json.RawMessage(`{"isIncomplete":false,"items":[{"label":"Highest` + mark + `","kind":3,"detail":"` + mark + `","documentation":{"kind":"markdown","value":"` + mark + ` [press](javascript:window.pwned=4)"}}]}`)
	recording["capabilities"] = json.RawMessage(strings.Replace(string(recording["capabilities"]), "{", `{"completionProvider":{},`, 1))
	recording["problems"] = json.RawMessage(`{"uri":"file://` + path + `","diagnostics":[{"range":{"start":{"line":1,"character":0},"end":{"line":1,"character":7}},"severity":1,"source":"` + mark + `","message":"wrong ` + mark + `"}]}`)
	backend.mu.Lock()
	for _, dir := range []string{"/workspace/internal", "/workspace/internal/fleet", "/workspace/internal/store"} {
		backend.dirs[dir] = true
	}
	backend.files[path] = strings.ReplaceAll(server.text(t, "go", "text"), "Get(id)\n", "Get(id) // "+foreignMarkup+"\n")
	backend.files["/workspace/internal/store/store.go"] = "package store\n" + strings.Repeat("// "+foreignMarkup+"\n", 60)
	backend.execOutputs["go vet"] = "/workspace/main.go:6:2: undefined: " + foreignMarkup + "\n"
	backend.lspSocket = server.serve
	backend.mu.Unlock()
	lab, err := os.ReadFile("testdata/code-studio-code-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,40000);}`)
	page.MustEval(`source=>{(0,eval)(source);window.opened=[];window.open=url=>{opened.push(String(url));return null;};
		// The markup stands there as text, and nowhere as an element.
		window.asText=where=>{const foreign=document.querySelectorAll('img[src="x"],svg[onload],a[href^="javascript" i]').length;return window.pwned||foreign?'it became an element: '+window.pwned+' '+foreign:where&&where.textContent.includes('onerror')?'':'not seen as text: '+(where?where.textContent.slice(0,200):where);};}`, string(lab))
	page.MustSetViewport(1600, 1400, 1, false)
	page.MustEval(`()=>lab.large()`)
	pictures := 0
	picture := func() {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			pictures++
			_ = os.WriteFile(fmt.Sprintf("%s/%s-%d.png", dir, t.Name(), pictures), page.MustScreenshot(), 0o644)
		}
	}
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		picture()
		errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str()
		if err != nil {
			t.Errorf("%s: %v; browser errors: %s", name, err, errors)
			return
		}
		if wrong := result.Value.Str(); wrong != "" || errors != "[]" {
			t.Errorf("%s: %s; browser errors: %s", name, wrong, errors)
		}
	}

	step("names in the outline and between the letters", `async()=>{
		const tab=await lab.open('`+path+`');await lab.ready('go');await csWait(()=>tab.serverSymbols&&lab.hints().length,9000);
		lab.caret('best := store');await new Promise(resolve=>setTimeout(resolve,400));await csFrame();
		return asText(csRoot().querySelector('.cs-outline-item')?.closest('.cs-view'))||asText(tab.view.dom.querySelector('.cs-hint'));
	}`)
	step("the message of the language server", `async()=>{
		CodeStudioApp.command('showView',['problems']);
		await csWait(()=>csView('problems')?.textContent.includes('wrong'),6000);
		return asText(csView('problems'));
	}`)
	step("the text at the pointer", `async()=>{
		const {view}=lab.tab(),at=view.state.doc.toString().indexOf('Highest(from');view.dispatch({selection:{anchor:at},scrollIntoView:true});await csFrame();
		const {left,top,bottom}=view.coordsAtPos(at+2,1),init={bubbles:true,clientX:left,clientY:(top+bottom)/2};
		const target=document.elementFromPoint(init.clientX,init.clientY);target.dispatchEvent(new MouseEvent('mousemove',init));
		const box=await csWait(()=>document.querySelector('.cm-tooltip-hover'),6000);
		const wrong=asText(box);target.dispatchEvent(new MouseEvent('mousemove',{bubbles:true,clientX:1,clientY:1}));return wrong;
	}`)
	step("a suggestion and its text", `async()=>{
		const {view}=lab.tab();view.focus();view.dispatch({selection:{anchor:view.state.doc.length}});csKey(view.contentDOM,{key:' ',code:'Space',ctrlKey:true});
		const list=await csWait(()=>document.querySelector('.cm-tooltip-autocomplete li'),6000);await new Promise(resolve=>setTimeout(resolve,500));
		const wrong=asText(list.closest('.cm-tooltip-autocomplete'));csKey(view.contentDOM,{key:'Escape',code:'Escape'});return wrong;
	}`)
	step("the tree of calls and the lines of the references", `async()=>{
		lab.caret('Highest(from');csKey(lab.tab().view.contentDOM,{key:'H',code:'KeyH',altKey:true,shiftKey:true});
		await csWait(()=>lab.calls().length>1,8000);const wrong=asText(csView('call-hierarchy'));
		CodeStudioApp.command('lsp-references',[]);await csWait(()=>csView('references')?.querySelectorAll('.cs-reference').length,6000);
		await new Promise(resolve=>setTimeout(resolve,300));
		return wrong||asText(csView('references'));
	}`)
	step("the symbols of the project", `async()=>{
		CodeStudioApp.command('go-to-project-symbol',[]);
		const field=await csWait(()=>document.querySelector('.cs-command-palette input'),4000);field.value='#Get';field.dispatchEvent(new Event('input',{bubbles:true}));
		await csWait(()=>field.closest('.cs-command-palette').textContent.includes('onerror'),6000);
		const wrong=asText(field.closest('.cs-command-palette'));csKey(field,{key:'Escape'});return wrong;
	}`)
	step("what a check prints", `async()=>{
		await lab.open('/workspace/main.go');CodeStudioApp.command('showView',['problems']);CodeStudioApp.command('run-checks',[]);
		await csWait(()=>csView('problems').textContent.includes('undefined'),9000);
		CodeStudioApp.command('showView',['output']);await csFrame();await new Promise(resolve=>setTimeout(resolve,300));
		return asText(csView('problems'))||asText(csView('output'));
	}`)
	step("what a program prints in the terminal, with a title, a link and a copy it did not ask for", `async()=>{
		CodeStudioApp.command('showView',['terminal']);
		const session=csState().terminalSessions[0],esc=String.fromCharCode(27),bell=String.fromCharCode(7);let copied=0;
		Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{copied+=1;},readText:async()=>''}});
		session.ws.send(esc+']0;title `+foreignMarkup+`'+bell+esc+']52;c;cHduZWQ='+bell+'`+foreignMarkup+` '+esc+']8;;javascript:window.pwned=5'+bell+'press'+esc+']8;;'+bell+' http://a.example/%22%3E%3Cimg \r\n');
		const screen=csView('terminal'),row=await csWait(()=>[...screen.querySelectorAll('.xterm-rows > div')].find(line=>line.textContent.includes('press')),6000);
		await new Promise(resolve=>setTimeout(resolve,300));
		const text=row.textContent,box=row.getBoundingClientRect(),cell=box.width/session.term.cols,at={bubbles:true,cancelable:true,ctrlKey:true,button:0,clientX:box.left+cell*(text.indexOf('press')+2),clientY:box.top+box.height/2};
		const target=document.elementFromPoint(at.clientX,at.clientY);
		for(const type of ['mousemove','mousedown','mouseup','click'])target.dispatchEvent(new MouseEvent(type,at));
		await new Promise(resolve=>setTimeout(resolve,300));
		const list=csRoot().querySelector('.cs-terminal-list,[data-terminal-tab]');
		return (copied||opened.length?'a program copied or opened something: '+copied+' '+opened.join():'')||asText(row)||(list&&list.querySelector('img')?'the name became an element':'');
	}`)
}
