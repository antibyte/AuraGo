// Forma Studio configuration and the offline engine self-test.
function renderFormaSection(section) {
    const data = configData.forma || {};
    const form = window.AuraConfigForm;
    const toggle = (path, label, help, value) => form.toggle({ path: 'forma.' + path, label, help, value });
    const providerLabel = t('config.forma.provider');
    const provider = '<div class="field-group"><div class="field-label">' + escapeHtml(providerLabel) + '</div>'
        + '<div class="field-help">' + escapeHtml(t('help.forma.provider')) + '</div>'
        + '<select class="field-select" data-path="forma.provider" data-config-choice="providers" aria-label="' + escapeAttr(providerLabel) + '">'
        + cfgChoiceOptionsHTML('providers', helpTexts['forma.provider'] || {}, data.provider || '') + '</select>'
        + cfgChoiceHintHTML('providers') + '</div>';
    const groups = [
        { titleKey: 'config.refresh.operation', fields: [
            toggle('enabled', t('config.forma.enabled'), t('config.forma.enabled_help'), data.enabled === true),
            toggle('read_only', t('config.forma.read_only'), t('config.forma.read_only_help'), data.read_only !== false),
            toggle('agent_read', t('config.forma.agent_read'), t('config.forma.agent_read_help'), data.agent_read === true),
            toggle('agent_write', t('config.forma.agent_write'), t('config.forma.agent_write_help'), data.agent_write === true),
            toggle('game_maker_enabled', t('config.forma.game_maker_enabled'), t('config.forma.game_maker_enabled_help'), data.game_maker_enabled === true),
            toggle('storymaker_enabled', t('config.forma.storymaker_enabled'), t('config.forma.storymaker_enabled_help'), data.storymaker_enabled === true)
        ] },
        { titleKey: 'config.refresh.settings', fields: [
            provider,
            form.field({ label: t('config.forma.model'), help: t('config.forma.model_help'), path: 'forma.model', value: data.model || '' })
        ] }
    ];
    const afterHTML = '<div class="field-group"><div class="field-help">' + escapeHtml(t('config.forma.selftest_help'))
        + '</div><button id="forma-selftest" type="button" class="btn-save dc-test-btn">'
        + escapeHtml(t('config.forma.selftest')) + '</button> <a href="/desktop?app=forma-studio" class="btn-save dc-test-btn">'
        + escapeHtml(t('config.forma.open')) + '</a><div id="forma-selftest-result" role="status"></div></div>';
    document.getElementById('content').innerHTML = form.renderSpec({ label: section.label, desc: section.desc, groups, afterHTML });
    attachChangeListeners();
    const selftest = document.getElementById('forma-selftest');
    selftest.onclick = () => cfgActionResult(selftest, () => fetch('/api/forma/selftest', { method: 'POST' }), {
        target: document.getElementById('forma-selftest-result'),
        pending: t('config.forma.selftest_running'),
        success: outcome => t('config.forma.selftest_success', { count: outcome.body?.triangles ?? 0 }),
        failure: outcome => outcome.body?.error || t('config.forma.selftest_failed'),
        interpret: outcome => outcome.httpStatus < 400 && outcome.body?.status === 'ok' ? { state: 'success' } : { state: 'error' }
    });
}
