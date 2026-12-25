    // The preview in the right dock: address row, stage with the frame, console. The frame is created once and stays in
    // place while docks, tabs and layouts change, because moving it would load the page again.

    const PREVIEW_DEVICE_INSET = 34; // stage padding 24 px + device rim 10 px
    const PREVIEW_CONSOLE_DRAW_MS = 100;
    const PREVIEW_PORTS_MOST = 3;    // buttons for programs that answer, in the empty preview
    const PREVIEW_DEVICES = {
        responsive: { icon: 'fit', label: () => tr('codeStudio.previewFit', 'As wide as the panel') },
        mobile: { icon: 'phone', label: () => tr('codeStudio.previewPhone', 'Phone') },
        tablet: { icon: 'tablet', label: () => tr('codeStudio.previewTabletDevice', 'Tablet') },
        desktop: { icon: 'desktop', label: () => tr('codeStudio.previewDesktop', 'Large screen') }
    };

    function previewPart(selector) {
        const preview = state && state.htmlPreview;
        return preview && preview.pane ? preview.pane.querySelector(selector) : null;
    }

    function mountPreviewView(host) {
        const preview = previewState();
        host.dataset.htmlPreview = '';
        buildPreviewPane(host);
        host.querySelector('.cs-hp-bar').prepend(createPreviewSourceButton());
        renderPreviewSource();
        updatePreviewChrome();
        if (preview.path) navigatePreview();
        else setPreviewStatus('empty');
        if (!preview.opening) previewFollowActiveTab();
        return {
            update() {
                updatePreviewChrome();
                if (!preview.opening) previewFollowActiveTab();
            },
            focus: () => (previewSourceId() === 'page' ? host.querySelector('[data-hp-address]').focus() : callPreviewSource(previewSourceId(), 'focus')),
            actions: () => {
                const source = previewSourceId();
                const page = source === 'page';
                return [{
                    id: 'external', icon: 'external', title: tr('codeStudio.previewOpenExternal', 'Open in new browser tab'),
                    disabled: page ? !previewState().path : !callPreviewSource(source, 'canOpenOutside', true), run: () => (page ? openPreviewInBrowserTab() : callPreviewSource(source, 'openOutside'))
                }];
            },
            dispose() {
                preview.navigation += 1;
                preview.pane = null;
                clearTimeout(preview.consoleTimer);
                if (preview.observer) preview.observer.disconnect();
            }
        };
    }

    function buildPreviewPane(pane) {
        const preview = previewState();
        const consoleId = 'cs-hp-console-' + String(state.windowId).replace(/[^A-Za-z0-9_-]/g, '');
        const text = (key, fallback) => esc(tr(key, fallback));
        pane.innerHTML = `
            <div class="cs-hp-bar">
                <button type="button" class="cs-iconbtn" data-hp-action="reload" aria-label="${text('codeStudio.previewReload', 'Reload preview')}" title="${text('codeStudio.previewReload', 'Reload preview')}">${csIcon('refresh', 15)}</button>
                <form class="cs-field cs-hp-address" data-hp-address-form>
                    <input type="text" data-hp-address spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="index.html" aria-label="${text('codeStudio.previewAddress', 'Preview address (path inside the workspace)')}">
                    <button type="button" class="cs-iconbtn is-small" data-hp-action="pin" aria-pressed="false" aria-label="${text('codeStudio.previewPin', 'Keep showing this file')}">${csIcon('pin', 13)}</button>
                </form>
                <button type="button" class="cs-iconbtn" data-hp-action="device" aria-haspopup="menu"></button>
                <button type="button" class="cs-iconbtn cs-hp-console-button" data-hp-action="console" aria-expanded="false" aria-controls="${consoleId}" title="${text('codeStudio.previewConsole', 'Console')}"><span class="cs-hp-console-icon"></span><span class="cs-count" data-hp-console-count hidden>0</span></button>
            </div>
            <div class="cs-hp-stage" data-hp-stage data-viewport="${esc(preview.viewport)}" data-status="empty" aria-busy="false">
                <div class="cs-hp-device" data-hp-device>
                    <iframe class="cs-hp-frame" data-hp-frame sandbox="${PREVIEW_SANDBOX}" referrerpolicy="no-referrer" title="${text('codeStudio.previewTitle', 'Preview')}"></iframe>
                </div>
                <div class="cs-hp-loading" role="status"><span class="cs-loader" aria-hidden="true"></span><span class="cs-sr" data-hp-loading-text></span></div>
                <div class="cs-empty cs-hp-card" data-hp-card hidden></div>
                <div class="cs-hp-float">
                    <div class="cs-hp-hint" data-hp-dirty role="status" hidden>
                        <span>${text('codeStudio.previewSaved', 'Shows the saved version')}</span><button type="button" class="cs-btn is-small" data-hp-action="save">${text('codeStudio.save', 'Save')}</button>
                    </div>
                    <div class="cs-hp-size" data-hp-device-label hidden></div>
                </div>
            </div>
            <section class="cs-hp-console" id="${consoleId}" data-hp-console hidden aria-label="${text('codeStudio.previewConsole', 'Console')}">
                <div class="cs-hp-console-head">
                    <span class="cs-row-label">${text('codeStudio.previewConsole', 'Console')}</span>
                    <button type="button" class="cs-btn is-ghost is-small" data-hp-action="ask">${csIcon('spark', 14)}${text('codeStudio.previewAsk', 'Ask Aura')}</button>
                    <button type="button" class="cs-btn is-ghost is-small" data-hp-action="clear-console">${text('codeStudio.previewClear', 'Clear')}</button>
                    <button type="button" class="cs-iconbtn is-small" data-hp-action="close-console" aria-label="${text('desktop.close', 'Close')}" title="${text('desktop.close', 'Close')}">${csIcon('x', 14)}</button>
                </div>
                <ol class="cs-hp-console-list cs-scroll" data-hp-console-list></ol>
                <p class="cs-hp-console-empty" data-hp-console-empty>${text('codeStudio.previewConsoleEmpty', 'No errors reported by this page.')}</p>
            </section>`;
        preview.pane = pane;
        wirePreviewPane(pane);
    }

    function wirePreviewPane(pane) {
        const preview = previewState();
        pane.addEventListener('click', bind(event => {
            const control = event.target.closest('[data-hp-action]');
            if (control && !control.disabled) runPreviewAction(control.dataset.hpAction, control);
        }));
        const input = pane.querySelector('[data-hp-address]');
        pane.querySelector('[data-hp-address-form]').addEventListener('submit', bind(event => {
            event.preventDefault();
            navigatePreviewAddress(input.value);
        }));
        input.addEventListener('input', () => markPreviewAddress(false));
        input.addEventListener('focus', () => input.select());
        input.addEventListener('blur', bind(() => requestAnimationFrame(bind(showPreviewAddress))));
        input.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || input.value === previewAddressText()) return;
            event.preventDefault();
            event.stopPropagation();
            input.value = previewAddressText();
            markPreviewAddress(false);
            input.select();
        }));
        pane.querySelector('[data-hp-console]').addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            togglePreviewConsole(false);
        }));
        pane.querySelector('[data-hp-frame]').addEventListener('load', bind(previewArrived));
        if (preview.observer) preview.observer.disconnect();
        const observer = new ResizeObserver(bind(() => {
            applyPreviewViewport();
            showPreviewAddress();
        }));
        observer.observe(pane.querySelector('[data-hp-stage]'));
        preview.observer = observer;
        registerDisposer(() => observer.disconnect());
        if (!preview.messageWired) {
            preview.messageWired = true;
            const onMessage = bind(event => handlePreviewMessage(event));
            window.addEventListener('message', onMessage);
            registerDisposer(() => window.removeEventListener('message', onMessage));
        }
    }

    function runPreviewAction(action, control) {
        const preview = previewState();
        const run = {
            reload: navigatePreview,
            pin: togglePreviewPin,
            device: () => openPreviewDeviceMenu(control),
            console: () => togglePreviewConsole(!preview.consoleOpen),
            'close-console': () => togglePreviewConsole(false),
            'clear-console': () => {
                preview.console = [];
                renderPreviewConsole();
            },
            ask: askAuraAboutPreview,
            save: () => {
                const tab = previewUnsavedTab();
                if (tab) saveTabWithActions(state, tab);
            }
        }[action];
        if (run) run();
    }

    /* ---- Address row ---- */

    function updatePreviewChrome() {
        const preview = previewState();
        if (!preview.pane || !preview.pane.isConnected) return;
        const input = previewPart('[data-hp-address]');
        if (document.activeElement !== input) {
            input.value = previewAddressText();
            markPreviewAddress(false);
            showPreviewAddress();
        }
        const pin = previewPart('[data-hp-action="pin"]');
        setAttribute(pin, 'aria-pressed', String(preview.pinned));
        setAttribute(pin, 'title', preview.pinned ? tr('codeStudio.previewUnpin', 'Follow the active file') : tr('codeStudio.previewPin', 'Keep showing this file'));
        pin.classList.toggle('is-active', preview.pinned);
        pin.disabled = !preview.path;
        previewPart('[data-hp-action="reload"]').disabled = !preview.path;
        drawPreviewDeviceButton(previewPart('[data-hp-action="device"]'));
        renderPreviewConsole();
        syncPreviewDirtyHint();
        applyPreviewViewport();
        syncPreviewEyeButton();
        refreshHeads();
    }

    function markPreviewAddress(invalid) {
        const input = previewPart('[data-hp-address]');
        if (input) setAttribute(input, 'aria-invalid', invalid ? 'true' : null);
    }

    // The name of the file is at the end of a long path, so that end is what a narrow field shows.
    function showPreviewAddress() {
        const input = previewPart('[data-hp-address]');
        if (!input || document.activeElement === input) return;
        const cut = input.scrollWidth > input.clientWidth + 1;
        input.scrollLeft = cut ? input.scrollWidth : 0;
        input.toggleAttribute('data-cut', cut);
        setAttribute(input, 'title', cut ? input.value : null);
    }

    // The choice of the screen is the same for all sources of the preview. chosen() is called after it has changed.
    function drawPreviewDeviceButton(button) {
        const { viewport } = previewState();
        const device = PREVIEW_DEVICES[viewport];
        const label = tr('codeStudio.previewDevice', 'Screen: {{device}}', { device: device.label() });
        setIcon(button, device.icon, 15);
        setAttribute(button, 'title', label);
        setAttribute(button, 'aria-label', label);
        button.classList.toggle('is-active', viewport !== 'responsive');
    }

    function openPreviewDeviceMenu(button, chosen = () => {}) {
        const preview = previewState();
        const { VIEWPORTS } = previewModel();
        openMenu(button, () => PREVIEW_VIEWPORTS.map(id => ({
            type: 'radio', icon: PREVIEW_DEVICES[id].icon, label: PREVIEW_DEVICES[id].label(), checked: preview.viewport === id,
            detail: !VIEWPORTS[id] ? '' : VIEWPORTS[id].fill ? tr('codeStudio.previewPixels', '{{width}} px', { width: VIEWPORTS[id].width }) : `${VIEWPORTS[id].width} × ${VIEWPORTS[id].height}`,
            run: () => {
                setPreviewViewport(id);
                chosen();
            }
        })), { label: tr('codeStudio.previewViewport', 'Viewport') });
    }

    function setPreviewViewport(viewport) {
        const preview = previewState();
        if (!PREVIEW_VIEWPORTS.includes(viewport) || preview.viewport === viewport) return;
        preview.viewport = viewport;
        savePreviewPrefs();
        updatePreviewChrome();
    }

    /* ---- Stage ---- */

    function setPreviewStatus(status) {
        const preview = previewState();
        preview.status = status;
        const stage = previewPart('[data-hp-stage]');
        if (!stage || !stage.isConnected) return;
        // A reload leaves the page where it is; the arrow in the row turns until the new one is there.
        stage.dataset.status = status === 'loading' && preview.painted ? 'reloading' : status;
        setAttribute(stage, 'aria-busy', String(status === 'loading'));
        previewPart('[data-hp-action="reload"]').classList.toggle('is-busy', status === 'loading');
        setText(previewPart('[data-hp-loading-text]'), status === 'loading' ? tr('codeStudio.previewLoading', 'Loading preview…') : '');
        renderPreviewCard();
        applyPreviewViewport();
    }

    // Nothing to show yet, or no page: what is missing and the way on. A program that answers comes before a file to look for.
    function renderPreviewCard() {
        const preview = previewState();
        const card = previewPart('[data-hp-card]');
        const failed = preview.status === 'error';
        const ports = failed || !canWrite() ? [] : offeredPorts().slice(0, PREVIEW_PORTS_MOST);
        card.dataset.ports = ports.map(entry => entry.port).join(' ');
        card.hidden = !failed && preview.status !== 'empty';
        setAttribute(card, 'role', failed ? 'alert' : null);
        if (card.hidden) {
            card.replaceChildren();
            return;
        }
        card.innerHTML = `${csIcon(failed ? 'warning' : 'preview', 28)}<div class="cs-empty-title" data-hp-card-title></div><div class="cs-empty-hint" data-hp-card-text></div><div class="cs-empty-actions"></div>`;
        setText(card.querySelector('[data-hp-card-title]'), failed ? preview.errorTitle : ports.length ? portOfferText(ports[0]) : tr('codeStudio.previewEmptyTitle', 'Open an HTML file to preview it'));
        setText(card.querySelector('[data-hp-card-text]'), failed ? preview.errorDetail : tr('codeStudio.previewEmptyHint', 'HTML, HTM and SVG files open here and reload when you save.'));
        const actions = card.querySelector('.cs-empty-actions');
        const add = (label, run, primary) => {
            const button = studioButton('cs-btn' + (primary ? ' is-primary' : ''), run);
            button.textContent = label;
            actions.append(button);
        };
        const active = previewableActivePath();
        if (failed && preview.failure === 'disconnected') add(tr('codeStudio.workspaceReconnect', 'Reconnect'), () => workspaceReconnect(), true);
        else if (failed && preview.failure === 'workspace') add(tr('codeStudio.switchWorkspace', 'Switch Workspace…'), () => runCommand('workspace-switch'), true);
        else if (failed) add(tr('codeStudio.previewRetry', 'Try again'), () => navigatePreview(), true);
        ports.forEach(({ port }, index) => add(tr('codeStudio.previewShowPort', 'Show port {{port}}', { port }), () => openPort(port, { focus: true }), !index));
        if (active && active !== preview.path) add(tr('codeStudio.previewEmptyAction', 'Preview active file'), () => openPreview(active), !failed && !ports.length);
        else if (!failed) add(tr('codeStudio.previewFindFile', 'Find a file'), () => runCommand('go-to-file'), !ports.length);
    }

    on('ports', () => {
        const card = previewPart('[data-hp-card]');
        if (!card || card.hidden || previewState().status !== 'empty') return;
        const ports = canWrite() ? offeredPorts().slice(0, PREVIEW_PORTS_MOST).map(entry => entry.port).join(' ') : '';
        if (ports !== card.dataset.ports && !card.contains(document.activeElement)) renderPreviewCard();
    });

    function applyPreviewViewport() {
        if (!previewIsOpen()) return; // A hidden view has no size; it catches up when it is shown.
        const preview = state && state.htmlPreview;
        const stage = previewPart('[data-hp-stage]');
        if (stage && stage.isConnected) sizePreviewStage(stage, preview.status !== 'empty' && preview.status !== 'error');
    }

    // The stage of any source: .cs-hp-stage with .cs-hp-device and .cs-hp-size in it. filled: it shows a page.
    function sizePreviewStage(stage, filled) {
        const { viewport } = previewState();
        const device = stage.querySelector('.cs-hp-device');
        const label = stage.querySelector('.cs-hp-size');
        const size = previewModel().deviceSize(viewport, stage.clientWidth, stage.clientHeight, PREVIEW_DEVICE_INSET);
        stage.dataset.viewport = viewport;
        const measures = size ? { '--cs-hp-device-w': size.width + 'px', '--cs-hp-device-h': size.height + 'px', '--cs-hp-scale': String(size.scale) } : {};
        ['--cs-hp-device-w', '--cs-hp-device-h', '--cs-hp-scale'].forEach(name => {
            if (measures[name]) device.style.setProperty(name, measures[name]);
            else device.style.removeProperty(name);
        });
        label.hidden = !size || !filled;
        if (!label.hidden) {
            setText(label, tr('codeStudio.previewDeviceLabel', '{{width}} × {{height}} at {{scale}}%', { width: size.width, height: size.height, scale: Math.round(size.scale * 100) }));
        }
    }

    function syncPreviewDirtyHint() {
        const hint = previewPart('[data-hp-dirty]');
        if (hint) hint.hidden = !previewUnsavedTab();
    }

    /* ---- Console ---- */

    // A page can report an error with every frame it draws.
    function schedulePreviewConsole() {
        const preview = previewState();
        if (preview.consoleTimer) return;
        preview.consoleTimer = setTimeout(bind(() => {
            preview.consoleTimer = 0;
            renderPreviewConsole();
        }), PREVIEW_CONSOLE_DRAW_MS);
    }

    function renderPreviewConsole() {
        const preview = previewState();
        const model = previewModel();
        const box = previewPart('[data-hp-console]');
        if (!box || !model) return;
        const count = preview.console.reduce((sum, entry) => sum + (model.isErrorKind(entry.kind) ? entry.count || 1 : 0), 0);
        const badge = previewPart('[data-hp-console-count]');
        const button = previewPart('[data-hp-action="console"]');
        badge.hidden = count === 0;
        setText(badge, count > 99 ? '99+' : String(count));
        button.classList.toggle('has-errors', count > 0);
        setIcon(button.firstElementChild, count ? 'error' : 'terminal', 15);
        button.classList.toggle('is-active', preview.consoleOpen);
        setAttribute(button, 'aria-label', count === 1 ? tr('codeStudio.previewConsoleOne', 'Console: 1 error') : tr('codeStudio.previewConsoleCount', 'Console: {{count}} errors', { count }));
        setAttribute(button, 'aria-expanded', String(preview.consoleOpen));
        box.hidden = !preview.consoleOpen;
        if (!preview.consoleOpen) return;
        const empty = !preview.console.length;
        previewPart('[data-hp-console-empty]').hidden = !empty;
        previewPart('[data-hp-action="clear-console"]').disabled = empty;
        const ask = previewPart('[data-hp-action="ask"]');
        ask.disabled = empty || !canWrite();
        setAttribute(ask, 'title', canWrite() ? null : tr('codeStudio.auraReadOnly', 'The desktop is read-only. Aura is off here.'));
        const list = previewPart('[data-hp-console-list]');
        const atEnd = list.scrollHeight - list.clientHeight - list.scrollTop < 24;
        syncChildren(list, preview.console.map((entry, index) => ({ key: `${entry.kind}/${index}`, entry })), createPreviewMessage, updatePreviewMessage);
        if (atEnd) list.scrollTop = list.scrollHeight;
    }

    function createPreviewMessage({ entry }) {
        const row = document.createElement('li');
        row.className = 'cs-hp-console-entry';
        row.dataset.kind = entry.kind;
        row.innerHTML = '<pre></pre><span class="cs-count" hidden></span><time></time>';
        return row;
    }

    function updatePreviewMessage(row, { entry }) {
        const count = row.querySelector('.cs-count');
        setText(row.querySelector('pre'), entry.text);
        count.hidden = !(entry.count > 1);
        setText(count, entry.count > 999 ? '999+' : String(entry.count || 1));
        setText(row.querySelector('time'), new Date(entry.at).toLocaleTimeString());
    }

    function togglePreviewConsole(open) {
        previewState().consoleOpen = open;
        renderPreviewConsole();
        previewPart(open ? '[data-hp-action="close-console"]' : '[data-hp-action="console"]').focus();
    }

    registerView({
        id: 'preview', dock: 'right', order: 20, icon: 'preview', shortcut: 'Ctrl+Shift+V',
        title: () => tr('codeStudio.previewTitle', 'Preview'),
        mount: mountPreviewView
    });
