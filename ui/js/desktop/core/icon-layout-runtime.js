    // Where the desktop icons go: the grid, the strip the taskbar or dock takes from it, and the place of each icon.

    const DESKTOP_ICON_ORIGIN = 18;
    const DESKTOP_ICON_CELL_W = 92;
    const DESKTOP_ICON_CELL_H = 104;
    const DESKTOP_ICON_W = 92;
    const DESKTOP_ICON_H = 88;
    const DESKTOP_ICON_GAP = 8;

    // The strip at the bottom of the workspace that the bar covers, in workspace coordinates. The bar is measured;
    // a skin names what its picture adds: --vd-icon-overhang is how far it rises above the bar's box,
    // --vd-icon-bar-inset the free room at each side of a dock at its widest. Both are fixed on purpose: a dock that
    // grows with its apps or folds up must not move the icons.
    function desktopIconBarArea() {
        const workspace = $('vd-workspace');
        const taskbar = document.querySelector('.vd-taskbar');
        if (!workspace || !taskbar || !taskbar.offsetHeight) return null;
        const style = getComputedStyle(document.body);
        const px = name => parseFloat(style.getPropertyValue(name)) || 0;
        const apps = $('vd-taskbar-apps');
        const inset = px('--vd-icon-bar-inset');
        return {
            left: inset ? inset : -Infinity,
            right: inset ? workspace.clientWidth - inset : Infinity,
            top: taskbar.offsetTop - workspace.offsetTop + Math.min(-px('--vd-icon-overhang'), apps ? apps.offsetTop : 0)
        };
    }

    // The lowest place an icon may end at this column of the workspace.
    function desktopIconFloor(left, height, bar) {
        const under = bar && left + DESKTOP_ICON_W > bar.left && left < bar.right;
        return under ? Math.min(height, bar.top) : height;
    }

    function desktopIconGridMetrics() {
        const workspace = $('vd-workspace');
        const width = (workspace && workspace.clientWidth) || window.innerWidth || 920;
        const height = (workspace && workspace.clientHeight) || window.innerHeight || 520;
        const originX = DESKTOP_ICON_ORIGIN;
        const originY = DESKTOP_ICON_ORIGIN;
        const cellW = DESKTOP_ICON_CELL_W;
        const cellH = DESKTOP_ICON_CELL_H;
        const maxX = Math.max(originX, width - DESKTOP_ICON_W - DESKTOP_ICON_GAP);
        const bar = desktopIconBarArea();
        return {
            originX,
            originY,
            cellW,
            cellH,
            height,
            bar,
            columns: Math.max(1, Math.floor((maxX - originX) / cellW) + 1),
            rows: col => {
                const room = desktopIconFloor(originX + col * cellW, height, bar) - DESKTOP_ICON_GAP - DESKTOP_ICON_H - originY;
                return Math.max(1, Math.floor(room / cellH) + 1);
            }
        };
    }

    // Cells fill column by column. A column beside a dock holds more rows than one above it.
    function desktopIconGridCell(index, metrics) {
        let col = 0;
        let row = index;
        for (let rows = metrics.rows(col); row >= rows; rows = metrics.rows(col)) {
            row -= rows;
            col++;
        }
        return { col, row };
    }

    function desktopIconGridCellKey(col, row) {
        return col + ':' + row;
    }

    function desktopIconGridCellPoint(cell, metrics) {
        return { x: metrics.originX + cell.col * metrics.cellW, y: metrics.originY + cell.row * metrics.cellH };
    }

    function desktopIconGridPosition(index) {
        const metrics = desktopIconGridMetrics();
        const point = desktopIconGridCellPoint(desktopIconGridCell(index, metrics), metrics);
        return clampDesktopIconPosition(point.x, point.y);
    }

    function desktopIconGridCellFromPosition(left, top, metrics = desktopIconGridMetrics()) {
        const col = Math.max(0, Math.min(metrics.columns - 1, Math.round((left - metrics.originX) / metrics.cellW)));
        return { col, row: Math.max(0, Math.min(metrics.rows(col) - 1, Math.round((top - metrics.originY) / metrics.cellH))) };
    }

    function desktopIconGridUsedCells(excludedIds) {
        const excluded = excludedIds || new Set();
        const metrics = desktopIconGridMetrics();
        const used = new Set();
        document.querySelectorAll('.vd-icon[data-id]').forEach(icon => {
            const id = icon.dataset.id || '';
            if (excluded.has(id)) return;
            const left = parseInt(icon.style.left, 10) || 0;
            const top = parseInt(icon.style.top, 10) || 0;
            const cell = desktopIconGridCellFromPosition(left, top, metrics);
            used.add(desktopIconGridCellKey(cell.col, cell.row));
        });
        return used;
    }

    function desktopIconGridNearestFreePosition(left, top, usedCells) {
        const metrics = desktopIconGridMetrics();
        const used = usedCells || new Set();
        let best = null;
        let bestDistance = Infinity;
        for (let col = 0; col < metrics.columns; col++) {
            const rows = metrics.rows(col);
            for (let row = 0; row < rows; row++) {
                const key = desktopIconGridCellKey(col, row);
                if (used.has(key)) continue;
                const pos = desktopIconGridCellPoint({ col, row }, metrics);
                const distance = Math.hypot(pos.x - left, pos.y - top);
                if (distance < bestDistance) {
                    best = { key, pos };
                    bestDistance = distance;
                }
            }
        }
        if (!best) return clampDesktopIconPosition(left, top);
        used.add(best.key);
        return best.pos;
    }

    // The place of every icon for this render, by icon id. A place the user chose stays. Only an icon the bar or the
    // lower edge would hide is shown in the nearest free cell; its saved place is kept for a larger window. An icon
    // without a saved place takes the cell of its turn, or the nearest free one when a chosen place is already there.
    function desktopIconLayout(items, positions) {
        const metrics = desktopIconGridMetrics();
        const shown = {};
        const used = new Set();
        const displaced = [];
        items.forEach(item => {
            const saved = positions[item.id];
            if (!saved) return;
            const x = Number(saved.x) || DESKTOP_ICON_ORIGIN;
            const y = Number(saved.y) || DESKTOP_ICON_ORIGIN;
            if (y + DESKTOP_ICON_H > desktopIconFloor(x, metrics.height, metrics.bar)) {
                displaced.push({ id: item.id, x, y });
                return;
            }
            const cell = desktopIconGridCellFromPosition(x, y, metrics);
            used.add(desktopIconGridCellKey(cell.col, cell.row));
            shown[item.id] = { x, y };
        });
        items.forEach((item, index) => {
            if (positions[item.id]) return;
            const cell = desktopIconGridCell(index, metrics);
            const key = desktopIconGridCellKey(cell.col, cell.row);
            const point = desktopIconGridCellPoint(cell, metrics);
            if (used.has(key)) {
                displaced.push({ id: item.id, x: point.x, y: point.y });
                return;
            }
            used.add(key);
            shown[item.id] = point;
        });
        displaced.forEach(item => { shown[item.id] = desktopIconGridNearestFreePosition(item.x, item.y, used); });
        return shown;
    }

    function arrangeDesktopIconsToGrid() {
        document.querySelectorAll('.vd-icon[data-id]').forEach((icon, index) => {
            const pos = desktopIconGridPosition(index);
            icon.style.left = pos.x + 'px';
            icon.style.top = pos.y + 'px';
            saveIconPosition(icon.dataset.id, pos.x, pos.y);
        });
    }

    function clampDesktopIconPosition(left, top) {
        const pos = clampToWorkspace(left, top, DESKTOP_ICON_W, DESKTOP_ICON_H);
        const workspace = $('vd-workspace');
        const height = (workspace && workspace.clientHeight) || window.innerHeight;
        const floor = desktopIconFloor(pos.x, height, desktopIconBarArea());
        pos.y = Math.max(DESKTOP_ICON_GAP, Math.min(pos.y, floor - DESKTOP_ICON_H - DESKTOP_ICON_GAP));
        return pos;
    }

    // Scrolling and size changes come in bursts; one render per frame is enough.
    function scheduleDesktopIconRender() {
        if (state._iconRenderFrame) return;
        state._iconRenderFrame = requestAnimationFrame(() => {
            state._iconRenderFrame = 0;
            if (state.bootstrap) renderIcons();
        });
    }
