(function () {
    'use strict';
    const instances = new Map();
    const base = '/api/desktop/detective';
    const active = c => ['queued', 'running'].includes(c?.run?.status);
    // crypto.randomUUID only exists in a secure context, which a plain-HTTP LAN install is not.
    // The server caps the idempotency key at 128 characters (internal/detective/jobs.go).
    const key = () => {
        const c = window.crypto;
        if (c && typeof c.randomUUID === 'function') return c.randomUUID();
        const bytes = new Uint8Array(16);
        if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
        else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    };
    function render(host, windowId, context) {
        dispose(windowId);
        const ctx = context || {}, v = window.DetectiveViews, e = v.esc;
        const tr = k => { const text = ctx.t?.('desktop.detective_' + k); return !text || text === 'desktop.detective_' + k ? k : text; };
        const controller = new AbortController();
        const state = {host, id: windowId, ctx, controller, timer: null, cases: [], current: null, events: [], tab: 'report', revision: 0, busy: false, disposed: false, fresh: false, caps: null, latestSourceID: '', notice: '', forcePaint: false};
        instances.set(windowId, state);
        let selectedReport = null, reportParts = [], history = [], historyNext = 0, historyLoaded = false;
        let archiveSources = [], sourceNext = 0, sourcesLoaded = false, viewGeneration = 0;
        // Source text loads on first expand; the case response carries metadata only.
        const excerpts = new Map();
        const autoDrafts = new Map();
        const draftKey = () => state.current?.id || 'new';
        function resetArchive() { selectedReport = null; reportParts = []; history = []; historyNext = 0; historyLoaded = false; archiveSources = []; sourceNext = 0; sourcesLoaded = false; excerpts.clear(); state.revision = 0; viewGeneration++; }
        const readOnly = () => { const caps = state.caps || {}; return !!(ctx.readonly || caps.read_only || !caps.enabled || !caps.ready || state.current?.auto_update?.outcome === 'permission_blocked'); };
        const blockText = () => {
            const caps = state.caps || {};
            if (caps.initialization_error) return `${tr('init_failed')} (${caps.initialization_error})`;
            const reason = caps.block_reason;
            return reason ? tr('block_' + reason) : '';
        };
        const request = async (path, options = {}) => {
            const opts = {...options, signal: controller.signal};
            if (opts.body) { opts.headers = {'Content-Type': 'application/json'}; opts.body = JSON.stringify(opts.body); }
            if (!ctx.api) throw new Error(tr('unavailable'));
            return ctx.api(base + path, opts);
        };
        const error = err => {
            if (state.disposed || !err || err.name === 'AbortError') return;
            state.notice = v.errorText(tr, err);
            const node = host.querySelector('.dt-error');
            if (node) { node.hidden = false; node.textContent = state.notice; }
        };
        const chosenReport = () => v.chosenReport(state.current, state.revision, history, selectedReport);
        window.AuraDesktopEmail?.attach(windowId, '.dt-export', () => {
            const report=chosenReport(),id=state.current?.id;
            return {key:id+':'+report?.revision,signal:controller.signal,disabled:state.disposed||!id||!report,
                subject:state.current?.title,formats:v.formats(state.caps||{}).map(f=>({id:f.id,label:f.label})),
                createFiles:(format,signal)=>window.AuraDesktopEmail.files([{url:base+'/cases/'+encodeURIComponent(id)+'/export?revision='+report.revision+'&format='+encodeURIComponent(format),name:'report-r'+report.revision+'.'+format}],signal)};
        });
        function autoDraft() {
            const box = host.querySelector('.dt-auto-settings');
            if (!box) return null;
            return Object.fromEntries([...box.querySelectorAll('[name]')].map(node => [node.name, node.type === 'checkbox' ? node.checked : node.value]));
        }
        function autoSettings() {
            const draft = autoDraft();
            if (!draft) return {enabled: false, interval_hours: 24, report_style: 'append', effort: 'quick'};
            const hours = Number(draft.auto_interval) * (draft.auto_unit === 'days' ? 24 : 1);
            if (!Number.isInteger(Number(draft.auto_interval)) || hours < 1 || hours > 8760) throw new Error(tr('auto_invalid'));
            return {enabled: draft.auto_enabled, interval_hours: hours, report_style: draft.auto_style, effort: draft.auto_effort};
        }
        function syncAuto() {
            const box = host.querySelector('.dt-auto-settings');
            if (!box) return;
            box.disabled = readOnly();
            const draft = autoDrafts.get(draftKey());
            if (draft) {
                box.querySelectorAll('[name]').forEach(node => { if (node.type === 'checkbox') node.checked = draft[node.name]; else node.value = draft[node.name]; });
            } else if (state.current) {
                const a = state.current.auto_update || {}, hours = a.interval_hours || 24, days = hours % 24 === 0;
                box.querySelector('[name=auto_enabled]').checked = !!a.enabled;
                box.querySelector('[name=auto_interval]').value = days ? hours / 24 : hours;
                box.querySelector('[name=auto_unit]').value = days ? 'days' : 'hours';
                box.querySelector('[name=auto_style]').value = a.report_style || 'append';
                box.querySelector('[name=auto_effort]').value = a.effort || 'quick';
            }
            box.querySelector('[name=auto_interval]').max = box.querySelector('[name=auto_unit]').value === 'days' ? 365 : 8760;
            const output = host.querySelector('.dt-auto-state');
            const html = v.autoStatus(state.current?.auto_update, tr);
            if (output && output.innerHTML !== html) output.innerHTML = html;
            const save = host.querySelector('[data-do=auto-save]');
            if (save) save.disabled = readOnly() || state.busy;
            const pause = host.querySelector('[data-do=auto-pause]');
            if (pause) pause.disabled = !state.current?.auto_update?.enabled || state.busy || !state.caps?.ready;
        }
        function autoPanel(c, ro) {
            const a = c.auto_update || {};
            const outcome = a.enabled ? (a.outcome || 'scheduled') : 'paused';
            return `<details class="dt-auto-panel"><summary>${v.icon('refresh')}<span class="dt-auto-title">${e(tr('auto_title'))}</span><span class="dt-auto-badge" data-outcome="${e(outcome)}">${e(tr('auto_' + outcome))}</span></summary><div class="dt-auto-state" aria-live="polite">${v.autoStatus(c.auto_update, tr, c.run?.usage)}</div>${v.autoSettings(c.auto_update, tr, ro)}<div class="dt-auto-actions"><button data-do="auto-save"${ro ? ' disabled' : ''}>${v.icon('check')}<span class="dt-btn-label">${e(tr('auto_save'))}</span></button><button data-do="auto-pause"${!c.auto_update?.enabled ? ' disabled' : ''}>${v.icon('stop')}<span class="dt-btn-label">${e(tr('auto_pause'))}</span></button></div></details>`;
        }
        const knownReports = () => v.knownReports(state.current, history, selectedReport);
        function caseTokens(item) {
            const usage = item.run?.usage || {};
            const total = (usage.prompt_tokens || 0) + (usage.completion_tokens || 0);
            return total ? ` · ${total.toLocaleString()} ${tr('tokens')}` : '';
        }
        const TAB_ICON = {report: 'report', sources: 'sources', activity: 'activity', history: 'archive'};
        // A running case shows how much of its time budget it has used, so the
        // sidebar answers "how far along is it" without opening the case.
        function caseProgress(item) {
            const r = (item && item.run) || {}, u = r.usage || {}, p = r.profile || {};
            const live = ['running', 'queued', 'waiting_for_user'].includes(r.status);
            const max = Math.ceil((p.seconds || 0) / 60) || 1;
            const minutes = Math.floor((u.active_ms || 0) / 60000);
            return { pct: live ? Math.min(100, Math.round((minutes / max) * 100)) : 0, live };
        }
        function caseHTML(item) {
            const c = state.current;
            const bar = caseProgress(item);
            return `<button class="dt-case ${item.id === c?.id ? 'is-selected' : ''}" data-case="${e(item.id)}" aria-pressed="${item.id === c?.id}"><span class="dt-dot" data-status="${e(item.run?.status || '')}" aria-hidden="true"></span><span class="dt-case-body"><b>${e(item.request.topic)}</b><small>${e(tr(item.run.status))} · ${e(tr(item.request.effort))}${e(caseTokens(item))}</small><span class="dt-case-bar${bar.live ? ' is-live' : ''}" data-pct="${bar.pct}"><span style="width:${bar.pct}%"></span></span></span></button>`;
        }
        function casesHTML() {
            return state.cases.map(item => caseHTML(item)).join('') || `<p class="dt-none">${e(tr('no_cases'))}</p>`;
        }
        // Every action button carries a glyph and a label span. The live poll rewrites
        // the label span only, so a redraw never strips the icon. The variant marks the
        // one primary action and keeps the destructive one away from it.
        const actionButton = (do_, glyph, label, disabled, variant) => `<button data-do="${do_}" class="dt-btn ${variant || 'dt-btn-secondary'}"${disabled ? ' disabled' : ''}>${v.icon(glyph)}<span class="dt-btn-label">${e(label)}</span></button>`;
        function actionsHTML(c, ro) {
            const r = c.run || {};
            const caps = state.caps || {};
            const canStop = v.canStop(caps);
            if (active(c)) return actionButton('finish', 'check', tr('finish'), ro, 'dt-btn-primary') + actionButton('stop', 'stop', tr('stop'), !canStop);
            const lead = r.status === 'draft' ? actionButton('start', 'play', tr('start'), ro, 'dt-btn-primary') : r.status !== 'completed' ? actionButton('continue', 'play', tr('continue'), ro, 'dt-btn-primary') : '';
            const effort = `<label class="dt-effort-field"><span>${e(tr('effort'))}</span><select class="dt-effort" aria-label="${e(tr('effort'))}" title="${e(tr('effort'))}">${['quick', 'normal', 'maximum'].map(x => `<option value="${x}" ${c.request.effort === x ? 'selected' : ''}>${e(tr(x))}</option>`).join('')}</select></label>`;
            const deepen = r.status === 'draft' ? '' : actionButton('deepen', 'deepen', tr('deepen'), ro);
            return `${lead}${effort}${deepen}${actionButton('change-model', 'pen', tr('change_model'), ro)}<span class="dt-actions-sep" aria-hidden="true"></span>${actionButton('delete', 'trash', tr('delete'), ro, 'dt-btn-danger')}<span class="dt-model-feedback" role="status"></span>`;
        }
        async function openModelDialog() {
            const id = state.current.id, path = '/cases/' + encodeURIComponent(id);
            const [c, caps] = await Promise.all([request(path), request('/capabilities')]);
            if (state.disposed || state.current?.id !== id) return;
            const currentProvider = c.request.provider_id || caps.provider_id || '';
            const providers = (caps.providers || []).filter(p => p?.id && p.usage !== 'decisions');
            const available = providers.some(p => p.id === currentProvider);
            const options = providers.map(p => `<option value="${e(p.id)}"${p.id === currentProvider ? ' selected' : ''}>${e(p.name || p.id)}</option>`).join('');
            const missing = `<option value="" disabled selected>${e(currentProvider || tr('provider'))}</option>`;
            const dialog = host.ownerDocument.createElement('dialog');
            dialog.className = 'dt-model-dialog';
            dialog.setAttribute('aria-label', tr('change_model'));
            dialog.innerHTML = `<form>
                <h2>${e(tr('change_model'))}</h2>
                <fieldset>
                    <label>${e(tr('provider'))}<select name="provider_id" required>${available ? '' : missing}${options}</select></label>
                    <label>${e(tr('model'))}<input name="model" maxlength="200" value="${e(c.request.model || '')}"></label>
                    <small>${e(tr('model_default_help'))}</small>
                    <p class="dt-model-error" role="alert" hidden></p>
                    <footer>
                        <button type="button">${e(ctx.t('desktop.cancel'))}</button>
                        <button type="submit"${providers.length ? '' : ' disabled'}>${e(ctx.t('desktop.save'))}</button>
                    </footer>
                </fieldset>
            </form>`;
            const form = dialog.querySelector('form'), fields = form.querySelector('fieldset');
            const provider = form.elements.namedItem('provider_id'), model = form.elements.namedItem('model');
            const feedback = host.querySelector('.dt-model-feedback');
            if (feedback) feedback.textContent = '';
            const syncModel = () => { model.placeholder = providers.find(p => p.id === provider.value)?.model || ''; };
            syncModel();
            provider.addEventListener('change', () => {
                model.value = provider.value === currentProvider ? c.request.model || '' : '';
                syncModel();
            });
            form.querySelector('[type=button]').addEventListener('click', () => dialog.close());
            dialog.addEventListener('close', () => dialog.remove(), {once: true});
            dialog.addEventListener('cancel', ev => { if (fields.disabled) ev.preventDefault(); });
            form.addEventListener('submit', async ev => {
                ev.preventDefault();
                if (fields.disabled || state.disposed || state.current?.id !== id) return;
                const body = {provider_id: provider.value, model: model.value.trim()};
                const notice = form.querySelector('.dt-model-error');
                fields.disabled = true;
                notice.hidden = true;
                try {
                    const saved = await request(path + '/model', {method: 'PUT', body});
                    if (state.disposed || state.current?.id !== id) return;
                    state.current.request.provider_id = saved.provider_id;
                    state.current.request.model = saved.model;
                    dialog.close();
                    if (feedback) feedback.textContent = tr('model_saved');
                } catch (err) {
                    if (state.disposed || !dialog.isConnected) return;
                    notice.hidden = false;
                    notice.textContent = v.errorText(tr, err);
                } finally { fields.disabled = false; }
            });
            host.querySelector('.dt-app').append(dialog);
            dialog.showModal();
        }
        function reasonText(reason) {
            if (!reason) return '';
            if (reason === 'no_changes') return tr('auto_no_changes');
            const translated = tr(reason);
            return translated === 'desktop.detective_' + reason ? reason : translated;
        }
        // The agent asked a question: the answer is the one thing the user must do now,
        // so it gets its own panel with its own primary action instead of a small
        // field at the end of the status row.
        function answerFieldHTML() {
            return `<div class="dt-answer-panel"><div class="dt-answer-head">${v.icon('question')}<span>${e(tr('answer'))}</span></div><textarea class="dt-answer" aria-label="${e(tr('answer'))}" maxlength="8000" rows="3"></textarea><div class="dt-answer-actions"><button type="button" data-do="answer">${v.icon('check')}<span class="dt-btn-label">${e(tr('answer_send'))}</span></button></div></div>`;
        }
        // The case header is the only chrome above the report: topic on its own line, then
        // status, phase and the research budget on one shared row, then the actions.
        function statusInner(c, ro) {
            const r = c.run || {}, usage = r.usage || {}, p = r.profile || {};
            const reason = reasonText(r.reason);
            return `<h1>${e(c.request.topic)}</h1><div aria-live="polite"><span class="dt-chip" data-status="${e(r.status || '')}"><span class="dt-dot" aria-hidden="true"></span><strong>${e(tr(r.status))}</strong></span><span class="dt-phase" data-phase="${e(r.phase || 'research')}">${e(tr(r.phase || 'research'))}</span>${v.progressMeters(usage, p, tr)}${v.tokenText(usage, tr)}</div>${reason ? `<p class="dt-reason">${e(reason)}</p>` : ''}${r.status === 'waiting_for_user' ? answerFieldHTML() : ''}<div class="dt-actions"${blockText() ? ` title="${e(blockText())}"` : ''}>${actionsHTML(c, ro)}</div>`;
        }
        function provisionalNotice() {
            const report = chosenReport();
            if (!report?.provisional) return '';
            const complete = state.current?.latest_complete_revision || 0;
            return `<p class="dt-hint dt-provisional">${e(tr('provisional_notice'))}${complete ? ` <button data-revision="${complete}">${e(tr('revision'))} ${complete}</button>` : ''}</p>`;
        }
        // selectCase is the entry point for a launch context (notification click).
        async function selectCase(id) {
            if (!id || state.disposed || state.current?.id === id) return;
            resetArchive();
            state.events = [];
            state.tab = 'report';
            state.notice = '';
            state.current = state.cases.find(c => c.id === id) || null;
            if (!state.current) {
                try {
                    state.current = await request('/cases/' + encodeURIComponent(id));
                } catch (err) {
                    error(err);
                    return;
                }
                if (!Array.isArray(state.current.sources)) state.current.sources = [];
            }
            try { await refresh(true); } catch (err) { error(err); }
            if (!state.disposed) draw();
        }
        function exportHTML(c, ro) {
            const revisions = knownReports(), chosen = chosenReport() || revisions.at(-1);
            if (!revisions.length || !chosen) return '';
            const formats = v.formats(state.caps), hintID = `dt-pdf-hint-${state.id}`;
            const links = formats.map(f => `<a class="dt-download" href="${base}/cases/${encodeURIComponent(c.id)}/export?revision=${chosen.revision}&format=${f.id}"${f.hint ? ` aria-describedby="${hintID}"` : ''}>${v.icon('download')}<span>${f.label}</span></a>`).join('');
            const hint = formats.some(f => f.hint) ? `<span class="dt-hint" id="${hintID}">${e(tr('pdf_hint'))}</span>` : '';
            return `<label class="dt-revision-field">${v.icon('clock')}<span>${e(tr('revision'))}</span><select class="dt-revision">${revisions.map(x => `<option value="${x.revision}" ${x === chosen ? 'selected' : ''}>${x.revision}${x.partial ? ' · ' + e(tr('partial')) : ''}${x.provisional ? ' · ' + e(tr('provisional')) : ''}</option>`).join('')}</select></label><span class="dt-export-links">${links}</span>${hint}<button class="dt-btn dt-btn-secondary" data-do="autor" ${ro ? 'disabled' : ''}>${v.icon('pen')}<span class="dt-btn-label">${e(tr('autor'))}</span></button>`;
        }
        function linkedExportRevision() {
            const link = host.querySelector('.dt-export a.dt-download');
            if (!link) return 0;
            const match = /[?&]revision=(\d+)/.exec(link.getAttribute('href') || '');
            return match ? Number(match[1]) : 0;
        }
        function exportRevisionSet() {
            const select = host.querySelector('.dt-export .dt-revision');
            if (!select) return '';
            return [...select.options].map(option => option.value).join(',');
        }
        function reportRevisionSet(reports) {
            return (reports || []).map(report => String(report.revision)).join(',');
        }
        function syncExport() {
            const bar = host.querySelector('.dt-export');
            if (!bar || !state.current) return;
            const chosen = chosenReport()?.revision || 0;
            if (linkedExportRevision() === chosen && exportRevisionSet() === reportRevisionSet(knownReports())) return;
            bar.innerHTML = exportHTML(state.current, readOnly());
        }
        function contentHTML() {
            if (state.tab === 'sources') {
                const items = [...new Map([...(state.current.sources || []), ...archiveSources].map(s => [s.id, s])).values()]
                    .map(s => (s.excerpt || !excerpts.has(s.id) ? s : {...s, excerpt: excerpts.get(s.id)}));
                return v.sources(items, tr) + (!sourcesLoaded || sourceNext ? `<button class="dt-more" data-do="sources-more">${e(tr('archive_more'))}</button>` : '');
            }
            if (state.tab === 'activity') return v.activity(state.events, tr);
            if (state.tab === 'history') return `<div class="dt-history">${history.map(r => `<button data-revision="${r.revision}"><b>${e(tr('revision'))} ${r.revision}</b><span>${e(new Date(r.created_at).toLocaleString())}</span><span>${e(r.title)}</span></button>`).join('')}${!historyLoaded || historyNext ? `<button class="dt-more" data-do="history-more">${e(tr('archive_more'))}</button>` : ''}</div>`;
            const parts = reportParts.length ? reportParts : [chosenReport()];
            const baseRevision = parts[0]?.base_revision || 0;
            // While the case runs there is no report yet. The tab then shows the live
            // research state instead of an empty page.
            const status = state.current?.run?.status;
            const live = !parts[0] && (status === 'running' || status === 'queued' || status === 'waiting_for_user');
            const body = live ? v.livePanel(state.current, state.events, tr) : parts.map(r => v.report(r, tr)).join('');
            return `<div class="dt-doc">${provisionalNotice()}${baseRevision ? `<button class="dt-more" data-base-revision="${baseRevision}">${e(tr('archive_previous'))}</button>` : ''}${body}</div>`;
        }
        function caseMainHTML(c, ro) {
            const tabs = ['report', 'sources', 'activity', 'history'].map(tab => `<button data-tab="${tab}" role="tab" id="dt-tab-${state.id}-${tab}" aria-controls="dt-panel-${state.id}" aria-selected="${state.tab === tab}" tabindex="${state.tab === tab ? '0' : '-1'}">${v.icon(TAB_ICON[tab])}<span class="dt-tab-label">${e(tr(tab))}${tab === 'sources' ? ` (${c.source_count || (c.sources || []).length})` : ''}</span></button>`).join('');
            const activity = state.tab === 'activity' ? '' : `<ol class="dt-activity" hidden>${v.activityItems(state.events, tr)}</ol>`;
            return `<section class="dt-status">${statusInner(c, ro)}${autoPanel(c, ro)}</section><div class="dt-toolbar"><nav class="dt-tabs" role="tablist" aria-label="${e(tr('views'))}">${tabs}</nav><div class="dt-export">${exportHTML(c, ro)}</div></div><div class="dt-content" role="tabpanel" id="dt-panel-${state.id}" aria-labelledby="dt-tab-${state.id}-${state.tab}">${contentHTML()}</div>${activity}`;
        }
        function appHTML(main) {
            const ro = readOnly();
            return `<div class="dt-app${state.cases.length ? '' : ' is-empty'}"><header class="dt-header"><div class="dt-brand">${v.icon('mark', 'dt-mark')}<div class="dt-brand-text"><b>Detective</b><span>${e(tr('subtitle'))}</span></div></div><button data-do="new" ${ro ? 'disabled' : ''}>${v.icon('plus')}<span class="dt-btn-label">${e(tr('new'))}</span></button></header><div class="dt-error" role="alert"${state.notice ? '' : ' hidden'}>${e(state.notice || '')}</div><div class="dt-layout"><aside aria-label="${e(tr('cases'))}"><div class="dt-cases-head"><span>${e(tr('cases'))}</span><b>${state.cases.length}</b></div><div class="dt-cases">${casesHTML()}</div></aside><main class="dt-main">${main}</main></div></div>`;
        }
        function draw() {
            if (state.disposed) return;
            const c = state.current, caps = state.caps || {}, ro = readOnly();
            host.innerHTML = appHTML(c ? caseMainHTML(c, ro) : '');
            if (!c) drawForm(host.querySelector('.dt-main'), caps, ro);
            syncAuto();
        }
        function drawForm(main, caps, ro) {
            const eligibleProviders = (caps.providers || []).filter(provider => provider && provider.id && provider.usage !== 'decisions');
            const selectedProvider = String(caps.provider_id || '');
            const missingProvider = selectedProvider && !eligibleProviders.some(provider => String(provider.id) === selectedProvider)
                ? `<option value="${e(selectedProvider)}" selected disabled>${e(selectedProvider)} — ${e(tr('provider_unavailable'))}</option>` : '';
            const providerOptions = missingProvider + eligibleProviders.map(p => `<option value="${e(p.id)}" ${p.id === caps.provider_id ? 'selected' : ''}>${e(p.name || p.id)} · ${e(p.model)}</option>`).join('');
            // The form is a column of sections, and the primary action stays pinned to
            // the bottom, so a long form never hides the button that starts it.
            const field = (label, control) => `<label class="dt-field"><span class="dt-field-label">${e(label)}</span>${control}</label>`;
            main.innerHTML = `<form class="dt-form"><header class="dt-form-head"><h1>${e(tr('new'))}</h1><p>${e(tr('intro'))}</p></header><section class="dt-form-section">${field(tr('topic'), `<textarea name="topic" required maxlength="8000" rows="3"></textarea>`)}</section><fieldset class="dt-form-section"><legend>${e(tr('effort'))}</legend><div class="dt-profiles">${['quick', 'normal', 'maximum'].map(level => { const p = caps.profiles?.[level] || {}; return `<label><input type="radio" name="effort" value="${level}" ${level === 'normal' ? 'checked' : ''}><b>${e(tr(level))}</b><small>${Math.ceil((p.seconds || 0) / 60)} ${e(tr('minutes'))} · ${p.tools || 0} ${e(tr('tools'))}</small></label>`; }).join('')}</div></fieldset><details class="dt-form-section dt-form-advanced"><summary>${e(tr('advanced'))}</summary>${field(tr('scope'), `<textarea name="scope" maxlength="8000"></textarea>`)}${field(tr('language'), `<input name="language" value="${e(document.documentElement.lang || 'de')}" maxlength="30">`)}${field(tr('source_urls'), `<textarea name="source_urls" rows="2"></textarea>`)}${field(tr('provider'), `<select name="provider_id">${providerOptions}</select>`)}${field(tr('model'), `<input name="model" placeholder="${e(caps.model || '')}" maxlength="200">`)}${(caps.private_sources || []).length ? `<fieldset class="dt-form-sources"><legend>${e(tr('private_sources'))}</legend>${caps.private_sources.map(name => `<label><input type="checkbox" name="private_sources" value="${e(name)}">${e(name)}</label>`).join('')}</fieldset>` : ''}</details><p class="dt-capabilities">${e(tr('available'))}: <span class="dt-tool-list">${(caps.tools || []).filter(x => !['detective_report', 'invoke_tool', 'discover_tools', 'execute_skill', 'list_skills'].includes(x)).map(x => `<code>${e(x)}</code>`).join('')}</span></p>${ro ? `<p class="dt-form-blocked" role="status">${e(tr('unavailable'))}${blockText() ? ' ' + e(blockText()) : ''}</p>` : ''}<footer class="dt-form-actions"><button type="submit" ${ro || state.busy ? 'disabled' : ''}>${v.icon('play')}<span class="dt-btn-label">${e(tr('start'))}</span></button></footer></form>`;
            main.querySelector('.dt-profiles')?.closest('fieldset')?.insertAdjacentHTML('afterend', `<section class="dt-form-section dt-form-auto"><h2 class="dt-form-section-title">${e(tr('auto_title'))}</h2>${v.autoSettings(null, tr, ro)}</section>`);
        }
        function rewriteList() {
            const aside = host.querySelector('.dt-layout aside');
            const list = aside && aside.querySelector('.dt-cases');
            if (!list) return;
            const count = aside.querySelector('.dt-cases-head b');
            if (count && count.textContent !== String(state.cases.length)) count.textContent = String(state.cases.length);
            const buttons = [...list.querySelectorAll('.dt-case')];
            const cases = state.cases;
            const same = buttons.length === cases.length && buttons.every((btn, i) => btn.dataset.case === cases[i].id);
            if (!same) {
                // The rows are reconciled in place. Replacing the whole list would
                // drop a click that is on its way to the mouse, because the live
                // poll lands every few seconds while the user picks a case.
                const wanted = new Set(cases.map(item => item.id));
                buttons.forEach(btn => { if (!wanted.has(btn.dataset.case)) btn.remove(); });
                const holder = document.createElement('div');
                holder.innerHTML = cases.map(item => caseHTML(item)).join('');
                [...holder.children].forEach(node => {
                    const old = buttons.find(btn => btn.dataset.case === node.dataset.case);
                    if (old) old.replaceWith(node);
                    else list.appendChild(node);
                });
                list.querySelector('.dt-none')?.remove();
                if (!cases.length) list.innerHTML = `<p class="dt-none">${e(tr('no_cases'))}</p>`;
                else {
                    // appendChild moves an existing row, so this restores the order
                    // the server sent without touching the rows that stayed.
                    cases.forEach(item => {
                        const row = [...list.querySelectorAll('.dt-case')].find(btn => btn.dataset.case === item.id);
                        if (row) list.appendChild(row);
                    });
                }
            }
            [...list.querySelectorAll('.dt-case')].forEach(btn => {
                const item = cases.find(c => c.id === btn.dataset.case);
                if (!item) return;
                const shown = item.id === state.current?.id ? state.current : item;
                const title = btn.querySelector('b');
                if (title) title.textContent = shown.request?.topic || '';
                const small = btn.querySelector('small');
                if (small) small.textContent = `${tr(shown.run?.status)} · ${tr(shown.request?.effort)}${caseTokens(shown)}`;
                const dot = btn.querySelector('.dt-dot');
                if (dot && dot.dataset.status !== (shown.run?.status || '')) dot.dataset.status = shown.run?.status || '';
                const bar = btn.querySelector('.dt-case-bar');
                if (bar) {
                    const progress = caseProgress(shown);
                    if (bar.dataset.pct !== String(progress.pct)) {
                        bar.dataset.pct = String(progress.pct);
                        bar.firstElementChild.style.width = progress.pct + '%';
                    }
                    bar.classList.toggle('is-live', progress.live);
                }
                const selected = item.id === state.current?.id;
                btn.classList.toggle('is-selected', selected);
                btn.setAttribute('aria-pressed', String(selected));
            });
        }
        function restoreAnswer(value, focused) {
            const box = host.querySelector('.dt-answer');
            if (!box) return;
            box.value = value || '';
            if (focused) box.focus();
        }
        function paint(sourcesChanged, reportChanged, freshEvents) {
            if (state.disposed) return;
            if (!state.current) {
                if (!host.querySelector('.dt-form')) draw();
                return;
            }
            const focused = host.ownerDocument.activeElement;
            const answerFocused = !!(focused && host.contains(focused) && focused.matches?.('.dt-answer'));
            const answerValue = host.querySelector('.dt-answer')?.value || '';
            if (state.forcePaint || !host.querySelector('.dt-status') || host.querySelector('.dt-case.is-selected')?.dataset.case !== state.current.id) {
                state.forcePaint = false;
                draw();
                restoreAnswer(answerValue, answerFocused);
                return;
            }
            const content = host.querySelector('.dt-content');
            const scroll = content ? content.scrollTop : 0;
            const openIDs = [...host.querySelectorAll('.dt-source[open]')].map(node => node.dataset.id);
            rewriteList();
            rewriteStatus(answerValue, answerFocused);
            syncAuto();
            const sourcesTabChanged = state.tab === 'sources' && sourcesChanged;
            const reportTabChanged = state.tab === 'report' && reportChanged && !state.revision;
            // The live panel lists the newest activity, so new events refresh it.
            const liveTabChanged = state.tab === 'report' && !chosenReport() && !!(freshEvents && freshEvents.length);
            if (sourcesTabChanged && content) {
                content.innerHTML = contentHTML();
                content.querySelectorAll('.dt-source').forEach(node => { if (openIDs.includes(node.dataset.id)) node.open = true; });
            } else if (reportTabChanged && content) {
                reportParts = [];
                content.innerHTML = contentHTML();
            } else if (liveTabChanged && content) {
                content.innerHTML = contentHTML();
            }
            if (content) content.scrollTop = scroll;
            syncExport();
            const sourceLabel = host.querySelector('[data-tab=sources] .dt-tab-label');
            if (sourceLabel) {
                const label = `${tr('sources')} (${state.current.source_count || (state.current.sources || []).length})`;
                if (sourceLabel.textContent !== label) sourceLabel.textContent = label;
            }
            if (freshEvents && freshEvents.length) {
                const list = host.querySelector('.dt-activity');
                if (list) {
                    const present = new Set([...list.querySelectorAll('[data-event]')].map(node => node.dataset.event));
                    const missing = freshEvents.filter(ev => !present.has(String(ev.id)));
                    if (missing.length) list.insertAdjacentHTML('beforeend', v.activityItems(missing, tr));
                }
            }
        }
        function rewriteStatus(answerValue, answerFocused) {
            const section = host.querySelector('.dt-status');
            if (!section || !state.current) return;
            const c = state.current, r = c.run || {}, usage = r.usage || {}, p = r.profile || {};
            const title = section.querySelector('h1');
            if (title && title.textContent !== (c.request?.topic || '')) title.textContent = c.request?.topic || '';
            const statusText = tr(r.status);
            const chip = section.querySelector('.dt-chip');
            if (chip) {
                if (chip.dataset.status !== (r.status || '')) chip.dataset.status = r.status || '';
                const strong = chip.querySelector('strong');
                if (strong && strong.textContent !== statusText) strong.textContent = statusText;
            }
            const phaseKey = r.phase || 'research';
            const phaseText = tr(phaseKey);
            const phase = section.querySelector('.dt-phase');
            if (phase) {
                if (phase.dataset.phase !== phaseKey) phase.dataset.phase = phaseKey;
                if (phase.textContent !== phaseText) phase.textContent = phaseText;
            }
            // The budget is a pair of meters. The poll rewrites them only when one of
            // the numbers moved, so the bars do not flicker on every tick.
            const meters = section.querySelector('.dt-meters');
            if (meters) {
                const next = v.progressMeters(usage, p, tr);
                const sig = /data-sig="([^"]*)"/.exec(next)?.[1] || '';
                if (meters.dataset.sig !== sig) {
                    const holder = document.createElement('div');
                    holder.innerHTML = next;
                    meters.replaceWith(holder.firstElementChild);
                }
            }
            // The token line is a separate node so the usage text stays comparable.
            const row = section.querySelector('div[aria-live]');
            if (row) {
                const tokenHTML = v.tokenText(usage, tr);
                let tokens = row.querySelector('.dt-tokens');
                if (tokenHTML) {
                    const holder = document.createElement('div');
                    holder.innerHTML = tokenHTML;
                    const next = holder.firstElementChild;
                    if (!tokens) row.appendChild(next);
                    else if (tokens.outerHTML !== next.outerHTML) tokens.replaceWith(next);
                } else if (tokens) {
                    tokens.remove();
                }
            }
            const actions = section.querySelector('.dt-actions');
            if (actions) rewriteActions(actions, c, readOnly());
            syncReason(section, r.reason);
            syncAnswer(section, r.status, answerValue, answerFocused);
        }
        function syncReason(section, reason) {
            const text = reasonText(reason);
            let para = section.querySelector(':scope > p');
            if (!text) {
                if (para) para.remove();
                return;
            }
            if (!para) {
                para = document.createElement('p');
                para.className = 'dt-reason';
                // The reason sits above the answer panel and above the actions.
                const anchor = section.querySelector('.dt-answer-panel') || section.querySelector('.dt-actions');
                section.insertBefore(para, anchor);
            }
            if (para.textContent !== text) para.textContent = text;
        }
        function syncAnswer(section, status, answerValue, answerFocused) {
            let box = section.querySelector('.dt-answer');
            if (status === 'waiting_for_user') {
                if (!box) {
                    const holder = document.createElement('div');
                    holder.innerHTML = answerFieldHTML();
                    const panel = holder.firstElementChild;
                    section.insertBefore(panel, section.querySelector('.dt-actions'));
                    box = section.querySelector('.dt-answer');
                    if (box && answerValue) box.value = answerValue;
                    if (box && answerFocused) box.focus();
                } else if (answerFocused && host.ownerDocument.activeElement !== box) {
                    box.focus();
                }
                return;
            }
            if (box) (box.closest('.dt-answer-panel') || box.closest('label') || box).remove();
        }
        function rewriteActions(actions, c, ro) {
            const desired = actionsHTML(c, ro);
            const probe = document.createElement('div');
            probe.innerHTML = desired;
            const have = [...actions.querySelectorAll('button')].map(btn => btn.dataset.do).join(',');
            const want = [...probe.querySelectorAll('button')].map(btn => btn.dataset.do).join(',');
            if (have !== want || !!actions.querySelector('select') !== !!probe.querySelector('select')) {
                actions.innerHTML = desired;
                return;
            }
            probe.querySelectorAll('button').forEach(src => {
                const btn = actions.querySelector(`[data-do="${src.dataset.do}"]`);
                if (!btn) return;
                btn.disabled = src.disabled;
                // Only the label span is rewritten: assigning textContent to the button
                // would drop the glyph the button carries.
                const label = btn.querySelector('.dt-btn-label');
                if (label && label.textContent !== src.textContent) label.textContent = src.textContent;
            });
            const sel = actions.querySelector('.dt-effort');
            if (sel && host.ownerDocument.activeElement !== sel && c.request?.effort) sel.value = c.request.effort;
        }
        function applyLive(live) {
            const c = state.current;
            if (!c || !live) return;
            c.run = c.run || {};
            c.request = c.request || {};
            c.run.status = live.status;
            c.run.phase = live.phase;
            c.run.reason = live.reason || '';
            c.run.usage = live.usage || {};
            c.run.profile = live.profile || {};
            c.request.topic = live.topic;
            c.request.effort = live.effort;
            if (live.updated_at) { c.run.updated_at = live.updated_at; c.updated_at = live.updated_at; }
            if (live.auto_update) c.auto_update = live.auto_update;
            c.source_count = live.sources;
        }
        let refreshChain = Promise.resolve();
        function refresh(redraw = true) {
            const run = refreshChain.then(() => load(redraw));
            refreshChain = run.catch(() => {});
            return run;
        }
        async function load(redraw) {
            if (!state.current) {
                // Research form open: no case to poll. The list arrives once so the
                // sidebar is filled, then stays until a case is selected again.
                if (!state.cases.length) {
                    const list = await request('/cases');
                    if (state.disposed) return;
                    state.cases = list.cases || [];
                }
                if (redraw && !host.querySelector('.dt-form')) draw();
                return;
            }
            const id = state.current.id;
            const after = state.events.at(-1)?.id || 0;
            // One round trip for status and new events; the list stays for the sidebar.
            const snapshot = await request('/cases/' + id + '/state?after=' + after);
            if (state.disposed || state.current?.id !== id) return;
            const list = await request('/cases');
            if (state.disposed || state.current?.id !== id) return;
            state.cases = list.cases || [];
            const live = snapshot.live || {};
            const fresh = (snapshot.events || []).filter(ev => ev.id > after);
            state.events = [...state.events, ...fresh].slice(-500);
            const liveSourceID = live.latest_source_id || '';
            const sourcesChanged = state.latestSourceID !== liveSourceID;
            const reportChanged = ((state.current.reports || []).at(-1)?.revision || 0) !== (live.latest_revision || 0);
            applyLive(live);
            if ((state.tab === 'sources' && sourcesChanged) || (state.tab === 'report' && reportChanged) || (state.current.sources == null && state.tab !== 'activity')) {
                const full = await request('/cases/' + id);
                if (state.disposed || state.current?.id !== id) return;
                state.current = full;
                if (!Array.isArray(state.current.sources)) state.current.sources = [];
                const loaded = state.current.sources;
                const loadedSourceID = loaded.length ? (loaded[loaded.length - 1].id || '') : '';
                if (full.latest_source_id === liveSourceID || loadedSourceID === liveSourceID) state.latestSourceID = liveSourceID;
            }
            if (state.disposed || state.current?.id !== id) return;
            if (redraw) paint(sourcesChanged, reportChanged, fresh);
        }
        async function poll() {
            if (state.disposed || document.hidden) return;
            try { await refresh(true); }
            catch (err) { error(err); }
            if (!state.disposed) state.timer = setTimeout(poll, v.pollDelay(state.current?.run?.status));
        }
        // A hidden document (the browser tab is hidden) does no work at all; becoming
        // visible polls immediately instead of waiting for the next interval.
        const onVisibility = () => {
            if (state.disposed) return;
            clearTimeout(state.timer);
            if (!document.hidden) poll();
        };
        document.addEventListener('visibilitychange', onVisibility, {signal: controller.signal});
        state.selectCase = selectCase;
        host.addEventListener('submit', async ev => {
            if (!ev.target.matches('.dt-form')) return;
            ev.preventDefault();
            if (state.busy) return;
            state.busy = true;
            const data = new FormData(ev.target);
            const submit = ev.target.querySelector('[type=submit]');
            if (submit) submit.disabled = true;
            state.notice = '';
            try {
                const body = Object.fromEntries(data);
                body.source_urls = String(body.source_urls || '').split(/\s+/).filter(Boolean);
                body.private_sources = data.getAll('private_sources');
                body.auto_update = autoSettings();
                for (const name of ['auto_enabled', 'auto_interval', 'auto_unit', 'auto_style', 'auto_effort']) delete body[name];
                const c = await request('/cases', {method: 'POST', body});
                autoDrafts.delete('new');
                resetArchive();
                state.current = c;
                state.events = [];
                state.fresh = false;
                state.latestSourceID = '';
                state.tab = 'report';
                try {
                    await request('/cases/' + c.id + '/run', {method: 'POST', body: {action: 'start', idempotency_key: key()}});
                } catch (err) {
                    error(err);
                }
                await refresh();
            } catch (err) {
                error(err);
                if (submit) submit.disabled = false;
            } finally { state.busy = false; }
        }, {signal: controller.signal});
        const rememberAuto = ev => {
            if (!ev.target.closest('.dt-auto-settings')) return;
            autoDrafts.set(draftKey(), autoDraft());
            const number = host.querySelector('[name=auto_interval]');
            number.max = host.querySelector('[name=auto_unit]').value === 'days' ? 365 : 8760;
        };
        host.addEventListener('input', rememberAuto, {signal: controller.signal});
        host.addEventListener('change', rememberAuto, {signal: controller.signal});
        // A source disclosure fetches its text the first time it opens. The excerpt is
        // not part of the case payload, so a metadata poll never downloads evidence.
        host.addEventListener('toggle', async ev => {
            const node = ev.target;
            if (!node?.matches?.('.dt-source[open]') || state.busy) return;
            const id = node.dataset.id;
            const block = node.querySelector('blockquote');
            if (!id || !block || !block.hasAttribute('aria-busy')) return;
            const known = [...(state.current?.sources || []), ...archiveSources].find(s => s.id === id);
            if (known?.excerpt) { block.textContent = known.excerpt; block.removeAttribute('aria-busy'); return; }
            if (excerpts.has(id)) { block.textContent = excerpts.get(id); block.removeAttribute('aria-busy'); return; }
            const caseID = state.current?.id;
            if (!caseID) return;
            try {
                const source = await request('/cases/' + caseID + '/source?id=' + encodeURIComponent(id));
                if (state.disposed || state.current?.id !== caseID) return;
                excerpts.set(id, source.excerpt || '');
                block.textContent = source.excerpt || '';
                block.removeAttribute('aria-busy');
            } catch (err) {
                block.removeAttribute('aria-busy');
                error(err);
            }
        }, {signal: controller.signal});
        async function selectRevision(revision) {
            const id = state.current.id, generation = viewGeneration;
            const report = (state.current.reports || []).find(r => r.revision === revision) || await request('/cases/' + id + '/report?revision=' + revision);
            if (state.disposed || state.current?.id !== id || generation !== viewGeneration) return;
            selectedReport = report;
            state.revision = revision;
            state.tab = 'report';
            reportParts = [];
            draw();
        }
        host.addEventListener('change', async ev => {
            if (!ev.target.matches('.dt-revision') || state.busy) return;
            state.busy = true;
            try { await selectRevision(Number(ev.target.value)); } catch (err) { error(err); } finally { state.busy = false; syncAuto(); }
        }, {signal: controller.signal});
        function activateTab(tab) {
            state.notice = '';
            state.tab = tab;
            draw();
            host.querySelector(`[data-tab="${tab}"]`)?.focus({ preventScroll: true });
        }
        host.addEventListener('keydown', ev => {
            const current = ev.target.closest?.('[role="tab"][data-tab]');
            if (!current || !host.contains(current)) return;
            const tabs = [...host.querySelectorAll('[role="tab"][data-tab]')];
            const index = tabs.indexOf(current);
            if (index < 0) return;
            let next = index;
            if (ev.key === 'ArrowRight') next = (index + 1) % tabs.length;
            else if (ev.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
            else if (ev.key === 'Home') next = 0;
            else if (ev.key === 'End') next = tabs.length - 1;
            else return;
            ev.preventDefault();
            activateTab(tabs[next].dataset.tab);
        }, {signal: controller.signal});
        host.addEventListener('click', async ev => {
            const el = ev.target.closest('button,a[data-ref],a.dt-download');
            if (!el || el.disabled || state.busy) return;
            if (el.matches('.dt-download')) {
                ev.preventDefault();
                state.busy = true;
                try {
                    const response = await fetch(el.href, {signal: controller.signal, credentials: 'same-origin'});
                    // This download bypasses ctx.api, so the refusal body must travel on the
                    // thrown error itself: v.errorText translates body.code, and a non-JSON
                    // answer falls back to the generic notice.
                    if (!response.ok) {
                        let problem = null;
                        try { problem = await response.json(); } catch (_) { problem = null; }
                        throw Object.assign(new Error((problem && problem.error) || tr('error')), {body: problem || {}});
                    }
                    const blob = await response.blob();
                    if (state.disposed) return;
                    const url = URL.createObjectURL(blob), link = document.createElement('a');
                    link.href = url;
                    link.download = 'detective-report.' + (new URL(el.href).searchParams.get('format') || 'md');
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                } catch (err) { error(err); }
                finally { state.busy = false; }
                return;
            }
            if (el.dataset.tab) { activateTab(el.dataset.tab); return; }
            if (el.dataset.ref) {
                ev.preventDefault();
                state.busy = true;
                try {
                    const id = state.current.id;
                    if (![...(state.current.sources || []), ...archiveSources].some(s => s.id === el.dataset.ref)) {
                        const source = await request('/cases/' + id + '/source?id=' + encodeURIComponent(el.dataset.ref));
                        if (state.disposed || state.current?.id !== id) return;
                        archiveSources.push(source);
                    }
                    activateTab('sources');
                    const target = [...host.querySelectorAll('.dt-source')].find(node => node.dataset.id === el.dataset.ref);
                    if (target) { target.open = true; target.scrollIntoView({block: 'nearest'}); }
                } catch (err) { error(err); } finally { state.busy = false; syncAuto(); }
                return;
            }
            try {
                if (el.dataset.revision) { state.busy = true; await selectRevision(Number(el.dataset.revision)); return; }
                if (el.dataset.baseRevision) {
                    state.busy = true;
                    const id = state.current.id, generation = viewGeneration;
                    const report = await request('/cases/' + id + '/report?revision=' + Number(el.dataset.baseRevision));
                    if (state.disposed || state.current?.id !== id || generation !== viewGeneration) return;
                    if (!reportParts.length) reportParts = [chosenReport()];
                    reportParts.unshift(report);
                    const content = host.querySelector('.dt-content'), top = content.scrollTop, height = content.scrollHeight;
                    content.innerHTML = contentHTML();
                    content.scrollTop = top + content.scrollHeight - height;
                    return;
                }
                if (el.dataset.case) {
                    state.busy = true;
                    state.notice = '';
                    state.current = await request('/cases/' + el.dataset.case);
                    resetArchive();
                    state.events = [];
                    state.revision = 0;
                    state.latestSourceID = '';
                    state.forcePaint = true;
                    await refresh();
                    return;
                }
                let action = el.dataset.do;
                if (action === 'new') { state.notice = ''; state.current = null; resetArchive(); state.fresh = true; draw(); host.querySelector('[name=topic]')?.focus(); return; }
                if (!action || !state.current) return;
                // The answer panel sends the clarification the agent asked for. It
                // continues the run, so it posts the same action as "Fortsetzen".
                if (action === 'answer') {
                    const box = host.querySelector('.dt-answer');
                    if (!(box?.value || '').trim()) {
                        if (box) { box.setAttribute('aria-invalid', 'true'); box.focus(); }
                        return;
                    }
                    box.removeAttribute('aria-invalid');
                    el.dataset.do = 'continue';
                    action = 'continue';
                }
                state.busy = true;
                if (action === 'change-model') { await openModelDialog(); return; }
                if (action === 'history-more' || action === 'sources-more') {
                    const id = state.current.id, generation = viewGeneration, reports = action === 'history-more';
                    const page = await request('/cases/' + id + (reports ? '/reports?before=' + historyNext : '/sources?before=' + sourceNext));
                    if (state.disposed || state.current?.id !== id || generation !== viewGeneration) return;
                    if (reports) { history = [...new Map([...history, ...(page.reports || [])].map(r => [r.revision, r])).values()]; historyNext = page.next || 0; historyLoaded = true; }
                    else { archiveSources = [...new Map([...archiveSources, ...(page.sources || [])].map(s => [s.id, s])).values()]; sourceNext = page.next || 0; sourcesLoaded = true; }
                    const content = host.querySelector('.dt-content'), top = content.scrollTop;
                    const open = [...content.querySelectorAll('.dt-source[open]')].map(n => n.dataset.id);
                    content.innerHTML = contentHTML();
                    content.querySelectorAll('.dt-source').forEach(n => { if (open.includes(n.dataset.id)) n.open = true; });
                    content.scrollTop = top;
                    syncExport();
                    return;
                }
                if (action === 'auto-save' || action === 'auto-pause') {
                    const id = state.current.id, draft = JSON.stringify(autoDrafts.get(id));
                    const settings = action === 'auto-pause' ? {...state.current.auto_update, enabled: false} : autoSettings();
                    const body = {enabled: settings.enabled, interval_hours: settings.interval_hours, report_style: settings.report_style, effort: settings.effort};
                    const updated = await request('/cases/' + id + '/auto-update', {method: 'PUT', body});
                    if (state.disposed || state.current?.id !== id) return;
                    state.current.auto_update = updated.auto_update;
                    if (JSON.stringify(autoDrafts.get(id)) === draft) autoDrafts.delete(id);
                    syncAuto();
                    await refresh();
                    return;
                }
                if (action === 'delete') {
                    if (typeof ctx.confirmDialog !== 'function') { error(new Error(tr('unavailable'))); return; }
            const accepted = await ctx.confirmDialog(tr('delete'), tr('delete_confirm'));
                    if (!accepted) return;
                    await request('/cases/' + state.current.id, {method: 'DELETE'});
                    state.current = null;
                } else if (action === 'autor') {
                    const revision = state.revision || state.current.reports.at(-1).revision;
                    const result = await request('/cases/' + state.current.id + '/autor?revision=' + revision, {method: 'POST'});
                    ctx.openApp?.('writer', {path: result.path});
                } else {
                    const body = {action, idempotency_key: key()};
                    if (action === 'start' || action === 'deepen') body.effort = host.querySelector('.dt-effort')?.value || state.current.request.effort;
                    if (state.current.run.status === 'waiting_for_user') body.answer = host.querySelector('.dt-answer')?.value || '';
                    await request('/cases/' + state.current.id + '/run', {method: 'POST', body});
                }
                await refresh();
            } catch (err) { error(err); }
            finally { state.busy = false; syncAuto(); }
        }, {signal: controller.signal});
        (async () => { try { state.caps = await request('/capabilities'); await refresh(false); if (!state.fresh && state.cases.length) { state.current = state.cases[0]; await refresh(false); } const launch = String(ctx.context?.case_id || ctx.launch?.case_id || ''); draw(); poll(); if (launch) state.selectCase(launch); } catch (err) { draw(); error(err); } })();
    }
    // A Desktop notification names a case; the shell calls open for a running app.
    async function open(windowId, context) {
        const st = instances.get(windowId);
        const id = context && context.case_id ? String(context.case_id) : '';
        if (!st || st.disposed || !id || typeof st.selectCase !== 'function') return;
        await st.selectCase(id);
    }
    function dispose(id) { const s = instances.get(id); if (!s) return; s.disposed = true; clearTimeout(s.timer); s.controller.abort(); instances.delete(id); }
    window.DetectiveApp = {render, dispose, open};
})();
