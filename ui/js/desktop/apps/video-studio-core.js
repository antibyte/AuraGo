(function () {
    'use strict';

    // Shared state machine: constants, requests, project model, history, saving, conflicts and drafts.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const loadProject = (...args) => P.loadProject(...args);
    const renderToolbar = (...args) => P.renderToolbar(...args);
    const renderUI = (...args) => P.renderUI(...args);

    const API = '/api/desktop/video-studio';
    const MAX_CLIPS = 2000;
    const CANVASES = [
        { width: 1280, height: 720, key: 'landscape720' }, { width: 1920, height: 1080, key: 'landscape1080' },
        { width: 2560, height: 1440, key: 'landscape1440' }, { width: 3840, height: 2160, key: 'landscape2160' },
        { width: 720, height: 1280, key: 'portrait720' }, { width: 1080, height: 1920, key: 'portrait1080' },
        { width: 2160, height: 3840, key: 'portrait2160' },
        { width: 720, height: 720, key: 'square720' }, { width: 1080, height: 1080, key: 'square1080' },
        { width: 2160, height: 2160, key: 'square2160' }, { width: 1080, height: 1350, key: 'feed1080' }
    ];
    // Actions that never change the project and stay available in read-only mode.
    const READ_ONLY_SAFE = new Set(['play', 'step-back', 'step-forward', 'seek-start', 'seek-end', 'toggle-library', 'toggle-inspector', 'close-inspector', 'project-menu', 'jobs', 'shortcuts', 'dismiss-notice', 'fullscreen', 'filter', 'loop', 'goto-time', 'media-view', 'media-sort', 'all-projects', 'safe-guides', 'palette', 'view-menu', 'before', 'split-view', 'back-to-project', 'ws-edit', 'close-sheet', 'monitor-mute', 'linked', 'inspector-size', 'clip-menu', 'scopes', 'project-versions']);
    const TERMINAL = ['succeeded', 'failed', 'cancelled', 'interrupted'];
    const PREF_TIMELINE = 'aurago.videoStudio.timelineHeight';
    const PREF_SNAP = 'aurago.videoStudio.snap';
    const PREF_QUALITY = 'aurago.videoStudio.previewQuality';
    const PREF_MEDIA_VIEW = 'aurago.videoStudio.mediaView';
    const PREF_MEDIA_SORT = 'aurago.videoStudio.mediaSort';
    // Hidden per-viewer troubleshooting setting (no UI control): '2d' keeps the stage preview on the 2D painter.
    const PREF_PREVIEW_ENGINE = 'aurago.videoStudio.previewEngine';
    // Colour labels: one palette, defined in video-studio-timeline.js (VideoStudioTimeline.LABEL_COLORS).
    const LABEL_COLORS = window.VideoStudioTimeline.LABEL_COLORS;
    const PREF_MAGNETIC = 'aurago.videoStudio.magnetic';
    // Panel widths, folds, tabs and other view choices of this viewer (P.readView, P.saveView in video-studio-workspace.js).
    const PREF_VIEW = 'aurago.videoStudio.view';

    // ---- How the regions hook in ----
    // The lists are global, every entry gets the window's state `s`. A module may load before or without this file (Node
    // tests), so each side creates a list only when it is missing. An entry of the first five returns true when it handled
    // the event; the rest of the chain is then skipped. The return values of the hooks are ignored.
    ['onClick', 'onInput', 'onChange', // fn(s, event)
        'onKeyFirst', // fn(s, event): also without a project, before Escape is handled (command search, sheets, tabs)
        'onKey', // fn(s, event): after the text field guard, undo, the control guard and the source monitor
        'onFrame', // fn(s, frame, playing)
        'onPlay', // fn(s, playing)
        'onPaint', // fn(s) after every painted preview frame
        'onWorkspace', // fn(s, next, previous)
        'onSelection', // fn(s) when another clip or library item is selected
        'onLayout', // fn(s) after the sizes were set
        'onJobs', // fn(s) after the task list changed
        'onScopeFrame', // fn(s, { width, height, data }) with the picture the scopes read
        'onProject', // fn(s) after another project was opened or created
        'onDispose' // fn(s)
    ].forEach(name => { P[name] = P[name] || []; });
    // name -> { ws: ['edit', ...], markup(s, label), mount(s), render(s) }; every part is optional.
    P.regions = P.regions || {};
    function dispatch(list, s, event) { for (const fn of list || []) if (fn(s, event) === true) return true; return false; }
    function notify(list, s, ...args) { for (const fn of list || []) fn(s, ...args); }
    function slot(s, name) { const region = P.regions[name]; return region && region.markup ? region.markup(s, (key, fallback) => esc(s, tr(s, key, fallback))) : ''; }
    // True (and says so) when the project cannot be changed here.
    function refuse(s) { if (!s.readonly) return false; showNotice(s, 'readonly', 'Read-only mode prevents editing.', false, { kind: 'info' }); return true; }

    const clone = value => JSON.parse(JSON.stringify(value));
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    const idempotencyKey = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const T = () => window.VideoStudioTimeline;
    const I = () => window.VideoStudioInspector;
    function tr(s, key, fallback) {
        const value = s.ctx.t ? s.ctx.t('videoStudio.' + key) : '';
        return !value || value === 'videoStudio.' + key ? (fallback || key) : value;
    }
    // Count wording, as in the other Desktop apps (GalleryLibrary.countLabel): the `<key>_one` string for exactly one,
    // the key itself for every other count. {{count}} and the other placeholders in vars are filled in.
    function trCount(s, key, count, one, other, vars) {
        const n = Number(count) || 0;
        const text = n === 1 ? tr(s, key + '_one', one) : tr(s, key, other);
        return Object.entries(Object.assign({ count: n }, vars)).reduce((out, [name, value]) => out.split('{{' + name + '}}').join(String(value)), text);
    }
    function esc(s, value) { return s.ctx.esc(String(value == null ? '' : value)); }
    function icon(name, size, cls) { return window.VideoStudioIcons ? window.VideoStudioIcons.svg(name, size || 16, cls) : ''; }
    function readPref(key) { try { return window.localStorage.getItem(key); } catch (_) { return null; } }
    function writePref(key, value) { try { window.localStorage.setItem(key, String(value)); } catch (_) { /* per-viewer convenience only */ } }
    // The stage preview's painter request, P.previewEngine(s) (index §4.5): 'auto' (GL when available) unless the hidden
    // per-viewer setting says '2d'. s is unused today; it keeps the contract's P.*(s) call shape.
    function previewEngine(s) { return readPref(PREF_PREVIEW_ENGINE) === '2d' ? '2d' : 'auto'; }
    // O2 (plan 2f, index §4.26.8): the stage preview's effectCap option, the long-edge cap in px of its GL effect passes.
    // Full is the exact preview (0, uncapped); Auto, Half and Quarter cap at VideoStudioPicture.EFFECT_CAP_LONG.
    function previewEffectCap(s) { const picture = window.VideoStudioPicture; return ((s && s.previewQuality) || 'auto') === 'full' ? 0 : (picture && Number(picture.EFFECT_CAP_LONG)) || 0; }
    // A file name without its extension, for places where the picture already says what it is.
    function plainName(name) { return String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '') || String(name || ''); }
    // Generated artwork files get readable names: the sticker's name or "Title".
    function assetDisplayName(s, asset) {
        const name = String(asset && asset.name || '');
        if (!window.VideoStudioMedia.isArtwork(asset)) return name;
        const sticker = /^sticker-([a-z-]+)\.(?:png|webp)$/i.exec(name);
        if (sticker && window.AuraStickerLibrary?.byId.has(sticker[1].toLowerCase())) return s.ctx.t('stickers.name.' + sticker[1].toLowerCase());
        if (sticker) return tr(s, 'sticker_' + sticker[1].toLowerCase(), sticker[1]);
        if (/^title-[\w.-]+\.png$/i.test(name)) return tr(s, 'preset_title', 'Title');
        return name;
    }
    function uiLocale() { return document.documentElement.lang || navigator.language || 'en'; }
    function maxFrames(s) { return window.VideoStudioTime.maxFrames(s.project); }
    function rateOf(s) { return window.VideoStudioTime.rate(s.project); }
    async function request(url, options) {
        const response = await fetch(url, Object.assign({ credentials: 'same-origin', cache: 'no-store' }, options || {}));
        const body = (response.headers.get('content-type') || '').includes('application/json') ? await response.json() : {};
        if (!response.ok) {
            const error = new Error(body.code || body.error || 'request_failed');
            error.status = response.status;
            error.body = body;
            throw error;
        }
        return { body, etag: response.headers.get('ETag') || body.etag || '' };
    }
    // Go struct order, so a canonical copy and a server-ordered copy stringify the same.
    // folder (project-owned) and has_poster (server-owned) appear only when set, like Go's omitempty JSON.
    const ASSET_FIELDS = ['id', 'name', 'folder', 'path', 'kind', 'duration_frames', 'duration_us', 'video_duration_us', 'width', 'height', 'has_audio', 'has_poster', 'source_fps', 'codec', 'lut_size', 'size_bytes'];
    // Optional fields (version 2 metadata, folder, poster flag, the LUT grid size of 2c); like Go's omitempty JSON they
    // appear only when set.
    const OPTIONAL_ASSET_FIELDS = new Set(['folder', 'has_poster', 'duration_us', 'video_duration_us', 'source_fps', 'codec', 'lut_size', 'size_bytes']);
    function canonicalAsset(asset) {
        const out = {};
        ASSET_FIELDS.forEach(key => { if (!OPTIONAL_ASSET_FIELDS.has(key) || asset[key]) out[key] = asset[key]; });
        return out;
    }
    // Keyframes (2b) in Go's JSON form: paths sorted like Go's map keys, every list sorted by f with exactly {f, v, e};
    // empty lists and an empty map are left out (omitempty; Validate refuses an empty list). null when nothing is left.
    function canonicalKeyframes(keyframes) {
        if (!keyframes || typeof keyframes !== 'object') return null;
        const out = {};
        Object.keys(keyframes).sort().forEach(path => {
            const list = Array.isArray(keyframes[path]) ? keyframes[path] : [];
            if (list.length) out[path] = list.map(key => ({ f: Math.round(Number(key.f)), v: Number(key.v), e: String(key.e || '') })).sort((a, b) => a.f - b.f);
        });
        return Object.keys(out).length ? out : null;
    }
    // A crop (2c) in Go's JSON form: {l, t, r, b} in that order. null when every side is 0: Go omits a nil crop and
    // refuses an empty one.
    function canonicalCrop(crop) {
        if (!crop || typeof crop !== 'object') return null;
        const out = { l: Number(crop.l) || 0, t: Number(crop.t) || 0, r: Number(crop.r) || 0, b: Number(crop.b) || 0 };
        return out.l || out.t || out.r || out.b ? out : null;
    }
    // An effect entry (2c) in Go's JSON form, {id, on, params, keyframes?}:
    //  - params is always an object, with its own keys sorted like Go's map keys. No defaults are filled in; the editor
    //    creates complete params.
    //  - keyframes follow the clip rules.
    function canonicalEffect(entry) {
        const source = entry && entry.params && typeof entry.params === 'object' ? entry.params : {}, params = {};
        Object.keys(source).sort().forEach(key => { if (source[key] !== undefined) params[key] = source[key]; });
        const out = { id: String((entry && entry.id) || ''), on: !!(entry && entry.on), params };
        const keyframes = canonicalKeyframes(entry && entry.keyframes);
        if (keyframes) out.keyframes = keyframes;
        return out;
    }
    // A mask (2d) in Go's JSON form: all eight keys in the order shape, x, y, w, h, rotation, feather, invert. invert is
    // always present, like Go's bool field, and a missing number reads 0, as Go decodes it. null without a mask object.
    function canonicalMask(mask) {
        if (!mask || typeof mask !== 'object' || Array.isArray(mask)) return null;
        return {
            shape: String(mask.shape || ''), x: Number(mask.x) || 0, y: Number(mask.y) || 0, w: Number(mask.w) || 0, h: Number(mask.h) || 0,
            rotation: Number(mask.rotation) || 0, feather: Number(mask.feather) || 0, invert: !!mask.invert
        };
    }
    // An in or out animation (2e) in Go's JSON form {preset, duration}: both keys, preset first, the duration a whole
    // number of frames. null without an animation object (the editor deletes the field for "none").
    function canonicalAnim(anim) {
        if (!anim || typeof anim !== 'object' || Array.isArray(anim)) return null;
        return { preset: String(anim.preset || ''), duration: Math.round(Number(anim.duration) || 0) };
    }
    // Version 2 and 3 clip fields after transition, in Go's order (plan index §4.1):
    //   speed, link, audio_detached, disabled, label, keyframes, ramp, crop, flip_h, flip_v, blend, mask, effects,
    //   anim_in, anim_out
    // Each appears only when set (omitempty). The editor removes speed 1, an empty crop and blend 'normal' (Go refuses
    // that name), so an enabled, unlinked, labelless clip without keyframes, ramp, picture fields or animations carries
    // none of them. A ramp is [{f, speed, e}] sorted by f.
    function canonicalClipExtras(clip) {
        const out = {};
        if (clip.speed != null && Number(clip.speed) !== 1) out.speed = Number(clip.speed);
        if (clip.link) out.link = String(clip.link);
        if (clip.audio_detached) out.audio_detached = true;
        if (clip.disabled) out.disabled = true;
        if (clip.label) out.label = String(clip.label);
        const keyframes = canonicalKeyframes(clip.keyframes);
        if (keyframes) out.keyframes = keyframes;
        if (Array.isArray(clip.ramp) && clip.ramp.length) out.ramp = clip.ramp.map(point => ({ f: Math.round(Number(point.f)), speed: Number(point.speed), e: String(point.e || '') })).sort((a, b) => a.f - b.f);
        const crop = canonicalCrop(clip.crop);
        if (crop) out.crop = crop;
        if (clip.flip_h) out.flip_h = true;
        if (clip.flip_v) out.flip_v = true;
        if (typeof clip.blend === 'string' && clip.blend && clip.blend !== 'normal') out.blend = clip.blend;
        const mask = canonicalMask(clip.mask);
        if (mask) out.mask = mask;
        if (Array.isArray(clip.effects) && clip.effects.length) out.effects = clip.effects.map(canonicalEffect);
        const animIn = canonicalAnim(clip.anim_in), animOut = canonicalAnim(clip.anim_out);
        if (animIn) out.anim_in = animIn;
        if (animOut) out.anim_out = animOut;
        return out;
    }
    // Markers and the in/out points follow Go's omitempty JSON: markers only when there are some, each field only when
    // set, and the in/out points whenever they are numbers (0 is a set value, as Go's pointer fields are).
    function canonicalMarker(marker) {
        const out = { id: marker.id, frame: Math.round(Number(marker.frame) || 0) };
        if (Number(marker.duration) > 0) out.duration = Math.round(Number(marker.duration));
        if (marker.name) out.name = String(marker.name);
        if (marker.color) out.color = String(marker.color);
        if (marker.note) out.note = String(marker.note);
        return out;
    }
    function timingExtras(source) {
        const out = {};
        if ((source.markers || []).length) out.markers = source.markers.map(canonicalMarker);
        if (Number.isFinite(source.in_point)) out.in_point = source.in_point;
        if (Number.isFinite(source.out_point)) out.out_point = source.out_point;
        return out;
    }
    // The top level is built explicitly in the order of Go's videostudio.Project (version, name, width, height, fps,
    // ntsc when set, assets, tracks), whatever order the keys were added to the live project (rescaleProject appends
    // ntsc late). New Project fields must be inserted here at their Go struct position; unknown keys are dropped
    // (markers, in_point and out_point follow, from `timingExtras`; folders comes last).
    function canonicalProject(project) {
        const source = clone(project);
        const copy = Object.assign({
            version: source.version, name: source.name, width: source.width, height: source.height, fps: source.fps
        }, source.ntsc ? { ntsc: true } : {}, {
            assets: (source.assets || []).map(canonicalAsset),
            tracks: source.tracks || []
        }, timingExtras(source));
        copy.tracks = copy.tracks.map(track => ({
            id: track.id, kind: track.kind, name: track.name, muted: !!track.muted, hidden: !!track.hidden, locked: !!track.locked,
            clips: (track.clips || []).map(clip => Object.assign({
                id: clip.id, asset_id: clip.asset_id, start: Math.round(clip.start), offset: Math.round(clip.offset || 0), duration: Math.round(clip.duration),
                x: Number(clip.x || 0), y: Number(clip.y || 0), width: Number(clip.width || 1), height: Number(clip.height || 1),
                rotation: Number(clip.rotation || 0), opacity: Number(clip.opacity == null ? 1 : clip.opacity), volume: Number(clip.volume == null ? 1 : clip.volume),
                fade_in: Math.round(clip.fade_in || 0), fade_out: Math.round(clip.fade_out || 0), fit: clip.fit === 'cover' ? 'cover' : 'contain',
                text: String(clip.text || ''), text_style: normalizeTextStyle(clip.text_style), transition: clip.transition || null
            }, canonicalClipExtras(clip)))
        }));
        // project.folders comes last in Go's Project struct; empty folders are omitted like the server omits them.
        if (Array.isArray(source.folders) && source.folders.length) copy.folders = source.folders.map(String);
        return copy;
    }
    // Mirrors the server's omitempty JSON (no false, 0 or empty values; stable key order), so a saved
    // project compares equal to the copy the server sends back and a refresh does not report a conflict.
    function normalizeTextStyle(style) {
        if (!style || typeof style !== 'object') return null;
        const out = {};
        Object.keys(style).sort().forEach(key => { const value = style[key]; if (value !== '' && value !== 0 && value !== false && value != null) out[key] = value; });
        return out;
    }
    // Mirrors Go's videostudio.AssetAtRate. Server assets carry duration_frames at the rate stored on the server; before
    // one joins a project whose rate was changed (and not saved yet) it is expressed in that project's rate again.
    function assetAtProjectRate(asset, project) {
        if (!asset || asset.kind === 'image' || !(Number(asset.duration_us) > 0)) return asset;
        return Object.assign({}, asset, { duration_frames: window.VideoStudioTime.framesAt(asset.duration_us, project) });
    }
    // Name and folder belong to the project document. A server copy refreshes every other field; for an asset the editor
    // already knows, the local name and folder win (the server took them from the document it saved). A top-level asset
    // has no folder key, like the server's omitempty JSON.
    function keepOwnedAssetFields(local, server) {
        const out = Object.assign({}, server, { name: local.name || server.name });
        if (local.folder) out.folder = local.folder; else delete out.folder;
        return out;
    }
    function hydrateProject(s, project) {
        const p = clone(project || {});
        // Mirrors Go's videostudio.Upgrade step by step: a 30 fps, non-NTSC version 1 copy becomes version 2, and a
        // version 2 copy becomes version 3 without data changes. A recovered draft or a tab opened before an upgrade
        // then compares equal to the server copy.
        if (Number(p.version) === 1 && (Number(p.fps) || 30) === 30 && !p.ntsc) p.version = 2;
        if (Number(p.version) === 2) p.version = 3;
        p.assets = (p.assets || []).map(asset => assetAtProjectRate(Object.assign({}, asset, {
            media_url: API + '/projects/' + encodeURIComponent(s.projectId) + '/media/' + encodeURIComponent(asset.id)
        }), p));
        p.tracks = p.tracks || [];
        p.assets = p.assets || [];
        return p;
    }
    function trackName(s, tracks, kind) {
        const base = tr(s, kind + 'Track', kind === 'audio' ? 'Audio' : kind === 'overlay' ? 'Overlay' : 'Video');
        const names = new Set(tracks.map(track => track.name));
        let n = 1;
        while (names.has(base + ' ' + n)) n++;
        return base + ' ' + n;
    }
    function makeTrack(s, tracks, kind) {
        return { id: T().newId('track'), kind, name: trackName(s, tracks, kind), muted: false, hidden: false, locked: false, clips: [] };
    }
    function defaultTracks(s) {
        const tracks = [];
        ['video', 'overlay', 'audio'].forEach(kind => tracks.push(makeTrack(s, tracks, kind)));
        return tracks;
    }
    function defaultProject(name, s) {
        return { version: 3, name, width: 1280, height: 720, fps: 30, assets: [], tracks: defaultTracks(s) };
    }
    // Notices that report something finished show a check mark; all others, a refusal for example, show the info sign.
    const DONE = new Set(['cameraImportReady', 'clipsCopied', 'duplicateDone', 'exportReady', 'frameExported', 'frameInLibrary', 'generationReady', 'mediaRemoved', 'projectDeleted', 'reverseReady', 'versionRestored', 'versionSaved', 'voiceover.placed', 'voiceover.ready', 'voiceover.sceneReady']);
    const ACTION_STAYS = 4000;
    // One line above the timeline.
    // - options.action: { label, run } is a button, { label, href, download } a link (also accepted as options itself).
    // - options.kind: 'info', 'ok' or 'error'; without it `error` and the key decide. An error stays until it is closed.
    // - A notice with an action keeps its place for 4 s; a plain one waits for it.
    function showNotice(s, key, fallback, error, options) {
        if (s.disposed || !s.q('[data-notice]')) return;
        const el = s.q('[data-notice]'), extra = options && (options.action || options.kind) ? options : { action: options || null }, action = extra.action;
        const rest = ACTION_STAYS - (Date.now() - (s.toastActionAt || 0));
        if (!action && s.toastActionAt && rest > 0 && !el.hidden) {
            s.toastNext = [key, fallback, error, options];
            clearTimeout(s.toastNextTimer);
            s.toastNextTimer = window.setTimeout(() => { if (!s.disposed) showWaiting(s); }, rest);
            return;
        }
        const kind = extra.kind || (error ? 'error' : DONE.has(key) ? 'ok' : 'info');
        if (P.syncDrawer) P.syncDrawer(s);
        clearTimeout(s.toastTimer);
        clearTimeout(s.toastNextTimer);
        s.toastNext = null;
        s.toastActionAt = action ? Date.now() : 0;
        el.hidden = false;
        el.classList.toggle('is-error', kind === 'error');
        el.classList.toggle('is-ok', kind === 'ok');
        const offer = !action ? '' : action.run ? `<button type="button" class="vs-toast-action" data-notice-run>${esc(s, action.label)}</button>` : `<a class="vs-toast-action" href="${esc(s, action.href)}" download="${esc(s, action.download || '')}">${icon('download', 15)}${esc(s, action.label)}</a>`;
        el.innerHTML = `<span class="vs-toast-icon">${icon(kind === 'error' ? 'alert' : kind === 'ok' ? 'check' : 'info', 17)}</span><span class="vs-toast-text" data-notice-text></span>${offer}<button type="button" class="vs-toast-close" data-action="dismiss-notice" aria-label="${esc(s, tr(s, 'close', 'Close'))}">${icon('close', 15)}</button>`;
        el.querySelector('[data-notice-text]').textContent = tr(s, key, fallback);
        if (action && action.run) el.querySelector('[data-notice-run]').addEventListener('click', event => {
            event.stopPropagation();
            clearNotice(s);
            if (s.app) s.app.focus({ preventScroll: true });
            action.run();
        });
        if (kind !== 'error') s.toastTimer = window.setTimeout(() => clearNotice(s, true), action ? 15000 : 5000);
    }
    function showWaiting(s) {
        const next = s.toastNext;
        s.toastNext = null;
        s.toastActionAt = 0;
        if (next) showNotice(s, ...next);
    }
    // showNext: a notice that waited for this one follows (the user closed it, or its time was up).
    function clearNotice(s, showNext) {
        const el = s.q('[data-notice]');
        if (el) { el.hidden = true; el.replaceChildren(); }
        clearTimeout(s.toastTimer);
        clearTimeout(s.toastNextTimer);
        s.toastActionAt = 0;
        if (showNext === true) showWaiting(s); else s.toastNext = null;
    }
    function projectDuration(s) { return s.project ? T().projectEnd(s.project) : 0; }
    function snapshot(s) { return clone(s.project); }
    // A text edit records its pre-edit state once: when the field commits or another edit starts.
    function flushTextBefore(s) {
        if (!s.textBefore) return;
        s.history.push(s.textBefore.snapshot);
        if (s.history.length > 50) s.history.shift();
        s.redo = [];
        s.textBefore = null;
    }
    function recordChange(s, label, before) {
        if (s.readonly) { if (before) s.project = hydrateProject(s, before); return renderUI(s); }
        flushTextBefore(s);
        T().repairTransitions(s.project);
        if (T().validTimeline && !T().validTimeline(s.project)) {
            if (before) s.project = hydrateProject(s, before);
            showNotice(s, 'invalidTiming', 'That edit would create invalid timing or an overlap.', true);
            return renderUI(s);
        }
        if (before) s.history.push(before);
        else s.history.push(snapshot(s));
        if (s.history.length > 50) s.history.shift();
        s.redo = [];
        scheduleSave(s);
        renderUI(s);
    }
    // ---- Effect key selections (2c). The keyframe strip selects keys by "<path>:<f>" (s.kfStrip.selected), and an effect
    // key's path names its entry by stack index (effects.<i>.<param>). When the stack changes under a selection, an id can
    // name another entry afterwards and the strip, which keeps every id whose path and frame still exist, would select the
    // wrong key. So the selection drops its effect ids whenever the stack of the strip's clip changes (mutate) and on every
    // undo and redo (the project is rebuilt).
    const isEffectKey = id => String(id).startsWith('effects.');
    function dropEffectKeySelection(s) {
        if (s.kfStrip && Array.isArray(s.kfStrip.selected) && s.kfStrip.selected.some(isEffectKey)) s.kfStrip.selected = s.kfStrip.selected.filter(id => !isEffectKey(id));
    }
    // The entry objects of the strip clip's effect stack, in order. An id can only name another entry when an old index now
    // holds a different entry or none: a move or a removal does that, and so does an edit that replaces the entries (paste
    // attributes, reverse, rate change). Edits of an entry in place and entries added at the end do not.
    function stripStack(s) {
        const found = s.project && s.kfStrip && s.kfStrip.clipId ? T().clipFor(s.project, s.kfStrip.clipId) : null;
        return found && Array.isArray(found.clip.effects) ? found.clip.effects.slice() : [];
    }
    // s.mediaRemoving counts running media removals (video-studio-mediabin.js): while the server deletes the files, edits
    // and undo/redo wait, so no step can bring back media whose file is about to be gone.
    function mutate(s, label, fn) {
        if (!s.project || s.readonly || s.timelineDragging || s.mediaRemoving) return false;
        flushTextBefore(s);
        // The multi-selection is restored too: edits set it inside fn and a refusal must not keep it.
        const before = snapshot(s), selection = [s.selectedClipId, s.selectionRevision, s.selectionSet ? new Set(s.selectionSet) : new Set(), s.selectionPrimary];
        const restore = () => { s.project = hydrateProject(s, before); [s.selectedClipId, s.selectionRevision, s.selectionSet, s.selectionPrimary] = selection; };
        const stack = s.kfStrip && Array.isArray(s.kfStrip.selected) && s.kfStrip.selected.some(isEffectKey) ? stripStack(s) : null;
        if (fn(s.project) === false) { restore(); return false; }
        T().repairTransitions(s.project);
        if (T().validTimeline && !T().validTimeline(s.project)) {
            restore();
            showNotice(s, 'invalidTiming', 'That edit would create invalid timing or an overlap.', true);
            renderUI(s);
            return false;
        }
        if (stack) {
            const now = stripStack(s);
            if (stack.some((entry, index) => now[index] !== entry)) dropEffectKeySelection(s);
        }
        s.history.push(before);
        if (s.history.length > 50) s.history.shift();
        s.redo = [];
        scheduleSave(s);
        renderUI(s);
        if (s.preview) s.preview.seek(s.frame);
        return true;
    }
    function undo(s, redo) {
        if (s.readonly || s.timelineDragging || !s.project || s.mediaRemoving) return;
        flushTextBefore(s);
        const source = redo ? s.redo : s.history;
        const target = redo ? s.history : s.redo;
        if (!source.length) return;
        target.push(snapshot(s));
        const previous = s.project;
        s.project = hydrateProject(s, source.pop());
        // The playhead keeps its time when an undo or redo changes the frame rate.
        s.frame = window.VideoStudioTime.frameAtRate(s.frame, previous, s.project);
        if (s.selectedClipId && !T().clipFor(s.project, s.selectedClipId)) s.selectedClipId = '';
        dropEffectKeySelection(s);
        P.resyncArtwork(s);
        scheduleSave(s); renderUI(s); if (s.preview) s.preview.seek(s.frame);
    }
    function totalClipCount(project) { return project.tracks.reduce((n, track) => n + track.clips.length, 0); }
    function nextStart(track) { return Math.max(0, ...track.clips.map(clip => clip.start + clip.duration)); }
    function addTrackTo(s, project, kind) {
        const track = makeTrack(s, project.tracks, kind);
        project.tracks.splice(I().insertIndexFor(project.tracks, kind), 0, track);
        return track;
    }
    function freeStart(track, requested, duration) {
        let start = requested;
        for (const occupied of track.clips.slice().sort((a, b) => a.start - b.start)) {
            if (start + duration <= occupied.start) break;
            if (start < occupied.start + occupied.duration) start = occupied.start + occupied.duration;
        }
        return start;
    }
    function scheduleSave(s) {
        s.dirty = true; s.revision++;
        persistDraft(s);
        clearTimeout(s.autosaveTimer);
        if (!s.timelineDragging && !s.conflict) s.autosaveTimer = window.setTimeout(() => saveProject(s).catch(() => {}), 1100);
        renderToolbar(s);
    }
    function queueAutosave(s) {
        clearTimeout(s.autosaveTimer);
        s.autosaveTimer = window.setTimeout(() => { s.autosaveTimer = 0; saveProject(s).catch(() => {}); }, 1100);
    }
    async function saveProject(s) {
        if (s.timelineDragging) return false;
        if (!s.project || !s.projectId || !s.dirty) return true;
        if (s.readonly) { showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return false; }
        if (T().validTimeline && !T().validTimeline(s.project)) {
            showNotice(s, 'invalidTiming', 'That edit would create invalid timing or an overlap.', true);
            return false;
        }
        clearTimeout(s.autosaveTimer);
        if (s.savePromise) return s.savePromise;
        s.saving = true; s.saveError = ''; s.saveGeneration = (s.saveGeneration || 0) + 1; renderToolbar(s);
        const revision = s.revision, projectId = s.projectId, epoch = s.projectEpoch;
        const token = {};
        s.saveToken = token;
        let requestBody = canonicalProject(s.project);
        s.savePromise = (async () => {
            try {
                let response;
                for (let attempt = 0; !response; attempt++) {
                    try {
                        response = await request(API + '/projects/' + encodeURIComponent(projectId), {
                            method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': s.etag }, body: JSON.stringify(requestBody)
                        });
                    } catch (error) {
                        // One retry: a stale ETag whose server copy differs only in its media (adoptServerMedia), or a
                        // media list that still names media removed in another window (forgetServerRemovedMedia).
                        const stale = error.status === 412 || error.message === 'file_conflict';
                        if (attempt > 0 || !(stale || mediaGone(error))) throw error;
                        if (!(await (stale ? adoptServerMedia(s, projectId, epoch) : forgetServerRemovedMedia(s, projectId, epoch)))) throw error;
                        requestBody = canonicalProject(s.project);
                    }
                }
                if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return true;
                s.etag = response.etag || s.etag;
                s.desktopPath = response.body.desktop_path || s.desktopPath;
                s.savedProject = requestBody;
                s.dirty = revision !== s.revision;
                if (!s.dirty) await clearDraft(s);
                return true;
            } catch (error) {
                // Media removed elsewhere that a clip still uses cannot be saved by retrying: like a conflict, autosave
                // pauses and the user chooses which version to keep.
                if (error.status === 412 || error.status === 428 || error.message === 'file_conflict' || mediaGone(error)) {
                    s.conflict = true; await showConflict(s);
                    return !s.dirty && !s.conflict;
                }
                s.saveError = error.message || 'save_failed'; showNotice(s, error.status === 403 ? 'readonly' : 'saveFailed', error.status === 403 ? 'Read-only mode prevents editing.' : 'Changes could not be saved. Check your connection and try again.', true);
                return false;
            } finally {
                if (s.saveToken === token) {
                    s.saveToken = null;
                    s.saving = false; s.savePromise = null;
                    // Also after another version or project was loaded meanwhile: its header must not keep saying "Saving".
                    if (!s.disposed) {
                        renderToolbar(s);
                        if (epoch === s.projectEpoch && projectId === s.projectId && s.dirty && !s.conflict && (!s.saveError || revision !== s.revision)) scheduleSave(s);
                    }
                }
            }
        })();
        return s.savePromise;
    }
    const mediaGone = error => !!error && error.status === 400 && error.message === 'project_asset_invalid';
    // The media a save may list: every media record of the project (GET .../media). It includes imports whose probe has
    // not finished, which the saved document does not list yet. Null when the list could not be read.
    async function serverMediaIds(s, projectId) {
        try {
            const response = await request(API + '/projects/' + encodeURIComponent(projectId) + '/media', { signal: s.abort.signal });
            const media = response.body && response.body.media;
            return Array.isArray(media) ? new Set(media.map(item => item && item.asset && item.asset.id).filter(Boolean)) : null;
        } catch (_) { return null; }
    }
    // A clip uses an asset as its media or, for a LUT, through a lut effect (2c).
    const clipsUse = (project, ids) => (project.tracks || []).some(track => (track.clips || []).some(clip => ids.has(clip.asset_id) || (Array.isArray(clip.effects) && clip.effects.some(entry => entry && entry.id === 'lut' && entry.params && ids.has(entry.params.lut)))));
    // Assets of a project (or history snapshot) that the server no longer has: media removed in another window.
    const removedIds = (project, serverIds) => new Set((project.assets || []).filter(asset => !serverIds.has(asset.id)).map(asset => asset.id));
    // Media removed elsewhere leaves the project when no clip uses it, and the undo and redo snapshots that do not use it
    // drop it too. A clip of removed media is a conflict the user resolves: nothing changes and the result is false.
    function dropRemovedMedia(s, project, serverIds, withHistory) {
        const gone = removedIds(project, serverIds);
        if (gone.size && clipsUse(project, gone)) return false;
        if (gone.size) project.assets = project.assets.filter(asset => !gone.has(asset.id));
        if (withHistory) {
            [s.history, s.redo].forEach(list => (list || []).forEach(snapshot => {
                const old = removedIds(snapshot, serverIds);
                if (old.size && !clipsUse(snapshot, old)) snapshot.assets = snapshot.assets.filter(asset => !old.has(asset.id));
            }));
        }
        return true;
    }
    // Removes assets, the clips that use them and the lut effects that use a removed LUT from a project snapshot.
    function stripAssets(project, ids) {
        project.assets = (project.assets || []).filter(asset => !ids.has(asset.id));
        (project.tracks || []).forEach(track => { track.clips = (track.clips || []).filter(clip => !ids.has(clip.asset_id)); });
        (project.tracks || []).forEach(track => track.clips.forEach(clip => {
            if (!Array.isArray(clip.effects)) return;
            clip.effects = clip.effects.filter(entry => !(entry && entry.id === 'lut' && entry.params && ids.has(entry.params.lut)));
            if (!clip.effects.length) delete clip.effects;
        }));
        T().repairTransitions(project);
        return project;
    }
    // Deleted media cannot come back: the project and its undo and redo snapshots drop it with its clips, so an undo
    // never restores a clip whose file is gone (the server would refuse to save it). A step that no longer changes
    // anything leaves the history. Returns whether the project itself changed.
    function forgetMedia(s, ids) {
        if (!ids.size || !s.project) return false;
        const key = project => JSON.stringify(canonicalProject(project));
        const before = key(s.project);
        stripAssets(s.project, ids);
        if (s.selectedClipId && !T().clipFor(s.project, s.selectedClipId)) s.selectedClipId = '';
        dropEffectKeySelection(s);
        s.textBefore = null;
        const dedupe = list => {
            let neighbour = key(s.project);
            for (let i = list.length - 1; i >= 0; i--) {
                const current = key(list[i]);
                if (current === neighbour) list.splice(i, 1); else neighbour = current;
            }
            return list;
        };
        s.history = dedupe(s.history.map(snapshot => stripAssets(snapshot, ids)));
        s.redo = dedupe(s.redo.map(snapshot => stripAssets(snapshot, ids)));
        return key(s.project) !== before;
    }
    // A save named media that is gone (400 project_asset_invalid). True when unused removed media left the project, so
    // the save can be retried once; false when a clip still uses it or the media list is unavailable.
    async function forgetServerRemovedMedia(s, projectId, epoch) {
        const serverIds = await serverMediaIds(s, projectId);
        if (!serverIds || s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
        const before = s.project.assets.length;
        return dropRemovedMedia(s, s.project, serverIds, true) && s.project.assets.length < before;
    }
    // Imports change the server copy (new or probed assets) and its ETag. When the server copy differs from
    // our last save only in its media list, adopt that list and the observed ETag; anything else is a conflict.
    // Media removed in another window leaves the local copy when no clip uses it; a clip that still does is a conflict.
    async function adoptServerMedia(s, projectId, epoch) {
        if (!s.savedProject) return false;
        const fresh = await request(API + '/projects/' + encodeURIComponent(projectId), { signal: s.abort.signal });
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId || !fresh.etag) return false;
        const next = hydrateProject(s, fresh.body.project || fresh.body);
        const content = project => { const canonical = canonicalProject(project); canonical.assets = []; return JSON.stringify(canonical); };
        if (content(next) !== content(s.savedProject)) return false;
        const serverIds = await serverMediaIds(s, projectId);
        if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
        if (serverIds) {
            next.assets.forEach(asset => serverIds.add(asset.id));
            if (!dropRemovedMedia(s, s.project, serverIds, true)) return false;
        }
        const known = new Map((s.project.assets || []).map(asset => [asset.id, asset]));
        // The server counts frames at its saved rate; the local project may already be at a new, unsaved one.
        next.assets.forEach(asset => { const local = known.get(asset.id); if (local) Object.assign(local, keepOwnedAssetFields(local, assetAtProjectRate(asset, s.project))); });
        s.project.assets = (s.project.assets || []).concat(next.assets.filter(asset => !known.has(asset.id)).map(asset => assetAtProjectRate(asset, s.project)));
        s.savedProject.assets = next.assets.map(({ media_url, ...asset }) => asset);
        s.etag = fresh.etag;
        return true;
    }
    async function showConflict(s) {
        if (s.conflictPromise) return s.conflictPromise;
        s.conflictPromise = (async () => {
            const host = s.q('[data-conflict-host]');
            if (!host) return;
            const epoch = s.projectEpoch, projectId = s.projectId, previousFocus = document.activeElement;
            host.innerHTML = `<div class="vs-modal-backdrop"><section class="vs-modal" role="dialog" aria-modal="true" aria-labelledby="vs-conflict-title-${esc(s, s.id)}"><span class="vs-modal-icon">${icon('alert', 22)}</span><h2 id="vs-conflict-title-${esc(s, s.id)}">${esc(s, tr(s, 'conflictTitle', 'This project changed elsewhere'))}</h2><p>${esc(s, tr(s, 'conflictCopy', 'Choose which version to keep before continuing.'))}</p><div class="vs-modal-actions vs-modal-actions-stack"><button type="button" data-conflict="reload">${esc(s, tr(s, 'reloadServer', 'Load server version'))}</button><button type="button" data-conflict="replace">${esc(s, tr(s, 'replaceServer', 'Replace the latest version'))}</button><button type="button" class="vs-primary" data-conflict="keep">${esc(s, tr(s, 'keepEditing', 'Keep editing'))}</button></div></section></div>`;
            host.querySelector('[data-conflict="keep"]')?.focus({ preventScroll: true });
            if (P.renderToolbar) renderToolbar(s);
            const choice = await new Promise(resolve => {
                const signal = s.abort && s.abort.signal;
                const cleanup = () => {
                    host.removeEventListener('click', handler);
                    if (signal) signal.removeEventListener('abort', onAbort);
                };
                const handler = event => {
                    const button = event.target.closest('[data-conflict]'); if (!button) return;
                    cleanup(); host.replaceChildren(); resolve(button.dataset.conflict);
                };
                const onAbort = () => { cleanup(); host.replaceChildren(); resolve(''); };
                host.addEventListener('click', handler);
                if (signal && signal.aborted) { onAbort(); return; }
                if (signal) signal.addEventListener('abort', onAbort, { once: true });
            });
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId || !choice) return;
            s.conflict = choice === 'keep';
            if (choice === 'reload') {
                // The local version is given up, so its draft is too: reopening must not offer it again.
                await clearDraft(s);
                try { await loadProject(s, projectId); clearNotice(s); }
                catch (_) { showNotice(s, 'loadFailed', 'Could not load the current server version.', true); }
            } else if (choice === 'replace') {
                try {
                    const fresh = await request(API + '/projects/' + encodeURIComponent(projectId), { signal: s.abort.signal });
                    // Media deleted elsewhere cannot be part of the replacement: it leaves this version (and its undo
                    // history) with the clips that use it, as it did in the window that removed it.
                    const serverIds = await serverMediaIds(s, projectId);
                    if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
                    const gone = serverIds ? removedIds(s.project, serverIds) : new Set();
                    const droppedClips = gone.size > 0 && clipsUse(s.project, gone);
                    forgetMedia(s, gone);
                    const local = canonicalProject(s.project), revision = s.revision;
                    const replaced = await request(API + '/projects/' + encodeURIComponent(projectId), { method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': fresh.etag }, body: JSON.stringify(local) });
                    if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
                    s.etag = replaced.etag || fresh.etag;
                    s.savedProject = local;
                    s.dirty = revision !== s.revision;
                    if (!s.dirty) await clearDraft(s);
                    if (gone.size) renderUI(s); else renderToolbar(s);
                    if (droppedClips) showNotice(s, 'conflictMediaDropped', 'Media deleted in another window was left out, with the clips that used it.', false);
                    else clearNotice(s);
                } catch (_) {
                    if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
                    s.conflict = true; showNotice(s, 'conflictAgain', 'The project changed again. Review the conflict and try again.', true);
                }
            } else renderToolbar(s);
            if (!s.disposed && epoch === s.projectEpoch && projectId === s.projectId) {
                if (previousFocus && typeof previousFocus.focus === 'function' && s.app && s.app.contains(previousFocus)) previousFocus.focus();
                else if (s.app && typeof s.app.focus === 'function') s.app.focus();
            }
        })().finally(() => { s.conflictPromise = null; });
        return s.conflictPromise;
    }
    async function saveUntilClean(s) {
        const projectId = s.projectId, epoch = s.projectEpoch;
        while (s.dirty && !s.disposed && !s.conflict) {
            if (s.timelineDragging || projectId !== s.projectId || epoch !== s.projectEpoch) return false;
            if (!(await saveProject(s))) return false;
        }
        return !s.dirty && !s.conflict && !s.disposed && projectId === s.projectId && epoch === s.projectEpoch;
    }
    function draftKey(s) { return 'video-studio-draft:' + s.projectId; }
    function persistDraft(s) {
        if (!s.projectId || !s.project) return;
        const data = JSON.stringify({ saved_at: Date.now(), project: canonicalProject(s.project) });
        if (data.length > 900 * 1024) return;
        try { localStorage.setItem(draftKey(s), data); } catch (_) { /* project remains in memory and server autosave continues */ }
    }
    // Returns true when the recovered draft uses media that was removed since it was written: s.conflict is set then,
    // and the caller opens the conflict choices once the project is shown.
    async function recoverDraft(s, expectedProjectId, expectedEpoch) {
        const projectId = expectedProjectId || s.projectId;
        const epoch = expectedEpoch == null ? s.projectEpoch : expectedEpoch;
        if (s.readonly) return false;
        let raw;
        try { raw = localStorage.getItem('video-studio-draft:' + projectId); } catch (_) { return false; }
        if (!raw) return false;
        try {
            const draft = JSON.parse(raw);
            if (!draft || !draft.project || Date.now() - Number(draft.saved_at || 0) >= 7 * 86400000) {
                try { localStorage.removeItem('video-studio-draft:' + projectId); } catch (_) {}
                return false;
            }
            const shouldRecover = await s.ctx.confirmDialog(tr(s, 'recoverTitle', 'Recover local draft?'), tr(s, 'recoverCopy', 'A recent local draft is available. Restore it over the saved project?'), tr(s, 'restoreVersion', 'Restore'));
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            if (!shouldRecover) {
                try { localStorage.removeItem('video-studio-draft:' + projectId); } catch (_) {}
                return false;
            }
            const saved = clone(s.project), recovered = hydrateProject(s, draft.project);
            // Refresh server-probed metadata onto recovered assets, and keep any newer server assets.
            const savedById = new Map(saved.assets.map(asset => [asset.id, asset]));
            recovered.assets.forEach(asset => {
                const srv = savedById.get(asset.id);
                if (!srv) return;
                const rated = assetAtProjectRate(srv, recovered);
                ['kind', 'media_url', 'proxy_url', 'poster_url', 'width', 'height', 'has_audio', 'lut_size', 'size_bytes'].forEach(field => {
                    if (srv[field] !== undefined) asset[field] = srv[field];
                });
                if (rated.duration_frames > 0) asset.duration_frames = rated.duration_frames;
            });
            const known = new Set(recovered.assets.map(asset => asset.id));
            recovered.assets = recovered.assets.concat(saved.assets.filter(asset => !known.has(asset.id)).map(asset => assetAtProjectRate(asset, recovered)));
            // It may also have lost media the draft lists (removed in another window): unused, it leaves the draft;
            // used by a clip, the draft is kept as it is and the conflict is surfaced.
            const serverIds = await serverMediaIds(s, projectId);
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            if (serverIds) saved.assets.forEach(asset => serverIds.add(asset.id));
            const usesRemoved = !!serverIds && !dropRemovedMedia(s, recovered, serverIds, false);
            s.project = recovered; s.dirty = true; s.history = [saved]; s.redo = [];
            if (usesRemoved) s.conflict = true;
            // A draft title whose words or style differ from the saved copy still shows the saved PNG.
            recovered.tracks.forEach(track => track.clips.forEach(clip => {
                const previous = clip.text && T().clipFor(saved, clip.id);
                if (previous && previous.clip.asset_id === clip.asset_id && (previous.clip.text !== clip.text || P.textStyleKey(previous.clip.text_style || {}) !== P.textStyleKey(clip.text_style || {}))) P.markTextStale(s, clip.id);
            }));
            if (!usesRemoved) scheduleSave(s);
            return usesRemoved;
        } catch (_) { /* malformed recovery data is ignored */ }
        return false;
    }
    async function clearDraft(s) { try { localStorage.removeItem(draftKey(s)); } catch (_) {} }
    function selectedClip(s) { return s.project ? T().clipFor(s.project, s.selectedClipId) : null; }

    Object.assign(P, { uiLocale, assetDisplayName, plainName, API, MAX_CLIPS, CANVASES, READ_ONLY_SAFE, TERMINAL, PREF_TIMELINE, PREF_SNAP, PREF_QUALITY, PREF_MEDIA_VIEW, PREF_MEDIA_SORT, PREF_PREVIEW_ENGINE, LABEL_COLORS, PREF_MAGNETIC, PREF_VIEW, dispatch, notify, slot, refuse, clone, clamp, idempotencyKey, T, I, tr, trCount, esc, icon, readPref, writePref, previewEngine, previewEffectCap, maxFrames, rateOf, request, canonicalProject, hydrateProject, assetAtProjectRate, keepOwnedAssetFields, trackName, makeTrack, defaultTracks, defaultProject, showNotice, clearNotice, projectDuration, snapshot, recordChange, mutate, dropEffectKeySelection, undo, totalClipCount, nextStart, addTrackTo, freeStart, scheduleSave, queueAutosave, saveProject, showConflict, saveUntilClean, draftKey, persistDraft, recoverDraft, clearDraft, selectedClip, flushTextBefore, normalizeTextStyle, adoptServerMedia, forgetServerRemovedMedia, serverMediaIds, stripAssets, forgetMedia });
})();
