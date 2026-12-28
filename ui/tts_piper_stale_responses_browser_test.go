package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestPiperVoiceBrowseRejectsStaleResponsesBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(60 * time.Second)
	defer func() {
		page.MustEval(`()=>window.removeEventListener('beforeunload',handleConfigBeforeUnload)`)
		page.MustClose()
	}()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`()=>{
        const original=window.fetch;
        window.piperVoicePending=[];
        window.fetch=(url,options={})=>{
            const path=String(url);
            if(path==='/api/piper/status')return Promise.resolve(new Response(JSON.stringify({status:'disabled'}),{headers:{'Content-Type':'application/json'}}));
            if(path==='/api/piper/voices')return new Promise(resolve=>window.piperVoicePending.push((status,body)=>resolve(new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}}))));
            return original(url,options);
        };
    }`)
	result := page.MustEval(`async()=>{
        const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
        await selectSection('tts',{scrollBehavior:'auto'});
        const toggle=document.querySelector('[data-path="tts.piper.enabled"]');
        const button=document.getElementById('piper-browse-voices-btn');
        const input=document.getElementById('piper-voice-input');
        const list=()=>document.getElementById('piper-voice-list');
        if(!toggle||!button||!input)return 'Piper controls are missing';
        if(toggle.classList.contains('on'))toggle.click();
        toggle.click();
        button.click();
        if(window.piperVoicePending.length!==1)return 'first voice request did not start';
        toggle.click();
        if(!button.disabled||document.getElementById('tts-voice-dialog')?.classList.contains('active')||document.activeElement!==toggle)return 'disabling Piper did not cancel the browser or retain focus on the switch';
        toggle.click();
        button.click();
        if(window.piperVoicePending.length!==2)return 'reenabling Piper did not start a fresh voice request';

        window.piperVoicePending[0](200,{voices:[{name:'stale-synthetic-voice'}]});
        await settle();
        if(list()?.querySelector('.tts-voice-item')||!list()?.querySelector('.pw-loading-state'))return 'late success replaced the current loading state';
        window.piperVoicePending[1](200,{voices:[{name:'fresh-synthetic-voice'}]});
        await settle();
        const fresh=list()?.querySelector('.tts-voice-item');
        if(!fresh||!fresh.textContent.includes('fresh-synthetic-voice'))return 'current response did not render its synthetic voice';
        const oldRequestID=Number(fresh.dataset.piperRequestId);
        fresh.click();
        if(input.value!=='fresh-synthetic-voice'||document.getElementById('tts-voice-dialog')?.classList.contains('active'))return 'current voice selection was not applied';

        button.click();
        toggle.click();
        toggle.click();
        button.click();
        if(window.piperVoicePending.length!==4)return 'second enabled request did not start';
        piperSelectVoice('late-stale-selection',oldRequestID);
        if(input.value!=='fresh-synthetic-voice'||!document.getElementById('tts-voice-dialog')?.classList.contains('active'))return 'a stale selection changed the voice or closed the browser';
        window.piperVoicePending[2](503,{});
        await settle();
        if(list()?.querySelector('.pw-error-state'))return 'late error replaced the current request state';
        window.piperVoicePending[3](200,{voices:[{name:'current-synthetic-voice'}]});
        await settle();
        const current=list()?.querySelector('.tts-voice-item');
        if(!current||!current.textContent.includes('current-synthetic-voice'))return 'current response did not replace stale content';
        current.click();
        if(input.value!=='current-synthetic-voice')return 'current selection after stale error was not applied';

        button.click();
        if(window.piperVoicePending.length!==5)return 'final error request did not start';
        window.piperVoicePending[4](502,{});
        await settle();
        const error=list()?.querySelector('.pw-error-state');
        if(!error||!error.textContent.includes(t('config.tts.piper_voice_error')))return 'HTTP error without a response message did not show localized feedback';
        button.click();
        if(window.piperVoicePending.length!==6)return 'page-change request did not start';
        await selectSection('overview',{scrollBehavior:'auto'});
        window.piperVoicePending[5](200,{voices:[{name:'off-page-synthetic-voice'}]});
        await settle();
        if(document.getElementById('piper-voice-input')||document.getElementById('tts-voice-dialog')?.classList.contains('active'))return 'late response from a hidden settings page reopened its browser';
        await selectSection('tts',{scrollBehavior:'auto'});
        if(document.getElementById('tts-voice-dialog')?.classList.contains('active')||document.querySelector('#piper-voice-list .tts-voice-item'))return 'off-page response left selectable voice content behind';
        return 'ok';
    }`).String()
	if result != "ok" {
		t.Fatalf("Piper voice request lifecycle: %s", result)
	}
}

func TestPiperVoiceBrowseKeyboardSelectionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(configRefreshFixtureOrigin(t, "en", false) + "/config#overview").Timeout(60 * time.Second)
	defer func() {
		page.MustEval(`()=>window.removeEventListener('beforeunload',handleConfigBeforeUnload)`)
		page.MustClose()
	}()
	waitForJSBool(t, page, `()=>!!document.querySelector('.pw-overview-card')`)
	page.MustEval(`()=>{
        const original=window.fetch;
        window.fetch=(url,options={})=>{
            const path=String(url);
            if(path==='/api/piper/status')return Promise.resolve(new Response(JSON.stringify({status:'disabled'}),{headers:{'Content-Type':'application/json'}}));
            if(path==='/api/piper/voices')return Promise.resolve(new Response(JSON.stringify({voices:[{name:'keyboard-synthetic-voice',languages:['en']}]}),{headers:{'Content-Type':'application/json'}}));
            return original(url,options);
        };
    }`)
	page.MustEval(`async()=>{
        await selectSection('tts',{scrollBehavior:'auto'});
        const toggle=document.querySelector('[data-path="tts.piper.enabled"]');
        if(toggle&&!toggle.classList.contains('on'))toggle.click();
        document.getElementById('piper-browse-voices-btn')?.click();
    }`)
	waitForJSBool(t, page, `()=>document.querySelector('#piper-voice-list .tts-voice-item')?.tagName==='BUTTON'`)
	page.MustElement("#piper-voice-list .tts-voice-item").MustFocus().MustType(input.Enter)
	if got := page.MustEval(`()=>document.getElementById('piper-voice-input')?.value`).String(); got != "keyboard-synthetic-voice" {
		t.Fatalf("Enter did not choose the focused Piper voice: %q", got)
	}
	if page.MustEval(`()=>document.getElementById('tts-voice-dialog')?.classList.contains('active')`).Bool() {
		t.Fatal("keyboard voice selection did not close the dialog")
	}
}
