(function () {
    'use strict';

    // What the start page and the header do with projects: the dialogs for a new project and for the settings of the open one, rename,
    // copy and delete of a stored project, the versions of a project, and the choice of a project for a clip of the Camera app.
    // The page itself is in video-studio-start.js.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const { CANVASES } = P;
    const canonicalProject = (...args) => P.canonicalProject(...args);
    const clearDraft = (...args) => P.clearDraft(...args);
    const createProject = (...args) => P.createProject(...args);
    const esc = (...args) => P.esc(...args);
    const fill = (...args) => P.fill(...args);
    const hydrateProject = (...args) => P.hydrateProject(...args);
    const icon = (...args) => P.icon(...args);
    const loadProject = (...args) => P.loadProject(...args);
    const loadProjects = (...args) => P.loadProjects(...args);
    const mutate = (...args) => P.mutate(...args);
    const openModal = (...args) => P.openModal(...args);
    const request = (...args) => P.request(...args);
    const saveProject = (...args) => P.saveProject(...args);
    const saveUntilClean = (...args) => P.saveUntilClean(...args);
    const showConflict = (...args) => P.showConflict(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const switchProject = (...args) => P.switchProject(...args);
    const tr = (...args) => P.tr(...args);
    const Time = () => window.VideoStudioTime;
    const projectURL = id => P.API + '/projects/' + encodeURIComponent(id);

    // ---- Shapes, sizes and frame rates ----
    // The four shapes of a project, as the start page and the dialogs offer them.
    const RATIOS = [
        { id: '16:9', shape: 16 / 9, name: ['shapeLandscape', 'Landscape'], use: ['shapeLandscapeUse', 'YouTube, television, web'] },
        { id: '9:16', shape: 9 / 16, name: ['shapePortrait', 'Portrait'], use: ['shapePortraitUse', 'Reels, Shorts, Stories'] },
        { id: '1:1', shape: 1, name: ['shapeSquare', 'Square'], use: ['shapeSquareUse', 'Feed and ads'] },
        { id: '4:5', shape: 4 / 5, name: ['shapeFeed', 'Feed'], use: ['shapeFeedUse', 'Instagram, upright'] }
    ];
    function rateValue(rate) { return rate.fps + (rate.ntsc ? ':ntsc' : ''); }
    function parseRate(value) { const [fps, ntsc] = String(value).split(':'); return { fps: Number(fps) || 30, ntsc: ntsc === 'ntsc' }; }
    function sizes(s) { return s.status && s.status.limits && s.status.limits.canvas_sizes || CANVASES.map(c => ({ width: c.width, height: c.height })); }
    function rates(s) { return s.status && s.status.limits && s.status.limits.frame_rates || Time().FRAME_RATES; }
    function ratioOf(width, height) {
        const divide = (a, b) => (b ? divide(b, a % b) : a), w = Number(width) || 0, h = Number(height) || 0, by = divide(w, h);
        return by ? w / by + ':' + h / by : '';
    }
    function ratioSizes(s, id) { return sizes(s).filter(size => ratioOf(size.width, size.height) === id); }
    // The outline of a shape in its true proportion, at most `size` wide and three quarters of it high.
    function shapeMarkup(shape, size) {
        const width = Math.min(size, size * shape), height = width / shape, scale = Math.min(1, size * .74 / height);
        return `<i class="vs-shape" style="width:${Math.round(width * scale)}px;height:${Math.round(height * scale)}px"></i>`;
    }

    // ---- The dialog for a new project and for the settings ----
    const closeButton = (s, attr = 'data-modal-close') => `<button type="button" class="vs-modal-close" ${attr} aria-label="${esc(s, tr(s, 'close', 'Close'))}" data-tip="${esc(s, tr(s, 'close', 'Close'))}" data-keys="Esc">${icon('close', 18)}</button>`;
    function head(s, id, title, attr) { return `<header><h2 id="${id}-${esc(s, s.id)}">${esc(s, title)}</h2>${closeButton(s, attr)}</header>`; }
    function closeModal(s) { s.q('[data-modal-host]').replaceChildren(); s.app.focus({ preventScroll: true }); }

    function sizeOptions(s, id, current) {
        const list = ratioSizes(s, id), value = size => `${Number(size.width)}x${Number(size.height)}`;
        // A project of another tool may have a size the menu does not offer: it stays selectable.
        if (ratioOf(current.width, current.height) === id && !list.some(size => value(size) === value(current))) list.unshift(current);
        const short = size => Math.min(Number(size.width), Number(size.height)), wanted = Math.min(current.width, current.height);
        const chosen = list.find(size => value(size) === value(current)) || list.find(size => short(size) === wanted) || list.find(size => short(size) === 1080) || list[0];
        return list.map(size => `<option value="${value(size)}"${size === chosen ? ' selected' : ''}>${Number(size.width)} × ${Number(size.height)}</option>`).join('');
    }
    function rateName(rate) { return Time().rateLabel(rate, P.uiLocale()).replace(/\s*fps$/, ''); }
    function hasNTSC(s, fps) { return rates(s).some(rate => rate.ntsc && Number(rate.fps) === fps); }
    // values: { name, width, height, fps, ntsc }
    function fieldsMarkup(s, values) {
        const label = (key, fallback) => esc(s, tr(s, key, fallback)), id = name => `vs-${name}-${esc(s, s.id)}`;
        const ratio = ratioOf(values.width, values.height), shapes = RATIOS.filter(item => item.id === ratio || ratioSizes(s, item.id).length), first = shapes.some(item => item.id === ratio) ? ratio : shapes.length && shapes[0].id;
        const speeds = Array.from(new Set(rates(s).map(rate => Number(rate.fps)).concat(values.fps))).sort((a, b) => a - b);
        const special = rates(s).filter(rate => rate.ntsc).sort((a, b) => a.fps - b.fps).map(rateName).join(' / ');
        const ntsc = special ? `<button type="button" class="vs-text-button vs-ntsc" data-ntsc aria-pressed="${!!values.ntsc}" aria-label="NTSC, ${esc(s, special)}" data-tip="${esc(s, special)}"><i>${icon('check', 12)}</i>NTSC</button>` : '';
        return `<div class="vs-modal-body">
<label class="vs-dialog-field"><span>${label('colName', 'Name')}</span><input type="text" data-settings-name maxlength="120" value="${esc(s, values.name)}" placeholder="${label('untitled', 'Untitled project')}" autocomplete="off" spellcheck="false"></label>
<div class="vs-dialog-field"><span id="${id('format')}">${label('format', 'Format')}</span><div class="vs-ratios" role="radiogroup" aria-labelledby="${id('format')}">${shapes.map(item => `<button type="button" role="radio" class="vs-ratio" data-ratio="${item.id}" aria-checked="${item.id === ratio}" tabindex="${item.id === first ? 0 : -1}"><span>${shapeMarkup(item.shape, 64)}</span><strong>${label(...item.name)}</strong><small>${item.id}</small></button>`).join('')}</div></div>
<div class="vs-dialog-pair"><label class="vs-dialog-field"><span>${label('colResolution', 'Resolution')}</span><select data-settings-size>${sizeOptions(s, ratio, values)}</select></label>
<div class="vs-dialog-field"><span id="${id('rate')}">${label('framesPerSecond', 'Frames per second')}</span>${ntsc}<div class="vs-segmented" role="radiogroup" aria-labelledby="${id('rate')}">${speeds.map(fps => `<button type="button" role="radio" data-rate="${fps}" aria-checked="${fps === values.fps}" tabindex="${fps === values.fps ? 0 : -1}">${esc(s, rateName({ fps, ntsc: values.ntsc && hasNTSC(s, fps) }))}</button>`).join('')}</div><input type="hidden" data-settings-rate value="${esc(s, rateValue(values))}"></div></div></div>`;
    }
    function footMarkup(s, key, fallback) { return `<footer><p class="vs-dialog-note" data-dialog-note role="status"></p><button type="button" class="vs-button" data-modal-close>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="submit" class="vs-primary">${esc(s, tr(s, key, fallback))}</button></footer>`; }
    // Click, arrow keys, Home and End in the two rows of choices; `changed` is called after each one.
    function wireFields(s, form, values, changed) {
        const size = form.querySelector('[data-settings-size]'), rate = form.querySelector('[data-settings-rate]'), toggle = form.querySelector('[data-ntsc]');
        const current = { width: values.width, height: values.height };
        const read = () => { const [width, height] = size.value.split('x').map(Number); return width && height ? { width, height } : current; };
        const mark = (button, focus) => {
            button.parentElement.querySelectorAll('[role="radio"]').forEach(item => { item.setAttribute('aria-checked', String(item === button)); item.tabIndex = item === button ? 0 : -1; });
            if (focus) button.focus({ preventScroll: true });
        };
        const choose = (button, focus) => {
            if (button.dataset.ratio) { if (button.getAttribute('aria-checked') !== 'true') size.innerHTML = sizeOptions(s, button.dataset.ratio, read()); }
            else setRate(Number(button.dataset.rate));
            mark(button, focus);
            if (changed) changed();
        };
        const setRate = fps => { rate.value = rateValue({ fps, ntsc: !!toggle && toggle.getAttribute('aria-pressed') === 'true' && hasNTSC(s, fps) }); };
        form.addEventListener('click', event => {
            const button = event.target.closest('[data-ratio], [data-rate]');
            if (button) { choose(button, true); return; }
            if (!event.target.closest('[data-ntsc]')) return;
            const on = toggle.getAttribute('aria-pressed') !== 'true';
            toggle.setAttribute('aria-pressed', String(on));
            form.querySelectorAll('[data-rate]').forEach(item => { const fps = Number(item.dataset.rate); item.textContent = rateName({ fps, ntsc: on && hasNTSC(s, fps) }); });
            setRate(parseRate(rate.value).fps);
            if (changed) changed();
        });
        form.addEventListener('keydown', event => {
            const button = event.target.closest('[role="radio"]'), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
            if (!button || event.ctrlKey || event.metaKey || event.altKey || !step && event.key !== 'Home' && event.key !== 'End') return;
            const list = Array.from(button.parentElement.querySelectorAll('[role="radio"]')), at = list.indexOf(button);
            event.preventDefault();
            choose(list[event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : (at + step + list.length) % list.length], true);
        });
        size.addEventListener('change', () => { if (changed) changed(); });
    }
    function readFields(host) {
        const [width, height] = host.querySelector('[data-settings-size]').value.split('x').map(Number);
        return Object.assign({ name: host.querySelector('[data-settings-name]').value.trim().slice(0, 120), width, height }, parseRate(host.querySelector('[data-settings-rate]').value));
    }

    function openProjectSettings(s) {
        if (!s.project || P.refuse(s)) return;
        const projectId = s.projectId, epoch = s.projectEpoch;
        const values = { name: s.project.name || '', width: Number(s.project.width) || 1920, height: Number(s.project.height) || 1080, fps: Number(s.project.fps) || 30, ntsc: !!s.project.ntsc };
        const host = openModal(s, `<form class="vs-modal" data-settings-form role="dialog" aria-modal="true" aria-labelledby="vs-settings-title-${esc(s, s.id)}">${head(s, 'vs-settings-title', tr(s, 'projectSettingsTitle', 'Project settings'))}${fieldsMarkup(s, values)}${footMarkup(s, 'apply', 'Apply')}</form>`);
        const form = host.querySelector('[data-settings-form]'), note = form.querySelector('[data-dialog-note]'), size = form.querySelector('[data-settings-size]');
        wireFields(s, form, values, () => { note.textContent = size.value === `${values.width}x${values.height}` ? '' : tr(s, 'settingsKeepPlace', 'Clips keep their place in the picture.'); });
        form.querySelector('[data-settings-name]').select();
        form.addEventListener('submit', async event => {
            event.preventDefault();
            const next = readFields(host);
            host.replaceChildren();
            s.app.focus({ preventScroll: true });
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            const before = { fps: Number(s.project.fps) || 30, ntsc: !!s.project.ntsc };
            const rateChanged = next.fps !== before.fps || next.ntsc !== before.ntsc;
            // Apply without a change records no undo step and does not touch the project.
            const unchanged = (!next.name || next.name === s.project.name) && next.width === Number(s.project.width) && next.height === Number(s.project.height) && !rateChanged;
            if (unchanged) return;
            // A change that would push a clip past the 60-minute limit is refused before anything changes (the overlap
            // message below is for clips that would collide).
            if (rateChanged && !Time().rescaleFits(s.project, next.fps, next.ntsc)) return showNotice(s, 'rateChangeLimit', 'That frame rate would make the project longer than 60 minutes.', true);
            if (rateChanged && !(await s.ctx.confirmDialog(tr(s, 'changeRateTitle', 'Change the frame rate?'), tr(s, 'changeRateCopy', 'All clip times are rounded to {{rate}}. You can undo this.').replace('{{rate}}', Time().rateLabel(next, P.uiLocale())), tr(s, 'apply', 'Apply')))) return;
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
            const renamed = !!next.name && next.name !== s.project.name;
            const ok = mutate(s, 'project settings', project => {
                if (next.name) project.name = next.name;
                project.width = next.width; project.height = next.height;
                if (rateChanged) Time().rescaleProject(project, next.fps, next.ntsc);
            });
            if (ok && rateChanged) { s.frame = Time().frameAtRate(s.frame, before, next); s.preview.seek(s.frame); }
            if (!ok && rateChanged) showNotice(s, 'rateChangeFailed', 'The frame rate could not be changed because some clips would overlap.', true);
            // The project list shows names from the server; refresh it once the new name is saved.
            if (ok && renamed) saveProject(s).then(() => loadProjects(s)).catch(() => {});
        });
    }

    // options: ratio ('9:16' …) is the shape chosen on the start page; plan opens the storyboard of the new project.
    async function openNewProject(s, options = {}) {
        if (P.refuse(s)) return;
        await P.flushArtwork(s);
        if (s.dirty && !(await saveUntilClean(s))) return;
        if (s.disposed) return;
        const wanted = ratioSizes(s, options.ratio), size = wanted.find(item => Math.min(item.width, item.height) === 1080) || wanted[0] || sizes(s).find(item => Number(item.width) === 1920 && Number(item.height) === 1080) || sizes(s)[0] || { width: 1920, height: 1080 };
        const values = { name: '', width: Number(size.width), height: Number(size.height), fps: 30, ntsc: false };
        const host = openModal(s, `<form class="vs-modal" data-new-project-form role="dialog" aria-modal="true" aria-labelledby="vs-new-title-${esc(s, s.id)}">${head(s, 'vs-new-title', tr(s, 'newProject', 'New project'))}${fieldsMarkup(s, values)}${options.plan ? footMarkup(s, 'createAndPlan', 'Create and plan') : footMarkup(s, 'createProject', 'Create project')}</form>`);
        const form = host.querySelector('[data-new-project-form]'), note = form.querySelector('[data-dialog-note]');
        wireFields(s, form, values);
        // The dialog stays until the project is there: nothing typed is lost when the server refuses.
        const working = on => form.querySelectorAll('button, input, select').forEach(control => { control.disabled = on; });
        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (form.classList.contains('is-working')) return;
            const next = readFields(host), settings = { width: next.width, height: next.height, fps: next.fps };
            if (next.ntsc) settings.ntsc = true;
            form.classList.add('is-working');
            note.classList.remove('is-error');
            note.textContent = tr(s, 'creatingProject', 'Creating…');
            working(true);
            let created = false, failed = false;
            try { created = await createProject(s, next.name || tr(s, 'untitled', 'Untitled project'), settings); }
            catch (_) { failed = true; }
            if (s.disposed) return;
            if (failed && form.isConnected && !s.cameraImportAwaitCreate) {
                form.classList.remove('is-working');
                working(false);
                note.classList.add('is-error');
                note.textContent = tr(s, 'createFailed', 'Could not create the project.');
                form.querySelector('[type="submit"]').focus({ preventScroll: true });
                return;
            }
            if (form.isConnected) closeModal(s);
            if (failed) showNotice(s, 'createFailed', 'Could not create the project.', true);
            if (created) { if (options.plan) P.setWorkspace(s, 'plan'); }
            else if (s.cameraImportAwaitCreate && P.resumeCameraImport) P.resumeCameraImport(s);
        });
    }

    // ---- What the lists say about a project ----
    // The picture that stands for a project: its first picture clip in timeline order (earliest start, then track order), else the first
    // picture in its media, else its first title. Audio tracks, hidden tracks and disabled clips do not count.
    function firstVisualAsset(project) {
        const assets = (project && project.assets) || [], byId = new Map(assets.map(asset => [asset.id, asset])), artwork = asset => window.VideoStudioMedia.isArtwork(asset);
        let picture = null, title = null;
        ((project && project.tracks) || []).forEach((track, index) => {
            if (track.kind === 'audio' || track.hidden) return;
            (track.clips || []).forEach(clip => {
                const asset = clip.disabled ? null : byId.get(clip.asset_id), before = other => !other || clip.start < other.start || clip.start === other.start && index < other.index;
                if (!asset || !asset.has_poster) return;
                if (!artwork(asset)) { if (before(picture)) picture = { start: clip.start, index, asset }; }
                else if (before(title)) title = { start: clip.start, index, asset };
            });
        });
        return picture ? picture.asset : assets.find(asset => (asset.kind === 'video' || asset.kind === 'image') && asset.has_poster && !artwork(asset)) || (title ? title.asset : null);
    }
    function listedId(item) { return item.id || item.project_id || ''; }
    function storedItem(s, id) { return (s.projects || []).find(entry => listedId(entry) === id) || null; }
    // The open project shows its local name (an unsaved rename included); the others show their saved name.
    function storedName(s, item) {
        if (listedId(item) === s.projectId && s.project && s.project.name) return s.project.name;
        return (item.project && item.project.name) || tr(s, 'untitled', 'Untitled project');
    }
    // The listed storage (only GET /projects?sizes=1 has it): '' when the server's capped size walk gave up.
    function storageText(item) { return item && typeof item.storage_bytes === 'number' ? P.formatBytes(item.storage_bytes, P.uiLocale()) || '0 B' : ''; }
    function dateOf(value) { const date = value ? new Date(value) : null; return date && date.getFullYear() > 1970 ? date : null; }
    const daysAgo = date => Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
    const upper = text => text.charAt(0).toLocaleUpperCase(P.uiLocale()) + text.slice(1);
    const dayMonth = date => date.toLocaleDateString(P.uiLocale(), { day: 'numeric', month: 'long', ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
    // "2 hours ago", "Yesterday"; after a week the date.
    function changedAgo(value) {
        const date = dateOf(value);
        if (!date) return '';
        const seconds = Math.min(0, (date - Date.now()) / 1000), days = daysAgo(date);
        try {
            const words = new Intl.RelativeTimeFormat(P.uiLocale(), { numeric: 'auto' });
            if (seconds > -60) return upper(words.format(0, 'second'));
            if (seconds > -3600) return upper(words.format(Math.round(seconds / 60), 'minute'));
            if (!days) return upper(words.format(Math.round(seconds / 3600), 'hour'));
            return days > -7 ? upper(words.format(days, 'day')) : dayMonth(date);
        } catch (_) { return date.toLocaleDateString(); }
    }
    // "Today, 14:32", "Yesterday, 09:10"; before that the date with the time.
    function dayAndTime(value) {
        const date = dateOf(value);
        if (!date) return '';
        const days = daysAgo(date), time = date.toLocaleTimeString(P.uiLocale(), { hour: '2-digit', minute: '2-digit' });
        try { return (days > -2 ? upper(new Intl.RelativeTimeFormat(P.uiLocale(), { numeric: 'auto' }).format(Math.min(0, days), 'day')) : dayMonth(date)) + ', ' + time; }
        catch (_) { return date.toLocaleString(); }
    }
    // "1:08", or "Empty" for a project without clips.
    function lengthText(s, project) { return !(project.tracks || []).some(track => (track.clips || []).length) ? tr(s, 'projectEmpty', 'Empty') : Time().clockSeconds(P.T().projectEnd(project) / Time().rate(project)); }

    // "All projects" is the start page: it comes up with the list that is known and asks for the storage sizes.
    async function openProjectManager(s) {
        if (s.disposed || s.featureDisabled) return null;
        if (s.workspace === 'start') P.closePopovers(s);
        else if (!P.setWorkspace(s, 'start')) return null;
        await P.refreshStart(s);
        return s.disposed ? null : s.q('[data-manager]');
    }

    // ---- Rename, delete ----
    // The open project is renamed through the normal edit and save path (one undo step). Another project's document is
    // read and saved again with the new name, with the If-Match of the copy just read.
    async function renameStoredProject(s, id, name) {
        try {
            if (id === s.projectId && s.project) {
                if (!mutate(s, 'rename', project => { project.name = name; })) throw new Error('rename_refused');
                // A failed save explains itself (its notice or the conflict choices).
                return !!(await saveUntilClean(s));
            }
            const stored = await request(projectURL(id), { signal: s.abort.signal });
            const project = hydrateProject(s, stored.body.project || stored.body);
            project.name = name;
            await request(projectURL(id), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': stored.etag }, body: JSON.stringify(canonicalProject(project)), signal: s.abort.signal });
            return true;
        } catch (_) {
            if (!s.disposed) showNotice(s, 'renameFailed', 'The project could not be renamed.', true);
            return false;
        }
    }
    // Forgets the open project after it was deleted: pending saves, draft, undo history, jobs and the source monitor.
    function leaveDeletedProject(s) {
        s.projectEpoch = (s.projectEpoch || 0) + 1;
        clearTimeout(s.autosaveTimer);
        if (s.preview) s.preview.pause();
        if (s.sourceAssetId && P.closeSource) P.closeSource(s);
        clearDraft(s);
        P.cancelTextApplies(s);
        s.q('[data-conflict-host]')?.replaceChildren();
        if (s.preview && typeof s.preview.resetProject === 'function') s.preview.resetProject();
        if (s.media && typeof s.media.clear === 'function') s.media.clear();
        Object.assign(s, { projectId: '', project: null, etag: '', desktopPath: '', savedProject: null, dirty: false, conflict: false, conflictPromise: null, saveError: '', history: [], redo: [], textBefore: null, jobs: [], selectedClipId: '', selectedAssetId: '', mediaFolder: '', frame: 0 });
        s.artworkRevision++;
    }
    // Deletes a project after a question that names it and what is lost; the server cancels its running tasks. The page stays: with the
    // open project gone no project is open. Answers whether the project is gone. `started` runs after the yes.
    async function deleteStoredProject(s, id, started) {
        const item = storedItem(s, id);
        if (!item || s.disposed || P.refuse(s)) return false;
        const name = storedName(s, item), size = storageText(item);
        const copy = size
            ? fill(tr(s, 'deleteProjectCopy', '{{name}} and its {{size}} (media, exports and versions) are deleted. Running tasks are cancelled. This cannot be undone.'), { name, size })
            : fill(tr(s, 'deleteProjectCopyUnknown', '{{name}} and all its media, exports and versions are deleted. Running tasks are cancelled. This cannot be undone.'), { name });
        if (!(await s.ctx.confirmDialog(tr(s, 'deleteProjectTitle', 'Delete this project?'), copy, tr(s, 'delete', 'Delete'))) || s.disposed) return false;
        if (started) started();
        if (id === s.projectId) {
            // A save that is still running would answer 404 after the delete; let it finish first.
            clearTimeout(s.autosaveTimer);
            if (s.savePromise) await s.savePromise.catch(() => {});
        }
        try {
            await request(projectURL(id), { method: 'DELETE', signal: s.abort.signal });
        } catch (error) {
            // Deleted elsewhere already: the list drops it like a delete from here.
            if (error.status !== 404) { if (!s.disposed) showNotice(s, 'projectDeleteFailed', 'The project could not be deleted.', true); return false; }
        }
        if (s.disposed) return false;
        s.projects = (s.projects || []).filter(entry => listedId(entry) !== id);
        if (id === s.projectId) {
            leaveDeletedProject(s);
            P.renderEmptyProject(s);
            P.renderFilters(s);
            P.renderToolbar(s);
            P.renderJobs(s);
        }
        showNotice(s, 'projectDeleted', 'Project deleted.', false);
        return true;
    }

    // ---- Copy ----
    const DUPLICATE_TEXT = { duplicateTooLarge: 'The copy would exceed this project\'s storage limit.', duplicateNoSpace: 'There is not enough free disk space for the copy.', duplicateFailed: 'The project could not be copied.' };
    function duplicateKey(code) { return code === 'duplicate_quota' ? 'duplicateTooLarge' : code === 'insufficient_disk_space' ? 'duplicateNoSpace' : 'duplicateFailed'; }
    // Polls one job of any project until it ends; the jobs part's pollJob is bound to the open project. Returns the job,
    // or null when the editor closed.
    async function watchJob(s, jobId, progress) {
        for (let round = 0; !s.disposed; round++) {
            const response = await request(P.API + '/jobs/' + encodeURIComponent(jobId), { signal: s.abort.signal });
            const job = response.body.job || response.body;
            if (P.TERMINAL.includes(job.status)) return job;
            if (progress) progress(Number(job.progress) || 0);
            await new Promise(resolve => window.setTimeout(resolve, round < 4 ? 400 : 1200));
        }
        return null;
    }
    function copyName(s, name) { return fill(tr(s, 'duplicateNameDefault', '{{name}} (copy)'), { name }).slice(0, 120); }
    // Copies a stored project (its document, media and posters) in a background job and answers the id of the copy, '' when there is
    // none. The server checks the quota and the free space.
    async function duplicateProject(s, id, name, progress) {
        // The server copies what is saved.
        if (id === s.projectId && s.project) { await P.flushArtwork(s); if (s.dirty && !(await saveUntilClean(s))) return ''; }
        let code = '';
        try {
            const response = await request(projectURL(id) + '/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': P.idempotencyKey() }, body: JSON.stringify({ kind: 'duplicate', name }), signal: s.abort.signal });
            const job = response.body.job || response.body;
            // The jobs list of the open project may show the copy too; the notice below is its only announcement.
            s.notifiedJobs.add(job.id);
            const done = await watchJob(s, job.id, progress);
            if (!done || s.disposed || done.status === 'cancelled') return '';
            if (done.status === 'succeeded') {
                const copy = done.result && done.result.project_id || '';
                showNotice(s, 'duplicateDone', 'Project copied.', false, copy ? { action: { label: tr(s, 'openProject', 'Open'), run: () => switchProject(s, copy).catch(() => {}) } } : undefined);
                return copy || 'copied';
            }
            code = done.error;
        } catch (error) { code = error.body && error.body.code; }
        if (!s.disposed) { const key = duplicateKey(code); showNotice(s, key, DUPLICATE_TEXT[key], true); }
        return '';
    }
    // On the start page the copy is named in a card beside its original, elsewhere in a dialog. The size is shown first.
    function openDuplicateProject(s, id) {
        const item = storedItem(s, id) || (id && id === s.projectId ? { id, project: s.project } : null);
        if (!item || s.disposed || P.refuse(s)) return;
        if (s.workspace === 'start' && P.startCopy(s, id)) return;
        const text = entry => (storageText(entry)
            ? fill(tr(s, 'duplicateCopy', 'Copies the project file, its media and posters. Exports, previews and versions are not copied. The copy needs {{size}}.'), { size: storageText(entry) })
            : tr(s, 'duplicateCopyUnknown', 'Copies the project file, its media and posters. Exports, previews and versions are not copied. The size of the copy could not be measured.'));
        const host = openModal(s, `<form class="vs-modal" data-duplicate-form role="dialog" aria-modal="true" aria-labelledby="vs-duplicate-title-${esc(s, s.id)}">${head(s, 'vs-duplicate-title', tr(s, 'duplicateTitle', 'Duplicate project'))}<div class="vs-modal-body"><label class="vs-dialog-field"><span>${esc(s, tr(s, 'duplicateNameLabel', 'Name of the copy'))}</span><input type="text" data-duplicate-name maxlength="120" required value="${esc(s, copyName(s, storedName(s, item)))}" autocomplete="off" spellcheck="false"></label><p class="vs-dialog-text" data-duplicate-size>${esc(s, text(item))}</p></div>${footMarkup(s, 'duplicateStart', 'Duplicate')}</form>`);
        const form = host.querySelector('[data-duplicate-form]'), input = form.querySelector('[data-duplicate-name]');
        input.select();
        // The list of the header has no sizes yet.
        if (!storageText(item)) loadProjects(s, { sizes: true }).then(() => { const size = form.querySelector('[data-duplicate-size]'), entry = storedItem(s, id); if (size.isConnected && entry) size.textContent = text(entry); }).catch(() => {});
        form.addEventListener('submit', event => {
            event.preventDefault();
            const name = input.value.trim().slice(0, 120);
            closeModal(s);
            if (!name || s.disposed || s.workspace === 'start' && P.startCopy(s, id, name)) return;
            showNotice(s, 'duplicateStarted', 'The copy is being created. It appears in the project list when it is ready.', false);
            duplicateProject(s, id, name).then(copy => { if (copy && !s.disposed) loadProjects(s).catch(() => {}); }).catch(() => {});
        });
    }

    // ---- Versions of a project ----
    const VERSION_KINDS = { auto: ['versionAuto', 'Automatic'], manual: ['versionManual', 'Saved version'], before_restore: ['versionBeforeRestore', 'Before restore'] };
    const RESTORE_TEXT = { versionNotFound: 'That version no longer exists.', versionMediaGone: 'This version uses media that was removed.', versionImportBusy: 'Media is still being imported. Try again when it is ready.', projectStorageFull: 'This project has reached its storage limit. Remove media or use another project.', versionRestoreFailed: 'The version could not be restored.' };
    // The versions of the open project, or of the stored project `id`: a dialog over the page that is shown.
    function openVersions(s, id) {
        const target = id || s.projectId, item = storedItem(s, target) || (target && target === s.projectId ? { id: target, project: s.project } : null);
        if (!item || s.disposed || s.featureDisabled) return null;
        const off = s.readonly ? ' disabled' : '';
        const host = openModal(s, `<section class="vs-modal vs-versions" role="dialog" aria-modal="true" aria-labelledby="vs-versions-title-${esc(s, s.id)}" data-manager-versions data-versions-of="${esc(s, target)}">${head(s, 'vs-versions-title', tr(s, 'versionsTitle', 'Versions'))}<div class="vs-modal-body"><p class="vs-dialog-text">${esc(s, storedName(s, item))}</p><form class="vs-version-form" data-version-form><input type="text" data-version-label maxlength="120" placeholder="${esc(s, tr(s, 'versionLabel', 'Label (optional)'))}" aria-label="${esc(s, tr(s, 'versionLabel', 'Label (optional)'))}" autocomplete="off"${off}><button type="submit" class="vs-button"${off}>${icon('save', 18)}<span>${esc(s, tr(s, 'saveVersion', 'Save version now'))}</span></button></form><div class="vs-version-list" data-version-list aria-busy="true">${'<i class="vs-version-wait"></i>'.repeat(3)}</div></div></section>`);
        const dialog = host.querySelector('[data-manager-versions]');
        if (s.readonly) dialog.querySelector('.vs-modal-close').focus({ preventScroll: true });
        dialog.querySelector('[data-version-form]').addEventListener('submit', event => {
            event.preventDefault();
            const button = event.target.querySelector('[type="submit"]');
            button.disabled = true;
            saveVersion(s, dialog, dialog.querySelector('[data-version-label]').value).catch(() => {}).then(() => { button.disabled = s.readonly; });
        });
        dialog.addEventListener('click', event => {
            const button = event.target.closest('[data-version-restore]');
            if (button && !button.disabled) restoreVersion(s, button.dataset.versionRestore, dialog).catch(() => {});
        });
        renderVersions(s, dialog).catch(() => {});
        return dialog;
    }
    function versionRow(s, version) {
        const kind = tr(s, ...(VERSION_KINDS[version.kind] || VERSION_KINDS.auto)), when = dayAndTime(version.created_at);
        const facts = [kind, version.label ? when : '', P.formatBytes(version.size_bytes, P.uiLocale())].filter(Boolean).join(', ');
        return `<li data-version-row="${esc(s, version.id)}"><div><strong>${esc(s, version.label || when || kind)}</strong><small>${esc(s, facts)}</small></div><button type="button" class="vs-button is-dense" data-version-restore="${esc(s, version.id)}"${s.readonly ? ' disabled' : ''}>${esc(s, tr(s, 'restoreVersion', 'Restore'))}</button></li>`;
    }
    // Automatic, manual and before-restore copies of the saved document, newest first (the server lists the oldest first).
    async function renderVersions(s, dialog) {
        const panel = dialog && dialog.querySelector('[data-version-list]');
        if (!panel) return;
        const none = (title, hint) => `<div class="vs-version-none"><strong>${esc(s, title)}</strong>${hint ? esc(s, hint) : ''}</div>`;
        let versions = null;
        try { versions = (await request(projectURL(dialog.dataset.versionsOf) + '/versions', { signal: s.abort.signal })).body.versions || []; } catch (_) { /* said below */ }
        if (!panel.isConnected || s.disposed) return;
        const rows = (versions || []).slice().reverse().map(version => versionRow(s, version)).join('');
        const lost = panel.contains(document.activeElement) || document.activeElement === document.body;
        panel.removeAttribute('aria-busy');
        panel.innerHTML = !versions ? none(tr(s, 'versionsUnavailable', 'Versions could not be loaded.')) : rows ? `<ul>${rows}</ul>` : none(tr(s, 'versionsEmpty', 'No versions yet.'), tr(s, 'versionsEmptyHint', 'They are made while you work, or with the button above.'));
        // The pressed button is gone: the dialog keeps the keyboard.
        if (lost) (panel.querySelector('[data-version-restore]:not(:disabled)') || dialog.querySelector('.vs-modal-close')).focus({ preventScroll: true });
    }
    // "Save version now": the server copies the saved document, so pending titles and edits of the open project are saved first.
    async function saveVersion(s, dialog, rawLabel) {
        if (s.disposed || P.refuse(s)) return;
        const id = dialog.dataset.versionsOf, label = String(rawLabel || '').trim().slice(0, 120);
        if (id === s.projectId) {
            await P.flushArtwork(s);
            if (!(await saveUntilClean(s)) || id !== s.projectId) return;
        }
        try {
            await request(projectURL(id) + '/versions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(label ? { label } : {}), signal: s.abort.signal });
        } catch (error) {
            if (s.disposed) return;
            if (error.status === 413) showNotice(s, 'projectStorageFull', RESTORE_TEXT.projectStorageFull, true);
            else showNotice(s, 'versionSaveFailed', 'The version could not be saved.', true);
            return;
        }
        const field = dialog.querySelector('[data-version-label]');
        if (field) field.value = '';
        await renderVersions(s, dialog);
    }
    // Restores a version. The open project must be clean: it saves first and refuses when it stays dirty. The server keeps the
    // replaced document as a before_restore version and answers the new ETag; the editor then opens the restored project like a
    // project switch (new ETag, fresh undo history). A project that is not open is restored where it lies.
    async function restoreVersion(s, versionId, dialog) {
        const id = dialog && dialog.dataset.versionsOf || s.projectId, open = id === s.projectId && !!s.project;
        if (s.disposed || !id || P.refuse(s)) return;
        const copy = open ? tr(s, 'restoreVersionCopy', 'Your changes are saved first, and the current state is kept as a version.') : tr(s, 'restoreVersionStored', 'The current state is kept as a version.');
        const button = dialog && dialog.querySelector(`[data-version-restore="${CSS.escape(versionId)}"]`), agreed = await s.ctx.confirmDialog(tr(s, 'restoreVersionTitle', 'Restore this version?'), copy, tr(s, 'restoreVersion', 'Restore'));
        if (button && button.isConnected) button.focus({ preventScroll: true });
        if (!agreed || s.disposed) return;
        if (open) {
            await P.flushArtwork(s);
            const clean = await saveUntilClean(s);
            if (s.disposed || id !== s.projectId) return;
            if (!clean || s.dirty) { showNotice(s, 'versionRestoreDirty', 'Save your changes before restoring a version.', true); return; }
        }
        const epoch = s.projectEpoch, moved = () => s.disposed || open && (epoch !== s.projectEpoch || id !== s.projectId);
        try {
            const etag = open ? s.etag : (await request(projectURL(id), { signal: s.abort.signal })).etag;
            await request(projectURL(id) + '/versions/' + encodeURIComponent(versionId) + '/restore', { method: 'POST', headers: { 'If-Match': etag }, signal: s.abort.signal });
        } catch (error) {
            if (moved()) return;
            if (open && (error.status === 412 || error.status === 428)) { s.conflict = true; await showConflict(s); return; }
            const code = error.body && error.body.code;
            const key = code === 'version_not_found' ? 'versionNotFound' : code === 'project_asset_invalid' ? 'versionMediaGone' : code === 'version_restore_dirty' ? 'versionImportBusy' : error.status === 413 ? 'projectStorageFull' : 'versionRestoreFailed';
            showNotice(s, key, RESTORE_TEXT[key], true);
            return;
        }
        if (moved()) return;
        if (!open) {
            if (s.workspace === 'start') P.refreshStart(s, { keep: true });
            await renderVersions(s, dialog);
        } else {
            if (dialog) dialog.closest('[data-modal-host]')?.replaceChildren();
            try { await loadProject(s, id); }
            catch (_) { showNotice(s, 'loadFailed', 'Could not load the current server version.', true); return; }
        }
        showNotice(s, 'versionRestored', 'Version restored.', false);
    }

    // ---- A clip of the Camera app: which project takes it ----
    function cameraVideoPath(path) {
        return typeof path === 'string' && /^Videos\/[^/]+\.(webm|mp4|mov|m4v|mkv)$/i.test(path) && path.indexOf('..') < 0 ? path : '';
    }
    function receiveCameraImport(s, context) {
        if (!s || s.disposed || !context || context.sessionRestore) return;
        const path = cameraVideoPath(context.importPath);
        const token = typeof context.importToken === 'string' ? context.importToken : '';
        if (!path || !/^[A-Za-z0-9-]{8,80}$/.test(token)) return;
        if (s.importOffer && s.importOffer.token === token) return;
        if (s.importOffer || s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal')) {
            showNotice(s, 'cameraImportBusy', 'Finish the open project choice before sending another clip.', true);
            return;
        }
        s.importOffer = { token, path, key: (crypto.randomUUID ? crypto.randomUUID() : token), phase: 'pending' };
        if (s.studioReady) beginCameraImport(s);
    }
    function beginCameraImport(s) {
        const offer = s.importOffer;
        if (!offer || offer.phase !== 'pending' || s.disposed) return;
        const status = s.status;
        if (!status || s.featureDisabled || !status.enabled || !status.desktop_enabled || !status.ffmpeg_ready) {
            showNotice(s, 'cameraImportUnavailable', 'Video Studio is unavailable. The video stays in Videos.', true);
            s.importOffer = null;
            return;
        }
        if (s.readonly) {
            showNotice(s, 'cameraImportReadonly', 'Read-only mode prevents adding this clip. The video stays in Videos.', true);
            s.importOffer = null;
            return;
        }
        offer.phase = 'choosing';
        renderCameraImport(s);
    }
    function renderCameraImport(s) {
        const offer = s.importOffer;
        if (!offer || s.disposed || offer.phase === 'importing' || offer.phase === 'creating') return;
        const rows = (s.projects || []).map(item => {
            const id = listedId(item), project = item.project || {};
            if (!id) return '';
            const facts = [project.tracks ? lengthText(s, project) : '', ratioOf(project.width, project.height), changedAgo(item.updated_at)].filter(Boolean).join(', ');
            return `<button type="button" class="vs-project-item" data-camera-project="${esc(s, id)}"><canvas width="96" height="54" aria-hidden="true"></canvas><span><strong>${esc(s, storedName(s, item))}</strong>${facts ? `<small>${esc(s, facts)}</small>` : ''}</span></button>`;
        }).join('');
        const host = openModal(s, `<section class="vs-modal" role="dialog" aria-modal="true" aria-labelledby="vs-cam-title-${esc(s, s.id)}" data-camera-import>${head(s, 'vs-cam-title', tr(s, 'cameraImportTitle', 'Add this clip'), 'data-camera-cancel')}<div class="vs-modal-body"><p class="vs-dialog-text">${esc(s, rows ? tr(s, 'cameraImportIntro', 'Choose a project. The clip goes into its media library. The timeline stays as it is.') : tr(s, 'cameraImportEmpty', 'No projects yet. Create one to add this clip.'))}</p>${rows ? `<div class="vs-pick-list">${rows}</div>` : ''}</div><footer><button type="button" class="vs-button" data-camera-cancel>${esc(s, tr(s, 'cancel', 'Cancel'))}</button><button type="button" class="vs-primary" data-camera-new>${esc(s, tr(s, 'cameraImportNew', 'New project'))}</button></footer></section>`);
        const dialog = host.querySelector('[data-camera-import]');
        dialog.querySelectorAll('[data-camera-project]').forEach(button => { const id = button.dataset.cameraProject, item = storedItem(s, id); P.drawPoster(s, button.querySelector('canvas'), id, item && item.project); });
        dialog.addEventListener('click', event => {
            event.stopPropagation();
            const projectBtn = event.target.closest('[data-camera-project]');
            if (projectBtn) { chooseCameraProject(s, projectBtn.dataset.cameraProject); return; }
            if (event.target.closest('[data-camera-new]')) { startCameraNewProject(s); return; }
            if (event.target.closest('[data-camera-cancel]')) cancelCameraImport(s);
        });
        dialog.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            cancelCameraImport(s);
        });
        (dialog.querySelector('[data-camera-project]') || dialog.querySelector('[data-camera-new]')).focus();
    }
    function cancelCameraImport(s) {
        if (!s.importOffer || s.importOffer.phase === 'importing') return;
        s.importOffer = null;
        s.cameraImportAwaitCreate = '';
        s.q('[data-modal-host]')?.replaceChildren();
        if (s.app) s.app.focus({ preventScroll: true });
        showNotice(s, 'cameraImportKept', 'Import cancelled. The video stays in Videos.', false);
    }
    async function chooseCameraProject(s, targetId) {
        const offer = s.importOffer;
        if (!offer || offer.phase !== 'choosing' || !targetId) return;
        offer.phase = 'importing';
        s.q('[data-modal-host]')?.replaceChildren();
        if (targetId !== s.projectId) {
            await switchProject(s, targetId);
            if (s.disposed || !s.importOffer || s.importOffer.token !== offer.token) return;
            if (s.projectId !== targetId) {
                offer.phase = 'choosing';
                const missing = !(s.projects || []).some(item => listedId(item) === targetId);
                showNotice(s, missing ? 'cameraImportMissing' : 'cameraImportSaveFailed', 'The project was not changed. The video stays in Videos.', true);
                renderCameraImport(s);
                return;
            }
        }
        // The open project was chosen on the start page: its media are in the editor.
        if (s.workspace === 'start') P.setWorkspace(s, 'edit', { focus: false });
        await runCameraImport(s, offer);
    }
    async function runCameraImport(s, offer) {
        let ok = false;
        try { ok = await P.importDesktopFile(s, { sourcePath: offer.path, idempotencyKey: offer.key }); }
        catch (_) { ok = false; }
        if (s.disposed || !s.importOffer || s.importOffer.token !== offer.token) return;
        if (ok) {
            s.importOffer = null;
            s.q('[data-modal-host]')?.replaceChildren();
            if (P.setTab) P.setTab(s, 'media');
            return;
        }
        offer.phase = 'choosing';
        renderCameraImport(s);
    }
    async function startCameraNewProject(s) {
        const offer = s.importOffer;
        if (!offer || offer.phase !== 'choosing') return;
        offer.phase = 'creating';
        s.cameraImportAwaitCreate = offer.token;
        await openNewProject(s);
        if (s.disposed || !s.importOffer || s.importOffer.token !== offer.token) return;
        if (s.cameraImportAwaitCreate !== offer.token) return;
        const form = s.q('[data-new-project-form]');
        if (!form) {
            s.cameraImportAwaitCreate = '';
            offer.phase = 'choosing';
            renderCameraImport(s);
            return;
        }
        s.q('[data-modal-host]').querySelectorAll('[data-modal-close]').forEach(button => {
            button.addEventListener('click', () => {
                window.setTimeout(() => {
                    if (s.disposed || !s.importOffer || s.importOffer.token !== offer.token) return;
                    if (s.cameraImportAwaitCreate !== offer.token) return;
                    s.cameraImportAwaitCreate = '';
                    s.importOffer.phase = 'choosing';
                    renderCameraImport(s);
                }, 0);
            });
        });
    }
    async function finishCameraImport(s) {
        const token = s.cameraImportAwaitCreate;
        const offer = s.importOffer;
        if (!token || !offer || offer.token !== token || s.disposed) return;
        s.cameraImportAwaitCreate = '';
        if (!s.projectId) {
            offer.phase = 'choosing';
            renderCameraImport(s);
            return;
        }
        offer.phase = 'importing';
        await runCameraImport(s, offer);
    }
    function resumeCameraImport(s) {
        if (!s.importOffer || s.importOffer.token !== s.cameraImportAwaitCreate) return;
        s.cameraImportAwaitCreate = '';
        s.importOffer.phase = 'choosing';
        renderCameraImport(s);
    }

    Object.assign(P, {
        RATIOS, ratioOf, ratioSizes, shapeMarkup, openProjectSettings, openNewProject, openProjectManager, firstVisualAsset, listedId, storedItem, storedName, storageText, changedAgo, lengthText,
        renameStoredProject, deleteStoredProject, copyName, duplicateProject, openDuplicateProject, watchJob, openVersions, renderVersions, restoreVersion,
        receiveCameraImport, beginCameraImport, finishCameraImport, resumeCameraImport
    });
})();
