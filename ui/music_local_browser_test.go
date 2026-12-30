package ui

import (
	"encoding/json"
	"github.com/go-rod/rod/lib/proto"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestLocalMusicConfigBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview").Timeout(30 * time.Second)
	page.MustWaitLoad()
	page.MustSetViewport(390, 844, 1, false)
	defer func() {
		_, _ = page.Eval(`() => window.removeEventListener('beforeunload',handleConfigBeforeUnload)`)
		_ = page.Close()
	}()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
  configData.music_generation={enabled:true,provider:'aurago-acestep-local',local:{backend:'vulkan',device:'auto',vram_reserve_gb:0,timeout_seconds:1800}};
  AuraConfigState.init(configData);
  const original=window.fetch;window.musicActions=[];
  window.musicRuntime={state:'ready',ready:true,release_ready:true,devices:[],profile:{device:{backend:'vulkan',name:'<img src=x onerror=window.musicInjection=true>',free_gb:12},model:'turbo',lm_model:'',max_duration:120}};
  window.fetch=async(url,options={})=>{
   if(!String(url).startsWith('/api/music-generation/'))return original(url,options);
   musicActions.push({url,method:options.method||'GET',body:options.body});
   const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
   if(String(url)==='/api/music-generation/test'&&window.musicTestError)return response({error:musicTestError},window.musicTestStatus||503);
   if(options.method==='POST'&&window.musicActionError)return response({message:musicActionError},403);
   if(options.method==='POST'&&window.holdMusicAction)return new Promise(resolve=>window.finishMusicAction=value=>{window.musicRuntime=value;resolve(response(value,202));});
   if(options.method!=='POST'&&window.failMusicStatus)throw new Error('offline');
   if(options.method!=='POST'&&window.holdMusicStatus){window.holdMusicStatus=false;return new Promise(resolve=>window.finishMusicStatus=value=>resolve(response(value)));}
   return response(musicRuntime);
  };
 }`)
	page.MustEval(`async () => {await selectSection('music_generation');resetDirtySnapshot();}`)
	waitForJSBool(t, page, `() => document.querySelector('#music-local-status')?.textContent.includes('turbo')`)
	if !page.MustEval(`() => {
    const provider = document.querySelector('select[data-path="music_generation.provider"]');
    return provider.value === 'aurago-acestep-local' && provider.selectedOptions[0].text === 'Lokale Musik' &&
        provider.querySelectorAll('option[value="aurago-acestep-local"]').length === 1;
  }`).Bool() {
		t.Fatal("local music must appear once under its translated name")
	}
	if !page.MustEval(`() => document.querySelector('[data-path="music_generation.local.backend"]').value==='vulkan' && document.querySelector('#music-local-status').textContent.includes('VULKAN') && [...document.querySelectorAll('[data-path="music_generation.local.backend"] option')].map(o=>o.value).join(',')==='auto,cuda,rocm,xpu,vulkan,cpu'`).Bool() {
		t.Fatal("Vulkan selection, effective status or existing backends missing")
	}
	if !page.MustEval(`() => document.querySelector('[data-path="music_generation.local.vram_reserve_gb"]').value==='0' && !window.musicInjection && !document.querySelector('#music-local-status img')`).Bool() {
		t.Fatal("unsafe status or lost reserve zero")
	}
	if !page.MustEval(`() => document.body.textContent.includes('große Runtime- und Modelldateien')&&document.body.textContent.includes('GPU-Ressourcen')&&document.body.textContent.includes('Der Verbindungstest weckt den Standby-Dienst nicht')`).Bool() {
		t.Fatal("first-start resource requirements or passive connection-test behavior are not explained")
	}
	page.MustEval(`async () => {isDirty=true;await musicLocalAction('recheck');}`)
	if page.MustEval(`() => musicActions.some(r=>r.method==='POST')`).Bool() {
		t.Fatal("unsaved setup ran")
	}
	page.MustEval(`async () => {isDirty=false;await musicLocalAction('recheck');}`)
	if !page.MustEval(`() => musicActions.some(r=>r.method==='POST' && JSON.parse(r.body).action==='recheck')`).Bool() {
		t.Fatal("recheck did not post")
	}
	page.MustEval(`async () => {await musicTestConnection();}`)
	if !page.MustEval(`() => {const r=musicActions.find(a=>a.url==='/api/music-generation/test');return !!r&&r.method==='POST'&&JSON.parse(r.body).draft.music_generation.provider==='aurago-acestep-local'&&document.querySelector('#music-test-result').dataset.state==='success'&&!document.querySelector('#music-test-btn').disabled;}`).Bool() {
		t.Fatal("music test did not send the draft or show a result")
	}
	page.MustEval(`() => {window.musicActionsBeforeStandby=musicActions.filter(a=>a.url==='/api/music-generation/local/action').length;}`)
	page.MustEval(`async () => {window.musicRuntime={state:'standby',ready:false,release_ready:true,devices:[]};window.musicTestError='acestep_standby';await musicLocalRefresh();await musicTestConnection();}`)
	if !page.MustEval(`() => {const status=document.querySelector('#music-local-status').textContent;const result=document.querySelector('#music-test-result');return status.includes('Standby')&&status.includes('Bedarf')&&result.dataset.state==='warning'&&result.classList.contains('is-warning')&&!result.classList.contains('is-danger')&&!result.textContent.includes('Fehlgeschlagen')&&result.textContent.includes('Verbindungstest weckt ihn nicht')&&!result.textContent.includes('acestep_')&&musicActions.filter(a=>a.url==='/api/music-generation/local/action').length===musicActionsBeforeStandby&&!musicActions.some(a=>a.url.endsWith('/generate'));}`).Bool() {
		t.Fatal("standby status and connection-test result are unclear, or the test started generation")
	}
	page.MustEval(`async () => {window.musicTestError='acestep_starting';window.musicRuntime={state:'starting',ready:false,release_ready:true,devices:[]};await musicLocalRefresh();await musicTestConnection();}`)
	if !page.MustEval(`() => document.querySelector('#music-test-result').dataset.state==='warning'&&document.querySelector('#music-local-status').textContent.includes('Dienst startet')&&document.querySelector('#music-test-result').textContent.includes('Dienst startet gerade')&&!document.querySelector('#music-test-result').textContent.includes('acestep_')`).Bool() {
		t.Fatal("starting worker is not distinguished from standby or failure")
	}
	page.MustEval(`async () => {window.musicTestError='acestep_busy';window.musicRuntime={state:'busy',ready:false,release_ready:true,devices:[]};await musicLocalRefresh();await musicTestConnection();}`)
	if !page.MustEval(`() => document.querySelector('#music-test-result').dataset.state==='warning'&&document.querySelector('#music-test-result').textContent.includes('Dienst wird gerade verwendet')&&!document.querySelector('#music-test-result').textContent.includes('acestep_')`).Bool() {
		t.Fatal("busy worker is not distinguished from standby or failure")
	}
	for _, tc := range []struct {
		code   string
		status int
	}{
		{"acestep_not_ready", 503},
		{"acestep_models_not_ready", 503},
		{"acestep_profile_changed", 503},
		{"acestep_unknown", 503},
		{"acestep_standby", 403},
	} {
		if !page.MustEval(`async (code, status) => {
			window.musicTestError = code;
			window.musicTestStatus = status;
			await musicTestConnection();
			const line = document.querySelector('#music-test-result');
			return line.dataset.state === 'error' && line.classList.contains('is-danger') &&
				line.textContent.includes('Fehlgeschlagen') && !line.textContent.includes('acestep_');
		}`, tc.code, tc.status).Bool() {
			t.Fatalf("music readiness error %q (%d) lost its failure state", tc.code, tc.status)
		}
	}
	page.MustEval(`() => {window.musicTestError='';delete window.musicTestStatus;window.musicRuntime={state:'ready',ready:true,release_ready:true,devices:[]};}`)
	page.MustEval(`async () => {await musicLocalRefresh();}`)
	if page.MustEval(`() => document.querySelector('[data-path="music_generation.local.vram_reserve_gb"]').value!=='0'`).Bool() {
		t.Fatal("poll overwrote settings")
	}
	// Hold both an older status response and the command response to verify
	// immediate feedback and prevent late polling from undoing that feedback.
	page.MustEval(`() => {window.holdMusicAction=true;window.holdMusicStatus=true;window.oldMusicPoll=musicLocalRefresh();window.postsBefore=musicActions.filter(r=>r.method==='POST').length;}`)
	page.MustElement(`[data-music-local-action="start"]`).MustClick()
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').textContent.includes('gestartet') && [...document.querySelectorAll('[data-music-local-action]')].every(b=>b.disabled)`).Bool() {
		t.Fatal("slow action has no immediate feedback or duplicate protection")
	}
	page.MustEval(`async () => {await musicLocalAction('start');await musicLocalAction('stop');finishMusicStatus({state:'stopped',ready:false});await oldMusicPoll;}`)
	if !page.MustEval(`() => musicActions.filter(r=>r.method==='POST').length===postsBefore+1 && document.querySelector('#music-local-feedback').textContent.includes('gestartet')`).Bool() {
		t.Fatal("duplicate submission or stale status overwrote action")
	}
	page.MustEval(`() => finishMusicAction({state:'probing',pending:true,ready:false,release_ready:true,devices:[]})`)
	waitForJSBool(t, page, `() => document.querySelector('#music-local-status').textContent.includes('Hardwareprüfung') && !document.querySelector('[data-music-local-action="stop"]').disabled`)
	if !page.MustEval(`() => document.querySelector('[data-music-local-action="start"]').disabled && !document.querySelector('#music-local-progress').hidden && !document.querySelector('#music-local-progress').hasAttribute('value')`).Bool() {
		t.Fatal("background work missing progress or duplicate protection")
	}
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		page.MustElement("#music-local-actions").MustScrollIntoView()
		if err := os.WriteFile(filepath.Join(dir, "music-action-progress.png"), page.MustScreenshot(), 0644); err != nil {
			t.Fatal(err)
		}
	}
	page.MustEval(`async () => {window.musicRuntime={state:'ready',pending:false,ready:true,release_ready:true,devices:[]};await musicLocalRefresh();}`)
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').classList.contains('is-success') && !document.querySelector('[data-music-local-action="start"]').disabled`).Bool() {
		t.Fatal("start completion missing")
	}
	page.MustElement(`[data-music-local-action="stop"]`).MustClick()
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').textContent.includes('gestoppt') && document.querySelector('[data-music-local-action="stop"]').disabled`).Bool() {
		t.Fatal("stop feedback missing")
	}
	page.MustEval(`() => finishMusicAction({state:'ready',pending:true,ready:true,release_ready:true,devices:[]})`)
	waitForJSBool(t, page, `() => document.querySelector('#music-local-status').textContent.includes('Aktion wird ausgeführt')`)
	page.MustEval(`async () => {window.musicRuntime={state:'stopped',pending:false,ready:false,release_ready:true,devices:[]};await musicLocalRefresh();}`)
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').textContent.includes('Modelle bleiben erhalten') && document.querySelector('#music-local-feedback').classList.contains('is-success')`).Bool() {
		t.Fatal("stop completion missing")
	}
	page.MustEval(`async () => {window.musicActionError='<img src=x onerror=window.musicInjection=true>';await musicLocalAction('recheck');await musicLocalRefresh();}`)
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').textContent.includes('Aktion fehlgeschlagen') && !document.querySelector('#music-local-feedback img') && !window.musicInjection`).Bool() {
		t.Fatal("poll erased action failure or injected markup")
	}
	page.MustEval(`() => {window.musicActionError='';}`)
	page.MustElement(`[data-music-local-action="recheck"]`).MustClick()
	page.MustEval(`() => finishMusicAction({state:'error',error_code:'acestep_release_not_published',pending:true,ready:false,release_ready:false,devices:[]})`)
	waitForJSBool(t, page, `() => document.querySelector('#music-local-status').textContent.includes('AuraGo aktualisieren')`)
	page.MustEval(`async () => {window.musicRuntime.pending=false;await musicLocalRefresh();}`)
	if !page.MustEval(`() => document.querySelector('#music-local-feedback').classList.contains('is-danger') && document.querySelector('#music-local-feedback').textContent.includes('AuraGo aktualisieren') && !document.querySelector('[data-music-local-action="recheck"]').disabled`).Bool() {
		t.Fatal("background failure was not reported")
	}
	page.MustEval(`async () => {window.failMusicStatus=true;await musicLocalRefresh();}`)
	if !page.MustEval(`() => document.querySelector('#music-local-status').textContent.includes('Status nicht erreichbar')`).Bool() {
		t.Fatal("lost status connection has no feedback")
	}
	page.MustEval(`() => musicLocalRenderStatus({state:'loading',ready:false,release_ready:true,downloaded_bytes:86,total_bytes:100})`)
	if !page.MustEval(`() => !document.querySelector('#music-local-status').textContent.includes('%') && !document.querySelector('#music-local-progress').hidden && !document.querySelector('#music-local-progress').hasAttribute('value')`).Bool() {
		t.Fatal("model loading displays stale download progress")
	}
	if !page.MustEval(`() => {
    const field = name => document.querySelector('[data-path="music_generation.local.'+name+'"]');
    const select = (name, value) => {const e=field(name); e.value=value; e.dispatchEvent(new Event('change',{bubbles:true}));};
    if (field('model')?.value !== '' || field('model').selectedOptions[0].text !== 'ACE-Step 1.5' || document.querySelector('[data-music-flash-speed]')) return false;
    select('backend','cuda');
    select('device','cuda:1');
    select('timeout_seconds','1690');
    select('model','ace-music-v1-flash-q4');
    const local = configData.music_generation.local;
    const provider = document.querySelector('select[data-path="music_generation.provider"]');
    const warning = document.querySelector('[data-music-flash-speed]');
    const ok = local.model==='ace-music-v1-flash-q4' && local.backend==='auto' && local.device==='auto' &&
        warning?.offsetHeight > 0 && warning.scrollWidth <= warning.clientWidth &&
        warning.textContent.includes('schwächeren Grafikkarten') && warning.textContent.includes('iGPU') && warning.textContent.includes('sehr langsam') &&
        provider.selectedOptions[0].text==='Lokale Musik' && !provider.querySelector('[data-config-choice-preserved]') &&
        field('vram_reserve_gb').value==='0' && field('timeout_seconds').value==='1690' && field('device').value==='auto' && field('backend').options.length===2 &&
        field('backend').options[1].value==='vulkan' && !!document.querySelector('[data-music-flash-help] a[href="https://acemusic.ai"]') &&
        musicLocalError('acestep_no_compatible_gpu').includes('5 GiB') && isDirty;
    select('model','');
    return ok && !document.querySelector('[data-music-flash-help], [data-music-flash-speed]') && field('backend').options.length===6;
  }`).Bool() {
		t.Fatal("Flash selection, performance warning, device reset, license link or switching back to ACE-Step failed")
	}
	if !page.MustEval(`() => {
    configData.music_generation.provider = 'removed-provider';
    renderMusicGenerationSection(null);
    const selected = document.querySelector('select[data-path="music_generation.provider"]').selectedOptions[0];
    return selected.value === 'removed-provider' && selected.hasAttribute('data-config-choice-preserved') &&
        selected.text === 'removed-provider (fehlt)';
  }`).Bool() {
		t.Fatal("a missing provider must remain selected and visibly marked")
	}
}

func TestLocalMusicNoisemakerBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	var locale map[string]string
	_ = json.Unmarshal(mustReadUIFile(t, "lang/desktop/en.json"), &locale)
	translations, _ := json.Marshal(locale)
	scripts := ""
	for _, name := range []string{"noisemaker-menus", "noisemaker-library", "noisemaker-player", "noisemaker-create", "noisemaker"} {
		scripts += `<script>` + string(mustReadUIFile(t, "js/desktop/apps/"+name+".js")) + `</script>`
	}
	markup := `<!doctype html><meta charset="utf-8"><style>` + string(mustReadUIFile(t, "css/desktop-app-noisemaker.css")) + `body{margin:0;width:360px}#host{height:900px}input{max-width:100%}</style><div id="host"></div><script>window.SYSTEM_LANG='en';window.locale=` + string(translations) + `;</script>` + scripts + `<script>
 window.requests=[];window.caps={enabled:true,supports_controls:true,supports_lyrics:true,local:{ready:true,state:'ready',profile:{max_duration:120,lm_model:'',model:'turbo'}}};
 const ctx={t:(k,p={})=>(locale[k]||k).replace(/{{(\w+)}}/g,(_,name)=>p[name]??''),esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),notify:()=>{},api:async(path,options={})=>{
 requests.push({path,body:options.body,id:options.headers?.['X-AuraGo-Generation-ID']});
 if(path.endsWith('/state'))return caps;
 if(path.includes('/tracks'))return {items:[],total:0};
 if(path.endsWith('/generate') && window.holdSong)return new Promise((resolve,reject)=>{
    options.signal.addEventListener('abort',()=>{window.songAborted=true;reject(new DOMException('Aborted','AbortError'));},{once:true});
    window.failSong=code=>reject(Object.assign(new Error('HTTP error'),{body:{code}}));
    window.finishSong=()=>resolve({status:'ok',title:'Piano',media_id:42,web_path:'/files/audio/piano.mp3',track:{id:42,web_path:'/files/audio/piano.mp3'}});
 });
 if(path.endsWith('/generate'))return {title:'Piano',web_path:'',daily_used:1};return {};
 }};NoisemakerApp.render(document.getElementById('host'),'music-test',ctx);
 </script>`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(markup))
	}))
	defer server.Close()
	browser := newSmokeBrowser(t)
	page := browser.MustPage(server.URL).Timeout(20 * time.Second)
	_ = page.SetViewport(&proto.EmulationSetDeviceMetricsOverride{Width: 360, Height: 900, DeviceScaleFactor: 1, Mobile: false})
	page.MustWaitLoad()
	defer page.Close()
	waitForJSBool(t, page, `() => !!document.querySelector('[data-nm-mode="custom"]')`)
	page.MustElement(`[data-nm-mode="custom"]`).MustClick()
	waitForJSBool(t, page, `() => !!document.querySelector('[data-nm-field="seed"]')`)
	if !page.MustEval(`() => {const grid=document.querySelector('.nm-local-controls');return grid.scrollWidth<=grid.clientWidth+1;}`).Bool() {
		t.Fatal("controls overflow narrow view")
	}
	page.MustEval(`() => {for(const [field,value] of Object.entries({idea:'Piano',duration_seconds:'120',seed:'0',bpm:'100',vocal_language:'de'})){const el=document.querySelector('[data-nm-field="'+field+'"]');el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}}`)
	if !page.MustElement(`[data-nm-create-btn]`).MustProperty("disabled").Bool() {
		t.Fatal("missing local lyrics accepted")
	}
	page.MustEval(`() => {const el=document.querySelector('[data-nm-field="instrumental"]');el.checked=true;el.dispatchEvent(new Event('input',{bubbles:true}));}`)
	page.MustElement(`[data-nm-create-btn]`).MustClick()
	waitForJSBool(t, page, `() => requests.some(r=>r.path.endsWith('/generate'))`)
	if !page.MustEval(`() => {const p=JSON.parse(requests.find(r=>r.path.endsWith('/generate')).body);return p.seed===0&&p.bpm===100&&p.duration_seconds===120&&p.vocal_language==='de';}`).Bool() {
		t.Fatal("controls not forwarded")
	}
	if page.MustEval(`() => requests.some(r=>r.path.startsWith('/api/music-generation'))`).Bool() {
		t.Fatal("desktop used admin surface")
	}
	page.MustEval(`() => {
    NoisemakerApp.dispose('music-test');
    caps.model='ace-music-v1-flash-q4';caps.provider_type='acestep';caps.local={state:'standby',ready:false};caps.local_timeout_seconds=900;
    NoisemakerApp.render(document.getElementById('host'),'music-test',ctx);
  }`)
	waitForJSBool(t, page, `() => !!document.querySelector('.nm-music-credit:not([hidden])')`)
	page.MustEval(`() => document.querySelector('[data-nm-mode="custom"]').click()`)
	if !page.MustEval(`() => {
    const credit=document.querySelector('.nm-music-credit');
    const box=credit.getBoundingClientRect();
    const input = (field,value) => {const e=document.querySelector('[data-nm-field="'+field+'"]'); if(e.type==='checkbox') e.checked=value; else e.value=value; e.dispatchEvent(new Event('input',{bubbles:true}));};
    input('idea','Piano');
    input('instrumental',false);
    const lyricsRequired = !document.querySelector('[data-nm-lyrics-required-hint]').hidden && document.querySelector('[data-nm-create-btn]').disabled;
    input('instrumental',true);
    const hint=document.querySelector('[data-nm-reason]').textContent;
    return lyricsRequired && credit.href==='https://acemusic.ai/' && credit.textContent==='ACE Music' && box.width>0 && box.right<=360 &&
        hint.includes('30 sec') && hint.includes('15 min') && !hint.includes('1–2') &&
        document.querySelector('[data-nm-field="duration_seconds"]').max==='120' &&
        document.querySelector('[data-nm-field="duration_seconds"]').value==='30' &&
        !document.querySelector('[data-nm-create-btn]').disabled;
  }`).Bool() {
		t.Fatal("Flash credit, standby generation or first-use limits missing on a narrow screen")
	}
	if !page.MustEval(`() => {
    document.querySelector('[data-nm-mode="simple"]').click();
    const duration=document.querySelector('[data-nm-field="duration_seconds"]');
    if(duration?.value!=='30'||!duration.offsetHeight)return false;
    duration.value='20';duration.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('[data-nm-mode="custom"]').click();
    window.holdSong=true;
    document.querySelector('[data-nm-create-btn]').click();
    const progress=document.querySelector('.nm-progress');
    const text=progress?.textContent||'';
    const last=requests.filter(r=>r.path.endsWith('/generate')).at(-1);
    return text.includes('20 sec') && text.includes('15 min') && !text.includes('1–2') &&
        !document.querySelector('[data-nm-reason]').textContent &&
        progress.scrollWidth<=progress.clientWidth+1 && JSON.parse(last.body).duration_seconds===20;
  }`).Bool() {
		t.Fatal("local duration, time limit or progress layout is wrong")
	}
	page.MustEval(`() => {window.originalNow=Date.now;const then=Date.now();Date.now=()=>then+3445000;}`)
	waitForJSBool(t, page, `() => /^57:2[56]$/.test(document.querySelector('[data-nm-elapsed]')?.textContent)`)
	page.MustEval(`() => {Date.now=originalNow;document.querySelector('[data-nm-cancel]').click();}`)
	waitForJSBool(t, page, `() => window.songAborted && !document.querySelector('.nm-progress') && !document.querySelector('[data-nm-create-btn]').disabled`)
	page.MustEval(`() => {document.querySelector('[data-nm-create-btn]').click();failSong('acestep_timeout');}`)
	waitForJSBool(t, page, `() => document.querySelector('.nm-error')?.textContent.includes(locale['desktop.noisemaker_local_timeout'])`)
	page.MustEval(`() => {document.querySelector('[data-nm-retry]').click();failSong('noisemaker_duplicate');}`)
	waitForJSBool(t, page, `() => document.querySelector('.nm-error')?.textContent.includes(locale['desktop.noisemaker_duplicate'])`)
	page.MustEval(`() => {document.querySelector('[data-nm-retry]').click();finishSong();}`)
	waitForJSBool(t, page, `() => !document.querySelector('.nm-error') && document.querySelector('.nm-result-title')?.textContent==='Piano' &&
        document.querySelector('.nm-result a[download]')?.getAttribute('href')==='/files/audio/piano.mp3' &&
        document.querySelector('[data-nm-reason]')?.textContent.includes('20 sec')`)
	if !page.MustEval(`() => {
    const ids=requests.filter(r=>r.path.endsWith('/generate')).map(r=>r.id);
    return ids.length===5 && new Set(ids).size===5 && ids.every(id=>/^[0-9a-f]{32}$/.test(id));
  }`).Bool() {
		t.Fatal("unexpected submission count or reused generation ID")
	}
	page.MustEval(`() => NoisemakerApp.dispose('music-test')`)
}

func TestLocalMusicLocaleCoverage(t *testing.T) {
	for _, language := range strings.Fields("cs da de el en es fr hi it ja nl no pl pt sv zh") {
		for _, file := range []string{"lang/config/music_generation/" + language + ".json", "lang/desktop/" + language + ".json"} {
			var values map[string]string
			if err := json.Unmarshal(mustReadUIFile(t, file), &values); err != nil {
				t.Fatal(err)
			}
			prefix := "config.music_gen.state_"
			if strings.Contains(file, "/desktop/") {
				prefix = "desktop.noisemaker_local_"
			}
			for _, state := range strings.Fields("disabled standby probing downloading starting loading testing ready busy stopped error") {
				if values[prefix+state] == "" {
					t.Errorf("missing %s in %s", state, file)
				}
			}
			if !strings.Contains(file, "/desktop/") {
				for _, key := range strings.Fields("flash_help flash_speed_warning flash_license flash_gpu vram_busy local_help test_standby test_starting test_busy test_local_unavailable action_start action_stop action_recheck action_start_done action_stop_done action_recheck_done action_pending action_failed status_unavailable") {
					if values["config.music_gen."+key] == "" {
						t.Errorf("missing %s in %s", key, file)
					}
				}
			} else {
				progress := values["desktop.noisemaker_progress_local"]
				if !strings.Contains(progress, "{{duration}}") || !strings.Contains(progress, "{{limit}}") {
					t.Errorf("missing local progress values in %s", file)
				}
				for _, key := range strings.Fields("vram_busy local_timeout duplicate") {
					if values["desktop.noisemaker_"+key] == "" {
						t.Errorf("missing Noisemaker %s in %s", key, file)
					}
				}
			}
		}
	}
}
