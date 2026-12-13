package ui

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/go-rod/rod"
)

// Exercise the actual editor, including ephemeral view state across document changes.
func verifyWriterNavigation(t *testing.T, page *rod.Page) {
	t.Helper()
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test');
        await app.act('blank');
        const editor=app.editor, lib=await import('/js/vendor/writer/engine.js');
        const run=command=>{const result=editor.exec(command);if(!result.ok)throw Error(JSON.stringify({command,result}));};
        const q=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
        const key=(el,key,mods={})=>el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...mods}));
        const input=(el,text)=>{el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));};
        const until=async(test,label)=>{
            for(let i=0;i<100;i++){if(test())return;await new Promise(r=>setTimeout(r,30));}
            throw Error(label+' '+q('[data-notice-text]').textContent);
        };
        const parts=['Introduction','First <b>oak</b> tree','Field notes','Second oak tree','Measurements','Oak and oakwood',
            'Appendix',Array.from({length:29},(_,i)=>'item '+(i+1)).join(' ')];
        run({type:'paste',text:parts.join('\n')});
        const ids=editor.surface.session.paragraphIds();
        for(const [index,level] of [[0,1],[2,3],[4,4],[6,1]]){
            const pos={paragraphId:ids[index],offset:0};
            run({type:'setSelection',range:{anchor:pos,head:pos}});
            run(lib.commandForSlotValue('styles.style','Heading'+level));
        }
        const bold=lib.commandForSlot('text.bold');
        editor.selectMatch(editor.findMatches('oak')[0]);run(bold);
        await app.session.save();
        const revision=app.session.revision;
        editor.selectMatch(editor.findMatches('oak')[1]);
        await app.act('focus');
        key(q('[data-editor]'),'f',{ctrlKey:true});
        const query=q('[data-field="query"]'), active=()=>q('[data-result][aria-current]');
        if(query.value!=='oak' || document.activeElement!==query || active()?.dataset.result!=='1')throw Error('Find did not keep the selected occurrence');
        if(q('[data-result] b') || !q('[data-result]').textContent.includes('<b>'))throw Error('Context must remain plain text');
        await until(()=>q('.docx-text-highlight--active'),'missing search highlighting');
        key(query,'Enter');if(active().dataset.result!=='2')throw Error('Enter did not advance');
        key(query,'Enter',{shiftKey:true});if(active().dataset.result!=='1')throw Error('Shift+Enter did not go back');
        key(query,'f',{ctrlKey:true});if(query!==document.activeElement || !query.isConnected)throw Error('Ctrl+F closed the panel');
        input(query,'item');
        if(all('[data-result]').length!==25 || active().dataset.result!=='0')throw Error('New query did not start a bounded first page');
        q('[data-panel-command="next_results"]').click();
        if(all('[data-result]').length!==4 || active().dataset.result!=='25')throw Error('Wrong second page');
        q('[data-result="28"]').click();key(query,'F3');
        if(active().dataset.result!=='0')throw Error('F3 did not wrap');
        input(query,'missing');
        if(all('[data-result]').length || !q('[data-panel-command="next"]').disabled || !q('[data-panel-command="replace_all"]').disabled)throw Error('Empty results still actionable');
        input(query,'oak');q('[data-field="wholeWord"]').click();q('[data-field="matchCase"]').click();
        if(all('[data-result]').length!==2 || app.session.dirty || app.session.revision!==revision)throw Error('Find options or dirty state');
        key(query,'h',{ctrlKey:true});
        const replace=q('[data-field="replacement"]');
        if(!q('[data-replace]').open || document.activeElement!==replace)throw Error('Ctrl+H did not focus replacement');
        input(replace,'old oak');key(replace,'Enter');
        if(active()?.dataset.result!=='1' || !editor.surface.session.bodyText().includes('old oak'))
            throw Error('Replacement revisited its own text or failed '+q('[data-notice-text]').textContent);
        run({type:'undo'});
        input(replace,'pine');q('[data-panel-command="replace_all"]').click();
        if(editor.findMatches('pine').length!==2 || !q('[data-replaced]').textContent.includes('2'))throw Error('Replace all lost its options or count');
        editor.selectMatch(editor.findMatches('pine')[0]);
        if(!editor.isActive(bold))throw Error('Replacing an entire bold run lost its formatting');
        editor.selectMatch(editor.findMatches('pine')[1]);
        if(editor.isActive(bold))throw Error('Replacement leaked formatting into the next paragraph');
        run({type:'undo'});
        await until(()=>all('[data-result]').length===2,'Undo did not update results');
        if(editor.findMatches('pine').length || !editor.surface.session.bodyText().includes('Second oak tree'))throw Error('Replace all must undo as one edit');
        input(query,'item');input(replace,'');
        q('[data-panel-command="replace_all"]').click();
        if(editor.findMatches('item').length)throw Error('Removing repeated words in the same paragraph failed');
        run({type:'undo'});
        input(query,'Second');input(replace,'Third');
        await app.act('tracking');
        q('[data-panel-command="replace_one"]').click();
        const revisions=editor.getReviewItems({placement:false}).filter(x=>x.kind==='revision');
        if(!revisions.some(x=>x.revisionKind==='replace' && x.replacedText==='Second' && x.text==='Third'))
            throw Error('Replacement bypassed tracking '+JSON.stringify(revisions.map(x=>[x.revisionKind,x.replacedText,x.text])));
        run({type:'undo'});
        if(editor.getReviewItems({placement:false}).length || !editor.surface.session.bodyText().includes('Second oak tree'))throw Error('Undo left a tracked change');
        await app.act('tracking');
        await app.act('outline');
        await until(()=>!q('.docx-text-highlight'),'Search marks survived a panel change');
        const headings=()=>all('[data-outline] [data-block]').map(button=>button.textContent).join('|');
        if(headings()!=='Introduction|Field notes|Measurements|Appendix')throw Error('Outline '+headings());
        q('[data-fold]').click();
        if(headings()!=='Introduction|Appendix')throw Error('Fold did not hide descendants');
        const filter=q('[data-field="outlineFilter"]');
        input(filter,'MEASURE');
        if(headings()!=='Introduction|Field notes|Measurements')throw Error('Filter lost context '+headings());
        key(filter,'Enter');
        if(editor.surface.state().selection.head.paragraphId!==ids[4])throw Error('Heading did not move the caret');
        input(filter,'');
        if(headings()!=='Introduction|Appendix')throw Error('Filter discarded the folded state');
        q('[data-outline-toggle]').click();
        if(q('[data-block][aria-current]')?.textContent!=='Measurements')throw Error('Active heading lost');
        await app.session.save();
        q('[data-goal]').click();
        const field=q('[data-form-field="goal"]');
        field.value='500';q('dialog [type=submit]').click();
        await until(()=>q('[data-goal]').classList.contains('is-set'),'No word goal');
        if(!q('[data-goal]').textContent.endsWith('500') || app.session.dirty)throw Error('Goal modified the file');
        q('[data-goal]').click();q('[data-form-extra]').click();
        await until(()=>!q('[data-goal]').classList.contains('is-set'),'Goal could not be removed');
        q('[data-goal]').click();
        const nextGoal=Number(q('dialog .vd-form-static strong').textContent)+1;
        q('[data-form-field="goal"]').value=String(nextGoal);q('dialog [type=submit]').click();
        await until(()=>q('[data-goal]').textContent.endsWith(String(nextGoal)),'Goal was not updated');
        const last={paragraphId:ids.at(-1),offset:0};
        run({type:'setSelection',range:{anchor:last,head:last}});run({type:'paste',text:'More words '});
        await until(()=>q('[data-goal]').textContent.includes('✓'),'Goal did not follow typing');
        run({type:'undo'});
        await until(()=>!q('[data-goal]').textContent.includes('✓'),'Goal did not follow undo');
        editor.selectMatch(editor.findMatches('oak')[0]);
        q('[data-count]').click();
        const details=q('dialog.vd-form-dialog').textContent;
        if(!details.includes('Estimated reading time') || !details.includes('Selected characters') || !details.includes('Paragraphs'))throw Error('Missing document statistics');
        q('dialog [type=submit]').click();
        await until(()=>!q('dialog.vd-form-dialog'),'Statistics stayed open');
        editor.scrollToPage(1);
    }`)
	dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if dir != "" {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		page.MustScreenshot(filepath.Join(dir, "writer-outline.png"))
	}
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test');
        await app.act('replace');
        if(!document.querySelector('[data-field="query"]').value)throw Error('Search did not pick up selection');
    }`)
	if dir != "" {
		page.MustScreenshot(filepath.Join(dir, "writer-results.png"))
	}
	page.MustEval(`async()=>{
        const app=WriterApp.instances.get('test'), original=WriterSession.draft;
        // Saving the previous document also reads its backup. Delay only the new editor's recovery lookup.
        const previous=app.editor;
        let release;
        const pending=new Promise(resolve=>{release=resolve;});
        let entered;
        const reading=new Promise(resolve=>{entered=resolve;});
        WriterSession.draft=(op,...args)=>{
            if(op!=='get' || app.editor===previous)return original(op,...args);
            entered();return pending;
        };
        try {
            const opening=app.act('blank');
            await Promise.race([reading,opening.then(()=>{throw Error('Missing recovery lookup');})]);
            if(document.querySelector('[data-loading]').hidden)throw Error('The page became editable before recovery completed');
            release(null);await opening;
        } finally {release(null);WriterSession.draft=original;}
        if(document.querySelector('[data-goal]').classList.contains('is-set') || document.querySelector('[data-field="query"]').value)
            throw Error('A new document inherited the previous goal or search');
        await app.act('search');
    }`)
}
