/* Homepage Studio sites panel: managed-site list with drift badges, site
   detail (deploy targets, deployments, remote observations) and on-demand
   reconcile. Data comes from /api/desktop/integrations/homepage/sites + /api/desktop/integrations/homepage/sites/{id}. */
(function () {
    'use strict';

    const DRIFT_STATUSES = ['clean', 'local_changed', 'remote_changed', 'remote_unknown', 'not_deployed'];
    const DRIFT_KEYS = {
        clean: 'clean',
        local_changed: 'local-changed',
        remote_changed: 'remote-changed',
        remote_unknown: 'remote-unknown',
        not_deployed: 'not-deployed'
    };

    function driftStatus(status) {
        return DRIFT_STATUSES.includes(status) ? status : 'not_deployed';
    }

    /* The site pill in the preview footer shows the selected site and its drift. */
    function renderSitePill(el, detail, deps) {
        if (!el) return;
        if (!detail) {
            el.hidden = true;
            el.textContent = '';
            return;
        }
        const name = detail.name || detail.project_dir || '';
        const status = driftStatus(detail.drift_status);
        const key = DRIFT_KEYS[status] || status.replace(/_/g, '-');
        el.innerHTML = `<span class="vd-hp-site-pill-name">${deps.esc(name)}</span>` +
            `<span class="vd-hp-drift vd-hp-drift-${key}">${deps.esc(deps.tr('homepage_studio.sites_drift_' + status, status))}</span>`;
        el.hidden = false;
    }

    /* Deployment target collection: the sites panel owns the deployment data,
       so it also owns the provider normalisation and the target list. */
    function firstString(...values) {
        for (const value of values) {
            if (typeof value === 'string' && value.trim()) return value;
        }
        return '';
    }

    function normalizeTargetProvider(provider) {
        const value = firstString(provider).toLowerCase();
        if (value === 'homepage') return 'local';
        if (value === 'sftp' || value === 'scp' || value === 'ssh') return 'remote';
        return value || 'remote';
    }

    function addTarget(targets, provider, url, label, previewURL, target = {}) {
        const normalizedProvider = normalizeTargetProvider(provider);
        const normalizedURL = previewURL(url);
        if (!normalizedProvider || !normalizedURL) return;
        const environment = firstString(target.environment).trim().toLowerCase();
        const account = firstString(target.account);
        const key = normalizedProvider + '\n' + (target.id || JSON.stringify([account, environment, normalizedURL]));
        if (targets.some(item => item.key === key)) return;
        targets.push({
            key, environment, account, id: target.id,
            provider: normalizedProvider,
            url: normalizedURL,
            label: firstString(label, normalizedProvider)
        });
    }

    function collectTargets(site, targets, previewURL) {
        if (!site || typeof site !== 'object') return;
        const deployTargets = Array.isArray(site.deploy_targets) ? site.deploy_targets : [];
        for (const target of deployTargets) {
            if (!target || target.status === 'inactive') continue;
            const provider = normalizeTargetProvider(target && target.provider);
            const label = firstString(target && target.provider_target_id, site.name, site.project_dir, provider);
            const url = previewURL(target && target.url);
            addTarget(targets, provider, url, label, previewURL, target);
        }
        const deployments = Array.isArray(site.deployments) ? site.deployments : [];
        for (const deployment of deployments) {
            const provider = normalizeTargetProvider(deployment && deployment.provider);
            if (!deployment || !['ok', 'success'].includes(deployment.status) || deployTargets.some(item => normalizeTargetProvider(item && item.provider) === provider)) continue;
            const label = firstString(deployment && deployment.provider_deploy_id, site.name, site.project_dir, provider);
            addTarget(targets, provider, deployment && deployment.url, label, previewURL);
        }
        const observations = Array.isArray(site.remote_observations) ? site.remote_observations : [];
        for (const observation of observations) {
            const provider = normalizeTargetProvider(observation && observation.provider);
            if (!observation || observation.status !== 'ok' || deployTargets.some(item => normalizeTargetProvider(item && item.provider) === provider)) continue;
            const label = firstString(observation && observation.provider_deploy_id, site.name, site.project_dir, provider);
            addTarget(targets, provider, observation && observation.url, label, previewURL);
        }
    }

    function externalTargetURL(target, deploymentTargets) {
        if (!Array.isArray(deploymentTargets) || !deploymentTargets.length) return '';
        const selected = normalizeTargetProvider(target);
        const aliases = {
            local: ['local', 'homepage', 'caddy', 'python_fallback'],
            vercel: ['vercel'],
            netlify: ['netlify'],
            here_now: ['here_now'],
            remote: ['remote', 'sftp', 'scp', 'ssh']
        };
        const allowed = aliases[selected] || [selected];
        const available = deploymentTargets.filter(item => item && allowed.includes(item.provider) && item.url);
        const exact = available.find(item => item.chosen) || available.sort(targetOrder)[0];
        if (exact) return exact.url;
        return '';
    }

    function targetOrder(a, b) {
        const rank = item => ['production', 'live', 'prod'].includes(item.environment) ? 0 : item.environment ? 2 : 1;
        return rank(a) - rank(b) || (a.id && b.id ? Number(a.id) - Number(b.id) : 0);
    }

    function create(deps) {
        const container = deps.container;
        const isDisposed = typeof deps.isDisposed === 'function' ? deps.isDisposed : () => false;
        const onSiteSelected = typeof deps.onSiteSelected === 'function' ? deps.onSiteSelected : null;

        const state = {
            sites: [],
            selectedId: 0,
            details: new Map(),
            loading: false,
            error: false,
            reconciling: 0,
            abortCtrl: null,
            pendingId: 0,
            enabled: true
        };

        function esc(value) {
            return deps.esc(value == null ? '' : String(value));
        }

        const t = deps.t;
        const choices = new Map();
        const picker = deps.targetSelect?.ownerDocument?.createElement('select');
        if (picker) {
            picker.hidden = true;
            picker.className = 'vd-hp-target-select vd-hp-environment';
            picker.setAttribute('aria-label', t('homepage_studio.sites_targets'));
            deps.targetSelect.closest('label').after(picker);
            picker.addEventListener('change', () => {
                choices.set(deps.targetSelect.value, picker.value);
                deps.targetSelect.dispatchEvent(new Event('change'));
            });
        }
        function describe(target) {
            const env = String(target.environment || '').toLowerCase();
            const name = ['production','prod','live'].includes(env) ? t('homepage_studio.builder_pub_live')
                : env === 'preview' ? t('homepage_studio.preview_tab') : env;
            return [name, target.account].filter(Boolean).join(' · ');
        }
        function syncTargets(provider, targets) {
            const options = targets.filter(item => item.provider === provider && provider !== 'local').sort(targetOrder);
            const selected = options.find(item => item.key === choices.get(provider)) || options[0];
            for (const item of options) item.chosen = item === selected;
            if (selected) {
                choices.set(provider, selected.key);
            }
            if (!picker) return;
            picker.hidden = options.length < 2;
            picker.title = selected ? [describe(selected), selected.label, selected.url].filter(Boolean).join(' · ') : '';
            picker.replaceChildren(...options.map(item => {
                const text = [describe(item), item.label, item.id && '#' + item.id, item.url].filter(Boolean).join(' · ');
                return new Option(text, item.key, false, item === selected);
            }));
        }

        function notify(message) {
            if (typeof deps.notify === 'function') deps.notify(message);
        }

        /* The canonical URL guard lives in homepage-studio.js (security-lint pinned);
           the sites panel reuses it instead of keeping a second implementation. */
        function safeURL(raw) {
            if (typeof deps.safeExternalURL === 'function') return deps.safeExternalURL(raw);
            return '';
        }

        function formatTime(value) {
            if (!value) return '';
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            const locale = deps.locale || window.SYSTEM_LANG || document.documentElement.lang || 'en';
            return date.toLocaleString(locale);
        }

        function driftClass(status) {
            const key = DRIFT_KEYS[status];
            return key ? ' vd-hp-drift-' + key : '';
        }

        function driftLabel(status) {
            const normalized = driftStatus(status);
            const tr = typeof deps.tr === 'function' ? deps.tr : deps.t;
            return tr('homepage_studio.sites_drift_' + normalized, normalized);
        }

        async function load() {
            if (state.loading) return;
            state.loading = true;
            state.error = false;
            render();
            try {
                const data = await deps.api('/api/desktop/integrations/homepage/sites');
                if (isDisposed()) return;
                state.sites = data && Array.isArray(data.sites) ? data.sites : [];
                const present = id => state.sites.some(site => Number(site.id) === id);
                if (state.pendingId && !present(state.pendingId)) cancelPending();
                if (state.selectedId && !present(state.selectedId)) activate(0, null);
                for (const id of state.details.keys()) if (!present(id)) state.details.delete(id);
            } catch (_) {
                if (isDisposed()) return;
                state.error = true;
            } finally {
                state.loading = false;
                if (!isDisposed()) render();
            }
            if (!state.error && !state.abortCtrl && (state.pendingId || state.selectedId)) {
                await loadDetail(state.pendingId || state.selectedId);
            }
        }

        function cancelPending() {
            state.abortCtrl?.abort();
            state.abortCtrl = null;
            state.pendingId = 0;
        }

        function activate(id, site) {
            if (state.selectedId !== id) {
                choices.clear();
                if (picker) picker.hidden = true;
            }
            state.selectedId = id;
            if (site) state.details.set(id, site);
            render();
            if (onSiteSelected) {
                if (site) onSiteSelected(id, site);
                else onSiteSelected(0, null);
            }
        }

        // Only a confirmed detail changes the list, chat, history and preview together.
        async function loadDetail(id) {
            cancelPending();
            const controller = new AbortController();
            state.abortCtrl = controller;
            state.pendingId = id;
            render();
            let site;
            try {
                const path = '/api/desktop/integrations/homepage/sites/' + encodeURIComponent(String(id));
                const data = await deps.api(path, { signal: controller.signal });
                site = data?.site;
                if (!site || Number(site.id) !== id) throw new Error();
            } catch (_) {
                if (isDisposed() || controller !== state.abortCtrl) return;
                cancelPending();
                render();
                notify(t('homepage_studio.sites_error'));
                return;
            }
            if (isDisposed() || controller !== state.abortCtrl) return;
            state.abortCtrl = null;
            state.pendingId = 0;
            activate(id, site);
        }

        function select(id) {
            id = Number(id);
            if (!Number.isSafeInteger(id) || id <= 0) return;
            if (state.selectedId === id) return setSelected(0);
            return loadDetail(id);
        }

        async function reconcile(id, btn) {
            id = Number(id);
            if (!Number.isFinite(id) || id <= 0 || state.reconciling === id) return;
            state.reconciling = id;
            if (btn) {
                btn.disabled = true;
                btn.classList.add('is-busy');
                const label = btn.querySelector('span');
                if (label) label.textContent = t('homepage_studio.sites_reconciling');
            }
            try {
                const data = await deps.api('/api/desktop/integrations/homepage/sites/' + encodeURIComponent(String(id)) + '/reconcile', { method: 'POST' });
                if (isDisposed()) return;
                if (data && data.site) {
                    state.details.set(id, data.site);
                    const idx = state.sites.findIndex(site => Number(site.id) === id);
                    if (idx >= 0) state.sites[idx] = data.site;
                }
                render();
                if (onSiteSelected && state.selectedId === id) onSiteSelected(id, state.details.get(id) || null);
            } catch (_) {
                if (!isDisposed()) notify(t('homepage_studio.sites_reconcile_error'));
            } finally {
                state.reconciling = 0;
                if (!isDisposed()) render();
            }
        }

        /* Archive/restore: the registry keeps files and history; only the agent
           and Studio treat an archived site as read-only until it is restored. */
        async function setSiteStatus(id, action, btn) {
            id = Number(id);
            if (!Number.isFinite(id) || id <= 0 || state.reconciling === id || deps.readonly) return;
            if (action === 'archive') {
                const confirmed = typeof deps.confirmDialog === 'function'
                    ? await deps.confirmDialog(t('homepage_studio.sites_archive'), t('homepage_studio.sites_archive_confirm'))
                    : false;
                if (!confirmed || isDisposed()) return;
            }
            state.reconciling = id;
            if (btn) btn.disabled = true;
            try {
                const data = await deps.api('/api/desktop/integrations/homepage/sites/' + encodeURIComponent(String(id)) + '/' + action, { method: 'POST' });
                if (isDisposed()) return;
                if (data && data.site) {
                    state.details.set(id, data.site);
                    const idx = state.sites.findIndex(site => Number(site.id) === id);
                    if (idx >= 0) state.sites[idx] = data.site;
                }
                render();
                if (onSiteSelected && state.selectedId === id) onSiteSelected(id, state.details.get(id) || null);
            } catch (err) {
                if (!isDisposed()) notify((err && err.message) || t('homepage_studio.sites_' + action + '_error'));
            } finally {
                state.reconciling = 0;
                if (!isDisposed()) render();
            }
        }

        /* Delete removes the site completely (folder, registry rows, history). Only
           the user can do this from Studio; the agent can only archive. */
        async function deleteSite(id, btn) {
            id = Number(id);
            if (!Number.isFinite(id) || id <= 0 || state.reconciling === id || deps.readonly) return;
            const site = state.details.get(id) || state.sites.find(item => Number(item.id) === id) || {};
            const folder = site.project_dir || site.name || '#' + id;
            const confirmed = typeof deps.confirmDialog === 'function'
                ? await deps.confirmDialog(t('homepage_studio.sites_delete'), t('homepage_studio.sites_delete_confirm', { folder }))
                : false;
            if (!confirmed || isDisposed()) return;
            state.reconciling = id;
            if (btn) btn.disabled = true;
            try {
                await deps.api('/api/desktop/integrations/homepage/sites/' + encodeURIComponent(String(id)), { method: 'DELETE' });
                if (isDisposed()) return;
                state.sites = state.sites.filter(item => Number(item.id) !== id);
                state.details.delete(id);
                if (state.pendingId === id) cancelPending();
                if (state.selectedId === id) activate(0, null);
                else render();
                notify(t('homepage_studio.sites_deleted'));
            } catch (err) {
                if (!isDisposed()) notify((err && err.message) || t('homepage_studio.sites_delete_error'));
            } finally {
                state.reconciling = 0;
                if (!isDisposed()) render();
            }
        }

        function renderLink(url, label) {
            const safe = safeURL(url);
            const text = esc(label || url || '—');
            if (!safe) return `<span class="vd-hp-site-row-url">${text}</span>`;
            return `<a class="vd-hp-site-row-url" href="${esc(safe)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
        }

        function renderRow(provider, url, time, status) {
            const statusClass = status === 'ok' ? ' vd-hp-site-row-status-ok' : status === 'error' ? ' vd-hp-site-row-status-error' : '';
            const webURL = /^https?:\/\//i.test(url || '') ? safeURL(url) : '';
            const host = webURL ? new URL(webURL).hostname : '';
            const loopback = host === 'localhost' || host === '[::1]' || host.startsWith('127.');
            const link = status === 'inactive' || loopback ? '' : webURL;
            return `
                <div class="vd-hp-site-row${statusClass}">
                    <span class="vd-hp-site-row-provider">${esc(provider || '—')}</span>
                    <span class="vd-hp-site-row-url-wrap">${renderLink(link, url)}</span>
                    ${time ? `<span class="vd-hp-site-row-time">${esc(time)}</span>` : ''}
                </div>`;
        }

        function renderFact(label, value, copyValue) {
            if (!value) return '';
            const copy = copyValue
                ? `<button type="button" class="vd-hp-site-copy" data-hp-copy="${esc(String(copyValue))}" title="${esc(t('homepage_studio.copy_path'))}" aria-label="${esc(t('homepage_studio.copy_path'))}">⧉</button>`
                : '';
            return `<div class="vd-hp-site-fact"><dt>${esc(label)}</dt><dd><code class="vd-hp-site-path">${esc(value)}</code>${copy}</dd></div>`;
        }

        function renderDetail(site) {
            if (!site) return '';
            const tr = typeof deps.tr === 'function' ? deps.tr : deps.t;
            const parts = ['<div class="vd-hp-site-detail">'];
            const originKey = site.origin === 'agent_created' ? 'agent' : site.origin === 'adopted' ? 'adopted' : 'unknown';
            parts.push('<p class="vd-hp-site-detail-msg">' + esc(tr('homepage_studio.sites_origin_' + originKey, originKey)) + '</p>');
            const facts = [];
            facts.push(renderFact(t('homepage_studio.sites_local'), site.local_root, site.local_root));
            facts.push(renderFact(t('homepage_studio.sites_container'), site.container_path, site.container_path));
            if (facts.length) parts.push('<dl class="vd-hp-site-facts">' + facts.join('') + '</dl>');
            if (site.last_reconciled_at) parts.push('<p class="vd-hp-site-detail-msg">' + esc(t('homepage_studio.sites_checked')) + ': ' + esc(formatTime(site.last_reconciled_at)) + '</p>');

            if (site.drift_message) {
                parts.push(`<p class="vd-hp-site-detail-msg">${esc(site.drift_message)}</p>`);
            }
            const targets = Array.isArray(site.deploy_targets) ? site.deploy_targets.slice(0, 10) : [];
            if (targets.length) {
                parts.push(`<span class="vd-hp-site-section-label">${esc(t('homepage_studio.sites_targets'))}</span><div class="vd-hp-site-rows">`);
                targets.forEach(target => {
                    const targetKey = target.status === 'active' ? 'active' : target.status === 'inactive' ? 'inactive' : 'unknown';
                    parts.push(renderRow([target.provider, describe(target), tr('homepage_studio.sites_target_' + targetKey, targetKey)].filter(Boolean).join(' · '), target.url || target.remote_path, formatTime(target.last_seen_at || target.updated_at), target.status));
                });
                parts.push('</div>');
            }
            const deployments = Array.isArray(site.deployments) ? site.deployments.slice(0, 10) : [];
            parts.push(`<span class="vd-hp-site-section-label">${esc(t('homepage_studio.sites_deployments'))}</span>`);
            if (deployments.length) {
                parts.push('<div class="vd-hp-site-rows">');
                deployments.forEach(dep => {
                    parts.push(renderRow(dep.provider, dep.url, formatTime(dep.created_at), dep.status));
                });
                parts.push('</div>');
            } else {
                parts.push(`<p class="vd-hp-site-detail-msg">${esc(t('homepage_studio.sites_no_deployments'))}</p>`);
            }
            const observations = Array.isArray(site.remote_observations) ? site.remote_observations.slice(0, 10) : [];
            if (observations.length) {
                parts.push(`<span class="vd-hp-site-section-label">${esc(t('homepage_studio.sites_observations'))}</span><div class="vd-hp-site-rows">`);
                observations.forEach(obs => {
                    parts.push(renderRow(obs.provider, obs.url, formatTime(obs.observed_at), obs.status));
                });
                parts.push('</div>');
            }

            const events = Array.isArray(site.events) ? site.events : [];
            if (events.length) {
                const seen = new Set();
                parts.push('<span class="vd-hp-site-section-label">' + esc(t('homepage_studio.sites_changes')) + '</span>');
                events.forEach(event => {
                    const key = event.operation_id || String(event.id);
                    if (seen.has(key)) return;
                    seen.add(key);
                    const reason = event.reason && event.reason !== 'unknown' ? event.reason : tr('homepage_studio.sites_reason_unknown', 'unknown');
                    const details = event.details || {};
                    const files = Array.isArray(details.files_changed) ? details.files_changed : [];
                    const outcome = ['succeeded', 'failed', 'pending', 'partial', 'unknown'].includes(event.outcome) ? event.outcome : 'unknown';
                    const outcomeLabel = tr('homepage_studio.sites_outcome_' + outcome, outcome);
                    /* The reason often states the outcome already; do not repeat it. */
                    const summary = String(reason).toLowerCase().indexOf(String(outcomeLabel).toLowerCase()) >= 0
                        ? String(reason)
                        : String(reason) + ' · ' + outcomeLabel;
                    parts.push('<details class="vd-hp-site-event"><summary>' + esc(summary) + '</summary><time>' + esc(formatTime(event.created_at)) + '</time>' + (files.length ? '<ul>' + files.map(file => '<li><code>' + esc(file.path || '') + '</code></li>').join('') + '</ul>' : '') + '</details>');
                });
            }
            if (!deps.readonly) {
                parts.push(`
                    <div class="vd-hp-site-actions">
                        <button type="button" class="vd-hp-btn" data-hp-reconcile="${esc(String(site.id))}">
                            <span>${esc(t('homepage_studio.sites_reconcile'))}</span>
                        </button>
                        ${site.status === 'archived'
                            ? `<button type="button" class="vd-hp-btn" data-hp-site-status="restore" data-hp-site-id="${esc(String(site.id))}"><span>${esc(t('homepage_studio.sites_restore'))}</span></button>`
                            : `<button type="button" class="vd-hp-btn" data-hp-site-status="archive" data-hp-site-id="${esc(String(site.id))}"><span>${esc(t('homepage_studio.sites_archive'))}</span></button>`}
                        <button type="button" class="vd-hp-btn" data-hp-site-delete="${esc(String(site.id))}"><span>${esc(t('homepage_studio.sites_delete'))}</span></button>
                    </div>`);
            }
            parts.push('</div>');
            return parts.join('');
        }

        function renderSiteCard(site) {
            const id = Number(site.id);
            const selected = id && id === state.selectedId;
            const name = site.name || site.project_dir || '#' + id;
            const lastDeployed = formatTime(site.last_deployed_at);
            const detail = selected ? state.details.get(id) : null;
            /* Roving tabindex: the selected card is the tab stop. */
            const tabStop = selected || (!state.selectedId && state.sites[0] && Number(state.sites[0].id) === id);
            return `
                <article class="vd-hp-site${selected ? ' is-selected' : ''}" data-site-id="${esc(String(id))}" tabindex="${tabStop ? '0' : '-1'}" role="option" aria-busy="${id === state.pendingId}" aria-selected="${selected ? 'true' : 'false'}">
                    <div class="vd-hp-site-head">
                        <span class="vd-hp-site-name">${esc(name)}</span>
                        ${site.framework ? `<span class="vd-hp-site-framework">${esc(site.framework)}</span>` : ''}
                        ${site.status === 'archived' ? `<span class="vd-hp-site-framework vd-hp-site-archived">${esc(t('homepage_studio.sites_archived'))}</span>` : ''}
                    </div>
                    <div class="vd-hp-site-meta">
                        <span class="vd-hp-drift${driftClass(site.drift_status)}">${esc(driftLabel(site.drift_status))}</span>
                        ${lastDeployed ? `<span class="vd-hp-site-date">${esc(t('homepage_studio.sites_last_deployed'))}: ${esc(lastDeployed)}</span>` : ''}
                    </div>
                    ${selected ? renderDetail(detail) : ''}
                </article>`;
        }

        /* Move the keyboard focus to a sibling card (listbox arrow keys). */
        function focusSiteCard(id) {
            if (!container) return;
            const cards = Array.from(container.querySelectorAll('.vd-hp-site'));
            const index = cards.findIndex(card => Number(card.getAttribute('data-site-id')) === Number(id));
            if (index < 0) return;
            cards.forEach(card => card.setAttribute('tabindex', '-1'));
            cards[index].setAttribute('tabindex', '0');
            cards[index].focus();
        }

        function render() {
            if (!container) return;
            /* The list is rebuilt on every state change; keep the keyboard position. */
            const active = document.activeElement;
            const activeCard = active && active.closest ? active.closest('.vd-hp-site') : null;
            const focusedSiteId = activeCard ? activeCard.getAttribute('data-site-id') : '';
            if (state.loading && !state.sites.length) {
                container.innerHTML = `<div class="vd-hp-sites-empty">${esc(t('homepage_studio.sites_loading'))}</div>`;
                return;
            }
            if (state.error) {
                container.innerHTML = `<div class="vd-hp-sites-empty">${esc(t('homepage_studio.sites_error'))}</div>`;
                return;
            }
            if (!state.sites.length) {
                container.innerHTML = `<div class="vd-hp-sites-empty">${esc(t('homepage_studio.sites_empty'))}</div>`;
                return;
            }
            container.innerHTML = state.sites.map(renderSiteCard).join('');
            container.querySelectorAll('.vd-hp-site').forEach(card => {
                const id = Number(card.getAttribute('data-site-id'));
                card.addEventListener('click', event => {
                    if (event.target.closest('a,button,details')) return;
                    select(id);
                });
                card.addEventListener('keydown', event => {
                    if (event.target.closest('a,button,details')) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        select(id);
                        return;
                    }
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        const cards = Array.from(container.querySelectorAll('.vd-hp-site'));
                        const index = cards.indexOf(card);
                        const next = cards[index + (event.key === 'ArrowDown' ? 1 : -1)];
                        if (next) focusSiteCard(next.getAttribute('data-site-id'));
                    }
                });
            });
            container.querySelectorAll('[data-hp-reconcile]').forEach(btn => {
                btn.addEventListener('click', () => reconcile(Number(btn.getAttribute('data-hp-reconcile')), btn));
            });
            container.querySelectorAll('[data-hp-site-status]').forEach(btn => {
                btn.addEventListener('click', () => setSiteStatus(Number(btn.getAttribute('data-hp-site-id')), btn.getAttribute('data-hp-site-status'), btn));
            });
            container.querySelectorAll('[data-hp-site-delete]').forEach(btn => {
                btn.addEventListener('click', () => deleteSite(Number(btn.getAttribute('data-hp-site-delete')), btn));
            });
            container.querySelectorAll('[data-hp-copy]').forEach(btn => {
                btn.addEventListener('click', event => {
                    event.stopPropagation();
                    copyPath(btn.getAttribute('data-hp-copy'));
                });
            });
            if (focusedSiteId) {
                const cards = Array.from(container.querySelectorAll('.vd-hp-site'));
                const restored = cards.find(card => card.getAttribute('data-site-id') === focusedSiteId);
                if (restored) restored.focus();
            }
        }

        async function copyPath(value) {
            if (!value) return;
            try {
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(String(value));
                }
            } catch (_) {}
        }

        function getSelected() {
            return state.selectedId || 0;
        }

        /* The target resolver reuses this list instead of fetching it again. */
        function getSites() {
            return state.sites.slice();
        }

        /* The already loaded detail of a site (no second request). */
        function getDetail(id) {
            const key = Number(id);
            if (!Number.isFinite(key) || key <= 0) return null;
            return state.details.get(key) || null;
        }

        async function projectPreviewURL(id) {
            try {
                const preview = await deps.api('/api/desktop/integrations/homepage/studio-preview?site_id=' + encodeURIComponent(String(id)));
                if (preview && preview.available && typeof preview.url === 'string' && preview.url.startsWith('/homepage-preview/')) {
                    return safeURL(preview.url);
                }
            } catch (_) {}
            return '';
        }

        function setSelected(id, detail) {
            cancelPending();
            id = Number(id) || 0;
            if (!id || (detail && Number(detail.id) === id)) activate(id, detail || null);
            else state.pendingId = id; // session restore or local save: load() follows
        }

        function dispose() {
            cancelPending();
            picker?.remove();
            state.details.clear();
        }

        /* The chat turn names the selected managed site so the agent does not guess. */
        function chatContext() {
            return state.selectedId ? { managed_site_id: state.selectedId } : {};
        }

        return { load, select, syncTargets, reconcile, render, getSelected, getSites, getDetail, projectPreviewURL, setSelected, chatContext, dispose };
    }

    window.HomepageStudioSites = {
        create,
        DRIFT_KEYS,
        driftStatus,
        renderSitePill,
        targets: { collect: collectTargets, add: addTarget, normalize: normalizeTargetProvider, external: externalTargetURL }
    };
})();
