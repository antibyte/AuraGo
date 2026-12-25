package ui

import "testing"

// TestCodeStudioNamesBrowser gives a file, two branches, an author and a subject names with signs that nobody sees or that turn the
// text around, and goes where such names are shown. Each place must show a point for the sign, and Git must still get the name itself.
func TestCodeStudioNamesBrowser(t *testing.T) {
	d := openCodeStudioGitLab(t)

	d.step("the lists of changes and commits show a point for what nobody sees", `async()=>{
        const [turn,none]=[0x202e,0x200b].map(code=>String.fromCodePoint(code)), hidden=/[\u202a-\u202e\u200b\u200e\u200f\u2067]/;
        Object.assign(lab,{
            file:'internal/re'+turn+'og.txt', next:'fix'+none+'er',
            // Every text and title of the page that still has such a sign.
            raw:()=>{
                const found=[], walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
                while(walk.nextNode())if(hidden.test(walk.currentNode.data)&&!walk.currentNode.parentElement.closest('script,style,.cm-content,.cs-git-mirror'))found.push(walk.currentNode.parentElement.className+': '+JSON.stringify(walk.currentNode.data));
                document.querySelectorAll('[title],[aria-label],[placeholder]').forEach(item=>['title','aria-label','placeholder'].forEach(name=>{if(hidden.test(item.getAttribute(name)||''))found.push(item.className+' '+name+': '+JSON.stringify(item.getAttribute(name)));}));
                return found;
            },
            // The place is there, says the name with its point and nothing with the sign itself.
            shows:(place,name)=>{const says=place.textContent.includes(name), raw=lab.raw();return {ok:says&&!raw.length,says,raw,text:place.textContent.slice(0,300)};}
        });
        lab.changes=[{path:lab.file,index:' ',worktree:'M'}];
        const last=lab.commits.find(commit=>commit.hash===lab.at('map3'));Object.assign(last,{author:'Ada'+turn+'ecalevoL',subject:'Work'+none+'ing'});
        lab.refs.push({type:'branch',name:lab.next,hash:lab.at('map3')});
        await lab.look();lab.history().looked=0;lab.get('.cs-git-history').dispatchEvent(new PointerEvent('pointerenter'));
        await lab.wait('the new subject',()=>/Work.ing/u.test(lab.row('map3')?.textContent));await lab.still();
        const change=lab.shows(lab.get('[data-git-rows]').closest('[data-git-panel]'),'re•og.txt'), commit=lab.shows(lab.row('map3'),'fix•er');
        return {ok:change.ok&&commit.ok&&lab.row('map3').textContent.includes('Work•ing'),change,commit};
    }`)

	d.step("so do the details of a commit, its tab and the menu of a row", `async()=>{
        lab.row('map3').click();await lab.wait('the details',()=>lab.get('[data-git-details-files] [data-row]'));
        const details=lab.shows(lab.get('[data-git-details]'),'Ada•ecalevoL');
        lab.row('map3').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:300,clientY:500}));
        const menu=lab.shows(await lab.wait('the menu',()=>[...document.querySelectorAll('[role="menu"]')].find(menu=>csShown(menu))),'fix•er');csKey(document.activeElement,{key:'Escape'});
        csInner('openGitCommit')(lab.at('map3'));await lab.wait('the tab',()=>lab.get('.cs-git-commit-about, .cs-git-commit-head'));await csFrame();
        const tab=lab.shows(csRoot(),'Ada•ecalevoL');
        return {ok:details.ok&&menu.ok&&tab.ok,details,menu,tab};
    }`)

	d.step("a question names it the same way, and Git gets the name as it is", `async()=>{
        const row=()=>lab.all('[data-git-file]').find(item=>item.dataset.gitFile===lab.file);
        row().querySelector('[data-git-discard]').click();
        const question=lab.shows((await lab.dialog('[data-confirm]')).closest('.cs-modal'),'re•og.txt');
        document.querySelector('.cs-modal [data-cancel]').click();await lab.wait('that it is closed',()=>!lab.asked());
        row().querySelector('[data-git-stage]').click();
        const sent=await lab.wait('the request',()=>lab.posts('git/stage')[0]);
        return {ok:question.ok&&JSON.stringify(sent).includes(JSON.stringify(lab.file).slice(1,-1)),question,sent};
    }`)

	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
