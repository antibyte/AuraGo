    // The ports the programs of a workspace listen on. The list belongs to the workspace, like the runs, so there is one for all
    // windows. port-model.js decides what it means, port-open.js opens a page. For the other parts:
    //   studioPorts()           { port, addresses, pid, process, run_id, debug_session } of GET /ports by number, as far as known
    //   runOfPort(entry)        the run behind it, or what is debugged in the form of a run, see debug-ports.js
    //   portsOfRun(runId)       the numbers of the ports of a run that are worth an offer, the one its output has named first,
    //                           [] while there is none. Databases and the ports of debuggers are not among them
    //   notePortsIn(run, bytes) a run has written this: an address in it means that its port is there at any moment. Or text
    //   event 'ports'           the list or what is known about it has changed. { ports }
    //
    // Nobody tells when a port opens, so the server is asked, but only while somebody would see the answer: a program runs, the
    // view "ports" is open or the page of a port is shown, and never while the page of the browser is hidden.

    const PORTS = window.CodeStudioPorts;
    const PORTS_PATH = '/api/code-studio/ports';
    const PORT_OFFER_MS = 12000;
    const PORT_OFFERS_KEY = 'aurago.codeStudio.portsOffered';
    const PORT_OFFERS_MAX = 128;
    const PORT_OUTPUT_MAX = 1 << 20;     // An address stands at the beginning of the output. What comes later is the log.
    const PORT_OUTPUT_PART = 1 << 16;
    const PORT_OUTPUT_TAIL = 80;         // for an address that is cut in two
    const PORT_NAMES_MAX = 64;
    const portBooks = new Map();         // The id of the workspace and its ports

    // known: ports is what the server has said. rests: asking again would only bring the same answer. since: something started.
    // output: what the runs have written, by id: { bytes, tail, named: the ports in it }. turn: grows when an answer on its way
    // has become wrong. askedAt: when the question was sent that ports is the answer to.
    function portBook(id = state.workspaceId) {
        if (!portBooks.has(id)) {
            portBooks.set(id, { ports: [], mode: '', reason: '', known: false, trouble: null, rests: false, loading: false, again: false, turn: 0, askedAt: 0, readAt: 0, since: 0, failures: 0, timer: 0, offer: null, output: new Map() });
        }
        return portBooks.get(id);
    }

    function studioPorts() { return portBook().ports; }

    function portEntry(port) { return studioPorts().find(entry => entry.port === port) || null; }

    function runOfPort(entry) { return !entry ? null : entry.run_id ? findRun(entry.run_id) : debuggedRun(entry.debug_session); }

    // The program behind a port as people know it.
    function portProgram(entry) {
        const run = runOfPort(entry);
        return run ? shownName(run.name) : entry.process || tr('codeStudio.portUnknown', 'Unknown program');
    }

    function namedPorts(run) { return portBook().output.has(run.id) ? portBook().output.get(run.id).named : new Set(); }

    function offeredEntries(run) {
        const named = namedPorts(run);
        return PORTS.offeredFirst(studioPorts().filter(entry => (entry.run_id || entry.debug_session) === run.id && PORTS.isOffered(entry, run, named)), named);
    }

    function portsOfRun(runId) {
        const run = findRun(runId);
        return run ? offeredEntries(run).map(entry => entry.port) : [];
    }

    // Of all programs, the one that was started last first.
    function offeredPorts() { return portRuns().flatMap(offeredEntries); }

    /* ---- Asking ---- */

    function portsAreShown() { return viewIsVisible('ports') || portPageIsShown(); }

    function portsAreWanted(id) {
        const windows = document.hidden ? [] : windowsOnWorkspace(id).filter(window => window.booted);
        return windows.length > 0 && (portRuns(id).length > 0 || windows.some(window => runWithInstance(window, portsAreShown)));
    }

    // Asks when it is time, or at once. Called whenever something could have changed that.
    function followPorts(id = state.workspaceId, now = false) {
        const book = portBook(id);
        clearTimeout(book.timer);
        if (!portsAreWanted(id)) {
            // What nobody follows is soon wrong. A hidden page comes back, and its ports are most likely the same.
            if (!document.hidden && book.known) {
                Object.assign(book, { ports: [], known: false });
                offerNewPort(id, book); // What was said of a port ends with it.
                tellPorts(id);
            }
            return;
        }
        if (book.loading) {
            book.again = book.again || now;
            return;
        }
        if (book.rests) return;
        const wait = now ? 0 : PORTS.pollDelay({ now: Date.now(), since: book.since, failures: book.failures }) - (Date.now() - book.readAt);
        if (wait > 0) book.timer = setTimeout(() => followPorts(id, true), wait);
        else askForPorts(id, book);
    }

    async function askForPorts(id, book) {
        const instance = windowsOnWorkspace(id).find(window => window.booted);
        const { turn } = book;
        const askedAt = performance.now();
        Object.assign(book, { loading: true, again: false });
        const answer = await requestsOf(instance)(() => api(PORTS_PATH)).catch(err => err);
        Object.assign(book, { loading: false, readAt: Date.now() });
        if (portBooks.get(id) !== book) return;
        // The window that was asking has left, or a program has ended since.
        if (turn !== book.turn || answer && answer.code === 'workspace_changed') {
            followPorts(id, true);
            return;
        }
        if (answer instanceof Error) portsAreUnknown(id, book, answer);
        else takePorts(id, book, answer || {}, askedAt);
        checkPortPages(id);
        followPorts(id, book.again);
    }

    function takePorts(id, book, answer, askedAt) {
        const ports = PORTS.readPorts(answer.ports);
        const next = { mode: String(answer.mode || ''), reason: String(answer.mode_reason || '') };
        const changed = !book.known || !!book.trouble || PORTS.diffPorts(book.ports, ports).changed || next.mode !== book.mode || next.reason !== book.reason;
        Object.assign(book, next, { ports, known: true, trouble: null, failures: 0, askedAt });
        if (offerNewPort(id, book) || changed) tellPorts(id);
    }

    // The list stays as it was, and the view says why it is old.
    function portsAreUnknown(id, book, err) {
        const said = portsTrouble(book);
        Object.assign(book, { trouble: err, failures: book.failures + 1, rests: err.status === 401 || err.code === 'ports_unsupported' });
        if (portsTrouble(book) !== said) tellPorts(id);
    }

    // Why the list may be old or empty, '' when it is right.
    function portsTrouble(book = portBook()) { return book.trouble ? codeText('port', book.trouble) : ''; }

    function tellPorts(id) {
        windowsOnWorkspace(id).forEach(instance => runWithInstance(instance, () => emit('ports', { ports: studioPorts() })));
    }

    function checkPortPages(id) {
        windowsOnWorkspace(id).filter(instance => instance.booted).forEach(instance => runWithInstance(instance, checkPortPage));
    }

    /* ---- When to look ---- */

    // For the views that show something of it, when they come and go.
    function portsShownChanged() {
        const shown = portsAreShown();
        if (!!state.portsShown === shown) return;
        state.portsShown = shown;
        followPorts(state.workspaceId, shown);
    }

    // The page is back in front, the connection is back, or the rules or the login have changed.
    function lookForAllPorts() {
        new Set(Array.from(instances.values()).filter(instance => instance.booted).map(instance => instance.workspaceId)).forEach(id => {
            const book = portBook(id);
            if (!book.trouble || book.trouble.code !== 'ports_unsupported') book.rests = false;
            followPorts(id, true);
            checkPortPages(id);
        });
    }

    document.addEventListener('visibilitychange', lookForAllPorts);
    window.addEventListener('online', lookForAllPorts);
    // The windows learn from the same event whether they are read-only, so their turn comes first.
    document.addEventListener('aurago:desktop-policy', () => setTimeout(lookForAllPorts));

    on('workspace', () => {
        portBooks.forEach((book, id) => {
            if (windowsOnWorkspace(id).length) return;
            clearTimeout(book.timer);
            endPortOffer(book);
            portBooks.delete(id);
        });
        portBook().rests = false;
        emit('ports', { ports: studioPorts() }); // what other windows know already
        followPorts();
    });
    on('layout', portsShownChanged);
    on('runs', () => {
        followPorts();
        checkPortPage();
    });

    on('run-start', ({ run }) => {
        if (!run) return;
        portBook().since = Date.now();
        followPorts(state.workspaceId, true);
    });

    // Its ports have ended with it. Nobody has to be asked for that.
    on('run-exit', ({ run }) => { if (run) forgetPortsOf(run.id, entry => entry.run_id === run.id); });

    function forgetPortsOf(id, isItsOwn) {
        const book = portBook();
        const ports = book.ports.filter(entry => !isItsOwn(entry));
        book.turn += 1;
        book.output.delete(id);
        if (ports.length === book.ports.length && !book.offer) return;
        Object.assign(book, { ports, askedAt: performance.now() });
        offerNewPort(state.workspaceId, book);
        tellPorts(state.workspaceId);
        checkPortPages(state.workspaceId);
    }

    function notePortsIn(run, bytes) {
        const id = state.workspaceId;
        const book = portBook();
        let read = book.output.get(run.id);
        if (!read) book.output.set(run.id, read = { bytes: 0, tail: '', named: new Set(), decoder: new TextDecoder() });
        if (read.bytes > PORT_OUTPUT_MAX || read.named.size > PORT_NAMES_MAX) return;
        read.bytes += bytes.length;
        const text = read.tail + (typeof bytes === 'string' ? bytes.slice(0, PORT_OUTPUT_PART) : read.decoder.decode(bytes.subarray(0, PORT_OUTPUT_PART), { stream: true }));
        read.tail = text.slice(-PORT_OUTPUT_TAIL);
        const named = PORTS.portsIn(text).filter(port => !read.named.has(port));
        if (!named.length) return;
        named.forEach(port => read.named.add(port));
        if (!RUNS.isActive(run.debugged ? run : findRun(run.id))) return;
        if (named.every(portEntry)) {
            if (offerNewPort(id, book)) tellPorts(id);
            return;
        }
        book.since = Date.now();
        followPorts(id, Date.now() - book.readAt > 250);
    }

    /* ---- The offer ---- */

    // Once for each entry and port in this tab of the browser, as one sentence in the status bar. The memory holds no address.
    function rememberedPortOffers() {
        try {
            const keys = JSON.parse(sessionStorage.getItem(PORT_OFFERS_KEY) || '[]');
            return Array.isArray(keys) ? keys : [];
        } catch (_) {
            return [];
        }
    }

    // Keeps the keys and answers with those that were not known.
    function rememberPortOffers(keys) {
        const known = rememberedPortOffers();
        const fresh = keys.filter(key => !known.includes(key));
        if (!fresh.length) return fresh;
        try {
            sessionStorage.setItem(PORT_OFFERS_KEY, JSON.stringify([...known, ...fresh].slice(-PORT_OFFERS_MAX)));
            return fresh;
        } catch (_) {
            return []; // Without a memory it would be said again and again.
        }
    }

    function portOfferKey(id, run, port) { return [id, run.entry || run.name, port].join('|'); }

    // Answers whether the offer has changed.
    function offerNewPort(id, book) {
        const instance = windowsOnWorkspace(id).find(window => window.booted);
        if (!instance) return false;
        return runWithInstance(instance, () => {
            const before = book.offer;
            const offered = offeredPorts();
            const keyOf = entry => portOfferKey(id, runOfPort(entry), entry.port);
            if (before && !offered.some(entry => entry.port === before.port && runOfPort(entry).id === before.run)) endPortOffer(book);
            const fresh = rememberPortOffers(offered.map(keyOf));
            const entry = offered.find(item => fresh.includes(keyOf(item)) && isWorthSaying(item));
            if (entry) makePortOffer(id, book, entry);
            return book.offer !== before;
        });
    }

    // What opens by itself, or never should, needs no word. A second port the output does not mention is for the program itself.
    function isWorthSaying(entry) {
        const run = runOfPort(entry);
        const named = namedPorts(run);
        const settings = entryOfRun(run);
        return !(settings && ['open', 'never'].includes(settings.preview)) && (!named.size || named.has(entry.port));
    }

    function makePortOffer(id, book, entry) {
        endPortOffer(book);
        const offer = { port: entry.port, run: runOfPort(entry).id, text: portOfferText(entry), timer: 0 };
        offer.timer = setTimeout(() => {
            if (book.offer !== offer) return;
            endPortOffer(book);
            windowsOnWorkspace(id).forEach(window => runWithInstance(window, () => renderStatus()));
        }, PORT_OFFER_MS);
        book.offer = offer;
        flashStatus(offer.text, PORT_OFFER_MS); // read out; to be seen it is in the item below, and only there
    }

    function portOfferText(entry) { return tr('codeStudio.portOffer', '{{name}} answers on port {{port}}', { name: portProgram(entry), port: entry.port }); }

    function endPortOffer(book) {
        const { offer } = book;
        if (!offer) return;
        clearTimeout(offer.timer);
        book.offer = null;
        instances.forEach(instance => { if (instance.statusMessage === offer.text) instance.statusMessage = ''; });
    }

    // After the offer the number stays for as long as the port is there.
    registerStatusItem({
        id: 'ports', side: 'left', order: 36,
        render() {
            const { offer } = portBook();
            const ports = offeredPorts();
            if (!ports.length) return null;
            // Where there is no room for the whole sentence, this one is left.
            const brief = port => (canWrite() ? tr('codeStudio.portOpenBrief', 'Open :{{port}}', { port }) : ':' + port);
            const first = offer && portEntry(offer.port) || ports[0];
            const many = !offer && ports.length > 1;
            const open = canWrite() ? tr('codeStudio.portShow', 'Show it in the preview') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
            return {
                icon: 'ports', tone: 'success', text: offer ? offer.text : `:${first.port}${many ? ` +${ports.length - 1}` : ''}`, short: offer ? brief(first.port) : ':' + first.port, menu: many,
                title: many ? tr('codeStudio.portChoose', 'Choose a port') : offer ? open : `${portOfferText(first)}\n${open}`, className: 'cs-status-ports', dataset: { statusPorts: ports.map(entry => entry.port).join(' ') },
                run: many ? element => openMenu(element, portMenu, { label: tr('codeStudio.portsShow', 'Ports') }) : canWrite() ? () => openPort(first.port) : null
            };
        }
    });

    function portMenu() {
        return offeredPorts().map(entry => ({
            icon: 'preview', label: ':' + entry.port, detail: portProgram(entry), disabled: !canWrite(), reason: tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), run: () => openPort(entry.port)
        }));
    }

    on('ports', () => renderStatus());
