    // Who calls a function, and what it calls (Shift+Alt+H): a view of the bottom dock with a tree. A row asks the server when
    // it is opened, so a tree of any size costs only what somebody looks at. A click goes to the call, or, while the tree shows
    // what is called, to the function itself. Where one function calls another several times, a button lists the places.

    const HIERARCHY_DIRECTIONS = {
        incoming: {
            method: 'callHierarchy/incomingCalls', icon: 'incoming', label: () => tr('codeStudio.callsIncoming', 'Called by'),
            none: () => tr('codeStudio.callsIncomingNone', 'Nobody calls this')
        },
        outgoing: {
            method: 'callHierarchy/outgoingCalls', icon: 'outgoing', label: () => tr('codeStudio.callsOutgoing', 'Calls'),
            none: () => tr('codeStudio.callsOutgoingNone', 'This calls nothing')
        }
    };
    const METHOD_NOT_FOUND = -32601;

    // state.callHierarchy: { language, name, path, workspaceId, direction, status: 'loading' | 'ready' | 'error', message, roots: { incoming, outgoing }, ask }
    async function lspActShowHierarchy(view) {
        const target = state;
        const ctx = lspActContext(view);
        const symbol = ctx && lspActSymbolAt(view);
        if (!symbol || !await lspActClient(target, ctx.language)) return;
        const { doc } = view.state;
        await runAsyncStep(target, () => startHierarchy({ language: ctx.language, path: ctx.path, name: symbol.name, position: symbol.position }));
        // The keyboard goes on in the tree, but not away from somebody who types already.
        if (isLiveInstance(target) && view.hasFocus && view.state.doc === doc) runWithInstance(target, () => focusView('call-hierarchy'));
    }

    async function startHierarchy({ language, path, name, position }) {
        const target = state;
        const before = target.callHierarchy;
        if (before) before.ask.abort();
        const data = target.callHierarchy = {
            language, path, name, workspaceId: target.workspaceId, direction: before ? before.direction : 'incoming', status: 'loading', message: '', roots: {}, ask: new AbortController()
        };
        showView('call-hierarchy');
        drawHierarchy();
        let items = null;
        let failure = null;
        try {
            items = await askHierarchy(target, data, 'textDocument/prepareCallHierarchy', { textDocument: { uri: CodeStudioLSPProtocol.uriForPath(path) }, position });
        } catch (err) {
            failure = err;
        }
        if (!hierarchyIsCurrent(target, data)) return;
        runWithInstance(target, () => {
            const [incoming, outgoing] = [0, 1].map(() => PLACES_MODEL.nodeFromItem(Array.isArray(items) ? items[0] : null, uri => CodeStudioLSPProtocol.pathForUri(uri)));
            if (incoming) Object.assign(data, { status: 'ready', name: incoming.name, roots: { incoming, outgoing } });
            else {
                Object.assign(data, {
                    status: 'error', failed: !!failure && !lspActNothingThere(failure), message: failure && !lspActNothingThere(failure) ? hierarchyErrorText(failure) : tr('codeStudio.callsNoFunction', '{{name}} is not a function that the language server knows.', { name })
                });
            }
            openHierarchyNode(data.roots[data.direction]);
            drawHierarchy();
        });
    }

    const hierarchyIsCurrent = (instance, data) => isLiveInstance(instance) && instance.callHierarchy === data && instance.workspaceId === data.workspaceId;
    const askHierarchy = (instance, data, method, params) => runWithInstance(instance, () => lspRequest(data.language, method, params, { timeoutMs: LSP_ACT_TIMEOUT_MS, signal: data.ask.signal }));

    function hierarchyErrorText(err) {
        if (lspActIsTimeout(err)) return tr('codeStudio.lspTimeout', 'The language server did not answer in time. Try again.');
        if (['disconnected', 'unavailable'].includes(err.message)) return tr('codeStudio.lspNotReady', 'No language server is ready for this file.');
        return tr('codeStudio.lspRequestFailed', 'Language server error: {{message}}', { message: lspActErrorText(err) });
    }

    // Opens a row and asks for its calls the first time, or again after an error.
    async function openHierarchyNode(node) {
        const instance = state;
        const data = instance.callHierarchy;
        if (!node || !data || node.loops || !node.path || node.state === 'loading') return;
        if (node.state === 'closed') {
            node.state = 'open';
            drawHierarchy();
            return;
        }
        if (node.state && node.state !== 'error') return;
        const direction = Object.keys(data.roots).find(name => data.roots[name] === hierarchyRootOf(node));
        node.state = 'loading';
        drawHierarchy();
        try {
            const answer = await askHierarchy(instance, data, HIERARCHY_DIRECTIONS[direction].method, { item: node.item });
            node.children = PLACES_MODEL.childrenFromCalls(answer, direction, node, uri => CodeStudioLSPProtocol.pathForUri(uri));
            node.state = node.children.length ? 'open' : 'none';
        } catch (err) {
            if (err.name === 'AbortError') return;
            node.state = 'error';
            node.message = err.code === METHOD_NOT_FOUND ? tr('codeStudio.callsNotOffered', '{{server}} does not offer this direction', { server: LSP_SERVER_NAMES[data.language] }) : hierarchyErrorText(err);
            node.final = err.code === METHOD_NOT_FOUND;
        }
        if (hierarchyIsCurrent(instance, data)) runWithInstance(instance, drawHierarchy);
    }

    function hierarchyRootOf(node) {
        let root = node;
        while (root.parent) root = root.parent;
        return root;
    }

    function toggleHierarchyNode(node) {
        if (node.state !== 'open') return openHierarchyNode(node);
        node.state = 'closed';
        drawHierarchy();
    }

    // Where a row leads: the first call of a caller, or the function that is called.
    function followHierarchyNode(node) {
        const { direction } = state.callHierarchy;
        if (!node.path) {
            flashStatus(LSP_TARGETS.definition.outside(node.name), 4000);
            return;
        }
        const place = direction === 'incoming' && node.places[0] ? node.places[0] : node;
        return lspActOpenLocation(node.path, place.line, place.character);
    }

    function hierarchyPlaces(node) {
        const path = state.callHierarchy.direction === 'incoming' ? node.path : node.parent && node.parent.path;
        return path ? node.places.map(place => ({ path, ...place })) : [];
    }

    /* ---- The view ---- */

    function mountHierarchy(host) {
        host.dataset.hierarchy = '';
        host.innerHTML = `<div class="cs-calls-head"><span class="cs-calls-title"></span><div class="cs-seg" role="radiogroup" aria-label="${esc(tr('codeStudio.callsDirection', 'Direction'))}">${Object.entries(HIERARCHY_DIRECTIONS).map(([id, { icon, label }]) => `<button type="button" role="radio" data-calls-direction="${id}">${csIcon(icon, 14)}<span>${esc(label())}</span></button>`).join('')}</div></div>
            <div class="cs-calls-scroll cs-scroll"><div class="cs-calls-rows" role="tree"></div></div><div class="cs-calls-page" hidden></div>`;
        const scroller = host.querySelector('.cs-calls-scroll');
        const list = createRowList(scroller.firstElementChild, {
            scroller, create: createHierarchyRow, update: drawHierarchyRow,
            activate: ({ node, note }) => (note ? note === 'error' && !node.final && openHierarchyNode(node) : followHierarchyNode(node)),
            key: hierarchyKey
        });
        const group = host.querySelector('.cs-seg');
        group.addEventListener('click', bind(event => {
            const button = event.target.closest('[data-calls-direction]');
            if (button) turnHierarchy(button.dataset.callsDirection);
        }));
        group.addEventListener('keydown', bind(event => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            turnHierarchy(state.callHierarchy.direction === 'incoming' ? 'outgoing' : 'incoming');
            group.querySelector('[aria-checked="true"]').focus();
        }));
        scroller.addEventListener('click', bind(onHierarchyButton));
        host.callsList = list;
        drawHierarchy();
        return {
            update: drawHierarchy,
            focus: () => { if (!list.focus(list.active)) group.querySelector('[aria-checked="true"]').focus(); },
            actions: () => [
                { id: 'refresh', icon: 'refresh', title: tr('codeStudio.refresh', 'Refresh'), run: renewHierarchy },
                { id: 'clear', icon: 'trash', title: tr('codeStudio.clearPanel', 'Clear'), run: clearHierarchy }
            ],
            dispose: () => list.dispose()
        };
    }

    function turnHierarchy(direction) {
        const data = state.callHierarchy;
        if (!data || data.direction === direction) return;
        data.direction = direction;
        const root = data.roots[direction];
        if (root && !root.state) openHierarchyNode(root);
        drawHierarchy();
    }

    function createHierarchyRow() {
        const row = document.createElement('div');
        row.className = 'cs-calls-row cs-row';
        row.setAttribute('role', 'treeitem');
        row.innerHTML = '<button type="button" class="cs-calls-turn" tabindex="-1" aria-hidden="true" data-calls-turn></button><span class="cs-outline-sign" aria-hidden="true"></span><span class="cs-row-label"></span><span class="cs-symbol-holder"></span>'
            + '<span class="cs-calls-loop" hidden></span><button type="button" class="cs-calls-count" data-calls-places hidden></button><span class="cs-calls-place"></span>';
        return row;
    }

    function drawHierarchyRow(row, { node, depth, note }) {
        const [turn, sign, name, holder, loop, count, place] = row.children;
        const { language } = state.callHierarchy;
        const [kind, letter] = SYMBOL_MODEL.signOfKind(node.kind, language);
        const opens = !note && !node.loops && !!node.path && node.state !== 'none';
        const open = ['open', 'loading'].includes(node.state);
        row.style.setProperty('--cs-depth', Math.min(depth, 12));
        setAttribute(row, 'aria-level', depth + 1);
        setAttribute(row, 'aria-expanded', opens && node.state !== 'error' ? String(open) : null);
        setAttribute(row, 'aria-busy', !note && node.state === 'loading' ? 'true' : null);
        setAttribute(row, 'data-note', note);
        setAttribute(row, 'data-outside-workspace', !note && !node.path ? '' : null);
        turn.classList.toggle('is-none', !opens);
        turn.disabled = !opens;
        const look = node.state === 'loading' ? 'loading' : open ? 'open' : 'closed';
        if (turn.dataset.look !== look) {
            turn.dataset.look = look;
            turn.innerHTML = look === 'loading' ? csIcon('loading', 12) : look === 'open' ? csIcon('chevron-down', 12) : csIcon('chevron-right', 12);
        }
        setAttribute(sign, 'data-kind', kind);
        setText(sign, note ? '' : letter || outlineSymbolSign(kind));
        setText(name, note ? hierarchyNote(node, note) : node.name);
        setText(holder, note ? '' : node.container);
        loop.hidden = !!note || !node.loops;
        setText(loop, loop.hidden ? '' : tr('codeStudio.callsLoop', 'calls itself again'));
        count.hidden = !!note || node.places.length < 2;
        if (!count.hidden) {
            setText(count, '×' + node.places.length);
            const title = tr('codeStudio.callsPlaces', 'Show all {{count}} calls', { count: node.places.length });
            setAttribute(count, 'title', title);
            setAttribute(count, 'aria-label', title);
        }
        const at = state.callHierarchy.direction === 'incoming' && node.places[0] ? node.places[0] : node;
        setText(place, note ? '' : node.path ? `${searchResultLabel(node.path)}:${at.line + 1}` : tr('codeStudio.callsLibrary', 'Library: {{file}}', { file: node.library }));
        setAttribute(row, 'title', note ? null : node.item.detail || node.name);
    }

    function hierarchyNote(node, note) {
        if (note === 'none') return HIERARCHY_DIRECTIONS[state.callHierarchy.direction].none();
        if (note === 'more') return lspActMoreText(node.more);
        return node.final ? node.message : tr('codeStudio.callsRetry', '{{message}} · Click to try again', { message: node.message.replace(/[.。।]$/, '') });
    }

    // Right opens and goes in, Left closes and goes out, as in the tree of the files. Escape goes back to the code.
    function hierarchyKey(event, { node, note }, index) {
        const { list } = state.callHierarchy;
        const { items } = list;
        if (event.key === 'Escape') {
            focusEditor();
            return true;
        }
        if (event.key === ' ') {
            if (!note) followHierarchyNode(node);
            return true;
        }
        if (event.key === 'ArrowRight') {
            if (note || node.loops || !node.path || node.state === 'none') return false;
            if (node.state === 'open') list.focus(index + 1);
            else openHierarchyNode(node);
            return true;
        }
        if (event.key !== 'ArrowLeft') return false;
        if (!note && node.state === 'open') toggleHierarchyNode(node);
        else {
            const parent = note ? node : node.parent;
            const at = parent ? items.findIndex(item => item.key === parent.key) : -1;
            if (at >= 0) list.focus(at);
        }
        return true;
    }

    function onHierarchyButton(event) {
        const row = event.target.closest('[data-row]');
        const item = row && state.callHierarchy.list.items.find(entry => entry.key === row.dataset.key);
        if (!item) return;
        if (event.target.closest('[data-calls-turn]')) toggleHierarchyNode(item.node);
        const places = event.target.closest('[data-calls-places]');
        if (places) lspActChoosePlace(null, hierarchyPlaces(item.node), item.node.name, places);
    }

    // What stands there instead of the tree. A word that is no function is an answer and not a failure.
    function hierarchyPage(data) {
        if (!data) return emptyPage('call-hierarchy', '', tr('codeStudio.callsEmpty', 'Place the cursor on a function and press {{key}} to see who calls it.', { key: shortcutText('Shift+Alt+H') }));
        if (data.status === 'loading') return lspActWaitingPage(tr('codeStudio.callsLoading', 'Looking for the calls of {{name}}…', { name: data.name }));
        return emptyPage(data.failed ? 'error' : 'call-hierarchy', '', data.message, { role: data.failed ? 'alert' : 'status' });
    }

    function drawHierarchy() {
        const host = viewHost('call-hierarchy');
        const data = state.callHierarchy;
        const list = host && host.callsList;
        if (!list) return;
        const ready = !!data && data.status === 'ready';
        if (data) data.list = list;
        setText(host.querySelector('.cs-calls-title'), data ? data.name : '');
        host.querySelector('.cs-calls-head').hidden = !data;
        host.querySelectorAll('[data-calls-direction]').forEach(button => {
            const chosen = !!data && button.dataset.callsDirection === data.direction;
            setAttribute(button, 'aria-checked', String(chosen));
            button.tabIndex = chosen ? 0 : -1;
            button.disabled = !ready;
        });
        host.querySelector('.cs-calls-scroll').hidden = !ready;
        const page = host.querySelector('.cs-calls-page');
        const html = ready ? '' : hierarchyPage(data);
        page.hidden = ready;
        if (page.callsShown !== html) page.innerHTML = page.callsShown = html;
        if (ready) list.set(PLACES_MODEL.treeRows(data.roots[data.direction]));
    }

    // The code has changed since: the same function is asked again, where it stands now.
    function renewHierarchy() {
        const data = state.callHierarchy;
        const root = data && data.roots[data.direction];
        if (!root || !root.path) return;
        const tab = lspActOpenTab(root.path);
        const same = tab ? symbolsOfTab(tab).filter(symbol => symbol.name === root.name && symbol.kind === 'function') : [];
        const symbol = same.find(entry => entry.container === root.container) || same[0];
        const position = symbol ? { line: symbol.line - 1, character: symbol.column - 1 } : { line: root.line, character: root.character };
        return startHierarchy({ language: data.language, path: root.path, name: root.name, position });
    }

    function clearHierarchy() {
        if (!state.callHierarchy) return;
        state.callHierarchy.ask.abort();
        state.callHierarchy = null;
        renderLayout();
    }

    on('workspace', () => { if (state.callHierarchy && state.callHierarchy.workspaceId !== state.workspaceId) clearHierarchy(); });

    registerView({
        id: 'call-hierarchy', dock: 'bottom', order: 26, icon: 'call-hierarchy', shortcut: 'Shift+Alt+H', title: () => tr('codeStudio.callsView', 'Calls'), when: () => !!state.callHierarchy, mount: mountHierarchy
    });

    registerStudioCommands('go', [
        ['lsp-call-hierarchy', () => tr('codeStudio.lspCallHierarchy', 'Show Call Hierarchy'), {
            icon: 'call-hierarchy', shortcut: 'Shift+Alt+H', mac: 'Control+Alt+H', scope: 'text', needsFile: true, why: () => lspWhyNot('callHierarchyProvider'), when: () => !lspWhyNot('callHierarchyProvider'), run: () => lspActPaletteAction(lspActShowHierarchy)
        }]
    ]);
