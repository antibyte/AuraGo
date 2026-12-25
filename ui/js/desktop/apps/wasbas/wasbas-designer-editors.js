// The inspector parts that are more than one input: the table of ListView and DataGrid, the color popover, the design
// gallery and the events list. The inspector lends them its helpers, so they behave like any other field.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;

    const SWATCHES = ['#ffffff', '#d4d0c8', '#6b7280', '#141414', '#d64545', '#e9762b',
        '#e7b416', '#3a9d5d', '#1f9a9a', '#4386ce', '#5b5bd6', '#a24cc0'];
    const SELECTION_KEYS = ['Delete', 'Backspace', 'PageUp', 'PageDown', 'F2'];
    const isHex = value => /^#[0-9a-f]{6}$/i.test(value);

    function createDesignerEditors(kit) {
        const { core, node, el, button, row, label, nextId, textInput, bind, put, apply, reset, write, read, values, differs,
            targets, finish, abandon, editing, fieldOf, watch,
            section } = kit;
        const C = core.C;
        const word = (key, vars) => core.word(key, vars);
        let popover = null;

        // --- icon picker ------------------------------------------------------------------------------------------------

        // Blank Icon slots are significant. Editing a single item must leave every other position intact.
        function iconField(field) {
            const multiple = field.key === 'Icons';
            const wrap = el('div', 'wb-fd-iconfield');
            const trigger = el('button', 'wb-fd-btn');
            trigger.type = 'button';
            trigger.dataset.prop = field.key;
            trigger.setAttribute('aria-haspopup', 'dialog');
            const entry = el('select', 'wb-fd-f');
            entry.setAttribute('aria-label', word('iconEntry'));
            if (multiple) wrap.append(entry);
            wrap.append(trigger);
            const theme = () => read(core.form, 'Theme');
            const iconAt = c => String(read(c, field.key)).split('|')[multiple ? entry.selectedIndex : 0] || '';
            const title = id => word('icon.' + id);
            let previousItems;
            function paint() {
                const controls = targets();
                if (multiple) {
                    const lists = values('Items');
                    if (previousItems !== lists[0]) {
                        previousItems = lists[0];
                        const index = Math.max(0, entry.selectedIndex);
                        entry.replaceChildren(...String(lists[0]).split('|', 512).map((text, i) =>
                            el('option', '', (i + 1) + ' · ' + text)));
                        entry.selectedIndex = Math.min(index, entry.options.length - 1);
                    }
                    entry.disabled = trigger.disabled = differs(lists);
                }
                const choices = controls.map(iconAt);
                const mixed = differs(choices) || trigger.disabled;
                const id = choices[0].trim().toLowerCase();
                const img = !mixed && F.iconImage(id, theme(), read(controls[0], 'IconColor'));
                trigger.textContent = mixed ? word('mixed') : img ? title(id) : word('iconChoose');
                trigger.title = img ? title(id) + ' · ' + id : word('iconChoose');
                if (img) trigger.prepend(img);
            }
            entry.onchange = paint;
            watch(paint);
            trigger.onclick = () => {
                finish();
                const current = targets().map(iconAt);
                const selected = differs(current) ? null : current[0].trim().toLowerCase();
                const dialog = el('dialog', 'wb-fd-symbols');
                const heading = el('h3', '', word('iconChoose'));
                heading.id = nextId();
                dialog.setAttribute('aria-labelledby', heading.id);
                const head = el('header');
                const close = el('button', 'wb-fd-ib', '×');
                close.type = 'button';
                close.setAttribute('aria-label', word('close'));
                close.title = word('close');
                close.onclick = () => dialog.close();
                head.append(heading, close);
                const filters = el('div', 'wb-fd-iconfilters');
                const search = el('input', 'wb-fd-f');
                search.type = 'search';
                search.placeholder = word('iconSearch');
                search.setAttribute('aria-label', search.placeholder);
                const groups = el('select', 'wb-fd-f');
                groups.setAttribute('aria-label', word('iconAll'));
                for (const key of ['', ...Object.keys(F.iconGroups)]) {
                    const option = el('option', '', key ? word('iconGroup.' + key) : word('iconAll'));
                    option.value = key;
                    groups.append(option);
                }
                filters.append(search, groups);
                const gallery = el('div', 'wb-fd-icongrid');
                const footer = el('footer');
                const clear = el('button', 'wb-fd-btn', word('iconClear'));
                clear.type = 'button';
                clear.dataset.iconChoice = '';
                const count = el('span');
                count.setAttribute('aria-live', 'polite');
                footer.append(clear, count);
                function choose(id) {
                    const index = entry.selectedIndex;
                    dialog.close();
                    apply(c => {
                        if (!multiple) return write(c, field.key, id);
                        const slots = String(read(c, field.key)).split('|', 512);
                        slots[index] = id;
                        write(c, field.key, slots.join('|').replace(/\|+$/, ''));
                    });
                }
                clear.onclick = () => choose('');
                const tiles = [], color = read(targets()[0], 'IconColor');
                for (const [group, names] of Object.entries(F.iconGroups)) {
                    for (const id of names) {
                        const tile = el('button', 'wb-fd-iconchoice');
                        tile.type = 'button';
                        tile.dataset.iconChoice = id;
                        tile.setAttribute('aria-pressed', String(id === selected));
                        tile.title = title(id) + ' · ' + id;
                        tile.append(F.iconImage(id, theme(), color), el('span', '', title(id)));
                        tile.onclick = () => choose(id);
                        gallery.append(tile);
                        tiles.push({ tile, group, words: tile.title.toLocaleLowerCase() });
                    }
                }
                const empty = el('p', 'wb-fd-help', word('findNone'));
                gallery.append(empty);
                function filter() {
                    const query = search.value.trim().toLocaleLowerCase();
                    let n = 0;
                    for (const { tile, group, words } of tiles) {
                        tile.hidden = !!(groups.value && groups.value !== group) || !words.includes(query);
                        if (!tile.hidden) n++;
                    }
                    empty.hidden = n > 0;
                    count.textContent = n + ' / ' + tiles.length;
                    gallery.scrollTop = 0;
                }
                search.oninput = groups.onchange = filter;
                search.onkeydown = event => {
                    if (event.key !== 'Enter' || event.isComposing) return;
                    const matches = tiles.filter(({ tile }) => !tile.hidden);
                    if (matches.length === 1) matches[0].tile.click();
                };
                dialog.append(head, filters, gallery, footer);
                dialog.onkeydown = event => event.stopPropagation();
                dialog.onclose = () => dialog.remove();
                wrap.append(dialog);
                filter();
                dialog.showModal();
                search.focus();
            };
            return row(field, wrap, { wide: true });
        }

        // --- the table of ListView and DataGrid -------------------------------------------------------------------------

        function tableField(field) {
            const wrap = el('div', 'wb-fd-table');
            wrap.dataset.prop = field.key;
            const scroller = el('div', 'wb-fd-cells');
            const table = el('table');
            scroller.append(table);
            const tools = el('div', 'wb-fd-tableacts');
            wrap.append(scroller, tools);
            const mixed = el('p', 'wb-fd-help', word('mixed'));
            let last = null;

            const data = text => String(text).split('|').map(line => line.split(','));
            const cellAt = (r, c) => table.rows[r]?.cells[c]?.firstElementChild;
            // Rows keep their own length unless something was typed beyond it.
            const serialize = () => [...table.rows].map(tr => {
                const cells = [...tr.cells].map(td => td.firstElementChild.value.replace(/[|,]/g, ' '));
                while (cells.length > Number(tr.dataset.length) && !cells.at(-1)) cells.pop();
                return cells.join(',');
            }).join('|');

            function change(edit, focus) {
                finish();
                const rows = data(read(targets()[0], field.key));
                const columns = Math.max(...rows.map(cells => cells.length));
                for (const cells of rows) while (cells.length < columns) cells.push('');
                edit(rows, columns);
                const text = rows.map(cells => cells.join(',')).join('|');
                apply(c => write(c, field.key, text));
                if (focus) cellAt(...focus(table.rows.length, table.rows[0].cells.length))?.focus();
            }

            const addRow = focus => change((rows, columns) => rows.push(Array(columns).fill('')), focus);
            const actions = {
                addRow: () => addRow((rows) => [rows - 1, 0]),
                addColumn: () => change(rows => rows.forEach(cells => cells.push('')), (rows, columns) => [0, columns - 1]),
                removeRow: () => change(rows => {
                    if (rows.length > 1) rows.splice(last && last.r > 0 && last.r < rows.length ? last.r : rows.length - 1, 1);
                }),
                removeColumn: () => change((rows, columns) => {
                    if (columns > 1) rows.forEach(cells => cells.splice(last && last.c < columns ? last.c : columns - 1, 1));
                })
            };
            for (const [action, act] of Object.entries(actions)) {
                const element = button('wb-fd-btn', word(action), action.startsWith('add') ? 'plus' : 'minus');
                element.dataset.act = action;
                if (action.startsWith('remove')) {
                    // It may disable itself, so it must not take the focus; from the keyboard its neighbour gets it.
                    element.addEventListener('mousedown', event => event.preventDefault());
                    element.addEventListener('click', () => {
                        act();
                        if (element.disabled && document.activeElement === element) {
                            tools.querySelector('[data-act="' + action.replace('remove', 'add') + '"]').focus();
                        } else if (!core.host.contains(document.activeElement)) core.focus();
                    });
                } else element.addEventListener('click', act);
                tools.append(element);
            }

            const move = (input, rows) => {
                const next = cellAt(Number(input.dataset.r) + rows, Number(input.dataset.c));
                if (next) {
                    next.focus();
                    next.select();
                }
            };

            function build(rows, columns) {
                const active = document.activeElement;
                const focus = table.contains(active) ? [Number(active.dataset.r), Number(active.dataset.c)] : null;
                table.replaceChildren();
                rows.forEach((cells, r) => {
                    const tr = table.insertRow();
                    tr.dataset.length = cells.length;
                    for (let c = 0; c < columns; c++) {
                        const input = el('input');
                        input.type = 'text';
                        input.spellcheck = false;
                        input.autocomplete = 'off';
                        input.dataset.r = r;
                        input.dataset.c = c;
                        input.setAttribute('aria-label', (r + 1) + ', ' + (c + 1));
                        fieldOf.set(input, {
                            key: field.key, parse: serialize, write: (control, value) => write(control, field.key, value),
                            arrow: move,
                            enter: element => {
                                finish();
                                const next = r + 1;
                                if (next < table.rows.length) move(element, 1);
                                else addRow(() => [next, c]);
                            }
                        });
                        input.addEventListener('focus', () => { last = { r, c }; });
                        tr.insertCell().append(input);
                    }
                });
                if (focus) cellAt(Math.min(focus[0], rows.length - 1), Math.min(focus[1], columns - 1))?.focus();
            }

            watch(() => {
                const list = values(field.key);
                const same = !differs(list);
                scroller.hidden = tools.hidden = !same;
                if (!same) {
                    wrap.append(mixed);
                    return;
                }
                mixed.remove();
                const rows = data(list[0]);
                const columns = Math.max(...rows.map(cells => cells.length));
                if (table.rows.length !== rows.length || table.rows[0].cells.length !== columns) build(rows, columns);
                rows.forEach((cells, r) => {
                    for (let c = 0; c < columns; c++) put(cellAt(r, c), cells[c] ?? '');
                });
                tools.querySelector('[data-act="removeRow"]').disabled = rows.length < 2;
                tools.querySelector('[data-act="removeColumn"]').disabled = columns < 2;
            });
            return row(field, wrap, { wide: true });
        }

        // --- colors ----------------------------------------------------------------------------------------------------

        function colorField(field) {
            const element = button('wb-fd-col');
            element.id = nextId();
            element.append(el('i'), el('span'));
            element.setAttribute('aria-haspopup', 'dialog');
            element.setAttribute('aria-expanded', 'false');
            bind(element, field.key, value => value === '' || isHex(value) ? value : undefined, { resettable: true });
            element.addEventListener('click', () => {
                if (popover?.button === element) closePopover(true);
                else openPopover(element, field);
            });
            watch(() => {
                const list = values(field.key);
                const value = differs(list) ? '' : String(list[0]);
                if (isHex(value)) element.style.setProperty('--c', value);
                else element.style.removeProperty('--c');
                element.toggleAttribute('data-mixed', differs(list));
                element.lastElementChild.textContent = differs(list) ? word('mixed') : value ? value.toUpperCase() : word('fromTheme');
                element.title = label(field) + ' · ' + word('basicName', { name: field.key });
                put(element, value);
            });
            return row(field, element, { id: element.id });
        }

        function closePopover(refocus) {
            const current = popover;
            if (!current) return;
            if (editing() && current.node.contains(editing())) finish();
            popover = null;
            document.removeEventListener('pointerdown', current.outside, true);
            current.node.remove();
            current.button.setAttribute('aria-expanded', 'false');
            if (refocus) current.button.focus({ preventScroll: true });
        }

        function openPopover(opener, field) {
            closePopover();
            finish();
            const box = el('div', 'wb-fd-pop');
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-label', label(field));
            const theme = button('wb-fd-col', word('fromTheme'));
            theme.prepend(el('i'));
            theme.dataset.color = '';
            const grid = el('div', 'wb-fd-swatches');
            for (const value of SWATCHES) {
                const swatch = button('');
                swatch.dataset.color = value;
                swatch.style.setProperty('--c', value);
                swatch.title = value.toUpperCase();
                swatch.setAttribute('aria-label', value.toUpperCase());
                grid.append(swatch);
            }
            const custom = el('div', 'wb-fd-hex');
            const hex = textInput('input', field);
            hex.maxLength = 7;
            hex.placeholder = '#RRGGBB';
            hex.setAttribute('aria-label', label(field) + ' (hex)');
            bind(hex, field.key, text => {
                const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
                if (!match) return text.trim() ? undefined : '';
                const digits = match[1].length === 3 ? match[1].replace(/./g, '$&$&') : match[1];
                return '#' + digits.toLowerCase();
            });
            const native = el('input');
            native.type = 'color';
            native.setAttribute('aria-label', label(field));
            bind(native, field.key, value => value);
            // The popover's inputs are not the field itself.
            delete hex.dataset.prop;
            delete native.dataset.prop;
            hex.dataset.hex = '';
            custom.append(hex, native);
            box.append(theme, grid, custom);

            const paint = () => {
                const list = values(field.key);
                const value = differs(list) ? null : String(list[0]).toLowerCase();
                for (const choice of box.querySelectorAll('[data-color]')) {
                    choice.setAttribute('aria-pressed', String(choice.dataset.color === value));
                }
                put(hex, value ? value.toUpperCase() : '');
                put(native, value && isHex(value) ? value : '#000000');
            };
            box.addEventListener('click', event => {
                const choice = event.target.closest('[data-color]');
                if (!choice) return;
                const value = choice.dataset.color;
                if (value) apply(c => write(c, field.key, value), { key: 'color:' + field.key });
                else {
                    reset(field.key);
                    closePopover(true);
                }
            });
            box.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    abandon();
                    closePopover(true);
                    return;
                }
                const stops = [...box.querySelectorAll('button, input')];
                if (event.key === 'Tab' && event.target === (event.shiftKey ? stops[0] : stops.at(-1))) {
                    event.preventDefault();
                    closePopover(true);
                    return;
                }
                const swatches = [...grid.children];
                const at = swatches.indexOf(event.target);
                const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[event.key];
                if (at >= 0 && by) {
                    event.preventDefault();
                    event.stopPropagation();
                    swatches[at + by]?.focus();
                    return;
                }
                if (event.ctrlKey || event.metaKey || event.altKey || !by && !SELECTION_KEYS.includes(event.key)) return;
                // Outside the popover these move or delete the selected element. A text field still gets them.
                event.stopPropagation();
                if (!by || event.target.tagName !== 'BUTTON') return;
                event.preventDefault();
                (grid.querySelector('[aria-pressed="true"]') || swatches[0]).focus();
            });
            const outside = event => {
                if (!box.contains(event.target) && !opener.contains(event.target)) closePopover();
            };
            popover = { node: box, button: opener, outside, paint };
            node.append(box);
            opener.setAttribute('aria-expanded', 'true');
            paint();
            // Below the button, or above it where the panel ends.
            const panel = node.getBoundingClientRect(), anchor = opener.getBoundingClientRect();
            let top = anchor.bottom - panel.top + 4;
            if (top + box.offsetHeight > node.clientHeight - 6) top = Math.max(6, anchor.top - panel.top - box.offsetHeight - 4);
            box.style.top = top + 'px';
            document.addEventListener('pointerdown', outside, true);
            (box.querySelector('[data-color][aria-pressed="true"]') || theme).focus({ preventScroll: true });
        }

        function themeSection() {
            const element = section(word('sec.theme'));
            const gallery = el('div', 'wb-fd-themes');
            gallery.setAttribute('role', 'group');
            gallery.setAttribute('aria-label', word('sec.theme'));
            const names = {
                AuraGoDark: 'AuraGo ' + word('dark'), AuraGoLight: 'AuraGo ' + word('light'),
                Futuristic: word('future'), GlossyBlack: word('glossy'), Glass: word('glass')
            };
            const select = el('select', 'wb-fd-sr');
            select.tabIndex = -1;
            select.setAttribute('aria-hidden', 'true');
            bind(select, 'Theme', value => F.themes.includes(value) ? value : undefined);
            for (const id of F.themes) {
                const label = names[id] || id;
                select.add(new Option(label, id));
                const choice = button('', IDE.designerBreaks(label));
                choice.prepend(el('i'));
                choice.dataset.themeChoice = id;
                choice.title = label;
                choice.addEventListener('click', () => apply(c => write(c, 'Theme', id)));
                gallery.append(choice);
            }
            watch(() => {
                const theme = String(read(core.form, 'Theme')).toLowerCase();
                const current = F.themes.find(id => id.toLowerCase() === theme) || 'VB6';
                for (const choice of gallery.children) {
                    choice.setAttribute('aria-pressed', String(choice.dataset.themeChoice === current));
                }
                put(select, current);
            });
            element.append(gallery, select);
            return element;
        }

        // Existing handlers first, with a glimpse of their code; the others wait with a plus.
        function eventList(handlers) {
            const list = el('div', 'wb-fd-ev');
            const sorted = [...handlers].sort((a, b) => !!b.handler - !!a.handler);
            for (const { event, handler, procedure } of sorted) {
                const element = el('button');
                element.type = 'button';
                element.dataset.event = event;
                element.innerHTML = C.icon(handler ? 'bolt' : 'plus');
                element.toggleAttribute('data-on', !!handler);
                element.append(el(handler ? 'b' : 'span', '', core.eventName(event)),
                    el('small', '', handler ? procedure : event));
                if (handler) element.append(el('code', '', handler.lines.filter(Boolean).join('\n') || word('eventEmpty')));
                element.title = word(handler ? 'eventOpen' : 'eventCreate', { name: procedure });
                element.addEventListener('click', () => core.run('code', event));
                list.append(element);
            }
            return list;
        }

        // Properties that mean little for the kind stay folded; the header counts those the source sets.
        function foldedSection(list, build, unfolded, remember) {
            const element = section('');
            const title = el('h4');
            const toggle = button('wb-fd-fold', word('sec.other'), 'chevron');
            toggle.dataset.fd = 'more';
            const count = el('em');
            toggle.append(count);
            title.append(toggle);
            const body = el('div', 'wb-fd-foldbody');
            for (const field of list) body.append(build(field));
            const show = () => {
                toggle.setAttribute('aria-expanded', String(unfolded));
                body.hidden = !unfolded;
            };
            toggle.addEventListener('click', () => {
                unfolded = !unfolded;
                remember(unfolded);
                show();
            });
            watch(() => {
                const set = list.filter(field => targets().some(c => c.props[field.key] != null)).length;
                count.textContent = set || '';
                count.hidden = !set;
            });
            show();
            element.append(title, body);
            return element;
        }

        return {
            folded: foldedSection,
            theme: themeSection,
            events: eventList,
            table: tableField,
            icon: iconField,
            color: colorField,
            close: closePopover,
            paint: () => popover?.paint()
        };
    }

    IDE.createDesignerEditors = createDesignerEditors;
})();
