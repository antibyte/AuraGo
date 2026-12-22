(function () {
    'use strict';

    const P = window.VideoStudioParts;
    const { API, CANVASES, MAX_CLIPS, POPOVERS, PREF_MAGNETIC, PREF_QUALITY, PREF_SNAP, READ_ONLY_SAFE } = P;
    const I = (...args) => P.I(...args);
    const T = (...args) => P.T(...args);
    const assetDisplayName = (...args) => P.assetDisplayName(...args);
    const addSticker = (...args) => P.addSticker(...args);
    const addTitle = (...args) => P.addTitle(...args);
    const addTrackTo = (...args) => P.addTrackTo(...args);
    const applyTextArtwork = (...args) => P.applyTextArtwork(...args);
    const applyTransition = (...args) => P.applyTransition(...args);
    const cancelJob = (...args) => P.cancelJob(...args);
    const canonicalProject = (...args) => P.canonicalProject(...args);
    const clearNotice = (...args) => P.clearNotice(...args);
    const clipMedia = (...args) => P.clipMedia(...args);
    const closePopovers = (...args) => P.closePopovers(...args);
    const closePopoversOutside = (...args) => P.closePopoversOutside(...args);
    const commitField = (...args) => P.commitField(...args);
    const commitText = (...args) => P.commitText(...args);
    const defaultProject = (...args) => P.defaultProject(...args);
    const defaultTracks = (...args) => P.defaultTracks(...args);
    const esc = (...args) => P.esc(...args);
    const fileDrag = (...args) => P.fileDrag(...args);
    const focusKey = (...args) => P.focusKey(...args);
    const freeStart = (...args) => P.freeStart(...args);
    const handleTabKeys = (...args) => P.handleTabKeys(...args);
    const hydrateProject = (...args) => P.hydrateProject(...args);
    const icon = (...args) => P.icon(...args);
    const importDesktopFile = (...args) => P.importDesktopFile(...args);
    const importFiles = (...args) => P.importFiles(...args);
    const isFileDrag = (...args) => P.isFileDrag(...args);
    const layoutMarkup = (...args) => P.layoutMarkup(...args);
    const liveField = (...args) => P.liveField(...args);
    const liveText = (...args) => P.liveText(...args);
    const loadJobs = (...args) => P.loadJobs(...args);
    const maxFrames = (...args) => P.maxFrames(...args);
    const mutate = (...args) => P.mutate(...args);
    const mutateSelected = (...args) => P.mutateSelected(...args);
    const nextStart = (...args) => P.nextStart(...args);
    const openAI = (...args) => P.openAI(...args);
    const openExport = (...args) => P.openExport(...args);
    const openNewProject = (...args) => P.openNewProject(...args);
    const openProjectSettings = (...args) => P.openProjectSettings(...args);
    const projectDuration = (...args) => P.projectDuration(...args);
    const queueAutosave = (...args) => P.queueAutosave(...args);
    const rateOf = (...args) => P.rateOf(...args);
    const readPref = (...args) => P.readPref(...args);
    const recordChange = (...args) => P.recordChange(...args);
    const recoverDraft = (...args) => P.recoverDraft(...args);
    const refreshProject = (...args) => P.refreshProject(...args);
    const renameProject = (...args) => P.renameProject(...args);
    const openProjectManager = (...args) => P.openProjectManager(...args);
    const wireMediaBin = (...args) => P.wireMediaBin(...args);
    const renderAIPanel = (...args) => P.renderAIPanel(...args);
    const renderAssets = (...args) => P.renderAssets(...args);
    const renderEmptyProject = (...args) => P.renderEmptyProject(...args);
    const renderFilters = (...args) => P.renderFilters(...args);
    const renderJobs = (...args) => P.renderJobs(...args);
    const renderJobsButton = (...args) => P.renderJobsButton(...args);
    const renderPreviewEmpty = (...args) => P.renderPreviewEmpty(...args);
    const renderProjectPopover = (...args) => P.renderProjectPopover(...args);
    const request = (...args) => P.request(...args);
    const restoreFocus = (...args) => P.restoreFocus(...args);
    const saveProject = (...args) => P.saveProject(...args);
    const saveUntilClean = (...args) => P.saveUntilClean(...args);
    const scheduleMediaRefresh = (...args) => P.scheduleMediaRefresh(...args);
    const scheduleSave = (...args) => P.scheduleSave(...args);
    const selectedClip = (...args) => P.selectedClip(...args);
    const setInspectorOpen = (...args) => P.setInspectorOpen(...args);
    const setTab = (...args) => P.setTab(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const togglePopover = (...args) => P.togglePopover(...args);
    const totalClipCount = (...args) => P.totalClipCount(...args);
    const tr = (...args) => P.tr(...args);
    const undo = (...args) => P.undo(...args);
    const updateOutput = (...args) => P.updateOutput(...args);
    const updateTransform = (...args) => P.updateTransform(...args);
    const upload = (...args) => P.upload(...args);
    const wireResize = (...args) => P.wireResize(...args);
    const wireTransform = (...args) => P.wireTransform(...args);
    const writePref = (...args) => P.writePref(...args);

    const instances = new Map();
    function dispose(id) {
        const s = instances.get(id);
        if (!s) return;
        if (P.notify) P.notify(P.onDispose, s);
        s.disposed = true;
        s.abort.abort();
        if (s.stickerPicker) s.stickerPicker.dispose();
        if (P.closeMenu) P.closeMenu(s, false);
        if (P.closeMarkerPopover) P.closeMarkerPopover(s, false);
        clearTimeout(s.autosaveTimer);
        clearTimeout(s.toastTimer);
        if (s.textTimers) P.cancelTextApplies(s);
        clearInterval(s.jobsTimer);
        if (window.VideoStudioPlan) window.VideoStudioPlan.dispose(s);
        s.xhrs.forEach(xhr => { try { xhr.abort(); } catch (_) { /* finished */ } });
        if (s.resizeObserver) s.resizeObserver.disconnect();
        if (s.modalObserver) s.modalObserver.disconnect();
        if (P.closeRangeCompare) P.closeRangeCompare(s, { restoreFocus: false, keepJob: true });
        if (s.preview) s.preview.dispose();
        if (P.disposeSource) P.disposeSource(s);
        if (s.media) s.media.dispose();
        if (s.detachTimeline) s.detachTimeline();
        if (s.keyHandler) window.removeEventListener('keydown', s.keyHandler, true);
        if (s.ctx.clearWindowMenus) s.ctx.clearWindowMenus(id);
        s.sessionActionOff?.();
        instances.delete(id);
    }
    function trackTimelineDragging(s) {
        let active = !!s.timelineDragging;
        Object.defineProperty(s, 'timelineDragging', {
            configurable: true,
            enumerable: true,
            get: () => active,
            set: value => {
                const next = !!value;
                if (next === active) return;
                active = next;
                s.sessionActionRevision++;
            }
        });
        return s;
    }
    function appRender(host, id, ctx) {
        dispose(id);
        const s = {
            id, host, ctx, abort: new AbortController(), disposed: false, project: null, projectId: '', desktopPath: '', etag: '',
            status: null, projects: [], jobs: [], jobLocalStops: new Set(), frame: 0, selectedClipId: '', selectionRevision: 0,
            selectionSet: new Set(), selectionPrimary: '', clipboard: null, tool: 'select', trimMode: '', peekReturn: null, ...P.readMediaPrefs(), mediaFolder: '', selectedAssetId: '',
            zoom: 1, snap: readPref(PREF_SNAP) !== 'false', magnetic: readPref(PREF_MAGNETIC) === 'true', loop: false, soloIds: new Set(), renamingTrackId: '', previewQuality: readPref(PREF_QUALITY) || 'auto', dirty: false, saving: false, saveError: '', conflict: false, history: [], redo: [],
            busy: false, revision: 0, sessionActionRevision: 0, sessionDerivedRevision: 0, artworkRevision: 0, savePromise: null, autosaveTimer: 0, libraryTab: 'media', filter: 'all',
            uploads: new Map(), notifiedJobs: new Set(), xhrs: new Set(), projectEpoch: 0, failedArtwork: new Set(), fieldGesture: false,
            textTimers: new Map(), staleArtwork: new Set(), artworkInFlight: new Set(), artworkJobs: new Map(), clipArtRevisions: new Map(), artworkKeys: new Map(), pendingArtwork: new Map(), textBefore: null,
            stageMode: 'timeline', sourceAssetId: '', sourceProjectId: '', sourceIn: null, sourceOut: null, sourceFrame: 0, sourceRate: '', sourceProject: null, sourcePreview: null, sourceShuttle: null,
            importOffer: null, cameraImportAwaitCreate: '', studioReady: false, studioLoaded: false,
            workspace: 'edit', returnTo: 'edit', view: P.readView(), sheet: '', libraryNarrow: null, held: '', heldToken: 0, heldQueue: new Map(), wsBusy: false,
            compare: '', palette: null, selectionSig: '', timelineStale: false, muted: false, exportForm: null, exportFaces: new Map()
        };
        // Timeline gesture owners set this flag directly. Track its transitions centrally so a
        // gesture that starts and ends while a logout decision is open still changes the revision.
        trackTimelineDragging(s);
        instances.set(id, s);
        P.installEmailExports?.(s);
        host.innerHTML = layoutMarkup(s);
        s.q = selector => host.querySelector(selector);
        s.q('[data-preview-quality]').value = s.previewQuality;
        s.app = s.q('.vs-app');
        s.stickerPicker = window.AuraStickerLibrary.mount(s.q('[data-sticker-library]'), { t: key => ctx.t(key), onSelect: name => addSticker(s, name) });
        s.stickerPicker.setDisabled(true);
        s.notice = (key, fallback, error) => showNotice(s, key, fallback, error);
        s.media = window.VideoStudioMedia.create({ onUpdate: () => scheduleMediaRefresh(s), rate: () => rateOf(s) });
        s.timelineOptions = timelineOptions(s);
        s.detachTimeline = T().attach(s.q('[data-timeline]'), s.timelineOptions);
        if (P.wireKeyframeStrip) P.wireKeyframeStrip(s, s.q('[data-timeline]'));
        // The library's effect drops listen on the timeline root after the timeline's own listeners (video-studio-effects-library.js).
        P.wireEffectsLibrary(s);
        // The stage asks for the GL compositor ('auto'); the hidden previewEngine setting forces '2d'. The source monitor stays 2D. Every paint feeds the scopes (onPaint, 2f).
        // P.previewProject(s) may show another state of the project (the picture before the colour correction).
        s.preview = window.VideoStudioPreview.mount(s.q('[data-preview]'), () => (P.previewProject ? P.previewProject(s) : s.project), () => s.frame, frame => {
            s.frame = frame;
            const current = I().formatTime(frame, s.project);
            if (s.q('[data-time]')) s.q('[data-time]').textContent = current;
            T().setPlayhead(s.q('[data-timeline]'), s, s.preview && s.preview.isPlaying());
            updateTransform(s);
            if (P.syncKeyframeControls && s.preview && !s.preview.isPlaying()) P.syncKeyframeControls(s);
            P.notify(P.onFrame, s, frame, !!s.preview && s.preview.isPlaying());
        }, playing => {
            if (!playing && s.shuttle) s.shuttle.reset(); if (!playing && P.syncKeyframeControls) P.syncKeyframeControls(s);
            const button = s.q('[data-action="play"]');
            if (button) { button.innerHTML = icon(playing ? 'pause' : 'play', 20); button.setAttribute('aria-label', tr(s, playing ? 'pause' : 'play', playing ? 'Pause' : 'Play')); button.classList.toggle('is-playing', playing); }
            P.notify(P.onPlay, s, playing);
        }, () => previewScale(s), { painter: P.previewEngine(s), mediaURL: asset => P.previewMediaURL(s, asset), effectCap: () => (P.previewEffectCap ? P.previewEffectCap(s) : 0), onPainterChange: () => P.syncPreviewNotice(s), onProgramFailed: () => { P.syncPreviewNotice(s); if (s.project) renderInspector(s); }, onPaint: () => { if (P.scopesAfterPaint) P.scopesAfterPaint(s); P.paintPoster(s); P.notify(P.onPaint, s); } });
        // The JKL shuttle drives the preview; the preview reports its play state back (see the playing callback).
        s.shuttle = P.createShuttle({ getFrame: () => s.frame, seek: frame => s.preview.seek(frame), play: () => s.preview.play(), pause: () => s.preview.pause(), setRate: rate => s.preview.setRate(rate), maxFrame: () => maxFrames(s) });
        const signal = s.abort.signal;
        host.addEventListener('click', event => {
            if (event.target.closest('.vs-preview-stage,.vs-timeline-scroll') && !event.target.closest('button,input,select,textarea,video')) s.app.focus({ preventScroll: true });
            closePopoversOutside(s, event.target);
            handleClick(s, event);
        }, { signal });
        host.addEventListener('change', event => handleChange(s, event), { signal });
        host.addEventListener('input', event => handleInput(s, event), { signal });
        host.addEventListener('keydown', event => handleTabKeys(s, event), { signal });
        host.addEventListener('dragstart', event => {
            const card = event.target.closest('.vs-library [data-asset-id]');
            if (!card) return;
            if (s.readonly || card.getAttribute('draggable') !== 'true') { event.preventDefault(); return; }
            event.dataTransfer.setData('application/x-video-studio-asset', card.dataset.assetId);
            // Folders in the media bin move the item; the timeline and the preview copy it into the edit.
            event.dataTransfer.effectAllowed = 'copyMove';
        }, { signal });
        host.addEventListener('dragenter', event => fileDrag(s, event, true), { signal });
        host.addEventListener('dragover', event => {
            if (isFileDrag(event)) { fileDrag(s, event, true); return; }
            if (event.target.closest('.vs-preview-stage[data-stage]')) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }
        }, { signal });
        host.addEventListener('dragleave', event => { if (!host.contains(event.relatedTarget)) fileDrag(s, event, false); }, { signal });
        host.addEventListener('drop', event => {
            if (isFileDrag(event)) {
                event.preventDefault(); fileDrag(s, event, false);
                importFiles(s, Array.from(event.dataTransfer.files || []));
                return;
            }
            if (event.target.closest('.vs-preview-stage[data-stage]')) {
                event.preventDefault();
                const assetId = event.dataTransfer.getData('application/x-video-studio-asset');
                if (assetId) addAssetToTrack(s, assetId, '', s.frame);
            }
        }, { signal });
        wireMediaBin(s);
        s.q('[data-file-input]').addEventListener('change', async event => {
            await importFiles(s, Array.from(event.target.files || []));
            event.target.value = '';
        }, { signal });
        wireResize(s);
        wireTransform(s);
        P.wireCropBox(s);
        P.wireMaskBox(s);
        if (P.wireScopes) P.wireScopes(s);
        if (P.wireEffectStack) P.wireEffectStack(s);
        P.wireSource(s);
        // Plan mode (video-studio-plan.js): the storyboard listeners.
        if (window.VideoStudioPlan) window.VideoStudioPlan.install(s);
        Object.values(P.regions).forEach(region => { if (region.mount) region.mount(s); });
        if (P.rows && P.rows.wire) P.rows.wire(s, s.q('[data-inspector]'));
        if (s.view.ltab !== s.libraryTab) setTab(s, s.view.ltab);
        if (typeof MutationObserver === 'function') {
            s.modalObserver = new MutationObserver(() => P.syncInert(s));
            [s.q('[data-modal-host]'), s.q('[data-conflict-host]')].forEach(node => s.modalObserver.observe(node, { childList: true }));
        }
        s.keyHandler = event => handleKeys(s, event);
        window.addEventListener('keydown', s.keyHandler, true);
        window.addEventListener('keyup', event => { if (s.shuttle) s.shuttle.release(String(event.key || '').toLowerCase()); }, { signal });
        window.addEventListener('blur', () => { if (s.shuttle) s.shuttle.release('k'); }, { signal });
        if (typeof ctx.setWindowBeforeClose === 'function') ctx.setWindowBeforeClose(id, async () => {
            if (s.readonly) return true;
            if (window.VideoStudioPlan && !(await window.VideoStudioPlan.flush(s))) return false;
            await P.flushArtwork(s);
            while (s.dirty && !s.disposed) {
                const saved = await saveProject(s);
                if (!saved) return false;
            }
            return !s.dirty;
        });
        const sessionRevision = () => JSON.stringify([s.projectId, s.projectEpoch, s.revision - s.sessionDerivedRevision, s.sessionActionRevision]);
        s.sessionActionOff = ctx.registerSessionAction?.(id, {
            inspect: () => ({
                dirty: !!(s.dirty || s.timelineDragging || s.fieldGesture || s.saving || s.savePromise || s.pendingArtwork.size || s.textTimers.size || s.staleArtwork.size || s.artworkInFlight.size),
                revision: sessionRevision(),
                label: s.project?.name || tr(s, 'title', 'Video Studio')
            }),
            decide: snapshot => ctx.decideSessionAction?.({ title: snapshot.title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expectedRevision => {
                const dirty = () => !!(s.dirty || s.timelineDragging || s.fieldGesture || s.saving || s.savePromise || s.pendingArtwork.size || s.textTimers.size || s.staleArtwork.size || s.artworkInFlight.size);
                if (s.disposed || sessionRevision() !== expectedRevision) return false;
                if (!dirty()) return { revision: expectedRevision };
                if (s.readonly || !s.project || s.timelineDragging || s.fieldGesture) return false;
                await P.flushArtwork(s);
                if (s.disposed || s.timelineDragging || s.fieldGesture || sessionRevision() !== expectedRevision) return false;
                if (s.dirty && !await saveUntilClean(s)) return false;
                return !dirty() && sessionRevision() === expectedRevision ? { revision: expectedRevision } : false;
            }
        });
        if (ctx.setWindowMenus) ctx.setWindowMenus(id, [{
            label: tr(s, 'project', 'Project'), items: [
                { label: tr(s, 'newProject', 'New project'), action: () => createProjectPrompt(s) },
                { label: tr(s, 'projectSettings', 'Project settings…'), action: () => openProjectSettings(s) },
                { label: tr(s, 'allProjects', 'All projects…'), action: () => openProjectManager(s) },
                { label: tr(s, 'save', 'Save'), action: () => saveProject(s) },
                { label: tr(s, 'export', 'Export'), action: () => showExport(s) }
            ]
        }, {
            label: tr(s, 'edit', 'Edit'), items: [
                { label: tr(s, 'undo', 'Undo'), action: () => undo(s, false) },
                { label: tr(s, 'redo', 'Redo'), action: () => undo(s, true) },
                { label: tr(s, 'cut', 'Cut'), action: () => P.cutSelection(s) },
                { label: tr(s, 'copyClips', 'Copy'), action: () => P.copySelection(s) },
                { label: tr(s, 'paste', 'Paste'), action: () => P.pasteClipboard(s, 'overwrite') },
                { label: tr(s, 'selectAll', 'Select all'), action: () => P.selectAll(s) },
                { label: tr(s, 'split', 'Split'), action: () => P.splitSelection(s) },
                { label: tr(s, 'delete', 'Delete'), action: () => P.deleteSelection(s, false) },
                { label: tr(s, 'rippleDelete', 'Ripple delete'), action: () => P.deleteSelection(s, true) }
            ]
        }]);
        renderFilters(s);
        renderAIPanel(s);
        renderToolbar(s);
        if (ctx && ctx.importPath && !ctx.sessionRestore && P.receiveCameraImport) P.receiveCameraImport(s, ctx);
        initialize(s).catch(() => {
            if (!s.disposed) showNotice(s, 'loadFailed', 'Video Studio could not load.', true);
            markStudioReady(s);
        });
    }
    function markStudioReady(s) {
        if (!s || s.studioReady || s.disposed) return;
        s.studioReady = true;
        if (P.beginCameraImport) P.beginCameraImport(s);
        // An id stored while the first load ran (openProject) opens now.
        if (s.ctx.projectId && s.ctx.projectId !== s.projectId) openProject(s.id, s.ctx.projectId);
    }
    async function initialize(s) {
        const response = await request(API + '/status', { signal: s.abort.signal });
        s.status = response.body;
        // The server's effect registry and what its FFmpeg lacks; a server from before 2a sends neither (built-in copy).
        window.VideoStudioEffects.adopt(s.status.registry, s.status.unavailable);
        if (!s.status.enabled || !s.status.desktop_enabled || !s.status.ffmpeg_ready) {
            const disabled = s.q('[data-disabled]');
            disabled.hidden = false;
            const issueKey = ({ ffmpeg_unavailable: 'ffmpegMissing', ffmpeg_missing: 'ffmpegMissing', video_studio_disabled: 'featureDisabled', desktop_disabled: 'featureDisabled', read_only: 'readonly', admin_required: 'adminRequired' })[s.status.issue];
            const issue = issueKey ? tr(s, issueKey, issueKey === 'ffmpegMissing' ? 'FFmpeg is not available on this server.' : 'Video Studio is currently unavailable.') : tr(s, 'unavailable', 'Video Studio is currently unavailable.');
            disabled.innerHTML = `<span class="vs-disabled-icon">${icon('alert', 18)}</span><div><strong>${esc(s, tr(s, 'unavailableTitle', 'Studio unavailable'))}</strong><p>${esc(s, issue)}</p></div>`;
        }
        s.featureDisabled = !s.status.enabled || !s.status.desktop_enabled;
        s.readonly = !!s.status.read_only || s.featureDisabled;
        s.app.classList.toggle('is-readonly', s.readonly);
        s.stickerPicker.setDisabled(s.readonly || !s.project);
        renderAIPanel(s);
        if (s.featureDisabled) {
            // Every project endpoint refuses while the feature is off; show the calm empty state, not a load error.
            s.studioLoaded = true;
            renderEmptyProject(s);
            populateCanvas(s);
            renderToolbar(s);
            disableWriteControls(s);
            markStudioReady(s);
            return;
        }
        await loadProjects(s);
        if (!s.project && s.projects.length) {
            // A launch may name the project. One that is gone falls back to the first.
            const named = s.ctx.projectId && s.projects.some(item => item.id === s.ctx.projectId);
            await loadProject(s, named ? s.ctx.projectId : s.projects[0].id);
        }
        else if (!s.project) renderEmptyProject(s);
        s.studioLoaded = true;
        populateCanvas(s);
        renderToolbar(s);
        renderUI(s);
        s.jobsTimer = window.setInterval(() => { if (!s.disposed && s.projectId) loadJobs(s).catch(() => {}); }, 2500);
        markStudioReady(s);
    }
    function disableWriteControls(s) {
        s.app.querySelectorAll(['new-project', 'save', 'export', 'upload', 'browse', 'add-media', 'add-title', 'open-voiceover'].map(action => `[data-action="${action}"]`).join(',') + ',[data-sticker],[data-place-asset],[data-canvas]').forEach(control => { control.disabled = true; });
    }
    // The project manager asks for storage sizes (`{ sizes: true }`); the popover keeps the cheap list.
    async function loadProjects(s, options = {}) {
        const response = await request(API + '/projects' + (options.sizes ? '?sizes=1' : ''), { signal: s.abort.signal });
        s.projects = Array.isArray(response.body.projects) ? response.body.projects : [];
        // A project cannot move away under a pressed pointer.
        const draw = () => { if (!s.q('[data-project-popover]').hidden) renderProjectPopover(s); };
        if (P.whenFree) P.whenFree(s, 'header:projects', draw); else draw();
    }
    async function loadProject(s, id) {
        if (!id) return;
        const loadToken = s.loadToken = (s.loadToken || 0) + 1;
        s.q('[data-modal-host]')?.replaceChildren();
        s.busy = true;
        try {
            const response = await request(API + '/projects/' + encodeURIComponent(id), { signal: s.abort.signal });
            if (s.disposed || loadToken !== s.loadToken || s.timelineDragging) return false;
            const epoch = s.projectEpoch = (s.projectEpoch || 0) + 1;
            const switching = s.projectId !== id;
            s.q('[data-conflict-host]')?.replaceChildren();
            s.conflict = false; s.saveError = ''; s.jobs = []; s.fieldGesture = null; s.pendingRefresh = false; s.conflictPromise = null;
            // Another project opens at the top of its media bin; reloading the same project keeps the open folder.
            if (switching) {
                s.mediaFolder = ''; s.selectedAssetId = '';
                if (s.preview && typeof s.preview.resetProject === 'function') s.preview.resetProject();
                if (s.media && typeof s.media.clear === 'function') s.media.clear();
            }
            s.projectId = id;
            s.etag = response.etag;
            s.desktopPath = response.body.desktop_path || '';
            s.project = hydrateProject(s, response.body.project || response.body);
            s.savedProject = canonicalProject(s.project);
            s.selectedClipId = '';
            s.frame = 0;
            s.soloIds = new Set(); s.renamingTrackId = '';
            s.history = []; s.redo = []; s.dirty = false; s.textBefore = null; P.cancelTextApplies(s); s.artworkRevision++;
            if (s.preview) s.preview.seek(0);
            const draftConflict = await recoverDraft(s, id, epoch);
            if (s.disposed || epoch !== s.projectEpoch || id !== s.projectId) return false;
            ensureTracks(s);
            await loadJobs(s).catch(() => {});
            if (s.disposed || epoch !== s.projectEpoch || id !== s.projectId) return false;
            showProject(s);
            if (switching && P.notify) P.notify(P.onProject, s);
            // The recovered draft uses media removed elsewhere: the choices open over the recovered project.
            if (draftConflict && s.conflict) P.showConflict(s).catch(() => {});
            return true;
        } finally { s.busy = false; }
    }
    // An opened project leaves the start page (setWorkspace draws it); elsewhere the workspace stays.
    function showProject(s) { if (s.workspace !== 'start' || !P.setWorkspace || !P.setWorkspace(s, 'edit')) renderUI(s); }
    // Projects created elsewhere (API, agent) may have no tracks; give them the default set once.
    function ensureTracks(s) {
        if (!s.project || s.readonly || (s.project.tracks || []).length) return false;
        s.project.tracks = defaultTracks(s);
        scheduleSave(s);
        return true;
    }
    async function createProject(s, name, settings) {
        if (s.readonly) return showNotice(s, 'readonly', 'Read-only mode prevents editing.', true);
        const loadToken = s.loadToken = (s.loadToken || 0) + 1;
        const result = await request(API + '/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ name: name || tr(s, 'untitled', 'Untitled project') }, settings || {})) });
        if (s.disposed || loadToken !== s.loadToken) return false;
        const epoch = s.projectEpoch = (s.projectEpoch || 0) + 1;
        s.q('[data-conflict-host]')?.replaceChildren();
        s.conflict = false; s.saveError = ''; s.jobs = []; s.fieldGesture = null; s.pendingRefresh = false; s.conflictPromise = null;
        if (s.preview && typeof s.preview.resetProject === 'function') s.preview.resetProject();
        if (s.media && typeof s.media.clear === 'function') s.media.clear();
        const wrapper = result.body;
        s.projectId = wrapper.id || wrapper.project_id || wrapper.project && wrapper.project.id;
        s.etag = result.etag;
        s.desktopPath = wrapper.desktop_path || '';
        s.project = hydrateProject(s, wrapper.project || Object.assign(defaultProject(name, s), settings || {}));
        if (!s.project.tracks || !s.project.tracks.length) s.project.tracks = defaultTracks(s);
        s.project.name = name || s.project.name;
        s.savedProject = canonicalProject(s.project);
        s.dirty = true;
        s.history = []; s.redo = []; s.selectedClipId = ''; s.mediaFolder = ''; s.selectedAssetId = ''; s.frame = 0; s.jobs = []; s.textBefore = null; P.cancelTextApplies(s); s.artworkRevision++; s.soloIds = new Set(); s.renamingTrackId = '';
        await saveProject(s);
        if (s.disposed || epoch !== s.projectEpoch) return false;
        await loadProjects(s);
        if (s.disposed || epoch !== s.projectEpoch) return false;
        showProject(s);
        if (P.notify) P.notify(P.onProject, s);
        if (s.cameraImportAwaitCreate && P.finishCameraImport) await P.finishCameraImport(s);
        return true;
    }
    async function createProjectPrompt(s) {
        const epoch = s.projectEpoch || 0;
        closePopovers(s);
        if (s.disposed || epoch !== (s.projectEpoch || 0)) return;
        await openNewProject(s);
    }
    async function switchProject(s, targetId) {
        if (!targetId || targetId === s.projectId || s.timelineDragging) return;
        closePopovers(s);
        await P.flushArtwork(s);
        if (s.dirty && !(await saveUntilClean(s))) return;
        try { await loadProject(s, targetId); clearNotice(s); }
        catch (_) { showNotice(s, 'loadFailed', 'Could not open this project.', true); }
    }
    function populateCanvas(s) {
        const select = s.q('[data-canvas]');
        if (!select) return;
        const sizes = s.status && s.status.limits && s.status.limits.canvas_sizes || CANVASES.map(c => ({ width: c.width, height: c.height }));
        select.innerHTML = sizes.map(size => {
            const key = CANVASES.find(c => c.width === size.width && c.height === size.height)?.key || (size.width + 'x' + size.height);
            return `<option value="${Number(size.width)}x${Number(size.height)}">${esc(s, tr(s, key, `${size.width} × ${size.height}`))}</option>`;
        }).join('');
        if (s.project) select.value = `${s.project.width}x${s.project.height}`;
        if (s.readonly) select.disabled = true;
    }
    function renderToolbar(s) {
        const name = s.q('[data-project-name]');
        if (name) name.textContent = s.project ? s.project.name || tr(s, 'untitled', 'Untitled project') : tr(s, 'noProject', 'No project');
        const chip = s.q('[data-save-state]');
        if (chip) {
            chip.hidden = !s.project;
            const state = s.conflict ? 'conflict' : s.saving ? 'saving' : s.saveError ? 'error' : s.dirty ? 'dirty' : 'saved';
            chip.className = 'vs-save-chip is-' + (state === 'conflict' ? 'error' : state);
            // The dot and a word; the whole sentence is the tooltip and the name of the button.
            const words = { saving: ['savingShort', 'Saving…'], conflict: ['conflictShort', 'Changed elsewhere'], error: ['saveFailed', 'Save failed'], dirty: ['unsavedShort', 'Not saved'], saved: ['savedShort', 'Saved'] }[state];
            const label = state === 'saving' ? tr(s, 'saving', 'Saving…') : state === 'conflict' ? tr(s, 'saveConflict', 'Not saved: changed elsewhere') : state === 'error' ? tr(s, 'saveFailed', 'Save failed') : state === 'dirty' ? tr(s, 'unsaved', 'Unsaved changes') : tr(s, 'saved', 'All changes saved');
            chip.dataset.saveState = state;
            chip.innerHTML = `<i class="vs-save-dot"></i><span class="vs-save-word">${esc(s, tr(s, words[0], words[1]))}</span>`;
            chip.title = state === 'conflict' ? tr(s, 'saveConflictHint', 'Autosave is paused. Click to choose which version to keep.') : state === 'error' ? tr(s, 'retrySave', 'Click to try saving again') : state === 'dirty' ? tr(s, 'saveNow', 'Click to save now') : label;
            chip.setAttribute('aria-label', label === chip.title ? label : label + '. ' + chip.title);
            chip.disabled = s.featureDisabled || !s.project;
        }
        const undo = s.q('[data-action="undo"]'), redo = s.q('[data-action="redo"]');
        if (undo) undo.disabled = !s.history.length || s.readonly || !!s.mediaRemoving;
        if (redo) redo.disabled = !s.redo.length || s.readonly || !!s.mediaRemoving;
        const exportButton = s.q('.vs-export-button');
        if (exportButton) {
            const hasRenderableClip = !!s.project && s.project.tracks.some(track => track.clips.some(clip => s.project.assets.some(asset => asset.id === clip.asset_id)));
            exportButton.disabled = s.readonly || s.featureDisabled || !s.status || !s.status.ffmpeg_ready || !s.projectId || !hasRenderableClip;
            exportButton.title = exportButton.disabled && s.project && !hasRenderableClip ? tr(s, 'exportNeedsClip', 'Add a clip to the timeline before exporting.') : tr(s, 'export', 'Export');
        }
        if (P.drawPoster) P.drawPoster(s, s.q('[data-project-poster]'), s.projectId, s.project);
        if (P.syncRangeRender) P.syncRangeRender(s);
        if (P.renderJobsButton) renderJobsButton(s);
        if (window.VideoStudioPlan) window.VideoStudioPlan.sync(s);
        if (P.syncWorkspace) P.syncWorkspace(s);
    }
    // The export button is the tab of the export workspace: a second press goes back.
    function showExport(s) {
        if (P.setWorkspace) P.setWorkspace(s, s.workspace === 'export' ? s.returnTo || 'edit' : 'export'); else openExport(s);
    }
    // Auto keeps the long edge at most 1920 px so 4K projects stay fluid; full, half and quarter are explicit.
    function previewScale(s) {
        const quality = s.previewQuality || 'auto';
        if (quality === 'half') return 0.5;
        if (quality === 'quarter') return 0.25;
        if (quality === 'full' || !s.project) return 1;
        return Math.min(1, 1920 / Math.max(Number(s.project.width) || 1, Number(s.project.height) || 1));
    }
    function renderUI(s) {
        if (s.disposed || !s.project || !s.q('[data-timeline]')) return;
        s.app.classList.toggle('is-readonly', s.readonly);
        s.app.classList.remove('vs-without-project');
        s.q('[data-canvas]').value = `${s.project.width}x${s.project.height}`;
        const noProject = s.q('[data-no-project]'); if (noProject) noProject.remove();
        // Never rebuild a region under a pressed pointer: its click would miss.
        const free = (region, draw) => (P.whenFree ? P.whenFree(s, region, draw) : draw());
        const scale = previewScale(s); s.q('[data-preview]').width = Math.max(2, Math.round(Number(s.project.width || 1280) * scale)); s.q('[data-preview]').height = Math.max(2, Math.round(Number(s.project.height || 720) * scale));
        s.q('.vs-preview-mat').style.aspectRatio = `${Number(s.project.width || 1280)} / ${Number(s.project.height || 720)}`;
        s.q('.vs-preview-mat').style.setProperty('--vs-ar', String(Number(s.project.width || 1280) / Number(s.project.height || 720)));
        renderPreviewEmpty(s);
        P.syncPreviewNotice(s);
        if (P.syncScopes) P.syncScopes(s);
        s.q('[data-canvas]').disabled = s.readonly;
        renderToolbar(s);
        free('library', () => { renderAssets(s); P.renderEffectsLibrary(s); });
        free('inspector', () => { renderInspector(s); syncInspectorLock(s); });
        T().render(s.q('[data-timeline]'), s.timelineOptions);
        P.syncTransport(s);
        renderJobs(s);
        s.q('[data-transport-time]').textContent = '/ ' + I().formatTime(projectDuration(s), s.project);
        if (s.readonly) s.q('.vs-import').setAttribute('aria-disabled', 'true'); else s.q('.vs-import').removeAttribute('aria-disabled');
        s.app.querySelectorAll('[data-action="upload"],[data-action="browse"],[data-action="add-title"],[data-action="open-voiceover"],[data-sticker]').forEach(control => { control.disabled = s.readonly; });
        const voiceButton = s.q('[data-action="open-voiceover"]');
        if (voiceButton) voiceButton.hidden = !(s.status && s.status.voiceover && s.status.voiceover.available);
        if (s.readonly) s.q('[data-file-input]').disabled = true;
        if (P.syncSource) P.syncSource(s);
        if (s.preview) s.preview.seek(s.frame);
        updateTransform(s);
        Object.entries(P.regions || {}).forEach(([name, region]) => { if (region.render && P.inWorkspace(s, region.ws)) free(name, () => region.render(s)); });
        if (P.syncWorkspace) P.syncWorkspace(s);
    }
    function renderInspector(s) {
        const host = s.q('[data-inspector]');
        if (!host || !s.project) return;
        const selection = [s.selectedClipId, Array.from(s.selectionSet || []).sort(), s.selectedAssetId].join('|');
        if (selection !== s.selectionSig) { s.selectionSig = selection; if (P.notify) P.notify(P.onSelection, s); }
        const selected = T().clipFor(s.project, s.selectedClipId);
        const asset = selected ? s.project.assets.find(item => item.id === selected.clip.asset_id) || {} : null;
        let transitionInfo = null;
        if (selected) {
            const ordered = selected.track.clips.slice().sort((a, b) => a.start - b.start);
            transitionInfo = { next: ordered[ordered.findIndex(clip => clip.id === selected.clip.id) + 1] || null };
        }
        // Typing in a title field or dragging a slider must not lose the control under the pointer or caret.
        const active = document.activeElement;
        if (selected && s.inspectorClipId === selected.clip.id && host.contains(active) && (active.matches('[data-text-field],[data-text-style]') || active._vsBefore)) { P.updateTextStatus(s); return; }
        if (selected && s.inspectorClipId === selected.clip.id && P.rows && P.rows.busy && P.rows.busy(s)) return;
        // The transition picker closes when another clip (or none) is shown (index §4.9).
        if (s.inspectorClipId !== (selected ? selected.clip.id : '')) s.transitionPickerOpen = false;
        s.inspectorClipId = selected ? selected.clip.id : '';
        const focus = focusKey(s);
        const keyframes = P.keyframeView ? P.keyframeView(s) : null;
        I().render(host, {
            tr: (key, fallback) => tr(s, key, fallback), esc: value => esc(s, value), icon, project: s.project,
            locale: P.uiLocale(), selected, asset, assetName: asset ? assetDisplayName(s, asset) : '', transitionInfo, fineOpen: s.fineOpen == null ? !!(keyframes && keyframes.boxAnimated) : !!s.fineOpen, thumb: asset && asset.kind && !(selected && selected.clip.text) ? s.media.poster(asset) : '', textPending: P.artworkPending(s, s.selectedClipId),
            summary: { durationFrames: projectDuration(s), clipCount: totalClipCount(s.project) }, libraryAsset: P.libraryAssetInfo(s), markers: s.project.markers || [], inOut: P.inOut(s), caps: P.clipCapabilities(s), keyframes, effects: P.effectView ? P.effectView(s) : null, cropMode: !!s.cropMode, maskMode: !!s.maskMode, transitionPickerOpen: !!s.transitionPickerOpen,
            view: s.view, folds: s.view && s.view.folds, itab: s.view && s.view.itab
        }, { head: s.q('[data-insp-head]'), tabs: s.q('[data-insp-tabs]') });
        if (P.rows && P.rows.arm) P.rows.arm(s, host);
        restoreFocus(s, focus);
        P.updateTextStatus(s);
    }
    function syncInspectorLock(s) {
        const selected = T().clipFor(s.project, s.selectedClipId);
        // Looking stays possible: tabs, folds, the markers' jumps, the size and the menu of the panel.
        const looking = '[data-marker-jump],[data-itab-button],[data-fold],[data-action="inspector-size"],[data-action="clip-menu"],[data-action="close-sheet"],[data-action="close-inspector"]';
        const locked = s.readonly || !!selected && selected.track.locked;
        (s.q('[data-inspector-root]') || s.q('[data-inspector]')).querySelectorAll('input,select,textarea,button').forEach(control => {
            // The head stays in place between renders: what a lock switched off, its end switches on again.
            if (!locked) { if (control._vsLocked) { control._vsLocked = false; control.disabled = false; } }
            else if (!control.disabled && !control.matches(looking)) { control.disabled = true; control._vsLocked = true; }
        });
    }
    // The transition picker's open state is view state (s.transitionPickerOpen; no undo step). Opening moves focus to the
    // pressed type; closing (a choice, Esc or the summary) returns it to the summary (index §4.9).
    function setTransitionPicker(s, open) {
        s.transitionPickerOpen = !!open;
        renderInspector(s); syncInspectorLock(s);
        const target = s.q(open ? '[data-tx-picker] [data-transition][aria-pressed="true"]' : '[data-inspector] [data-action="transition-picker"]');
        if (target && !target.disabled) target.focus({ preventScroll: true });
    }
    function timelineOptions(s) {
        return {
            state: s, label: (key, fallback) => tr(s, key, fallback || key), esc: value => esc(s, value), icon: (name, size) => icon(name, size),
            clipMedia: (asset, clip, track, pxPerFrame, width) => clipMedia(s, asset, clip, track, pxPerFrame, width),
            assetName: asset => assetDisplayName(s, asset),
            snapExtras: excludeMarkerId => P.snapExtras(s, excludeMarkerId),
            isSelected: id => P.isSelected(s, id),
            visible: () => !P.inWorkspace || P.inWorkspace(s, 'edit'),
            selectedIds: () => P.selectedIds(s),
            onSelect: (id, altKey) => {
                altKey = P.unlinked ? P.unlinked(s, altKey) : altKey;
                P.setSelection(s, id ? P.linkedIds(s, [id], altKey) : [], id);
                if (id && s.app.clientWidth <= 920 && s.app.clientWidth > 650) setInspectorOpen(s, true, false);
            },
            onToggleSelect: id => P.toggleSelection(s, id),
            onSelectMany: (ids, primary, altKey) => {
                altKey = P.unlinked ? P.unlinked(s, altKey) : altKey;
                P.setSelection(s, P.linkedIds(s, ids, altKey), primary);
            },
            onFrame: value => { s.preview.seek(value); },
            onScrubStart: () => { if (s.preview.isPlaying()) s.preview.pause(); },
            onPreviewChange: () => { if (s.preview) s.preview.seek(s.frame); },
            // Trim gestures show the edited edge; the playhead returns when the gesture ends.
            onPeek: frame => { if (s.peekReturn == null) s.peekReturn = s.frame; s.preview.seek(frame); },
            onPeekEnd: () => { if (s.peekReturn != null) { const frame = s.peekReturn; s.peekReturn = null; s.preview.seek(frame); } },
            onChange: (label, before) => recordChange(s, label, before),
            onDragEnd: () => {
                P.retryArtwork(s);
                if (s.pendingRefresh) { s.pendingRefresh = false; refreshProject(s).catch(() => {}).finally(() => { if (s.dirty && !s.conflict) queueAutosave(s); }); }
                else if (s.dirty && !s.conflict) queueAutosave(s);
            },
            onInvalid: reason => (reason ? P.showReason(s, reason) : showNotice(s, 'invalidTiming', 'That edit would create invalid timing or an overlap.', true)),
            onAction: (action, id) => timelineAction(s, action, id),
            onCommand: name => P.timelineCommand(s, name),
            onBlade: (trackId, frame, allTracks, unlinked) => P.bladeAt(s, trackId, frame, allTracks, unlinked),
            onMarkerClick: id => P.jumpToMarker(s, id),
            onMarkerEdit: (id, element) => P.openMarkerPopover(s, id, P.pointOf(element)),
            onMarkerMenu: (id, x, y) => P.openMarkerMenu(s, id, x, y),
            onContextMenu: info => (info.clipId ? P.openClipMenu(s, info.clipId, info.x, info.y) : P.openGapMenu(s, info.trackId, info.frame, info.x, info.y)),
            onTrackAction: (id, action, element) => trackAction(s, id, action, element),
            trackState: track => P.trackState(s, track),
            onTrackMenu: (id, x, y) => P.openTrackMenu(s, id, x, y),
            onTrackRename: (id, value) => P.renameTrack(s, id, value),
            onAddTrack: kind => addTrack(s, kind),
            onDropAsset: (assetId, trackId, at, mode, part) => addAssetToTrack(s, assetId, trackId, at, mode, part),
            onReorderTrack: (from, to, side) => reorderTrack(s, from, to, side),
            stripAfter: (track, pps, width) => (P.keyframeStrip ? P.keyframeStrip(s, track, pps, width) : ''),
            onSnap: value => writePref(PREF_SNAP, value)
        };
    }
    function addAssetToTrack(s, assetId, trackId, at, mode, part) {
        if (s.readonly || s.timelineDragging || !s.project) return false;
        const asset = s.project.assets.find(item => item.id === assetId);
        if (!asset) return false;
        if (!asset.kind) { showNotice(s, 'mediaPreparing', 'This media is still being prepared. Try again in a moment.', true); return false; }
        if (asset.kind === 'lut') return P.dropLUTAsset(s, asset, trackId, at);
        if (totalClipCount(s.project) >= MAX_CLIPS) { showNotice(s, 'clipLimit', 'This project reached its clip limit.', true); return false; }
        if (part === 'picture' || part === 'sound') return P.dropSourcePart(s, asset, trackId, at, mode, part);
        const kind = asset.kind === 'image' ? 'overlay' : asset.kind === 'audio' ? 'audio' : 'video';
        let track = s.project.tracks.find(item => item.id === trackId);
        if (!track || track.locked || !T().accepts(track, asset)) track = s.project.tracks.find(item => item.kind === kind && !item.locked);
        if (!track && !T().trackCapacity(s.project, kind)) { showNotice(s, 'trackLimit', 'Unlock a track or remove one before placing this media.', true); return false; }
        const limit = maxFrames(s);
        const duration = Math.max(1, Math.min(Number(asset.kind === 'image' ? Math.round(rateOf(s) * 5) : asset.duration_frames || Math.round(rateOf(s) * 5)), limit));
        // Dropping onto a lane overwrites at the drop point (Ctrl inserts); "+" keeps finding a free spot.
        // Only on the lane the user pointed at: when it does not take this media (or is locked or missing), the
        // clip goes to a substitute track, and overwriting there would destroy content the user never aimed at.
        if ((mode === 'overwrite' || mode === 'insert') && track && track.id === trackId) {
            const start = Math.max(0, Math.round(Number(at) || 0));
            if (start + duration > limit) { showNotice(s, 'projectLimit', 'The project reached its 60-minute limit.', true); return false; }
            const clip = T().makeClip(asset, start, undefined, s.project);
            clip.duration = duration;
            const placements = [{ trackId: track.id, clips: [clip] }];
            const ok = P.applyEdit(s, mode === 'insert' ? 'insert clip' : 'overwrite clip', project => (mode === 'insert' ? window.VideoStudioEdit.insertClips(project, start, placements) : window.VideoStudioEdit.overwrite(project, placements)), () => [clip.id]);
            if (ok) { renderInspector(s); T().revealFrame(s.q('[data-timeline]'), s, start); }
            return ok;
        }
        const requested = track ? freeStart(track, Number.isFinite(at) ? Math.max(0, at) : nextStart(track), duration) : Math.max(0, Number(at) || 0);
        if (requested + duration > limit) { showNotice(s, 'projectLimit', 'The project reached its 60-minute limit.', true); return false; }
        let placed = null;
        const ok = mutate(s, 'add clip', project => {
            const target = track ? project.tracks.find(item => item.id === track.id) : addTrackTo(s, project, kind);
            const clip = T().makeClip(asset, requested, undefined, s.project);
            clip.duration = duration;
            if (asset.kind !== 'audio') { clip.width = 1; clip.height = 1; }
            target.clips.push(clip);
            placed = clip;
            s.selectedClipId = clip.id; s.selectionRevision++;
        });
        if (ok && placed) {
            renderInspector(s);
            T().revealFrame(s.q('[data-timeline]'), s, placed.start);
        }
        return ok;
    }
    // Inspector buttons and the window menu act on one clip; they run the selection commands on it.
    function timelineAction(s, action, id) {
        if (!s.project || !T().clipFor(s.project, id) || s.readonly || s.timelineDragging) return;
        if (!P.isSelected(s, id)) P.setSelection(s, [id], id);
        if (action === 'delete') P.deleteSelection(s, false);
        else if (action === 'duplicate') P.duplicateSelection(s);
        else if (action === 'split') P.splitSelection(s);
    }
    // Header buttons (video-studio-tracks.js): target, solo, the menu and starting a rename are view settings and never
    // create an undo step or mark the project dirty; mute, hide, lock and delete go through mutate.
    function trackAction(s, id, action, element) { return P.runTrackAction(s, id, action, element); }
    function addTrack(s, kind) {
        if (!T().trackCapacity(s.project, kind)) return;
        mutate(s, 'add track', project => { addTrackTo(s, project, kind); });
    }
    // Same-kind reorder only; `side` is 'above' or 'below' as displayed (arraySideFor maps it to the array).
    function reorderTrack(s, from, to, side) { return P.moveTrack(s, from, to, side); }
    function handleInput(s, event) {
        if (P.dispatch && P.dispatch(P.onInput, s, event)) return;
        const input = event.target;
        if (input.matches('[data-search]')) { renderAssets(s); return; }
        if (s.readonly || s.timelineDragging) return;
        if (input.matches('input[type="range"][data-field]')) { liveField(s, input); return; }
        if (input.matches('[data-transition-duration]')) { updateOutput(input, I().formatSeconds(Number(input.value), P.uiLocale(), s.project) + ' s'); return; }
        if (input.matches('[data-text-field="text"],[data-text-style]')) liveText(s, input);
    }
    function handleChange(s, event) {
        if (P.dispatch && P.dispatch(P.onChange, s, event)) return;
        const input = event.target;
        if (input.matches('[data-preview-quality]')) { s.previewQuality = input.value; writePref(PREF_QUALITY, input.value); renderUI(s); return; }
        if (input.matches('[data-canvas]')) {
            const [width, height] = input.value.split('x').map(Number);
            if (width && height && s.project) mutate(s, 'canvas', project => { project.width = width; project.height = height; });
            return;
        }
        if (s.readonly) return;
        if (input.matches('[data-field]')) { commitField(s, input); return; }
        if (input.matches('[data-transition-duration]')) {
            const found = selectedClip(s);
            if (found && found.clip.transition) applyTransition(s, found.clip.transition.type, Number(input.value));
            return;
        }
        if (input.matches('[data-text-field],[data-text-style]')) commitText(s, input);
    }
    function handleClick(s, event) {
        if (P.dispatch && P.dispatch(P.onClick, s, event)) return;
        const tab = event.target.closest('[data-tab]');
        if (tab) { setTab(s, tab.dataset.tab); return; }
        const filter = event.target.closest('[data-filter]');
        if (filter) { s.filter = filter.dataset.filter; renderAssets(s); return; }
        const jump = event.target.closest('[data-marker-jump]'); if (jump) { if (P.jumpToMarker) P.jumpToMarker(s, jump.dataset.markerJump); return; }
        const markerEdit = event.target.closest('[data-marker-edit]'); if (markerEdit) { if (P.openMarkerPopover) P.openMarkerPopover(s, markerEdit.dataset.markerEdit, P.pointOf(markerEdit)); return; }
        const projectItem = event.target.closest('[data-project-id]');
        if (projectItem) { switchProject(s, projectItem.dataset.projectId); return; }
        if (P.handleMediaClick(s, event)) return;
        const place = event.target.closest('[data-place-asset]');
        if (place) { if (!place.disabled) addAssetToTrack(s, place.dataset.placeAsset, '', s.frame); return; }
        const cancel = event.target.closest('[data-cancel-job]'); if (cancel) { cancelJob(s, cancel.dataset.cancelJob); return; }
        const stopWatch = event.target.closest('[data-stop-watch]'); if (stopWatch) { s.jobLocalStops.add(stopWatch.dataset.stopWatch); renderJobs(s); return; }
        if (P.handleRangeClick && P.handleRangeClick(s, event)) return;
        if (P.handleScopeClick && P.handleScopeClick(s, event)) return;
        if (P.handleKeyframeClick && P.handleKeyframeClick(s, event)) return;
        if (P.effectCommand && P.effectCommand(s, event)) return;
        if (event.target.closest('[data-timeline]')) return;
        const sticker = event.target.closest('[data-sticker]');
        if (sticker) { if (s.readonly) showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); else addSticker(s, sticker.dataset.sticker); return; }
        const position = event.target.closest('[data-position]');
        if (position) { const found = selectedClip(s); if (found) P.applyEdit(s, 'position', project => window.VideoStudioKeyframeEdit.setValues(project, found.clip.id, I().presetBox(position.dataset.position, window.VideoStudioEffects.clipState(found.clip, s.frame, s.project)), s.frame)); return; }
        const fit = event.target.closest('[data-fit]');
        if (fit) { mutateSelected(s, 'fit', clip => { clip.fit = fit.dataset.fit === 'cover' ? 'cover' : 'contain'; }); return; }
        const transition = event.target.closest('[data-transition]');
        if (transition) { const range = s.q('[data-transition-duration]'), frames = range ? Number(range.value) : Math.round(rateOf(s) / 2); applyTransition(s, transition.dataset.transition, frames); setTransitionPicker(s, false); return; }
        const align = event.target.closest('[data-text-align]');
        if (align) { if (mutateSelected(s, 'text align', clip => { clip.text_style = Object.assign({}, clip.text_style || {}, { alignment: align.dataset.textAlign }); })) P.markTextStale(s, s.selectedClipId); return; }
        const toggle = event.target.closest('[data-text-toggle]');
        if (toggle) { const key = toggle.dataset.textToggle; if (mutateSelected(s, 'text style', clip => { clip.text_style = Object.assign({}, clip.text_style || {}, { [key]: !(clip.text_style && clip.text_style[key]) }); })) P.markTextStale(s, s.selectedClipId); return; }
        const button = event.target.closest('[data-action]'); if (!button || button.disabled) return;
        const action = button.dataset.action;
        if (!READ_ONLY_SAFE.has(action) && s.readonly) { P.refuse(s); return; }
        if (action === 'new-project') createProjectPrompt(s);
        else if (action === 'project-menu') togglePopover(s, 'project');
        else if (action === 'jobs') togglePopover(s, 'jobs');
        // Without the command search its button shows the key list.
        else if (action === 'shortcuts' || action === 'palette') togglePopover(s, 'shortcuts');
        else if (action === 'rename-project') renameProject(s);
        else if (action === 'project-settings') openProjectSettings(s);
        else if (action === 'all-projects') openProjectManager(s);
        else if (action === 'dismiss-notice') clearNotice(s, true);
        // The state is told by the button: a drawer that is closed still has a width.
        else if (action === 'toggle-library') P.setLibraryOpen(s, button.getAttribute('aria-expanded') !== 'true');
        else if (action === 'toggle-inspector') setInspectorOpen(s, button.getAttribute('aria-expanded') !== 'true', true);
        else if (action === 'close-inspector') closeInspector(s);
        else if (action === 'close-sheet') P.setLibraryOpen(s, false);
        else if (action === 'upload' || action === 'add-media') s.q('[data-file-input]').click();
        else if (action === 'browse') importDesktopFile(s);
        else if (action === 'save') saveProject(s);
        else if (action === 'undo') undo(s, false);
        else if (action === 'redo') undo(s, true);
        else if (action === 'play') P.togglePlay(s);
        else if (action === 'step-back') s.preview.pause(), s.preview.seek(s.frame - 1);
        else if (action === 'step-forward') s.preview.pause(), s.preview.seek(s.frame + 1);
        else if (action === 'seek-start') s.preview.pause(), s.preview.seek(0), T().revealFrame(s.q('[data-timeline]'), s, 0);
        else if (action === 'seek-end') { const end = projectDuration(s); s.preview.pause(); s.preview.seek(end); T().revealFrame(s.q('[data-timeline]'), s, end); }
        else if (action === 'fullscreen') { const mat = s.q('.vs-preview-mat'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (mat && mat.requestFullscreen) mat.requestFullscreen().catch(() => {}); }
        else if (action === 'export') showExport(s);
        else if (action === 'export-frame' && P.exportCompositeFrame) P.exportCompositeFrame(s);
        else if (action === 'safe-guides') P.toggleGuides(s);
        else if (action === 'goto-time') P.openGoTo(s);
        else if (action === 'loop') P.toggleLoop(s);
        else if (action === 'mark-in') P.setInOut(s, 'in');
        else if (action === 'mark-out') P.setInOut(s, 'out');
        else if (action === 'clear-inout') P.clearInOut(s);
        else if (action === 'add-marker') { if (P.addMarkerAtPlayhead) P.addMarkerAtPlayhead(s); }
        else if (action === 'add-title') addTitle(s, button.dataset.preset || 'title');
        else if (action === 'apply-text') { if (s.selectedClipId) applyTextArtwork(s, s.selectedClipId); }
        else if (action === 'open-ai') openAI(s);
        else if (action === 'open-voiceover') P.openVoiceover(s);
        else if (action === 'toggle-fine') { s.fineOpen = button.getAttribute('aria-expanded') !== 'true'; renderInspector(s); syncInspectorLock(s); s.q('[data-action="toggle-fine"]')?.focus({ preventScroll: true }); }
        else if (action === 'crop-mode') P.setCropMode(s, !s.cropMode);
        else if (action === 'mask-mode') P.setMaskMode(s, !s.maskMode);
        else if (action === 'transition-picker') setTransitionPicker(s, !s.transitionPickerOpen);
        else if (action === 'fill-frame') { if (s.selectedClipId) P.applyEdit(s, 'fill', project => window.VideoStudioKeyframeEdit.setValues(project, s.selectedClipId, { x: 0, y: 0, width: 1, height: 1 }, s.frame)); }
        else if (action === 'clip-split' || action === 'clip-duplicate' || action === 'clip-delete') { if (s.selectedClipId) timelineAction(s, action.slice(5), s.selectedClipId); }
        else if (action.startsWith('clip-')) P.clipCommand(s, action.slice(5), button.dataset.value);
    }
    // Closes the drawer, the sheet or the panel and gives the focus back to the button that opens it.
    function closeInspector(s) {
        setInspectorOpen(s, false, false);
        const toggle = P.inspectorToggle ? P.inspectorToggle(s) : null;
        if (toggle) toggle.focus({ preventScroll: true }); else s.app.focus({ preventScroll: true });
    }
    function handleKeys(s, event) {
        const target = event.target, modifier = event.ctrlKey || event.metaKey, keyLower = event.key.toLowerCase();
        const undoShortcut = modifier && !event.altKey && keyLower === 'z';
        const redoShortcut = modifier && !event.altKey && !event.shiftKey && keyLower === 'y';
        const saveShortcut = modifier && !event.altKey && !event.shiftKey && keyLower === 's';
        if (s.disposed || event.defaultPrevented || !target || !s.host.contains(target) || typeof target.closest !== 'function') return;
        // An open menu owns its keys. The command search, sheets, tabs and the start page also work without a project.
        if (s.menu && s.menu.el && s.menu.el.contains(target)) return;
        if (P.dispatch && P.dispatch(P.onKeyFirst, s, event)) return;
        if (!s.project && !s.q('[data-modal-host] .vs-modal')) {
            // The header stays in use on the start page: Escape closes what it opened.
            if (event.key === 'Escape' && Object.values(POPOVERS).some(([, selector]) => !s.q(selector).hidden)) { closePopovers(s, null, true); event.preventDefault(); }
            return;
        }
        if ((event.ctrlKey || event.metaKey || event.altKey) && !undoShortcut && !redoShortcut && !saveShortcut && !P.isEditShortcut(s, event) && !P.isNavShortcut(s, event) && !P.isSourceShortcut(s, event) && !(P.isKeyframeShortcut && P.isKeyframeShortcut(s, event))) return;
        if (saveShortcut && !s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal')) {
            event.preventDefault();
            if (!s.readonly) { P.flushTextBefore(s); if (s.planMode && window.VideoStudioPlan) window.VideoStudioPlan.flush(s); else if (s.project) saveProject(s).catch(() => {}); }
            return;
        }
        if (event.key === 'Escape') {
            // Escape in the conflict dialog is the explicit "Keep editing" choice; it never retries a save.
            const keep = s.q('[data-conflict-host] [data-conflict="keep"]');
            if (keep) { keep.click(); event.preventDefault(); return; }
            const modal = s.q('[data-modal-host] .vs-modal');
            if (modal) {
                const close = modal.querySelector('[data-modal-close], [data-camera-cancel]');
                if (close) close.click();
                else { s.q('[data-modal-host]').replaceChildren(); s.app.focus({ preventScroll: true }); }
                event.preventDefault();
                return;
            }
            // An open marker popover is the topmost layer: Escape closes it and leaves the drawer behind it open.
            if (s.markerPop && s.markerPop.el.isConnected) { P.closeMarkerPopover(s, true); event.preventDefault(); return; }
            if (Object.values(POPOVERS).some(([, selector]) => !s.q(selector).hidden)) { closePopovers(s, null, true); event.preventDefault(); return; }
        }
        // Escape in the open transition picker closes it before the narrow drawer (index §4.9); its arrows, Home and End move focus (2f).
        if (event.key === 'Escape' && s.transitionPickerOpen && target.closest('[data-inspector]')) { setTransitionPicker(s, false); event.preventDefault(); return; }
        if (P.handleTransitionPickerKeys && P.handleTransitionPickerKeys(s, event)) return;
        if (event.key === 'Escape' && s.app.classList.contains('vs-show-inspector')) { closeInspector(s); event.preventDefault(); return; }
        // The range comparison: Escape closes it; plain keys on its own controls stay with them (video-studio-rangerender.js).
        if (P.handleRangeKeys && P.handleRangeKeys(s, event)) return;
        // The scopes panel: Escape inside it closes it; its tile row keeps the scroll keys (video-studio-scopes.js).
        if (P.handleScopeKeys && P.handleScopeKeys(s, event)) return;
        // Keys inside the crop overlay: nudges, Enter/Escape to leave (video-studio-stage.js).
        if (P.handleCropKeys && P.handleCropKeys(s, event)) return;
        // Keys inside the mask overlay: nudges, Enter/Escape to leave (video-studio-mask.js).
        if (P.handleMaskKeys && P.handleMaskKeys(s, event)) return;
        // Tab cycles inside an open dialog, then inside an open marker popover (it sits outside the drawer), then inside
        // the narrow inspector drawer.
        const trap = s.q('[data-conflict-host] .vs-modal') || s.q('[data-modal-host] .vs-modal') || (s.markerPop && s.markerPop.el.isConnected ? s.markerPop.el : null) || (s.app.classList.contains('vs-show-inspector') && s.app.getBoundingClientRect().width <= 920 ? s.q('.vs-inspector') : null);
        if (event.key === 'Tab' && trap) {
            const items = Array.from(trap.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')).filter(item => item.getClientRects().length);
            if (items.length) { const first = items[0], last = items[items.length - 1]; if (event.shiftKey && (document.activeElement === first || !trap.contains(document.activeElement))) { event.preventDefault(); last.focus({ preventScroll: true }); } else if (!event.shiftKey && (document.activeElement === last || !trap.contains(document.activeElement))) { event.preventDefault(); first.focus({ preventScroll: true }); } }
        }
        if (s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal')) return;
        // Plan mode shows the storyboard instead of the stage and the timeline: no editor shortcut applies there.
        if (s.planMode || s.workspace === 'start') return;
        // The source position slider is an input that takes no text: in source mode it passes everything but its own
        // keys (arrows, Home, End, Page Up/Down stay native), so I, O, the comma, Space and Escape keep working after
        // a scrub.
        const sliderKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
        const sourceSlider = s.stageMode === 'source' && target.matches('[data-source-scrub]') && !sliderKeys.includes(event.key);
        if (!sourceSlider && target.closest('input,textarea,select,[contenteditable="true"]')) return;
        // Alt+ArrowUp/ArrowDown on a focused effect entry header moves the entry and stops the event; elsewhere the same
        // keys jump between keyframes (index §4.18).
        if (P.handleEffectStackKeys && P.handleEffectStackKeys(s, event)) return;
        if (s.workspace !== 'export' && P.handleKeyframeKeys && P.handleKeyframeKeys(s, event)) return;
        // Escape leaves the source monitor. It sits after the text-field guard (Escape in the library search or a rename
        // stays there) and before the button guard (Escape on a focused source button still returns to the timeline).
        if (event.key === 'Escape' && s.stageMode === 'source' && !s.menu) { P.setStageMode(s, 'timeline'); event.preventDefault(); return; }
        if (undoShortcut || redoShortcut) { event.preventDefault(); undo(s, redoShortcut || event.shiftKey); return; }
        // A focused timeline clip takes the clip shortcuts; Space and Enter stay with the timeline.
        const focusedClip = target.closest('[data-clip-id]') && !target.closest('button') ? target.closest('[data-clip-id]').dataset.clipId : '';
        // A focused colour wheel (role="slider", video-studio-colorwheel.js) keeps its arrows and Delete.
        if (!focusedClip && target.closest('button,a,summary,[role="button"],[role="link"],[role="tab"],[role="separator"],[role="slider"]')) return;
        if (focusedClip && (event.code === 'Space' || event.key === 'Enter')) return;
        if (s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal')) return;
        // In source mode every key goes to the source monitor; timeline keys do nothing there (undo ran above).
        if (s.stageMode === 'source') { P.handleSourceKeys(s, event); return; }
        if (P.dispatch && P.dispatch(P.onKey, s, event)) return;
        // Edit keys act on clips: only where the timeline shows them. Delete elsewhere would remove a clip nobody sees.
        const editing = !P.inWorkspace || P.inWorkspace(s, 'edit');
        if (editing && P.handleEditKeys(s, event, focusedClip)) return;
        if (P.handleNavKeys(s, event)) return;
        if (event.code === 'Space') { event.preventDefault(); P.togglePlay(s); }
        else if (event.key === 'ArrowLeft') { event.preventDefault(); s.preview.pause(); s.preview.seek(s.frame - (event.shiftKey ? Math.round(rateOf(s)) : 1)); }
        else if (event.key === 'ArrowRight') { event.preventDefault(); s.preview.pause(); s.preview.seek(s.frame + (event.shiftKey ? Math.round(rateOf(s)) : 1)); }
        else if (event.key === 'Home') { event.preventDefault(); s.preview.pause(); s.preview.seek(0); T().revealFrame(s.q('[data-timeline]'), s, 0); }
        else if (event.key === 'End') { event.preventDefault(); const end = projectDuration(s); s.preview.pause(); s.preview.seek(end); T().revealFrame(s.q('[data-timeline]'), s, end); }
        else if (editing && (event.key === '+' || event.key === '=')) { event.preventDefault(); s.q('[data-timeline] [data-action="zoom-in"]')?.click(); }
        else if (editing && event.key === '-') { event.preventDefault(); s.q('[data-timeline] [data-action="zoom-out"]')?.click(); }
        else if (event.key === '?') { event.preventDefault(); togglePopover(s, 'shortcuts'); }
    }

    Object.assign(P, { dispose, appRender, initialize, disableWriteControls, loadProjects, loadProject, ensureTracks, createProject, createProjectPrompt, switchProject, populateCanvas, renderToolbar, previewScale, renderUI, renderInspector, syncInspectorLock, setTransitionPicker, timelineOptions, addAssetToTrack, timelineAction, trackAction, addTrack, reorderTrack, handleInput, handleChange, handleClick, handleKeys });

    // The stage preview's current frame ({width, height, data}: top-down RGBA of rect in backing pixels) for smokes;
    // it reads only the app's own preview painter. null without a preview.
    function capturePreview(id, rect) {
        const s = instances.get(id);
        return s && s.preview && typeof s.preview.capture === 'function' ? s.preview.capture(rect) : null;
    }

    // Opens a project in a live window (the Storymaker handoff). Before the first load ends, the id waits in the context. Afterwards the
    // list is read again, because the project may be new, and switchProject saves dirty work first.
    async function openProject(id, projectId) {
        const s = instances.get(id);
        if (!s || s.disposed || s.featureDisabled || !projectId) return;
        if (!s.studioReady) { s.ctx.projectId = projectId; return; }
        try {
            await loadProjects(s);
            if (!s.disposed && s.projects.some(item => item.id === projectId)) await switchProject(s, projectId);
        } catch (_) { showNotice(s, 'loadFailed', 'Could not open this project.', true); }
    }

    function receiveImport(id, context) {
        if (P.receiveCameraImport) P.receiveCameraImport(instances.get(id), context || {});
    }

    window.VideoStudioApp = { render: appRender, dispose, instances, capturePreview, receiveImport, openProject };
})();
