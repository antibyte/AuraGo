/* Shadow DOM keeps the site typography separate from desktop themes. Drag
   operations carry a block type or a path into the current document only. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const editing = `
.part{min-height:22px;cursor:pointer}
.part:hover,.part:focus-visible{outline:2px dashed var(--mark);outline-offset:-2px}
.part.selected{outline:2px solid var(--mark);outline-offset:-2px}
.grip{position:absolute;top:3px;left:3px;border:0;border-radius:4px;padding:0;line-height:28px;width:25px;font-size:21px;background:var(--mark);color:white;cursor:grab;z-index:2;touch-action:none;opacity:0}
.part:hover>.grip,.grip:focus-visible,.selected>.grip{opacity:1}
[data-field]{cursor:text;outline:none;white-space:pre-wrap;min-width:1ch}
[data-field]:focus{box-shadow:0 2px var(--mark)}
[data-field]:empty::before{content:'…';opacity:.55}
.col{min-height:68px;outline:1px dashed color-mix(in srgb,var(--mark) 55%,transparent)}
.col:empty::after{content:'+';display:grid;place-items:center;min-height:68px;color:var(--mark);font-size:28px}
.col.active{outline:2px solid var(--mark)}
.sheet .photo-target{outline:4px solid var(--mark);outline-offset:-4px}
@media(hover:none){.grip{opacity:1}}
`;

    function create(deps) {
        const { area, palette, state, select, commit, signal, label } = deps;
        const host = area.querySelector('.hpb-paper');
        const shadow = host.attachShadow({ mode: 'open' });
        const line = area.querySelector('.hpb-drop');
        let drag = null;
        let pointer = null;
        let slot = null;
        let device = 'fluid';
        function on(el, event, fn, options) {
            el.addEventListener(event, fn, { ...options, signal });
        }

        function resize() {
            const available = Math.max(160, area.clientWidth - 32);
            const width = ({ mobile: 390, tablet: 768, desktop: 1280 })[device] || available;
            host.style.width = width + 'px';
            host.style.zoom = Math.min(1, available / width);
        }
        // Changing the page width can itself change the scrollable area.
        // Coalesce resize notifications and write outside the observer pass.
        let frame = 0;
        const observer = new ResizeObserver(() => {
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; resize(); });
        });
        observer.observe(area);
        signal.addEventListener('abort', () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        }, { once: true });

        function highlight(scroll) {
            shadow.querySelector('.part.selected')?.classList.remove('selected');
            shadow.querySelector('.col.active')?.classList.remove('active');
            if (state.preview) return;
            const selected = shadow.querySelector(`[data-block="${state.path}"]`);
            selected?.classList.add('selected');
            if (state.slot) shadow.querySelector(`[data-slot="${state.slot}"]`)?.classList.add('active');
            if (scroll && selected) selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        function draw(scroll) {
            const edit = !state.preview;
            shadow.innerHTML = '<style>' + B.styles + B.designCSS(state.page) + (edit ? editing : '') + '</style>' + B.render(state.page, edit);
            shadow.querySelectorAll('[data-grip]').forEach(grip => {
                const b = B.locate(state.page, grip.dataset.grip).block;
                grip.setAttribute('aria-label', label('move') + ' · ' + label(b.type));
                grip.title = label('move');
            });
            host.lang = state.page.lang;
            area.classList.toggle('is-empty', edit && !state.page.blocks.length);
            resize();
            highlight(scroll);
        }
        function choose(el) {
            const path = el.closest('[data-block]')?.dataset.block || '';
            const column = el.closest('[data-slot]');
            const destination = column && path.split('.').length === 1 ? column.dataset.slot : '';
            if (state.path !== path || state.slot !== destination) select(path, destination);
        }
        on(shadow, 'click', e => {
            const link = e.target.closest('a');
            if (link || (!state.preview && e.target.closest('summary'))) e.preventDefault();
            if (!state.preview) {
                choose(e.target);
                return;
            }
            const href = link?.getAttribute('href');
            if (!href) return;
            if (href.startsWith('#')) shadow.getElementById(href.slice(1))?.scrollIntoView({ block: 'start' });
            else if (B.filename.test(href)) deps.openPage(href);
            else if (B.validLink(href)) window.open(href, '_blank', 'noopener,noreferrer');
        });
        on(shadow, 'focusin', e => {
            if (state.preview || !e.target.matches('[data-field],.grip')) return;
            choose(e.target);
        });
        on(shadow, 'input', e => {
            if (state.preview || !e.target.matches('[data-field]')) return;
            const path = e.target.closest('[data-block]').dataset.block;
            const key = e.target.dataset.field;
            const value = e.target.innerText.replace(/\r/g, '');
            commit(page => {
                const b = B.locate(page, path).block;
                if (key.startsWith('link')) b.links[Number(key.slice(4))].label = value;
                else if (b.items) b.items[Number(key)] = value;
                else B.editText(b, key, value);
            }, 'field:' + path + ':' + key, 'inline');
        });
        // The text editor accepts plain text only. Never allow drop navigation
        // or a native HTML drop into a contenteditable field.
        on(shadow, 'keydown', e => {
            if (state.preview) return;
            const path = e.target.closest('[data-block]')?.dataset.block;
            if (e.target.matches('[data-field]')) {
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.blur(); }
                return;
            }
            if (!path) return;
            if (['Enter', ' '].includes(e.key)) { e.preventDefault(); choose(e.target); }
            if (e.altKey && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
                e.preventDefault();
                choose(e.target);
                deps.action(e.key === 'ArrowUp' ? 'up' : 'down');
                shadow.querySelector('.selected>.grip')?.focus();
            }
        });

        function source(el) {
            if (el.dataset.type) return { type: el.dataset.type };
            const path = el.dataset.grip;
            return { path, type: B.locate(state.page, path).block.type };
        }
        function end() {
            line.hidden = true;
            area.classList.remove('dragging');
            drag = pointer = slot = null;
        }
        function targetAt(x, y) {
            line.hidden = true;
            slot = null;
            const rect = area.getBoundingClientRect();
            if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
            if (y < rect.top + 34) area.scrollTop -= 14;
            else if (y > rect.bottom - 34) area.scrollTop += 14;
            const inside = shadow.elementFromPoint(x, y);
            const col = !B.columns(drag?.type) && inside?.closest('[data-slot]');
            const list = col || shadow.querySelector('.sheet');
            const children = [...list.querySelectorAll(':scope > [data-block]')].filter(el => el.offsetHeight);
            const before = children.find(el => {
                const box = el.getBoundingClientRect();
                return y < box.top + box.height / 2;
            });
            const bounds = list.getBoundingClientRect();
            const top = before ? before.getBoundingClientRect().top : children.at(-1)?.getBoundingClientRect().bottom ?? bounds.top;
            line.style.left = (bounds.left - rect.left + area.scrollLeft) + 'px';
            line.style.top = (top - rect.top + area.scrollTop) + 'px';
            line.style.width = bounds.width + 'px';
            line.hidden = false;
            const path = col ? col.dataset.slot : '';
            slot = { path, index: before ? Number(before.dataset.block.split('.').at(-1)) : B.locate(state.page, B.keyOf(path, 0)).list.length };
        }
        function finish(x, y) {
            if (!drag) return;
            targetAt(x, y);
            const from = drag;
            const to = slot;
            end();
            if (to) insert(from, to);
        }

        for (const root of [palette, shadow]) {
            on(root, 'dragstart', e => {
                const el = e.target.closest('[data-type],[data-grip]');
                if (!el || state.preview) { e.preventDefault(); return; }
                drag = source(el);
                e.dataTransfer.effectAllowed = drag.path ? 'move' : 'copy';
                e.dataTransfer.setData('application/x-aurago-block', drag.type);
                area.classList.add('dragging');
            });
            on(root, 'dragend', end);
            on(root, 'pointerdown', e => {
                const el = e.target.closest('[data-grip],[data-type] .hpb-symbol');
                if (!el || state.preview || e.pointerType === 'mouse') return;
                const origin = el.closest('[data-type],[data-grip]');
                pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, from: source(origin) };
                el.setPointerCapture(e.pointerId);
            });
            on(root, 'pointermove', e => {
                if (!pointer || e.pointerId !== pointer.id) return;
                if (!drag && Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) < 7) return;
                drag = pointer.from;
                area.classList.add('dragging');
                targetAt(e.clientX, e.clientY);
            });
            on(root, 'pointerup', e => {
                if (!pointer || e.pointerId !== pointer.id) return;
                if (drag) {
                    e.preventDefault();
                    const suppress = evt => { evt.preventDefault(); evt.stopPropagation(); };
                    root.addEventListener('click', suppress, { once: true, capture: true, signal });
                    setTimeout(() => root.removeEventListener('click', suppress, true), 400);
                    finish(e.clientX, e.clientY);
                }
                end();
            });
            // A native mouse drag fires pointercancel immediately after
            // dragstart. It is owned by dragend, not by the touch gesture.
            on(root, 'pointercancel', e => { if (pointer?.id === e.pointerId) end(); });
        }
        // Desktop file drops never supply markup. Replacing an existing photo
        // keeps the block and its layout; dropping elsewhere inserts a block.
        function clearPhoto() {
            shadow.querySelector('.photo-target')?.classList.remove('photo-target');
            line.hidden = true;
        }
        function fileTarget(e) {
            clearPhoto();
            if (state.preview || !e.dataTransfer?.types.includes('Files')) return;
            const hit = shadow.elementFromPoint(e.clientX, e.clientY);
            const cover = hit?.closest('.hero,.split');
            const target = cover && B.locate(state.page,cover.dataset.block).block.design?.layout === 'cover'
                ? cover.querySelector('img,.art') : hit?.closest('img,.art');
            const part = target?.closest('[data-block]');
            if (part) {
                target.classList.add('photo-target');
                const index = [...part.querySelectorAll('img,.art')].indexOf(target);
                return { path: part.dataset.block, suffix: index ? String(index + 1) : '' };
            }
            targetAt(e.clientX,e.clientY);
            return slot && { slot };
        }
        on(area, 'dragover', e => {
            e.preventDefault();
            if (!drag) {
                if (fileTarget(e)) e.dataTransfer.dropEffect = 'copy';
                return;
            }
            e.dataTransfer.dropEffect = drag.path ? 'move' : 'copy';
            targetAt(e.clientX, e.clientY);
        });
        on(area, 'drop', e => {
            e.preventDefault();
            e.stopPropagation();
            if (!drag) {
                const target = fileTarget(e);
                clearPhoto();
                if (target) deps.dropPhoto(e.dataTransfer.files[0],target);
                return;
            }
            finish(e.clientX, e.clientY);
        });
        on(area, 'dragleave', e => { if (!area.contains(e.relatedTarget)) clearPhoto(); });

        function insert(from, to) {
            if (state.preview || !B.types.includes(from.type) || (to.path && B.columns(from.type))) return;
            commit(page => {
                const slot = B.locate(page, B.keyOf(to.path, to.index));
                let at = to.index;
                let block = from.copy || B.makeBlock(from.type, label);
                if (from.path) {
                    const old = B.locate(page, from.path);
                    block = old.list.splice(old.index, 1)[0];
                    if (old.list === slot.list && old.index < at) at--;
                }
                slot.list.splice(at, 0, block);
                // Moving a preceding row into a column shifts the column path.
                const parent = to.path && page.blocks.findIndex(b => b.cols?.includes(slot.list));
                const path = to.path ? parent + '.' + to.path.split('.')[1] : '';
                state.path = B.keyOf(path, at);
                state.slot = '';
            });
        }
        function add(type, copy) {
            const nested = !B.columns(type);
            const parts = state.path.split('.');
            const path = nested ? state.slot || (parts.length === 3 ? parts.slice(0, 2).join('.') : '') : '';
            let index = state.page.blocks.length;
            if (path && state.slot) index = B.locate(state.page, path + '.0').list.length;
            else if (state.path) index = Number(path ? parts[2] : parts[0]) + 1;
            insert({ type, copy }, { path, index });
        }
        return { draw, highlight, add, insert, device(value) { device = value; resize(); } };
    }

    window.HomepageStudioCanvas = { create };
})();
