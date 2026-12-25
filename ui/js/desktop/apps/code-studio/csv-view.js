    // The table beside a CSV or TSV text. Only the cells near the window exist as elements, so a file with a million rows
    // scrolls like a short one; reading and sorting it happens in slices. What a cell holds is shown as text and nothing else.
    // The rules are in csv-model.js. Sorting changes only the view, never the file.

    const TABLE_ROW = 26;
    const TABLE_TALLEST = 15e6; // Browsers end their pages at about twice this height.
    const TABLE_SLICE_MS = 9;
    const TABLE_LETTERS = 400;  // of a cell; the whole text is in its tooltip and in the file
    const TABLE_SEPARATORS = { ',': () => tr('codeStudio.tableComma', 'Comma'), ';': () => tr('codeStudio.tableSemicolon', 'Semicolon'), '\t': () => tr('codeStudio.tableTab', 'Tab'), '|': () => tr('codeStudio.tableBar', 'Vertical bar') };

    registerBesideView('table', page => {
        const { target, body, tab } = page;
        const model = window.CodeStudioCsvModel;
        // Kept on the tab: what somebody chose for this file.
        const choice = tab.table || (tab.table = { head: null, separator: '', sort: null, widths: {} });
        const note = document.createElement('div');
        note.className = 'cs-viewer-strip';
        note.hidden = true;
        const grid = document.createElement('div');
        grid.className = 'cs-table';
        grid.tabIndex = 0;
        grid.dataset.viewFocus = '';
        grid.dataset.viewScroll = '';
        grid.setAttribute('role', 'grid');
        grid.setAttribute('aria-label', besideTitle(tab.path));
        grid.innerHTML = '<div class="cs-table-size"></div><div class="cs-table-head" role="row"></div><div class="cs-table-rows" role="presentation"></div>';
        const [sizer, head, rows] = grid.children;
        const probe = document.createElement('span');
        probe.className = 'cs-table-probe';
        probe.textContent = '0'.repeat(50);
        body.classList.add('is-table');
        grid.append(probe);
        body.append(note, grid);
        const cellId = `cs-table-cell-${Math.random().toString(36).slice(2)}`;

        let table = null, from = 0, order = null, columns = [], hasHead = false;
        let letter = 7, active = { row: 0, column: 0 }, textRow = -1;
        let job = 0, timer = 0, frame = 0;
        const locale = document.documentElement.lang || undefined;
        const count = () => (table ? table.count - from - (hasHead ? 1 : 0) : 0);
        const firstData = () => from + (hasHead ? 1 : 0);
        const fileRow = index => (order ? order[index] : firstData() + index);
        const indexOfRow = row => (order ? order.indexOf(row) : row - firstData());

        // Does work in slices; a new job ends the one before.
        const inSlices = (work, done) => {
            const mine = job += 1;
            clearTimeout(timer);
            const step = bindInstance(target, () => {
                if (mine !== job) return;
                if (work.read(() => performance.now(), performance.now() + TABLE_SLICE_MS)) {
                    grid.removeAttribute('aria-busy');
                    done();
                } else {
                    grid.setAttribute('aria-busy', 'true');
                    timer = setTimeout(step, 0);
                }
            });
            step();
        };

        /* ---- Layout ---- */

        const NUMBERS = 54;
        const placeColumns = () => {
            let left = Math.max(NUMBERS, String(table.lines[table.count - 1] + 1).length * letter + 22);
            const first = left;
            columns.forEach((column, index) => {
                const name = headText(index);
                column.left = left;
                column.width = choice.widths[index] || Math.round(Math.min(46, Math.max(5, column.letters, Math.min(28, name.length + 2))) * letter + 20);
                left += column.width;
            });
            grid.style.setProperty('--cs-table-width', left + 'px');
            grid.style.setProperty('--cs-table-numbers', first + 'px');
        };
        const headText = index => (hasHead ? (model.cellsOf(table, from)[index] || '').trim() : '') || model.columnName(index);
        const tall = () => Math.min(TABLE_TALLEST, count() * TABLE_ROW);
        const room = () => Math.max(TABLE_ROW, grid.clientHeight - TABLE_ROW);
        // The first row in sight, which can be a part of one. In a very long table the bar moves faster than its rows.
        const topRow = () => {
            const real = count() * TABLE_ROW;
            if (real === tall()) return grid.scrollTop / TABLE_ROW;
            return grid.scrollTop / Math.max(1, tall() - room()) * (count() - room() / TABLE_ROW);
        };
        const scrollToRow = top => {
            const real = count() * TABLE_ROW;
            grid.scrollTop = real === tall() ? top * TABLE_ROW : top / Math.max(1, count() - room() / TABLE_ROW) * (tall() - room());
        };

        const newCell = (role, className) => {
            const cell = document.createElement('div');
            cell.className = className;
            cell.setAttribute('role', role);
            return cell;
        };
        const shownColumns = () => {
            const left = grid.scrollLeft, right = left + grid.clientWidth;
            const first = columns.findIndex(column => column.left + column.width > left);
            let last = Math.max(0, first);
            while (last < columns.length && columns[last].left < right) last += 1;
            return [Math.max(0, first - 1), Math.min(columns.length, last + 1)];
        };

        const drawHead = ([start, end]) => {
            const wanted = Array.from({ length: end - start }, (_, step) => ({ key: String(start + step), index: start + step }));
            syncChildren(head, [{ key: 'number', index: -1 }, ...wanted], ({ index }) => {
                if (index < 0) {
                    const corner = newCell('columnheader', 'cs-table-number');
                    corner.title = tr('codeStudio.tableLine', 'Line in the text');
                    corner.setAttribute('aria-label', corner.title);
                    corner.textContent = '#';
                    return corner;
                }
                const cell = newCell('columnheader', 'cs-table-name');
                const button = document.createElement('button');
                button.type = 'button';
                button.tabIndex = -1;
                button.dataset.sort = index;
                const grip = document.createElement('i');
                grip.dataset.grip = index;
                cell.append(button, grip);
                return cell;
            }, (cell, { index }) => {
                if (index < 0) return;
                const { left, width, number } = columns[index];
                const sorted = choice.sort && choice.sort.column === index ? choice.sort.direction : 0;
                cell.style.left = left + 'px';
                cell.style.width = width + 'px';
                cell.classList.toggle('is-number', number);
                setAttribute(cell, 'aria-sort', sorted ? (sorted > 0 ? 'ascending' : 'descending') : 'none');
                setAttribute(cell, 'aria-colindex', index + 2);
                const text = headText(index);
                const drawn = `${text}/${sorted}`;
                const button = cell.firstChild;
                if (button.dataset.drawn === drawn) return;
                button.dataset.drawn = drawn;
                button.innerHTML = `<span>${esc(text)}</span>${sorted ? csIcon(sorted > 0 ? 'arrow-up' : 'down', 12) : ''}`;
                button.title = `${text}\n${sorted > 0 ? tr('codeStudio.tableSortDown', 'Sort descending') : sorted < 0 ? tr('codeStudio.tableSortNone', 'Back to the order of the file') : tr('codeStudio.tableSortUp', 'Sort ascending')}`;
            });
        };

        const draw = () => {
            frame = 0;
            if (!table || !grid.isConnected || !grid.clientWidth) return;
            const total = count();
            sizer.style.height = tall() + TABLE_ROW + 'px';
            const top = Math.max(0, topRow());
            const first = Math.max(0, Math.floor(top) - 4);
            const last = Math.min(total, Math.ceil(top + room() / TABLE_ROW) + 4);
            const shown = shownColumns();
            const real = total * TABLE_ROW === tall();
            drawHead(shown);
            const base = real ? 0 : grid.scrollTop - top * TABLE_ROW;
            while (rows.children.length > last - first) rows.lastChild.remove();
            while (rows.children.length < last - first) {
                const row = newCell('row', 'cs-table-row');
                row.append(newCell('rowheader', 'cs-table-number'));
                rows.append(row);
            }
            for (let index = first; index < last; index += 1) {
                const element = rows.children[index - first];
                const number = fileRow(index);
                const cells = model.cellsOf(table, number);
                element.style.top = base + TABLE_ROW + index * TABLE_ROW + 'px';
                element.classList.toggle('is-even', index % 2 === 1);
                element.classList.toggle('is-here', number === textRow);
                element.dataset.index = index;
                setAttribute(element, 'aria-rowindex', index + 1 + (hasHead ? 1 : 0));
                setText(element.firstChild, formatNumber(table.lines[number] + 1, { useGrouping: false }));
                while (element.children.length > shown[1] - shown[0] + 1) element.lastChild.remove();
                while (element.children.length < shown[1] - shown[0] + 1) element.append(newCell('gridcell', 'cs-table-cell'));
                for (let column = shown[0]; column < shown[1]; column += 1) {
                    const cell = element.children[column - shown[0] + 1];
                    const { left, width, number: isNumber } = columns[column];
                    const value = cells[column];
                    const text = value === undefined ? '' : value;
                    cell.style.left = left + 'px';
                    cell.style.width = width + 'px';
                    cell.dataset.column = column;
                    cell.classList.toggle('is-number', isNumber);
                    cell.classList.toggle('is-missing', value === undefined);
                    setText(cell, text.slice(0, TABLE_LETTERS).replace(/\r?\n/g, ' \u21b5 '));
                    setAttribute(cell, 'title', text.length * letter > width - 20 || text.includes('\n') ? text.slice(0, 2000) : null);
                    setAttribute(cell, 'aria-colindex', column + 2);
                    const chosen = index === active.row && column === active.column;
                    cell.classList.toggle('is-active', chosen);
                    if (chosen) cell.id = cellId;
                    else if (cell.id) cell.removeAttribute('id');
                }
            }
            setAttribute(grid, 'aria-activedescendant', active.row >= first && active.row < last ? cellId : null);
            setAttribute(grid, 'aria-rowcount', total + (hasHead ? 1 : 0));
            setAttribute(grid, 'aria-colcount', columns.length + 1);
        };
        const later = () => { if (!frame) frame = requestAnimationFrame(bindInstance(target, draw)); };

        const showCell = () => {
            const { row, column } = active;
            const top = topRow(), high = room() / TABLE_ROW;
            if (row < top) scrollToRow(row);
            else if (row + 1 > top + high) scrollToRow(row + 1 - high);
            const place = columns[column];
            const numbers = columns[0].left;
            if (place.left - numbers < grid.scrollLeft) grid.scrollLeft = place.left - numbers;
            else if (place.left + place.width > grid.scrollLeft + grid.clientWidth) grid.scrollLeft = Math.min(place.left - numbers, place.left + place.width - grid.clientWidth);
            later();
        };

        /* ---- The bar ---- */

        const drawBar = () => {
            const total = count();
            page.facts(total === 1 ? tr('codeStudio.tableOneRow', '1 row') : tr('codeStudio.tableRows', '{{count}} rows', { count: formatNumber(total) }),
                columns.length === 1 ? tr('codeStudio.tableOneColumn', '1 column') : tr('codeStudio.tableColumns', '{{count}} columns', { count: formatNumber(columns.length) }));
            const separator = document.createElement('select');
            separator.className = 'cs-field cs-table-separator';
            separator.title = tr('codeStudio.tableSeparator', 'Separator between the cells');
            separator.setAttribute('aria-label', separator.title);
            separator.dataset.tool = 'separator';
            model.SEPARATORS.forEach(sign => separator.append(new Option(TABLE_SEPARATORS[sign](), sign, false, sign === table.separator)));
            separator.addEventListener('change', bind(() => {
                Object.assign(choice, { separator: separator.value, sort: null, widths: {}, head: null });
                read(table.text);
            }));
            page.tools(separator, viewTool('head', 'table-head', tr('codeStudio.tableHead', 'The first row holds the names'), () => {
                Object.assign(choice, { head: !hasHead, sort: null });
                read(table.text);
            }, { pressed: hasHead }));
            const broken = table.brokenLine;
            note.hidden = broken < 0;
            if (broken >= 0) {
                note.innerHTML = `${csIcon('warning', 14)}<span>${esc(tr('codeStudio.tableBroken', 'A quotation mark in line {{line}} never ends. From there on, every line is a row of its own.', { line: formatNumber(broken + 1) }))}</span>`;
                const go = studioButton('cs-btn is-small', () => showLine(broken));
                go.textContent = tr('codeStudio.tableShowLine', 'Show line');
                note.append(go);
            }
        };

        /* ---- Reading ---- */

        const read = text => {
            const reader = model.createReader(text, choice.separator || model.detectSeparator(text, tab.path));
            inSlices(reader, () => {
                table = reader.table();
                from = model.firstRow(table);
                hasHead = choice.head === null ? model.hasHeader(table, from) : choice.head && table.count > from;
                columns = table.count ? model.lookAtColumns(table, firstData()) : [];
                if (!columns.length) {
                    grid.hidden = true;
                    page.facts();
                    page.tools();
                    note.hidden = false;
                    note.innerHTML = `${csIcon('info', 14)}<span>${esc(tr('codeStudio.tableEmpty', 'There are no rows yet.'))}</span>`;
                    return;
                }
                grid.hidden = false;
                letter = probe.offsetWidth / 50 || 7;
                if (choice.sort && choice.sort.column >= columns.length) choice.sort = null;
                active = { row: Math.min(active.row, Math.max(0, count() - 1)), column: Math.min(active.column, columns.length - 1) };
                // The old order belongs to the old rows. Until the new one is there, the rows stand as in the file.
                order = null;
                placeColumns();
                drawBar();
                markTextRow();
                if (choice.sort) sort();
                else draw();
            });
        };
        const sort = () => {
            if (!choice.sort) {
                job += 1;
                order = null;
                grid.removeAttribute('aria-busy');
                draw();
                return;
            }
            const sorter = model.createSorter(table, firstData(), choice.sort.column, choice.sort.direction, locale);
            inSlices(sorter, () => {
                order = sorter.order();
                draw();
            });
        };
        const sortBy = column => {
            const now = choice.sort && choice.sort.column === column ? choice.sort.direction : 0;
            choice.sort = now > 0 ? { column, direction: -1 } : now < 0 ? null : { column, direction: 1 };
            active.row = 0;
            grid.scrollTop = 0;
            sort();
            draw();
        };

        /* ---- The text beside ---- */

        const showLine = line => {
            const text = page.textTab();
            if (text && tabIsShown(text)) selectOpenTab(text);
            if (text && activeTab() === text) jumpToLine(line + 1, 1, true);
            else openAsText(tab.path, () => jumpToLine(line + 1, 1, true));
        };
        // The row of the cursor in the text. follow: the cursor has moved, so its row comes into sight.
        const markTextRow = follow => {
            const text = page.textTab();
            const editor = text && editorViewsOf(text)[0];
            const line = editor ? editor.state.doc.lineAt(editor.state.selection.main.head).number - 1 : -1;
            const next = line < 0 || !table ? -1 : model.rowOfLine(table, line);
            if (next === textRow) return;
            textRow = next;
            if (follow && next >= firstData()) {
                const index = indexOfRow(next);
                const top = topRow();
                if (index < top || index + 1 > top + room() / TABLE_ROW) scrollToRow(Math.max(0, index - room() / TABLE_ROW / 2));
            }
            later();
        };

        /* ---- Mouse and keys ---- */

        const cellAt = element => {
            const cell = element.closest('.cs-table-cell');
            return cell ? { row: Number(cell.parentElement.dataset.index), column: Number(cell.dataset.column) } : null;
        };
        grid.addEventListener('scroll', later, { passive: true });
        grid.addEventListener('click', bind(event => {
            const name = event.target.closest('[data-sort]');
            if (name) return sortBy(Number(name.dataset.sort));
            const cell = cellAt(event.target);
            if (!cell) return undefined;
            active = cell;
            return showCell();
        }));
        grid.addEventListener('dblclick', bind(event => {
            const { grip } = event.target.dataset;
            const cell = cellAt(event.target);
            if (grip) {
                delete choice.widths[grip];
                placeColumns();
                later();
            } else if (cell) showLine(table.lines[fileRow(cell.row)]);
        }));
        head.addEventListener('pointerdown', bind(event => {
            const { grip } = event.target.dataset;
            if (!grip || event.button !== 0) return;
            event.preventDefault();
            const start = event.clientX, width = columns[grip].width;
            const scale = grid.getBoundingClientRect().width / grid.offsetWidth || 1;
            const move = moved => {
                choice.widths[grip] = Math.max(40, Math.min(1200, Math.round(width + (moved.clientX - start) / scale)));
                placeColumns();
                later();
            };
            const end = () => { head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', end); head.removeEventListener('pointercancel', end); };
            head.setPointerCapture(event.pointerId);
            head.addEventListener('pointermove', move);
            head.addEventListener('pointerup', end);
            head.addEventListener('pointercancel', end);
        }));
        grid.addEventListener('keydown', bind(event => {
            if (!count() || event.altKey) return;
            const far = Math.max(1, Math.floor(room() / TABLE_ROW) - 1);
            const ctrl = event.ctrlKey || event.metaKey;
            const { row, column } = active;
            const next = {
                ArrowUp: [ctrl ? 0 : row - 1, column], ArrowDown: [ctrl ? count() : row + 1, column], ArrowLeft: [row, ctrl ? 0 : column - 1], ArrowRight: [row, ctrl ? columns.length : column + 1],
                PageUp: [row - far, column], PageDown: [row + far, column], Home: [ctrl ? 0 : row, 0], End: [ctrl ? count() : row, columns.length]
            }[event.key];
            if (next) active = { row: Math.max(0, Math.min(count() - 1, next[0])), column: Math.max(0, Math.min(columns.length - 1, next[1])) };
            else if (event.key === 'Enter') showLine(table.lines[fileRow(row)]);
            else if (event.key === ' ') sortBy(column);
            else if (ctrl && event.key.toLowerCase() === 'c' && !String(document.getSelection())) copyTextToClipboard(model.cellOf(table, fileRow(row), column));
            else return;
            event.preventDefault();
            event.stopPropagation();
            if (next) showCell();
        }));
        grid.addEventListener('contextmenu', bind(event => {
            const cell = cellAt(event.target);
            if (!cell || String(document.getSelection())) return;
            event.preventDefault();
            event.stopPropagation();
            active = cell;
            later();
            const number = fileRow(cell.row);
            openMenu(event, [
                { id: 'copy', label: tr('codeStudio.tableCopyCell', 'Copy cell'), icon: 'copy', action: bind(() => copyTextToClipboard(model.cellOf(table, number, cell.column))) },
                { id: 'copy-row', label: tr('codeStudio.tableCopyRow', 'Copy row'), icon: 'copy', action: bind(() => copyTextToClipboard(model.cellsOf(table, number).join('\t'))) },
                { separator: true },
                { id: 'up', label: tr('codeStudio.tableSortUp', 'Sort ascending'), icon: 'arrow-up', action: bind(() => { choice.sort = { column: cell.column, direction: 1 }; sort(); }) },
                { id: 'down', label: tr('codeStudio.tableSortDown', 'Sort descending'), icon: 'down', action: bind(() => { choice.sort = { column: cell.column, direction: -1 }; sort(); }) },
                { separator: true },
                { id: 'line', label: tr('codeStudio.markdownShowSource', 'Show in the text'), icon: 'code', action: bind(() => showLine(table.lines[number])) }
            ], { label: headText(cell.column), title: headText(cell.column) });
        }));
        const watch = new ResizeObserver(later);
        watch.observe(grid);

        page.tableText = () => markTextRow(true);
        return {
            update: read,
            shown: later,
            settings: later,
            focus: () => grid.focus({ preventScroll: true }),
            destroy() {
                job += 1;
                clearTimeout(timer);
                cancelAnimationFrame(frame);
                watch.disconnect();
                page.tableText = null;
                body.replaceChildren();
            }
        };
    });

    on('selection', ({ tab }, instance) => {
        const page = besidePageOf(instance, tab.path);
        if (page && page.tableText) page.tableText();
    });
