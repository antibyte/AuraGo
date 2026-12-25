    // A bar with a few buttons that floats at a place in the code: at a selection, or below a suggestion where there is no Tab key.
    //
    //   openFloatingBar(view, { className, label, items, wide, place })   { element, update(), hide(), close() }
    //       items   [{ id, label, icon, title, tone, run }]
    //       wide    it may also stand over the line numbers
    //       place   ({ pane, bar }) => { left, top } | null, in the coordinates of the window. pane is what can be seen of the code,
    //               bar the size of the bar. null: there is no good place now, the bar waits out of sight
    //   visibleCode(view, wide)                                 { left, top, right, bottom, width } of the code that can be seen
    //
    // The bar never takes the keyboard: a press on it leaves the caret, the selection and the keyboard of a phone where they are.
    // Its place is measured together with everything else in the editor, so it costs no layout of its own.

    function visibleCode(view, wide = false) {
        const box = view.scrollDOM.getBoundingClientRect();
        const { scaleX, scaleY } = view;
        const code = view.contentDOM.getBoundingClientRect().left + view.scrollDOM.scrollLeft * scaleX;
        const right = box.left + (view.scrollDOM.clientWidth - minimapWidth(view)) * scaleX;
        // The keyboard of a phone lies over the page and does not make it smaller.
        const screen = window.visualViewport;
        const bottom = Math.min(box.top + view.scrollDOM.clientHeight * scaleY, screen ? screen.offsetTop + screen.height : Infinity);
        const left = wide ? box.left : Math.max(box.left, Math.min(code, right));
        return { left, top: box.top + stickyHeight(view) * scaleY, right, bottom, width: right - left };
    }

    function openFloatingBar(view, { className = '', label, items, wide = false, place }) {
        const element = document.createElement('div');
        element.className = `cs-float ${className}`.trim();
        element.setAttribute('role', 'toolbar');
        element.setAttribute('aria-label', label);
        element.dataset.away = '';
        const find = bind(place);
        ['pointerdown', 'mousedown'].forEach(name => element.addEventListener(name, event => event.preventDefault()));
        element.addEventListener('contextmenu', event => {
            event.preventDefault();
            event.stopPropagation();
        });
        items.forEach(({ id, label: text, icon, title, tone, run }) => {
            const button = studioButton('cs-float-btn', run);
            button.dataset.act = id;
            button.tabIndex = -1; // The same is in the menu and in the search of commands.
            button.title = title || text;
            button.setAttribute('aria-label', text);
            if (tone) button.dataset.csTone = tone;
            if (icon) button.innerHTML = csIcon(icon, 15);
            button.append(Object.assign(document.createElement('span'), { textContent: text }));
            element.append(button);
        });
        const bar = {
            element,
            update() {
                view.requestMeasure({
                    key: element,
                    read: () => {
                        if (!element.isConnected) return null;
                        const box = view.dom.getBoundingClientRect();
                        const pane = visibleCode(view, wide);
                        element.toggleAttribute('data-small', pane.width < 640 * view.scaleX);
                        element.style.maxWidth = Math.floor(pane.width / view.scaleX) + 'px';
                        const spot = find({ pane, bar: element.getBoundingClientRect() });
                        return spot && { left: (spot.left - box.left) / view.scaleX, top: (spot.top - box.top) / view.scaleY };
                    },
                    write: spot => {
                        element.toggleAttribute('data-away', !spot);
                        if (!spot) return;
                        element.style.left = Math.round(spot.left) + 'px';
                        element.style.top = Math.round(spot.top) + 'px';
                    }
                });
            },
            hide: () => { element.dataset.away = ''; },
            close: () => element.remove()
        };
        view.dom.append(element);
        bar.update();
        return bar;
    }
