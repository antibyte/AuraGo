    // The keyboard and the page of a port. The page is a foreign program and may ask the browser for the keyboard, also while
    // somebody types a password next to it. The browser allows that for some seconds after each click into the page.
    //   guardPortKeyboard(page)   for as long as the page has a frame. => { end() }
    //
    // The desktop learns that the keyboard went into a frame, but not why, and it sees no press inside it. So it keeps in mind
    // what has been done in AuraGo: the keyboard stays in the page when the mouse has come over it since the last key, when Tab
    // was pressed or when our own code has put it there. In every other case it goes back at once to where it was. The second
    // time within a minute the page goes away, until the user wants it again.
    //
    // One case needs help: the mouse rests over the page while somebody types. A press without a move would look as if nobody
    // had pressed. So a clear pane lies over the page after a key, until the mouse moves. Some seconds later it is not needed
    // any more, because then the browser itself can tell whether anybody has pressed. A finger is not seen coming at all, so
    // for a finger the pane is there whenever somebody types.

    const PORT_PRESS_MS = 5500;          // a press counts for 5 s in the browser (transient activation)
    const PORT_LOOK_AGAIN_MS = 250;      // for what no event tells, such as a page that waits for the browser to lose the focus
    const LONE_KEYS = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock'];

    function guardPortKeyboard(page) {
        const pane = document.createElement('div');
        pane.className = 'cs-port-pane';
        let alive = true;
        const whenAlive = then => bind((...args) => { if (alive) then(...args); });
        const inPage = element => !!element && (element === page.frame || element === page.next);
        const isMouse = event => event.pointerType === 'mouse';
        const spot = event => `${event.clientX},${event.clientY}`;
        // last: who had the keyboard in AuraGo. inside: the user has put it into the page. over, typed, finger: keyboardIsGiven().
        // tab: the event of that key. at: where the mouse was seen last, '' when nobody knows. actedAt: the last key or press in
        // AuraGo. misses: how often in a row the keyboard did not come back. away: the page has it, whatever the document says.
        // given: isGiven() at the moment it went there. turn: the look that comes with the next picture. The browser tells about
        // the mouse only once for each picture, so in a busy desktop it can have come over the page before the keyboard went there
        // and be known only now, or have left again since. Both moments count.
        let last = null;
        let inside = false;
        let over = false;
        let typed = true;
        let finger = window.matchMedia('(hover: none)').matches;
        let tab = null;
        let at = '';
        let actedAt = performance.now();
        let misses = 0;
        let away = inPage(document.activeElement);
        let given = false;
        let turn = 0;
        let timer = 0;

        function drawPane() {
            clearTimeout(timer);
            const rest = actedAt + PORT_PRESS_MS - performance.now();
            const device = portPagePart('.cs-hp-device');
            if (!device || inside || !typed || !(over || finger) || rest <= 0) {
                pane.remove();
                return;
            }
            if (pane.parentNode !== device) {
                device.append(pane);
                at = ''; // It may have moved inside the page, where nobody sees it.
            }
            timer = setTimeout(whenAlive(drawPane), rest + 1);
        }

        // The browser also tells that the mouse is over the page when only what lies under it has changed.
        function follow(event) {
            const moved = at !== '' && at !== spot(event);
            at = spot(event);
            if (over && moved) typed = false;
            drawPane();
        }

        function handAtMouse() {
            typed = false;
            drawPane();
        }

        // The browser can still send the keys into the page when the document already names an element of its own.
        function isGone() {
            const active = document.activeElement;
            return inPage(active) || away && document.hasFocus() && !(active && active.tagName === 'IFRAME');
        }

        function isGiven() {
            // A press in another frame of AuraGo is known to the browser as well.
            const pressed = performance.now() - actedAt > PORT_PRESS_MS && !(last && last.tagName === 'IFRAME') && !!(navigator.userActivation && navigator.userActivation.isActive);
            return PORTS.keyboardIsGiven({ tab: !!tab && !tab.defaultPrevented, over, typed, finger, pressed });
        }

        function look() {
            const wasGiven = given;
            given = false;
            if (!isGone()) {
                last = document.activeElement === document.body ? null : document.activeElement;
                inside = false;
                return;
            }
            if (inside) return;
            inside = wasGiven || isGiven();
            tab = null;
            if (inside) {
                drawPane();
                return;
            }
            returnKeyboard(last);
            const again = misses % 4 > 0;
            misses = isGone() ? misses + 1 : 0;
            if (misses) setTimeout(whenAlive(look), 20);
            if (!again) portTookKeyboard(page); // The next look at something that was not over yet is no second time.
        }

        // Never in the middle of an event: there the browser does not take the keyboard back.
        function lookSoon() {
            if (!turn) turn = requestAnimationFrame(whenAlive(() => {
                turn = 0;
                look();
            }));
        }

        const events = {
            keydown(event) {
                actedAt = performance.now();
                tab = event.key === 'Tab' ? event : null;
                // Ctrl for a click on a link of the page is no typing.
                if (!LONE_KEYS.includes(event.key)) typed = true;
                drawPane();
            },
            // Dictation and the keyboard on a screen do not always press keys.
            beforeinput() {
                typed = true;
                drawPane();
            },
            pointerover(event) {
                if (!isMouse(event)) return;
                over = inPage(event.target) || event.target === pane;
                follow(event);
            },
            pointerout(event) {
                if (isMouse(event) && !event.relatedTarget) over = false;
            },
            pointerdown(event) {
                actedAt = performance.now();
                finger = !isMouse(event);
                tab = null;
                typed = finger && (isEditableTarget(event.target) || isTerminalTarget(event.target));
                if (event.target !== pane) drawPane();
            },
            pointerup() { actedAt = performance.now(); },
            focusin(event) {
                tab = null;
                // The page and Tab do not cause this event, only focus() in our own code.
                inside = inPage(event.target);
                given = false;
                if (!inside) last = event.target;
                if (finger && isEditableTarget(event.target)) typed = true;
                drawPane();
            },
            focusout: lookSoon,
            blur(event) {
                if (event.target !== window) return;
                if (inPage(document.activeElement)) {
                    away = true;
                    given = isGiven();
                }
                lookSoon();
            },
            focus(event) {
                if (event.target === window) away = false;
            }
        };
        const onPane = {
            pointermove: follow,
            wheel: handAtMouse,
            // This press was meant for the page. It cannot be handed on, but the keyboard can.
            mousedown(event) {
                event.preventDefault();
                handAtMouse();
                if (page.frame) page.frame.focus();
            }
        };

        const listeners = Object.entries(events).map(([name, then]) => [window, name, whenAlive(then)]);
        listeners.push(...Object.entries(onPane).map(([name, then]) => [pane, name, whenAlive(then)]));
        listeners.forEach(([target, name, then]) => target.addEventListener(name, then, { capture: true, passive: name !== 'mousedown' }));
        const clock = setInterval(whenAlive(() => { if (!turn) look(); }), PORT_LOOK_AGAIN_MS);
        look();

        return {
            end() {
                alive = false;
                clearInterval(clock);
                clearTimeout(timer);
                cancelAnimationFrame(turn);
                pane.remove();
                listeners.forEach(([target, name, then]) => target.removeEventListener(name, then, { capture: true }));
            }
        };
    }

    // To the place it came from, with the selection: some fields select everything as soon as they get the keyboard.
    function returnKeyboard(element) {
        const selection = document.getSelection();
        const marked = selection && selection.anchorNode ? [selection.anchorNode, selection.anchorOffset, selection.focusNode, selection.focusOffset] : null;
        let range = null;
        try {
            if (element && typeof element.selectionStart === 'number') range = [element.selectionStart, element.selectionEnd, element.selectionDirection];
        } catch (_) { /* A field without one, such as a number. */ }
        const active = document.activeElement;
        if (active && active.tagName === 'IFRAME') active.blur();
        if (!element || element.tagName !== 'IFRAME') window.focus();
        if (element && element.isConnected) element.focus({ preventScroll: true });
        if (range) element.setSelectionRange(...range);
        else if (marked && marked[0].isConnected && [selection.anchorNode, selection.anchorOffset, selection.focusNode, selection.focusOffset].some((part, index) => part !== marked[index])) selection.setBaseAndExtent(...marked);
    }

    // The count belongs to the port in this window, so a page does not get rid of it by loading itself anew.
    function portTookKeyboard(page) {
        const key = `${state.workspaceId}|${page.port}`;
        const book = state.portKeyboard || (state.portKeyboard = new Map());
        const times = [...(book.get(key) || []), performance.now()].slice(-2);
        book.set(key, times);
        if (!PORTS.takenTooOften(times)) return;
        book.delete(key);
        holdPortPage(page, 'port_keyboard');
    }
