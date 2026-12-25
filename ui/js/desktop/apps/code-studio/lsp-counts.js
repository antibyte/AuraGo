    // "3 references" above a function or a type; a click opens them. Only what is on screen is asked, at most two at the same
    // time in all windows together, and what leaves the screen or is edited is taken back.
    //
    // The rows are there as soon as the symbols are known and a server is on its way, also while the number is not known
    // yet, so that the code never moves when an answer comes. They stay until the file is opened again, also when the server
    // fails later; only a desktop that becomes read-only takes them away, because it has no servers at all. A number belongs to the name of its symbol and is asked again after something was saved: here, in another
    // file or on the disk. After two timeouts in a row nothing is asked until then. Setting: referenceCounts.

    const COUNTS_MODEL = window.CodeStudioCountsModel;
    const COUNT_PAUSE_MS = 250;
    const COUNT_TIMEOUT_MS = 10000;
    const COUNT_PLACES_KEPT = 200;      // of one name
    // A server that is refused right after a file was opened takes its empty rows with it: nobody has read far yet.
    const COUNT_REFUSED_MS = 1500;
    const countJobs = new Set(); // { instance, tab, path, key, doc, ask } in all windows

    // tab.counts: { path, reserved, since, off, known: Map(key => { count, places, old }) }. off: there were no servers at all.
    function tabCounts(tab) {
        if (!tab.counts || tab.counts.path !== tab.path) tab.counts = { path: tab.path, reserved: false, since: 0, off: false, known: new Map() };
        return tab.counts;
    }

    function countLanguage(tab) {
        return isSourceTab(tab) && !tab.problem && LSP_PROTOCOL && editorSettings().referenceCounts ? LSP_PROTOCOL.languageForPath(tab.path) || '' : '';
    }

    function countsPossible(language) {
        return ['starting', 'disconnected'].includes(lspClientState(language)) || lspSupports(language, 'referencesProvider');
    }

    // By language, per window: { timeouts }.
    function countTrouble(instance, language) {
        const table = instance.countTrouble || (instance.countTrouble = {});
        return table[language] || (table[language] = { timeouts: 0 });
    }

    registerLensProvider('references', {
        order: 10,
        provide(tab, symbols) {
            const counts = tabCounts(tab);
            if (!counts.reserved || !countLanguage(tab)) return [];
            return COUNTS_MODEL.countedSymbols(symbols).map(({ key, symbol }) => {
                const { count } = counts.known.get(key) || {};
                return { line: symbol.line, items: typeof count === 'number' ? [countItem(tab, symbol.name, count)] : [] };
            });
        }
    });

    function countItem(tab, name, count) {
        if (!count) return { text: tr('codeStudio.lensNoReferences', 'No references'), title: tr('codeStudio.lensNoReferencesTitle', 'Nothing in the project uses {{name}}', { name }) };
        return {
            text: countedText('codeStudio.lensReferences', ['1 reference', '{{count}} references', '{{count}} references'], count, 0),
            title: tr('codeStudio.lensReferencesTitle', 'Show who uses {{name}}', { name }),
            run: ({ view, line }) => showCountedReferences(tab, view, line, name)
        };
    }

    // The line comes from the click: the row has moved with the text since it was drawn.
    function showCountedReferences(tab, view, line, name) {
        const symbol = symbolsOfTab(tab).find(entry => entry.line === line && entry.name === name);
        const column = symbol ? symbol.column : Math.max(1, view.state.doc.line(line).text.indexOf(name) + 1);
        return lspActFindReferences(view, { name, line, column });
    }

    /* ---- When ---- */

    function planCounts(delay = COUNT_PAUSE_MS) {
        clearTimeout(state.countTimer);
        state.countTimer = setTimeout(bind(askCounts), delay);
    }

    // The lines that somebody can see, without the ones that are only drawn.
    function screenOf(view) {
        const { top, bottom } = view.scrollDOM.getBoundingClientRect();
        if (bottom <= top) return null;
        const lineAt = y => view.state.doc.lineAt(view.lineBlockAtHeight(y - view.documentTop).from).number;
        return [lineAt(top + 1), lineAt(bottom - 1)];
    }

    // Everything that is missing on screen: [{ tab, language, key, symbol, doc }]
    function wantedCounts() {
        return state.openTabs.filter(tab => tabCounts(tab).reserved && tabIsShown(tab)).flatMap(tab => {
            const language = countLanguage(tab);
            if (!language || !lspSupports(language, 'referencesProvider') || COUNTS_MODEL.isPaused(countTrouble(state, language).timeouts)) return [];
            const { known } = tabCounts(tab);
            const screens = editorViewsOf(tab).map(screenOf).filter(Boolean);
            return COUNTS_MODEL.onScreen(COUNTS_MODEL.countedSymbols(symbolsOfTab(tab)), screens).filter(({ key }) => !known.has(key) || known.get(key).old).map(entry => ({ ...entry, tab, language, doc: tabDoc(tab) }));
        });
    }

    function askCounts() {
        const instance = state;
        const wanted = wantedCounts();
        const same = (job, entry) => job.tab === entry.tab && job.path === entry.tab.path && job.key === entry.key && job.doc === entry.doc;
        countJobs.forEach(job => { if (job.instance === instance && !wanted.some(entry => same(job, entry))) endCountJob(job, true); });
        wanted.filter(entry => ![...countJobs].some(job => same(job, entry))).slice(0, Math.max(0, COUNTS_MODEL.SLOTS - countJobs.size)).forEach(entry => askCount(instance, entry));
    }

    function endCountJob(job, abort) {
        countJobs.delete(job);
        if (abort) job.ask.abort();
    }

    async function askCount(instance, { tab, language, key, symbol, doc }) {
        const { path } = tab;
        const job = { instance, tab, path, key, doc, ask: new AbortController() };
        countJobs.add(job);
        let answer = null;
        let failure = null;
        try {
            answer = await lspRequest(language, 'textDocument/references', {
                textDocument: { uri: LSP_PROTOCOL.uriForPath(path) }, position: { line: symbol.line - 1, character: symbol.column - 1 }, context: { includeDeclaration: false }
            }, { timeoutMs: COUNT_TIMEOUT_MS, signal: job.ask.signal });
        } catch (err) {
            failure = err;
        }
        const mine = countJobs.has(job);
        endCountJob(job);
        if (mine && isLiveInstance(instance)) runWithInstance(instance, () => takeCount(job, language, answer, failure));
        // The next one, in this window or in another that has waited for the place.
        instances.forEach(other => runWithInstance(other, askCounts));
    }

    function takeCount({ instance, tab, path, key, doc }, language, answer, failure) {
        if (!state.openTabs.includes(tab) || tab.path !== path || tabDoc(tab) !== doc) return;
        const late = !!failure && failure.message === 'timeout';
        if (late || !failure) countTrouble(instance, language).timeouts = COUNTS_MODEL.afterAnswer(countTrouble(instance, language).timeouts, late);
        const { known } = tabCounts(tab);
        if (failure) {
            // A number that is there stays; one that is not there is not asked for again before something was saved.
            if (!late && !['disconnected', 'unavailable'].includes(failure.message)) known.set(key, { ...(known.get(key) || { count: null }), old: false });
            return;
        }
        // The places are for the tests, see tests-editor.js.
        const places = (Array.isArray(answer) ? answer : []).slice(0, COUNT_PLACES_KEPT).map(place => ({ path: place && place.uri ? LSP_PROTOCOL.pathForUri(place.uri) : '', line: place && place.range ? place.range.start.line + 1 : 0 })).filter(({ path, line }) => path && line);
        known.set(key, { count: COUNTS_MODEL.countPlaces(answer, uri => LSP_PROTOCOL.pathForUri(uri)), places, old: false });
        drawCounts(tab);
    }

    // Several answers come close together.
    function drawCounts(tab) {
        if (tab.countDraw) return;
        tab.countDraw = setTimeout(bind(() => {
            tab.countDraw = 0;
            refreshLenses(tab);
        }), 40);
    }

    // Something was saved: every number may be another one now, also those of the other files. They stay until the answer comes.
    function renewCounts() {
        state.countTrouble = {};
        state.openTabs.forEach(tab => { if (tab.counts) tab.counts.known.forEach(entry => { entry.old = true; }); });
        planCounts();
    }

    /* ---- Events ---- */

    // Rows come and go only here. The lenses are drawn after this.
    function reserveCounts(tab) {
        const counts = tabCounts(tab);
        const language = countLanguage(tab);
        const before = counts.reserved;
        Object.assign(counts, { reserved: !!language && countsPossible(language), since: Date.now(), off: !lspAvailable(state, state.cmModule) });
        return before !== counts.reserved;
    }

    registerEditorExtension('counts', {
        create: (tab, cm) => cm.ViewPlugin.define(view => {
            const plan = bind(() => { if (tabCounts(tab).reserved) planCounts(); });
            const redraw = bind(() => { if (tabCounts(tab).reserved && view.dom.isConnected) refreshLenses(tab); });
            view.scrollDOM.addEventListener('scroll', plan, { passive: true });
            return {
                update(update) {
                    if (update.geometryChanged) plan();
                    // Other lines stand in the place of the old ones, after a paste or a change on the disk: a row may stand
                    // above the wrong one. This comes before the browser paints. A letter in a name does not count.
                    if (update.docChanged && view === tab.view && MARKS.lineSteps(update.changes, update.startState.doc).some(step => step.added && step.last > step.first)) requestAnimationFrame(redraw);
                },
                destroy: () => view.scrollDOM.removeEventListener('scroll', plan)
            };
        })
    });

    on('editor-mount', ({ tab }) => {
        if (reserveCounts(tab)) refreshLenses(tab);
        planCounts();
    });
    on('symbols', ({ tab }) => {
        refreshLenses(tab);
        planCounts();
    });
    on('file-change', ({ tab }) => { if (tabCounts(tab).reserved) planCounts(400); });
    on('file-save', renewCounts);
    on('lsp', () => {
        state.openTabs.filter(tab => editorViewsOf(tab).length).forEach(tab => {
            const counts = tabCounts(tab);
            const language = countLanguage(tab);
            if (!language || counts.reserved === countsPossible(language)) return;
            const refused = counts.reserved && Date.now() - counts.since < COUNT_REFUSED_MS;
            if ((refused || counts.off || !lspAvailable(state, state.cmModule)) && reserveCounts(tab)) refreshLenses(tab);
        });
        planCounts();
    });
    on('settings', ({ source }) => {
        if (source !== 'editor') return;
        state.openTabs.filter(tab => editorViewsOf(tab).length && reserveCounts(tab)).forEach(tab => refreshLenses(tab));
        planCounts();
    });
