    // Watch expressions. Package D3. They are in debugStore().watch, locked like the conditions of breakpoints, and only the user
    // writes them: nothing of a project does. They are evaluated in the chosen frame, and only while the section is open.
    //   addWatch(text)     puts it into the list; without a text the field for a new one gets the keyboard
    //   mountDebugWatch(host) -> { show(sheet), draw(), load(), add(text), reveal(text), focus(), dispose() }   sheet: see debug-view.js

    const DEBUG_NEW_WATCH = 'new';
    const DEBUG_DRAG_FROM = 4; // px

    // The words of the three debuggers for a name that does not exist at this place.
    const DEBUG_UNKNOWN = /could not find symbol|NameError|ReferenceError|is not defined|undeclared name|has no member|AttributeError|KeyError/i;

    function addWatch(text = '') {
        if (!showView('debug')) return;
        setSectionOpen('debug-watch', true);
        const { debugView: view } = state;
        if (!view) return;
        drawDebugView(view);
        if (!text) {
            view.watch.add(selectedWatchText());
            return;
        }
        if (debugStore().watch.some(item => item.text === text) || changeWatches(list => [...list, { id: newDebugId().slice(0, 12), text }])) view.watch.reveal(text);
    }

    // What is selected in the code is most likely what somebody wants to see.
    function selectedWatchText() {
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        if (!view || !view.state || !view.state.selection) return '';
        const { from, to } = view.state.selection.main;
        const text = to - from > 200 ? '' : view.state.doc.sliceString(from, to).trim();
        return text.includes('\n') ? '' : text;
    }

    // True when the list is another one now.
    function changeWatches(change) {
        const refused = changeDebugStore(store => { store.watch = change(store.watch); });
        if (refused === 'watch') flashStatus(tr('codeStudio.debugWatchFull', 'There is no room for more expressions. Remove one first.'), 6000);
        else if (refused === 'text') flashStatus(tr('codeStudio.debugWatchLong', 'This expression is too long to be watched.'), 6000);
        return !refused || refused === 'storage';
    }

    function mountDebugWatch(host) {
        host.innerHTML = '<div></div><div class="cs-debug-drop" hidden></div>';
        const watch = { host, drop: host.lastElementChild, sheet: null, drag: null };
        // An empty list says what it is for.
        const none = studioButton('cs-row cs-debug-watch-none', () => startWatch(watch, selectedWatchText()));
        setText(none, tr('codeStudio.debugWatchAdd', 'Watch an expression…'));
        host.append(none);
        watch.none = none;
        const tree = createDebugTree(host.firstElementChild, {
            program: () => watch.sheet.program, scroller: host, edit: true, label: tr('codeStudio.debugWatches', 'Watch'),
            own: {
                shown: row => watchWords(watch, row), edit: row => editWatch(watch, row.key), key: (event, row) => keyInWatch(watch, event, row), menu: row => watchMenu(watch, row), retry: row => askForWatch(watch, row.key)
            }
        });
        watch.tree = tree;
        wireWatchDrag(watch);
        return {
            show(sheet) {
                // A program that starts once more keeps its sheet, but not the values on it.
                if (watch.sheet === sheet && tree.model === sheet.watch) return;
                watch.sheet = sheet;
                tree.editing = null;
                tree.model = sheet.watch;
            },
            draw() {
                arrangeWatches(watch);
                tree.draw();
            },
            load: () => loadWatches(watch),
            add: text => startWatch(watch, text),
            reveal(text) {
                const at = tree.rows.findIndex(row => row.node.name === text && !row.parent);
                if (at >= 0) tree.list.reveal(tree.rows[at].key);
            },
            focus: () => (tree.rows.length ? tree.list.focus(tree.list.active) : (none.focus(), true)),
            dispose: tree.dispose
        };
    }

    const watchKey = ({ id, text }) => `${id} ${text}`;

    function watchOf(key) { return debugStore().watch.find(item => watchKey(item) === key) || null; }

    function arrangeWatches({ tree, none }) {
        const { editing } = tree;
        const roots = debugStore().watch.map(item => ({ key: watchKey(item), name: item.text }));
        if (editing && editing.path === DEBUG_NEW_WATCH) roots.push({ key: DEBUG_NEW_WATCH, name: '' });
        DEBUG_VALUES.arrangeRoots(tree.model, roots);
        none.hidden = roots.length > 0;
    }

    /* ---- Values ---- */

    // All of them at first, then the parts of the open ones: the client sends four at a time, in this order.
    function loadWatches(watch) {
        const { tree } = watch;
        arrangeWatches(watch);
        tree.model.roots.filter(key => key !== DEBUG_NEW_WATCH && !tree.model.nodes.get(key).fresh).forEach(key => askForWatch(watch, key));
        tree.draw();
    }

    function askForWatch(watch, key) {
        const { sheet, tree } = watch;
        const { model } = tree;
        const { round } = model;
        const { program, refusals, asked } = sheet;
        const item = watchOf(key);
        if (!item || !program || program.state !== 'paused' || !program.focus.frame || asked.has(key)) return;
        asked.add(key);
        program.evaluate(item.text, { context: 'watch' }).then(bind(answer => {
            if (model.round !== round || answer.why === 'old') return;
            asked.delete(key);
            refusals.delete(key);
            if (!answer.ok) refusals.set(key, answer.why === 'silent' ? '' : answer.text);
            DEBUG_VALUES.useRoot(model, { key, name: item.text, item: answer.ok ? { ...answer.value, name: item.text } : null, note: answer.why === 'silent' ? { why: 'silent', text: '' } : null });
            if (tree.model !== model) return;
            tree.load();
            tree.drawSoon();
        }));
    }

    // A name that is not known here is nothing to be worried about: at the next stop it can be.
    function watchWords({ sheet }, { key, node }) {
        const refusal = DEBUG_VALUES.coverRefusal(node.name, sheet.refusals.get(key));
        if (node.item || !refusal) return null;
        return { text: DEBUG_UNKNOWN.test(refusal) ? tr('codeStudio.debugUnknownHere', 'not known here') : refusal, tone: 'muted', title: refusal };
    }

    /* ---- Changing the list ---- */

    function startWatch(watch, text) {
        watch.tree.editing = { path: DEBUG_NEW_WATCH };
        arrangeWatches(watch);
        openWatchField(watch, DEBUG_NEW_WATCH, text);
        return true;
    }

    function editWatch(watch, key) {
        const item = watchOf(key);
        if (item) openWatchField(watch, key, item.text);
    }

    function openWatchField(watch, key, text) {
        openDebugField(watch.tree, {
            path: key, text, whole: true, hint: tr('codeStudio.debugWatchHint', 'Expression, for instance len(items)'), label: tr('codeStudio.debugWatchField', 'Expression to watch'),
            send: typed => takeWatch(watch, key, typed.trim(), true), left: typed => takeWatch(watch, key, typed.trim(), false)
        });
    }

    // An empty field takes nothing away: for that there is a key, and it can be undone.
    function takeWatch(watch, key, text, focus) {
        const { tree } = watch;
        const old = watchOf(key);
        const again = debugStore().watch.find(item => item.text === text && item !== old);
        if (text && !again && !(old && old.text === text)) {
            const item = { id: old ? old.id : newDebugId().slice(0, 12), text };
            tree.editing = { ...tree.editing, busy: true };
            if (!changeWatches(list => (old ? list.map(other => (other.id === old.id ? item : other)) : [...list, item]))) {
                tree.editing.busy = false;
                return;
            }
        }
        tree.editing = null;
        loadWatches(watch);
        const at = tree.rows.findIndex(row => !row.parent && (text ? row.node.name === text : row.key === key));
        if (focus && tree.rows.length) tree.list.focus(at < 0 ? tree.rows.length - 1 : at);
    }

    function removeWatch(key) {
        const item = watchOf(key);
        if (!item) return;
        const at = debugStore().watch.indexOf(item);
        changeWatches(list => list.filter(({ id }) => id !== item.id));
        const back = () => { changeWatches(list => (list.some(({ id }) => id === item.id) ? list : [...list.slice(0, at), { ...item }, ...list.slice(at)])); };
        showNotice({ text: tr('codeStudio.debugWatchRemoved', 'The expression is no longer watched'), actions: [{ id: 'undo', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: back }] });
    }

    function moveWatch(watch, key, to) {
        const { watch: list } = debugStore();
        const from = list.findIndex(item => watchKey(item) === key);
        if (from < 0 || to < 0 || to >= list.length || to === from) return;
        changeWatches(now => {
            const next = [...now];
            next.splice(to, 0, ...next.splice(from, 1));
            return next;
        });
        const at = watch.tree.rows.findIndex(row => row.key === key);
        if (at >= 0 && watch.host.contains(document.activeElement)) watch.tree.list.focus(at);
    }

    function keyInWatch(watch, event, { key }) {
        const at = debugStore().watch.findIndex(item => watchKey(item) === key);
        const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (event.ctrlKey || event.metaKey) return false;
        if (event.altKey) {
            if (!step) return false;
            moveWatch(watch, key, at + step);
            return true;
        }
        if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
        removeWatch(key);
        return true;
    }

    function watchMenu(watch, { key }) {
        const { watch: list } = debugStore();
        const at = list.findIndex(item => watchKey(item) === key);
        return [
            { id: 'edit-watch', label: tr('codeStudio.debugWatchEdit', 'Edit expression'), icon: 'edit', shortcut: shortcutText('F2'), run: () => editWatch(watch, key) },
            { id: 'up', label: tr('codeStudio.debugMoveUp', 'Move up'), icon: 'chevron-up', shortcut: shortcutText('Alt+Up'), hidden: at < 1, run: () => moveWatch(watch, key, at - 1) },
            { id: 'down', label: tr('codeStudio.debugMoveDown', 'Move down'), icon: 'chevron-down', shortcut: shortcutText('Alt+Down'), hidden: at >= list.length - 1, run: () => moveWatch(watch, key, at + 1) },
            { type: 'separator' },
            { id: 'remove', label: tr('codeStudio.auraDrop', 'Remove'), icon: 'trash', shortcut: shortcutText('Delete'), run: () => removeWatch(key) },
            { id: 'remove-all', label: tr('codeStudio.debugWatchClear', 'Remove all'), hidden: list.length < 2, run: () => clearWatches() }
        ];
    }

    function clearWatches() {
        const before = debugStore().watch.map(item => ({ ...item }));
        changeWatches(() => []);
        const back = () => { changeWatches(list => [...before, ...list.filter(({ id }) => !before.some(item => item.id === id))]); };
        showNotice({ text: tr('codeStudio.debugWatchesRemoved', 'No expression is watched any more'), actions: [{ id: 'undo', label: tr('codeStudio.undo', 'Undo'), icon: 'undo', run: back }] });
    }

    /* ---- Dragging ---- */

    // With the mouse. A finger scrolls here, and has the menu.
    function wireWatchDrag(watch) {
        const { host, tree, drop } = watch;
        const roots = () => [...tree.host.children].filter(element => element.dataset.kind === 'value' && element.getAttribute('aria-level') === '1');
        const placeOf = event => {
            const rows = roots();
            const at = rows.findIndex(element => { const box = element.getBoundingClientRect(); return event.clientY < box.top + box.height / 2; });
            return at < 0 ? rows.length : at;
        };
        const show = to => {
            const rows = roots();
            const box = host.getBoundingClientRect();
            const last = tree.host.lastElementChild.getBoundingClientRect().bottom;
            drop.hidden = false;
            drop.style.top = `${(rows[to] ? rows[to].getBoundingClientRect().top : last) - box.top + host.scrollTop - 1}px`;
        };
        const end = () => {
            const { drag } = watch;
            watch.drag = null;
            drop.hidden = true;
            if (drag && drag.element) drag.element.classList.remove('is-dragged');
            return drag;
        };
        tree.host.addEventListener('pointerdown', bind(event => {
            const element = event.target.closest('[data-row]');
            if (event.button || event.pointerType === 'touch' || tree.editing || !element || event.target.closest('button, input') || !roots().includes(element) || roots().length < 2) return;
            watch.drag = { id: event.pointerId, element, key: element.dataset.key, from: event.clientY, to: -1 };
        }));
        tree.host.addEventListener('pointermove', bind(event => {
            const { drag } = watch;
            if (!drag || event.pointerId !== drag.id) return;
            if (drag.to < 0) {
                if (Math.abs(event.clientY - drag.from) < DEBUG_DRAG_FROM) return;
                tree.host.setPointerCapture(drag.id);
                drag.element.classList.add('is-dragged');
            }
            drag.to = placeOf(event);
            show(drag.to);
        }));
        tree.host.addEventListener('pointerup', bind(event => {
            const drag = end();
            if (!drag || drag.to < 0 || event.pointerId !== drag.id) return;
            const from = debugStore().watch.findIndex(item => watchKey(item) === drag.key);
            moveWatch(watch, drag.key, drag.to > from ? drag.to - 1 : drag.to);
            // The click that follows belongs to the dragging, it does not open the row.
            tree.host.addEventListener('click', stopDebugClick, { capture: true, once: true });
            setTimeout(() => tree.host.removeEventListener('click', stopDebugClick, { capture: true }), 0);
        }));
        ['pointercancel', 'lostpointercapture'].forEach(type => tree.host.addEventListener(type, bind(() => end())));
        tree.host.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || !watch.drag) return;
            event.stopPropagation();
            end();
        }), { capture: true });
    }

    function stopDebugClick(event) { event.stopPropagation(); }

    registerStudioCommands('debug', [
        ['debug-watch-add', () => tr('codeStudio.debugWatchAdd', 'Watch an expression…'), { icon: 'eye', run: () => addWatch() }]
    ]);
