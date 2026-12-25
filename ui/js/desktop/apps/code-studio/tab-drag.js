    // Dragging tabs: inside the strip, and onto the editor, where zones show what would happen: here, on the right, below,
    // or into one of two halves. What a zone means is in tab-drop-model.js, the halves themselves are in panels.js.
    //
    // A mouse uses the drag and drop of the browser, and only a tab brings the zones: files from the tree or the computer
    // go where they always went. A finger holds the tab for a moment and then moves it; letting go without a move opens the
    // menu of the tab. Escape ends both. The tab itself stays in its strip until it is dropped on something.

    const TAB_DROP = window.CodeStudioTabDropModel;
    const TAB_DRAG_TYPE = 'application/x-aurago-code-studio-tab';
    const TAB_HOLD_MS = 380; // shorter than the long press that opens a menu
    const TAB_SLIP = 10; // a finger that moves further before that scrolls the strip
    const TAB_DRAG_BEAT_MS = 40;
    const TAB_ECHO_MS = 500;
    const NARROW_EDITORS = 640; // from here on the stylesheet puts two halves one above the other

    const TAB_ZONES = {
        whole: { icon: 'file', label: () => tr('codeStudio.dropHere', 'Open here') },
        primary: { icon: 'file', label: () => tr('codeStudio.dropHere', 'Open here') },
        secondary: { icon: 'file', label: () => tr('codeStudio.dropHere', 'Open here') },
        right: { icon: 'split-right', label: () => tr('codeStudio.splitRight', 'Split Right') },
        down: { icon: 'split-down', label: () => tr('codeStudio.splitDown', 'Split Down') },
        swap: { icon: 'compare', label: () => tr('codeStudio.dropSwap', 'Swap the two halves') }
    };

    /* ---- One drag: begin, aim, drop, end ---- */

    function startTabDrag(tab, element, touch) {
        endTabDrag();
        const drag = { tab, element, touch, aim: null, line: null, zones: null, ghost: null };
        state.tabDrag = drag;
        element.classList.add('dragging');
        // The zones lie above everything in the editor, so neither the text nor a page in a frame takes the pointer.
        const now = splitPanes();
        const offered = TAB_DROP.offeredZones(now, tab, { ...SPLIT_RULES, narrow: studioBounds().width < NARROW_EDITORS });
        if (!offered.length) return;
        const zones = document.createElement('div');
        zones.className = 'cs-tab-zones';
        zones.dataset.tabZones = '';
        zones.setAttribute('aria-hidden', 'true');
        shellPart('[data-editor]').parentNode.append(zones);
        const area = placeTabZones(zones);
        zones.innerHTML = offered.map(zone => {
            const { sign } = TAB_DROP.zoneBox(area, zone, offered);
            const item = TAB_ZONES[zone];
            return `<span class="cs-tab-zone-sign" data-zone="${zone}" style="left:${sign.x}px;top:${sign.y}px">${csIcon(item.icon, 16)}</span>`;
        }).join('') + '<div class="cs-tab-zone" hidden><span class="cs-tab-zone-label"></span></div>';
        drag.zones = { element: zones, area, offered };
    }

    // Puts the layer exactly over the editors and measures the halves from its corner.
    function placeTabZones(zones) {
        const editor = shellPart('[data-editor]');
        const box = editor.getBoundingClientRect();
        const home = zones.parentNode.getBoundingClientRect();
        Object.assign(zones.style, { left: box.left - home.left + 'px', top: box.top - home.top + 'px', width: box.width + 'px', height: box.height + 'px' });
        const pane = name => {
            const element = editor.querySelector(`:scope > [data-split-pane="${name}"]`);
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return { left: rect.left - box.left, top: rect.top - box.top, width: rect.width, height: rect.height };
        };
        const [primary, secondary] = [pane('primary'), pane('secondary')];
        return { left: box.left, top: box.top, width: box.width, height: box.height, panes: primary && secondary ? { primary, secondary } : null };
    }

    // Looks what lies under the pointer and shows it. Answers whether the tab could be dropped there.
    function aimTabDrag(x, y) {
        const drag = state.tabDrag;
        const strip = shellPart('[data-tabs]');
        const edge = strip.getBoundingClientRect();
        const from = state.openTabs.indexOf(drag.tab);
        drag.aim = null;
        if (from >= 0 && x >= edge.left && x <= edge.right && y >= edge.top && y <= edge.bottom) {
            if (x < edge.left + TAB_SCROLL_EDGE) strip.scrollLeft -= 9;
            else if (x > edge.right - TAB_SCROLL_EDGE) strip.scrollLeft += 9;
            const place = TAB_DROP.placeInStrip(Array.from(strip.children, element => element.getBoundingClientRect()), x, {
                from, pinned: !!drag.tab.pinned, pinnedCount: state.openTabs.filter(tab => tab.pinned).length
            });
            drag.aim = { place };
        } else if (from >= 0 && drag.zones) {
            const { area, offered } = drag.zones;
            const zone = TAB_DROP.zoneAt(area, x - area.left, y - area.top, offered);
            if (zone) drag.aim = { zone };
        }
        showTabAim(drag, strip);
        return !!drag.aim;
    }

    function showTabAim(drag, strip) {
        const { place, zone } = drag.aim || {};
        const line = place && place.moves ? strip.children[place.to] || strip.lastElementChild : null;
        const side = line && (strip.children[place.to] ? 'drop-before' : 'drop-after');
        if (drag.line && (drag.line.element !== line || drag.line.side !== side)) drag.line.element.classList.remove(drag.line.side);
        if (line) line.classList.add(side);
        drag.line = line ? { element: line, side } : null;
        if (!drag.zones || drag.zones.shown === (zone || '')) return;
        const { element, area } = drag.zones;
        const box = element.querySelector('.cs-tab-zone');
        drag.zones.shown = zone || '';
        element.querySelectorAll('[data-zone]').forEach(sign => sign.classList.toggle('is-aim', sign.dataset.zone === zone));
        box.hidden = !zone;
        // What would happen is said in the zone, and with a finger at the finger, which would hide it there.
        const label = drag.ghost ? drag.ghost.lastElementChild : box.firstChild;
        box.firstChild.hidden = !!drag.ghost;
        label.hidden = !zone;
        if (!zone) return;
        const { box: covered } = TAB_DROP.zoneBox(area, zone);
        Object.assign(box.style, { left: covered.left + 'px', top: covered.top + 'px', width: covered.width + 'px', height: covered.height + 'px' });
        const item = TAB_ZONES[(TAB_DROP.panesAfter(splitPanes(), drag.tab, zone, SPLIT_RULES) || {}).swaps ? 'swap' : zone];
        label.innerHTML = csIcon(item.icon, 15) + `<span>${esc(item.label())}</span>`;
    }

    function dropTabDrag() {
        const { tab, aim, touch } = state.tabDrag;
        endTabDrag();
        const from = state.openTabs.indexOf(tab); // It can have been closed on the way.
        if (!aim || from < 0) return;
        if (aim.place) {
            if (aim.place.moves) reorderTab(from, aim.place.to);
            return;
        }
        const next = TAB_DROP.panesAfter(splitPanes(), tab, aim.zone, SPLIT_RULES);
        if (!next) return;
        arrangeSplit(tab, next);
        if (!touch) selectOpenTab(tab); // With a finger the text would bring up the keyboard of the screen.
    }

    function endTabDrag() {
        const drag = state && state.tabDrag;
        if (!drag) return;
        state.tabDrag = null;
        drag.element.classList.remove('dragging');
        if (drag.line) drag.line.element.classList.remove(drag.line.side);
        if (drag.zones) drag.zones.element.remove();
        if (drag.ghost) drag.ghost.remove();
    }

    /* ---- Mouse ---- */

    function wireTabDrag(tabs) {
        const isle = tabs.closest('.cs-editor-isle');
        tabs.addEventListener('dragstart', bind(event => {
            const element = event.target.closest && event.target.closest('[data-tab]');
            const tab = element && state.openTabs[Number(element.dataset.tab)];
            if (!tab) return;
            if (state.tabPress) return event.preventDefault(); // A finger drags on its own.
            // Not as plain text: dropped on the editor it would become a part of the code.
            event.dataTransfer.setData(TAB_DRAG_TYPE, tab.path || tab.key || '');
            event.dataTransfer.effectAllowed = 'move';
            startTabDrag(tab, element, false);
        }));
        tabs.addEventListener('dragend', bind(endTabDrag));
        ['dragenter', 'dragover'].forEach(type => isle.addEventListener(type, bind(event => {
            if (!state.tabDrag || !aimTabDrag(event.clientX, event.clientY)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
        })));
        isle.addEventListener('dragleave', bind(event => {
            if (!state.tabDrag || isle.contains(event.relatedTarget)) return;
            state.tabDrag.aim = null;
            showTabAim(state.tabDrag, tabs);
        }));
        isle.addEventListener('drop', bind(event => {
            if (!state.tabDrag) return;
            event.preventDefault();
            event.stopPropagation();
            aimTabDrag(event.clientX, event.clientY);
            dropTabDrag();
        }));
        // No pointer moves while the browser drags. When one does, the end of the drag was lost with the element of the tab.
        const lost = bind(() => { if (state.tabDrag && !state.tabDrag.touch) endTabDrag(); });
        document.addEventListener('pointermove', lost, { passive: true });
        registerDisposer(() => {
            document.removeEventListener('pointermove', lost);
            endTabDrag();
        });
        wireTabTouch(tabs);
    }

    /* ---- Finger ---- */

    function wireTabTouch(tabs) {
        const stop = event => {
            event.preventDefault();
            event.stopImmediatePropagation();
        };
        // A tab that is held does not scroll the strip. The window listens only as long: on an element inside a desktop window
        // Chrome does not ask, because the frame of the window lies over it.
        const holdStill = event => { if (event.cancelable) event.preventDefault(); };
        const stillness = { capture: true, passive: false };
        let released = 0; // when a held tab was let go: what the browser makes of the same touch comes a moment later
        const end = () => {
            const press = state.tabPress;
            if (!press) return;
            clearTimeout(press.hold);
            clearInterval(press.beat);
            window.removeEventListener('touchmove', holdStill, stillness);
            press.element.classList.remove('is-held');
            state.tabPress = null;
            if (press.held && !press.moved) released = Date.now(); // After a move the browser sends no click.
        };
        const cancel = () => {
            end();
            endTabDrag();
        };
        tabs.addEventListener('pointerdown', bind(event => {
            const element = event.target.closest('[data-tab]');
            const tab = element && state.openTabs[Number(element.dataset.tab)];
            if (event.pointerType !== 'touch') return;
            cancel(); // A second finger ends it too.
            if (!tab || !event.isPrimary) return;
            const press = { id: event.pointerId, tab, element, x: event.clientX, y: event.clientY, held: false, moved: false };
            press.hold = setTimeout(bind(() => {
                press.held = true;
                window.addEventListener('touchmove', holdStill, stillness);
                element.classList.add('is-held');
                if (tabs.setPointerCapture) try { tabs.setPointerCapture(press.id); } catch (_) { /* the finger is gone */ }
            }), TAB_HOLD_MS);
            state.tabPress = press;
        }));
        tabs.addEventListener('pointermove', bind(event => {
            const press = state.tabPress;
            if (!press || event.pointerId !== press.id) return;
            const way = Math.hypot(event.clientX - press.x, event.clientY - press.y);
            if (!press.held) {
                if (way > TAB_SLIP) end();
                return;
            }
            if (!press.moved) {
                if (way < TAB_SLIP) return;
                press.moved = true;
                startTabDrag(press.tab, press.element, true);
                state.tabDrag.ghost = createTabGhost(press.element);
                // The strip goes on scrolling while the finger rests at its end.
                press.beat = setInterval(bind(() => { if (state.tabDrag) aimTabDrag(press.at[0], press.at[1]); }), TAB_DRAG_BEAT_MS);
            }
            press.at = [event.clientX, event.clientY];
            if (!state.tabDrag) return end();
            aimTabDrag(event.clientX, event.clientY);
            moveTabGhost(state.tabDrag, event.clientX, event.clientY);
        }));
        tabs.addEventListener('pointerup', bind(event => {
            const press = state.tabPress;
            if (!press || event.pointerId !== press.id) return;
            end();
            if (press.moved && state.tabDrag) {
                aimTabDrag(event.clientX, event.clientY);
                dropTabDrag();
            } else if (press.held && state.openTabs.includes(press.tab)) showTabContextMenu(state.openTabs.indexOf(press.tab), event);
        }));
        tabs.addEventListener('pointercancel', bind(event => { if (state.tabPress && event.pointerId === state.tabPress.id) cancel(); }));
        // The browser has its own answers to a long touch: a menu, and a click when it ends. That click would hit whatever
        // lies under the finger by then, the menu of the tab for example.
        const onEcho = bind(event => {
            if (state.tabPress) {
                if (event.type === 'contextmenu') stop(event);
            } else if (Date.now() - released < TAB_ECHO_MS && event.pointerType !== 'mouse') {
                stop(event);
                if (event.type === 'click') released = 0; // The next touch is a new one.
            }
        });
        ['contextmenu', 'click'].forEach(type => document.addEventListener(type, onEcho, true));
        const onKey = bind(event => {
            if (event.key !== 'Escape' || !(state.tabDrag || (state.tabPress && state.tabPress.held))) return;
            stop(event);
            cancel();
        });
        document.addEventListener('keydown', onKey, true);
        registerDisposer(() => {
            ['contextmenu', 'click'].forEach(type => document.removeEventListener(type, onEcho, true));
            document.removeEventListener('keydown', onKey, true);
            cancel();
        });
    }

    // The tab at the finger, above it so that it can be seen, with a second line for what would happen.
    function createTabGhost(element) {
        const ghost = document.createElement('div');
        ghost.className = 'cs-tab-ghost';
        ghost.setAttribute('aria-hidden', 'true');
        ghost.innerHTML = '<div></div><div class="cs-tab-ghost-aim" hidden></div>';
        ghost.firstChild.append(...Array.from(element.children).slice(0, 2).map(part => part.cloneNode(true)));
        studioRoot().append(ghost);
        return ghost;
    }

    function moveTabGhost({ ghost, aim }, x, y) {
        ghost.hidden = !!(aim && aim.place); // In the strip it would cover the line that shows the place.
        if (ghost.hidden) return;
        const home = studioRoot().getBoundingClientRect();
        const { offsetWidth: width, offsetHeight: height } = ghost;
        const left = Math.max(4, Math.min(x - home.left - width / 2, home.width - width - 4));
        const top = Math.max(4, y - home.top - height - 16);
        ghost.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    }
