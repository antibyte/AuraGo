    // What the command search can find: files, commands, symbols, lines and Aura. The panel itself is in command-palette.js, the
    // ranking in palette-model.js. A row has
    //   key             the same row keeps its key while results arrive
    //   run(side)       side: open it next to the present file
    //   go              instead of run: puts this text into the field, the search stays open
    //   again           instead of run: reads and searches once more
    //   cut             a name with a folder: what is too long is cut in the middle
    //   sign, label, marks, detail, detailMarks, end, shortcut, title, indent      what is drawn
    //   off             why it cannot run now
    //   line            the line to show in the editor while the row is chosen
    // A group has id, label, rows, total (when there are more than the rows), best (its score), pending (isAgain: there was a list,
    // but nothing in it fits, so it is read once more), tail and empty: the sentence that is shown when it has no rows.

    const PALETTE_MODEL = window.CodeStudioPaletteModel;
    const PALETTE_QUERY = window.CodeStudioPaletteQuery;
    const RECENT_COMMANDS_KEY = 'aurago.codeStudio.recentCommands';
    const PALETTE_MODES = [
        ['commands', '>', () => tr('codeStudio.commands', 'Commands')], ['symbols', '@', () => tr('codeStudio.symbols', 'Symbols')],
        ['project', '#', () => tr('codeStudio.paletteProject', 'Project')], ['line', ':', () => tr('codeStudio.paletteLine', 'Line')]
    ];
    const PALETTE_ROWS = 200;
    const PALETTE_LONG_LIST = 10000; // from so many files on a search is done in slices of so many milliseconds
    const PALETTE_SLICE = 10;

    /* ---- Files ---- */

    function openFound(path, side, line, column) {
        const failed = bind(showOperationError);
        if (line && !side) return openSearchResult(path, line, column || 1).catch(failed);
        const opened = side ? openToSide(path) : openFile(path);
        return opened.then(bind(() => {
            const tab = activeTab();
            if (!tab || tab.path !== path) return; // Another file was opened in the meantime.
            if (line) jumpToLine(line, column || 1, false);
            else focusEditor();
        })).catch(failed);
    }

    // The words that stand in the name are marked there, the others in the folder.
    function fileRow(name, text, line, column) {
        const path = WORKSPACE_ROOT + '/' + name;
        const label = baseName(name);
        const folder = codeStudioDesktopPath(parentPath(path));
        const words = text.split(/\s+/).flatMap(word => word.split('/').map((part, i, parts) => ({ part, above: i < parts.length - 1 }))).filter(word => word.part);
        const inName = words.filter(word => !word.above && PALETTE_MODEL.marks(label, word.part).length);
        const marked = (value, list) => PALETTE_MODEL.marks(value, list.map(word => word.part).join(' '));
        return {
            key: 'file:' + name, cut: true, sign: fileBadge(name), label, marks: marked(label, inName), detail: folder, detailMarks: marked(folder, words.filter(word => !inName.includes(word))),
            title: name, end: line ? tr('codeStudio.lineNumber', 'Line {{line}}', { line }) : '', run: side => openFound(path, side, line, column)
        };
    }

    const recentNames = () => state.recentFiles.map(codeStudioDesktopPath);

    // Files that are open or were seen in the tree, but are missing in the list: new ones, or all while there is no list.
    function unlistedFiles() {
        const { names } = projectIndex();
        const seen = [...state.openTabs.filter(isSourceTab).map(tab => tab.path), ...state.recentFiles, ...knownFiles().map(file => file.path)];
        return Array.from(new Set(seen.map(codeStudioDesktopPath))).filter(name => name && !names.has(name));
    }

    const recentAges = () => new Map(recentNames().map((name, age) => [name, age]));

    // Searches a long list in slices, so that keys and frames get their turn. Returns whether the answer for the text in the
    // field is there; if not, come() is called when it is. One for a list that has grown since is good enough to be shown.
    function searchLongList(session, come) {
        const { files } = projectIndex();
        const { mode, text } = session.query;
        const same = search => search && search.files === files && search.text === text;
        if (mode !== 'files' || !text || !files || files.count < PALETTE_LONG_LIST) {
            session.finding = session.found = null;
            return true;
        }
        if (same(session.found) && session.found.count === files.count) return true;
        if (same(session.finding)) return false;
        const search = session.finding = { files, text, count: files.count, steps: PALETTE_MODEL.searchFiles(files, text, { recent: recentAges(), limit: PALETTE_ROWS }) };
        const goOn = () => {
            if (session.finding !== search) return false;
            const until = performance.now() + PALETTE_SLICE;
            let step;
            do step = search.steps.next(); while (!step.done && performance.now() < until);
            if (!step.done) {
                setTimeout(bind(() => { if (palette === session && goOn()) come(); }));
                return false;
            }
            // Another part has searched the same list in between: once more, in one go.
            session.found = { files, text, count: search.count, result: step.value || PALETTE_MODEL.findFiles(files, text, { recent: recentAges(), limit: PALETTE_ROWS }) };
            session.finding = null;
            return true;
        };
        return goOn();
    }

    // The unlisted files and the recent ones stay the same while the list and the open files do.
    function findPaletteFiles(text, limit, session) {
        const { files } = projectIndex();
        const count = files ? files.count : 0;
        if (!session.extra || session.extra.files !== files || session.extra.count !== count) {
            session.extra = { files, count, unlisted: PALETTE_MODEL.prepareFiles(unlistedFiles()), recent: recentAges() };
        }
        const { unlisted, recent } = session.extra;
        const { found } = session;
        const lists = [files, unlisted].filter(index => index && index.count).map(index => (
            index === files && found && found.files === files && found.text === text ? found.result : PALETTE_MODEL.findFiles(index, text, { recent, limit })));
        return {
            rows: lists.flatMap(list => Array.from(list.rows)).sort((a, b) => b.score - a.score).slice(0, limit),
            total: lists.reduce((sum, list) => sum + list.total, 0)
        };
    }

    function fileGroup(query, session) {
        const { loading, files, growing } = projectIndex();
        const { rows, total } = findPaletteFiles(query.text, session.more ? PALETTE_ROWS : 12, session);
        return {
            id: 'files', label: tr('codeStudio.files', 'Files'), rows: rows.map(row => fileRow(row.path, query.text, query.line, query.column)), total,
            best: rows.length ? rows[0].score : 0,
            pending: !!loading && (!files || growing || !rows.length) && tr('codeStudio.indexLoading', 'Reading the list of files…'), isAgain: !!files && !growing
        };
    }

    /* ---- Commands ---- */

    function recentCommands() {
        try {
            const list = JSON.parse(localStorage.getItem(RECENT_COMMANDS_KEY) || '[]');
            return Array.isArray(list) ? list.filter(id => commandTable.has(id)) : [];
        } catch (_) {
            return [];
        }
    }

    function rememberCommand(id) {
        try { localStorage.setItem(RECENT_COMMANDS_KEY, JSON.stringify([id, ...recentCommands().filter(other => other !== id)].slice(0, 12))); } catch (_) { /* storage is full or off */ }
    }

    // Opening the search from the search is no command.
    function paletteCommands() {
        const recent = recentCommands();
        return Array.from(commandTable.values()).filter(command => !['command-palette', 'go-to-file'].includes(command.id)).map(command => {
            const off = commandReason(command.id);
            return {
                id: command.id, label: commandLabel(command.id), group: command.category, category: commandCategory(command.category), words: command.words, icon: command.icon,
                shortcut: command.shortcut, off, used: recent.includes(command.id) ? recent.indexOf(command.id) : undefined
            };
        }).filter(command => command.label);
    }

    // "View: Output". Without named the category stands above.
    function commandRow(command, text, named) {
        const before = named && command.category && !command.label.startsWith(command.category) && !command.label.includes(': ') ? command.category + ': ' : '';
        return {
            key: 'command:' + command.id, sign: csIcon(command.icon || 'command', 16), label: before + command.label, off: command.off, shortcut: command.shortcut,
            marks: PALETTE_MODEL.marks(command.label, text, false).map(([from, to]) => [from + before.length, to + before.length]),
            run: () => { rememberCommand(command.id); return runCommand(command.id); }
        };
    }

    function commandGroups(commands, text) {
        if (text) {
            const { rows, total } = PALETTE_MODEL.findCommands(commands, text);
            return [{ id: 'commands', label: tr('codeStudio.commands', 'Commands'), rows: rows.map(row => commandRow(row.command, text, true)), total, empty: tr('codeStudio.noCommandFound', 'No command is called that.') }];
        }
        const used = commands.filter(command => command.used !== undefined && !command.off).sort((a, b) => a.used - b.used).slice(0, 5);
        const groups = [{ id: 'recent-commands', label: tr('codeStudio.paletteRecentCommands', 'Recently used'), rows: used.map(command => commandRow(command, '', true)) }];
        // What cannot run stands at the end of its category, and what a menu leaves out then is left out here as well.
        const optional = new Set(STUDIO_MENUS.flatMap(([, , ids]) => ids.filter(id => id[0] === '?').map(id => id.slice(1))));
        Array.from(new Set(commands.map(command => command.group))).forEach(id => {
            const rows = commands.filter(command => command.group === id && !used.includes(command) && !(command.off && optional.has(command.id))).sort((a, b) => !!a.off - !!b.off);
            if (rows.length) groups.push({ id: 'commands-' + id, label: rows[0].category, rows: rows.map(command => commandRow(command, '', false)) });
        });
        return groups;
    }

    /* ---- Symbols and lines ---- */

    const symbolSign = symbol => `<span class="cs-outline-sign" data-kind="${esc(symbol.kind)}">${esc(symbol.sign || outlineSymbolSign(symbol.kind))}</span>`;

    function symbolGroup(text, limit) {
        const { rows, total } = PALETTE_MODEL.findSymbols(knownProjectSymbols(text).symbols, text, limit);
        const word = text.split(/[\s.#:]+/).pop();
        return {
            id: 'symbols', label: tr('codeStudio.symbols', 'Symbols'), total, best: rows.length ? rows[0].score : 0,
            rows: rows.map(({ symbol }) => ({
                key: `symbol:${symbol.path}:${symbol.line}:${symbol.name}`, cut: true, sign: symbolSign(symbol), label: symbol.name, marks: PALETTE_MODEL.marks(symbol.name, word),
                detail: [symbol.container, codeStudioDesktopPath(symbol.path)].filter(Boolean).join(', '), run: side => openFound(symbol.path, side, symbol.line, symbol.column)
            }))
        };
    }

    // The symbols of the open file, in its order as long as nothing is typed.
    function fileSymbolGroup(text) {
        const label = tr('codeStudio.symbols', 'Symbols');
        if (!isSourceTab(activeTab())) return { id: 'file-symbols', label, rows: [], empty: tr('codeStudio.noFileOpen', 'No file open') };
        const all = documentSymbols();
        const found = text ? Array.from(PALETTE_MODEL.findSymbols(all, text, PALETTE_ROWS).rows, row => row.symbol) : all.slice(0, 2000);
        return {
            id: 'file-symbols', label, total: found.length,
            empty: all.length ? tr('codeStudio.noSymbolFound', 'No symbol of this file is called that.') : tr('codeStudio.noOutline', 'No symbols found in this file.'),
            rows: found.map(symbol => ({
                key: `line:${symbol.line}:${symbol.name}`, sign: symbolSign(symbol), label: symbol.name, marks: PALETTE_MODEL.marks(symbol.name, text), line: symbol.line, indent: text ? 0 : symbol.level,
                detail: symbol.container && (text || !symbol.level) ? symbol.container : '', end: tr('codeStudio.lineNumber', 'Line {{line}}', { line: symbol.line }), run: () => jumpToLine(symbol.line, symbol.column)
            }))
        };
    }

    function lineGroup(query) {
        const label = tr('codeStudio.paletteLine', 'Line');
        const tab = activeTab();
        if (!isSourceTab(tab)) return { id: 'line', label, rows: [], empty: tr('codeStudio.noFileOpen', 'No file open') };
        const view = focusedEditorView(tab);
        const count = view && view.state && view.state.doc ? view.state.doc.lines : editorValue(tab).split('\n').length;
        if (!query.line) return { id: 'line', label, rows: [], empty: tr('codeStudio.goToLineHint', 'Type a line number between 1 and {{count}}. Add :column to jump to a column.', { count }) };
        const line = Math.min(query.line, count);
        const { column } = query;
        return {
            id: 'line', label, rows: [{
                key: 'line', sign: csIcon('goto-line', 16), line, run: () => jumpToLine(line, column || 1),
                label: column ? tr('codeStudio.goToLineColumnItem', 'Go to line {{line}}, column {{column}}', { line, column }) : tr('codeStudio.goToLineItem', 'Go to line {{line}}', { line })
            }]
        };
    }

    /* ---- Aura and the way on when nothing fits ---- */

    // A sentence is asked as it stands, a name is explained. While Aura works, the question waits in her field.
    function auraGroup({ mode, text }) {
        const question = mode === 'commands' || PALETTE_QUERY.isQuestion(text);
        const message = question ? text : tr('codeStudio.auraExplainTask', 'Explain what "{{name}}" is in this project, where it is defined and where it is used.', { name: text }, { exact: true });
        return {
            id: 'aura', label: tr('codeStudio.auraView', 'Aura'), tail: true, rows: [{
                key: 'aura', ai: true, sign: csIcon('spark', 16), shortcut: 'Shift+Enter', off: canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'),
                label: question ? tr('codeStudio.auraAsk', 'Ask Aura: "{{text}}"', { text }) : tr('codeStudio.auraExplain', 'Have "{{name}}" explained in this project', { name: text }),
                run: () => askAura({ text: message, send: true })
            }]
        };
    }

    function searchInText(text) {
        showView('search', { focus: true });
        const form = viewHost('search') && viewHost('search').querySelector('form');
        if (!form) return;
        form.elements.q.value = text;
        form.requestSubmit();
    }

    const inTextRow = text => ({ key: 'in-text', sign: csIcon('search', 16), label: tr('codeStudio.searchInText', 'Search for "{{text}}" in the text of all files', { text }), run: () => searchInText(text) });
    const modeRow = (prefix, text, icon, label) => ({ key: 'mode:' + prefix, sign: csIcon(icon, 16), label, go: prefix + text });

    // The list of files is missing, so "nothing found" would claim too much.
    const listIsMissing = () => { const { files, error, loading } = projectIndex(); return !files && !loading && !!error; };

    // Rows that lead on when the groups are empty.
    function nextSteps(query, session) {
        const { mode, text } = query;
        if (mode === 'line' || !text) return mode === 'symbols' && isSourceTab(activeTab()) ? [modeRow('#', '', 'symbol', tr('codeStudio.searchProjectSymbols', 'Search the symbols of the whole project'))] : [];
        const rows = [];
        if (mode === 'project' ? session.symbolError : mode === 'files' && listIsMissing()) rows.push({ key: 'again', again: true, sign: csIcon('refresh', 16), label: tr('codeStudio.searchAgain', 'Try again') });
        if (mode === 'commands') rows.push(modeRow('', text, 'file', tr('codeStudio.searchFileNames', 'Search for "{{text}}" in files and symbols', { text })));
        if (mode === 'symbols') rows.push(modeRow('#', text, 'symbol', tr('codeStudio.searchProjectSymbolsFor', 'Search for "{{text}}" in the whole project', { text })));
        if (mode !== 'commands') rows.push(inTextRow(text));
        return rows;
    }

    /* ---- One query ---- */

    // Files, symbols and commands together, the group with the best match first. A path asks for files only.
    function mixedGroups(query, session) {
        const { text } = query;
        const path = /[\/]/.test(text) || query.line > 0;
        const groups = [fileGroup(query, session)];
        if (!path) {
            if (text.length > 1) groups.push(symbolGroup(text, 5));
            const { rows } = PALETTE_MODEL.findCommands(session.commands, text);
            const fitting = rows.filter(row => !row.command.off || row.score > 450).slice(0, 5);
            groups.push({ id: 'commands', label: tr('codeStudio.commands', 'Commands'), rows: fitting.map(row => commandRow(row.command, text, true)), best: fitting.length ? fitting[0].score : 0 });
        }
        const weight = { files: 1, symbols: 0.95, commands: 0.9 };
        return groups.sort((a, b) => b.best * weight[b.id] - a.best * weight[a.id]);
    }

    // Without input: the files of before, the last one on top, so that Ctrl+P and Enter go back and forth between two files.
    function startGroups(session) {
        const active = activeTab();
        const recent = recentNames().filter(name => name && !(active && active.path === WORKSPACE_ROOT + '/' + name)).slice(0, 8);
        const { files } = projectIndex();
        const depth = name => name.split('/').length;
        const others = recent.length > 2 || !files ? [] : files.paths.slice(0, 2000).filter(name => !recent.includes(name) && !(active && active.path === WORKSPACE_ROOT + '/' + name))
            .sort((a, b) => depth(a) - depth(b)).slice(0, 7 - recent.length);
        const usual = ['run-entry', 'panel-terminal', 'search', 'open-settings', 'shortcuts'];
        const place = command => (command.used === undefined ? 20 + usual.indexOf(command.id) : command.used);
        const commands = session.commands.filter(command => !command.off && (command.used < 4 || usual.includes(command.id))).sort((a, b) => place(a) - place(b)).slice(0, 5);
        return [
            { id: 'recent', label: tr('codeStudio.paletteRecent', 'Recently opened'), rows: recent.map(name => fileRow(name, '')) },
            { id: 'files', label: tr('codeStudio.files', 'Files'), rows: others.map(name => fileRow(name, '')) },
            { id: 'commands', label: tr('codeStudio.commands', 'Commands'), rows: commands.map(command => commandRow(command, '', true)) }
        ];
    }

    // Only files, for another part that needs one: its own first, and every row goes to it.
    function pickGroups({ text }, { pick, ...session }) {
        const own = name => ({ ...fileRow(name, text), run: () => pick.run(WORKSPACE_ROOT + '/' + name) });
        const names = list => Array.from(new Set(list.map(codeStudioDesktopPath))).filter(name => name && WORKSPACE_ROOT + '/' + name !== pick.without);
        if (text) {
            const group = fileGroup({ text, line: 0, column: 0 }, session);
            const rows = group.rows.filter(row => names([row.title]).length).map(row => own(row.title));
            return [{ ...group, rows, empty: listIsMissing() ? tr('codeStudio.indexMissingSearch', 'The file list could not be read. Only files you have already seen were searched.') : tr('codeStudio.noFileCalled', 'No file is called that.') }];
        }
        const first = names(pick.first || []);
        const recent = names(state.recentFiles).filter(name => !first.includes(name)).slice(0, 8);
        return [
            { id: 'open', label: tr('codeStudio.openFiles', 'Open files'), rows: first.map(own) },
            { id: 'recent', label: tr('codeStudio.paletteRecent', 'Recently opened'), rows: recent.map(own) },
            ...(first.length || recent.length ? [] : [{ id: 'none', rows: [], empty: tr('codeStudio.pickFileHint', 'Type the name of a file.') }])
        ];
    }

    // The groups for what is typed. session: { commands, more, symbolsPending } of the open search.
    function paletteGroups(query, session) {
        if (session.pick) return pickGroups(query, session).filter(group => group.rows.length || group.pending || group.empty);
        const { mode, text } = query;
        let groups;
        if (mode === 'commands') groups = commandGroups(session.commands, text);
        else if (mode === 'symbols') groups = [fileSymbolGroup(text)];
        else if (mode === 'line') groups = [lineGroup(query)];
        else if (mode === 'project') {
            groups = [Object.assign(symbolGroup(text, PALETTE_ROWS), {
                pending: session.symbolsPending && tr('codeStudio.symbolsLoading', 'Searching the project…'),
                empty: text.length > 1 ? session.symbolError || (knownProjectSymbols(text).complete ? tr('codeStudio.noProjectSymbol', 'No function, class or type of the project is called that.') : tr('codeStudio.symbolsPartial', 'Partial results. Narrow the search.')) : tr('codeStudio.projectSymbolHint', 'Type at least two letters of a function, class or type.')
            })];
        } else groups = text ? mixedGroups(query, session) : startGroups(session);
        const late = session.symbolsPending || groups.some(group => group.pending);
        const nothing = groups.every(group => !group.rows.length);
        if (nothing && session.symbolsPending) groups = groups.map(group => (group.id === 'symbols' ? Object.assign(group, { pending: tr('codeStudio.symbolsLoading', 'Searching the project…') }) : group));
        if (nothing && !late) {
            const steps = nextSteps(query, session);
            const missing = mode === 'files' && listIsMissing() && tr('codeStudio.indexMissingSearch', 'The file list could not be read. Only files you have already seen were searched.');
            const empty = groups.map(group => group.empty).find(Boolean) || missing || (text ? tr('codeStudio.nothingFound', 'No file, symbol or command is called that.') : tr('codeStudio.noFilesYet', 'This workspace has no files yet.'));
            groups = [{ id: 'none', rows: steps, empty: PALETTE_QUERY.isQuestion(text) ? '' : empty }];
        }
        if (text && ['files', 'commands', 'project'].includes(mode)) groups.push(auraGroup(query));
        return groups.filter(group => group.rows.length || group.pending || group.empty);
    }

    // What the footer says when a list is not whole: { text, title }.
    function paletteNote(mode, groups, query) {
        if (mode === 'project' || (mode === 'files' && groups.some(group => group.id === 'symbols'))) {
            const { complete, finished, searched, total } = knownProjectSymbols(query);
            if (finished && !complete) return { text: tr('codeStudio.symbolsPartial', 'Partial results. Narrow the search.') };
            if (total > 1) return { text: tr('codeStudio.symbolsCoverage', '{{searched}} of {{total}} repositories searched', { searched, total }) };
        }
        const long = groups.find(group => group.rows.length === PALETTE_ROWS && group.total > PALETTE_ROWS);
        if (long) return { text: tr('codeStudio.resultsLimited', 'The best {{count}} of {{total}}', { count: formatNumber(PALETTE_ROWS), total: formatNumber(long.total) }) };
        if (mode === 'project' && !symbolServers().length) {
            return { text: tr('codeStudio.symbolsByText', 'Found in the text'), title: tr('codeStudio.symbolsByTextHint', 'The search looks for lines that define a function, a class or a type. With a language server it knows them exactly: open a file of the language and it starts.') };
        }
        if (mode !== 'files') return {};
        const { error, partial, files, growing, unreadable } = projectIndex();
        if (listIsMissing()) return { text: tr('codeStudio.indexMissing', 'Only files you have already seen'), title: error };
        const count = files ? formatNumber(files.count) : '';
        if (growing) return { text: tr('codeStudio.indexGrowing', '{{count}} files so far', { count }) };
        if (partial === 'repositories') return { text: tr('codeStudio.indexRepositories', 'Not all repositories were read'), title: tr('codeStudio.indexRepositoriesHint', 'There are too many Git repositories in this workspace, or one lies too deep. Their files are missing in the list.') };
        if (partial) return { text: tr('codeStudio.indexLimit', 'The first {{count}} files', { count }), title: partial === 'time' ? tr('codeStudio.indexTime', 'Reading all names took too long.') : error };
        return unreadable ? { text: tr('codeStudio.indexFolders', 'Not all folders were read'), title: tr('codeStudio.indexUnreadable', 'Not allowed to open: {{names}}', { names: countedNames(unreadable, 5) }) } : {};
    }
