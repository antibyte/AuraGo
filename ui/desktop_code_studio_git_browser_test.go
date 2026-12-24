package ui

import "testing"

// TestDesktopCodeStudioGitWorkbenchBrowser drives source control against stubbed git endpoints: stage and unstage requests, a
// staged-only commit, the history in the bottom dock, a commit beside it and in a tab, and the authors beside the lines: the
// card of a line that leads into the commit tab, and names that stay beside their lines while somebody types.
func TestDesktopCodeStudioGitWorkbenchBrowser(t *testing.T) {
	page, _ := newCodeStudioBrowser(t)
	result, err := page.Eval(`async()=>{
        let step='boot';
        const fetchBefore=window.fetch,posts=[];
        try {
            await csWait(()=>csState()?.terminalSessions.length,20000);
            const app=CodeStudioApp,target=csState(),id=target.windowId,root=csRoot();
            const hash='0123456789abcdef0123456789abcdef01234567',zero='0000000000000000000000000000000000000000';
            const committed='package main\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("hello from code studio")\n}\n';
            const changes=[{path:'main.go',status:'M',staged:'true',index:'M',worktree:'M'},{path:'src/util/format.py',status:'??',staged:'false',index:'?',worktree:'?'}];
            const json=value=>Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
            window.fetch=(url,opts)=>{
                const path=String(url);
                if(opts&&opts.method==='POST'&&path.startsWith('/api/code-studio/git/'))posts.push({path,body:JSON.parse(opts.body||'{}')});
                if(path==='/api/code-studio/git/status')return json({status:'ok',is_repo:true,branch:'main',changes,log:[]});
                if(path.startsWith('/api/code-studio/git/graph?'))return json({status:'ok',more:false,commits:[{hash,parents:[],author:'Ada Lovelace',email:'ada@example.com',date:'2026-11-20T10:00:00+01:00',subject:'Add engine',refs:[{type:'branch',name:'main',current:true}]}]});
                if(path.startsWith('/api/code-studio/git/show?'))return json({status:'ok',hash,short:'0123456',author:'Ada Lovelace',email:'ada@example.com',date:'2026-11-20T10:00:00+01:00',subject:'Add engine',body:'Longer body',files:[{path:'main.go',status:'M'}],diff:'diff --git a/main.go b/main.go\n@@ -1 +1 @@\n-old\n+new\n',truncated:false});
                if(path.startsWith('/api/code-studio/git/file?')){
                    const query=new URLSearchParams(path.split('?')[1]);
                    // The second line is new since the last commit.
                    return json({status:'ok',path:query.get('path'),ref:query.get('ref'),commit:hash,blob:zero.replace(/^./,'b'),index_blob:zero.replace(/^./,'b'),mode:'100644',content:committed,size:committed.length});
                }
                if(path.startsWith('/api/code-studio/git/blame?'))return json({status:'ok',lines:committed.split('\n').slice(0,-1).map((_,index)=>({line:index+1,hash,short:'0123456',author:'Ada Lovelace',date:'2026-11-20T10:00:00+01:00',summary:'Add engine'}))});
                if(['/api/code-studio/git/stage','/api/code-studio/git/unstage','/api/code-studio/git/commit'].includes(path))return json({status:'ok',hash:'deadbee'});
                return fetchBefore(url,opts);
            };
            step='open panel';
            await app.openFile('/workspace/main.go',true,id);
            app.command('toggleGitPanel',[],id);
            await csWait(()=>root.querySelector('[data-git-section="staged"] [data-git-file="main.go"]')&&root.querySelector('[data-git-section="changes"] [data-git-file="main.go"]'));
            const bothGroups=!!root.querySelector('[data-git-section="changes"] [data-git-file="src/util/format.py"]')&&!root.querySelector('[data-git-select]');
            step='stage';
            root.querySelector('[data-git-section="changes"] [data-git-stage="src/util/format.py"]').click();
            await csWait(()=>posts.some(p=>p.path.endsWith('/git/stage'))&&!root.querySelector('[data-git-unstage="main.go"]').disabled);
            step='unstage';
            root.querySelector('[data-git-section="staged"] [data-git-unstage="main.go"]').click();
            await csWait(()=>posts.some(p=>p.path.endsWith('/git/unstage'))&&!root.querySelector('[data-git-commit]').disabled);
            const bodyOf=suffix=>JSON.stringify(posts.find(p=>p.path.endsWith(suffix)).body);
            const staging=bodyOf('/git/stage')==='{"paths":["src/util/format.py"]}'&&bodyOf('/git/unstage')==='{"paths":["main.go"]}';
            step='commit';
            const message=root.querySelector('[data-git-commit-msg]');message.value='Ship it';message.dispatchEvent(new Event('input'));
            root.querySelector('[data-git-commit]').click();
            await csWait(()=>posts.some(p=>p.path.endsWith('/git/commit')));
            const commitBody=posts.find(p=>p.path.endsWith('/git/commit')).body;
            const stagedOnly=commitBody.staged_only===true&&commitBody.add_all===false&&commitBody.message==='Ship it'&&!document.querySelector('.cs-modal-backdrop');
            step='history';
            app.command('showView',['git-history'],id);
            await csWait(()=>root.querySelector('[data-git-commit-hash]'));
            const history=root.querySelectorAll('[data-git-commit-hash]').length===1&&root.querySelector('[data-git-commit-hash] .cs-git-hash').textContent==='0123456';
            step='commit tab';
            root.querySelector('[data-git-commit-hash]').click();
            (await csWait(()=>root.querySelector('[data-git-details-files] [data-row]')&&root.querySelector('[data-git-detail="tab"]'))).click();
            await csWait(()=>root.querySelector('[data-git-commit-view] .cs-diff-line.added'));
            const view=root.querySelector('[data-git-commit-view]');
            const commitTab=target.openTabs[target.activeTabIndex].kind==='commit'&&view.textContent.includes('Add engine')&&view.textContent.includes('Longer body');
            const saved=JSON.parse(localStorage.getItem('aurago.codeStudio.workspaceSessions.v1')).local.openTabs;
            const commitIsVirtual=app.isVirtualTab(target.openTabs[target.activeTabIndex])&&saved.length===1&&saved[0]==='/workspace/main.go';
            step='blame';
            await app.openFile('/workspace/main.go',true,id);
            await app.command('toggleGitBlame',[],id);
            await csWait(()=>root.querySelectorAll('.cs-blame-gutter .cs-blame-entry.first').length>=2);
            const names=()=>[...root.querySelectorAll('.cs-blame-gutter .cs-blame-entry.first')].map(entry=>entry.textContent);
            const blame=names().length===3&&names()[0].includes('Ada Lovelace')&&names()[0].includes('0123456')&&names()[1]===t('codeStudio.gitNotCommitted')&&names()[2].includes('0123456');
            step='blame card';
            const press=element=>{
                const box=element.getBoundingClientRect(),at={bubbles:true,cancelable:true,clientX:box.left+box.width/2,clientY:box.top+box.height/2};
                element.dispatchEvent(new MouseEvent('click',at));
            };
            press(root.querySelector('.cs-blame-gutter .cs-blame-entry.first'));
            await csWait(()=>document.querySelector('.cs-blame-card .cs-btn'));
            const card=document.querySelector('.cs-blame-card').textContent.includes('Add engine');
            press(document.querySelector('.cs-blame-card .cs-btn'));
            await csWait(()=>target.openTabs[target.activeTabIndex]?.kind==='commit');
            step='blame while typing';
            await app.openFile('/workspace/main.go',true,id);
            const mainTab=target.openTabs.find(item=>item.path==='/workspace/main.go');
            await csWait(()=>mainTab.view&&names().length===3);
            mainTab.view.dispatch({changes:{from:0,insert:'// new\n'}});
            await csWait(()=>mainTab.modified&&names().length===4);
            const blameFollows=names()[0]===t('codeStudio.gitNotCommitted')&&names()[1].includes('0123456');
            await app.command('toggleGitBlame',[],id);
            await csWait(()=>!root.querySelector('.cs-blame-gutter'));
            return {bothGroups,staging,stagedOnly,history,commitTab,commitIsVirtual,blame,card,blameFollows,errors:fixtureErrors};
        } catch (err) {
            return {step,error:String(err&&err.message||err),errors:fixtureErrors};
        } finally {window.fetch=fetchBefore;}
    }`)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"bothGroups", "staging", "stagedOnly", "history", "commitTab", "commitIsVirtual", "blame", "card", "blameFollows"} {
		if !result.Value.Get(key).Bool() {
			t.Fatalf("Git workbench check %q failed: %s", key, result.Value.JSON("", "  "))
		}
	}
	if len(result.Value.Get("errors").Arr()) != 0 {
		t.Fatalf("browser errors: %s", result.Value.JSON("", "  "))
	}
}
