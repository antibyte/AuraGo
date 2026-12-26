package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// codeStudioRepositoryKit stands for a repository with the answers of the real server: three texts for each file (the last
// commit, the index, the disk) and the rule that the index only changes when it is the one somebody has seen.
const codeStudioRepositoryKit = `async()=>{
	const plain=window.fetch.bind(window), base='/api/code-studio/git/';
	const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
	const blob=text=>{let h=11;for(const c of text)h=(h*33+c.codePointAt(0))>>>0;return h.toString(16).padStart(8,'0').repeat(5);};
	const file=path=>repo.files[path]||(repo.files[path]={});
	window.repo={
		commit:'c'.repeat(40), files:{}, posts:[], blames:0, open:0, slow:0,
		set:(path,texts)=>Object.assign(file(path),texts),
		async changes(){
			const list=[];
			for(const [path,{head,index,conflict}] of Object.entries(repo.files)){
				if(conflict){list.push({path,index:conflict[0],worktree:conflict[1]});continue;}
				const disk=await editorDisk.read('/workspace/'+path);
				const change={path,index:index===head?' ':'M',worktree:disk===index?' ':disk===null?'D':'M'};
				if(change.index+change.worktree!=='  ')list.push(change);
			}
			return list;
		},
		refresh:async()=>{ed.command('git-refresh');await repo.idle();},
		// Nothing was asked for a while: also the look at Git that follows every action is done.
		async idle(){let quiet=0;await csWait(()=>{quiet=repo.open||csState().gitReview.busy?0:quiet+1;return quiet>12;});}
	};
	window.fetch=async(resource,options)=>{
		repo.open++;
		try{return await answerGit(resource,options);}finally{repo.open--;}
	};
	const answerGit=async(resource,options={})=>{
		const url=new URL(typeof resource==='string'?resource:resource.url,location.href);
		if(!url.pathname.startsWith(base))return plain(resource,options);
		const name=url.pathname.slice(base.length), query=url.searchParams, body=options.body?JSON.parse(options.body):null;
		if(body){
			repo.posts.push({name,...body});
			const {head,index,conflict}=file(body.path||(body.paths||[])[0]);
			if(name==='stage-content'){
				if(conflict)return json(409,{error:'x',code:'git_file_conflicted'});
				if(body.expected_blob!==blob(index))return json(409,{error:'x',code:'git_diff_changed'});
				file(body.path).index=body.content;
				return json(200,{status:'ok',path:body.path,blob:blob(body.content)});
			}
			if(name==='resolve'){
				const text=await editorDisk.read('/workspace/'+body.path);
				if(body.action==='mark'&&/^(<<<<<<<|>>>>>>>)/m.test(text))return json(409,{error:'x',code:'git_conflict_markers'});
				Object.assign(file(body.path),{conflict:'',index:text});
			}
			return json(200,{status:'ok'});
		}
		if(name==='repositories')return json(200,{status:'ok',repositories:[{path:'',branch:'main',head:repo.commit}],truncated:false});
		if(name==='status')return json(200,{status:'ok',is_repo:true,branch:'main',changes:await repo.changes(),log:[{hash:repo.commit,short:'ccccccc',author:'Ada',date:'2026-11-20T10:00:00+01:00',message:'Count'}],tracking:{remotes:[],upstream:'',ahead:0,behind:0}});
		if(name==='graph')return json(200,{status:'ok',commits:[],more:false});
		if(name==='stash')return json(200,{status:'ok',stashes:[]});
		const path=query.get('path'), {head,index,conflict}=path?file(path):{};
		if(name==='file'){
			if(repo.slow)await new Promise(resolve=>setTimeout(resolve,repo.slow));
			const ref=query.get('ref'), text=ref===':0'?(conflict?undefined:index):ref===':2'||ref===':3'?file(path)[ref]:head;
			const answer={status:'ok',path,ref,commit:/^:/.test(ref)?'':repo.commit,blob:'',index_blob:conflict||index===undefined?'':blob(index),mode:'100644',size:0,content:'',
				binary:false,truncated:false,missing:text===undefined,unchanged:false,submodule:false,conflicted:!!conflict};
			if(text===undefined)return json(200,answer);
			answer.blob=blob(text);
			return json(200,query.get('known')===answer.blob?{...answer,unchanged:true}:{...answer,size:text.length,content:text});
		}
		if(name==='blame'){
			repo.blames++;
			return json(200,{status:'ok',path,commit:repo.commit,missing:head===undefined,lines:(head||'').split('\n').map((_,i)=>({line:i+1,hash:repo.commit,short:'ccccccc',author:'Ada',date:'2026-11-20T10:00:00+01:00',summary:'Count from one'}))});
		}
		return json(200,{status:'ok'});
	};
	window.ch={
		view:()=>ed.current().focusedView||ed.current().view,
		text:()=>CodeStudioApp.editor.tabDoc(ed.current()).toString(),
		marks:view=>CodeStudioApp.editor.editorMarks((view||ed.current().view).state,'change').map(({line,toLine,tone,staged})=>line+(toLine>line?'-'+toLine:'')+tone+(staged?' staged':'')).join(),
		drawn:view=>[...(view||ed.current().view).dom.querySelectorAll('.cs-gutter-bar .cs-gutter-sign')].length,
		until:async(name,fn,want)=>{let got;await csWait(()=>JSON.stringify(got=fn())===JSON.stringify(want),9000).catch(()=>{});return ed.same(name,got,want);},
		sign:line=>{const y=ch.view().documentTop+ch.view().lineBlockAt(ch.view().state.doc.line(line).from).bottom-8;return ed.all('.cs-gutter-bar .cs-gutter-sign').find(sign=>{const r=sign.closest('.cm-gutterElement').getBoundingClientRect();return r.top<=y&&y<r.bottom;});},
		caret:line=>{ch.view().focus();ch.view().dispatch({selection:{anchor:ch.view().state.doc.line(line).to},userEvent:'select'});},
		old:()=>ed.all('.cs-peek-row > .cs-code-line').map(line=>line.textContent),
		act:name=>{const button=ed.el('.cs-peek-card [data-peek-action="'+name+'"]');if(!button||button.hidden)throw Error('no button '+name);button.click();}
	};
}`

// The file has the line ends of Windows and no break at its end: whatever is staged has to keep both.
const codeStudioCalcFile = `
	const F='calc.go', lines=(...list)=>list.join('\r\n');
	const HEAD=lines('package calc','','// gone','// One','func One() int { return 0 }','','// Two','func Two() int { return 2 }');
	const DISK=lines('package calc','','// One','func One() int { return 1 }','','// Two','func Two() int { return 2 }','// Three');
`

func TestCodeStudioChangesBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	page.MustEval(codeStudioRepositoryKit)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, codeStudioCalcFile+`const {view,text,marks,until,sign,caret,old,act}=ch;`+js)
	}
	click := func(js string) {
		t.Helper()
		at := page.MustEval(`()=>{const r=(` + js + `).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}`).Arr()
		page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
		page.Mouse.MustClick(proto.InputMouseButtonLeft)
	}
	check("the bars show what differs from the last commit", `
		repo.set(F,{head:HEAD,index:HEAD});
		await editorDisk.write('/workspace/'+F,DISK);
		await open(F);
		await repo.refresh();
		return await until('marks',()=>marks(),'3del,4mod,8add')||same('signs',ch.drawn(),3);
	`)
	check("they stay beside their lines while somebody types, and undo takes them back", `
		view().dispatch({changes:{from:0,insert:'// top\n'},userEvent:'input.type'});
		const typed=await until('typed',()=>marks(),'1add,4del,5mod,9add');
		command('undo');
		return typed||await until('undone',()=>marks(),'3del,4mod,8add')||same('modified',current().modified,false);
	`)
	click(`ch.sign(4)`)
	check("a click on the bar opens the old line in place", `
		return await until('old lines',old,['func One() int { return 0 }'])||same('numbers',el('.cs-peek-numbers').textContent.length,4);
	`)
	page.KeyActions().Press(input.AltLeft).Type(input.F5).MustDo()
	check("Alt+F5 goes on to the next change", `
		return await until('old lines',()=>[!!el('.cs-peek-card'),old().length,view().state.doc.lineAt(view().state.selection.main.head).number],[true,0,8]);
	`)
	page.KeyActions().Press(input.AltLeft).Press(input.ShiftLeft).Type(input.F5).MustDo()
	check("Shift+Alt+F5 goes back", `return until('old lines',old,['func One() int { return 0 }']);`)
	check("staging one change saves the file and puts exactly this change into the index", `
		const line=view().state.doc.line(4);
		view().dispatch({changes:{from:line.to-3,to:line.to-2,insert:'11'},userEvent:'input.type'});
		await csFrame();
		act('stage');
		const staged=await until('marks',()=>marks(),'3del,4mod staged,8add');
		return staged||same('index',repo.files[F].index,HEAD.replace('return 0','return 11'))||same('disk',await editorDisk.read('/workspace/'+F),DISK.replace('return 1 ','return 11 '))
			||same('requests',repo.posts.map(post=>post.name),['stage-content'])||same('last commit',repo.files[F].head,HEAD);
	`)
	check("unstaging it gives the index of before", `
		act('unstage');
		return await until('marks',()=>marks(),'3del,4mod,8add')||same('index',repo.files[F].index,HEAD);
	`)
	check("an index that somebody else has changed is not written over", `
		await repo.idle();
		repo.files[F].index=HEAD.replace('// gone','// kept');
		act('stage');
		await csWait(()=>document.querySelector('.cs-notice'));
		return same('index',repo.files[F].index,HEAD.replace('// gone','// kept'));
	`)
	check("discarding is one edit that undo takes back, and the disk stays as it is", `
		repo.files[F].index=HEAD;
		await repo.refresh();
		const before=text(), disk=await editorDisk.read('/workspace/'+F);
		await until('marks',()=>marks(),'3del,4mod,8add');
		caret(4);
		command('change-show');
		await until('old lines',old,['func One() int { return 0 }']);
		act('discard');
		const gone=await until('marks',()=>marks(),'3del,8add')||same('text',view().state.doc.line(4).text,'func One() int { return 0 }')||same('saved',[current().modified,await editorDisk.read('/workspace/'+F)],[true,disk]);
		command('undo');
		return gone||await until('undone',()=>marks(),'3del,4mod,8add')||same('text',[text(),current().modified],[before,false]);
	`)
	page.KeyActions().Type(input.Escape).MustDo()
	check("the author stands behind the line without being a part of it", `
		const before=text();
		caret(6);
		await csWait(()=>el('.cs-blame-line'));
		const shown=el('.cs-blame-line').textContent;
		if(!shown.startsWith('Ada')||!shown.includes('Count from one'))return 'the text is '+shown;
		const line=view().state.doc.line(6);
		if(text()!==before||line.text!=='// Two')return 'the text of the file is another one';
		caret(8);
		const fresh=await until('a new line',()=>/Ada/.test(el('.cs-blame-line')?.textContent||'Ada'),false);
		return fresh||same('requests for one commit',repo.blames,1);
	`)
	check("both have a switch that acts at once", `
		caret(6);
		await csWait(()=>el('.cs-blame-line'));
		command('change-marks');command('blame-line');
		const off=await until('off',()=>[marks(),ch.drawn(),!!el('.cs-blame-line')],['',0,false]);
		command('change-marks');command('blame-line');
		return off||await until('on',()=>[marks(),ch.drawn(),!!el('.cs-blame-line')],['3del,4mod,8add',3,true]);
	`)
	check("both editors of a split file have the marks, and the old lines stand in one", `
		command('splitEditor','right');
		await csFrame();
		const second=current().secondaryView;
		const both=await until('marks',()=>[marks(),marks(second),ch.drawn(second)],['3del,4mod,8add','3del,4mod,8add',3]);
		caret(4);
		command('change-show');
		await until('old lines',old,['func One() int { return 0 }']);
		command('splitEditor','right');
		return both;
	`)
	check("marks also come where Git is looked at more often than it answers", `
		const before=repo.files[F].index;
		repo.slow=900;
		repo.files[F].index=HEAD.replace('return 0','return 11');
		const looks=setInterval(()=>command('git-refresh'),350);
		const shown=await until('marks',()=>marks(),'3del,4mod staged,8add');
		clearInterval(looks);
		repo.slow=0;
		await repo.idle();
		repo.files[F].index=before;
		await repo.refresh();
		return shown||await until('marks',()=>marks(),'3del,4mod,8add');
	`)
	check("a commit takes the marks away", `
		await save();
		Object.assign(repo.files[F],{head:await editorDisk.read('/workspace/'+F),index:await editorDisk.read('/workspace/'+F)});
		repo.commit='d'.repeat(40);
		await repo.refresh();
		return await until('marks',()=>[marks(),!!el('.cs-peek-card')],['',false])||same('errors',fixtureErrors,[]);
	`)
}

func TestCodeStudioConflictsBrowser(t *testing.T) {
	page, _, kitCheck := newCodeStudioEditor(t)
	page.MustEval(codeStudioRepositoryKit)
	check := func(name, js string) {
		t.Helper()
		kitCheck(name, `
			const F='list.txt', block=(ours,theirs)=>'<<<<<<< HEAD\n'+ours+'\n=======\n'+theirs+'\n>>>>>>> topic\n';
			const first=block('one here','one there'), second=block('two here','two there'), BOTH='top\n'+first+'middle\n'+second+'end\n';
			const {text,until}=ch, bar=()=>el('.cs-conflict-bar'), rows=()=>all('.cs-conflict-row').length;
			const take=(row,name)=>all('.cs-conflict-row')[row].querySelector('[data-conflict-action="'+name+'"]').click();
			const mark=()=>bar().querySelector('[data-conflict-bar="mark"]');
		`+js)
	}
	check("the list of the Git view leads to the conflicts in the file", `
		repo.set(F,{conflict:'UU',head:'top\none here\nmiddle\ntwo here\nend\n',':2':'top\none here\nmiddle\ntwo here\nend\n',':3':'top\none there\nmiddle\ntwo there\nend\n'});
		await editorDisk.write('/workspace/'+F,BOTH);
		command('showView','git');
		await repo.refresh();
		(await csWait(()=>el('[data-git-file="'+F+'"]'))).click();
		const shown=await until('rows',()=>[!!bar(),rows()],[true,2]);
		return shown||same('coloured lines',all('.cm-line.is-ours').length+all('.cm-line.is-theirs').length>=8,true)||same('locked while something is left',mark().getAttribute('aria-disabled'),'true')
			||same('no bars beside the numbers',ch.marks(),'');
	`)
	check("one side is one edit, and undo and redo follow", `
		take(0,'theirs');
		const taken=await until('taken',()=>[text(),rows()],['top\none there\nmiddle\n'+second+'end\n',1]);
		command('undo');
		const undone=await until('undone',()=>[text(),rows()],[BOTH,2]);
		command('redo');
		return taken||undone||await until('again',rows,1)||same('nothing was told to Git',repo.posts,[]);
	`)
	check("the sides of a stash have names one knows", `
		const {ours,theirs}=csInner('conflictNames')({ours:{name:'Updated upstream'},theirs:{name:'Stashed changes'}},current());
		return same('names',[ours,theirs],[csState().gitBranch,'Stash']);
	`)
	check("both versions can be looked at side by side", `
		take(0,'compare');
		// Side by side, or below each other in a narrow window.
		const sides=await until('texts',()=>['two here','two there'].map(line=>(el('.cs-diff-body')?.textContent||'').includes(line)),[true,true])||same('names',all('.cs-diff-names > [data-side]').filter(csShown).length,2)
			||same('neither can be changed',current().diff.live,null);
		command('closeTab',csState().activeTabIndex,true);
		await csFrame();
		return sides||await until('back in the file',()=>[current().path.endsWith(F),rows()],[true,1]);
	`)
	check("a read-only desktop shows the conflicts and changes nothing", `
		const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
		const choices=()=>all('.cs-conflict-row [data-conflict-action]').filter(csShown).map(button=>button.dataset.conflictAction).filter(name=>['ours','theirs','both'].includes(name)).length;
		policy(true);
		const locked=await until('locked',()=>[rows(),choices(),!!mark()],[1,0,false]);
		policy(false);
		return locked||await until('open again',()=>[rows(),choices(),!!mark()],[1,3,true]);
	`)
	check("with nothing left the file is saved and Git hears of it", `
		take(0,'both');
		const solved=await until('solved',()=>[text(),rows(),mark().getAttribute('aria-disabled')],['top\none there\nmiddle\ntwo here\ntwo there\nend\n',0,null]);
		mark().click();
		const told=await until('requests',()=>repo.posts.map(({name,path,action})=>[name,path,action].join(' ')),['resolve '+F+' mark']);
		return solved||told||same('disk',await editorDisk.read('/workspace/'+F),'top\none there\nmiddle\ntwo here\ntwo there\nend\n')||await until('the bar is gone',()=>!!bar(),false)||same('errors',fixtureErrors,[]);
	`)
}
