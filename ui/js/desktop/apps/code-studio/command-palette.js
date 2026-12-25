    // The command search: one field for files, commands, symbols, lines and questions. The first character says what is searched,
    // see PALETTE_MODES. What it finds comes from command-palette-sources.js. There is one search for all windows; it belongs to
    // the window that opened it.
    //
    // Files and symbols can arrive late. The chosen row stays chosen then, and nothing above it moves (mergeGroups).

    let palette = null;
    const PALETTE_STEPS = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 };

    /* ---- Drawing ---- */

    function markedText(text, marks) {
        let at = 0;
        const html = (marks || []).map(([from, to]) => {
            const part = `${esc(text.slice(at, from))}<mark>${esc(text.slice(from, to))}</mark>`;
            at = to;
            return part;
        });
        return html.join('') + esc(text.slice(at));
    }

    // A long name or folder is cut in the middle, because its ending says most. ending: how many characters always stay.
    function cutText(text, marks, ending) {
        if (!ending) return markedText(text, marks);
        const at = text.length - ending;
        const part = (from, to) => markedText(text.slice(from, to), (marks || []).map(([a, b]) => [Math.max(a, from) - from, Math.min(b, to) - from]).filter(([a, b]) => a < b));
        return `<span class="cs-cp-start">${part(0, at)}</span><span class="cs-cp-ending">${part(at, text.length)}</span>`;
    }

    // Of a file name the last letters with the type, of a folder the last one.
    const nameEnding = (row, text) => (row.cut && text.length > 36 ? 14 : 0);
    const folderEnding = (row, text) => (row.cut && text.length > 36 ? Math.min(26, text.length - Math.max(0, text.lastIndexOf('/'))) : 0);

    function paletteRowHtml(row, index) {
        const end = row.off || row.end;
        return `<div class="cs-cp-item${row.ai ? ' is-ai' : ''}" id="cs-cp-${index}" data-index="${index}" role="option" aria-selected="false"${row.off ? ' aria-disabled="true"' : ''}${row.title ? ` title="${esc(row.title)}"` : ''}${row.indent ? ` style="--cs-depth:${Math.min(row.indent, 6)}"` : ''}>
            <span class="cs-cp-item-icon" aria-hidden="true">${row.sign || ''}</span><span class="cs-cp-item-label">${cutText(row.label, row.marks, nameEnding(row, row.label))}</span>
            ${row.detail ? `<span class="cs-cp-item-path">${cutText(row.detail, row.detailMarks, folderEnding(row, row.detail))}</span>` : ''}${row.off ? '' : row.shortcut ? shortcutKbd(row.shortcut) : `<kbd class="cs-kbd cs-cp-enter" aria-hidden="true">${esc(shortcutText('Enter'))}</kbd>`}${end ? `<span class="cs-cp-item-end">${esc(end)}</span>` : ''}
        </div>`;
    }

    function drawPalette() {
        const { list, input, groups } = palette;
        const rows = [];
        const html = groups.map(group => {
            const shown = group.rows.slice();
            if (group.id === 'files' && group.total > shown.length && !palette.more) shown.push({ key: 'more', sign: csIcon('chevron-down', 16), label: countedText('codeStudio.moreFiles', ['1 more file', '{{count}} more files', '{{count}} more files'], group.total - shown.length, 0), more: true });
            const items = shown.map(row => paletteRowHtml(row, rows.push(row) - 1)).join('');
            const text = group.pending && !group.rows.length ? (palette.slow ? group.pending : '') : shown.length && group.id !== 'none' ? '' : group.empty || '';
            const head = group.label && (shown.length || text) ? `<div class="cs-cp-section-label" aria-hidden="true">${esc(group.label)}</div>` : '';
            return `<div role="group"${group.label ? ` aria-label="${esc(group.label)}"` : ''}>${head}${text ? `<div class="cs-cp-empty${group.label ? ' is-inline' : ''}">${esc(text)}</div>` : ''}${items}</div>`;
        }).join('');
        palette.rows = rows;
        if (palette.html !== html) list.innerHTML = palette.html = html;
        input.setAttribute('aria-expanded', String(rows.length > 0));
        const { mode } = palette.query;
        palette.element.querySelectorAll('[data-cp-mode]').forEach(chip => setAttribute(chip, 'aria-pressed', String(chip.dataset.cpMode === mode)));
        setText(palette.element.querySelector('[data-cp-enter]'), palette.pick ? palette.pick.verb : mode === 'commands' ? tr('codeStudio.paletteRun', 'run') : tr('codeStudio.paletteOpen', 'open'));
        palette.element.querySelector('.cs-palette-side').hidden = !!palette.pick || mode === 'commands' || mode === 'symbols' || mode === 'line';
        const note = paletteNote(mode, groups);
        const noteElement = palette.element.querySelector('[data-cp-note]');
        setText(noteElement, note.text);
        setAttribute(noteElement, 'title', note.title || note.text || null);
        palette.element.classList.toggle('has-note', !!note.text);
        choosePaletteRow(rows.findIndex(row => row.key === palette.chosen));
        announcePalette();
    }

    // What a screen reader hears once the typing rests: the count, or the sentence when nothing was found. The rows below
    // that sentence are ways on, not results.
    function announcePalette() {
        const session = palette;
        clearTimeout(session.announce);
        session.announce = setTimeout(bind(() => {
            if (palette !== session) return;
            const hint = session.groups.find(group => group.empty && (group.id === 'none' || !session.rows.length));
            setText(session.element.querySelector('[data-cp-status]'), hint ? hint.empty : session.rows.length ? tr('codeStudio.resultCount', 'Results: {{count}}', { count: session.rows.length }) : '');
        }), 500);
    }

    /* ---- What is chosen ---- */

    function choosePaletteRow(index, options) {
        const { list, input, rows } = palette;
        const row = rows[index];
        palette.chosen = row ? row.key : '';
        list.querySelectorAll('.cs-cp-item').forEach(element => {
            const selected = Number(element.dataset.index) === index;
            element.classList.toggle('selected', selected);
            setAttribute(element, 'aria-selected', String(selected));
            if (selected && options && options.scroll) {
                element.scrollIntoView({ block: 'nearest' });
                if (index === 0) list.scrollTop = 0; // With the heading above it.
            }
        });
        setAttribute(input, 'aria-activedescendant', row ? 'cs-cp-' + index : null);
        if (row && row.line && (palette.query.text || options)) peekAtLine(row.line);
    }

    const chosenPaletteIndex = () => palette.rows.findIndex(row => row.key === palette.chosen);

    // Single steps go round, larger ones stop at the end.
    function stepPalette(step) {
        const last = palette.rows.length - 1;
        if (last < 0) return;
        const next = chosenPaletteIndex() + step;
        const index = Math.abs(step) > 1 ? Math.max(0, Math.min(next, last)) : next < 0 ? last : next > last ? 0 : next;
        choosePaletteRow(index, { scroll: true });
    }

    // The editor behind the search shows the line of the chosen row. Leaving without a choice leads back to where it was.
    function peekAtLine(line) {
        const view = focusedEditorView(activeTab());
        const cm = state.cmModule;
        if (!view || !view.scrollDOM || !cm || !cm.EditorView) return;
        if (!palette.scroll) palette.scroll = { view, effect: view.scrollSnapshot ? view.scrollSnapshot() : null };
        const { doc } = view.state;
        view.dispatch({ effects: cm.EditorView.scrollIntoView(doc.line(Math.min(line, doc.lines)).from, { y: 'center' }) });
    }

    // What fits best is chosen, a sentence goes to Aura. Nothing is chosen while the best row can still be missing: as long as
    // the list of files is being read, and when only weak hits stand there and the symbols of the project are on their way. A
    // list that takes long does not keep a name that fits exactly waiting, and one that is read again only keeps those waiting
    // who have found nothing else.
    function firstChoice(groups, query) {
        const rows = groups.flatMap(group => group.rows);
        const aura = rows.find(row => row.key === 'aura');
        if (aura && !aura.off && PALETTE_QUERY.isQuestion(query.text)) return 'aura';
        const certain = groups[0].best >= 880 && (groups[0].id === 'commands' || palette.slow);
        const hasOther = groups.some(group => group.rows.length && !group.tail);
        if (!certain && groups.some(group => group.pending && (group.isAgain ? !hasOther : group.id === 'files' || !group.rows.length))) return '';
        if (palette.symbolsPending && query.mode === 'files' && groups[0].best < 780) return '';
        if (query.mode === 'symbols' && !query.text) {
            const view = focusedEditorView(activeTab());
            const line = view && view.state && view.state.doc ? view.state.doc.lineAt(view.state.selection.main.head).number : 0;
            const before = rows.filter(row => row.line <= line);
            if (before.length) return before[before.length - 1].key;
        }
        const first = rows.find(row => !row.off) || rows[0];
        return !first || (first.key === 'aura' && palette.symbolsPending) ? '' : first.key;
    }

    /* ---- Searching ---- */

    const paletteQuery = (value, pick) => (pick ? { mode: 'files', prefix: '', text: value.trim(), line: 0, column: 0 } : PALETTE_QUERY.parseQuery(value));

    // typed: the input has changed, so everything is sorted anew. Otherwise results came late.
    function updatePalette(typed) {
        const session = palette;
        if (typed) {
            session.query = paletteQuery(session.input.value, session.pick);
            session.more = false;
            session.enter = null;
            session.typed = true;
            wantProjectSymbols();
        }
        const show = () => {
            const first = session.typed;
            session.typed = false;
            showFound(first);
        };
        // Until a long list is searched, the rows of before stay.
        if (searchLongList(session, () => {
            show();
            const { files, growing } = projectIndex();
            if (palette === session && session.found && files && !growing && session.found.count !== files.count) updatePalette(false);
        })) show();
    }

    function showFound(typed) {
        const { query } = palette;
        let fresh = paletteGroups(query, palette);
        const hasFiles = fresh.some(group => group.id === 'files' && group.rows.length);
        if (typed && query.mode === 'files' && query.text && !hasFiles && !palette.lookedAgain) {
            // A program may have made it a moment ago.
            palette.lookedAgain = true;
            readPaletteFiles({ isMissed: true });
            fresh = paletteGroups(query, palette);
        } else if (fresh.some(group => group.id === 'files' && group.pending)) readPaletteFiles();
        palette.groups = typed ? fresh : PALETTE_QUERY.mergeGroups(palette.groups, fresh, palette.chosen);
        const waited = !palette.chosen;
        if (typed || waited) palette.chosen = firstChoice(palette.groups, query);
        drawPalette();
        if (typed) {
            // Setting it lays out the page, so only when it is needed.
            if (palette.scrolled) palette.list.scrollTop = 0;
            palette.scrolled = false;
            if (query.mode === 'symbols' && !query.text) choosePaletteRow(chosenPaletteIndex(), { scroll: true });
        }
        const { enter } = palette;
        const row = enter && (enter.aura ? palette.rows.findIndex(found => found.key === 'aura') : chosenPaletteIndex());
        if (enter && row >= 0) runPaletteRow(row, enter.side);
    }

    // The symbols of the project are asked for once the typing rests, one question after the other. The last one counts.
    function wantProjectSymbols() {
        const session = palette;
        const { mode, text, line } = session.query;
        const wanted = session.pick ? false : mode === 'project' ? text.length > 1 : mode === 'files' && !line && text.length > 2 && !/[\s/]/.test(text);
        session.symbolError = '';
        session.symbolsPending = wanted && !knownProjectSymbols(text).complete;
        clearTimeout(session.symbolTimer);
        if (session.symbolAsk) session.symbolAsk.abort();
        if (!session.symbolsPending) return;
        session.symbolTimer = setTimeout(bind(async () => {
            if (palette !== session || session.symbolsRunning) return;
            session.symbolsRunning = true;
            while (palette === session && session.symbolsPending) {
                const asked = session.query.text;
                const ask = session.symbolAsk = new AbortController();
                const came = bindInstance(session.owner, () => { if (palette === session && session.query.text === asked) updatePalette(false); });
                const error = await runAsyncStep(session.owner, () => lookUpProjectSymbols(asked, { signal: ask.signal, came })).then(() => '', err => tr('codeStudio.symbolsFailed', 'The project could not be searched: {{reason}}', { reason: errorText(err) }));
                if (palette !== session || !isLiveInstance(session.owner)) return;
                if (session.query.text !== asked) continue;
                session.symbolsPending = false;
                session.symbolError = error;
                runWithInstance(session.owner, () => updatePalette(false));
            }
            session.symbolsRunning = false;
        }), 120);
    }

    // Reads the list of files in the background when it is missing or out of date.
    function readPaletteFiles(options) {
        const session = palette;
        if (session.readsFiles) return;
        session.readsFiles = true;
        followProjectIndex(bind(() => { if (palette === session) updatePalette(false); }), options).then(() => { session.readsFiles = false; });
    }

    // Changes the field, for example with the button of a prefix.
    function setPaletteText(text) {
        palette.input.value = text;
        palette.input.focus();
        palette.input.setSelectionRange(text.length, text.length);
        updatePalette(true);
    }

    function runPaletteRow(index, side) {
        const row = palette.rows[index];
        // Nothing to choose yet: Enter counts for what arrives.
        if (!row) palette.enter = { side };
        else if (row.more) {
            palette.more = true;
            const first = palette.rows[index - 1];
            palette.groups = paletteGroups(palette.query, palette);
            palette.chosen = first ? first.key : '';
            drawPalette();
            stepPalette(1);
        } else if (row.go !== undefined) setPaletteText(row.go);
        else if (row.again) {
            readPaletteFiles();
            updatePalette(true);
        }
        else if (row.run && !row.off) {
            const { owner } = palette;
            closePalette(owner.windowId, true);
            runWithInstance(owner, () => row.run(side));
        }
    }

    /* ---- Keys ---- */

    // The shortcuts of the studio work here too. Those that open the search change what is searched, the same one again goes to
    // the next row. All others close the search first.
    function runStudioKeyInPalette(event) {
        const command = canBeShortcut(event) && commandForKey(event, { typing: true });
        if (!command) return false;
        const prefix = { 'go-to-file': '', 'command-palette': '>', 'go-to-symbol': '@', 'go-to-project-symbol': '#', 'go-to-line': ':' }[command.id];
        if (prefix === undefined || palette.pick) {
            closePalette();
            runShortcut(command, event);
        } else if (prefix === palette.query.prefix) stepPalette(1);
        else setPaletteText(prefix + palette.query.text);
        return true;
    }

    function onPaletteKey(event) {
        if (event.isComposing || event.keyCode === 229) return; // The keys belong to the input method.
        const inField = event.target === palette.input;
        const bare = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
        if (PALETTE_STEPS[event.key] && bare) {
            palette.input.focus();
            stepPalette(PALETTE_STEPS[event.key]);
        } else if (event.key === 'Enter' && inField) {
            const aura = palette.rows.findIndex(row => row.key === 'aura');
            // The rows still belong to the text of before: Enter counts for what arrives.
            if (palette.typed) palette.enter = { side: event.ctrlKey || event.metaKey, aura: event.shiftKey };
            else if (event.shiftKey && aura >= 0) runPaletteRow(aura);
            else if (!event.repeat) runPaletteRow(chosenPaletteIndex(), event.ctrlKey || event.metaKey);
        } else if (event.key === 'Escape') closePalette();
        else if (!runStudioKeyInPalette(event)) return;
        event.preventDefault();
        event.stopPropagation();
    }

    /* ---- Opening and closing ---- */

    // pick: { title, verb, first, without, run(path) } asks for a file instead of opening one.
    function openPalette(windowId, query, pick = null) {
        closePalette();
        const instance = windowId ? instances.get(windowId) : currentInstance();
        if (!isLiveInstance(instance)) return;
        closeOverlays();
        runWithInstance(instance, () => buildPalette(typeof query === 'string' ? query : '', pick));
    }

    function buildPalette(query, pick) {
        const session = {
            pick, owner: state, groups: [], rows: [], chosen: '', query: paletteQuery(query, pick), commands: paletteCommands(), more: false, enter: null, html: null, scroll: null,
            symbolsPending: false, symbolsRunning: false, symbolError: '', slow: false, pointer: '', typed: false, finding: null, found: null, readsFiles: false, lookedAgain: false
        };
        const placeholder = pick ? pick.title : tr('codeStudio.palettePlaceholder', 'File, command, symbol or question');
        const key = (shortcut, text) => `<span>${esc(shortcutText(shortcut))} ${text}</span>`;
        const element = document.createElement('div');
        element.className = 'cs-command-palette-backdrop';
        element.innerHTML = `<div class="cs-command-palette" role="dialog" aria-modal="true" aria-label="${esc(pick ? pick.title : tr('codeStudio.commandPalette', 'Command Palette'))}">
            <div class="cs-command-palette-input">${csIcon('search', 16)}
                <input type="text" role="combobox" aria-expanded="true" aria-controls="cs-cp-list" aria-autocomplete="list" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="go" autocapitalize="off">
                <div class="cs-cp-modes"${pick ? ' hidden' : ''} role="group" aria-label="${esc(tr('codeStudio.paletteModes', 'Search only'))}">
                    ${PALETTE_MODES.map(([id, prefix, label]) => `<button type="button" class="cs-kbd cs-cp-mode" data-cp-mode="${id}" data-prefix="${esc(prefix)}" aria-pressed="false"><span aria-hidden="true">${esc(prefix)}</span> ${esc(label())}</button>`).join('')}
                </div>
            </div>
            <div class="cs-command-palette-results cs-scroll" id="cs-cp-list" data-cp-results role="listbox" aria-label="${esc(tr('codeStudio.results', 'Results'))}"></div>
            <div class="cs-command-palette-foot"><span class="cs-cp-keys" aria-hidden="true">${esc(shortcutText('Up') + shortcutText('Down'))} ${esc(tr('codeStudio.paletteChoose', 'choose'))}</span>
                <span class="cs-cp-keys" aria-hidden="true">${esc(shortcutText('Enter'))} <span data-cp-enter></span></span><span class="cs-palette-side cs-cp-keys" aria-hidden="true">${esc(shortcutText('Ctrl+Enter'))} ${esc(tr('codeStudio.paletteOpenSide', 'open beside'))}</span>
                <span class="cs-cp-note" data-cp-note></span></div>
            <div class="cs-sr" role="status" data-cp-status></div>
        </div>`;
        document.body.append(element);
        palette = Object.assign(session, { element, input: element.querySelector('input'), list: element.querySelector('[data-cp-results]'), release: trapDialogFocus(element) });
        placePalette();
        unfoldPalette();
        wirePalette(session);
        session.input.value = query;
        updatePalette(true);
        session.input.focus();
        session.input.setSelectionRange(query.length, query.length);
        readPaletteFiles();
        // What comes quickly comes without a notice.
        session.slowTimer = setTimeout(bind(() => { if (palette === session) { session.slow = true; updatePalette(false); } }), 200);
    }

    function wirePalette(session) {
        const { element, input, list } = session;
        const inside = fn => bindInstance(session.owner, event => (palette === session ? fn(event) : undefined));
        const rowOf = event => { const row = event.target.closest('.cs-cp-item'); return row ? Number(row.dataset.index) : -1; };
        const place = inside(placePalette);
        input.addEventListener('input', inside(() => updatePalette(true)));
        element.addEventListener('keydown', inside(onPaletteKey));
        element.addEventListener('mousedown', inside(event => {
            if (event.target === element) closePalette();
            else if (event.target !== input) event.preventDefault(); // The keyboard stays in the field.
        }));
        element.addEventListener('focusout', inside(event => { if (event.relatedTarget && !element.contains(event.relatedTarget)) closePalette(); }));
        element.querySelector('.cs-cp-modes').addEventListener('click', inside(event => {
            const chip = event.target.closest('[data-cp-mode]');
            if (chip) setPaletteText((chip.dataset.cpMode === session.query.mode ? '' : chip.dataset.prefix) + session.query.text);
        }));
        list.addEventListener('click', inside(event => { if (rowOf(event) >= 0) runPaletteRow(rowOf(event), event.ctrlKey || event.metaKey); }));
        // New rows under a pointer that rests do not count as a movement.
        list.addEventListener('mousemove', inside(event => {
            const at = `${event.clientX},${event.clientY}`;
            const moved = session.pointer && session.pointer !== at;
            session.pointer = at;
            if (moved && rowOf(event) >= 0 && rowOf(event) !== chosenPaletteIndex()) choosePaletteRow(rowOf(event), {});
        }));
        list.addEventListener('scroll', () => { session.scrolled = true; }, { passive: true });
        window.addEventListener('resize', place);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', place);
        session.unwire = () => {
            window.removeEventListener('resize', place);
            if (window.visualViewport) window.visualViewport.removeEventListener('resize', place);
        };
    }

    // In the middle of the window it belongs to, on the line of the field in the deck. A screen keyboard makes it smaller.
    function placePalette() {
        const frame = (state.root.closest('.vd-window') || state.root).getBoundingClientRect();
        const height = window.visualViewport ? window.visualViewport.height : window.innerHeight;
        const box = palette.element.querySelector('.cs-command-palette');
        const width = Math.min(640, frame.width - 24, window.innerWidth - 24);
        const top = Math.max(8, frame.top + 7);
        box.classList.toggle('is-narrow', width < 560);
        box.style.width = width + 'px';
        box.style.left = Math.round(Math.max(12, Math.min(frame.left + (frame.width - width) / 2, window.innerWidth - width - 12))) + 'px';
        box.style.top = Math.round(top) + 'px';
        box.style.maxHeight = Math.round(Math.max(200, Math.min(580, height - top - 16))) + 'px';
    }

    // It grows out of the field in the deck. Where that is not on the screen it only fades in.
    function unfoldPalette() {
        const box = palette.element.querySelector('.cs-command-palette');
        const field = state.deck && state.deck.element.querySelector('[data-deck-center]');
        const from = field && field.getBoundingClientRect();
        if (!from || !from.width) return;
        const to = box.getBoundingClientRect();
        box.classList.add('is-unfolding');
        box.style.setProperty('--cs-cp-left', Math.max(0, Math.round(from.left - to.left)) + 'px');
        box.style.setProperty('--cs-cp-right', Math.max(0, Math.round(to.right - from.right)) + 'px');
        box.style.setProperty('--cs-cp-field', Math.round(from.height) + 'px');
    }

    // done: a row was chosen, so the editor stays where it is.
    function closePalette(windowId, done) {
        if (!palette || (windowId && palette.owner.windowId !== windowId)) return;
        const session = palette;
        palette = null;
        [session.announce, session.symbolTimer, session.slowTimer].forEach(clearTimeout);
        session.unwire();
        session.element.remove();
        const { scroll } = session;
        if (scroll && scroll.effect && !done && scroll.view.dom.isConnected) scroll.view.dispatch({ effects: scroll.effect });
        session.release();
    }

    function openCommandSearch(query) { openPalette(state.windowId, query); }

    function pickWorkspaceFile(pick) { openPalette(state.windowId, '', pick); }

    window.CodeStudioCommandPalette = {
        open: openPalette,
        close: windowId => closePalette(windowId),
        // What is possible has changed, for example the desktop is read-only now.
        refresh(windowId) {
            if (!palette || palette.owner.windowId !== windowId) return;
            runWithInstance(palette.owner, () => {
                palette.commands = paletteCommands();
                palette.groups = paletteGroups(palette.query, palette);
                if (!palette.groups.some(group => group.rows.some(row => row.key === palette.chosen))) palette.chosen = firstChoice(palette.groups, palette.query);
                drawPalette();
            });
        }
    };
