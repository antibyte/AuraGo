package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestProviderRevisionAndSavedTestsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
  window.providerFixture={
   revision:'"fixture-r1"', providers:[{id:'fixture-main',name:'Saved profile',type:'openai',base_url:'http://custom.local/v1',model:'fixture-model',api_key:'••••••••',auth_type:'api_key',models:[],capabilities:{auto:false,tool_calling:true}}],
   puts:[],tests:[],confirmations:[],busy:false,conflict:false,blockGeneration:false
  };
  const state=window.providerFixture;
  window.showConfirm=async(title,message)=>{state.confirmations.push({title,message});return true};
  const original=window.fetch.bind(window);
  window.fetch=async(input,options={})=>{
   const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
   if(path==='/api/providers'){
    if(options.method==='PUT'){
     state.puts.push({headers:options.headers,body:JSON.parse(options.body)});
     if(state.busy) await new Promise(resolve=>state.releaseSave=resolve);
     if(state.conflict){state.conflict=false;return new Response(JSON.stringify({code:'provider_revision_conflict'}),{status:412})}
     state.providers=JSON.parse(options.body);state.revision='"fixture-r'+(state.puts.length+1)+'"';
     return new Response(JSON.stringify({status:'ok',revision:state.revision}),{headers:{ETag:state.revision}});
    }
    return new Response(JSON.stringify(state.providers),{headers:{ETag:state.revision}});
   }
   if(path==='/api/providers/status')return new Response(JSON.stringify({revision:state.revision,missing_references:[],providers:state.providers.map(p=>({provider_id:p.id,errors:[],active:true,oauth:{authorized:false},health:{},metadata_source:'model_only_fallback'}))}));
   if(path==='/api/providers/test'){
    const request=JSON.parse(options.body);state.tests.push(request);
    if(state.blockGeneration&&request.probe_kind==='generation')return new Response(JSON.stringify({status:'untested',live_status:'skipped',code:'budget_unavailable',revision:state.revision,current:true}),{status:409});
    return new Response(JSON.stringify({status:'ok',live_status:'ok',code:request.probe_kind==='generation'?'model_test_ok':'metadata_probe_ok',revision:state.revision,current:true}));
   }
   if(path==='/api/providers/capabilities')return new Response(JSON.stringify({auto:false,tool_calling:true,source:'manual'}));
   return original(input,options);
  };
 }`)
	page.MustEval(`async()=>{await selectSection('providers',{scrollBehavior:'auto'});await loadProviders();providerRenderCards();providerEdit(0);}`)
	waitForJSBool(t, page, `()=>!!document.getElementById('prov-test-metadata')`)
	page.MustEval(`()=>document.querySelector('[data-prov-tab="diagnostics"]').click()`)
	waitForJSBool(t, page, `()=>!document.getElementById('prov-test-metadata').disabled`)
	page.MustEval(`()=>document.getElementById('prov-test-metadata').click()`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===1&&document.getElementById('prov-test-result').textContent.includes('Metadata')`)
	page.MustEval(`()=>{const input=document.getElementById('prov-name');input.value='Unsaved draft';input.dispatchEvent(new Event('input',{bubbles:true}));}`)
	// The tests run with the form as typed in: a dirty form keeps them enabled and is sent as the draft.
	if page.MustEval(`()=>document.getElementById('prov-test-generation').disabled`).Bool() {
		t.Fatal("an unsaved form blocked the draft test")
	}
	page.MustEval(`()=>document.getElementById('prov-test-generation').click()`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===2&&document.getElementById('prov-test-generation').dataset.configActionBusy==='false'`)
	if !page.MustEval(`()=>{const test=window.providerFixture.tests[1];return window.providerFixture.confirmations.some(entry=>entry.message.includes('charge')&&entry.message.includes('tracking is enabled'))&&window.providerFixture.tests.every(entry=>Object.keys(entry).sort().join(',')==='probe_kind,provider,provider_id')&&test.provider.name==='Unsaved draft'&&test.provider.base_url==='http://custom.local/v1'&&test.provider.api_key==='••••••••'&&test.provider.type==='openai'}`).Bool() {
		t.Fatal("tests did not require explicit generation approval or did not send the typed form")
	}
	page.MustEval(`()=>{const name=document.getElementById('prov-name');name.value='Saved profile';name.dispatchEvent(new Event('input',{bubbles:true}));window.__confirmCountBeforeSecretClose=window.providerFixture.confirmations.length;document.getElementById('prov-key').value='simulated-password-manager-value';document.getElementById('prov-test-metadata').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===3&&window.providerFixture.tests[2].provider.api_key==='••••••••'`)
	page.MustElement("#provider-dialog-cancel-btn").MustClick()
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')`)
	if !page.MustEval(`()=>window.providerFixture.confirmations.length===window.__confirmCountBeforeSecretClose`).Bool() {
		t.Fatal("an autofilled provider key made the modal dirty and prompted on close")
	}
	page.MustEval(`()=>providerEdit(0)`)
	waitForJSBool(t, page, `()=>!!document.getElementById('prov-key')`)
	page.MustElement(`[data-prov-tab="auth"]`).MustClick()
	// A typed key is sent as is; clearing the stored key cannot be tested before saving.
	page.MustElement("#prov-key").MustFocus()
	page.Keyboard.MustType(input.KeyT, input.KeyY, input.KeyP, input.KeyE, input.KeyD, input.Minus, input.KeyK, input.KeyE, input.KeyY)
	page.MustElement(`[data-prov-tab="diagnostics"]`).MustClick()
	page.MustElement("#prov-test-metadata").MustClick()
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===4&&window.providerFixture.tests[3].provider.api_key==='typed-key'`)
	page.MustEval(`()=>{const key=document.getElementById('prov-key');key.value='';key.dispatchEvent(new Event('input',{bubbles:true}));const input=document.getElementById('prov-name');input.value='Saved profile';input.dispatchEvent(new Event('input',{bubbles:true}));}`)
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		_ = os.MkdirAll(dir, 0o755)
		for _, width := range []int{1440, 390} {
			page.MustSetViewport(width, 900, 1, false)
			name := "provider-status-desktop.png"
			if width == 390 {
				name = "provider-status-mobile.png"
			}
			if err := os.WriteFile(filepath.Join(dir, name), page.MustScreenshot(), 0o644); err != nil {
				t.Fatal(err)
			}
		}
		page.MustSetViewport(1440, 1000, 1, false)
	}
	page.MustEval(`()=>{window.providerFixture.budgetBefore=JSON.stringify(configData.budget);updateProviderModelCost({id:'discarded-model',inputPerMillion:9,outputPerMillion:11});document.getElementById('provider-dialog-cancel-btn').click();}`)
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')`)
	if !page.MustEval(`()=>JSON.stringify(configData.budget)===window.providerFixture.budgetBefore&&window.providerFixture.puts.length===0`).Bool() {
		t.Fatal("cancelling provider editor changed unrelated budget draft or provider")
	}
	page.MustEval(`()=>{providerEdit(0);document.getElementById('prov-name').value='Old editor';providersRevision='"background-refresh"';document.getElementById('prov-save-btn').click();}`)
	waitForJSBool(t, page, `()=>!!document.getElementById('provider-conflict-notice')`)
	if page.MustEval(`()=>window.providerFixture.puts.length`).Int() != 0 {
		t.Fatal("background revision refresh authorized an old modal draft")
	}
	page.MustEval(`()=>document.querySelector('#provider-conflict-notice button').click()`)
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')&&!providersConflict`)
	page.MustEval(`()=>{providerEdit(0);document.getElementById('prov-clear-api-key').click();window.providerFixture.busy=true;document.getElementById('prov-save-btn').click();document.getElementById('prov-save-btn').click();}`)
	waitForJSBool(t, page, `()=>!!window.providerFixture.releaseSave`)
	if !page.MustEval(`()=>window.providerFixture.puts.length===1&&window.providerFixture.puts[0].body[0].api_key===''&&window.providerFixture.puts[0].headers['If-Match']==='"fixture-r1"'`).Bool() {
		t.Fatal("double click or explicit credential removal violated save contract")
	}
	page.MustEval(`()=>{window.providerFixture.busy=false;window.providerFixture.releaseSave();}`)
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')`)
	page.MustEval(`()=>{providerEdit(0);const name=document.getElementById('prov-name');name.value='Conflict draft';name.dispatchEvent(new Event('input',{bubbles:true}));window.providerFixture.conflict=true;document.getElementById('prov-save-btn').click();}`)
	waitForJSBool(t, page, `()=>!!document.getElementById('provider-conflict-notice')`)
	if page.MustEval(`()=>document.getElementById('prov-name').value`).Str() != "Conflict draft" {
		t.Fatal("revision conflict discarded modal draft")
	}
	page.MustEval(`()=>document.getElementById('prov-save-btn').click()`)
	if page.MustEval(`()=>window.providerFixture.puts.length`).Int() != 2 {
		t.Fatal("conflicting draft retried without explicit reload")
	}
	page.MustEval(`()=>document.querySelector('#provider-conflict-notice button').click()`)
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')&&!providersConflict`)
	if page.MustEval(`()=>providersCache[0].name`).Str() != "Saved profile" {
		t.Fatal("conflict overwrote saved settings")
	}
	page.MustEval(`()=>{window.providerFixture.blockGeneration=true;providerEdit(0);}`)
	waitForJSBool(t, page, `()=>!!document.getElementById('prov-test-generation')`)
	page.MustElement(`[data-prov-tab="diagnostics"]`).MustClick()
	page.MustElement("#prov-test-generation").MustClick()
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===5&&document.getElementById('prov-test-generation').dataset.configActionBusy==='false'`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.dataset.state==='warning'&&result.textContent.includes('not tested')&&result.textContent.includes('no request was sent')}`).Bool() {
		t.Fatal("a budget-blocked generation probe must be shown as untested without sending a model request")
	}
}

func TestProviderDiagnosticsNamedFailuresAndBudgetAdmissionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(45 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
  window.providerFixture={
   revision:'"fixture-provider-r1"',
   providers:[
    {id:'gemma4',name:'Gemma4',type:'openai',base_url:'http://provider-fixture.local/v1',model:'fixture-model',api_key:'••••••••',auth_type:'api_key',models:[],capabilities:{auto:false,tool_calling:true}},
    {id:'manifest-fixture',name:'Manifest',type:'manifest',base_url:'',model:'fixture-model',api_key:'••••••••',auth_type:'api_key',models:[],capabilities:{auto:false,tool_calling:true}}
   ],
   tests:[],nextCode:'gateway_auth_failed',opens:[],
   message:'private-upstream-fixture-message'
  };
  const state=window.providerFixture;
  window.showConfirm=async()=>{state.confirmations=(state.confirmations||0)+1;return true};
  window.open=(url,target,features)=>{state.opens.push({url,target,features});return {closed:false}};
  const original=window.fetch.bind(window);
  window.fetch=async(input,options={})=>{
   const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname;
   if(path==='/api/providers') return new Response(JSON.stringify(state.providers),{headers:{ETag:state.revision}});
   if(path==='/api/providers/status') return new Response(JSON.stringify({revision:state.revision,missing_references:[],providers:state.providers.map(p=>({provider_id:p.id,errors:[],active:true,oauth:{authorized:false},health:{},metadata_source:'model_only_fallback'}))}));
   if(path==='/api/providers/test'){
    state.tests.push(JSON.parse(options.body));
    return new Response(JSON.stringify({status:'error',live_status:'failed',code:state.nextCode,message:state.message,revision:state.revision,current:true}),{status:503});
   }
   if(path==='/api/providers/capabilities')return new Response(JSON.stringify({auto:false,tool_calling:true,source:'manual'}));
   return original(input,options);
  };
  window.AuraConfigState.markSaved('budget.enabled',false);
 }`)
	page.MustEval(`async()=>{await selectSection('providers',{scrollBehavior:'auto'});await loadProviders();providerRenderCards();providerEdit(0);}`)
	waitForJSBool(t, page, `()=>!!document.getElementById('prov-test-metadata')`)
	page.MustElement(`[data-prov-tab="diagnostics"]`).MustClick()
	waitForJSBool(t, page, `()=>document.getElementById('prov-test-generation').disabled&& !document.getElementById('prov-test-metadata').disabled && !document.getElementById('prov-generation-budget-hint').classList.contains('is-hidden')`)
	verifyBudgetDescription := func(blocked bool) {
		t.Helper()
		if !page.MustEval(`blocked=>{
 const hint=document.getElementById('prov-generation-budget-hint');
 const ids=id=>(document.getElementById(id).getAttribute('aria-describedby')||'').split(/\s+/);
 const generation=ids('prov-test-generation');
 return generation.includes('prov-test-generation-reason') &&
  generation.filter(id=>id===hint.id).length===(blocked?1:0) &&
  !ids('prov-test-metadata').includes(hint.id) && (!blocked||/budget/i.test(hint.innerText));
}`, blocked).Bool() {
			t.Fatalf("model test must expose the budget hint only while blocked and keep other descriptions (blocked=%t)", blocked)
		}
	}
	verifyBudgetDescription(true)
	if !page.MustEval(`()=>{const link=document.getElementById('prov-generation-budget-link');return link?.href.endsWith('/config#budget')&&link.target==='_blank'}`).Bool() {
		t.Fatal("budget blocker did not point to the budget setting separately")
	}
	page.MustEval(`()=>document.getElementById('prov-test-generation').click()`)
	if page.MustEval(`()=>window.providerFixture.tests.length`).Int() != 0 {
		t.Fatal("disabled-budget generation test reached the provider test endpoint")
	}
	page.MustEval(`()=>{const name=document.getElementById('prov-name');name.value='Gemma4 draft';name.dispatchEvent(new Event('input',{bubbles:true}));window.providerFixture.nextCode='gateway_auth_failed';document.getElementById('prov-test-metadata').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===1&&document.getElementById('prov-diagnostics-help')&&!document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.dataset.state==='error'&&result.textContent.includes('Gemma4 draft')&&result.textContent.toLowerCase().includes('credentials')&&!result.textContent.includes('gateway_auth_failed')&&!result.textContent.includes('private-upstream-fixture-message')&&window.providerFixture.tests[0].provider.name==='Gemma4 draft'}`).Bool() {
		t.Fatal("authentication failure did not show a named, localized safe diagnosis")
	}
	page.MustEval(`()=>{window.__providerHelpClicks=0;document.getElementById('prov-diagnostics-help').addEventListener('click',()=>window.__providerHelpClicks++)}`)
	page.MustElement("#prov-diagnostics-help").MustClick()
	waitForJSBool(t, page, `()=>window.__providerHelpClicks===1`)
	waitForJSBool(t, page, `()=>document.activeElement?.id==='prov-key'&&document.querySelector('[data-prov-tab="auth"]').getAttribute('aria-selected')==='true'`)
	if !page.MustEval(`()=>document.activeElement?.id==='prov-key'&&document.getElementById('prov-name').value==='Gemma4 draft'&&document.querySelector('[data-prov-tab="auth"]').getAttribute('aria-selected')==='true'`).Bool() {
		t.Fatalf("credential help did not focus the existing field or preserve the modal draft: %s", page.MustEval(`()=>{const help=document.getElementById('prov-diagnostics-help');return JSON.stringify({active:document.activeElement?.id,name:document.getElementById('prov-name')?.value,authSelected:document.querySelector('[data-prov-tab="auth"]')?.getAttribute('aria-selected'),helpClick:typeof help?.onclick,fieldExists:!!document.getElementById('prov-key'),helpClicks:window.__providerHelpClicks})}`).Str())
	}
	page.MustEval(`()=>{const name=document.getElementById('prov-name');name.value='Route draft';name.dispatchEvent(new Event('input',{bubbles:true}));window.providerFixture.nextCode='gateway_route_unavailable';document.querySelector('[data-prov-tab="diagnostics"]').click();document.getElementById('prov-test-metadata').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===2&&document.getElementById('prov-diagnostics-help')&&!document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.textContent.includes('Route draft')&&result.textContent.toLowerCase().includes('address')&&!result.textContent.includes('gateway_route_unavailable')&&!result.textContent.includes('private-upstream-fixture-message')}`).Bool() {
		t.Fatal("route failure did not show a named, localized safe diagnosis")
	}
	page.MustElement("#prov-diagnostics-help").MustClick()
	waitForJSBool(t, page, `()=>document.activeElement?.id==='prov-url'&&document.querySelector('[data-prov-tab="identity"]').getAttribute('aria-selected')==='true'`)
	if !page.MustEval(`()=>document.activeElement?.id==='prov-url'&&document.getElementById('prov-name').value==='Route draft'&&document.querySelector('[data-prov-tab="identity"]').getAttribute('aria-selected')==='true'`).Bool() {
		t.Fatal("route help did not focus the URL field or preserve the modal draft")
	}
	page.MustEval(`()=>{const name=document.getElementById('prov-name');name.value='Manifest draft';name.dispatchEvent(new Event('input',{bubbles:true}));window.providerFixture.nextCode='gateway_route_unavailable';document.getElementById('provider-dialog-cancel-btn').click();}`)
	waitForJSBool(t, page, `()=>!document.getElementById('provider-dialog')`)
	page.MustEval(`()=>providerEdit(1)`)
	waitForJSBool(t, page, `()=>!!document.getElementById('prov-test-metadata')`)
	page.MustElement(`[data-prov-tab="diagnostics"]`).MustClick()
	page.MustEval(`()=>{const name=document.getElementById('prov-name');name.value='Manifest draft';name.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('prov-test-metadata').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===3&&document.getElementById('prov-diagnostics-help')&&!document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')`)
	page.MustElement("#prov-diagnostics-help").MustClick()
	if !page.MustEval(`()=>window.providerFixture.opens.length===1&&window.providerFixture.opens[0].url.endsWith('/config#manifest')&&window.providerFixture.opens[0].target==='_blank'&&document.getElementById('provider-dialog')&&document.getElementById('prov-name').value==='Manifest draft'`).Bool() {
		t.Fatal("Manifest help did not open the correct setting separately or preserve the unsaved provider draft")
	}
	page.MustEval(`()=>window.AuraConfigState.markSaved('budget.enabled',true)`)
	waitForJSBool(t, page, `()=>!document.getElementById('prov-test-generation').disabled&&document.getElementById('prov-generation-budget-hint').classList.contains('is-hidden')`)
	verifyBudgetDescription(false)
	page.MustEval(`()=>{window.providerFixture.nextCode='gateway_auth_failed';document.getElementById('prov-test-generation').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===4&&document.getElementById('prov-test-generation').dataset.configActionBusy==='false'&&document.getElementById('prov-diagnostics-help')&&!document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.dataset.state==='error'&&result.textContent.toLowerCase().includes('credentials')&&!result.textContent.includes('gateway_auth_failed')&&!result.textContent.includes('private-upstream-fixture-message')&&window.providerFixture.tests[3].probe_kind==='generation'}`).Bool() {
		t.Fatalf("confirmed generation authentication failure did not show safe, localized guidance: %s", page.MustEval(`()=>JSON.stringify({result:document.getElementById('prov-test-result')?.textContent,state:document.getElementById('prov-test-result')?.dataset.state,code:window.providerFixture.nextCode,probe:window.providerFixture.tests[3]?.probe_kind,help:document.getElementById('prov-diagnostics-help')?.textContent})`).Str())
	}
	page.MustEval(`()=>{window.providerFixture.nextCode='gateway_rate_limited';document.getElementById('prov-test-generation').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===5&&document.getElementById('prov-test-generation').dataset.configActionBusy==='false'`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.dataset.state==='error'&&result.textContent.toLowerCase().includes('rate limit')&&!result.textContent.includes('gateway_rate_limited')&&!result.textContent.includes('private-upstream-fixture-message')&&document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')}`).Bool() {
		t.Fatal("rate-limited generation probe did not show safe guidance without a retry action")
	}
	page.MustEval(`()=>{window.providerFixture.nextCode='opaque_upstream_failure';document.getElementById('prov-test-generation').click();}`)
	waitForJSBool(t, page, `()=>window.providerFixture.tests.length===6&&document.getElementById('prov-test-generation').dataset.configActionBusy==='false'`)
	if !page.MustEval(`()=>{const result=document.getElementById('prov-test-result');return result.dataset.state==='error'&&result.textContent.includes('test for provider')&&!result.textContent.includes('opaque_upstream_failure')&&!result.textContent.includes('private-upstream-fixture-message')&&document.getElementById('prov-diagnostics-help').classList.contains('is-hidden')}`).Bool() {
		t.Fatal("unknown generation failure did not retain generic, non-leaking feedback")
	}
	page.MustEval(`()=>window.AuraConfigState.markSaved('budget.enabled',false)`)
	waitForJSBool(t, page, `()=>document.getElementById('prov-test-generation').disabled&&!document.getElementById('prov-test-metadata').disabled&&!document.getElementById('prov-generation-budget-hint').classList.contains('is-hidden')`)
	verifyBudgetDescription(true)
	page.MustEval(`()=>document.getElementById('prov-test-generation').click()`)
	if page.MustEval(`()=>window.providerFixture.tests.length`).Int() != 6 {
		t.Fatal("model test ignored the disabled-budget UI guard")
	}
}

func TestProviderSafetyLocalesComplete(t *testing.T) {
	var baseline map[string]string
	data, err := os.ReadFile(filepath.Join("lang", "config", "providers", "en.json"))
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(data, &baseline); err != nil {
		t.Fatal(err)
	}
	keys := []string{"save_success", "revision_conflict", "reload_saved", "remove_credential", "url_invalid", "tab_diagnostics", "diagnostics_help", "saved_test_help", "metadata_test", "generation_test", "generation_confirm", "test_generation_not_tested", "test_generation_budget_disabled", "budget_settings", "test_metadata_ok", "test_generation_ok", "test_unsupported", "test_stale", "test_failed", "test_gateway_auth_failed", "test_gateway_route_unavailable", "test_gateway_rate_limited", "test_help_auth", "test_help_route", "test_help_manifest", "unnamed_profile", "status_unknown", "runtime_active", "runtime_inactive", "oauth_connected", "oauth_expired", "status_detail", "invalid_credential", "runtime_incomplete", "limit_source_model_only_fallback", "missing_references"}
	for _, locale := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		data, err := os.ReadFile(filepath.Join("lang", "config", "providers", locale+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var translated map[string]string
		if err = json.Unmarshal(data, &translated); err != nil {
			t.Fatal(err)
		}
		for _, key := range keys {
			full := "config.providers." + key
			if translated[full] == "" {
				t.Errorf("%s misses %s", locale, key)
			}
			if locale != "en" && translated[full] == baseline[full] {
				t.Errorf("%s uses English for %s", locale, key)
			}
		}
	}
}
