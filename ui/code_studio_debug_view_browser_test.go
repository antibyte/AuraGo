package ui

import (
	"fmt"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The Debug view in a real browser: what it asks after a stop, what stays where it is while somebody steps, and when the window
// goes back to its former arrangement. The programs are made by debug-view.fixture.cjs, because no recording has thirty steps
// with open rows. What the tree, the callers and their words are made of: debug-variables-model.test.cjs, debug-stack-model.test.cjs.

const codeStudioDebugViewLab = `()=>{
	const rows=name=>[...document.querySelectorAll('[data-debug-section="'+name+'"] [data-row]')];
	const words=row=>[...row.querySelectorAll('.cs-debug-name,.cs-debug-text,.cs-row-label,.cs-row-end,.cs-debug-say')].map(e=>e.textContent).filter(Boolean).join(' ');
	Object.assign(lab,{
		rows,words:name=>rows(name).map(words),
		row:(name,text)=>{const row=rows(name).find(r=>words(r).startsWith(text));if(!row)throw Error('no row '+text+' in '+name+': '+lab.words(name).join(' / '));return row;},
		seen:(name,text)=>lab.wait(text+' in '+name+', there is '+lab.words(name).join(' / '),()=>lab.words(name).some(row=>row===text||row.startsWith(text+' '))),
		card:()=>{const card=document.querySelector('.cs-debug-card');return !card||card.hidden?'':[...card.querySelectorAll('strong,p,button')].filter(e=>!e.closest('[hidden]')).map(e=>e.innerText.trim()).filter(Boolean).join(' | ');},
		layout:()=>csInner('currentLayout')(),
		watch:texts=>csInner('changeDebugStore')(store=>{store.watch=texts.map((text,i)=>({id:'w'+i,text}));}),
		over:async()=>{await lab.wait('the end, it is '+lab.program()?.state,()=>lab.program()?.end);await lab.pause(150);return lab.program().end.kind;},
		over12:()=>[...document.querySelectorAll('.cs-statusbar *, [class*="cs-status"]')].some(e=>e.childElementCount===0&&e.textContent===lab.tr('codeStudio.debugOverCode','{{name}} ended, code {{code}}',{name:'main.go',code:0}))
	});
	return true;
}`

// madeCodeStudioDebug writes a made conversation and returns its name, as the player takes it: the whole path, because the
// temporary folder can be on another drive.
func madeCodeStudioDebug(t *testing.T, options string) string {
	t.Helper()
	return madeCodeStudioDebugBy(t, "debug-view.fixture.cjs", options)
}

func madeCodeStudioDebugBy(t *testing.T, script, options string) string {
	t.Helper()
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("NOT CHECKED: node is not installed")
	}
	file := filepath.Join(t.TempDir(), "made.jsonl")
	if out, err := exec.Command(node, filepath.FromSlash("js/desktop/apps/code-studio/"+script), options, file).CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
	return filepath.ToSlash(strings.TrimSuffix(file, ".jsonl"))
}

func newCodeStudioDebugView(t *testing.T, made ...string) (codeStudioDockTest, *fakeCodeStudioDAP) {
	t.Helper()
	requirePrecisionBrowserSmoke(t)
	names := make([]string, 0, len(made))
	for _, options := range made {
		names = append(names, madeCodeStudioDebug(t, options))
	}
	d, fake := newCodeStudioDebug(t, names...)
	d.page.MustEval(codeStudioDebugViewLab)
	d.step("a program with a breakpoint in another file", `async()=>{
		await lab.open('`+codeStudioDebugMain+`');
		await lab.points({'`+codeStudioDebugStore+`':[44]});
		return {ok:lab.layout()==='code'};
	}`)
	return d, fake
}

func TestCodeStudioDebugViewBrowser(t *testing.T) {
	d, fake := newCodeStudioDebugView(t, `{"stops":20}`)
	asked := func(name string, want map[string]int) {
		t.Helper()
		for command, count := range want {
			d.arrives(t, name+": "+command, func() bool { return len(fake.requests(command)) >= count }, func() string { return fmt.Sprintf("%d instead of %d", len(fake.requests(command)), count) })
			d.count(t, name+": "+command, len(fake.requests(command)), count)
		}
	}

	d.step("before the first program there is one button, and what it means", `async()=>{
		lab.command('debug-show');
		lab.watch(['i * 2','len(name)','nobody']);
		await lab.wait('the card',()=>lab.card());
		const card=lab.card(),buttons=[...document.querySelectorAll('.cs-debug-card .is-primary')].length;
		return {ok:buttons===1&&card.includes('orbit/cmd/orbit/main.go')&&lab.words('watch').length===3&&!lab.rows('variables').length,card,watch:lab.words('watch')};
	}`)
	d.count(t, "nothing is asked before", fake.starts(), 0)
	d.step("a stop", `async()=>{
		lab.bug().click();
		await lab.stops('store.go:44');
		await lab.seen('variables','i 1');
		await lab.seen('watch','i * 2 2');
		await lab.seen('stack','store.(*Store).Put store.go:44');
		await lab.seen('watch','nobody '+lab.tr('codeStudio.debugUnknownHere','not known here'));
		return {ok:!lab.card()&&lab.layout()==='debug',card:lab.card(),watch:lab.words('watch')};
	}`)
	asked("the first stop", map[string]int{"stackTrace": 1, "scopes": 1, "variables": 1, "evaluate": 3, "threads": 1})
	d.step("rows are opened, and one has the keyboard", `async()=>{
		lab.row('variables','sat').click();
		await lab.seen('variables','Orbit');
		lab.row('variables','Orbit').click();
		await lab.seen('variables','Period 91');
		lab.row('variables','name').focus();
		lab.kept=new Map(['variables','watch','stack'].flatMap(name=>lab.rows(name).map(row=>[name+' '+row.dataset.key,row])));
		lab.focused=document.activeElement;
		return {ok:lab.focused.getAttribute('role')==='treeitem'&&lab.kept.size>12,size:lab.kept.size};
	}`)
	asked("the open rows", map[string]int{"variables": 3})

	for i := 2; i <= 11; i++ {
		d.key(input.F10)
		d.step(fmt.Sprintf("stop %d", i), fmt.Sprintf(`async()=>{
			const now=%d,there=()=>lab.program().stops===now&&lab.words('variables').includes('i '+now)&&lab.words('variables').includes('Period '+(90+now))&&lab.words('watch')[0]==='i * 2 '+now*2;
			await lab.wait('its values',there);
			await lab.pause(150);
			return {ok:there()};
		}`, i))
	}
	d.step("ten steps later the rows are the same elements in the same places, and only what is new is marked", `()=>{
		const gone=[...lab.kept].filter(([,row])=>!row.isConnected).map(([name])=>name);
		const marked=[...document.querySelectorAll('.cs-debug-tree .is-changed')].map(row=>row.querySelector('.cs-debug-name').textContent);
		return {ok:lab.program().stops===11&&!gone.length&&document.activeElement===lab.focused&&marked.join()==='i,Period,i * 2',stops:lab.program().stops,gone,marked,focus:document.activeElement.className};
	}`)
	asked("ten steps", map[string]int{"next": 10, "stackTrace": 11, "scopes": 11, "variables": 33, "evaluate": 33, "threads": 11})

	d.step("a sign keeps an expression and its value apart, for the eye only", `()=>{
		const sign=(name,text)=>getComputedStyle(lab.row(name,text).querySelector('.cs-debug-name'),'::after').content;
		const signs=[sign('watch','i * 2'),sign('watch','len(name)'),sign('watch','nobody'),sign('variables','i')];
		return {ok:signs[0].startsWith('"="')&&signs[1].startsWith('"="')&&signs[2]==='none'&&signs[3]==='none'&&!lab.row('watch','i * 2').textContent.includes('='),signs};
	}`)

	d.step("a held key", `()=>{
		lab.frames=[];lab.looks=true;
		const look=()=>{lab.frames.push([lab.words('variables').length,lab.words('watch').join(),lab.words('stack').length,lab.card(),[...document.querySelectorAll('.cs-debug-section')].map(s=>Math.round(s.getBoundingClientRect().top)).join()]);if(lab.looks)requestAnimationFrame(look);};
		requestAnimationFrame(look);
		return {ok:true};
	}`)
	d.held(t, input.F10, 0, 5)
	d.letGo(t, input.F10)
	d.step("no frame is empty, nothing jumps, and the last stop is the one that is shown", `async()=>{
		await lab.wait('the last values',()=>lab.program().stopped?.frame&&lab.words('variables').includes('i '+lab.program().stops)&&lab.words('variables').includes('Period '+(90+lab.program().stops)));
		lab.looks=false;
		const heights=new Set(lab.frames.map(frame=>frame[0])),tops=new Set(lab.frames.map(frame=>frame[4]));
		return {ok:lab.program().stops>11&&heights.size===1&&tops.size===1&&lab.frames.every(([,watch,stack,card])=>stack>3&&!card&&!watch.split(',').includes('nobody')),stops:lab.program().stops,heights:[...heights],tops:[...tops]};
	}`)

	d.step("what looks like a password is covered everywhere", `async()=>{
		const row=lab.row('variables','apiToken'),before=document.documentElement.outerHTML.includes('sk-live');
		row.querySelector('.cs-debug-eye').click();
		await lab.seen('variables','apiToken "sk-live-1234567890"');
		lab.focused.focus();
		return {ok:!before};
	}`)
	d.key(input.F10)
	d.step("until the next stop", `async()=>{
		await lab.wait('the cover',()=>!document.documentElement.outerHTML.includes('sk-live'));
		await lab.wait('the values',()=>lab.words('variables').includes('Period '+(90+lab.program().stops)));
		return {ok:lab.row('variables','apiToken').querySelector('.cs-debug-text').textContent.includes('•')};
	}`)

	d.step("F2 opens a value", `async()=>{lab.row('variables','i').focus();return {ok:true};}`)
	d.key(input.F2)
	d.step("a value that the debugger does not take stays, with the reason below it", `async()=>{
		await lab.wait('the field',()=>document.activeElement.matches('.cs-debug-field'));
		const field=document.activeElement;
		lab.type(field,'x y');
		field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
		await lab.wait('the reason',()=>document.querySelector('.cs-debug-tree [role="alert"]'));
		return {ok:field.isConnected&&field.value==='x y'&&document.activeElement===field&&/expected/.test(document.querySelector('.cs-debug-tree [role="alert"]').textContent)};
	}`)
	before := len(fake.requests("variables"))
	d.step("a right one is taken, and all is read again without a row closing", `async()=>{
		const field=document.activeElement;
		lab.type(field,'99');
		field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
		await lab.wait('the end of the field',()=>!document.querySelector('.cs-debug-field'));
		await lab.pause(300);
		return {ok:lab.words('variables').some(row=>row.startsWith('Period '))&&document.activeElement===lab.row('variables','i'),focus:document.activeElement.className};
	}`)
	d.count(t, "setVariable", len(fake.requests("setVariable")), 2)
	d.count(t, "what a change asks again", len(fake.requests("variables"))-before, 3)

	d.step("the other goroutine, and what is known in its frame", `async()=>{
		lab.row('stack',lab.tr('codeStudio.debugOtherGoroutinesOne','1 more goroutine')).click();
		await lab.seen('stack','main.worker');
		lab.row('stack','main.worker').click();
		await lab.seen('stack','main.worker main.go:30');
		lab.row('stack','main.worker main.go:30').click();
		await lab.seen('variables','id 7');
		await lab.seen('watch','i * 2 14');
		return {ok:lab.program().focus.thread===7&&lab.words('variables').join()==='id 7,jobs 0/4',values:lab.words('variables')};
	}`)
	d.step("and back, where the value that was set still counts", `async()=>{
		lab.row('stack','store.(*Store).Put').click();
		await lab.wait('the values',()=>lab.program().focus.thread===1&&lab.words('variables').includes('i 99')&&lab.words('variables').includes('Period '+(90+lab.program().stops)));
		await lab.seen('watch','i * 2 '+lab.program().stops*2);
		return {ok:true};
	}`)
	d.step("a closed section asks for nothing", `async()=>{document.querySelector('[data-debug-section="watch"] .cs-section-head').click();return {ok:!lab.rows('watch').some(csShown)};}`)
	before = len(fake.requests("evaluate"))
	d.key(input.F10)
	d.step("after another step", `async()=>{await lab.wait('the values',()=>lab.program().focus.thread===1&&lab.words('variables').includes('i '+lab.program().stops));await lab.pause(200);return {ok:true};}`)
	d.count(t, "what the closed section has asked", len(fake.requests("evaluate"))-before, 0)
	d.step("no browser errors", `async()=>{await lab.pause(200);return {ok:window.fixtureErrors.length===0,errors:window.fixtureErrors};}`)
}

// Each line of the table in the plan: when the window goes back to where it was, and when it stays.
func TestCodeStudioDebugLayoutBrowser(t *testing.T) {
	once, through, bad := `{"stops":1}`, `{"stops":0}`, `{"stops":1,"exitCode":2}`
	d, fake := newCodeStudioDebugView(t, once, once, once, through, once, bad, once, once, once)
	starts := func(name string) {
		t.Helper()
		d.step(name, `async()=>{
			if(lab.layout()!=='code')csInner('applyLayout')('code');
			await lab.open('`+codeStudioDebugMain+`'); // The last stop has brought the other one.
			csInner('focusEditor')();
			lab.bug().click();
			await lab.wait('the program',()=>lab.program()&&!lab.program().end);
			return {ok:true};
		}`)
		d.debugs(t, "it stops", "store.go:44")
		d.step("the window shows the debugger", `async()=>{await lab.seen('variables','i 1');return {ok:lab.layout()==='debug',layout:lab.layout()};}`)
	}

	starts("a program that ends well")
	d.key(input.F5)
	d.step("goes back, and the status bar says how it went", `async()=>{
		const kind=await lab.over();
		return {ok:kind==='exit'&&lab.layout()==='code'&&lab.over12(),kind,layout:lab.layout()};
	}`)

	starts("a program whose values somebody reads")
	d.step("the keyboard is in the view", `()=>{lab.row('variables','i').focus();return {ok:true};}`)
	d.key(input.F5)
	d.step("stays when it ends", `async()=>{const kind=await lab.over();return {ok:kind==='exit'&&lab.layout()==='debug'&&!!lab.card(),layout:lab.layout(),card:lab.card()};}`)

	starts("a program that the user stops")
	d.step("the keyboard is in the view again", `()=>{lab.row('variables','i').focus();return {ok:true};}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("goes back at once", `async()=>{const kind=await lab.over();return {ok:kind==='stopped'&&lab.layout()==='code',kind,layout:lab.layout()};}`)

	d.step("a program that never stops", `async()=>{await lab.open('`+codeStudioDebugMain+`');lab.bug().click();return {ok:true};}`)
	d.step("stays, and says why and what helps", `async()=>{
		await lab.wait('the end',()=>lab.program()?.end&&lab.program().stops===0);
		await lab.wait('the card',()=>lab.card());
		const card=lab.card();
		return {ok:lab.layout()==='debug'&&card.includes(lab.tr('codeStudio.debugRanThrough','The program ran through without stopping.'))&&card.includes(lab.tr('codeStudio.debugStopAtStart','Stop at the start')),card};
	}`)

	d.step("a program that is started from another view of this arrangement", `async()=>{
		csInner('showView')('files');
		if(csInner('viewIsVisible')('debug')||lab.layout()!=='debug')return {ok:false,layout:lab.layout()};
		csInner('focusEditor')();
		lab.bug().click();
		return {ok:true};
	}`)
	d.debugs(t, "it stops", "store.go:44")
	d.step("the Debug view is in front, the keyboard stays in the code", `async()=>{await lab.seen('variables','i 1');return {ok:csInner('viewIsVisible')('debug')&&!!document.activeElement.closest('.cm-editor'),focus:document.activeElement.className};}`)
	d.key(input.F5)
	d.step("until it is over", `async()=>{const kind=await lab.over();return {ok:kind==='exit',kind};}`)

	starts("a program with a mistake")
	d.key(input.F5)
	d.step("stays, with its code", `async()=>{const kind=await lab.over();return {ok:kind==='exit'&&lab.layout()==='debug'&&/\b2\b/.test(lab.card()),card:lab.card()};}`)

	starts("a program during which the user takes another arrangement")
	d.step("such as this", `()=>{csInner('applyLayout')('review');csInner('focusEditor')();return {ok:lab.layout()==='review'};}`)
	d.key(input.F5)
	d.step("leaves it alone", `async()=>{const kind=await lab.over();return {ok:kind==='exit'&&lab.layout()==='review',layout:lab.layout()};}`)
	d.step("and starting it again as well", `async()=>{
		csInner('applyLayout')('code');
		lab.program().restart();
		await lab.wait('the stop',()=>lab.program().stops===1&&!lab.program().end&&lab.program().stopped?.frame);
		await lab.pause(200);
		return {ok:lab.layout()==='code',layout:lab.layout()};
	}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("its end changes nothing", `async()=>{const kind=await lab.over();return {ok:kind==='stopped'&&lab.layout()==='code',layout:lab.layout()};}`)

	starts("a program whose connection breaks")
	fake.closeAll(4500, "The debugger has ended.", "")
	d.step("keeps what it has shown last", `async()=>{await lab.wait('the end',()=>lab.program()?.end);await lab.pause(200);return {ok:lab.layout()==='debug'&&!!lab.card(),state:lab.program().state,card:lab.card(),values:lab.words('variables')};}`)

	fake.refuseWith(403, "desktop_readonly")
	d.step("a start that is refused stays too", `async()=>{
		csInner('applyLayout')('code');
		const before=lab.program();
		await lab.open('`+codeStudioDebugMain+`');lab.bug().click();
		await lab.wait('the refusal',()=>lab.program()!==before&&lab.program()?.end);
		await lab.pause(200);
		return {ok:lab.layout()==='debug'&&!!lab.card(),card:lab.card()};
	}`)
	d.step("no browser errors", `async()=>{await lab.pause(200);const errors=window.fixtureErrors.filter(e=>!/403|WebSocket/.test(e));return {ok:!errors.length,errors};}`)
}
