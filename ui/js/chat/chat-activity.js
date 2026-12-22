// AuraGo Chat — activity events for the theme scene and the soundscape.
//   aurago:chat-activity {type: sent|start|received|done|error|busy|idle|scene:*}
//   aurago:chat-audio    {state: start|end, kind: tts|player|realtime|record|media}
// Listeners only ever see balanced transitions. Nothing here may throw into the chat.
(function () {
    'use strict';
    if (window.AuraChatActivity) return;

    const KINDS = ['tts', 'player', 'realtime', 'record', 'media'];
    const held = new Map(KINDS.map(kind => [kind, new Set()]));
    let busy = false;
    let started = false;
    let leaseTimer = 0;
    let receivedAt = -Infinity;

    function send(name, detail) {
        window.dispatchEvent(new CustomEvent(name, { detail }));
    }

    function emit(type, detail) {
        try {
            if (!type) return;
            if (type === 'busy') {
                if (busy) return;
                busy = true;
                started = false;
            } else if (type === 'idle') {
                started = false;
                if (!busy) return;
                busy = false;
            } else if (type === 'start') {
                if (started) return;
                started = true;
            } else if (type === 'received') {
                // A streamed answer and its HTTP response report the same bubble.
                if (performance.now() - receivedAt < 1500) return;
                receivedAt = performance.now();
            } else if (type === 'sent') {
                started = false;
            }
            send('aurago:chat-activity', Object.assign({}, detail, { type }));
        } catch (_) { /* never into the chat */ }
    }

    // key separates several sources of one kind, so one end cannot cancel another start.
    function audio(state, kind, key) {
        try {
            const set = held.get(kind);
            if (!set) return;
            const before = set.size;
            const id = key === undefined || key === null ? kind : key;
            if (state === 'start') set.add(id);
            else if (state === 'end') set.delete(id);
            if (!before !== !set.size) send('aurago:chat-audio', { state: set.size ? 'start' : 'end', kind });
        } catch (_) { /* never into the chat */ }
    }

    // For a listener that starts late (the sound engine is loaded on demand).
    function snapshot() {
        return { busy, audio: KINDS.filter(kind => held.get(kind).size) };
    }

    // Open microphone or realtime speech, in this or another tab (shared audio lease).
    function applyLease() {
        const leases = window.AuraBrowserAudioLease;
        if (!leases) return;
        const lease = leases.current();
        const kind = lease ? (lease.kind === 'realtime-speech' ? 'realtime' : 'record') : '';
        clearTimeout(leaseTimer);
        audio(kind === 'realtime' ? 'start' : 'end', 'realtime', 'lease');
        audio(kind === 'record' ? 'start' : 'end', 'record', 'lease');
        // A crashed holder never releases: look again when its lease runs out.
        if (lease) leaseTimer = setTimeout(applyLease, Math.max(250, Number(lease.expires_at) - Date.now() + 100));
    }

    // Any <video>/<audio> in the page that plays with sound (chat videos, attachments, ...).
    // Listeners sit on the element itself, so the pause of a removed element is still seen.
    const watched = new WeakSet();
    function mediaChanged(el) {
        const audible = !el.paused && !el.ended && !el.muted && el.volume > 0;
        audio(audible ? 'start' : 'end', 'media', el);
    }
    function watchMedia(event) {
        const el = event.target;
        if (!(el instanceof HTMLMediaElement)) return;
        if (!watched.has(el)) {
            watched.add(el);
            ['playing', 'pause', 'ended', 'emptied', 'volumechange'].forEach(name => el.addEventListener(name, () => mediaChanged(el)));
        }
        mediaChanged(el);
    }
    document.addEventListener('play', watchMedia, true);
    document.addEventListener('playing', watchMedia, true);

    window.addEventListener('pagehide', () => {
        held.forEach((set, kind) => Array.from(set).forEach(key => audio('end', kind, key)));
    });
    window.addEventListener('pageshow', event => {
        if (!event.persisted) return;
        applyLease();
        document.querySelectorAll('video, audio').forEach(mediaChanged);
    });
    window.AuraChatActivity = { emit, audio, snapshot };
    if (window.AuraBrowserAudioLease) window.AuraBrowserAudioLease.subscribe(applyLease);
    applyLease();
})();
