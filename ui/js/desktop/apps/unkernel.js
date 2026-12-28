// Linux (unkernel): the vendored unkernel page (ui/unkernel/, served at /unkernel/ by internal/unkernel) in a desktop
// window. In the window the page is not cross-origin isolated (the desktop is its top-level document), so it runs
// one CPU in a Web Worker (?worker=1). "Open in own tab" ends it here and opens the page in a tab of its own, which
// is isolated and uses several CPUs. The guest's internet goes through AuraGo (Wisp at /api/unkernel/wisp); when
// /api/unkernel/status says it may not run for this browser, the page boots without a network device (net=0).
(function () {
    'use strict';

    const FRAME_URL = '/unkernel/?worker=1';
    const TAB_URL = '/unkernel/';
    const STATUS_URL = '/api/unkernel/status';
    const FRAME_ALLOW = 'display-capture; fullscreen; clipboard-read; clipboard-write; camera; microphone; serial; usb; bluetooth';
    // The page's data disk lock (upstream web/src/data.ts): held while a page of this browser runs the disk.
    const DISK_LOCK = 'kwdisk:kwdata-v1';
    // The page's saved settings (upstream web/src/config.ts, a JSON object of strings). A Reboot inside a page started
    // with net=0 saves wisp=0 there (the page then reloads its bare URL, which keeps that load offline), and every later
    // load would stay offline too. dropSavedNoNetwork removes it at the next start with the network: once for Stage 1,
    // which always passed net=0, and after every start without the network (NET_OFF_KEY).
    const SETTINGS_KEY = 'kw.settings';
    const WISP_RESET_KEY = 'aurago.unkernel.wisp_reset_v1';
    const NET_OFF_KEY = 'aurago.unkernel.net_off_v1';

    const instances = new Map();

    function hasJSPI() {
        return typeof WebAssembly === 'object' && typeof WebAssembly.Suspending === 'function' && typeof WebAssembly.promising === 'function';
    }

    async function diskInUse() {
        try {
            if (!navigator.locks || typeof navigator.locks.query !== 'function') return false;
            const state = await navigator.locks.query();
            return (state.held || []).some(lock => lock.name === DISK_LOCK);
        } catch (_) {
            return false;
        }
    }

    // The network gate of /api/unkernel/status; an error or any other answer counts as no network.
    async function networkState() {
        try {
            const res = await fetch(STATUS_URL, {
                credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(2000),
            });
            if (!res.ok) return { network: false, reason: 'off' };
            const body = await res.json();
            return { network: body.network === true, reason: typeof body.reason === 'string' ? body.reason : '' };
        } catch (_) {
            return { network: false, reason: 'off' };
        }
    }

    // The page's URL: without a network for this browser it boots without a network device (net=0).
    function pageUrl(base, network) {
        return network ? base : base + (base.includes('?') ? '&' : '?') + 'net=0';
    }

    function rememberNoNetwork() {
        try { localStorage.setItem(NET_OFF_KEY, '1'); } catch (_) { /* storage blocked */ }
    }

    function dropSavedNoNetwork() {
        try {
            if (localStorage.getItem(WISP_RESET_KEY) && !localStorage.getItem(NET_OFF_KEY)) return;
            localStorage.setItem(WISP_RESET_KEY, '1');
            localStorage.removeItem(NET_OFF_KEY);
            const settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
            if (settings && typeof settings === 'object' && settings.wisp === '0') {
                delete settings.wisp;
                localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
            }
        } catch (_) { /* storage blocked or not JSON: leave it */ }
    }

    function render(host, id, ctx) {
        dispose(id);
        const t = key => ctx.t(key);
        const esc = ctx.esc;
        host.innerHTML = `<div class="uk-app">
            <div class="uk-bar">
                <span class="uk-note">${esc(t('desktop.unkernel_window_note'))}</span>
                <button type="button" class="uk-btn uk-pan" data-action="left" aria-label="${esc(t('desktop.unkernel_scroll_left'))}">←</button>
                <button type="button" class="uk-btn uk-pan" data-action="right" aria-label="${esc(t('desktop.unkernel_scroll_right'))}">→</button>
                <button type="button" class="uk-btn" data-action="tab" title="${esc(t('desktop.unkernel_open_tab_title'))}">${esc(t('desktop.unkernel_open_tab'))}</button>
            </div>
            <p class="uk-hint" role="status" hidden></p>
            <div class="uk-stage"></div>
        </div>`;
        const root = host.firstElementChild;
        const stage = root.querySelector('.uk-stage');
        const hint = root.querySelector('.uk-hint');
        const note = root.querySelector('.uk-note');
        const tabButton = root.querySelector('[data-action="tab"]');
        const state = { frame: null, pendingTab: null, seq: 0, disposed: false };
        instances.set(id, state);

        function networkNote(net) {
            if (net.network) return t('desktop.unkernel_window_note');
            if (net.reason === 'login') return t('desktop.unkernel_network_login');
            return t('desktop.unkernel_network_off');
        }

        // remove() only: navigating the frame away first could make the page ask before it unloads.
        function removeFrame() {
            if (state.frame) {
                state.frame.remove();
                state.frame = null;
            }
        }

        function showMessage(title, text, actionLabel) {
            removeFrame();
            stage.innerHTML = `<div class="uk-msg"><h3>${esc(title)}</h3><p>${esc(text)}</p>${actionLabel ? `<button type="button" class="uk-btn" data-action="here">${esc(actionLabel)}</button>` : ''}</div>`;
        }

        async function start() {
            const seq = ++state.seq;
            hint.hidden = true;
            stage.innerHTML = '';
            if (!hasJSPI()) {
                tabButton.disabled = true;
                showMessage(t('desktop.unkernel_no_jspi_title'), t('desktop.unkernel_no_jspi'), '');
                return;
            }
            // The tab's URL depends on the network gate: the tab button waits for it.
            tabButton.disabled = true;
            const [busy, net] = await Promise.all([diskInUse(), networkState()]);
            if (state.disposed || seq !== state.seq) return;
            tabButton.disabled = false;
            note.textContent = networkNote(net);
            if (net.network) dropSavedNoNetwork(); else rememberNoNetwork();
            if (busy) {
                hint.textContent = t('desktop.unkernel_disk_busy');
                hint.hidden = false;
            }
            const frame = document.createElement('iframe');
            frame.className = 'uk-frame';
            frame.title = t('desktop.app_unkernel');
            frame.setAttribute('allow', FRAME_ALLOW);
            frame.src = pageUrl(FRAME_URL, net.network);
            stage.append(frame);
            state.frame = frame;
        }

        function showTabBlocked() {
            hint.textContent = t('desktop.unkernel_tab_blocked');
            hint.hidden = false;
        }

        async function openTab() {
            if (state.disposed || state.pendingTab) return;
            // Reserve the popup while the click still has browser activation.
            const tab = window.open('about:blank', '_blank');
            if (!tab) {
                showTabBlocked();
                return;
            }
            try { tab.opener = null; } catch (_) { /* the browser already severed the opener */ }
            state.pendingTab = tab;
            tabButton.disabled = true;
            hint.hidden = true;
            const seq = ++state.seq;
            const current = () => !state.disposed && seq === state.seq;
            let removed = false;
            let failed = false;
            try {
                const net = await networkState();
                if (!current() || tab.closed) return;
                removed = state.frame !== null;
                removeFrame();
                for (let i = 0; i < 20 && current() && !tab.closed && await diskInUse(); i++) {
                    await new Promise(resolve => setTimeout(resolve, 50));
                }
                if (!current() || tab.closed) return;
                if (net.network) dropSavedNoNetwork(); else rememberNoNetwork();
                tab.location.replace(pageUrl(TAB_URL, net.network));
                state.pendingTab = null;
                showMessage(t('desktop.unkernel_in_tab_title'), t('desktop.unkernel_in_tab'), t('desktop.unkernel_reload'));
            } catch (_) {
                failed = true;
            } finally {
                if (state.pendingTab === tab) {
                    state.pendingTab = null;
                    tab.close();
                    if (current()) {
                        if (removed) await start();
                        else tabButton.disabled = false;
                        if (failed && !state.disposed) showTabBlocked();
                    }
                }
            }
        }

        root.addEventListener('click', async event => {
            const button = event.target.closest('button[data-action]');
            if (!button || !root.contains(button)) return;
            if (button.classList.contains('uk-pan')) {
                const direction = button.dataset.action === 'left' ? -1 : 1;
                stage.scrollLeft += direction * Math.max(1, stage.clientWidth - 40);
                return;
            }
            if (button.dataset.action === 'tab') {
                await openTab();
            } else if (button.dataset.action === 'here') {
                start();
            }
        });

        start();
    }

    function dispose(id) {
        const state = instances.get(id);
        if (!state) return;
        state.disposed = true;
        if (state.pendingTab) {
            state.pendingTab.close();
            state.pendingTab = null;
        }
        if (state.frame) state.frame.remove();
        instances.delete(id);
    }

    window.UnkernelApp = { render, dispose };
})();
