    // Extension points of Code Studio: commands, views, editor extensions, editor kinds, status items, sections of the
    // start page and the event bus. The parts of the bundle register here while it loads, so every table is complete
    // before the first window opens. A part that fails is reported once in the console and left out; it never takes the
    // window down with it.
    const STUDIO_EVENTS = new Set(['file-open', 'file-save', 'file-change', 'file-disk', 'editor-mount', 'editor-marks', 'editor-focus', 'selection', 'git-status', 'problems', 'workspace',
        'layout', 'projects', 'runs', 'run-start', 'run-exit', 'tests', 'ports', 'tools', 'debug-state', 'agent-turn', 'settings', 'drafts', 'sealed-values', 'lsp', 'symbols',
        'files-changed', 'ai', 'checkpoint', 'container', 'command']);
    const STUDIO_DOCKS = ['left', 'right', 'bottom'];
    // These fields of an editor tab belong to the studio; the data of openEditorKind cannot replace them.
    const EDITOR_KIND_FIELDS = new Set(['kind', 'key', 'view', 'views', 'secondaryView', 'kindHandle', 'modified']);

    const commandTable = new Map();
    const viewTable = new Map();
    const editorExtensionTable = new Map();
    const editorKindTable = new Map();
    const statusItemTable = new Map();
    const startSectionTable = new Map();
    const studioListeners = new Map();
    const reportedExtensionErrors = new Set();

    function reportExtensionError(where, err) {
        const message = `Code Studio: ${where} failed`;
        const key = message + '\n' + (err && err.message || err);
        if (reportedExtensionErrors.has(key)) return;
        reportedExtensionErrors.add(key);
        console.error(message, err);
    }

    // Calls a function of a registered part. Without the function, or when it fails, the fallback is the answer.
    function callExtension(where, fn, fallback, ...args) {
        if (typeof fn !== 'function') return fallback;
        try {
            const value = fn(...args);
            return value === undefined ? fallback : value;
        } catch (err) {
            reportExtensionError(where, err);
            return fallback;
        }
    }

    // Every register function returns the function that takes the entry out again.
    function registerExtensionPoint(table, what, id, entry, required) {
        const missing = !id || typeof id !== 'string' ? 'id' : required.find(name => typeof entry[name] !== 'function');
        if (missing) {
            reportExtensionError(`${what} "${id || '?'}"`, new TypeError(`"${missing}" is missing`));
            return () => {};
        }
        if (table.has(id)) reportExtensionError(`${what} "${id}"`, new Error('the id is registered twice, the last one wins'));
        table.set(id, entry);
        return () => { if (table.get(id) === entry) table.delete(id); };
    }

    function byExtensionOrder(table) {
        return Array.from(table.values()).sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    }

    /* ---- Commands: palette, menus, shortcuts and buttons all go through runCommand ---- */

    // { id, label: () => text, category, shortcut, icon, when: () => bool, writes, run(...args) }
    // writes: true for a command that changes something or runs code: a read-only desktop locks it and says why.
    // takesKey, and everything else about keys, menus and words: see commands.js.
    function registerCommand(command) {
        const entry = Object.assign({ category: '', shortcut: '', icon: '' }, command);
        return registerExtensionPoint(commandTable, 'command', entry.id, entry, ['label', 'run']);
    }

    function commandAvailable(id) {
        const command = commandTable.get(id);
        return !!command && !(command.writes && !canWrite()) && !!callExtension(`when() of command "${id}"`, command.when, true);
    }

    // The commands that make sense right now, in the order of registration.
    function availableCommands(category) {
        return Array.from(commandTable.values())
            .filter(command => (!category || command.category === category) && commandAvailable(command.id))
            .map(command => ({
                id: command.id, category: command.category, shortcut: command.shortcut, icon: command.icon,
                label: String(callExtension(`label() of command "${command.id}"`, command.label, command.id))
            }));
    }

    // Tooltip of a control that runs the command: its label with the shortcut.
    function commandTitle(id) {
        const command = commandTable.get(id);
        if (!command) return '';
        const label = String(callExtension(`label() of command "${id}"`, command.label, id));
        return command.shortcut ? `${label} (${shortcutText(command.shortcut)})` : label;
    }

    // Returns false when the command is unknown, not available now or failed, otherwise its result (true without one). A
    // failure is shown to the user; giving up (AbortError) is none.
    function runCommand(id, ...args) {
        const instance = state || currentInstance();
        if (!isLiveInstance(instance)) return false;
        const failed = err => {
            if (!(err && err.name === 'AbortError') && isLiveInstance(instance)) runWithInstance(instance, () => showOperationError(err));
            return false;
        };
        return runWithInstance(instance, () => {
            if (!commandAvailable(id)) return false;
            emit('command', { id });
            try {
                const result = commandTable.get(id).run(...args);
                if (result && typeof result.then === 'function') return Promise.resolve(result).then(value => (value === undefined ? true : value), failed);
                return result === undefined ? true : result;
            } catch (err) {
                return failed(err);
            }
        });
    }

    /* ---- What ends when a window closes, turns to another workspace, or its page is reloaded ---- */

    // guard({ closing, next, reload }) -> [item]: what would end now. One of the three is set; next is the workspace that comes.
    // For a reload only its number counts, because the browser asks with its own words.
    //   item   { key, value, title, message, details, prose, confirm, icon, cancel, line, solves }
    //     key, value   it is asked about once: again only when there is another value under the same key
    //     title …      the question while nothing else ends: details, prose and the label of Cancel as for askChoice()
    //     line         one sentence that names it, for a question about several things
    //     many         (count) => the title for several with the same message, such as the programs of the terminal
    //     solves       true: when it has ended by itself while somebody read the question, "Cancel" stands in the way of nothing
    const closeGuardTable = new Map();

    function registerCloseGuard(id, guard) {
        return registerExtensionPoint(closeGuardTable, 'close guard', id, { guard }, ['guard']);
    }

    function whatEnds(instance, way) {
        return runWithInstance(instance, () => Array.from(closeGuardTable).flatMap(([id, { guard }]) => callExtension(`close guard "${id}"`, guard, [], way)));
    }

    /* ---- Mounted parts: a view of a dock or an editor kind in its host ---- */

    // Builds a part and hands out its handle, whose calls never throw. When building fails, the host says so and offers
    // to try again; the handle stays valid and drives the part of the second attempt.
    function mountStudioPart(host, where, build) {
        const instance = state;
        let part = null;
        let disposed = false;
        const call = (name, fallback, ...args) => (part && !disposed && isLiveInstance(instance)
            ? runWithInstance(instance, () => callExtension(`${name}() of ${where}`, part[name] && part[name].bind(part), fallback, ...args))
            : fallback);
        const attempt = () => {
            host.replaceChildren();
            try {
                part = build(host, instance) || {};
            } catch (err) {
                part = null;
                reportExtensionError(where, err);
                showStudioPartError(host, err, bindInstance(instance, () => { if (!disposed) attempt(); }));
            }
        };
        attempt();
        return {
            get failed() { return !part; },
            has: name => !!part && typeof part[name] === 'function',
            call,
            update: () => call('update'),
            focus() {
                if (part && typeof part.focus === 'function') return call('focus');
                if (!host.hasAttribute('tabindex')) host.tabIndex = -1;
                return host.focus({ preventScroll: true });
            },
            actions: () => {
                const actions = call('actions', []);
                return Array.isArray(actions) ? actions.filter(Boolean) : [];
            },
            dispose() {
                if (disposed) return;
                const built = part;
                disposed = true;
                part = null;
                if (built && typeof built.dispose === 'function') runWithInstance(instance, () => callExtension(`dispose() of ${where}`, built.dispose.bind(built)));
                host.replaceChildren();
            }
        };
    }

    function showStudioPartError(host, err, retry) {
        const box = document.createElement('div');
        box.className = 'cs-empty';
        box.setAttribute('role', 'alert');
        const line = (className, text) => {
            const element = document.createElement('div');
            element.className = className;
            element.textContent = text;
            return element;
        };
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'cs-btn';
        button.textContent = tr('codeStudio.previewRetry', 'Try again');
        button.addEventListener('click', retry);
        const actions = line('cs-empty-actions', '');
        actions.append(button);
        box.append(line('cs-empty-title', tr('codeStudio.partFailed', 'This part could not be opened')), line('cs-empty-hint', String(err && err.message || err)), actions);
        host.replaceChildren(box);
    }

    /* ---- Views: the table behind registerView of layout.js ---- */

    // { id, dock, order, title: () => text, icon, badge: () => null | number | text, when: () => bool, mount(host, instance) }
    function registerViewDefinition(view) {
        const entry = Object.assign({ order: 100, icon: '' }, view);
        if (!STUDIO_DOCKS.includes(entry.dock)) {
            reportExtensionError(`view "${entry.id || '?'}"`, new TypeError(`there is no dock "${entry.dock}"`));
            return () => {};
        }
        return registerExtensionPoint(viewTable, 'view', entry.id, entry, ['title', 'mount']);
    }

    function viewDefinition(id) {
        return viewTable.get(id) || null;
    }

    function viewAvailable(id) {
        const view = viewTable.get(id);
        return !!view && !!callExtension(`when() of view "${id}"`, view.when, true);
    }

    // The views of a dock that can be shown now, in their order; without a dock those of all docks.
    function viewDefinitions(dock) {
        return byExtensionOrder(viewTable).filter(view => (!dock || view.dock === dock) && viewAvailable(view.id));
    }

    function viewTitle(id) {
        const view = viewTable.get(id);
        return view ? String(callExtension(`title() of view "${id}"`, view.title, id)) : '';
    }

    // '' when there is nothing to show; a zero is nothing.
    function viewBadge(id) {
        const view = viewTable.get(id);
        const badge = view && callExtension(`badge() of view "${id}"`, view.badge, null);
        return badge ? String(badge) : '';
    }

    // The handle has update, focus, actions and dispose, whether the view brings them or not.
    function mountView(id, host) {
        const view = viewTable.get(id);
        return view ? mountStudioPart(host, `view "${id}"`, (target, instance) => view.mount(target, instance)) : null;
    }

    /* ---- Editor extensions: one Compartment per name and editor view ---- */

    // Fields, effects and classes of an extension have to be the same objects in every editor: a tab that comes to the front
    // gets a new view with its old state, and a field that is built again would start empty. parts(cm) builds them on the first
    // call, parts() answers what is there, null before the first editor.
    //   const lensParts = onceForEditor(cm => ({ effect: cm.StateEffect.define(), field: cm.StateField.define({ ... }) }));
    function onceForEditor(build) {
        let owner = null;
        let parts = null;
        return cm => {
            if (cm && cm !== owner) {
                parts = build(cm);
                owner = cm;
            }
            return parts;
        };
    }

    // { order, create(tab, cm) => extension, enabled: () => bool }. A lower order takes precedence in CodeMirror.
    function registerEditorExtension(name, extension) {
        return registerExtensionPoint(editorExtensionTable, 'editor extension', name, Object.assign({ order: 100 }, extension, { name }), ['create']);
    }

    function editorExtensionValue(entry, tab, cm) {
        const where = `editor extension "${entry.name}"`;
        if (!callExtension(`enabled() of ${where}`, entry.enabled, true)) return [];
        const value = callExtension(where, entry.create, null, tab, cm);
        if (!value) return [];
        // One wrong value would keep the whole editor from opening. Other errors depend on the rest of the editor.
        try {
            cm.EditorState.create({ extensions: value });
        } catch (err) {
            if (/unrecognized extension/i.test(String(err && err.message))) {
                reportExtensionError(where, err);
                return [];
            }
        }
        return value;
    }

    // For createCodeMirrorEditor: the extensions go into the new editor, attach(view) makes them switchable afterwards. names:
    // an editor that is no editor of a file (a comparison) takes only these.
    function mountEditorExtensions(cm, tab, names) {
        const compartments = new Map();
        const extensions = byExtensionOrder(editorExtensionTable).filter(entry => !names || names.includes(entry.name)).map(entry => {
            const compartment = new cm.Compartment();
            compartments.set(entry.name, compartment);
            return compartment.of(editorExtensionValue(entry, tab, cm));
        });
        return {
            extensions,
            attach(view) {
                view.csExtensions = compartments;
                return view;
            }
        };
    }

    // Builds the extension again in every open editor of every window, or only in those of one tab. Returns how many
    // editors it reached.
    function reconfigureEditorExtension(name, onlyTab) {
        const entry = editorExtensionTable.get(name);
        let reached = 0;
        instances.forEach(instance => runWithInstance(instance, () => {
            const cm = state.cmModule;
            if (!cm) return;
            state.openTabs.forEach(tab => {
                if (onlyTab && tab !== onlyTab) return;
                new Set([tab.view, tab.secondaryView, ...(tab.views || [])]).forEach(view => {
                    const compartment = view && view.csExtensions && view.csExtensions.get(name);
                    if (!compartment) return;
                    try {
                        view.dispatch({ effects: compartment.reconfigure(entry ? editorExtensionValue(entry, tab, cm) : []) });
                        reached += 1;
                    } catch (err) {
                        reportExtensionError(`switching editor extension "${name}"`, err);
                    }
                });
            });
        }));
        return reached;
    }

    /* ---- Editor kinds: tabs that show something else than a file ---- */

    // { title(tab), icon(tab), mount(host, tab) => { focus(), dispose(), find?() } }
    function registerEditorKind(kind, definition) {
        return registerExtensionPoint(editorKindTable, 'editor kind', kind, Object.assign({}, definition), ['mount']);
    }

    // Opens a tab of this kind, or brings the open one with the same key to the front with the new data. { side: true }
    // puts it beside the current editor through openTabBeside(index) of the split, which panels.js provides.
    function openEditorKind(kind, data, options) {
        if (!isLiveInstance(state)) return null;
        if (!editorKindTable.has(kind)) {
            reportExtensionError(`opening "${kind}"`, new Error('no part registered this kind of editor'));
            return null;
        }
        const key = String(data && data.key !== undefined && data.key !== null ? data.key : '');
        const fields = Object.entries(data || {}).filter(([name]) => !EDITOR_KIND_FIELDS.has(name));
        let tab = state.openTabs.find(item => item.kind === kind && item.key === key);
        const changed = !tab || fields.some(([name, value]) => !Object.is(tab[name], value));
        if (!tab) {
            tab = { title: '', path: '', language: '', content: '', kind, key, modified: false, view: null, views: [] };
            state.openTabs.push(tab);
        }
        fields.forEach(([name, value]) => { tab[name] = value; });
        const index = state.openTabs.indexOf(tab);
        if (!changed && index === state.activeTabIndex && tab.kindHandle) {
            tab.kindHandle.focus(); // Building it again would lose its scroll position and its input.
        } else if (options && options.side && typeof openTabBeside === 'function') {
            openTabBeside(index);
        } else {
            activateTab(index);
        }
        closeDockOverlays(); // On a phone the list from which it was opened would cover it.
        return tab;
    }

    // For renderEditor and destroyTabView. The handle stays on the tab while it is shown.
    function mountEditorKind(host, tab) {
        const definition = editorKindTable.get(tab && tab.kind);
        if (!definition) return null;
        unmountEditorKind(tab);
        tab.kindHandle = mountStudioPart(host, `editor "${tab.kind}"`, target => definition.mount(target, tab));
        return tab.kindHandle;
    }

    function unmountEditorKind(tab) {
        const handle = tab && tab.kindHandle;
        if (!handle) return;
        tab.kindHandle = null;
        handle.dispose();
    }

    function editorKindTitle(tab) {
        const definition = editorKindTable.get(tab && tab.kind);
        const fallback = tab && (tab.title || baseName(tab.path)) || '';
        return definition ? String(callExtension(`title() of editor "${tab.kind}"`, definition.title, fallback, tab)) : fallback;
    }

    function editorKindIcon(tab) {
        const definition = editorKindTable.get(tab && tab.kind);
        return definition ? String(callExtension(`icon() of editor "${tab.kind}"`, definition.icon, '', tab)) : '';
    }

    /* ---- Status bar and start page ---- */

    // { id, side: 'left' | 'right', order, render: () => null | { text, icon, tone, title, run } }
    function registerStatusItem(item) {
        const entry = Object.assign({ side: 'left', order: 100 }, item);
        return registerExtensionPoint(statusItemTable, 'status item', entry.id, entry, ['render']);
    }

    // What the status bar shows on one side now. run() is bound to the current window.
    function statusItems(side) {
        return byExtensionOrder(statusItemTable).filter(item => item.side === side).map(item => {
            const content = callExtension(`status item "${item.id}"`, item.render, null);
            if (!content) return null;
            return Object.assign({ text: '', icon: '', tone: '', title: '' }, content, {
                id: item.id, side: item.side, run: typeof content.run === 'function' ? bind(content.run) : null
            });
        }).filter(Boolean);
    }

    // { id, order, column: 'main' | 'side', render(host) => hasContent }, or a promise of it.
    function registerStartSection(section) {
        const entry = Object.assign({ column: 'main', order: 100 }, section);
        return registerExtensionPoint(startSectionTable, 'start section', entry.id, entry, ['render']);
    }

    // Fills one column of the start page. A section without content stays hidden, one that loads appears when it has some.
    function renderStartSections(host, column) {
        const instance = state;
        host.replaceChildren();
        byExtensionOrder(startSectionTable).filter(section => section.column === column).forEach(section => {
            const element = document.createElement('section');
            const where = `start section "${section.id}"`;
            element.className = 'cs-start-section';
            element.dataset.startSection = section.id;
            element.hidden = true;
            host.append(element);
            const result = callExtension(where, section.render, false, element);
            if (result && typeof result.then === 'function') {
                result.then(content => { if (isLiveInstance(instance)) element.hidden = !content; }, err => reportExtensionError(where, err));
            } else {
                element.hidden = !result;
            }
        });
    }

    /* ---- Events, per window ---- */

    // Called for a window, the listener belongs to it and ends with it. Called while the bundle loads, it hears every
    // window. The listener gets (payload, instance) and runs inside the window of the event. Returns the off function.
    function on(event, listener) {
        if (!STUDIO_EVENTS.has(event) || typeof listener !== 'function') {
            reportExtensionError(`listening to "${event}"`, new TypeError('there is no such event, or the listener is no function'));
            return () => {};
        }
        const table = state ? state.eventListeners || (state.eventListeners = new Map()) : studioListeners;
        if (!table.has(event)) table.set(event, new Set());
        // One entry per call: the same function may listen twice, and each off function ends only its own.
        const entry = { listener };
        table.get(event).add(entry);
        return () => { table.get(event).delete(entry); };
    }

    function emit(event, payload) {
        const instance = state;
        if (!STUDIO_EVENTS.has(event)) {
            reportExtensionError(`event "${event}"`, new TypeError('there is no such event'));
            return;
        }
        if (!isLiveInstance(instance)) return;
        const own = instance.eventListeners && instance.eventListeners.get(event);
        [...(studioListeners.get(event) || []), ...(own || [])].forEach(({ listener }) => {
            if (isLiveInstance(instance)) runWithInstance(instance, () => callExtension(`a listener of "${event}"`, listener, undefined, payload, instance));
        });
    }

    // For changes that concern every window, such as the shared settings.
    function emitToAll(event, payload) {
        Array.from(instances.values()).forEach(instance => runWithInstance(instance, () => emit(event, payload)));
    }
