package ui

import "testing"

func TestPiperVoiceBrowseRequiresEnabledContainerBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview")
	defer page.MustClose()
	page.MustWaitLoad()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	result := page.MustEval(`async()=>{
 const originalFetch=window.fetch;
 let voiceRequests=0;
 window.fetch=(url,options={})=>{
  if(String(url)==='/api/piper/status')return Promise.resolve(new Response(JSON.stringify({status:'disabled'}),{headers:{'Content-Type':'application/json'}}));
  if(String(url)==='/api/piper/voices'){
   voiceRequests++;
   if(voiceRequests===1)return Promise.resolve(new Response(JSON.stringify({error:'synthetic temporary failure'}),{status:503,headers:{'Content-Type':'application/json'}}));
   return Promise.resolve(new Response(JSON.stringify({voices:[]}),{headers:{'Content-Type':'application/json'}}));
  }
  return originalFetch(url,options);
 };
 try{
  await selectSection('tts',{scrollBehavior:'auto'});
  const toggle=document.querySelector('[data-path="tts.piper.enabled"]');
  const button=document.getElementById('piper-browse-voices-btn');
  const note=document.getElementById('piper-voice-disabled-note');
  if(!toggle||!button||!note)return 'Piper controls are missing';
  if(toggle.classList.contains('on'))toggle.click();
  await Promise.resolve();
  if(!button.disabled||note.hidden||button.getAttribute('aria-describedby')!==note.id||!note.textContent.includes('Piper'))return 'disabled prerequisite is not explained beside the action';
  button.click();
  piperBrowseVoices();
  if(voiceRequests!==0||document.getElementById('tts-voice-dialog')?.classList.contains('active'))return 'disabled browser action reached the voice request';
  const beforeLink=location.hash;
  note.querySelector('a')?.click();
  if(location.hash!==beforeLink)return 'prerequisite link navigated away from TTS';
  if(document.activeElement!==toggle)return 'prerequisite link did not focus the Piper switch';
  toggle.click();
  await Promise.resolve();
  if(button.disabled||!note.hidden||button.hasAttribute('aria-describedby'))return 'enabled Piper did not unlock the voice browser';
  button.click();
  if(voiceRequests!==1)return 'enabled voice browser did not use the mocked catalog';
  for(let i=0;i<100&&!document.querySelector('#piper-voice-list [data-cfg-retry]');i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  const retry=document.querySelector('#piper-voice-list [data-cfg-retry]');
  if(!retry)return 'transient catalog error did not offer retry';
  retry.click();
  if(voiceRequests!==2)return 'catalog retry did not issue the second mocked request';
  for(let i=0;i<100&&!document.querySelector('#piper-voice-list .pw-empty-state');i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  if(!document.querySelector('#piper-voice-list .pw-empty-state'))return 'successful empty catalog did not replace transient error';
  return 'ok';
 }finally{
  window.fetch=originalFetch;
 }
}`).String()
	if result != "ok" {
		t.Fatalf("Piper voice prerequisite: %s", result)
	}
}
