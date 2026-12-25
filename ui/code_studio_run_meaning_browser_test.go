package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What Stop, Restart and F5 mean while several programs run, in a real browser: always what the deck names. Every case of it:
// run-target-model.test.cjs.

const codeStudioRunMeaningLab = `()=>{
	const stop=()=>csDeck().querySelector('.cs-run-stop');
	Object.assign(lab,{
		// The deck in words: the chosen entry, whether it runs, what stands on Stop, and what its tooltip says.
		deck:()=>{const s=stop(),name=s.lastChild;return {entry:csDeck().querySelector('.cs-run-label').textContent,start:lab.start().title,
			stop:s.hidden?'hidden':s.disabled?'off':getComputedStyle(name).display==='none'?'':name.textContent,title:s.title};},
		stopSays:name=>lab.deck().title.startsWith(csInner('tr')('codeStudio.stopNamed','Stop: {{name}}',{name}))&&csInner('commandLabel')('stop-run')===csInner('tr')('codeStudio.stopNamed','Stop: {{name}}',{name}),
		runIt:async(line,name)=>{
			await lab.choose(line);
			await lab.wait('the button',()=>!lab.start().disabled);
			lab.start().click();
			await lab.wait(name,()=>lab.runs().includes(name+' running')||lab.ask());
			if(lab.ask()){lab.ask().querySelector('[data-run-agree]').click();await lab.closed();}
			await lab.wait(name,()=>lab.runs().includes(name+' running')&&!lab.start().disabled);
		}
	});
	return true;
}`

func TestCodeStudioRunMeaningBrowser(t *testing.T) {
	d, _ := newCodeStudioRunControl(t, `{"id":"a","name":"Server","command":"serve a"}`, `{"id":"b","name":"Tool","command":"tool b"}`)
	d.runs.program("serve", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.runs.program("tool", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.page.MustEval(codeStudioRunMeaningLab)

	d.step("two programs run, and the tool is chosen", `async()=>{
		await lab.runIt('serve a','Server');await lab.runIt('tool b','Tool');lab.focus();
		const got=lab.deck();
		return {ok:got.entry==='Tool'&&got.stop===''&&lab.stopSays('Tool')&&got.start.startsWith(csInner('tr')('codeStudio.runRestartNamed','Restart: {{name}}',{name:'Tool'})),...got};
	}`)
	d.step("the server is looked at, and its panel closed again", `async()=>{
		csInner('showRun')(csInner('studioRuns')().find(r=>r.name==='Server').id);
		await lab.wait('its row',()=>csInner('shownRun')()?.name==='Server');
		const open=lab.stopSays('Tool');
		csInner('runCommand')('bottom-dock');
		await lab.wait('the panel to close',()=>!csInner('shownRun')());
		lab.focus();
		return {ok:open&&lab.stopSays('Tool')&&csInner('runToRestart')().name==='Tool',open,...lab.deck()};
	}`)
	d.page.KeyActions().Press(input.ShiftLeft).Type(input.F5).MustDo()
	d.step("Shift+F5 stops what the deck names", `async()=>{
		await lab.wait('the end of the tool',()=>lab.runs().includes('Tool stopped'));
		return {ok:lab.runs().includes('Server running'),runs:lab.runs()};
	}`)
	d.step("then the button names the program it would end now", `()=>{
		const got=lab.deck();
		return {ok:got.entry==='Tool'&&got.stop==='Server'&&lab.stopSays('Server'),...got};
	}`)
	d.step("a second click that was meant for the tool does not end the server", `async()=>{
		await lab.runIt('tool b','Tool');
		const button=lab.halt();
		button.click();
		await lab.wait('the end of the tool',()=>lab.runs().filter(r=>r==='Tool running').length===0);
		button.click();
		await lab.pause(200);
		const kept=lab.runs().includes('Server running');
		button.click();
		await lab.wait('the end of the server',()=>lab.runs().includes('Server stopped'));
		return {ok:kept,kept,runs:lab.runs()};
	}`)

	d.page.MustSetViewport(390, 800, 1, true)
	d.step("a phone says what stops", `async()=>{
		await lab.wait('the narrow deck',()=>csState().deck.level===4);
		await lab.runIt('serve a','Server');
		const got=lab.deck();
		return {ok:got.stop==='Server',...got};
	}`)
	d.step("and of several it lets the user choose", `async()=>{
		await lab.runIt('tool b','Tool');
		lab.halt().click();
		const menu=await lab.wait('the menu',lab.menu);
		await lab.pause(200);
		return {ok:lab.runs().filter(r=>r.endsWith('running')).length===2&&['Server','Tool'].every(name=>menu.innerText.includes(name))&&menu.querySelectorAll('[data-key="stop"]').length===2,runs:lab.runs()};
	}`)
}
