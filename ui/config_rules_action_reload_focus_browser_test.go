package ui

import (
	"testing"
	"time"
)

func TestConfigRulesActionReloadPreservesSelectionAndEditorFocusBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOriginWith(t, "en", true, nil) + "/config#overview").Timeout(60 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	result := page.MustEval(`async()=>{
 const originalFetch=window.fetch;
 const originalShowConfirm=window.showConfirm;
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 const rows=[{id:'a',title:'Alpha',enabled:true},{id:'b',title:'Beta',enabled:true}];
 const refreshedRows=[{id:'a',title:'Alpha refreshed',enabled:true},{id:'b',title:'Beta refreshed',enabled:true}];
 let deferList=false;
 let pendingLists=[];
 let finishSave=null;
 let finishRestore=null;
 let detailBCount=0;
 const design=Array.from({length:40},(_,index)=>'Synthetic design line '+index).join('\n');
 const detail=id=>({rule:{id,title:id==='a'?'Alpha current':'Beta current',enabled:true,priority:10,body:'Synthetic '+id},design:id==='b'?design:''});
 window.fetch=(url,options={})=>{
  const path=String(url);
  const method=String(options.method||'GET').toUpperCase();
  if(path==='/api/config/rules'&&method==='GET'){
   if(deferList)return new Promise(resolve=>pendingLists.push(resolve));
   return Promise.resolve(json({enabled:true,rules:rows,candidates:{}}));
  }
  if(path==='/api/config/rules/a'&&method==='PUT')return new Promise(resolve=>{finishSave=resolve;});
  if(path==='/api/config/rules/a/restore'&&method==='POST')return new Promise(resolve=>{finishRestore=resolve;});
  if(path==='/api/config/rules/b'&&method==='GET')detailBCount++;
  if(path.startsWith('/api/config/rules/')&&method==='GET')return Promise.resolve(json(detail(decodeURIComponent(path.slice('/api/config/rules/'.length)))));
  return originalFetch(url,options);
 };
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 const waitFor=async predicate=>{for(let i=0;i<100;i++){if(predicate())return true;await flush();}return false;};
 const finishList=()=>pendingLists.shift()(json({enabled:true,rules:refreshedRows,candidates:{}}));
 try{
  await selectSection('rules',{scrollBehavior:'auto'});
  if(document.querySelector('.rules-editor-title')?.textContent.trim()!=='Alpha current')return 'initial A detail did not load';

  const titleA=document.getElementById('rules-title-input');
  titleA.value='Synthetic saved A title';
  titleA.dispatchEvent(new Event('input',{bubbles:true}));
  const saveAction=rulesSave();
  if(!await waitFor(()=>typeof finishSave==='function'))return 'save did not reach the synthetic server';
  await rulesSelect('b');
  if(document.getElementById('rules-title-input')?.value!=='Beta current')return 'B detail did not complete before save response';
  deferList=true;
  finishSave(json({ok:true}));
  await saveAction;
  if(!await waitFor(()=>pendingLists.length===1))return 'save completion did not start its deferred list reload';
  if(rulesState.selected!=='b'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Beta current')return 'save completion reverted the already loaded B selection';
  finishList();
  if(!await waitFor(()=>document.querySelector('.rules-card[data-rule-id="b"] .rules-card-title')?.textContent.trim()==='Beta refreshed'&&document.querySelector('.rules-editor-title')?.textContent.trim()==='Beta current'))return 'save list response did not settle on B';
  if(detailBCount!==1)return 'save list response unnecessarily reloaded B detail';

  await rulesSelect('a');
  window.showConfirm=()=>Promise.resolve(true);
  const restoreAction=rulesRestore();
  if(!await waitFor(()=>typeof finishRestore==='function'))return 'restore did not reach the synthetic server';
  await rulesSelect('b');
  if(document.getElementById('rules-title-input')?.value!=='Beta current')return 'B detail did not complete before restore response';
  const bDetailsBeforeRestoreReload=detailBCount;
  finishRestore(json({ok:true}));
  await restoreAction;
  if(!await waitFor(()=>pendingLists.length===1))return 'restore completion did not start its deferred list reload';
  if(rulesState.selected!=='b'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Beta current')return 'restore completion reverted the already loaded B selection';
  finishList();
  if(!await waitFor(()=>document.querySelector('.rules-card[data-rule-id="b"] .rules-card-title')?.textContent.trim()==='Beta refreshed'&&document.querySelector('.rules-editor-title')?.textContent.trim()==='Beta current'))return 'restore list response did not settle on B';
  if(detailBCount!==bDetailsBeforeRestoreReload)return 'restore list response unnecessarily reloaded B detail';

  const reloadWithCaret=rulesLoad('a');
  if(!await waitFor(()=>pendingLists.length===1))return 'focus-preservation list reload did not defer';
  const designInput=document.getElementById('rules-design-input');
  if(!designInput)return 'synthetic design editor is missing';
  designInput.focus();
  designInput.value='Typed synthetic caret draft\n'+designInput.value;
  designInput.setSelectionRange(5,5);
  // Let Chromium finish scrolling the caret into view before the user scrolls.
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  designInput.scrollTop=96;
  designInput.dispatchEvent(new Event('input',{bubbles:true}));
  finishList();
  await reloadWithCaret;
  if(document.activeElement!==designInput||!designInput.isConnected||designInput.selectionStart!==5||designInput.scrollTop!==96)return 'late list reload moved editor focus, caret or scroll';
  designInput.setRangeText('X',5,5,'end');
  designInput.dispatchEvent(new Event('input',{bubbles:true}));
  if(document.activeElement!==designInput||!designInput.value.startsWith('TypedX synthetic caret draft'))return 'a follow-up edit after the late reload was lost';

  const reloadWithOutsideFocus=rulesLoad('a');
  if(!await waitFor(()=>pendingLists.length===1))return 'outside-focus list reload did not defer';
  const newRuleButton=document.querySelector('.rules-summary-actions button');
  if(!newRuleButton)return 'outside-focus control is missing';
  newRuleButton?.focus();
  if(document.activeElement!==newRuleButton)return 'outside-focus control did not receive focus';
  await rulesSelect('b');
  finishList();
  await reloadWithOutsideFocus;
  if(document.activeElement!==newRuleButton||!newRuleButton.isConnected)return 'late list reload stole focus from outside the editor';
  return 'ok';
 }finally{
  window.fetch=originalFetch;
  window.showConfirm=originalShowConfirm;
 }
}`).String()
	if result != "ok" {
		t.Fatalf("rules action reload and focus: %s", result)
	}
}
