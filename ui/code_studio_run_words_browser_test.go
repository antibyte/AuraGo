package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// What the page says about programs, and whether it can be read where it stands, in a real browser. The words for each state:
// run-model.test.cjs. Which command compiles first: command-needs.test.cjs.

const codeStudioRunWordsLab = `()=>{
	const point=String.fromCodePoint(0x2022);
	Object.assign(lab,{
		point,none:()=>csInner('tr')('codeStudio.nameInvisible','No visible name'),
		picks:()=>[...document.querySelectorAll('.cs-run-pick .cs-menu-label')].map(e=>e.textContent),
		escape:()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})),
		quiet:()=>{const w=[...csRoot().querySelectorAll('[data-run-wait]')].find(csShown);return w?w.textContent:'';},
		// Every word of the status bar that is not to be seen as a whole.
		cut:()=>[...csRoot().querySelectorAll('.cs-status .cs-status-item')].filter(csShown).map(i=>i.lastElementChild||i).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent),
		allow:async()=>{await lab.pause(150);if(lab.ask()){lab.ask().querySelector('[data-run-agree]').click();await lab.closed();}},
		going:()=>csInner('activeRuns')().length
	});
	return true;
}`

func TestCodeStudioRunNamesBrowser(t *testing.T) {
	// A soft hyphen, two names of nothing, and two that look the same.
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Tests\u00ad","command":"demo a"}`, `{"id":"b","name":"Tests","command":"demo b"}`, `{"id":"c","name":"\u3164","command":"demo c"}`,
		`{"id":"d","name":"\u2800\u2800","command":"demo d"}`, `{"id":"e","name":"a\u200db","command":"demo e"}`, `{"id":"f","name":"a\u200cb","command":"demo f"}`, `{"id":"g","name":"Port","command":"demo g","env":{"PORT":"1"}}`,
		`{"id":"h","name":"Port","command":"demo g","env":{"PORT":"2"}}`)
	d.page.MustEval(codeStudioRunWordsLab)
	d.step("every name can be seen, and no two are alike", `async()=>{
		csInner('openRunMenu')();
		await lab.wait('the menu',()=>lab.menu()&&lab.picks().length>=8);
		const own=['Tests'+lab.point,'Tests',lab.none(),lab.none()+' (2)','a'+lab.point+'b','a'+lab.point+'b (2)','Port','Port (2)'],names=lab.picks();
		return {ok:own.every(name=>names.filter(other=>other===name).length===1),names,own};
	}`)
	d.step("in the menu a long command ends before the buttons of its row", `async()=>{
		const rows=[...document.querySelectorAll('.cs-run-row')].filter(r=>r.querySelector('.cs-run-side > button')&&r.querySelector('.cs-menu-detail'));
		rows.forEach(r=>{r.querySelector('.cs-menu-detail').textContent='node scripts/start-everything.mjs --port 8080 --host 0.0.0.0 '.repeat(4);});
		rows[0].querySelector('.cs-run-pick').focus();
		await lab.pause(200);
		const text=rows[0].querySelector('.cs-menu-detail').getBoundingClientRect(),button=rows[0].querySelector('.cs-run-side > button').getBoundingClientRect();
		return {ok:text.width>60&&text.right<=button.left,right:text.right,left:button.left};
	}`)
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "forced-colors", Value: "active"}}}).Call(d.page); err != nil {
		t.Fatal(err)
	}
	d.step("with the colours of the system a word that differs is underlined and can be read", `()=>{
		const side=Object.assign(document.createElement('pre'),{className:'cs-result-side'}),mark=document.createElement('mark');
		mark.textContent='want';side.append(mark);csRoot().append(side);
		const {textDecorationLine,color,backgroundColor}=getComputedStyle(mark),probe=getComputedStyle(csRoot().appendChild(Object.assign(document.createElement('i'),{style:'color:CanvasText;background:Canvas'})));
		const got={textDecorationLine,color,backgroundColor,want:probe.color,behind:probe.backgroundColor};
		side.remove();
		return {ok:textDecorationLine==='underline'&&color===got.want&&backgroundColor===got.behind,...got};
	}`)
}

func TestCodeStudioRunFormKeepsBrowser(t *testing.T) {
	d, file := newCodeStudioRunControl(t, `{"id":"a","name":"Demo","command":"demo one"}`)
	d.page.MustEval(codeStudioRunWordsLab)
	type_ := `const type=(name,value)=>{const f=lab.field(name);f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}));};`
	d.step("Escape loses nothing that was typed", `async()=>{
		`+type_+`
		await lab.open('');
		type('name','Mein Server');type('command','npm run dev -- --port 4000');
		lab.form().querySelector('[data-run-add]').click();
		lab.form().querySelector('[data-env-name]').value='PORT';lab.form().querySelector('[data-env-value]').value='4000';
		lab.escape();await lab.closed();
		await lab.open('a');
		const other=lab.field('command').value;
		lab.escape();await lab.closed();
		await lab.open('');
		const got={other,name:lab.field('name').value,command:lab.field('command').value,env:lab.form().querySelector('[data-env-name]').value+'='+lab.form().querySelector('[data-env-value]').value,said:csShown(lab.form().querySelector('[data-run-drop]'))};
		return {ok:other==='demo one'&&got.name==='Mein Server'&&got.command==='npm run dev -- --port 4000'&&got.env==='PORT=4000'&&got.said,...got};
	}`)
	d.step("what is saved is not offered again", `async()=>{
		lab.save();await lab.closed();
		await lab.open('');
		const command=lab.field('command').value,kept=!!lab.form().querySelector('[data-run-drop]');
		lab.escape();await lab.closed();
		return {ok:!command&&!kept,command,kept};
	}`)
	if entries := file.entries(t); len(entries) != 2 {
		t.Fatalf("the file has %d entries: %v", len(entries), entries)
	}
	d.step("and what is dropped neither", `async()=>{
		`+type_+`
		await lab.open('');type('command','rubbish');lab.escape();await lab.closed();await lab.pause(50);
		await lab.open('');lab.form().querySelector('[data-run-drop]').click();
		await lab.wait('an empty form',()=>lab.form()&&!lab.field('command').value);
		lab.escape();await lab.closed();await lab.open('');
		return {ok:!lab.field('command').value&&!lab.form().querySelector('[data-run-drop]')};
	}`)
}

func TestCodeStudioRunStatusBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Server","command":"serve a"}`)
	d.page.MustEval(codeStudioRunWordsLab)
	d.runs.program("serve", csProgram{Steps: []csStep{{Out: "listening on http://127.0.0.1:8080/\r\n"}, {Port: 8080}}})
	d.step("a server offers its page in the status bar", `async()=>{
		await lab.choose('serve a');lab.start().click();await lab.allow();
		await lab.wait('the offer',()=>csRoot().querySelector('.cs-status').innerText.includes('8080'));
		return {ok:true};
	}`)
	d.page.MustSetViewport(700, 500, 2, false)
	d.step("where it is narrow it says less, and cuts no word", `async()=>{
		const brief=csInner('tr')('codeStudio.portOpenBrief','Open :{{port}}',{port:8080});
		// Something with no shorter form takes the room.
		csInner('registerStatusItem')({id:'probe',side:'left',order:34,render:()=>({icon:'error',tone:'danger',text:'17 of 42 tests have failed in 3 projects',title:'',run(){}})});
		csInner('renderStatus')();
		// Its short form is written by the style sheet, so a screen reader keeps the whole sentence.
		const offer=await lab.wait('a short offer',()=>[...csRoot().querySelectorAll('.cs-status-item[data-is-short]')].find(i=>csShown(i)&&i.dataset.short===brief));
		await lab.pause(100);
		return {ok:!lab.cut().length&&getComputedStyle(offer,'::after').content.includes(brief)&&offer.getAttribute('aria-label').length>brief.length,cut:lab.cut(),bar:csRoot().querySelector('.cs-status').innerText.replace(/\s+/g,' ')};
	}`)
	d.page.MustSetViewport(1440, 920, 1, false)
	d.step("after the end nothing speaks of its port any more", `async()=>{
		lab.halt().click();
		await lab.wait('the end',()=>lab.going()===0);
		await lab.wait('silence about the port',()=>!csRoot().querySelector('.cs-status').textContent.includes('8080'));
		const said=[...csRoot().querySelectorAll('[role="status"],[aria-live]')].map(e=>e.textContent).filter(text=>text.includes('8080')&&!text.includes('listening'));
		return {ok:!said.length&&!csInner('portBook')().offer,said};
	}`)
}

func TestCodeStudioRunWaitsBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Server","command":"go run ./cmd/server"}`, `{"id":"b","name":"Other","command":"silent"}`)
	d.page.MustEval(codeStudioRunWordsLab)
	d.runs.program("go run", csProgram{Echo: true})
	d.runs.program("silent", csProgram{Echo: true})
	d.step("a program starts and prints nothing", `async()=>{
		await lab.choose('go run ./cmd/server');lab.start().click();await lab.allow();
		await lab.wait('the run',()=>lab.going()===1&&!lab.start().disabled);
		await lab.pause(300);
		return {ok:!lab.quiet(),quiet:lab.quiet()};
	}`)
	earlier := func(run *csRun) { run.StartedAt = run.StartedAt.Add(-15 * time.Second) }
	d.runs.change(earlier)
	d.step("after ten seconds the page says what takes so long, and nothing moves", `async()=>{
		const host=()=>{const h=[...csRoot().querySelectorAll('.cs-run-screen .cs-terminal-host')].find(csShown).getBoundingClientRect();return [h.top,h.height].join();},before=host();
		csInner('refreshRuns')();
		await lab.wait('the sentence',lab.quiet);
		return {ok:lab.quiet().includes('Go')&&host()===before,quiet:lab.quiet(),before,after:host()};
	}`)
	run, _ := d.runs.newest()
	d.runs.write(run.ID, "listening\r\n")
	d.step("the first word takes its place at once", `async()=>{await lab.wait('the output',()=>lab.text()==='listening');return {ok:!lab.quiet(),quiet:lab.quiet()};}`)

	// Another window of the browser has started the other entry, and this one has not heard of it.
	d.runs.mu.Lock()
	key := "|own:b"
	_, err := d.runs.start("local", csRunSpec{Name: "Other", Kind: "run", Command: "silent", Cwd: "/workspace", Entry: key}, earlier)
	d.runs.events = d.runs.events[:len(d.runs.events)-1]
	d.runs.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	d.step("the other entry is chosen", `async()=>{await lab.choose('silent');lab.focus();return {ok:lab.going()===1,runs:lab.runs()};}`)
	d.key(input.F5)
	d.step("F5 knows the run of the other window and takes its place", `async()=>{
		await lab.allow();
		await lab.wait('the run',()=>lab.runs().filter(r=>r==='Other running').length===1&&!lab.start().disabled);
		await lab.pause(200);
		await csInner('refreshRuns')();
		return {ok:lab.going()===2,runs:lab.runs()};
	}`)
	d.runs.fail("POST /runs", 400, "invalid_entry")
	d.step("an entry the server refuses is put right in its file, not in the name", `async()=>{
		csInner('refreshRuns')();
		csInner('launchRun')({name:'Other',kind:'run',command:'silent',dir:'',entry:'|own:b',own:true},{fresh:true});
		const button=await lab.wait('the way to the file',()=>csRoot().querySelector('[data-notice-action="run-config"]'));
		const form=!!lab.form();
		button.click();
		await lab.wait('the file',()=>csState().openTabs.some(tab=>tab.path.endsWith('.code-studio/run.json')));
		return {ok:!form,form};
	}`)
}
