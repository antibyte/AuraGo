(function () {
    'use strict';
    const base = '/api/desktop/rtl-sdr/', listeners = new Set(), panels = new Set();
    let client = crypto.randomUUID(), renewing = false, missed = false;
    let ctx, snapshot, timer, busy = false, wanted = false, generation = 0, heartbeat = 0, badge, error = '', retry;
    const audio = new Audio(); audio.preload = 'none';
    try { audio.volume = Math.max(0, Math.min(1, Number(localStorage.getItem('rtl-sdr.volume') || .7))); } catch (_) { audio.volume = .7; }
    const tr = key => ctx.t('rtlSdr.' + key);
    const request = (path, method = 'GET', body, signal, keepalive = false) => ctx.api(base + path, { method, signal, keepalive, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    function publish() {
        if (!badge && ctx) {
            badge = document.createElement('aside'); badge.className = 'sdr-mini'; badge.hidden = true;
            for (const action of ['open', 'mute', 'stop']) { const b = document.createElement('button'); b.type = 'button'; b.dataset.sdrMini = action; badge.append(b); }
            badge.addEventListener('click', e => { const action = e.target.closest('button')?.dataset.sdrMini; if (action === 'open') ctx.openApp('rtl-sdr'); if (action === 'mute') mute(); if (action === 'stop') stop().catch(report); });
            document.body.append(badge);
        }
        if (badge) {
            // A visible receiver window already carries these controls.
            badge.hidden = !wanted || panels.size > 0;
            const tune = currentTuning();
            badge.children[0].textContent = '◉ RTL-SDR · ' + (tune?.label || ((tune?.frequency_hz || 0) / 1e6).toFixed(3) + ' MHz');
            badge.children[1].textContent = audio.muted ? '♪' : '∅'; badge.children[1].setAttribute('aria-label', tr(audio.muted ? 'unmute' : 'mute'));
            badge.children[2].textContent = '■'; badge.children[2].setAttribute('aria-label', tr('stop'));
        }
        listeners.forEach(fn => fn(snapshot, error));
    }
    function report(err) { error = err.message || 'sdr_request_failed'; publish(); }
    function currentTuning() { const state = snapshot?.state; return state?.recordings?.find(r => r.id === state.active_job)?.tuning || state?.tuning; }
    function silence() {
        const previous = client;
        // A delayed Stop must never revoke the next listening session.
        client = crypto.randomUUID(); wanted = false; missed = false; generation++;
        clearTimeout(retry); audio.pause(); audio.removeAttribute('src'); audio.load();
        window.AuraDesktopMediaSession?.release(previous);
        publish();
        return previous;
    }
    async function renew() {
        const epoch = generation;
        renewing = true;
        try {
            await request('heartbeat', 'POST', { client }, AbortSignal.timeout(5000));
            if (epoch === generation) { heartbeat = Date.now(); missed = false; }
        } catch (err) {
            if (epoch !== generation || !wanted) return;
            const transient = (!err.status || err.status >= 500 || [408, 429].includes(err.status)) && err.message !== 'sdr_disabled';
            // Leave the timestamp due for one retry on the next two-second poll.
            if (transient && !missed) { missed = true; return; }
            const previous = silence();
            report(err);
            if (err.status !== 404) request('stop', 'POST', { client: previous }).catch(() => {});
        } finally { renewing = false; }
    }
    async function refresh() {
        if (!ctx) return snapshot;
        // A slow state request must not starve the independent live lease.
        if (wanted && !renewing && Date.now() - heartbeat >= 10000) void renew();
        if (busy) return snapshot;
        const epoch = generation;
        busy = true;
        try {
            const value = await request('state', 'GET', undefined, AbortSignal.timeout(8000));
            if (epoch !== generation) return snapshot;
            snapshot = value;
            if (wanted && (!snapshot.config.enabled || snapshot.state.read_only)) silence();
            publish(); return snapshot;
        } finally { busy = false; }
    }
    function init(context) {
        ctx = context;
        if (!timer) timer = setInterval(() => { if (wanted || listeners.size) refresh().catch(report); }, 2000);
        return refresh();
    }
    async function tune(tuning) {
        const epoch = ++generation, target = client; error = '';
        await request('tune', 'POST', { client, tuning });
        if (epoch !== generation) { if (client !== target) await request('stop', 'POST', { client: target }).catch(() => {}); return; }
        wanted = true; missed = false; heartbeat = Date.now();
        // Discard buffered audio from the previous frequency or demodulator.
        clearTimeout(retry);
        audio.pause();
        audio.src = base + 'stream?client=' + encodeURIComponent(client) + '&v=' + epoch;
        audio.load();
        try { await audio.play(); } catch (_) { if (epoch === generation) error = 'sdr_audio_unlock'; }
        if (epoch !== generation) return;
        if ('mediaSession' in navigator) {
            try { window.AuraDesktopMediaSession?.claim(client, { priority: 10, activate: true,
                metadata: { title: tuning.label || (tuning.frequency_hz / 1e6).toFixed(3) + ' MHz', artist: 'RTL-SDR' }, handlers: {
                    stop: () => stop().catch(report),
                    pause: () => { audio.muted = true; publish(); },
                    play: () => { audio.muted = false; audio.play().catch(report); publish(); }
                } });
            } catch (_) {}
        }
        publish(); await refresh();
    }
    async function stop() { const previous = silence(); error = ''; try { await request('stop', 'POST', { client: previous }); } finally { await refresh(); } }
    function mute() { audio.muted = !audio.muted; publish(); }
    function present(id, visible) { if (visible === panels.has(id)) return; if (visible) panels.add(id); else panels.delete(id); publish(); }
    function volume(value) { audio.volume = Math.max(0, Math.min(1, Number(value))); try { localStorage.setItem('rtl-sdr.volume', String(audio.volume)); } catch (_) {} publish(); }
    audio.addEventListener('error', () => {
        if (!wanted) return;
        const epoch = generation; clearTimeout(retry);
        retry = setTimeout(() => { if (!wanted || epoch !== generation) return; audio.src = base + 'stream?client=' + encodeURIComponent(client) + '&v=' + Date.now(); audio.play().catch(() => { error = 'sdr_audio_unlock'; publish(); }); }, 3000);
    });
    window.addEventListener('pagehide', () => {
        const listening = wanted, previous = silence();
        clearInterval(timer); timer = null;
        if (ctx && listening) request('stop', 'POST', { client: previous }, undefined, true).catch(() => {});
    });
    window.addEventListener('pageshow', e => { if (e.persisted && ctx && !timer) init(ctx).catch(report); });
    window.RTLSDRRuntime = { init, request, refresh, tune, stop, mute, volume, present, currentTuning,
        subscribe(fn) { listeners.add(fn); if (snapshot) fn(snapshot, error); return () => listeners.delete(fn); },
        get playing() { return wanted; }, get muted() { return audio.muted; }, get volumeValue() { return audio.volume; }
    };
})();
