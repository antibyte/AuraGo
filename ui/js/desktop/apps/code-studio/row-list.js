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
    //     sticky(item)                    true for the head of a group, which stays visible above its rows (position: sticky)
    //     kind(item)                      rows of the same kind can be used again: update() then has to set everything that
    //                                     depends on the item, also what create() has written
    //     select: true                    several rows can be chosen with Ctrl, Shift and Ctrl+A
    //   })
    //   list.set(items)   items: { key, ... }     list.focus(index)     list.reveal(key)     list.refresh()     list.active     list.selection(item)
    //
    // Keys inside a row: Right goes to its buttons, Left and Escape back.

    const ROWS_IN_FLOW = 200;
    const ROW_BUTTONS = 'button:not(:disabled, [hidden])';

    function createRowList(host, options) {
        const instance = state;
        const model = window.CodeStudioSearchModel;
        const scroller = options.scroller || host;
        const selected = new Set();
        let items = [];
        let activeKey = null;
        let anchorKey = null;
        let rowHeight = 0;
        let frame = 0;

        const indexOf = key => items.findIndex(item => item.key === key);
        const rowAt = index => Array.from(host.children).find(row => row.dataset.key === (items[index] && items[index].key)) || null;
        const activeIndex = () => Math.max(0, indexOf(activeKey));
        const itemOf = target => {
            const row = target.closest && target.closest('[data-row]');
            return row && host.contains(row) ? items[indexOf(row.dataset.key)] : null;
        };

        // Where the list begins, measured from the top of the visible area, and how high that area is.
        function viewport() {
            const box = scroller.getBoundingClientRect();
            return { offset: scroller === host ? -host.scrollTop : host.getBoundingClientRect().top - box.top, height: scroller.clientHeight || 480 };
        }

        // The rows to draw. In a long list they stand in the flow below a padding; head and focus are the two rows that are
        // drawn although they lie outside: the head of the group that is scrolled through, and the row with the focus.
        function drawnRows() {
            const all = items.map((item, index) => ({ key: item.key, item, index }));
            const windowed = items.length > ROWS_IN_FLOW;
            host.classList.toggle('is-windowed', windowed);
            if (!windowed) {
                host.style.height = host.style.paddingTop = '';
                return all;
            }
            const height = rowHeight || 24;
            const { from, to } = model.visibleRows({ count: items.length, rowHeight: height, ...viewport() });
            const rows = all.slice(from, to);
            host.style.height = items.length * height + 'px';
            host.style.paddingTop = from * height + 'px';
            const active = activeIndex();
            if (host.contains(document.activeElement) && (active < from || active >= to)) rows.unshift({ ...all[active], outside: 'focus' });
            // from is behind the last row for a moment when the list has become much shorter.
            if (options.sticky && rows.length && from < items.length && !options.sticky(items[from])) {
                let head = from - 1;
                while (head >= 0 && !options.sticky(items[head])) head -= 1;
                if (head === active && rows[0].outside) rows[0].outside = 'head';
                else if (head >= 0) rows.unshift({ ...all[head], outside: 'head' });
            }
            return rows;
        }

        // Making a row costs the browser many times what changing one does. Where the content changes under the window, as
        // with every key in a filter, a row that leaves becomes the one that comes in its place. No row has to move for it,
        // and the one with the focus is not touched.
        function reuseRows(rows) {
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
                if (options.kind) reuseRows(rows);
                // Rows that go leave first. Then no other row has to move, and moving would take the focus from it.
                const wanted = new Set(rows.map(row => row.key));
                Array.from(host.children).forEach(row => { if (!wanted.has(row.dataset.key)) row.remove(); });
                syncChildren(host, rows, ({ item }) => {
                    const row = options.create(item);
                    row.dataset.row = '';
                    if (options.kind) row.csKind = options.kind(item);
                    return row;
                }, (row, { item, index, outside }) => {
                    setTabStop(row, index === stop);
                    row.style.top = outside === 'focus' ? index * rowHeight + 'px' : '';
                    setAttribute(row, 'data-outside', outside);
                    setAttribute(row, 'aria-rowindex', windowed ? index + 1 : null);
                    if (options.select) setAttribute(row, 'aria-selected', selected.has(item.key) ? 'true' : 'false');
                    options.update(row, item, { index });
                });
                setAttribute(host, 'aria-rowcount', windowed ? items.length : null);
                const height = host.firstElementChild ? host.firstElementChild.offsetHeight : 0;
                if (height && height !== rowHeight) {
                    rowHeight = height;
                    if (windowed) draw();
                } else if (rows.length && rows[rows.length - 1].index === items.length - 1 && options.end) options.end();
            });
        }

        function refresh() {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                draw();
            });
        }

        function set(next) {
            const had = host.contains(document.activeElement);
            const before = activeIndex();
            items = next;
            if (indexOf(activeKey) < 0) activeKey = items.length ? items[Math.min(before, items.length - 1)].key : null;
            const keys = new Set(items.map(item => item.key));
            selected.forEach(key => { if (!keys.has(key)) selected.delete(key); });
            draw();
            if (!had || host.contains(document.activeElement)) return;
            if (items.length) focus(activeIndex());
            else if (options.emptied) runWithInstance(instance, options.emptied);
        }

        // Makes the row the one the keyboard starts from and brings it into sight. Returns its element.
        function show(index) {
            const at = Math.max(0, Math.min(items.length - 1, index));
            activeKey = items[at].key;
            if (host.classList.contains('is-windowed') && rowHeight) {
                const { offset, height } = viewport();
                const top = offset + at * rowHeight;
                const above = options.sticky && !options.sticky(items[at]) ? rowHeight : 0;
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
            const row = items.length ? show(index) : null;
            if (row) row.focus({ preventScroll: true });
            return !!row;
        }

        function choose(from, to) {
            selected.clear();
            items.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(item => selected.add(item.key));
        }

        function onClick(event) {
            const item = itemOf(event.target);
            if (!item || event.target.closest('button, a, input')) return;
            activeKey = item.key;
            if (options.select && (event.ctrlKey || event.metaKey)) {
                if (!selected.delete(item.key)) selected.add(item.key);
                anchorKey = item.key;
                draw();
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
                choose(0, items.length - 1);
                draw();
                return;
            }
            if (event.ctrlKey || event.metaKey) return;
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
            const next = model.nextRow(event.key, at, items.length, page);
            if (next === null) return;
            taken();
            if (next < 0 || next >= items.length) {
                if (options.leave) options.leave(next < 0 ? -1 : 1);
                return;
            }
            if (options.select && event.shiftKey) {
                if (indexOf(anchorKey) < 0 || !selected.size) anchorKey = item.key;
                choose(indexOf(anchorKey), next);
            } else if (selected.size > 1) selected.clear();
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
        const onScroll = () => { if (items.length > ROWS_IN_FLOW || options.end) refresh(); };
        const sizes = new ResizeObserver(refresh);
        scroller.addEventListener('scroll', onScroll, { passive: true });
        sizes.observe(scroller);

        return {
            set, focus, refresh,
            reveal: key => { if (indexOf(key) >= 0) show(indexOf(key)); },
            get items() { return items; },
            get active() { return activeIndex(); },
            // The chosen rows when the row belongs to them, else the row alone.
            selection: item => (selected.has(item.key) ? items.filter(entry => selected.has(entry.key)) : [item]),
            clearSelection() { selected.clear(); draw(); },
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
