(function () {
    'use strict';

    // Effects library: the tabs "effects" and "transitions", and LUT media (2c, spec §8.4; transitions 2e, plan index §4.9).
    // - VideoStudioEffectsLibrary is DOM-free (Node-tested): the registry's effects and the built-in looks by category,
    //   then the transitions by category, item lookup, the cut a transition drop takes (cutAt), and the LUT helpers of
    //   the media bin.
    // - The app parts below render the shared panel ([data-effects-library]), paint its tiles with the preview's own shaders
    //   and wire drags: MIME application/x-aurago-vs-effect for effects and application/x-aurago-vs-transition for
    //   transitions, with delegated drops on [data-timeline].
    // - A click (or Enter) adds an item to the selected clip.
    // - The parts also apply a LUT asset dropped on a clip and explain LUT upload errors.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const FX = () => window.VideoStudioEffects;
    const MIME = 'application/x-aurago-vs-effect';
    // Transitions drag with a type of their own: dragover sees only the types, and a transition marks a cut, not a clip.
    const TRANSITION_MIME = 'application/x-aurago-vs-transition';
    const MAX_LUT_BYTES = 16 * 1024 * 1024; // Go videostudio.MaxLUTBytes (Node check)
    const LOOK = 'look:';
    const TRANSITION = 'transition:';

    // Groups and items:
    // - Categories come in registry order (an effect's first appearance places its category). The built-in looks join
    //   the colour category directly after the lut effect.
    // - One group per transition category follows the effect groups (VideoStudioEffects.transitionGroups); those groups
    //   carry kind 'transition'.
    // - Each item is a fresh object: {key, effect, params, label_key, category, available, look?} for effects and looks,
    //   {key, transition, label_key, category, available} for transitions. key is the effect id, 'look:<id>' or
    //   'transition:<id>'.
    function model() {
        const groups = [], byCategory = new Map();
        const specs = typeof FX().effects === 'function' ? FX().effects() : [];
        specs.forEach(spec => {
            if (!byCategory.has(spec.category)) {
                const created = { category: spec.category, label_key: 'effectCategory_' + spec.category, items: [] };
                byCategory.set(spec.category, created);
                groups.push(created);
            }
            const group = byCategory.get(spec.category), available = !!spec.available;
            group.items.push({ key: spec.id, effect: spec.id, params: {}, label_key: spec.label_key, category: spec.category, available });
            if (spec.id === 'lut') FX().looks().forEach(look => group.items.push({ key: LOOK + look.id, effect: 'lut', params: { lut: 'builtin:' + look.id }, label_key: look.label_key, category: spec.category, available, look: look.id }));
        });
        const transitions = typeof FX().transitionGroups === 'function' ? FX().transitionGroups() : [];
        transitions.forEach(group => groups.push({ category: group.category, label_key: group.label_key, kind: 'transition', items: group.items.map(spec => ({ key: TRANSITION + spec.id, transition: spec.id, label_key: spec.label_key, category: group.category, available: !!spec.available })) }));
        return groups;
    }
    function item(key) {
        const text = String(key == null ? '' : key);
        for (const group of model()) {
            const found = group.items.find(entry => entry.key === text);
            if (found) return found;
        }
        return null;
    }
    // The cut that a transition dropped on one half of a clip takes (index §4.9):
    // - side 'before' is the clip's cut with the clip before it, 'after' its cut with the clip after it, on the same
    //   visual track (clips in start order);
    // - a cut exists when the two clips touch or already overlap through the outgoing clip's transition; the result is
    //   {out, inc}, the outgoing and the incoming clip;
    // - a gap, the track's ends, an audio track, an unknown clip or an unknown side give null.
    function cutAt(project, trackId, clipId, side) {
        const track = ((project && project.tracks) || []).find(entry => entry.id === trackId);
        if (!track || track.kind === 'audio' || (side !== 'before' && side !== 'after')) return null;
        const order = (track.clips || []).slice().sort((a, b) => a.start - b.start), index = order.findIndex(clip => clip.id === clipId);
        if (index < 0) return null;
        const out = order[side === 'before' ? index - 1 : index], inc = order[side === 'before' ? index : index + 1];
        return out && inc && out.start + out.duration >= inc.start ? { out, inc } : null;
    }
    // .cube files are recognized by their extension: browsers report no MIME type for them.
    function isLUTFile(name) { return /\.cube$/i.test(String(name || '')); }
    // Every lut effect entry, on or off, that uses one of the asset ids: [{track, clip, index}] in track, clip and stack
    // order.
    function lutRefs(project, ids) {
        const wanted = ids instanceof Set ? ids : new Set(ids || []), out = [];
        ((project && project.tracks) || []).forEach(track => (track.clips || []).forEach(clip => (Array.isArray(clip.effects) ? clip.effects : []).forEach((entry, index) => {
            if (entry && entry.id === 'lut' && entry.params && wanted.has(entry.params.lut)) out.push({ track, clip, index });
        })));
        return out;
    }
    // Removes those entries in place (a clip left without effects loses the field) and returns how many went.
    function removeLUTRefs(project, ids) {
        const refs = lutRefs(project, ids);
        refs.slice().reverse().forEach(ref => {
            ref.clip.effects.splice(ref.index, 1);
            if (!ref.clip.effects.length) delete ref.clip.effects;
        });
        return refs.length;
    }
    const Lib = window.VideoStudioEffectsLibrary = { MIME, TRANSITION_MIME, MAX_LUT_BYTES, model, item, cutAt, isLUTFile, lutRefs, removeLUTRefs };

    const I = (...args) => P.I(...args);
    const T = (...args) => P.T(...args);
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const showNotice = (...args) => P.showNotice(...args);
    const tr = (...args) => P.tr(...args);
    const fill = (text, vars) => Object.keys(vars).reduce((out, key) => out.split('{{' + key + '}}').join(String(vars[key])), text);
    const UNAVAILABLE = ['effectsLibraryUnavailable', "Not available: this server's FFmpeg lacks this effect"];
    const TRANSITION_UNAVAILABLE = ['transitionUnavailable', "Not available: this server's FFmpeg lacks this transition"];
    const NEEDS_CLIP = ['effectsLibraryNeedsClip', 'Select a picture clip first, or drop the effect on one.'];
    const DROP_ON_CLIP = ['effectsLibraryDropOnClip', 'Drop it on a picture clip.'];
    const DROP_ON_CUT = ['effectsLibraryDropOnCut', 'Drop a transition on the cut between two clips on one track.'];
    const NEEDS_CUT = ['effectsLibraryTransitionNeedsClip', 'Select the picture clip before the cut first, or drop the transition on a cut.'];
    // Generated transition icons (VideoStudioIcons.transition, 30×18); none without the icon module (Node checks).
    const transitionIcon = id => (window.VideoStudioIcons && window.VideoStudioIcons.transition ? window.VideoStudioIcons.transition(id, 30) : '');
    const FACE_W = 256, FACE_H = 144;
    const SECTIONS = { effect: ['effectsPicture', 'Colour and picture'], look: ['looks', 'Looks'] };

    // The tab shows what the model holds in sections: the effects, the looks, then one per transition category.
    // data-kind says what a section belongs to: the panel shows the transitions or all others (CSS).
    function sections() {
        const model = Lib.model(), effects = model.filter(group => group.kind !== 'transition'), items = effects.flatMap(group => group.items.map(entry => Object.assign({}, entry, { group: group.label_key })));
        const own = [['effect', items.filter(entry => !entry.look)], ['look', items.filter(entry => entry.look)]].map(([kind, list]) => ({ kind, id: kind, title: SECTIONS[kind], items: list }));
        return own.concat(model.filter(group => group.kind === 'transition').map(group => ({ kind: 'transition', id: 'tx-' + group.category, title: [group.label_key, group.category], items: group.items })));
    }
    const searchOf = (s, kind) => String((kind === 'transition' ? s.txSearch : s.fxSearch) || '').trim().toLowerCase();
    const showsTransitions = s => s.libraryTab === 'transitions';
    // Items are buttons with aria-disabled (not disabled), so an unavailable one keeps its title for pointer and keyboard
    // users. The glyph stands until the tile's picture is painted, and stays where there is no WebGL.
    function itemMarkup(s, entry, off) {
        const name = tr(s, entry.label_key, entry.key), disabled = off || !entry.available, reason = entry.transition ? TRANSITION_UNAVAILABLE : UNAVAILABLE;
        const glyph = entry.transition ? transitionIcon(entry.transition) : icon(entry.effect === 'lut' ? 'lut' : entry.effect === 'color' ? 'sliders' : entry.effect === 'chroma_key' ? 'key' : 'effects', 20);
        const title = entry.available ? '' : ` title="${esc(s, name + ' (' + tr(s, reason[0], reason[1]) + ')')}"`;
        return `<li><button type="button" class="vs-tile vs-fxlib-item${entry.transition ? ' vs-fxlib-transition' : ''}" data-effect-item="${esc(s, entry.key)}" draggable="${!disabled}" aria-disabled="${disabled}"${title}><span class="vs-tile-pic vs-fx-pic" aria-hidden="true">${glyph}<canvas data-face width="${FACE_W}" height="${FACE_H}"></canvas></span><span class="vs-tile-name">${esc(s, name)}</span></button></li>`;
    }
    function renderEffectsLibrary(s) {
        const host = s.q && s.q('[data-effects-library]');
        if (!host) return;
        const off = !!s.readonly || !s.project, find = typeof host.querySelector === 'function' ? selector => host.querySelector(selector) : () => null;
        const search = tr(s, showsTransitions(s) ? 'transitionsSearch' : 'effectsSearchOnly', showsTransitions(s) ? 'Search transitions' : 'Search effects');
        const head = `<div class="vs-panel-search"><label class="vs-search vs-fxlib-search">${icon('search', 16)}<input type="search" data-effects-search placeholder="${esc(s, tr(s, 'search', 'Search'))}" aria-label="${esc(s, search)}" value="${esc(s, s.fxSearch || '')}"></label></div>`;
        if (!find('[data-effects-groups]')) host.innerHTML = head + '<div class="vs-panel-scroll" data-effects-groups></div>';
        const groupsHost = find('[data-effects-groups]'), hits = { effect: 0, transition: 0 };
        const markup = sections().map(section => {
            const kind = section.kind === 'transition' ? 'transition' : 'effect', query = searchOf(s, kind), title = tr(s, section.title[0], section.title[1]), id = esc(s, 'vs-fxlib-' + s.id + '-' + section.id);
            const words = entry => [tr(s, entry.label_key, entry.key), entry.key, title, entry.group ? tr(s, entry.group, entry.category) : ''].join(' ').toLowerCase();
            const items = section.items.filter(entry => !query || words(entry).includes(query));
            hits[kind] += items.length;
            return items.length ? `<section class="vs-fxlib-group" data-kind="${section.kind}" aria-labelledby="${id}"><h3 id="${id}" class="vs-group-title">${esc(s, title)}</h3><ul class="vs-tiles is-choice vs-fxlib-list">${items.map(entry => itemMarkup(s, entry, off)).join('')}</ul></section>` : '';
        }).join('');
        const none = kind => (hits[kind] ? '' : `<div class="vs-empty" data-kind="${kind}"><strong>${esc(s, tr(s, 'noMatches', 'Nothing matches'))}</strong><p>${esc(s, tr(s, 'cmdNoneHint', 'Try another word.'))}</p></div>`);
        const note = (kind, key, fallback) => (hits[kind] ? `<p class="vs-note" data-kind="${kind}">${esc(s, tr(s, key, fallback))}</p>` : '');
        const body = markup + none('effect') + none('transition') + note('effect', 'effectsClickNote', 'A click puts the effect on the selected clip. It can also be dragged onto any clip.') + note('transition', 'transitionsClickNote', 'A click puts the transition behind the selected clip. It can also be dragged onto a cut.');
        // renderUI calls this after every edit; unchanged markup is not redrawn, so focus, hover and pictures stay.
        const target = groupsHost || host, next = groupsHost ? body : head + body;
        if (target._vsMarkup !== next) {
            const active = typeof document !== 'undefined' && typeof target.contains === 'function' && target.contains(document.activeElement) ? document.activeElement.dataset.effectItem : '';
            target._vsMarkup = next;
            target.innerHTML = next;
            if (active) find(`[data-effect-item="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
        }
        if (groupsHost) paintFaces(s);
    }
    // The tab changed: effects and transitions each keep their own search and their own place.
    function syncEffectsTab(s) {
        const host = s.q && s.q('[data-effects-library]'), field = host && host.querySelector('[data-effects-search]'), scroller = host && host.querySelector('[data-effects-groups]');
        if (!field || !scroller || (s.libraryTab !== 'effects' && s.libraryTab !== 'transitions')) return;
        const kind = showsTransitions(s) ? 'transition' : 'effect', places = scroller._vsPlaces || (scroller._vsPlaces = {});
        if (scroller._vsKind !== kind) {
            scroller._vsKind = kind;
            field.value = (kind === 'transition' ? s.txSearch : s.fxSearch) || '';
            field.setAttribute('aria-label', kind === 'transition' ? tr(s, 'transitionsSearch', 'Search transitions') : tr(s, 'effectsSearchOnly', 'Search effects'));
            scroller.scrollTop = places[kind] || 0;
        }
        paintFaces(s);
    }

    /* ---- pictures on the tiles: the real shaders on a picture of the project */
    // What each effect is shown with: strong enough to see it on a small picture.
    const DEMO = {
        color: { exposure: .1, contrast: 1.15, saturation: 1.6, temperature: 7600 }, blur: { radius: .03 }, sharpen: { strength: 1 }, vignette: { amount: .42, size: .8 },
        chroma_key: { color: '#00b140', similarity: .25, smoothness: .08, spill: .6 }, lut: { lut: 'builtin:teal_orange', intensity: 1 }
    };
    // A resting transition shows both pictures: those that pass through a colour or a point rest before their middle.
    const REST = { black: .1, fadewhite: .11, fadegrays: .4, circlecrop: .17, rectcrop: .2, pixelize: .3, radial: .38, zoomin: .24, diagtl: .62, diagbr: .62 };
    const LOOP_MS = 1700, RUN_MS = 1100, SWEEP_MS = 900, STEPS = 600, SLICE_MS = 6;
    // The person in front of the green screen, one of the app's own stickers.
    const FIGURE = 'emotion-surprised';
    const studios = new WeakMap(); // s -> what the faces need (see studioOf)
    const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const newCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

    // Two landscapes for a project without pictures: a coast in the evening and a lake below northern lights.
    const samples = [];
    function sampleCanvas(index) {
        if (samples[index]) return samples[index];
        const w = 512, h = 288, canvas = newCanvas(w, h), ctx = canvas.getContext('2d'), night = index === 1;
        const fall = (y0, y1, stops) => { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach(([at, color]) => g.addColorStop(at, color)); return g; };
        const glow = (x, y, r, color) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
        const horizon = h * .62;
        ctx.fillStyle = night ? fall(0, horizon, [[0, '#071226'], [.6, '#0f3346'], [1, '#2a6a6c']]) : fall(0, horizon, [[0, '#2b4a78'], [.45, '#7f86a8'], [.8, '#f0b183'], [1, '#ffd9a0']]);
        ctx.fillRect(0, 0, w, h);
        if (night) {
            for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(255,255,255,${.25 + (i * 37 % 60) / 100})`; ctx.fillRect(i * 173 % w, i * 97 % (h * .42), 1.2, 1.2); }
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < 150; i++) {
                const x = i / 150 * w * 1.1 - 20, y = h * (.3 + .1 * Math.sin(i / 21) + .05 * Math.sin(i / 7)), tall = h * (.2 + .1 * Math.sin(i / 11));
                ctx.fillStyle = fall(y - tall, y + 14, [[0, 'rgba(120,90,220,0)'], [.45, 'rgba(70,170,190,.10)'], [.9, 'rgba(80,255,170,.26)'], [1, 'rgba(80,255,170,0)']]);
                ctx.fillRect(x, y - tall, 9, tall + 14);
            }
            ctx.globalCompositeOperation = 'source-over';
        } else { glow(w * .68, horizon - 14, 190, 'rgba(255,214,140,.85)'); ctx.fillStyle = '#fff3d2'; ctx.beginPath(); ctx.arc(w * .68, horizon - 18, 13, 0, 7); ctx.fill(); }
        const ridge = (base, size, seed, color) => {
            ctx.fillStyle = color;
            ctx.beginPath(); ctx.moveTo(0, horizon + 1);
            for (let x = 0; x <= w; x += 3) ctx.lineTo(x, base - size * (.5 + .5 * Math.sin(x / 71 + seed)) - size * .38 * Math.abs(Math.sin(x / 33 + seed * 2)) - size * .12 * Math.abs(Math.sin(x / 9 + seed)));
            ctx.lineTo(w, horizon + 1); ctx.fill();
        };
        (night ? [[52, 1.4, '#1d4a55'], [34, 4.1, '#12323f'], [16, 2.2, '#0a1c28']] : [[50, 4.4, '#b58d92'], [34, 1.2, '#7c6580'], [15, 3.3, '#443f5e']]).forEach(([size, seed, color]) => ridge(horizon, size, seed, color));
        // The water: the sky upside down, darker, with streaks of light.
        ctx.save(); ctx.translate(0, horizon * 2); ctx.scale(1, -1); ctx.globalAlpha = .75; ctx.drawImage(canvas, 0, 0, w, horizon, 0, horizon - (h - horizon), w, h - horizon); ctx.restore();
        ctx.fillStyle = night ? fall(horizon, h, [[0, 'rgba(4,16,26,.25)'], [1, 'rgba(3,9,18,.8)']]) : fall(horizon, h, [[0, 'rgba(70,60,96,.15)'], [1, 'rgba(24,28,58,.75)']]);
        ctx.fillRect(0, horizon, w, h - horizon);
        for (let i = 0; i < 70; i++) { const y = horizon + 3 + (i * 61 % 100) / 100 * (h - horizon), near = (y - horizon) / (h - horizon); ctx.fillStyle = night ? `rgba(130,255,200,${.05 + near * .07})` : `rgba(255,220,170,${.07 + near * .12})`; ctx.fillRect((night ? i * 137 % w : w * .68 + Math.sin(i * 5) * (20 + near * 90)) - 14, y, 16 + near * 34, 1 + near * 1.4); }
        samples[index] = canvas;
        return canvas;
    }
    const sampleURLs = [];
    function samplePicture(index) { return sampleURLs[index] || (sampleURLs[index] = sampleCanvas(index).toDataURL('image/jpeg', .9)); }

    // The first picture of the tiles is the selected clip, else the first one on the timeline or in the media. The others
    // are candidates for the second picture of a transition, the clips behind it first.
    function pictureURLs(s) {
        const usable = asset => !!asset && (asset.kind === 'video' || asset.kind === 'image') && !!asset.has_poster && !window.VideoStudioMedia.isArtwork(asset) && P.posterURL;
        if (!s.project) return [''];
        const byId = new Map(s.project.assets.map(asset => [asset.id, asset])), found = s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null;
        const order = track => track.clips.slice().sort((a, b) => a.start - b.start).map(clip => byId.get(clip.asset_id));
        const pool = Array.from(new Set(s.project.tracks.filter(track => track.kind === 'video').flatMap(order).concat(s.project.assets))).filter(usable);
        const own = found && byId.get(found.clip.asset_id), lane = found && found.track.kind !== 'audio' ? found.track.clips.filter(clip => clip.start > found.clip.start).sort((a, b) => a.start - b.start).map(clip => byId.get(clip.asset_id)) : [];
        const first = usable(own) ? own : pool[0], others = Array.from(new Set(lane.filter(usable).concat(pool))).filter(asset => asset !== first).slice(0, 8);
        return [first ? P.posterURL(s, first) : ''].concat(others.map(asset => P.posterURL(s, asset)));
    }
    function studioOf(s) {
        let studio = studios.get(s);
        if (!studio) { studio = { gl: undefined, canvas: null, source: null, wanted: '', entries: new Map(), faces: new Map(), tables: new Map(), visible: new Set(), waiting: new Set(), queue: [], raf: 0, live: null, observer: null, timer: 0, guests: new Set() }; studios.set(s, studio); }
        return studio;
    }
    // The table of a built-in look (builtin:<id>) or of a LUT of the project (its asset id).
    function fetchTable(s, ref) {
        const own = /^builtin:/.test(ref) ? null : ((s.project && s.project.assets) || []).find(asset => asset.id === ref && asset.kind === 'lut');
        const url = own ? P.previewMediaURL(s, own) : /^builtin:/.test(ref) ? '/api/desktop/video-studio/luts/builtin/' + encodeURIComponent(ref.replace(/^builtin:/, '')) + '.cube' : '';
        if (!url) return Promise.reject(new Error('lut_not_found'));
        return fetch(url, { credentials: 'same-origin', signal: s.abort.signal }).then(response => (response.ok ? response.text() : Promise.reject(new Error('lut_http')))).then(text => window.VideoStudioPicture.parseCube(text));
    }
    function painterOf(s, studio) {
        if (studio.gl !== undefined) return studio.gl;
        studio.canvas = newCanvas(FACE_W, FACE_H);
        studio.gl = window.VideoStudioCompositor ? window.VideoStudioCompositor.create(studio.canvas, {
            loadLUT: ref => {
                if (!studio.tables.has(ref)) studio.tables.set(ref, fetchTable(s, ref));
                return studio.tables.get(ref);
            },
            onResource: () => {
                studio.waiting.forEach(key => studio.queue.push(key));
                studio.waiting.clear();
                pump(s);
                const guests = Array.from(studio.guests);
                studio.guests.clear();
                guests.forEach(again => again());
            }
        }) : null;
        return studio.gl;
    }
    const loaded = url => new Promise(resolve => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => resolve(null); img.src = url; });
    // Every source is drawn to the size of a face once: the shaders then read a small picture, and a transition can take
    // pictures of any shape.
    function coverCanvas(img) {
        const canvas = newCanvas(FACE_W, FACE_H), ctx = canvas.getContext('2d'), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, scale = Math.max(FACE_W / w, FACE_H / h);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, (FACE_W - w * scale) / 2, (FACE_H - h * scale) / 2, w * scale, h * scale);
        return canvas;
    }
    // The mean colour of the four quarters, to find a second picture that is easy to tell from the first.
    function tones(canvas) {
        const small = newCanvas(2, 2), ctx = small.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, 2, 2);
        return ctx.getImageData(0, 0, 2, 2).data;
    }
    function mostDifferent(first, others) {
        const own = tones(first), far = others.map(canvas => tones(canvas).reduce((sum, value, i) => sum + Math.abs(value - own[i]), 0) / 12), clear = far.findIndex(value => value > 55);
        return others[clear >= 0 ? clear : far.indexOf(Math.max(...far))];
    }
    async function loadSource(s, studio, urls, key) {
        const sticker = window.AuraStickerLibrary && window.AuraStickerLibrary.url ? window.AuraStickerLibrary.url(FIGURE, true) : '';
        const [figure, first, ...rest] = await Promise.all([sticker, ...urls].map(url => (url ? loaded(url) : null)));
        if (s.disposed || studio.wanted !== key) return;
        const a = coverCanvas(first || sampleCanvas(0)), others = rest.filter(Boolean).map(coverCanvas);
        const green = newCanvas(FACE_W, FACE_H), ctx = green.getContext('2d');
        ctx.fillStyle = '#00b140';
        ctx.fillRect(0, 0, FACE_W, FACE_H);
        if (figure) { const size = FACE_H * 1.02; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(figure, (FACE_W - size) / 2, FACE_H - size * .97, size, size); }
        studio.source = { key, serial: (studio.source ? studio.source.serial : 0) + 1, a, b: others.length ? mostDifferent(a, others) : coverCanvas(sampleCanvas(1)), green };
        studio.faces.clear();
        studio.queue = Array.from(studio.visible);
        pump(s);
    }
    const layer = (id, el, effects) => {
        const clip = { id, x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1, fit: 'cover', start: 0, offset: 0, duration: 60, effects: (effects || []).map(([effect, params]) => ({ id: effect, on: true, params })) };
        return { clip, asset: { id, kind: 'image', width: FACE_W, height: FACE_H }, el, ready: true, state: FX().clipState(clip, 0, { width: FACE_W, height: FACE_H, fps: 30 }) };
    };
    // Paints one scene into the shared canvas; false while a table still loads.
    function compose(studio, layers) {
        studio.gl.frame({ project: { width: FACE_W, height: FACE_H }, frame: 0, width: FACE_W, height: FACE_H, effectCap: 0, layers });
        return !studio.gl.pending();
    }
    const single = item => ({ trackId: item.clip.id, items: [item], transition: null });
    function paintTransition(studio, type, progress) {
        const { a, b, serial } = studio.source, transition = { type, progress, index: Math.round(progress * STEPS), duration: STEPS, out: layer('a' + serial, a), inc: layer('b' + serial, b) };
        return compose(studio, [{ trackId: 'pair', items: [], transition }]);
    }
    // The studio paints for other parts too (the look tiles and the clip strip of the colour workspace). picture is a canvas of
    // FACE_W x FACE_H, effects a list of [id, params]. Returns the shared canvas, to be copied at once, or null: without
    // WebGL, and while a table is loading (again is then called once it may be there).
    function studioPicture(s, picture, effects, again) {
        const studio = studioOf(s);
        if (s.disposed || !painterOf(s, studio)) return null;
        if (compose(studio, [single(layer('guest', picture, effects))])) return studio.canvas;
        if (again) studio.guests.add(again);
        return null;
    }
    // Another project: its own LUTs are loaded anew.
    (P.onProject = P.onProject || []).push(s => {
        const studio = studios.get(s);
        if (!studio) return;
        Array.from(studio.tables.keys()).forEach(ref => { if (!/^builtin:/.test(ref)) studio.tables.delete(ref); });
        if (studio.gl && studio.gl.clearCustomLUTs) studio.gl.clearCustomLUTs();
    });
    function snapshot(canvas) { const copy = newCanvas(FACE_W, FACE_H); copy.getContext('2d').drawImage(canvas, 0, 0); return copy; }
    // A face: { after, before }. before is the picture without the effect, for the comparison under the pointer.
    function makeFace(studio, entry) {
        const { a, green, serial } = studio.source;
        if (entry.transition) return paintTransition(studio, entry.transition, REST[entry.transition] || .5) ? { after: snapshot(studio.canvas) } : null;
        const params = Object.assign({}, DEMO[entry.effect] || {}, entry.params);
        if (entry.effect === 'chroma_key') return compose(studio, [single(layer('a' + serial, a)), single(layer('g' + serial, green, [['chroma_key', params]]))]) ? { after: snapshot(studio.canvas), before: green, split: .5 } : null;
        // Sharpening shows on a soft picture.
        const soft = entry.effect === 'sharpen';
        let before = a;
        if (soft) { compose(studio, [single(layer('a' + serial, a, [['blur', { radius: .008 }]]))]); before = snapshot(studio.canvas); }
        return compose(studio, [single(layer('a' + serial, a, [[entry.effect, params]]))]) ? { after: snapshot(studio.canvas), before } : null;
    }
    // The face with the untouched picture left of `at` (0 to 1); line marks the border.
    function drawFace(el, face, at, line) {
        const canvas = el.querySelector('[data-face]'), ctx = canvas.getContext('2d'), x = Math.round((at || 0) * FACE_W);
        ctx.drawImage(face.after, 0, 0);
        if (x > 0 && face.before) ctx.drawImage(face.before, 0, 0, x, FACE_H, 0, 0, x, FACE_H);
        if (line) { ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x - 2, 0, 4, FACE_H); ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, 0, 2, FACE_H); }
        el.firstElementChild.classList.add('is-painted');
    }
    const restFace = (el, face) => drawFace(el, face, face.split || 0, false);
    const tileOf = (s, key) => { const host = s.q('[data-effects-groups]'); return host && host.querySelector(`[data-effect-item="${CSS.escape(key)}"]`); };
    // Paints waiting faces in small slices between the frames.
    function pump(s) {
        const studio = studioOf(s);
        if (studio.raf || !studio.source || !studio.queue.length || s.disposed) return;
        studio.raf = requestAnimationFrame(() => {
            studio.raf = 0;
            if (s.disposed || !painterOf(s, studio)) { studio.queue = []; return; }
            const until = performance.now() + SLICE_MS;
            while (studio.queue.length && performance.now() < until) {
                const key = studio.queue.shift(), el = tileOf(s, key), entry = studio.entries.get(key);
                if (!el || !entry) continue;
                let face = studio.faces.get(key);
                if (!face) {
                    face = makeFace(studio, entry);
                    if (!face) { studio.waiting.add(key); continue; }
                    studio.faces.set(key, face);
                }
                if (!studio.live || studio.live.key !== key) restFace(el, face);
            }
            pump(s);
        });
    }
    // Called after every render, tab change and selection: faces are only made for tiles in view.
    function paintFaces(s) {
        const host = s.q('[data-effects-groups]');
        if (!host || !host.clientHeight || typeof IntersectionObserver !== 'function') return;
        const studio = studioOf(s);
        if (!studio.observer) {
            studio.observer = new IntersectionObserver(entries => {
                entries.forEach(entry => {
                    const key = entry.target.dataset.effectItem;
                    if (!entry.isIntersecting) { studio.visible.delete(key); return; }
                    studio.visible.add(key);
                    if (!studio.faces.has(key)) studio.queue.push(key);
                });
                pump(s);
            }, { root: host, rootMargin: '120px 0px' });
        }
        if (!studio.entries.size) sections().forEach(section => section.items.forEach(entry => studio.entries.set(entry.key, entry)));
        host.querySelectorAll('[data-effect-item]').forEach(el => {
            if (el._vsWatched) return;
            el._vsWatched = true;
            const face = studio.faces.get(el.dataset.effectItem);
            if (face) restFace(el, face);
            studio.observer.observe(el);
        });
        const urls = pictureURLs(s), key = urls.join('|') || 'sample';
        if (studio.wanted === key) return;
        studio.wanted = key;
        loadSource(s, studio, urls, key);
    }
    /* One tile lives at a time: a transition runs in a loop, an effect shows before and after where the pointer is. */
    function rest(s) {
        const studio = studioOf(s), live = studio.live;
        if (!live) return;
        studio.live = null;
        cancelAnimationFrame(live.raf);
        const el = tileOf(s, live.key), face = studio.faces.get(live.key);
        if (el && face) restFace(el, face);
    }
    function live(s, el, at) {
        const studio = studioOf(s), key = el.dataset.effectItem, entry = studio.entries.get(key), face = studio.faces.get(key);
        if (!face || !entry || !studio.gl) return;
        if (!studio.live || studio.live.key !== key) { rest(s); studio.live = { key, raf: 0, from: performance.now(), at: null }; }
        const now = studio.live;
        now.at = at;
        if (at != null && !entry.transition) { cancelAnimationFrame(now.raf); now.raf = 0; drawFace(el, face, at, true); return; }
        if (now.raf || calm()) return;
        const step = time => {
            now.raf = 0;
            if (studio.live !== now || s.disposed || !el.isConnected) return;
            const passed = time - now.from;
            if (entry.transition) {
                paintTransition(studio, entry.transition, Math.max(0, Math.min(1, passed % LOOP_MS / RUN_MS)));
                el.querySelector('[data-face]').getContext('2d').drawImage(studio.canvas, 0, 0);
            } else {
                if (passed >= SWEEP_MS) { rest(s); return; }
                const p = passed / SWEEP_MS;
                drawFace(el, face, 1 - p * p * (3 - 2 * p), true);
            }
            now.raf = requestAnimationFrame(step);
        };
        now.raf = requestAnimationFrame(step);
    }
    function wireFaces(s, panel, signal) {
        const itemAt = event => (event.target.closest ? event.target.closest('[data-effect-item]') : null);
        panel.addEventListener('pointermove', event => {
            const el = event.pointerType === 'touch' || event.buttons ? null : itemAt(event);
            if (!el) { rest(s); return; }
            const rect = el.firstElementChild.getBoundingClientRect();
            live(s, el, Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)));
        }, { signal, passive: true });
        panel.addEventListener('pointerleave', () => rest(s), { signal });
        panel.addEventListener('focusin', event => { const el = itemAt(event); if (el && el.matches(':focus-visible')) live(s, el, null); }, { signal });
        panel.addEventListener('focusout', () => rest(s), { signal });
        const scroller = panel.querySelector('[data-effects-groups]');
        if (scroller) scroller.addEventListener('scroll', () => { const places = scroller._vsPlaces || (scroller._vsPlaces = {}); places[scroller._vsKind || 'effect'] = scroller.scrollTop; }, { signal, passive: true });
    }
    // Another clip is selected: its picture comes onto the tiles once the choice has settled.
    (P.onSelection = P.onSelection || []).push(s => {
        const studio = studioOf(s);
        clearTimeout(studio.timer);
        studio.timer = setTimeout(() => { if (!s.disposed && s.project && (s.libraryTab === 'effects' || s.libraryTab === 'transitions')) paintFaces(s); }, 220);
    });
    (P.onDispose = P.onDispose || []).push(s => {
        const studio = studios.get(s);
        if (!studio) return;
        clearTimeout(studio.timer);
        cancelAnimationFrame(studio.raf);
        if (studio.live) cancelAnimationFrame(studio.live.raf);
        if (studio.observer) studio.observer.disconnect();
        if (studio.gl) studio.gl.dispose();
        studios.delete(s);
    });
    function dropTarget(s, clipId) {
        const found = s.project && clipId ? T().clipFor(s.project, clipId) : null;
        return found && found.track.kind !== 'audio' && !found.track.locked ? found : null;
    }
    // Adds one effect entry to a visual clip in one undo step (VideoStudioInspectorEffects.addEntry: complete params with
    // the item's values on top) and selects the clip, so the inspector shows the new entry. A chroma_key entry goes to stack index 0.
    function addEffectTo(s, clipId, effectId, params) {
        if (!s.project) return false;
        if (s.readonly) { showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return false; }
        const found = clipId ? T().clipFor(s.project, clipId) : null;
        if (!found || found.track.kind === 'audio') { showNotice(s, NEEDS_CLIP[0], NEEDS_CLIP[1], false); return false; }
        const limit = (FX().LIMITS && FX().LIMITS.effectsPerClip) || 8;
        if ((found.clip.effects || []).length >= limit) { showNotice(s, 'effectsLibraryFull', 'This clip already has 8 effects. Remove one first.', false); return false; }
        const ok = P.applyEdit(s, 'add effect', project => window.VideoStudioInspectorEffects.addEntry(project, found.clip.id, effectId, Object.assign({}, params || {})), () => [found.clip.id]);
        if (ok && s.app && s.app.getBoundingClientRect().width <= 920 && P.setInspectorOpen) P.setInspectorOpen(s, true, false);
        return ok;
    }
    // Sets a library transition on the cut after the outgoing clip (index §4.9) in one undo step through P.applyTransition,
    // which checks the following clip and the length and selects the outgoing clip. An existing transition keeps its
    // length, a new one gets VideoStudioInspector.transitionLength; without a picture clip NEEDS_CUT names the cut (2f).
    function addTransitionTo(s, clipId, type) {
        if (!s.project) return false;
        if (s.readonly) { showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return false; }
        const found = clipId ? T().clipFor(s.project, clipId) : null;
        if (!found || found.track.kind === 'audio') { showNotice(s, NEEDS_CUT[0], NEEDS_CUT[1], false); return false; }
        if (found.track.locked) { P.showReason(s, 'locked'); return false; }
        const order = found.track.clips.slice().sort((a, b) => a.start - b.start), next = order[order.indexOf(found.clip) + 1] || null;
        const ok = !!P.applyTransition(s, type, I().transitionLength(s.project, found.clip, next).value, found.clip.id);
        if (ok && s.app && s.app.getBoundingClientRect().width <= 920 && P.setInspectorOpen) P.setInspectorOpen(s, true, false);
        return ok;
    }
    function addLibraryItem(s, clipId, entry) {
        if (!entry) return false;
        if (s.readonly) { showNotice(s, 'readonly', 'Read-only mode prevents editing.', true); return false; }
        const reason = entry.transition ? TRANSITION_UNAVAILABLE : UNAVAILABLE;
        if (!entry.available) { showNotice(s, reason[0], reason[1], false); return false; }
        return entry.transition ? addTransitionTo(s, clipId, entry.transition) : addEffectTo(s, clipId, entry.effect, entry.params);
    }
    function tellAdded(s, clipId, entry) {
        const found = T().clipFor(s.project, clipId), asset = found && s.project.assets.find(item => item.id === found.clip.asset_id);
        const clip = !found ? '' : found.clip.text ? String(found.clip.text).split('\n')[0] : asset ? String(P.assetDisplayName ? P.assetDisplayName(s, asset) : asset.name).replace(/\.[a-z0-9]{2,5}$/i, '') : '';
        showNotice(s, '', fill(tr(s, 'effectApplied', '{{name}} is on “{{clip}}”.'), { name: tr(s, entry.label_key, entry.key), clip }), false, { kind: 'ok' });
    }
    // A LUT asset dropped on a timeline clip (or added with its + to the selected clip) adds a lut effect with it.
    function dropLUTAsset(s, asset, trackId, at) {
        let clipId = s.selectedClipId;
        if (trackId) {
            const track = s.project.tracks.find(entry => entry.id === trackId), frame = Math.floor(Number(at));
            const hit = track && Number.isFinite(frame) ? track.clips.find(clip => frame >= clip.start && frame < clip.start + clip.duration) : null;
            if (!hit) { showNotice(s, DROP_ON_CLIP[0], DROP_ON_CLIP[1], false); return false; }
            clipId = hit.id;
        }
        return addEffectTo(s, clipId, 'lut', { lut: asset.id });
    }
    // .cube upload errors (multipart or Desktop file): true when the body was a LUT error and a notice explains it.
    function lutUploadNotice(s, body) {
        const code = body && body.code;
        if (code === 'invalid_lut') {
            // One notice with the line (Task 14's lutInvalid); ParseCube errors always name one, the end of the file counting as
            // the line after the last.
            const line = Math.max(1, Math.floor(Number(body.line) || 0));
            showNotice(s, '', fill(tr(s, 'lutInvalid', 'This .cube file cannot be used: line {{line}} is not valid.'), { line }), true);
            return true;
        }
        if (code === 'lut_size_limit') { showNotice(s, 'lutTooLarge', 'A .cube file may be at most 16 MB.', true); return true; }
        if (code === 'lut_count_limit') { showNotice(s, 'lutCountLimit', 'A project holds at most 32 LUTs. Remove one first.', true); return true; }
        return false;
    }
    function wireEffectsLibrary(s) {
        const panel = s.q('[data-effects-library]'), timeline = s.q('[data-timeline]'), signal = s.abort.signal;
        if (!panel || !timeline) return;
        renderEffectsLibrary(s);
        panel.addEventListener('input', event => { if (event.target.matches('[data-effects-search]')) { s[showsTransitions(s) ? 'txSearch' : 'fxSearch'] = event.target.value; renderEffectsLibrary(s); } }, { signal });
        wireFaces(s, panel, signal);
        const itemEl = event => (event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-effect-item]') : null);
        const clipEl = event => (event.target && typeof event.target.closest === 'function' ? event.target.closest('[data-clip-id]') : null);
        panel.addEventListener('dragstart', event => {
            const el = itemEl(event);
            if (!el) return;
            const entry = el.getAttribute('aria-disabled') === 'true' ? null : Lib.item(el.dataset.effectItem);
            if (!entry) { event.preventDefault(); return; }
            event.dataTransfer.setData(entry.transition ? TRANSITION_MIME : MIME, entry.key);
            event.dataTransfer.effectAllowed = 'copy';
            rest(s);
            if (event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(el.firstElementChild, 20, 20);
        }, { signal });
        // The first click counts, so a double-click adds once too; a keyboard click (Enter or Space) has detail 0. After a
        // mouse click the keys belong to the editor again: Space plays instead of adding the item once more.
        panel.addEventListener('click', event => {
            const el = itemEl(event), entry = el && event.detail <= 1 ? Lib.item(el.dataset.effectItem) : null;
            if (el && event.detail > 0 && s.app) s.app.focus({ preventScroll: true });
            if (!entry) return;
            const clipId = s.selectedClipId;
            if (addLibraryItem(s, clipId, entry)) tellAdded(s, clipId, entry);
        }, { signal });
        const dragging = (event, type) => Array.from(event.dataTransfer && event.dataTransfer.types || []).includes(type);
        const clear = () => timeline.querySelectorAll('.vs-clip.is-effect-drop, .vs-clip.is-cut-drop-before, .vs-clip.is-cut-drop-after').forEach(el => el.classList.remove('is-effect-drop', 'is-cut-drop-before', 'is-cut-drop-after'));
        // The cut under the pointer for a transition (index §4.9): the hovered clip's first half is its cut with the clip
        // before it, the second half its cut with the clip after it (Lib.cutAt), or null.
        const cutUnder = event => {
            const el = clipEl(event), found = el && s.project ? T().clipFor(s.project, el.dataset.clipId) : null;
            if (!found) return null;
            const rect = el.getBoundingClientRect(), side = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
            const cut = Lib.cutAt(s.project, found.track.id, found.clip.id, side);
            return cut ? { el, side, cut, locked: !!found.track.locked } : null;
        };
        // The timeline's own dragover runs first (it was attached first) and offers a move. An effect is a copy onto the
        // clip under the pointer, and a transition a copy onto the cut nearest to the pointer.
        timeline.addEventListener('dragover', event => {
            const effect = dragging(event, MIME), transition = dragging(event, TRANSITION_MIME);
            if (!effect && !transition) return;
            clear();
            event.preventDefault();
            if (transition) {
                const hit = s.readonly ? null : cutUnder(event), ok = !!hit && !hit.locked;
                event.dataTransfer.dropEffect = ok ? 'copy' : 'none';
                if (ok) hit.el.classList.add('is-cut-drop-' + hit.side);
                return;
            }
            const clip = clipEl(event), ok = !!clip && !s.readonly && !!dropTarget(s, clip.dataset.clipId);
            event.dataTransfer.dropEffect = ok ? 'copy' : 'none';
            if (ok) clip.classList.add('is-effect-drop');
        }, { signal });
        timeline.addEventListener('dragleave', event => { if (!timeline.contains(event.relatedTarget)) clear(); }, { signal });
        timeline.addEventListener('drop', event => {
            const effect = dragging(event, MIME), transition = dragging(event, TRANSITION_MIME);
            if (!effect && !transition) return;
            clear();
            event.preventDefault();
            if (transition) {
                const entry = Lib.item(event.dataTransfer.getData(TRANSITION_MIME)), hit = cutUnder(event);
                if (!entry || !entry.transition) return;
                if (!hit && !s.readonly) { showNotice(s, DROP_ON_CUT[0], DROP_ON_CUT[1], false); return; }
                addLibraryItem(s, hit ? hit.cut.out.id : '', entry);
                return;
            }
            const clip = clipEl(event), entry = Lib.item(event.dataTransfer.getData(MIME));
            if (!entry) return;
            if (!clip) { showNotice(s, DROP_ON_CLIP[0], DROP_ON_CLIP[1], false); return; }
            addLibraryItem(s, clip.dataset.clipId, entry);
        }, { signal });
        window.addEventListener('dragend', clear, { signal });
    }

    Object.assign(P, { syncEffectsTab, samplePicture, renderEffectsLibrary, wireEffectsLibrary, addEffectTo, addTransitionTo, addLibraryItem, dropLUTAsset, lutUploadNotice, studioPicture });
})();
