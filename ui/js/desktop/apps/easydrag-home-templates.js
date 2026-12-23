// EasyDrag templates on the start page: the order, the category chips, the card (icon chain, name,
// what it does, only the chips that apply) and the preview that opens before a template is used.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    // The templates shown first; the others follow in the server's order.
    const FIRST = ['local_first_result', 'ai_news_pdf_telegram', 'rss_digest', 'webhook_summary_email'];
    const EFFECT_ICONS = Object.freeze({
        sends_message: 'bell', writes_files: 'file-pencil', controls_devices: 'home-signal',
        runs_code: 'tool', deletes: 'trash', system_change: 'settings'
    });

    function ordered(templates) {
        const rank = tp => { const at = FIRST.indexOf(tp.id); return at < 0 ? FIRST.length : at; };
        return templates.map((tp, index) => [tp, index]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(pair => pair[0]);
    }

    // categories lists the categories that tell templates apart: one that every template has
    // (the trigger) would filter nothing.
    function categories(templates) {
        const all = Array.from(new Set(templates.flatMap(tp => tp.categories || [])));
        return all.filter(c => templates.length < 2 || !templates.every(tp => (tp.categories || []).includes(c))).sort();
    }

    function categoryChips(app, templates, chosen) {
        const { t, esc } = app;
        const chip = (id, label) => '<button type="button" role="radio" class="ed-tpl-cat" data-ed-category="' + esc(id) + '"' + (id ? ' data-cat="' + esc(id) + '"' : '') + ' aria-checked="' + (id === chosen) + '">' +
            (id ? '<span class="ed-cat-dot" data-cat="' + esc(id) + '"></span>' : '') + esc(label) + '</button>';
        return chip('', t('easydrag.ui.home_filter_all')) + categories(templates).map(c => chip(c, ED.core.tr(t, 'easydrag.category.' + c, c))).join('');
    }

    // needs lists the step types of a template that are not ready to run here.
    function needs(app, tp) {
        const seen = new Set();
        return ED.homePreview.stepsOf(tp).filter(node => {
            const info = ED.homePreview.step(app, node).info;
            if (!info || !info.availability || info.availability.state === 'available' || seen.has(node.type)) return false;
            seen.add(node.type);
            return true;
        });
    }

    function effectWord(app, effect) {
        return ED.core.tr(app.t, 'easydrag.ui.effect_' + effect, effect);
    }

    // A card shows at most CHIPS chips, what is missing first; the rest is one "+n" chip that names them on hover.
    // The preview dialog lists everything.
    const CHIPS = 3;
    function chips(app, tp) {
        const { t, esc } = app;
        const chip = (cls, text, title) => '<span class="ed-tpl-chip' + (cls ? ' ' + cls : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(text) + '</span>';
        const list = needs(app, tp).map(node => ['is-need', t('easydrag.ui.template_needs', { name: ED.homePreview.step(app, node).label })]);
        if (tp.local_only) list.push(['is-local', t('easydrag.ui.recipe_local')]);
        if (tp.effects_known === false) list.push(['', t('easydrag.ui.template_effects_open'), t('easydrag.ui.effects_unchecked')]);
        (tp.effects || []).forEach(effect => list.push(['', effectWord(app, effect), t('easydrag.ui.recipe_effects')]));
        const rest = list.length > CHIPS ? list.splice(CHIPS - 1) : [];
        if (rest.length) list.push(['is-rest', '+' + rest.length, rest.map(item => item[1]).join(', ')]);
        return list.length ? '<p class="ed-tpl-chips">' + list.map(item => chip(...item)).join('') + '</p>' : '';
    }

    function card(app, tp, off) {
        const esc = app.esc;
        return '<article class="ed-template-card" data-ed-template="' + esc(tp.id) + '" tabindex="' + (off ? '-1' : '0') + '" role="button"' + (off ? ' aria-disabled="true"' : '') + ' aria-haspopup="dialog" aria-label="' + esc(tp.name) + '">' +
            ED.homePreview.chain(app, tp) + '<div class="ed-tpl-body"><h3>' + esc(tp.name) + '</h3><p class="ed-tpl-text">' + esc(tp.description) + '</p>' + chips(app, tp) + '</div></article>';
    }

    function facts(app, tp) {
        const core = ED.core;
        const { t, esc } = app;
        const row = (label, body) => '<div class="ed-tpl-fact"><dt>' + esc(label) + '</dt><dd>' + body + '</dd></div>';
        const line = (icon, text) => '<p class="ed-tpl-line">' + core.icon(icon) + '<span>' + esc(text) + '</span></p>';
        const missing = needs(app, tp);
        const setup = tp.local_only ? line('check', t('easydrag.ui.recipe_local')) :
            line('settings', t('easydrag.ui.recipe_setup_review')) + (missing.length ? '<ul class="ed-tpl-needs">' + missing.map(node => {
                const info = ED.homePreview.step(app, node);
                return '<li><span class="ed-tile" data-cat="' + esc(info.cat) + '">' + core.icon(info.icon) + '</span><span>' + esc(t('easydrag.ui.template_needs', { name: info.label })) + '</span></li>';
            }).join('') + '</ul>' : '');
        const effects = (tp.effects || []).map(effect => line(EFFECT_ICONS[effect] || 'alert', effectWord(app, effect))).join('');
        const can = (tp.effects_known === false ? line('alert', t('easydrag.ui.effects_unchecked')) : '') + effects ||
            line('check', t('easydrag.ui.template_effects_none'));
        return '<dl class="ed-tpl-facts">' + row(t('easydrag.ui.recipe_requirements'), setup) + row(t('easydrag.ui.recipe_effects'), can) + '</dl>';
    }

    // intro is the three-step way through the local first recipe.
    function intro(app, tp) {
        if (tp.id !== 'local_first_result' || !tp.local_only) return '';
        const { t, esc } = app;
        return '<ul class="ed-recipe-steps">' + ['build', 'test', 'result'].map(id => '<li>' + esc(t('easydrag.ui.recipe_step_' + id)) + '</li>').join('') + '</ul>';
    }

    // openPreview shows a template before anything is created. It resolves true when the user
    // takes it. The primary button has the focus, so Enter goes on.
    function openPreview(app, host, tp) {
        const { t, esc } = app;
        const dialog = ED.core.modal(host, {
            title: tp.name, closeLabel: t('easydrag.ui.close'), className: 'ed-modal--template',
            body: '<div class="ed-tpl-stage">' + ED.homePreview.picture(app, tp) + '</div>' +
                '<p class="ed-tpl-desc">' + esc(tp.description) + '</p>' + facts(app, tp) + intro(app, tp),
            actions: [{ id: 'cancel', label: t('easydrag.ui.cancel') }, { id: 'use', label: t('easydrag.ui.home_use_template'), primary: true, icon: 'plus' }],
            cancel: 'cancel'
        });
        return { dialog, taken: dialog.done.then(result => result === 'use') };
    }

    ED.homeTemplates = { ordered, categories, categoryChips, needs, card, openPreview };
})();
