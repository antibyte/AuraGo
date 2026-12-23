    // Shortcuts. The table is the command registry: a command with a "shortcut" gets its key here, and its "scope" says where:
    //   'global'   everywhere in the window, also in the terminal
    //   none       everywhere but in the terminal, whose keys belong to the shell
    //   'text'     not in the terminal and not while typing in a field, except in the code editor
    //   'editor'   the code editor handles the key itself; the shortcut is only shown
    // The keys are taken before the editor and the desktop see them, so that no key does two things.

    const SHORTCUT_KEYS = { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' };
    // On some keyboards these need Shift, so Shift does not count.
    const SHORTCUT_ANY_SHIFT = { '=': '+', '-': '_', '0': '=', '?': '?' };
    const isMacKeyboard = /mac|iphone|ipad/i.test(navigator.platform || '');
    const parsedShortcuts = new Map();

    function isEditableTarget(element) {
        if (!element || element === document.body) return false;
        const tag = String(element.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || element.isContentEditable === true;
    }

    function isTerminalTarget(element) {
        return !!(element && typeof element.closest === 'function' && element.closest('.code-studio-terminal'));
    }

    function openCommandPalette() {
        window.CodeStudioCommandPalette.toggle(state.windowId);
    }

    function parseShortcut(shortcut) {
        if (!parsedShortcuts.has(shortcut)) {
            const parts = shortcut.split('+');
            const key = (parts.pop() || '+').toLowerCase();
            parsedShortcuts.set(shortcut, { mod: parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt'), key: SHORTCUT_KEYS[key] || key });
        }
        return parsedShortcuts.get(shortcut);
    }

    function shortcutMatches(event, shortcut) {
        const want = parseShortcut(shortcut);
        if (want.mod !== (event.ctrlKey || event.metaKey) || want.alt !== event.altKey) return false;
        const key = String(event.key || '').toLowerCase();
        if (Object.hasOwn(SHORTCUT_ANY_SHIFT, want.key) && !want.shift) return key === want.key || key === SHORTCUT_ANY_SHIFT[want.key];
        if (want.shift !== event.shiftKey) return false;
        // The place of the key counts as well: with Alt or another alphabet it types a different character.
        return key === want.key || (/^[a-z]$/.test(want.key) && event.code === 'Key' + want.key.toUpperCase()) || (want.key === String.fromCharCode(92) && event.code === 'Backslash');
    }

    // Does the keyboard belong to this window? The deck lies in the title bar, outside of the app. While nothing has the
    // focus, as right after opening, the keys go to the active window, unless a dialog is open.
    function studioHasFocus() {
        const focused = document.activeElement;
        if (focused && focused !== document.body) return state.root.contains(focused) || !!(state.deck && state.deck.element.contains(focused));
        const shown = element => element.getClientRects().length > 0;
        const frame = state.root.closest('.vd-window.active');
        return !!frame && shown(frame) && !Array.from(document.querySelectorAll('[aria-modal="true"], .vd-modal-backdrop')).some(shown);
    }

    function onStudioKey(event) {
        const plain = !(event.ctrlKey || event.metaKey || event.altKey);
        if ((plain && event.key !== '?' && !/^F[0-9]+$/.test(event.key)) || event.isComposing || !studioHasFocus()) return;
        if (event.getModifierState && event.getModifierState('AltGraph')) return; // AltGr types a character.
        const terminal = isTerminalTarget(event.target);
        const typing = isEditableTarget(event.target) && (event.key === '?' || !event.target.closest('[data-editor]'));
        const command = Array.from(commandTable.values()).find(item => item.shortcut && item.scope !== 'editor'
            && !(terminal && item.scope !== 'global') && !(typing && item.scope === 'text') && shortcutMatches(event, item.shortcut));
        if (!command) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat || command.category === 'view') runCommand(command.id);
    }

    // Escape goes to the innermost thing that is open. The editor and the menus have had their turn before.
    function onStudioEscape(event) {
        if (event.key !== 'Escape' || event.defaultPrevented || !studioHasFocus()) return;
        if (state.findOpen) closeFindWidget();
        else if (state.zenMode) toggleZenMode();
        else return;
        event.preventDefault();
    }

    function wireShortcuts() {
        const onKey = bind(onStudioKey);
        const onEscape = bind(onStudioEscape);
        document.addEventListener('keydown', onKey, true);
        document.addEventListener('keydown', onEscape);
        registerDisposer(() => {
            document.removeEventListener('keydown', onKey, true);
            document.removeEventListener('keydown', onEscape);
        });
    }

    // The shortcut as it stands on the keyboard of the user.
    function shortcutText(shortcut) {
        if (!shortcut) return '';
        const parts = shortcut.split('+');
        const key = parts.pop() || '+';
        const names = {
            Ctrl: isMacKeyboard ? String.fromCodePoint(0x2318) : tr('codeStudio.keyCtrl', 'Ctrl'), Shift: '\u21e7',
            Alt: isMacKeyboard ? String.fromCodePoint(0x2325) : 'Alt', Up: '\u2191', Down: '\u2193', Left: '\u2190', Right: '\u2192', Enter: '\u21b5',
            Delete: tr('codeStudio.keyDelete', 'Del'), Click: tr('codeStudio.keyClick', 'Click')
        };
        return [...parts, key].map(part => names[part] || part).join(isMacKeyboard ? '' : ' ');
    }

    /* ---- The overview (?) ---- */

    function shortcutSections() {
        const title = {
            file: tr('codeStudio.shortcutsFile', 'File'), edit: tr('codeStudio.shortcutsEditing', 'Editing'), view: tr('codeStudio.shortcutsView', 'View'),
            go: tr('codeStudio.menuGo', 'Go to'), run: tr('desktop.menu_run', 'Run')
        };
        const more = {
            edit: [[tr('codeStudio.addCursor', 'Add Cursor'), 'Ctrl+Click']],
            go: [[tr('codeStudio.openToSide', 'Open to the Side'), 'Ctrl+Enter']]
        };
        const sections = Object.keys(title).map(category => ({
            title: title[category],
            rows: Array.from(commandTable.values()).filter(command => command.shortcut && (command.category === category || (category === 'file' && command.category === 'tabs')))
                .map(command => [commandLabel(command.id), command.shortcut]).concat(more[category] || [])
        }));
        sections.push({
            title: tr('codeStudio.shortcutsExplorer', 'Explorer'),
            rows: [[tr('codeStudio.treeNavigate', 'Navigate with arrow keys'), 'Up'], [tr('codeStudio.renameFile', 'Rename File'), 'F2'], [tr('desktop.delete', 'Delete'), 'Delete']]
        });
        return sections;
    }

    function showShortcutOverlay() {
        const instance = state;
        if (instance.shortcutClose) { instance.shortcutClose(); return; }
        const close = tr('desktop.close', 'Close');
        const overlay = document.createElement('div');
        overlay.className = 'cs-shortcut-overlay';
        overlay.innerHTML = `<div class="cs-shortcut-modal" role="dialog" aria-modal="true" aria-labelledby="cs-shortcut-title">
            <div class="cs-shortcut-modal-head">
                <h3 id="cs-shortcut-title">${esc(tr('codeStudio.keyboardShortcuts', 'Keyboard Shortcuts'))}</h3>
                <button type="button" class="cs-iconbtn" data-close-overlay title="${esc(close)}" aria-label="${esc(close)}">${csIcon('close', 16)}</button>
            </div>
            <div class="cs-shortcut-modal-body cs-scroll">${shortcutSections().map(section => `<div class="cs-shortcut-section">
                <h4>${esc(section.title)}</h4>
                ${section.rows.map(([label, keys]) => `<div class="cs-shortcut-row"><span>${esc(label)}</span><kbd class="cs-kbd">${esc(shortcutText(keys))}</kbd></div>`).join('')}
            </div>`).join('')}</div>
        </div>`;
        document.body.appendChild(overlay);
        const releaseFocus = trapDialogFocus(overlay);
        let unregister = () => {};
        const done = () => {
            unregister();
            instance.shortcutClose = null;
            overlay.remove();
            releaseFocus();
        };
        unregister = registerDisposer(done);
        instance.shortcutClose = done;
        overlay.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            done();
        });
        overlay.querySelector('[data-close-overlay]').addEventListener('click', done);
        overlay.addEventListener('mousedown', event => { if (event.target === overlay) done(); });
        overlay.querySelector('[data-close-overlay]').focus();
    }
