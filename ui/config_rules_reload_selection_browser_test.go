package ui

import (
	"testing"
	"time"
)

func TestConfigRulesReloadPreservesCurrentSelectionAndDraftBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOriginWith(t, "en", true, nil) + "/config#overview").Timeout(60 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	result := page.MustEval(`async()=>{
 const originalFetch=window.fetch;
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status:status,headers:{'Content-Type':'application/json'}});
 const rows=[{id:'a',title:'Alpha',enabled:true},{id:'b',title:'Beta',enabled:true}];
 let deferList=false;
 let pendingLists=[];
 const detail=id=>({rule:{id,title:id==='a'?'Alpha current':'Beta current',enabled:true,priority:10,body:'synthetic '+id},design:''});
 window.fetch=(url,options={})=>{
  const path=String(url);
  const method=String(options.method||'GET').toUpperCase();
  if(path==='/api/config/rules'&&method==='GET'){
   if(deferList)return new Promise(resolve=>pendingLists.push(resolve));
   return Promise.resolve(json({enabled:true,rules:rows,candidates:{}}));
  }
  if(path.startsWith('/api/config/rules/')&&method==='GET')return Promise.resolve(json(detail(decodeURIComponent(path.slice('/api/config/rules/'.length)))));
  return originalFetch(url,options);
 };
 const finishList=()=>pendingLists.shift()(json({enabled:true,rules:rows,candidates:{}}));
 try{
  await selectSection('rules',{scrollBehavior:'auto'});
  if(document.querySelector('.rules-editor-title')?.textContent.trim()!=='Alpha current')return 'initial rule did not load';

  deferList=true;
  const afterSaveReload=rulesLoad('a');
  if(pendingLists.length!==1)return 'save/restore list reload was not deferred';
  await rulesSelect('b');
  finishList();
  await afterSaveReload;
  if(rulesState.selected!=='b'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Beta current'||document.getElementById('rules-title-input')?.value!=='Beta current')return 'late fixed-ID reload replaced the latest selected rule';

  pendingLists=[];
  const failedReload=rulesLoad('a');
  await rulesSelect('b');
  pendingLists.shift()(json({error:'synthetic failure'},500));
  await failedReload;
  if(rulesState.selected!=='b'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Beta current')return 'late list error replaced the latest selected rule';

  await rulesSelect('a');
  pendingLists=[];
  const withDraft=rulesLoad('a');
  const title=document.getElementById('rules-title-input');
  title.value='Typed synthetic draft';
  title.dispatchEvent(new Event('input',{bubbles:true}));
  finishList();
  await withDraft;
  if(rulesState.selected!=='a'||document.getElementById('rules-title-input')?.value!=='Typed synthetic draft'||rulesState.current?.rule?.title!=='Typed synthetic draft')return 'late list reload discarded an unsaved editor draft';

  pendingLists=[];
  const whileNew=rulesLoad('a');
  rulesNew();
  const newTitleInput=document.getElementById('rules-title-input');
  newTitleInput.value='Synthetic new rule';
  newTitleInput.dispatchEvent(new Event('input',{bubbles:true}));
  finishList();
  await whileNew;
  if(rulesState.selected!==null||rulesState.current?.rule?.id!==''||document.getElementById('rules-title-input')?.value!=='Synthetic new rule')return 'late list reload replaced the new-rule draft';
  return 'ok';
 }finally{
  window.fetch=originalFetch;
 }
}`).String()
	if result != "ok" {
		t.Fatalf("rules reload race: %s", result)
	}
}
