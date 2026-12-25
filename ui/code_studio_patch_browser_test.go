package ui

import "testing"

// TestCodeStudioPatchBrowser reads the tab of a commit: its patch has the numbers, the colours and the marks of a comparison,
// says in words what Git says in headers, and draws only what is in sight. The repository is testdata/code-studio-history-lab.js;
// lab.patches says what a commit changes.
func TestCodeStudioPatchBrowser(t *testing.T) {
	d := openCodeStudioGitLab(t)

	d.step("a small commit is drawn like a comparison", `async()=>{
        Object.assign(lab,{
            show:async(name,patch)=>{if(patch)lab.patches.set(lab.at(name),patch);csInner('openGitCommit')(lab.at(name));
                await lab.wait('the commit '+name,()=>lab.get('[data-patch-tab="commit"] .cs-git-commit-about')&&lab.tab().hash===lab.at(name)&&lab.tab().commit);await csFrame();await new Promise(done=>setTimeout(done,60));await csFrame();},
            tab:()=>csState().openTabs[csState().activeTabIndex], page:()=>lab.get('[data-patch-tab]'), scroller:()=>lab.get('[data-patch-tab] .cs-diff-scroll'),
            lines:selector=>lab.all('[data-patch-tab] .cm-line'+selector).map(line=>line.textContent), heads:()=>lab.all('.cs-diff-panes .cs-patch-file'),
            diff:(path,...lines)=>['diff --git a/'+path+' b/'+path,'index 1111111..2222222 100644','--- a/'+path,'+++ b/'+path,...lines].join('\n')
        });
        await lab.show('map3',{truncated:false,files:[{path:'internal/store.go',status:'M'},{path:'docs/guide.md',status:'R',old_path:'docs/old.md'}],
            diff:lab.diff('internal/store.go','@@ -13,4 +13,4 @@ func Open() {',' package store','-return oldValue + 1','+return newValue + 1',' }')+'\ndiff --git a/docs/old.md b/docs/guide.md\nsimilarity index 90%\nrename from docs/old.md\nrename to docs/guide.md\n--- a/docs/old.md\n+++ b/docs/guide.md\n@@ -1 +1 @@\n-# Old\n+# Guide\n'});
        const text=lab.page().textContent, cells=lab.all('[data-patch-tab] .cs-diff-gutter > *').map(cell=>cell.textContent.trim()).filter(Boolean);
        const parts=lab.all('[data-patch-tab] .cs-diff-part').map(part=>part.textContent), fold=lab.get('[data-patch-tab] .cs-diff-fold-count').textContent;
        const heads=lab.heads().map(head=>head.textContent.replace(/\s+/g,' ').trim());
        return {ok:!/@@|diff --git|similarity|rename (from|to)/.test(text)&&fold===lab.word('patchSkipped','{{count}} lines left out',{count:12})&&cells.some(cell=>cell.includes('14'))
            &&lab.lines('.cs-diff-del').includes('return oldValue + 1')&&lab.lines('.cs-diff-add').includes('return newValue + 1')&&!!lab.get('[data-patch-tab] .cs-syn-keyword')
            &&parts.join()==='oldValue,newValue'&&heads.length===2&&heads[1].includes('old.md')&&heads[1].includes('guide.md')&&lab.get('[data-patch-tab] .cs-diff-stats').textContent==='+2−2',fold,cells,parts,heads,text};
    }`)

	d.step("what has no lines is said in words", `async()=>{
        const git=(path,...lines)=>['diff --git a/'+path+' b/'+path,...lines].join('\n');
        await lab.show('map2',{truncated:true,files:['logo.png','run.sh','empty.txt','moved.txt','last.txt'].map(path=>({path,status:'M'})),diff:[
            git('logo.png','index 1..2 100644','Binary files a/logo.png and b/logo.png differ'), git('run.sh','old mode 100644','new mode 100755'), git('empty.txt','new file mode 100644','index 0000000..e69de29'),
            'diff --git a/there.txt b/moved.txt\nsimilarity index 100%\nrename from there.txt\nrename to moved.txt', lab.diff('last.txt','@@ -1 +1,2 @@',' a','+b')].join('\n')+'\n'});
        const notes=lab.lines('.cs-patch-note'), says=[lab.word('gitBinary','Binary file'),'100644 → 100755',lab.word('patchCut','The changes are too large and end here.')];
        const kinds=notes.length===5, whole=says.every(text=>notes.some(note=>note.includes(text)));
        // A sum that would be too small is not shown at all.
        const sum=lab.get('[data-patch-tab] .cs-diff-stats').textContent;
        await lab.show('map1',{truncated:false,files:[],diff:''});
        const empty=lab.page().textContent.includes(lab.word('gitDetailsNoFiles','This commit changes no file.'))&&!lab.get('[data-patch-tab] .cm-editor')&&!lab.get('[data-patch-do]');
        return {ok:kinds&&whole&&!sum&&empty,notes,sum,empty};
    }`)

	d.step("of a long commit only the lines in sight exist, and every one can be reached", `async()=>{
        const lines=(sign,count,word)=>Array.from({length:count},(_,at)=>sign+'value'+at+' := '+word+at);
        const files=Array.from({length:20},(_,at)=>'src/part-'+at+'.go');
        await lab.show('old0',{truncated:false,files:files.map(path=>({path,status:'M'})),
            diff:files.map((path,at)=>lab.diff(path,'@@ -1,300 +1,300 @@',...lines('-',300,'before'),...lines('+',300,at===19?'last':'after'))).join('\n')+'\n'});
        const nodes=()=>lab.page().querySelectorAll('*').length, few=nodes(), sum=lab.get('[data-patch-tab] .cs-diff-stats').textContent;
        const rows=lab.all('.cs-git-commit-files [data-row]').length, more=lab.get('.cs-git-commit-more');more.click();await csFrame();
        const all=[...lab.all('.cs-git-commit-files [data-row]')].length>rows&&more.hidden;
        const last=()=>lab.lines('.cs-diff-add').some(line=>line.includes('last'));
        const missing=!last();lab.all('.cs-git-commit-files [data-row]').at(-1).click();await lab.wait('the last file',()=>lab.lines('.cs-diff-del').length);await csFrame();await csFrame();
        const top=lab.heads().find(head=>head.textContent.includes('part-19.go')), at=top&&Math.round(top.getBoundingClientRect().top-lab.scroller().getBoundingClientRect().top);
        lab.scroller().scrollTop=lab.scroller().scrollHeight;await lab.wait('the last lines',last);const now=lab.get('.cs-patch-now').textContent.includes('part-19.go'), still=nodes();
        const high=lab.scroller().scrollHeight;lab.get('[data-patch-do="fold"]').click();await csFrame();await csFrame();
        const folded=lab.scroller().scrollHeight<high/4&&!lab.lines('.cs-diff-add').length;
        lab.run('next-changed-file');await csFrame();
        return {ok:few<2500&&still<2500&&sum==='+'+csInner('formatNumber')(6000)+'−'+csInner('formatNumber')(6000)&&/\D\d{3}/.test(sum.slice(2))&&rows<20&&all&&missing&&at===0&&now&&folded,few,still,sum,rows,all,missing,at,now,folded,high};
    }`)

	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
