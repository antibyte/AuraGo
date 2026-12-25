    // The list beside the screens. It appears with the second terminal, or with the first row another part adds:
    //
    //   const row = addTerminalItem({
    //     id, order                      rows with a lower order stand first, all of them above the terminals
    //     sign                           name of an icon, 'loading' for a spinner
    //     label, title                   text, and the text of the tooltip
    //     trailing, tone                 short text at the end of the row, and its colour: 'success', 'warning', 'danger'
    //     menu()                         items for its context menu
    //     mount(host)                    builds its screen, called when it is shown for the first time
    //     show(), hide(), focus()        its screen comes, goes, gets the keyboard
    //     fit()                          the room for the screen has changed
    //     term()                         its xterm, if it has one: it follows the theme and the size of the code
    //     search()                       { term, host }: the xterm to search in, and the element the search bar floats in
    //     close(), closeLabel            what the cross and Delete do, without close() there is no cross
    //     dispose()                      it is removed, or the window closes
    //   })
    //   row.update({ label, ... })   row.remove()   showTerminalItem(id, { focus: true })
    //   chooseTerminalItem(id)       the same without opening the terminal view: it is there when the view is

    function terminalItems() {
        if (!state.terminalItems) state.terminalItems = [];
        return state.terminalItems;
    }

    function activeTerminalItem() {
        return (state.activeTerminalItem && terminalItems().find(item => item.id === state.activeTerminalItem)) || null;
    }

    function callTerminalItem(item, name, ...args) {
        const fn = item[name];
        return callExtension(`${name}() of terminal row "${item.id}"`, fn && fn.bind(item), undefined, ...args);
    }

    function addTerminalItem(definition) {
        const instance = state;
        const list = terminalItems();
        const item = Object.assign({ order: 0, sign: 'run', label: '' }, definition);
        const live = fn => (...args) => (isLiveInstance(instance) && list.includes(item) ? runWithInstance(instance, () => fn(...args)) : undefined);
        const dispose = () => {
            callTerminalItem(item, 'dispose');
            if (item.host) item.host.remove();
        };
        const unregister = registerDisposer(() => runWithInstance(instance, dispose));
        list.push(item);
        list.sort((a, b) => a.order - b.order);
        renderTerminal();
        return {
            update: live(changes => {
                if (Object.keys(changes).every(key => item[key] === changes[key])) return;
                Object.assign(item, changes, { id: item.id });
                renderTerminal();
            }),
            remove: live(() => {
                const shown = activeTerminalItem() === item;
                unregister();
                dispose();
                list.splice(list.indexOf(item), 1);
                if (shown) state.activeTerminalItem = '';
                startTerminal();
                renderTerminal();
                fitTerminals();
            })
        };
    }

    function showTerminalItem(id, { focus = false } = {}) {
        // It is chosen before the view opens: an empty view would start a shell nobody has asked for.
        if (!chooseTerminalItem(id)) return;
        showView('terminal');
        openChosenTerminalItem();
        if (focus) callTerminalItem(activeTerminalItem(), 'focus');
    }

    function chooseTerminalItem(id) {
        const item = terminalItems().find(entry => entry.id === id);
        if (!item) return false;
        const before = activeTerminalItem();
        if (before !== item) {
            hideTerminalItem(before);
            state.activeTerminalItem = id;
            closeTerminalFind();
            renderTerminal();
        }
        if (viewIsVisible('terminal')) openChosenTerminalItem();
        return true;
    }

    // The chosen row gets its screen as soon as there is a place for it.
    function openChosenTerminalItem() {
        const item = activeTerminalItem();
        const main = shellPart('.cs-terminal-main');
        if (!item || !main || (item.host && !item.host.hidden)) return;
        if (!item.host) {
            item.host = document.createElement('div');
            item.host.className = 'cs-terminal-item';
            main.append(item.host);
            callTerminalItem(item, 'mount', item.host);
        }
        item.host.hidden = false;
        renderTerminal();
        callTerminalItem(item, 'show');
    }

    function hideTerminalItem(item) {
        if (!item || !item.host || item.host.hidden) return;
        item.host.hidden = true;
        callTerminalItem(item, 'hide');
    }

    /* ---- Rows ---- */

    // All rows as the list shows them. The number of a terminal is its place in state.terminalSessions.
    function terminalRows() {
        const item = activeTerminalItem();
        const sessions = state.terminalSessions;
        return [
            ...terminalItems().map(entry => ({ key: `item:${entry.id}`, item: entry, active: entry === item })),
            ...sessions.map((session, index) => {
                const same = at => sessions[at] && sessions[at].group === session.group;
                const split = same(index - 1) ? (same(index + 1) ? 'middle' : 'last') : same(index + 1) ? 'first' : null;
                return { key: `shell:${session.id}`, session, index, split, active: !item && index === state.activeTerminalSession };
            })
        ];
    }

    function wireTerminalList(list) {
        list.addEventListener('keydown', bind(event => onTerminalListKey(event, list)));
        list.addEventListener('contextmenu', bind(event => {
            const row = terminalRowOf(event.target);
            if (!row || event.target.closest('input')) return;
            event.preventDefault();
            const items = () => (row.item ? callTerminalItem(row.item, 'menu') || [] : terminalRowMenu(row.session));
            openMenu(event, items, { label: row.item ? row.item.label : terminalName(row.session) });
        }));
    }

    function terminalRowOf(target) {
        const element = target.closest('.cs-terminal-row');
        return element ? terminalRows().find(row => row.key === element.dataset.key) : null;
    }

    function openTerminalRow(row, quiet) {
        if (row.item) {
            showTerminalItem(row.item.id, { focus: !quiet });
            return;
        }
        switchTerminalSession(row.index, quiet);
    }

    function closeTerminalRow(row, quiet) {
        if (row.item) callTerminalItem(row.item, 'close');
        else closeTerminalSession(row.index, quiet);
    }

    // The arrow keys show the next one and stay in the list, Enter goes into it.
    function onTerminalListKey(event, list) {
        const row = terminalRowOf(event.target);
        if (!row || event.target.closest('input') || event.altKey || event.ctrlKey || event.metaKey) return;
        const rows = terminalRows();
        const at = rows.findIndex(other => other.key === row.key);
        const next = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: rows.length - 1 }[event.key];
        const onRow = event.target.matches('.cs-terminal-row');
        const focusRow = () => {
            const active = list.querySelector('[aria-selected="true"]');
            if (active && !list.hidden) active.focus();
            else focusTerminal();
        };
        if (next !== undefined) {
            if (rows[next]) openTerminalRow(rows[next], true);
            focusRow();
        } else if (onRow && (event.key === 'Enter' || event.key === ' ')) openTerminalRow(row);
        else if (event.key === 'Delete') {
            closeTerminalRow(row, true);
            focusRow();
        } else if (event.key === 'F2' && row.session) renameTerminal(row.session);
        else return;
        event.preventDefault();
        event.stopPropagation();
    }

    function renderTerminalList(list) {
        const rows = terminalRows();
        syncChildren(list, rows, createTerminalRow, updateTerminalRow);
        list.hidden = !terminalItems().length && rows.length < 2;
    }

    function createTerminalRow({ key, item }) {
        const row = document.createElement('div');
        row.className = 'cs-row cs-terminal-row';
        row.setAttribute('role', 'tab');
        row.innerHTML = `<span class="cs-terminal-row-icon"></span><span class="cs-row-label"></span><span class="cs-row-end cs-terminal-row-end"></span><button type="button" class="cs-iconbtn is-small" data-terminal-close tabindex="-1">${csIcon('close', 12)}</button>`;
        const current = () => terminalRows().find(other => other.key === key);
        row.addEventListener('click', bind(event => {
            const now = current();
            if (!now || event.target.closest('input')) return;
            if (event.target.closest('[data-terminal-close]')) closeTerminalRow(now);
            else openTerminalRow(now);
        }));
        if (!item) row.addEventListener('dblclick', bind(event => {
            const now = current();
            if (now && !event.target.closest('button, input')) renameTerminal(now.session);
        }));
        // The middle button closes, as with the tabs.
        row.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });
        row.addEventListener('auxclick', bind(event => { if (event.button === 1 && current()) closeTerminalRow(current()); }));
        return row;
    }

    function updateTerminalRow(row, { item, session, index, split, active }) {
        const busy = !!session && terminalIsBusy(session);
        const program = busy ? session.activity.command : '';
        const name = item ? item.label : terminalName(session);
        const place = session && workspaceIsRemote() ? workspaceHostLabel() : '';
        const sign = item ? item.sign : session.status === 'closed' ? 'warning' : busy ? 'run' : 'terminal';
        const icon = row.querySelector('.cs-terminal-row-icon');
        const end = row.querySelector('.cs-terminal-row-end');
        const close = row.querySelector('[data-terminal-close]');
        const closeText = item ? item.closeLabel || tr('codeStudio.closeTerminal', 'Close {{name}}', { name }) : tr('codeStudio.closeTerminal', 'Close {{name}}', { name });
        setAttribute(row, 'data-terminal-tab', session ? index : null);
        setAttribute(row, 'data-terminal-item', item ? item.id : null);
        setAttribute(row, 'data-split', split);
        setAttribute(row, 'aria-selected', String(active));
        row.tabIndex = active ? 0 : -1;
        icon.classList.toggle('cs-loader', sign === 'loading');
        setIcon(icon, sign === 'loading' ? '' : sign, 14);
        setAttribute(icon, 'data-cs-tone', item ? item.tone || null : busy ? 'success' : null);
        if (!row.querySelector('.cs-terminal-rename')) setText(row.querySelector('.cs-row-label'), name);
        setText(end, item ? String(item.trailing || '') : place);
        setAttribute(end, 'data-cs-tone', item && item.tone || null);
        setAttribute(row, 'title', item ? item.title || name : [place ? `${place}: ${name}` : name, program || (session.status === 'closed' && session.end ? terminalEndText(session.end) : '')].filter(Boolean).join('\n'));
        close.hidden = !!item && typeof item.close !== 'function';
        setAttribute(close, 'title', closeText);
        setAttribute(close, 'aria-label', closeText);
    }

    /* ---- Renaming ---- */

    function renameTerminal(session = activeTerminalSession()) {
        const list = shellPart('[data-terminal-list]');
        const row = list && !list.hidden && session ? list.querySelector(`[data-key="shell:${session.id}"]`) : null;
        if (!row || row.querySelector('.cs-terminal-rename')) return;
        const label = row.querySelector('.cs-row-label');
        const input = document.createElement('input');
        input.className = 'cs-field cs-terminal-rename';
        input.value = terminalName(session);
        input.maxLength = 60;
        input.spellcheck = false;
        input.setAttribute('aria-label', tr('codeStudio.terminalName', 'Name of the terminal'));
        label.hidden = true;
        label.after(input);
        let done = false;
        const finish = (save, focus) => {
            if (done) return;
            done = true;
            const name = input.value.replace(/\s+/g, ' ').trim();
            if (save) session.name = name === shellName(session.number - 1) ? '' : name;
            input.remove();
            label.hidden = false;
            renderTerminal();
            if (focus) row.focus();
        };
        input.addEventListener('keydown', bind(event => {
            event.stopPropagation();
            if (event.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
            event.preventDefault();
            finish(event.key === 'Enter', true);
        }));
        input.addEventListener('blur', bind(() => finish(true, false)));
        input.focus();
        input.select();
    }
