// Nano settings use the admin lifecycle API. Only the provider/mode selector
// participates in the normal configuration draft.
window.mountLocalASR = async function (root) {
    const tr = key => t('config.nano.' + key);
    const el = (tag, cls, text) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    };
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const mb = bytes => number.format(Math.ceil(bytes / 1000000)) + ' MB';
    const api = '/api/local-asr/';
    const current = configData.whisper?.mode || 'whisper';
    const fields = {};
    let queryID = 0, pending = false, timer, last, submitted, working = false;
    // The description stands outside the label, so a screen reader reads it after the name.
    const describe = (group, input, name, help) => {
        const text = el('div', 'field-help', tr('help_' + help));
        input.id = 'nano-asr-' + name;
        text.id = input.id + '-help';
        input.setAttribute('aria-describedby', text.id);
        group.append(text);
    };
    const field = (parent, name, label, help, options) => {
        const group = el('div', 'field-group');
        const input = el(options ? 'select' : 'input', options ? 'field-select' : 'field-input');
        input.dataset.nano = name;
        if (options) options.forEach(([key, text]) => input.add(new Option(text, key)));
        else {
            input.type = 'number';
            input.min = '0';
            input.max = name === 'cpu_threads' ? '64' : '86400';
            input.required = true;
        }
        const caption = el('label', 'field-label', label);
        caption.htmlFor = 'nano-asr-' + name;
        group.append(caption, input);
        describe(group, input, name, help);
        parent.append(group);
        fields[name] = input;
        return input;
    };
    const mode = field(root, 'mode', tr('mode'), 'mode', [
        ['whisper', 'Whisper API'], ['multimodal', tr('multimodal')], ['local', 'URL'],
        ['cohere_nano', 'Cohere Nano']
    ]);
    if (![...mode.options].some(o => o.value === current)) mode.add(new Option(current, current));
    mode.value = current;
    mode.dataset.path = 'whisper.mode';
    mode.options[3].disabled = true;
    const title = el('h3', 'cfg-group-title', 'Cohere Transcribe 2 Nano · Q5_K');
    const info = el('p', 'field-help', tr('info'));
    const size = el('p', 'field-help');
    const warning = el('p', 'field-help');
    const hardware = el('div', 'cfg-actions-row');
    const controls = el('div');
    const advanced = el('details');
    advanced.append(el('summary', 'field-label', tr('options')));
    const status = el('p', 'field-label');
    status.setAttribute('role', 'status');
    const progress = el('progress');
    progress.max = 100;
    progress.hidden = true;
    const actions = el('div', 'cfg-actions-row');
    root.append(title, info, size, warning, hardware, controls, advanced, status, progress, actions);
    const auto = ['auto', tr('auto')];
    field(hardware, 'backend', tr('engine'), 'engine', [auto, ['cpu', 'CPU'], ['vulkan', 'Vulkan'], ['metal', 'Metal']]);
    field(hardware, 'device', tr('device'), 'device', [auto]);
    // A switch without data-path: it belongs to the lifecycle request, not to the configuration draft.
    const isSwitch = input => input.classList.contains('toggle');
    const toggle = (parent, key) => {
        const group = el('div', 'field-group');
        const label = el('div', 'field-label', tr(key));
        label.id = 'nano-asr-' + key + '-label';
        const wrap = el('div', 'toggle-wrap');
        const input = el('div', 'toggle');
        const state = el('span', 'toggle-label');
        input.dataset.nano = key;
        input.setAttribute('aria-labelledby', label.id);
        Object.defineProperties(input, {
            checked: {
                get: () => input.classList.contains('on'),
                set: value => {
                    input.classList.toggle('on', !!value);
                    state.textContent = t(value ? 'config.toggle.active' : 'config.toggle.inactive');
                    syncToggleA11y(input);
                }
            },
            disabled: {
                get: () => input.classList.contains('cfg-toggle-disabled'),
                set: value => { input.classList.toggle('cfg-toggle-disabled', !!value); input.removeAttribute('aria-disabled'); syncToggleA11y(input); }
            }
        });
        input.checked = false;
        input.addEventListener('click', () => {
            if (input.disabled) return;
            input.checked = !input.checked;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        wrap.append(input, state);
        group.append(label, wrap);
        describe(group, input, key, key);
        parent.append(group);
        fields[key] = input;
    };
    toggle(controls, 'cpu_fallback');
    toggle(controls, 'keep_loaded');
    const names = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([document.documentElement.lang || 'de'], { type: 'language' }) : null;
    const languages = 'ar de el en es fr it ja ko nl pl pt vi zh'.split(' ');
    field(advanced, 'language', tr('language'), 'language', [auto, ...languages.map(id => [id, names?.of(id) || id])]);
    field(advanced, 'transcript_mode', tr('format'), 'format', [['clean', tr('clean')], ['verbatim', tr('verbatim')]]);
    field(advanced, 'cpu_threads', 'CPU · ' + tr('threads'), 'threads');
    field(advanced, 'idle_timeout_seconds', tr('idle'), 'idle');
    const buttons = {};
    for (const action of ['install', 'test', 'repair', 'cancel', 'disable', 'remove']) {
        const button = el('button', action === 'install' ? 'btn-save' : 'btn-secondary', tr(action));
        button.type = 'button';
        button.dataset.nanoAction = action;
        button.disabled = true;
        button.addEventListener('click', () => run(action));
        actions.append(button);
        buttons[action] = button;
    }
    function settings() {
        const result = {};
        for (const [name, input] of Object.entries(fields)) {
            if (name === 'mode') continue;
            result[name] = isSwitch(input) ? input.checked : input.type === 'number' ? input.valueAsNumber : input.value;
        }
        return result;
    }
    function display(data) {
        const s = data.status;
        const enabled = data.settings.enabled;
        const done = (working || submitted) && !s.operation;
        working = !!s.operation;
        if (!last || done) {
            const device = fields.device;
            for (const d of s.devices || []) {
                if (d.backend === 'vulkan' && ![...device.options].some(o => o.value === d.id)) device.add(new Option(d.name, d.id));
            }
            if (![...device.options].some(o => o.value === data.settings.device)) device.add(new Option(data.settings.device, data.settings.device));
            if (!last || (done && !s.error)) {
                Object.entries(data.settings).forEach(([name, value]) => {
                    const input = fields[name];
                    if (!input) return;
                    if (isSwitch(input)) input.checked = value;
                    else input.value = value;
                });
            }
            if (done) submitted = '';
            // An install can finish while this panel is closed. Reconcile only
            // server-owned fields and preserve unrelated or newer drafts.
            if (!working && (!last || !s.error)) {
                const state = window.AuraConfigState;
                const old = state?.get('local_asr') || {};
                const sent = Object.fromEntries(Object.keys(data.settings).map(key => [key, old[key]]));
                configData.local_asr = data.settings;
                state?.commitSectionSent('local_asr', data.settings, sent);
                const savedMode = data.selected ? 'cohere_nano' : data.mode;
                if (savedMode && savedMode !== configData.whisper?.mode && !state?.dirtyPaths().includes('whisper.mode')) {
                    const whisper = { ...configData.whisper, mode: savedMode };
                    state?.commitSectionSent('whisper', whisper, { mode: state.get('whisper.mode') });
                    configData.whisper = whisper;
                    mode.value = savedMode;
                }
            }
        }
        last = data;
        const blocked = working || pending;
        Object.values(fields).forEach(input => { input.disabled = blocked; });
        mode.options[3].disabled = !enabled;
        fields.cpu_fallback.disabled ||= fields.backend.value === 'cpu';
        fields.device.disabled ||= !['auto', 'vulkan'].includes(fields.backend.value);
        fields.idle_timeout_seconds.disabled ||= !fields.keep_loaded.checked;
        const supported = !!s.backends?.length;
        buttons.install.textContent = tr(enabled && data.selected ? 'apply' : 'install');
        buttons.test.hidden = buttons.disable.hidden = !enabled;
        buttons.repair.hidden = buttons.remove.hidden = !s.installed && !enabled;
        buttons.cancel.hidden = !working;
        Object.entries(buttons).forEach(([name, button]) => {
            button.disabled = name === 'cancel' ? pending : blocked || (!supported && ['install', 'repair'].includes(name));
        });
        info.textContent = tr('info') + ' · CrispASR ' + s.version;
        size.textContent = [tr('download') + ' ' + mb(s.download_bytes), tr('disk') + ' ' + mb(s.installed_bytes),
            tr('free') + ' ' + mb(s.free_bytes), 'RAM ≥ 2 GB', 'GPU ≥ 1 GB VRAM'].join(' · ');
        warning.textContent = [data.speech_lab && tr('lab'), !data.ffmpeg && tr('decoder'),
            s.free_bytes < Math.max(600000000, s.installed_bytes + 33554432) && !s.installed && tr('space')].filter(Boolean).join(' ');
        const dl = s.download;
        progress.hidden = !working || !dl?.total || !!s.phase;
        progress.value = dl?.percent || 0;
        const message = s.phase ? tr('testing') : working ? tr(s.operation) : s.parked ? tr('parked') :
            s.error ? tr('error') + ' · ' + s.error : !supported ? tr('unsupported') :
                enabled ? tr(s.loaded ? 'ready' : 'standby') : tr('off');
        status.textContent = [message, !progress.hidden && dl.asset + ' ' + Math.floor(dl.percent) + '%',
            s.loaded && (s.device.name + ' · ' + s.device.backend.toUpperCase()), s.loaded && s.fallback && tr('fallback'),
            s.test_ms > 0 && tr('test') + ' ' + s.test_ms + ' ms'].filter(Boolean).join(' · ');
    }
    async function refresh() {
        if (!root.isConnected) return;
        clearTimeout(timer);
        const id = ++queryID;
        try {
            const query = last ? '?' + new URLSearchParams({ backend: fields.backend.value, cpu_fallback: fields.cpu_fallback.checked }) : '';
            const res = await fetch(api + 'status' + query, { cache: 'no-store' });
            if (!res.ok) throw new Error();
            const data = await res.json();
            if (root.isConnected && queryID === id) display(data);
        } catch (_) {
            if (queryID === id) status.textContent = tr('error');
        } finally {
            if (root.isConnected && queryID === id) timer = setTimeout(refresh, working ? 750 : 5000);
        }
    }
    async function run(action) {
        if (pending) return;
        if (action === 'remove' && !await showConfirm(tr('confirm_remove'))) return;
        if (['install', 'repair'].includes(action)) {
            for (const input of Object.values(fields)) {
                if (!isSwitch(input) && !input.checkValidity()) { advanced.open = true; input.reportValidity(); return; }
            }
            if (window.AuraConfigState?.dirtyPaths().some(path => path.startsWith('whisper.'))) {
                status.textContent = tr('save_first');
                return;
            }
            if (!await showConfirm([tr(action), size.textContent, info.textContent].join('\n'))) return;
        }
        pending = true;
        ++queryID;
        clearTimeout(timer);
        Object.values(buttons).forEach(button => { button.disabled = true; });
        try {
            const response = await fetch(api + action, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ settings: settings(), confirm: true })
            });
            if (!response.ok) throw new Error();
            if (action !== 'cancel') submitted = action;
        } catch (_) {
            pending = false;
            await refresh();
            status.textContent = tr('error');
            return;
        }
        pending = false;
        await refresh();
    }
    root.addEventListener('change', event => { if (event.target.dataset.nano && event.target !== mode) refresh(); });
    await refresh();
};
