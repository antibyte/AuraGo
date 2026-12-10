(function () {
    'use strict';

    const base = '/api/forma';
    const instances = new Map();
    const formats = ['glb', 'stl', '3mf', 'png', 'forma'];
    const jobStorage = 'aurago.forma.job';
    const jobEvent = 'aurago:forma-job-started';
    const pageSize = 30;
    let activeJob = null, startingJob = false, activePrompt = '';

    function modelPath(id) {
        return '/models/' + encodeURIComponent(id);
    }

    function artifact(model, format) {
        return base + modelPath(model.id) + '/artifacts/' + format + '?revision=' + encodeURIComponent(model.revision);
    }

    function dispose(windowId) {
        instances.get(windowId)?.();
        instances.delete(windowId);
    }

    function render(container, windowId, context) {
        dispose(windowId);
        const { esc, t } = context;
        const lifetime = new AbortController();
        const signal = lifetime.signal;
        let status, layerlingPolicy, model, latest, viewer, listRead, modelRead, queryTimer, jobTimer, jobID;
        let page = 0, pageCount = 0, busy = false, jobSelection = 0, selection = 0;
        let draftSequence = 0, previewRequest = 0;
        let desktopReadonly = context.readonly === true;
        let previewReady = false, view = 'perspective', grid = true, wireframe = false;
        const drafts = new Map();
        const locale = document.documentElement.lang || undefined;
        const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
        const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
        const viewLabels = {
            perspective: t('forma.perspective'), front: t('forma.front'), side: t('forma.side'), top: t('forma.top')
        };
        const stageLabels = {
            queued: t('forma.queued'), generating: t('forma.generating'), building: t('forma.building'),
            reviewing: t('forma.reviewing'), saving: t('forma.saving'), completed: t('forma.completed'),
            cancelled: t('forma.cancelled'), failed: t('forma.failed')
        };
        const errorLabels = new Map([
            ['agent_no_build', t('forma.error.agent_no_build')],
            ['provider_unavailable', t('forma.error.provider_unavailable')],
            ['model_response_invalid', t('forma.error.model_response_invalid')],
            ['model_request_failed', t('forma.error.model_request_failed')],
            ['model_limit', t('forma.error.model_limit')],
            ['rotate_unsupported', t('forma.error.rotate_unsupported')]
        ]);
        const button = (action, label, classes = '') => `<button type="button" class="${classes}" data-forma-action="${action}">${esc(label)}</button>`;
        const turnButtons = ['x', 'y', 'z'].flatMap(axis => [-90, 90].map(degrees => {
            const turn = (degrees > 0 ? '+' : '−') + '90';
            return `<button type="button" data-forma-action="rotate" data-forma-axis="${axis}" data-forma-degrees="${degrees}"
                aria-label="${esc(t('forma.rotate_axis', { axis: axis.toUpperCase(), degrees: turn }))}">${axis.toUpperCase()} ${turn}°</button>`;
        })).join('');

        container.innerHTML = `<section class="forma-studio">
            <header class="forma-toolbar">
                ${button('generate', t('forma.new_model'), 'forma-primary')}
                <div class="forma-title"><h2 data-forma-name>${esc(t('forma.title'))}</h2><span data-forma-revision hidden></span></div>
                <div class="forma-actions">
                    ${button('change', t('forma.change'))}
                    ${button('history', t('forma.history'))}
                    ${button('export', t('forma.export'))}
                    ${button('open-layerling', t('forma.open_layerling'))}
                    ${button('open-layerling-parts', t('forma.open_layerling_parts'))}
                    <details data-forma-more><summary>${esc(t('forma.manage'))}</summary><div>
                        ${button('rename', t('forma.rename'))}
                        ${button('delete', t('forma.delete'))}
                    </div></details>
                </div>
            </header>
            <div class="forma-workbench">
                <aside class="forma-library" aria-label="${esc(t('forma.library'))}">
                    <div class="forma-library-top">
                        <h3>${esc(t('forma.library'))}</h3>
                        <button type="button" class="forma-icon-button" data-forma-action="reload" title="${esc(t('forma.refresh'))}" aria-label="${esc(t('forma.refresh'))}">${context.iconMarkup('refresh', '↻', 'forma-refresh-icon', 16, 'action')}</button>
                        <input type="search" data-forma-search maxlength="40" aria-label="${esc(t('forma.search'))}" placeholder="${esc(t('forma.search'))}">
                    </div>
                    <div class="forma-models" data-forma-models role="group" aria-label="${esc(t('forma.library'))}"></div>
                    <p class="forma-library-note" data-forma-library-note role="status">${esc(t('forma.loading'))}</p>
                    <div class="forma-pages" data-forma-pages hidden>
                        ${button('previous', t('forma.previous'))}
                        ${button('next', t('forma.next'))}
                    </div>
                </aside>
                <div class="forma-preview" role="region" aria-label="${esc(t('forma.view'))}">
                    <div class="forma-stage">
                        <div class="forma-viewport" data-forma-viewport></div>
                        <img data-forma-fallback class="forma-preview-image" alt="" hidden>
                        <span class="forma-fallback-note" data-forma-fallback-note hidden>${esc(t('forma.png_preview'))}</span>
                        <div class="forma-empty" data-forma-empty>
                            <span aria-hidden="true">${context.iconMarkup('cube', '◇', '', 42)}</span>
                            <p>${esc(t('forma.pick_model'))}</p>
                        </div>
                    </div>
                    <div class="forma-view-tools" aria-label="${esc(t('forma.view'))}" role="group" hidden>
                        <select data-forma-view aria-label="${esc(t('forma.view'))}">
                            ${Object.entries(viewLabels).map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join('')}
                        </select>
                        ${button('frame', t('forma.frame'))}
                        ${button('grid', t('forma.grid'))}
                        ${button('wireframe', t('forma.wireframe'))}
                        <details class="forma-rotate" data-forma-rotate>
                            <summary>${esc(t('forma.rotate'))}</summary>
                            <div role="group" aria-label="${esc(t('forma.rotate'))}">${turnButtons}</div>
                        </details>
                    </div>
                    <div class="forma-info">
                        <dl data-forma-inspection hidden></dl>
                        <div class="forma-materials" data-forma-materials hidden></div>
                        ${button('restore', t('forma.restore'))}
                    </div>
                </div>
            </div>
            <footer class="forma-footer">
                <progress data-forma-progress aria-label="${esc(t('forma.progress'))}" hidden></progress>
                <p data-forma-status role="status" aria-live="polite"></p>
                <details class="forma-request" data-forma-request hidden>
                    <summary><span>${esc(t('forma.latest_request'))}</span><b data-forma-request-summary></b></summary>
                    <p data-forma-request-text></p>
                </details>
                ${button('cancel-job', t('forma.cancel_job'))}
                <a href="/config#forma" data-forma-config hidden>${esc(t('forma.settings'))}</a>
            </footer>
            <dialog class="forma-dialog" data-forma-dialog aria-label="${esc(t('forma.title'))}"></dialog>
        </section>`;
        const root = container.querySelector('.forma-studio');
        const find = name => root.querySelector('[data-forma-' + name + ']');
        const action = name => root.querySelector('[data-forma-action="' + name + '"]');
        const dialog = find('dialog');
        const list = find('models');
        const viewport = find('viewport');
        let fallback = find('fallback');
        const viewTools = root.querySelector('.forma-view-tools');
        const search = find('search');

        function request(path, { method = 'GET', body, requestSignal = signal } = {}) {
            return context.api(base + path, {
                method, signal: requestSignal,
                ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
            });
        }

        function say(message, tone = '') {
            if (signal.aborted) return;
            const node = find('status');
            if (node.textContent !== message) node.textContent = message;
            node.dataset.tone = tone;
        }

        function errorText(error) {
            const message = errorLabels.get(error.body?.code) || error.message || stageLabels.failed;
            const diagnostics = (error.body?.inspection?.diagnostics || []).map(item => item.message);
            return [...new Set([message, ...diagnostics].filter(Boolean))].join(' · ');
        }

        function writable() {
            return status?.enabled === true && status.studio_available !== false && !status.read_only
                && !desktopReadonly && !busy && !jobID && !activeJob && !startingJob;
        }

        function canOpenLayerling() {
            return status?.enabled && status.studio_available && layerlingPolicy?.enabled
                && !layerlingPolicy.readonly && !desktopReadonly;
        }

        function controls() {
            const write = writable(), current = model && model.revision === latest;
            action('generate').disabled = !write;
            for (const name of ['change', 'rename', 'delete']) action(name).disabled = !current || !write;
            for (const name of ['history', 'export']) action(name).disabled = !model || draftSequence > 0;
            for (const name of ['open-layerling', 'open-layerling-parts']) {
                const layerling = action(name);
                layerling.hidden = !context.openApp || !layerlingPolicy?.enabled;
                layerling.disabled = !model || draftSequence > 0 || busy || !canOpenLayerling();
                layerling.title = desktopReadonly || layerlingPolicy?.readonly ? t('forma.readonly') : '';
            }
            find('more').hidden = !current || !write;
            action('restore').hidden = !model || current || draftSequence > 0;
            action('restore').disabled = !write;
            // A turn needs the saved current revision; a live draft stays untouched.
            const rotate = find('rotate');
            rotate.hidden = !model;
            for (const item of rotate.querySelectorAll('button')) item.disabled = !current || !write;
            action('cancel-job').hidden = !jobID;
            action('cancel-job').disabled = busy;
            find('progress').hidden = !jobID;
            find('config').hidden = status?.enabled === true && status.studio_available !== false;
            viewTools.hidden = !previewReady;
        }

        function markSelected() {
            for (const item of list.querySelectorAll('[data-forma-id]')) {
                if (item.dataset.formaId === model?.id) item.setAttribute('aria-current', 'true');
                else item.removeAttribute('aria-current');
            }
        }

        async function readLibrary(offset = page, openFirst = false) {
            listRead?.abort();
            listRead = new AbortController();
            const requestSignal = AbortSignal.any([signal, listRead.signal]);
            const q = search.value.trim();
            const params = new URLSearchParams({ q, limit: pageSize, offset: offset * pageSize });
            find('library-note').textContent = t('forma.loading');
            try {
                const data = await request('/models?' + params, { requestSignal });
                if (requestSignal.aborted) return;
                const models = data.models || [];
                page = offset;
                pageCount = models.length;
                list.innerHTML = models.map(item => `<button type="button" class="forma-model-card" data-forma-id="${esc(item.id)}"
                    data-forma-version="${esc(item.revision)}" title="${esc(item.name)}">
                    <span class="forma-thumb"><img src="${esc(artifact(item, 'png'))}" alt="" loading="lazy"></span>
                    <span class="forma-model-label"><strong>${esc(item.name)}</strong><small>${esc(t('forma.revision', { number: item.revision }))}</small></span>
                </button>`).join('');
                find('library-note').textContent = models.length ? '' : t(q ? 'forma.no_matches' : 'forma.no_models');
                find('pages').hidden = page === 0 && pageCount < pageSize;
                action('previous').disabled = page === 0;
                action('next').disabled = pageCount < pageSize;
                markSelected();
                if (openFirst && !model && !modelRead && !draftSequence && models.length) await openModel(models[0].id);
            } catch (error) {
                if (!requestSignal.aborted) find('library-note').textContent = errorText(error);
            }
        }

        function showInspection(inspection) {
            const info = find('inspection'), materials = find('materials');
            const dimensions = inspection?.bounds?.length === 2 ? inspection.bounds[1].map((value, index) =>
                number.format(Math.max(0, (value - inspection.bounds[0][index]) * 1000))) : [];
            info.hidden = !inspection;
            materials.hidden = !inspection?.materials?.length;
            const data = [
                [t('forma.dimensions'), dimensions.length ? dimensions.join(' × ') + ' mm' : '—'],
                [t('forma.triangles'), number.format(inspection?.triangles || 0)],
                [t('forma.parts'), number.format(inspection?.parts?.length || 0)]
            ];
            info.innerHTML = data.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('');
            materials.innerHTML = '<strong>' + esc(t('forma.materials')) + '</strong>' + (inspection?.materials || []).map(item => {
                const color = Array.isArray(item.base_color) && window.THREE?.Color
                    ? '#' + new window.THREE.Color(...item.base_color.slice(0, 3)).getHexString() : '';
                const name = !item.name || /^rgb_(?:[\d.]+_){2}[\d.]+$/.test(item.name) ? color : item.name;
                return `<span>${color ? '<i style="--forma-swatch:' + color + '" aria-hidden="true"></i>' : ''}${esc(name)}</span>`;
            }).join('');
        }

        function showModel(next, currentRevision = next?.revision, keepView = false) {
            if (!keepView || !next) {
                viewer?.dispose();
                viewer = null;
            }
            draftSequence = 0;
            previewReady = false;
            viewport.style.visibility = 'hidden';
            model = next;
            latest = currentRevision;
            find('name').textContent = model?.name || t('forma.title');
            find('revision').hidden = !model;
            find('revision').textContent = model ? t('forma.revision', { number: model.revision }) : '';
            find('empty').hidden = !!model;
            find('fallback-note').hidden = true;
            showInspection(model?.inspection);
            markSelected();
            controls();
            if (!model) {
                ++previewRequest;
                fallback.hidden = true;
                fallback.removeAttribute('src');
                return;
            }
            fallback.hidden = false;
            fallback.alt = model.name;
            const png = artifact(model, 'png');
            fallback.src = png;
            renderPreview(artifact(model, 'glb'), png, model.name);
        }

        function showDraft(id, preview) {
            const previousSequence = draftSequence;
            draftSequence = preview.sequence;
            const label = t('forma.live_preview');
            const path = base + '/jobs/' + encodeURIComponent(id) + '/preview/';
            const query = '?sequence=' + encodeURIComponent(draftSequence);
            renderPreview(path + 'glb' + query, path + 'png' + query, label, () => {
                find('name').textContent = t('forma.title');
                find('revision').hidden = false;
                find('revision').textContent = label;
                find('empty').hidden = true;
                showInspection(preview.inspection);
            }, () => {
                draftSequence = previousSequence;
                controls();
            });
            controls();
        }

        function renderPreview(url, png, label, shown, unavailable) {
            const ticket = ++previewRequest;
            const current = () => !signal.aborted && ticket === previewRequest;
            const options = {
                url, label,
                onReady: () => {
                    if (!current()) return;
                    previewReady = true;
                    viewport.style.visibility = '';
                    fallback.hidden = true;
                    find('fallback-note').hidden = true;
                    shown?.();
                    controls();
                },
                onFallback: async () => {
                    if (!current()) return;
                    if (fallback.getAttribute('src') !== png) {
                        const image = new Image();
                        image.src = png;
                        try {
                            await image.decode();
                        } catch {
                            if (current()) unavailable?.();
                            return;
                        }
                        if (!current()) return;
                        image.className = fallback.className;
                        image.dataset.formaFallback = '';
                        image.alt = label;
                        fallback.replaceWith(image);
                        fallback = image;
                    }
                    previewReady = false;
                    viewport.style.visibility = 'hidden';
                    fallback.hidden = false;
                    find('fallback-note').hidden = false;
                    shown?.();
                    controls();
                }
            };
            if (viewer?.replace(options)) return;
            viewer = window.FormaStudioViewer.mount(viewport, options);
            viewer.showView(view);
            viewer.setGrid(grid);
            viewer.setWireframe(wireframe);
        }

        async function openModel(id, revision, stillWanted = () => true) {
            modelRead?.abort();
            modelRead = new AbortController();
            const requestSignal = AbortSignal.any([signal, modelRead.signal]);
            const epoch = ++selection;
            if (draftSequence) showModel(model, latest);
            try {
                const next = await request(modelPath(id) + (revision ? '?revision=' + encodeURIComponent(revision) : ''), { requestSignal });
                if (requestSignal.aborted || epoch !== selection || !stillWanted()) return false;
                showModel(next, revision ? latest : next.revision);
                return true;
            } catch (error) {
                if (!requestSignal.aborted && stillWanted()) say(errorText(error), 'error');
                return false;
            } finally {
                if (epoch === selection) modelRead = null;
            }
        }

        function showDialog(title, body, submitLabel, submit) {
            dialog.setAttribute('aria-label', title);
            dialog.innerHTML = `<form><header><h3>${esc(title)}</h3><button type="button" data-forma-close aria-label="${esc(t('forma.close'))}">×</button></header>
                <div class="forma-dialog-body">${body}</div><p data-forma-dialog-error role="alert"></p>
                ${submit ? '<footer><button type="submit" class="forma-primary">' + esc(submitLabel) + '</button></footer>' : ''}</form>`;
            const form = dialog.querySelector('form');
            dialog.querySelector('[data-forma-close]').onclick = () => dialog.close();
            form.onsubmit = async event => {
                event.preventDefault();
                if (!submit || form.ariaBusy === 'true') return;
                const button = form.querySelector('[type=submit]');
                button.disabled = true;
                form.ariaBusy = 'true';
                dialog.querySelector('[data-forma-dialog-error]').textContent = '';
                try {
                    if (await submit(new FormData(form), form) !== false && form.isConnected) dialog.close();
                } catch (error) {
                    if (form.isConnected) form.querySelector('[data-forma-dialog-error]').textContent = errorText(error);
                } finally {
                    form.ariaBusy = 'false';
                    button.disabled = false;
                }
            };
            if (!dialog.open) dialog.showModal();
            return form;
        }

        function storedJob() {
            if (activeJob) return activeJob;
            try { return sessionStorage.getItem(jobStorage); } catch { return null; }
        }

        function rememberJob(id) {
            activeJob = id;
            try { sessionStorage.setItem(jobStorage, id); } catch { /* Optional tab recovery. */ }
        }

        function forgetJob(id) {
            if (activeJob === id) {
                activeJob = null;
                activePrompt = '';
            }
            try { if (sessionStorage.getItem(jobStorage) === id) sessionStorage.removeItem(jobStorage); } catch { /* Storage is optional. */ }
        }

        function showPrompt(prompt) {
            if (!prompt) return;
            find('request-text').textContent = prompt;
            find('request-summary').textContent = prompt;
            find('request').hidden = false;
        }

        function observeJob(id, epoch) {
            if (signal.aborted || !id || jobID || !status?.enabled) return;
            jobID = id;
            jobSelection = epoch;
            showPrompt(activePrompt);
            say(stageLabels.queued);
            controls();
            void pollJob();
        }

        function applyJob(job, id) {
            if (signal.aborted || jobID !== id) return;
            const failed = job.status === 'failed';
            const isFinal = failed || job.status === 'completed' || job.status === 'cancelled';
            showPrompt(job.prompt);
            const phase = stageLabels[job.stage] || stageLabels[job.status] || stageLabels.generating;
            const detail = failed || job.error ? errorText({ message: job.error, body: job }) : '';
            say(failed ? detail : [phase, detail].filter(Boolean).join(' · '), failed ? 'error' : '');
            if (isFinal) {
                if (job.status === 'completed' && job.model) {
                    if (jobSelection === selection) showModel(job.model, job.model.revision, draftSequence > 0);
                    void readLibrary();
                }
                endJob(id);
                return;
            }
            if (jobSelection === selection && !desktopReadonly && !status?.read_only && job.preview?.sequence > draftSequence) {
                showDraft(id, job.preview);
            } else if (draftSequence && !job.preview) {
                showModel(model, latest);
            }
            clearTimeout(jobTimer);
            jobTimer = setTimeout(pollJob, 1100);
        }

        function endJob(id) {
            clearTimeout(jobTimer);
            forgetJob(id);
            jobID = null;
            if (draftSequence) showModel(model, latest);
            controls();
        }

        async function pollJob() {
            const id = jobID;
            if (!id || signal.aborted) return;
            try {
                applyJob(await request('/jobs/' + encodeURIComponent(id)), id);
            } catch (error) {
                if (signal.aborted || jobID !== id) return;
                if ([401, 403, 404].includes(error.status)) {
                    endJob(id);
                    say(errorText(error), 'error');
                    return;
                }
                say(t('forma.reconnecting'), 'error');
                jobTimer = setTimeout(pollJob, 2500);
            }
        }

        function generate(changing) {
            const target = changing ? model : null;
            const key = target ? target.id : '';
            showDialog(changing ? t('forma.change') : t('forma.new_model'), `
                ${target ? '<p>' + esc(target.name) + '</p>' : `<label>${esc(t('forma.name'))}<input name="name" maxlength="120"></label>`}
                <label>${esc(t('forma.prompt'))}<textarea name="prompt" rows="5" maxlength="8000" required autofocus
                    placeholder="${esc(t('forma.prompt_example'))}">${esc(drafts.get(key) || '')}</textarea></label>`,
                t('forma.start'), async data => {
                    if (!writable()) return false;
                    const prompt = String(data.get('prompt')).trim();
                    if (!prompt) throw new Error(t('forma.prompt'));
                    drafts.set(key, prompt);
                    const name = String(data.get('name') || '').trim();
                    const body = target ? { prompt, id: target.id, revision: target.revision } : { prompt, ...(name && { name }) };
                    const epoch = selection;
                    startingJob = true;
                    try {
                        const job = await mutate(() => request('/jobs', { method: 'POST', body, requestSignal: null }));
                        if (!job?.id) return false;
                        rememberJob(job.id);
                        activePrompt = prompt;
                        if (!signal.aborted) {
                            jobSelection = epoch;
                            jobID = job.id;
                            showPrompt(prompt);
                            controls();
                            applyJob(job, job.id);
                        }
                        window.dispatchEvent(new CustomEvent(jobEvent, { detail: job.id }));
                        return true;
                    } finally {
                        startingJob = false;
                        if (!signal.aborted) controls();
                    }
                });
        }

        async function mutate(fn) {
            if (busy) return null;
            busy = true;
            controls();
            try {
                return await fn();
            } finally {
                busy = false;
                if (!signal.aborted) controls();
            }
        }

        function showHistory() {
            const target = model;
            const form = showDialog(t('forma.history'), `<div class="forma-history" data-forma-history role="group" aria-label="${esc(t('forma.history'))}"></div>`, '', null);
            const history = form.querySelector('[data-forma-history]');
            const stillWanted = () => dialog.open && form.isConnected && model?.id === target.id;
            history.textContent = t('forma.loading');
            request(modelPath(target.id) + '/revisions').then(data => {
                if (!stillWanted() || signal.aborted) return;
                history.innerHTML = (data.revisions || []).map(item => {
                    const time = new Date(item.created_at);
                    return `<button type="button" data-forma-history-version="${esc(item.revision)}" ${item.revision === target.revision ? 'disabled' : ''}>
                        <strong>${esc(t('forma.revision', { number: item.revision }))}</strong>
                        ${Number.isFinite(time.getTime()) ? '<time>' + esc(date.format(time)) + '</time>' : ''}
                    </button>`;
                }).join('');
                history.onclick = async event => {
                    const chosen = event.target.closest('[data-forma-history-version]');
                    if (chosen && stillWanted() && await openModel(target.id, Number(chosen.dataset.formaHistoryVersion), stillWanted)) dialog.close();
                };
            }).catch(error => {
                if (stillWanted() && !signal.aborted) history.textContent = errorText(error);
            });
        }

        function exportModel() {
            const target = model;
            const form = showDialog(t('forma.export'), `<label>${esc(t('forma.format'))}<select name="format" data-forma-format autofocus>
                ${formats.map(format => `<option value="${format}">${esc(format === 'forma' ? '.forma' : format.toUpperCase())}</option>`).join('')}
                </select></label><div class="forma-export-actions">
                    <a class="forma-primary" data-forma-download download href="${esc(artifact(target, 'glb') + '&download=1')}">${esc(t('forma.download'))}</a>
                    ${writable() ? '<button type="button" data-forma-save>' + esc(t('forma.save_desktop')) + '</button>' : ''}
                </div>`, '', null);
            const format = form.elements.format;
            const download = form.querySelector('[data-forma-download]');
            format.onchange = () => { download.href = artifact(target, format.value) + '&download=1'; };
            const save = form.querySelector('[data-forma-save]');
            if (save) save.onclick = async () => {
                if (!writable()) return;
                const selectedFormat = format.value;
                save.disabled = true;
                form.querySelector('[data-forma-dialog-error]').textContent = '';
                try {
                    let directory = '';
                    if (context.openFileDialog) {
                        dialog.close();
                        const folder = await context.openFileDialog({ mode: 'select-folder', initialPath: 'Desktop', signal });
                        if (signal.aborted || !form.isConnected) return;
                        if (folder?.canceled || !folder?.path) {
                            dialog.showModal();
                            return;
                        }
                        directory = folder.path;
                    }
                    if (!writable()) return;
                    const result = await mutate(() => request(modelPath(target.id) + '/save', {
                        method: 'POST', body: { revision: target.revision, format: selectedFormat, directory }
                    }));
                    if (result && form.isConnected && dialog.open) dialog.close();
                    if (result) say(t('forma.saved', { path: result.path || result.name }));
                } catch (error) {
                    if (form.isConnected && !signal.aborted) {
                        if (!dialog.open) dialog.showModal();
                        form.querySelector('[data-forma-dialog-error]').textContent = errorText(error);
                    }
                } finally { save.disabled = false; }
            };
        }

        function rename() {
            const target = model;
            showDialog(t('forma.rename'), `<label>${esc(t('forma.name'))}<input name="name" value="${esc(target.name)}" maxlength="120" required autofocus></label>`,
                t('forma.rename'), async data => {
                    if (!writable()) return false;
                    const name = String(data.get('name')).trim();
                    if (!name) throw new Error(t('forma.name'));
                    const next = await mutate(() => request(modelPath(target.id), { method: 'PATCH', body: { revision: target.revision, name } }));
                    if (!signal.aborted && next) {
                        if (model === target) showModel(next);
                        void readLibrary();
                    }
                    return !!next;
                });
        }

        async function deleteOrRestore(restore) {
            const target = model;
            const currentRevision = latest;
            const title = t(restore ? 'forma.restore' : 'forma.delete');
            const message = t(restore ? 'forma.confirm_restore' : 'forma.confirm_delete', { name: target.name, number: target.revision });
            if (!await context.confirmDialog(title, message) || !writable() || signal.aborted || model !== target) return;
            if (restore) {
                const result = await mutate(() => request(modelPath(target.id) + '/restore',
                    { method: 'POST', body: { revision: currentRevision, target_revision: target.revision } }));
                if (!signal.aborted && model === target) showModel(result);
            } else {
                await mutate(() => request(modelPath(target.id) + '?revision=' + encodeURIComponent(target.revision), { method: 'DELETE' }));
                if (!signal.aborted && model === target) showModel(null);
            }
            void readLibrary(page, !model);
        }

        function readLayerlingPolicy() {
            return context.openApp ? context.api('/api/desktop/layerling/state', { signal }).catch(() => null) : null;
        }

        async function openLayerling(format) {
            const selected = model;
            if (!selected || !canOpenLayerling()) return;
            await mutate(async () => {
                [status, layerlingPolicy] = await Promise.all([request('/status'), readLayerlingPolicy()]);
                if (signal.aborted) return;
                if (!canOpenLayerling()) throw new Error(t('forma.layerling_unavailable'));
                context.openApp('layerling', {
                    forceNew: true,
                    formaImport: { modelId: selected.id, revision: selected.revision, format }
                });
            });
        }

        async function refresh() {
            try {
                status = await request('/status');
                if (signal.aborted) return;
                if (draftSequence && (status.read_only || !status.enabled || status.studio_available === false)) showModel(model, latest);
                if (!status.enabled || status.studio_available === false) {
                    layerlingPolicy = null;
                    say(t('forma.disabled'));
                    find('library-note').textContent = '';
                    return;
                }
                if (!jobID && !busy) say(status.read_only || desktopReadonly ? t('forma.readonly') : '');
                const currentStatus = status;
                readLayerlingPolicy()?.then(policy => {
                    if (signal.aborted || status !== currentStatus) return;
                    layerlingPolicy = policy;
                    controls();
                });
                await readLibrary(page, true);
                if (!jobID && !busy) observeJob(storedJob(), selection);
            } catch (error) {
                if (!signal.aborted) say(errorText(error), 'error');
            } finally {
                if (!signal.aborted) controls();
            }
        }

        const handlers = {
            generate: () => generate(false), change: () => generate(true), history: showHistory, export: exportModel, rename,
            'open-layerling': () => openLayerling('stl'),
            'open-layerling-parts': () => openLayerling('3mf'),
            delete: () => deleteOrRestore(false), restore: () => deleteOrRestore(true), reload: refresh,
            previous: () => readLibrary(Math.max(0, page - 1)), next: () => readLibrary(page + 1),
            frame: () => viewer?.showView(view),
            grid: () => { grid = !grid; viewer?.setGrid(grid); action('grid').setAttribute('aria-pressed', String(grid)); },
            wireframe: () => { wireframe = !wireframe; viewer?.setWireframe(wireframe); action('wireframe').setAttribute('aria-pressed', String(wireframe)); },
            rotate: async control => {
                const target = model;
                if (!target || !writable()) return;
                const result = await mutate(() => request(modelPath(target.id) + '/rotate', {
                    method: 'POST',
                    body: { revision: target.revision, axis: control.dataset.formaAxis, degrees: Number(control.dataset.formaDegrees) }
                }));
                if (signal.aborted || !result) return;
                if (model === target) showModel(result);
                say(t('forma.rotated', { number: result.revision }));
                void readLibrary();
            },
            'cancel-job': async () => {
                const id = jobID;
                const job = await mutate(() => request('/jobs/' + encodeURIComponent(id), { method: 'DELETE' }));
                if (job) applyJob(job, id);
            }
        };
        action('grid').setAttribute('aria-pressed', 'true');
        action('wireframe').setAttribute('aria-pressed', 'false');
        find('view').onchange = event => {
            view = event.target.value;
            viewer?.showView(view);
        };
        search.oninput = () => {
            clearTimeout(queryTimer);
            queryTimer = setTimeout(() => { if (status?.enabled) void readLibrary(0); }, 200);
        };
        root.addEventListener('click', event => {
            const item = event.target.closest('[data-forma-id]');
            if (item) { void openModel(item.dataset.formaId); return; }
            const control = event.target.closest('[data-forma-action]');
            if (!control || control.disabled) return;
            const menu = control.closest('details');
            if (menu) menu.open = false;
            Promise.resolve().then(() => handlers[control.dataset.formaAction](control))
                .catch(error => say(errorText(error), 'error'));
        }, { signal });
        document.addEventListener('aurago:desktop-policy', event => {
            const policy = event.detail;
            const next = policy?.readonly ?? policy?.read_only;
            if (typeof next === 'boolean') desktopReadonly = next;
            if (desktopReadonly && draftSequence) showModel(model, latest);
            controls();
        }, { signal });
        window.addEventListener(jobEvent, event => {
            observeJob(event.detail, model ? -1 : selection);
        }, { signal });
        instances.set(windowId, () => {
            lifetime.abort();
            clearTimeout(queryTimer);
            clearTimeout(jobTimer);
            viewer?.dispose();
            if (dialog.open) dialog.close();
        });
        controls();
        void refresh();
    }

    window.FormaStudioApp = { render, dispose };
})();
