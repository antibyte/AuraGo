    // The section "Breakpoints" of the Debug view: all of the workspace, and below them at which errors a program stops.
    //   mountBreakpointList(host) -> { update, focus, dispose }     for debug-view.js. focus() answers false when nothing is there
    //                                                               to take the keyboard. A switch for all of them goes into
    //                                                               the head of the section, .cs-debug-section-head, if it is there
    //   breakpointAdapters() -> [adapter]                           the debuggers that matter now, the most important one first
    // One click on the sign switches a breakpoint off and on, one on the row goes to its line.

    const BREAKPOINT_LANGUAGES = { go: 'Go', python: 'Python', node: 'JavaScript, TypeScript' };

    function mountBreakpointList(host) {
        host.classList.add('cs-breakpoints');
        host.innerHTML = `<div class="cs-breakpoint-list" role="grid" aria-label="${esc(tr('codeStudio.breakpoints', 'Breakpoints'))}"></div>`;
        const view = {
            host, switcher: addBreakpointSwitcher(host), list: createRowList(host.firstChild, {
                scroller: host,
                kind: item => item.kind,
                create: createBreakpointRow,
                update: updateBreakpointRow,
                activate: (item, event) => (item.kind !== 'errors' ? openBreakpoint(item) : item.isFree ? openDebugExceptions(event) : null),
                menu: (event, item) => (item.kind === 'errors' ? item.isFree && openDebugExceptions(event) : openMenu(event, () => breakpointRowMenu(item.key))),
                key: onBreakpointKey
            })
        };
        state.breakpointView = view;
        const update = () => drawBreakpointList(view);
        update();
        lookForBreakpointFiles();
        return {
            update() {
                lookForBreakpointFiles();
                update();
            },
            focus: () => view.list.focus(view.list.active),
            dispose() {
                view.list.dispose();
                if (view.switcher) view.switcher.remove();
                if (state.breakpointView === view) state.breakpointView = null;
            }
        };
    }

    // Beside the name of the section, so that it can be seen when the section is folded.
    function addBreakpointSwitcher(host) {
        const head = host.parentElement && host.parentElement.querySelector('.cs-debug-section-head');
        if (!head) return null;
        const button = studioButton('cs-iconbtn is-small cs-breakpoint-all', () => runCommand('debug-mute'));
        button.innerHTML = csIcon('breakpoints-mute', 14) + '<span></span>';
        head.append(button);
        return button;
    }

    on('debug-state', ({ change }) => { if (['store', 'breakpoints', 'state', 'end', 'focus'].includes(change)) drawBreakpointListSoon(); });
    on('files-changed', drawBreakpointListSoon);
    on('editor-mount', drawBreakpointListSoon);

    function drawBreakpointListSoon() {
        const view = state.breakpointView;
        if (!view || view.waits) return;
        view.waits = true;
        Promise.resolve().then(bind(() => {
            view.waits = false;
            if (state.breakpointView === view) drawBreakpointList(view);
        }));
    }

    function drawBreakpointList(view) {
        const { files, functions, muted } = debugStore();
        const items = [
            ...functions.map(item => ({ key: item.id, kind: 'breakpoint', path: '', name: item.name, folder: '', item })),
            ...BREAKPOINTS.listed(Object.fromEntries(Object.keys(files).map(path => [path, breakpointsOf(path)]))).map(entry => ({ ...entry, key: entry.item.id, kind: 'breakpoint' })),
            { key: 'errors', kind: 'errors', words: breakpointExceptionWords(), isFree: debugExceptionsCanChange() }
        ];
        view.list.set(items);
        view.host.classList.toggle('is-muted', muted);
        if (!view.switcher) return;
        const title = muted ? tr('codeStudio.breakpointsAreOffOn', 'All breakpoints are switched off. Switch them on') : tr('codeStudio.debugMute', 'Switch off all breakpoints');
        view.switcher.hidden = items.length < 2 && !muted;
        setAttribute(view.switcher, 'aria-pressed', String(muted));
        setAttribute(view.switcher, 'aria-label', title);
        setAttribute(view.switcher, 'title', title);
        view.switcher.classList.toggle('is-active', muted);
        setText(view.switcher.lastChild, muted ? tr('codeStudio.breakpointsAllOff', 'All switched off') : '');
    }

    /* ---- Rows ---- */

    function createBreakpointRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        if (item.kind === 'errors') {
            row.className = 'cs-row cs-breakpoint-errors';
            row.innerHTML = `<span role="gridcell" class="cs-row-label"></span><span class="cs-row-end">${csIcon('chevron-down', 12)}</span>`;
            return row;
        }
        row.className = 'cs-row cs-breakpoint';
        row.innerHTML = '<span role="gridcell"></span><span role="gridcell" class="cs-breakpoint-place"><b></b><span></span><i></i></span><span role="gridcell" class="cs-breakpoint-facts"></span><span role="gridcell" class="cs-breakpoint-buttons"></span>';
        const [first, , , last] = row.children;
        const button = (name, icon, run) => {
            const element = studioButton('cs-iconbtn is-small', event => { const own = breakpointEntry(row.dataset.key); if (own) run(own, event); });
            element.dataset.do = name;
            element.tabIndex = -1; // The keys of the row do the same: Space, Enter, Delete, and its menu.
            if (icon) element.innerHTML = csIcon(icon, 14);
            return element;
        };
        const sign = button('switch', '', ({ path, item: own }) => changeBreakpoint(path, own.id, { enabled: !own.enabled }));
        sign.className = 'cs-breakpoint-switch';
        sign.setAttribute('role', 'switch');
        sign.innerHTML = '<span class="cs-gutter-sign" data-sign="breakpoint"></span>';
        first.append(sign);
        last.append(button('edit', 'edit', editBreakpointEntry), button('remove', 'close', ({ path, item: own }) => removeBreakpointEntries([{ path, id: own.id }])));
        return row;
    }

    function updateBreakpointRow(row, entry) {
        if (entry.kind === 'errors') {
            setText(row.firstChild, entry.words);
            setAttribute(row, 'title', entry.words);
            setAttribute(row, 'aria-haspopup', entry.isFree ? 'menu' : null);
            return;
        }
        const { path, name, folder, item } = entry;
        const { look, reason, detail, line: moved } = breakpointStanding(path, item);
        const [first, place, facts, last] = row.children;
        const sign = first.firstChild;
        const { kind, text } = breakpointSign(item, look);
        setAttribute(sign.firstChild, 'data-kind', kind);
        setText(sign.firstChild, text || '');
        const turn = item.enabled ? tr('codeStudio.breakpointOff', 'Switch off') : tr('codeStudio.breakpointOn', 'Switch on');
        setAttribute(sign, 'aria-checked', String(item.enabled));
        setAttribute(sign, 'aria-label', turn);
        setAttribute(sign, 'title', turn);
        row.dataset.look = look;
        setText(place.firstChild, path ? name : `${name}()`);
        setText(place.children[1], path ? `:${moved || item.line}` : ''); // Never cut off, however long the name is.
        setText(place.lastChild, searchResultLabel(folder));
        // The sentence stands in the row when there is room for it.
        const says = [item.condition, item.hit, item.log].filter(Boolean).join('  ');
        setText(facts, says || (reason && ['idle', 'missing'].includes(look) ? runText(reason) : ''));
        facts.classList.toggle('is-code', !!says);
        facts.classList.toggle('is-wrong', !!item.condition && [BREAKPOINTS.REASONS.badCondition, BREAKPOINTS.REASONS.conditionFails].includes(reason));
        const [edit, remove] = last.children;
        [[edit, tr('codeStudio.breakpointChange', 'Edit…')], [remove, tr('codeStudio.breakpointRemove', 'Remove')]].forEach(([button, label]) => {
            setAttribute(button, 'aria-label', label);
            setAttribute(button, 'title', label);
        });
        setAttribute(row, 'title', [path ? `${searchResultLabel(path)}:${item.line}` : `${name}()`, breakpointTitle(item, reason, detail, moved)].join('\n'));
        setAttribute(row, 'aria-label', `${path ? name : `${name}()`}, ${breakpointWords(item, reason, moved)}`);
    }

    // The entry as it is now: the store may have changed since the row was drawn.
    function breakpointEntry(id) {
        const { files, functions } = debugStore();
        const item = functions.find(other => other.id === id);
        if (item) return { path: '', item };
        const path = Object.keys(files).find(name => files[name].some(other => other.id === id));
        return path ? { path, item: breakpointsOf(path).find(other => other.id === id) } : null;
    }

    function breakpointRowMenu(id) {
        const entry = breakpointEntry(id);
        if (!entry) return [];
        const { path, item } = entry;
        const { reason } = breakpointStanding(path, item);
        return [
            ...(reason && item.enabled ? [{ header: runText(reason) }] : []),
            ...(path ? [{ label: tr('codeStudio.breakpointShow', 'Go to the line'), icon: 'goto-line', run: () => openBreakpoint(entry) }] : []),
            { label: tr('codeStudio.breakpointChange', 'Edit…'), icon: 'edit', run: () => editBreakpointEntry(entry) },
            breakpointSwitchItem(path, item),
            { type: 'separator' },
            { label: tr('codeStudio.breakpointRemove', 'Remove'), icon: 'trash', shortcut: shortcutText('Delete'), run: () => { removeBreakpointEntries([{ path, id }]); } }
        ];
    }

    function onBreakpointKey(event, { key, kind }, index) {
        if (kind === 'errors' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        const entry = breakpointEntry(key);
        if (!entry) return false;
        if (event.key === ' ') changeBreakpoint(entry.path, key, { enabled: !entry.item.enabled });
        else if (event.key === 'Delete' || event.key === 'Backspace') removeBreakpointEntries([{ path: entry.path, id: key }], index);
        else return false;
        return true;
    }

    // The keyboard goes on with the row that takes the place of the removed one.
    function removeBreakpointEntries(places, index = -1) {
        const view = state.breakpointView;
        const inside = view && view.host.contains(document.activeElement);
        const at = index < 0 && inside ? view.list.active : index;
        removeBreakpoints(places);
        if (!inside) return;
        drawBreakpointList(view);
        view.list.focus(Math.max(0, Math.min(at, view.list.items.length - 1)));
    }

    // A file of a library opens where the callers open theirs.
    function openBreakpoint({ path, name, item }) {
        if (!path) flashStatus(tr('codeStudio.breakpointFunctionPlace', 'The program stops when it calls {{name}}.', { name: name || item.name }), 6000);
        else if (breakpointFileIsHere(path)) openSearchResult(path, item.line);
        else revealFrame({ path, line: item.line, column: 1 }, { focus: true });
    }

    function editBreakpointEntry({ path, item }) {
        const { breakpointView: view } = state;
        const row = view && Array.from(view.host.querySelectorAll('[data-row]')).find(other => other.dataset.key === item.id);
        if (path) editBreakpoint(path, item.line);
        else editBreakpointFunction(item.id, row || shellPart('[data-editor]'));
    }

    /* ---- At which errors a program stops ---- */

    // That of the program that runs, that of the file in front, then those of the files with breakpoints.
    function breakpointAdapters() {
        const { files } = debugStore();
        const tab = activeTab();
        const programs = [debugProgram(), ...activeDebugPrograms()].filter(Boolean).map(({ adapter }) => adapter);
        return [...new Set([...programs, tab ? adapterOfBreakpoint(tab.path || '') : '', ...Object.keys(files).map(adapterOfBreakpoint)].filter(Boolean))];
    }

    // Go has nothing to choose.
    function debugExceptionsCanChange() {
        const adapters = breakpointAdapters();
        return !adapters.length || adapters.some(adapter => DAP_ADAPTERS.exceptionChoices(adapter).some(({ fixed }) => !fixed));
    }

    function breakpointExceptionWords() {
        const [adapter] = breakpointAdapters();
        if (!adapter) return tr('codeStudio.debugExceptions', 'Stop at errors…');
        if (DAP_ADAPTERS.exceptionChoices(adapter).every(({ fixed }) => fixed)) return tr('codeStudio.exceptionsGo', 'Go always stops at a crash (panic).');
        const text = BREAKPOINTS.exceptionWords(DAP_ADAPTERS.exceptionChoices(adapter), debugStore().exceptions[adapter]).map(runText).join(', ');
        return tr('codeStudio.exceptionsNow', 'Stop at errors: {{text}}', { text });
    }

    function openDebugExceptions(anchor) {
        const { breakpointView: view } = state;
        const row = view && view.host.querySelector('.cs-breakpoint-errors');
        const isPoint = !!anchor && anchor.type === 'contextmenu';
        openMenu(isPoint || !row ? anchor : row, debugExceptionMenu, { label: tr('codeStudio.debugExceptions', 'Stop at errors…'), title: tr('codeStudio.debugExceptions', 'Stop at errors…') });
    }

    // At every error means at the unhandled ones too, so that one cannot be taken away on its own then.
    function debugExceptionMenu() {
        const known = breakpointAdapters();
        const adapters = known.length ? known : Object.keys(BREAKPOINT_LANGUAGES);
        return adapters.flatMap((adapter, index) => {
            const choices = DAP_ADAPTERS.exceptionChoices(adapter);
            const chosen = debugStore().exceptions[adapter] || null;
            const isOn = choice => choice.fixed || (chosen ? chosen.includes(choice.filter) : choice.on);
            return [
                ...(index ? [{ type: 'separator' }] : []),
                ...(adapters.length > 1 ? [{ header: BREAKPOINT_LANGUAGES[adapter] }] : []),
                ...choices.map(choice => ({
                    label: runText(choice.label), checked: isOn(choice), keepOpen: true, disabled: choice.fixed, reason: choice.fixed ? tr('codeStudio.exceptionsGo', 'Go always stops at a crash (panic).') : '',
                    run: () => {
                        const next = choices.filter(other => !other.fixed && (other === choice ? !isOn(choice) : isOn(other))).map(({ filter }) => filter);
                        sayBreakpointProblem(changeDebugStore(store => { store.exceptions[adapter] = next; }));
                    }
                }))
            ];
        });
    }

    /* ---- All of them, and those of functions ---- */

    function breakpointCount() {
        const { files, functions } = debugStore();
        return functions.length + Object.values(files).reduce((sum, items) => sum + items.length, 0);
    }

    function clearBreakpoints() {
        const { files, functions } = debugStore();
        const places = [...functions.map(({ id }) => ({ path: '', id })), ...Object.keys(files).flatMap(path => files[path].map(({ id }) => ({ path, id })))];
        const removed = removeBreakpoints(places, null);
        breakpointDesk().known.clear(); // Undo in a text brings none of them back.
        showNotice({
            text: countedText('codeStudio.breakpointsCleared', ['1 breakpoint removed', '1 breakpoint removed', '{{count}} breakpoints removed'], removed.length),
            actions: [{ label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: () => restoreBreakpoints(removed) }]
        });
    }

    const breakpointFunctionAdapter = () => breakpointAdapters().find(adapter => breakpointAbilities(adapter).functions) || '';

    async function addBreakpointFunction() {
        const target = state;
        const here = sameWorkspace(target);
        const example = breakpointFunctionAdapter() === 'python' ? 'receive' : 'main.receive';
        const name = String(await promptValue(tr('codeStudio.breakpointFunctionName', 'Stop when this function is called, for example {{example}}', { example }), '') || '').trim().replace(/\(\)$/, '');
        if (!name || !here()) return;
        runWithInstance(target, () => sayBreakpointProblem(changeDebugStore(store => {
            const own = store.functions.find(item => item.name === name);
            if (own) own.enabled = true;
            else store.functions.push({ id: newDebugId(), name, enabled: true, condition: '', hit: '' });
        })));
    }


    registerStudioCommands('debug', [
        ['breakpoint-function', () => tr('codeStudio.breakpointFunction', 'Breakpoint on a function…'), {
            icon: 'breakpoint', words: ['function breakpoint', 'funktion', 'aufruf'], why: () => runText(BREAKPOINTS.REASONS.noFunctions), when: () => !!breakpointFunctionAdapter(), run: () => addBreakpointFunction()
        }],
        ['debug-exceptions', () => tr('codeStudio.debugExceptions', 'Stop at errors…'), {
            icon: 'error', words: ['exceptions', 'uncaught', 'panic', 'ausnahmen', 'bei fehlern anhalten'], run: () => openDebugExceptions(shellPart('[data-editor]'))
        }],
        ['debug-mute', () => tr('codeStudio.debugMute', 'Switch off all breakpoints'), {
            icon: 'breakpoints-mute', words: ['mute breakpoints', 'deactivate', 'haltepunkte ausschalten', 'stumm'], why: () => tr('codeStudio.breakpointNone', 'There is no breakpoint'), when: () => breakpointCount() > 0 || debugStore().muted, checked: () => debugStore().muted,
            run: () => { sayBreakpointProblem(changeDebugStore(store => { store.muted = !store.muted; })); }
        }],
        ['debug-clear', () => tr('codeStudio.debugClear', 'Remove all breakpoints'), {
            icon: 'breakpoints-clear', words: ['clear breakpoints', 'delete all breakpoints', 'alle haltepunkte entfernen', 'löschen'], why: () => tr('codeStudio.breakpointNone', 'There is no breakpoint'), when: () => breakpointCount() > 0, run: () => clearBreakpoints()
        }]
    ]);
