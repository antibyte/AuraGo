(function (rootScope) {
    'use strict';

    // Song list that stays fast with any number of songs: only the visible rows
    // exist. Works with mouse, keyboard and touch, and can be put in order by
    // dragging a handle or with Alt + arrow keys.

    const SPARE_ROWS = 6;
    let serial = 0;

    // options: { host, scroller, rowHeight, label, paint(row, item, index), build(row),
    //            onPlay(index), onMenu(index, x, y), onMove(from, to), onRemove(index), onAction(name, index, element) }
    function create(options) {
        const { host, rowHeight } = options;
        const scroller = options.scroller || host;
        const id = 'vd-player-list-' + (++serial);
        const canvas = document.createElement('div');
        const line = document.createElement('div');
        const rows = new Map();
        const pool = [];
        const state = { items: [], cursor: -1, current: -1, frame: 0, drag: null, closed: false, version: 0 };

        canvas.className = 'vd-player-rows';
        canvas.tabIndex = 0;
        canvas.setAttribute('role', 'listbox');
        canvas.setAttribute('aria-label', options.label || '');
        line.className = 'vd-player-dropline';
        line.hidden = true;
        host.appendChild(canvas);
        canvas.appendChild(line);

        function makeRow() {
            const row = document.createElement('div');
            row.className = 'vd-player-row';
            row.setAttribute('role', 'option');
            row.style.height = rowHeight + 'px';
            options.build(row);
            return row;
        }

        function range() {
            const top = canvas.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
            const first = Math.floor(-top / rowHeight) - SPARE_ROWS;
            const count = Math.ceil(scroller.clientHeight / rowHeight) + SPARE_ROWS * 2;
            const from = Math.max(0, Math.min(state.items.length, first));
            return [from, Math.min(state.items.length, Math.max(from, first + count))];
        }

        function paint() {
            state.frame = 0;
            if (state.closed) return;
            const [from, to] = range();
            rows.forEach((row, index) => {
                if (index >= from && index < to) return;
                rows.delete(index);
                row.hidden = true;
                pool.push(row);
            });
            for (let index = from; index < to; index++) {
                let row = rows.get(index);
                if (!row) {
                    row = pool.pop() || canvas.insertBefore(makeRow(), line);
                    row.hidden = false;
                    row.style.transform = `translateY(${index * rowHeight}px)`;
                    row.id = id + '-' + index;
                    row.dataset.index = String(index);
                    row.setAttribute('aria-posinset', String(index + 1));
                    row.version = -1;
                    rows.set(index, row);
                }
                const item = state.items[index];
                if (row.version !== state.version || row.item !== item) {
                    row.version = state.version;
                    row.item = item;
                    row.setAttribute('aria-setsize', String(state.items.length));
                    options.paint(row, item, index);
                }
                mark(row, index);
            }
            if (state.cursor >= 0 && rows.has(state.cursor)) canvas.setAttribute('aria-activedescendant', id + '-' + state.cursor);
            else canvas.removeAttribute('aria-activedescendant');
        }

        function mark(row, index) {
            const current = index === state.current;
            row.classList.toggle('is-current', current);
            row.classList.toggle('is-cursor', index === state.cursor);
            row.setAttribute('aria-selected', String(current));
        }

        function schedule() {
            if (!state.frame && !state.closed) state.frame = requestAnimationFrame(paint);
        }

        function reveal(index, centre) {
            if (index < 0 || index >= state.items.length) return;
            const top = canvas.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
            const y = top + index * rowHeight;
            const view = scroller.clientHeight;
            if (centre) scroller.scrollTop = y - view / 2 + rowHeight / 2;
            else if (y < scroller.scrollTop) scroller.scrollTop = y - 4;
            else if (y + rowHeight > scroller.scrollTop + view) scroller.scrollTop = y + rowHeight - view + 4;
            schedule();
        }

        function setCursor(index) {
            state.cursor = Math.max(-1, Math.min(state.items.length - 1, index));
            if (state.cursor >= 0) reveal(state.cursor);
            schedule();
        }

        function rowOf(event) {
            const row = event.target.closest && event.target.closest('.vd-player-row');
            return row && canvas.contains(row) ? Number(row.dataset.index) : -1;
        }

        canvas.addEventListener('click', event => {
            const index = rowOf(event);
            if (index < 0 || state.dropped) { state.dropped = false; return; }
            state.cursor = index;
            const action = event.target.closest('[data-action]');
            schedule();
            if (action) options.onAction(action.dataset.action, index, action);
            else options.onPlay(index);
        });
        canvas.addEventListener('contextmenu', event => {
            const index = rowOf(event);
            if (index < 0 || !options.onMenu) return;
            event.preventDefault();
            event.stopPropagation();
            state.cursor = index;
            schedule();
            options.onMenu(index, event.clientX, event.clientY);
        });
        canvas.addEventListener('focus', () => {
            // Focus from the keyboard starts at the song that plays.
            if (state.cursor < 0 && canvas.matches(':focus-visible')) setCursor(Math.max(0, state.current));
        });
        canvas.addEventListener('keydown', event => {
            const page = Math.max(1, Math.floor(scroller.clientHeight / rowHeight) - 1);
            const at = state.cursor;
            if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && options.onMove) {
                const to = at + (event.key === 'ArrowUp' ? -1 : 1);
                if (at >= 0 && to >= 0 && to < state.items.length) { options.onMove(at, to); setCursor(to); }
            } else if (event.ctrlKey || event.metaKey || event.altKey) return;
            else if (event.key === 'ArrowDown') setCursor(at + 1);
            else if (event.key === 'ArrowUp') setCursor(Math.max(0, at - 1));
            else if (event.key === 'PageDown') setCursor(at + page);
            else if (event.key === 'PageUp') setCursor(Math.max(0, at - page));
            else if (event.key === 'Home') setCursor(0);
            else if (event.key === 'End') setCursor(state.items.length - 1);
            else if (event.key === 'Enter' && at >= 0) options.onPlay(at);
            else if (event.key === 'Delete' && at >= 0 && options.onRemove) options.onRemove(at);
            else if ((event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) && at >= 0 && options.onMenu) {
                const row = rows.get(at);
                if (row) { const rect = row.getBoundingClientRect(); options.onMenu(at, rect.left + 40, rect.top + rowHeight - 6); }
            } else return;
            event.preventDefault();
            event.stopPropagation();
        });

        // ---- order by dragging the handle

        function dropIndex(clientY) {
            return Math.max(0, Math.min(state.items.length, Math.round((clientY - canvas.getBoundingClientRect().top) / rowHeight)));
        }

        function dragFrame() {
            const drag = state.drag;
            if (!drag) return;
            const box = scroller.getBoundingClientRect();
            const edge = 44;
            const pull = drag.y < box.top + edge ? drag.y - box.top - edge : drag.y > box.bottom - edge ? drag.y - box.bottom + edge : 0;
            if (pull) { scroller.scrollTop += pull * 0.25; schedule(); }
            const to = dropIndex(drag.y);
            line.style.transform = `translateY(${to * rowHeight - 1}px)`;
            drag.to = to;
            requestAnimationFrame(dragFrame);
        }

        function endDrag(commit) {
            const drag = state.drag;
            if (!drag) return;
            state.drag = null;
            line.hidden = true;
            canvas.classList.remove('is-dragging');
            const row = rows.get(drag.from);
            if (row) row.classList.remove('is-dragged');
            const to = drag.to > drag.from ? drag.to - 1 : drag.to;
            if (commit && drag.moved) {
                state.dropped = true;
                setTimeout(() => { state.dropped = false; }, 0);
                if (to !== drag.from) options.onMove(drag.from, to);
            }
        }

        if (options.onMove) {
            canvas.addEventListener('pointerdown', event => {
                if (event.button !== 0 || !event.target.closest('[data-grip]')) return;
                const from = rowOf(event);
                if (from < 0) return;
                event.preventDefault();
                canvas.setPointerCapture(event.pointerId);
                state.drag = { from, to: from, y: event.clientY, start: event.clientY, moved: false };
            });
            canvas.addEventListener('pointermove', event => {
                const drag = state.drag;
                if (!drag) return;
                drag.y = event.clientY;
                if (!drag.moved && Math.abs(drag.y - drag.start) > 4) {
                    drag.moved = true;
                    line.hidden = false;
                    canvas.classList.add('is-dragging');
                    const row = rows.get(drag.from);
                    if (row) row.classList.add('is-dragged');
                    dragFrame();
                }
            });
            canvas.addEventListener('pointerup', () => endDrag(true));
            canvas.addEventListener('pointercancel', () => endDrag(false));
        }

        scroller.addEventListener('scroll', schedule, { passive: true });
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
        if (observer) observer.observe(scroller);

        return {
            element: canvas,
            get items() { return state.items; },
            setItems(items) {
                state.items = items;
                state.version += 1;
                state.cursor = Math.min(state.cursor, items.length - 1);
                canvas.style.height = items.length * rowHeight + 'px';
                schedule();
            },
            // Same songs, new details such as a title from the tags.
            refresh() { state.version += 1; schedule(); },
            setCurrent(index) {
                if (state.current === index) return;
                state.current = index;
                schedule();
            },
            reveal, setCursor,
            focus() { canvas.focus({ preventScroll: true }); if (state.cursor < 0) setCursor(Math.max(0, state.current)); },
            rowAt: index => rows.get(index) || null,
            close() {
                state.closed = true;
                state.drag = null;
                cancelAnimationFrame(state.frame);
                scroller.removeEventListener('scroll', schedule);
                if (observer) observer.disconnect();
                canvas.remove();
            }
        };
    }

    rootScope.AudioPlayerList = Object.freeze({ create });
})(window);
