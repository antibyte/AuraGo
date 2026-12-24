package ui

import "testing"

// TestCodeStudioTabDragBrowser drags tabs with the events of a mouse and of a finger: zones only for a tab, the halves of
// the editor, the strip, and every way out that changes nothing.
func TestCodeStudioTabDragBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
		if !result.Value.Get("ok").Bool() {
			t.Fatalf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
	}

	step("two files and the settings are open", `async()=>{
		await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);
		const id=csState().windowId, find=selector=>csRoot().querySelector(selector), all=selector=>[...csRoot().querySelectorAll(selector)];
		window.lab={
			find, all, id, tabNames:()=>csState().openTabs.map(tab=>(tab.path||tab.kind).split('/').pop()).join(),
			tab:name=>all('[data-tab]')[csState().openTabs.findIndex(tab=>(tab.path||tab.kind).endsWith(name))],
			halves:()=>[csState().splitMode||'one',...(csState().splitMode?[csState().splitPrimaryTab,csState().splitSecondaryTab].map(tab=>(tab.path||tab.kind).split('/').pop()):[])].join(' '),
			shown:()=>(csState().openTabs[csState().activeTabIndex].path||csState().openTabs[csState().activeTabIndex].kind).split('/').pop(),
			signs:()=>all('.cs-tab-zone-sign').map(sign=>sign.dataset.zone).join(),
			said:()=>{const label=find('.cs-tab-ghost')?find('.cs-tab-ghost-aim'):find('.cs-tab-zone-label');return label&&label.getClientRects().length?label.textContent:'';},
			spot:(x,y)=>{const box=find('[data-editor]').getBoundingClientRect();return [box.left+box.width*x,box.top+box.height*y];},
			over:name=>{const box=lab.tab(name).getBoundingClientRect();return [box.left+box.width*.8,box.top+box.height/2];},
			clean:()=>!find('[data-tab-zones]')&&!find('.cs-tab-ghost')&&!find('.cs-tab:is(.dragging,.is-held,.drop-before,.drop-after)')&&!csState().tabDrag&&!csState().tabPress,
			// The browser's own events of a drag; the element below the pointer gets them, as it would from the browser.
			mouse(element,transfer=new DataTransfer()){
				const send=(type,target,[x,y]=[0,0])=>target.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:x,clientY:y}));
				const under=([x,y])=>document.elementFromPoint(x,y);
				send('dragstart',element,lab.middle(element));
				return {transfer,over:at=>!send('dragover',under(at),at),drop:at=>{send('drop',under(at),at);send('dragend',element);},end:()=>send('dragend',element)};
			},
			middle:element=>{const box=element.getBoundingClientRect();return [box.left+box.width/2,box.top+box.height/2];},
			finger(element){
				const send=(type,[x,y],where=element)=>where.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',isPrimary:true,clientX:x,clientY:y}));
				const at=lab.middle(element), strip=find('[data-tabs]');
				send('pointerdown',at);
				return {held:()=>csWait(()=>csState().tabPress?.held),move:to=>{send('pointermove',[at[0]+12,at[1]],strip);send('pointermove',to,strip);},up:to=>send('pointerup',to||at,strip),lost:()=>send('pointercancel',at,strip)};
			}
		};
		await CodeStudioApp.openFile('/workspace/main.go',true,id);
		await CodeStudioApp.openFile('/workspace/README.md',true,id);
		CodeStudioApp.command('open-settings');
		await csFrame();
		await csWait(()=>lab.all('[data-tab]').length===3);
		lab.tab('main.go').click();
		await csFrame();
		return {ok:lab.tabNames()==='main.go,README.md,settings'&&lab.shown()==='main.go',names:lab.tabNames(),shown:lab.shown()};
	}`)

	step("a mouse drops a tab on the right, changes the halves and turns them", `async()=>{
		let drag=lab.mouse(lab.tab('README.md'));
		const plain=drag.transfer.getData('text/plain'), signs=lab.signs(), taken=drag.over(lab.spot(.95,.4)), said=lab.said();
		drag.drop(lab.spot(.95,.4));
		await csFrame();
		const right=[lab.halves(),lab.shown(),lab.clean()].join();
		drag=lab.mouse(lab.tab('README.md'));
		drag.over(lab.spot(.3,.5));
		const swap=lab.said();
		drag.drop(lab.spot(.3,.5));
		await csFrame();
		const swapped=[lab.halves(),lab.shown(),lab.clean()].join();
		drag=lab.mouse(lab.tab('settings'));
		drag.over(lab.spot(.8,.96));
		drag.drop(lab.spot(.8,.96));
		await csFrame();
		const turned=[lab.halves(),lab.shown(),lab.clean()].join();
		return {ok:!plain&&signs==='whole,right,down'&&taken&&/^(Split Right|Rechts teilen)$/.test(said)&&right==='right main.go README.md,README.md,true'
			&&/^(Swap the two halves|Hälften tauschen)$/.test(swap)&&swapped==='right README.md main.go,README.md,true'
			&&turned.startsWith('down ')&&turned.includes('settings')&&lab.tabNames()==='main.go,README.md,settings',plain,signs,taken,said,right,swap,swapped,turned,names:lab.tabNames()};
	}`)

	step("drops outside, a file of the tree and a closed tab change nothing", `async()=>{
		CodeStudioApp.command('splitEditor',['down'],lab.id);
		lab.tab('main.go').click();
		await csFrame();
		const start=[lab.halves(),lab.shown(),lab.tabNames()].join();
		const same=()=>start===[lab.halves(),lab.shown(),lab.tabNames()].join()&&lab.clean();
		let drag=lab.mouse(lab.tab('README.md'));
		drag.over(lab.spot(.95,.4));
		const terminal=lab.middle(lab.find('.cs-dock[data-dock="bottom"], .cs-terminal, [data-terminal-host]')||lab.find('.cs-status'));
		const outside=drag.over(terminal);
		drag.end();
		const gone=same();
		drag=lab.mouse(lab.tab('README.md'));
		drag.over(lab.spot(.95,.4));
		document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		const escaped=same();
		drag.drop(lab.spot(.95,.4));
		const later=same();
		// What comes from the tree or the computer has no zones and stays with the editor.
		const file=new DataTransfer();
		file.setData('text/plain','/workspace/main.go');
		lab.find('[data-editor]').dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:file}));
		const foreign=same();
		// The tab was closed while it was on its way, by a file that vanished for example.
		drag=lab.mouse(lab.tab('README.md'));
		drag.over(lab.spot(.95,.4));
		csState().openTabs.splice(1,1);
		drag.drop(lab.spot(.95,.4));
		const closed=lab.clean()&&!csState().splitMode;
		await CodeStudioApp.openFile('/workspace/README.md',true,lab.id);
		await csFrame();
		return {ok:!start.startsWith('down')&&!outside&&gone&&escaped&&later&&foreign&&closed,start,outside,gone,escaped,later,foreign,closed};
	}`)

	step("within the strip a line shows the place", `async()=>{
		const names=lab.tabNames(), first=names.split(',')[0], last=names.split(',').pop();
		const drag=lab.mouse(lab.tab(first));
		drag.over(lab.over(last));
		const line=lab.tab(last).classList.contains('drop-after'), zone=lab.said();
		drag.drop(lab.over(last));
		await csFrame();
		return {ok:line&&!zone&&lab.clean()&&lab.tabNames()===[...names.split(',').slice(1),first].join(),line,zone,names,now:lab.tabNames()};
	}`)

	step("a finger holds a tab before it moves it", `async()=>{
		lab.tab('main.go').click();
		await csFrame();
		// Moved at once: the strip scrolls, nothing is dragged.
		let finger=lab.finger(lab.tab('README.md'));
		finger.move(lab.spot(.5,.5));
		const swipe=lab.clean();
		finger.up();
		// Held, and let go without a move: the menu of the tab.
		finger=lab.finger(lab.tab('README.md'));
		await finger.held();
		const marked=lab.tab('README.md').classList.contains('is-held');
		finger.up();
		const menu=await csWait(()=>[...document.querySelectorAll('.cs-popover [role^="menuitem"]')].some(item=>/Close Tab|Tab schließen/.test(item.textContent)));
		// The click of the same touch does not reach what is below the finger by now.
		const echo=new MouseEvent('click',{bubbles:true,cancelable:true});
		document.querySelector('.cs-popover [role^="menuitem"]').dispatchEvent(echo);
		const open=!![...document.querySelectorAll('.cs-popover [role^="menuitem"]')].length;
		document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		await csWait(()=>!document.querySelector('.cs-popover [role^="menuitem"]'));
		// Held and moved: the tab is at the finger and says what would happen.
		finger=lab.finger(lab.tab('README.md'));
		await finger.held();
		const touch=new Event('touchmove',{bubbles:true,cancelable:true});
		csRoot().dispatchEvent(touch);
		finger.move(lab.spot(.5,.95));
		const ghost=lab.find('.cs-tab-ghost')?.textContent, said=lab.said();
		finger.up(lab.spot(.5,.95));
		await csFrame();
		const down=[lab.halves(),lab.shown(),lab.clean()].join();
		// Taken away by the browser, or ended by the keyboard: as if nothing had been.
		finger=lab.finger(lab.tab('settings'));
		await finger.held();
		finger.move(lab.spot(.5,.2));
		finger.lost();
		const lost=lab.clean();
		finger=lab.finger(lab.tab('settings'));
		await finger.held();
		finger.move(lab.spot(.5,.2));
		document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
		const escaped=lab.clean();
		finger.up(lab.spot(.5,.2));
		await csFrame();
		const free=new Event('touchmove',{bubbles:true,cancelable:true});
		csRoot().dispatchEvent(free);
		return {ok:swipe&&marked&&menu&&echo.defaultPrevented&&open&&touch.defaultPrevented&&!free.defaultPrevented&&ghost.includes('README.md')&&/^(Split Down|Unten teilen)$/.test(said)
			&&down==='down main.go README.md,README.md,true'&&lost&&escaped&&[lab.halves(),lab.shown()].join()==='down main.go README.md,README.md'
			&&!fixtureErrors.length,swipe,marked,menu,echo:echo.defaultPrevented,open,still:touch.defaultPrevented,free:!free.defaultPrevented,ghost,said,down,lost,escaped,now:lab.halves()};
	}`)

	step("the commands do the same from the keyboard", `async()=>{
		CodeStudioApp.command('splitEditor',['down'],lab.id);
		await csFrame();
		const one=lab.halves();
		lab.tab('settings').click();
		await csFrame();
		CodeStudioApp.command('split-right');
		await csFrame();
		const settings=lab.halves();
		return {ok:one==='one'&&settings.startsWith('right ')&&settings.includes('settings')&&!fixtureErrors.length,one,settings};
	}`)
}
