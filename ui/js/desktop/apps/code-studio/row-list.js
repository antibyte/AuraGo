    // A list of rows that stays fast with thousands of entries and never loses the place: elements survive an update, and with
    // them focus, hover and open menus. All rows have the same height. Up to ROWS_IN_FLOW they simply stand below each other,
    // in longer lists only the rows near the window exist.
    //
    //   const list = createRowList(host, {
    //     scroller,                       the element that scrolls, host itself or one around it
    //     create(item) => element         a row with its role; tabindex and position come from the list
    //     update(element, item, { index })
    //     activate(item, event)           click or Enter on the row, not on a button in it
    //     menu(event, item)               context menu
    //     key(event, item, index)         other keys; answers true when it took the key
    //     leave(-1 | 1)                   the arrow keys went beyond the first or the last row
    //     emptied()                       the last row went while the keyboard was in the list
    //     end()                           the last rows are drawn: time to load more
    //     drawn(from, to)                 the rows that exist now, for a list that is read in pieces
    //     sticky(item)                    true for the head of a group, which stays visible above its rows (position: sticky)
    //     kind(item)                      rows of the same kind can be used again: update() then has to set everything that
    //                                     depends on the item, also what create() has written
    //     select: true                    several rows can be chosen: Ctrl and Shift with the mouse, Shift+arrows, Ctrl+A,
    //                                     Ctrl+arrows and Ctrl+Space for single ones
    //     select(items)                   the same, and decides what becomes of a choice: the rows of it that can be chosen, or
    //                                     null to leave everything as it was
    //     chosen()                        other rows are chosen now
    //     reuse: true                     update() makes any element show any item. In a long list the elements then stay while
    //                                     it is scrolled and only their texts change: a new element is slow in the desktop
    //     inFlow: 60                      from so many rows on only those near the window exist, instead of ROWS_IN_FLOW. For
    //                                     rows of many parts, with reuse
    //   })
    //   list.set(items)   items: { key, ... }     list.focus(index)     list.reveal(key)     list.refresh()     list.active     list.selection(item)
    //   list.chosen       the chosen rows, from the top     list.toggle(item)   for a menu: what a finger has instead of Ctrl
    //   list.set(items, { keep: true })   the row at the top edge stays where it is, whatever came or went above it
    //
    // Instead of an array, items can be something that never has all of its rows at once: { length, at(index), indexOf(key) }.
    //
    // Keys inside a row: Right goes to its buttons, Left and Escape back.

    const ROWS_IN_FLOW = 200;
    const ROW_BUTTONS = 'button:not(:disabled, [hidden])';

    function rowSource(items) {
        if (!Array.isArray(items)) return items;
        let places = null;
        return {
            length: items.length,
            at: index => items[index],
            indexOf(key) {
                if (!places) {
                    places = new Map();
                    items.forEach((item, index) => { if (!places.has(item.key)) places.set(item.key, index); });
                }
                return places.has(key) ? places.get(key) : -1;
            }
        };
    }

    function createRowList(host, options) {
        const instance = state;
        const model = window.CodeStudioSearchModel;
        const scroller = options.scroller || host;
        const selected = new Set();
        let items = [];
        let source = rowSource(items);
        let activeKey = null;
        let anchorKey = null;
        let rowHeight = 0;
        let frame = 0;

        const newRow = item => {
            const row = options.create(item);
            row.dataset.row = '';
            if (options.kind) row.csKind = options.kind(item);
            return row;
        };
        const indexOf = key => source.indexOf(key);
        const rowAt = index => {
            const item = source.at(index);
            return item && Array.from(host.children).find(row => row.dataset.key === item.key) || null;
        };
        const activeIndex = () => Math.max(0, indexOf(activeKey));
        const itemOf = target => {
            const row = target.closest && target.closest('[data-row]');
            const at = row && host.contains(row) ? indexOf(row.dataset.key) : -1;
            return at < 0 ? null : source.at(at);
        };

        // Where the list begins, measured from the top of the visible area, and how high that area is.
        function viewport() {
            const box = scroller.getBoundingClientRect();
            return { offset: scroller === host ? -host.scrollTop : host.getBoundingClientRect().top - box.top, height: scroller.clientHeight || 480 };
        }

        // The rows to draw. In a long list they stand in the flow below a padding; head and focus are the two rows that are
        // drawn although they lie outside: the head of the group that is scrolled through, and the row with the focus.
        function drawnRows() {
            const entry = (index, outside) => {
                const item = source.at(index);
                return { key: item.key, item, index, outside };
            };
            const between = (from, to) => Array.from({ length: to - from }, (_, step) => entry(from + step));
            const windowed = source.length > (options.inFlow || ROWS_IN_FLOW);
            host.classList.toggle('is-windowed', windowed);
            if (!windowed) {
                host.style.height = host.style.paddingTop = '';
                return between(0, source.length);
            }
            const height = rowHeight || 24;
            const place = viewport();
            const inWindow = offset => model.visibleRows({ count: source.length, rowHeight: height, height: place.height, offset });
            let { from, to } = inWindow(place.offset);
            if (options.reuse) {
                // As many as in the middle, so that none have to be made when the list leaves its end.
                const middle = inWindow(-source.length * height / 2);
                const most = middle.to - middle.from;
                to = Math.min(source.length, Math.max(to, from + most));
                from = Math.max(0, Math.min(from, to - most));
            }
            const rows = between(from, to);
            host.style.height = source.length * height + 'px';
            host.style.paddingTop = from * height + 'px';
            const active = activeIndex();
            if (host.contains(document.activeElement) && (active < from || active >= to)) rows.unshift(entry(active, 'focus'));
            // from is behind the last row for a moment when the list has become much shorter.
            if (options.sticky && rows.length && from < source.length && !options.sticky(source.at(from))) {
                let head = from - 1;
                while (head >= 0 && !options.sticky(source.at(head))) head -= 1;
                if (head === active && rows[0].outside) rows[0].outside = 'head';
                else if (head >= 0) rows.unshift(entry(head, 'head'));
            }
            return rows;
        }

        // For options.reuse. Puts the items into the elements that are there, one after the other. The element with the focus keeps its item: it
        // stands outside the flow, and the row below it leaves its place free.
        function refillRows(rows, update) {
            const elements = Array.from(host.children);
            const focused = elements.find(element => element.contains(document.activeElement));
            const held = focused && rows.find(row => row.key === focused.dataset.key);
            if (focused && !held) focused.remove();
            const free = elements.filter(element => element !== focused);
            const flow = rows.filter(row => row !== held && !row.outside);
            if (held) update(focused, { ...held, outside: 'focus' });
            flow.forEach((row, place) => {
                const element = free[place] || host.appendChild(newRow(row.item));
                element.dataset.key = row.key;
                element.style.marginTop = held && held.index === row.index - 1 && !held.outside ? rowHeight + 'px' : '';
                update(element, row);
            });
            free.slice(flow.length).forEach(element => element.remove());
        }

        // For options.kind. Making a row costs the browser many times what changing one does. Where the content changes under the window, as
        // with every key in a filter, a row that leaves becomes the one that comes in its place. No row has to move for it,
        // and the one with the focus is not touched.
        function takeOverRows(rows) {
            const wanted = new Set(rows.map(row => row.key));
            const kept = new Map(Array.from(host.children).filter(row => wanted.has(row.dataset.key)).map(row => [row.dataset.key, row]));
            const isFree = row => row && !wanted.has(row.dataset.key);
            let next = host.firstElementChild;
            rows.forEach(({ key, item }) => {
                if (kept.has(key)) {
                    next = kept.get(key).nextElementSibling;
                    return;
                }
                const kind = options.kind(item);
                let row = next;
                while (isFree(row) && (row.csKind !== kind || row.contains(document.activeElement))) row = row.nextElementSibling;
                if (!isFree(row)) return;
                next = row.nextElementSibling;
                row.dataset.key = key;
            });
        }

        function draw() {
            if (!isLiveInstance(instance)) return;
            runWithInstance(instance, () => {
                const rows = drawnRows();
                const windowed = host.classList.contains('is-windowed');
                const stop = activeIndex();
                const update = (row, { item, index, outside }) => {
                    setTabStop(row, index === stop);
                    row.style.top = outside === 'focus' ? index * rowHeight + 'px' : '';
                    setAttribute(row, 'data-outside', outside);
                    setAttribute(row, 'aria-rowindex', windowed ? index + 1 : null);
                    if (options.select) setAttribute(row, 'aria-selected', selected.has(item.key) ? 'true' : 'false');
                    options.update(row, item, { index });
                };
                if (options.reuse && windowed && rowHeight) refillRows(rows, update);
                else {
                    if (options.kind) takeOverRows(rows);
                    // Rows that go leave first. Then no other row has to move, and moving would take the focus from it.
                    const wanted = new Set(rows.map(row => row.key));
                    Array.from(host.children).forEach(row => {
                        if (options.reuse) row.style.marginTop = '';
                        if (!wanted.has(row.dataset.key)) row.remove();
                    });
                    syncChildren(host, rows, ({ item }) => newRow(item), update);
                }
                setAttribute(host, 'aria-rowcount', windowed ? source.length : null);
                const height = host.firstElementChild ? host.firstElementChild.offsetHeight : 0;
                if (height && height !== rowHeight) {
                    rowHeight = height;
                    if (windowed) {
                        draw();
                        return;
                    }
                }
                const last = rows.length ? rows[rows.length - 1].index : -1;
                if (options.drawn) options.drawn(rows.length ? (rows.find(row => !row.outside) || rows[0]).index : 0, last + 1);
                if (rows.length && last === source.length - 1 && options.end) options.end();
            });
        }

        function refresh() {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                draw();
            });
        }

        // The rows in sight with their distance from the top edge. None at the very top: there the newest rows are to be seen.
        function rowsInSight() {
            const { offset, height } = viewport();
            if (!rowHeight || offset >= 0) return [];
            const first = Math.floor(-offset / rowHeight);
            const last = Math.min(source.length, Math.ceil((height - offset) / rowHeight));
            return Array.from({ length: Math.max(0, last - first) }, (_, step) => ({ key: source.at(first + step).key, top: offset + (first + step) * rowHeight }));
        }

        // Scrolls so that the first of these rows that is still there has the distance it had.
        function holdRow(rows) {
            const row = rows.find(({ key }) => indexOf(key) >= 0);
            const away = row ? viewport().offset + indexOf(row.key) * rowHeight - row.top : 0;
            if (Math.abs(away) < 1) return;
            scroller.scrollTop += away;
            draw();
        }

        function set(next, { keep = false } = {}) {
            const had = host.contains(document.activeElement);
            const before = activeIndex();
            const sight = keep ? rowsInSight() : [];
            items = next;
            source = rowSource(next);
            if (indexOf(activeKey) < 0) activeKey = source.length ? source.at(Math.min(before, source.length - 1)).key : null;
            const chosen = selected.size;
            selected.forEach(key => { if (indexOf(key) < 0) selected.delete(key); });
            draw();
            if (selected.size !== chosen) tellChosen();
            holdRow(sight);
            if (!had || host.contains(document.activeElement)) return;
            if (source.length) focus(activeIndex());
            else if (options.emptied) runWithInstance(instance, options.emptied);
        }

        // Makes the row the one the keyboard starts from and brings it into sight. Returns its element.
        function show(index) {
            const at = Math.max(0, Math.min(source.length - 1, index));
            activeKey = source.at(at).key;
            if (host.classList.contains('is-windowed') && rowHeight) {
                const { offset, height } = viewport();
                const top = offset + at * rowHeight;
                const above = options.sticky && !options.sticky(source.at(at)) ? rowHeight : 0;
                if (top < above) scroller.scrollTop += top - above;
                else if (top + rowHeight > height) scroller.scrollTop += top + rowHeight - height;
            }
            draw();
            const row = rowAt(at);
            // The scroller keeps room for a sticky head with scroll-padding-top.
            if (row && !host.classList.contains('is-windowed')) row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            return row;
        }

        function focus(index) {
            const row = source.length ? show(index) : null;
            if (row) row.focus({ preventScroll: true });
            return !!row;
        }

        function tellChosen() { if (options.chosen) runWithInstance(instance, options.chosen); }

        // In the order of the list, whatever was chosen first.
        function chosenRows() { return Array.from(selected, indexOf).filter(index => index >= 0).sort((a, b) => a - b).map(index => source.at(index)); }

        function chooseRows(rows) {
            const taken = typeof options.select === 'function' ? options.select(rows) : rows;
            if (!taken) return;
            selected.clear();
            taken.forEach(item => selected.add(item.key));
            tellChosen();
        }

        function choose(from, to) {
            const first = Math.min(from, to);
            chooseRows(Array.from({ length: Math.abs(to - from) + 1 }, (_, step) => source.at(first + step)));
        }

        function toggle(item) {
            chooseRows(selected.has(item.key) ? chosenRows().filter(row => row.key !== item.key) : [...chosenRows(), item]);
            anchorKey = item.key;
            draw();
        }

        function chooseNone() {
            if (!selected.size) return;
            selected.clear();
            tellChosen();
        }

        function onClick(event) {
            const item = itemOf(event.target);
            if (!item || event.target.closest('button, a, input')) return;
            activeKey = item.key;
            if (options.select && (event.ctrlKey || event.metaKey)) {
                toggle(item);
                return;
            }
            if (options.select && event.shiftKey) {
                choose(Math.max(0, indexOf(anchorKey)), indexOf(item.key));
                draw();
                return;
            }
            if (options.select) {
                anchorKey = item.key;
                choose(indexOf(item.key), indexOf(item.key));
            }
            draw();
            options.activate(item, event);
        }

        function onKey(event) {
            const item = itemOf(event.target);
            if (!item || event.isComposing) return;
            const row = event.target.closest('[data-row]');
            const at = indexOf(item.key);
            const inside = event.target !== row;
            const buttons = Array.from(row.querySelectorAll(ROW_BUTTONS));
            const taken = () => { event.preventDefault(); event.stopPropagation(); };
            if (inside && (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Escape')) {
                const next = buttons.indexOf(event.target) + (event.key === 'ArrowRight' ? 1 : -1);
                taken();
                if (event.key === 'Escape' || next < 0) row.focus();
                else if (buttons[next]) buttons[next].focus();
                return;
            }
            if (inside && (event.key === 'Enter' || event.key === ' ')) return;
            if (options.key && options.key(event, item, at)) {
                taken();
                return;
            }
            if (event.altKey) return;
            if (options.select && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
                taken();
                choose(0, source.length - 1);
                draw();
                return;
            }
            const alone = event.ctrlKey || event.metaKey; // the keyboard goes on and leaves what is chosen
            if (options.select && alone && event.key === ' ') {
                taken();
                toggle(item);
                return;
            }
            if (alone && !(options.select && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) return;
            if (event.key === 'Enter') {
                taken();
                options.activate(item, event);
                return;
            }
            if (event.key === 'ArrowRight' && buttons.length) {
                taken();
                buttons[0].focus();
                return;
            }
            const page = Math.max(1, Math.floor(scroller.clientHeight / (rowHeight || 24)) - 1);
            const next = model.nextRow(event.key, at, source.length, page);
            if (next === null) return;
            taken();
            if (next < 0 || next >= source.length) {
                if (options.leave) options.leave(next < 0 ? -1 : 1);
                return;
            }
            if (options.select && event.shiftKey) {
                if (indexOf(anchorKey) < 0 || !selected.size) anchorKey = item.key;
                choose(indexOf(anchorKey), next);
            } else if (selected.size > 1 && !alone) chooseNone();
            focus(next);
        }

        host.addEventListener('click', bind(onClick));
        host.addEventListener('keydown', bind(onKey));
        host.addEventListener('focusin', bind(event => {
            const item = itemOf(event.target);
            if (!item || item.key === activeKey) return;
            activeKey = item.key;
            Array.from(host.children).forEach(row => setTabStop(row, row.dataset.key === activeKey));
        }));
        if (options.menu) {
            host.addEventListener('contextmenu', bind(event => {
                const item = itemOf(event.target);
                if (!item) return;
                event.preventDefault();
                event.stopPropagation();
                activeKey = item.key;
                options.menu(event, item);
            }));
        }
        const onScroll = () => { if (source.length > ROWS_IN_FLOW || options.end) refresh(); };
        const sizes = new ResizeObserver(refresh);
        scroller.addEventListener('scroll', onScroll, { passive: true });
        sizes.observe(scroller);

        return {
            set, focus, refresh,
            reveal: key => { if (indexOf(key) >= 0) show(indexOf(key)); },
            get items() { return items; },
            get active() { return activeIndex(); },
            get chosen() { return chosenRows(); },
            // The chosen rows when the row belongs to them, else the row alone.
            selection: item => (selected.has(item.key) ? chosenRows() : [item]),
            clearSelection() { chooseNone(); draw(); },
            isChosen: item => selected.has(item.key),
            toggle,
            dispose() {
                cancelAnimationFrame(frame);
                sizes.disconnect();
                scroller.removeEventListener('scroll', onScroll);
            }
        };
    }

    // A long name is cut in the middle: its end tells the files apart. Drawn by .cs-cut-name.
    function fileNameHTML(name) {
        const chars = Array.from(name);
        const tail = 12;
        if (chars.length <= tail + 10) return esc(name);
        return `<span class="cs-cut-name"><span>${esc(chars.slice(0, -tail).join(''))}</span><span>${esc(chars.slice(-tail).join(''))}</span></span>`;
    }

    function drawFileName(element, name) {
        if (element.csName === name) return;
        element.csName = name;
        element.innerHTML = fileNameHTML(name);
    }
