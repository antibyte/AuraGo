package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the debugger shows in the editor, in a real browser: the line of a stop, the values behind the code, the value at the
// pointer, the bar, the card of an exception and the text of libraries. The programs are made by debug-editor.fixture.cjs. Which
// names count in which language, and which expressions are asked: debug-names-model.test.cjs and debug-inline-model.test.cjs.

const codeStudioDebugEditorLab = `()=>{
	const text=line=>{const copy=line.cloneNode(true);copy.querySelectorAll('.cs-debug-values').forEach(own=>own.remove());return copy.textContent.trim();};
	const box=element=>element?.getBoundingClientRect();
	const wordsOf=line=>{const range=document.createRange();range.selectNodeContents(line);return range.getBoundingClientRect();};
	Object.assign(lab,{
		view:()=>csInner('activeTab')().view,
		gold:()=>{const line=document.querySelector('.cs-stop-line');return line?document.querySelector('.cm-lineNumbers .cs-stop-number').textContent+' '+text(line):'';},
		pills:()=>[...document.querySelectorAll('.cs-debug-value')].map(pill=>pill.textContent),
		tabs:()=>csState().openTabs.map((tab,i)=>(i===csState().activeTabIndex?'>':'')+(tab.title||tab.path)+(tab.preview?'~':'')),
		stands:line=>lab.wait('line '+line+', it is '+lab.gold(),()=>lab.program()?.stopped&&lab.gold().startsWith(line+' ')),
		// The pointer goes there from Go.
		spot:(line,word,more=0)=>{const {state,coordsAtPos}=lab.view(),own=state.doc.line(line),at=own.text.indexOf(word);if(at<0)throw Error('no '+word+' in '+own.text);
			const a=lab.view().coordsAtPos(own.from+at+more,1),b=lab.view().coordsAtPos(own.from+at+more+1,-1);return [(a.left+b.left)/2,(a.top+a.bottom)/2];},
		tip:()=>{const tip=document.querySelector('.cm-tooltip-hover');return tip?tip.innerText.replace(/\s*\n+\s*/g,' '):'';},
		card:()=>document.querySelector('.cs-debug-exception'),
		bar:()=>document.querySelector('.cs-debug-bar'),
		// What the bar covers.
		covered:()=>{const bar=box(lab.bar()),found=[];
			const look=(name,other)=>{if(other?.width&&other.height&&Math.min(bar.right,other.right)-Math.max(bar.left,other.left)>.5&&Math.min(bar.bottom,other.bottom)-Math.max(bar.top,other.top)>.5)found.push(name);};
			const find=document.querySelector('[data-find-widget]');if(!find.hidden)look('find',box(find));
			document.querySelectorAll('.cs-minimap').forEach(map=>{if(csShown(map))look('minimap',box(map));});
			document.querySelectorAll('.cs-stop-line').forEach(line=>look('the line',wordsOf(line)));
			document.querySelectorAll('.cs-sticky-code').forEach(line=>look('a sticky line',wordsOf(line)));
			look('the card',box(lab.card()));
			return found;}
	});
	return true;
}`

const (
	debugStoreLines = `["/workspace/orbit/internal/store/store.go",44,"store.(*Store).Put"],["/workspace/orbit/internal/store/store.go",41,"store.(*Store).Put"],["/workspace/orbit/internal/store/store.go",42,"store.(*Store).Put"],["/workspace/orbit/internal/store/store.go",43,"store.(*Store).Put"]`
	debugRaised     = `{"description":"panic","text":"runtime error","info":{"exceptionId":"panic","description":"invalid memory address [password=hunter2]\n<img src=x onerror=alert(1)>\n1\n2\n3\n4\n5\n6\n7\n8\n9","breakMode":""}}`
)

func newCodeStudioDebugEditor(t *testing.T, made ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	names := make([]string, 0, len(made))
	for _, options := range made {
		names = append(names, madeCodeStudioDebugBy(t, "debug-editor.fixture.cjs", options))
	}
	d, fake := newCodeStudioDebug(t, names...)
	d.page.MustEval(codeStudioDebugViewLab)
	d.page.MustEval(codeStudioDebugEditorLab)
	d.step("a program with a breakpoint in another file", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		return {ok:!lab.gold()&&!lab.bar()&&!lab.pills().length};
	}`)
	return d, fake
}

func (d codeStudioDockTest) debugStarts(t *testing.T) {
	t.Helper()
	d.step("it starts", `async()=>{if(csInner('activeTab')().path!=='`+codeStudioDebugMain+`')await lab.open('`+codeStudioDebugMain+`');lab.bug().click();await lab.wait('the program',()=>lab.program()&&!lab.program().end);await lab.stands(44);return {ok:true};}`)
}

func TestCodeStudioDebugEditorBrowser(t *testing.T) {
	inside := `{"stops":60,"places":[` + debugStoreLines + `]}`
	raised := `{"stops":2,"places":[["` + codeStudioDebugStore + `",44,"store.(*Store).Put"],["/usr/local/go/src/encoding/json/decode.go",180,"encoding/json.Unmarshal"]],"exception":` + debugRaised + `}`
	d, fake := newCodeStudioDebugEditor(t, inside, raised)

	d.page.MustEval(`()=>{
		lab.answers=[];lab.drawn=[];
		const Old=window.WebSocket;
		window.WebSocket=class extends Old{constructor(...words){super(...words);this.addEventListener('message',({data})=>{if(String(data).includes('"command":"stackTrace"'))lab.answers.push(performance.now());});}};
		csInner('on')('debug-state',({program,change})=>{if(change==='focus'&&program?.focus.frame)lab.drawn.push({ms:performance.now()-lab.answers.at(-1),line:program.focus.frame.line,gold:lab.gold()});});
		return true;
	}`)
	d.debugStarts(t)
	d.step("the file is open with the line, its value and the bar", `async()=>{
		await lab.wait('the values',()=>lab.pills().length===1);
		return {ok:lab.gold()==='44 s.sats[sat.ID] = sat'&&lab.tabs().join()==='`+codeStudioDebugMain+`,>`+codeStudioDebugStore+`~'&&lab.pills()[0]==='sat = {ID: "hubble", Altitude: 535}'&&!!lab.bar(),gold:lab.gold(),tabs:lab.tabs(),pills:lab.pills()};
	}`)

	d.step("somebody writes in a field", `async()=>{
		lab.command('debug-watch-add');
		await lab.wait('the field',()=>document.activeElement.matches('input'));
		lab.field=document.activeElement;lab.drawn=[];
		return {ok:true};
	}`)
	for i := 0; i < 8; i++ {
		d.step("a step", `async()=>{const n=lab.program().stops;lab.program().step('over');await lab.wait('the next stop',()=>lab.program().stops>n&&lab.program().focus.frame);await lab.pause(150);return {ok:true};}`)
	}
	d.step("the line is there in the moment of the answer, and the keyboard has stayed", `()=>{
		const slow=[...lab.drawn].sort((a,b)=>a.ms-b.ms)[lab.drawn.length>>1].ms,late=lab.drawn.filter(({line,gold})=>!gold.startsWith(line+' '));
		return {ok:lab.drawn.length===8&&!late.length&&slow<50&&document.activeElement===lab.field&&lab.field.isConnected,slow,late,focus:document.activeElement.className};
	}`)
	d.step("the field is left", `async()=>{lab.field.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));csInner('focusEditor')();return {ok:true};}`)

	sent := func() (count int) {
		for _, command := range []string{"stackTrace", "scopes", "variables", "evaluate", "threads"} {
			count += len(fake.requests(command))
		}
		return count
	}
	sixSteps := func(shown string) int {
		t.Helper()
		d.step("values in the code: "+shown, `async()=>{csInner('updateEditorSettings')({debugValues:`+shown+`});await lab.pause(200);return {ok:!!lab.pills().length===`+shown+`,pills:lab.pills()};}`)
		before := sent()
		for i := 0; i < 6; i++ {
			d.key(input.F10)
			d.step("a step with the key", `async()=>{await lab.wait('the next stop',()=>lab.program().stopped&&lab.program().focus.frame);await lab.pause(250);return {ok:true};}`)
		}
		return sent() - before
	}
	without := sixSteps("false")
	d.count(t, "requests of six steps with values in the code, compared with those without", sixSteps("true"), without)
	d.step("the value is that of this stop", `()=>{const altitude=535+Math.floor(lab.program().stops/3);return {ok:lab.pills().join()==='sat = {ID: "hubble", Altitude: '+altitude+'}',altitude,pills:lab.pills()};}`)

	d.step("every frame is looked at", `()=>{
		lab.frames=[];lab.looks=true;lab.from=lab.program().stops;
		const look=()=>{const bar=lab.bar()?.getBoundingClientRect();lab.frames.push({gold:lab.gold(),pills:lab.pills().length,bar:bar?[bar.x,bar.y,bar.width].map(Math.round).join():'',top:lab.view().scrollDOM.scrollTop});if(lab.looks)requestAnimationFrame(look);};
		requestAnimationFrame(look);
		return {ok:true};
	}`)
	for i := 0; i < 30; i++ {
		d.held(t, input.F10, i, i)
		time.Sleep(33 * time.Millisecond)
	}
	d.letGo(t, input.F10)
	d.step("a held key: every step is seen, nothing is empty and nothing jumps", `async()=>{
		await lab.pause(400);lab.looks=false;
		const {frames}=lab,golds=frames.map(({gold})=>gold),steps=lab.program().stops-lab.from,changes=golds.filter((gold,i)=>i&&gold!==golds[i-1]).length;
		const empty=frames.filter(({gold,pills})=>!gold||!pills).length,bars=new Set(frames.map(({bar})=>bar)).size,tops=new Set(frames.map(({top})=>top)).size;
		return {ok:steps>=5&&changes===steps&&!empty&&bars===1&&tops===1,steps,changes,empty,bars,tops,frames:frames.length};
	}`)

	d.step("the bar is there, and covers nothing", `()=>({ok:!!lab.bar()&&!lab.bar().classList.contains('is-row')&&!lab.covered().length,covered:lab.covered()})`)
	d.step("the search field opens", `async()=>{lab.command('find');await lab.wait('it',()=>!document.querySelector('[data-find-widget]').hidden);await lab.pause(300);return {ok:!lab.covered().length,covered:lab.covered()};}`)
	d.step("two halves: the bar is in the one with the line", `async()=>{
		csInner('closeFindWidget')();csInner('focusEditor')();lab.command('split-right');
		await lab.wait('two halves',()=>document.querySelectorAll('.code-studio-split-pane').length===2);await lab.pause(400);
		const pane=document.querySelector('.cs-stop-line').closest('.code-studio-split-pane').getBoundingClientRect(),bar=lab.bar().getBoundingClientRect();
		return {ok:!lab.covered().length&&bar.left>=pane.left&&bar.right<=pane.right,covered:lab.covered(),bar:[bar.left,bar.right],pane:[pane.left,pane.right]};
	}`)
	d.step("one half again", `async()=>{lab.command('toggle-split');await lab.wait('it',()=>!csState().splitMode);await lab.pause(200);lab.view().focus();lab.before=lab.program().stops;return {ok:lab.view().hasFocus};}`)
	d.click(`lab.bar().querySelector('[data-act="debug-over"]')`)
	d.step("its button takes a step, and not the keyboard", `async()=>{await lab.wait('the step',()=>lab.program().stops===lab.before+1&&lab.program().focus.frame);return {ok:lab.view().hasFocus,focus:document.activeElement.className};}`)

	d.key(input.ShiftLeft, input.F5)
	d.step("with the program all of it is gone", `async()=>{await lab.wait('the end',()=>lab.program().end);await lab.pause(200);return {ok:!lab.gold()&&!lab.bar()&&!lab.pills().length&&lab.program().end.kind==='stopped',end:lab.program().end};}`)

	d.debugStarts(t)
	d.key(input.F10)
	d.step("an exception in a library leads to the own line, with a card below it", `async()=>{
		await lab.wait('the card',()=>lab.card()?.isConnected);await lab.pause(200);
		const card=lab.card(),words=card.innerText,line=document.querySelector('.cs-stop-line').getBoundingClientRect(),own=card.getBoundingClientRect(),text=card.querySelector('.cs-debug-exception-text');
		return {ok:lab.gold().startsWith('18 ')&&lab.tabs()[0]==='>`+codeStudioDebugMain+`'&&own.top>=line.bottom-1&&own.top-line.bottom<20&&words.includes('panic')&&words.includes('invalid memory address')&&words.includes('json.Unmarshal (decode.go:180)')
			&&!words.includes('hunter2')&&!card.querySelector('img')&&text.clientHeight<=6*parseFloat(getComputedStyle(text).lineHeight)+2&&text.scrollHeight>text.clientHeight&&!lab.covered().length,words,gold:lab.gold(),tabs:lab.tabs(),covered:lab.covered(),at:[lab.bar(),card,lab.view().dom].map(own=>{const {left,top,right,bottom}=own.getBoundingClientRect();return [left,top,right,bottom].map(Math.round);})};
	}`)
	d.step("it goes when it is closed, and the text with the line stays", `async()=>{lab.card().querySelector('[data-act="close"]').click();await lab.pause(100);return {ok:!lab.card()&&lab.gold().startsWith('18 ')};}`)
	d.page.MustSetViewport(760, 800, 1, false)
	d.step("in a narrow window it is a row below the text", `async()=>{
		await lab.wait('the row',()=>lab.bar()?.classList.contains('is-row'));await lab.pause(200);
		const bar=lab.bar().getBoundingClientRect(),text=lab.view().dom.getBoundingClientRect(),isle=document.querySelector('.cs-editor-isle').getBoundingClientRect();
		return {ok:text.width<640&&bar.top>=text.bottom-1&&bar.bottom<=isle.bottom+1&&!lab.covered().length,width:text.width,bar:[bar.left,bar.top,bar.right,bar.bottom],text:text.bottom,isle:isle.bottom,covered:lab.covered(),line:[...document.querySelectorAll('.cs-stop-line')].map(l=>[l.getBoundingClientRect().top,l.getBoundingClientRect().bottom])};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugHoverBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugEditor(t, `{"stops":4,"hover":{"s.mu":["sync.RWMutex {w: sync.Mutex {state: 0, sema: 0}}","sync.RWMutex"]},"refused":["sat.ID"]}`)
	d.debugStarts(t)
	d.step("the values are there", `async()=>{await lab.wait('them',()=>lab.pills().length);return {ok:true};}`)
	// Rests on a letter and says how many expressions that has asked.
	rest := func(line, word, more string) int {
		t.Helper()
		before := len(fake.requests("evaluate"))
		at := d.page.MustEval(`()=>lab.spot(` + line + `,` + word + `,` + more + `)`).Arr()
		d.page.Mouse.MustMoveTo(at[0].Num()-1, at[1].Num())
		d.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
		time.Sleep(700 * time.Millisecond)
		return len(fake.requests("evaluate")) - before
	}
	leave := func() {
		t.Helper()
		d.page.Mouse.MustMoveTo(3, 3)
		d.step("the pointer leaves", `async()=>{await lab.wait('no value',()=>!lab.tip());return {ok:true};}`)
	}

	for _, spot := range []struct{ name, line, word, more string }{
		{"a call", "43", "'Date('", "1"}, {"the sign of an assignment", "43", "'= time'", "0"}, {"the sign between two values", "44", "'= sat'", "0"}, {"a function", "41", "'Lock'", "1"},
		{"a type", "40", "'Satellite)'", "2"}, {"a comment", "43", "'recordings'", "2"}, {"a word of the language", "42", "'defer'", "1"}, {"a name of another function", "51", "'ok :='", "0"},
	} {
		d.count(t, "the pointer on "+spot.name, rest(spot.line, spot.word, spot.more), 0)
		d.step("on "+spot.name+" nothing is shown", `()=>({ok:!lab.tip(),tip:lab.tip()})`)
	}

	d.count(t, "a value that is already here asks nothing", rest("44", "'= sat'", "3"), 0)
	d.step("and is shown, with its parts", `()=>({ok:lab.tip().includes('sat')&&lab.tip().includes('Altitude')&&lab.tip().includes('535')&&!!document.querySelector('.cm-tooltip-hover [role="tree"]'),tip:lab.tip()})`)
	d.step("a part opens in it", `async()=>{
		const row=[...document.querySelectorAll('.cm-tooltip-hover [data-row]')].find(own=>own.textContent.includes('Orbit'));
		row.click();
		await lab.wait('its parts',()=>lab.tip().includes('Period'));
		return {ok:lab.tip().includes('91'),tip:lab.tip()};
	}`)
	d.key(input.F10)
	d.step("after a step it is gone, it would be the value of before", `async()=>{await lab.wait('it',()=>!lab.tip()&&lab.program().stops===2);return {ok:true};}`)
	leave()

	d.count(t, "a member", rest("41", "'mu'", "0"), 1)
	asked := fake.requests("evaluate")
	if last := string(asked[len(asked)-1].Arguments); last != `{"expression":"s.mu","frameId":1000,"context":"hover"}` {
		t.Fatalf("the pointer has asked %s", last)
	}
	d.step("is shown", `()=>({ok:lab.tip().includes('s.mu')&&lab.tip().includes('state: 0'),tip:lab.tip()})`)
	leave()
	d.count(t, "one that the debugger refuses", rest("44", "'sat.ID'", "4"), 1)
	d.step("shows nothing", `()=>({ok:!lab.tip(),tip:lab.tip()})`)
	leave()

	d.step("with the keyboard: the value at the caret", `async()=>{
		const view=lab.view(),line=view.state.doc.line(44);
		view.focus();view.dispatch({selection:{anchor:line.to}});
		lab.command('debug-value-here');
		await lab.wait('it',()=>document.querySelector('.cs-debug-hover-box'));
		return {ok:/Altitude/.test(document.querySelector('.cs-debug-hover-box').innerText)&&document.querySelector('.cs-debug-hover-box').contains(document.activeElement)};
	}`)
	d.key(input.Escape)
	d.step("Escape leads back into the text", `async()=>{await lab.wait('the text',()=>!document.querySelector('.cs-debug-hover-box')&&lab.view().hasFocus);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

func TestCodeStudioDebugSourceBrowser(t *testing.T) {
	const orbit = "/workspace/orbit/"
	d, _ := newCodeStudioDebugEditor(t, `{"stops":40,"places":[["`+orbit+`internal/store/store.go",44,"store.(*Store).Put"],["`+orbit+`cmd/broken/main.go",4,"main.main"],["`+orbit+`cmd/crash/main.go",7,"main.register"],["`+orbit+`cmd/fleet/main.go",12,"main.main"],
		["`+orbit+`cmd/serve/main.go",6,"main.main"],["`+orbit+`cmd/signals/main.go",6,"main.main"],["`+orbit+`internal/store/store_test.go",6,"store.TestPut"],["`+orbit+`tools/version.go",3,"main.version"],["/usr/local/go/src/fmt/print.go",310,"fmt.Println"],["/usr/local/go/src/strings/strings.go",668,"strings.ToUpper"]]}`)
	d.step("the server with the text of libraries", `()=>{
		const old=window.fetch;
		lab.sources=[];lab.refuse=null;
		window.fetch=(url,...more)=>{
			if(!String(url).includes('/debug/source'))return old(url,...more);
			lab.sources.push(String(url));
			const answer=(status,body)=>Promise.resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}));
			if(lab.refuse)return answer(...lab.refuse);
			const path=new URL(String(url),location.href).searchParams.get('path');
			return answer(200,{path,content:Array.from({length:900},(_,i)=>'// '+path.split('/').pop()+' '+(i+1)).join('\n')});
		};
		return {ok:true};
	}`)
	d.step("a file that somebody only looks at", `async()=>{
		await csInner('openFilePreview')('`+orbit+`cmd/echo/main.go');
		await lab.wait('it',()=>lab.tabs().length===2);
		return {ok:lab.tabs()[1]==='>`+orbit+`cmd/echo/main.go~',tabs:lab.tabs()};
	}`)
	d.debugStarts(t)
	d.step("ten files and one more tab, which is never that of somebody else", `async()=>{
		const most=[],wrong=[];
		for(let i=0;i<22;i++){
			const n=lab.program().stops;
			lab.program().step('over');
			await lab.wait('the next stop',()=>lab.program().stops>n&&lab.program().focus.frame);
			const {frame}=lab.program().focus;
			await lab.wait('its line',()=>lab.gold().startsWith(frame.line+' '));
			most.push(lab.tabs().length);
			if(!['`+codeStudioDebugMain+`','`+orbit+`cmd/echo/main.go'].every(own=>lab.tabs().includes(own)))wrong.push(lab.tabs());
		}
		return {ok:Math.max(...most)===3&&!wrong.length,most,wrong,tabs:lab.tabs()};
	}`)
	d.key(input.AltLeft, input.ArrowLeft)
	d.step("Back leads to where somebody was before, not through all of them", `async()=>{await lab.pause(400);return {ok:lab.tabs().includes('>`+codeStudioDebugMain+`')&&lab.tabs().length===3,tabs:lab.tabs()};}`)

	d.step("into a library", `async()=>{
		while(lab.program().focus.frame.path){const n=lab.program().stops;lab.program().step('over');await lab.wait('the next stop',()=>lab.program().stops>n&&lab.program().focus.frame);if(n>38)throw Error('no library');}
		return {ok:true};
	}`)
	d.step("its text can only be read, and says where it is from", `async()=>{
		await lab.wait('it',()=>csInner('activeTab')().kind==='debug-source'&&lab.gold());
		const tab=csInner('activeTab')(),head=document.querySelector('.cs-library-head').innerText;
		return {ok:lab.gold()==='310 // print.go 310'&&tab.view.state.readOnly&&head.includes('/usr/local/go/src/fmt/print.go')&&head.includes(lab.tr('codeStudio.debugLibraryText','Library, read only')),gold:lab.gold(),head};
	}`)
	at := d.page.MustEval(`()=>{const signs=document.querySelector('.cs-gutter-signs').getBoundingClientRect(),[,y]=lab.spot(308,'//');return [signs.left+signs.width/2,y];}`).Arr()
	d.page.Mouse.MustMoveTo(at[0].Num()-1, at[1].Num())
	d.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	d.page.Mouse.MustClick(proto.InputMouseButtonLeft)
	d.step("a breakpoint beside its lines", `async()=>{await lab.wait('it',()=>csInner('debugStore')().files['/usr/local/go/src/fmt/print.go']?.[0]?.line===308);return {ok:true};}`)

	for _, refusal := range []struct{ status, code, again string }{{"413", "file_too_large", "false"}, {"403", "debug_source_secret", "false"}, {"404", "debug_source_unknown", "true"}} {
		d.step("a library whose text the server refuses with "+refusal.code, `async()=>{
			csInner('closeTab')(csState().openTabs.findIndex(tab=>tab.kind==='debug-source'));
			lab.refuse=[`+refusal.status+`,{error:'no',code:'`+refusal.code+`'}];
			await csInner('revealFrame')(lab.program().focus.frame);
			await lab.wait('the page',()=>document.querySelector('.cs-library-page'));
			const page=document.querySelector('.cs-library-page').innerText,again=page.includes(lab.tr('codeStudio.tryAgain','Try again'));
			return {ok:page.includes('fmt.Println')&&page.includes('/usr/local/go/src/fmt/print.go')&&page.includes('310')&&page.includes(lab.tr('codeStudio.debugSourceValues','You can see the values on the left.'))&&again===`+refusal.again+`&&!!lab.words('variables').length,page,values:lab.words('variables')};
		}`)
	}
	d.step("and when it can be read after all", `async()=>{
		lab.refuse=null;
		[...document.querySelectorAll('.cs-library-page button')].at(-1).click();
		await lab.wait('its line',()=>lab.gold()==='310 // print.go 310');
		return {ok:!document.querySelector('.cs-library-page')};
	}`)

	d.key(input.ShiftLeft, input.F5)
	d.step("the text stays when the program has ended", `async()=>{await lab.wait('the end',()=>lab.program().end);await lab.pause(200);const tab=csInner('activeTab')();return {ok:tab.kind==='debug-source'&&tab.view.state.doc.lines===900&&!lab.gold()&&window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.step("after a reload it is gone, and the files are there", `async()=>{
		await csWait(()=>csState()?.booted&&csState().openTabs.length,20000);
		const tabs=csState().openTabs.map(tab=>tab.kind||tab.path);
		return {ok:!tabs.includes('debug-source')&&tabs.includes('`+codeStudioDebugMain+`')&&window.fixtureErrors.length===0,tabs,errors:window.fixtureErrors};
	}`)
}
