package server

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"aurago/internal/kaggle"
	"aurago/ui"
)

func TestKaggleDesktopRegressionBrowser(t *testing.T) {
	browser := personalRadioBrowser(t)
	words, _ := ui.Content.ReadFile("lang/kaggle/de.json")
	mux := http.NewServeMux()
	mux.HandleFunc("/catalog", func(w http.ResponseWriter, r *http.Request) {
		kaggleJSON(w, 200, map[string]any{"operations": kaggle.Catalog(), "definitions": kaggle.Definitions()})
	})
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-kaggle.css"><style>body{margin:0}.host{height:760px;width:940px}</style><body data-theme="standard"><div class="host" id="app"></div><script src="/js/desktop/apps/kaggle.js"></script><script src="/js/desktop/apps/kaggle-notebook.js"></script><script>
  window.I18N=%s;
  window.calls=[];window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  window.streams=[];window.EventSource=class extends EventTarget{constructor(url){super();this.url=url;streams.push(this)}close(){}};
  const real=window.fetch;
  window.fetch=async(path,init={})=>{
   const body=init.body && JSON.parse(init.body);calls.push({path,body});
   if(path.endsWith('/capabilities'))return real('/catalog');
   if(path.endsWith('/projects'))return Response.json([{title:'Work',id:'p'}]);
   if(path.endsWith('/p/files'))return Response.json([{name:'check.ipynb',size:45,stamp:'one'}]);
   if(path.endsWith('/notebooks/check.ipynb'))return Response.json({content:{nbformat:4,cells:[],metadata:{}},revision:'v1'});
   if(path.endsWith('/jobs'))return Response.json([{operation:'save_kernel',domain:'notebooks',status:'remote_running',id:'demo',result:{ref:'/code/owner/demo',versionNumber:7}}]);
   if(path.endsWith('/status')&&window.holdStatus)await new Promise(r=>window.release=r);
   if(path.endsWith('/status'))return Response.json({event_cursor:37,configured:true,enabled:true,access:{write:true,network:true,python:true,docker:true},policy:{allow_download:true,allow_delete:true,allow_update:true,allow_create:true,allow_remote_execute:true,local:{enabled:true,allow_execute:true}}});
   if(path.endsWith('/operations')){
    if(body.operation==='get_kernel')return Response.json({data:{metadata:{currentVersionNumber:7}}});
    if(body.operation==='download_kernel_output')return Response.json({job:{id:'local-download'}});
    if(body.operation==='list_datasets')return Response.json({data:{datasets:[{ref:'owner/test',title:'set1'}],nextPageToken:'more'}});
    if(body.operation==='get_dataset')return Response.json({data:{ref:'owner/test',title:'dataset-title-unique',description:'dataset-description-unique',tags:[],files:[{name:'values.csv'}],versions:[{}]}});
    if(body.operation==='list_kernel_session_output')return Response.json({data:{files:[{fileName:'answer.csv'}],log:'kernel-result-log-unique'}});
    if(body.operation==='list_competition_topics')return Response.json({data:{topics:[{title:'page'+body.parameters.page}],totalCount:51}});
    if(body.operation==='delete_dataset')return Response.json({job:{id:'simulated',status:'queued'}});
   }
   return Response.json([]);
  };
  window.q=sel=>document.querySelector(sel);
  window.pick=op=>{const el=q('.kg-toolbar select');el.value=op;el.dispatchEvent(new Event('change'))};
  window.clickText=key=>[...document.querySelectorAll('button')].find(el=>el.textContent===I18N['kaggle.'+key]).click();
  window.nav=domain=>q('[data-domain="'+domain+'"]').click();
  window.editorRun=async()=>{
    window.execution=[];window.lastSave=null;
    const init={project:'p',file:'demo.ipynb',windowId:'demo',t:key=>I18N['kaggle.'+key],api:async(path,o={})=>{
      if(o.method==='PUT'){lastSave=structuredClone(o.body);return {revision:'rev2'}}
      if(path==='/runtime'){
        if(o.body.operation==='stop'){window.stopped=o.body.session_id;return null}
        if(o.body.operation==='sessions')return [{id:'s',project_id:'p',file:'demo.ipynb',status:'idle'}];
        if(o.body.operation==='execute'){execution.push(o.body.cell_id);if(window.burst){for(let i=0;i<window.burst;i++)ev({kind:"output",output_type:"stream",content:{name:"stdout",text:"x"}});ev({kind:"done"})}return {execution_id:'e'+execution.length}}
      }
      return {content:{nbformat:4,nbformat_minor:5,metadata:window.large?{data:'x'.repeat(1100000)}:{},cells:['first','second'].map((id,i)=>({id:window.collision?(i?'cell-0':undefined):id,cell_type:'code',source:'print(1)',execution_count:null,metadata:{},outputs:[]}))},revision:'rev1'}
    }};
    window.ed=await window.KaggleNotebook(q('#app'),init);
    window.ev=v=>streams.at(-1).dispatchEvent(new MessageEvent('cell',{data:JSON.stringify({session_id:'s',execution_id:'e1',revision:'rev1',cell_id:'first',...v})}));
    if(!window.noRun)q(window.burst?'[data-action="run_cell"]':'[data-action="run_all"]').click();
  };
  KaggleApp.render(q('#app'),'fixture',{t:k=>I18N[k]||k});</script>`, words)
	})
	mux.Handle("/", http.FileServer(http.FS(ui.Content.FS)))
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/fixture").Timeout(30 * time.Second)
	defer page.Close()
	page.MustWait(`()=>!!document.querySelector('.kg-stats')`)
	check := func(js string, why string) {
		t.Helper()
		if !page.MustEval(js).Bool() {
			t.Fatal(why, page.MustEval(`()=>JSON.stringify(errors)`).Str())
		}
	}
	check(`()=>['status','projects','jobs','capabilities'].every(k=>calls.filter(x=>x.path.endsWith('/'+k)).length===1) && streams.length===1 && streams[0].url.endsWith('?after=37')`, "startup requests and cursor")
	page.MustWait(`()=>!!q('.kg-files .kg-resource button')`)
	page.MustEval(`()=>q('.kg-files .kg-resource button').click()`)
	page.MustWait(`()=>calls.at(-1)?.body?.operation==='sessions'`)
	check(`()=>streams.length===1`, "editor opened a second event stream")
	page.MustEval(`()=>nav('datasets')`)
	page.MustWait(`()=>!!q('.kg-toolbar select')`)
	page.MustEval(`()=>clickText('execute')`)
	page.MustWait(`()=>!!q('.kg-pager button')`)
	check(`()=>{const b=[...document.querySelectorAll('button')].find(el=>el.textContent===I18N['kaggle.refresh']);window.holdStatus=true;b.click();pick('delete_dataset');const fields=[...document.querySelectorAll('.kg-fields input')];fields.forEach((f,i)=>f.value=['test','owner'][i]);window.holdStatus=false;window.release();b.click();return b.hidden&&b.disabled&&!q('.kg-pager button')}`, "stale refresh/pagination")
	page.MustEval(`()=>q('.kg-toolbar .kg-btn-primary').click()`)
	page.MustWait(`()=>!!q('dialog[open]')`)
	check(`()=>q('dialog').textContent.includes('owner')&&!calls.some(c=>c.body?.operation==='delete_dataset')`, "refresh issued a delete or missing target confirmation")
	page.MustEval(`async()=>{q('dialog button').click();await new Promise(r=>setTimeout(r,0));pick('get_dataset');clickText('execute')}`)
	page.MustWait(`()=>!!q('.kg-results .kg-details')`)
	check(`()=>['dataset-title-unique','dataset-description-unique','values.csv'].every(v=>q('.kg-results').innerText.includes(v))`, "detail fields hidden by tags")
	page.MustEval(`()=>nav('competitions')`)
	page.MustWait(`()=>!!q('.kg-toolbar select')`)
	page.MustEval(`()=>{pick('list_competition_topics');clickText('execute')}`)
	page.MustWait(`()=>!!q('.kg-pager button')`)
	page.MustEval(`()=>q('.kg-pager button').click()`)
	page.MustWait(`()=>document.querySelectorAll('.kg-results-list .kg-resource').length===2`)
	check(`()=>calls.at(-1).body.parameters.page===2 && q('.kg-results-list').innerText.includes('page1') && q('.kg-results-list').innerText.includes('page2')`, "numeric pagination")
	page.MustEval(`()=>nav('jobs')`)
	page.MustWait(`()=>!!q('.kg-resource-actions a')`)
	check(`()=>q('.kg-resource-actions a').href==='https://www.kaggle.com/code/owner/demo'`, "cancel link")
	page.MustEval(`()=>{calls.length=0;for(let i=0;i<20;i++)streams[0].dispatchEvent(new MessageEvent('job',{data:JSON.stringify({operation:'save_kernel',domain:'notebooks',status:i<19?'running':'completed',id:'demo',result:{ref:'/code/owner/demo',versionNumber:7}})}))}`)
	page.MustWait(`()=>q('.kg-nav-count').hidden && [...document.querySelectorAll('.kg-resource-actions button')].some(b=>b.textContent===I18N['kaggle.cell_output'])`)
	check(`async()=>{await new Promise(r=>setTimeout(r,450));return calls.length===0}`, "job burst triggered HTTP scans")
	page.MustEval(`()=>clickText('cell_output')`)
	page.MustWait(`()=>!!q('.kg-results-list')`)
	check(`()=>q('.kg-results').innerText.includes('answer.csv') && q('.kg-results').innerText.includes('kernel-result-log-unique') && !q('.kg-results').innerText.includes(I18N['kaggle.import_notebook'])`, "output name, log or action")
	page.MustEval(`()=>clickText('verb_download')`)
	page.MustWait(`()=>!!q('dialog input')`)
	page.MustEval(`()=>clickText('continue')`)
	page.MustWait(`()=>calls.at(-1).body?.operation==='download_kernel_output'`)
	check(`()=>{const b=calls.at(-1).body;return b.project_id==='p' && b.file==='answer.csv' && b.parameters.versionNumber===7 && b.parameters.filePath==='answer.csv' && b.parameters.ownerSlug==='owner' && b.parameters.kernelSlug==='demo'}`, "output download was not pinned to its job")
	page.MustEval(`async()=>{KaggleApp.dispose('fixture');await editorRun()}`)
	page.MustWait(`()=>execution.length===1`)
	check(`()=>{ev({kind:'output',output_type:'execute_input',content:{execution_count:1}});ev({kind:'output',output_type:'error',content:{ename:'ValueError',evalue:'demo',traceback:['ValueError: demo']}});return q('.kg-outputs').innerText.includes('ValueError')&&!q('[data-action="clear_output"]').hidden&&q('.kg-cell-title').innerText.includes('[1]')}`, "trace, live count or clear action")
	page.MustEval(`()=>ev({kind:'done'})`)
	check(`async()=>{await new Promise(r=>setTimeout(r,100));return execution.length===1 && q('.kg-state').getAttribute('role')==='alert'}`, "Run all continued after an exception")
	page.MustEval(`async()=>{ed.dispose();localStorage.clear();await editorRun()}`)
	page.MustWait(`()=>execution.length===1`)
	check(`async()=>{ev({kind:'timeout'});ev({kind:'done'});await new Promise(r=>setTimeout(r,60));return execution.length===1&&q('.kg-outputs').innerText.includes(I18N['kaggle.cell_timed_out'])}`, "Run all continued after timeout")
	page.MustEval(`async()=>{ed.dispose();localStorage.clear();await editorRun()}`)
	page.MustWait(`()=>execution.length===1`)
	check(`async()=>{streams.at(-1).dispatchEvent(new MessageEvent('session',{data:JSON.stringify({id:'s',project_id:'p',file:'demo.ipynb',status:'stopped'})}));await new Promise(r=>setTimeout(r,0));return q('.kg-cell').dataset.running==='false'&&!q('[data-action="run_all"]').disabled&&execution.length===1}`, "lost kernel left the cell busy")
	page.MustEval(`async()=>{ed.dispose();localStorage.clear();window.burst=257;await editorRun()}`)
	page.MustWait(`()=>!!q('.kg-output')`)
	check(`()=>execution.length===1&&q('.kg-cell').dataset.running==='false'&&!q('[data-action="run_all"]').disabled&&q('.kg-outputs').innerText.includes(I18N['kaggle.output_limited'])`, "early burst lost terminal event or warning")
	page.MustEval(`()=>q('[data-action="stop_kernel"]').click()`)
	page.MustWait(`()=>window.stopped==='s'`)
	page.MustEval(`async()=>{ed.dispose();localStorage.clear();window.burst=false;window.collision=true;window.noRun=true;window.large=true;await editorRun()}`)
	check(`()=>[...document.querySelectorAll('.kg-cell')].map(e=>e.dataset.cellId).join(',')==='cell-0-1,cell-0'`, "ambiguous cell identity")
	page.MustEval(`async()=>{q('[data-action="add_code"]').click();ed.dispose();window.large=false;await editorRun()}`)
	check(`()=>document.querySelectorAll('.kg-cell').length===3 && !Object.keys(localStorage).some(k=>k.startsWith('aurago.kaggle.draft.'))`, "large draft missing after editor close")
	page.MustEval(`async()=>{await ed.save();ed.dispose();const storage=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('full')};window.originalStorage=storage;await editorRun();IDBObjectStore.prototype.put=()=>{throw Error('full')};q('[data-action="add_code"]').click()}`)
	page.MustWait(`()=>!!q('.kg-notebook > .kg-error:not([hidden])')`)
	check(`()=>{q('[data-action="add_code"]').click();return q('.kg-notebook > .kg-error:not([hidden])')?.textContent===I18N['kaggle.draft_storage_full'] && !!q('[data-action="export"]') && !errors.length}`, "missing persistent export warning or unexpected JS errors")
	page.MustEval(`()=>{ed.dispose();Storage.prototype.setItem=window.originalStorage}`)
}
