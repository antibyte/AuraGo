package ui

import (
	"os"
	"path/filepath"
	"testing"
)

// Drive the bundled workbench with changing snapshots and delayed responses.
// Git itself is exercised by the server integration tests with local remotes.
func TestDesktopCodeStudioGitReviewBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	snapshot := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, name+".png"), page.MustScreenshot(), 0644); err != nil {
				t.Fatal(err)
			}
		}
	}
	result, err := page.Eval(`async()=>{
        await csWait(()=>csState()?.terminalSessions.length,20000);
        const app=CodeStudioApp, target=csState(), root=csRoot(), id=target.windowId;
        const hash='1'.repeat(40), posts=[], before=window.fetch;
        const changes=[{path:'main.go',index:'M',worktree:'M'},{path:'images/icon.png',status:'??'},
            {path:'src/util/format.py',index:'U',worktree:'U'},{path:'new.go',index:'R',worktree:' ',original_path:'old.go'}];
        const diff='diff --git a/main.go b/main.go\nindex 0123456..abcdef0 100644\n--- a/main.go\n+++ b/main.go\n@@ -1,2 +1,2 @@\n package main\n---old\n+++new\n@@ -23 +23 @@ func main()\n-previous()\n+updated()\n';
        const json=value=>Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
        target.containerInfo.network='bridge';
        // What is staged of main.go differs from the file in two places.
        const staged=(await app.api.file('/workspace/main.go')).content.replace('package main','package old').replace(/\tfmt\..*/,'\tprevious()');
        window.gitFixture={posts,changes,hash,root,target,staged,blob:'2'.repeat(40)};
        window.fetch=(url,options)=>{
            const path=String(url);
            if(!path.startsWith('/api/code-studio/git/'))return before(url,options);
            if(options?.method==='POST'){
                posts.push({path,body:JSON.parse(options.body)});
                if(path.endsWith('/stage-content'))return new Promise(resolve=>gitFixture.finish=()=>{
                    Object.assign(gitFixture,{staged:posts.at(-1).body.content,blob:'3'.repeat(40)});
                    resolve(json({status:'ok',path:'main.go',blob:gitFixture.blob}));
                });
                if(path.endsWith('/resolve'))changes.splice(2,1);
                if(path.endsWith('/commit'))return new Promise(resolve=>gitFixture.committed=()=>resolve(json({status:'ok',hash})));
                return json({status:'ok'});
            }
            if(path.endsWith('/status')){
                const status={is_repo:true,branch:'feature/git',changes,log:[{hash}],tracking:{remotes:['origin','backup'],upstream:'origin/feature/git',ahead:3,behind:1}};
                if(gitFixture.holdStatus)return new Promise(resolve=>gitFixture.refreshed=()=>resolve(json(status)));
                return json(status);
            }
            if(path.includes('/graph?')){
                const query=new URL(path,location.origin).searchParams.get('q')||'';
                const commits=[{hash,author:'Ada',subject:'Update formatter',refs:[]},{hash:'b'.repeat(40),author:'Kim',subject:'Add tests',refs:[]}];
                const found=commits.filter(commit=>commit.author.toLowerCase().includes(query)).map(commit=>({parents:[],email:'',date:'2026-11-20T10:00:00Z',...commit}));
                return json({status:'ok',commits:found,head:hash,branch:'feature/git',default_hash:hash,revision:'1',more:false,next_skip:found.length,refs_truncated:false});
            }
            if(path.includes('/diff?'))return json({diff});
            if(path.includes('/file?')){
                const {searchParams:query}=new URL(path,location.origin), found=query.get('path')==='main.go', content=found?gitFixture.staged:'';
                return json({status:'ok',path:query.get('path'),ref:query.get('ref'),commit:hash,blob:found?gitFixture.blob:'',index_blob:found?gitFixture.blob:'',mode:'100644',size:content.length,content,
                    binary:false,truncated:false,missing:!found,unchanged:false,submodule:false,conflicted:false});
            }
            if(path.includes('/stash?'))return json({diff});
            if(path.endsWith('/stash'))return json({stashes:[{hash,short:'1111111',message:'Work in progress'}]});
            return before(url,options);
        };
        await app.openFile('/workspace/main.go',true,id);
        app.command('toggleGitPanel',[],id);
        app.command('showView',['git-history'],id);
        await csWait(()=>root.querySelector('[data-git-resolve]')&&root.querySelectorAll('[data-git-commit-hash]').length===2);
        root.querySelector('[data-git-section="changes"] [data-git-file="main.go"]').click();
        await csWait(()=>root.querySelectorAll('.cs-diff [data-diff-act="stage"]').length===2);
        return {counts:root.querySelector('[data-view-action="git-sync"]').textContent.includes('↑3 ↓1'),
            conflict:root.querySelector('[data-git-commit]').disabled&&!root.querySelector('[data-git-discard="src/util/format.py"]'),
            lines:root.querySelectorAll('.cs-diff .cs-diff-add').length===2&&root.querySelector('.cs-diff-stats').textContent==='+2−2',
            marker:!!root.querySelector('[data-file-path="/workspace/main.go"] [data-git-marker]'), errors:fixtureErrors};
    }`)
	if err != nil {
		t.Fatalf("opening review: %v, errors=%s", err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`))
	}
	snapshot("git-review")
	for _, key := range []string{"counts", "conflict", "lines", "marker"} {
		if !result.Value.Get(key).Bool() {
			t.Fatalf("%s: %s", key, result.Value.JSON("", "  "))
		}
	}
	result, err = page.Eval(`async()=>{
        const {root,posts,target,hash}=gitFixture,app=CodeStudioApp,id=target.windowId;
        const get=s=>root.querySelector(s), click=s=>get(s).click();
        const type=(s,value)=>{const input=get(s);input.focus();input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));};
        const policy=readonly=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly}}));
        const check=(condition,step)=>{if(!condition)throw Error(step)};
        const stage=()=>[...root.querySelectorAll('.cs-diff [data-diff-act="stage"]')], locked=()=>stage()[0].getAttribute('aria-disabled')==='true';
        get('.cs-diff .cm-content').focus();
        click('[data-diff-do="next"]');
        check(get('.cs-diff-place').textContent==='2/2','the way to the next change');
        policy(true);
        await csWait(locked);
        check(get('[data-view-action="git-sync"]').disabled,'read-only controls');
        policy(false);
        await csWait(()=>!locked());
        check(get('[data-git-commit]').disabled,'conflicts still block commits');
        stage()[1].click();stage()[1].click();
        await csWait(()=>gitFixture.finish);
        const {body}=posts[0], disk=(await app.api.file('/workspace/main.go')).content;
        check(posts.length===1&&body.path==='main.go'&&body.expected_blob==='2'.repeat(40)&&body.content===disk.replace('package main','package old'),'one change, bound to the index that was shown');
        gitFixture.holdStatus=true;
        gitFixture.finish();
        await csWait(()=>gitFixture.refreshed);
        check(get('[data-git-unstage]').disabled,'hold write controls until fresh status');
        gitFixture.holdStatus=false;
        gitFixture.refreshed();
        await csWait(()=>!target.gitReview.busy&&stage().length===1);
        check(posts.length===1,'a second press is not a second request');
        app.command('git-filter',[],id);
        type('[data-git-filter]','ICON');
        check([...root.querySelectorAll('[data-git-file]')].map(row=>row.dataset.gitFile).join()==='images/icon.png','path filter');
        type('[data-git-filter]','');
        get('[data-view-action="history-search"]').click();
        type('[data-git-history-filter]','kim');
        await csWait(()=>root.querySelectorAll('[data-git-commit-hash]').length===1);
        type('[data-git-history-filter]','');
        await csWait(()=>root.querySelectorAll('[data-git-commit-hash]').length===2);
        click('[data-git-unstage="new.go"]');
        await csWait(()=>!target.gitReview.busy);
        check(posts.at(-1).body.paths.join(',')==='new.go,old.go','rename pair');
        // The first entry marks the file as resolved. The server refuses that while the file still has marks, so nobody is asked.
        click('[data-git-resolve]');
        (await csWait(()=>document.querySelector('.cs-menu-item'))).click();
        await csWait(()=>!get('[data-git-commit]').disabled&&!target.gitReview.busy);
        const resolve=posts.find(post=>post.path.endsWith('/resolve')).body;
        check(resolve.action==='mark'&&resolve.path==='src/util/format.py','resolved with the right file');
        app.command('git-push',[],id);
        await csWait(()=>document.querySelector('.cs-modal'));
        check(document.querySelector('.cs-modal').textContent.includes('origin/feature/git'),'push confirmation');
        document.querySelector('[data-cancel]').click();
        await csFrame();
        check(!posts.some(post=>post.path.endsWith('/sync')),'cancelled push');
        app.command('git-push',[],id);
        await csWait(()=>document.querySelector('.cs-modal'));
        document.querySelector('[data-confirm]').click();
        await csWait(()=>posts.some(post=>post.path.endsWith('/sync'))&&!target.gitReview.busy&&!target.gitReview.syncing);
        const sync=posts.find(post=>post.path.endsWith('/sync')).body;
        check(sync.action==='push'&&sync.head===hash&&sync.remote==='origin'&&sync.upstream==='origin/feature/git','explicit sync');
        click('[data-git-section="stash"] [data-git-section-toggle]');
        await csWait(()=>get('[data-git-stash-view]'));
        click('[data-git-stash-view]');
        await csWait(()=>get('.cs-diff-line.added'));
        check(!get('[data-diff-act]')&&get('[data-git-stash-apply]').disabled,'stash preview');
        type('[data-git-commit-msg]','First');
        csKey(get('[data-git-commit-msg]'),{key:'Enter',ctrlKey:true});
        await csWait(()=>gitFixture.committed);
        type('[data-git-commit-msg]','Next draft');
        gitFixture.committed();
        await csWait(()=>!target.gitReview.busy);
        check(get('[data-git-commit-msg]').value==='Next draft','later draft');
        return fixtureErrors;
    }`)
	if err != nil || len(result.Value.Arr()) != 0 {
		t.Fatalf("review actions: %v, result=%v, browser errors=%s", err, result, page.MustEval(`()=>JSON.stringify(fixtureErrors)`))
	}
	page.MustSetViewport(390, 844, 1, true)
	narrow := page.MustEval(`async()=>{
        const {root}=gitFixture;
        root.style.width='min(100%, 358px)';root.style.maxWidth='358px';root.style.minWidth='0';
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        // Docks that would lie above the editor close when the window gets narrow.
        CodeStudioApp.command('showView',['git'],gitFixture.target.windowId);
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const panel=root.querySelector('[data-git-panel]');
        return {width:root.clientWidth,panel:panel.clientWidth,overflow:panel.scrollWidth-panel.clientWidth,
            right:panel.getBoundingClientRect().right,inside:panel.getBoundingClientRect().right<=root.getBoundingClientRect().right+1};
    }`)
	snapshot("git-review-portrait")
	// 358 px less the rail, the gaps and the strip beside the dock that closes it.
	if narrow.Get("width").Int() > 390 || narrow.Get("panel").Int() < 276 || narrow.Get("overflow").Int() > 2 || !narrow.Get("inside").Bool() || narrow.Get("right").Num() > 390 {
		t.Fatalf("narrow review: %s", narrow.JSON("", ""))
	}
	diff := page.MustEval(`async()=>{
        const {root}=gitFixture;
        root.querySelector('[data-git-section="changes"] [data-git-file="main.go"]').click();
        await csWait(()=>root.querySelector('.cs-diff [data-diff-act]'));
        const back=root.querySelector('.cs-diff [data-git-back]'),view=root.querySelector('.cs-diff');
        return {panel:csShown(csView('git'))?'visible':'hidden',back:back.offsetWidth,width:view.clientWidth,right:view.getBoundingClientRect().right};
    }`)
	snapshot("git-diff-portrait")
	if diff.Get("panel").Str() != "hidden" || diff.Get("back").Int() == 0 || diff.Get("width").Int() < 300 || diff.Get("right").Num() > 390 {
		t.Fatalf("diff must use the full narrow pane and offer a way back: %s", diff.JSON("", ""))
	}
	if !page.MustEval(`()=>{const {root}=gitFixture;root.querySelector('[data-git-back]').click();return csShown(csView('git'))}`).Bool() {
		t.Fatal("Git panel did not reopen")
	}
}
