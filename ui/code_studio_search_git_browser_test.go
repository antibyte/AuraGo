package ui

import "testing"

// TestCodeStudioSearchAndGitBrowser drives the search view and source control where they have to hold what a stubbed answer
// alone does not show: a late answer never replaces a newer one, long lists draw only the rows in sight and keep their
// place, the commit button goes on with the push, a discard can be undone, and every request names the repository.
func TestCodeStudioSearchAndGitBrowser(t *testing.T) {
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

	step("open", `async()=>{
        await csWait(()=>csState()?.terminalSessions.length,20000);
        const before=window.fetch, hash='1'.repeat(40);
        const json=(value,status)=>new Response(JSON.stringify(value),{status:status||200,headers:{'Content-Type':'application/json'}});
        const change=(path,index,worktree)=>({path,index,worktree});
        window.lab={
            posts:[], searches:[], hold:null, restored:[],
            repositories:[{path:'',branch:'main',head:hash}],
            status:{'':{changes:[],ahead:0}},
            wait:(label,fn)=>csWait(fn).catch(()=>{throw Error('waited in vain for '+label);}),
            get:s=>csRoot().querySelector(s), all:s=>[...csRoot().querySelectorAll(s)], change,
            type(element,value){element.focus();element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));},
            idle:()=>csWait(()=>{const review=csState().gitReview;return !review.busy&&!review.moving&&!review.syncing;})
        };
        window.fetch=async(url,options)=>{
            const target=new URL(String(url),location.origin), path=target.pathname, query=target.searchParams;
            if(path==='/api/code-studio/search'){
                const q=query.get('q'), request={q,signal:options&&options.signal};
                lab.searches.push(request);
                if(lab.hold&&q===lab.hold.q)await lab.hold.gate;
                if(q==='blocked')return json({error:'desktop_scope_required',message:'Desktop API scope is required for this endpoint.'},403);
                if(q==='denied')return json({code:'permission_denied',error:'Permission denied: private folder.'},400);
                const unreadable=q.startsWith('partial')&&query.get('allow_partial')==='true';
                const oversized=q.endsWith('-wide')&&query.get('allow_partial')==='true';
                const count=q==='many'?1800:q==='empty'||q==='empty-wide'||q==='partial-none'||q==='partial-filtered'?0:3;
                return json({status:'ok',unreadable,oversized,truncated:oversized||q==='partial-cut'||q==='cut',results:Array.from({length:count},(_,i)=>({path:'/workspace/part-'+String(Math.floor(i/3)).padStart(4,'0')+'.txt',line:i+1,preview:'line '+i+' has '+q+' in it'}))});
            }
            if(path==='/api/code-studio/history')return json({status:'ok',enabled:true,versions:[]});
            if(path==='/api/code-studio/history/restore'){lab.restored.push(JSON.parse(options.body));return json({status:'ok'});}
            if(!path.startsWith('/api/code-studio/git/'))return before(url,options);
            const name=path.slice('/api/code-studio/git/'.length);
            const body=options&&options.method==='POST'?JSON.parse(options.body||'{}'):null;
            const repo=query.get('repo')||'', state=lab.status[repo];
            if(body){
                lab.posts.push({name,repo,body});
                const moved=new Set(body.paths||[]);
                if(name==='stage')state.changes=state.changes.map(item=>moved.has(item.path)?{...item,index:item.index==='?'?'A':'M',worktree:' '}:item);
                if(name==='commit'){state.changes=[];state.ahead++;return json({status:'ok',hash});}
                if(name==='sync'&&body.action==='push')state.ahead=0;
                if(name==='discard'){
                    state.changes=state.changes.filter(item=>!moved.has(item.path));
                    return json({status:'ok',kept:[...moved].map(item=>({path:'/workspace/'+item,id:'version-'+item,sha:''})),not_kept:{count:0,paths:[]}});
                }
                return json({status:'ok'});
            }
            if(name==='repositories')return json({status:'ok',repositories:lab.repositories,truncated:false});
            if(name==='status')return json({status:'ok',is_repo:true,branch:repo||'main',changes:state.changes,log:[{hash,short:'1111111',author:'Ada',date:'2026-11-20T10:00:00+01:00',message:'Add engine'}],
                tracking:{remotes:['origin'],upstream:'origin/'+(repo||'main'),ahead:state.ahead,behind:0}});
            if(name==='graph')return json({status:'ok',commits:[],more:false});
            if(name==='stash')return json({status:'ok',stashes:[]});
            if(name==='diff')return json({status:'ok',diff:'',truncated:false});
            return json({status:'ok'});
        };
        csState().containerInfo.network='bridge';
        return {ok:true};
    }`)

	step("typing searches, and a late answer changes nothing", `async()=>{
        CodeStudioApp.command('showView',['search'],csState().windowId);
        const field=lab.get('[data-search-form]').elements.q;
        let open;
        lab.hold={q:'first',gate:new Promise(resolve=>open=resolve)};
        lab.type(field,'first');
        await csWait(()=>lab.searches.some(item=>item.q==='first'));
        lab.type(field,'second');
        await csWait(()=>csState().searchQuery==='second'&&lab.all('.cs-search-result').length===3);
        const aborted=lab.searches.find(item=>item.q==='first').signal.aborted;
        open();
        await new Promise(resolve=>setTimeout(resolve,150));
        const marks=lab.all('.cs-search-result mark').map(item=>item.textContent);
        return {ok:aborted&&csState().searchQuery==='second'&&marks.length===3&&marks.every(text=>text==='second')&&lab.all('.cs-search-file').length===1&&document.activeElement===field,
            aborted,query:csState().searchQuery,marks};
    }`)

	step("search permission errors name the prerequisite, and empty results stay distinct", `async()=>{
        const field=lab.get('[data-search-form]').elements.q;
        lab.type(field,'blocked');
        await lab.wait('search permission refusal',()=>csState().searchQuery==='blocked'&&csState().searchError);
        const denied=lab.get('[data-search-note]').textContent;
        const noBlindRetry=!lab.get('[data-search-note]').querySelector('[data-search-step="retry"]');
        const normalizedCode=csState().searchError.code==='desktop_scope_required';
        lab.type(field,'empty');
        await lab.wait('successful empty search',()=>csState().searchQuery==='empty'&&!csState().searchError&&csState().searchPerformed);
        const empty=lab.get('[data-search-note]').textContent;
        return {ok:/desktop:read/.test(denied)&&/AuraGo/i.test(denied)&&denied.length>80&&noBlindRetry&&normalizedCode&&empty.length>0&&csState().searchResults.length===0&&!csState().searchError&&!/desktop:read/.test(empty),denied,empty,noBlindRetry,normalizedCode};
    }`)

	step("readable matches survive unreadable children without enabling bulk edits", `async()=>{
        const field=lab.get('[data-search-form]').elements.q;
        const show=async q=>{lab.type(field,q);await lab.wait(q,()=>csState().searchQuery===q&&csState().searchPerformed);};
        const note=()=>lab.get('[data-search-note]').textContent;
        const summary=()=>lab.get('[data-search-summary]').textContent;
        const form=lab.get('[data-search-form]');
        form.elements.regex.checked=true;
        await show('denied');
        const denied=note();
        form.elements.regex.checked=false;
        await show('partial-none');
        const noHits=note(), distinct=noHits!==denied&&!csState().searchError&&csState().searchUnreadable;
        form.elements.include.value='*.a,*.b,*.c,*.d,*.e,*.f,*.g,*.h,*.i';
        await show('partial-filtered');
        const limited=note(), combined=limited!==noHits&&csState().searchTruncated&&csState().searchUnreadable&&/account|Konto/i.test(limited);
        form.elements.include.value='';
        await show('cut');
        const cut=summary(), incomplete=csState().searchTruncated&&!csState().searchUnreadable&&/\b3\b/.test(cut)&&/Incomplete search|Suche unvollständig/i.test(cut);
        await show('partial-cut');
        const mixed=summary();
        await show('partial');
        await lab.wait('readable search rows',()=>lab.all('.cs-search-result mark').length===3);
        const partial=summary(), visible=csState().searchResults.length===3;
        lab.get('[data-search-replace-toggle]').click();
        const blocked=csState().searchTruncated&&lab.get('[data-search-replace-all]').disabled
            &&lab.get('[data-replace-file-action]').disabled;
        lab.get('[data-search-replace-toggle]').click();
        lab.get('.cs-search-file [data-search-dismiss]').click();
        const hidden=note(), removed=!csState().searchResults.length&&hidden!==noHits&&!!lab.get('[data-search-step="restore"]');
        if(removed)lab.get('[data-search-step="restore"]').click();
        if(removed)await lab.wait('dismissed rows restored',()=>csState().searchResults.length===3);
        await show('empty');
        const clear=!csState().searchUnreadable&&!csState().searchTruncated&&!summary()&&note()!==noHits;
        return {ok:!denied.includes('private folder')&&!denied.includes('desktop:read')&&/account|Konto/i.test(denied)
                &&distinct&&/readable files|lesbaren Dateien/i.test(noHits)&&/readable files|lesbare Dateien/i.test(partial)&&visible&&blocked&&clear
                &&incomplete&&combined&&mixed!==partial&&/readable files|lesbare Dateien/i.test(mixed)&&removed,
            denied,noHits,partial,visible,blocked,clear,limited,mixed,cut,hidden,removed};
    }`)
	step("oversized hits stay separate from unreadable paths and complete matches", `async()=>{
        const field=lab.get('[data-search-form]').elements.q;
        const show=async q=>{lab.type(field,q);await lab.wait(q,()=>csState().searchQuery===q&&csState().searchPerformed);};
        const size=text=>/size limit|Größenlimit/i.test(text);
        const summary=()=>lab.get('[data-search-summary]').textContent;
        await show('empty-wide');
        const empty=lab.get('[data-search-note]').textContent;
        if(!size(empty)||!csState().searchTruncated||csState().searchUnreadable)return {ok:false,empty};
        await show('partial-wide');
        await lab.wait('remaining complete rows',()=>lab.all('.cs-search-result mark').length===3);
        const mixed=summary();
        lab.get('[data-search-replace-toggle]').click();
        const blocked=lab.get('[data-search-replace-all]').disabled&&lab.get('[data-replace-file-action]').disabled;
        lab.get('[data-search-replace-toggle]').click();
        await show('cut');
        const cut=summary();
        await show('empty');
        return {ok:size(mixed)&&/readable files|lesbare Dateien/i.test(mixed)&&mixed.includes('3')&&blocked
            &&!size(cut)&&!size(lab.get('[data-search-note]').textContent)&&!csState().searchTruncated,empty,mixed,blocked,cut};
    }`)

	// 1800 hits in 600 files are 2400 rows.
	step("a long result list draws only what is in sight", `async()=>{
        lab.type(lab.get('[data-search-form]').elements.q,'many');
        await csWait(()=>csState().searchQuery==='many');
        const scroller=lab.get('[data-search-results]'), drawn=lab.all('.cs-search-list .cs-row').length;
        scroller.scrollTop=scroller.scrollHeight/2;
        await csFrame();await csFrame();
        const middle=lab.all('.cs-search-list .cs-row'), box=scroller.getBoundingClientRect();
        const seen=middle.filter(row=>{const r=row.getBoundingClientRect();return r.bottom>box.top&&r.top<box.bottom;}).length;
        return {ok:drawn>5&&drawn<150&&middle.length<150&&seen>5&&scroller.scrollHeight>2400*18,drawn,middle:middle.length,seen,height:scroller.scrollHeight};
    }`)

	step("5000 changed files", `async()=>{
        lab.status[''].changes=Array.from({length:5000},(_,i)=>lab.change('data/record-'+String(i).padStart(4,'0')+'.json','?','?'));
        CodeStudioApp.command('showView',['git'],csState().windowId);
        await csWait(()=>csState().gitChanges.length===5000&&lab.all('[data-git-file]').length>5,20000);
        const scroller=lab.get('[data-git-lists]'), drawn=lab.all('[data-git-file]').length;
        scroller.scrollTop=30000;
        await csFrame();await csFrame();
        const first=()=>{const top=scroller.getBoundingClientRect().top+40;return lab.all('[data-git-file]').find(row=>row.getBoundingClientRect().top>=top).dataset.gitFile;};
        const place=first(), middle=lab.all('[data-git-file]').length;
        CodeStudioApp.command('git-refresh',[],csState().windowId);
        await lab.idle();await new Promise(resolve=>setTimeout(resolve,300));
        const kept=first()===place&&Math.abs(scroller.scrollTop-30000)<2;
        const label=lab.get('[data-git-commit]').textContent;
        lab.get('[data-git-section="changes"] [data-git-stage-all]').click();
        // The rows change their list before Git has answered.
        const once=!lab.posts.length||csState().gitReview.moving?csState().gitChanges.every(item=>item.index!=='?'):false;
        await lab.idle();
        const paths=lab.posts.filter(post=>post.name==='stage').flatMap(post=>post.body.paths);
        const staged=lab.all('[data-git-section="staged"] [data-git-file]').length;
        return {ok:drawn<150&&middle<150&&staged<150&&staged>5&&kept&&once&&/5.?000/.test(label)&&new Set(paths).size===5000&&Math.max(...lab.posts.map(post=>post.body.paths.length))<=1000,
            drawn,middle,staged,kept,once,label,paths:paths.length};
    }`)

	step("commit, then the same button pushes, but not with the second click of a double click", `async()=>{
        lab.status[''].changes=[lab.change('main.go','M',' '),lab.change('README.md',' ','M')];
        CodeStudioApp.command('git-refresh',[],csState().windowId);
        await csWait(()=>csState().gitChanges.length===2);
        const button=lab.get('[data-git-commit]'), message=lab.get('[data-git-commit-msg]');
        button.click();
        const asked=message.getAttribute('aria-invalid')==='true'&&!lab.posts.some(post=>post.name==='commit');
        lab.type(message,'Ship it');
        button.click();
        await csWait(()=>lab.posts.some(post=>post.name==='commit'));
        await lab.idle();
        const push=button.textContent;
        button.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:2}));
        await csFrame();
        const quiet=!document.querySelector('.cs-modal')&&message.value==='';
        button.click();
        const confirm=await csWait(()=>document.querySelector('.cs-modal [data-confirm]'));
        const names=document.querySelector('.cs-modal').textContent.includes('origin/main');
        confirm.click();
        await csWait(()=>lab.posts.some(post=>post.name==='sync'));
        await lab.idle();
        const last=lab.posts.filter(post=>post.name==='sync').pop().body;
        await csWait(()=>button.disabled);
        return {ok:asked&&/1/.test(push)&&quiet&&names&&last.action==='push'&&last.upstream==='origin/main',asked,push,quiet,names,last};
    }`)

	step("discard asks, and undo brings the file back", `async()=>{
        lab.status[''].changes=[lab.change('main.go',' ','M')];
        CodeStudioApp.command('git-refresh',[],csState().windowId);
        const discard=await csWait(()=>lab.get('[data-git-file="main.go"] [data-git-discard]'));
        discard.click();
        const confirm=await csWait(()=>document.querySelector('.cs-modal [data-confirm]'));
        const named=document.querySelector('.cs-modal').textContent.includes('main.go')&&!lab.posts.some(post=>post.name==='discard');
        confirm.click();
        const undo=await csWait(()=>lab.get('[data-notice-action="undo"]'));
        const gone=!lab.get('[data-git-file="main.go"]');
        undo.click();
        await csWait(()=>lab.restored.length);
        return {ok:named&&gone&&lab.restored[0].id==='version-main.go'&&!CodeStudioApp.state.removals.length,named,gone,restored:lab.restored};
    }`)

	step("two repositories: a picker, a draft for each, and requests that name theirs", `async()=>{
        lab.repositories=[{path:'',branch:'main',head:''},{path:'src',branch:'src',head:''}];
        lab.status[''].changes=[lab.change('main.go',' ','M')];
        lab.status.src={changes:[lab.change('app.js',' ','M')],ahead:0};
        csState().gitReview.found.loaded=0;
        CodeStudioApp.command('git-refresh',[],csState().windowId);
        await lab.wait('the picker',()=>lab.get('[data-git-repository]'));
        lab.type(lab.get('[data-git-commit-msg]'),'For the root');
        // Something was just done here, and its notice still offers the way back: the view stays. Later it follows an opened file.
        csState().gitReview.acted=Date.now();
        await CodeStudioApp.openFile('/workspace/src/app.js');await csFrame();
        const stays=csState().gitRepository==='';
        csState().gitReview.acted=0;
        await CodeStudioApp.openFile('/workspace/src/app.js');
        await lab.wait('the repository of the open file',()=>csState().gitRepository==='src'&&lab.get('[data-git-file="app.js"]'));
        const own=lab.get('[data-git-commit-msg]').value==='';
        lab.get('[data-git-file="app.js"] [data-git-stage]').click();
        await lab.wait('a request that names the repository',()=>lab.posts.some(post=>post.name==='stage'&&post.repo==='src'));
        await lab.idle();
        lab.get('[data-git-repository]').click();
        const entries=[...document.querySelectorAll('.cs-menu-item')];
        entries[0].click();
        await lab.wait('the chosen repository',()=>csState().gitRepository===''&&lab.get('[data-git-file="main.go"]'));
        const draft=lab.get('[data-git-commit-msg]').value;
        return {ok:stays&&own&&entries.length===2&&draft==='For the root',stays,own,entries:entries.length,draft};
    }`)

	// The file of a new project is opened before anybody knows that the project has a repository.
	step("a repository that is found late: the view turns to it when its file is in front, and only once", `async()=>{
        const look=async()=>{const {found}=csState().gitReview;csInner('lookForGitRepositories')();await lab.wait('the list',()=>found.loaded);await lab.idle();};
        await CodeStudioApp.openFile('/workspace/src/app.js');
        lab.repositories=[{path:'',branch:'main',head:''}];
        await look();
        const before=csState().gitRepository;
        lab.repositories=[{path:'',branch:'main',head:''},{path:'src',branch:'src',head:''}];
        await look();
        const late=csState().gitRepository;
        csInner('selectGitRepository')('');
        await look();
        return {ok:before===''&&late==='src'&&csState().gitRepository==='',before,late,after:csState().gitRepository};
    }`)

	step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
