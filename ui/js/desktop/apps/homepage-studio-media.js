/* Images of the builder: upload, AI generation and (later) gallery picker, focal point and optimiser. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const esc = B.esc;
    const imageEndpoint = '/api/desktop/integrations/homepage/studio-image';

    function create(ed) {
        const { state, label, signal: lifetime, q, all, api } = ed;
        let ready = false, job = null;

        // Resizes to at most 1500 px and re-encodes as WebP.
        async function prepare(file) {
            let bitmap;
            try {
                if (file.size > 24 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error();
                bitmap = await createImageBitmap(file);
                const ratio = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
                const buffer = document.createElement('canvas');
                buffer.width = Math.max(1, Math.round(bitmap.width * ratio));
                buffer.height = Math.max(1, Math.round(bitmap.height * ratio));
                buffer.getContext('2d').drawImage(bitmap, 0, 0, buffer.width, buffer.height);
                return buffer.toDataURL('image/webp', .82);
            } finally { bitmap?.close(); }
        }
        // target: {path, suffix} replaces a photo of an existing block, otherwise a
        // drop target of the drag engine ({kind, ...} or the legacy {slot}) inserts a new image.
        async function upload(file, target = {}) {
            const replace = target.path !== undefined;
            if (!file || !ed.canEdit() || (replace && !ed.block(target.path))) return false;
            if (replace && target.path !== state.path) ed.select(target.path);
            const current = ed.revision(), path = state.path;
            try {
                const src = await prepare(file);
                if (lifetime.aborted || current !== ed.revision() || (replace && path !== state.path)) return false;
                if (src.length > 1500000) { ed.message('tooLarge', true); return false; }
                if (replace) return ed.commit(() => { ed.block(target.path)['src' + (target.suffix || '')] = src; });
                const block = { ...(ed.arrange?.make('image') || B.makeBlock('image', label)), src, caption: '' };
                const to = target.slot && !target.kind ? { kind: 'list', slot: target.slot, index: B.locate(state.page, B.keyOf(target.slot, 0)).list.length } : target;
                return !!ed.arrange?.drop({ from: 'new', blocks: [block], section: false }, to);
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
        function dismiss() {
            if (!job) return;
            const current = job;
            job = null;
            current.controller.abort();
            current.layer.remove();
            ed.busy = false;
            if (!ed.lock && current.trigger.isConnected) current.trigger.focus();
        }
        function ai(trigger, target = { path: state.path, suffix: trigger?.dataset.ai || '' }) {
            const suffix = target.suffix || '', block = ed.block(target.path);
            if (!ready || !ed.canEdit() || !block || !('src' + suffix in block)) return;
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
            const status = layer.querySelector('[role=status]'), preview = layer.querySelector('img');
            const current = () => job === mine && !ed.lock && !signal.aborted && ed.block(target.path) === block;
            prompt.addEventListener('input', () => { generate.disabled = !prompt.value.trim(); });
            layer.querySelector('[data-cancel]').addEventListener('click', dismiss);
            layer.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
                if (e.key === 'Tab') {
                    const controls = [...layer.querySelectorAll('textarea,input,button')].filter(el => !el.disabled && !el.closest('[hidden]'));
                    const first = controls[0], last = controls.at(-1);
                    if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
                }
            });
            generate.addEventListener('click', async () => {
                if (!current() || generate.disabled || !prompt.value.trim()) return;
                prompt.disabled = generate.disabled = true;
                status.hidden = false;
                status.textContent = label('aiWorking');
                layer.querySelector('[data-cancel]').focus();
                try {
                    const result = await api(imageEndpoint, { method: 'POST', signal,
                        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: prompt.value.trim() }) });
                    if (!current()) return;
                    if (!/^\/files\/generated_images\/[\w-]+\.(?:png|jpe?g|webp)$/i.test(result?.url)) throw new Error();
                    const response = await fetch(result.url, { signal, mode: 'same-origin', redirect: 'error' });
                    if (!response.ok || Number(response.headers.get('Content-Length')) > 24 * 1024 * 1024) throw new Error();
                    const src = await prepare(await response.blob());
                    if (!current()) return;
                    if (src.length > 1500000) { status.textContent = label('tooLarge'); generate.hidden = true; return; }
                    preview.src = src;
                    status.hidden = generate.hidden = true;
                    preview.hidden = insert.hidden = alt.parentNode.hidden = false;
                    alt.focus();
                } catch (err) {
                    if (!current()) return;
                    status.textContent = label(err.status === 429 ? 'aiLimit' : 'aiFailed');
                    prompt.disabled = generate.disabled = false;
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

        // Filled in by the media task: server gallery, optimiser and focal point.
        return {
            prepare, upload, check, ai, dismiss, dispose: dismiss,
            ready: () => ready, active: () => !!job,
            pick() {}, optimise: () => Promise.resolve(), focal() {}
        };
    }

    window.HomepageStudioMedia = { create };
})();
