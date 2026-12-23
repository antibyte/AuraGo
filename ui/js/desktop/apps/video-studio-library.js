(function () {
    'use strict';

    // Library: rail and panels, the media tiles (folders, grid and list, sorting, pictures), uploads and file drops, and the
    // AI panel. The bin's actions (menus, dialogs, keys, skimming, drops) live in video-studio-mediabin.js.
    const P = window.VideoStudioParts;
    const { API, PREF_MEDIA_VIEW, PREF_MEDIA_SORT } = P;
    const T = (...args) => P.T(...args);
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const idempotencyKey = (...args) => P.idempotencyKey(...args);
    const pollJob = (...args) => P.pollJob(...args);
    const refreshProject = (...args) => P.refreshProject(...args);
    const renderInspector = (...args) => P.renderInspector(...args);
    const renderJobs = (...args) => P.renderJobs(...args);
    const request = (...args) => P.request(...args);
    const selectedClip = (...args) => P.selectedClip(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const trCount = (...args) => P.trCount(...args);
    const F = () => window.VideoStudioFolders;
    const M = () => window.VideoStudioMedia;

    // List columns of the media bin; every column sorts both views (aurago.videoStudio.mediaSort = 'name:asc' style).
    // 'added' (the order of import) has no column, only an entry in the sort menu.
    const SORT_KEYS = ['name', 'duration', 'resolution', 'frame_rate', 'codec', 'size', 'usage'];
    const LIST_COLUMNS = SORT_KEYS;
    const COLUMN_KEYS = { name: 'colName', duration: 'colDuration', resolution: 'colResolution', frame_rate: 'colFrameRate', codec: 'colCodec', size: 'colSize', usage: 'colUsage' };
    const COLUMN_FALLBACKS = { name: 'Name', duration: 'Duration', resolution: 'Resolution', frame_rate: 'Frame rate', codec: 'Codec', size: 'Size', usage: 'Used' };
    // Waveform columns of an audio tile, and the most a LUT file may weigh to be read for its tile.
    const FIRST_ITEMS = 120, WAVE_STEPS = 72, LUT_READ_MAX = 8 * 1024 * 1024;

    // Per window: which tiles were in view, their drawn pictures, the scroll place of each folder, the AI form's values.
    const views = new WeakMap();
    function viewOf(s) {
        let view = views.get(s);
        if (!view) { view = { seen: new Set(), art: new Map(), broken: new Set(), scroll: new Map(), rove: '', ai: { prompt: '', ratio: '', seconds: 0 } }; views.set(s, view); }
        return view;
    }

    const head = (title, more) => `<div class="vs-panel-head">${title}${more || ''}</div>`;

    // The library column; the layout (video-studio-layout.js) wraps it.
    function libraryMarkup(s, label) {
        const viewId = esc(s, s.id);
        const tab = (name, iconName, key, fallback) => `<button type="button" role="tab" data-tab="${name}" aria-selected="${name === 'media'}" aria-controls="vs-panel-${viewId}-${name === 'transitions' ? 'effects' : name}" id="vs-tab-${viewId}-${name}" ${name === 'media' ? '' : 'tabindex="-1"'}>${icon(iconName, 20)}<span>${label(key, fallback)}</span></button>`;
        const panel = (name, extra) => `class="vs-tab-panel vs-lib-panel${extra || ''}" role="tabpanel" id="vs-panel-${viewId}-${name}" aria-labelledby="vs-tab-${viewId}-${name}"${name === 'media' ? '' : ' hidden'}`;
        const menu = (action, iconName, key, fallback) => `<button type="button" class="vs-icon-button" data-action="${action}" aria-haspopup="menu" aria-expanded="false" aria-label="${label(key, fallback)}" data-tip="${label(key, fallback)}">${icon(iconName, 18)}</button>`;
        const foot = (action, iconName, key, fallback) => `<button type="button" class="vs-icon-button is-dense is-quiet" data-action="${action}" aria-label="${label(key, fallback)}" data-tip="${label(key, fallback)}">${icon(iconName, 18)}</button>`;
        const line = (kind, key, fallback) => `<b class="is-${kind}">${label(key, fallback)}</b>`;
        const demos = {
            title: line('big', 'preset_title', 'Title'), subtitle: line('sub', 'preset_subtitle', 'Subtitle'),
            lower: line('name', 'titleSampleName', 'Your name') + line('role', 'titleSampleRole', 'Role'),
            credits: line('role', 'titleSampleDirector', 'Director') + line('name', 'titleSampleName', 'Your name') + line('role', 'titleSampleMusic', 'Music') + line('name', 'titleSampleBand', 'Northwind')
        };
        const presets = Object.keys(P.TITLE_PRESETS).map(name => `<button type="button" class="vs-tile vs-preset" data-action="add-title" data-preset="${name}" data-tip="${label('presetHint_' + name, '')}"><span class="vs-tile-pic vs-title-pic is-${name}" aria-hidden="true"><img data-title-picture alt="" draggable="false" hidden><span>${demos[name] || demos.title}</span></span><span class="vs-tile-name">${label('preset_' + name, name)}</span></button>`).join('');
        return `<div class="vs-sheet-head"><strong data-sheet-title>${label('media', 'Media')}</strong><button type="button" class="vs-icon-button" data-action="close-sheet" aria-label="${label('close', 'Close')}">${icon('close', 20)}</button></div>
  <div class="vs-tabs vs-rail" role="tablist" aria-orientation="vertical" aria-label="${label('library', 'Library')}">${tab('media', 'film', 'media', 'Media')}${tab('text', 'text', 'titlesTab', 'Titles')}${tab('stickers', 'sticker', 'stickersTab', 'Stickers')}${tab('effects', 'effects', 'effectsTab', 'Effects')}${tab('transitions', 'transitions', 'transitionsTab', 'Transitions')}${tab('ai', 'sparkle', 'aiTab', 'AI')}</div>
  <div class="vs-panel">
  <div data-panel="media" ${panel('media', ' vs-media-panel')}>
   ${head(`<h2>${label('media', 'Media')}</h2>`, `<div class="vs-import"><button type="button" class="vs-button has-menu is-dense" data-action="import-menu" aria-haspopup="menu" aria-expanded="false" aria-label="${label('import', 'Import')}">${icon('import', 16)}<span>${label('import', 'Import')}</span>${icon('chevronDown', 14)}</button><input type="file" data-file-input accept="video/*,audio/*,image/png,image/jpeg,image/webp,image/gif,.cube" multiple hidden data-vd-picker="video-studio" data-vd-picker-path="Videos"></div>`)}
   <div class="vs-panel-search"><label class="vs-search">${icon('search', 16)}<input type="search" data-search placeholder="${label('search', 'Search')}" aria-label="${label('searchMedia', 'Search media')}"></label>${menu('media-filter', 'filter', 'filterByKind', 'Filter by kind')}${menu('media-sort', 'sort', 'viewAndSort', 'View and sorting')}</div>
   <div class="vs-crumbs" data-media-bar></div>
   <div class="vs-panel-scroll" data-media-scroll><div class="vs-tiles vs-bin" data-assets data-view="grid"></div>
    <div class="vs-bin-foot" data-media-foot hidden><span data-asset-count></span>${foot('new-folder', 'folderNew', 'newFolder', 'New folder')}${foot('remove-unused', 'trash', 'removeUnused', 'Remove unused media')}</div></div>
   <div data-media-batch-host></div>
  </div>
  <div data-panel="text" ${panel('text')}>${head(`<h2>${label('titlesTab', 'Titles')}</h2>`)}<div class="vs-panel-scroll"><div class="vs-tiles is-choice is-titles">${presets}</div><p class="vs-note">${label('titleNote', 'A click puts the title at the playhead on a free track.')}</p></div></div>
  <div data-panel="stickers" ${panel('stickers', ' vs-stickers-panel')}>${head(`<h2>${label('stickersTab', 'Stickers')}</h2>`)}<div class="vs-sticker-host" data-sticker-library></div></div>
  <div data-panel="effects" ${panel('effects', ' vs-effects-panel')}>${head(`<h2 data-effects-title>${label('effectsTab', 'Effects')}</h2>`)}<div data-effects-library></div></div>
  <div data-panel="ai" ${panel('ai')}>${head(`<h2>${label('aiTab', 'AI')}</h2>`)}<div class="vs-panel-scroll" data-ai-panel></div></div>
  </div>`;
    }
    // Multipart uploads go through XHR so the media bin can show upload progress.
    function upload(s, url, form, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            s.xhrs.add(xhr);
            xhr.open('POST', url);
            xhr.withCredentials = true;
            xhr.setRequestHeader('Idempotency-Key', idempotencyKey());
            xhr.responseType = 'text';
            xhr.upload.onprogress = event => { if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total); };
            const finish = () => s.xhrs.delete(xhr);
            xhr.onerror = () => { finish(); reject(Object.assign(new Error('request_failed'), { status: 0 })); };
            xhr.onabort = () => { finish(); reject(Object.assign(new Error('aborted'), { status: 0 })); };
            xhr.onload = () => {
                finish();
                let body = {};
                try { body = JSON.parse(xhr.responseText || '{}'); } catch (_) { body = {}; }
                if (xhr.status >= 200 && xhr.status < 300) resolve({ body, etag: xhr.getResponseHeader('ETag') || '' });
                else reject(Object.assign(new Error(body.code || body.error || 'request_failed'), { status: xhr.status, body }));
            };
            xhr.send(form);
        });
    }
    function renderPreviewEmpty(s) {
        const el = s.q('[data-preview-empty]');
        if (!el || !s.project) return;
        const hasClips = s.project.tracks.some(track => track.clips.length);
        el.hidden = hasClips;
        if (hasClips) return;
        const hasMedia = s.project.assets.some(asset => !window.VideoStudioMedia.isArtwork(asset));
        el.innerHTML = `<span class="vs-preview-empty-icon">${icon(hasMedia ? 'layers' : 'upload', 26)}</span><strong>${esc(s, hasMedia ? tr(s, 'previewEmpty', 'Your edit takes shape here') : tr(s, 'previewImportTitle', 'Start with your media'))}</strong><small>${esc(s, hasMedia ? tr(s, 'previewPlaceHint', 'Drag media onto the timeline or press + on a clip in the library.') : tr(s, 'previewImportHint', 'Drop videos, music or pictures here, or upload them from the library.'))}</small>`;
    }
    function assetKindLabel(s, asset) {
        if (!asset.kind) return tr(s, 'preparing', 'Preparing…');
        if (asset.kind === 'lut') return tr(s, 'assetLUT', 'LUT');
        return tr(s, asset.kind === 'video' ? 'assetVideo' : asset.kind === 'audio' ? 'assetAudio' : 'assetImage', asset.kind === 'video' ? 'Video' : asset.kind === 'audio' ? 'Audio' : 'Image');
    }
    // The kinds the filter offers. LUTs only while the project has some; a LUT filter without LUTs falls back to all.
    function mediaKinds(s) {
        const kinds = [['all', 'filterAllMedia', 'All media', 'film'], ['video', 'filterVideos', 'Videos', 'video'], ['audio', 'assetAudio', 'Audio', 'audio'], ['image', 'filterImages', 'Images', 'image']];
        if (s.project && s.project.assets.some(asset => asset.kind === 'lut')) kinds.push(['lut', 'filterLUTs', 'LUTs', 'lut']);
        return kinds;
    }
    function renderFilters(s) {
        const kinds = mediaKinds(s);
        if (!kinds.some(kind => kind[0] === s.filter)) s.filter = 'all';
        const button = s.q('[data-action="media-filter"]');
        if (!button) return;
        const active = kinds.find(kind => kind[0] === s.filter), base = tr(s, 'filterByKind', 'Filter by kind');
        const name = s.filter === 'all' ? base : base + ': ' + tr(s, active[1], active[2]);
        button.classList.toggle('is-filtered', s.filter !== 'all');
        if (button.dataset.tip !== name) { button.dataset.tip = name; button.setAttribute('aria-label', name); }
    }
    // Server poster of a visual asset; the client thumbnail, once ready, takes precedence (see thumbFor).
    function posterURL(s, asset) {
        if (!asset || !asset.kind || !asset.has_poster || !s.projectId) return '';
        return API + '/projects/' + encodeURIComponent(s.projectId) + '/media/' + encodeURIComponent(asset.id) + '/poster.jpg';
    }
    function thumbFor(s, asset) { return s.media.poster(asset) || posterURL(s, asset); }
    // One formatter per language and precision: a list asks for hundreds of numbers.
    const formats = new Map();
    function decimal(value, locale, digits) {
        const key = locale + digits;
        if (!formats.has(key)) formats.set(key, new Intl.NumberFormat(locale, { maximumFractionDigits: digits }));
        return formats.get(key).format(value);
    }
    function formatBytes(bytes, locale) {
        const units = ['B', 'KB', 'MB', 'GB'];
        let size = Number(bytes) || 0, index = 0;
        if (size <= 0) return '';
        while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
        return decimal(size, locale || 'en', index ? 1 : 0) + ' ' + units[index];
    }
    function frameRateLabel(asset) {
        const [num, den] = String(asset.source_fps || '').split('/').map(Number);
        return num > 0 && den > 0 ? decimal(num / den, P.uiLocale(), 2) : '';
    }
    // A LUT shows its grid (17³); pictures their size.
    function resolutionLabel(asset) {
        if (asset.kind === 'lut') return asset.lut_size ? asset.lut_size + '³' : '';
        return asset.width && asset.height ? asset.width + '×' + asset.height : '';
    }
    function readMediaPrefs() {
        const [key, dir] = String(P.readPref(PREF_MEDIA_SORT) || '').split(':');
        return { mediaView: P.readPref(PREF_MEDIA_VIEW) === 'list' ? 'list' : 'grid', mediaSort: key === 'added' || SORT_KEYS.includes(key) ? key : 'name', mediaSortDir: dir === 'desc' ? 'desc' : 'asc' };
    }
    function writeMediaPrefs(s) {
        P.writePref(PREF_MEDIA_VIEW, s.mediaView === 'list' ? 'list' : 'grid');
        P.writePref(PREF_MEDIA_SORT, s.mediaSort + ':' + (s.mediaSortDir === 'desc' ? 'desc' : 'asc'));
    }
    // A selector that finds the focused control again after its host was redrawn ('' when there is none).
    function focusSelector(active) {
        if (!active || !active.dataset) return '';
        if (active.dataset.placeAsset) return `[data-place-asset="${CSS.escape(active.dataset.placeAsset)}"]`;
        if (active.dataset.openSource) return `[data-open-source="${CSS.escape(active.dataset.openSource)}"]`;
        if (active.dataset.assetId) return `[data-asset-id="${CSS.escape(active.dataset.assetId)}"]`;
        if (active.dataset.folder !== undefined) return `[data-folder="${CSS.escape(active.dataset.folder)}"]`;
        if (active.dataset.mediaSort) return `[data-media-sort="${CSS.escape(active.dataset.mediaSort)}"]`;
        if (active.dataset.view) return `[data-view="${CSS.escape(active.dataset.view)}"]`;
        if (active.dataset.action) return `[data-action="${CSS.escape(active.dataset.action)}"]`;
        return '';
    }
    // Draws only when something changed, so that hover and focus stay.
    function redraw(host, markup) {
        if (host._vsMarkup === markup) return;
        const focus = focusSelector(host.contains(document.activeElement) ? document.activeElement : null);
        host._vsMarkup = markup;
        host.innerHTML = markup;
        if (focus) host.querySelector(focus)?.focus({ preventScroll: true });
    }
    // Brings an element to new markup in place: a button stays the same element, so a press that is under way still counts.
    // The skimming layers are not part of the markup and stay.
    const SKIM_LAYERS = '.vs-skim-picture, .vs-skim-wash, .vs-tile-skim';
    function refresh(el, next) {
        Array.from(el.attributes).forEach(({ name }) => { if (!next.hasAttribute(name)) el.removeAttribute(name); });
        Array.from(next.attributes).forEach(({ name, value }) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); });
        delete el._vsArt;
        const nodes = Array.from(el.childNodes), layer = nodes.find(node => node.matches && node.matches(SKIM_LAYERS)) || null, own = nodes.filter(node => !node.matches || !node.matches(SKIM_LAYERS)), made = Array.from(next.childNodes);
        made.forEach((node, index) => {
            const was = own[index];
            if (!was) el.insertBefore(node, layer);
            else if (!was.isEqualNode(node)) { if (sameKind(was, node)) refresh(was, node); else was.replaceWith(node); }
        });
        own.slice(made.length).forEach(node => node.remove());
    }
    function sameKind(was, node) { return was instanceof HTMLElement && was.nodeName === node.nodeName && was.classList[0] === node.classList[0] && was.getAttribute('src') === node.getAttribute('src'); }
    // Brings the children of host to the list [{ key, sig, html() }]: a child with the same key stays the same element, with
    // its picture, hover and focus. Returns how many are new or changed.
    function patch(host, items) {
        const old = host._vsItems || new Map(), next = new Map(), active = host.contains(document.activeElement) ? document.activeElement : null, focus = focusSelector(active);
        const fresh = items.filter(item => { const was = old.get(item.key); return !was || was.sig !== item.sig || was.el.parentNode !== host; });
        if (fresh.length) {
            const holder = document.createElement('template');
            holder.innerHTML = fresh.map(item => item.html()).join('');
            const made = Array.from(holder.content.children);
            fresh.forEach((item, index) => {
                const was = old.get(item.key);
                item.el = made[index];
                if (was && was.el.parentNode === host && sameKind(was.el, item.el)) { refresh(was.el, item.el); item.el = was.el; }
            });
        }
        items.forEach(item => next.set(item.key, { sig: item.sig, el: item.el || old.get(item.key).el }));
        const keep = new Set(Array.from(next.values(), entry => entry.el));
        Array.from(host.children).forEach(el => { if (!keep.has(el)) el.remove(); });
        let at = host.firstElementChild;
        next.forEach(({ el }) => { if (el === at) at = at.nextElementSibling; else host.insertBefore(el, at); });
        host._vsItems = next;
        if (active && document.activeElement !== active) (active.isConnected ? active : focus && host.querySelector(focus))?.focus({ preventScroll: true });
        return fresh.length;
    }
    function countLabel(s, count) { return trCount(s, 'assetCount', count, '1 item', '{{count}} items'); }
    function searchText(s) { return (s.q('[data-search]')?.value || '').trim().toLowerCase(); }
    // Below the search: the path of the open folder. At the panel's bottom edge: the bar for several selected items.
    function renderMediaBar(s) {
        const host = s.q('[data-media-bar]');
        if (host) {
            const trail = s.project && s.mediaFolder && !searchText(s) ? s.mediaFolder.split('/') : [], root = tr(s, 'mediaFolderRoot', 'Media');
            const crumbs = trail.map((name, index) => `${icon('chevronRight', 14)}<button type="button" data-folder="${esc(s, trail.slice(0, index + 1).join('/'))}" ${index === trail.length - 1 ? 'aria-current="page"' : ''}>${esc(s, name)}</button>`).join('');
            redraw(host, trail.length ? `<nav class="vs-breadcrumb" aria-label="${esc(s, root)}"><button type="button" data-folder="">${esc(s, root)}</button>${crumbs}</nav>` : '');
        }
        const batch = s.q('[data-media-batch-host]');
        if (!batch) return;
        const ids = s.project && s.selectedAssets instanceof Set ? Array.from(s.selectedAssets).filter(id => s.project.assets.some(asset => asset.id === id)) : [];
        const button = (action, iconName, key, fallback, always) => `<button type="button" class="vs-icon-button is-dense" data-action="${action}" aria-label="${esc(s, tr(s, key, fallback))}" data-tip="${esc(s, tr(s, key, fallback))}"${s.readonly && !always ? ' disabled' : ''}>${icon(iconName, 18)}</button>`;
        const count = trCount(s, 'mediaSelectedCount', ids.length, '1 selected', '{{count}} selected');
        redraw(batch, ids.length < 2 ? '' : `<div class="vs-media-batch" data-media-batch role="toolbar" aria-label="${esc(s, count)}"><span><b>${esc(s, count)}</b><i aria-hidden="true">${ids.length}</i></span>${button('media-batch-add', 'plus', 'addToTimeline', 'Add at the playhead')}${button('media-batch-move', 'folder', 'moveToFolder', 'Move to folder…')}${button('media-batch-remove', 'trash', 'removeMedia', 'Remove media…')}${button('media-batch-clear', 'close', 'clearSelection', 'Clear the selection', true)}</div>`);
    }

    /* ---- tiles and rows */
    // A ring that fills with --p (0 to 1), or turns while the end is not known.
    const ring = state => `<span class="vs-tile-ring${state ? ' is-' + state : ''}" aria-hidden="true"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15"/><circle cx="18" cy="18" r="15" pathLength="100"/></svg></span>`;
    const stageOf = item => (item.failed ? 'failed' : item.progress > 0 && item.progress < 1 ? '' : 'turning');
    const uploadSignature = (item, list) => [list ? 'l' : 'g', item.failed ? 1 : 0, item.preview || '', item.name].join('|');
    // In the list view an upload is a table row: the progress picture is decoration, name and state are its cells.
    function uploadCard(s, key, item, list) {
        const tag = list ? 'div' : 'article', name = esc(s, item.name);
        return `<${tag} class="vs-asset vs-tile is-uploading${item.failed ? ' is-failed' : ''}"${list ? ' role="row"' : ''} data-upload-key="${esc(s, key)}" style="--p:${item.progress.toFixed(3)}"><span class="vs-tile-pic vs-asset-thumb"${list ? ' aria-hidden="true"' : ''}>${item.preview ? `<img class="vs-tile-img" src="${esc(s, item.preview)}" alt="" draggable="false">` : ''}${item.failed ? icon('alert', 22) : ring(stageOf(item))}</span><span class="vs-tile-name vs-asset-name"${list ? ' role="cell"' : ''} data-tip="${name}">${esc(s, baseName(item.name))}</span><small class="vs-upload-state vs-asset-meta"${list ? ' role="cell"' : ''}>${esc(s, uploadLabel(s, item))}</small></${tag}>`;
    }
    function folderButton(s, path, count) {
        const name = esc(s, F().nameOf(path));
        return `<button type="button" class="vs-folder-row" data-folder="${esc(s, path)}" aria-label="${name}, ${esc(s, countLabel(s, count))}">${icon('folder', 18)}<span class="vs-folder-name">${name}</span><small>${count}</small></button>`;
    }
    // Next to each other at the end of the picture: watch it in the source monitor, put it on the timeline.
    function tileTools(s, asset, ready) {
        const name = esc(s, asset.name), open = esc(s, tr(s, 'openInSource', 'Open in source monitor'));
        // A LUT goes onto the selected clip as a lut effect (2c); other media lands at the playhead.
        const add = esc(s, asset.kind === 'lut' ? tr(s, 'lutApplyToClip', 'Apply to the selected clip') : tr(s, 'addToTimeline', 'Add at the playhead'));
        const source = ready && asset.kind !== 'lut' ? `<button type="button" class="vs-tile-open" data-open-source="${esc(s, asset.id)}" tabindex="-1" aria-label="${open}: ${name}" data-tip="${open}">${icon('view', 14)}</button>` : '';
        return `<span class="vs-tile-tools">${source}<button type="button" class="vs-tile-add vs-asset-add" data-place-asset="${esc(s, asset.id)}" tabindex="-1" aria-label="${add}: ${name}" data-tip="${add}" ${s.readonly || !ready ? 'disabled' : ''}>${icon('plus', 14)}</button></span>`;
    }
    function kindIconOf(asset) { return asset.kind === 'video' ? 'video' : asset.kind === 'audio' ? 'audio' : asset.kind === 'image' ? 'image' : asset.kind === 'lut' ? 'lut' : 'spinner'; }
    function durationLabel(s, asset) { return asset.kind === 'video' || asset.kind === 'audio' ? T().shortClock(asset.duration_frames || 0, s.project) : ''; }
    // The preview proxy of a video (2a): queued, preparing, ready or failed; nothing until one was requested. A finished one
    // needs no attention, so only assistive technology hears of it (CSS).
    const PROXY_BADGES = { queued: ['proxyQueued', 'Preview proxy queued', 'clock'], running: ['proxyPreparing', 'Preparing preview proxy…', 'spinner'], ready: ['proxyReady', 'Preview proxy ready', 'check'], failed: ['proxyFailed', 'Preview proxy failed; the original plays', 'alert'] };
    function proxyBadge(s, state) {
        const badge = PROXY_BADGES[state];
        if (!badge) return '';
        const label = tr(s, badge[0], badge[1]);
        return `<span class="vs-proxy-badge" data-proxy-state="${state}" role="img" data-tip="${esc(s, label)}" aria-label="${esc(s, label)}">${state === 'ready' ? '' : icon(badge[2], 12, 'vs-icon' + (state === 'running' ? ' vs-spin' : ''))}</span>`;
    }
    // The resting picture: the server's poster, else the first frame read in the browser.
    function tilePicture(s, asset) {
        if (!asset.kind || asset.kind === 'audio' || asset.kind === 'lut') return '';
        return (viewOf(s).broken.has(asset.id) ? '' : posterURL(s, asset)) || s.media.poster(asset);
    }
    // Upright pictures are shown whole, the others fill the tile.
    const isTall = asset => asset.width > 0 && asset.height > 0 && asset.width / asset.height < 1.1;
    function pictureMarkup(s, asset, url, later) {
        if (url) return `<img class="vs-tile-img${isTall(asset) ? ' is-whole' : ''}" src="${esc(s, url)}" alt="" draggable="false" decoding="async"${later ? ' loading="lazy"' : ''}>`;
        const wait = icon(kindIconOf(asset), 20, 'vs-icon' + (asset.kind ? '' : ' vs-spin'));
        return asset.kind === 'audio' || asset.kind === 'lut' ? `<span class="vs-tile-art is-${asset.kind}" data-art="${esc(s, asset.id)}">${wait}</span>` : `<span class="vs-tile-art">${wait}</span>`;
    }
    const baseName = name => String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '') || String(name || '');
    // Two files that differ only in their extension keep it.
    function sharedNames(assets) {
        const seen = new Set(), shared = new Set();
        assets.forEach(asset => { const base = baseName(asset.name).toLowerCase(); if (seen.has(base)) shared.add(base); seen.add(base); });
        return shared;
    }
    function usedLabel(s, count) { return trCount(s, 'usedTimes', count, 'Used once in the timeline', 'Used {{count}} times in the timeline'); }
    // What a tile or row shows, once for both views.
    function facts(s, asset, context) {
        const base = baseName(asset.name), used = context.usage.get(asset.id) || 0, duration = durationLabel(s, asset);
        return {
            asset, used, duration, ready: !!asset.kind, url: tilePicture(s, asset), name: context.shared.has(base.toLowerCase()) ? asset.name : base,
            proxy: asset.kind === 'video' && typeof P.proxyState === 'function' ? P.proxyState(s, asset.id) : '',
            tip: (context.search && asset.folder ? asset.folder + '/' : '') + asset.name, meta: duration || (asset.kind === 'lut' ? tr(s, 'assetLUT', 'LUT') : ''),
            about: [asset.name, duration || assetKindLabel(s, asset), used ? usedLabel(s, used) : ''].filter(Boolean).join(', ')
        };
    }
    const signature = (s, f, list) => [list ? 'l' : 'g', f.tip, f.name, f.asset.kind, f.duration, f.used, f.proxy, f.url, s.readonly ? 1 : 0, f.asset.width, f.asset.height, list ? [f.asset.source_fps, f.asset.codec, f.asset.size_bytes, f.asset.lut_size].join(':') : ''].join('|');
    const classesOf = (s, f) => `vs-asset vs-tile vs-asset-${esc(s, f.asset.kind || 'pending')}${f.used ? ' is-used' : ''}`;
    function gridCard(s, f) {
        const { asset, used } = f, sub = [f.duration || assetKindLabel(s, asset), used ? used + '×' : ''].filter(Boolean).join(', ');
        const badge = used ? `<span class="vs-tile-used vs-asset-used${used > 1 ? '' : ' is-once'}" data-tip="${esc(s, usedLabel(s, used))}">${used > 1 ? icon('wsEdit', 12) : ''}${used}×</span>` : '';
        return `<article class="${classesOf(s, f)}" draggable="${!s.readonly && f.ready}" data-asset-id="${esc(s, asset.id)}" tabindex="-1" aria-label="${esc(s, f.about)}"><span class="vs-tile-pic vs-asset-thumb">${pictureMarkup(s, asset, f.url, f.later)}${badge}${f.meta ? `<span class="vs-tile-time vs-asset-meta">${esc(s, f.meta)}</span>` : ''}${proxyBadge(s, f.proxy)}</span>${tileTools(s, asset, f.ready)}<span class="vs-tile-name vs-asset-name" data-tip="${esc(s, f.tip)}">${esc(s, f.name)}</span><small class="vs-tile-sub">${esc(s, sub)}</small></article>`;
    }
    function listRow(s, f) {
        const { asset, used } = f;
        const cells = [f.name, f.duration, resolutionLabel(asset), frameRateLabel(asset), asset.codec || '', formatBytes(asset.size_bytes, P.uiLocale()), used ? used + '×' : ''];
        const text = (value, index) => (index ? esc(s, value) : `<span class="vs-cell-text" data-tip="${esc(s, f.tip)}">${esc(s, value)}</span>${proxyBadge(s, f.proxy)}`);
        return `<div class="${classesOf(s, f)} vs-asset-row" role="row" draggable="${!s.readonly && f.ready}" data-asset-id="${esc(s, asset.id)}" tabindex="-1"><span class="vs-tile-pic vs-asset-thumb" aria-hidden="true">${pictureMarkup(s, asset, f.url, f.later)}</span>${cells.map((value, index) => `<span class="vs-asset-cell${index === 0 ? ' vs-asset-cell-name' : ''}" role="cell" data-column="${LIST_COLUMNS[index]}">${text(value, index)}</span>`).join('')}<span class="vs-asset-cell-add" role="cell">${tileTools(s, asset, f.ready)}</span></div>`;
    }
    // The list header row: one column header per sort column, each holding its sort button. Only the sorted column
    // carries aria-sort (ascending or descending). The picture column is decoration; the column of the buttons is named
    // for assistive technology only. Columns line up with the row cells.
    function listHeader(s) {
        const headers = SORT_KEYS.map(key => {
            const active = s.mediaSort === key;
            const label = tr(s, COLUMN_KEYS[key], COLUMN_FALLBACKS[key]);
            const sort = active ? ` aria-sort="${s.mediaSortDir === 'desc' ? 'descending' : 'ascending'}"` : '';
            return `<div class="vs-asset-col${active ? ' is-sorted' : ''}" role="columnheader" data-column="${key}"${sort}><button type="button" data-media-sort="${key}" class="${active ? 'is-sorted' : ''}"><span>${esc(s, label)}</span>${active ? icon('chevronDown', 12) : ''}</button></div>`;
        }).join('');
        return `<div class="vs-asset-head" role="row"><span aria-hidden="true"></span>${headers}<div class="vs-asset-col" role="columnheader"><span class="vs-sr-only">${esc(s, tr(s, 'addToTimeline', 'Add at the playhead'))}</span></div></div>`;
    }
    // The open folder, or its closest ancestor that still exists (an undo or a server refresh may remove it).
    function existingFolder(s) {
        const paths = new Set(F().folderPaths(s.project));
        let folder = s.mediaFolder || '';
        while (folder && !paths.has(folder)) folder = F().parentOf(folder);
        return folder;
    }
    // Nothing to show: one sentence and the button that helps.
    function emptyMarkup(s, kind) {
        const text = {
            project: [tr(s, 'noProject', 'No project'), tr(s, 'createProjectFirst', 'Create a project before importing media.')],
            media: [tr(s, 'emptyBin', 'No media yet'), tr(s, 'emptyBinHint', 'Import videos, pictures or sound. Files can also be dropped here.')],
            folder: [tr(s, 'emptyFolder', 'This folder is empty'), tr(s, 'emptyFolderHint', 'Drag media onto the folder or import files into it.')],
            search: [tr(s, 'noMatches', 'Nothing matches'), tr(s, 'noMatchesHint', 'Try another search or filter.')]
        }[kind];
        const off = s.readonly ? ' disabled' : '';
        const upload = `<button type="button" class="vs-button" data-action="upload"${off}>${icon('upload', 16)}<span>${esc(s, tr(s, 'upload', 'Upload'))}</span></button>`;
        const button = kind === 'project' ? '' : kind === 'search' ? `<button type="button" class="vs-button" data-action="media-reset">${esc(s, tr(s, 'showAllMedia', 'Show all media'))}</button>` : upload + (kind === 'media' ? `<button type="button" class="vs-button" data-action="browse"${off}>${icon('folder', 16)}<span>${esc(s, tr(s, 'browseShort', 'From files'))}</span></button>` : '');
        return `<div class="vs-empty vs-empty-media" data-empty="${kind}"><strong>${esc(s, text[0])}</strong><p>${esc(s, text[1])}</p><div class="vs-empty-actions">${button}</div></div>`;
    }
    // Marks the selected items without redrawing them, and leaves one tile in the tab order (the arrow keys move it).
    function markAssets(s) {
        const root = s.q('[data-assets]');
        if (!root) return;
        const set = s.selectedAssets instanceof Set ? s.selectedAssets : null, view = viewOf(s), cards = Array.from(root.querySelectorAll('[data-asset-id]'));
        const byId = id => id && cards.find(card => card.dataset.assetId === id), stop = byId(view.rove) || byId(s.selectedAssetId) || cards[0];
        cards.forEach(card => {
            const on = card.dataset.assetId === s.selectedAssetId || !!(set && set.has(card.dataset.assetId)), index = card === stop ? 0 : -1;
            if (card.classList.contains('is-selected') !== on) {
                card.classList.toggle('is-selected', on);
                if (on) card.setAttribute('aria-current', 'true'); else card.removeAttribute('aria-current');
            }
            if (card.tabIndex !== index) { card.tabIndex = index; card.querySelectorAll('button').forEach(button => { button.tabIndex = index; }); }
        });
    }
    function roveTo(s, id) { const view = viewOf(s); if (view.rove !== id) { view.rove = id; markAssets(s); } }
    // The bin shows the open folder (or every match of a search) in the chosen view and order.
    function renderAssets(s) {
        const root = s.q('[data-assets]');
        if (!root) return;
        renderFilters(s);
        if (s.project) s.mediaFolder = existingFolder(s);
        if (s.selectedAssets instanceof Set) {
            const valid = new Set(s.project ? s.project.assets.map(a => a.id) : []);
            Array.from(s.selectedAssets).forEach(id => { if (!valid.has(id)) s.selectedAssets.delete(id); });
        }
        renderMediaBar(s);
        const foot = s.q('[data-media-foot]'), counter = s.q('[data-asset-count]'), list = s.mediaView === 'list';
        root.dataset.view = list ? 'list' : 'grid';
        // The narrow panel's list keeps only the name, the duration and the column it is sorted by (CSS).
        root.dataset.sort = s.mediaSort;
        const items = [], push = (key, sig, html) => items.push({ key, sig, html });
        const fixed = (key, html) => push(key, html, () => html);
        let table = false, here = 0;
        if (!s.project) fixed('empty', emptyMarkup(s, 'project'));
        else {
            const folders = F(), search = searchText(s), bin = s.project.assets.filter(asset => !M().isArtwork(asset));
            const usage = folders.usageCounts(s.project), context = { usage, search, shared: sharedNames(bin) }, filtered = s.filter !== 'all';
            const matches = bin.filter(asset => (!filtered || asset.kind === s.filter) && (!search || String(asset.name).toLowerCase().includes(search)));
            const scoped = search ? matches : matches.filter(asset => (asset.folder || '') === s.mediaFolder);
            const visible = folders.sortAssets(scoped, s.mediaSort, s.mediaSortDir, { usage, fps: window.VideoStudioTime.rate(s.project) });
            const below = path => matches.filter(asset => asset.folder === path || (asset.folder || '').startsWith(path + '/')).length;
            const paths = search ? [] : folders.childFolders(s.project, s.mediaFolder).map(path => [path, below(path)]).filter(([, count]) => !filtered || count);
            const uploads = Array.from(s.uploads.entries()).filter(([, item]) => item.projectId === s.projectId);
            // A large bin shows its first items at once, the others follow frame by frame. Another search or order starts at
            // the top; a folder comes back with the place it was left at (showFolder).
            const view = viewOf(s), shape = [s.projectId, s.mediaFolder, search, s.filter, s.mediaSort, s.mediaSortDir, list].join('|');
            if (view.shape !== shape) { view.shape = shape; view.limit = view.deep ? Infinity : FIRST_ITEMS; if (!view.deep && root.parentNode) root.parentNode.scrollTop = 0; }
            if (visible.length > view.limit) { if (!view.more) view.more = requestAnimationFrame(() => { view.more = 0; view.limit += FIRST_ITEMS; if (!s.disposed) renderAssets(s); }); visible.length = view.limit; }
            here = search || !s.mediaFolder ? matches.length : below(s.mediaFolder);
            if (!uploads.length && !visible.length && !paths.length) fixed('empty', emptyMarkup(s, search || filtered ? 'search' : s.mediaFolder ? 'folder' : 'media'));
            else {
                table = list;
                if (list) fixed('head', listHeader(s));
                paths.forEach(([path, count], index) => {
                    const button = folderButton(s, path, count), last = index === paths.length - 1 ? ' is-last' : '';
                    fixed('folder:' + path, list ? `<div class="vs-folder-line${last}" role="row"><span class="vs-folder-cell" role="cell">${button}</span></div>` : `<div class="vs-folder-line${last}">${button}</div>`);
                });
                uploads.forEach(([key, item]) => push('upload:' + key, uploadSignature(item, list), () => uploadCard(s, key, item, list)));
                visible.forEach((asset, index) => { const f = facts(s, asset, context); f.later = index > 40; push('asset:' + asset.id, signature(s, f, list), () => (list ? listRow(s, f) : gridCard(s, f))); });
            }
        }
        // The list view is a table named after the open folder; the grid and the empty state are no table.
        if (table) { root.setAttribute('role', 'table'); root.setAttribute('aria-label', s.mediaFolder ? F().nameOf(s.mediaFolder) : tr(s, 'mediaFolderRoot', 'Media')); }
        else { root.removeAttribute('role'); root.removeAttribute('aria-label'); }
        const made = patch(root, items);
        markAssets(s);
        if (counter) counter.textContent = here ? countLabel(s, here) : '';
        s.q('[data-action="import-menu"]')?.setAttribute('aria-disabled', String(!!s.readonly || !s.project));
        if (foot) {
            foot.hidden = items.some(item => item.key === 'empty');
            foot.querySelectorAll('button').forEach(button => { button.disabled = !!s.readonly; });
        }
        paintArt(s, made > 0);
        if (P.refreshSkim) P.refreshSkim(s);
        renderTitlePictures(s);
    }

    /* ---- pictures of media without one: a waveform, the colours of a LUT */
    function waveMarkup(peaks) {
        const shape = (gain, mean) => {
            const top = [], low = [];
            for (let i = 0; i < WAVE_STEPS; i++) {
                const from = Math.floor(i * peaks.length / WAVE_STEPS), to = Math.min(peaks.length, Math.max(from + 1, Math.floor((i + 1) * peaks.length / WAVE_STEPS)));
                let high = 0, sum = 0;
                for (let n = from; n < to; n++) { high = Math.max(high, peaks[n]); sum += peaks[n]; }
                const half = Math.max(.6, Math.min(1, (mean ? sum / Math.max(1, to - from) : high) * gain) * 21), x = ((i + .5) * 116 / WAVE_STEPS).toFixed(1);
                top.push(x + ' ' + (32.5 - half).toFixed(1));
                low.unshift(x + ' ' + (32.5 + half).toFixed(1));
            }
            return 'M0 32.5L' + top.join('L') + 'L116 32.5L' + low.join('L') + 'Z';
        };
        let peak = 0;
        for (let i = 0; i < peaks.length; i++) peak = Math.max(peak, peaks[i]);
        const gain = peak > .02 ? Math.min(4, 1 / peak) : 1;
        return `<svg viewBox="0 0 116 65" preserveAspectRatio="none" aria-hidden="true"><path class="is-peak" d="${shape(gain, false)}"/><path class="is-body" d="${shape(gain * .8, true)}"/></svg>`;
    }
    // All hues from left to right, light to dark, and a grey ramp below: what the LUT makes of them.
    function chartURL(lut) {
        const w = 96, h = 54, ramp = 42, canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
        canvas.width = w; canvas.height = h;
        const image = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const u = x / (w - 1), v = y / (ramp - 1), at = (y * w + x) * 4;
            let rgb = [u, u, u];
            if (y < ramp) {
                const pale = Math.max(0, .5 - v) * 1.1, shade = 1 - Math.max(0, v - .5) * 1.4;
                rgb = [5, 3, 1].map(n => { const k = (n + u * 5.7) % 6, off = Math.max(0, Math.min(1, k, 4 - k)); return ((1 - off) * (1 - pale) + pale) * shade; });
            }
            if (lut) rgb = window.VideoStudioPicture.sampleLUT(lut, rgb, 1);
            for (let c = 0; c < 3; c++) image.data[at + c] = Math.round(Math.max(0, Math.min(1, rgb[c])) * 255);
            image.data[at + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
        return canvas.toDataURL('image/png');
    }
    const chartMarkup = lut => `<img src="${chartURL(lut)}" alt="" draggable="false">`;
    function readLUT(s, asset) {
        if (!asset.media_url || Number(asset.size_bytes) > LUT_READ_MAX) return;
        fetch(asset.media_url, { credentials: 'same-origin', signal: s.abort.signal }).then(response => (response.ok ? response.text() : Promise.reject(new Error('lut_http')))).then(text => {
            viewOf(s).art.set(asset.id, chartMarkup(window.VideoStudioPicture.parseCube(text)));
            if (!s.disposed) paintArt(s);
        }).catch(() => { /* the plain chart stays */ });
    }
    // Only tiles that were in view ask for their waveform or table: both read the whole file.
    function paintArt(s, watch) {
        const root = s.q('[data-assets]');
        if (!root || !s.project) return;
        const view = viewOf(s);
        if (!view.observer) {
            view.observer = new IntersectionObserver(entries => {
                const shown = entries.filter(entry => entry.isIntersecting);
                shown.forEach(entry => { view.seen.add(entry.target.dataset.assetId); view.observer.unobserve(entry.target); });
                if (shown.length && !s.disposed) paintArt(s);
            }, { root: s.q('[data-media-scroll]'), rootMargin: '200px 0px' });
        }
        root.querySelectorAll('[data-art]').forEach(el => {
            const id = el.dataset.art, asset = s.project.assets.find(item => item.id === id);
            if (!asset) return;
            if (!view.seen.has(id)) { if (watch) view.observer.observe(el.closest('[data-asset-id]')); return; }
            if (!view.art.has(id)) {
                if (asset.kind === 'lut') { view.art.set(id, chartMarkup(null)); readLUT(s, asset); }
                else { const data = s.media.peaks(asset); if (data && data.peaks && data.peaks.length) view.art.set(id, waveMarkup(data.peaks)); }
            }
            const html = view.art.get(id);
            if (html && el._vsArt !== html) { el._vsArt = html; el.innerHTML = html; el.classList.add('is-painted'); }
        });
    }
    // Behind the title examples stands a picture of the project, or the sample picture.
    function renderTitlePictures(s) {
        const asset = s.project && s.project.assets.find(item => (item.kind === 'video' || item.kind === 'image') && item.has_poster && !isTall(item) && !M().isArtwork(item));
        const url = asset ? posterURL(s, asset) : P.samplePicture ? P.samplePicture(1) : '';
        s.app.querySelectorAll('[data-title-picture]').forEach(img => { if (img._vsURL !== url) { img._vsURL = url; img.hidden = !url; if (url) img.src = url; } });
    }

    function uploadLabel(s, item) {
        return item.failed ? tr(s, 'importFailedShort', 'Import failed') : item.progress > 0 && item.progress < 1 ? tr(s, 'uploading', 'Uploading…') + ' ' + Math.round(item.progress * 100) + ' %' : tr(s, 'preparing', 'Preparing…');
    }
    // Progress events update the tile in place so keyboard focus in the grid survives an upload.
    function updateUploadCard(s, key, item) {
        const card = s.q(`[data-upload-key="${CSS.escape(key)}"]`);
        if (!card) { renderAssets(s); return; }
        card.style.setProperty('--p', item.progress.toFixed(3));
        card.querySelector('.vs-tile-ring')?.classList.toggle('is-turning', stageOf(item) === 'turning');
        card.querySelector('.vs-asset-meta').textContent = uploadLabel(s, item);
    }
    // Pictures and waveforms arrive one by one while a bin is scrolled: the first is shown at once, those that follow come
    // in groups, because the timeline is drawn again as well.
    function scheduleMediaRefresh(s) {
        if (s.mediaFrame || s.disposed) return;
        const view = viewOf(s), wait = (view.refreshed || 0) + 160 - performance.now();
        if (wait > 0) { if (!view.refresh) view.refresh = window.setTimeout(() => { view.refresh = 0; scheduleMediaRefresh(s); }, wait); return; }
        s.mediaFrame = requestAnimationFrame(() => {
            s.mediaFrame = 0;
            view.refreshed = performance.now();
            if (s.disposed || !s.project) return;
            renderAssets(s);
            if (P.renderSource) P.renderSource(s);
            if (!s.timelineDragging && !s.transformDrag) T().render(s.q('[data-timeline]'), s.timelineOptions);
            const thumb = s.q('.vs-insp-thumb'), selected = selectedClip(s);
            const asset = selected && s.project.assets.find(item => item.id === selected.clip.asset_id);
            if (thumb && !thumb.style.backgroundImage && asset && asset.kind === 'video' && !s.q('[data-inspector]').contains(document.activeElement)) renderInspector(s);
        });
    }
    function isFileDrag(event) { return Array.from(event.dataTransfer && event.dataTransfer.types || []).includes('Files'); }
    function fileDrag(s, event, active) {
        if (active && !isFileDrag(event)) return;
        const overlay = s.q('[data-drop-overlay]');
        if (!overlay) return;
        if (active) {
            event.preventDefault();
            // Behind an open dialog nothing takes files.
            const refused = s.readonly || !s.projectId || !!s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal');
            event.dataTransfer.dropEffect = refused ? 'none' : 'copy';
            overlay.hidden = refused;
        } else overlay.hidden = true;
    }
    // Pictures the server does not take: turned into PNG here, upright as their EXIF data says. A GIF gives its first picture.
    const CONVERT = /\.(jpe?g|jfif|gif|bmp|avif)$/i, CONVERT_TYPE = /^image\/(jpeg|gif|bmp|avif)$/i;
    const isPicture = file => /^image\//i.test(file.type) || /\.(png|webp|jpe?g|jfif|gif|bmp|avif)$/i.test(file.name);
    async function pngFile(file) {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        try {
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width; canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('decode_failed');
            ctx.drawImage(bitmap, 0, 0);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            canvas.width = canvas.height = 0;
            if (!blob) throw new Error('decode_failed');
            return new File([blob], baseName(file.name) + '.png', { type: 'image/png' });
        } finally { bitmap.close(); }
    }
    // Every file of one drop or pick goes into the folder that was open when it started.
    async function importFiles(s, files) {
        const projectId = s.projectId, epoch = s.projectEpoch, folder = s.mediaFolder || '';
        if (!files.length) return;
        if (s.readonly || !projectId) { showNotice(s, s.readonly ? 'readonly' : 'createProjectFirst', s.readonly ? 'Read-only mode prevents editing.' : 'Create a project before importing media.', true); return; }
        setTab(s, 'media');
        for (const file of files) {
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) break;
            await uploadFile(s, file, projectId, epoch, folder);
        }
    }
    // A new item shows itself: into view when its folder is open, and marked for a moment.
    function revealNew(s, before) {
        const added = s.project ? s.project.assets.filter(asset => !before.has(asset.id)) : [], last = added[added.length - 1];
        const card = last && s.q(`[data-assets] [data-asset-id="${CSS.escape(last.id)}"]`);
        if (!card) return;
        card.scrollIntoView({ block: 'nearest' });
        card.classList.add('is-new');
        card.addEventListener('animationend', () => card.classList.remove('is-new'), { once: true });
    }
    async function uploadFile(s, file, expectedProjectId, expectedEpoch, expectedFolder) {
        const projectId = expectedProjectId || s.projectId, epoch = expectedEpoch == null ? s.projectEpoch : expectedEpoch;
        const folder = expectedFolder == null ? s.mediaFolder || '' : expectedFolder;
        if (!file || s.readonly || !projectId || epoch !== s.projectEpoch || projectId !== s.projectId) return;
        // .cube LUTs (2c) are accepted by the extension list since Task 14 (browsers report no MIME type for them). The server
        // parses them before anything is stored; a file above MaxLUTBytes is refused here first.
        const lut = window.VideoStudioEffectsLibrary.isLUTFile(file.name), convert = !lut && (CONVERT_TYPE.test(file.type) || CONVERT.test(file.name));
        const allowed = convert || /^(video\/|audio\/|image\/(png|webp)$)/i.test(file.type) || /\.(mp4|mov|webm|m4v|mkv|mp3|wav|ogg|m4a|aac|flac|png|webp|cube)$/i.test(file.name);
        if (!allowed) return showNotice(s, 'unsupportedMedia', 'Choose a video, an audio file or a picture (PNG, JPEG, WebP, GIF).', true);
        if (lut && file.size > window.VideoStudioEffectsLibrary.MAX_LUT_BYTES) return showNotice(s, 'lutTooLarge', 'A .cube file may be at most 16 MB.', true);
        const max = Number(s.status.limits && s.status.limits.max_asset_size_bytes || 256 * 1024 * 1024);
        if (file.size > max) return showNotice(s, 'fileTooLarge', 'This file is larger than the server limit.', true);
        const key = idempotencyKey(), entry = { name: file.name, progress: 0, failed: false, projectId, preview: !lut && isPicture(file) ? URL.createObjectURL(file) : '' };
        const before = new Set(s.project ? s.project.assets.map(asset => asset.id) : []);
        s.uploads.set(key, entry);
        renderAssets(s);
        const current = () => !s.disposed && epoch === s.projectEpoch && projectId === s.projectId;
        try {
            const source = convert ? await pngFile(file) : file;
            if (!current()) return;
            if (source.size > max) { showNotice(s, 'fileTooLarge', 'This file is larger than the server limit.', true); return; }
            // The upload reader streams: the folder field must precede the file part.
            const form = new FormData();
            if (folder) form.append('folder', folder);
            form.append('file', source, source.name);
            const response = await upload(s, API + '/projects/' + encodeURIComponent(projectId) + '/media', form, progress => { entry.progress = progress; if (current()) updateUploadCard(s, key, entry); });
            entry.progress = 1;
            if (!current()) return;
            updateUploadCard(s, key, entry);
            const job = response.body.job;
            if (job) {
                s.jobs.unshift(job);
                renderJobs(s);
                const ended = await pollJob(s, job.id, projectId, epoch);
                // The task told its own reason; without one the file is what could not be read.
                if (!ended || ended.status !== 'succeeded') { if (ended && ended.status === 'failed' && current() && P.jobFailure(ended)[0] === 'jobFailed') showNotice(s, 'importFailed', 'Could not import this media.', true); return; }
            } else await refreshProject(s);
            if (!current()) return;
            if (convert && (/gif$/i.test(file.type) || /\.gif$/i.test(file.name))) showNotice(s, 'gifFirstPicture', 'GIF added as a still: its first picture.', false, { kind: 'ok' });
            else showNotice(s, lut ? 'lutUploadReady' : 'importReady', lut ? 'LUT added. Drag it onto a clip or choose it in a LUT effect.' : 'Media added. Drag it to the timeline or press +.', false);
        } catch (error) {
            if (current()) {
                const code = error.body && error.body.code;
                if (!P.lutUploadNotice(s, error.body)) showNotice(s, code === 'asset_size_limit' ? 'fileTooLarge' : code === 'project_size_limit' ? 'projectStorageFull' : 'importFailed', 'Could not import this media.', true);
            }
        } finally {
            s.uploads.delete(key);
            if (!s.disposed) { renderAssets(s); if (current()) revealNew(s, before); }
            if (entry.preview) URL.revokeObjectURL(entry.preview);
        }
    }
    function cameraSourcePath(path) {
        return typeof path === 'string' && /^Videos\/[^/]+\.(webm|mp4|mov|m4v|mkv)$/i.test(path) && path.indexOf('..') === -1;
    }
    async function importDesktopSource(s, direct) {
        const sourcePath = direct.sourcePath;
        const key = String(direct.idempotencyKey || '');
        const camera = !!direct.camera;
        if (camera && (!cameraSourcePath(sourcePath) || !/^[A-Za-z0-9-]{8,80}$/.test(key))) {
            showNotice(s, 'cameraImportFailed', 'Could not add this clip. The video stays in Videos.', true);
            return false;
        }
        if (s.readonly || !s.projectId) {
            showNotice(s, s.readonly ? 'cameraImportReadonly' : 'cameraImportMissing', 'Could not add this clip. The video stays in Videos.', true);
            return false;
        }
        if (s.uploads.has(key)) return false;
        const projectId = s.projectId, epoch = s.projectEpoch;
        const entry = { name: sourcePath.split('/').pop(), progress: 1, failed: false, projectId };
        s.uploads.set(key, entry);
        if (camera) setTab(s, 'media');
        renderAssets(s);
        try {
            const response = await request(API + '/projects/' + encodeURIComponent(projectId) + '/media', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
                body: JSON.stringify({ source_path: sourcePath, folder: direct.folder || '' }),
                signal: s.abort.signal
            });
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            if (response.body.job) {
                s.jobs.unshift(response.body.job);
                renderJobs(s);
                const job = await pollJob(s, response.body.job.id, projectId, epoch);
                if (!job || job.status !== 'succeeded') return false;
            } else await refreshProject(s);
            if (s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return false;
            if (camera) {
                setTab(s, 'media');
                showNotice(s, 'cameraImportReady', 'Clip added to the media library.', false);
            }
            return true;
        } catch (error) {
            if (!(s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId)) {
                const code = error.body && error.body.code;
                if (camera && (code === 'asset_size_limit' || code === 'project_size_limit')) showNotice(s, 'cameraImportTooLarge', 'This clip is larger than the limit. It stays in Videos.', true);
                else if (!P.lutUploadNotice(s, error.body)) showNotice(s, camera ? 'cameraImportFailed' : 'importFailed', camera ? 'Could not add this clip. The video stays in Videos.' : 'Could not import this Desktop file.', true);
            }
            return false;
        } finally {
            s.uploads.delete(key);
            if (!s.disposed && epoch === s.projectEpoch && projectId === s.projectId) renderAssets(s);
        }
    }
    async function importDesktopFile(s, direct) {
        if (direct && direct.sourcePath) return importDesktopSource(s, Object.assign({}, direct, { camera: true }));
        if (s.readonly || !s.projectId || !s.ctx.openFileDialog) return;
        const projectId = s.projectId, epoch = s.projectEpoch, folder = s.mediaFolder || '';
        const result = await s.ctx.openFileDialog({
            title: tr(s, 'browse', 'Browse Desktop files'), initialPath: 'Documents',
            filters: [{ label: tr(s, 'videoAudioImages', 'Video, audio and images'), extensions: ['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.png', '.webp', '.cube'] }]
        });
        if (!result || result.canceled || !result.path || s.disposed || epoch !== s.projectEpoch || projectId !== s.projectId) return;
        return importDesktopSource(s, { sourcePath: result.path, idempotencyKey: idempotencyKey(), folder });
    }
    const tabsOf = s => Array.from(s.app.querySelectorAll('[data-tab]')).filter(tab => !tab.hidden);
    function setTab(s, wanted) {
        const asked = wanted === 'titles' ? 'text' : wanted, hidden = s.q && s.q(`[data-tab="${asked}"]`), name = hidden && hidden.hidden ? 'media' : asked;
        s.libraryTab = name;
        if (s.stickerPicker) { s.stickerPicker.setDisabled(s.readonly || !s.project); s.stickerPicker.setActive(name === 'stickers'); }
        s.app.querySelectorAll('[data-tab]').forEach(tab => { const on = tab.dataset.tab === name; tab.setAttribute('aria-selected', String(on)); tab.tabIndex = on ? 0 : -1; });
        // Effects and transitions share one panel; as "transition" it shows only those.
        const shown = name === 'transitions' ? 'effects' : name;
        s.app.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = panel.dataset.panel !== shown; if (panel.dataset.panel === 'effects') { if (shown === name) delete panel.dataset.kind; else panel.dataset.kind = 'transition'; panel.setAttribute('aria-labelledby', `vs-tab-${s.id}-${shown === name ? 'effects' : name}`); } });
        const title = s.q && s.q('[data-sheet-title]'), tab = s.q && s.q(`[data-tab="${name}"] span`), own = s.q && s.q('[data-effects-title]');
        if (title && tab) title.textContent = tab.textContent;
        if (own && tab && shown === 'effects') own.textContent = tab.textContent;
        if (P.syncEffectsTab) P.syncEffectsTab(s);
        if (name === 'ai') renderAIPanel(s);
        if (s.view && s.view.ltab !== name && P.saveView) { s.view.ltab = name; P.saveView(s); }
    }
    function handleTabKeys(s, event) {
        const tab = event.target.closest('[data-tab]');
        if (!tab || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
        const tabs = tabsOf(s);
        let index = tabs.indexOf(tab);
        index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
        setTab(s, tabs[index].dataset.tab); tabs[index].focus(); event.preventDefault();
    }

    /* ---- AI: a clip from words, and a voiceover */
    const RATIOS = [['16:9', 'ratioLandscape', 'Landscape'], ['9:16', 'ratioPortrait', 'Portrait'], ['1:1', 'ratioSquare', 'Square']];
    // The tab is there while the server can make a clip or read a text aloud.
    function renderAIPanel(s) {
        const host = s.q('[data-ai-panel]'), tab = s.q('[data-tab="ai"]');
        if (!host) return;
        const generation = s.status && s.status.generation, voice = !!(s.status && s.status.voiceover && s.status.voiceover.available), offered = !!(generation && generation.enabled && generation.configured);
        if (tab && s.status) {
            tab.hidden = !offered && !voice;
            if (tab.hidden && s.libraryTab === 'ai') setTab(s, 'media');
        }
        const text = (key, fallback) => esc(s, tr(s, key, fallback)), form = viewOf(s).ai, off = !!s.readonly || !s.project || !!(generation && generation.budget_blocked);
        const seconds = generation && generation.durations_seconds || [], ratio = !!generation && String(generation.provider || '').toLowerCase() !== 'minimax';
        const image = !!generation && Array.isArray(generation.image_modes) && generation.image_modes.includes('first_frame');
        if (!form.ratio && s.project) form.ratio = s.project.width === s.project.height ? '1:1' : s.project.width > s.project.height ? '16:9' : '9:16';
        if (!seconds.includes(form.seconds)) form.seconds = seconds[0] || 0;
        const choice = (name, value, label, on, tip) => `<button type="button" data-ai-${name}="${esc(s, value)}" aria-pressed="${on}"${tip ? ` data-tip="${tip}"` : ''}${off ? ' disabled' : ''}>${label}</button>`;
        const group = (key, fallback, buttons) => `<div role="group" aria-label="${text(key, fallback)}"><span class="vs-label">${text(key, fallback)}</span><div class="vs-segmented">${buttons}</div></div>`;
        const provider = offered && generation.provider ? `${text('usingModel', 'Provider')}: ${esc(s, generation.provider)}${generation.model ? ', ' + esc(s, generation.model) : ''}` : '';
        const clip = !offered ? '' : `<div class="vs-form" data-ai-inline><label><span class="vs-label">${text('generateStart', 'Describe a clip')}</span><textarea class="vs-textarea" data-ai-words rows="4" maxlength="2000" placeholder="${text('aiPlaceholder', 'A slow aerial shot of a calm coast at dawn')}"${off ? ' disabled' : ''}>${esc(s, form.prompt)}</textarea></label>`
            + (ratio ? group('aspectRatio', 'Aspect ratio', RATIOS.map(([value, key, fallback]) => choice('shape', value, value, form.ratio === value, text(key, fallback))).join('')) : '')
            + (seconds.length > 1 ? group('duration', 'Duration', seconds.map(value => choice('seconds', value, value + ' s', form.seconds === value)).join('')) : '')
            + `<button type="button" class="vs-button is-wide" data-action="ai-generate"${off ? ' disabled' : ''}>${icon('sparkle', 18)}<span>${text('generateTitle', 'Generate a clip')}</span></button>`
            + `<button type="button" class="vs-text-button" data-action="open-ai"${image ? '' : ' hidden'}${off ? ' disabled' : ''}>${text('aiWithPicture', 'Start from a picture…')}</button>`
            + `<p class="vs-note${generation.budget_blocked ? ' is-warning' : ''}"${provider ? ` data-tip="${provider}"` : ''}>${generation.budget_blocked ? text('aiBudget', 'The video generation budget is used up for now.') : text('aiClipNote', 'The clip appears in the media as soon as it is ready. Work can go on in the meantime.')}</p></div>`;
        const speech = !voice ? '' : `<h3 class="vs-group-title">${text('voiceover.button', 'Voiceover')}</h3><p class="vs-note">${text('voiceoverNote', 'The active text-to-speech voice reads a text and puts an audio file into the media.')}</p><button type="button" class="vs-button is-wide" data-action="open-voiceover"${s.readonly || !s.project ? ' disabled' : ''}>${icon('mic', 18)}<span>${text('voiceover.title', 'Create a voiceover')}</span></button>`;
        const markup = clip + speech, words = host.querySelector('[data-ai-words]'), typing = !!words && document.activeElement === words, range = typing ? [words.selectionStart, words.selectionEnd] : null;
        if (host._vsMarkup === markup) return;
        // The words just typed are in the state, not yet in the markup of last time: only a real change draws again.
        const plain = markup.replace(/(<textarea[^>]*>)[^<]*/, '$1');
        if (host._vsPlain === plain) { host._vsMarkup = markup; if (words && words.value !== form.prompt) words.value = form.prompt; return; }
        host._vsPlain = plain;
        redraw(host, markup);
        const next = host.querySelector('[data-ai-words]');
        if (range && next) { next.focus({ preventScroll: true }); next.setSelectionRange(range[0], range[1]); }
    }
    async function generateClip(s) {
        const form = viewOf(s).ai, generation = s.status && s.status.generation, prompt = form.prompt.trim(), projectId = s.projectId, epoch = s.projectEpoch;
        if (P.refuse(s) || !generation || !s.project) return;
        if (!prompt) { showNotice(s, 'aiNeedsWords', 'Describe the clip first.', false, { kind: 'info' }); s.q('[data-ai-words]')?.focus(); return; }
        const payload = { kind: 'generate', prompt, duration_seconds: form.seconds };
        if (String(generation.provider || '').toLowerCase() !== 'minimax') payload.aspect_ratio = form.ratio;
        const button = s.q('[data-action="ai-generate"]'), current = () => !s.disposed && epoch === s.projectEpoch && projectId === s.projectId;
        if (button) button.disabled = true;
        try {
            await P.createJob(s, payload, projectId, epoch);
            if (!current()) return;
            form.prompt = '';
            showNotice(s, 'generationStarted', 'Generation started. Results will appear in your media library.', false, { kind: 'ok' });
        } catch (error) {
            if (!current()) return;
            const failure = P.jobFailure({ status: 'failed', error: error.body && error.body.code }), plain = failure[0] === 'jobFailed';
            showNotice(s, plain ? 'generationFailed' : failure[0], plain ? 'Could not start generation.' : failure[1], true);
        } finally {
            if (button) button.disabled = false;
            if (!s.disposed) renderAIPanel(s);
        }
    }
    (P.onInput = P.onInput || []).push((s, event) => {
        if (!event.target.matches || !event.target.matches('[data-ai-words]')) return false;
        viewOf(s).ai.prompt = event.target.value;
        return true;
    });
    (P.onClick = P.onClick || []).push((s, event) => {
        const pick = event.target.closest && event.target.closest('[data-ai-inline] [data-ai-shape], [data-ai-inline] [data-ai-seconds]');
        if (pick) {
            const form = viewOf(s).ai;
            if (pick.dataset.aiShape) form.ratio = pick.dataset.aiShape; else form.seconds = Number(pick.dataset.aiSeconds);
            pick.parentNode.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button === pick)));
            return true;
        }
        if (event.target.closest && event.target.closest('[data-action="ai-generate"]')) { generateClip(s); return true; }
        // The dialog with the start picture takes over the words of the panel.
        if (event.target.closest && event.target.closest('[data-ai-inline] [data-action="open-ai"]')) {
            const words = viewOf(s).ai.prompt;
            if (words) setTimeout(() => { const field = s.q('[data-ai-form] [data-ai-prompt]'); if (field && !field.value) field.value = words; }, 0);
        }
        return false;
    });

    // The rail is as wide as its longest word needs, in every language and typeface.
    function fitRail(s) {
        const rail = s.q('.vs-rail');
        if (!rail || !rail.offsetWidth) return;
        s.app.style.removeProperty('--vs-rail-w');
        const need = Math.max(0, ...Array.from(rail.querySelectorAll('button:not([hidden]) > span'), span => span.scrollWidth)) + 5;
        if (need > rail.clientWidth + 1) s.app.style.setProperty('--vs-rail-w', Math.min(96, need) + 'px');
    }
    function mountLibrary(s) {
        const scroller = s.q('[data-media-scroll]'), signal = s.abort.signal;
        fitRail(s);
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!s.disposed) fitRail(s); });
        if (!scroller) return;
        // Each folder keeps its place while another one is open.
        // The shared sticker picker brings a plain search field.
        const search = s.q('[data-sticker-library] input[type="search"]');
        if (search) search.insertAdjacentHTML('beforebegin', icon('search', 16));
        scroller.addEventListener('error', event => {
            const img = event.target, card = img.matches && img.matches('.vs-tile-img') && img.closest('[data-asset-id]');
            if (!card || viewOf(s).broken.has(card.dataset.assetId)) return;
            const view = viewOf(s);
            view.broken.add(card.dataset.assetId);
            if (!view.mend) view.mend = requestAnimationFrame(() => { view.mend = 0; if (!s.disposed) renderAssets(s); });
        }, { signal, capture: true });
    }
    function showFolder(s, path) {
        const view = viewOf(s), scroller = s.q('[data-media-scroll]'), place = view.scroll.get(path || '') || 0;
        if (scroller && scroller.checkVisibility()) view.scroll.set(s.mediaFolder || '', scroller.scrollTop);
        s.mediaFolder = path || '';
        view.deep = place > 0;
        renderAssets(s);
        view.deep = false;
        if (scroller) scroller.scrollTop = place;
    }
    (P.onLayout = P.onLayout || []).push(s => {
        const rail = s.q('.vs-rail'), size = rail ? s.app.clientWidth + ':' + rail.offsetHeight : '';
        if (viewOf(s).railSize !== size) { viewOf(s).railSize = size; fitRail(s); }
    });
    (P.onProject = P.onProject || []).push(s => { const view = viewOf(s); view.observer?.disconnect(); Object.assign(view, { observer: null, seen: new Set(), art: new Map(), broken: new Set(), scroll: new Map(), rove: '' }); renderAIPanel(s); });
    (P.onDispose = P.onDispose || []).push(s => { const view = viewOf(s); view.observer?.disconnect(); cancelAnimationFrame(view.more); cancelAnimationFrame(view.mend); window.clearTimeout(view.refresh); views.delete(s); });

    (P.regions = P.regions || {}).library = { ws: 'edit', markup: libraryMarkup, mount: mountLibrary };
    Object.assign(P, { upload, renderPreviewEmpty, assetKindLabel, renderFilters, renderAssets, scheduleMediaRefresh, isFileDrag, fileDrag, importFiles, uploadFile, importDesktopFile, setTab, handleTabKeys, renderAIPanel, uploadLabel, updateUploadCard, posterURL, thumbFor, formatBytes, frameRateLabel, resolutionLabel, readMediaPrefs, writeMediaPrefs, renderMediaBar, focusSelector, mediaKinds, markAssets, roveTo, showFolder, LIST_COLUMNS, SORT_KEYS });
})();
