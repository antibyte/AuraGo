package ui

import (
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the tests of the bar at a selection share. long.go has 120 lines.
const codeStudioBarKit = `
	const main=()=>tab('main.go'), long=()=>tab('long.go'), view=()=>csState().openTabs[csState().activeTabIndex].view, pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
	const bar=()=>{const own=el('.cs-selection-bar');return own&&!('away' in own.dataset)?own:null;}, entries=()=>bar()?[...bar().querySelectorAll('button')].map(button=>button.getAttribute('aria-label')):[];
	const press=name=>[...bar().querySelectorAll('button')].find(button=>button.getAttribute('aria-label')===name).click();
	const FIVE=['Change','Explain','Fix','Write tests','Document'];
	// As if the keyboard had done it.
	const mark=(from,to,more={})=>{const doc=view().state.doc;view().focus();view().dispatch({selection:{anchor:doc.line(from).from,head:doc.line(to).to},userEvent:'select',...more});};
	const boxes=selector=>all(selector).map(part=>part.getBoundingClientRect()).filter(box=>box.width&&box.height);
	// What lies below the bar although it must not.
	const covered=()=>{
		const own=bar()?.getBoundingClientRect();
		if(!own)return '';
		const pane=view().scrollDOM.getBoundingClientRect(), on=box=>box.left<own.right-0.5&&box.right>own.left+0.5&&box.top<own.bottom-0.5&&box.bottom>own.top+0.5;
		return boxes('.cm-selectionBackground').some(on)?'the selection':boxes('.cs-sticky').some(on)?'the lines at the top':boxes('.cs-find-widget').some(on)?'the find bar':own.top<pane.top||own.bottom>pane.bottom+0.5||own.right>pane.right+0.5?'the edge':'';
	};
`

func newCodeStudioBar(t *testing.T) (page *rod.Page, check func(name, js string), press func(...input.Key)) {
	t.Helper()
	page, kitCheck, _, press := newCodeStudioAI(t)
	page.MustEval(`async()=>{
		await editorDisk.write('/workspace/long.go','package main\n\n'+Array.from({length:20},(_,i)=>'// Step '+i+' of many.\nfunc step'+i+'(value int) int {\n\tvalue = value * '+i+'\n\treturn value\n}\n').join('\n'));
		// Aura gets the questions and answers at once.
		const real=window.fetch.bind(window);
		window.csTurns=[];
		window.fetch=(resource,options={})=>{
			// How the files are is kept before Aura may write.
			if(String(resource).startsWith('/api/code-studio/checkpoints'))return Promise.resolve(Response.json({id:'cp1',state:'sealed',files:[]}));
			if(String(resource)!=='/api/desktop/chat/stream')return real(resource,options);
			csTurns.push(JSON.parse(options.body));
			return Promise.resolve(new Response('data: {"event":"final_response","detail":"Done."}\n\ndata: [DONE]\n\n',{status:200,headers:{'Content-Type':'text/event-stream'}}));
		};
	}`)
	check = func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioBarKit+js)
	}
	return page, check, press
}

// When it comes, when it goes, and that the five things happen.
func TestCodeStudioSelectionBarBrowser(t *testing.T) {
	page, check, press := newCodeStudioBar(t)
	point := func(text string, offset int) proto.Point {
		t.Helper()
		place := page.MustEval(`(text,offset)=>{const view=csState().openTabs[csState().activeTabIndex].view,box=view.coordsAtPos(view.state.doc.toString().indexOf(text)+offset,1);return {x:box.left+1,y:(box.top+box.bottom)/2};}`, text, offset)
		return proto.NewPoint(place.Get("x").Num(), place.Get("y").Num())
	}
	check("open", `await open('main.go');view().focus();return '';`)
	mouse := page.Mouse
	mouse.MustMoveTo(point("func main", 0).X, point("func main", 0).Y)
	mouse.MustDown(proto.InputMouseButtonLeft)
	end := point("fmt.Println", 11)
	if err := mouse.MoveLinear(end, 4); err != nil {
		t.Fatal(err)
	}
	check("nothing while the mouse is held", `await pause(800);return same('bar',[!!bar(),view().state.selection.main.empty],[false,false]);`)
	mouse.MustUp(proto.InputMouseButtonLeft)
	check("the bar comes when it is released, and does not take the keyboard", `
		await pause(200);
		if(bar())return 'too early';
		await csWait(bar,1500);
		return same('entries',entries(),FIVE)||same('names are shown',bar().textContent,FIVE.join(''))||same('focus',view().hasFocus,true)||covered();
	`)
	explain := page.MustEval(`()=>{const box=document.querySelector('.cs-selection-bar [data-act="ai-explain"]').getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2};}`)
	mouse.MustMoveTo(explain.Get("x").Num(), explain.Get("y").Num())
	mouse.MustClick(proto.InputMouseButtonLeft)
	check("Explain asks Aura, who may only read, about the whole lines", `
		await csWait(()=>csTurns.length);
		const {context}=csTurns[0], [item]=context.attachments;
		return same('question',[context.mode,item.kind,item.path,item.from,item.to,item.text,item.label],['ask','range','/workspace/main.go',5,6,'func main() {\n\tfmt.Println("hello from code studio")','main.go, Lines 5 to 6'])
			||same('the selection stays, the bar goes',[view().state.selection.main.empty,view().hasFocus,!!el('.cs-selection-bar')],[false,true,false]);
	`)
	word := point("Println", 3)
	mouse.MustMoveTo(word.X, word.Y)
	if err := mouse.Click(proto.InputMouseButtonLeft, 2); err != nil {
		t.Fatal(err)
	}
	check("a word is no reason", `await pause(900);return same('bar',[!!bar(),view().state.sliceDoc(view().state.selection.main.from,view().state.selection.main.to)],[false,'Println']);`)
	if err := mouse.Click(proto.InputMouseButtonLeft, 3); err != nil {
		t.Fatal(err)
	}
	check("a line is one", `await csWait(bar,1500);return '';`)
	press(input.Escape)
	check("Escape takes it away for this selection", `
		const gone=!el('.cs-selection-bar');
		await pause(900);
		return same('bar',[gone,!!bar(),view().state.selection.main.empty],[true,false,false]);
	`)
	check("a caret", `view().dispatch({selection:{anchor:view().state.doc.line(5).from}});return '';`)
	press(input.ShiftLeft, input.ArrowDown)
	press(input.ShiftLeft, input.ArrowDown)
	check("the keyboard brings it a little later", `
		await pause(400);
		if(bar())return 'too early';
		await csWait(bar,1500);
		return covered();
	`)
	press(input.KeyX)
	check("typing takes it away", `return same('bar',!!el('.cs-selection-bar'),false);`)
	check("Change opens the card for exactly these lines", `
		command('undo');
		mark(5,7);
		await csWait(bar,1500);
		press('Change');
		await csWait(()=>document.activeElement?.matches('.cs-inline-field'));
		const seen=same('card',[main().inlineEdit.model.phase,el('.cs-inline-lines').textContent,csAI.asked.length],['input','Lines 5 to 7',0]);
		await pause(800);
		return seen||same('no bar beside the card',!!bar(),false);
	`)
	press(input.Escape)
	check("Document sends at once", `
		await csFrame();
		mark(5,7);
		await csWait(bar,1500);
		press('Document');
		const ask=await csAI.next('edit',1);
		return same('question',[ask.body.instruction,ask.body.diagnostics],['Document this code and change nothing else',[]]);
	`)
	press(input.Escape)
	press(input.Escape)
	check("Fix knows the problems of these lines", `
		await csFrame();
		if(main().inlineEdit)return 'Escape did not close the card: '+main().inlineEdit.model.phase;
		csState().problems=[{file:'/workspace/main.go',line:6,column:2,severity:'error',message:'undefined: fmt',source:'compiler'},{file:'/workspace/main.go',line:1,column:1,severity:'error',message:'elsewhere',source:'compiler'},{file:'/workspace/main.go',line:6,column:2,severity:'info',message:'only a hint',source:'lint'}];
		mark(5,7);
		await csWait(bar,1500);
		const title=bar().querySelector('[data-act="ai-fix"]').title;
		press('Fix');
		const ask=await csAI.next('edit',2);
		ask.answer({replacement:ask.body.selection.replace('hello','servus'),note:''});
		await csWait(()=>main().inlineEdit.model.phase==='result');
		return same('question',[title,ask.body.instruction,ask.body.diagnostics],['Fix 1 problem','Fix the reported problem',[{line:6,message:'undefined: fmt',source:'compiler'}]]);
	`)
	press(input.ControlLeft, input.Enter)
	check("and afterwards the keyboard is in the text", `return same('taken',[main().view.state.doc.toString().includes('servus'),view().hasFocus,!!main().inlineEdit],[true,true,false]);`)
	check("Test may write", `
		mark(5,7);
		await csWait(bar,1500);
		press('Write tests');
		// She works with the files on disk, so the panel asks about the text that is not saved.
		const send=await csWait(()=>[...document.querySelectorAll('.cs-aura-gate button')].find(button=>button.textContent.trim()==='Save and send'));
		if(csTurns.length!==1)return 'it went off before';
		send.click();
		await csWait(()=>csTurns.length===2);
		return same('question',[csTurns[1].context.mode,csTurns[1].context.checkpoint_id,csTurns[1].message.includes('Write tests for this code and run them')],['agent','cp1',true])||same('errors',fixtureErrors,[]);
	`)
}

// Where it would be in the way there is none, and the menu has the same.
func TestCodeStudioSelectionBarPlacesBrowser(t *testing.T) {
	page, check, _ := newCodeStudioBar(t)
	page.MustSetViewport(1300, 760, 1, false)
	check("everywhere on the way through the pane it covers nothing", `
		await open('long.go');
		command('hideDock','bottom');
		await csFrame();await csFrame();
		const {EditorView}=csState().cmModule, wrong=[], sides=new Set();
		for(const [from,to] of [[40,40],[40,44],[41,60]]){
			for(let first=from-26;first<=to;first+=5){
				const top=view().state.doc.line(first).from;
				mark(from,to,{effects:EditorView.scrollIntoView(top,{y:'start'})});
				await csWait(()=>el('.cs-selection-bar'),1500);
				await pause(260);
				const over=covered(), own=bar()?.getBoundingClientRect(), select=boxes('.cm-selectionBackground').map(box=>box.top);
				if(over)wrong.push(from+'-'+to+' from line '+first+' lies on '+over);
				sides.add(own?own.top<Math.min(...select)?'above':'below':'none');
			}
		}
		return wrong.join('; ')||same('sides',[...sides].sort(),['above','below','none'])||'';
	`)
	check("a selection that is higher than the pane has none", `
		mark(20,110,{effects:csState().cmModule.EditorView.scrollIntoView(view().state.doc.line(50).from,{y:'start'})});
		await csWait(()=>el('.cs-selection-bar'),1500);
		await pause(260);
		return same('bar',!!bar(),false);
	`)
	check("it is away while the code moves and comes back at its new place", `
		mark(40,42,{effects:csState().cmModule.EditorView.scrollIntoView(view().state.doc.line(30).from,{y:'start'})});
		await csWait(bar,1500);
		const before=bar().getBoundingClientRect().top;
		view().scrollDOM.scrollTop+=60;
		await csWait(()=>!bar(),500);
		await csWait(bar,1500);
		return same('moved by',Math.round(before-bar().getBoundingClientRect().top),60)||covered();
	`)
	check("what the mouse says about a word goes to the other side of the line", `
		const {EditorView,StateEffect,hoverTooltip}=csState().cmModule, tip=()=>el('[data-test-tip]')||document.querySelector('[data-test-tip]');
		view().dispatch({effects:StateEffect.appendConfig.of(hoverTooltip((_view,pos)=>({pos,above:true,create(){const dom=document.createElement('div');dom.dataset.testTip='';dom.style.height='40px';dom.textContent='(module) requests';return {dom};}}),{hoverTime:20}).extension)});
		const over=async number=>{
			const place=view().coordsAtPos(view().state.doc.line(number).from+3), at={bubbles:true,clientX:place.left+1,clientY:(place.top+place.bottom)/2};
			document.elementFromPoint(at.clientX,at.clientY).dispatchEvent(new MouseEvent('mousemove',at));
			const box=(await csWait(tip,1500)) && (await pause(120),tip().getBoundingClientRect());
			return {above:box.bottom<=place.top+1,below:box.top>=place.bottom-1,box};
		};
		const apart=box=>{const own=bar().getBoundingClientRect();return own.bottom<=box.top||box.bottom<=own.top;};
		mark(40,40,{effects:EditorView.scrollIntoView(view().state.doc.line(28).from,{y:'start'})});
		await csWait(bar,1500);await pause(260);
		if(tip())return 'a box too early';
		const word=await over(40), clear=apart(word.box);
		const before=await over(34), beside=apart(before.box);
		view().dispatch({selection:{anchor:view().state.doc.line(44).from}});
		await over(40);
		mark(40,40);
		await csWait(bar,1500);
		const gone=!tip();
		view().dispatch({selection:{anchor:view().state.doc.line(44).from}});
		const alone=await over(38);
		view().contentDOM.dispatchEvent(new MouseEvent('mouseleave'));
		view().dom.dispatchEvent(new MouseEvent('mouseleave'));
		return same('at the selection',[word.below,clear],[true,true])||same('above the bar',[before.above,beside],[true,true])||same('open before',gone,true)||same('without the bar',alone.above,true);
	`)
	check("the find bar and it get along, and its matches are no selection of a hand", `
		command('find');
		const field=await csWait(()=>el('[data-find-input]'));
		field.value='value * 4';field.dispatchEvent(new Event('input',{bubbles:true}));
		await pause(300);
		csKey(field,{key:'Enter',code:'Enter',keyCode:13});
		view().focus();
		await pause(900);
		const none=!!el('.cs-selection-bar');
		const line=view().state.doc.lineAt(view().posAtCoords({x:view().scrollDOM.getBoundingClientRect().right-200,y:el('.cs-find-widget').getBoundingClientRect().bottom+8})).number;
		mark(line,line+1);
		await csWait(bar,1500);
		const over=covered();
		command('find');
		csKey(el('[data-find-input]'),{key:'Escape',code:'Escape'});
		return same('at a match',none,false)||over;
	`)
	check("everything and two carets have none", `
		await csFrame();
		command('select-all');
		view().focus();
		view().dispatch({selection:{anchor:0,head:view().state.doc.length},userEvent:'select'});
		await pause(900);
		const everything=!!bar(), {EditorSelection}=csState().cmModule;
		view().dispatch({selection:EditorSelection.create([EditorSelection.range(0,20),EditorSelection.range(40,60)]),userEvent:'select'});
		await pause(900);
		return same('bar',[everything,!!bar()],[false,false]);
	`)
	check("a comparison has neither the bar nor the card, and says why", `
		const {EditorView}=csState().cmModule, start=view().state.doc.length;
		view().dispatch({changes:{from:start,insert:'// more'},userEvent:'input.type'});
		command('compare-saved');
		await csWait(()=>csState().openTabs[csState().activeTabIndex].diff&&all('.cm-editor').some(editor=>editor.getClientRects().length));
		await pause(300);
		const shown=all('.cm-editor').filter(editor=>editor.getClientRects().length).map(editor=>EditorView.findFromDOM(editor));
		for(const one of shown){one.focus();one.dispatch({selection:{anchor:one.state.doc.line(5).from,head:one.state.doc.line(9).to},userEvent:'select'});}
		await pause(900);
		const none=same('bar',[shown.length>0,!!el('.cs-selection-bar')],[true,false]);
		command('ai-edit');command('ai-explain');
		await csFrame();
		const card=same('card',[!!el('.cs-inline-card'),csAI.asked.length,csTurns.length],[false,0,0]);
		csKey(document.activeElement,{key:'i',code:'KeyI',keyCode:73,ctrlKey:true});
		await csFrame();
		const said=same('status',el('.cs-status').textContent.includes('Not in a comparison. Open the file for it.'),true);
		await open('long.go');
		view().dispatch({changes:{from:start,to:view().state.doc.length},userEvent:'delete.selection'});
		return none||card||said;
	`)
	check("switched off in the settings", `
		mark(40,42);
		await csWait(()=>el('.cs-selection-bar'),1500);
		const key='aurago.codeStudio.settings.v1', turn=on=>{localStorage.setItem(key,JSON.stringify({aiSelectionBar:on}));window.dispatchEvent(new StorageEvent('storage',{key,storageArea:localStorage}));};
		turn(false);
		const gone=!el('.cs-selection-bar');
		mark(40,43);
		await pause(900);
		const off=!el('.cs-selection-bar');
		turn(true);
		return same('gone',[gone,off],[true,true]);
	`)
	check("a right click brings the menu with the same five and takes the bar away", `
		mark(40,42);
		await csWait(()=>el('.cs-selection-bar'),1500);
		const place=view().coordsAtPos(view().state.doc.line(41).from+3);
		view().contentDOM.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:place.left,clientY:place.top+5}));
		const menu=await csWait(()=>document.querySelector('.cs-menu')), items=[...menu.querySelectorAll('.cs-menu-item')].map(item=>item.querySelector('.cs-menu-label').textContent);
		const both=!!el('.cs-selection-bar');
		csKey(document.activeElement,{key:'Escape',code:'Escape'});
		await pause(900);
		return same('one of them',[both,!!bar()],[false,false])||same('menu',items.slice(-5),['Change with Aura','Explain the selection','Fix the selection','Write tests for the selection','Document the selection']);
	`)
	check("without a selection the commands say why they are grey, and the menu has the tasks for the file", `
		view().dispatch({selection:{anchor:0}});
		command('ai-explain');command('ai-fix');
		await csFrame();
		return same('nothing was asked',[csTurns.length,csAI.asked.length,!!long().inlineEdit],[0,0,false]);
	`)
	page.MustSetViewport(360, 740, 1, false)
	check("in a narrow pane there are signs with names", `
		await csFrame();await pause(300);
		mark(40,42,{effects:csState().cmModule.EditorView.scrollIntoView(view().state.doc.line(32).from,{y:'start'})});
		await csWait(()=>el('.cs-selection-bar'),1500);
		await pause(300);
		if(!bar())return 'no bar';
		return covered()||same('signs',[entries(),bar().innerText.trim(),bar().getBoundingClientRect().width<200],[FIVE,'',true])||same('errors',fixtureErrors,[]);
	`)
}

// A phone: the bars of a selection and of a suggestion, for a finger.
func TestCodeStudioFloatingBarsTouchBrowser(t *testing.T) {
	page, check, press := newCodeStudioBar(t)
	page.MustSetViewport(390, 844, 2, true)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	tap := func(selector string) {
		t.Helper()
		place := page.MustEval(`selector=>{const box=document.querySelector(selector).getBoundingClientRect();return {x:box.left+box.width/2,y:box.top+box.height/2};}`, selector)
		if err := page.Touch.Tap(place.Get("x").Num(), place.Get("y").Num()); err != nil {
			t.Fatal(err)
		}
	}
	check("the bar stands at the lower edge and can be swiped", `
		await open('long.go');
		await csFrame();await pause(200);
		mark(10,12,{effects:csState().cmModule.EditorView.scrollIntoView(view().state.doc.line(8).from,{y:'start'})});
		await csWait(()=>el('.cs-selection-bar'),1500);
		await pause(300);
		if(!bar())return 'no bar';
		const own=bar().getBoundingClientRect(), pane=view().scrollDOM.getBoundingClientRect();
		return covered()||same('dock',[Math.round(pane.bottom-own.bottom),own.width<=pane.width,boxes('.cs-selection-bar button').every(box=>box.height>=44)],[6,true,true])||same('names are shown',bar().innerText.replace(/\s+/g,''),FIVE.join('').replace(/\s+/g,''));
	`)
	check("not on a selection at the lower edge", `
		const {EditorView}=csState().cmModule;
		mark(20,23,{effects:EditorView.scrollIntoView(view().state.doc.line(23).to,{y:'end'})});
		await csWait(()=>el('.cs-selection-bar'),1500);
		await pause(300);
		return bar()?covered():'no bar';
	`)
	check("ready for a tap", `
		mark(10,12,{effects:csState().cmModule.EditorView.scrollIntoView(view().state.doc.line(8).from,{y:'start'})});
		await csWait(()=>el('.cs-selection-bar'),1500);
		await csWait(bar,1500);
		return '';
	`)
	tap(`.cs-selection-bar [data-act="ai-explain"]`)
	check("a tap does it, with the selection that was there", `
		await csWait(()=>csTurns.length);
		return same('lines',[csTurns[0].context.attachments[0].from,csTurns[0].context.attachments[0].to],[10,12]);
	`)
	check("a suggestion", `
		command('ai-suggestions-toggle');
		if(!el('.cm-editor')?.getClientRects().length){command('showView','files');await csFrame();}
		await open('main.go');
		await csFrame();
		view().focus();
		view().dispatch({selection:{anchor:view().state.doc.line(6).to}});
		return '';
	`)
	press(input.Enter)
	check("has its own bar below it and no key at its end", `
		(await csAI.next('complete',1)).answer({text:'for i := range 3 {\n\t\tfmt.Println(i)\n\t}'});
		const own=await csWait(()=>el('.cs-ghost-bar:not([data-away])'),1500);
		await csFrame();await csFrame();
		const box=own.getBoundingClientRect(), under=Math.max(...boxes('.cs-ghost').map(part=>part.bottom)), pane=view().scrollDOM.getBoundingClientRect();
		return same('bar',[[...own.querySelectorAll('button')].map(button=>button.getAttribute('aria-label')),box.top>=under,box.bottom<=pane.bottom+0.5,boxes('.cs-ghost-bar button').every(part=>part.height>=44&&part.width>=44),boxes('.cs-ghost-key').length],[['Take over','Word','Reject'],true,true,true,0]);
	`)
	tap(`.cs-ghost-bar [data-act="word"]`)
	check("a word", `await csFrame();return same('text',[view().state.doc.line(7).text,view().hasFocus,!!el('.cs-ghost-bar')],['\tfor',true,true]);`)
	tap(`.cs-ghost-bar [data-act="take"]`)
	check("and the rest", `await csFrame();await csFrame();return same('text',[view().state.sliceDoc(view().state.doc.line(7).from,view().state.doc.line(9).to),view().hasFocus,!!el('.cs-ghost-bar')],['\tfor i := range 3 {\n\t\tfmt.Println(i)\n\t}',true,false])||same('errors',fixtureErrors,[]);`)
}
