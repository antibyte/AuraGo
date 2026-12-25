package ui

import "testing"

// TestCodeStudioHistoryLabelsBrowser opens the details of a commit with many branches and tags. They take the room of the list, and
// still the first label can be read; the others are a number that lists them for the pointer and for the keyboard.
func TestCodeStudioHistoryLabelsBrowser(t *testing.T) {
	d := openCodeStudioGitLab(t)

	d.step("beside open details the first label keeps its beginning", `async()=>{
        const names=['feature/ground-stations','release/2026-12','hotfix/clock'];
        names.forEach(name=>lab.refs.push({type:'branch',name,hash:lab.at('map2')}));lab.refs.push({type:'tag',name:'v2.4.1',hash:lab.at('map2')});
        lab.history().looked=0;lab.get('.cs-git-history').dispatchEvent(new PointerEvent('pointerenter'));
        await lab.wait('the labels',()=>lab.row('map2')?.querySelector('.cs-git-ref'));await lab.still();
        Object.assign(lab,{
            refsOf:()=>[...lab.row('map2').querySelectorAll('.cs-git-ref')], rest:()=>lab.row('map2').querySelector('button.is-rest'),
            // How many signs of a label stand in its box.
            signs:label=>{
                const box=label.getBoundingClientRect(), walk=document.createTreeWalker(label,NodeFilter.SHOW_TEXT), range=document.createRange();let seen=0;
                while(walk.nextNode())for(let at=0;at<walk.currentNode.length;at++){range.setStart(walk.currentNode,at);range.setEnd(walk.currentNode,at+1);if(range.getBoundingClientRect().right<=box.right)seen++;}
                return seen;
            },
            list:()=>document.querySelector('.cs-git-labels')
        });
        const wide=lab.refsOf().length;
        lab.row('map2').click();await lab.wait('the details',()=>lab.get('[data-git-details-files] [data-row]'));await csFrame();await csFrame();
        const labels=lab.refsOf(), signs=labels.map(lab.signs), drawn=labels.filter(label=>!label.matches('.is-rest')).length;
        const others=lab.all('[data-git-history] .cs-git-ref:not(.is-rest)').map(label=>[label.textContent,lab.signs(label)]).filter(([name,count])=>count<Math.min(8,name.length));
        const rest=lab.rest();
        return {ok:signs[0]>=8&&!!rest&&rest.textContent==='+'+(4-drawn)&&!others.length&&lab.row('map2').querySelector('.cs-git-subject-text').clientWidth>40,wide,signs,rest:rest?.outerHTML,others};
    }`)

	d.step("resting on the number lists all of them, and leaving it closes the list", `async()=>{
        const point=(target,type)=>target.dispatchEvent(new PointerEvent(type,{bubbles:!/enter|leave/.test(type),pointerType:'mouse'}));
        point(lab.rest(),'pointerover');const text=(await lab.wait('the list',lab.list)).textContent;
        point(lab.rest(),'pointerleave');await lab.wait('that it is closed',()=>!lab.list());
        return {ok:['feature/ground-stations','release/2026-12','hotfix/clock','v2.4.1'].every(name=>text.includes(name)),text};
    }`)

	d.step("the keyboard goes from the row to the number, on to the details and back", `async()=>{
        const row=lab.row('map2'), key=name=>csKey(document.activeElement,{key:name});row.focus();
        key('ArrowRight');const onNumber=document.activeElement===lab.rest()&&!!lab.list();
        key('ArrowRight');const inside=!!document.activeElement.closest('[data-git-details]')&&!lab.list();
        key('Escape');await csFrame();
        return {ok:onNumber&&inside&&!!document.activeElement.closest('[data-git-history]'),onNumber,inside,at:document.activeElement.className};
    }`)

	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
