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
            + '<progress hidden></progress><div class="field-group">'
            + '<a class="btn-save dc-test-btn" href="/desktop?app=svg-magic" hidden>SVG Magic</a></div></div>'
    });
    attachChangeListeners();
    const panel = content.querySelector('[data-svg-generator]');
    const status = panel.querySelector('[role=status]');
    const gpu = panel.querySelector('[data-svg-gpu]');
    const progress = panel.querySelector('progress');
    const open = panel.querySelector('a');
    const feedback = code => {
        const key = 'state.' + code;
        const message = translated(key);
        status.textContent = message === 'svg_magic.' + key ? translated('state.runtime_failed') : message;
    };

    async function update() {
        if (!panel.isConnected) return;
        try {
            const response = await fetch(prefix + 'status', { credentials: 'same-origin', cache: 'no-store' });
            if (!response.ok) throw new Error();
            const data = await response.json();
            if (!panel.isConnected) return;
            open.hidden = !data.enabled || !data.desktop_enabled;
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
        } catch (_) {
            if (panel.isConnected) feedback('runtime_failed');
        } finally {
            if (panel.isConnected) setTimeout(update, 1500);
        }
    }
    const lang = String(window.SYSTEM_LANG || document.documentElement.lang || 'en');
    fetch('/api/i18n?sections=svg_magic&lang=' + encodeURIComponent(lang), { credentials: 'same-origin' })
        .then(response => response.ok ? response.json() : null)
        .then(body => { if (body?.data) window.I18N = Object.assign({}, window.I18N, body.data); })
        .catch(() => {})
        .finally(() => {
            if (!panel.isConnected) return;
            feedback('checking');
            update();
        });
}
