    // Shortcuts. The table is the command registry: a command with a "shortcut" gets its keys here. What a shortcut means on a
    // keyboard, and which ones the browser and the terminal keep, stands in shortcut-keys.js. "scope" narrows it further:
    //   none       everywhere in the window; in the terminal only what the shell gives up
    //   'text'     not while typing in a field, except in the code editor, and not in the terminal
    //   'editor'   the code editor handles the key itself. Here it only gets the keys that the editor does not know, such as
    //              the other places of the signs on a German keyboard
    // The keys are taken before the editor and the desktop see them, so that no key does two things.

    const SHORTCUTS = window.CodeStudioShortcutKeys;

    // Known from the start, because the commands are registered while the bundle loads.
    function studioKeyboard() {
        if (!studioKeyboard.env) {
            const agent = navigator.userAgent || '';
            studioKeyboard.env = {
                mac: /mac|iphone|ipad/i.test(navigator.platform || ''),
                browser: /firefox|fxios/i.test(agent) ? 'firefox' : /safari/i.test(agent) && !/chrom|crios|android/i.test(agent) ? 'safari' : 'chromium',
                app: ['standalone', 'window-controls-overlay', 'minimal-ui'].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches),
                layout: window.CodeStudioShortcutKeys.layoutFor(navigator.language)
            };
        }
        return studioKeyboard.env;
    }

    // Labels such as "Strg #" depend on the layout. Everything but the menu bar of the desktop reads them when it is drawn.
    function setKeyboardLayout(layout) {
        const env = studioKeyboard();
        if (layout === env.layout) return;
        env.layout = layout;
        instances.forEach(instance => runWithInstance(instance, renderWindowMenus));
    }

    function readKeyboardLayout() {
        const keyboard = navigator.keyboard;
        if (!keyboard || typeof keyboard.getLayoutMap !== 'function') return;
        keyboard.getLayoutMap().then(map => { if (map.size) setKeyboardLayout(SHORTCUTS.layoutFromMap(map.entries())); }).catch(() => {});
    }

    function isEditableTarget(element) {
        if (!element || element === document.body) return false;
        const tag = String(element.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || element.isContentEditable === true;
    }

    function isTerminalTarget(element) {
        return !!(element && typeof element.closest === 'function' && element.closest('.code-studio-terminal'));
    }

    // Does the keyboard belong to this window? The deck lies in the title bar and popovers on the page, both outside of the
    // app. While nothing has the focus, as right after opening, the keys go to the active window, unless a dialog is open.
    function studioHasFocus() {
        const focused = document.activeElement;
        if (focused && focused !== document.body) {
            return state.root.contains(focused) || !!(state.deck && state.deck.element.contains(focused))
                || openOverlays().some(overlay => overlay.windowId === state.windowId && overlay.element.contains(focused));
        }
        const shown = element => element.getClientRects().length > 0;
        const frame = state.root.closest('.vd-window.active');
        return !!frame && shown(frame) && !Array.from(document.querySelectorAll('[aria-modal="true"], .vd-modal-backdrop')).some(shown);
    }

    // The command of a key press. Several can share a key: takesKey(place) says whether it is theirs now, and then nobody else
    // gets it, not even while they cannot run: F5 must not start a program that is about to stop. Of the others the first one
    // counts that can run. null when nobody wants the key: then it goes on to the desktop, which has F11 for the window.
    // place: { terminal, editor, typing } says where the focus is.
    function commandForKey(event, place) {
        const env = studioKeyboard();
        const found = [];
        commandTable.forEach(command => {
            const shortcut = (command.allShortcuts || SHORTCUTS.allShortcutsOf(command, env)).find(keys => SHORTCUTS.matches(event, keys, env));
            if (!shortcut) return;
            if (place.terminal && (command.scope === 'text' || command.scope === 'editor' || !SHORTCUTS.worksInTerminal(shortcut, env))) return;
            if (place.typing && command.scope === 'text') return;
            if (command.scope === 'editor' && !(place.editor && (shortcut !== command.shortcut || SHORTCUTS.editorMisses(event, shortcut)))) return;
            found.push(command);
        });
        const takers = found.filter(command => command.takesKey && callExtension(`takesKey() of command "${command.id}"`, command.takesKey, false, place));
        const left = takers.length ? takers : found.filter(command => !command.takesKey);
        return left.find(command => commandAvailable(command.id)) || left[0] || null;
    }

    // A key without Ctrl, Alt or Command types something, except the function keys and "?".
    function canBeShortcut(event) {
        return !event.isComposing && (event.ctrlKey || event.metaKey || event.altKey || event.key === '?' || /^F\d+$/.test(event.key))
            && !SHORTCUTS.typesCharacter(event, studioKeyboard());
    }

    // Runs the command, or says why it cannot run: a key that does nothing looks broken.
    function runShortcut(command, event) {
        if (event.repeat && !(typeof command.repeats === 'function' ? command.repeats() : command.repeats)) return;
        const reason = commandReason(command.id);
        if (reason) flashStatus(`${commandLabel(command.id)}: ${reason}`);
        else runCommand(command.id);
    }

    function onStudioKey(event) {
        setKeyboardLayout(SHORTCUTS.learnLayout(studioKeyboard().layout, event));
        if (!canBeShortcut(event) || !studioHasFocus()) return;
        const target = event.target;
        const inside = selector => !!(target && target.closest && target.closest(selector));
        const command = commandForKey(event, {
            terminal: isTerminalTarget(target), editor: inside('[data-editor] .cm-content'), typing: isEditableTarget(target) && (event.key === '?' || !inside('[data-editor]') || inside('.cs-inline, .cs-breakpoint-row'))
        });
        // Whoever holds F11 steps until the program ends. What still comes of the key is not for the window of the desktop.
        const rest = event.repeat && state.takenKey === event.code;
        state.takenKey = command || rest ? event.code : '';
        if (!command && !rest) return;
        event.preventDefault();
        event.stopPropagation();
        if (command) runShortcut(command, event);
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
        readKeyboardLayout();
    }

    /* ---- What is written on the keys ---- */

    function shortcutWords() {
        return {
            Ctrl: tr('codeStudio.keyCtrl', 'Ctrl'), Shift: tr('codeStudio.keyShift', 'Shift'), Delete: tr('codeStudio.keyDelete', 'Del'), Click: tr('codeStudio.keyClick', 'Click'),
            Escape: 'Esc', Space: tr('codeStudio.keySpace', 'Space'), Home: tr('codeStudio.keyHome', 'Home'), End: tr('codeStudio.keyEnd', 'End'),
            PageUp: tr('codeStudio.keyPageUp', 'Page Up'), PageDown: tr('codeStudio.keyPageDown', 'Page Down')
        };
    }

    // The shortcut as it stands on the keyboard of the user, such as "Strg ⇧ U".
    function shortcutText(shortcut) {
        return SHORTCUTS.label(shortcut, studioKeyboard(), shortcutWords());
    }

    // The same for screen readers and for searching: "Strg + Umschalt + U".
    function shortcutSpoken(shortcut) {
        return SHORTCUTS.spoken(shortcut, studioKeyboard(), shortcutWords());
    }

    function shortcutKbd(shortcut) {
        return `<kbd class="cs-kbd"><span aria-hidden="true">${esc(shortcutText(shortcut))}</span><span class="cs-sr">${esc(shortcutSpoken(shortcut))}</span></kbd>`;
    }
