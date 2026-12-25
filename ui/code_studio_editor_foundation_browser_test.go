package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the features of the editor build on: marks and rows that stay at their lines, signs beside the numbers, texts of tabs
// in the background, sources to compare, and what a key costs in a long file.

const codeStudioFoundationKit = `
	const E=window.E=CodeStudioApp.editor, view=()=>ed.current().view;
	window.fd={
		pressed:[], heard:[],
		lines:(source,editor)=>E.editorMarks((editor||view()).state,source).map(mark=>mark.line+(mark.toLine>mark.line?'-'+mark.toLine:'')+(mark.edited?'e':'')).join(),
		// The number of the line beside which each sign stands, read from the screen.
		signs:(lane,scope)=>{
			const dom=(scope||view()).dom, number=y=>[...dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find(e=>{const r=e.getBoundingClientRect();return r.height&&y>=r.top&&y<r.bottom;})?.textContent;
			return [...dom.querySelectorAll('.cs-gutter-'+lane+' .cs-gutter-sign')].map(sign=>{const r=sign.getBoundingClientRect();return number(r.top+r.height/2);}).join();
		},
		// Each row with the line of code below it.
		rows:scope=>[...(scope||view()).dom.querySelectorAll('.cs-lens')].map(row=>row.innerText.replace(/\s+/g,' ')+' > '+row.nextElementSibling.textContent).join(' | '),
		left:()=>Math.round(view().contentDOM.getBoundingClientRect().left),
		edit:(from,to,insert,editor)=>(editor||view()).dispatch({changes:{from,to,insert},userEvent:'input'}),
		cut:(line,editor)=>{const l=view().state.doc.line(line);fd.edit(l.from,l.to+1,'',editor);}
	};
	const provide=(text,more)=>(tab,symbols)=>symbols.filter(symbol=>symbol.kind==='function').map(({line,name})=>({line,items:[{text:text+' '+name,...more}]}));
	E.registerGutterSign('breakpoint',{order:10,press:({line,mark})=>fd.pressed.push(line+(mark?' '+mark.id:' empty')),offer:()=>'Set a breakpoint'});
	E.registerGutterSign('probe',{order:20});
	E.registerGutterSign('span',{lane:'bar'});
	E.registerLensProvider('probe',{order:20,provide:provide('Run',{icon:'play',run:({line})=>fd.pressed.push('lens '+line)})});
	E.registerLensProvider('refs',{order:10,provide:provide('Uses of')});
	E.on('editor-marks',({source,lost})=>fd.heard.push(source+(lost.length?' lost '+lost.map(mark=>mark.id||mark.line).join():'')));
`

func TestCodeStudioEditorFoundationBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, `const view=()=>current().view;`+js)
	}
	click := func(js string) {
		t.Helper()
		at := page.MustEval(`()=>{const r=(` + js + `).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}`).Arr()
		page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
	}
	kitCheck("the parts register and the editor opens", codeStudioFoundationKit+`
		await open('main.go');
		await csFrame();
		fd.before=fd.left(); // Before anything has a sign.
		return same('rows above functions',fd.rows(),'Uses of main Run main > func main() {');
	`)
	check("signs appear beside their lines and the text does not move", `
		const file=current();
		E.setEditorMarks(file,'breakpoint',[{line:6,id:'b6',tone:'danger'},{line:3,id:'b3',tone:'danger'}]);
		E.setEditorMarks(file,'probe',[{line:6,tone:'warning'},{line:7,tone:'warning'}]);
		E.setEditorMarks(file,'span',[{line:5,toLine:7,tone:'add'}]);
		await csFrame();
		return same('signs',[fd.signs('signs'),fd.signs('bar')],['3,6,7','5,6,7'])||same('one sign in a line',view().dom.querySelectorAll('.cs-gutter-signs [data-sign="probe"]').length,1)
			||same('left edge of the text',fd.left(),fd.before);
	`)
	check("typing above moves marks and rows, typing in a line says so", `
		fd.edit(0,0,'// one\n// two\n');
		await csFrame();
		const moved=same('marks',[fd.lines('breakpoint'),fd.lines('span'),fd.signs('signs')],['5,8','7-9','5,8,9'])||same('rows',fd.rows(),'Uses of main Run main > func main() {');
		fd.edit(view().state.doc.line(5).to,undefined,' // x');
		return moved||same('edited',fd.lines('breakpoint'),'5e,8');
	`)
	check("a deleted line takes its mark and undo brings it back", `
		fd.heard.length=0;
		fd.cut(5);
		await csFrame();
		view().focus();
		return same('marks',fd.lines('breakpoint'),'7')||same('told',fd.heard,['breakpoint lost b3','probe','span']);
	`)
	page.KeyActions().Press(input.ControlLeft).Type(input.KeyZ).MustDo()
	check("after Ctrl+Z", `
		await csFrame();
		return same('marks',[fd.lines('breakpoint'),fd.signs('signs')],['5e,8','5,8,9']);
	`)

	click(`ed.el('.cs-gutter-signs .has-sign')`)
	click(`ed.all('.cm-lineNumbers .cm-gutterElement').find(e=>e.textContent==='2')`)
	check("the number itself is no place for signs", `view().focus();return same('pressed',fd.pressed.splice(0),['5 b3']);`)
	page.MustEval(`()=>{const number=ed.all('.cm-lineNumbers .cm-gutterElement').find(e=>e.textContent==='2').getBoundingClientRect(),lane=ed.el('.cs-gutter-signs').getBoundingClientRect();
		window.emptyPlace=[lane.left+lane.width/2+3,number.top+number.height/2];return true;}`)
	at := page.MustEval(`()=>emptyPlace`).Arr()
	page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	check("an empty line offers a sign at the pointer", `return same('offer',all('.cs-gutter-signs [data-offer]').map(e=>e.dataset.offer+': '+e.title),['breakpoint: Set a breakpoint']);`)
	page.Mouse.MustClick(proto.InputMouseButtonLeft)
	click(`ed.el('.cs-lens button')`)
	check("a click names its line", `
		return same('pressed',fd.pressed.splice(0),['2 empty','lens 7'])||same('the editor kept the focus',view().hasFocus,true);
	`)

	check("both editors of a split file show and change the same marks", `
		command('splitEditor','right');
		await csFrame();
		const second=()=>current().secondaryView, both=()=>[fd.lines('breakpoint'),fd.lines('breakpoint',second())];
		const shown=same('marks',both(),['5e,8','5e,8'])||same('signs',fd.signs('signs',second()),fd.signs('signs'))||same('rows',fd.rows(second()),fd.rows());
		fd.cut(8,second());
		const cut=same('after a cut in the second',both(),['5e','5e']);
		E.undoTab(current());
		const undone=same('after undo',both(),['5e,8','5e,8']);
		command('splitEditor','right');
		await csFrame();
		return shown||cut||undone||same('one editor again',[!!second(),fd.lines('breakpoint'),fd.rows()],[false,'5e,8','Uses of main Run main > func main() {']);
	`)
	check("another theme keeps everything", `
		const settings=codeStudioTest.state.bootstrap.settings, color=()=>getComputedStyle(el('.cs-gutter-sign')).color, before=color();
		const had=[fd.lines('breakpoint'),fd.signs('signs'),fd.signs('bar'),fd.rows()], left=fd.left();
		Object.assign(settings,{'appearance.theme':'fruity','appearance.fruity_mode':'light'});codeStudioTest.applyDesktopSettings();
		await csFrame();await csFrame();
		const light=same('light theme',[fd.lines('breakpoint'),fd.signs('signs'),fd.signs('bar'),fd.rows()],had)||(color()===before?'the sign kept the colour of the dark theme':'');
		settings['appearance.theme']='standard';codeStudioTest.applyDesktopSettings();
		await csFrame();
		return light||same('and back',color(),before);
	`)
	check("a tab in the background changes, undoes and comes back with its marks", `
		const file=current(), text=E.tabDoc(file).toString();
		await open('README.md');
		const hidden=same('no editor',file.view,null);
		fd.heard.length=0;
		const did=[E.applyTabChanges(file,{from:0,insert:'// three\n'},'input.ai'),E.applyTabChanges(file,E.textChanges(file,E.tabDoc(file).toString()),'input.sync')];
		const changed=same('changed',[did,file.modified,E.tabDoc(file).line(1).text],[[true,false],true,'// three'])||same('told',fd.heard,['breakpoint','probe','span']);
		await open('main.go');
		await csFrame();
		const back=same('marks',[fd.lines('breakpoint'),fd.signs('signs'),fd.rows()],['6e,9','6,9,10','Uses of main Run main > func main() {']);
		await open('README.md');
		E.undoTab(file);
		const undone=same('undone',[E.tabDoc(file).toString()===text,file.content===text],[true,true]);
		E.redoTab(file);E.undoTab(file);
		await open('main.go');
		await csFrame();
		return hidden||changed||back||undone||same('at the end',[fd.lines('breakpoint'),fd.rows()],['5e,8','Uses of main Run main > func main() {']);
	`)
	check("sources to compare and code without an editor", `
		await editorDisk.write('/workspace/crlf.txt','a\r\nb\r\n');
		E.registerDocSource('version',async({id},{signal})=>{await csFrame();return id?{text:'old '+id,label:'Version '+id}:{missing:true};});
		const load=(source,options)=>E.loadDocSource(source,options).then(({tab,...rest})=>({...rest,live:!!tab}),err=>String(err&&err.name)), stop=new AbortController();
		stop.abort();
		const got=[await load({type:'file',path:'/workspace/main.go'}),await load({type:'file',path:'/workspace/crlf.txt'}),await load({type:'file',path:'/workspace/none.txt'}),await load({type:'version',id:3}),await load({type:'version'}),await load({type:'version',id:1},{signal:stop.signal}),await load({type:'nothing'})];
		const brief=got.map(answer=>typeof answer==='string'?answer:[answer.text===current().content?'as in the editor':answer.text,answer.missing,answer.readOnly,answer.live].join());
		const sources=same('sources',brief,['as in the editor,false,false,true','a\nb\n,false,false,false',',true,true,false','old 3,false,true,false',',true,true,false','AbortError','Error']);
		const text='func main() { // go', line=E.renderStaticLine(text,E.highlightText(target.cmModule,text,'go'));
		return sources||same('static code',[line.textContent,[...line.children].map(part=>part.className.slice(7)+' '+part.textContent)[0],[...line.children].at(-1).className],[text,'keyword func','cs-syn-comment']);
	`)
	check("a file with CRLF keeps its line ends, with and without an editor", `
		const read=()=>editorDisk.read('/workspace/crlf.txt');
		await open('crlf.txt');
		const file=current();
		E.setEditorMarks(file,'breakpoint',[{line:2,id:'c'}]);
		fd.edit(0,0,'x\ny');
		const typed=[await save(),await read(),fd.lines('breakpoint')];
		await open('README.md');
		E.applyTabChanges(file,E.textChanges(file,'one\ntwo\n'));
		await open('crlf.txt');
		return same('files',[...typed,await save(),await read()],[true,'x\r\nya\r\nb\r\n','3',true,'one\r\ntwo\r\n']);
	`)
	check("a key in 20,000 lines", `
		const block=['// step does one thing.','func stepN(value int) int {','\tif value > 10 {','\t\treturn value - 1','\t}','\treturn value + 1','}',''];
		await editorDisk.write('/workspace/long.go','package main\n\n'+Array.from({length:2500},(_,i)=>block.join('\n').replace('stepN','step'+i)).join('\n'));
		await open('long.go');
		const file=current(), editor=view(), some=(count,make)=>Array.from({length:count},(_,i)=>make(i));
		editor.dispatch({selection:{anchor:editor.state.doc.line(10006).to},scrollIntoView:true});editor.focus();
		await csFrame();
		const sources={change:some(2000,i=>({line:i*10+1,toLine:i*10+3,tone:'mod'})),search:some(5000,i=>({line:i*4+1})),breakpoint:some(50,i=>({line:i*300+7,id:i,tone:'danger'}))};
		const paint=()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done)));
		// The faster ones of many: whatever else the computer does only makes a key slower.
		const usual=list=>list.sort((a,b)=>a-b)[list.length>>2];
		// Every reading of the whole text by a key or in the frame after it, and every change of the tabs and the status bar.
		// What waits for a pause may read the text.
		let drawn=0, watching=false, busy=false;const reads=new Map(), later=new Map(), frame=window.requestAnimationFrame;
		window.requestAnimationFrame=draw=>frame.call(window,time=>{busy=true;try{draw(time);}finally{busy=false;}});
		for(let type=Object.getPrototypeOf(editor.state.doc);type&&type!==Object.prototype;type=Object.getPrototypeOf(type))for(const name of ['toString','sliceString'])if(Object.hasOwn(type,name)){
			const own=type[name];type[name]=function(from=0,to=this.length){if(watching&&this.lines>15000&&to-from>this.length/2){const by=new Error().stack.split('\n').slice(2,6).map(line=>line.trim().split(' ')[1]).join(' < ');const list=busy?reads:later;list.set(by,(list.get(by)||0)+1);}return own.apply(this,arguments);};
		}
		const observer=new MutationObserver(list=>{if(watching)drawn+=list.length;});
		for(const part of ['.cs-tabs','.cs-status'])observer.observe(el(part),{childList:true,subtree:true,characterData:true,attributes:true});
		const key=(insert='x')=>{const at=editor.state.selection.main.head, begin=performance.now();busy=true;editor.dispatch({changes:{from:at,insert},selection:{anchor:at+insert.length},userEvent:'input.type'});busy=false;return performance.now()-begin;};
		key();await paint();
		const cost={off:[],on:[],enterOff:[],enterOn:[]};
		for(let round=0;round<5;round++)for(const on of [false,true]){
			for(const [source,marks] of Object.entries(sources))E.setEditorMarks(file,source,on?marks:[]);
			await paint();key();await paint();
			watching=true;
			for(let i=0;i<10;i++){cost[on?'on':'off'].push(key());await paint();}
			watching=false;
			for(let i=0;i<4;i++){cost[on?'enterOn':'enterOff'].push(key('\n'));await paint();}
		}
		const extra=usual(cost.on)-usual(cost.off), extraLine=usual(cost.enterOn)-usual(cost.enterOff);
		drawn=0;watching=true;key();await paint();await paint();
		const once=drawn;drawn=0;for(let i=0;i<5;i++)key();await paint();await paint();
		const five=drawn;watching=false;observer.disconnect();window.requestAnimationFrame=frame;
		window.typingCost={key:usual(cost.off),extra,extraLine,once,five,later:[...later]};
		if(editor.dom.querySelectorAll('.cs-lens').length<3)return 'no rows in the long file';
		if(getComputedStyle(editor.dom).contain!=='size layout')return 'the editor is laid out with the page: '+getComputedStyle(editor.dom).contain;
		if(reads.size)return 'the whole text was read while typing: '+JSON.stringify([...reads]);
		if(once<1||five>once*1.5)return 'five keys in one frame drew tabs and status bar more often than one: '+five+' and '+once;
		return extra<4&&extraLine<4?'':'7,050 marks cost '+extra.toFixed(1)+' ms per key and '+extraLine.toFixed(1)+' ms per new line';
	`)
	t.Logf("typing in 20,000 lines, milliseconds and drawings: %s", page.MustEval(`()=>JSON.stringify(typingCost)`).Str())
	if errors := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errors != "[]" {
		t.Errorf("browser errors: %s", errors)
	}
}
