    // Opening the page of a port, and what can be done when that fails. For the other parts:
    //   openPort(port, { path, target, focus })   target: 'preview' (the dock, also without a word) or 'tab' (of the browser, only
    //                                      inside a click). path: where the page begins; without it a page that is open already
    //                                      just comes to the front as it is. focus: true puts the keyboard there. It says what
    //                                      went wrong and resolves with true or false
    //   copyPortAddress(port)              "localhost:8080" in the clipboard
    //
    // The address of a page carries a key: whoever has it can use the port until the login ends. It goes from the answer of the
    // server into the frame or the tab and nowhere else, not into a message, a title, the clipboard, a storage or the console.

    const PORT_PATIENCE_MS = 10000;      // for a program that has just been started
    const PORT_PATIENCE_STEP_MS = 400;
    const PORT_YOUNG_MS = 15000;

    async function openPort(port, { path, target = 'preview', focus = false } = {}) {
        const start = path === undefined ? undefined : PORTS.pagePath(path);
        const refused = !canWrite() ? tr('codeStudio.readOnlyReason', 'The desktop is read-only.') : !PORTS.isPort(port) ? codeText('port', 'invalid_port') : start === null ? portPathText() : '';
        if (refused) {
            flashStatus(refused, 4000);
            return false;
        }
        const book = portBook();
        if (book.offer && book.offer.port === port) {
            endPortOffer(book);
            renderStatus();
        }
        return target === 'tab' ? openPortTab(port, start || '/') : showPortPage(port, start, { focus });
    }

    // A program that was started a moment ago and does not listen yet.
    function portMayCome() {
        return !!state.runStarting || portRuns().some(run => runsNow() - Date.parse(run.started_at) < PORT_YOUNG_MS && !studioPorts().some(entry => (entry.run_id || entry.debug_session) === run.id));
    }

    // Asks for the address of a page. wanted() says whether anybody still waits for it, waits() is called while the program is
    // not there yet. Resolves with { url, sandbox, origin, mode, limits, expiresAt } or fails with an error for portTrouble().
    async function requestPortPage(port, path, { wanted = () => true, waits = () => {} } = {}) {
        const instance = state;
        const ask = requestsOf(instance);
        const until = Date.now() + PORT_PATIENCE_MS;
        let lost = false;
        for (;;) {
            try {
                return readPortPage(await ask(() => api(`${PORTS_PATH}/${port}/open`, { method: 'POST', body: JSON.stringify({ path }) })));
            } catch (err) {
                // Asked once more nothing is opened twice: every answer is only an address, and one that nobody uses runs out.
                const isLate = err.code === 'port_not_listening' && runWithInstance(instance, portMayCome);
                if (LOST.isLost(err) && !lost) lost = true;
                else if (!isLate || Date.now() > until || !wanted()) throw err;
            }
            waits();
            await new Promise(done => setTimeout(done, PORT_PATIENCE_STEP_MS));
        }
    }

    // An address that is not of the kind its mode promises is not used at all, also not in a tab.
    function readPortPage(answer) {
        const { url = '', mode = '', limits, expires_at: expires } = answer || {};
        const sandbox = PORTS.frameSandbox(mode, url, location.origin);
        if (sandbox === null) throw Object.assign(new Error(tr('codeStudio.portAddressRefused', 'AuraGo has sent an address that must not be shown here. The page stays closed.')), { code: 'port_address' });
        return { url, sandbox, mode, origin: mode === 'path' ? 'null' : new URL(url).origin, limits: Array.isArray(limits) ? limits.map(String) : PORTS.limitsOf(mode), expiresAt: Date.parse(expires) || 0 };
    }

    /* ---- A tab of the browser ---- */

    function portTabStep(port, path) { return { id: 'tab', icon: 'external', label: tr('codeStudio.portOwnTab', 'Open in its own tab'), run: () => openPort(port, { path, target: 'tab' }) }; }

    // The tab has to come from the click itself, or the browser takes it for a pop-up. So it is there before its address is.
    // Nobody is asked to allow pop-ups for AuraGo: the pages in its frames could then open windows too, without any click.
    async function openPortTab(port, path) {
        const instance = state;
        const tab = window.open('about:blank', '_blank');
        if (!tab) {
            showNotice({
                text: tr('codeStudio.portTabBlocked', 'The browser has blocked the new tab'), detail: tr('codeStudio.portTabByClick', 'With a click on the button it opens.'), tone: 'warning',
                actions: [portTabStep(port, path), { id: 'preview', icon: 'preview', label: tr('codeStudio.portPreview', 'Preview'), run: () => openPort(port, { path }) }]
            });
            return false;
        }
        tab.opener = null;
        drawWaitingTab(tab, port);
        try {
            const page = await requestPortPage(port, path, { wanted: () => !tab.closed });
            return !tab.closed && goWithoutReferrer(tab, new URL(page.url, location.origin).href);
        } catch (err) {
            tab.close();
            if (err.code !== 'workspace_changed' && isLiveInstance(instance)) runWithInstance(instance, () => sayPortClosed(port, path, err));
            return false;
        }
    }

    // The tab goes there by a link of its own, because that can keep to itself where it stands. With location.replace() the page
    // would learn the address of AuraGo from document.referrer. The link takes the place of the empty page in the history.
    function goWithoutReferrer(tab, address) {
        let link;
        try {
            link = tab.document.createElement('a');
        } catch (_) {
            return false; // Somebody has gone elsewhere in this tab meanwhile.
        }
        link.rel = 'noreferrer';
        link.href = address;
        link.click();
        return true;
    }

    function drawWaitingTab(tab, port) {
        try {
            const page = tab.document;
            page.title = ':' + port;
            page.documentElement.style.cssText = 'color-scheme:light dark;font:15px/1.5 system-ui,sans-serif';
            page.body.style.margin = '40px';
            page.body.textContent = tr('codeStudio.portOpening', 'Opening port {{port}}…', { port });
        } catch (_) { /* Then the tab stays empty for this moment. */ }
    }

    function sayPortClosed(port, path, err) {
        const { code, text } = portTrouble(err);
        showNotice({
            text: tr('codeStudio.portNotOpened', 'Port {{port}} was not opened', { port }), detail: text, tone: 'danger',
            actions: portSteps(PORTS.portErrorInfo(code).steps, port, () => openPort(port, { path, target: 'tab' }))
        });
        if (code !== 'unauthorized') followPorts(state.workspaceId, true);
    }

    /* ---- When it fails ---- */

    // { code, text } of an error of the server or of a code in a message. The text ends with what helps, where there is something.
    function portTrouble(err) {
        const code = typeof err === 'string' ? err : err.status === 401 ? 'unauthorized' : err.code || '';
        const { hint } = PORTS.portErrorInfo(code);
        return { code, text: [codeText('port', typeof err === 'string' || err.status === 401 ? code : err), runText(hint)].filter(Boolean).join(' ') };
    }

    // The run a port belongs to or has belonged to in this tab of the browser.
    function lastRunOfPort(port) {
        const now = runOfPort(portEntry(port));
        if (now) return now;
        const keys = rememberedPortOffers();
        return [...debuggedRuns(), ...studioRuns()].find(run => keys.includes(portOfferKey(state.workspaceId, run, port))) || null;
    }

    // The ways on as buttons { id, icon, label, run }, for the names portErrorInfo() gives. Without the program of the port only
    // retry() is left, which does again what has failed.
    function portSteps(wanted, port, retry, run = lastRunOfPort(port)) {
        const known = run && (run.debugged ? null : findRun(run.id));
        const debugged = run && run.debugged;
        const again = { id: 'retry', icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), run: retry };
        const steps = {
            retry: again,
            reopen: { ...again, id: 'reopen', label: tr('codeStudio.portReopen', 'Open again') },
            start: known && !RUNS.isActive(known) && canStartAgain(known) ? { id: 'start', icon: 'run', label: tr('codeStudio.startRun', 'Run'), run: () => startAgain(known) } : debugged && !RUNS.isActive(run) && debugged.can.restart ? { id: 'start', icon: 'debug', label: tr('codeStudio.debugAgain', 'Debug again'), run: () => debugged.restart() } : null,
            output: known ? { id: 'output', icon: 'terminal', label: tr('codeStudio.portOutput', 'View output'), run: () => showRun(known.id, { focus: true }) } : debugged ? { id: 'output', icon: 'debug-console', label: tr('codeStudio.portOutput', 'View output'), run: () => showView('debug-console', { focus: true }) } : null,
            'sign-in': { id: 'sign-in', icon: 'user', label: tr('codeStudio.signIn', 'Sign in'), run: openSignInPage }
        };
        // Once the program has started again, the page comes by itself.
        const found = wanted.filter(id => id !== 'retry' || !steps.start || !wanted.includes('start')).map(id => steps[id]).filter(Boolean);
        return found.length || !wanted.length ? found : [again];
    }

    function copyPortAddress(port) { writeClipboardText('localhost:' + port).then(bind(copied => flashClipboard(copied))); }
