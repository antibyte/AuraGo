package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What the tests of Ctrl+I share. main.go of the fixture has seven lines, the function is in line 5 to 7.
const codeStudioInlineKit = `
	const main=()=>tab('main.go'), text=()=>CodeStudioApp.editor.tabDoc(main()).toString(), box=()=>el('.cs-inline-card'), field=()=>el('.cs-inline-field');
	const phase=()=>box()?.dataset.phase||'', shown=selector=>{const part=box()?.querySelector(selector);return part&&part.getClientRects().length?part.textContent:'';};
	const button=name=>[...box().querySelectorAll('button')].find(item=>item.getClientRects().length&&item.textContent.trim()===name);
	const wish=words=>{field().value=words;field().dispatchEvent(new Event('input',{bubbles:true}));};
	const START='package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hello from code studio")\n}\n', FUNC='func main() {\n\tfmt.Println("hello from code studio")\n}';
	const NEW=FUNC.replace('hello','servus'), green=()=>all('.cs-inline-row').map(row=>row.querySelector('.cs-code-line').textContent), red=()=>all('.cm-line.cs-inline-old').map(line=>line.textContent);
`

func newCodeStudioInline(t *testing.T) (check func(name, js string), keys func(string), press func(...input.Key)) {
	t.Helper()
	_, kitCheck, keys, press := newCodeStudioAI(t)
	check = func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioInlineKit+js)
	}
	return check, keys, press
}

// The whole way with the keyboard alone: ask, stop, ask again, look, take, undo, reject.
func TestCodeStudioInlineEditBrowser(t *testing.T) {
	check, keys, press := newCodeStudioInline(t)
	check("a selection that begins in the middle of a line", `
		await open('main.go');
		const view=main().view, doc=view.state.doc;
		view.focus();
		view.dispatch({selection:{anchor:doc.line(5).from+3,head:doc.line(7).to}});
		return same('text',text(),START);
	`)
	press(input.ControlLeft, input.KeyI)
	check("the card has the keyboard and says what it is about", `
		await csWait(()=>document.activeElement===field(),2000);
		return same('range',[phase(),shown('.cs-inline-lines'),field().placeholder],['input','Lines 5 to 7','What should change?'])||same('marked lines',all('.cm-line.cs-inline-range').length,3)
			||same('the button waits for words',button('Change').getAttribute('aria-disabled'),'true')||same('no request',csAI.asked.length,0);
	`)
	keys("Say it in Bavarian")
	press(input.Enter)
	check("the question has the whole lines and what surrounds them", `
		const ask=await csAI.next('edit',1), {body}=ask;
		await csWait(()=>phase()==='waiting');
		return same('body',[body.path,body.instruction,body.selection,body.before,body.after,body.diagnostics],['/workspace/main.go','Say it in Bavarian',FUNC,'package main\n\nimport "fmt"\n\n','\n',[]])
			||same('says so',/^Aura is writing… \d+ s$/.test(shown('.cs-inline-time')),true)||same('status bar',!!el('[data-status-item="ai-work"]'),true)||same('text',text(),START);
	`)
	press(input.Escape)
	press(input.Enter)
	check("Escape stops it at once, and the next question does not wait for the end of the first", `
		const second=await csAI.next('edit',2);
		if(!csAI.asked[0].aborted)return 'the first question goes on';
		csAI.asked[0].answer({replacement:'late',note:''});
		second.answer({replacement:NEW,note:'Still one line.'});
		await csWait(()=>phase()==='result');
		await csFrame();
		return same('the file is untouched',[text(),main().modified],[START,false])||same('old',red(),['\tfmt.Println("hello from code studio")'])||same('new',green(),['\tfmt.Println("servus from code studio")'])
			||same('says',[shown('.cs-inline-numbers'),shown('.cs-inline-text')],['+1−1','Still one line.'])||same('keyboard',document.activeElement.textContent,'Take over')||same('status bar',!!el('[data-status-item="ai-work"]'),false);
	`)
	press(input.Enter)
	check("taking it is one step, and the editor has the keyboard", `
		await csFrame();
		const view=main().view;
		if(box()||all('.cs-inline-row').length)return 'the card is still there';
		return same('text',text(),START.replace(FUNC,NEW))||same('keyboard',view.contentDOM.contains(document.activeElement)||document.activeElement===view.contentDOM,true)||same('unsaved',main().modified,true);
	`)
	press(input.ControlLeft, input.KeyZ)
	check("one undo brings everything back", `return same('text',[text(),main().modified],[START,false]);`)

	check("the caret in an empty line", `
		main().view.dispatch({selection:{anchor:text().length}});
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		return same('words',[field().placeholder,button('Write')?'':'no button'],['What should be written here?','']);
	`)
	keys("a comment")
	press(input.Enter)
	check("an empty line that gets text loses nothing", `
		(await csAI.next('edit',3)).answer({replacement:'// the end',note:''});
		await csWait(()=>phase()==='result');
		return same('numbers',shown('.cs-inline-numbers'),'+1')||same('nothing is red',red(),[]);
	`)
	press(input.Escape)
	check("leaving it changes nothing: no text, no mark, nothing to undo", `
		await csFrame();
		return same('text',[text(),main().modified,!!box(),all('.cs-inline-gap,.cs-inline-row,.cs-inline-old,.cs-inline-new').length],[START,false,false,0])||same('keyboard',document.activeElement===main().view.contentDOM,true);
	`)
	press(input.ControlLeft, input.KeyI)
	keys("half a thought")
	press(input.Escape)
	press(input.ControlLeft, input.KeyI)
	check("words that were not sent are still there", `await csWait(()=>document.activeElement===field(),2000);return same('field',field().value,'half a thought')||same('errors',fixtureErrors,[]);`)
}

// What can happen to a proposal while nobody decides.
func TestCodeStudioInlineEditStatesBrowser(t *testing.T) {
	check, _, _ := newCodeStudioInline(t)
	const ask = `
		csLines(main().view,5,7);
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		wish('Say it in Bavarian');
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
	`
	check("a second wish goes on from the proposal, and both can be looked at", `
		await open('main.go');`+ask+`
		(await csAI.next('edit',1)).answer({replacement:NEW,note:'one'});
		await csWait(()=>phase()==='result');
		field().focus();wish('and louder');
		if(!button('Refine'))return 'no button for the wish';
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		const next=await csAI.next('edit',2);
		const during=same('the first one stays while the second is made',green().length,1);
		next.answer({replacement:NEW.replace('servus','SERVUS'),note:'two'});
		await csWait(()=>shown('.cs-inline-tries').includes('2/2'));
		const question=same('base',[next.body.selection,next.body.instruction],[NEW,'and louder']);
		el('.cs-inline-tries button').click();
		return during||question||same('first',[green()[0].includes('servus'),shown('.cs-inline-text'),field().value],[true,'one','Say it in Bavarian']);
	`)
	check("another try repeats the question about the lines of the file", `
		button('Another try').click();
		const third=await csAI.next('edit',3);
		third.answer({replacement:FUNC,note:'It is Bavarian already.'});
		await csWait(()=>phase()==='result');
		return same('base',third.body.selection,FUNC)||same('nothing to change',shown('.cs-inline-text'),'Aura would not change anything here. It is Bavarian already.')||same('the last one stays',green()[0].includes('servus'),true);
	`)
	check("text above moves it, text inside makes it stale, undo brings it back", `
		const view=main().view;
		view.dispatch({changes:{from:0,insert:'// top\n'},userEvent:'input.type'});
		await csFrame();
		const moved=same('moved',[phase(),red().length,box().getAttribute('aria-label')],['result',1,'Change with Aura: Lines 6 to 8']);
		view.dispatch({changes:{from:view.state.doc.line(7).to,insert:' // mine'},userEvent:'input.type'});
		await csFrame();
		const stale=same('stale',[phase(),shown('.cs-inline-text'),field().value,green().length,!!button('Another try'),!!button('Take over')],['stale','These lines have changed in the meantime.','Say it in Bavarian',0,true,false]);
		command('undo');
		await csFrame();
		return moved||stale||same('back',[phase(),green().length],['result',1])||same('text',text(),'// top\n'+START);
	`)
	check("from there it asks about the lines as they are now", `
		const view=main().view;
		view.dispatch({changes:{from:view.state.doc.line(7).to,insert:' // mine'},userEvent:'input.type'});
		await csFrame();
		button('Another try').click();
		const ask=await csAI.next('edit',4);
		button('Stop').click();
		await csFrame();
		return same('lines',ask.body.selection,FUNC.replace('studio")','studio") // mine'))||same('stopped',[ask.aborted,phase()],[true,'input']);
	`)
	check("the card survives scrolling away and coming back, with the keyboard", `
		const view=main().view;
		view.dispatch({changes:{from:view.state.doc.length,insert:Array.from({length:400},(_,i)=>'// line '+i).join('\n')},userEvent:'input.type'});
		await csFrame();
		field().focus();wish('half a wish');field().setSelectionRange(4,4);
		const own=box(), {scrollDOM}=view;
		scrollDOM.scrollTop=scrollDOM.scrollHeight;
		await csFrame();await csFrame();
		const away=same('away',[own.isConnected,document.activeElement===field(),own.getBoundingClientRect().bottom<scrollDOM.getBoundingClientRect().top],[true,true,true]);
		scrollDOM.scrollTop=0;
		await csFrame();await csFrame();
		const gap=el('.cs-inline-gap').getBoundingClientRect(), at=own.getBoundingClientRect();
		return away||same('same card',[box()===own,field().value,field().selectionStart],[true,'half a wish',4])||same('over its gap',[at.top>=gap.top,at.bottom<=gap.bottom],[true,true]);
	`)
	check("the answer arrives in a tab that is not in front, and the tab says so", `
		wish('Say it in Bavarian');
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		const ask=await csAI.next('edit',5);
		await open('README.md');
		await csFrame();
		const waits=same('the tab says that Aura writes',el('.cs-tab.has-inline')?.textContent.includes('main.go'),true);
		ask.answer({replacement:ask.body.selection.replace('hello','servus'),note:''});
		await csWait(()=>/waits here/.test(el('.cs-tab.has-inline')?.title||el('.cs-tab.has-inline')?.getAttribute('aria-label')||el('.cs-tab.has-inline')?.innerHTML||''));
		const before=text();
		await open('main.go');
		await csWait(()=>phase()==='result');
		await csFrame();
		return waits||same('shown',[green().length,text()===before,!!el('.cs-tab.has-inline')],[1,true,false]);
	`)
	check("a second question does not throw the open one away", `
		csLines(main().view,1);
		const opened=CodeStudioApp.editor.startInlineEdit(main().view,{from:0,to:0});
		return same('opened',opened,false)||same('still there',phase(),'result');
	`)
	check("split and joined again, the card is in one editor", `
		command('split-right');
		await csFrame();await csFrame();
		const both=same('split',[all('.cs-inline-card').length,all('.cs-inline-gap').length],[1,1]);
		command('split-right');
		await csFrame();await csFrame();
		return both||same('joined',[all('.cs-inline-card').length,all('.cs-inline-gap').length,green().length],[1,1,1]);
	`)
	check("a file that is closed takes its question along", `
		main().view.focus();
		box().querySelector('.cs-inline-close').click();
		csLines(main().view,1);
		command('ai-edit');
		wish('x');csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		const ask=await csAI.next('edit',6);
		await save();
		command('close-tab');
		await csWait(()=>!main()&&!el('[data-status-item="ai-work"]'));
		return same('ended',[ask.aborted,!!box()],[true,false])||same('errors',fixtureErrors,[]);
	`)
}

// What a model writes is text, whatever it looks like, and what the server refuses is a sentence with a way out.
func TestCodeStudioInlineEditAnswersBrowser(t *testing.T) {
	check, _, _ := newCodeStudioInline(t)
	const ask = `
		csLines(main().view,5,7);
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		wish('x');
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
	`
	check("attack texts are shown and do nothing", `
		await open('main.go');`+ask+`
		window.csHit=0;
		const nasty='<img src=x onerror="csHit++"><script>csHit++</'+'script><a href="javascript:csHit++">x</a></span></div><svg onload=csHit++>[a](javascript:csHit++) ![b](data:text/html,x)', turned=String.fromCharCode(0x202e);
		(await csAI.next('edit',1)).answer({replacement:FUNC+'\n// '+nasty+'\n// '+turned+'abc',note:nasty+turned});
		await csWait(()=>phase()==='result');
		await csFrame();await new Promise(done=>setTimeout(done,60));
		const scroller=main().view.scrollDOM;
		return same('nothing runs',[csHit,scroller.querySelectorAll('img,script,a,svg[onload],iframe').length],[0,0])||same('as text',green()[0],'// '+nasty)||same('note',shown('.cs-inline-text'),'1 invisible character in the new lines, marked with '+String.fromCharCode(0x2022)+'\n'+nasty+String.fromCharCode(0x2022))
			||same('the hidden sign is seen',green()[1],'// '+String.fromCharCode(0x2022)+'abc');
	`)
	check("what is taken is what was sent, not what was drawn, and nobody takes the hidden sign unasked", `
		button('Take over').click();
		await csFrame();
		const asks=same('it is still a question',[text()===START,!!button('Take over without them'),document.activeElement===button('Take over without them'),!!button('Another try')],[true,true,true,false]);
		await new Promise(done=>setTimeout(done,450));
		if(asks)return asks;
		button('Take over with 1 invisible character').click();
		await csFrame();
		const ok=text().includes('// '+String.fromCharCode(0x202e)+'abc')&&text().includes('onerror="csHit++"');
		command('undo');
		return same('taken',ok,true)||same('undone',text(),START)||same('nothing ran',csHit,0);
	`)
	check("lines that shall go take their line break along", ask+`
		(await csAI.next('edit',2)).answer({replacement:'',note:''});
		await csWait(()=>phase()==='result');
		const numbers=same('numbers',shown('.cs-inline-numbers'),'−3');
		button('Take over').click();
		await csFrame();
		const gone=same('text',text(),START.replace(FUNC+'\n',''));
		command('undo');
		return numbers||gone||same('undone',text(),START);
	`)
	check("refusals stay in the card, with the words and a way out", ask+`
		const cases=[
			[502,{error:'x',code:'ai_failed',reason:'auth'},{},'The provider does not accept the key.','Check the provider'],
			[504,{error:'x',code:'ai_timeout'},{},'The language model took too long.',''],
			[413,{error:'x',code:'ai_too_large'},{},'That is too much at once. Choose less.','Ask in the panel'],
			[502,{error:'x',code:'ai_secret_copied'},{},'The answer would have written login data to another place, so it was not taken over.',''],
			[429,{error:'x',code:'ai_rate_limited'},{'Retry-After':'2'},'Too many requests. It goes on in 2 s.','']
		];
		let count=2;
		for(const [status,body,headers,words,way] of cases){
			(await csAI.next('edit',++count)).fail(status,body,headers);
			await csWait(()=>shown('.cs-inline-text')===words).catch(()=>{});
			const wrong=same(body.code,[phase(),shown('.cs-inline-text'),field().value],['input',words,'x'])||same('way out of '+body.code,shown('.cs-inline-say .cs-btn'),way);
			if(wrong)return wrong;
			if(status!==429)csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		}
		const blocked=same('the button waits, too',button('Another try').getAttribute('aria-disabled'),'true');
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		const held=same('no request before its time',csAI.of('edit').length,count);
		await csWait(()=>button('Another try').getAttribute('aria-disabled')!=='true',5000);
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		(await csAI.next('edit',++count)).answer({replacement:NEW,note:''});
		await csWait(()=>phase()==='result');
		button('Take over').click();command('undo');
		return blocked||held;
	`)
	check("a selection that is too large says so before anything is sent, and the panel takes it", `
		const view=main().view, count=csAI.asked.length;
		view.dispatch({changes:{from:view.state.doc.length,insert:('// '+'x'.repeat(97)+'\n').repeat(410)},userEvent:'input.type'});
		csLines(view,5,416);
		command('ai-edit');
		await csWait(()=>field());
		wish('shorter');
		csKey(field(),{key:'Enter',code:'Enter',keyCode:13});
		const said=shown('.cs-inline-text'), way=shown('.cs-inline-say .cs-btn');
		box().querySelector('.cs-inline-close').click();
		return same('says',[/^The selection is too large \([\d,.]+ of 40[.,]000 characters\)\.$/.test(said),way,csAI.asked.length],[true,'Ask in the panel',count]);
	`)
	check("a proposal without a model: the card, the source, and nothing to ask again", `
		await save();
		const {showInlineDiff}=CodeStudioApp.editor, view=main().view, from=text().indexOf('hello'), count=csAI.asked.length;
		if(showInlineDiff(view,{from,to:from+5,replacement:'hello'}))return 'a proposal without a difference was opened';
		const opened=showInlineDiff(view,{from,to:from+5,replacement:'good morning',note:'More polite',source:'Review'});
		await csFrame();
		const seen=same('card',[opened,green()[0],shown('.cs-inline-text'),!!button('Another try'),document.activeElement.textContent],[true,'\tfmt.Println("good morning from code studio")','Review: More polite',false,'Take over']);
		button('Take over').click();
		await csFrame();
		const taken=same('taken',[text().includes('good morning from'),csAI.asked.length],[true,count]);
		command('undo');
		return seen||taken;
	`)
	check("nothing is asked about a file with login data", `
		await editorDisk.write('/workspace/.env','TOKEN=abc\n');
		await open('.env');
		const count=csAI.asked.length;
		command('ai-edit');
		await csFrame();
		return same('no card',[!!box(),csAI.asked.length],[false,count])||same('errors',fixtureErrors,[]);
	`)
}

// Others give Aura a task here, too: a problem that shall be fixed, and the code of an answer in the panel.
func TestCodeStudioInlineEditTasksBrowser(t *testing.T) {
	check, _, _ := newCodeStudioInline(t)
	check("a task that cannot go off is not taken: no card, no question, and typed words stay", `
		await open('main.go');
		const {startInlineEdit}=CodeStudioApp.editor, view=main().view, task={from:0,to:0,instruction:'Fix this',send:true};
		csLines(view,1);
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		wish('my own words');
		const card=box(), taken={};
		taken.empty=startInlineEdit(view,{...task,instruction:' '});
		taken.long=startInlineEdit(view,{...task,instruction:'x'.repeat(4001)});
		const end=view.state.doc.length;
		view.dispatch({changes:{from:end,insert:('// '+'x'.repeat(97)+'\n').repeat(410)},userEvent:'input.type'});
		taken.large=startInlineEdit(view,{...task,to:view.state.doc.length});
		view.dispatch({changes:{from:end,to:view.state.doc.length,insert:'const key = "-----BEGIN PRIVATE KEY-----"\n'},userEvent:'input.type'});
		taken.secret=startInlineEdit(view,task);
		view.dispatch({changes:{from:end,to:view.state.doc.length},userEvent:'delete.selection'});
		return same('taken',taken,{empty:false,long:false,large:false,secret:false})||same('card',[box()===card,field().value,phase(),csAI.asked.length],[true,'my own words','input',0])||same('text',text(),START);
	`)
	check("a task that goes off takes the place of the open card, and the words in it wait for the next time", `
		const {startInlineEdit}=CodeStudioApp.editor, view=main().view, line=view.state.doc.line(6);
		const taken=startInlineEdit(view,{from:line.from,to:line.to,instruction:'Fix this',send:true,diagnostics:[{line:6,message:'undefined: fmt',source:'go'}]});
		const ask=await csAI.next('edit',1), sent=same('question',[taken,ask.body.instruction,ask.body.diagnostics.length],[true,'Fix this',1]);
		const second=same('a second one while it waits',[startInlineEdit(view,{from:0,to:0,instruction:'And this',send:true}),csAI.asked.length,phase()],[false,1,'waiting']);
		ask.answer({replacement:line.text.replace('hello','servus'),note:''});
		await csWait(()=>phase()==='result');
		box().querySelector('.cs-inline-close').click();
		await csFrame();
		const closed=same('text',[!!box(),text()],[false,START]);
		csLines(view,1);
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		return sent||second||closed||same('words',field().value,'my own words');
	`)
	check("words that are deleted by hand do not come back", `
		wish('');
		csKey(field(),{key:'Escape',code:'Escape',keyCode:27});
		command('ai-edit');
		await csWait(()=>document.activeElement===field(),2000);
		const again=same('field',field().value,'');
		csKey(field(),{key:'Escape',code:'Escape',keyCode:27});
		return again||same('card',!!box(),false);
	`)
	check("a proposal that cannot be shown says why", `
		const {showInlineDiff}=CodeStudioApp.editor, said=()=>el('.cs-status').textContent, seen={};
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		seen.same=[showInlineDiff(main().view,{from:0,to:7,replacement:'package'}),said().includes('Aura would not change anything here.')];
		policy(true);
		seen.readonly=[showInlineDiff(main().view,{from:0,to:7,replacement:'module'}),said().includes('The desktop is read-only.')];
		policy(false);
		await editorDisk.write('/workspace/.env','TOKEN=abc\n');
		await open('.env');
		seen.secret=[showInlineDiff(tab('.env').view,{from:0,to:5,replacement:'KEY'}),said().includes('This looks like login data')];
		return same('said',seen,{same:[false,true],readonly:[false,true],secret:[false,true]})||same('card',!!box(),false)||same('errors',fixtureErrors,[]);
	`)
}
