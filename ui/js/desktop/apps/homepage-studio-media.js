/* Images of the builder: upload, server gallery, AI generation, focal point, optimiser and size report. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const esc = B.esc;
    const imageEndpoint = '/api/desktop/integrations/homepage/studio-image';
    const galleryEndpoint = '/api/image-gallery';
    const KEYS = ['src', 'src2', 'src3'];
    const MAX_EDGE = 1500, MAX_SOURCE = 24 * 1024 * 1024, MAX_DATA_URL = 1500000;
    const PAGE = 24;
    // Same-origin media folders of the file server that can hold pictures. Nothing else is fetched.
    const GALLERY_FOLDER = /^\/files\/(?:generated_images|browser_screenshots|browser_downloads|downloads|documents|frigate_media|go2rtc\/snapshots|3d_printer_media)(?:\/[^/]+){1,4}\.(?:png|jpe?g|webp)$/i;
    // The file server sends raw or percent-encoded names. The browser normalises first (dot segments, %2e, spaces,
    // umlauts) and only the normalised same-origin path is checked and used. Returns '' when it is not acceptable.
    function galleryPath(path) {
        if (typeof path !== 'string' || !path.startsWith('/files/') || /[\\]|%2f|%5c/i.test(path)) return '';
        try {
            const u = new URL(path, location.origin);
            return u.origin === location.origin && !u.search && !u.hash && GALLERY_FOLDER.test(u.pathname) ? u.pathname : '';
        } catch (_) { return ''; }
    }
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const bytesOf = src => {
        const data = src.slice(src.indexOf(',') + 1);
        return Math.floor(data.length * 3 / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0);
    };
    const format = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB';
    const idle = () => new Promise(resolve => setTimeout(resolve, 0));

    // Draws the source at most maxW x maxH (never enlarged) and encodes it as WebP. The canvas keeps alpha.
    function encode(source, sw, sh, maxW, maxH, quality) {
        const ratio = Math.min(1, maxW / sw, maxH / sh);
        const buffer = document.createElement('canvas');
        buffer.width = Math.max(1, Math.round(sw * ratio));
        buffer.height = Math.max(1, Math.round(sh * ratio));
        buffer.getContext('2d').drawImage(source, 0, 0, buffer.width, buffer.height);
        return buffer.toDataURL('image/webp', quality);
    }

    function create(ed) {
        const { state, label, signal: lifetime, q, all, api } = ed;
        let ready = false, job = null, focus = null, optimising = null;

        // Resizes to at most 1500 px and re-encodes as WebP. Phone photos are turned upright.
        async function prepare(file) {
            let bitmap;
            try {
                if (file.size > MAX_SOURCE || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error();
                bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
                return encode(bitmap, bitmap.width, bitmap.height, MAX_EDGE, MAX_EDGE, .82);
            } finally { bitmap?.close(); }
        }
        // Replaces a photo of an existing block, otherwise a drop target of the drag engine
        // ({kind, ...} or the legacy {slot}) receives a new image block.
        function place(src, target) {
            if (target.path !== undefined) {
                if (target.path !== state.path) ed.select(target.path);
                return ed.commit(() => { ed.block(target.path)['src' + (target.suffix || '')] = src; });
            }
            const block = { ...(ed.arrange?.make('image') || B.makeBlock('image', label)), src, caption: '' };
            const to = target.slot && !target.kind ? { kind: 'list', slot: target.slot, index: B.locate(state.page, B.keyOf(target.slot, 0)).list.length } : target;
            return !!ed.arrange?.drop({ from: 'new', blocks: [block], section: false }, to);
        }
        // target: {path, suffix} replaces a photo of an existing block, otherwise a drop target inserts an image.
        async function upload(file, target = {}) {
            const replace = target.path !== undefined;
            if (!file || !ed.canEdit() || (replace && !ed.block(target.path))) return false;
            if (replace && target.path !== state.path) ed.select(target.path);
            const current = ed.revision(), path = state.path;
            try {
                const src = await prepare(file);
                if (lifetime.aborted || current !== ed.revision() || (replace && path !== state.path)) return false;
                if (src.length > MAX_DATA_URL) { ed.message('tooLarge', true); return false; }
                return place(src, target);
            } catch (_) {
                if (!lifetime.aborted) ed.message('invalid', true);
                return false;
            }
        }
        async function check() {
            ready = false;
            for (const el of all('[data-ai]')) el.hidden = true;
            try {
                const data = await api(imageEndpoint, { signal: lifetime });
                if (lifetime.aborted || ed.lock) return;
                ready = data?.ready === true;
                for (const el of all('[data-ai]')) el.hidden = !ready;
            } catch (_) { /* Optional. Uploads remain available without a provider. */ }
        }

        // ---- dialogs (AI and gallery share one slot) -----------------------------------------------
        function dismiss() {
            if (!job) return;
            const current = job;
            job = null;
            current.controller.abort();
            current.stop?.();
            current.layer.remove();
            ed.busy = false;
            if (!ed.lock && current.trigger?.isConnected) current.trigger.focus();
        }
        function trap(layer, close) {
            layer.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); close(); }
                if (e.key !== 'Tab') return;
                const controls = [...layer.querySelectorAll('textarea,input,button,select')]
                    .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[hidden]'));
                const first = controls[0], last = controls.at(-1);
                if (!first) return;
                if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
            });
        }
        function ai(trigger, target = { path: state.path, suffix: trigger?.dataset.ai || '' }) {
            const suffix = target.suffix || '', block = ed.block(target.path);
            if (job || !ready || !ed.canEdit() || !block || !('src' + suffix in block)) return;
            const layer = document.createElement('div');
            layer.className = 'hpb-ai';
            const title = label(block.type) + (block.type === 'gallery' ? ' · ' + label('image') + ' ' + (suffix || '1') : '');
            layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${esc(label('ai'))}">
                <h3>${esc(label('ai'))}</h3><span>${esc(title)}</span>
                <label>${esc(label('aiPrompt'))}<textarea rows="4" maxlength="2000" data-prompt></textarea></label>
                <small>${esc(label('aiNotice'))}</small>
                <div role="status" hidden></div>
                <img alt="" hidden>
                <label hidden>${esc(label('alt'))}<input type="text" maxlength="1500" data-alt></label>
                <div class="hpb-row">
                    ${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[data-prompt]', scope: '.hpb-ai' }) : ''}
                    <button type="button" data-cancel>${esc(label('cancel'))}</button>
                    <button type="button" data-generate disabled>${esc(label('aiGenerate'))}</button>
                    <button type="button" data-insert hidden>${esc(label('aiInsert'))}</button>
                </div></section>`;
            const mine = { layer, trigger, controller: new AbortController() };
            const { signal } = mine.controller;
            job = mine;
            ed.busy = true;
            ed.shell.append(layer);
            const prompt = layer.querySelector('[data-prompt]'), alt = layer.querySelector('[data-alt]');
            const generate = layer.querySelector('[data-generate]'), insert = layer.querySelector('[data-insert]');
            const status = layer.querySelector('[role=status]'), preview = layer.querySelector('img'), mic = layer.querySelector('[data-vd-dictate]');
            const current = () => job === mine && !ed.lock && !signal.aborted && ed.block(target.path) === block;
            prompt.addEventListener('input', () => { generate.disabled = !prompt.value.trim(); });
            layer.querySelector('[data-cancel]').addEventListener('click', dismiss);
            trap(layer, dismiss);
            generate.addEventListener('click', async () => {
                if (!current() || generate.disabled || !prompt.value.trim()) return;
                prompt.disabled = generate.disabled = true;
                if (mic) mic.disabled = true;
                status.hidden = false;
                status.textContent = label('aiWorking');
                layer.querySelector('[data-cancel]').focus();
                try {
                    const result = await api(imageEndpoint, { method: 'POST', signal,
                        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: prompt.value.trim() }) });
                    if (!current()) return;
                    if (!/^\/files\/generated_images\/[\w-]+\.(?:png|jpe?g|webp)$/i.test(result?.url)) throw new Error();
                    const response = await fetch(result.url, { signal, mode: 'same-origin', redirect: 'error' });
                    if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_SOURCE) throw new Error();
                    const src = await prepare(await response.blob());
                    if (!current()) return;
                    if (src.length > MAX_DATA_URL) { status.textContent = label('tooLarge'); generate.hidden = true; return; }
                    preview.src = src;
                    status.hidden = generate.hidden = true;
                    preview.hidden = insert.hidden = alt.parentNode.hidden = false;
                    alt.focus();
                } catch (err) {
                    if (!current()) return;
                    status.textContent = label(err.status === 429 ? 'aiLimit' : 'aiFailed');
                    prompt.disabled = generate.disabled = false;
                    if (mic) mic.disabled = false;
                }
            });
            insert.addEventListener('click', () => {
                if (!current() || insert.hidden) return;
                dismiss();
                ed.commit(() => {
                    block['src' + suffix] = preview.src;
                    block['alt' + suffix] = alt.value;
                });
                q(`[data-key="alt${suffix}"]`)?.focus();
            });
            prompt.focus();
        }

        // ---- image picker: upload, server gallery, AI ------------------------------------------------
        function pick(target = { path: state.path, suffix: '' }) {
            const suffix = target.suffix || '', replace = target.path !== undefined;
            const block = replace ? ed.block(target.path) : null;
            if (job || !ed.canEdit() || (replace && (!block || !('src' + suffix in block)))) return false;
            const trigger = document.activeElement;
            const layer = document.createElement('div');
            layer.className = 'hpb-pick';
            const withAI = ready && replace;
            layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${esc(label('pickImage'))}">
                <h3>${esc(label('pickImage'))}</h3>
                <div class="hpb-pick-ways">
                    <div class="hpb-pick-drop" data-drop>
                        <button type="button" data-upload>${ed.Ic?.svg('upload', { size: 16 }) || ''}${esc(label('pickUpload'))}</button>
                        <span>${esc(label('pickDrop'))}</span>
                        <input type="file" hidden data-file accept="image/jpeg,image/png,image/webp" data-vd-picker="homepage-studio" data-vd-picker-path="Pictures">
                    </div>
                    ${withAI ? `<button type="button" class="hpb-pick-ai" data-ai-open><span aria-hidden="true">✦</span> ${esc(label('ai'))}</button>` : ''}
                </div>
                <div class="hpb-pick-head">
                    <h4>${esc(label('galleryTitle'))}</h4>
                    <input type="search" data-query maxlength="200" placeholder="${esc(label('gallerySearch'))}" aria-label="${esc(label('gallerySearch'))}">
                </div>
                <div class="hpb-pick-grid" role="group" aria-label="${esc(label('galleryTitle'))}"></div>
                <div class="hpb-pick-state" role="status"></div>
                <div class="hpb-row">
                    <button type="button" data-more hidden>${esc(label('galleryMore'))}</button>
                    <button type="button" data-cancel>${esc(label('cancel'))}</button>
                </div></section>`;
            const mine = { layer, trigger, controller: new AbortController() };
            const { signal } = mine.controller;
            job = mine;
            ed.busy = true;
            ed.shell.append(layer);
            const grid = layer.querySelector('.hpb-pick-grid'), note = layer.querySelector('.hpb-pick-state');
            const more = layer.querySelector('[data-more]'), search = layer.querySelector('[data-query]');
            const file = layer.querySelector('[data-file]'), drop = layer.querySelector('[data-drop]');
            const current = () => job === mine && !ed.lock && !signal.aborted && (!replace || ed.block(target.path) === block);
            let offset = 0, request = null, timer = 0, choosing = false;
            mine.stop = () => clearTimeout(timer);

            function setNote(key, retry = false) {
                note.textContent = key ? label(key) : '';
                note.hidden = !key;
                if (!retry) return;
                const again = document.createElement('button');
                again.type = 'button';
                again.dataset.retry = '';
                again.textContent = label('retry');
                again.addEventListener('click', () => load(false));
                note.append(' ', again);
            }
            function tile(item, web) {
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.src = web;
                button.tabIndex = grid.childElementCount ? -1 : 0;
                const name = String(item.prompt || item.filename || '').slice(0, 160);
                button.title = name;
                button.setAttribute('aria-label', name || label('image'));
                const img = new Image();
                img.loading = 'lazy';
                img.decoding = 'async';
                img.alt = '';
                img.src = web;
                // A file that cannot be loaded shows the neutral tile with its name instead of the broken icon.
                img.addEventListener('error', () => {
                    img.remove();
                    button.classList.add('is-broken');
                    const caption = document.createElement('span');
                    caption.textContent = name || label('image');
                    button.append(caption);
                }, { once: true });
                button.append(img);
                return button;
            }
            async function load(reset) {
                if (reset) { request?.abort(); offset = 0; grid.replaceChildren(); more.hidden = true; }
                else if (request && !request.signal.aborted && request.busy) return;
                const ctl = request = new AbortController();
                ctl.busy = true;
                signal.addEventListener('abort', () => ctl.abort(), { once: true });
                setNote('galleryLoading');
                more.disabled = true;
                try {
                    const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
                    if (search.value.trim()) params.set('q', search.value.trim());
                    const data = await api(galleryEndpoint + '?' + params, { signal: ctl.signal });
                    if (request !== ctl || !current()) return;
                    const list = Array.isArray(data?.images) ? data.images : [];
                    offset += list.length;
                    for (const item of list) { const web = galleryPath(item?.web_path); if (web) grid.append(tile(item, web)); }
                    const total = Number(data?.total) || 0;
                    more.hidden = !list.length || offset >= total;
                    setNote(grid.childElementCount || !more.hidden ? '' : 'galleryEmpty');
                } catch (_) {
                    if (request !== ctl || !current()) return;
                    setNote('galleryFailed', true);
                } finally {
                    ctl.busy = false;
                    more.disabled = false;
                }
            }
            async function choose(src) {
                if (choosing || !current()) return;
                choosing = true;
                grid.setAttribute('aria-busy', 'true');
                grid.inert = true;
                setNote('pickFetching');
                layer.querySelector('[data-cancel]').focus();
                try {
                    const response = await fetch(src, { signal, mode: 'same-origin', redirect: 'error' });
                    if (!response.ok || Number(response.headers.get('Content-Length')) > MAX_SOURCE) throw new Error();
                    const data = await prepare(await response.blob());
                    if (!current()) return;
                    if (data.length > MAX_DATA_URL) { setNote('tooLarge'); throw new Error('large'); }
                    dismiss();
                    place(data, target);
                } catch (err) {
                    if (!current()) return;
                    if (err.message !== 'large') setNote('pickFailed');
                    choosing = false;
                    grid.inert = false;
                    grid.removeAttribute('aria-busy');
                }
            }
            function file1(chosen) {
                if (!chosen || !current()) return;
                dismiss();
                upload(chosen, target);
            }
            // Arrow keys move through the grid; the row above or below is found by position.
            function navigate(e) {
                const tiles = [...grid.children], at = tiles.indexOf(e.target);
                if (at < 0) return;
                const row = tiles.filter(t => t.offsetTop === tiles[0].offsetTop).length || 1;
                const next = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - row, ArrowDown: at + row, Home: 0, End: tiles.length - 1 }[e.key];
                if (next === undefined) return;
                e.preventDefault();
                const to = tiles[clamp(next, 0, tiles.length - 1)];
                for (const t of tiles) t.tabIndex = t === to ? 0 : -1;
                to.focus();
            }

            trap(layer, dismiss);
            layer.addEventListener('keydown', navigate);
            layer.querySelector('[data-cancel]').addEventListener('click', dismiss);
            layer.querySelector('[data-upload]').addEventListener('click', () => file.click());
            file.addEventListener('change', () => file1(file.files[0]));
            layer.querySelector('[data-ai-open]')?.addEventListener('click', () => { dismiss(); ai(trigger, target); });
            grid.addEventListener('click', e => {
                const button = e.target.closest('[data-src]');
                const web = button && galleryPath(button.dataset.src);
                if (web) choose(web);
            });
            more.addEventListener('click', () => load(false));
            search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => current() && load(true), 300); });
            // Files dropped anywhere in the dialog must neither navigate away nor reach the stage drop handler.
            for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
                layer.addEventListener(type, e => {
                    e.stopPropagation();
                    e.preventDefault();
                    if (type === 'dragenter' || type === 'dragover') drop.classList.toggle('is-over', !!e.target.closest('[data-drop]'));
                    else drop.classList.remove('is-over');
                    if (type === 'drop' && e.target.closest('[data-drop]')) file1(e.dataTransfer?.files?.[0]);
                });
            }
            layer.querySelector('[data-upload]').focus();
            load(true);
            return true;
        }

        // ---- focal point -----------------------------------------------------------------------------
        function endFocal(apply) {
            const f = focus;
            if (!f) return;
            focus = null;
            for (const off of f.offs) off();
            f.frame.parentNode?.classList.remove('is-focal');
            f.frame.remove();
            const changed = apply && ed.revision() === f.rev && (f.fx !== f.fx0 || f.fy !== f.fy0);
            if (changed) {
                ed.commit(() => {
                    const block = ed.block(f.path);
                    if (!block) return;
                    block.design = { ...(block.design || {}), focalX: f.fx, focal: f.fy };
                });
            }
            ed.canvas.preview(null);
            ed.canvas.focus?.(f.path);
        }
        function focal(path = state.path) {
            const block = ed.block(path), cv = ed.canvas, overlay = ed.q('.hpb-overlay');
            if (focus || job || !cv || !overlay || !ed.canEdit() || !block || !block.src) return false;
            const imageOf = () => {
                const el = cv.el(path);
                return el && (el.matches(':is(img,.art)') ? el : el.querySelector(':is(img,.art)'));
            };
            if (!imageOf()) return false;
            if (path !== state.path) ed.select(path);
            const design = block.design || {};
            const frame = document.createElement('div');
            frame.className = 'hpb-focal';
            frame.innerHTML = `<button type="button" class="hpb-focal-handle" role="slider" aria-valuemin="0" aria-valuemax="100"
                aria-label="${esc(label('focalMode'))}"></button><span class="hpb-focal-hint">${esc(label('focalHelp'))}</span>`;
            const handle = frame.firstElementChild;
            const f = focus = { path, frame, rev: ed.revision(), offs: [], fx: design.focalX ?? 50, fy: design.focal ?? 50 };
            f.fx0 = f.fx;
            f.fy0 = f.fy;
            const rule = (x, y) => `.sheet .part.b${path.replaceAll('.', '-')} :is(img,.art){object-position:${x}% ${y}%!important}`;
            const set = (x, y) => {
                f.fx = clamp(Math.round(x), 0, 100);
                f.fy = clamp(Math.round(y), 0, 100);
                handle.style.left = f.fx + '%';
                handle.style.top = f.fy + '%';
                handle.setAttribute('aria-valuenow', String(f.fx));
                handle.setAttribute('aria-valuetext', f.fx + '% · ' + f.fy + '%');
                cv.preview(rule(f.fx, f.fy));
            };
            // The handle sits at fx/fy percent of the frame, which is where object-position puts that image point.
            const position = () => {
                const image = imageOf();
                if (!image) { endFocal(false); return; }
                const r = image.getBoundingClientRect();
                const from = cv.toPaper(r.left, r.top), to = cv.toPaper(r.right, r.bottom);
                const a = cv.toOverlay(from.x, from.y), b = cv.toOverlay(to.x, to.y);
                Object.assign(frame.style, { left: a.x + 'px', top: a.y + 'px', width: b.x - a.x + 'px', height: b.y - a.y + 'px' });
            };
            const fromPointer = e => {
                const r = frame.getBoundingClientRect();
                set((e.clientX - r.left) / (r.width || 1) * 100, (e.clientY - r.top) / (r.height || 1) * 100);
            };
            const listen = (target, type, fn, capture = false) => {
                target.addEventListener(type, fn, capture);
                f.offs.push(() => target.removeEventListener(type, fn, capture));
            };
            listen(frame, 'pointerdown', e => {
                if (e.button !== 0) return;
                e.stopPropagation();
                e.preventDefault();
                frame.setPointerCapture(e.pointerId);
                f.dragging = true;
                fromPointer(e);
                handle.focus({ preventScroll: true });
            });
            listen(frame, 'pointermove', e => { if (f.dragging) fromPointer(e); });
            listen(frame, 'pointerup', () => { f.dragging = false; });
            listen(frame, 'pointercancel', () => { f.dragging = false; });
            // The drag engine listens on the shell in the bubble phase; this runs before it.
            listen(ed.shell, 'pointerdown', e => {
                if (frame.contains(e.target)) return;
                const inStage = !!e.target.closest?.('.hpb-stage');
                if (inStage) { e.stopPropagation(); e.preventDefault(); }
                endFocal(ed.revision() === f.rev);
            }, true);
            listen(window, 'keydown', e => {
                if (ed.revision() !== f.rev) { endFocal(false); return; }
                if (!frame.contains(e.target) && e.target.closest?.('input,textarea,select,[contenteditable]')) return;
                const step = e.shiftKey ? 10 : 1;
                const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
                if (move) set(f.fx + move[0], f.fy + move[1]);
                else if (e.key === 'Enter') endFocal(true);
                else if (e.key === 'Escape') endFocal(false);
                else return;
                e.preventDefault();
                e.stopImmediatePropagation();
            }, true);
            for (const type of ['layout', 'zoom']) f.offs.push(ed.on(type, position));
            for (const type of ['commit', 'device']) f.offs.push(ed.on(type, () => endFocal(false)));
            f.offs.push(ed.on('gesture', detail => { if (detail?.cancelled) endFocal(false); }));
            overlay.classList.add('is-focal');
            overlay.append(frame);
            position();
            set(f.fx, f.fy);
            handle.focus({ preventScroll: true });
            return true;
        }

        // ---- sizes and optimiser -----------------------------------------------------------------------
        function sizes() {
            const items = [];
            B.walk(state.page, (block, path) => {
                for (const key of KEYS) if (typeof block[key] === 'string' && block[key]) items.push({ path, key, bytes: bytesOf(block[key]) });
            });
            return { items, total: items.reduce((sum, item) => sum + item.bytes, 0) };
        }
        // Widest rendered frame of every embedded image over desktop, tablet and phone widths.
        function frames(page) {
            const widest = Math.max(page.width || 1120, ...page.blocks.filter(b => b.type === 'free').map(b => b.w || 0));
            const ids = new Map(), result = new Map();
            const mount = document.createElement('div');
            mount.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none';
            mount.inert = true;
            (ed.q('.hpb-world') || ed.shell).append(mount);
            try {
                const root = mount.attachShadow({ mode: 'open' });
                const style = document.createElement('style');
                style.textContent = B.styles + B.designCSS(page, true);
                const template = document.createElement('template');
                // The pictures are replaced by tiny placeholders, so measuring never decodes anything.
                template.innerHTML = B.render(page, true, { image: src => 'data:,' + (ids.has(src) ? ids.get(src) : ids.set(src, ids.size).get(src)) });
                root.append(style, template.content);
                const byId = [...ids.keys()];
                for (const width of [Math.max(1280, widest + 160), 768, 390]) {
                    mount.style.width = width + 'px';
                    for (const img of root.querySelectorAll('img')) {
                        const src = byId[Number(img.getAttribute('src').slice(6))];
                        if (src) result.set(src, Math.max(result.get(src) || 0, img.getBoundingClientRect().width));
                    }
                }
            } finally { mount.remove(); }
            return result;
        }
        async function reencode(src, frame) {
            const img = new Image();
            img.src = src;
            await img.decode();
            const wanted = Math.min(MAX_EDGE, Math.max(64, Math.ceil(frame * 2)));
            const out = encode(img, img.naturalWidth, img.naturalHeight, wanted, Infinity, .82);
            return out.length <= src.length * .95 ? out : src;
        }
        async function run() {
            const start = ed.revision(), page = state.page;
            const none = { count: 0, before: 0, after: 0 };
            if (!ed.canEdit() || !page) return none;
            const needs = frames(page), uses = new Map();
            B.walk(page, block => { for (const key of KEYS) if (typeof block[key] === 'string' && needs.has(block[key])) uses.set(block[key], (uses.get(block[key]) || 0) + 1); });
            const better = new Map();
            let before = 0, after = 0, count = 0;
            for (const [src, n] of uses) {
                await idle();
                if (lifetime.aborted || start !== ed.revision() || !ed.canEdit() || !needs.get(src)) return none;
                let out = src;
                try { out = await reencode(src, needs.get(src)); } catch (_) { /* Undecodable pictures stay as they are. */ }
                before += bytesOf(src) * n;
                after += bytesOf(out) * n;
                if (out !== src) { better.set(src, out); count += n; }
            }
            if (lifetime.aborted || start !== ed.revision() || !ed.canEdit()) return none;
            if (!better.size) { ed.message('optimiseNone'); return { count: 0, before, after: before }; }
            ed.commit(target => B.walk(target, block => {
                for (const key of KEYS) if (better.has(block[key])) block[key] = better.get(block[key]);
            }));
            ed.notice('optimised', { vars: { size: format(before - after) } });
            return { count, before, after };
        }
        function optimise() {
            optimising ||= run().finally(() => { optimising = null; });
            return optimising;
        }

        function dispose() {
            endFocal(false);
            dismiss();
        }
        return {
            prepare, upload, check, ai, pick, focal, optimise, sizes, dismiss, dispose,
            ready: () => ready, active: () => !!job || !!focus
        };
    }

    window.HomepageStudioMedia = { create };
})();
