/* ── Integrations Drawer Module ───────────────────────────────────────────── */

window.IntegrationsDrawer = (function () {
    'use strict';

    let isOpen = false;
    let webhosts = [];
    let webhostsFetchPromise = null;
    let webhostsLoadedAt = 0;
    let lastFetchFailed = false;
    const WEBHOSTS_CACHE_TTL_MS = 30000;

    const drawer = document.getElementById('integrations-drawer');
    const backdrop = document.getElementById('integrations-backdrop');
    const listEl = document.getElementById('integrations-list');
    const toggleBtn = document.getElementById('integrations-toggle-btn');
    const closeBtn = document.getElementById('integrations-drawer-close');

    function t(key) {
        return typeof I18N !== 'undefined' && I18N[key] ? I18N[key] : key;
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str || '';
        return div.innerHTML;
    }

    function escapeAttr(str) {
        return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // Speech Lab is only reachable through the authenticated same-origin ingress.
    // The webhost entry reports its availability: while the entry needs attention
    // (auth required, backend not ready) the drawer offers the settings hint
    // instead of opening the lab.
    function speechLabBrowserURL() {
        const entry = (webhosts || []).find(item => item && item.id === 'speech_lab');
        if (!entry || entry.message_key) return '';
        if ((entry.status || 'starting') !== 'running') return '';
        return '/speech-lab/';
    }

    function hasFreshWebhosts() {
        return webhostsLoadedAt > 0 && Date.now() - webhostsLoadedAt < WEBHOSTS_CACHE_TTL_MS;
    }

    function showLoadingState() {
        if (!listEl) return;
        listEl.innerHTML = `<div class="integrations-empty">${escapeHtml(t('chat.integrations_loading'))}</div>`;
    }

    function showErrorState() {
        if (!listEl) return;
        listEl.innerHTML = `<div class="integrations-empty">${escapeHtml(t('chat.integrations_error'))}</div>`;
    }

    async function fetchWebhosts(options = {}) {
        const force = options.force === true;
        const showLoading = options.showLoading !== false;

        if (!force && hasFreshWebhosts()) {
            if (isOpen) renderList();
            return webhosts;
        }
        if (!force && webhostsFetchPromise) {
            if (showLoading && isOpen) showLoadingState();
            return webhostsFetchPromise;
        }

        if (showLoading && isOpen) showLoadingState();

        webhostsFetchPromise = (async () => {
            const res = await fetch('/api/integrations/webhosts', { credentials: 'same-origin', cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            webhosts = Array.isArray(data.webhosts) ? data.webhosts.filter(item => item.id !== 'boring_computers') : [];
            webhostsLoadedAt = Date.now();
            lastFetchFailed = false;
            if (isOpen) renderList();
            return webhosts;
        })().catch((err) => {
            console.error('Failed to fetch integrations:', err);
            webhosts = [];
            webhostsLoadedAt = 0;
            lastFetchFailed = true;
            if (isOpen) showErrorState();
            return webhosts;
        }).finally(() => {
            webhostsFetchPromise = null;
        });

        return webhostsFetchPromise;
    }

    function renderList() {
        if (!listEl) return;
        if (!webhosts.length) {
            listEl.innerHTML = `<div class="integrations-empty">${escapeHtml(t('chat.integrations_empty'))}</div>`;
            return;
        }
        listEl.innerHTML = webhosts.map(item => {
            const status = item.status || 'starting';
            const isSpeechLab = item.id === 'speech_lab';
            const requestedURL = item.url || (item.id === 'speech_lab' ? speechLabBrowserURL() : '');
            const url = isSpeechLab ? (requestedURL === '/speech-lab/' ? requestedURL : '') : requestedURL;
            const needsSettings = isSpeechLab && (status !== 'running' || !url || !!item.message_key);
            const hint = item.message_key && t(item.message_key);
            const meta = hint && hint !== item.message_key ? hint :
                (needsSettings ? t('chat.speech_lab_not_ready_settings') : (url || t('chat.integrations_no_url')));
            let action = '';
            if (url) {
                action = `<a class="integration-open" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeAttr(t('chat.integrations_open') + ' · ' + (item.name || item.id))}">${escapeHtml(t('chat.integrations_open'))}</a>`;
            }
            if (needsSettings) {
                const settingsLabel = escapeAttr(t('chat.speech_lab_settings'));
                action += `<a class="integration-open" href="/config#speech_lab" aria-label="${settingsLabel}" title="${settingsLabel}">${escapeHtml(t('chat.speech_lab_settings'))}</a>`;
            }
            if (needsSettings) action = `<div class="integration-actions">${action}</div>`;
            return `
                <div class="integration-item" data-integration-id="${escapeAttr(item.id)}">
                    <div class="integration-icon">${window.chatUiIconMarkup ? window.chatUiIconMarkup(item.icon || 'web') : ''}</div>
                    <div class="integration-main">
                        <div class="integration-name">${escapeHtml(item.name || item.id)}</div>
                        <div class="integration-meta">
                            <span class="integration-status ${escapeAttr(status)}" aria-hidden="true"></span>
                            <span class="integration-url${needsSettings ? ' integration-hint' : ''}">${escapeHtml(meta)}</span>
                        </div>
                    </div>
                    ${action}
                </div>`;
        }).join('');
    }

    function open() {
        if (!drawer) return;
        isOpen = true;
        drawer.inert = false;
        drawer.classList.add('open');
        closeBtn?.focus({ preventScroll: true });
        if (backdrop) backdrop.classList.add('active');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
        if (hasFreshWebhosts()) {
            renderList();
        } else if (webhostsFetchPromise) {
            showLoadingState();
        } else {
            fetchWebhosts({ force: lastFetchFailed });
        }
    }

    function close() {
        if (!drawer) return;
        if (isOpen) toggleBtn?.focus({ preventScroll: true });
        isOpen = false;
        drawer.inert = true;
        drawer.classList.remove('open');
        if (backdrop) backdrop.classList.remove('active');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    }

    function toggle() {
        if (isOpen) close();
        else open();
    }

    if (toggleBtn) toggleBtn.addEventListener('click', toggle);
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (backdrop) backdrop.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && isOpen && !window.AuraModalController?.top()) close();
    }, true);

    function prefetchWebhosts() {
        fetchWebhosts({ showLoading: false });
    }

    function scheduleWebhostsPrefetch() {
        if (!drawer || !listEl) return;
        const runPrefetch = () => prefetchWebhosts();
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(runPrefetch, { timeout: 1200 });
        } else {
            window.setTimeout(runPrefetch, 250);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', scheduleWebhostsPrefetch, { once: true });
    } else {
        scheduleWebhostsPrefetch();
    }

    return {
        open,
        close,
        refresh: () => fetchWebhosts({ force: true, showLoading: isOpen })
    };
})();
