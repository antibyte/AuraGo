package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestConfigSpeechLabFeedbackBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	browser := newSmokeBrowser(t)
	page := browser.MustPage(configRefreshFixtureOrigin(t, "de", false) + "/config#overview")
	page = page.Timeout(30 * time.Second)
	page.MustWaitLoad()
	defer page.MustClose()
	waitForJSBool(t, page, `() => !!document.querySelector('.pw-overview-card')`)
	page.MustEval(`() => {
        const originalFetch = window.fetch;
        const json = (body, status = 200) => new Response(JSON.stringify(body), {
            status, headers: {'Content-Type': 'application/json'}
        });
        window.speechRequests = [];
        window.activeSpeechLabels = () => [...document.querySelectorAll('#speech-lab-status, #speech-lab-stack')]
            .filter(node => node.innerText.includes(t('config.speech_lab.active_combination'))).length;
        window.speechDeployment = {managed:true, state:'ready', bundle:'stable', requested_bundle:'stable', requested_gpu_backend:'auto', active_gpu_backend:'auto', progress:100};
        window.speechAction = action => [...document.querySelectorAll('#speech-lab-deployment button')]
            .find(button => button.textContent === t('config.speech_lab.deployment_' + action));
        window.fetch = (url, options = {}) => {
            const path = String(url);
            if (path === '/api/config' && options.method === 'PUT' && window.speechHoldConfig) {
                return new Promise((resolve, reject) => {window.failSpeechConfig = reject;});
            }
            if (!path.startsWith('/api/speech-lab/')) return originalFetch(url, options);
            speechRequests.push({path, method:options.method || 'GET', confirmed:options.body && JSON.parse(options.body).confirm});
            if (path === '/api/speech-lab/status') {
                if (window.speechStatusFails) return Promise.resolve(json({message:'status unavailable'}, 503));
                if (window.speechOnDemand) {
                    return Promise.resolve(json({enabled:true, ready:false, asr_on_demand:true, tts_ok:true,
                        asr_id:'asr', tts_id:'tts', voice:'voice', deployment:{managed:false, state:'disabled'}}));
                }
                if (['stopped', 'disabled'].includes(speechDeployment.state)) {
                    return Promise.resolve(json({enabled:true, ready:false, asr_id:'asr', tts_id:'tts', voice:'voice', deployment:speechDeployment}));
                }
                if (window.speechHoldStatus) {
                    return new Promise(resolve => {window.releaseSpeechStatus = () => {
                        window.speechHoldStatus = false;
                        resolve(json({enabled:true, ready:true, asr_id:'asr', tts_id:'tts', voice:'voice', deployment:speechDeployment}));
                    };});
                }
                return Promise.resolve(json({enabled:true, ready:true, asr_id:'asr', tts_id:'tts', voice:'voice', deployment:speechDeployment}));
            }
            if (path === '/api/speech-lab/capability') {
                return Promise.resolve(window.speechCapabilityFails ? json({message:'capability unavailable'}, 503) : json({tier:'local'}));
            }
            if (window.speechCatalogFails && (path.endsWith('/catalog') || path.includes('/suggestions'))) {
                return Promise.resolve(json({message:'service stopped'}, 503));
            }
            if (path === '/api/speech-lab/catalog') return Promise.resolve(json({backends:[
                {id:'asr', name:'ASR', stage:'asr', available:true, stable:true},
                {id:'confucius4-r2t2', name:'Confucius4-R2T2 GGUF', stage:'asr', available:false,
                 variants:[{id:'confucius4-r2t2-vulkan-windows', stable:true}]},
                {id:'tts', name:'TTS', stage:'tts', available:true, stable:true, default_voice:'voice', voices:['voice']},
                {id:'alt', name:'Unavailable TTS', stage:'tts', available:false, stable:true}
            ]}));
            if (path.startsWith('/api/speech-lab/suggestions')) return Promise.resolve(json({suggested_pairs:[]}));
            if (path === '/api/speech-lab/deployment/stop' && options.method === 'POST') {
                speechDeployment.state = 'stopped';
                window.speechCatalogFails = true;
                return Promise.resolve(json({ok:true, deployment:speechDeployment}));
            }
            if (path === '/api/speech-lab/deployment/update') {
                return new Promise((resolve, reject) => {
                    window.finishSpeechUpdate = () => resolve(json({ok:true, deployment:speechDeployment}));
                    window.failSpeechUpdate = reject;
                });
            }
            if (path === '/api/speech-lab/stack') {
                return new Promise(resolve => {window.finishSpeechStack = () => resolve(json({message:'Stack switched'}));});
            }
            if (path === '/api/speech-lab/deployment' && options.method === 'DELETE') {
                speechDeployment.state = 'disabled';
                return Promise.resolve(json({ok:true, deployment:speechDeployment}));
            }
            return Promise.resolve(json({message:'Unexpected Speech Lab request'}, 404));
        };
    }`)
	page.MustEval(`async () => { await selectSection('speech_lab'); resetDirtySnapshot(); }`)
	if !page.MustEval(`() => {
        const unavailable = [...document.querySelectorAll('#speech-lab-asr option:disabled, #speech-lab-tts option:disabled')];
        return unavailable.length === 2 && unavailable.every(option =>
            option.textContent.includes(t('config.speech_lab.model_unavailable')) &&
            !option.textContent.includes(t('config.speech_lab.not_ready'))) &&
            document.getElementById('speech-lab-asr').value === 'asr' && document.getElementById('speech-lab-tts').value === 'tts';
    }`).Bool() {
		t.Error("an unavailable model must not contradict the active Speech Lab status or replace the selection")
	}
	if !page.MustEval(`() => document.getElementById('speech-lab-action-status').hidden`).Bool() {
		t.Fatal("initial status load should not announce a user action")
	}

	if !page.MustEval(`() => {
        const profile = document.querySelector('.speech-lab-hardware-profile select');
        const requests = speechRequests.length;
        profile.focus();
        const choose = value => {
            profile.value = value;
            profile.dispatchEvent(new Event('change', {bubbles:true}));
            const status = document.querySelector('.speech-lab-hardware-status');
            const [selected, active] = status.querySelectorAll('strong');
            return document.activeElement === profile && profile.value === value &&
                selected?.innerText === profile.selectedOptions[0].innerText &&
                active?.innerText === t('config.speech_lab.hardware_auto') &&
                (status.querySelector('.cfg-note-banner-warning')?.innerText || '') ===
                    (value === 'cpu' ? t('config.speech_lab.hardware_pending') : '');
        };
        const pending = choose('cpu');
        const restored = choose('auto');
        return pending && restored && speechRequests.length === requests;
    }`).Bool() {
		t.Error("the selected hardware label and pending warning must follow edits and undo without a refresh or focus loss")
	}

	if !page.MustEval(`async () => {
        const warning = () => document.querySelector('.speech-lab-hardware-status .cfg-note-banner-warning')?.innerText;
        const choose = value => {
            const profile = document.querySelector('.speech-lab-hardware-profile select');
            profile.value = value;
            profile.dispatchEvent(new Event('change', {bubbles:true}));
            return warning();
        };
        speechDeployment.active_gpu_backend = 'cpu';
        await speechLabRefresh(false);
        const fallback = warning() === t('config.speech_lab.hardware_auto_fallback');
        const manualCPU = choose('cpu') === t('config.speech_lab.hardware_pending');
        const restored = choose('auto') === t('config.speech_lab.hardware_auto_fallback');
        speechDeployment.requested_gpu_backend = 'cpu';
        await speechLabRefresh(false);
        const automatic = choose('auto') === t('config.speech_lab.hardware_pending');
        speechDeployment.requested_gpu_backend = speechDeployment.active_gpu_backend = 'auto';
        await speechLabRefresh(false);
        return fallback && manualCPU && restored && automatic && !warning();
    }`).Bool() {
		t.Error("distinguish a reported CPU fallback from pending manual and automatic choices")
	}

	const confirmButton = "#shared-modal-overlay.active #shared-modal-confirm"
	page.MustSetViewport(320, 640, 1, false)
	for _, action := range []string{"stop", "remove"} {
		page.MustEval(`action => { const button = speechAction(action); button.focus(); button.click(); }`, action)
		waitForJSBool(t, page, `() => !!document.querySelector('#shared-modal-overlay.active :focus')`)
		if !page.MustEval(`action => {
            const label = t('config.speech_lab.deployment_' + action);
            const msg = document.getElementById('shared-modal-message').innerText;
            const confirm = document.getElementById('shared-modal-confirm');
            return document.activeElement.id === 'shared-modal-cancel' && confirm.innerText === label &&
                document.getElementById('shared-modal-title').innerText === label &&
                msg === t('config.speech_lab.deployment_' + action + '_confirm') &&
                msg !== t('config.speech_lab.deployment_' + (action === 'stop' ? 'remove' : 'stop') + '_confirm') &&
                confirm.getBoundingClientRect().right <= innerWidth;
        }`, action).Bool() {
			t.Errorf("%s must explain the specific action and focus Cancel", action)
		}
		if action == "remove" {
			page.Keyboard.MustType(input.Enter)
		} else {
			page.Keyboard.MustType(input.Escape)
		}
		page.MustWait(`action => document.activeElement === speechAction(action)`, action)
	}
	if page.MustEval(`() => speechRequests.some(r => r.method !== 'GET')`).Bool() {
		t.Fatal("cancelled confirmation sent a mutation")
	}
	page.MustEval(`() => speechAction('stop').click()`)
	page.MustElement(confirmButton).MustClick()
	waitForJSBool(t, page, `() => speechRequests.some(r => r.path === '/api/speech-lab/deployment/stop' && r.method === 'POST' && r.confirmed === true) &&
        document.getElementById('speech-lab-action-status').textContent === t('config.speech_lab.action_done').replace('{action}', t('config.speech_lab.deployment_stop')) &&
        !document.getElementById('speech-lab-refresh').disabled`)
	if !page.MustEval(`() => activeSpeechLabels() === 0 &&
        document.getElementById('speech-lab-status').innerText.includes(t('config.speech_lab.not_ready')) &&
        !document.querySelector('#speech-lab-stack select, #speech-lab-suggestions .cfg-card')`).Bool() {
		t.Error("stopping Speech Lab left an active stack or stale catalog results")
	}
	page.MustEval(`async () => { window.speechCatalogFails = false; await speechLabRefresh(); }`)
	if !page.MustEval(`() => activeSpeechLabels() === 0 &&
        document.querySelectorAll('#speech-lab-asr option').length === 2 &&
        document.querySelector('.speech-lab-stack-actions button').disabled`).Bool() {
		t.Error("a stopped service with a catalog must retain stable entries without claiming or enabling an active stack")
	}
	page.MustEval(`async () => { window.speechOnDemand = true; await speechLabRefresh(false); }`)
	if !page.MustEval(`() => activeSpeechLabels() === 0 &&
        document.getElementById('speech-lab-status').innerText.includes(t('config.speech_lab.on_demand')) &&
        !!document.querySelector('.speech-lab-external-card') && !document.querySelector('.speech-lab-stack-actions button').disabled`).Bool() {
		t.Error("on-demand external deployments must keep available models selectable without claiming readiness")
	}
	page.MustEval(`async () => { window.speechOnDemand = false; speechDeployment.state = 'ready'; await speechLabRefresh(false); }`)
	page.MustSetViewport(1280, 800, 1, false)

	page.MustEval(`() => {window.speechHoldStatus = true; document.getElementById('speech-lab-refresh').click();}`)
	waitForJSBool(t, page, `() => !!window.releaseSpeechStatus && document.getElementById('speech-lab-refresh').disabled && !!document.querySelector('#speech-lab-action-status progress')`)
	if !page.MustEval(`() => {
        const toggle = document.getElementById('speech-lab-experimental');
        toggle.click();
        return activeSpeechLabels() === 0 && !document.getElementById('speech-lab-experimental').classList.contains('on') &&
            document.getElementById('speech-lab-asr').disabled && document.querySelector('.speech-lab-stack-actions button').disabled;
    }`).Bool() {
		t.Error("experimental toggle restored stale results or unlocked the editor during refresh")
	}
	page.MustEval(`() => releaseSpeechStatus()`)
	waitForJSBool(t, page, `() => {const status=document.getElementById('speech-lab-action-status');return !document.getElementById('speech-lab-refresh').disabled && status.textContent===t('config.speech_lab.refresh_done') && !status.querySelector('progress');}`)

	if !page.MustEval(`() => activeSpeechLabels() === 2 && !document.querySelector('.speech-lab-stack-actions button').disabled`).Bool() {
		t.Error("the active stack and its controls did not recover after a successful refresh")
	}
	page.MustEval(`() => document.getElementById('speech-lab-experimental').focus()`)
	page.Keyboard.MustType(input.Space)
	if !page.MustEval(`() => document.activeElement.id === 'speech-lab-experimental' && document.activeElement.getAttribute('aria-checked') === 'true'`).Bool() {
		t.Error("experimental switch must support the keyboard and retain focus after refresh")
	}
	page.MustEval(`() => {window.speechCapabilityFails=true; document.getElementById('speech-lab-refresh').click();}`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent===t('config.speech_lab.refresh_partial') && !document.getElementById('speech-lab-refresh').disabled`)
	if page.MustEval(`() => !!document.querySelector('#speech-lab-capability .cfg-card')`).Bool() {
		t.Error("failed capability refresh left stale hardware data")
	}
	page.MustEval(`() => {window.speechStatusFails=true; document.getElementById('speech-lab-refresh').click();}`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent===t('config.speech_lab.unreachable') && document.getElementById('speech-lab-refresh').disabled===false && [...document.querySelectorAll('#speech-lab-deployment button')].every(button=>button.disabled)`)
	if page.MustEval(`() => activeSpeechLabels() !== 0 || !document.querySelector('.speech-lab-stack-actions button').disabled`).Bool() {
		t.Error("missing status must not present an active combination or an enabled stack action")
	}
	if page.MustEval(`() => /\bready\b/.test(document.getElementById('speech-lab-deployment').innerText) ||
        !!document.querySelector('#speech-lab-deployment .speech-lab-hardware-status')`).Bool() {
		t.Error("failed status refresh left stale deployment or active hardware information")
	}
	page.MustEval(`() => {window.speechStatusFails=false; document.getElementById('speech-lab-refresh').click();}`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent===t('config.speech_lab.refresh_partial') && [...document.querySelectorAll('#speech-lab-deployment button')].some(button=>!button.disabled)`)
	page.MustSetViewport(390, 800, 1, true)
	page.MustEval(`() => {window.speechCapabilityFails=false; speechDeployment.state='pulling'; speechAction('update').click();}`)
	page.MustElement(confirmButton).MustClick()
	waitForJSBool(t, page, `() => !!window.finishSpeechUpdate && !!document.querySelector('#speech-lab-action-status progress') && [...document.querySelectorAll('#speech-lab-deployment button')].every(button=>button.disabled)`)
	if page.MustEval(`() => document.documentElement.scrollWidth>innerWidth+1 || document.getElementById('content').scrollWidth>document.getElementById('content').clientWidth+1`).Bool() {
		t.Fatal("pending Speech Lab action overflows the narrow viewport")
	}
	if page.MustEval(`() => activeSpeechLabels() !== 0 || document.getElementById('speech-lab-status').innerText.includes(t('config.speech_lab.ready'))`).Bool() {
		t.Error("pending deployment kept the previous readiness or active combination")
	}
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent.includes(t('config.speech_lab.phase_pulling'))`)
	page.MustEval(`() => {speechDeployment.state='starting'}`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent.includes(t('config.speech_lab.phase_starting'))`)
	page.MustEval(`() => {speechDeployment.state='ready'; finishSpeechUpdate();}`)
	waitForJSBool(t, page, `() => {const status=document.getElementById('speech-lab-action-status');return status.textContent===t('config.speech_lab.action_done').replace('{action}',t('config.speech_lab.deployment_update')) && !status.querySelector('progress') && [...document.querySelectorAll('#speech-lab-deployment button')].some(button=>!button.disabled);}`)
	if !page.MustEval(`() => {
        const updates = speechRequests.filter(request => request.path === '/api/speech-lab/deployment/update');
        return updates.length === 1 && updates[0].method === 'POST' && updates[0].confirmed === true;
    }`).Bool() {
		t.Fatal("expected exactly one confirmed update request")
	}

	page.MustEval(`() => {speechDeployment.state='pulling'; speechAction('update').click();}`)
	page.MustElement(confirmButton).MustClick()
	waitForJSBool(t, page, `() => !!window.failSpeechUpdate && [...document.querySelectorAll('#speech-lab-deployment button')].every(button=>button.disabled)`)
	page.MustEval(`() => {speechDeployment.state='ready'; failSpeechUpdate(new Error('offline'));}`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent.includes('offline') && [...document.querySelectorAll('#speech-lab-deployment button')].some(button=>!button.disabled)`)

	page.MustEval(`() => document.querySelector('.speech-lab-stack-actions button').click()`)
	page.MustElement(confirmButton).MustClick()
	waitForJSBool(t, page, `() => !!window.finishSpeechStack && document.querySelector('.speech-lab-stack-actions button').disabled && !!document.querySelector('#speech-lab-action-status progress')`)
	page.MustEval(`() => finishSpeechStack()`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent==='Stack switched' && !document.querySelector('.speech-lab-stack-actions button').disabled`)

	page.MustEval(`() => speechAction('remove').click()`)
	page.MustElement(confirmButton).MustClick()
	waitForJSBool(t, page, `() => speechRequests.some(request => request.path === '/api/speech-lab/deployment' && request.method === 'DELETE' && request.confirmed === true) &&
        document.getElementById('speech-lab-action-status').textContent === t('config.speech_lab.action_done').replace('{action}', t('config.speech_lab.deployment_remove')) &&
        !document.querySelector('.btn-speech-lab-apply').disabled`)
	if page.MustEval(`() => speechRequests.some(request=>request.path==='/api/speech-lab/deployment/remove')`).Bool() {
		t.Fatal("remove used the nonexistent /remove route")
	}

	page.MustEval(`() => {
        window.speechHoldConfig = true;
        const profile = document.querySelector('#speech-lab-deployment select[data-path="speech_lab.deployment.gpu_backend"]');
        profile.value = 'cpu';
        profile.dispatchEvent(new Event('change', {bubbles:true}));
        document.querySelector('.btn-speech-lab-apply').click();
    }`)
	waitForJSBool(t, page, `() => !!window.failSpeechConfig && document.getElementById('speech-lab-action-status').textContent===t('config.speech_lab.hardware_saving') && document.querySelector('.btn-speech-lab-apply').disabled`)
	page.MustEval(`() => failSpeechConfig(new Error('offline'))`)
	waitForJSBool(t, page, `() => document.getElementById('speech-lab-action-status').textContent===t('config.speech_lab.hardware_save_failed') && !document.getElementById('speech-lab-refresh').disabled && document.querySelector('#speech-lab-deployment select[data-path="speech_lab.deployment.gpu_backend"]').value==='cpu' && AuraConfigState.dirtyPaths().includes('speech_lab.deployment.gpu_backend')`)
	if !page.MustEval(`async () => {
        window.speechStatusFails = true;
        await speechLabRefresh();
        window.speechStatusFails = false;
        await speechLabRefresh();
        return document.querySelector('#speech-lab-deployment select[data-path="speech_lab.deployment.gpu_backend"]').value === 'cpu' &&
            AuraConfigState.dirtyPaths().includes('speech_lab.deployment.gpu_backend');
    }`).Bool() {
		t.Error("refresh must preserve an unsaved hardware selection after losing and recovering status")
	}
}
