function renderSVGGeneratorSection(section) {
    const form = window.AuraConfigForm;
    const prefix = '/api/desktop/svg-magic/';
    const translated = key => t('svg_magic.' + key);
    const groups = [{ fields: [
        form.toggle({
            label: t('config.svg_generator.enable'),
            help: t('config.svg_generator.vram'),
            path: 'svg_generator.enabled',
            value: configData.svg_generator?.enabled === true
        })
    ] }];
    const content = document.getElementById('content');
    content.innerHTML = form.renderSpec({
        label: section.label, desc: section.desc, groups,
        afterHTML: '<div class="field-group" data-svg-generator><p role="status"></p><p data-svg-gpu></p>'
            + '<progress hidden></progress><div class="field-group"><button class="btn-save dc-test-btn" type="button" disabled data-svg-install></button> '
            + '<button class="btn-save dc-test-btn" type="button" data-svg-refresh></button> '
            + '<a class="btn-save dc-test-btn" href="/desktop?app=svg-magic">SVG Magic</a></div></div>'
    });
    attachChangeListeners();
    const panel = content.querySelector('[data-svg-generator]');
    const status = panel.querySelector('[role=status]');
    const gpu = panel.querySelector('[data-svg-gpu]');
    const progress = panel.querySelector('progress');
    const install = panel.querySelector('[data-svg-install]');
    const refresh = panel.querySelector('[data-svg-refresh]');
    let timer;
    let loading = false;
    const feedback = code => {
        const key = 'state.' + code;
        const message = translated(key);
        status.textContent = message === 'svg_magic.' + key ? translated('state.runtime_failed') : message;
    };

    async function update() {
        clearTimeout(timer);
        if (!panel.isConnected || loading) return;
        loading = true;
        try {
            const response = await fetch(prefix + 'status', { credentials: 'same-origin', cache: 'no-store' });
            if (!response.ok) throw new Error();
            const data = await response.json();
            if (!panel.isConnected) return;
            install.disabled = !data.admin || !data.enabled || !data.desktop_enabled || data.readonly ||
                !data.runtime_available || !['model_missing', 'ready'].includes(data.state);
            feedback(!data.enabled ? 'disabled' : !data.desktop_enabled ? 'desktop_disabled' :
                data.readonly ? 'desktop_readonly' : data.error || data.state);
            const device = data.device;
            gpu.textContent = device?.name
                ? device.name + ' · ' + device.backend.toUpperCase() + ' · ' + device.free_mib + ' / ' + device.total_mib + ' MiB'
                : '';
            const download = data.download;
            progress.hidden = data.state !== 'installing';
            if (download?.total) {
                progress.max = download.total;
                progress.value = download.downloaded;
            } else progress.removeAttribute('value');
            if (['busy', 'installing', 'preparing', 'starting', 'generating'].includes(data.state)) {
                timer = setTimeout(update, 1250);
            }
        } catch (_) {
            if (panel.isConnected) feedback('runtime_failed');
        } finally { loading = false; }
    }

    install.addEventListener('click', async () => {
        install.disabled = true;
        try {
            const response = await fetch(prefix + 'runtime/install', { method: 'POST', credentials: 'same-origin' });
            if (!response.ok) {
                const failure = await response.json().catch(() => ({}));
                throw new Error(failure.code || failure.error || 'download_failed');
            }
            await update();
        } catch (error) {
            if (panel.isConnected) {
                feedback(error.message);
                install.disabled = false;
            }
        }
    });
    refresh.addEventListener('click', update);
    const lang = String(window.SYSTEM_LANG || document.documentElement.lang || 'en');
    fetch('/api/i18n?sections=svg_magic&lang=' + encodeURIComponent(lang), { credentials: 'same-origin' })
        .then(response => response.ok ? response.json() : null)
        .then(body => { if (body?.data) window.I18N = Object.assign({}, window.I18N, body.data); })
        .catch(() => {})
        .finally(() => {
            if (!panel.isConnected) return;
            install.textContent = translated('install');
            refresh.textContent = translated('refresh');
            feedback('checking');
            update();
        });
}
