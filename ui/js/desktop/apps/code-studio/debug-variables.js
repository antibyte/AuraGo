    // The tree of values. Package D3. There is one of it: variables, watch expressions, the hover of the editor (D4) and the
    // console (D5) show the same rows. debug-variables-model.js knows what is open, changed and covered.
    //   renderVariableTree(host, item, options) -> { update(item), end(), focus(), dispose() }     item: a value, see dap-items.js
    //     program    whose value it is, the one with the controls without it
    //     name       what stands before the value, '' for nothing. Without it the name of the item
    //     open       its parts are there at once
    //     bare       only its parts, for a value that already stands somewhere else
    //     label      what a screen reader says for the tree
    //     scroller   the element that scrolls, host without it
    //     changed()  the rows are other ones now, for a box that has to fit them
    //     leave(-1 | 1)   the arrow keys went beyond the first or the last row
    //     When the program goes on, what is there stays, and what was not opened before cannot be opened any more: a row says that.
    //     After end() it has no arrow either, and its title says why.
    //   createDebugTree(host, options) -> tree     the same for a list of the view, see debugVariablesSection() and debug-watch.js
    //     program(), label, scroller, leave, changed
    //     edit       values may be changed
    //     own        for the rows at the top, where they are more than a value: { key(event, row) -> bool, edit(row), menu(row) ->
    //                items, shown(row) -> { text, tone, title }, retry(row) }
    //     tree.model, .draw(), .drawSoon(), .load(), .rows, .list, .editing
    //   openDebugField(tree, { path, text, hint, label, whole, send(text), left(text) })    a field in the place of a value, or of the
    //     whole row. left: it lost the keyboard. failDebugField(tree, editing, text) says below it what is wrong
    //   foldWithKeys(), debugTyping(), keepDebugFieldKeys()    the keys of a tree and of a field in it, for debug-stack.js too

    const DEBUG_VALUES = window.CodeStudioDebugVariablesModel;
    const DEBUG_SIGNS = window.CodeStudioHiddenSigns;
    const DEBUG_DEPTH = 14;         // further to the right there is no room for a value
    const DEBUG_TITLE = 1200;
    const DEBUG_TYPING_MS = 800;

    // Names in our own sentences come out of tr() with a pair of signs around what is written from right to left: no points for those.
    const debugMark = text => DEBUG_SIGNS.mark(text, { pairs: true }).text;

    function createDebugTree(host, options) {
        const tree = { host, options, model: DEBUG_VALUES.newTree(), rows: [], editing: null, frame: 0, off: false, typed: debugTyping() };
        host.classList.add('cs-debug-tree');
        host.setAttribute('role', 'tree');
        host.setAttribute('aria-label', options.label);
        tree.list = createRowList(host, {
            scroller: options.scroller, create: row => debugRowElement(tree, row), update: (element, row) => drawDebugRow(tree, element, row), kind: row => (row.kind === 'group' ? 'value' : row.kind),
            activate: (row, event) => activateDebugRow(tree, row, event), key: (event, row, index) => keyInDebugTree(tree, event, row, index), menu: (event, row) => openDebugRowMenu(tree, event, row),
            leave: options.leave
        });
        host.addEventListener('dblclick', bind(event => {
            const row = debugRowOf(tree, event.target);
            if (row && !event.target.closest('button, input') && startDebugEdit(tree, row)) event.preventDefault();
        }));
        tree.draw = () => { cancelAnimationFrame(tree.frame); tree.frame = 0; if (!tree.off) drawDebugTree(tree); };
        // Answers come one by one, and nobody sees more than one picture for each frame.
        tree.drawSoon = () => { if (!tree.frame && !tree.off) tree.frame = requestAnimationFrame(bind(tree.draw)); };
        tree.load = () => loadDebugParts(tree);
        tree.dispose = () => { tree.off = true; cancelAnimationFrame(tree.frame); tree.list.dispose(); };
        return tree;
    }

    // Asks for what is open. An answer to a question of an earlier stop is nothing any more.
    function loadDebugParts(tree) {
        const { model, options } = tree;
        const { round } = model;
        const program = options.program();
        if (!program || tree.off) return;
        for (let next = DEBUG_VALUES.toLoad(model); next.length; next = next.some(node => !node.busy) ? DEBUG_VALUES.toLoad(model) : []) {
            next.forEach(node => {
                const asked = DEBUG_VALUES.partsOf(model, node);
                if (!asked) {
                    DEBUG_VALUES.useParts(model, node);
                    return;
                }
                DEBUG_VALUES.beginLoad(model, node);
                program.variables(asked.item, asked.options).then(bind(answer => {
                    if (tree.off || model.round !== round || model.nodes.get(node.path) !== node) return;
                    if (answer.ok) DEBUG_VALUES.useParts(model, node, answer.value);
                    else DEBUG_VALUES.failLoad(model, node, { ...answer, why: ['old', 'over', 'closed'].includes(answer.why) ? options.gone || 'old' : answer.why });
                    // While another program is in front its rows wait until it is chosen again.
                    if (tree.model !== model) return;
                    loadDebugParts(tree);
                    tree.drawSoon();
                }));
            });
        }
    }

    function drawDebugTree(tree) {
        const { model, editing } = tree;
        const rows = DEBUG_VALUES.rowsOf(model);
        if (editing) {
            const at = rows.findIndex(row => row.key === editing.path);
            if (at < 0) tree.editing = null; // The variable is gone, and with it what was typed for it.
            else if (editing.note) rows.splice(at + 1, 0, { ...rows[at], key: editing.path + ' mistake', kind: 'mistake', text: editing.note });
        }
        tree.rows = rows;
        // One plain value in a small box needs no room for an arrow.
        if (tree.options.flat) tree.host.classList.toggle('is-flat', !rows.some(({ parts }) => parts));
        tree.list.set(rows);
        if (tree.options.changed) tree.options.changed(rows);
        if (tree.options.edit) debugValuesArrived(); // The lists of the view. What they have stands behind the code too.
    }

    /* ---- Rows ---- */

    function debugRowOf(tree, target) {
        const element = target.closest('[data-row]');
        return element && tree.host.contains(element) ? tree.rows.find(({ key }) => key === element.dataset.key) || null : null;
    }

    function debugRowElement(tree, { kind }) {
        const element = document.createElement('div');
        element.className = 'cs-row cs-debug-row';
        element.setAttribute('role', 'treeitem');
        element.dataset.kind = kind;
        if (kind === 'more') {
            element.innerHTML = '<span class="cs-debug-say"></span>';
        } else if (kind === 'note' || kind === 'mistake') {
            element.innerHTML = '<span class="cs-debug-say"></span>';
            if (kind === 'mistake') element.firstChild.setAttribute('role', 'alert');
        } else {
            element.innerHTML = `<span class="cs-debug-fold">${csIcon('chevron-right', 12)}</span><span class="cs-debug-name"></span><span class="cs-debug-type"></span><span class="cs-debug-text"></span>`;
        }
        return element;
    }

    function drawDebugRow(tree, element, row) {
        const depth = String(Math.min(row.level - 1, DEBUG_DEPTH));
        if (element.dataset.depth !== depth) {
            element.dataset.depth = depth;
            element.style.setProperty('--cs-depth', depth);
        }
        setAttribute(element, 'aria-level', row.level);
        if (row.kind === 'more') return drawDebugMore(element, row);
        if (row.kind === 'note' || row.kind === 'mistake') return drawDebugNote(tree, element, row);
        return drawDebugValue(tree, element, row);
    }

    function drawDebugMore(element, { left }) {
        const count = Math.min(left, DEBUG_VALUES.PAGE);
        setText(element.firstChild, count === 1 ? tr('codeStudio.debugMoreOne', 'Show 1 more') : tr('codeStudio.debugMore', 'Show {{count}} more', { count: formatNumber(count) }));
    }

    function drawDebugNote(tree, element, row) {
        const text = row.kind === 'mistake' ? row.text : debugNoteText(tree, row);
        setText(element.firstChild, debugMark(text));
        setAttribute(element, 'title', text.length > 40 ? text : null);
        const again = row.kind === 'note' && !!row.note && ['silent', 'refused', 'large'].includes(row.note.why);
        const button = element.children[1];
        if (again && !button) {
            const retry = studioButton('cs-debug-retry', event => {
                const now = debugRowOf(tree, event.target);
                if (!now) return;
                DEBUG_VALUES.retryLoad(tree.model, now.node);
                if (isOwnRow(tree, now) && !now.node.item) tree.options.own.retry(now); // Not its parts are missing, but the value itself.
                tree.load();
                tree.draw();
            });
            retry.textContent = tr('codeStudio.tryAgain', 'Try again');
            element.append(retry);
        } else if (!again && button) {
            button.remove();
        }
    }

    // Why there is nothing below a row. The words of the adapter only where they are all there is.
    function debugNoteText(tree, row) {
        const { note, node } = row;
        if (note) {
            switch (note.why) {
                case 'silent': return tr('codeStudio.debugNoAnswer', 'No answer');
                case 'large': return tr('codeStudio.debugTooLarge', 'That is too much for one answer');
                case 'gone': return tr('codeStudio.debugGone', 'The program has gone on. Only this text is left.');
                default: return note.text || tr('codeStudio.debugNoValue', 'The debugger does not say');
            }
        }
        return node.kind === 'scope' ? tr('codeStudio.debugNoVariables', 'No variables') : tr('codeStudio.debugEmpty', 'Empty');
    }

    function drawDebugValue(tree, element, row) {
        const { node, kind, open, parts } = row;
        const [, name, type, text] = element.children;
        const shown = DEBUG_VALUES.shownOf(tree.model, node);
        const own = isOwnRow(tree, row) ? tree.options.own.shown(row) : null;
        const editing = tree.editing && tree.editing.path === row.key ? tree.editing : null;
        // An open one shows its parts. Their summary beside it would only say it twice.
        const value = own && own.text !== undefined ? own.text : open ? '' : shown.text;
        element.classList.toggle('is-changed', !!node.changed && !open && !editing);
        element.classList.toggle('is-muted', !!(node.item && node.item.internal));
        element.classList.toggle('is-busy', !!node.busy && !node.kids);
        setAttribute(element, 'aria-expanded', parts ? String(open) : null);
        setAttribute(element, 'aria-setsize', row.size);
        setAttribute(element, 'aria-posinset', row.place);
        setAttribute(element, 'data-value', kind);
        const label = kind === 'scope' ? debugScopeName(node.name) : debugGroupName(node) || shown.name;
        setText(name, debugMark(label));
        setText(type, kind === 'value' ? debugMark(open && node.item ? shown.fullType : shown.type) : '');
        setText(text, debugMark(value.slice(0, 600)));
        setAttribute(text, 'data-tone', own && own.tone !== undefined ? own.tone : shown.covered && value === DEBUG_VALUES.COVER ? '' : DEBUG_VALUES.toneOf(value));
        setAttribute(element, 'title', kind === 'value' ? debugMark([[label, shown.fullType].filter(Boolean).join(': '), own && own.title || shown.text, node.ended && tr('codeStudio.debugNotOpenable', 'cannot be opened any more')].filter(Boolean).join('\n').slice(0, DEBUG_TITLE)) : null);
        setAttribute(element, 'aria-description', [node.changed && !open ? tr('codeStudio.debugChanged', 'changed') : '', shown.covered && !open ? tr('codeStudio.debugCovered', 'covered') : ''].filter(Boolean).join(', ') || null);
        drawDebugEye(tree, element, shown.secret && !open && !editing ? shown : null);
        drawDebugField(tree, element, editing);
    }

    // The names of the adapters are the same in every language. Behind the colon js-debug writes the function.
    function debugScopeName(name) {
        const [head, ...rest] = name.split(':');
        const known = {
            Local: () => tr('codeStudio.debugScopeLocal', 'Local'), Locals: () => tr('codeStudio.debugScopeLocal', 'Local'), Global: () => tr('codeStudio.debugScopeGlobal', 'Global'),
            Globals: () => tr('codeStudio.debugScopeGlobal', 'Global'), Arguments: () => tr('codeStudio.debugScopeArguments', 'Arguments'), Module: () => tr('codeStudio.debugScopeModule', 'Module')
        }[head.trim()];
        return [known ? known() : head.trim(), ...rest.map(part => part.trim())].join(': ');
    }

    // Delve counts the results that have no name in the code. debugpy puts what Python has made itself into groups. They have no value and no type, unlike a key with such a name.
    function debugGroupName({ item }) {
        const [, result] = /^~r(\d+)$/.exec(item ? item.name : '') || [];
        if (result) return Number(result) ? tr('codeStudio.debugResultNumber', 'Return value {{number}}', { number: Number(result) + 1 }) : tr('codeStudio.debugResult', 'Return value');
        if (!item || item.value || item.type) return '';
        switch (item.name) {
            case 'special variables': return tr('codeStudio.debugGroupSpecial', 'Special variables');
            case 'function variables': return tr('codeStudio.debugGroupFunctions', 'Functions');
            case 'class variables': return tr('codeStudio.debugGroupClasses', 'Classes');
            case 'protected variables': return tr('codeStudio.debugGroupProtected', 'Protected variables');
            default: return '';
        }
    }

    function drawDebugEye(tree, element, shown) {
        let eye = element.querySelector('.cs-debug-eye');
        if (!shown) {
            if (eye) eye.remove();
            return;
        }
        if (!eye) {
            eye = studioButton('cs-debug-eye', event => {
                const row = debugRowOf(tree, event.target);
                if (!row) return;
                DEBUG_VALUES.uncover(tree.model, row.node, DEBUG_VALUES.shownOf(tree.model, row.node).covered);
                tree.draw();
            });
            element.append(eye);
        }
        const label = shown.covered ? tr('codeStudio.debugShowValue', 'Show the value') : tr('codeStudio.debugCoverValue', 'Cover the value');
        setIcon(eye, shown.covered ? 'eye' : 'eye-off', 14);
        setAttribute(eye, 'title', label);
        setAttribute(eye, 'aria-label', label);
    }

    /* ---- Mouse, keyboard and menu ---- */

    const isOwnRow = (tree, row) => !!tree.options.own && row.kind === 'value' && !row.parent;

    function toggleDebugRow(tree, row, open = !row.open) {
        DEBUG_VALUES.setOpen(tree.model, row.node, open);
        tree.load();
        tree.draw();
    }

    function activateDebugRow(tree, row, event) {
        const typed = event && event.type === 'keydown';
        if (row.kind === 'more') {
            DEBUG_VALUES.showMore(tree.model, row.node);
            tree.draw();
        } else if (row.kind === 'note' || row.kind === 'mistake') {
            const button = event && event.target.querySelector && event.target.querySelector('button');
            if (typed && button) button.click();
        } else if (row.parts) {
            toggleDebugRow(tree, row);
        } else if (typed) {
            startDebugEdit(tree, row);
        }
    }

    // Right opens and goes in, left closes and goes out. True when it was one of them.
    function foldWithKeys(list, rows, event, row, index, toggle) {
        if (event.ctrlKey || event.metaKey || event.altKey) return false;
        if (event.key === 'ArrowRight') {
            if (row.parts && !row.open) toggle(row);
            else if (row.open && rows[index + 1] && rows[index + 1].level > row.level) list.focus(index + 1);
            else return false; // The buttons in the row.
            return true;
        }
        if (event.key !== 'ArrowLeft') return false;
        const above = rows.findIndex(({ key }) => key === row.parent);
        if (row.parts && row.open) toggle(row);
        else if (above >= 0) list.focus(above);
        return true;
    }

    function keyInDebugTree(tree, event, row, index) {
        const { options, list, rows } = tree;
        if (isOwnRow(tree, row) && options.own.key(event, row)) return true;
        if (foldWithKeys(list, rows, event, row, index, other => toggleDebugRow(tree, other))) return true;
        const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
        if (event.key === 'F2' && plain) {
            if (!startDebugEdit(tree, row)) flashStatus(debugEditReason(tree, row), 4000);
            return true;
        }
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'c' && row.kind === 'value' && row.node.item) {
            copyDebugValue(tree, row);
            return true;
        }
        if (event.key === ' ' && plain && row.parts && !tree.typed.goesOn()) {
            toggleDebugRow(tree, row);
            return true;
        }
        const next = plain ? tree.typed(event, rows.map(({ kind, node }) => (['more', 'note', 'mistake'].includes(kind) ? '' : node.name)), index) : -1;
        if (next >= 0) list.focus(next);
        return next !== -1;
    }

    // Typing finds a name: the first letters of it, and the same letter again goes on to the next one. Answers the place, -1 for a
    // key that is none of it, and -2 when nothing fits.
    function debugTyping() {
        let typed = '';
        let last = 0;
        const find = (event, names, from) => {
            const now = Date.now();
            if (now - last > DEBUG_TYPING_MS) typed = '';
            if (event.key.length !== 1 || (event.key === ' ' && !typed)) return -1;
            typed += event.key.toLowerCase();
            last = now;
            const wanted = typed.split('').every(sign => sign === typed[0]) ? typed[0] : typed;
            const start = wanted.length === 1 ? from + 1 : from;
            for (let step = 0; step < names.length; step++) {
                const at = (start + step) % names.length;
                if (names[at].replace(/^["'`[(]+/, '').toLowerCase().startsWith(wanted)) return at;
            }
            return -2;
        };
        return Object.assign(find, { goesOn: () => !!typed && Date.now() - last <= DEBUG_TYPING_MS });
    }

    function openDebugRowMenu(tree, event, row) {
        const { options } = tree;
        const { node } = row;
        if (['more', 'note', 'mistake'].includes(row.kind) || tree.editing) return;
        const own = isOwnRow(tree, row) ? options.own.menu(row) : null;
        const { item } = node;
        const reason = debugEditReason(tree, row);
        openMenu(event, [
            { id: 'open', label: row.open ? tr('codeStudio.collapse', 'Collapse') : tr('codeStudio.debugOpenValue', 'Open'), icon: row.open ? 'chevron-down' : 'chevron-right', hidden: !row.parts, run: () => toggleDebugRow(tree, row) },
            { type: 'separator' },
            { id: 'copy', label: tr('codeStudio.debugCopyValue', 'Copy value'), icon: 'copy', shortcut: shortcutText('Ctrl+C'), hidden: !item, run: () => copyDebugValue(tree, row) },
            { id: 'copy-name', label: tr('codeStudio.debugCopyName', 'Copy name'), hidden: node.kind !== 'value' || !!own, run: () => copyDebugText(node.name) },
            { id: 'edit', label: tr('codeStudio.debugSetValue', 'Change value'), icon: 'edit', shortcut: shortcutText('F2'), hidden: !item || !options.edit || !!own, disabled: !!reason, reason, run: () => startDebugEdit(tree, row) },
            { type: 'separator' },
            { id: 'watch', label: tr('codeStudio.debugWatch', 'Watch'), icon: 'eye', hidden: !item || !item.path || !!own, run: () => addWatch(item.path) },
            {
                id: 'console', label: tr('codeStudio.debugEvaluate', 'Evaluate in the console'), icon: 'debug-console', hidden: !item || !item.path || typeof evaluateInConsole !== 'function',
                run: () => evaluateInConsole(item.path)
            },
            { type: 'separator' },
            ...(own || [])
        ], { label: node.name });
    }

    function copyDebugText(text) { writeClipboardText(text, document.activeElement).then(bind(flashClipboard)); }

    // Complete, not as it is shown: the debugger cuts long values itself, except for this question.
    async function copyDebugValue(tree, row) {
        const instance = state;
        const { item } = row.node;
        const program = tree.options.program();
        const back = document.activeElement;
        let { value } = item;
        if (item.path && program && program.can.evaluate && (item.ref > 0 || value.length > 60)) {
            const answer = await program.evaluate(item.path, { context: 'clipboard' });
            if (answer.ok) value = answer.value.value;
        }
        const { covered } = DEBUG_VALUES.shownOf(tree.model, row.node);
        const copied = await writeClipboardText(value, back);
        bindInstance(instance, () => {
            if (!copied || !covered) flashClipboard(copied);
            else flashStatus(tr('codeStudio.debugCopiedCovered', 'Copied. The value that is covered here is readable in the clipboard.'), 6000);
        })();
    }

    /* ---- Changing a value ---- */

    // '' when it can be changed.
    function debugEditReason(tree, row) {
        const program = tree.options.program();
        const { item, fresh } = row.node;
        if (!tree.options.edit || row.kind !== 'value' || !item) return tr('codeStudio.debugNotAValue', 'This is no value that can be changed');
        if (!program || !program.can.evaluate || !fresh) return debugWaitText() || tr('codeStudio.debugOldValue', 'This value is from the last stop');
        if (!program.can.setVariable || item.readOnly || item.lazy || item.internal || !item.inside) return tr('codeStudio.debugReadOnlyValue', 'The debugger cannot change this value');
        return '';
    }

    function startDebugEdit(tree, row) {
        if (isOwnRow(tree, row)) {
            tree.options.own.edit(row);
            return true;
        }
        if (debugEditReason(tree, row)) return false;
        const { item } = row.node;
        // Something that is cut off must not be written back, and what is covered is not opened by the way.
        const whole = !DEBUG_VALUES.shownOf(tree.model, row.node).covered && item.value.length <= 1000 && !/…|\.\.\./.test(item.value);
        const before = whole ? item.value : null;
        openDebugField(tree, {
            path: row.key, text: before || '', hint: whole ? '' : tr('codeStudio.debugNewValue', 'New value'), label: tr('codeStudio.debugNewValueOf', 'New value of {{name}}', { name: debugMark(row.node.name) }),
            send: text => (text.trim() === before ? endDebugEdit(tree, true) : sendDebugValue(tree, text.trim())), left: text => { if (text === (before || '')) endDebugEdit(tree, false); }
        });
        return true;
    }

    /* ---- A field in a row ---- */

    // place: the function it was opened in, see closeForeignField().
    function openDebugField(tree, editing) {
        tree.editing = { note: '', busy: false, place: tree.model.place, ...editing };
        tree.draw();
        const field = tree.host.querySelector('.cs-debug-field');
        if (!field) return;
        field.focus({ preventScroll: true });
        field.select();
        field.closest('[data-row]').scrollIntoView({ block: 'nearest' });
    }

    function drawDebugField(tree, element, editing) {
        let field = element.querySelector('.cs-debug-field');
        element.classList.toggle('is-editing', !!editing);
        element.classList.toggle('is-whole', !!editing && !!editing.whole);
        if (!editing) {
            if (field) field.remove();
            return;
        }
        if (!field) {
            field = document.createElement('input');
            field.className = 'cs-debug-field';
            field.spellcheck = false;
            field.autocomplete = 'off';
            field.setAttribute('autocapitalize', 'off');
            field.value = editing.text;
            field.addEventListener('input', bind(() => { if (tree.editing) tree.editing.text = field.value; }));
            field.addEventListener('keydown', bind(event => {
                keepDebugFieldKeys(event);
                if (event.isComposing || !tree.editing || !['Enter', 'Escape'].includes(event.key)) return;
                event.preventDefault();
                if (event.key === 'Escape') endDebugEdit(tree, true);
                else if (!tree.editing.busy) tree.editing.send(field.value);
            }));
            // Also when the row is drawn anew or the window closes: then there is nothing to decide.
            field.addEventListener('blur', bind(() => {
                const now = tree.editing;
                if (now && !now.busy && !now.note && field.isConnected && document.hasFocus()) now.left(field.value);
            }));
            element.append(field);
        }
        setAttribute(field, 'placeholder', editing.hint || null);
        setAttribute(field, 'aria-label', editing.label);
        setAttribute(field, 'aria-invalid', editing.note ? 'true' : null);
        field.readOnly = editing.busy;
    }

    // The keys of the debugger go on, everything else is for the text: the list would take the arrows.
    function keepDebugFieldKeys(event) {
        if (!/^F\d+$/.test(event.key) && !((event.ctrlKey || event.metaKey) && event.key.length === 1)) event.stopPropagation();
    }

    function failDebugField(tree, editing, text) {
        if (tree.editing !== editing) return;
        Object.assign(editing, { busy: false, note: text });
        tree.draw();
    }

    // The values of another function come: a name that both have would get what was typed for the other one.
    function closeForeignField(tree, place) {
        if (tree.editing && tree.editing.place !== place) endDebugEdit(tree, false);
    }

    function endDebugEdit(tree, focus) {
        const at = tree.editing ? tree.rows.findIndex(({ key }) => key === tree.editing.path) : -1;
        tree.editing = null;
        tree.draw();
        if (focus && at >= 0) tree.list.focus(at);
    }

    // The mistake stands below the row, and what was typed stays. A value that was taken over changes others, so the program says
    // `values` then and everything is read anew.
    function sendDebugValue(tree, text) {
        const { editing, model } = tree;
        const program = tree.options.program();
        const node = model.nodes.get(editing.path);
        const fail = why => failDebugField(tree, editing, why);
        if (!node || !program || !node.fresh) {
            fail(debugWaitText() || tr('codeStudio.debugOldValue', 'This value is from the last stop'));
            return;
        }
        editing.busy = true;
        tree.draw();
        const before = node.item.value;
        const { stop, place } = model;
        program.setVariable(node.item, text).then(bind(answer => {
            if (!answer.ok) {
                const why = {
                    old: tr('codeStudio.debugWentOn', 'The program has gone on, so nothing was changed'), silent: tr('codeStudio.debugNoAnswer', 'No answer')
                }[answer.why];
                fail(why || answer.text || tr('codeStudio.debugReadOnlyValue', 'The debugger cannot change this value'));
            } else if (program.adapter === 'python' && answer.value.value === before && text !== before) {
                // debugpy says yes to everything. The reason stands in the output of the program.
                fail(tr('codeStudio.debugNotTaken', 'Python has kept the old value. The console says why.'));
            } else {
                if (model.stop === stop) DEBUG_VALUES.confirmValue(model, node.path, answer.value, before, place);
                if (tree.editing === editing) endDebugEdit(tree, tree.host.contains(document.activeElement));
            }
        }));
    }

    /* ---- One value somewhere else ---- */

    function renderVariableTree(host, item, options = {}) {
        const box = document.createElement('div');
        host.append(box);
        const own = {
            program: options.program || debugProgram(), item, turn: 0,
            tree: createDebugTree(box, {
                program: () => own.program, label: options.label || tr('codeStudio.debugValue', 'Value'), scroller: options.scroller || host, leave: options.leave, changed: options.changed, gone: 'gone', flat: true
            })
        };
        const { tree } = own;
        const show = next => {
            own.item = next;
            DEBUG_VALUES.beginStop(tree.model, 'one', ++own.turn);
            DEBUG_VALUES.useRoots(tree.model, [{ key: 'value', name: options.name === undefined ? next.name : options.name, item: next, scope: !!options.bare }]);
            if (own.turn === 1 && options.open) DEBUG_VALUES.setOpen(tree.model, tree.model.nodes.get('value'), true);
            tree.load();
            tree.draw();
        };
        show(item);
        return {
            update(next) { if (next && next !== own.item) show(next); },
            end() {
                DEBUG_VALUES.endTree(tree.model);
                tree.draw();
            },
            focus: () => tree.list.focus(tree.list.active),
            dispose() {
                tree.dispose();
                box.remove();
            }
        };
    }
