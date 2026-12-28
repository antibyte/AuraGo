package ui

import (
	"testing"
	"time"
)

func TestCodeStudioTwoClosedDraftsBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	first := lab.page
	url := first.MustInfo().URL
	lab.open(0, codeStudioReadme)
	lab.keys("first edition ")
	lab.until("first saved draft", "(await ks.drafts()).length===1")
	second := first.Browser().MustPage().Timeout(120 * time.Second)
	lab.load(second, url)
	lab.ready(1)
	lab.open(0, codeStudioReadme)
	lab.keys("second edition ")
	lab.until("two separate saved drafts", "(await ks.drafts()).length===2")
	const recordIDs = "(await ks.draftRecords()).map(([record])=>record.id).sort().join(',')"
	ids := lab.page.MustEval("async()=>" + recordIDs).Str()
	reopened := first.Browser().MustPage().Timeout(120 * time.Second)
	lab.leave(first)
	lab.leave(second)
	lab.load(reopened, url)
	lab.ready(1)
	lab.until("restoration", "ks.tab(0,'/workspace/README.md')?.modified")
	lab.is("both independent copies survive", "(await ks.drafts()).length===2 && ks.text(0,'/workspace/README.md').includes('second edition')")
	lab.click("ks.docNotice(0).querySelector('[data-notice=recovery]')")
	lab.until("the other copy", "ks.dialog()?.querySelector('[data-recover=copy]')")
	lab.shot("recovery")
	lab.click("ks.dialog().querySelector('[data-recover=compare]')")
	lab.until("the first text next to the second", "ks.front(0).diff?.left.doc?.toString().includes('first edition') && ks.front(0).diff?.surface?.editors.b.state.doc.toString().includes('second edition')")
	lab.is("comparing keeps both original copies", "!ks.tab(0,'/workspace/README.md').draftSince && "+recordIDs+"==='"+ids+"'")
	lab.do("ks.command(0,'recovery')")
	lab.until("save the other copy", "ks.dialog()?.querySelector('[data-recover=copy]')")
	lab.click("ks.dialog().querySelector('[data-recover=copy]')")
	lab.untilDisk("local", "/workspace/README copy.md", "first edition # Orbit\n")
	lab.is("current edits stay open", "ks.text(0,'/workspace/README.md').startsWith('second edition')")
	lab.do("ks.command(0,'recovery')")
	lab.until("give up only one copy", "ks.dialog()?.querySelector('[data-recover=discard]')")
	lab.click("ks.dialog().querySelector('[data-recover=discard]')")
	lab.until("confirmation", "ks.dialog()?.querySelector('[data-confirm]')")
	lab.click("ks.dialog().querySelector('[data-confirm]')")
	lab.until("only the chosen version goes", "(await ks.drafts()).length===1 && (await ks.drafts())[0][1].startsWith('second edition')")
	lab.leave(reopened)
}

func TestCodeStudioDraftContentBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("kept ")
	lab.until("the safe copy", "(await ks.drafts()).length===1 && ks.root(0).querySelector('[data-recovery=backed]')")
	lab.do("const marker='-----BEGIN ' + 'PRIVATE KEY-----'; csInner('applyTabText')(ks.front(0),marker+'\\nexample marker only');csInner('flushDrafts')()")
	lab.until("recovery excluded", "ks.root(0).querySelector('[data-recovery=off]')")
	lab.is("the earlier safe copy stays", "(await ks.drafts()).length===1 && (await ks.drafts())[0][1].startsWith('kept ')")
	lab.is("no fallback record", "!Object.keys(localStorage).some(name=>name.startsWith('aurago.codeStudio.draftsLeft.'))")
	lab.do("csInner('applyTabText')(ks.front(0),'safe again')")
	lab.until("normal recovery resumes", "(await ks.drafts())[0][1]==='safe again'")
}

func TestCodeStudioDraftRenameQuotaBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("last durable ")
	lab.until("old key", "(await ks.drafts()).length===1")
	lab.do(`const put=IDBObjectStore.prototype.put;
        window.room=()=>{IDBObjectStore.prototype.put=put;};
        IDBObjectStore.prototype.put=function(...args){if(this.name==='texts')throw new DOMException('full','QuotaExceededError');return put.apply(this,args)};
        const tab=ks.front(0);tab.path='/workspace/renamed.md';csInner('writeTabDraft')(tab)`)
	lab.until("failed transaction", "csInner('draftTrouble')()==='full'")
	lab.is("no half-write or premature removal", "(await ks.draftRecords()).length===1 && (await ks.drafts())[0][0]==='/workspace/README.md'")
	lab.do("room();await csInner('storeWaitingDrafts')()")
	lab.until("only after commit", "(await ks.drafts()).length===1 && (await ks.drafts())[0][0]==='/workspace/renamed.md'")
}

func TestCodeStudioJsonPreservesTokensBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	const path = "/workspace/example.json"
	const source = `{"z":1,"id":9007199254740993,"flag":true,"flag":false,"179":3,"12":2,"n":1.20e-6}`
	lab.write("local", path, source)
	lab.open(0, path)
	lab.do("await ks.command(0,'format-document')")
	lab.until("formatted", "ks.text(0,'/workspace/example.json').includes('\\n')")
	lab.is("original tokens", "ks.text(0,'/workspace/example.json').replace(/\\s/g,'')==='"+source+"'")
	formatted := lab.page.MustEval("()=>ks.text(0,'/workspace/example.json')").Str()
	lab.do("csInner('updateEditorSettings')({formatOnSave:true});csInner('applyTabText')(ks.front(0),' " + source + "');await ks.command(0,'save')")
	lab.untilDisk("local", path, formatted)
}

func TestCodeStudioReplaceCoverageBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.do(`const tab=ks.front(0);csInner('applyTabText')(tab,'ab\n'.repeat(2001));ks.command(0,'search-replace');await csFrame();
        const form=csInner('searchForm')(); form.elements.q.value='ab'; form.elements.replace.value='cd';
        const s=ks.windows()[0];s.searchReplaceText='cd';
        await csInner('searchFiles')('ab',{scope:'/workspace',case:true,regex:false,whole:false,include:'',exclude:''},{same:false,quiet:false});`)
	lab.until("limited rows", "ks.windows()[0].searchResults.length===2000 && ks.windows()[0].searchTruncated")
	lab.is("no bulk edit", "ks.root(0).querySelector('[data-search-replace-all]').disabled && ks.root(0).querySelector('[data-replace-file-action]').disabled")
	lab.do("await csInner('projectReplaceAll')();await csInner('projectReplaceFile')(ks.front(0).path)")
	lab.is("no partial edit", "!ks.dialog() && ks.text(0,'/workspace/README.md')==='ab\\n'.repeat(2001)")
	lab.do("csInner('applyTabText')(ks.front(0),'ab'.repeat(5001));const s=ks.windows()[0];await csInner('searchFiles')('ab',s.searchOptions,{same:false,quiet:false})")
	lab.is("limited column count", "ks.windows()[0].searchTruncated && ks.root(0).querySelector('[data-search-replace-all]').disabled")
	lab.do(`csInner('applyTabText')(ks.front(0),'se käse\nkäse');
        const s=ks.windows()[0],form=csInner('searchForm')();
        form.elements.q.value='se';form.elements.whole.checked=true;
        await csInner('searchFiles')('se',{...s.searchOptions,whole:true},{same:false,quiet:false});`)
	lab.is("one whole word in the Unicode preview", `csInner('projectReplaceGroups')(csInner('projectReplaceJob')()).some(g=>g.path===ks.front(0).path && g.count===1 && g.rows.length===1 && g.rows[0].matches===1)`)
	lab.do("await csInner('projectReplaceFile')(ks.front(0).path)")
	lab.is("whole word replacement preserves both partial words", "ks.text(0,'/workspace/README.md')==='cd käse\\nkäse'")
}

func TestCodeStudioSyncDestinationBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.do(`const target=ks.windows()[0], before=window.fetch;
      target.containerInfo.network='bridge';
      const json=value=>Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
      const hash='1'.repeat(40);
      window.syncLog=[];
      window.fetch=(url,options)=>{
        const path=String(url).split('?')[0];
        if(path==='/api/code-studio/git/status'){
          const upstream=syncLog.length?'team/main':'origin/main';
          return json({status:'ok',is_repo:true,branch:'main',changes:[],log:[{hash}],tracking:{remotes:['origin','team'],upstream,outgoing:[{hash,message:"review this commit"}],ahead:1,behind:0}});
        }
        if(path==='/api/code-studio/git/sync'){
          const {action,remote,upstream}=JSON.parse(options.body);syncLog.push({action,remote,upstream});
          return json({status:'ok'});
        }
        return before(url,options);
      };
      await csInner('refreshGitStatus')();
      ks.command(0,'git-sync')`)
	lab.until("push question for origin/main", "ks.dialog()?.textContent.includes('origin/main')")
	lab.is("commit preview", "ks.dialog().textContent.includes('review this commit')")
	lab.shot("confirmed")
	lab.click("ks.dialog().querySelector('[data-confirm]')")
	lab.until("stopped with a new destination", "syncLog.length>0 && !ks.windows()[0].gitReview.syncing && ks.windows()[0].gitReview.note?.detail?.includes('team/main')")
	lab.is("fetch only", "syncLog.length===1 && syncLog[0].action==='fetch'")
	lab.do("ks.command(0,'git-sync')")
	lab.until("new consent", "ks.dialog()?.textContent.includes('team/main')")
	lab.click("ks.dialog().querySelector('[data-cancel]')")
	lab.is("cancel sends nothing", "syncLog.length===1")
	lab.do("ks.command(0,'git-sync')")
	lab.until("explicit confirmation", "ks.dialog()?.textContent.includes('team/main')")
	lab.click("ks.dialog().querySelector('[data-confirm]')")
	lab.until("one matching push", "syncLog.length===3 && syncLog[2].action==='push' && syncLog[2].upstream==='team/main'")
}

func TestCodeStudioRecoverySourcesBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.keys("not saved ")
	lab.until("local draft", "(await ks.drafts()).length===1")
	lab.do(`const before=window.fetch;
        const json=value=>Promise.resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
        window.fetch=(url,options)=>{
            const path=new URL(url,location.href);
            if(path.pathname==='/api/code-studio/history'&&path.searchParams.has('recovery')){
                const q=path.searchParams.get('recovery');
                return json({status:'ok',items:['checkpoint','history'].map(kind=>({kind,id:'entry',path:'/workspace/README.md',created_at:'2026-12-20T10:00:00Z',label:kind+' <note>'})).filter(item=>item.label.includes(q))});
            }
            if(path.pathname==='/api/code-studio/history/entry')return json({status:'ok',content:'an old version'});
            if(path.pathname==='/api/code-studio/checkpoints/entry')return json({status:'ok',kind:'changed',before:'before Aura',after:'after Aura'});
            return before(url,options);
        };`)
	for _, theme := range []string{"standard", "fruity", "amiga", "windows_xp"} {
		lab.do(`const settings=codeStudioTest.state.bootstrap.settings;
            settings['appearance.theme']='` + theme + `';settings['appearance.fruity_mode']='light';
            codeStudioTest.applyDesktopSettings();await codeStudioTest.loadIconManifest();await csFrame();
            ks.command(0,'recovery')`)
		lab.until("all sources in "+theme, "ks.dialog()?.querySelectorAll('[data-recovery-kind]').length===3")
		lab.is("the rows fit and labels stay text", "ks.dialog().scrollWidth<=ks.dialog().clientWidth+1 && !ks.dialog().querySelector('note') && ks.dialog().textContent.includes('<note>')")
		lab.shot(theme)
		lab.click("ks.dialog().querySelector('[data-cancel]')")
	}
	lab.do("ks.command(0,'recovery')")
	lab.until("entry point", "ks.dialog()?.querySelector('[data-recovery-kind=draft]')")
	lab.do("const input=ks.dialog().querySelector('input');input.value='history';input.dispatchEvent(new Event('input'))")
	lab.until("only history", "ks.dialog()?.querySelectorAll('[data-recovery-kind]').length===1 && ks.dialog().querySelector('[data-recovery-kind=history]')")
	lab.click("ks.dialog().querySelector('[data-recover=compare]')")
	lab.until("version against current text", "ks.front(0).diff?.left.doc?.toString()==='an old version' && ks.front(0).diff?.surface?.editors.b.state.doc.toString().startsWith('not saved ')")
	lab.do("ks.command(0,'recovery')")
	lab.until("checkpoint", "ks.dialog()?.querySelector('[data-recover=after]')")
	lab.click("ks.dialog().querySelector('[data-recover=after]')")
	lab.until("checkpoint comparison", "ks.front(0).diff?.left.doc?.toString()==='before Aura' && ks.front(0).diff?.right.doc?.toString()==='after Aura'")
	lab.is("original stays unsaved", "ks.text(0,'/workspace/README.md').startsWith('not saved ') && ks.tab(0,'/workspace/README.md').modified")
}

func TestCodeStudioSymbolCoverageBrowser(t *testing.T) {
	lab := newCodeStudioTextLab(t)
	lab.open(0, codeStudioReadme)
	lab.do(`await csInner('refreshProjectIndex')();
        const entry=csInner('projectIndex')();
        Object.assign(entry,{repositories:Array.from({length:9},(_,i)=>'place'+i),changed:false,partial:'',error:'',at:Date.now(),unreadable:null});
        const before=window.fetch;
        window.ninth=0;
        window.fetch=(url,options)=>{
            const path=new URL(url,location.href);
            if(path.pathname!=='/api/code-studio/search')return before(url,options);
            const last=path.searchParams.get('repo')==='place8';
            if(last)ninth++;
            return Promise.resolve(new Response(JSON.stringify({status:'ok',results:last?[{path:'/workspace/place8/ninth.go',line:1,preview:'func Ninth() {}'}]:[],truncated:false}),{headers:{'Content-Type':'application/json'}}));
        };
        await csInner('lookUpProjectSymbols')('Ni')`)
	lab.is("the ninth place was searched", "ninth===1 && csInner('knownProjectSymbols')('Ni').symbols.some(item=>item.name==='Ninth') && csInner('knownProjectSymbols')('Ni').complete")
	lab.do("await csInner('lookUpProjectSymbols')('Ni')")
	lab.is("no repeat of a complete search", "ninth===1")
}
