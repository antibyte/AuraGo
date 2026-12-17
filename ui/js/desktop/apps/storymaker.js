// Storymaker window: the composition root. It owns the per-window instance (the state the other modules read and the bus they
// listen to), the start screen and the editor layout (toolbar, scene strip, stage with the player iframe and the scrubber,
// inspector and library, code tab, issues panel, banners), the save pipeline (edits are debounced, saved with If-Match and
// answered with the server's story; a conflict offers reload or overwrite), the player loading and thumbnails, the project
// event stream and the window disposal. Loaded last; publishes window.StorymakerApp = {render, dispose, open}. Classic script.
(function () {
    'use strict';

    const S = window.StorymakerParts = window.StorymakerParts || {};
    const instances = new Map();
    const SAVE_DELAY_MS = 700;
    const PREVIEW_DELAY_MS = 250;
    const THUMB_WIDTH = 192;
    const LIVE_CLEAR_MS = 5000;

    function createInstance(host, windowId, ctx) {
        const c = ctx || {};
        const inst = {
            windowId, host, ctx: c,
            t: (key, vars) => (typeof c.t === 'function' ? c.t(key, vars) : key),
            bus: S.createBus(),
            history: S.createHistory(),
            bag: S.bag(),
            api: S.createApi(),
            status: null,
            ctxReadonly: !!c.readonly,
            forcedReadonly: false,
            projectId: '', project: null, story: null, etag: '', issues: [], draftIssues: [], codeStatus: [], playerErrors: [],
            report: null, frame: 0, playing: false, selected: 0, tab: 'stage', sideTab: 'scene', saveState: 'saved',
            catalog: null, thumbs: new Map(), dirty: false, disposed: false, loadSeq: 0, thumbSeq: 0, conflict: false,
            wantFrame: null, seekBusy: false, seekSent: -1, seekTimer: 0,
            handoffWish: new Set(), projectEpoch: 0, editRevision: 0, issuesSeq: 0,
            launchExport: c.storymakerExport || '',
            agentLocked: false, silentBackup: false,
            view: 'loading', parts: {}, root: null, content: null, liveTimer: 0, launchProjectId: typeof c.projectId === 'string' ? c.projectId : ''
        };
        inst.assets = S.createAssets(inst.api);
        Object.defineProperty(inst, 'readonly', { get() { return inst.agentLocked || desktopReadonly(inst); } });
        inst.domId = suffix => 'stm-' + String(windowId).replace(/[^A-Za-z0-9_-]/g, '_') + '-' + suffix;
        inst.setAgentStatus = agent => setAgentStatus(inst, agent);
        return inst;
    }

    // A new agent block of the status (the author's model changed): the agent panel and the start card repaint.
    function setAgentStatus(inst, agent) {
        if (inst.disposed || !agent || !inst.status) return;
        inst.status.agent = agent;
        inst.bus.emit('status');
        if (inst.parts.projects) inst.parts.projects.refresh();
    }

    // ---- small shared pieces ---------------------------------------------------------------------------------------------------

    // Read-only for a reason outside this project. The lock of an agent job comes on top of this and has its own banner.
    function desktopReadonly(inst) {
        return inst.ctxReadonly || inst.forcedReadonly || !!(inst.status && inst.status.read_only);
    }

    function notify(inst, text, kind) {
        if (inst.disposed || !text) return;
        const live = inst.parts.live;
        if (!live) return;
        live.textContent = text;
        live.dataset.kind = kind || 'info';
        live.setAttribute('role', kind === 'error' ? 'alert' : 'status');
        clearTimeout(inst.liveTimer);
        inst.liveTimer = setTimeout(() => { live.textContent = ''; }, LIVE_CLEAR_MS);
    }

    function stateCard(inst, titleKey, textKey, actions) {
        const { el, icon } = S;
        const t = inst.t;
        return el('div', { class: 'stm-state', role: 'status', dataset: { stm: 'state', state: titleKey } },
            icon('lock', 'stm-state-icon'),
            el('h2', { text: t(titleKey) }),
            el('p', { text: t(textKey) }),
            actions ? el('div', { class: 'stm-actions' }, actions) : null);
    }

    // The view area swaps (start screen, editor, state cards); the live region next to it stays.
    function showRoot(inst, node) {
        S.clear(inst.content);
        inst.content.appendChild(node);
    }

    function retryButton(inst, action) {
        return S.el('button', { type: 'button', class: 'stm-btn stm-btn-primary', dataset: { stm: 'retry' }, onClick: action }, S.icon('refresh'), S.el('span', { text: inst.t('storymaker.retry') }));
    }

    // Which state card an error ends in for the start: switched off, signed out, not allowed, anything else.
    function startFailure(inst, err) {
        const e = S.errors.normalize(err);
        if (e.code === 'storymaker_disabled') return stateCard(inst, 'storymaker.state.disabled_title', 'storymaker.state.disabled_text');
        if (e.status === 401 || e.code === 'unauthorized') return stateCard(inst, 'storymaker.state.unauthorized_title', 'storymaker.state.unauthorized_text');
        if (e.code === 'desktop_scope_required') return stateCard(inst, 'storymaker.state.scope_title', 'storymaker.state.scope_text');
        const card = stateCard(inst, 'storymaker.state.load_failed_title', 'storymaker.state.load_failed_text', [retryButton(inst, () => start(inst))]);
        if (e.message) card.appendChild(S.el('code', { class: 'stm-cap-issue', text: e.message.slice(0, 300) }));
        return card;
    }

    // ---- start screen ----------------------------------------------------------------------------------------------------------

    async function start(inst) {
        inst.view = 'loading';
        showRoot(inst, S.el('p', { class: 'stm-muted stm-loading', role: 'status', text: inst.t('storymaker.loading') }));
        try {
            inst.status = await inst.api.status();
            if (inst.disposed) return;
            if (inst.status && inst.status.enabled === false) { showRoot(inst, stateCard(inst, 'storymaker.state.disabled_title', 'storymaker.state.disabled_text')); return; }
            inst.bus.emit('status');
            if ((await openLaunchProject(inst)) || inst.disposed) return;
            await showProjects(inst);
        } catch (err) {
            if (inst.disposed || (err && err.aborted)) return;
            showRoot(inst, startFailure(inst, err));
        }
    }

    // A launch that names a project opens it directly. A project that is gone falls back to the list.
    async function openLaunchProject(inst) {
        const id = inst.launchProjectId;
        const renderId = inst.launchExport;
        inst.launchProjectId = inst.launchExport = '';
        if (!id || !(await openProject(inst, id))) return false;
        if (renderId && inst.projectId === id) inst.parts.exporter.present(renderId);
        return true;
    }

    async function showProjects(inst) {
        closeEditor(inst);
        inst.view = 'projects';
        const view = S.createProjects({
            t: inst.t, domId: inst.domId, get readonly() { return inst.readonly; },
            get language() { return String(window.SYSTEM_LANG || document.documentElement.lang || 'en'); },
            get agentStatus() { return inst.status && inst.status.agent ? inst.status.agent : null; },
            api: inst.api,
            setAgentStatus: inst.setAgentStatus,
            createProject: spec => createProject(inst, spec),
            startAgent: spec => startAgent(inst, spec),
            openProject: id => openProject(inst, id),
            deleteProject: project => deleteProject(inst, project),
            confirm: (title, message) => askConfirm(inst, title, message)
        });
        inst.parts.projects = view;
        const shell = S.el('div', { class: 'stm-start' });
        banners(inst, shell);
        shell.appendChild(view.el);
        showRoot(inst, shell);
        try {
            view.setProjects(await inst.api.listProjects());
        } catch (err) {
            if (inst.disposed || (err && err.aborted)) return;
            view.setProjects([]);
            view.setError(S.errors.describe(inst.t, err));
        }
        view.focus();
    }

    // The banner area of the start screen: read-only and the missing export parts.
    function banners(inst, host) {
        const { el, icon } = S;
        const t = inst.t;
        const area = el('div', { class: 'stm-banners', dataset: { stm: 'banners' } });
        const add = (key, tone, text) => area.appendChild(el('div', { class: 'stm-banner', role: 'status', dataset: { banner: key, tone } }, icon(tone === 'bad' ? 'alert' : 'info'), el('span', { text })));
        if (inst.readonly) add('readonly', 'info', t('storymaker.banner.readonly'));
        const status = inst.status || {};
        const ffmpegOk = !!(status.ffmpeg && status.ffmpeg.ready), browserOk = S.model.browserState(status) !== 'missing';
        if (!ffmpegOk || !browserOk) {
            const missing = [!ffmpegOk ? t('storymaker.export.cap_ffmpeg') : '', !browserOk ? t('storymaker.export.cap_browser') : ''].filter(Boolean).join(', ');
            add('export_unavailable', 'info', t('storymaker.banner.export_unavailable', { missing }));
        }
        host.appendChild(area);
        return area;
    }

    async function createProject(inst, spec) {
        const result = await inst.api.createProject(spec);
        if (inst.disposed) return;
        await openProject(inst, result.project.id, result);
    }

    // A film from a topic: the server creates the project and queues the job, and the editor opens on the panel that follows it.
    async function startAgent(inst, spec) {
        const result = await inst.api.agentStart(spec);
        if (inst.disposed) return;
        inst.sideTab = 'agent';
        await openProject(inst, result.project_id);
    }

    async function deleteProject(inst, project) {
        await inst.api.deleteProject(project.id);
        if (inst.disposed) return;
        notify(inst, inst.t('storymaker.projects.deleted', { title: project.title || project.id }));
        const view = inst.parts.projects;
        if (view) view.setProjects(await inst.api.listProjects());
    }

    async function askConfirm(inst, title, message) {
        if (typeof inst.ctx.confirmDialog !== 'function') return false;
        try { return !!(await inst.ctx.confirmDialog(title, message)); } catch (_) { return false; }
    }

    // ---- editor -----------------------------------------------------------------------------------------------------------------

    function closeEditor(inst) {
        clearTimeout(inst.saveTimer);
        clearTimeout(inst.previewTimer);
        clearTimeout(inst.seekTimer);
        inst.wantFrame = null;
        inst.seekBusy = false;
        inst.loadSeq++;
        inst.thumbSeq++;
        if (inst.events) { inst.events.close(); inst.events = null; }
        Object.keys(inst.parts).forEach(name => {
            const part = inst.parts[name];
            if (part && typeof part.dispose === 'function') part.dispose();
        });
        inst.parts = { live: inst.parts.live };
        inst.thumbs.forEach(bitmap => { if (bitmap && typeof bitmap.close === 'function') bitmap.close(); });
        inst.thumbs.clear();
        if (inst.player) inst.player.dispose();
        inst.player = null;
        inst.projectId = '';
        inst.story = null;
        inst.report = null;
        inst.dirty = false;
        inst.conflict = false;
        inst.playerErrors = [];
        inst.draftIssues = [];
        inst.agentLocked = false;
        inst.silentBackup = false;
        inst.bus.clear();
        inst.history.clear();
    }

    // true when the project is open; a failure is shown on the start screen (or as a state card) and answers false
    async function openProject(inst, id, fresh) {
        // The list stays clickable while a project loads: only the answer to the latest open may build the editor.
        const seq = inst.openSeq = (inst.openSeq || 0) + 1;
        try {
            const data = fresh || await inst.api.getProject(id);
            if (inst.disposed || seq !== inst.openSeq) return false;
            // A story.json that was edited by hand into something unreadable comes back as story: null with the issues; there is
            // no document to edit, so the project stays closed and the list says why.
            if (!data.story || typeof data.story !== 'object' || Array.isArray(data.story)) {
                const first = Array.isArray(data.issues) && data.issues.length ? data.issues[0] : null;
                throw Object.assign(S.errors.normalize({ message: first && first.message ? String(first.message) : '' }), { code: 'story_unreadable', network: false });
            }
            closeEditor(inst);
            inst.view = 'editor';
            inst.projectId = data.project.id;
            inst.projectEpoch++;
            inst.issuesSeq++;
            inst.editRevision = 0;
            inst.project = data.project;
            inst.story = data.story;
            inst.etag = data.etag || '';
            inst.issues = Array.isArray(data.issues) ? data.issues : [];
            inst.codeStatus = Array.isArray(data.code_scenes) ? data.code_scenes : [];
            inst.selected = 0;
            inst.frame = 0;
            inst.playing = false;
            inst.tab = 'stage';
            inst.saveState = 'saved';
            inst.silentBackup = !!data.silent_backup;
            buildEditor(inst);
            inst.events = inst.api.events(inst.projectId, job => inst.bus.emit('job', job), null, event => inst.bus.emit('agent', event));
            reloadPlayer(inst);
            return true;
        } catch (err) {
            if (inst.disposed || seq !== inst.openSeq || (err && err.aborted)) return false;
            const view = inst.parts.projects;
            if (view) view.setError(S.errors.describe(inst.t, err)); else showRoot(inst, startFailure(inst, err));
            return false;
        }
    }

    function buildEditor(inst) {
        const { el, icon } = S;
        const t = inst.t;
        const bus = inst.bus;
        Object.assign(inst, {
            notify: (text, kind) => notify(inst, text, kind),
            confirm: (title, message) => askConfirm(inst, title, message),
            editScene: (sceneId, fn, options) => editScene(inst, sceneId, fn, options),
            select: (index, options) => select(inst, index, options),
            addScene: kind => addScene(inst, kind),
            moveScene: (from, to) => moveScene(inst, from, to),
            deleteScene: index => deleteScene(inst, index),
            openCode: sceneId => openCode(inst, sceneId),
            addActor: entry => addActor(inst, entry),
            addProp: entry => addProp(inst, entry),
            setEnvironment: id => { const scene = currentScene(inst); if (scene) editScene(inst, scene.id, (draft, story) => S.model.setEnvironment(story, draft, id), { immediate: true }); },
            actorInScene: entry => actorInScene(inst, entry),
            play: () => { if (!inst.player || inst.compiling) return; inst.player.play(); if (inst.audio) inst.audio.play(inst.frame); },
            pause: () => { if (inst.player) inst.player.pause(); },
            seek: frame => seek(inst, frame),
            flushEdits: () => flushEdits(inst),
            saveStoryText: text => saveStoryText(inst, text),
            saveCodeScene: (sceneId, text, etag) => saveCodeScene(inst, sceneId, text, etag),
            editStory: (fn, options) => editStory(inst, fn, options),
            showIssues: () => toggleIssues(inst, true),
            showPanel: name => showPanel(inst, name),
            reloadPlayer: () => reloadPlayer(inst),
            reloadProject: () => reloadProject(inst)
        });

        const aspect = inst.story.format && inst.story.format.aspect ? inst.story.format.aspect : '16:9';
        const stageFrame = el('div', { class: 'stm-frame', dataset: { stm: 'stage-frame' } });
        const stageNote = el('div', { class: 'stm-stage-note', role: 'status', dataset: { stm: 'stage-note' }, hidden: true });
        const stage = el('div', { class: 'stm-stage', style: { '--stm-ar': String(S.model.aspectRatio(aspect)) } }, stageFrame, stageNote);

        inst.player = S.createPlayer({
            container: stageFrame, src: inst.api.playerUrl(), title: t('storymaker.preview'),
            resolve: keys => inst.assets.resolve(keys, inst.story, inst.projectId)
        });
        bindPlayer(inst, stageNote);
        inst.parts.audio = S.bindAudio(inst);

        const strip = S.createStrip(inst);
        const transport = S.createTransport(inst);
        const inspector = S.createInspector(inst);
        const library = S.createLibrary(inst);
        const code = S.createCode(inst);
        const exporter = S.createExport(inst);
        const music = S.createMusicPanel(inst);
        const voice = S.createVoicePanel(inst);
        const agent = S.createAgentPanel(inst);
        stage.appendChild(voice.marker);
        code.el.hidden = true;
        inst.parts.strip = strip; inst.parts.transport = transport; inst.parts.inspector = inspector; inst.parts.library = library; inst.parts.code = code; inst.parts.exporter = exporter; inst.parts.music = music; inst.parts.voice = voice; inst.parts.agent = agent;

        const backButton = el('button', { type: 'button', class: 'stm-btn stm-btn-quiet', dataset: { stm: 'back' }, onClick: () => leaveProject(inst) }, icon('left'), el('span', { text: t('storymaker.back_to_projects') }));
        const title = el('h2', { class: 'stm-title', dataset: { stm: 'project-title' }, text: inst.project.title || inst.projectId });
        const format = el('span', { class: 'stm-badge', dataset: { stm: 'format' }, text: aspect + ' · ' + ((inst.story.format && inst.story.format.fps) || 30) + ' fps' });
        const saveLabel = el('span', { class: 'stm-save', role: 'status', dataset: { stm: 'save-state' } });
        const undoButton = el('button', { type: 'button', class: 'stm-btn stm-btn-quiet stm-btn-icon', dataset: { stm: 'undo' }, ariaLabel: t('storymaker.undo'), title: t('storymaker.undo') + ' (Ctrl+Z)', onClick: () => undo(inst) }, icon('undo'));
        const redoButton = el('button', { type: 'button', class: 'stm-btn stm-btn-quiet stm-btn-icon', dataset: { stm: 'redo' }, ariaLabel: t('storymaker.redo'), title: t('storymaker.redo') + ' (Ctrl+Y)', onClick: () => redo(inst) }, icon('redo'));
        const stageWrap = el('div', { class: 'stm-stage-wrap', dataset: { stm: 'stage-wrap' } }, stage, transport.el);
        // One helper for both tab rows: hook, label, extra class, the tab that starts selected, and the rows (name, key, glyph, panel).
        const tablist = (hook, label, className, current, rows, onSelect) => S.createTabs(inst.domId, { hook, label, className, current, tabs: rows.map(([name, key, glyph, panel]) => ({ name, label: t(key), glyph, panel })) }, onSelect);
        const tabs = tablist('tab', t('storymaker.title'), '', inst.tab, [['stage', 'storymaker.tab_stage', 'film', stageWrap], ['code', 'storymaker.tab_code', 'code', code.el]], name => setTab(inst, name));
        const issuesButton = el('button', { type: 'button', class: 'stm-btn stm-btn-quiet stm-issues-btn', dataset: { stm: 'issues-toggle' }, ariaExpanded: 'false', onClick: () => toggleIssues(inst) }, icon('alert'), el('span', { class: 'stm-issues-count', dataset: { stm: 'issues-count' } }));
        const bar = el('header', { class: 'stm-bar' }, backButton, el('div', { class: 'stm-title-group' }, title, format), saveLabel, el('div', { class: 'stm-history' }, undoButton, redoButton),
            tabs.el, el('span', { class: 'stm-spacer' }, ''), issuesButton, exporter.el);

        const issuesPanel = el('section', { class: 'stm-issues', hidden: true, ariaLabel: t('storymaker.issues.title'), dataset: { stm: 'issues' } });
        const sideTabs = tablist('side-tab', t('storymaker.side_panels'), 'stm-tabs-small', inst.sideTab, [['scene', 'storymaker.side_scene', 'sliders', inspector.el], ['library', 'storymaker.side_library', 'box', library.el], ['voice', 'storymaker.side_voice', 'user', voice.el], ['music', 'storymaker.side_music', 'sparkle', music.el], ['agent', 'storymaker.side_agent', 'film', agent.el]], name => setSideTab(inst, name));
        const side = el('aside', { class: 'stm-side', dataset: { stm: 'side' } }, sideTabs.el, inspector.el, library.el, voice.el, music.el, agent.el);
        const center = el('main', { class: 'stm-center' }, stageWrap, code.el, issuesPanel);
        const body = el('div', { class: 'stm-body' }, strip.el, center, side);
        const bannerArea = el('div', { class: 'stm-banners', dataset: { stm: 'banners' } });
        // tabindex -1: a click on the stage or an empty area gives the app the focus instead of the page, so Space and the
        // shortcuts reach it. Not in the tab order.
        const app = el('div', { class: 'stm-editor-app', tabindex: '-1', dataset: { tab: inst.tab, sidetab: inst.sideTab } }, bar, bannerArea, body);
        Object.assign(inst.parts, { app, bannerArea, issuesPanel, issuesButton, saveLabel, tabs, sideTabs, stageNote, title, format, undoButton, redoButton });
        showRoot(inst, app);
        app.addEventListener('keydown', event => {
            const mod = event.ctrlKey || event.metaKey;
            const key = event.key.toLowerCase();
            const target = event.target;
            const near = selector => !!(target && target.closest && target.closest(selector));
            if (mod && !event.altKey && !event.shiftKey && key === 's' && !app.querySelector('[data-stm="code"]:not([hidden])')) { event.preventDefault(); flushEdits(inst); return; }
            // Undo and redo belong to the story while the storyboard is open; a text field outside the inspector keeps its own.
            if (mod && !event.altKey && (key === 'z' || key === 'y') && inst.tab !== 'code' && (!near('input, textarea, select, [contenteditable="true"], .cm-editor') || near('[data-stm="inspector"]'))) {
                event.preventDefault();
                if (key === 'y' || event.shiftKey) redo(inst); else undo(inst);
                return;
            }
            // Space plays and pauses wherever nothing else would take it (a button, the scrubber, a text field).
            if (event.key === ' ' && !mod && !event.altKey && inst.tab === 'stage' && !near('input, textarea, select, [contenteditable="true"], button, [role="slider"], [role="tab"], a')) {
                event.preventDefault();
                if (inst.playing) inst.pause(); else inst.play();
            }
        });

        const catalogIndex = inst.assets.index();
        if (catalogIndex) { inst.catalog = catalogIndex; }
        inst.assets.loadCatalog().then(() => { inst.catalog = inst.assets.index(); bus.emit('catalog'); bus.emit('story'); }, err => { if (!inst.disposed) notify(inst, S.errors.describe(t, err), 'error'); });

        bus.on('issues', () => paintIssues(inst));
        bus.on('report', () => paintIssues(inst));
        bus.on('status', () => { paintBanners(inst); });
        bus.on('readonly', () => { paintBanners(inst); paintSave(inst); });
        bus.on('story', () => { paintSave(inst); });
        bus.on('conflict', () => { inst.conflict = true; paintBanners(inst); paintSave(inst); });
        paintBanners(inst);
        paintSave(inst);
        paintIssues(inst);
    }

    // ---- player ---------------------------------------------------------------------------------------------------------------

    function bindPlayer(inst, note) {
        const t = inst.t;
        const showNote = text => { note.textContent = text || ''; note.hidden = !text; };
        inst.player.on('loading', () => {
            inst.compiling = true;
            // A seek that is still in flight belongs to the document the host is about to drop; the playhead (inst.frame) is kept.
            inst.seekBusy = false;
            clearTimeout(inst.seekTimer);
            showNote(t('storymaker.stage.compiling'));
        });
        inst.player.on('compiled', report => {
            inst.report = report;
            inst.compiling = false;
            inst.playerErrors = [];
            inst.thumbsDue = true;
            showNote('');
            if (inst.frame > report.frame_count - 1) inst.frame = Math.max(0, report.frame_count - 1);
            inst.bus.emit('report');
        });
        inst.player.on('time', ({ frame, playing }) => {
            inst.playing = playing;
            // The first time message after a compile says that the host is ready and shows frame 0. Seeks wait for it (while it loads the
            // host drops them or answers them out of order), so the playhead may be elsewhere by now: bring the host there.
            const landed = inst.thumbsDue && !playing && inst.frame !== frame;
            if (landed) inst.wantFrame = inst.frame;
            // A paused host answers every seek with a time message. The next wanted frame goes out once the last one is answered,
            // and until then the playhead stays where the user put it (an older answer must not move it back).
            if (!playing && inst.seekBusy && frame === inst.seekSent) {
                inst.seekBusy = false;
                clearTimeout(inst.seekTimer);
                pumpSeek(inst);
            }
            if (!landed && (playing || (!inst.seekBusy && inst.wantFrame === null))) inst.frame = frame;
            // The first time message after a compile is the "ready to play" signal: the assets are in, so scenes can be drawn.
            if (inst.thumbsDue) { inst.thumbsDue = false; requestThumbs(inst); }
            pumpSeek(inst);
            if (playing && inst.report) {
                const index = S.model.sceneAtFrame(inst.report, frame);
                if (index >= 0 && index !== inst.selected && Date.now() - (inst.selectedAt || 0) > 600) select(inst, index, { seek: false });
            }
            inst.bus.emit('time');
        });
        inst.player.on('error', error => {
            inst.playerErrors.push(error);
            if (inst.playerErrors.length > 20) inst.playerErrors.shift();
            if (error.code === 'bad_message') return;
            showNote(error.code === 'code_error' || error.code === 'deadline' ? t('storymaker.stage.code_error') : t('storymaker.stage.player_error'));
            inst.bus.emit('issues');
        });
        inst.player.on('unavailable', () => {
            inst.playerUnavailable = true;
            showNote(t('storymaker.stage.unavailable'));
            paintBanners(inst);
        });
        inst.player.on('ready', () => { inst.playerUnavailable = false; paintBanners(inst); });
    }

    async function reloadPlayer(inst) {
        if (inst.disposed || !inst.player || !inst.story) return;
        const seq = ++inst.loadSeq;
        try {
            const prepared = await inst.assets.prepare(inst.story, inst.projectId, inst.status?.forma_models && inst.project?.mode !== 'free');
            if (inst.disposed || seq !== inst.loadSeq) return;
            if (inst.catalog !== prepared.index) { inst.catalog = prepared.index; inst.bus.emit('catalog'); }
            const format = inst.story.format || {};
            const aspect = ['16:9', '9:16', '1:1'].indexOf(format.aspect) >= 0 ? format.aspect : '16:9';
            const fps = [24, 25, 30].indexOf(format.fps) >= 0 ? format.fps : 30;
            inst.player.load({
                story: inst.story, catalog: prepared.catalog, audio_info: { narration: inst.audioInfo ? inst.audioInfo.narration : {} }, assets: prepared.assets, fonts: prepared.fonts,
                code_bundles: prepared.code_bundles, format: { aspect, fps, width: S.model.previewWidth(aspect) }
            });
        } catch (err) {
            if (inst.disposed || seq !== inst.loadSeq || (err && err.aborted)) return;
            const note = inst.parts.stageNote;
            if (note) { note.textContent = S.errors.describe(inst.t, err); note.hidden = false; }
        }
    }

    function schedulePreview(inst) {
        clearTimeout(inst.previewTimer);
        inst.previewTimer = setTimeout(() => reloadPlayer(inst), PREVIEW_DELAY_MS);
    }

    async function requestThumbs(inst) {
        const token = ++inst.thumbSeq;
        const report = inst.report;
        if (!report || !inst.player) return;
        const ids = report.scenes.map(scene => scene.id);
        const scenes = S.model.scenesOf(inst.story);
        const first = scenes[inst.selected] ? scenes[inst.selected].id : '';
        const order = ids.slice().sort((a, b) => (a === first ? -1 : 0) - (b === first ? -1 : 0));
        inst.thumbs.forEach((bitmap, id) => {
            if (ids.indexOf(id) < 0) { if (bitmap && typeof bitmap.close === 'function') bitmap.close(); inst.thumbs.delete(id); }
        });
        for (const id of order) {
            if (inst.disposed || token !== inst.thumbSeq) return;
            try {
                const bitmap = await inst.player.thumb(id, THUMB_WIDTH);
                if (inst.disposed || token !== inst.thumbSeq) { if (bitmap && typeof bitmap.close === 'function') bitmap.close(); return; }
                const old = inst.thumbs.get(id);
                inst.thumbs.set(id, bitmap);
                if (old && old !== bitmap && typeof old.close === 'function') old.close();
                inst.bus.emit('thumb', id);
            } catch (_) {
                if (inst.disposed || token !== inst.thumbSeq) return;
            }
        }
    }

    // requestSeek moves the playhead at once and sends only the newest wanted frame to the player, one seek at a time: the host renders
    // seeks concurrently, so two in flight could be answered in the wrong order and leave the picture on the older frame.
    function requestSeek(inst, frame) {
        if (!inst.player || !inst.report) return -1;
        const target = S.clamp(Math.floor(frame), 0, Math.max(0, inst.report.frame_count - 1));
        inst.frame = target;
        inst.wantFrame = target;
        pumpSeek(inst);
        return target;
    }

    function pumpSeek(inst) {
        // While the host loads (from the load message to its first time message) the wanted frame waits; the ready message sends it.
        if (inst.disposed || !inst.player || inst.seekBusy || inst.wantFrame === null || inst.compiling || inst.thumbsDue) return;
        const target = inst.wantFrame;
        inst.wantFrame = null;
        inst.player.seek(target);
        if (inst.playing) return; // a playing host takes the new start frame without an answer
        inst.seekBusy = true;
        inst.seekSent = target;
        clearTimeout(inst.seekTimer);
        inst.seekTimer = setTimeout(() => { inst.seekBusy = false; pumpSeek(inst); }, 600);
    }

    function seek(inst, frame) {
        const target = requestSeek(inst, frame);
        if (target < 0) return;
        const index = S.model.sceneAtFrame(inst.report, target);
        if (index >= 0 && index !== inst.selected) select(inst, index, { seek: false });
        inst.bus.emit('time');
    }

    // ---- selection and structure ------------------------------------------------------------------------------------------------

    function currentScene(inst) {
        return S.model.scenesOf(inst.story)[inst.selected] || null;
    }

    function select(inst, index, options) {
        const total = S.model.scenesOf(inst.story).length;
        if (!total) return;
        const next = S.clamp(index, 0, total - 1);
        const changed = next !== inst.selected;
        inst.selected = next;
        inst.selectedAt = Date.now();
        if (changed) inst.bus.emit('selection');
        if (options && options.seek && inst.report) {
            requestSeek(inst, S.model.frameForScene(inst.report, next));
            inst.bus.emit('time');
        }
    }

    function actorInScene(inst, entry) {
        const scene = currentScene(inst);
        if (!scene || !Array.isArray(scene.actors)) return false;
        return (inst.story.cast || []).some(member => member && (member.character === entry.id || (entry.aliases || []).includes(member.character)) && scene.actors.some(actor => actor && actor.cast === member.id));
    }

    function addActor(inst, entry) {
        const scene = currentScene(inst);
        if (!scene || inst.readonly) return;
        if (actorInScene(inst, entry)) { notify(inst, inst.t('storymaker.library.already_in_scene')); return; }
        const draft = S.model.cloneStory(inst.story);
        const result = S.model.insertActor(draft, inst.selected, entry, S.catalogName(inst.t, entry));
        if (!result.ok) { notify(inst, inst.t('storymaker.library.already_in_scene')); return; }
        commit(inst, draft, true);
        notify(inst, inst.t('storymaker.library.added_actor', { name: S.catalogName(inst.t, entry) }));
    }

    function addProp(inst, entry) {
        const scene = currentScene(inst);
        if (!scene || inst.readonly) return;
        const draft = S.model.cloneStory(inst.story);
        const env = inst.catalog && inst.catalog.byId ? inst.catalog.byId[scene.environment] : null;
        if (!S.model.insertProp(draft, inst.selected, entry, env).ok) return;
        commit(inst, draft, true);
        notify(inst, inst.t('storymaker.library.added_prop', { name: S.catalogName(inst.t, entry) }));
    }

    async function addScene(inst, kind) {
        if (inst.readonly) return;
        // ids whose code file exists on the server although no scene of the story has them
        const taken = (inst.codeStatus || []).map(item => item.scene_id);
        let draft, index, id;
        for (let attempt = 0; ; attempt++) {
            draft = S.model.cloneStory(inst.story);
            index = S.model.addScene(draft, inst.selected, { kind, taken });
            id = draft.scenes[index].id;
            if (kind !== 'code') break;
            try {
                await inst.api.putCode(inst.projectId, id, S.codeTemplate, null);
                break;
            } catch (err) {
                // 412: the file of a code scene that was deleted earlier is still there (there is no DELETE for code files); try the next id
                if (S.errors.normalize(err).status === 412 && attempt < 20 && !inst.disposed) { taken.push(id); continue; }
                notify(inst, S.errors.describe(inst.t, err), 'error');
                return;
            }
        }
        if (inst.disposed) return;
        commit(inst, draft, true);
        inst.selected = index;
        inst.bus.emit('selection');
        if (kind === 'code') openCode(inst, id);
    }

    function moveScene(inst, from, to) {
        if (inst.readonly) return;
        const draft = S.model.cloneStory(inst.story);
        const index = S.model.moveScene(draft, from, to);
        if (index < 0) return;
        commit(inst, draft, true);
        inst.selected = index;
        inst.bus.emit('selection');
    }

    async function deleteScene(inst, index) {
        const scene = S.model.scenesOf(inst.story)[index];
        if (!scene || inst.readonly) return;
        const ok = await askConfirm(inst, inst.t('storymaker.inspector.delete_scene'), inst.t('storymaker.inspector.delete_scene_text', { scene: scene.id }));
        if (!ok || inst.disposed) return;
        const draft = S.model.cloneStory(inst.story);
        const next = S.model.removeScene(draft, index);
        if (next < 0) return;
        if (inst.parts.code && scene.kind === 'code') inst.parts.code.forget(scene.id);
        commit(inst, draft, true);
        inst.selected = Math.min(next, draft.scenes.length - 1);
        inst.bus.emit('selection');
    }

    // ---- tabs, issues, banners --------------------------------------------------------------------------------------------------

    async function setTab(inst, name) {
        if (name === inst.tab) return;
        if (name === 'code') {
            if (inst.player) inst.player.pause();
            await flushEdits(inst);
        }
        inst.tab = name;
        const app = inst.parts.app;
        app.dataset.tab = name;
        inst.parts.tabs.mark(name);
        app.querySelector('[data-stm="stage-wrap"]').hidden = name === 'code';
        inst.parts.code.el.hidden = name !== 'code';
        if (name === 'code') await inst.parts.code.show(inst.codeFile || 'story'); else inst.parts.code.hide();
        inst.bus.emit('tab');
    }

    async function openCode(inst, sceneId) {
        inst.codeFile = sceneId ? 'scene:' + sceneId : 'story';
        if (inst.tab === 'code') await inst.parts.code.show(inst.codeFile); else await setTab(inst, 'code');
    }

    function setSideTab(inst, name) {
        inst.sideTab = name;
        inst.parts.app.dataset.sidetab = name;
        inst.parts.sideTabs.mark(name);
        // Every tab starts at the top: the side panel keeps the scroll position of the tab it leaves.
        inst.parts.app.querySelector('[data-stm="side"]').scrollTop = 0;
    }

    // An action elsewhere (the export refusals) opens a side panel: the storyboard tab, then the side tab of that name (voice from E1e, music from this task).
    function showPanel(inst, name) {
        if (inst.tab === 'code') setTab(inst, 'stage');
        setSideTab(inst, name);
    }

    function allIssues(inst) {
        const report = inst.report || {};
        return S.model.visibleIssues(S.model.mergeIssues(inst.issues, report.issues, report.unverified, codeRuntimeIssues(inst)));
    }

    // Errors of code scenes found at run time (the bundle exists but its frame or build failed) join the list.
    function codeRuntimeIssues(inst) {
        return inst.playerErrors.filter(error => error.scene_id && (error.code === 'code_error' || error.code === 'deadline')).map(error => ({
            severity: 'error', code: error.code, path: '', scene_id: error.scene_id, message: error.message + (error.line ? ' (' + error.line + (error.column ? ':' + error.column : '') + ')' : '')
        }));
    }

    function toggleIssues(inst, force) {
        const panel = inst.parts.issuesPanel;
        const open = typeof force === 'boolean' ? force : panel.hidden;
        if (open && inst.tab === 'code') { setTab(inst, 'stage'); }
        panel.hidden = !open;
        inst.parts.issuesButton.setAttribute('aria-expanded', String(open));
        if (open) paintIssues(inst);
    }

    function focusIssue(inst, issue) {
        const index = S.model.sceneIndexOfIssue(issue, inst.story);
        if (index >= 0) select(inst, index, { seek: true });
    }

    function paintIssues(inst) {
        if (inst.disposed || !inst.parts.issuesPanel) return;
        const { el, icon } = S;
        const t = inst.t;
        const list = allIssues(inst);
        const counts = S.model.issueCounts(list);
        const button = inst.parts.issuesButton;
        // The badge counts what needs a look (errors and warnings); the notes of severity minor are in the list only.
        const total = counts.error + counts.warning;
        button.querySelector('[data-stm="issues-count"]').textContent = String(total);
        button.dataset.tone = counts.error ? 'bad' : counts.warning ? 'warn' : 'ok';
        button.setAttribute('aria-label', t('storymaker.issues.count', { count: total }));
        const panel = inst.parts.issuesPanel;
        if (panel.hidden) return;
        S.clear(panel);
        panel.appendChild(el('div', { class: 'stm-issues-head' }, el('h3', { text: t('storymaker.issues.title') }),
            el('button', { type: 'button', class: 'stm-btn stm-btn-quiet stm-btn-icon', ariaLabel: t('storymaker.close'), title: t('storymaker.close'), onClick: () => toggleIssues(inst, false) }, icon('close'))));
        if (!list.length) { panel.appendChild(el('p', { class: 'stm-muted', text: t('storymaker.issues.none') })); return; }
        const rows = el('ul', { class: 'stm-issue-list' });
        list.slice(0, 200).forEach(issue => {
            const index = S.model.sceneIndexOfIssue(issue, inst.story);
            rows.appendChild(el('li', { class: 'stm-issue', dataset: { severity: issue.severity, code: issue.code } },
                el('button', { type: 'button', class: 'stm-issue-go', onClick: () => focusIssue(inst, issue) },
                    icon(issue.severity === 'error' ? 'alert' : 'info'),
                    el('span', { class: 'stm-issue-body' },
                        el('strong', { text: S.errors.issueTitle(t, issue.code) }),
                        index >= 0 ? el('span', { class: 'stm-badge', text: t('storymaker.strip.scene_n', { n: index + 1 }) }) : null,
                        el('span', { class: 'stm-issue-text', text: issue.message }),
                        issue.fix ? el('span', { class: 'stm-issue-fix', text: issue.fix }) : null)),
                issue.path ? el('button', { type: 'button', class: 'stm-btn stm-btn-quiet', dataset: { stm: 'issue-code' }, title: t('storymaker.issues.show_in_code'), onClick: () => showIssueInCode(inst, issue) }, icon('code')) : null));
        });
        panel.appendChild(rows);
    }

    async function showIssueInCode(inst, issue) {
        inst.parts.issuesPanel.hidden = true;
        inst.codeFile = 'story';
        await setTab(inst, 'code');
        await inst.parts.code.show('story');
        return inst.parts.code.gotoPath(issue);
    }

    function paintBanners(inst) {
        if (inst.disposed || !inst.parts.bannerArea) return;
        const { el, icon } = S;
        const t = inst.t;
        const area = inst.parts.bannerArea;
        S.clear(area);
        const add = (key, tone, text, actions) => {
            // While only the agent's lock makes the editor read-only, the read-only banner would name the wrong reason.
            if (key === 'readonly' && !desktopReadonly(inst)) return;
            area.appendChild(el('div', { class: 'stm-banner', role: 'status', dataset: { banner: key, tone } }, icon(tone === 'bad' ? 'alert' : 'info'), el('span', { text }), actions || null));
        };
        if (inst.agentLocked) add('agent_locked', 'info', t('storymaker.banner.agent_locked'));
        if (inst.readonly) add('readonly', 'info', t('storymaker.banner.readonly'));
        if (inst.conflict) {
            add('conflict', 'bad', t('storymaker.banner.conflict'), el('span', { class: 'stm-actions' },
                el('button', { type: 'button', class: 'stm-btn', dataset: { stm: 'conflict-reload' }, onClick: () => reloadProject(inst) }, el('span', { text: t('storymaker.banner.conflict_reload') })),
                el('button', { type: 'button', class: 'stm-btn', dataset: { stm: 'conflict-overwrite' }, disabled: inst.readonly || null, onClick: () => overwrite(inst) }, el('span', { text: t('storymaker.banner.conflict_overwrite') }))));
        }
        if (inst.playerUnavailable) add('player_unavailable', 'bad', t('storymaker.banner.player_unavailable'), retryButton(inst, () => reloadPlayerFrame(inst)));
        const status = inst.status || {};
        const ffmpegOk = !!(status.ffmpeg && status.ffmpeg.ready), browserOk = S.model.browserState(status) !== 'missing';
        if (!ffmpegOk || !browserOk) {
            const missing = [!ffmpegOk ? t('storymaker.export.cap_ffmpeg') : '', !browserOk ? t('storymaker.export.cap_browser') : ''].filter(Boolean).join(', ');
            add('export_unavailable', 'info', t('storymaker.banner.export_unavailable', { missing }));
        }
    }

    function reloadPlayerFrame(inst) {
        if (!inst.player) return;
        inst.playerUnavailable = false;
        inst.player.iframe.src = inst.api.playerUrl();
        paintBanners(inst);
        reloadPlayer(inst);
    }

    function paintSave(inst) {
        if (inst.disposed || !inst.parts.saveLabel) return;
        const t = inst.t;
        let key = 'storymaker.save_saved';
        let state = 'saved';
        if (inst.conflict) { key = 'storymaker.save_conflict'; state = 'conflict'; }
        else if (inst.saveState === 'error') { key = 'storymaker.save_error'; state = 'error'; }
        else if (inst.saveState === 'offline') { key = 'storymaker.save_offline'; state = 'offline'; }
        else if (inst.saveState === 'saving') { key = 'storymaker.save_saving'; state = 'saving'; }
        else if (inst.dirty) { key = 'storymaker.save_dirty'; state = 'dirty'; }
        else if (inst.readonly) { key = 'storymaker.save_readonly'; state = 'readonly'; }
        inst.parts.saveLabel.textContent = t(key);
        inst.parts.saveLabel.dataset.state = state;
        if (inst.parts.undoButton) { inst.parts.undoButton.disabled = inst.readonly || !inst.history.canUndo(); inst.parts.redoButton.disabled = inst.readonly || !inst.history.canRedo(); }
    }

    // ---- saving ---------------------------------------------------------------------------------------------------------------

    function editScene(inst, sceneId, fn, options) {
        if (inst.readonly || !inst.story) return false;
        const draft = S.model.cloneStory(inst.story);
        const scene = S.model.scenesOf(draft).find(candidate => candidate && candidate.id === sceneId);
        if (!scene) return false;
        fn(scene, draft);
        commit(inst, draft, !!(options && options.immediate), options && options.immediate ? '' : 'typing:' + sceneId);
        return true;
    }

    // An edit of the story itself, not of one scene: the voice, the captions switch.
    function editStory(inst, fn, options) {
        if (inst.readonly || !inst.story) return false;
        const draft = S.model.cloneStory(inst.story);
        fn(draft);
        commit(inst, draft, !!(options && options.immediate), options && options.immediate ? '' : 'typing:story');
        return true;
    }

    function commit(inst, draft, immediate, key, quiet) {
        // An edit that leaves the text as it was is no edit; a restore (undo, redo) goes in without a step of its own.
        const before = JSON.stringify(inst.story);
        if (before === JSON.stringify(draft)) return;
        if (!quiet) inst.history.record(before, key);
        inst.story = draft;
        inst.dirty = true;
        inst.editRevision++;
        inst.saveState = 'dirty';
        inst.bus.emit('story');
        clearTimeout(inst.saveTimer);
        if (immediate) saveNow(inst);
        else inst.saveTimer = setTimeout(() => saveNow(inst), SAVE_DELAY_MS);
    }

    // Undo and redo move the document to a snapshot; the scene that was selected stays selected when it still exists.
    function restore(inst, text) {
        const id = currentScene(inst) ? currentScene(inst).id : '';
        const story = JSON.parse(text);
        const index = S.model.scenesOf(story).findIndex(scene => scene && scene.id === id);
        inst.selected = index >= 0 ? index : S.clamp(inst.selected, 0, Math.max(0, S.model.scenesOf(story).length - 1));
        commit(inst, story, false, '', true);
        inst.bus.emit('history');
        inst.bus.emit('selection');
    }
    function undo(inst) { const text = inst.readonly ? '' : inst.history.undo(JSON.stringify(inst.story)); if (text) restore(inst, text); }
    function redo(inst) { const text = inst.readonly ? '' : inst.history.redo(JSON.stringify(inst.story)); if (text) restore(inst, text); }

    function saveNow(inst) {
        clearTimeout(inst.saveTimer);
        if (inst.saving) { inst.saveAgain = true; return inst.saving; }
        inst.saving = runSave(inst).finally(() => { inst.saving = null; });
        return inst.saving;
    }

    async function runSave(inst) {
        if (inst.readonly || inst.conflict) return false;
        do {
            inst.saveAgain = false;
            if (!inst.dirty) break;
            inst.saveState = 'saving';
            paintSave(inst);
            const sent = inst.story;
            const text = JSON.stringify(sent);
            try {
                const result = await inst.api.saveStory(inst.projectId, text, inst.etag);
                if (inst.disposed) return false;
                inst.etag = result.etag || inst.etag;
                inst.issues = Array.isArray(result.issues) ? result.issues : [];
                inst.issuesSeq++;
                inst.draftIssues = [];
                if (inst.story === sent) {
                    if (result.story && JSON.stringify(result.story) !== text) inst.story = result.story;
                    inst.dirty = false;
                } else {
                    inst.saveAgain = true;
                }
                inst.saveState = 'saved';
                afterStorySaved(inst);
            } catch (err) {
                if (inst.disposed || (err && err.aborted)) return false;
                handleSaveError(inst, err);
                return false;
            }
        } while (inst.saveAgain);
        paintSave(inst);
        return true;
    }

    function afterStorySaved(inst) {
        const scenes = S.model.scenesOf(inst.story);
        inst.selected = S.clamp(inst.selected, 0, Math.max(0, scenes.length - 1));
        inst.bus.emit('story');
        inst.bus.emit('issues');
        if (inst.parts.code) inst.parts.code.storyChanged();
        if (inst.refreshAudio) inst.refreshAudio();
        schedulePreview(inst);
        paintSave(inst);
    }

    function handleSaveError(inst, err) {
        const e = S.errors.normalize(err);
        if (e.status === 412 || e.code === 'agent_job_active') { inst.conflict = true; inst.saveState = 'error'; }
        else if (e.code === 'desktop_readonly') { inst.forcedReadonly = true; inst.saveState = 'error'; inst.bus.emit('readonly'); }
        else if (e.status === 422) { inst.saveState = 'error'; inst.issues = e.issues.length ? e.issues : inst.issues; inst.bus.emit('issues'); }
        else inst.saveState = e.network ? 'offline' : 'error';
        notify(inst, S.errors.describe(inst.t, e), 'error');
        paintBanners(inst);
        paintSave(inst);
    }

    // Everything typed so far is on the server (or the reason it is not has been shown): true when the story is saved.
    async function flushEdits(inst) {
        clearTimeout(inst.saveTimer);
        if (inst.saving) await inst.saving;
        if (inst.dirty && !inst.conflict) await saveNow(inst);
        return !inst.dirty && !inst.conflict;
    }

    async function saveStoryText(inst, text) {
        await flushEdits(inst);
        if (inst.conflict) return { ok: false };
        try {
            const result = await inst.api.saveStory(inst.projectId, text, inst.etag);
            inst.etag = result.etag || inst.etag;
            inst.story = result.story || inst.story;
            inst.history.clear();
            inst.issues = Array.isArray(result.issues) ? result.issues : [];
            inst.draftIssues = [];
            inst.dirty = false;
            inst.saveState = 'saved';
            inst.catalogMismatch = false;
            afterStorySaved(inst);
            notify(inst, inst.t('storymaker.code.saved'));
            return { ok: true };
        } catch (err) {
            const e = S.errors.normalize(err);
            if (e.status === 422) {
                inst.draftIssues = e.issues;
                inst.bus.emit('issues');
                notify(inst, inst.t('storymaker.error.invalid_story'), 'error');
                return { ok: false, issues: e.issues };
            }
            handleSaveError(inst, e);
            return { ok: false };
        }
    }

    async function saveCodeScene(inst, sceneId, text, etag) {
        const result = await inst.api.putCode(inst.projectId, sceneId, text, etag);
        const entry = { scene_id: sceneId, ok: !!result.ok, errors: Array.isArray(result.errors) ? result.errors : [] };
        inst.codeStatus = inst.codeStatus.filter(item => item.scene_id !== sceneId).concat([entry]);
        refreshIssues(inst);
        if (result.ok) { schedulePreview(inst); notify(inst, inst.t('storymaker.code.bundle_ok')); } else notify(inst, inst.t('storymaker.code.bundle_failed'), 'error');
        inst.bus.emit('story');
        return result;
    }

    // Only the newest answer for the open project counts: a slower older one, or one for a project that was closed meanwhile, is dropped.
    async function refreshIssues(inst) {
        const seq = ++inst.issuesSeq;
        const projectId = inst.projectId, epoch = inst.projectEpoch;
        try {
            const data = await inst.api.getProject(projectId);
            if (inst.disposed || !inst.story || seq !== inst.issuesSeq || projectId !== inst.projectId || epoch !== inst.projectEpoch) return;
            inst.issues = Array.isArray(data.issues) ? data.issues : inst.issues;
            inst.codeStatus = Array.isArray(data.code_scenes) ? data.code_scenes : inst.codeStatus;
            inst.bus.emit('issues');
        } catch (_) { /* the list stays as it was */ }
    }

    // Reload the stored story. My own unsaved text (or the text of a conflict) is not thrown away: it becomes the one undo step.
    async function reloadProject(inst) {
        try {
            if (inst.saving) await inst.saving;
            const projectId = inst.projectId, epoch = inst.projectEpoch;
            const data = await inst.api.getProject(projectId);
            if (inst.disposed || projectId !== inst.projectId || epoch !== inst.projectEpoch) return;
            const mine = (inst.dirty || inst.conflict) && inst.story ? JSON.stringify(inst.story) : '';
            clearTimeout(inst.saveTimer);
            inst.story = data.story;
            inst.history.clear();
            if (mine && mine !== JSON.stringify(data.story)) inst.history.record(mine, '');
            inst.issuesSeq++;
            inst.etag = data.etag || '';
            inst.editRevision++;
            inst.issues = Array.isArray(data.issues) ? data.issues : [];
            inst.codeStatus = Array.isArray(data.code_scenes) ? data.code_scenes : [];
            inst.draftIssues = [];
            inst.dirty = false;
            inst.conflict = false;
            inst.saveState = 'saved';
            inst.silentBackup = !!data.silent_backup;
            // The agent sets the title of the film, and the toolbar should show it.
            if (data.project) {
                inst.project = data.project;
                if (inst.parts.title) inst.parts.title.textContent = data.project.title || inst.projectId;
            }
            inst.selected = S.clamp(inst.selected, 0, Math.max(0, S.model.scenesOf(inst.story).length - 1));
            paintBanners(inst);
            afterStorySaved(inst);
        } catch (err) {
            if (!inst.disposed && !(err && err.aborted)) notify(inst, S.errors.describe(inst.t, err), 'error');
        }
    }

    // Keep my version: take the etag of the stored story and save mine over it.
    async function overwrite(inst) {
        try {
            const data = await inst.api.getProject(inst.projectId);
            if (inst.disposed) return;
            inst.etag = data.etag || '';
            // The stored version is kept as one undo step, so Undo brings it back after mine has been saved over it.
            if (data.story && inst.story && JSON.stringify(data.story) !== JSON.stringify(inst.story)) inst.history.record(JSON.stringify(data.story), '');
            inst.conflict = false;
            inst.dirty = true;
            paintBanners(inst);
            paintSave(inst);
            await saveNow(inst);
        } catch (err) {
            if (!inst.disposed && !(err && err.aborted)) notify(inst, S.errors.describe(inst.t, err), 'error');
        }
    }

    // Unsaved code: save and leave, leave without saving, or stay. A desktop without the chooser keeps the plain question.
    async function askLeaveCode(inst) {
        const title = inst.t('storymaker.leave_title'), text = inst.t('storymaker.leave_code_text');
        if (typeof inst.ctx.chooseDialog !== 'function') return (await askConfirm(inst, title, text)) ? 'discard' : 'cancel';
        try {
            const choice = await inst.ctx.chooseDialog(title, text, [
                { value: 'save', label: inst.t('storymaker.leave_save') },
                { value: 'discard', label: inst.t('storymaker.leave_discard') }
            ]);
            return choice === 'save' || choice === 'discard' ? choice : 'cancel';
        } catch (_) { return 'cancel'; }
    }

    // Shared by leaving the project and closing the window: true when it is fine to go. The typed story is saved first; a story that
    // could not be saved asks, unsaved code offers to be saved, and a failed code save keeps the project open.
    async function confirmLeave(inst) {
        const saved = await flushEdits(inst);
        if (inst.disposed) return false;
        if (!saved && !await askConfirm(inst, inst.t('storymaker.leave_title'), inst.t('storymaker.leave_text'))) return false;
        if (inst.disposed || !inst.parts.code || !inst.parts.code.dirty()) return !inst.disposed;
        const choice = await askLeaveCode(inst);
        if (choice === 'cancel' || inst.disposed) return false;
        if (choice === 'save') {
            const code = inst.parts.code.inspect();
            const ok = await inst.parts.code.saveAll(code.revision);
            if (inst.disposed) return false;
            if (!ok || inst.parts.code.dirty()) {
                notify(inst, inst.t('storymaker.leave_save_failed'), 'error');
                return false;
            }
        }
        return true;
    }

    async function leaveProject(inst) {
        if (!await confirmLeave(inst) || inst.disposed) return;
        await showProjects(inst);
    }

    // The window is closing: save what is typed; unsaved code or a conflict asks first.
    async function beforeClose(inst) {
        if (inst.view !== 'editor') return true;
        return confirmLeave(inst);
    }

    // ---- window -----------------------------------------------------------------------------------------------------------------

    function render(host, windowId, ctx) {
        dispose(windowId);
        const inst = createInstance(host, windowId, ctx);
        instances.set(windowId, inst);
        inst.content = S.el('div', { class: 'stm-view' });
        inst.parts.live = S.el('div', { class: 'stm-live', role: 'status', ariaLive: 'polite', dataset: { stm: 'live' } });
        inst.root = S.el('div', { class: 'stm-app', dataset: { stm: 'app' } }, inst.content, inst.parts.live);
        S.clear(host);
        host.appendChild(inst.root);
        inst.bag.on(document, 'aurago:desktop-policy', event => {
            const detail = event && event.detail;
            if (!detail || typeof detail.readonly !== 'boolean') return;
            inst.ctxReadonly = detail.readonly;
            if (!detail.readonly) inst.forcedReadonly = false;
            inst.bus.emit('readonly');
            if (inst.parts.projects) inst.parts.projects.refresh();
        });
        if (typeof inst.ctx.setWindowBeforeClose === 'function') inst.ctx.setWindowBeforeClose(windowId, () => beforeClose(inst));
        inst.ctx.registerSessionAction?.(windowId, {
            inspect: () => {
                const code = inst.parts.code?.inspect?.() || { dirty: false, revision: 0 };
                return {
                    dirty: inst.view === 'editor' && (!!inst.dirty || code.dirty),
                    revision: JSON.stringify([inst.projectEpoch, inst.editRevision, code.revision]),
                    label: inst.project?.title || inst.projectId || inst.t('storymaker.title')
                };
            },
            decide: snapshot => inst.ctx.decideSessionAction?.({ title: snapshot.title, label: snapshot.label, dirty: snapshot.dirty }),
            save: async expected => {
                const revision = () => {
                    const code = inst.parts.code?.inspect?.() || { dirty: false, revision: 0 };
                    return JSON.stringify([inst.projectEpoch, inst.editRevision, code.revision]);
                };
                if (inst.disposed || inst.view !== 'editor' || revision() !== expected) return false;
                if (inst.dirty && !await flushEdits(inst)) return false;
                const code = inst.parts.code?.inspect?.() || { dirty: false, revision: 0 };
                if (code.dirty && !await inst.parts.code.saveAll(code.revision)) return false;
                const after = inst.parts.code?.inspect?.() || { dirty: false };
                return !inst.dirty && !after.dirty && revision() === expected ? { revision: expected } : false;
            }
        });
        start(inst);
        return inst;
    }

    function dispose(windowId) {
        const inst = instances.get(windowId);
        if (!inst) return;
        instances.delete(windowId);
        inst.disposed = true;
        clearTimeout(inst.liveTimer);
        inst.api.abort();
        closeEditor(inst);
        inst.bag.dispose();
    }

    // A running window opens the project a launch names. Typed edits are saved first; if that fails the
    // user decides, and a refusal keeps the current project open.
    async function open(windowId, projectId, renderId) {
        const inst = instances.get(windowId);
        if (!inst || typeof projectId !== 'string' || !projectId) return false;
        if (inst.view === 'loading') { inst.launchProjectId = projectId; inst.launchExport = renderId; return true; }
        if (inst.view !== 'editor' || inst.projectId !== projectId) {
            if (!(await beforeClose(inst)) || inst.disposed || !(await openProject(inst, projectId))) return false;
        }
        if (renderId && inst.projectId === projectId) inst.parts.exporter.present(renderId);
        return true;
    }

    window.StorymakerApp = { render, dispose, open };
})();
