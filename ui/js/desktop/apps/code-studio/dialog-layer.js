    // Where a dialog lies and when it gets the keyboard. It covers its own window and no other one, so somebody who works
    // elsewhere is not disturbed: a question that comes late, after a save or a connection, waits in its window and takes the
    // keyboard when that window comes to the front. Whoever is typing in this very window at the moment it appears does not
    // answer it with the next letters either: keys count again after a short pause.
    //
    //   const layer = mountDialogLayer(overlay, () => element);   the element with the first focus
    //   layer.focus();                                            after the contents were drawn again
    //   layer.release();                                          takes it away; the keyboard goes back to where it was
    //   cancelQuestions(instance);                                gives up the open questions of a window

    const TYPING_MS = 700;      // A key so long ago still means: somebody is typing.
    const TYPING_PAUSE_MS = 500;

    let typedAt = -Infinity;
    // Letters in a text count as typing. A shortcut, a click or a field with one line that ends with Enter is a request.
    document.addEventListener('keydown', event => {
        const { target } = event;
        const inText = target && (target.isContentEditable || target.tagName === 'TEXTAREA');
        typedAt = inText && !event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key) ? performance.now() : -Infinity;
    }, true);
    document.addEventListener('pointerdown', () => { typedAt = -Infinity; }, true);

    function studioWindowElement(instance) {
        return instance && instance.root && instance.root.closest ? instance.root.closest('.vd-window') : null;
    }

    // Is this the window the user works in?
    function windowIsActive(instance = state) {
        const element = studioWindowElement(instance);
        return !element || element.classList.contains('active');
    }

    function mountDialogLayer(overlay, firstFocus) {
        const instance = state;
        const { root } = instance;
        const element = studioWindowElement(instance);
        const typing = performance.now() - typedAt < TYPING_MS;
        // What had the keyboard in this window. In another window it is none of our business.
        const { activeElement } = document;
        const previous = activeElement !== document.body && (!element || element.contains(activeElement)) ? activeElement : null;
        overlay.classList.add('is-in-window');
        const behind = [...root.children, instance.deck && instance.deck.element].filter(part => part && part !== overlay && !part.inert);
        root.append(overlay);
        const releaseKeys = trapDialogFocus(overlay);
        behind.forEach(part => { part.inert = true; });

        let quietUntil = typing ? performance.now() + TYPING_PAUSE_MS : 0;
        const swallow = event => {
            if (performance.now() >= quietUntil || event.key === 'Escape') return;
            quietUntil = performance.now() + TYPING_PAUSE_MS;
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        overlay.addEventListener('keydown', swallow, true);
        overlay.addEventListener('pointerdown', () => { quietUntil = 0; }, true);

        let last = null;
        overlay.addEventListener('focusin', event => { last = event.target; });
        const focus = () => {
            if (!overlay.isConnected || !windowIsActive(instance) || overlay.contains(document.activeElement)) return;
            const next = last && last.isConnected && !last.disabled ? last : firstFocus();
            if (next) next.focus({ preventScroll: true });
        };
        let watcher = null;
        focus();
        if (element) {
            let active = windowIsActive(instance);
            watcher = new MutationObserver(() => {
                const now = windowIsActive(instance);
                if (now && !active) setTimeout(focus, 0); // after the click that brought it to the front
                active = now;
            });
            watcher.observe(element, { attributes: true, attributeFilter: ['class'] });
        }
        return { focus, release: () => {
            const focused = overlay.contains(document.activeElement) || (document.activeElement === document.body && windowIsActive(instance));
            if (watcher) watcher.disconnect();
            overlay.remove();
            behind.forEach(part => { part.inert = false; });
            releaseKeys();
            if (!focused || !isLiveInstance(instance)) return;
            if (previous && previous.isConnected) previous.focus({ preventScroll: true });
            else runWithInstance(instance, focusEditor);
        } };
    }

    // Gives up the questions of a window, with about only those that were asked about it, see askForGit(). Returns how many
    // still waited for an answer: a dialog that shows a result by now has answered false to asks().
    function cancelQuestions(instance, about = null) {
        const open = [...(instance.questions || [])].reverse().filter(cancel => !about || cancel.about === about);
        const asked = open.filter(cancel => !cancel.asks || cancel.asks()).length;
        open.forEach(cancel => cancel());
        return asked;
    }
