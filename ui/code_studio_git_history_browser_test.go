package ui

import (
	"os"
	"testing"
)

// TestCodeStudioGitHistoryBrowser works with the commits of a repository like a user: the graph and its pages, the keyboard,
// search and filter, a commit beside the list, a page that fails, commits somebody else makes, and what may be done with the
// last commit. The repository is testdata/code-studio-history-lab.js.
func TestCodeStudioGitHistoryBrowser(t *testing.T) {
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
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	lab, err := os.ReadFile("testdata/code-studio-history-lab.js")
	if err != nil {
		t.Fatal(err)
	}
	page.MustEval(`source=>{(0,eval)(source);}`, string(lab))

	step("the graph draws lanes, labels and the open changes, and names are never markup", `async()=>{
        lab.run('toggleGitPanel');await lab.wait('the old answer',()=>csState().gitIsRepo!==null||csState().gitReview.error);
        lab.run('git-refresh');await lab.wait('the repository',()=>csState().gitIsRepo===true&&csState().gitBranch===lab.branch);
        lab.run('git-history');
        await lab.wait('the commits',()=>lab.row('map3'));await lab.still();
        const pending=lab.get('[data-git-history] > .is-pending'), first=lab.get('[data-git-history] > [data-row]');
        const paths=lab.all('[data-git-graph] path').filter(path=>path.getAttribute('d')).length;
        const current=lab.get('[data-git-graph] .is-current').getAttribute('d'), waiting=lab.get('[data-git-graph] .is-pending').getAttribute('d');
        const label=lab.row('fix1').querySelector('[data-git-ref]').textContent, merge=lab.row('main2');
        return {ok:first===pending&&paths>=6&&!!current&&!!waiting&&label==='fix<b>bold</b>'&&merge.textContent.includes('<img src=x')&&!lab.get('.cs-git-history img')&&!window.injected
                &&lab.row('map3').getAttribute('aria-current')==='true'&&!!lab.row('map3').querySelector('[data-git-current]'),
            first:first.textContent,paths,current,waiting,label,merge:merge.textContent};
    }`)

	step("the list goes on to the first commit, with few rows in the page", `async()=>{
        const box=lab.get('[data-git-history-scroll]');let most=0;
        await lab.wait('the first commit',()=>{most=Math.max(most,lab.all('[data-git-history] > [data-row]').length);box.scrollTop=box.scrollHeight;return !lab.history().pages.more&&lab.row('old1299');},40000);
        const skips=lab.sent.filter(item=>item.route==='git/graph'&&Number(item.query.get('skip'))).map(item=>item.query.get('skip'));
        return {ok:most<100&&lab.history().pages.length===1306&&new Set(skips).size===skips.length,most,skips,length:lab.history().pages.length,rows:lab.get('[data-git-history]').getAttribute('aria-rowcount')};
    }`)

	step("the keyboard walks the list, opens a commit beside it and leads back", `async()=>{
        lab.run('git-history');await lab.wait('the focus',()=>document.activeElement.closest('[data-git-history]'));
        const key=name=>csKey(document.activeElement,{key:name});
        key('Home');const top=document.activeElement.classList.contains('is-pending');
        key('ArrowDown');const row=document.activeElement.dataset.gitCommitHash;
        key('Enter');await lab.wait('the details',()=>lab.get('[data-git-details-files] [data-row]'));
        const text=lab.get('[data-git-details]').textContent;
        key('Enter');const inside=!!document.activeElement.closest('[data-git-details]');
        return {ok:top&&row===lab.commits[0].hash&&text.includes('Why it was needed.')&&lab.all('[data-git-details-files] [data-row]').length===2&&inside,top,row,text,inside};
    }`)

	step("a parent leads to its commit, and a file opens its change in one tab for looking", `async()=>{
        lab.get('[data-git-parent]').click();
        await lab.wait('the parent',()=>lab.history().selected===lab.at('map2')&&lab.row('map2').classList.contains('is-active')&&lab.get('[data-git-details-files] [data-row]'));
        const files=()=>lab.all('[data-git-details-files] [data-row]');
        files()[0].click();await lab.wait('the change',()=>lab.get('.cs-diff-body .cm-line.cs-diff-add'));
        files()[1].click();await lab.wait('the other change',()=>csState().openTabs.some(tab=>tab.kind==='diff'&&/guide/.test(tab.path)));
        const tabs=csState().openTabs.filter(tab=>tab.kind==='diff');
        await lab.wait('its two names',()=>tabs[0].diff&&tabs[0].diff.surface);
        const sides=[tabs[0].left,tabs[0].right].map(side=>side.ref.replace(lab.at('map2'),'it')+' '+side.path);
        return {ok:tabs.length===1&&tabs[0].preview===true&&sides.join()==='it^ /workspace/docs/old.md,it /workspace/docs/guide.md',tabs:tabs.map(tab=>[tab.path,tab.preview]),sides};
    }`)

	step("search and author narrow the list, and Escape takes both away", `async()=>{
        lab.run('git-history-search');const field=await lab.wait('the field',()=>lab.get('[data-git-history-filter]'));
        lab.type(field,'old129');await lab.wait('the hits',()=>lab.rows().length===11&&lab.rows()[0].textContent.includes('old129'));await lab.still();
        const marks=lab.all('[data-git-history] mark').length, lanes=getComputedStyle(lab.get('[data-git-graph]')).display;
        const asked=lab.sent.filter(item=>item.route==='git/graph'&&item.query.get('q')).map(item=>item.query.get('q'));
        lab.type(field,'nothing has this');await lab.wait('that nothing fits',()=>!lab.rows().length&&lab.get('[data-git-history-note] .cs-empty'));
        csKey(field,{key:'Escape'});await lab.wait('all commits',()=>lab.row('map3'));await lab.still();
        return {ok:marks===11&&lanes==='none'&&asked.length===1&&!!document.activeElement.closest('[data-git-history]')&&!lab.history().filter.query&&getComputedStyle(lab.get('[data-git-graph]')).display!=='none',marks,lanes,asked,focus:document.activeElement.outerHTML.slice(0,200)};
    }`)

	step("a page that fails says so, keeps the rest and can be asked for again", `async()=>{
        const box=lab.get('[data-git-history-scroll]');const known=lab.history().pages.length;lab.failFrom=known;
        await lab.wait('the failure',()=>{box.scrollTop=box.scrollHeight;return lab.get('[data-git-history-note] [role="alert"]');});
        const kept=lab.history().pages.length, says=lab.get('[data-git-history-note]').textContent;
        lab.failFrom=0;lab.get('[data-git-history-note] button').click();
        await lab.wait('more commits',()=>lab.history().pages.length>known);await lab.still();
        return {ok:kept===known&&known<1306&&!says.includes('refused')&&!lab.get('[data-git-history-note] [role="alert"]'),known,kept,says};
    }`)

	step("a commit from elsewhere appears and the rows in sight stay where they are", `async()=>{
        const box=lab.get('[data-git-history-scroll]');box.scrollTop=1400;await csFrame();await csFrame();await lab.still();
        const top=box.getBoundingClientRect().top;
        const seen=lab.rows().find(row=>row.getBoundingClientRect().top>=top), hash=seen.dataset.gitCommitHash, place=seen.getBoundingClientRect().top;
        const made=lab.commitElsewhere('Made in the terminal');
        lab.history().looked=0;lab.get('.cs-git-history').dispatchEvent(new PointerEvent('pointerenter'));
        await lab.wait('the new commit',()=>lab.history().head===made);await lab.still();await csFrame();
        const moved=lab.get('[data-git-commit-hash="'+hash+'"]').getBoundingClientRect().top-place;
        lab.run('git-history-head');await lab.wait('its row',()=>lab.get('[data-git-commit-hash="'+made+'"]'));
        return {ok:Math.abs(moved)<1.5,moved};
    }`)

	step("the last commit is amended and taken back, and its message returns", `async()=>{
        const head=lab.head();const box=()=>lab.get('[data-git-commit-msg]');
        await lab.run('git-amend');await lab.wait('the message',()=>box().value==='Made in the terminal');
        lab.type(box(),'Made in the terminal, better');lab.get('[data-git-commit]').click();
        await lab.wait('the request',()=>lab.posts('git/commit').length);await lab.still();
        const sent=lab.posts('git/commit')[0], after=lab.head();
        await lab.wait('an empty box',()=>!box().value);await lab.wait('the new last commit',()=>csState().gitLog[0].hash===after);
        await lab.run('git-undo-commit');await lab.wait('the message again',()=>box().value==='Made in the terminal, better');await lab.still();
        return {ok:sent.amend===true&&sent.head===head&&!sent.add_all&&sent.message==='Made in the terminal, better'&&lab.posts('git/undo-commit')[0].head===after&&lab.head()===lab.at('map3'),sent};
    }`)

	step("a commit that is on a server is left alone, and the menu says why", `async()=>{
        lab.refs.push({type:'remote',name:'origin/feature/map',hash:lab.head()});
        lab.run('git-refresh');lab.history().looked=0;lab.get('.cs-git-history').dispatchEvent(new PointerEvent('pointerenter'));
        const more=()=>lab.get('[data-view-action="git-more"]');await lab.still();
        await lab.wait('that it is known',()=>csState().gitReview.headFacts?.remote==='origin/feature/map');
        more().click();const items=await lab.wait('the menu',()=>{const found=[...document.querySelectorAll('[role="menu"] [aria-disabled="true"],[role="menu"] :disabled')];return found.length>1&&found;});
        const locked=items.map(item=>item.textContent);
        csKey(document.activeElement,{key:'Escape'});
        const before=lab.sent.length;await lab.run('git-amend');await lab.run('git-undo-commit');
        return {ok:locked.length>=2&&!lab.sent.slice(before).some(item=>item.method==='POST'),locked};
    }`)

	step("a tag is made from a commit, refused twice and deleted with a question", `async()=>{
        const name=async value=>{lab.run('git-new-tag');const form=await lab.dialog('input[name="tag"]').then(input=>input.form);form.elements.tag.value=value;form.requestSubmit();return form;};
        await name('v2.0');await lab.wait('its label',()=>lab.row('map3')?.querySelector('[data-git-ref="tag"],.is-rest')?.outerHTML.includes('v2.0'));await lab.still();
        // A dialog has the keyboard as soon as it is there, and gives it back.
        const held=[];
        for(const command of ['git-new-tag','git-tags','git-remotes']){
            lab.run(command);const box=await lab.dialog('[data-cancel]').then(button=>button.closest('.cs-modal'));
            await lab.wait('the keyboard in the dialog of '+command,()=>box.contains(document.activeElement));held.push(document.activeElement.name||document.activeElement.tagName);
            csKey(document.activeElement,{key:'Escape'});await lab.wait('that it is closed',()=>!document.querySelector('.cs-modal'));
        }
        const form=await name('v2.0');const alert=await lab.wait('the reason',()=>form.querySelector('[role="alert"]:not([hidden])'));
        const says=alert.textContent;form.querySelector('[data-cancel]').click();await csFrame();
        lab.run('git-tags');const row=await lab.dialog('[data-git-tag="v2.0"]');[...row.querySelectorAll('button')].pop().click();
        (await lab.wait('the question',()=>document.querySelector('[data-confirm]'))).click();
        await lab.wait('that it is gone',()=>!lab.refs.some(ref=>ref.name==='v2.0')&&!document.querySelector('[data-git-tag="v2.0"]'));
        return {ok:!!says&&held[0]==='tag'&&!says.includes('refused')&&lab.posts('git/tag').map(body=>body.action).join()==='create,create,delete',says,held,posts:lab.posts('git/tag')};
    }`)

	if raw := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str(); raw != "[]" {
		t.Fatalf("browser errors: %s", raw)
	}
}
