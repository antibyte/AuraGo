// Trusted parent of an exported WasBas program. Only the opaque runner receives executable program bytes.
(function () {
    'use strict';
    const data = JSON.parse(document.getElementById('package').textContent);
    const byId = id => document.getElementById(id);
    const t = (key, vars = {}) => (data.labels[key] || key).replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
    const status = byId('status');
    const stop = byId('stop');
    const notice = byId('notice');
    // An AI export names its models in the payload; the mode (embed, remote or host) decides where the bytes come from.
    const ai = Array.isArray(data.models) && data.models.length > 0;
    const modelStatus = (ai || window.WasBasIDE.createLLM) && window.WasBasIDE.createModelStatus ? window.WasBasIDE.createModelStatus(document.body, notice, t) : undefined;
    let hint = 0;
    function warn(key) {
        clearTimeout(hint);
        notice.textContent = t('wasbas.run.' + key);
        if (key === 'audio_blocked') {
            hint = setTimeout(() => { notice.textContent = ''; }, 6000);
        }
    }
    const runner = window.WasBasIDE.createRunner({
        host: byId('stage'), embedded: data, assetRoot: () => data.storage, t,
        micButton: byId('mic'), camButton: byId('cam'), native: data.native === true, modelStatus,
        modelSource: ai ? { mode: data.models[0].mode, backend: data.backend === true, page: document } : undefined,
        onShortcut: key => key === 'Shift+F5' ? runner.stop() : play(),
        onStoreError: () => warn('store_failed'),
        onMicError: () => warn('mic_failed'),
        onCamError: () => warn('cam_failed'),
        onAudioBlocked: () => { if (!notice.textContent) warn('audio_blocked'); },
        onStatus(state) {
            stop.disabled = state === 'idle';
            status.textContent = t('wasbas.run.' + state);
        },
        onExit(info) {
            clearTimeout(hint);
            if (notice.textContent === t('wasbas.run.audio_blocked')) notice.textContent = '';
            const error = info.error || {};
            const message = info.message || t('wasbas.run.' + info.status, {
                code: info.exitCode || 0, number: error.number || 0, line: error.line || 0,
                message: error.message || '', detail: info.detail || ''
            });
            if (info.status === 'done' || info.status === 'stopped') status.textContent = message;
            else notice.textContent = message;
        }
    });
    function play() {
        notice.textContent = '';
        runner.run({ profile: 'release' });
    }
    if (data.backend) byId('logout').onclick = async () => {
        await runner.stop();
        const info = await (await fetch('/wb/info')).json();
        if ((await fetch('/wb/logout', {method:'POST', headers:{'X-WasBas-CSRF':info.token}})).ok) location.replace('/');
    };
    byId('restart').onclick = play;
    stop.onclick = () => runner.stop();
    byId('full').onclick = () => runner.fullscreen();
    document.addEventListener('keydown', event => {
        if (event.key !== 'F5') return;
        event.preventDefault();
        if (event.shiftKey) runner.stop();
        else play();
    });
    window.addEventListener('pagehide', event => {
        if (!event.persisted) runner.dispose();
    });
    play();
})();
