    // A bar with a few buttons that floats at a place in the code: at a selection, or below a suggestion where there is no Tab key.
    //
    //   openFloatingBar(view, { className, label, items, place })   { element, update(), fill(items), close() }
    //       items   [{ id, label, icon, title, run, disabled }]; disabled is a reason
    //       place   ({ pane, bar }) => { left, top } | null, in the coordinates of the window. pane is what can be seen of the code,
    //               bar the size of the bar. null: there is no good place now, the bar waits out of sight
    //   visibleCode(view)                                           { left, top, right, bottom, width } of the code that can be seen
    //
    // The bar never takes the keyboard: a press on it leaves the caret, the selection and the keyboard of a phone where they are.
    // Its place is measured together with everything else in the editor, so it costs no layout of its own.

    function visibleCode(view) {
        const box = view.scrollDOM.getBoundingClientRect();
        const { scaleX, scaleY } = view;
        const code = view.contentDOM.getBoundingClientRect().left + view.scrollDOM.scrollLeft * scaleX;
        const right = box.left + (view.scrollDOM.clientWidth - minimapWidth(view)) * scaleX;
        // The keyboard of a phone lies over the page and does not make it smaller.
        const screen = window.visualViewport;
        const bottom = Math.min(box.top + view.scrollDOM.clientHeight * scaleY, screen ? screen.offsetTop + screen.height : Infinity);
        const left = Math.max(box.left, Math.min(code, right));
        return { left, top: box.top + stickyHeight(view) * scaleY, right, bottom, width: right - left };
    }

    function openFloatingBar(view, { className = '', label, items, place }) {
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
        const bar = {
            element,
            fill(list) {
                syncChildren(element, list.map(item => ({ key: item.id, item })), ({ item }) => {
                    const button = studioButton('cs-float-btn', () => { if (button.getAttribute('aria-disabled') !== 'true') button.csRun(); });
                    button.dataset.act = item.id;
                    button.tabIndex = -1; // The same is in the menu and in the search of commands.
                    if (item.icon) button.insertAdjacentHTML('beforeend', csIcon(item.icon, 15));
                    button.append(document.createElement('span'));
                    return button;
                }, (button, { item }) => {
                    button.csRun = bind(item.run);
                    setText(button.lastChild, item.label);
                    setAttribute(button, 'aria-label', item.label);
                    setAttribute(button, 'title', item.disabled || item.title || item.label);
                    setAttribute(button, 'aria-disabled', item.disabled ? 'true' : null);
                });
            },
            update() {
                view.requestMeasure({
                    key: element,
                    read: () => {
                        if (!element.isConnected) return null;
                        const box = view.dom.getBoundingClientRect();
                        const pane = visibleCode(view);
                        element.toggleAttribute('data-small', pane.width < 640 * view.scaleX);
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
            close: () => element.remove()
        };
        bar.fill(items);
        view.dom.append(element);
        bar.update();
        return bar;
    }
