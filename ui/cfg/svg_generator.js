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
        afterHTML: '<div class="field-group" data-svg-generator><p><strong role="status"></strong></p>'
            + '<p data-svg-detail hidden></p><p data-svg-error aria-live="polite" hidden></p><p data-svg-gpu hidden></p>'
            + '<progress hidden></progress><p data-svg-transfer hidden></p><p data-svg-retry hidden></p><div class="field-group">'
            + '<a class="btn-save dc-test-btn" href="/desktop?app=svg-magic" hidden>SVG Magic</a></div></div>'
    });
    attachChangeListeners();
    const panel = content.querySelector('[data-svg-generator]');
    const status = panel.querySelector('[role=status]');
    const detail = panel.querySelector('[data-svg-detail]');
    const error = panel.querySelector('[data-svg-error]');
    const gpu = panel.querySelector('[data-svg-gpu]');
    const transfer = panel.querySelector('[data-svg-transfer]');
    const retry = panel.querySelector('[data-svg-retry]');
    const progress = panel.querySelector('progress');
    const open = panel.querySelector('a');

    function show(view) {
        if (status.textContent !== view.title) status.textContent = view.title;
        for (const [element, value] of [[detail, view.detail], [error, view.error], [gpu, view.gpu],
                [transfer, view.progress?.label], [retry, view.retry]]) {
            const text = value || '';
            if (element.textContent !== text) element.textContent = text;
            element.hidden = !value;
        }
        progress.hidden = !view.progress;
        if (view.progress) {
            progress.max = view.progress.total;
            progress.value = view.progress.received;
            progress.setAttribute('aria-label', view.progress.label);
        }
    }

    async function update() {
        if (!panel.isConnected) return;
        try {
            const response = await fetch(prefix + 'status', {
                credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(6000)
            });
            const data = await response.json().catch(() => null);
            if (!panel.isConnected) return;
            const view = window.AuraSVGMagicStatus;
            if (!response.ok || !data || typeof data.enabled !== 'boolean') {
                show({ title: view.requestError(translated, response.redirected ? 401 : response.status, data?.error) });
                return;
            }
            open.hidden = !data.enabled || !data.desktop_enabled;
            const unsavedEnable = !data.enabled && configData.svg_generator?.enabled === true;
            show(unsavedEnable ? { title: translated('setup.save_to_start') } : view.describe(data, translated));
        } catch (_) {
            if (panel.isConnected) show({ title: translated('setup.status_unreachable') });
        } finally {
            if (panel.isConnected) setTimeout(update, 1500);
        }
    }
    const lang = String(window.SYSTEM_LANG || document.documentElement.lang || 'en');
    const locale = fetch('/api/i18n?sections=svg_magic&lang=' + encodeURIComponent(lang), { credentials: 'same-origin' })
        .then(response => response.ok ? response.json() : null)
        .then(body => { if (body?.data) window.I18N = Object.assign({}, window.I18N, body.data); })
        .catch(() => {});
    const statusModule = window.AuraSVGMagicStatus ? Promise.resolve() : loadModule('svg_magic_status');
    Promise.all([locale, statusModule])
        .then(() => {
            if (!panel.isConnected) return;
            show({ title: translated('state.checking') });
            update();
        })
        .catch(() => { if (panel.isConnected) show({ title: translated('setup.status_unreachable') }); });
}
