    // Quick Connect terminal comfort (context menu, keys, clipboard, find bar, text size),
    // bundled inside the Desktop shell IIFE (scripts/build-ui-bundles.js). The SSH and the
    // serial terminal both use it; it keeps no state of its own between attach() calls.
    // Contract:
    //   attach({ term, container, root, t, notify, actions }) -> { openFind, openMenu, zoom, dispose }
    //     term: an opened xterm 6 terminal inside container; attach turns on allowProposedApi
    //       (the search decorations need it)
    //     actions (all optional): toggleList, toggleFiles, disconnect, canDisconnect, onResize
    //       (the text size changed: fit the terminal; for a stored size it follows attach in a
    //       microtask, so fit after attach as well)
    //     openMenu(anchor): the context menu below anchor; zoom(step): 1 larger, -1 smaller, 0 default
    window.QuickConnectTerminal = (() => {
        const SIZE_STORAGE_KEY = 'aurago.quickConnect.fontSize';
        const MIN_SIZE = 9;
        const MAX_SIZE = 28;
        const HIGHLIGHT_LIMIT = 1000;
        const LONG_PRESS_DELAY_MS = 550;
        const MOVE_TOLERANCE = 10;
        const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);
        let memorySize = 0;

        const clampSize = size => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size)));

        // 0 means "nothing chosen". localStorage may be blocked, so memory holds the last value.
        function readSize() {
            let value = memorySize;
            try { value = Number(localStorage.getItem(SIZE_STORAGE_KEY)) || value; } catch (_) {}
            return value ? clampSize(value) : 0;
        }

        function writeSize(size) {
            memorySize = size;
            try {
                if (size) localStorage.setItem(SIZE_STORAGE_KEY, String(size));
                else localStorage.removeItem(SIZE_STORAGE_KEY);
            } catch (_) {}
        }

        // Key names as they are drawn in the menu and named in notices.
        const KEYS = IS_MAC
            ? { copy: '⌘C', paste: '⌘V', find: '⌘F', larger: '⌘+', smaller: '⌘-', reset: '⌘0' }
            : { copy: 'Ctrl+Shift+C', paste: 'Ctrl+Shift+V', find: 'Ctrl+Shift+F', larger: 'Ctrl++', smaller: 'Ctrl+-', reset: 'Ctrl+0' };

        function letterOf(event) {
            const key = String(event.key || '');
            if (/^[a-z]$/i.test(key)) return key.toLowerCase();
            // Non-Latin layouts: fall back to the physical key.
            return /^Key[A-Z]$/.test(event.code) ? event.code.slice(3).toLowerCase() : '';
        }

        function attach({ term, container, root, t, notify, actions }) {
            const acts = actions || {};
            const say = typeof notify === 'function' ? notify : () => {};
            const listeners = new AbortController();
            const listen = (target, type, handler, options) => target.addEventListener(type, handler, { signal: listeners.signal, ...options });
            const defaultSize = term.options.fontSize;
            let disposed = false;
            let ownMenu = null;
            let bar = null;
            let barInput = null;
            let barCount = null;
            let caseSensitive = false;
            let lastQuery = '';
            let colors = null;

            term.options.allowProposedApi = true;
            const search = new window.SearchAddon.SearchAddon({ highlightLimit: HIGHLIGHT_LIMIT });
            term.loadAddon(search);
            const results = search.onDidChangeResults(event => showCount(event.resultIndex, event.resultCount));

            function focusTerm() {
                if (!disposed) term.focus();
            }

            // ---------- Text size ----------

            function resized() {
                if (!disposed && typeof acts.onResize === 'function') acts.onResize();
            }

            function applySize(size) {
                if (term.options.fontSize === size) return;
                term.options.fontSize = size;
                resized();
            }

            function zoom(step) {
                if (disposed) return;
                if (!step) {
                    writeSize(0);
                    applySize(defaultSize);
                    return;
                }
                const next = clampSize(term.options.fontSize + Math.sign(step));
                writeSize(next);
                applySize(next);
            }

            // ---------- Clipboard ----------

            function copyWithTextarea(text) {
                const area = document.createElement('textarea');
                area.value = text;
                area.readOnly = true;
                area.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;opacity:0';
                container.appendChild(area);
                area.select();
                let ok = false;
                try { ok = document.execCommand('copy'); } catch (_) {}
                area.remove();
                focusTerm();
                return ok;
            }

            async function copyText(text) {
                if (!text) return;
                try {
                    await navigator.clipboard.writeText(text);
                } catch (_) {
                    // Plain HTTP has no async clipboard.
                    if (!disposed && !copyWithTextarea(text)) say(t('desktop.clipboard_write_unavailable'));
                }
            }

            async function pasteFromClipboard() {
                focusTerm();
                let text;
                try {
                    text = await navigator.clipboard.readText();
                } catch (_) {
                    if (!disposed) say(t('desktop.qc_term_paste_blocked').replace('{{keys}}', () => KEYS.paste));
                    return;
                }
                if (!disposed && text) term.paste(text);
            }

            // ---------- Context menu ----------

            function menuItems() {
                const size = term.options.fontSize;
                const item = (id, key, icon, fallback, extra) => ({ id, label: t(key), icon, fallback, ...extra });
                const items = [
                    item('copy', 'desktop.copy', 'copy', 'C', { shortcut: KEYS.copy, disabled: !term.hasSelection(), action: () => { void copyText(term.getSelection()); focusTerm(); } }),
                    item('paste', 'desktop.fm.paste', 'clipboard', 'V', { shortcut: KEYS.paste, disabled: !!term.options.disableStdin, action: () => { void pasteFromClipboard(); } }),
                    item('select-all', 'desktop.fm.select_all', 'check-square', 'A', { action: () => { term.selectAll(); focusTerm(); } }),
                    { separator: true },
                    item('find', 'desktop.qc_term_find', 'search', 'F', { shortcut: KEYS.find, action: openFind }),
                    { separator: true },
                    item('larger', 'desktop.qc_term_text_larger', 'zoom-in', '+', { shortcut: KEYS.larger, disabled: size >= MAX_SIZE, action: () => { zoom(1); focusTerm(); } }),
                    item('smaller', 'desktop.qc_term_text_smaller', 'zoom-out', '-', { shortcut: KEYS.smaller, disabled: size <= MIN_SIZE, action: () => { zoom(-1); focusTerm(); } }),
                    item('reset', 'desktop.qc_term_text_reset', 'refresh', '0', { shortcut: KEYS.reset, disabled: size === defaultSize, action: () => { zoom(0); focusTerm(); } })
                ];
                if (typeof acts.disconnect === 'function' && typeof acts.canDisconnect === 'function' && acts.canDisconnect()) {
                    items.push({ separator: true }, item('disconnect', 'desktop.qc_disconnect', 'x', 'X', { danger: true, action: () => acts.disconnect() }));
                }
                return items;
            }

            // byKeyboard puts the focus on the first item, otherwise on the menu itself
            // (arrows still work, and no focus ring appears after a click or a tap).
            function showMenu(x, y, byKeyboard, restore) {
                if (disposed) return;
                showContextMenu(x, y, menuItems());
                const menus = document.querySelectorAll('.vd-context-menu:not(.vd-context-menu-closing)');
                const menu = menus[menus.length - 1];
                if (!menu) return;
                ownMenu = menu;
                menu.tabIndex = -1;
                menu.style.outline = 'none';
                const first = byKeyboard && menu.querySelector('.vd-context-item:not(:disabled)');
                (first || menu).focus({ preventScroll: true });
                menu.addEventListener('keydown', event => {
                    if (event.key !== 'Escape' && event.key !== 'Tab') return;
                    event.preventDefault();
                    event.stopPropagation();
                    closeContextMenu();
                    restore();
                });
                // The Menu key reports its contextmenu after keydown, when the menu has the focus.
                menu.addEventListener('contextmenu', event => {
                    event.preventDefault();
                    event.stopPropagation();
                });
            }

            function openMenu(anchor) {
                if (!anchor) return openMenuAtCursor();
                const rect = anchor.getBoundingClientRect();
                const byKeyboard = anchor.matches(':focus-visible');
                // After the click that asked for it: the desktop closes menus on every click.
                setTimeout(() => showMenu(rect.left, rect.bottom + 4, byKeyboard, () => anchor.focus()), 0);
            }

            function openMenuAtCursor() {
                const screen = term.element.querySelector('.xterm-screen') || term.element;
                const rect = screen.getBoundingClientRect();
                const cursor = term.buffer.active;
                showMenu(
                    rect.left + rect.width / term.cols * cursor.cursorX,
                    rect.top + rect.height / term.rows * (cursor.cursorY + 1),
                    true, focusTerm);
            }

            // ---------- Find bar ----------

            // Decorations take #RRGGBB only: paint the token over the terminal background.
            function searchColors() {
                const canvas = document.createElement('canvas');
                canvas.width = 1;
                canvas.height = 1;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                const probe = document.createElement('span');
                probe.hidden = true;
                (root || container).appendChild(probe);
                const mix = (token, share) => {
                    const colorOf = value => {
                        probe.style.color = value;
                        return getComputedStyle(probe).color;
                    };
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = colorOf('var(--qc-term-bg, #05080b)');
                    ctx.fillRect(0, 0, 1, 1);
                    ctx.globalAlpha = share;
                    ctx.fillStyle = colorOf('var(' + token + ', #27c7a6)');
                    ctx.fillRect(0, 0, 1, 1);
                    const data = ctx.getImageData(0, 0, 1, 1).data;
                    return '#' + Array.from(data.slice(0, 3), part => part.toString(16).padStart(2, '0')).join('');
                };
                const found = {
                    matchBackground: mix('--qc-hud', 0.26),
                    matchBorder: mix('--qc-hud', 0.55),
                    activeMatchBackground: mix('--qc-warn', 0.5),
                    activeMatchBorder: mix('--qc-warn', 1),
                    matchOverviewRuler: mix('--qc-hud', 0.6),
                    activeMatchColorOverviewRuler: mix('--qc-warn', 1)
                };
                probe.remove();
                return found;
            }

            function showCount(index, count) {
                if (!barCount) return;
                const none = !!barInput.value && !count;
                let text = '';
                if (none) text = t('desktop.qc_term_find_none');
                else if (barInput.value) {
                    text = t('desktop.qc_term_find_count')
                        .replace('{{index}}', () => index < 0 ? '?' : String(index + 1))
                        .replace('{{count}}', () => count >= HIGHLIGHT_LIMIT ? HIGHLIGHT_LIMIT + '+' : String(count));
                }
                barCount.textContent = text;
                bar.classList.toggle('vd-qc-find-empty', none);
            }

            // Keeps the current match from lying under the bar.
            function uncoverMatch() {
                const match = term.getSelectionPosition();
                const screen = term.element.querySelector('.xterm-screen');
                if (!match || !screen) return;
                const rect = screen.getBoundingClientRect();
                const covered = Math.ceil((bar.getBoundingClientRect().bottom - rect.top) / (rect.height / term.rows));
                const row = match.start.y - term.buffer.active.viewportY;
                if (row >= 0 && row < covered) term.scrollLines(row - covered);
            }

            // Typing, Enter and "previous" search towards older output: a new query starts at the newest match.
            function find(forward, incremental) {
                const query = barInput.value;
                lastQuery = query;
                if (!query) {
                    search.clearDecorations();
                    term.clearSelection();
                    showCount(-1, 0);
                    return;
                }
                const options = { caseSensitive, incremental, decorations: colors };
                if (forward) search.findNext(query, options);
                else search.findPrevious(query, options);
                uncoverMatch();
            }

            function closeFind() {
                if (!bar) return;
                bar.remove();
                bar = barInput = barCount = null;
                try { search.clearDecorations(); } catch (_) {}
            }

            function openFind() {
                if (disposed) return;
                if (bar) {
                    barInput.focus();
                    barInput.select();
                    return;
                }
                colors = searchColors();
                const button = (action, key, inner) => `<button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only" type="button" data-find="${action}" title="${esc(t(key))}" aria-label="${esc(t(key))}">${inner}</button>`;
                bar = document.createElement('div');
                bar.className = 'vd-qc-find';
                bar.setAttribute('role', 'search');
                bar.innerHTML = `<input class="vd-qc-input vd-qc-find-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${esc(t('desktop.qc_term_find_placeholder'))}" aria-label="${esc(t('desktop.qc_term_find'))}">
                    <span class="vd-qc-find-count" role="status"></span>
                    <span class="vd-qc-find-buttons">
                        ${button('prev', 'desktop.qc_term_find_prev', '<span aria-hidden="true">↑</span>')}
                        ${button('next', 'desktop.qc_term_find_next', '<span aria-hidden="true">↓</span>')}
                        ${button('case', 'desktop.qc_term_find_case', '<span aria-hidden="true">Aa</span>')}
                        ${button('close', 'desktop.close', iconMarkup('x', 'X', 'vd-qc-btn-icon', 14))}
                    </span>`;
                container.appendChild(bar);
                barInput = bar.querySelector('input');
                barCount = bar.querySelector('.vd-qc-find-count');
                const caseButton = bar.querySelector('[data-find="case"]');
                caseButton.setAttribute('aria-pressed', String(caseSensitive));
                const selected = term.getSelection();
                barInput.value = selected && selected.length <= 200 && !/[\x0d\x0a]/.test(selected) ? selected : lastQuery;

                barInput.addEventListener('input', () => find(false, true));
                bar.addEventListener('click', event => {
                    const target = event.target.closest('[data-find]');
                    if (!target) return;
                    const action = target.dataset.find;
                    if (action === 'close') {
                        closeFind();
                        focusTerm();
                    } else if (action === 'case') {
                        caseSensitive = !caseSensitive;
                        caseButton.setAttribute('aria-pressed', String(caseSensitive));
                        // The addon keeps the old marks when only the options change.
                        search.clearDecorations();
                        find(false, true);
                    } else {
                        find(action === 'next', false);
                    }
                });
                bar.addEventListener('keydown', event => {
                    let run = appAction(event);
                    if (event.key === 'Escape') {
                        run = () => { closeFind(); focusTerm(); };
                    } else if (event.key === 'Enter' && event.target === barInput && !event.isComposing) {
                        run = () => find(event.shiftKey, false);
                    }
                    if (!run) return;
                    event.preventDefault();
                    event.stopPropagation();
                    run();
                });
                barInput.focus();
                barInput.select();
                if (barInput.value) find(false, true);
            }

            // ---------- Keys ----------

            // Shortcuts of the app itself; they also work in the find field.
            function appAction(event) {
                if (event.altKey) return null;
                const letter = letterOf(event);
                if (IS_MAC && event.metaKey && !event.ctrlKey && !event.shiftKey && letter === 'f') return openFind;
                if (event.ctrlKey && event.shiftKey && !event.metaKey) {
                    if (letter === 'f') return openFind;
                    if (letter === 'e') return () => { if (acts.toggleFiles) acts.toggleFiles(); };
                    if (letter === 'l') return () => { if (acts.toggleList) acts.toggleList(); };
                }
                const sizeModifier = IS_MAC ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
                if (!sizeModifier) return null;
                if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') return () => zoom(1);
                // Ctrl+Shift+- is the shell's undo and stays with the remote side.
                if (event.shiftKey) return null;
                if (event.key === '-' || event.code === 'NumpadSubtract') return () => zoom(-1);
                if (event.key === '0' || event.code === 'Numpad0') return () => zoom(0);
                return null;
            }

            function terminalAction(event) {
                if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey)) return openMenuAtCursor;
                if (!IS_MAC && event.ctrlKey && !event.altKey && !event.metaKey && letterOf(event) === 'c' && (event.shiftKey || term.hasSelection())) {
                    return () => {
                        void copyText(term.getSelection());
                        if (!event.shiftKey) term.clearSelection();
                    };
                }
                return appAction(event);
            }

            term.attachCustomKeyEventHandler(event => {
                // The browser pastes by itself; xterm only must not send a character.
                if (!IS_MAC && event.ctrlKey && event.shiftKey && !event.altKey && letterOf(event) === 'v') {
                    event.stopPropagation();
                    return false;
                }
                const run = terminalAction(event);
                if (!run) return true;
                event.preventDefault();
                event.stopPropagation();
                if (event.type === 'keydown') run();
                return false;
            });

            // ---------- Mouse and touch ----------

            const overTerminal = event => !event.target.closest('.vd-qc-find, .vd-qc-disconnected');
            let pressTimer = 0;
            let pressStart = null;
            let pressOpened = false;
            let touching = false;
            const endPress = () => {
                clearTimeout(pressTimer);
                pressTimer = 0;
            };
            const openByTouch = (x, y) => {
                endPress();
                pressOpened = true;
                showMenu(x, y, false, focusTerm);
            };

            listen(container, 'pointerdown', event => {
                touching = event.pointerType === 'touch' || event.pointerType === 'pen';
                pressOpened = false;
                endPress();
                if (!touching || !event.isPrimary || !overTerminal(event)) return;
                pressStart = { x: event.clientX, y: event.clientY };
                pressTimer = setTimeout(() => openByTouch(pressStart.x, pressStart.y), LONG_PRESS_DELAY_MS);
            }, { capture: true });
            listen(container, 'pointermove', event => {
                if (pressTimer && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > MOVE_TOLERANCE) endPress();
            }, { capture: true });
            listen(container, 'pointerup', endPress, { capture: true });
            listen(container, 'pointercancel', endPress, { capture: true });
            // Without this the release of a long press is a click, which closes the menu again.
            listen(container, 'touchend', event => {
                if (pressOpened && event.cancelable) event.preventDefault();
            }, { capture: true, passive: false });

            // Shift+right click is ours even while the remote program uses the mouse.
            listen(container, 'mousedown', event => {
                if (event.button === 2 && event.shiftKey && overTerminal(event)) event.stopPropagation();
            }, { capture: true });

            listen(container, 'contextmenu', event => {
                if (!overTerminal(event)) return;
                event.preventDefault();
                event.stopPropagation();
                if (touching) {
                    if (!pressOpened) openByTouch(event.clientX, event.clientY);
                } else if (event.button !== 2 && !event.ctrlKey) {
                    // From the keyboard (Ctrl+click on a Mac is a mouse click).
                    openMenuAtCursor();
                } else if (event.shiftKey || term.modes.mouseTrackingMode === 'none') {
                    showMenu(event.clientX, event.clientY, false, focusTerm);
                }
            }, { capture: true });
            listen(container, 'keydown', () => { touching = false; }, { capture: true });

            const stored = readSize();
            if (stored && stored !== defaultSize) {
                term.options.fontSize = stored;
                // The owner may still be setting up what its fit needs.
                queueMicrotask(resized);
            }

            function dispose() {
                if (disposed) return;
                disposed = true;
                listeners.abort();
                endPress();
                if (ownMenu && ownMenu.isConnected) closeContextMenu(true);
                ownMenu = null;
                closeFind();
                // The owner may have disposed the terminal already.
                try { results.dispose(); } catch (_) {}
                try { search.dispose(); } catch (_) {}
                try { term.attachCustomKeyEventHandler(() => true); } catch (_) {}
            }

            return { openFind, openMenu, zoom, dispose };
        }

        return { attach };
    })();
