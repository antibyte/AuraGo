// AuraGo Chat — soundscape controller: registry, header button, popover and settings.
// The engine (soundscape-engine.js) and every sound file load only after the user switched the sound on.
(function () {
    'use strict';

    // Theme id -> manifest. One line and one folder give another theme its soundscape.
    const packs = {
        ocean: '/img/soundscapes/ocean/manifest.json',
        threedee: '/img/soundscapes/threedee/manifest.json',
        galaxy: '/img/soundscapes/galaxy/manifest.json',
        lollipop: '/img/soundscapes/lollipop/manifest.json',
        cyberwar: '/img/soundscapes/cyberwar/manifest.json',
        'retro-crt': '/img/soundscapes/retro-crt/manifest.json',
        '8bit': '/img/soundscapes/8bit/manifest.json',
        sandstorm: '/img/soundscapes/sandstorm/manifest.json',
        papyrus: '/img/soundscapes/papyrus/manifest.json',
        'dark-sun': '/img/soundscapes/dark-sun/manifest.json',
        'black-matrix': '/img/soundscapes/black-matrix/manifest.json'
    };
    const STORAGE_KEY = 'aurago-soundscape';
    const DEFAULTS = { on: false, master: 0.6, atmosphere: 1, music: 0.7, effects: 0.8 };
    const SLIDERS = ['master', 'atmosphere', 'music', 'effects'];
    const SOUNDS = ['whale', 'dolphin', 'bubbles', 'school', 'swim', 'duel', 'probe', 'flare', 'wave', 'star', 'hull', 'signal',
        'whistle', 'train', 'arrive', 'sprinkles', 'plop', 'giggle', 'boing', 'yawn', 'uplink', 'link', 'impact', 'scan', 'radar', 'radio', 'relay',
        'beam', 'model', 'sparks', 'static', 'degauss', 'saucer', 'disk', 'knob', 'tube', 'modem',
        'thunder', 'bells', 'falcon', 'creak', 'lantern', 'flap',
        'seal', 'pen', 'gift', 'procession', 'hippo', 'splash', 'ibis', 'frog', 'cat', 'oars', 'scarab', 'harp',
        'lens', 'ravens', 'rings', 'ember', 'ignite', 'hiss', 'diamond', 'eruption', 'comet', 'lava',
        'sign', 'fuse', 'clear', 'blackout', 'power', 'metro', 'storm', 'car', 'airship', 'pigeons', 'tower', 'drip'];

    const byId = id => document.getElementById(id);
    const root = byId('chat-soundscape');
    const button = byId('chat-soundscape-btn');
    const panel = byId('chat-soundscape-panel');
    const power = byId('chat-soundscape-switch');
    const status = byId('chat-soundscape-status');
    const inputs = SLIDERS.map(key => byId('chat-soundscape-' + key));
    Object.defineProperty(packs, 'register', { value(theme, url) { packs[theme] = url; sync(); } });
    window.AuraChatSoundscapes = packs;
    if (!root || !button || !panel || !power) return;

    let settings = load();
    let engine = null;
    let engineUrl = '';
    let state = null;       // last report of the engine
    let generation = 0;     // drops a late script load after a change of mind
    let pending = false;
    let broken = false;
    let gestured = false;
    let yielded = false;    // another tab was focused last
    let channel = null;

    function load() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (_) { /* defaults */ }
        const result = { ...DEFAULTS, on: saved?.on === true };
        SLIDERS.forEach(key => { if (Number.isFinite(saved?.[key])) result[key] = Math.min(1, Math.max(0, saved[key])); });
        return result;
    }

    function save() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (_) { /* private mode */ }
    }

    const pack = () => packs[document.documentElement.getAttribute('data-theme')] || '';
    const activity = () => window.AuraChatActivity.snapshot();
    const ducking = () => activity().audio;
    const silences = kind => kind === 'record' || kind === 'realtime';

    function teardown(fadeS) {
        const old = engine;
        generation++;
        engine = null;
        state = null;
        pending = false;
        if (old) old.stop({ fadeS }).then(() => old.dispose());
    }

    function ensure(url) {
        if (engine && engineUrl === url) return;
        if (engine) teardown(1.2);
        if (pending) return;
        pending = true;
        const mine = generation;
        window.AuraLazyAssets.loadScript('/js/chat/soundscape-engine.js').then(() => {
            if (mine !== generation) return;
            pending = false;
            // The theme may have moved on while the script was loading.
            const current = pack();
            if (!current) return;
            engineUrl = current;
            engine = window.AuraSoundscapeEngine.create({
                manifestUrl: window.AuraLazyAssets.versionedURL(current),
                settings,
                onState: next => { state = next; render(); }
            });
            const now = activity();
            if (now.busy) engine.activity('busy');
            now.audio.forEach(kind => engine.duck(kind, true, { silence: silences(kind) }));
            hide();
            if (gestured) engine.start();
            render();
        }).catch(error => {
            if (mine !== generation) return;
            console.warn('[soundscape]', error);
            pending = false;
            broken = true;
            render();
        });
    }

    // Brings button and engine in line with theme and switch.
    function sync() {
        const url = pack();
        root.hidden = button.hidden = !url;
        if (!url) close(false);
        if (url && settings.on) {
            gestured = gestured || !!navigator.userActivation?.hasBeenActive;
            ensure(url);
        } else {
            teardown(url ? 0.6 : 1.2);
        }
        render();
    }

    function statusText() {
        const key = name => t('chat.soundscape_' + name);
        if (!settings.on) return key('off');
        if (broken || (state && state.status === 'error')) return key('error');
        if (yielded) return key('other_tab');
        if (!gestured || (state && state.status === 'waiting')) return key('waiting');
        if (!state || state.status !== 'playing' || !state.now) return key('starting');
        if (ducking().length) return key('ducked');
        const now = state.now;
        if (now.type === 'music') return t('chat.soundscape_playing_music', { index: now.index + 1, total: now.total });
        const name = now.type === 'sound' && SOUNDS.includes(now.id) ? now.id : 'ambience';
        return t('chat.soundscape_playing', { name: key('sound_' + name) });
    }

    function render() {
        const playing = settings.on && !yielded && !!state && state.status === 'playing' && !document.hidden && !ducking().some(silences);
        button.dataset.state = !settings.on ? 'off' : playing ? 'playing' : 'armed';
        button.setAttribute('aria-pressed', String(settings.on));
        power.setAttribute('aria-checked', String(settings.on));
        const text = statusText();
        if (status.textContent !== text) status.textContent = text;
        panel.dataset.state = button.dataset.state;
    }

    function renderSliders() {
        const percent = new Intl.NumberFormat(document.documentElement.lang || 'en', { style: 'percent' });
        inputs.forEach((input, i) => {
            const value = Math.round(settings[SLIDERS[i]] * 100);
            const text = percent.format(value / 100);
            input.value = String(value);
            input.style.setProperty('--fill', value + '%');
            input.setAttribute('aria-valuetext', text);
            byId(input.id + '-value').textContent = text;
        });
    }

    function open() {
        renderSliders();
        render();
        panel.hidden = false;
        void panel.offsetWidth; // start the transition from the closed state
        panel.classList.add('open');
        button.setAttribute('aria-expanded', 'true');
        power.focus({ preventScroll: true });
    }

    function close(refocus) {
        if (panel.hidden) return;
        panel.classList.remove('open');
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (refocus) button.focus();
    }

    // Only the last focused tab that has the sound switched on plays.
    function claim() {
        if (!settings.on || !pack()) return;
        setYielded(false);
        channel?.postMessage('claim');
    }

    function hide() {
        engine?.setHidden(document.hidden || yielded);
    }

    function setYielded(value) {
        if (yielded === value) return;
        yielded = value;
        hide();
        render();
    }

    // Audio may only start inside a user gesture; also used to resume a blocked context.
    function gesture() {
        if (!settings.on || navigator.userActivation?.hasBeenActive === false) return;
        const first = !gestured;
        gestured = true;
        if (first || yielded) claim();
        if (state?.status !== 'playing') engine?.start();
        if (first) render();
    }

    const toggle = () => (panel.hidden ? open() : close(false));
    if (typeof bindHeaderActivation === 'function') bindHeaderActivation(button, toggle);
    else button.addEventListener('click', toggle);

    power.addEventListener('click', () => {
        settings.on = !settings.on;
        broken = false;
        save();
        if (settings.on) {
            gestured = true;
            claim();
        }
        sync();
    });
    inputs.forEach((input, i) => input.addEventListener('input', () => {
        settings[SLIDERS[i]] = Number(input.value) / 100;
        save();
        renderSliders();
        engine?.setLevels(settings);
    }));

    document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(false); }, true);
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || panel.hidden) return;
        event.preventDefault();
        close(true);
    });
    root.addEventListener('focusout', event => {
        if (event.relatedTarget && !root.contains(event.relatedTarget)) close(false);
    });
    ['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach(name => window.addEventListener(name, gesture, true));

    window.addEventListener('aurago:chat-activity', event => {
        engine?.activity(event.detail.type, event.detail);
    });
    window.addEventListener('aurago:chat-audio', event => {
        const { kind, state: phase } = event.detail;
        engine?.duck(kind, phase === 'start', { silence: silences(kind) });
        render();
    });
    window.addEventListener('aurago:themechange', () => {
        broken = false;
        sync();
    });
    window.addEventListener('focus', () => { if (gestured) claim(); });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && document.hasFocus() && gestured) claim();
        hide();
        render();
    });
    window.addEventListener('pagehide', () => engine?.setHidden(true));
    window.addEventListener('pageshow', hide);
    window.addEventListener('storage', event => {
        if (event.key !== STORAGE_KEY) return;
        settings = load();
        renderSliders();
        engine?.setLevels(settings);
        sync();
    });
    try {
        channel = new BroadcastChannel('aurago-soundscape');
        channel.onmessage = event => { if (event.data === 'claim') setYielded(true); };
    } catch (_) { /* one tab at a time cannot be enforced */ }

    renderSliders();
    sync();
})();
