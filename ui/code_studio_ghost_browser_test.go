package ui

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the tests of the suggestions share. main.go of the fixture has seven lines, the call is in line 6.
const codeStudioGhostKit = `
	const main=()=>tab('main.go'), view=()=>main().focusedView||main().view, text=()=>view().state.doc.toString(), caret=()=>view().state.selection.main.head;
	const START='package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hello from code studio")\n}\n';
	// The grey text as it is on the screen, without the key at its end.
	const ghost=()=>all('.cs-ghost').flatMap(part=>[...part.children]).map(row=>[...row.childNodes].filter(node=>node.localName!=='kbd').map(node=>node.textContent).join('')).join('\n');
	const status=()=>el('[data-status-item="suggestions"]'), says=()=>status().textContent.trim(), asked=()=>csAI.of('complete').length, pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
	const set=(from,to,insert,at)=>{view().focus();view().dispatch({changes:{from,to,insert},selection:{anchor:at}});};
	const fresh=()=>{set(0,view().state.doc.length,START,START.indexOf('\n}'));};
	const turn=async on=>{if((status().dataset.ghost!=='off')!==on)command('ai-suggestions-toggle');await csFrame();};
`

func newCodeStudioGhost(t *testing.T) (page *rod.Page, check func(name, js string), keys func(string), press func(...input.Key)) {
	t.Helper()
	page, kitCheck, keys, press := newCodeStudioAI(t)
	check = func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioGhostKit+js)
	}
	return page, check, keys, press
}

// Asking, showing, typing it through, taking it and undoing that.
func TestCodeStudioGhostBrowser(t *testing.T) {
	_, check, keys, press := newCodeStudioGhost(t)
	check("the switch is off at first", `
		await open('main.go');
		fresh();
		return same('status bar',[status().dataset.ghost,says()],['off','Suggestions off']);
	`)
	press(input.Enter)
	check("typing sends nothing then, and the switch in the status bar turns it on", `
		await pause(700);
		if(asked())return 'there was a request';
		status().click();
		const own=await csWait(()=>document.querySelector('.cs-ghost-popover .cs-settings-switch'));
		own.click();
		await csFrame();
		const seen=same('switched on',[own.getAttribute('aria-checked'),status().dataset.ghost],['true','on']);
		csKey(document.activeElement,{key:'Escape',code:'Escape'});
		fresh();
		return seen||same('popover',!!document.querySelector('.cs-ghost-popover'),false);
	`)
	press(input.Enter)
	check("a pause after typing asks for the code around the caret", `
		const {body}=await csAI.next('complete',1), before=text().slice(0,caret());
		return same('body',body,{path:'/workspace/main.go',language:'go',prefix:START.slice(0,START.indexOf('\n}'))+'\n\t',suffix:'\n}\n',related:[]})||same('typed',before.endsWith('\n\t'),true);
	`)
	check("the answer stands grey behind the caret and is not in the file", `
		const before=text();
		csAI.asked[0].answer({text:'for i := range 3 {\n\t\tfmt.Println(i)\n\t}'});
		await csWait(ghost);
		await csFrame();
		const block=el('.cs-ghost-lines').getBoundingClientRect(), line=view().coordsAtPos(caret()), next=view().coordsAtPos(view().state.doc.lineAt(caret()).to+1);
		return same('text',ghost(),'for i := range 3 {\n\t\tfmt.Println(i)\n\t}')||same('the file',text(),before)||same('for a screen reader',all('.cs-ghost').every(part=>part.getAttribute('aria-hidden')==='true'),true)
			||same('one key at the end',all('.cs-ghost kbd').map(key=>key.textContent),['Tab'])||(block.top<line.bottom-1||block.bottom>next.top+1?'the lines lie over the code':'');
	`)
	press(input.Tab)
	check("Tab takes all of it, and one undo gives the text and the caret back", `
		const taken=same('taken',[text().includes('\n\tfor i := range 3 {\n\t\tfmt.Println(i)\n\t}\n}'),text().slice(0,caret()).endsWith('\n\t}'),ghost()],[true,true,'']);
		command('undo');
		return taken||same('undone',[text(),caret(),ghost()],[START.replace('\n}','\n\t\n}'),START.indexOf('\n}')+2,'']);
	`)
	keys("fu")
	check("a list that is open goes first; when it closes, the question goes out", `
		await csWait(()=>document.querySelector('.cm-tooltip-autocomplete li'));
		await pause(600);
		const quiet=same('questions with the list open',asked(),1);
		csKey(view().contentDOM,{key:'Escape',code:'Escape'});
		await csAI.next('complete',2);
		return quiet;
	`)
	keys(".")
	check("the next key stops the question at once, and a late answer is not shown", `
		if(!csAI.asked[1].aborted)return 'the question goes on';
		csAI.asked[1].answer({text:'late'});
		const third=await csAI.next('complete',3).catch(()=>null);
		if(!third)return 'no third question; '+csState().cmModule.completionStatus(view().state);
		third.answer({text:'Println("bye", name)'});
		await csWait(()=>ghost()==='Println("bye", name)');
		return '';
	`)
	for _, text := range []string{"P", "ri", "ntln"} {
		keys(text)
	}
	check("typing the same keeps the rest, asks nothing and opens no list", `
		const now=ghost();
		await pause(600);
		return same('rest',[now,ghost(),asked(),!!document.querySelector('.cm-tooltip-autocomplete')],['("bye", name)','("bye", name)',3,false]);
	`)
	keys("(")
	check("the bracket that the editor closes itself stands behind the suggestion", `
		return same('file',text().includes('\tfu.Println()\n'),true)||same('rest',ghost(),'"bye", name');
	`)
	press(input.ControlLeft, input.ArrowRight)
	press(input.ControlLeft, input.ArrowRight)
	check("Ctrl+Right takes a word at a time", `return same('file',text().includes('\tfu.Println("bye)\n'),true)||same('rest',ghost(),'", name');`)
	press(input.Tab)
	check("and Tab the rest, with one bracket and the caret behind it", `
		return same('file',text().includes('\tfu.Println("bye", name)\n'),true)||same('caret',text().slice(0,caret()).endsWith('name)'),true)||same('rest',ghost(),'');
	`)
	press(input.Enter)
	check("one suggestion more", `(await csAI.next('complete',4)).answer({text:'return'});await csWait(()=>ghost()==='return');return '';`)
	press(input.Escape)
	check("Escape rejects it, and it does not come back here", `
		const before=text(), gone=ghost();
		await pause(700);
		return same('gone',[gone,ghost(),text()===before,asked()],['','',true,4]);
	`)
	check("a file in two groups has one suggestion, where the keyboard is", `
		command('split-right');
		await csWait(()=>main().secondaryView);
		const second=main().secondaryView;
		second.focus();
		second.dispatch({selection:{anchor:START.indexOf('\n}')}});
		second.dispatch({changes:{from:second.state.selection.main.head,insert:'\n\t'},selection:{anchor:second.state.selection.main.head+2},userEvent:'input'});
		(await csAI.next('complete',5)).answer({text:'defer close()'});
		await csWait(ghost);
		const seen=same('both',[ghost(),second.dom.querySelectorAll('.cs-ghost').length,main().view.dom.querySelectorAll('.cs-ghost').length],['defer close()',1,0]);
		main().view.focus();
		await csFrame();await csFrame();
		return seen||same('without the keyboard',ghost(),'')||same('errors',fixtureErrors,[]);
	`)
}

// Where a suggestion would be in the way, there is none, and the keys do what they always do.
func TestCodeStudioGhostQuietBrowser(t *testing.T) {
	page, check, keys, press := newCodeStudioGhost(t)
	ime := func(text string) {
		t.Helper()
		if err := (proto.InputImeSetComposition{Text: text, SelectionStart: len([]rune(text)), SelectionEnd: len([]rune(text))}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	check("a suggestion", `
		await open('main.go');
		await turn(true);
		fresh();
		csAI.auto=ask=>({text:'suggested()'});
		return '';
	`)
	press(input.Enter)
	check("is there", `await csWait(ghost);return same('text',ghost(),'suggested()');`)
	ime("n")
	check("an input method takes it away and nothing is asked before it has ended", `
		const count=asked(), gone=ghost();
		await pause(700);
		return same('quiet',[gone,ghost(),asked()],['','',count]);
	`)
	keys("nihao ")
	check("then there is one again", `await csWait(ghost);return '';`)
	check("two carets and a selection have none", `
		const count=asked();
		view().dispatch({selection:{anchor:3}});
		const {EditorSelection}=csState().cmModule;
		view().dispatch({selection:EditorSelection.create([EditorSelection.cursor(0),EditorSelection.cursor(14)])});
		view().dispatch(view().state.replaceSelection('x'),{userEvent:'input.type'});
		await pause(600);
		return same('two carets',[ghost(),asked()],['',count]);
	`)
	check("a selection of two lines", `
		fresh();
		csLines(view(),5,6);
		return '';
	`)
	press(input.Tab)
	check("Tab moves a selection to the right", `
		const now=text();
		command('undo');
		return same('moved',now.includes('\n\tfunc main() {\n\t\tfmt.Println'),true)||same('undone',text(),START);
	`)
	check("a word to complete", `
		csAI.auto=null;
		fresh();
		view().dispatch({changes:{from:caret(),insert:'\n\t'},selection:{anchor:caret()+2}});
		return '';
	`)
	keys("fo")
	check("the list of the editor", `
		const count=asked(), list=await csWait(()=>document.querySelector('.cm-tooltip-autocomplete li[aria-selected]'));
		window.csCount=count;
		window.csLabel=list.querySelector('.cm-completionLabel').textContent;
		await pause(600);
		return same('nothing is asked while it is open',asked(),count);
	`)
	press(input.Tab)
	check("Tab takes the entry of the list, and the gaps of a snippet are quiet", `
		await csFrame();
		const {hasNextSnippetField}=csState().cmModule;
		if(document.querySelector('.cm-tooltip-autocomplete'))return 'Tab did not take the entry';
		if(!hasNextSnippetField(view().state))return 'there is no gap after '+window.csLabel+': '+text();
		window.csGap=caret();
		return '';
	`)
	keys("9")
	check("no question in a gap", `
		const count=asked();
		await pause(600);
		return same('questions',[asked(),ghost()],[count,'']);
	`)
	press(input.Tab)
	check("and Tab goes to the next one", `return caret()>window.csGap+1?'':'the caret is still in the first gap';`)
	check("without a suggestion Tab indents", `
		csAI.auto=()=>({text:''});
		fresh();
		set(0,0,'//\n',START.indexOf('\n}')+3); // Another place: what goes here is known already.
		window.csCount=asked();
		return '';
	`)
	press(input.Enter)
	check("nothing to suggest", `await csWait(()=>csAI.asked.at(-1)&&asked()>window.csCount);await pause(200);return same('ghost',ghost(),'');`)
	press(input.Tab)
	check("one step", `return same('text',text(),'//\n'+START.replace('\n}','\n\t\t\n}'));`)
	check("a suggestion with signs that nobody sees is none", `
		csAI.auto=()=>({text:'first()'+String.fromCharCode(0x202e)+'\n\t\tsecond()'});
		fresh();
		set(0,0,'// 2\n',START.indexOf('\n}')+5);
		window.csCount=asked();
		return '';
	`)
	press(input.Enter)
	check("nothing is shown", `await csWait(()=>asked()>window.csCount);await pause(200);return same('ghost',ghost(),'');`)
	press(input.Tab)
	check("and Tab indents", `return same('text',text(),'// 2\n'+START.replace('\n}','\n\t\t\n}'));`)
	check("in the middle of a word nothing is asked", `
		fresh();
		view().dispatch({selection:{anchor:START.indexOf('hello')+2}});
		window.csCount=asked();
		return '';
	`)
	keys("l")
	check("no question", `await pause(600);return same('questions',asked(),window.csCount);`)
	check("undo, the clipboard and commands ask nothing", `
		command('undo');
		view().dispatch({changes:{from:caret(),insert:'pasted '},userEvent:'input.paste'});
		await pause(600);
		return same('questions',asked(),window.csCount);
	`)
	check("a file with login data", `
		await editorDisk.write('/workspace/.env','TOKEN=abc\n');
		await open('.env');
		const env=tab('.env').view;
		env.focus();
		env.dispatch({selection:{anchor:env.state.doc.length}});
		return '';
	`)
	keys("KEY=")
	check("never leaves the computer", `
		await pause(600);
		return same('questions',asked(),window.csCount)||same('status bar',[status().dataset.ghost,says(),status().title],['file','No suggestions here','Not in this file: it looks like login data']);
	`)
	check("a private key in the text", `
		await open('main.go');
		fresh();
		set(0,0,'-----BEGIN '+'PRIVATE KEY-----\n',view().state.doc.length);
		set(0,0,'',START.length);
		view().focus();
		return '';
	`)
	keys(" ")
	check("neither", `await pause(600);return same('questions',asked(),window.csCount)||same('it is only said',[status().dataset.ghost,!!el('.cs-doc-notice')],['file',false]);`)
	check("the key is gone", `
		csAI.auto=()=>({text:'suggested()'});
		fresh();
		return '';
	`)
	press(input.Enter)
	check("without the key it works again, and the switch takes it away", `
		await csWait(ghost);
		await turn(false);
		return same('ghost',ghost(),'')||same('errors',fixtureErrors,[]);
	`)
}

// Whatever goes wrong is said in the status bar and nowhere else.
func TestCodeStudioGhostTroubleBrowser(t *testing.T) {
	_, check, _, press := newCodeStudioGhost(t)
	check("switch on", `
		await open('main.go');
		await turn(true);
		fresh();
		await csWait(()=>!csState().statusMessage,4000);
		window.csSaid=[];
		// Everything that could get into the way of somebody who types.
		new MutationObserver(()=>{const more=[...document.querySelectorAll('.cs-doc-notice,.cs-modal-backdrop,.cs-toast,.cs-notice,.vd-notification')].map(part=>part.className);if(more.length)csSaid.push(...more);}).observe(document.body,{childList:true,subtree:true});
		return '';
	`)
	trouble := func(name, answer, want string) {
		t.Helper()
		// Another place each time, or the answer would be known.
		check("back at the start", `fresh();set(0,0,'// '+asked()+'\n',START.indexOf('\n}')+4+String(asked()).length);window.csCount=asked();return '';`)
		press(input.Enter)
		check(name, `
			const ask=await csAI.next('complete',window.csCount+1);
			`+answer+`
			await csFrame();await csFrame();
			`+want+`
			return same('nowhere else',[csSaid,ghost(),!!csState().statusMessage],[[],'',false]);
		`)
	}
	// The popover tells the reason and has the way out of it; "Try again" makes it as it was.
	popover := func(state, words, buttons string) string {
		return `
			const wrong=same('status bar',status().dataset.ghost,'` + state + `');
			if(wrong)return wrong;
			status().click();
			const box=await csWait(()=>document.querySelector('.cs-ghost-popover')), line=box.querySelector('.cs-ghost-trouble');
			const told=same('popover',[new RegExp(` + "`" + words + "`" + `).test(line.hidden?'':line.firstChild.textContent)||line.textContent,line.hidden?[]:[...line.querySelectorAll('button')].map(button=>button.textContent)],[true,` + buttons + `]);
			const again=[...line.querySelectorAll('button')].find(button=>button.textContent==='Try again');
			if(again)again.click();
			csKey(document.activeElement,{key:'Escape',code:'Escape'});
			await csFrame();
			if(told||again&&status().dataset.ghost!=='on')return told||'still quiet after "Try again"';
		`
	}
	trouble("the key of the provider", `ask.fail(502,{code:'ai_failed',reason:'auth',error:'x'});`, popover("pause", "^The provider", `['Check the provider','Try again']`))
	trouble("the budget", `ask.fail(429,{code:'ai_budget',error:'x'});`, popover("pause", "budget", `['See the budget','Try again']`))
	trouble("too many questions", `ask.fail(429,{code:'ai_rate_limited',error:'x'},{'Retry-After':'2'});`, popover("pause", `^Pause until \\d+:\\d+.*\\. There were too many questions\\.$`, `[]`))
	check("a pause ends by itself", `await csWait(()=>status().dataset.ghost==='on',4000);return '';`)
	trouble("a busy server is asked once more", `
		ask.fail(429,{code:'ai_busy',error:'x'});
		const second=await csAI.next('complete',window.csCount+2);
		if(second.at-ask.at<1400)return 'too early';
		second.fail(429,{code:'ai_busy',error:'x'});
		await pause(1800);
	`, `const more=same('questions',[asked(),status().dataset.ghost],[window.csCount+2,'on']);if(more)return more;`)
	trouble("one timeout is nothing", `ask.fail(504,{code:'ai_timeout',error:'x'});`, `if(status().dataset.ghost!=='on')return 'a pause after one timeout';`)
	trouble("nor a second one", `ask.fail(504,{code:'ai_timeout',error:'x'});`, `if(status().dataset.ghost!=='on')return 'a pause after two timeouts';`)
	trouble("three in a row are a pause of a minute", `ask.fail(502,{code:'ai_failed',reason:'no_answer',error:'x'});`, popover("pause", "^Pause until", `['Try again']`))
	trouble("a model that thinks first", `ask.answer({text:'',slow:true,skipped:[{path:'/workspace/.env',reason:'secret'}]});await pause(50);`, `
		status().click();
		const box=await csWait(()=>document.querySelector('.cs-ghost-popover')), notes=box.querySelector('.cs-ghost-notes').textContent, count=box.querySelector('.cs-popover-foot').textContent;
		csKey(document.activeElement,{key:'Escape',code:'Escape'});
		const told=same('notes',[status().dataset.ghost,notes,new RegExp('^In this session: '+asked()+' questions$').test(count)],['on','This model thinks before each answer. A fast one fits better for suggestions.\nNot sent along: .env (login data)',true]);
		if(told)return told;
	`)
	trouble("Git could not be asked", `ask.fail(409,{code:'ai_file_unchecked',reason:'waiting',error:'x'});`, `if(status().dataset.ghost!=='on')return 'the status says '+says();`)
	trouble("a file that Git ignores", `ask.fail(422,{code:'ai_ignored_file',error:'x'});`, popover("file", "^Not in this file: Git ignores it$", `[]`))
	check("nothing more is asked about it, and by hand the reason is said", `
		const count=asked();
		view().dispatch({changes:{from:caret(),insert:';'},selection:{anchor:caret()+1},userEvent:'input.type'});
		await pause(1000);
		if(asked()!==count)return 'it was asked again';
		command('ai-suggest-now');
		await csFrame();
		return same('said',csState().statusMessage,'Not in this file: Git ignores it');
	`)
	check("by hand it works with the switch off, once", `
		await editorDisk.write('/workspace/other.go','package main\n');
		await open('other.go');
		await turn(false);
		const own=tab('other.go').view, count=asked();
		own.focus();
		own.dispatch({selection:{anchor:own.state.doc.length}});
		command('ai-suggest-now');
		const ask=await csAI.next('complete',count+1);
		const related=same('the other open file goes along',ask.body.related.map(item=>item.path),['/workspace/main.go']);
		ask.answer({text:'func other() {}'});
		await csWait(ghost);
		command('ai-suggestion-read');
		await csFrame();
		const read=[...document.querySelectorAll('[aria-live]')].some(part=>part.textContent.includes('func other() {}'));
		own.dispatch({changes:{from:own.state.doc.length,insert:'\n'},selection:{anchor:own.state.doc.length+1},userEvent:'input'});
		await pause(600);
		return related||same('read out',read,true)||same('questions',[asked(),ghost()],[count+1,''])||same('errors',fixtureErrors,[]);
	`)
}

// The names of the values, the counts above the functions, the lines that stay at the top, the minimap and a suggestion, with
// answers that gopls has given.
func TestCodeStudioGhostBesideOtherPartsBrowser(t *testing.T) {
	page, backend := newCodeStudioBrowser(t)
	server := newRecordedLSP(t, "go")
	path := server.text(t, "go", "path")
	backend.mu.Lock()
	for dir := filepath.ToSlash(filepath.Dir(path)); dir != "/workspace"; dir = filepath.ToSlash(filepath.Dir(dir)) {
		backend.dirs[dir] = true
	}
	backend.files[path] = server.text(t, "go", "text")
	backend.lspSocket = server.serve
	backend.mu.Unlock()
	lab, err := os.ReadFile("testdata/code-studio-code-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	page.MustEval(`source=>{(0,eval)(source);}`, string(lab))
	page.MustSetViewport(1500, 720, 1, false)
	page.MustEval(codeStudioAIKit)
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(`async path=>{
			const view=()=>lab.tab().view, boxes=selector=>[...view().dom.querySelectorAll(selector)].map(part=>part.getBoundingClientRect()), end=line=>{view().focus();view().dispatch({selection:{anchor:view().state.doc.line(line).to},scrollIntoView:true});};
			`+js+`
		}`, path)
		errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str()
		if err != nil || result.Value.Str() != "" || errors != "[]" {
			t.Fatalf("%s: %v %v; browser errors: %s", name, result, err, errors)
		}
	}
	picture := func(name string) {
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			_ = os.MkdirAll(dir, 0o755)
			_ = os.WriteFile(filepath.Join(dir, name), page.MustScreenshot(), 0o600)
		}
	}
	step("the hints and the counts are there", `
		await lab.large();
		await lab.open(path);
		await lab.ready('go');
		// As if another window had changed the settings.
		const key='aurago.codeStudio.settings.v1';
		localStorage.setItem(key,JSON.stringify({aiSuggestions:true,typeHints:true}));
		window.dispatchEvent(new StorageEvent('storage',{key,storageArea:localStorage}));
		await csWait(()=>lab.rows().some(row=>row.text));
		end(33);
		await csWait(()=>lab.hints().includes('33 store.Satellite'));
		const line=view().state.doc.line(33);
		view().dispatch({selection:{anchor:line.from+5,head:line.to}});
		return '';
	`)
	page.KeyActions().Press(input.Backspace).MustDo()
	step("the hint stands again at the end of the line, where the caret is", `
		await csWait(()=>lab.hints().includes('33 store.Satellite'));
		return view().state.doc.line(33).text==='\tbest'?'':view().state.doc.line(33).text;
	`)
	step("the suggestion comes after the hint of its line and takes nothing away", `
		(await csAI.next('complete',1)).answer({text:' := pick(from)'});
		await csWait(()=>boxes('.cs-ghost').length);
		await csFrame();
		const hint=view().dom.querySelector('.cm-activeLine .cs-hint')?.getBoundingClientRect(), ghost=boxes('.cs-ghost')[0];
		if(!hint)return 'the hint is gone';
		return hint.right<=ghost.left+1&&Math.abs(hint.top-ghost.top)<8?'':'not one after the other: '+JSON.stringify([hint,ghost]);
	`)
	picture("ghost-after-hint.png")
	page.KeyActions().Press(input.Tab).MustDo()
	step("a function with its count comes right below the caret", `
		if(!view().state.doc.toString().includes('\tbest := pick(from)\n'))return 'it was not taken';
		end(31);
		await csFrame();
		window.csLenses=lab.rows().length;
		return '';
	`)
	page.MustInsertText(" ")
	step("several lines stand between the caret and the count, and what is above does not move", `
		const ask=await csAI.next('complete',csAI.of('complete').length+1).catch(()=>csAI.asked.at(-1)), top=()=>view().coordsAtPos(view().state.doc.line(20).from).top-view().documentTop;
		window.csTop=top();
		ask.answer({text:'No satellite, no answer.\n//\n// The second result tells\n// whether there was one.'});
		await csWait(()=>boxes('.cs-ghost-lines').length);
		await csFrame();await csFrame();
		return '';
	`)
	picture("ghost-above-count.png")
	step("nothing lies over anything", `
		const top=()=>view().coordsAtPos(view().state.doc.line(20).from).top-view().documentTop, rows=lab.rows(), next=rows.map(row=>row.element.getBoundingClientRect()).find(box=>box.top>boxes('.cs-ghost')[0].top), block=boxes('.cs-ghost-lines')[0], caret=view().coordsAtPos(view().state.selection.main.head);
		const pane=view().scrollDOM.getBoundingClientRect(), map=view().dom.querySelector('.cs-minimap').getBoundingClientRect(), stays=view().dom.querySelector('.cs-sticky')?.getBoundingClientRect();
		const wrong=[];
		if(rows.length!==window.csLenses)wrong.push('a count is gone');
		if(!next||block.top<caret.bottom-1||block.bottom>next.top+1)wrong.push('order: '+[caret.bottom,block.top,block.bottom,next&&next.top]);
		if(Math.abs(top()-window.csTop)>1)wrong.push('the code above has moved');
		if(block.bottom>pane.bottom)wrong.push('the end cannot be seen');
		if(stays&&caret.top<stays.bottom)wrong.push('the caret is below the lines at the top');
		if(boxes('.cs-ghost-key')[0].right>map.left)wrong.push('the key lies under the minimap');
		return wrong.join('; ');
	`)
}

// The way to the switch for somebody who does not know of it, and the grey text in a narrow window.
func TestCodeStudioGhostFirstUseBrowser(t *testing.T) {
	page, check, _, press := newCodeStudioGhost(t)
	check("the start page has one quiet line that opens the switch", `
		const hint=await csWait(()=>el('.cs-start-hint'));
		if(hint.hidden||!hint.getClientRects().length)return 'the line cannot be seen';
		hint.click();
		await csWait(()=>document.querySelector('.cs-ghost-popover'));
		command('refreshWorkspace');
		await pause(300);
		return same('it stays as long as it is needed',[hint.hidden,!!document.querySelector('.cs-ghost-popover')],[false,true]);
	`)
	press(input.Escape)
	check("once it was opened it is not needed again", `
		await csWait(()=>el('.cs-start-hint').hidden);
		return same('popover',!!document.querySelector('.cs-ghost-popover'),false)||same('the keyboard is on the page',!!document.activeElement.closest('.cs-start'),true)||same('switch',status()?status().dataset.ghost:'off','off');
	`)
	check("a file", `await open('main.go');await turn(true);fresh();return '';`)
	page.MustSetViewport(420, 800, 1, false)
	press(input.Enter)
	check("long lines go on where the editor would continue them", `
		const lines='if err := run(context.Background(), os.Args[1:], os.Stdin, os.Stdout); err != nil {\n\t\tfmt.Fprintln(os.Stderr, "the program has ended with an error:", err, "and nobody has seen it")\n\t\tos.Exit(1)\n\t}';
		(await csAI.next('complete',1)).answer({text:lines});
		await csWait(ghost);
		await csFrame();await csFrame();
		window.csRows=[...el('.cs-ghost-lines').children].map(row=>{const range=document.createRange(),words=row.firstChild;range.setStart(words,2);range.setEnd(words,words.length);const boxes=[...range.getClientRects()];return [Math.round(boxes[0].left),Math.round(boxes.at(-1).left),Math.round(row.getBoundingClientRect().height)];});
		return same('the rest begins below the first letter',csRows[0][1],csRows[0][0])||(csRows[0][2]<40?'the line is not wrapped':'');
	`)
	press(input.Tab)
	check("the text that was taken stands where the grey text stood", `
		await csFrame();await csFrame();
		const doc=view().state.doc, taken=[8,9].map(number=>{const line=doc.line(number),rest=view().domAtPos(line.from).node.closest?.('.cm-line')||[...view().dom.querySelectorAll('.cm-line')].find(one=>one.textContent===line.text);return [Math.round(view().coordsAtPos(line.from+2,1).left),Math.round(rest.getBoundingClientRect().height)];});
		return same('first letter and height',csRows.slice(0,2).map(([left,,height])=>[left,height]),taken)||same('errors',fixtureErrors,[]);
	`)
}
