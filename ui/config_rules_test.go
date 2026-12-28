package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestConfigRulesSectionContract(t *testing.T) {
	t.Parallel()

	mainJS := readDesktopAssetText(t, "js/config/main.js")
	for _, marker := range []string{
		"config.section.rules.label",
		"rules: { m: 'rules', fn: 'renderRulesSection' }",
		"window.AURAGO_BUILD_VERSION",
	} {
		if !strings.Contains(mainJS, marker) {
			t.Fatalf("config main JS missing rules marker %q", marker)
		}
	}

	rulesJS := readDesktopAssetText(t, "cfg/rules.js")
	for _, marker := range []string{
		"async function renderRulesSection",
		"/api/config/rules",
		"rules-summary-card",
		"rules-list-header",
		"rules-editor-kicker",
		`aria-pressed="${selectedState}"`,
		`aria-controls="rules-editor"`,
		`card.setAttribute('aria-pressed', selected ? 'true' : 'false')`,
		"rulesRefreshSelectedCard();",
		"loadSequence !== rulesState.loadSequence",
		"selectionSequence !== rulesState.selectionSequence",
		"rulesState.selectionSequence++",
		"rules-field-panel",
		"rules-design-input",
		"rules-rule-input",
		"rules-tools-select",
		"rules-workflows-select",
		"rulesAddTarget('${kind}')",
		"function rulesAddTarget(kind)",
		"showConfirm(",
		"'docker'",
		"'ansible'",
		"'proxmox'",
	} {
		if !strings.Contains(rulesJS, marker) {
			t.Fatalf("rules config module missing marker %q", marker)
		}
	}
	if strings.Contains(rulesJS, "alert(") {
		t.Fatal("rules config module must use modals/toasts instead of alert()")
	}

	rulesCSS := readDesktopAssetText(t, "css/config.css")
	for _, marker := range []string{
		".rules-summary-card",
		".rules-list-header",
		".rules-field-panel",
		".rules-editor-kicker",
	} {
		if !strings.Contains(rulesCSS, marker) {
			t.Fatalf("rules config CSS missing polish marker %q", marker)
		}
	}
}

func TestConfigRulesLatestSelectionWinsBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOriginWith(t, "en", true, nil) + "/config#overview").Timeout(60 * time.Second)
	defer page.MustClose()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	got := page.MustEval(`async()=>{
 const originalFetch=window.fetch;
 const originalConfirm=window.showConfirmDialog;
 const response=(body,status=200)=>new Response(JSON.stringify(body),{status:status,headers:{'Content-Type':'application/json'}});
 const rule=(id,title)=>({rule:{id:id,title:title,enabled:true,priority:10,body:'synthetic '+title},design:''});
 window.__rulesFixtureRows=[{id:'a',title:'Alpha',enabled:true},{id:'b',title:'Beta',enabled:true}];
 window.__rulesDeferred=false;
 window.__rulesPending=[];
 window.fetch=(url,options={})=>{
  const path=String(url);
  const method=String(options.method||'GET').toUpperCase();
  if(path==='/api/config/rules'&&method==='GET')return Promise.resolve(response({enabled:true,rules:window.__rulesFixtureRows,candidates:{}}));
  if(path==='/api/config/rules/a'&&method==='DELETE'){
   window.__rulesFixtureRows=window.__rulesFixtureRows.filter(row=>row.id!=='a');
   return Promise.resolve(response({ok:true}));
  }
  if(path.startsWith('/api/config/rules/')&&method==='GET'){
   const id=decodeURIComponent(path.slice('/api/config/rules/'.length));
   if(window.__rulesDeferred)return new Promise(resolve=>window.__rulesPending.push({id:id,resolve:resolve}));
   return Promise.resolve(response(rule(id,id==='a'?'Alpha current':'Beta current')));
  }
  return originalFetch(url,options);
 };
 try{
  await selectSection('rules',{scrollBehavior:'auto'});
  if(document.querySelector('.rules-editor-title')?.textContent.trim()!=='Alpha current')return 'initial rule did not load';
  const finish=(item,body,status=200)=>item.resolve(response(body,status));

  window.__rulesDeferred=true;
  window.__rulesPending=[];
  const firstA=rulesSelect('a');
  const middleB=rulesSelect('b');
  const lastA=rulesSelect('a');
  if(window.__rulesPending.length!==3)return 'A-B-A requests were not queued';
  finish(window.__rulesPending[2],rule('a','Alpha latest'));
  await lastA;
  finish(window.__rulesPending[1],rule('b','Beta stale'));
  await middleB;
  finish(window.__rulesPending[0],rule('a','Alpha stale'));
  await firstA;
  if(rulesState.selected!=='a'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Alpha latest'||document.getElementById('rules-id-input')?.value!=='a')return 'A-B-A stale response replaced the selected rule';
  if(document.querySelector('.rules-card[data-rule-id="a"]')?.getAttribute('aria-pressed')!=='true'||document.querySelector('.rules-card[data-rule-id="b"]')?.getAttribute('aria-pressed')!=='false')return 'A-B-A pressed state disagrees with the editor';

  window.__rulesPending=[];
  const lateError=rulesSelect('b');
  window.__rulesDeferred=false;
  await rulesSelect('a');
  finish(window.__rulesPending[0],{error:'synthetic late error'},500);
  await lateError;
  if(rulesState.selected!=='a'||document.querySelector('.rules-editor-title')?.textContent.trim()!=='Alpha current')return 'late error replaced the current editor';

  window.__rulesDeferred=true;
  window.__rulesPending=[];
  const lateNew=rulesSelect('a');
  rulesNew();
  finish(window.__rulesPending[0],rule('a','Alpha after new'));
  await lateNew;
  if(rulesState.selected!==null||rulesState.current?.rule?.id!==''||document.querySelector('.rules-card[aria-pressed="true"]'))return 'late response replaced the new-rule editor';

  window.__rulesDeferred=false;
  await rulesSelect('a');
  window.__rulesDeferred=true;
  window.__rulesPending=[];
  const lateDelete=rulesSelect('b');
  window.__rulesDeferred=false;
  await rulesSelect('a');
  window.showConfirmDialog=async()=>({confirmed:true});
  await rulesDelete();
  if(window.__rulesPending.length!==1)return 'deleted-rule race request was not queued';
  window.__lateDeleteResolve=window.__rulesPending[0].resolve;
  window.__lateDeletePromise=lateDelete;
  return 'delete-pending';
 }finally{
  window.fetch=originalFetch;
  window.showConfirmDialog=originalConfirm;
  delete window.__rulesFixtureRows;
  delete window.__rulesDeferred;
  delete window.__rulesPending;
 }
}`).String()
	if got != "delete-pending" {
		t.Fatalf("rules selection race: %s", got)
	}
	waitForJSBool(t, page, `()=>rulesState.selected==='b'&&rulesState.rules.length===1&&rulesState.rules[0].id==='b'&&document.querySelector('.rules-editor-title')?.textContent.trim()==='Beta current'`)
	late := page.MustEval(`async()=>{
 const response=new Response(JSON.stringify({rule:{id:'b',title:'Beta before deletion',enabled:true,priority:10,body:'synthetic stale'},design:''}),{status:200,headers:{'Content-Type':'application/json'}});
 window.__lateDeleteResolve(response);
 await window.__lateDeletePromise;
 const unchanged=rulesState.selected==='b'&&rulesState.rules.length===1&&rulesState.rules[0].id==='b'&&document.querySelector('.rules-editor-title')?.textContent.trim()==='Beta current';
 delete window.__lateDeleteResolve;
 delete window.__lateDeletePromise;
 return unchanged;
}`).Bool()
	if !late {
		t.Fatal("late response restored deleted or stale rule data")
	}
}

func TestConfigRulesTranslationsExistInAllLocales(t *testing.T) {
	t.Parallel()

	files, err := filepath.Glob(filepath.Join("lang", "config", "sections", "*.json"))
	if err != nil {
		t.Fatalf("glob section translations: %v", err)
	}
	if len(files) < 15 {
		t.Fatalf("expected all config section language files, got %d", len(files))
	}
	for _, path := range files {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("unmarshal %s: %v", path, err)
		}
		for _, key := range []string{
			"config.section.rules.label",
			"config.section.rules.desc",
		} {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing %s", path, key)
			}
		}
	}
}

func TestConfigRulesEditorTranslationsExistInAllLocales(t *testing.T) {
	t.Parallel()

	files, err := filepath.Glob(filepath.Join("lang", "config", "rules", "*.json"))
	if err != nil {
		t.Fatalf("glob rules translations: %v", err)
	}
	if len(files) < 15 {
		t.Fatalf("expected all config rules language files, got %d", len(files))
	}
	for _, path := range files {
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("unmarshal %s: %v", path, err)
		}
		for _, key := range []string{
			"config.rules.disabled",
			"config.rules.active",
			"config.rules.inactive",
			"config.rules.system_status",
			"config.rules.total",
			"config.rules.rule_list",
			"config.rules.targeting",
			"config.rules.markdown_editor",
			"config.rules.add_target",
			"config.rules.select_tool",
			"config.rules.select_workflow",
		} {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing %s", path, key)
			}
		}
	}
}
