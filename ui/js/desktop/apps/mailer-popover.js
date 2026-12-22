// Mailer popovers: one anchored layer per window for menus, the date picker and small cards.
(function () {
    'use strict';

    const GAP = 6, EDGE = 8;
    const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';

    const t = (ctx, key, vars) => ctx.t('mailer.' + key, vars);
    const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const icon = (name, size) => window.MailerIcons?.names?.includes(name) ? window.MailerIcons.icon(name, size) : '';

    function rootOf(inst) {
        return inst.mailerRoot || inst.host.querySelector('.vd-mailer, .vd-mailer-compose') || inst.host;
    }

    function createLayer(inst) {
        let current = null;

        function layerNode() {
            const root = rootOf(inst);
            let layer = root.querySelector(':scope > [data-mail-layer]');
            if (!layer) {
                layer = document.createElement('div');
                layer.setAttribute('data-mail-layer', '');
                root.append(layer);
            }
            return layer;
        }

        // Coordinates are relative to the layer, so a scrolled or scaled window needs no special case.
        function place(entry) {
            const root = rootOf(inst), layer = layerNode(), node = entry.node;
            const bounds = root.getBoundingClientRect(), origin = layer.getBoundingClientRect();
            const scale = root.offsetWidth ? bounds.width / root.offsetWidth : 1;
            const left = (bounds.left - origin.left) / scale, top = (bounds.top - origin.top) / scale;
            const width = bounds.width / scale, height = bounds.height / scale;
            const at = entry.options.at;
            if (!at && entry.anchor.isConnected) entry.rect = entry.anchor.getBoundingClientRect();
            const rect = at ? { left: at.x, right: at.x, top: at.y, bottom: at.y } : entry.rect;
            const a = { left: (rect.left - origin.left) / scale, right: (rect.right - origin.left) / scale, top: (rect.top - origin.top) / scale, bottom: (rect.bottom - origin.top) / scale };
            node.style.maxHeight = '';
            node.style.maxWidth = Math.max(160, width - 2 * EDGE) + 'px';
            const w = node.offsetWidth, natural = node.offsetHeight, gap = at ? 0 : GAP;
            const [side, align] = (entry.options.placement || 'bottom-start').split('-');
            const below = top + height - EDGE - a.bottom - gap, above = a.top - gap - top - EDGE;
            let down = side !== 'top';
            if (natural > (down ? below : above) && (down ? above : below) > (down ? below : above)) down = !down;
            let h = natural, y;
            const room = down ? below : above;
            if (natural > room) {
                // Neither side is high enough: use the whole window before asking for a scroll bar.
                h = Math.min(natural, height - 2 * EDGE);
                node.style.maxHeight = h + 'px';
                y = down ? Math.min(a.bottom + gap, top + height - EDGE - h) : Math.max(a.top - gap - h, top + EDGE);
            } else y = down ? a.bottom + gap : a.top - gap - h;
            let x = align === 'end' ? a.right - w : a.left;
            if (at && x + w > left + width - EDGE) x = a.left - w;
            x = Math.min(Math.max(x, left + EDGE), left + width - EDGE - w);
            y = Math.max(y, top + EDGE);
            node.style.left = Math.round(x) + 'px';
            node.style.top = Math.round(y) + 'px';
            const originX = Math.min(Math.max((a.left + a.right) / 2 - x, 12), w - 12);
            node.style.transformOrigin = `${Math.round(originX)}px ${y + h / 2 < a.top ? '100%' : '0'}`;
        }

        function close({ focus = true } = {}) {
            const entry = current;
            if (!entry) return false;
            current = null;
            entry.cleanup.forEach(undo => undo());
            const node = entry.node, anchor = entry.anchor;
            const owned = node.contains(document.activeElement) || document.activeElement === document.body;
            if (anchor.hasAttribute('aria-haspopup')) anchor.setAttribute('aria-expanded', 'false');
            if (focus && owned) {
                const target = anchor.isConnected ? anchor : rootOf(inst);
                target.focus({ preventScroll: true });
            }
            // Hidden now, removed later: a click on an item still has to reach the delegated hooks.
            node.hidden = true;
            setTimeout(() => node.remove());
            entry.options.onClose?.();
            return true;
        }

        function watch(entry) {
            const root = rootOf(inst), node = entry.node;
            const on = (target, type, handler, capture) => {
                target.addEventListener(type, handler, capture);
                entry.cleanup.push(() => target.removeEventListener(type, handler, capture));
            };
            on(document, 'pointerdown', event => {
                if (!node.contains(event.target) && !entry.anchor.contains(event.target)) close();
            }, true);
            on(window, 'keydown', event => {
                if (event.key !== 'Escape' || (event.target !== document.body && !root.contains(event.target))) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                close();
            }, true);
            // A press inside the mail frame never reaches this document.
            on(window, 'blur', () => setTimeout(() => {
                const active = document.activeElement;
                if (current === entry && active?.tagName === 'IFRAME' && root.contains(active)) close({ focus: false });
            }));
            root.querySelectorAll('iframe').forEach(frame => {
                try { if (frame.contentDocument) on(frame.contentDocument, 'pointerdown', () => close(), true); } catch (_) {}
            });
            if (window.ResizeObserver) {
                const size = `${root.offsetWidth}x${root.offsetHeight}`;
                const observer = new ResizeObserver(() => {
                    if (`${root.offsetWidth}x${root.offsetHeight}` !== size) close();
                });
                observer.observe(root);
                entry.cleanup.push(() => observer.disconnect());
            }
            on(node, 'keydown', event => {
                if (event.key !== 'Tab') return;
                if (node.getAttribute('role') === 'menu') { event.preventDefault(); close(); return; }
                const items = [...node.querySelectorAll(FOCUSABLE)].filter(item => item.offsetParent);
                if (!items.length) return;
                const first = items[0], last = items[items.length - 1];
                if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            });
        }

        // A second call for the anchor of the open popover closes it, so buttons toggle.
        function open(anchor, options = {}) {
            const again = current && current.anchor === anchor && !options.at && current.kind === (options.className || '');
            close({ focus: again });
            const node = document.createElement('div');
            if (again) return { node, close: () => {} };
            node.className = 'vd-mailer-popover' + (options.className ? ' ' + options.className : '');
            node.setAttribute('role', options.role || 'dialog');
            if (options.label) node.setAttribute('aria-label', options.label);
            node.tabIndex = -1;
            node.innerHTML = options.html || '';
            layerNode().append(node);
            const entry = { anchor, node, options, kind: options.className || '', cleanup: [], rect: anchor.getBoundingClientRect() };
            current = entry;
            if (anchor.tagName === 'BUTTON' && !options.at) {
                anchor.setAttribute('aria-haspopup', options.role === 'menu' ? 'menu' : 'dialog');
                anchor.setAttribute('aria-expanded', 'true');
            }
            place(entry);
            watch(entry);
            if (options.focus !== false) {
                const target = (typeof options.focus === 'string' && node.querySelector(options.focus)) || node.querySelector(FOCUSABLE) || node;
                target.focus({ preventScroll: true });
            }
            // Late web fonts or content change the size; place again so it stays inside the window.
            if (window.ResizeObserver) {
                const grown = new ResizeObserver(() => { if (current === entry) place(entry); });
                grown.observe(node);
                entry.cleanup.push(() => grown.disconnect());
            }
            return { node, close: () => { if (current === entry) close(); }, reposition: () => { if (current === entry) place(entry); } };
        }

        function menu(anchor, items, options = {}) {
            const stack = [];
            let list = items;
            const handle = open(anchor, {
                role: 'menu', className: 'vd-mailer-menu' + (options.className ? ' ' + options.className : ''),
                label: options.label || anchor.getAttribute('aria-label') || anchor.textContent.trim(),
                placement: options.placement, at: options.at, onClose: options.onClose, focus: false
            });
            const node = handle.node;
            if (!node.isConnected) return handle;
            const rows = () => [...node.querySelectorAll('[role^="menuitem"]')];
            const focusRow = row => row?.focus({ preventScroll: false });

            function paint(focusId) {
                const withIcons = list.some(item => item.icon || item.checked !== undefined);
                const back = stack.length ? `<button type="button" class="vd-mailer-option is-back" role="menuitem" tabindex="-1" data-menu-back>${icon('chevronLeft', 18)}<span>${esc(stack[stack.length - 1].label)}</span></button><div class="vd-mailer-separator" role="separator"></div>` : '';
                node.innerHTML = back + list.map((item, index) => {
                    if (item.separator) return '<div class="vd-mailer-separator" role="separator"></div>';
                    const checkable = item.checked !== undefined;
                    const sub = item.items || item.children;
                    const mark = item.icon ? icon(item.icon, 18) : (checkable && item.checked ? icon('check', 18) : '');
                    const hint = item.disabled && item.disabledHint ? `<small>${esc(item.disabledHint)}</small>` : '';
                    const tail = [
                        item.shortcut ? `<kbd class="vd-mailer-key">${esc(item.shortcut)}</kbd>` : '',
                        checkable && item.checked && item.icon ? icon('check', 16) : '',
                        sub ? icon('chevronRight', 16) : ''
                    ].join('');
                    return `<button type="button" class="vd-mailer-option${item.danger ? ' is-danger' : ''}" role="${checkable ? 'menuitemcheckbox' : 'menuitem'}" tabindex="-1" data-item="${index}"${checkable ? ` aria-checked="${!!item.checked}"` : ''}${item.disabled ? ' aria-disabled="true"' : ''}${sub ? ' aria-haspopup="menu"' : ''}${item.hook ? ' ' + item.hook : ''}>${withIcons ? `<i>${mark}</i>` : ''}<span>${esc(item.label)}${hint}</span>${tail ? `<em>${tail}</em>` : ''}</button>`;
                }).join('');
                handle.reposition();
                const all = rows();
                focusRow(all.find(row => focusId !== undefined && row.dataset.item === String(focusId))
                    || all.find(row => !row.hasAttribute('data-menu-back') && row.getAttribute('aria-disabled') !== 'true') || all[0]);
            }
            function enter(index) {
                const item = list[index];
                stack.push({ list, label: item.label, index });
                list = item.items || item.children;
                paint();
            }
            function leave() {
                const from = stack.pop();
                list = from.list;
                paint(from.index);
            }

            node.addEventListener('click', event => {
                const row = event.target.closest('[role^="menuitem"]');
                if (!row) return;
                if (row.hasAttribute('data-menu-back')) { event.stopPropagation(); leave(); return; }
                const item = list[Number(row.dataset.item)];
                if (row.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
                if (item.items || item.children) { event.stopPropagation(); enter(Number(row.dataset.item)); return; }
                close();
                item.action?.();
            });
            node.addEventListener('pointermove', event => {
                const row = event.target.closest('[role^="menuitem"]');
                if (row && row !== document.activeElement) row.focus({ preventScroll: true });
            });
            node.addEventListener('keydown', event => {
                const all = rows(), at = all.indexOf(document.activeElement);
                const key = event.key;
                let next = null;
                if (key === 'ArrowDown') next = all[(at + 1) % all.length];
                else if (key === 'ArrowUp') next = all[at <= 0 ? all.length - 1 : at - 1];
                else if (key === 'Home') next = all[0];
                else if (key === 'End') next = all[all.length - 1];
                else if (key === 'ArrowRight' && at >= 0 && all[at].hasAttribute('aria-haspopup')) { event.preventDefault(); event.stopPropagation(); enter(Number(all[at].dataset.item)); return; }
                else if (key === 'ArrowLeft' && stack.length) { event.preventDefault(); event.stopPropagation(); leave(); return; }
                else if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
                    const letter = key.toLocaleLowerCase();
                    const order = all.slice(at + 1).concat(all.slice(0, at + 1));
                    next = order.find(row => row.querySelector('span')?.textContent.trim().toLocaleLowerCase().startsWith(letter));
                    if (!next) { event.stopPropagation(); return; }
                } else return;
                event.preventDefault();
                event.stopPropagation();           // the list cursor must not move as well
                focusRow(next);
            });
            paint();
            return handle;
        }

        function datePicker(anchor, options = {}) {
            return openDatePicker(inst, { open, current: () => current }, anchor, options);
        }

        return {
            open, menu, datePicker, close,
            isOpen: () => !!current,
            dispose() { close({ focus: false }); rootOf(inst).querySelector(':scope > [data-mail-layer]')?.replaceChildren(); }
        };
    }

    // --- Date and time in the mail time zone ----------------------------------------------

    function zone(timezone) {
        let format;
        const parts = { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' };
        try { format = new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: timezone || undefined }, parts)); }
        catch (_) { format = new Intl.DateTimeFormat('en-US', parts); }
        const wall = ms => {
            const map = {};
            for (const part of format.formatToParts(ms)) map[part.type] = Number(part.value);
            return { year: map.year, month: map.month, day: map.day, hour: map.hour % 24, minute: map.minute };
        };
        const asUTC = ms => { const w = wall(ms); return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute); };
        return {
            wall,
            // A wall time the clock skips in spring moves forward by the skipped hour.
            instant(day, hour, minute) {
                const target = Date.UTC(day.year, day.month - 1, day.day, hour, minute);
                const first = target - (asUTC(target) - target);
                const second = target - (asUTC(first) - first);
                if (asUTC(second) === target) return new Date(second);
                return new Date(asUTC(first) === target ? first : Math.max(first, second));
            }
        };
    }

    const addDays = (day, n) => {
        const date = new Date(Date.UTC(day.year, day.month - 1, day.day + n));
        return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
    };
    const weekday = day => new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay();   // 0 is Sunday
    const dayKey = day => `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
    const fromKey = key => { const [year, month, day] = key.split('-').map(Number); return { year, month, day }; };

    // Exactly four entries. "In 3 hours" takes the place of one that no longer fits.
    function presets(now, timezone) {
        const time = zone(timezone), today = time.wall(now.getTime()), dow = weekday(today);
        const later = { kind: 'later', icon: 'clock', key: 'snooze_preset_later', date: new Date(now.getTime() + 3 * 3600000) };
        const at = (kind, name, key, day, hour) => ({ kind, icon: name, key, date: time.instant(day, hour, 0) });
        const eveningGone = today.hour >= 18, weekend = dow === 0 || dow === 6;
        const toMonday = ((8 - dow) % 7) || 7;
        const list = [
            eveningGone ? later : at('evening', 'moon', 'snooze_preset_evening', today, 18),
            at('tomorrow', 'sun', 'snooze_preset_tomorrow', addDays(today, 1), 8),
            !weekend ? at('weekend', 'sofa', 'snooze_preset_weekend', addDays(today, 6 - dow), 10)
                : eveningGone ? at('weekend', 'sofa', 'snooze_preset_next_weekend', addDays(today, dow === 6 ? 7 : 6), 10) : later,
            // On a Sunday tomorrow is Monday already.
            at('week', 'week', 'snooze_preset_next_week', addDays(today, dow === 0 ? 8 : toMonday), 8)
        ];
        return list.sort((a, b) => a.date - b.date);
    }

    function locale() {
        const tag = document.documentElement.lang || navigator.language || 'en';
        try { return Intl.getCanonicalLocales(tag)[0]; } catch (_) { return 'en'; }
    }

    // First weekday of the locale as getUTCDay() counts it.
    function firstWeekday(tag) {
        try {
            const value = new Intl.Locale(tag);
            const info = value.getWeekInfo ? value.getWeekInfo() : value.weekInfo;
            if (info?.firstDay) return info.firstDay % 7;
        } catch (_) {}
        return 1;
    }

    function openDatePicker(inst, layer, anchor, options) {
        const { ctx } = inst, send = options.mode === 'send';
        const timezone = inst.state?.timezone || options.timezone || '';
        const time = zone(timezone), tag = locale(), first = firstWeekday(tag);
        const fmt = (parts, date, zoneName) => new Intl.DateTimeFormat(tag, Object.assign({ timeZone: zoneName }, parts)).format(date);
        const utc = day => new Date(Date.UTC(day.year, day.month - 1, day.day));
        const short = day => fmt({ weekday: 'short' }, utc(day), 'UTC').replace(/\.$/, '');
        const clock = date => { const w = time.wall(date.getTime()); return `${String(w.hour).padStart(2, '0')}:${String(w.minute).padStart(2, '0')}`; };
        const today = () => time.wall(Date.now());
        const preset = options.value && !Number.isNaN(new Date(options.value).getTime()) ? new Date(options.value) : null;
        let selected = preset ? dayKey(time.wall(preset.getTime())) : dayKey(addDays(today(), 1));
        let focused = selected;
        let shown = fromKey(selected);
        const submitLabel = options.submitLabel || t(ctx, send ? 'send_at' : 'snooze');
        const title = t(ctx, send ? 'send_at' : 'snooze_again');

        const times = presets(new Date(), timezone);
        const stamp = date => {
            const day = time.wall(date.getTime());
            return dayKey(day) === dayKey(today()) ? clock(date) : `${short(day)} ${clock(date)}`;
        };
        const id = 'vd-mailer-month-' + Math.random().toString(36).slice(2, 8);
        const handle = layer.open(anchor, {
            className: 'vd-mailer-datepicker' + (send ? '' : ' vd-mailer-snooze-dialog'), label: title,
            placement: options.placement, at: options.at, onClose: options.onClose, focus: '[data-snooze-preset]',
            html: `<header class="vd-mailer-popover-head"><h5>${esc(title)}</h5><button type="button" class="vd-mailer-icon-button" data-close-snooze aria-label="${esc(t(ctx, 'close'))}">${icon('close', 16)}</button></header>
                <div class="vd-mailer-presets">${times.map(item => `<button type="button" class="vd-mailer-option" data-snooze-preset="${item.kind}">${icon(item.icon, 18)}<span>${esc(t(ctx, item.key))}</span><em>${esc(stamp(item.date))}</em></button>`).join('')}</div>
                <div class="vd-mailer-calendar">
                    <div class="vd-mailer-calendar-head"><b id="${id}" aria-live="polite"></b><button type="button" class="vd-mailer-icon-button" data-month="-1" aria-label="${esc(t(ctx, 'month_previous'))}">${icon('chevronLeft', 16)}</button><button type="button" class="vd-mailer-icon-button" data-month="1" aria-label="${esc(t(ctx, 'month_next'))}">${icon('chevronRight', 16)}</button></div>
                    <div class="vd-mailer-calendar-grid" role="grid" aria-labelledby="${id}"></div>
                </div>
                <div class="vd-mailer-picker-foot"><label class="vd-mailer-time">${icon('clock', 16)}<input type="time" data-snooze-time aria-label="${esc(t(ctx, 'time_of_day'))}" value="${preset ? clock(preset) : '08:00'}"></label><button type="button" class="vd-mailer-button vd-mailer-primary" data-snooze-submit>${esc(submitLabel)}</button></div>
                <p class="vd-mailer-picker-error" role="alert" data-snooze-error hidden></p>`
        });
        const node = handle.node;
        if (!node.isConnected) return handle;
        const grid = node.querySelector('[role="grid"]'), month = node.querySelector(`#${id}`);
        const input = node.querySelector('[data-snooze-time]'), error = node.querySelector('[data-snooze-error]');

        function mark() {
            grid.querySelectorAll('[data-day]').forEach(cell => {
                cell.parentElement.setAttribute('aria-selected', String(cell.dataset.day === selected));
                cell.tabIndex = cell.dataset.day === focused ? 0 : -1;
            });
        }

        function paint() {
            const now = dayKey(today());
            month.textContent = fmt({ month: 'long', year: 'numeric' }, utc({ year: shown.year, month: shown.month, day: 1 }), 'UTC');
            const columns = Array.from({ length: 7 }, (_, index) => {
                const day = utc({ year: 2023, month: 1, day: 1 + (first + index) % 7 });        // 1 January 2023 was a Sunday
                return `<span role="columnheader" aria-label="${esc(fmt({ weekday: 'long' }, day, 'UTC'))}">${esc(fmt({ weekday: 'short' }, day, 'UTC').replace(/\.$/, ''))}</span>`;
            });
            const lead = (weekday({ year: shown.year, month: shown.month, day: 1 }) - first + 7) % 7;
            const days = new Date(Date.UTC(shown.year, shown.month, 0)).getUTCDate();
            const cells = Array(lead).fill('<span role="gridcell"></span>');
            for (let day = 1; day <= days; day++) {
                const value = { year: shown.year, month: shown.month, day }, key = dayKey(value);
                const past = key < now;
                cells.push(`<span role="gridcell"><button type="button" tabindex="-1" data-day="${key}" aria-label="${esc(fmt({ weekday: 'long', day: 'numeric', month: 'long' }, utc(value), 'UTC'))}"${past ? ' aria-disabled="true"' : ''}${key === now ? ' aria-current="date"' : ''}>${day}</button></span>`);
            }
            while (cells.length % 7) cells.push('<span role="gridcell"></span>');
            let rows = `<div role="row" class="vd-mailer-weekdays">${columns.join('')}</div>`;
            for (let at = 0; at < cells.length; at += 7) rows += `<div role="row">${cells.slice(at, at + 7).join('')}</div>`;
            grid.innerHTML = rows;
            const current = today();
            node.querySelector('[data-month="-1"]').disabled = shown.year === current.year && shown.month === current.month;
            mark();
        }

        // The roving tab stop follows the shown month and never goes before today.
        function move(key, focus) {
            const now = dayKey(today());
            focused = key < now ? now : key;
            const day = fromKey(focused);
            if (day.year !== shown.year || day.month !== shown.month) { shown = day; paint(); handle.reposition(); }
            else mark();
            if (focus) grid.querySelector(`[data-day="${focused}"]`)?.focus({ preventScroll: true });
        }

        const shift = (key, months) => {
            const day = fromKey(key);
            const target = new Date(Date.UTC(day.year, day.month - 1 + months, 1));
            const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
            return dayKey({ year: target.getUTCFullYear(), month: target.getUTCMonth() + 1, day: Math.min(day.day, last) });
        };

        function pick(date) {
            layer.current()?.node === node && handle.close();
            options.onPick?.(date);
        }

        function submit() {
            const [hour, minute] = String(input.value || '').split(':').map(Number);
            const date = Number.isFinite(minute) ? time.instant(fromKey(selected), hour, minute) : null;
            if (!date || date.getTime() <= Date.now()) {
                error.textContent = t(ctx, 'snooze_future_required');
                error.hidden = false;
                handle.reposition();
                input.focus();
                return;
            }
            pick(date);
        }

        node.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button) return;
            if (button.hasAttribute('data-close-snooze')) handle.close();
            else if (button.dataset.snoozePreset) {
                // Computed at the click, so a picker that stayed open never picks the past.
                const item = presets(new Date(), timezone).find(entry => entry.kind === button.dataset.snoozePreset);
                if (item) pick(item.date);
            } else if (button.dataset.month) {
                move(shift(focused, Number(button.dataset.month)), false);
                if (button.disabled) node.querySelector('[data-month="1"]').focus();
            } else if (button.dataset.day && button.getAttribute('aria-disabled') !== 'true') {
                selected = focused = button.dataset.day;
                error.hidden = true;
                mark();
            } else if (button.hasAttribute('data-snooze-submit')) submit();
        });
        grid.addEventListener('keydown', event => {
            const cell = event.target.closest('[data-day]');
            if (!cell) return;
            const day = fromKey(cell.dataset.day), column = (weekday(day) - first + 7) % 7;
            const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -column, End: 6 - column };
            let next = null;
            if (event.key in steps) next = dayKey(addDays(day, steps[event.key]));
            else if (event.key === 'PageUp' || event.key === 'PageDown') next = shift(cell.dataset.day, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1));
            if (!next) return;
            event.preventDefault();
            event.stopPropagation();
            move(next, true);
        });
        input.addEventListener('input', () => { error.hidden = true; });
        input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } });
        paint();
        handle.reposition();
        return handle;
    }

    // --- Desktop context menu ---------------------------------------------------------------

    // The desktop menu does not take the focus itself, so arrows would also move the list cursor.
    function contextMenu(inst, event, items, returnTo) {
        const show = inst.ctx.showContextMenu;
        event.preventDefault();
        const box = returnTo.getBoundingClientRect();
        const keyboard = !event.clientX && !event.clientY;
        const x = keyboard ? box.left + 24 : event.clientX, y = keyboard ? box.top + 24 : event.clientY;
        if (!show) { inst.layer.menu(returnTo, items, { at: { x, y } }); return; }
        const back = () => { if (returnTo.isConnected) returnTo.focus({ preventScroll: true }); };
        const icons = new Map();
        const wrap = (list, path) => list.map((item, index) => {
            if (item.separator) return item;
            const key = path.concat(String(item.id || index));
            if (item.icon) icons.set(key.join('/'), item.icon);
            const sub = item.items || item.children;
            return Object.assign({}, item, sub ? { items: wrap(sub, key) } : { action: () => { back(); item.action?.(); } });
        });
        show(x, y, wrap(items, []));
        const menu = [...document.body.children].reverse().find(node => node.classList.contains('vd-context-menu'));
        if (!menu) return;
        // The Mailer icon family, so a menu looks like the buttons that do the same.
        menu.querySelectorAll('[data-context-action]').forEach(button => {
            const markup = icon(icons.get(button.dataset.contextAction), 16);
            const slot = markup && button.querySelector('.vd-context-icon');
            if (slot) slot.innerHTML = markup;
        });
        menu.tabIndex = -1;
        (keyboard ? menu.querySelector('.vd-context-item:not(:disabled)') : menu)?.focus({ preventScroll: true });
        const watch = new MutationObserver(() => {
            if (menu.isConnected) return;
            watch.disconnect();
            if (document.activeElement === document.body) back();
        });
        watch.observe(document.body, { childList: true });
    }

    window.MailerPopover = { createLayer, contextMenu, presets };
})();
