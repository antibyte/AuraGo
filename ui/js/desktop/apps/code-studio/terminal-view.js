    // What the terminal shows: the screens beside each other, the note below each of them, and their size. The screens stay in
    // the page and are only hidden, so nothing has to be drawn again. The list is in terminal-list.js.

    const TERMINAL_PANE_MIN = 190;   // px, narrower than that a split shows only the pane with the keyboard
    const TERMINAL_MIN_COLS = 10;
    const TERMINAL_MIN_ROWS = 2;
    const TERMINAL_LONG = 3000;      // rows, from here on a new width takes long enough to wait for the end of the dragging

    function renderTerminal() {
        const view = viewHost('terminal');
        if (!view) return;
        renderTerminalList(view.querySelector('[data-terminal-list]'));
        renderTerminalPanes();
        state.terminalSessions.forEach(session => renderTerminalNote(session, true));
        renderTerminalEmpty(view.querySelector('[data-terminal-empty]'));
        refreshHeads();
    }

    function focusTerminal() {
        const item = activeTerminalItem();
        const session = activeTerminalSession();
        if (item) callTerminalItem(item, 'focus');
        else if (session && session.term) session.term.focus();
        else {
            const button = shellPart('[data-terminal-empty] button');
            if (button) button.focus();
        }
    }

    /* ---- Panes ---- */

    function createTerminalPane(session) {
        const pane = document.createElement('div');
        pane.className = 'cs-terminal-pane';
        pane.dataset.terminalPane = session.id;
        pane.innerHTML = '<div class="cs-terminal-sash" role="separator" aria-orientation="vertical" tabindex="0" hidden></div><div class="cs-terminal-host"></div><div class="cs-terminal-note" data-terminal-state role="status" hidden></div>';
        const sash = pane.firstElementChild;
        sash.setAttribute('aria-label', tr('codeStudio.terminalResize', 'Size of the two terminals'));
        sash.title = tr('codeStudio.resizeHint', 'Drag to resize. Double-click for the standard size.');
        wireTerminalSash(sash, session);
        pane.addEventListener('focusin', bind(() => {
            const index = state.terminalSessions.indexOf(session);
            if (index < 0 || index === state.activeTerminalSession) return;
            state.activeTerminalSession = index;
            syncTerminalAliases();
            renderTerminal();
        }));
        return pane;
    }

    function terminalGroup(session = activeTerminalSession()) {
        return session ? state.terminalSessions.filter(other => other.group === session.group) : [];
    }

    // Is there room for this many screens side by side?
    function terminalFits(count) {
        const screen = shellPart('[data-terminal-screen]');
        return count < 2 || (!!screen && screen.clientWidth >= count * TERMINAL_PANE_MIN);
    }

    function shownTerminals() {
        const active = activeTerminalSession();
        if (!active || activeTerminalItem()) return [];
        const group = terminalGroup(active);
        return terminalFits(group.length) ? group : [active];
    }

    function renderTerminalPanes() {
        const shown = shownTerminals();
        state.terminalSessions.forEach((session, index) => {
            const { pane } = session;
            if (!pane) return;
            const visible = shown.includes(session);
            if (pane.hidden === visible) pane.hidden = !visible;
            pane.style.order = index;
            pane.style.flexGrow = shown.length > 1 ? session.share : 1;
            pane.firstElementChild.hidden = !visible || session === shown[0];
            pane.classList.toggle('is-quiet', shown.length > 1 && index !== state.activeTerminalSession);
        });
    }

    // Like the divider of the editors: drag, arrow keys (more with Shift), Enter or a double click for equal parts.
    function wireTerminalSash(sash, session) {
        const pair = () => {
            const shown = shownTerminals();
            const at = shown.indexOf(session);
            return at > 0 ? [shown[at - 1], session] : null;
        };
        const move = (left, right, width, total) => {
            const wanted = Math.max(TERMINAL_PANE_MIN / 2, Math.min(total - TERMINAL_PANE_MIN / 2, width));
            const share = left.share + right.share;
            left.share = share * wanted / total;
            right.share = share - left.share;
            renderTerminalPanes();
            scheduleTerminalFit();
        };
        const widths = ([left, right]) => ({ left: left.pane.offsetWidth, total: left.pane.offsetWidth + right.pane.offsetWidth });
        let drag = null;
        sash.addEventListener('pointerdown', bind(event => {
            const sides = pair();
            if (event.button || !sides) return;
            event.preventDefault();
            sash.setPointerCapture(event.pointerId);
            drag = { id: event.pointerId, from: event.clientX, sides, ...widths(sides) };
        }));
        sash.addEventListener('pointermove', bind(event => {
            if (!drag || event.pointerId !== drag.id) return;
            sash.classList.add('dragging');
            move(...drag.sides, drag.left + event.clientX - drag.from, drag.total);
        }));
        const end = event => {
            if (!drag || event.pointerId !== drag.id) return;
            drag = null;
            sash.classList.remove('dragging');
        };
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => sash.addEventListener(type, end));
        const even = () => {
            shownTerminals().forEach(other => { other.share = 1; });
            renderTerminalPanes();
            scheduleTerminalFit();
        };
        sash.addEventListener('dblclick', bind(even));
        sash.addEventListener('keydown', bind(event => {
            const sides = pair();
            const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
            if (!sides || (!step && event.key !== 'Enter') || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            event.stopPropagation();
            const { left, total } = widths(sides);
            if (step) move(...sides, left + step * (event.shiftKey ? RESIZE_STEP_LARGE : RESIZE_STEP), total);
            else even();
        }));
    }

    /* ---- Notes ---- */

    function renderTerminalNote(session, waited) {
        const host = session.pane && session.pane.querySelector('[data-terminal-state]');
        if (!host) return;
        const connecting = session.status === 'connecting';
        const note = terminalNotice(session, waited && (!connecting || !host.hidden || performance.now() - (session.connectingAt || 0) >= TERMINAL_CONNECTING_MS));
        const shown = note ? [note.text, note.tone, note.busy, ...note.actions.map(action => action.label)].join('\n') : '';
        if (host.dataset.shown === shown) return;
        const focused = host.contains(document.activeElement);
        host.dataset.shown = shown;
        host.hidden = !note;
        host.replaceChildren();
        if (note) {
            const icon = document.createElement('span');
            if (note.busy) icon.className = 'cs-loader';
            else {
                icon.className = 'cs-terminal-note-icon';
                icon.dataset.csTone = note.tone;
                icon.innerHTML = csIcon(note.tone === 'warning' ? 'warning' : 'info', 14);
            }
            const text = document.createElement('span');
            text.className = 'cs-terminal-note-text';
            text.textContent = note.text;
            if (note.tone === 'muted') text.dataset.csTone = 'muted';
            host.append(icon, text, ...note.actions.map(action => {
                const button = studioButton(`cs-btn is-small${action.kind === 'primary' ? ' is-primary' : ''}`, action.run);
                button.dataset.terminalAction = action.id;
                button.textContent = action.label;
                return button;
            }));
        }
        if (focused) (host.querySelector('button') || session.term.textarea).focus();
        scheduleTerminalFit();
    }

    // Nothing to show: the desktop is read-only, or the last terminal was closed.
    function renderTerminalEmpty(empty) {
        const reason = activeTerminalItem() ? '' : !canWrite() ? tr('codeStudio.terminalReadOnly', 'Read-only: the terminal is switched off.')
            : state.terminalSessions.length || !state.booted ? '' : tr('codeStudio.terminalNone', 'No terminal is open.');
        empty.hidden = !reason;
        if (empty.dataset.shown === reason) return;
        empty.dataset.shown = reason;
        empty.innerHTML = emptyPageParts(canWrite() ? 'terminal' : 'lock', '', reason);
        if (!canWrite()) return;
        const actions = document.createElement('div');
        actions.className = 'cs-empty-actions';
        const add = studioButton('cs-btn', () => runCommand('new-terminal'));
        add.textContent = tr('codeStudio.newTerminal', 'New Terminal');
        actions.append(add);
        empty.append(actions);
    }

    /* ---- Size ---- */

    function wireTerminalSize(main) {
        const instance = state;
        const sizes = new ResizeObserver(bind(() => {
            renderTerminalPanes(); // A split may need more room than there is now, or fit again.
            scheduleTerminalFit();
        }));
        sizes.observe(main);
        // Zoom of the code writes its size on the root of the window.
        const zoom = new MutationObserver(bindInstance(instance, () => {
            const fontSize = terminalFontSize();
            terminalScreens().forEach(term => {
                if (term.options.fontSize === fontSize) return;
                term.options.fontSize = fontSize;
                scheduleTerminalFit();
            });
        }));
        zoom.observe(studioRoot(), { attributes: true, attributeFilter: ['style'] });
        registerDisposer(() => {
            sizes.disconnect();
            zoom.disconnect();
        });
    }

    function scheduleTerminalFit() {
        const instance = state;
        if (!instance) return;
        const long = shownTerminals().some(({ term }) => term && term.buffer.active.length > TERMINAL_LONG);
        if (instance.terminalFitTimer && !long) return;
        clearTimeout(instance.terminalFitTimer);
        const run = bindInstance(instance, () => {
            instance.terminalFitTimer = 0;
            fitTerminals();
        });
        instance.terminalFitTimer = setTimeout(run, long ? 90 : 16);
    }

    function fitTerminals() {
        if (!viewIsVisible('terminal')) return;
        const item = activeTerminalItem();
        if (item) callTerminalItem(item, 'fit');
        else shownTerminals().forEach(fitTerminal);
    }

    // A hidden or tiny screen says nothing about the size the shell should have.
    function fitTerminal(session) {
        const { fitAddon, term, pane } = session;
        if (!fitAddon || !pane || pane.hidden || !pane.offsetWidth) return;
        const size = fitAddon.proposeDimensions();
        if (!size || !(size.cols >= TERMINAL_MIN_COLS) || !(size.rows >= TERMINAL_MIN_ROWS)) return;
        if (size.cols !== term.cols || size.rows !== term.rows) term.resize(size.cols, size.rows);
        clearTimeout(session.sizeTimer);
        session.sizeTimer = setTimeout(bind(() => sendTerminalResize(session)), 60); // Dragging must not flood the shell.
    }
