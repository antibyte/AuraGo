// The dock: ways of seeing, then time of day, sound, picture, photo and help with their popovers.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const MODES = [['orbit', 'sysworld.btn.overview', 'overview'], ['street', 'sysworld.city.street', 'walk'],
        ['fly', 'sysworld.hud.fly', 'fly'], ['ride', 'sysworld.hud.ride', 'ride'],
        ['tour', 'sysworld.city.tour', 'tour'], ['map', 'sysworld.city.map', 'map']];
    const VOLUME_KEY = 'aurago.desktop.sysworld.volume';

    NS.createDock = function (inst, shell, api) {
        const L = inst.L, { el, svg, popovers } = NS.hudKit, { btn } = api;
        const dock = el('footer', 'sw-bottom sw-glass'); dock.setAttribute('aria-label', L('sysworld.hud.dock'));
        const modes = el('div', 'sw-modes'), tools = el('div', 'sw-tools'), modeButtons = {};
        const pops = popovers(inst.root, () => inst.city?.canvas);
        for (const [id, key, symbol] of MODES) {
            const node = btn(id, L(key), symbol); delete node.dataset.swAction;
            const travel = id === 'fly' || id === 'ride';
            if (travel) { node.dataset.swTravel = id; node.addEventListener('click', () => inst.travel?.(id)); }
            else { node.dataset.swMode = id; node.addEventListener('click', () => inst.setMode(id)); }
            modes.append(node); modeButtons[id] = node;
        }
        const slots = {};
        const popover = (name, label, symbol) => {
            const toggle = btn('open-' + name, label, symbol), panel = el('div', 'sw-pop sw-glass sw-pop-' + name);
            panel.setAttribute('aria-label', label); panel.append(el('h3', '', label));
            tools.append(toggle); slots[name] = panel; pops.add(toggle, panel); return { toggle, panel };
        };
        // Time of day and weather are filled by the world controls, which own the environment.
        popover('sky', L('sysworld.world.time'), 'sun');
        const sound = popover('sound', L('sysworld.hud.sound'), 'sound');
        const mute = btn('sound', L('sysworld.city.sound_on'), 'muted'); mute.classList.add('sw-mute'); mute.disabled = true; mute.setAttribute('aria-pressed', 'false');
        mute.addEventListener('click', () => inst.toggleSound());
        const master = el('label', 'sw-slider'), volume = el('input', 'sw-volume'), shown = el('output');
        volume.type = 'range'; volume.min = 0; volume.max = 70;
        volume.value = (() => {
            try { const raw = localStorage.getItem(VOLUME_KEY), v = Number(raw); return raw != null && Number.isFinite(v) ? String(Math.round(Math.max(0, Math.min(.7, v)) * 100)) : '34'; } catch (_) { return '34'; }
        })();
        const paint = () => { shown.textContent = Math.round(volume.value / 70 * 100) + '%'; };
        volume.setAttribute('aria-label', L('desktop.radio_volume'));
        volume.addEventListener('input', () => { paint(); inst.setVolume(Number(volume.value) / 100); }); paint();
        master.append(el('span', '', L('desktop.radio_volume')), volume, shown);
        sound.panel.append(mute, master);

        const picture = popover('picture', L('sysworld.hud.picture'), 'picture');
        const quality = el('select', 'sw-quality'), field = el('label', 'sw-field'); quality.setAttribute('aria-label', L('sysworld.btn.quality'));
        for (const id of ['auto', 'low', 'medium', 'high', 'ultra']) quality.add(new Option(L(id === 'auto' ? 'sysworld.city.auto' : 'sysworld.quality.' + id), id));
        quality.value = inst.quality; quality.addEventListener('change', () => inst.setQuality(quality.value));
        const actual = el('p', 'sw-muted');
        field.append(el('span', '', L('sysworld.btn.quality')), quality); picture.panel.append(field, actual);

        const photo = btn('photo', L('sysworld.city.photo'), 'photo'); photo.disabled = true; photo.setAttribute('aria-pressed', 'false');
        photo.addEventListener('click', () => inst.setPhoto(true)); tools.append(photo);

        const help = popover('help', L('sysworld.hud.help'), 'help');
        // Mouse look is for walking and flying with a mouse; CSS shows it there, at the very end of the tools.
        const look = btn('pointer-lock', L('sysworld.city.mouse_look'), 'mouse'); look.classList.add('sw-look'); look.setAttribute('aria-pressed', 'false');
        look.addEventListener('click', () => { inst.city?.canvas.focus({ preventScroll: true }); inst.city?.lockPointer()?.catch(() => {}); });
        const locked = () => { const on = !!inst.city && document.pointerLockElement === inst.city.canvas; look.classList.toggle('active', on); look.setAttribute('aria-pressed', String(on)); };
        document.addEventListener('pointerlockchange', locked); tools.append(look);
        const keys = el('ul', 'sw-keys');
        for (const key of ['sysworld.hud.keys_districts', 'sysworld.city.street_help', 'sysworld.city.flight_hint', 'sysworld.hud.keys_photo']) keys.append(el('li', '', L(key)));
        const quiet = el('label', 'sw-switch'), check = el('input'); check.type = 'checkbox'; check.setAttribute('role', 'switch'); check.checked = api.quiet.enabled();
        check.dataset.swQuiet = ''; check.addEventListener('change', () => api.quiet.enable(check.checked));
        const words = el('span', '', L('sysworld.hud.quiet')); words.append(el('small', 'sw-muted', L('sysworld.hud.quiet_hint')));
        quiet.append(words, check);
        const pad = el('label', 'sw-switch'), show = el('input'); show.type = 'checkbox'; show.setAttribute('role', 'switch'); show.checked = api.walk.pad();
        show.dataset.swPad = ''; show.addEventListener('change', () => api.walk.setPad(show.checked));
        const padWords = el('span', '', L('sysworld.hud.pad')); padWords.append(el('small', 'sw-muted', L('sysworld.hud.pad_hint')));
        pad.append(padWords, show);
        const refresh = btn('refresh', L('desktop.context_refresh'), ''); refresh.addEventListener('click', () => NS.data.refresh());
        help.panel.append(keys, quiet, pad, refresh);

        dock.append(modes, el('i', 'sw-divider'), tools);
        shell.append(dock, ...Object.values(slots));
        let current = 'orbit', flying = false;
        return {
            node: dock, slots, pops, quality,
            mode(value) {
                current = value; flying = false; modeButtons.fly.classList.remove('active'); modeButtons.fly.removeAttribute('aria-pressed');
                for (const [id, b] of Object.entries(modeButtons)) {
                    if (!b.dataset.swMode) continue;
                    b.classList.toggle('active', value === id); b.setAttribute('aria-pressed', String(value === id));
                }
                photo.hidden = value === 'map';
                pops.close();
            },
            // The flight is a travel kind inside the walking mode, so the dock marks it on its own.
            flying(on) {
                if (on === flying) return; flying = on;
                for (const [id, b] of Object.entries(modeButtons)) {
                    const active = on ? id === 'fly' : current === id;
                    b.classList.toggle('active', active); if (b.dataset.swMode || id === 'fly') b.setAttribute('aria-pressed', String(active));
                }
            },
            reduced(on) {
                for (const id of ['tour', 'fly', 'ride']) {
                    modeButtons[id].disabled = on; modeButtons[id].title = on ? L('sysworld.hud.travel_reduced') : modeButtons[id].getAttribute('aria-label');
                }
            },
            photo(on) { photo.classList.toggle('active', on); photo.setAttribute('aria-pressed', String(on)); if (on) pops.close(); },
            ready() { photo.disabled = false; },
            quality(value, tier) { quality.value = value; actual.textContent = L('sysworld.btn.quality') + ': ' + L('sysworld.quality.' + tier); quality.title = actual.textContent; },
            sound(enabled) {
                mute.disabled = false; mute.setAttribute('aria-pressed', String(enabled)); mute.classList.toggle('active', enabled);
                const text = L(enabled ? 'sysworld.city.sound_off' : 'sysworld.city.sound_on'); mute.title = text; mute.setAttribute('aria-label', text);
                mute.querySelector('.sw-btn-label').textContent = text; mute.querySelector('.sw-glyph').outerHTML = svg(enabled ? 'sound' : 'muted');
                sound.toggle.querySelector('.sw-glyph').outerHTML = svg(enabled ? 'sound' : 'muted');
            },
            dispose() { pops.dispose(); document.removeEventListener('pointerlockchange', locked); },
        };
    };
})();
