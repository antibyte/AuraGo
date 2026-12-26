    // What the page of a port cannot do here, why that is so and what helps: the popover behind the info button and the line
    // above the page.
    //   openPortInfo(anchor, page)      page: a portPage(), or null for what is true for every port of the workspace
    //   sayPortLine(kind, text)         one line above the page: 'path' for a path that is none, 'note' for something the page was
    //                                   refused, 'limits' for the limits of this kind of preview, once in each browser
    //   clearPortLine(kind)
    //
    // The page itself can cause a note, so a note draws this line and nothing else, once in each picture of the screen.

    const PORT_LIMITS_KEY = 'aurago.codeStudio.portLimitsSaid';

    function sayPortLine(kind, text) {
        const page = portPage();
        if (page.line && page.line.kind === kind && page.line.text === text) return;
        page.line = { kind, text };
        drawPortLineSoon();
    }

    function clearPortLine(kind) {
        const page = portPage();
        if (!page.line || page.line.kind !== kind) return;
        page.line = null;
        drawPortLineSoon();
    }

    function drawPortLineSoon() {
        if (state.portLineTurn) return;
        state.portLineTurn = requestAnimationFrame(bind(() => {
            state.portLineTurn = 0;
            drawPortLine();
        }));
    }

    // Most people need this sentence once, and a page that needs none of it should not begin with a warning every day.
    function tellPortLimits(page) {
        if (page.mode !== 'path') {
            if (page.line && page.line.kind === 'limits') page.line = null; // It was true for the address before.
            return;
        }
        if (page.line) return;
        try {
            if (localStorage.getItem(PORT_LIMITS_KEY)) return;
            localStorage.setItem(PORT_LIMITS_KEY, '1');
        } catch (_) {
            return;
        }
        page.line = { kind: 'limits', text: tr('codeStudio.portLimitsLine', 'Logins, stored data and web workers do not work in this preview.') };
    }

    function drawPortLine() {
        const line = portLineNow(portPage());
        const host = portPagePart('.cs-port-line');
        if (!host) return;
        const input = portPagePart('[data-port-path]');
        const kind = line ? line.kind : '';
        setAttribute(input, 'aria-invalid', kind === 'path' ? 'true' : null);
        host.hidden = !line;
        const shown = line ? `${kind}|${line.text}` : '';
        if (host.dataset.shown === shown) return;
        host.dataset.shown = shown;
        host.dataset.kind = kind;
        setAttribute(host, 'role', !line ? null : kind === 'path' ? 'alert' : 'status');
        if (!line) {
            host.replaceChildren();
            return;
        }
        const sign = document.createElement('span');
        sign.className = 'cs-port-line-sign';
        sign.innerHTML = csIcon(kind === 'path' ? 'error' : kind === 'paused' ? 'pause' : 'info', 14);
        const text = document.createElement('span');
        text.className = 'cs-port-line-text';
        text.textContent = line.text;
        host.replaceChildren(sign, text);
        if (kind === 'path') return; // The field below shows what is wrong, and typing takes the line away.
        if (kind === 'limits') {
            const more = studioButton('cs-btn is-ghost is-small', () => openPortInfo(portPagePart('[data-port-action="info"]'), portPage()));
            more.dataset.portMore = '';
            more.textContent = tr('codeStudio.portMore', 'More');
            host.append(more);
        }
        if (kind === 'paused') {
            host.append(portContinueButton());
            return;
        }
        const close = studioButton('cs-iconbtn is-small', () => {
            clearPortLine(kind);
            portPagePart('[data-port-action="info"]').focus();
        });
        close.innerHTML = csIcon('close', 14);
        close.title = tr('desktop.close', 'Close');
        close.setAttribute('aria-label', close.title);
        host.append(close);
    }

    function openPortInfo(anchor, page) {
        return openPopover(anchor, (_body, handle) => portInfoContent(page, () => handle.close()), { label: tr('codeStudio.portInfo', 'How this page is shown'), className: 'cs-port-info' });
    }

    function portInfoContent(page, close) {
        const book = portBook();
        const mode = page && page.mode || book.mode;
        const limits = page && page.mode ? page.limits : PORTS.limitsOf(mode);
        const box = document.createElement('div');
        const add = (tag, className, text) => {
            if (!text) return null;
            const element = document.createElement(tag);
            element.className = className;
            element.textContent = text;
            box.append(element);
            return element;
        };
        box.className = 'cs-port-info-box';
        add('strong', 'cs-port-info-mode', runText(PORTS.modeText(mode)) || tr('codeStudio.portModeUnknown', 'Not known yet'));
        add('p', 'cs-port-info-reason', runText(PORTS.reasonText(book.reason)));
        const texts = limits.map(limit => runText(PORTS.limitText(limit))).filter(Boolean);
        if (texts.length) {
            const list = add('ul', 'cs-port-info-limits', ' ');
            list.replaceChildren(...texts.map(text => {
                const item = document.createElement('li');
                item.textContent = text;
                return item;
            }));
        }
        const way = PORTS.wayOut(book.reason);
        add('p', 'cs-port-info-way', { https: tr('codeStudio.portWayHttps', 'Open AuraGo over HTTPS.'), login: tr('codeStudio.portWayLogin', 'Switch on the login of AuraGo.') }[way]);
        const act = (id, icon, label, run) => {
            const button = studioButton('cs-btn is-small', () => {
                close();
                run();
            });
            button.dataset.portInfo = id;
            button.innerHTML = `${csIcon(icon, 14)}<span>${esc(label)}</span>`;
            box.append(button);
        };
        if (way === 'domain') act('domain', 'settings', tr('codeStudio.portWayDomain', 'Set up the preview domain'), () => openConfigPage('server', 'server.preview_domain'));
        // The frame may not open them: they would stop the whole desktop and could pass for one of its own.
        add('p', 'cs-port-info-dialogs', tr('codeStudio.portDialogs', 'Windows such as alert() and print() only come up in a tab of its own.'));
        if (page && page.port && canWrite()) {
            const { id, icon, label, run } = portTabStep(page.port, page.path);
            act(id, icon, label, run);
        }
        return box;
    }
