package ui

import (
	"fmt"
	"strings"
	"testing"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// Breakpoints in a real browser with the real pointer and the real keys: what is set, how it is changed and brought back,
// how it follows the text, what a running program makes of it, and that no sign stands on another one. How a line is found
// again after any change: breakpoints.test.cjs and breakpoint-model.test.cjs.

const codeStudioBreakpointLab = `()=>{
	const E=CodeStudioApp.editor;
	window.bp={
		tab:()=>csState().openTabs[csState().activeTabIndex],
		view:()=>bp.tab().focusedView||bp.tab().view,
		tr:(...words)=>csInner('tr')(...words),
		line:number=>bp.view().state.doc.line(number),
		go:async number=>{bp.view().dispatch({selection:{anchor:bp.line(number).from},scrollIntoView:true,userEvent:'select'});csInner('focusEditor')();for(let turn=0;turn<4;turn++)await csFrame();},
		edit:(from,to,insert)=>bp.view().dispatch({changes:{from,to,insert},userEvent:'input'}),
		// The cell of a gutter that stands beside a line, read from the screen.
		cell:(line,gutter='.cs-gutter-signs')=>{const view=bp.view(), top=view.documentTop+view.lineBlockAt(bp.line(line).from).top;return [...view.dom.querySelectorAll(gutter+' .cm-gutterElement')].find(cell=>cell.offsetHeight&&Math.abs(cell.getBoundingClientRect().top-top)<2);},
		sign:line=>bp.cell(line)?.querySelector('.cs-gutter-sign[data-sign^="breakpoint"]'),
		signs:()=>E.editorMarks(bp.view().state,'breakpoint').map(({line})=>line+' '+(bp.sign(line)?.dataset.kind||'without a sign')).join(', '),
		stored:()=>csInner('debugStore')().files[bp.tab().path]||[],
		lines:()=>bp.stored().map(({line})=>line).join(),
		row:()=>bp.view().dom.querySelector('.cs-breakpoint-row'),
		field:()=>bp.row()?.querySelector('input'),
		menu:()=>[...document.querySelectorAll('.cs-menu .cs-menu-label')].map(label=>label.textContent),
		pick:label=>[...document.querySelectorAll('.cs-menu .cs-menu-item')].find(item=>item.innerText.includes(label)).click(),
		undo:()=>document.querySelector('.cs-status-undo'),
		left:()=>bp.view().contentDOM.getBoundingClientRect().left,
		until:async(name,fn,want)=>{let got;for(let turn=0;turn<150;turn++){got=fn();if(JSON.stringify(got)===JSON.stringify(want))return {ok:true};await new Promise(resolve=>setTimeout(resolve,40));}return {ok:false,name,got,want};}
	};
	return true;
}`

// breakpointSpot is the middle of the lane for signs beside a line.
func breakpointSpot(page *rod.Page, line int) proto.Point {
	at := page.MustEval(`line=>{const box=bp.cell(line).getBoundingClientRect();return [box.left+box.width/2,box.top+10];}`, line).Arr()
	return proto.Point{X: at[0].Num(), Y: at[1].Num()}
}

func clickBreakpointLane(page *rod.Page, line int, button proto.InputMouseButton) {
	at := breakpointSpot(page, line)
	page.Mouse.MustMoveTo(at.X-1, at.Y)
	page.Mouse.MustMoveTo(at.X, at.Y)
	page.Mouse.MustClick(button)
}

func TestCodeStudioBreakpointsBrowser(t *testing.T) {
	d, fake := newCodeStudioDebug(t, "go-steps")
	d.page.MustEval(codeStudioBreakpointLab)

	d.step("a file", `async()=>{await lab.open('`+codeStudioDebugStore+`');await bp.go(44);window.was=bp.left();return {ok:!!bp.cell(44)};}`)
	at := breakpointSpot(d.page, 44)
	d.page.Mouse.MustMoveTo(at.X, at.Y)
	d.step("a free line offers a pale sign to the pointer", `()=>({ok:bp.cell(44).dataset.offer==='breakpoint'&&bp.cell(44).title===bp.tr('codeStudio.breakpointSet','Set a breakpoint')&&getComputedStyle(bp.cell(44),'::before').opacity==='0.28',cell:bp.cell(44).outerHTML})`)
	clickBreakpointLane(d.page, 44, proto.InputMouseButtonLeft)
	d.step("a click sets it, the text stands where it stood", `()=>bp.until('signs',()=>[bp.signs(),bp.lines(),bp.left()-was],['44 plain','44',0])`)
	d.step("the caret in another line", `async()=>{await bp.go(46);return {ok:true};}`)
	d.key(input.F9)
	d.step("F9 sets one at the caret", `()=>bp.until('signs',()=>bp.signs(),'44 plain, 46 plain')`)
	d.key(input.F9)
	d.step("and takes it away, without a word when nothing is lost", `()=>bp.until('signs',()=>[bp.signs(),!!bp.undo()],['44 plain',false])`)

	number := func(line int) proto.Point {
		at := d.page.MustEval(`line=>{const box=bp.cell(line,'.cm-lineNumbers').getBoundingClientRect();return [box.left+box.width/2,box.top+10];}`, line).Arr()
		return proto.Point{X: at[0].Num(), Y: at[1].Num()}
	}
	taken := func(name string, from, to int, forward bool) {
		t.Helper()
		d.step(name, fmt.Sprintf(`()=>bp.until('the lines',()=>{const {from,to,anchor}=bp.view().state.selection.main;return [from,to,anchor===from,bp.view().hasFocus,bp.signs()];},[bp.line(%d).from,bp.line(%d).to+1,%t,true,'44 plain'])`, from, to, forward))
	}
	d.page.Mouse.MustMoveTo(number(42).X, number(42).Y).MustDown(proto.InputMouseButtonLeft)
	taken("a number takes its line", 42, 42, true)
	d.page.Mouse.MustMoveTo(number(45).X, number(45).Y)
	taken("pulled down, all lines on the way", 42, 45, true)
	d.page.Mouse.MustMoveTo(number(40).X, number(40).Y)
	taken("and pulled up", 40, 42, false)
	d.page.Mouse.MustUp(proto.InputMouseButtonLeft)
	d.page.Mouse.MustMoveTo(number(46).X, number(46).Y).MustClick(proto.InputMouseButtonRight)
	d.step("the right button on a number opens the menu of the signs and leaves the selection", `()=>bp.until('menu',()=>[bp.menu()[0],bp.view().state.selection.main.from===bp.line(40).from],[bp.tr('codeStudio.breakpoint','Breakpoint'),true])`)
	d.key(input.Escape)
	d.step("the menu is gone", `async()=>{const gone=await bp.until('menu',()=>bp.menu(),[]);await bp.go(46);return gone;}`)

	clickBreakpointLane(d.page, 46, proto.InputMouseButtonRight)
	d.step("the right button opens the menu of a free line", `()=>bp.until('menu',()=>bp.menu().slice(0,3),[bp.tr('codeStudio.breakpoint','Breakpoint'),bp.tr('codeStudio.breakpointWith','With a condition…'),bp.tr('codeStudio.logpointNew','Log point…')])`)
	d.step("a condition is written below the line", `()=>{bp.pick(bp.tr('codeStudio.breakpointWith','With a condition…'));return bp.until('the field',()=>[document.activeElement===bp.field(),bp.signs()],[true,'44 plain']);}`)
	d.page.MustInsertText(`sat.ID == "hubble"`)
	d.key(input.Enter)
	d.step("Enter saves it", `()=>bp.until('saved',()=>[!!bp.row(),bp.signs(),bp.stored()[1]?.condition,bp.view().hasFocus],[false,'44 plain, 46 condition','sat.ID == "hubble"',true])`)
	d.key(input.ShiftLeft, input.F9)
	d.step("Shift+F9 opens it with what it has", `()=>bp.until('the field',()=>[document.activeElement===bp.field(),bp.field()?.value],[true,'sat.ID == "hubble"'])`)
	d.step("a count beside it", `()=>{bp.row().querySelector('[data-kind="count"]').click();return bp.until('the field',()=>[document.activeElement===bp.field(),bp.field().value],[true,'']);}`)
	d.page.MustInsertText("three")
	d.key(input.Enter)
	d.step("a wrong one is named at the field, and nothing is saved", `()=>bp.until('the row',()=>[bp.field()?.getAttribute('aria-invalid'),bp.row().querySelector('[data-problem]')?.textContent,bp.stored()[1].hit],['true',bp.tr('codeStudio.breakpointCountForm','That is not a count. Write 5, >8 or %4.'),''])`)
	d.step("what is typed stays while another file is in front", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		const gone=!bp.row();
		await lab.open('`+codeStudioDebugStore+`');
		await lab.wait('the row',()=>bp.row()?.isConnected);
		bp.field().focus();
		return {ok:gone&&bp.field().value==='three',gone,value:bp.field().value};
	}`)
	d.key(input.Escape)
	d.step("Escape gives up", `()=>bp.until('as before',()=>[!!bp.row(),bp.signs(),bp.stored()[1].hit,bp.view().hasFocus],[false,'44 plain, 46 condition','',true])`)

	clickBreakpointLane(d.page, 46, proto.InputMouseButtonLeft)
	d.step("one with a condition goes at once, and the status bar offers it back", `()=>bp.until('offer',()=>[bp.signs(),bp.undo()?.title],['44 plain',bp.tr('codeStudio.breakpointConditionRemoved','Breakpoint with a condition removed')])`)
	d.step("with everything it had", `()=>{bp.undo().click();return bp.until('back',()=>[bp.signs(),bp.stored()[1]?.condition],['44 plain, 46 condition','sat.ID == "hubble"']);}`)

	d.step("two lines above them", `()=>{bp.edit(0,0,'// one\n// two\n');return bp.until('moved',()=>[bp.signs(),bp.lines()],['46 plain, 48 condition','46,48']);}`)
	d.step("the caret in the line", `async()=>{await bp.go(46);return {ok:true};}`)
	d.key(input.AltLeft, input.ArrowUp)
	d.step("a moved line takes it along", `()=>bp.until('moved',()=>[bp.signs(),bp.lines()],['45 plain, 48 condition','45,48'])`)
	d.key(input.ControlLeft, input.KeyZ)
	d.step("undo as well", `()=>bp.until('moved',()=>[bp.signs(),bp.lines()],['46 plain, 48 condition','46,48'])`)
	d.step("the line is cut out", `()=>{const line=bp.line(48);bp.edit(line.from,line.to+1,'');return bp.until('cut',()=>[bp.signs(),bp.lines()],['46 plain','46']);}`)
	d.key(input.ControlLeft, input.KeyZ)
	d.step("undo brings the line back with its condition", `()=>bp.until('back',()=>[bp.signs(),bp.lines(),bp.stored()[1]?.condition],['46 plain, 48 condition','46,48','sat.ID == "hubble"'])`)
	d.step("the text as it was, and saved", `async()=>{bp.edit(0,bp.line(3).from,'');CodeStudioApp.command('save',[]);return bp.until('saved',()=>[bp.signs(),bp.lines(),bp.tab().modified],['44 plain, 46 condition','44,46',false]);}`)

	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.page.MustEval(codeStudioDebugLab)
	d.step("the page starts again", `async()=>{
		await csWait(()=>csState()?.booted&&csState().terminalSessions[0]?.ready&&csInner('projectsAreRead')()&&!csInner('projectBook')().loading,20000);
		return {ok:true};
	}`)
	d.page.MustEval(codeStudioBreakpointLab)
	d.step("a new page has them", `async()=>{
		await lab.open('`+codeStudioDebugStore+`');
		await bp.go(46);
		return bp.until('signs',()=>[bp.signs(),bp.stored()[1]?.condition],['44 plain, 46 condition','sat.ID == "hubble"']);
	}`)

	d.step("a program that stops there", `async()=>{
		csInner('changeBreakpoint')('`+codeStudioDebugStore+`',bp.stored()[1].id,{enabled:false});
		await lab.open('`+codeStudioDebugMain+`');
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.open('`+codeStudioDebugStore+`');
		await bp.go(46);
		return bp.until('signs',()=>bp.signs(),'44 plain, 46 condition off');
	}`)
	d.count(t, "requests before one is changed", len(fake.requests("setBreakpoints")), 1)
	clickBreakpointLane(d.page, 45, proto.InputMouseButtonLeft)
	d.step("one that is set while it stands still counts at once", `()=>bp.until('active',()=>[bp.signs(),lab.program().breakpoint(bp.stored().find(({line})=>line===45)?.id)?.state],['44 plain, 45 plain, 46 condition off','active'])`)
	d.count(t, "requests behind the change", len(fake.requests("setBreakpoints")), 2)
	d.step("a new line above them: they stay at their code, and the lines of the program are found in the new text", `async()=>{
		bp.edit(bp.line(43).from,bp.line(43).from,'\t// one more\n');
		const moved=await bp.until('signs',()=>bp.signs(),'45 plain, 46 plain, 47 condition off');
		if(!moved.ok)return moved;
		const path=bp.tab().path, onScreen=csInner('debugLineOnScreen'), atStart=csInner('debugLineAtStart');
		return bp.until('lines',()=>[onScreen(path,44),atStart(path,46),atStart(path,43),document.querySelector('.cs-debug-strip')?.innerText.includes(bp.tr('codeStudio.debugTextChanged','Changed since the start. The debugger runs with the old version.')),!!document.querySelector('.cs-debug-strip button')],[45,45,0,true,true]);
	}`)
	clickBreakpointLane(d.page, 43, proto.InputMouseButtonLeft)
	d.step("on the new line it is hollow and says why", `()=>bp.until('signs',()=>[bp.signs(),bp.sign(43)?.title.includes(bp.tr('codeStudio.breakpointChanged','Changed since the start. Active after a restart.'))],['43 plain idle, 45 plain, 46 plain, 47 condition off',true])`)
	d.step("the list has the same, for the keyboard", `async()=>{
		const host=Object.assign(document.createElement('div'),{style:'position:fixed;top:80px;left:80px;width:300px;height:400px;z-index:9'});
		document.querySelector('.code-studio').append(host);
		bp.list=csInner('mountBreakpointList')(host);
		bp.rows=()=>[...host.querySelectorAll('.cs-breakpoint')].map(row=>row.querySelector('b').textContent+row.querySelector('b').nextElementSibling.textContent+' '+row.dataset.look);
		await csFrame();
		bp.list.focus();
		return bp.until('rows',bp.rows,['store.go:43 idle','store.go:45 on','store.go:46 on','store.go:47 off']);
	}`)
	d.key(input.Space)
	d.step("Space switches one off", `()=>bp.until('rows',()=>[bp.rows()[0],bp.signs()],['store.go:43 off','43 plain off, 45 plain, 46 plain, 47 condition off'])`)
	d.key(input.Delete)
	d.step("Delete removes it, and the keyboard goes on with the next", `()=>bp.until('rows',()=>[bp.rows().length,bp.signs(),/45/.test(document.activeElement.getAttribute('aria-label'))],[3,'45 plain, 46 plain, 47 condition off',true])`)
	d.step("all of them at once, and back", `async()=>{
		CodeStudioApp.command('debug-clear',[]);
		const gone=await bp.until('gone',()=>[bp.rows().length,bp.signs()],[0,'']);
		if(!gone.ok)return gone;
		const undo=()=>[...document.querySelectorAll('.cs-notice button')].find(button=>button.innerText.includes(bp.tr('codeStudio.undo','Undo')));
		await lab.wait('the way back',undo);
		undo().click();
		const back=await bp.until('back',()=>[bp.rows().length,bp.signs()],[3,'45 plain, 46 plain, 47 condition off']);
		csInner('runWithInstance')(csState(),bp.list.dispose);
		return back;
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioBreakpointRestartBrowser(t *testing.T) {
	d, fake := newCodeStudioDebug(t, "go-restart")
	d.page.MustEval(codeStudioBreakpointLab)
	d.step("a program, and a line more above its breakpoint", `async()=>{
		await lab.open('`+codeStudioDebugStore+`');
		csInner('setBreakpoint')(bp.tab().path,44);
		await lab.open('`+codeStudioDebugMain+`');
		lab.bug().click();
		await lab.wait('a program that runs',()=>['running','paused'].includes(lab.program()?.state));
		await lab.open('`+codeStudioDebugStore+`');
		await bp.go(44);
		bp.edit(bp.line(43).from,bp.line(43).from,'\t// one more\n');
		return bp.until('the strip',()=>[bp.lines(),bp.tab().modified,!!document.querySelector('.cs-debug-strip button:enabled')],['45',true,true]);
	}`)
	d.step("its button", `()=>{document.querySelector('.cs-debug-strip button').click();return {ok:true};}`)
	d.step("saves the text, so that the program has it", `()=>bp.until('the strip',()=>[bp.tab().modified,!!document.querySelector('.cs-debug-strip')],[false,false])`)
	last := func() string {
		if sent := fake.requests("setBreakpoints"); len(sent) > 0 {
			return string(sent[len(sent)-1].Arguments)
		}
		return ""
	}
	d.arrives(t, "the breakpoint at its new line", func() bool { return strings.Contains(last(), `"line":45`) }, last)
	d.step("the desktop is read-only from here on", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		await lab.wait('the policy',()=>!csInner('canWrite')());
		await bp.go(47);
		return {ok:document.activeElement===bp.view().contentDOM};
	}`)
	d.key(input.F9)
	d.step("the text takes no letter, the line takes a breakpoint", `()=>bp.until('signs',()=>[bp.lines(),!!bp.sign(47)],['45,47',true])`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioBreakpointGutterBrowser(t *testing.T) {
	page, _, check := newCodeStudioEditor(t)
	page.MustEval(codeStudioRepositoryKit)
	page.MustEval(codeStudioBreakpointLab)
	check("a file with everything that stands beside the lines", `
		const lines=['package calc','','func One() int {','	return 0','}','','func Two() int {','	return 2','}',...Array.from({length:1200},(_,index)=>'// '+index)], now=[...lines];
		repo.set('calc.go',{head:lines.join('\n'),index:lines.join('\n')});
		now[2]='func One('+Array.from({length:16},(_,index)=>'argument'+index).join(', ')+' int) int {';
		now[7]='	return 3';
		await editorDisk.write('/workspace/calc.go',now.join('\n'));
		await open('calc.go');
		await repo.refresh();
		command('git-toggle-blame');
		const problem=(line,severity)=>({file:'/workspace/calc.go',line,column:1,endLine:line,endColumn:3,severity,message:'about '+line});
		csState().problems=[problem(3,'error'),problem(7,'warning'),problem(9,'warning')];
		csInner('emit')('problems');
		csInner('applyDiagnosticsToOpenTabs')();
		const set=csInner('setBreakpoint'), path='/workspace/calc.go';
		set(path,3,{condition:'n == 3'});set(path,4);set(path,7,{hit:'12'});set(path,8,{log:'n {n}'});set(path,1205,{hit:'%12'});
		return await ch.until('all of it',()=>[bp.signs(),!!el('.cs-blame-gutter')?.innerText.trim(),ch.drawn()>=2,all('.cm-lint-marker').length],['3 condition, 4 plain, 7 count, 8 log, 1205 without a sign',true,true,3]);
	`)
	// Each part from the left to the right, and the room between a sign and the number it belongs to.
	const apart = `
		for(let turn=0;turn<3;turn++)await csFrame();
		const wrong=[];
		for(const line of LINES){
			const inner=gutter=>bp.cell(line,gutter)?.firstElementChild, text=document.createRange(), sign=bp.sign(line);
			text.selectNodeContents(bp.cell(line,'.cm-lineNumbers'));
			const parts=Object.entries({blame:bp.cell(line,'.cs-blame-gutter'),sign:sign||inner('.cm-gutter-lint'),number:text,bar:inner('.cs-gutter-bar'),fold:bp.cell(line,'.cm-foldGutter')?.querySelector('svg > *')}).filter(([,part])=>part).map(([name,part])=>({name,box:part.getBoundingClientRect()})).filter(({box})=>box.width);
			const [own,number]=['sign','number'].map(name=>parts.find(part=>part.name===name)?.box);
			if(!own||!number){wrong.push(line+' has only '+parts.map(({name})=>name).join());continue;}
			parts.slice(1).forEach(({name,box},index)=>{const before=parts[index];if(before.box.right>box.left+0.6)wrong.push(line+': '+before.name+' ends at '+before.box.right.toFixed(1)+', '+name+' begins at '+box.left.toFixed(1));});
			if(number.left-own.right<2.9)wrong.push(line+': '+(number.left-own.right).toFixed(1)+' px between sign and number');
			if(Math.abs((own.top+own.bottom)/2-(number.top+number.bottom)/2)>2.5)wrong.push(line+': the sign is not beside the number');
		}
		return wrong.join('; ');`
	check("none of it stands on another part, and in a wrapped line the sign is beside the number", `const LINES=[3,4,7,8,9];`+apart)
	check("a breakpoint covers the dot of a problem: its number has the colour and its text the wave", `
		const colour=line=>getComputedStyle(bp.cell(line,'.cm-lineNumbers')).color;
		const tone=name=>{const probe=document.createElement('i');probe.style.color='var('+name+')';el('.cs-editor').append(probe);const own=getComputedStyle(probe).color;probe.remove();return own;};
		const seen=async line=>{await bp.go(line);const box=bp.cell(line).firstElementChild?.getBoundingClientRect()||bp.cell(line,'.cm-gutter-lint').firstElementChild.getBoundingClientRect();return document.elementFromPoint(box.left+box.width/2,box.top+box.height/2).className.split(' ')[0];};
		return same('colours',[colour(3),colour(7),colour(9)===colour(6)],[tone('--cs-danger-ink'),tone('--cs-warning-ink'),true])
			||same('waves',all('.cm-lintRange').length>=3,true)
			||same('what is seen',[await seen(3),await seen(9)],['cs-gutter-sign','cm-lint-marker']);
	`)
	check("the same with small rows", `csInner('applyDensity')('compact');const LINES=[3,4,7,8,9];`+apart)
	check("beside a number of four digits", `await bp.go(1205);const LINES=[1205];`+apart)
	check("and of five, where typing moves neither the lane nor the text", `
		bp.edit(bp.view().state.doc.length,bp.view().state.doc.length,'\n// more'.repeat(9200));
		csInner('setBreakpoint')('/workspace/calc.go',10005,{hit:'12'});
		await bp.go(10005);
		const places=()=>[bp.sign(10005)?.getBoundingClientRect().left,bp.left()], before=places();
		for(const letter of 'one'){bp.edit(bp.line(10005).to,bp.line(10005).to,letter);await csFrame();}
		const moved=same('places',places(),before);
		if(moved)return moved;
		const LINES=[10005];`+apart)

	page.MustSetViewport(390, 844, 2, true)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	check("a finger gets a wide lane", `command('git-toggle-blame');await bp.go(6);await new Promise(resolve=>setTimeout(resolve,300));return same('width',[bp.cell(6).getBoundingClientRect().width,!!bp.sign(6)],[32,false]);`)
	at := breakpointSpot(page, 6)
	if err := page.Touch.Tap(at.X, at.Y); err != nil {
		t.Fatal(err)
	}
	check("a tap sets one", `return (await bp.until('sign',()=>!!bp.sign(6),true)).ok?'':'no sign';`)
	touch := func(kind proto.InputDispatchTouchEventType, points []*proto.InputTouchPoint) {
		t.Helper()
		if err := (proto.InputDispatchTouchEvent{Type: kind, TouchPoints: points}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	at = breakpointSpot(page, 6)
	touch(proto.InputDispatchTouchEventTypeTouchStart, []*proto.InputTouchPoint{{X: at.X, Y: at.Y}})
	check("a long press opens its menu as a sheet", `
		const shown=await bp.until('menu',()=>bp.menu().slice(0,3),[bp.tr('codeStudio.breakpointChange','Edit…'),bp.tr('codeStudio.breakpointOff','Switch off'),bp.tr('codeStudio.breakpointRemove','Remove')]);
		return shown.ok?same('sheet',!!document.querySelector('.cs-menu[data-sheet-open]'),true):JSON.stringify(shown);
	`)
	touch(proto.InputDispatchTouchEventTypeTouchEnd, []*proto.InputTouchPoint{})
	check("letting go does nothing more, and the row is seen as a whole", `
		await new Promise(resolve=>setTimeout(resolve,200));
		if(!bp.sign(6)||!bp.menu().length)return 'the finger has pressed something';
		bp.pick(bp.tr('codeStudio.breakpointChange','Edit…'));
		const row=await bp.until('row',()=>!!bp.row(),true);
		if(!row.ok)return 'no row';
		await new Promise(resolve=>setTimeout(resolve,300));
		const own=bp.row().getBoundingClientRect(), pane=bp.view().scrollDOM.getBoundingClientRect();
		return same('the row',[own.left>=pane.left,own.right<=pane.right+1,own.bottom<=pane.bottom+1],[true,true,true])||same('errors',fixtureErrors,[]);
	`)
}
