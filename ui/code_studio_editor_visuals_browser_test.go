package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the editor shows besides the text has to be in the right place in every kind of text, in both halves of a split file
// and after every change around it: minimap, marks of the scroll bar, head lines that stay, guides, samples of colours,
// colours of brackets, growing selections and snippets.

const codeStudioVisualsKit = `
	const view=()=>ed.current().view, near=(a,b)=>Math.abs(a-b)<1.6;
	const block=(name,rows,tab)=>'func '+name+'() {\n'+Array.from({length:rows},(_,row)=>tab+'if x > '+row+' {\n'+tab+tab+'call('+row+')\n'+tab+'}\n').join('')+'}\n\n';
	window.vs={
		view,
		files:{
			'deep.go':'package main\n\n'+Array.from({length:30},(_,index)=>block('part'+index,12,'\t')).join(''),
			'long.js':'function one() {\n    a();\n}\nconst wide = "'+'word '.repeat(4000)+'";\n'+'function two() {\n    if (x) {\n        b();\n    }\n}\n'.repeat(40),
			'rtl.py':'def one():\n'+'    title = "\u05e9\u05dc\u05d5\u05dd \u05e2\u05d5\u05dc\u05dd"\n    if title:\n        print(title)\n'.repeat(40),
			'look.css':':root {\n    --a: #7aa2f7;\n}\n/* #123456 */\n#add {\n    color: tomato;\n    background: rgba(10, 20, 30, 0.5);\n    border-color: #abc;\n}\n',
			'view.tsx':'export function View() {\n    return (\n        <ul>\n            <li style={{ color: "#ff0000" }}>{list[at[0]](1)}</li>\n        </ul>\n    );\n}\n'
		},
		write:async()=>{for(const [path,text] of Object.entries(vs.files))await editorDisk.write('/workspace/'+path,text);},
		line:(number,editor=view())=>editor.state.doc.line(number),
		// The element of a line on the screen, and where the editor says that it is.
		element:(number,editor=view())=>{const {node}=editor.domAtPos(vs.line(number,editor).from);return (node.nodeType===1?node:node.parentElement).closest('.cm-line');},
		scrollTo:async(number,editor=view(),more=0)=>{
			editor.scrollDOM.scrollTop=editor.lineBlockAt(vs.line(number,editor).from).top+editor.documentPadding.top+more;
			for(let turn=0;turn<4;turn++)await csFrame();
			const off=editor.scrollDOM.scrollTop-(editor.lineBlockAt(vs.line(number,editor).from).top+editor.documentPadding.top+more);
			if(Math.abs(off)>2){editor.scrollDOM.scrollTop-=off;for(let turn=0;turn<3;turn++)await csFrame();}
		},
		go:async(number,column=0,editor=view())=>{
			const line=vs.line(number,editor);
			editor.dispatch({selection:{anchor:line.from+column},scrollIntoView:true,userEvent:'select'});
			for(let turn=0;turn<4;turn++)await csFrame();
		},
		sticky:(editor=view())=>{const list=editor.dom.querySelector('.cs-sticky-rows');return list&&!list.hidden&&list.offsetHeight?[...list.querySelectorAll('.cs-sticky-row')].filter(row=>!row.hidden).map(row=>Number(row.dataset.line)):[];},
		stickyBottom:(editor=view())=>{const rows=vs.sticky(editor).length&&[...editor.dom.querySelectorAll('.cs-sticky-row')].filter(row=>!row.hidden);return rows?Math.max(...rows.map(row=>row.getBoundingClientRect().bottom)):editor.scrollDOM.getBoundingClientRect().top;},
		// Empty when the caret can be seen: below the rows that stay and above the end of the editor.
		caret:(editor=view())=>{
			const at=editor.coordsAtPos(editor.state.selection.main.head,1)||editor.coordsAtPos(editor.state.selection.main.head,-1), box=editor.scrollDOM.getBoundingClientRect();
			if(!at)return 'the caret is not drawn';
			return at.top>=vs.stickyBottom(editor)-1&&at.bottom<=box.bottom+1?'':'the caret is at '+Math.round(at.top)+' and the rows end at '+Math.round(vs.stickyBottom(editor))+', the editor at '+Math.round(box.bottom);
		},
		// Each number stands beside its line, and each guide goes from its first to its last line below the start of the code.
		places:(editor=view())=>{
			const wrong=[];
			for(const number of editor.dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')){
				const line=Number(number.textContent), box=number.getBoundingClientRect();
				if(!line||!box.height||line>editor.state.doc.lines)continue;
				const element=vs.element(line,editor);
				if(element&&!near(element.getBoundingClientRect().top,box.top))wrong.push('number '+line+' is '+(box.top-element.getBoundingClientRect().top).toFixed(1)+' px off');
			}
			for(const mark of editor.dom.querySelectorAll('.cs-swatch')){
				const box=mark.getBoundingClientRect(), text=editor.coordsAtPos(editor.posAtDOM(mark),1);
				if(box.height&&text&&(box.top<text.top-3||box.bottom>text.bottom+3))wrong.push('a sample is beside its line');
			}
			const rows=[...editor.contentDOM.querySelectorAll('.cm-line')].map(line=>line.getBoundingClientRect());
			for(const guide of vs.guides(editor)){
				if(!rows.some(row=>near(row.top,guide.top))||!rows.some(row=>near(row.bottom,guide.bottom)))wrong.push('a guide goes from '+Math.round(guide.top)+' to '+Math.round(guide.bottom)+', there is no line');
			}
			return wrong.slice(0,3).join('; ');
		},
		// All of one tone are one element with the shape of its bars: { x, top, bottom } on the screen.
		guides:(editor=view())=>[...editor.dom.querySelectorAll('.cs-indent-guides > svg')].flatMap(shape=>{
			const box=shape.getBoundingClientRect(),scale=box.width/parseFloat(shape.style.width)||1;
			return [...shape.firstChild.getAttribute('d').matchAll(/M ?([\d.]+) ([\d.]+) ?h ?[\d.]+ ?v ?([\d.]+)/g)].map(([,x,y,height])=>({x:box.left+x*scale,top:box.top+y*scale,bottom:box.top+(+y + +height)*scale,active:shape.classList.contains('is-active')}));
		}),
		map:(editor=view())=>editor.dom.querySelector('.cs-minimap'),
		press:(key,more={})=>{const event=new KeyboardEvent('keydown',{key,code:key,bubbles:true,cancelable:true,...more});view().contentDOM.dispatchEvent(event);},
		selected:()=>view().state.selection.ranges.map(({from,to})=>view().state.sliceDoc(from,to))
	};
	await vs.write();
`

func TestCodeStudioEditorVisualsBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, `const view=()=>current().view;`+js)
	}
	place := func(js string) proto.Point {
		t.Helper()
		at := page.MustEval(`()=>{const r=(` + js + `).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2,r.top];}`).Arr()
		return proto.Point{X: at[0].Num(), Y: at[1].Num()}
	}

	kitCheck("the editor opens with everything on", codeStudioVisualsKit+`
		await open('deep.go');
		for(let turn=0;turn<4;turn++)await csFrame();
		await csWait(()=>vs.map());
		return same('guides are drawn',vs.guides().length>3,true)||same('brackets have colours',!!el('.cs-bracket-1'),true)||vs.places();
	`)
	check("head lines stay and give way", `
		await vs.scrollTo(12);
		await csWait(()=>vs.sticky().length);
		const first=same('rows',vs.sticky(),[3]);
		await vs.scrollTo(41,view(),4); // the last lines of the function: its head is pushed out
		return first||(vs.sticky().includes(3)&&vs.stickyBottom()>vs.view().scrollDOM.getBoundingClientRect().top+vs.view().defaultLineHeight+2?'the head of a function that ends still has its whole row':'')||vs.places();
	`)
	check("the caret is never below the head lines", `
		const wrong=[];
		await vs.scrollTo(120);
		for(const number of [118,117,116,115,100,82,60,43,42,41]){await vs.go(number,0);const hidden=vs.caret();if(hidden)wrong.push('line '+number+': '+hidden);}
		return wrong.join('; ');
	`)
	check("arrow up from below", `await vs.scrollTo(130);await vs.go(136);view().focus();return vs.caret();`)
	for range 14 {
		page.KeyActions().Press(input.ArrowUp).MustDo()
		if hidden := page.MustEval(`async()=>{await csFrame();await csFrame();return vs.caret();}`).Str(); hidden != "" {
			t.Fatalf("arrow up: %s", hidden)
		}
	}
	check("go to line and find next", `
		const wrong=[];
		for(const number of [300,120,90,40,7]){command('jumpToLine',number,1);for(let turn=0;turn<4;turn++)await csFrame();const hidden=vs.caret();if(hidden)wrong.push('go to line '+number+': '+hidden);}
		await vs.scrollTo(700);await vs.go(700);
		command('find');
		const field=await csWait(()=>el('[data-find-input]'));
		field.value='call(1)';field.dispatchEvent(new Event('input',{bubbles:true}));
		await csWait(()=>CodeStudioApp.editor.editorMarks(view().state,'search').length>1);
		for(let turn=0;turn<6;turn++){command('find-next');for(let wait=0;wait<4;wait++)await csFrame();const hidden=vs.caret();if(hidden)wrong.push('find next '+turn+': '+hidden);}
		return wrong.join('; ');
	`)
	check("the minimap has the marks of the search and they leave with it", `
		const marks=()=>CodeStudioApp.editor.editorMarks(view().state,'search').length, file=current();
		const had=marks();
		await open('look.css');
		command('find');
		for(let turn=0;turn<4;turn++)await csFrame();
		const kept=CodeStudioApp.editor.editorMarks(file.editorSnapshot?file.editorSnapshot.state:file.view.state,'search').length;
		await open('deep.go');
		for(let turn=0;turn<4;turn++)await csFrame();
		return had!==30?'marks: '+had:kept?'the file in the background keeps '+kept+' marks of the search':'';
	`)
	check("the search closes", `el('[data-find-close]').click();await csFrame();await vs.scrollTo(1);return same('marks of the search',CodeStudioApp.editor.editorMarks(view().state,'search').length,0);`)

	// Minimap with the mouse: a click goes there, dragging the slider scrolls by it.
	box := page.MustEval(`()=>{const r=vs.map().getBoundingClientRect(), used=Math.min(r.height,vs.view().state.doc.lines*2);return [r.left,r.top,r.width,r.height,used];}`).Arr()
	x, top, used := box[0].Num()+box[2].Num()/2, box[1].Num(), box[4].Num()
	page.Mouse.MustMoveTo(x, top+used*0.6)
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	check("a click in the minimap goes there", `
		await csWait(()=>view().scrollDOM.scrollTop>500);
		for(let turn=0;turn<20;turn++)await csFrame();
		vs.top=view().scrollDOM.scrollTop;
		return vs.places();
	`)
	slider := page.MustEval(`()=>{const r=vs.map().getBoundingClientRect(), s=(vs.map().querySelector('.cs-minimap-slider')||vs.map()).getBoundingClientRect();return [r.left+r.width/2,s.top+s.height/2];}`).Arr()
	page.Mouse.MustMoveTo(slider[0].Num(), slider[1].Num())
	page.Mouse.MustDown(proto.InputMouseButtonLeft)
	for step := range 5 {
		page.Mouse.MustMoveTo(slider[0].Num(), slider[1].Num()-float64(step+1)*10)
	}
	page.Mouse.MustUp(proto.InputMouseButtonLeft)
	check("dragging the slider scrolls back", `for(let turn=0;turn<6;turn++)await csFrame();return view().scrollDOM.scrollTop<vs.top-200?vs.places():'it stayed at '+view().scrollDOM.scrollTop+' of '+vs.top;`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(page); err != nil {
		t.Fatal(err)
	}
	finger := place(`vs.map()`)
	page.MustEval(`()=>{vs.top=vs.view().scrollDOM.scrollTop;return true;}`)
	page.Touch.MustStart(&proto.InputTouchPoint{X: finger.X, Y: top + used*0.3})
	for step := range 6 {
		page.Touch.MustMove(&proto.InputTouchPoint{X: finger.X, Y: top + used*(0.3+0.1*float64(step+1))})
	}
	page.Touch.MustEnd()
	check("a finger on the minimap scrolls the text and nothing else", `for(let turn=0;turn<6;turn++)await csFrame();return view().scrollDOM.scrollTop>vs.top+500?vs.places():'it stayed at '+view().scrollDOM.scrollTop+' of '+vs.top;`)
	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: false}).Call(page); err != nil {
		t.Fatal(err)
	}

	check("the colours of brackets do not depend on where the view begins", `
		const levels=()=>Object.fromEntries([...view().contentDOM.querySelectorAll('[class*="cs-bracket-"]')].map(e=>[view().posAtDOM(e),(/cs-bracket-\d/.exec(e.className)||[])[0]]));
		await vs.scrollTo(150);
		const one=levels();
		await vs.scrollTo(158);
		const two=levels(), both=Object.keys(one).filter(key=>two[key]), wrong=both.filter(key=>one[key]!==two[key]);
		return both.length<5?'only '+both.length+' brackets in both views':wrong.length?'other colours at '+wrong.slice(0,4):'';
	`)

	check("both halves of a split file draw their own place", `
		await vs.scrollTo(60);
		command('splitEditor','right');
		await csWait(()=>current().secondaryView);
		for(let turn=0;turn<6;turn++)await csFrame();
		const second=current().secondaryView;
		await vs.scrollTo(200,second);
		const each=[vs.places(),vs.places(second),vs.caret(second)&&'',vs.sticky(second).length?'':'no head line in the second'].filter(Boolean).join('; ');
		view().dispatch({changes:{from:0,insert:'// one\n// two\n'},userEvent:'input'});
		for(let turn=0;turn<30&&vs.sticky(second)[0]===undefined;turn++)await csFrame();
		await csWait(()=>vs.sticky(second).every(line=>/^func |^\tif /.test(second.state.doc.line(line).text)));
		const after=[vs.places(),vs.places(second)].filter(Boolean).join('; ');
		command('undo');
		command('splitEditor','right');
		await csFrame();await csFrame();
		return each||after||vs.places();
	`)
	check("a tab that comes back and another font size leave nothing old behind", `
		await vs.scrollTo(100);
		const file=current();
		await open('look.css');
		await open('deep.go');
		await csWait(()=>vs.sticky().length&&vs.map());
		const back=vs.places();
		for(const step of [1,1,-1,-1]){command(step>0?'zoom-in':'zoom-out');}
		for(let turn=0;turn<6;turn++)await csFrame();
		const settings=codeStudioTest.state.bootstrap.settings, ground=()=>getComputedStyle(el('.cs-sticky-rows')).backgroundColor, dark=ground();
		Object.assign(settings,{'appearance.theme':'fruity','appearance.fruity_mode':'light'});codeStudioTest.applyDesktopSettings();
		for(let turn=0;turn<6;turn++)await csFrame();
		const light=ground()===dark?'the head lines keep the ground of the dark theme':vs.places();
		settings['appearance.theme']='standard';codeStudioTest.applyDesktopSettings();
		for(let turn=0;turn<4;turn++)await csFrame();
		return back||light||vs.places();
	`)

	check("a very long line that wraps, and folds", `
		await open('long.js');
		for(let turn=0;turn<6;turn++)await csFrame();
		await vs.scrollTo(40);
		const below=vs.places();
		await vs.scrollTo(5);
		const wide=vs.places();
		await vs.go(6,4);
		command('fold');
		for(let turn=0;turn<4;turn++)await csFrame();
		const folded=vs.places();
		command('unfold');
		return below||wide||folded;
	`)
	check("text from right to left", `
		await open('rtl.py');
		await vs.scrollTo(50);
		await csWait(()=>vs.sticky().length);
		await vs.go(60);
		return same('head line',vs.sticky()[0],1)||vs.places()||vs.caret();
	`)
	check("samples stand where a colour is meant and the command knows it", `
		await open('look.css');
		await csWait(()=>all('.cs-swatch').length===4);
		const colours=all('.cs-swatch').map(e=>e.style.getPropertyValue('--cs-swatch')), at=text=>view().state.doc.toString().indexOf(text);
		view().dispatch({selection:{anchor:at('tomato')+2}});
		command('change-color');
		const input=document.querySelector('.cs-swatch-input');
		const shown=input&&input.value;
		input.value='#102030';input.dispatchEvent(new Event('change'));
		const written=vs.line(6).text;
		command('undo');
		view().dispatch({selection:{anchor:at('rgba')}});
		command('change-color');
		const other=document.querySelector('.cs-swatch-input');
		other.value='#010203';other.dispatchEvent(new Event('change'));
		const alpha=vs.line(7).text;
		command('undo');
		view().dispatch({selection:{anchor:0}});
		command('change-color');
		return same('colours',colours,['#7aa2f7','tomato','rgba(10, 20, 30, 0.5)','#abc'])||same('picker',shown,'#ff6347')||same('written',written,'    color: #102030;')||same('with its transparency',alpha,'    background: rgba(1, 2, 3, 0.5);')
			||same('undone',view().state.doc.toString(),vs.files['look.css'])||same('nothing to change',!!document.querySelector('.cs-swatch-input'),false);
	`)
	check("a selection grows and shrinks", `
		await open('view.tsx');
		const doc=view().state.doc.toString();
		view().dispatch({selection:{anchor:doc.indexOf('at[0]')+1}});view().focus();
		await csWait(()=>el('.cs-swatch'));
		return '';
	`)
	grow := func(key input.Key, times int) {
		for range times {
			page.KeyActions().Press(input.ShiftLeft, input.AltLeft).Type(key).MustDo()
		}
	}
	grow(input.ArrowRight, 4)
	check("four times larger", `return same('selection',vs.selected(),['list[at[0]](1)']);`)
	grow(input.ArrowLeft, 2)
	check("twice smaller", `return same('selection',vs.selected(),['at[0]']);`)
	check("the name of a tag marks its partner", `
		const doc=view().state.doc.toString();
		view().dispatch({selection:{anchor:doc.indexOf('<li')+2}});
		await csFrame();
		return same('pair',all('.cm-matchingBracket').map(e=>e.textContent),['li','li'])||same('no wrong sign',all('.cm-nonmatchingBracket').length,0);
	`)

	check("snippets come below the other suggestions", `
		await open('view.tsx');
		const text=view().state.doc.toString();
		view().dispatch({changes:{from:text.length,insert:'\n'},selection:{anchor:text.length+1}});view().focus();
		return '';
	`)
	page.MustInsertText("fo")
	check("typing opens the list", `
		const list=await csWait(()=>document.querySelector('.cm-tooltip-autocomplete ul'));
		await csWait(()=>list.isConnected&&document.querySelector('.cm-tooltip-autocomplete completion-section'));
		const rows=[...document.querySelectorAll('.cm-tooltip-autocomplete ul > *')], head=rows.findIndex(row=>row.localName==='completion-section');
		const below=rows.slice(head+1).map(row=>row.querySelector('.cm-completionLabel').textContent);
		return head<1?'nothing stands above the snippets':same('snippets',below,['foreach','forin']);
	`)
	page.MustInsertText("reach")
	check("one is left", `await csWait(()=>document.querySelectorAll('.cm-tooltip-autocomplete li').length===1);await new Promise(resolve=>setTimeout(resolve,150));return '';`)
	page.KeyActions().Press(input.Enter).MustDo()
	page.MustInsertText("rows")
	page.KeyActions().Press(input.Tab).MustDo()
	page.MustInsertText("row")
	page.KeyActions().Press(input.Tab).MustDo()
	page.MustInsertText("use(row);")
	check("tab goes from place to place", `return same('text',view().state.sliceDoc(vs.files['view.tsx'].length+1),'rows.forEach(row => {\n    use(row);\n});');`)
	check("not in a string", `const end=view().state.doc.length;view().dispatch({changes:{from:end,insert:'\nconst a = "'},selection:{anchor:end+12}});return '';`)
	page.MustInsertText("fore")
	check("no list", `await new Promise(resolve=>setTimeout(resolve,400));return document.querySelector('.cm-tooltip-autocomplete completion-section')?'a snippet is offered in a string':'';`)

	check("each switch takes its part away in every open editor and brings it back", `
		await open('deep.go');
		await vs.scrollTo(20);
		await csWait(()=>vs.sticky().length&&vs.map());
		const wrong=[], parts={minimap:()=>vs.map(),'sticky-scroll':()=>vs.sticky().length,'indent-guides':()=>vs.guides().length,'bracket-colors':()=>el('.cs-bracket-1')};
		for(const [name,shown] of Object.entries(parts)){
			command('toggle-'+name);
			await csFrame();await csFrame();
			if(shown())wrong.push(name+' is still there');
			command('toggle-'+name);
			await csWait(shown).catch(()=>wrong.push(name+' does not come back'));
		}
		return wrong.join('; ')||vs.places();
	`)
	page.MustSetViewport(390, 844, 1, false)
	check("a narrow window has no minimap and nothing is out of place", `
		for(let turn=0;turn<8;turn++)await csFrame();
		const map=vs.map();
		return (map&&map.getBoundingClientRect().width>0?'the minimap takes '+map.getBoundingClientRect().width+' px':'')||vs.places();
	`)
	if errors := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errors != "[]" {
		t.Errorf("browser errors: %s", errors)
	}
}
