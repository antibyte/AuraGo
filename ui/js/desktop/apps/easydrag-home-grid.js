// EasyDrag start page grid: the flow cards (picture, triggers, last run, exception chips,
// favourite, switch and menu buttons), the stale and timer banners, the loading, error, welcome and
// no-match states and the template cards. easydrag-home.js keeps the state, the requests and the
// event handlers.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    // create(host) returns {render} for one start page. host: {app, el, grid, tplGrid, previewSVG,
    // libraryControls(), organizationControls(), selectionControls(), createOff(), blockReason(),
    // metadataOf(flow), metadataMarkup(flow), state()}; state() returns the page's current values.
    function create(host) {
        const core = ED.core;
        const { app, el, grid, tplGrid, previewSVG, libraryControls, organizationControls, selectionControls, createOff, blockReason, metadataOf, metadataMarkup } = host;
        const { t, esc } = app;
        // spoken is the grid state announced last: speak says each state once.
        let spoken = '';
        // The page's state, read at the start of every render; the helpers below run only inside render().
        let flows, templates, filter, sortBy, query, templateCategory, templatesExpanded, prefs, favoritesOnly,
            organizationFolder, organizationTag, selectedFlows, loadError, staleError, timersRunning, templateError, runningNow, listed;
        function pull() {
            ({ flows, templates, filter, sortBy, query, templateCategory, templatesExpanded, prefs, favoritesOnly,
                organizationFolder, organizationTag, selectedFlows, loadError, staleError, timersRunning, templateError, runningNow, listed } = host.state());
        }
        // entered: the cards rise in once, not at every refresh.
        let entered = false;

        function typeOf(type) { return (app.catalog && app.catalog.types.get(type)) || null; }

        function triggerLabels(f) {
            const seen = new Set();
            return (f.triggers || []).map(type => (typeOf(type) || {}).label || type).filter(l => !seen.has(l) && seen.add(l));
        }

        function optionLabel(type, param, value) {
            const spec = ((typeOf(type) || {}).params || []).find(p => p.name === param);
            const option = spec && (spec.options || []).find(o => o.value === value);
            return option ? option.label : '';
        }

        // scheduleWords says when a schedule runs: "Werktags (Mo–Fr) · 07:00". The catalog's own words.
        function scheduleWords(schedule) {
            const type = 'trigger.schedule';
            const mode = optionLabel(type, 'mode', schedule.mode);
            if (!mode) return '';
            const parts = [mode];
            if (schedule.weekdays) parts.push(schedule.weekdays.map(day => optionLabel(type, 'weekdays', day) || day).join(', '));
            if (schedule.day) parts.push(ED.format.number(schedule.day) + '.');
            if (schedule.minutes) parts.push(ED.format.duration(schedule.minutes * 60000));
            if (schedule.hours) parts.push(ED.format.duration(schedule.hours * 3600000));
            if (schedule.time) parts.push(schedule.time);
            return parts.join(' · ');
        }

        function triggerLine(f) {
            const first = (f.triggers || [])[0];
            const words = triggerLabels(f);
            // The schedule's time stands in its own place, also behind another trigger.
            const at = f.schedule ? words.indexOf((typeOf('trigger.schedule') || {}).label || 'trigger.schedule') : -1;
            if (at >= 0) words[at] = scheduleWords(f.schedule) || words[at];
            const text = words.join(' · ') || t('easydrag.ui.home_no_trigger');
            const icon = first ? (typeOf(first) || {}).icon || 'bolt' : 'bolt';
            return '<p class="ed-flow-triggers" title="' + esc(text) + '">' + core.icon(icon) + '<span>' + esc(text) + '</span></p>';
        }

        // chips names only the exceptions: a flow that was never published, one with changes that are
        // not live yet, and a live version that no longer passes the server's checks.
        function chips(f) {
            let out = '';
            if (!f.published) out += '<span class="ed-chip ed-chip--muted">' + esc(t('easydrag.ui.state_draft')) + '</span>';
            else if (f.has_unpublished_changes) out += '<span class="ed-chip ed-chip--accent">' + esc(t('easydrag.ui.state_changes')) + '</span>';
            if (f.published && Array.isArray(f.live_issues) && f.live_issues.length) {
                const hint = t('easydrag.ui.live_outdated_hint');
                out += '<span class="ed-chip ed-chip--risk" data-ed-live-outdated title="' + esc(hint) + '">' + esc(t('easydrag.ui.state_live_outdated')) +
                    '<span class="ed-sr-only"> ' + esc(hint) + '</span></span>';
            }
            return out ? '<div class="ed-flow-meta">' + out + '</div>' : '';
        }

        function failedRun(f) {
            return !runningNow.has(f.id) && !!f.last_run && f.last_run.status === 'error';
        }

        function lastRun(f) {
            if (runningNow.has(f.id)) return '<p class="ed-flow-run">' + ED.status.label(t, 'running') + '</p>';
            const r = f.last_run;
            if (!r) return '<p class="ed-flow-run is-never">' + ED.status.disc('not_run', 14, { t, hidden: true }) + '<span>' + esc(t('easydrag.ui.home_never_ran')) + '</span></p>';
            const step = failedRun(f) && f.last_run_failed_step ? t('easydrag.ui.home_failed_step', { step: f.last_run_failed_step }) : '';
            const word = step || ED.durable.label(t, r);
            const when = core.fmt.relative(r.started_at);
            const title = [word, when].concat(r.durable ? [t('easydrag.ui.durable_title')] : []).join(' · ');
            return '<p class="ed-flow-run" title="' + esc(title) + '">' + ED.status.label(t, ED.durable.value(r), word) + '<span class="ed-flow-when">' + esc(when) + '</span></p>';
        }

        function visibleFlows() {
            const q = query.trim().toLowerCase();
            const list = flows.filter(f => {
                const organization = metadataOf(f);
                if (organizationFolder === ':none' && organization.folder_id || organizationFolder && organizationFolder !== ':none' && organization.folder_id !== organizationFolder) return false;
                if (organizationTag && !(organization.tags || []).includes(organizationTag)) return false;
                if (favoritesOnly && !prefs.favorites.includes(f.id)) return false;
                // Names, descriptions and trigger labels already on the card. No catalog refetch.
                if (q && !String(f.name).toLowerCase().includes(q) && !String(f.description || '').toLowerCase().includes(q) &&
                    !triggerLabels(f).some(label => String(label).toLowerCase().includes(q))) return false;
                return ED.homeToolbar.matches(f, filter);
            });
            if (sortBy === 'name') {
                list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
            } else if (sortBy === 'last_run') {
                list.sort((a, b) => {
                    const ta = a.last_run && a.last_run.started_at ? Date.parse(a.last_run.started_at) || 0 : 0;
                    const tb = b.last_run && b.last_run.started_at ? Date.parse(b.last_run.started_at) || 0 : 0;
                    return tb - ta;
                });
            }
            return list;
        }

        // errorCard offers the actions of the window's lock card (easydrag.js showError): "Open
        // settings" for FLOWS_DISABLED, and "Try again" (a new list request) for every error.
        function errorCard(err) {
            // "New flow" in the page's head is the one filled button.
            const retry = '<button type="button" class="ed-btn" data-ed-home-retry>' + core.icon('refresh') + '<span>' + esc(t('easydrag.ui.retry')) + '</span></button>';
            return core.errorCode(err) === 'FLOWS_DISABLED'
                ? '<div class="ed-home-empty" role="status">' + core.icon('lock') + '<h3>' + esc(t('easydrag.ui.disabled_title')) + '</h3><p>' + esc(t('easydrag.ui.disabled_text')) + '</p>' +
                    '<div class="ed-row"><button type="button" class="ed-btn" data-ed-home-settings>' + core.icon('settings') + '<span>' + esc(t('easydrag.ui.open_settings')) + '</span></button>' + retry + '</div></div>'
                : '<p class="ed-error" role="alert">' + esc(core.errorText(t, err)) + '</p><div class="ed-row ed-home-retry">' + retry + '</div>';
        }

        function staleBanner() {
            return '<div class="ed-home-stale" role="status"><h3>' + esc(t('easydrag.ui.home_stale_title')) + '</h3><p>' +
                esc(t('easydrag.ui.home_stale_text', { reason: core.errorText(t, staleError) })) + '</p>' +
                '<button type="button" class="ed-btn" data-ed-home-retry>' + core.icon('refresh') + '<span>' + esc(t('easydrag.ui.retry')) + '</span></button></div>';
        }

        // timersBanner: Date & time triggers do not fire (the server keeps retrying to start).
        function timersBanner() {
            if (timersRunning) return '';
            return '<div class="ed-home-stale" role="status" data-ed-timers-off><h3>' + esc(t('easydrag.ui.timers_stopped_title')) + '</h3><p>' +
                esc(t('easydrag.ui.timers_stopped_text')) + '</p></div>';
        }

        // emptyCard welcomes a start page without flows: a picture of what a flow is and the three
        // ways to start one. The templates follow below.
        function emptyCard() {
            const off = createOff();
            const dis = off ? ' disabled' : '';
            const why = off && blockReason() ? ' title="' + esc(blockReason()) + '"' : '';
            const way = (attribute, icon, label) => '<button type="button" class="ed-btn ed-welcome-way" ' + attribute + dis + why + '><i>' + core.icon(icon) + '</i><span>' + esc(label) + '</span></button>';
            const art = previewSVG([
                { x: 0, y: 100, category: 'trigger', type: 'trigger.schedule' }, { x: 300, y: 100, category: 'web', type: 'web.search' },
                { x: 600, y: 100, category: 'ai', type: 'ai.step' }, { x: 900, y: 20, category: 'notify', type: 'notify.telegram' },
                { x: 900, y: 180, category: 'documents', type: 'doc.pdf_create' }
            ], esc, [[0, 1], [1, 2], [2, 3], [2, 4]]);
            return '<div class="ed-home-empty ed-home-welcome"><div class="ed-welcome-art ed-flow-preview" aria-hidden="true">' + art + '</div><h3>' + esc(t('easydrag.ui.home_empty_title')) + '</h3>' +
                '<div class="ed-empty-actions ed-welcome-ways">' +
                way('data-ed-new', 'plus', t('easydrag.ui.home_empty_create')) +
                way('data-ed-home-templates', 'grid', t('easydrag.ui.home_empty_template')) +
                way('data-ed-authoring', 'sparkles', t('easydrag.ui.home_describe')) +
                '<button type="button" class="ed-btn ed-btn--ghost ed-welcome-import" data-ed-import' + dis + why + '>' + core.icon('upload') + '<span>' + esc(t('easydrag.ui.home_import')) + '</span></button></div></div>';
        }

        function noMatchCard() {
            let actions = '';
            if (query.trim()) actions += '<button type="button" class="ed-btn" data-ed-home-clear-search>' + core.icon('x') + '<span>' + esc(t('easydrag.ui.home_clear_search')) + '</span></button>';
            if (filter !== 'all' || favoritesOnly || organizationFolder || organizationTag) actions += '<button type="button" class="ed-btn" data-ed-home-clear-filter>' + core.icon('filter') + '<span>' + esc(t('easydrag.ui.home_clear_filter')) + '</span></button>';
            return '<div class="ed-home-empty ed-home-nomatch"><i>' + core.icon('search') + '</i><p>' + esc(t('easydrag.ui.home_no_match')) + '</p><div class="ed-empty-actions">' + actions + '</div></div>';
        }

        function loading() {
            return '<div class="ed-flow-skeleton" aria-hidden="true"><i></i><span></span><span></span></div>'.repeat(3);
        }

        function speak(mode, text) {
            if (spoken === mode) return;
            spoken = mode;
            const live = el.querySelector('[data-ed-home-live]');
            if (live) live.textContent = text;
        }

        // cardName is a flow card's accessible name (U7): its name and the state the card shows
        // (state, Paused, a failed last run).
        function cardName(f) {
            const parts = [f.name, !f.published ? t('easydrag.ui.state_draft') : f.has_unpublished_changes ? t('easydrag.ui.state_changes') : t('easydrag.ui.state_published')];
            if (f.published && !f.enabled) parts.push(t('easydrag.ui.state_inactive'));
            if (f.last_run && f.last_run.status === 'error') parts.push(ED.status.word(t, 'failed'));
            return parts.join(', ');
        }

        function flowCard(f, off) {
            const selectable = f.published && !off;
            const favorite = prefs.favorites.includes(f.id);
            const favoriteWord = t(favorite ? 'easydrag.ui.library_favorite_remove' : 'easydrag.ui.library_favorite_add', { name: f.name });
            const lead = (f.triggers || [])[0];
            // State chips lie over the foot of the picture, which then draws above them.
            const state = chips(f);
            return '<article class="ed-flow-card' + (entered ? '' : ' is-entering') + (f.enabled ? ' is-active' : '') + (failedRun(f) ? ' is-failed' : '') + (selectable ? ' is-bulk-selectable' : '') + (state ? ' has-state' : '') + (selectedFlows.has(f.id) ? ' is-bulk-selected' : '') + '" data-ed-flow="' + esc(f.id) + '" tabindex="0" aria-label="' + esc(cardName(f)) + '">' +
                (selectable ? '<label class="ed-flow-select" data-ed-select-label="' + esc(f.id) + '"><input type="checkbox" data-ed-select-flow="' + esc(f.id) + '" aria-label="' + esc(t('easydrag.ui.home_bulk_select_flow', { name: f.name })) + '"' + (selectedFlows.has(f.id) ? ' checked' : '') + '><span class="ed-sr-only">' + esc(t('easydrag.ui.home_bulk_select_flow', { name: f.name })) + '</span></label>' : '') +
                '<span class="ed-tile ed-flow-lead" data-cat="trigger" aria-hidden="true">' + core.icon((typeOf(lead) || {}).icon || 'bolt') + '</span>' +
                '<div class="ed-flow-preview">' + previewSVG(f.preview, esc, f.preview_edges, state ? 40 : 0) + '</div>' +
                '<div class="ed-flow-info"><div class="ed-flow-title"><h3 title="' + esc(f.name) + '">' + esc(f.name) + '</h3>' +
                (selectable ? '<button type="button" class="ed-switch ed-switch--small" role="switch" aria-checked="' + !!f.enabled + '" data-ed-toggle="' + esc(f.id) + '" aria-label="' + esc(t('easydrag.ui.home_active_named', { name: f.name })) + '" title="' + esc(t('easydrag.ui.active')) + '"><span></span></button>' : '') +
                '</div>' + triggerLine(f) + lastRun(f) + state + metadataMarkup(f) + '</div>' +
                '<div class="ed-flow-card-actions">' +
                '<button type="button" class="ed-icon-btn ed-flow-favorite" data-ed-favorite="' + esc(f.id) + '" aria-pressed="' + favorite + '" aria-label="' + esc(favoriteWord) + '" title="' + esc(favoriteWord) + '">' + core.icon('star') + '</button>' +
                '<button type="button" class="ed-icon-btn ed-flow-more" data-ed-card-menu="' + esc(f.id) + '" aria-label="' + esc(t('easydrag.ui.more')) + '" title="' + esc(t('easydrag.ui.more')) + '">' + core.icon('dots') + '</button></div></article>';
        }

        // held remembers which control of which card had the focus, so a refresh gives it back.
        function held(container, attribute) {
            const active = document.activeElement;
            if (!active || !active.closest || !container.contains(active)) return null;
            const card = active.closest('[' + attribute + ']');
            if (!card) return null;
            const control = ['data-ed-toggle', 'data-ed-favorite', 'data-ed-card-menu', 'data-ed-select-flow'].find(name => active.hasAttribute && active.hasAttribute(name));
            return { id: card.getAttribute(attribute), control };
        }

        function restore(container, attribute, was) {
            if (!was || (document.activeElement && document.activeElement !== document.body && document.activeElement.isConnected !== false)) return;
            const card = Array.from(container.querySelectorAll('[' + attribute + ']')).find(node => node.getAttribute(attribute) === was.id);
            const target = card && (was.control ? card.querySelector('[' + was.control + ']') : card);
            if (target && target.focus) target.focus({ preventScroll: true });
        }

        function renderTemplates(off) {
            const section = tplGrid.parentNode;
            const q = query.trim().toLocaleLowerCase();
            const expanded = templatesExpanded && !q;
            const was = held(tplGrid, 'data-ed-template');
            const list = ED.homeTemplates.ordered(templates).filter(tp => (!expanded || !templateCategory || (tp.categories || []).includes(templateCategory)) &&
                (!q || (tp.name + ' ' + tp.description).toLocaleLowerCase().includes(q)));
            tplGrid.classList.toggle('is-disabled', off);
            tplGrid.classList.toggle('is-row', !expanded && !q);
            // Before the first answer the row holds its place; an installation without templates has no section.
            const waiting = !templates.length && !templateError && !loadError && !listed;
            section.hidden = !templates.length && (!!loadError || !templateError && !waiting) || !!q && !list.length && !templateError;
            // Templates that could not be loaded say so here, with their own Try again; the flows above stay.
            if (templateError && !templates.length && !loadError) {
                tplGrid.innerHTML = '<p class="ed-error">' + esc(t('easydrag.ui.home_templates_failed', { reason: core.errorText(t, templateError) })) + '</p>' +
                    '<div class="ed-row"><button type="button" class="ed-btn" data-ed-templates-retry>' + core.icon('refresh') + '<span>' + esc(t('easydrag.ui.retry')) + '</span></button></div>';
            } else tplGrid.innerHTML = waiting ? '<div class="ed-flow-skeleton" aria-hidden="true"><i></i><span></span><span></span></div>'.repeat(4) : list.map(tp => ED.homeTemplates.card(app, tp, off)).join('');
            restore(tplGrid, 'data-ed-template', was);
            const categories = el.querySelector('[data-ed-template-category]');
            const chipMarkup = ED.homeTemplates.categoryChips(app, templates, templateCategory);
            categories.hidden = !expanded || !templates.length;
            if (categories.dataset.edShown !== chipMarkup) {
                const chosen = categories.contains(document.activeElement);
                categories.innerHTML = chipMarkup;
                categories.dataset.edShown = chipMarkup;
                const checked = chosen && categories.querySelector('[aria-checked="true"]');
                if (checked) checked.focus();
            }
            const all = el.querySelector('[data-ed-templates-all]');
            all.hidden = !!q || !templates.length;
            // the row hides the button by CSS while every template fits into it
            all.dataset.count = String(Math.min(templates.length, 9));
            all.setAttribute('aria-expanded', String(expanded));
            all.querySelector('span').textContent = expanded ? t('easydrag.ui.templates_less') : t('easydrag.ui.templates_all');
        }

        function render() {
            pull();
            const list = visibleFlows();
            const visiblePublished = new Set(list.filter(flow => flow.published).map(flow => flow.id));
            for (const id of selectedFlows.keys()) if (!visiblePublished.has(id)) selectedFlows.delete(id);
            libraryControls();
            organizationControls();
            const off = createOff();
            const banner = (!loadError && staleError ? staleBanner() : '') + (!loadError ? timersBanner() : '');
            const was = held(grid, 'data-ed-flow');
            if (loadError) {
                grid.innerHTML = errorCard(loadError);
                speak(core.errorCode(loadError) === 'FLOWS_DISABLED' ? 'disabled' : 'error', core.errorCode(loadError) === 'FLOWS_DISABLED' ? t('easydrag.ui.disabled_title') : core.errorText(t, loadError));
            } else if (!listed && !flows.length) {
                grid.innerHTML = loading();
            } else if (!flows.length) {
                grid.innerHTML = banner + emptyCard();
                speak(staleError ? 'stale-empty' : 'empty', staleError ? t('easydrag.ui.home_stale_title') : t('easydrag.ui.home_empty_title'));
            } else if (!list.length) {
                grid.innerHTML = banner + noMatchCard();
                speak(staleError ? 'stale-none' : 'none', t('easydrag.ui.home_no_match'));
            } else {
                grid.innerHTML = banner + list.map(f => flowCard(f, off)).join('');
                entered = true;
                speak(staleError ? 'stale' : 'ready', staleError ? t('easydrag.ui.home_stale_title') : t('easydrag.ui.home_flows'));
            }
            restore(grid, 'data-ed-flow', was);
            renderTemplates(off);
            el.querySelectorAll('[data-ed-new]').forEach(b => { b.disabled = off; });
            el.querySelectorAll('[data-ed-import], [data-ed-pack-import]').forEach(b => { b.disabled = off; });
            el.querySelectorAll('[data-ed-authoring]').forEach(b => { b.disabled = off; });
            el.querySelector('[data-ed-home-search]').disabled = !!loadError;
            const sortSel = el.querySelector('[data-ed-home-sort]');
            if (sortSel) sortSel.disabled = !!loadError;
            el.querySelectorAll('[data-ed-filter]').forEach(b => { b.disabled = !!loadError; });
            selectionControls();
        }

        return { render };
    }

    ED.homeGrid = { create };
})();
