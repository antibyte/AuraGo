    // The calculations behind popovers and menus: position, entries, keyboard steps and the pointer path to a submenu.
    // Nothing here needs a document (overlays.test.cjs). overlays.js uses them.

    const OVERLAY_MARGIN = 8;
    const OVERLAY_MIN_ROOM = 120;

    // Where an overlay goes: it flips when the other side has more room, moves along its side to stay in the viewport and
    // gets a maximum height. A point may be covered, so a long context menu moves up instead of being cut.
    function placeOverlay(anchor, size, viewport, options = {}) {
        const [wanted, align = 'center'] = String(options.placement || 'bottom-start').split('-');
        const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }[wanted];
        const gap = options.gap ?? 6;
        const area = {
            left: viewport.left + OVERLAY_MARGIN, top: viewport.top + OVERLAY_MARGIN,
            right: viewport.left + viewport.width - OVERLAY_MARGIN, bottom: viewport.top + viewport.height - OVERLAY_MARGIN
        };
        const room = {
            top: anchor.top - gap - area.top, bottom: area.bottom - anchor.bottom - gap,
            left: anchor.left - gap - area.left, right: area.right - anchor.right - gap
        };
        const vertical = wanted === 'top' || wanted === 'bottom';
        const full = Math.max(0, Math.floor(area.bottom - area.top));
        const natural = Math.min(size.height, options.maxHeight || Infinity);
        const need = vertical ? natural : size.width;
        const side = need <= room[wanted] || room[wanted] >= room[opposite] ? wanted : opposite;
        const isPoint = anchor.right - anchor.left < 1 && anchor.bottom - anchor.top < 1;
        const covers = need > room[side] && (isPoint || room[side] < OVERLAY_MIN_ROOM);
        const maxHeight = Math.min(vertical && !covers ? Math.floor(room[side]) : full, options.maxHeight || Infinity);
        const height = Math.min(natural, maxHeight);
        const width = Math.min(size.width, area.right - area.left);
        const along = (start, end, length) => align === 'start' ? start : align === 'end' ? end - length : (start + end - length) / 2;
        const left = vertical ? along(anchor.left, anchor.right, width) : side === 'right' ? anchor.right + gap : anchor.left - gap - width;
        const top = vertical ? (side === 'bottom' ? anchor.bottom + gap : anchor.top - gap - height) : along(anchor.top, anchor.bottom, height) - (options.lift || 0);
        const inside = (value, low, high) => Math.round(Math.max(low, Math.min(value, high)));
        return { side, maxHeight, left: inside(left, area.left, area.right - width), top: inside(top, area.top, area.bottom - height) };
    }

    // The entries of a menu: hidden items are gone, functions are read, separators and headers never stand alone.
    function menuEntries(items) {
        const read = value => typeof value === 'function' ? value() : value;
        const entries = [];
        for (const item of read(items) || []) {
            if (!item || read(item.hidden) || (item.when !== undefined && !read(item.when))) continue;
            const checkable = item.type === 'radio' || item.type === 'checkbox' || item.checked !== undefined;
            const type = item.separator ? 'separator' : item.header !== undefined ? 'header' : item.type === 'separator' || item.type === 'header' || item.type === 'radio' ? item.type : checkable ? 'checkbox' : 'item';
            const before = entries[entries.length - 1];
            if (type === 'separator' && (!before || before.type === 'separator')) continue;
            if (before && before.type === 'header' && (type === 'header' || type === 'separator')) entries.pop();
            const disabled = !!read(item.disabled);
            const reason = disabled ? String(read(item.reason ?? item.disabledHint) || '') : '';
            entries.push({
                item, type, disabled, reason,
                label: String(read(item.header ?? item.label) ?? ''),
                icon: read(item.icon) || '', badge: read(item.badge) || '',
                hint: String(read(item.hint) || ''), detail: String(read(item.detail) || ''), shortcut: String(read(item.shortcut) || ''),
                items: item.items || item.children || null, checked: !!read(item.checked),
                tone: read(item.tone) || (item.danger ? 'danger' : ''),
                // A disabled item can be reached by keyboard when it has a reason to tell.
                stop: type !== 'separator' && type !== 'header' && (!disabled || !!reason)
            });
        }
        while (entries.length && ['separator', 'header'].includes(entries[entries.length - 1].type)) entries.pop();
        return entries;
    }

    function menuTarget(entries, current, key) {
        const stops = entries.flatMap((entry, index) => entry.stop ? [index] : []);
        if (!stops.length) return -1;
        const last = stops.length - 1;
        const at = stops.indexOf(current);
        if (key === 'Home') return stops[0];
        if (key === 'End') return stops[last];
        if (key === 'PageDown') return stops[Math.min(last, Math.max(at, 0) + 10)];
        if (key === 'PageUp') return stops[Math.max(0, at - 10)];
        if (key === 'ArrowUp') return stops[at <= 0 ? last : at - 1];
        return stops[(at + 1) % stops.length];
    }

    // Type-ahead. The same letter again goes to the next match, a longer text narrows the current one.
    function menuTypeahead(entries, current, typed) {
        const text = typed.toLocaleLowerCase();
        const repeated = [...text].every(letter => letter === text[0]);
        const wanted = repeated ? text[0] : text;
        const start = repeated ? current + 1 : Math.max(current, 0);
        for (let step = 0; step < entries.length; step++) {
            const index = (start + step) % entries.length;
            if (entries[index].stop && entries[index].label.toLocaleLowerCase().startsWith(wanted)) return index;
        }
        return -1;
    }

    // True while the pointer is inside the triangle between the place where it left the item and the open submenu.
    // Crossing other items on that way does not close the submenu.
    function headsForSubmenu(from, to, submenu) {
        const edge = submenu.left >= from.x ? submenu.left : submenu.right;
        if (edge === from.x) return false;
        const way = (to.x - from.x) / (edge - from.x);
        if (way < 0 || way > 1) return false;
        return to.y >= from.y + (submenu.top - from.y) * way - 3 && to.y <= from.y + (submenu.bottom - from.y) * way + 3;
    }
