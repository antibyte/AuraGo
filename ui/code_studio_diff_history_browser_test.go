package ui

import "testing"

// What the steps share: the versions of a file, and the comparison in front.
const codeStudioDiffHistoryKit = `()=>{
	const W='/workspace/', front=()=>csState().openTabs[csState().activeTabIndex];
	Object.assign(window.dh={},{
		front,
		tabs:()=>csState().openTabs.map(tab=>(tab.kind||'file')+' '+tab.path.split('/').pop()+(tab.modified?' *':'')+(tab.preview?' ?':'')).join(),
		// Another file in front first: the timeline reads the versions of a file again when it comes back to it.
		versions:async(name,...texts)=>{
			await lab.fresh();await lab.open('docs/page.md');
			lab.trees.local.versions=texts.map((text,index)=>({id:'k'+index,path:W+name,text,sha:'sha:'+text,size:text.length,source:index?'save':'baseline',label:'',created_at:new Date(Date.now()-(texts.length-index)*600000).toISOString()}));
			await lab.fresh();
		},
		timeline:async()=>{const head=lab.get('[data-section="timeline"]');if(head.getAttribute('aria-expanded')!=='true')head.click();await lab.wait('the versions',()=>dh.rows().length===lab.trees.local.versions.length);},
		rows:()=>lab.all('.cs-timeline-item[data-kind]:not([data-kind="commit"])'),
		shown:()=>lab.wait('the comparison',()=>front()?.kind==='diff'&&front().diff?.surface),
		a:()=>front().diff.surface.editors.a, b:()=>front().diff.surface.editors.b,
		text:view=>view.state.doc.toString(),
		type:(line,text)=>{const view=dh.b(), at=view.state.doc.line(line).to;view.focus();view.dispatch({changes:{from:at,insert:text},selection:{anchor:at+text.length},userEvent:'input.type'});},
		key:name=>csKey(dh.b().contentDOM,{key:name,code:'Key'+name.toUpperCase(),keyCode:name.toUpperCase().charCodeAt(0),ctrlKey:true}),
		back:()=>lab.get('.cs-diff-restore'),
		page:()=>lab.get('.cs-diff .cs-empty-title')?.textContent||''
	});
}`

// A version of the local history beside the file is a comparison like every other one: its right side is the file.
func TestCodeStudioDiffHistoryBrowser(t *testing.T) {
	page, _, step := newCodeStudioViewers(t)
	page.MustEval(codeStudioDiffHistoryKit)

	step("the file beside its version is edited, undone and saved there, without a tab of its own before", `async()=>{
        const now=lab.text('go.mod');await dh.versions('go.mod','module first\n','module second\n',now);
        const file=await lab.open('go.mod');await lab.wait('the editor',()=>file.view);await dh.timeline();
        dh.rows()[2].click();await dh.shown();const before=[dh.text(dh.a()),dh.text(dh.b())];
        await CodeStudioApp.command('closeTab',[csState().openTabs.indexOf(file),true],csState().windowId);await dh.shown();
        dh.type(1,' // typed');await lab.wait('a tab that stays',()=>!dh.front().preview);const typed=dh.tabs(), tab=lab.tab('go.mod'), same=!!tab&&CodeStudioApp.editor.tabDoc(tab).toString()===dh.text(dh.b());
        dh.key('z');const undone=dh.text(dh.b())===now&&!tab.modified;
        dh.type(1,' // kept');dh.key('s');await lab.wait('the file on disk',()=>lab.text('go.mod')===now.replace('\n',' // kept\n')&&!tab.modified);
        await lab.wait('its version',()=>dh.rows().length===4);
        return {ok:before[0]==='module first\n'&&before[1]===now&&typed==='diff go.mod,file go.mod *'&&same&&undone,before,typed,same,undone};
    }`)

	step("another version takes the place of one that was only looked at, and the head brings it back", `async()=>{
        const now=lab.text('go.mod');await dh.versions('go.mod','module first\n','module second\n',now);
        const file=await lab.open('go.mod');await lab.wait('the editor',()=>file.view);await dh.timeline();
        dh.rows()[2].click();await dh.shown();dh.rows()[1].click();await lab.wait('the second',()=>dh.front().diff?.surface&&dh.text(dh.a())==='module second\n');
        const one=dh.tabs();dh.back().click();
        await lab.wait('the old text',()=>file.view?.state.doc.toString()==='module second\n');
        const open=file.modified&&!lab.take('POST','history/restore').length;
        await lab.undo();await lab.wait('the text from before',()=>file.view.state.doc.toString()===now&&!file.modified);
        return {ok:one==='file go.mod,diff go.mod ?'&&open,one,open};
    }`)

	step("two versions are only read, and the newer one is the one that comes back", `async()=>{
        dh.rows()[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:80,clientY:300}));
        (await lab.wait('the menu',()=>[...document.querySelectorAll('[role="menuitem"]')].find(item=>item.textContent.includes(lab.word('codeStudio.historyChanged','Show what this version changed'))))).click();
        await lab.wait('both versions',()=>dh.front().diff?.surface&&dh.text(dh.b())==='module second\n');
        const locked=dh.b().state.readOnly&&dh.b().contentDOM.contentEditable==='false', texts=[dh.text(dh.a()),dh.text(dh.b())];
        dh.back().click();await lab.wait('the newer one',()=>lab.tab('go.mod').view?.state.doc.toString()==='module second\n');await lab.undo();
        return {ok:locked&&texts[0]==='module first\n',locked,texts};
    }`)

	step("a version that is the file says so, and cannot come back", `async()=>{
        await lab.wait('the text from before',()=>!lab.tab('go.mod').modified);const now=lab.text('go.mod');
        await dh.versions('go.mod','module first\n',now);
        await lab.open('go.mod');await dh.timeline();lab.trees.local.versions[0].text=now;dh.rows()[1].click();
        await lab.wait('the sentence',()=>dh.page()===lab.word('codeStudio.diffAsThen','The file is still as it was then'));
        return {ok:dh.back().getAttribute('aria-disabled')==='true'&&!!dh.back().title,title:dh.back().title};
    }`)

	step("the source of a picture is edited beside its version, and its tab is the editor of that text from then on", `async()=>{
        const now=lab.text('images/mark.svg');await dh.versions('images/mark.svg',now.replace('r="30"','r="20"'),now);
        const file=await lab.open('images/mark.svg');await lab.wait('the picture',()=>lab.get('.cs-viewer')?.dataset.viewer==='picture');
        lab.command('split-right');await dh.timeline();dh.rows()[1].click();await dh.shown();
        const picture=!!lab.get('.cs-viewer')&&file.problem?.kind==='view';
        dh.type(2,' <!-- one -->');dh.type(2,' <!-- two -->');
        const halves=lab.all('.code-studio-split-pane').map(half=>half.querySelector('.cs-diff')?'diff':half.querySelector('.cm-editor')?'text':half.querySelector('.cs-viewer')?'picture':'').join();
        const both=file.view?.state.doc.toString()===dh.text(dh.b())&&dh.text(dh.b()).includes('<!-- one --> <!-- two -->');
        dh.key('s');await lab.wait('the file on disk',()=>lab.text('images/mark.svg').includes('<!-- two -->'));
        return {ok:picture&&both&&halves==='diff,text'&&csState().openTabs.length===2,picture,both,halves,tabs:dh.tabs()};
    }`)

	step("after a restart the comparison is there again, and gone when its version is", `async()=>{
        const restart=async()=>{codeStudioTest.closeWindow(csState().windowId);await lab.wait('the end of the window',()=>!CodeStudioApp.instances.size,15000);codeStudioTest.openApp('code-studio');await lab.wait('the window',()=>csState()?.phase==='ready',20000);};
        const now=lab.text('go.mod');await dh.versions('go.mod','module first\n',now);
        await lab.open('go.mod');await dh.timeline();dh.rows()[1].click();await dh.shown();
        await restart();await dh.shown();
        const back=[dh.tabs(),dh.text(dh.a())];dh.type(1,' // again');const live=lab.tab('go.mod').modified;dh.key('z');
        lab.trees.local.versions=[];await restart();
        await lab.wait('only the file',()=>dh.tabs()==='file go.mod');await lab.wait('its editor',()=>lab.tab('go.mod').view);
        const sentence=lab.word('codeStudio.diffVersionDropped','A version of {{name}} is no longer in the local history, its tab is closed.').replace('{{name}}','go.mod');
        return {ok:back[0]==='file go.mod,diff go.mod ?'&&back[1]==='module first\n'&&live&&csRoot().textContent.includes(sentence),back,live};
    }`)

	if errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str(); errors != "[]" {
		t.Fatalf("browser errors: %s", errors)
	}
}
