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
	assets := kaggleAppAssets(t)
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprintf(w, `<!doctype html><html lang="de"><meta charset="utf-8"><style>body{margin:0}.host{height:760px;width:940px}</style><body data-theme="standard"><div class="host" id="app"></div>%s<script>
  window.I18N=%s;
  window.calls=[];window.errors=[];addEventListener('error',e=>errors.push(e.message));addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  window.streams=[];window.EventSource=class extends EventTarget{constructor(url){super();this.url=url;streams.push(this)}close(){}};
  const real=window.fetch;
  window.fetch=async(path,init={})=>{
   const body=init.body && JSON.parse(init.body);calls.push({path,body});
   if(path.endsWith('/capabilities'))return real('/catalog');
   if(path.endsWith('/projects'))return Response.json([{title:'Work',id:'p',created:'2026-12-01T10:00:00Z'}]);
   if(path.endsWith('/p/files'))return Response.json([{name:'check.ipynb',size:45,stamp:'one'}]);
   if(path.endsWith('/notebooks/check.ipynb'))return Response.json({content:{nbformat:4,cells:[],metadata:{}},revision:'v1'});
   if(path.endsWith('/jobs'))return Response.json([{operation:'save_kernel',domain:'notebooks',status:'remote_running',id:'demo',account:'me',created:'2026-12-01T10:00:00Z',subject:{ref:'owner/demo',run:true},result:{ref:'/code/owner/demo',versionNumber:7}}]);
   if(path.endsWith('/test'))return Response.json({account:'me'});
   if(path.endsWith('/quotas'))return Response.json({});
   if(path.endsWith('/status'))return Response.json({event_cursor:37,configured:true,enabled:true,access:{write:true,network:true,python:true,docker:true},policy:{allow_download:true,allow_delete:true,allow_update:true,allow_create:true,allow_remote_execute:true,local:{enabled:true,allow_execute:true}}});
   if(path.endsWith('/operations')){
    if(body.operation==='get_kernel')return Response.json({data:{metadata:{currentVersionNumber:7,title:'Demo',ref:'/code/owner/demo'},blob:{kernelType:'notebook',source:'{"nbformat":4,"cells":[]}'}}});
    if(body.operation==='download_kernel_output')return Response.json({job:{id:'local-download',domain:'notebooks',operation:body.operation,status:'queued'}});
    if(body.operation==='list_kernel_session_output')return Response.json({data:{files:[{fileName:'answer.csv'}],log:'[{"stream_name":"stdout","time":1,"data":"kernel-result-log-unique"}]'}});
    if(body.operation==='list_competitions')return Response.json({data:{competitions:[{ref:'demo-cup',title:'Demo Cup',userHasEntered:true}]}});
    if(body.operation==='get_competition')return Response.json({data:{ref:'demo-cup',title:'Demo Cup',userHasEntered:true}});
    if(body.operation==='list_competition_topics')return Response.json({data:{topics:Array.from({length:20},(_,i)=>({id:body.parameters.page*100+i,title:'page'+body.parameters.page+' topic '+i})),totalCount:45}});
    if(body.operation==='delete_dataset')return Response.json({job:{id:'simulated',domain:'datasets',operation:body.operation,status:'queued'}});
    return Response.json({data:{}});
   }
   return Response.json([]);
  };
  window.q=sel=>document.querySelector(sel);
  window.nav=place=>q('.kg-nav[data-domain="'+place+'"], .kg-nav[data-page="'+place+'"]').click();
  window.sent=op=>calls.filter(c=>c.body?.operation===op);
  window.addCode=()=>{q('[data-action="notebook_menu"]').click();q('.kg-menu [data-action="add_code"]').click();return new Promise(r=>setTimeout(r,0))};
  window.editorRun=async()=>{
    window.execution=[];window.lastSave=null;
    const init={project:'p',file:'demo.ipynb',windowId:'demo',t:key=>I18N['kaggle.'+key]||key,api:async(path,o={})=>{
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
  KaggleApp.render(q('#app'),'fixture',{t:k=>I18N[k]||k});</script></html>`, assets, words)
	})
	mux.Handle("/", http.FileServer(http.FS(ui.Content.FS)))
	origin := httptest.NewServer(mux)
	defer origin.Close()
	page := browser.MustPage(origin.URL + "/fixture").Timeout(30 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	page.MustWait(`()=>!!q('.kg-view .kg-job')&&!!q('.kg-hero-search')&&q('.kg-account b').textContent==='me'`)
	check := func(js string, why string) {
		t.Helper()
		if !page.MustEval(js).Bool() {
			t.Fatal(why, page.MustEval(`()=>JSON.stringify(errors)`).Str())
		}
	}
	page.MustWait(`()=>calls.some(x=>x.path.endsWith('/capabilities'))`)
	check(`()=>['status','projects','jobs','capabilities'].every(k=>calls.filter(x=>x.path.endsWith('/'+k)).length===1)&&streams.length===1&&streams[0].url.endsWith('?after=37')`, "startup requests and cursor")
	page.MustWait(`()=>!!q('[data-action="open_notebook"]')`)
	page.MustEval(`()=>q('[data-action="open_notebook"]').click()`)
	page.MustWait(`()=>calls.at(-1)?.body?.operation==='sessions'`)
	check(`()=>streams.length===1&&!!q('.kg-view.is-full .kg-notebook')`, "editor opened a second event stream")

	// The API console names the target of a deletion and sends nothing before the confirmation.
	page.MustEval(`()=>nav('console')`)
	page.MustWait(`()=>!!q('[data-operation="delete_dataset"]')`)
	page.MustEval(`()=>{q('[data-operation="delete_dataset"]').click();q('[name="ownerSlug"]').value='owner';q('[name="datasetSlug"]').value='test';q('[data-action="send"]').click()}`)
	page.MustWait(`()=>!!q('dialog[open]')`)
	check(`()=>q('dialog').textContent.includes('owner/test')&&!sent('delete_dataset').length&&q('dialog').contains(document.activeElement)&&document.activeElement===q('[data-action="dialog_cancel"]')`, "deletion without a named target, or sent too early")
	page.MustEval(`async()=>{q('[data-action="dialog_cancel"]').click();await new Promise(r=>setTimeout(r,50))}`)
	check(`()=>!sent('delete_dataset').length&&!q('dialog')`, "a cancelled confirmation deleted")

	// Competition topics come in numbered pages.
	page.MustEval(`()=>nav('competitions')`)
	page.MustWait(`()=>!!q('.kg-browse .kg-card-open')`)
	page.MustEval(`()=>q('.kg-browse .kg-card-open').click()`)
	page.MustWait(`()=>!!q('[role="tab"][data-tab="discussion"]')`)
	page.MustEval(`()=>q('[role="tab"][data-tab="discussion"]').click()`)
	page.MustWait(`()=>document.querySelectorAll('.kg-topic').length===20&&!!q('.kg-talk [data-action="load_more"]')`)
	page.MustEval(`()=>q('.kg-talk [data-action="load_more"]').click()`)
	page.MustWait(`()=>document.querySelectorAll('.kg-topic').length===40`)
	check(`()=>sent('list_competition_topics').at(-1).body.parameters.page===2&&q('.kg-topics').innerText.includes('page1 topic 0')&&q('.kg-topics').innerText.includes('page2 topic 19')`, "numeric pagination")

	// Job events repaint the row in place, without a request each.
	page.MustEval(`()=>nav('jobs')`)
	page.MustWait(`()=>!!q('[data-action="cancel_on_site"]')`)
	check(`()=>q('[data-action="cancel_on_site"]').href==='https://www.kaggle.com/code/owner/demo'`, "cancel link")
	page.MustEval(`()=>{calls.length=0;window.row=q('.kg-job');for(let i=0;i<20;i++)streams[0].dispatchEvent(new MessageEvent('job',{data:JSON.stringify({operation:'save_kernel',domain:'notebooks',status:i<19?'running':'completed',id:'demo',account:'me',created:'2026-12-01T10:00:00Z',subject:{ref:'owner/demo',run:true},result:{ref:'/code/owner/demo',versionNumber:7}})}))}`)
	page.MustWait(`()=>q('.kg-nav-count').hidden&&!!q('[data-action="open_output"]')`)
	check(`async()=>{await new Promise(r=>setTimeout(r,450));return calls.length===0&&q('.kg-job')===window.row}`, "job burst triggered HTTP scans or rebuilt the row")

	// The output of a finished run stays pinned to the version the job produced.
	page.MustEval(`()=>q('[data-action="open_output"]').click()`)
	page.MustWait(`()=>!!q('.kg-file[data-file="answer.csv"] [data-action="download_file"]')`)
	page.MustEval(`()=>q('.kg-file [data-action="download_file"]').click()`)
	page.MustWait(`()=>!!q('dialog [data-action="download_confirm"]')&&q('dialog [data-field="file"]').value==='answer.csv'`)
	page.MustEval(`()=>q('[data-action="download_confirm"]').click()`)
	page.MustWait(`()=>sent('download_kernel_output').length===1`)
	check(`()=>{const b=sent('download_kernel_output')[0].body;return b.project_id==='p'&&b.file==='answer.csv'&&b.parameters.versionNumber===7&&b.parameters.filePath==='answer.csv'&&b.parameters.ownerSlug==='owner'&&b.parameters.kernelSlug==='demo'}`, "output download was not pinned to its job")
	page.MustWait(`()=>!q('dialog')`)
	page.MustEval(`()=>q('[role="tab"][data-tab="log"]').click()`)
	page.MustWait(`()=>q('.kg-item').innerText.includes('kernel-result-log-unique')`)

	page.MustEval(`async()=>{KaggleApp.dispose('fixture');await editorRun()}`)
	page.MustWait(`()=>execution.length===1`)
	check(`()=>{ev({kind:'output',output_type:'execute_input',content:{execution_count:1}});ev({kind:'output',output_type:'error',content:{ename:'ValueError',evalue:'demo',traceback:['ValueError: demo']}});return q('.kg-outputs').innerText.includes('ValueError')&&!q('[data-action="clear_output"]').hidden&&q('.kg-execution-count').textContent.includes('1')}`, "trace, live count or clear action")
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
	page.MustEval(`async()=>{await addCode();ed.dispose();window.large=false;await editorRun()}`)
	check(`()=>document.querySelectorAll('.kg-cell').length===3 && !Object.keys(localStorage).some(k=>k.startsWith('aurago.kaggle.draft.'))`, "large draft missing after editor close")
	page.MustEval(`async()=>{await ed.save();ed.dispose();const storage=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('full')};window.originalStorage=storage;await editorRun();IDBObjectStore.prototype.put=()=>{throw Error('full')};await addCode()}`)
	page.MustWait(`()=>!!q('.kg-notebook > .kg-error:not([hidden])')`)
	check(`()=>{addCode();return q('.kg-notebook > .kg-error:not([hidden])')?.textContent===I18N['kaggle.draft_storage_full'] && !!q('[data-action="export"]') && !errors.length}`, "missing persistent export warning or unexpected JS errors")
	page.MustEval(`()=>{ed.dispose();Storage.prototype.setItem=window.originalStorage}`)
}
