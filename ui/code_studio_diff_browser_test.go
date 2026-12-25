package ui

import "testing"

// What the tests of the comparison share: calc.go has the line ends of Windows and no break at its end.
const codeStudioDiffKit = codeStudioCalcFile + `
	const {until}=ch, {tabDoc}=CodeStudioApp.editor;
	const diffTab=()=>current()?.kind==='diff'?current():csState().openTabs.find(item=>item.kind==='diff'), diff=()=>diffTab().diff, fresh=()=>diff().surface.editors.b;
	const fileTab=()=>csState().openTabs.find(item=>!item.kind&&item.path==='/workspace/'+F), textOf=view=>view.state.doc.toString();
	const row=staged=>all('[data-git-file="'+F+'"]').find(item=>item.dataset.gitStaged===String(staged));
	const show=async staged=>{command('showView','git');(await csWait(()=>row(staged))).click();await csWait(()=>current()?.kind==='diff'&&diff()?.surface&&!!diff().live===!staged);};
	const list=()=>diff().surface?diff().surface.list.map(c=>[c.a0+1,c.a1-c.a0,c.b0+1,c.b1-c.b0].join(' ')):'none';
	const numbers=()=>el('.cs-diff-stats').textContent;
	const act=(name,index=0)=>{const button=all('.cs-diff [data-diff-act="'+name+'"]')[index];if(!button)throw Error('no button '+name+' '+index);button.click();};
	const put=(line,text)=>{const at=fresh().state.doc.line(line).to;fresh().focus();fresh().dispatch({changes:{from:at,insert:text},selection:{anchor:at+text.length},userEvent:'input.type'});};
	const key=(view,name,more={ctrlKey:true})=>csKey(view.contentDOM,{key:name,code:'Key'+name.toUpperCase(),keyCode:name.toUpperCase().charCodeAt(0),...more});
	const page=()=>el('.cs-diff .cs-empty-title')?.textContent||'';
`

// The right side of a comparison is the file itself: one text and one history of undo for both, wherever somebody types.
func TestCodeStudioDiffEditingBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	page.MustEval(codeStudioRepositoryKit)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioDiffKit+js)
	}
	check("a file that is not open is compared without a tab of its own", `
		repo.set(F,{head:HEAD,index:HEAD});
		await editorDisk.write('/workspace/'+F,DISK);
		await repo.refresh();
		await show(false);
		return same('changes',list(),['3 1 3 0','5 1 4 1','9 0 8 1'])||same('tabs',csState().openTabs.map(item=>item.kind||item.path),['diff'])||same('numbers',numbers(),'+2−2');
	`)
	check("the first key opens the file behind it, and the text is the same in both", `
		put(4,' // typed');
		await csWait(()=>csState().openTabs.length===2&&!csState().openTabs[0].preview,5000);
		return same('tabs',csState().openTabs.map(item=>[item.kind||'file',!!item.preview,item.modified]),[['diff',false,false],['file',false,true]])
			||same('in front',current().kind,'diff')||same('text',tabDoc(fileTab()).toString(),textOf(fresh()))||same('mark',el('.cs-diff-unsaved').hidden,false);
	`)
	check("undo and redo are those of the file, from both sides", `
		const typed=textOf(fresh());
		await open(F);
		const view=current().view;
		view.dispatch({changes:{from:0,insert:'// top\n'},userEvent:'input.type'});
		await csFrame();
		all('.cs-tab')[csState().openTabs.indexOf(diffTab())].click();
		await csWait(()=>current().kind==='diff'&&diff()?.surface);
		if(textOf(fresh())!=='// top\n'+typed)return 'the comparison has another text';
		key(fresh(),'z');
		const first=same('the edit of the file is gone',textOf(fresh()),typed)||same('in the file too',tabDoc(fileTab()).toString(),typed);
		key(fresh(),'z');
		const second=same('all is undone',[tabDoc(fileTab()).toString(),fileTab().modified],[DISK.replaceAll('\r\n','\n'),false]);
		key(fresh(),'y');
		return first||second||same('redone',[textOf(fresh()),tabDoc(fileTab()).toString()],[typed,typed]);
	`)
	check("saving in the comparison writes the file with its own line ends", `
		key(fresh(),'s');
		await csWait(()=>!fileTab().modified);
		return same('disk',await editorDisk.read('/workspace/'+F),DISK.replace('return 1 }','return 1 } // typed'));
	`)
	check("what somebody else writes arrives, and undo brings the own text back", `
		await editorDisk.write('/workspace/'+F,DISK.replace('// Three','// Four'));
		command('refresh');
		const come=await until('new text',()=>textOf(fresh()).endsWith('// Four'),true)||same('same text',tabDoc(fileTab()).toString(),textOf(fresh()));
		command('undo');
		return come||same('back',textOf(fresh()).includes('// typed'),true);
	`)
	check("closing the comparison asks nothing and loses nothing", `
		const text=textOf(fresh());
		command('close-tab');
		await csFrame();
		return same('question',!!document.querySelector('.cs-modal'),false)||same('tabs',csState().openTabs.map(item=>[item.kind||'file',item.modified]),[['file',true]])||same('text',tabDoc(fileTab()).toString(),text);
	`)
	check("search finds old and new lines, and replacing changes only the file", `
		command('undo');command('redo');
		await save();
		await repo.refresh();
		await show(false);
		command('replace');
		const field=el('[data-find-input]'), other=el('[data-find-replace]');
		const fill=(input,text)=>{input.value=text;input.dispatchEvent(new Event('input',{bubbles:true}));};
		fill(field,'func One');
		const both=await until('matches',()=>csState().findMatches.map(match=>match.side),['a','b']);
		fill(other,'func Uno');
		el('[data-find-replace-all]').click();
		const done=await until('replaced',()=>textOf(fresh()).match(/func \w+/g),['func Uno','func Two']);
		csKey(field,{key:'Escape'});
		command('undo');
		return both||done||same('undone',textOf(fresh()).match(/func \w+/g),['func One','func Two'])||same('old side',diff().surface.shown.a.toString().includes('Uno'),false);
	`)
	check("nothing is left behind after closing", `
		command('close-tab');
		await csFrame();
		for(let i=0;i<6;i++){
			await show(false);
			if(i%2)command('diff-mode');
			command('close-tab');
			await csFrame();
		}
		return same('editors',[all('.cs-diff').length,all('.cm-editor').length],[0,1])||same('errors',fixtureErrors,[]);
	`)
}

// One change after the other goes into the index, out of it, or back to its old lines, in both forms of the comparison.
func TestCodeStudioDiffActionsBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	page.MustEval(codeStudioRepositoryKit)
	page.MustSetViewport(1900, 1000, 1, false)
	page.MustEval(`()=>Object.assign(csRoot().closest('.vd-window').style,{left:'0',top:'0',width:'1880px',height:'920px'})`)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioDiffKit+js)
	}
	for _, mode := range []string{"split", "unified"} {
		check(mode+": staging puts exactly this change into the index", `
			const mode='`+mode+`';
			repo.posts.length=0;
			repo.set(F,{head:HEAD,index:HEAD});
			repo.set('zoo.txt',{head:'one\n',index:'one\n'});
			await editorDisk.write('/workspace/'+F,DISK);
			await editorDisk.write('/workspace/zoo.txt','one\ntwo\n');
			await repo.refresh();
			await show(false);
			if(diff().surface.unified!==(mode==='unified'))command('diff-mode');
			if(diff().surface.unified!==(mode==='unified'))return 'the comparison is not '+mode+' at '+el('.cs-diff').clientWidth;
			act('stage',1);
			const index=HEAD.replace('return 0','return 1');
			return await until('changes',list,['3 1 3 0','9 0 8 1'])||same('index',repo.files[F].index,index)||same('requests',repo.posts.map(post=>post.name),['stage-content'])
				||await until('numbers',numbers,'+1−1')||same('disk',await editorDisk.read('/workspace/'+F),DISK)||await until('the list has it twice',()=>[!!row(true),!!row(false)],[true,true]);
		`)
		check(mode+": bringing back the old lines is one edit of the file", `
			act('revert',0);
			const hinted=!!el('.cs-diff-hint');
			const back=same('changes',list(),['9 0 9 1'])||same('text',textOf(fresh()).split('\n')[2],'// gone')||same('disk',await editorDisk.read('/workspace/'+F),DISK);
			command('undo');
			return back||same('a hint says that it can be undone',hinted,true)||await until('undone',()=>[list(),fileTab().modified],[['3 1 3 0','9 0 8 1'],false]);
		`)
		check(mode+": unstaging gives the index of before", `
			await repo.idle();
			await show(true);
			const staged=same('changes',list(),['5 1 5 1'])||same('only one thing can be done',all('.cs-diff [data-diff-act]').map(button=>button.dataset.diffAct),['unstage','menu']);
			act('unstage');
			return staged||await until('page',()=>!!page(),true)||same('index',repo.files[F].index,HEAD);
		`)
		check(mode+": the way goes on to the next file, with a hint before it", `
			await repo.idle();
			await show(false);
			fresh().focus();
			fresh().dispatch({selection:{anchor:0}});
			for(let i=0;i<3;i++)command('next-change');
			const last=same('place',el('.cs-diff-place').textContent,'3/3');
			command('next-change');
			const hint=same('hint',(el('.cs-diff-hint')?.textContent||'').includes('zoo.txt'),true)||same('file',current().path,'/workspace/'+F);
			command('next-change');
			await csWait(()=>current().path==='/workspace/zoo.txt'&&diff().surface);
			command('close-tab');
			return last||hint||same('errors',fixtureErrors,[]);
		`)
	}
	check("white space that does not count stays out of the index", `
		repo.set(F,{head:HEAD,index:HEAD});
		await editorDisk.write('/workspace/'+F,DISK.replace('func Two','  func Two'));
		await repo.refresh();
		await show(false);
		const every=await until('all changes',list,['3 1 3 0','5 1 4 1','8 1 7 2']);
		command('diff-blank');
		const some=await until('without white space',list,['3 1 3 0','5 1 4 1','9 0 8 1']);
		act('stage',2);
		return every||some||await until('after staging',list,['3 1 3 0','5 1 4 1'])||same('index',repo.files[F].index,HEAD+'\r\n// Three');
	`)
	check("a read-only desktop shows the changes and locks the text and the buttons", `
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		policy(true);
		const locked=await until('locked',()=>[fresh().state.readOnly,all('.cs-diff [data-diff-act]:not([data-diff-act="menu"]):not([aria-disabled])').length],[true,0]);
		policy(false);
		return locked||await until('open again',()=>[fresh().state.readOnly,all('.cs-diff [data-diff-act="stage"]:not([aria-disabled])').length>0],[false,true]);
	`)
	check("a deleted file is red in its text and at the scroll bar", `
		repo.set('gone.txt',{head:'one\ntwo\n',index:'one\ntwo\n'});
		await repo.refresh();
		(await csWait(()=>el('[data-git-file="gone.txt"]'))).click();
		await csWait(()=>current().path==='/workspace/gone.txt'&&diff()?.surface);
		const drawn=[...el('.cs-diff-overview').querySelectorAll('i')].map(mark=>[mark.dataset.csTone,mark.style.clipPath.includes('v')]);
		const seen=same('numbers',numbers(),'−2')||same('marks',drawn,[['del',true],['add',false]]);
		command('close-tab');
		repo.set('gone.txt',{head:null,index:null});
		await repo.refresh();
		return seen;
	`)
	check("versions with the same text say so and lead on", `
		command('diff-blank');
		repo.set(F,{head:HEAD,index:HEAD});
		await editorDisk.write('/workspace/'+F,HEAD.replaceAll('\r\n','\n'));
		await repo.refresh();
		command('close-tab');
		(await csWait(()=>row(false))).click();
		return await until('page',()=>[!!page(),el('.cs-diff .cs-empty-hint')?.textContent],[true,'CRLF → LF'])||same('errors',fixtureErrors,[]);
	`)
}
