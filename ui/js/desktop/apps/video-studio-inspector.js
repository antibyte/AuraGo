(function () {
    'use strict';

    // The inspector's markup. One row grid for every value: label, control, value, keyframe mark.
    // - render writes a head (name, enable switch, menu), the tabs of the clip's kind and one section per topic. All sections
    //   of a clip are in the DOM; the open tab (data-itab on the panel) decides which ones show.
    // - Values are the numbers at the playhead (v.keyframes). A number field shows its unit in a .vs-shown twin on top of it,
    //   because an input cannot; a .vs-mate slider beside a number field edits the same value.
    // - What only the app knows (selection, sound partner, media facts) comes in v.effects.panel
    //   (video-studio-inspector-effects.js). Everything here also runs in Node without a DOM.
    const MARGIN = 0.04;
    const BOX = ['x', 'y', 'width', 'height'];
    const FONTS = ['Arial', 'Georgia', 'Trebuchet MS', 'Impact', 'Verdana', 'Courier New'];
    const round6 = value => Math.round(value * 1e6) / 1e6;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    const Time = () => window.VideoStudioTime;
    const Effects = () => window.VideoStudioEffects;
    // Kept for app parts and tests; the project is optional (30 fps when missing).
    function formatTime(frames, project) { return Time().formatTime(frames, project); }
    function parseTime(text, project) { return Time().parseTime(text, project); }
    function formatSeconds(frames, locale, project) { return Time().formatSeconds(frames, project, locale); }
    function aspectLabel(width, height) {
        const gcd = (a, b) => b ? gcd(b, a % b) : a, d = gcd(width, height) || 1;
        return width && height ? `${width / d}:${height / d}` : '';
    }

    // Rounds the size first and keeps position + size within the frame even after float rounding.
    function fitAxis(position, size) {
        let value = round6(clamp(Number(position) || 0, 0, 1 - size));
        for (let i = 0; i < 4 && value + size > 1; i++) value = Math.max(0, round6(value - 1e-6));
        return value;
    }
    function clampBox(box) {
        const width = round6(clamp(Number(box.width) || 0, 0.01, 1)), height = round6(clamp(Number(box.height) || 0, 0.01, 1));
        return { x: fitAxis(box.x, width), y: fitAxis(box.y, height), width, height };
    }

    function presetBox(anchor, box) {
        const w = Number(box.width) || 1, h = Number(box.height) || 1;
        const place = (code, size) => code === 'c' || code === 'm' ? (1 - size) / 2 : code === 't' || code === 'l' ? Math.min(MARGIN, 1 - size) : 1 - size - MARGIN;
        const row = String(anchor || 'mc')[0], col = String(anchor || 'mc')[1];
        return { x: round6(clamp(place(col, w), 0, Math.max(0, 1 - w))), y: round6(clamp(place(row, h), 0, Math.max(0, 1 - h))) };
    }

    function scaleBox(box, size, aspect) {
        const ratio = Number(aspect) > 0 ? Number(aspect) : (Number(box.height) || 1) / (Number(box.width) || 1);
        let width = clamp(Number(size) || 0.01, 0.01, 1), height = width * ratio;
        if (height > 1) { width /= height; height = 1; }
        const cx = (Number(box.x) || 0) + (Number(box.width) || 0) / 2, cy = (Number(box.y) || 0) + (Number(box.height) || 0) / 2;
        return clampBox({ x: cx - width / 2, y: cy - height / 2, width, height });
    }

    function findOverlaySlot(project, start, duration) {
        const overlays = (project.tracks || []).filter(track => track.kind === 'overlay');
        const end = start + duration;
        const free = overlays.find(track => !track.locked && (track.clips || []).every(clip => clip.start + clip.duration <= start || clip.start >= end));
        if (free) return { trackId: free.id };
        return overlays.length < 4 ? { create: true } : null;
    }

    // Front-most visual track on top (it paints last), audio tracks below.
    function displayTracks(tracks) {
        const list = tracks || [];
        return list.filter(track => track.kind !== 'audio').reverse().concat(list.filter(track => track.kind === 'audio'));
    }

    function insertIndexFor(tracks, kind) {
        const list = tracks || [];
        if (kind !== 'video') return list.length;
        for (let i = list.length - 1; i >= 0; i--) if (list[i].kind === 'video') return i + 1;
        const overlay = list.findIndex(track => track.kind === 'overlay');
        return overlay >= 0 ? overlay : 0;
    }

    /* ---- building blocks */
    const num = (v, value, digits) => (Number(value) || 0).toLocaleString((v && v.locale) || 'en', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    const panelOf = v => (v.effects && v.effects.panel) || {};
    const named = (v, key, fallback, name) => v.tr(key, fallback).split('{{name}}').join(name);
    const keysText = (v, combo) => (panelOf(v).keys ? panelOf(v).keys(combo) : '');
    // A section with its fold, like P.rows.section. note stays beside the title; summary only shows while the section is
    // folded. Both are inside the button, so the whole head folds.
    function section(v, spec, body) {
        const id = v.esc(spec.id), folds = v.folds, open = !folds ? true : spec.id in folds ? !!folds[spec.id] : !spec.closed;
        const reset = v.esc(named(v, 'sectionReset', 'Reset {{name}}', spec.title));
        const note = (spec.note ? `<small>${spec.note}</small>` : '') + (spec.summary ? `<small class="is-fold">${v.esc(spec.summary)}</small>` : '');
        const undo = panelOf(v).resets && panelOf(v).resets.has(spec.id) ? `<button type="button" class="vs-icon-button vs-section-reset" data-reset="${id}" aria-label="${reset}" title="${reset}">${v.icon('reset', 16)}</button>` : '';
        return `<section class="vs-insp-section${spec.cls ? ' ' + spec.cls : ''}" data-sec="${id}"${spec.itab ? ` data-itab="${v.esc(spec.itab)}"` : ''}${spec.attrs ? ' ' + spec.attrs : ''}><h3><button type="button" class="vs-section-toggle" data-fold="${id}" aria-expanded="${open}">${v.icon('chevronRight', 16)}<span>${v.esc(spec.title)}</span>${note}</button>${undo}</h3><div class="vs-section-body"${open ? '' : ' hidden'}>${body}</div></section>`;
    }
    function slider(v, field, label, min, max, step, value, output, extra) {
        return `<label class="vs-slider"><span>${v.esc(label)}</span><input type="range" data-field="${field}" min="${min}" max="${max}" step="${step}" value="${value}"${extra || ''}><output>${v.esc(output)}</output></label>`;
    }
    // [number, unit] as a number field shows it (digits -1: one decimal where the value has one); an empty field shows its
    // placeholder.
    function shownText(raw, digits, unit, locale, empty) {
        return raw === '' || raw == null ? [empty || '', ''] : [digits < 0 ? (Number(raw) || 0).toLocaleString(locale || 'en', { maximumFractionDigits: 1 }) : num({ locale }, raw, digits), unit];
    }
    // A number field with its unit. o: {attr, label, name, min, max, step, value, def, lock, path, digits, unit, mate, empty, title, cls}.
    // The control's own attribute comes first and the value last.
    function field(v, o) {
        const [text, unit] = shownText(o.value, o.digits, o.unit, v.locale, o.empty), own = o.name && o.name !== o.label ? ` aria-label="${v.esc(o.name)}"` : '';
        const input = `<input type="number" ${o.attr} min="${o.min}" max="${o.max}" step="${o.step}"${o.def == null ? '' : ` data-default="${o.def}"`}${own}${o.empty ? ` placeholder="${v.esc(o.empty)}"` : ''}${o.title ? ` title="${v.esc(o.title)}"` : ''} value="${o.value}"${o.lock || ''}>`;
        const shown = `<span class="vs-shown" aria-hidden="true" data-digits="${o.digits}" data-unit="${v.esc(o.unit)}">${v.esc(text)}${unit ? `<small>${v.esc(unit)}</small>` : ''}</span>`;
        return `<div class="vs-kf-field${o.mate ? ' has-mate' : ''}${o.cls ? ' ' + o.cls : ''}"><label class="vs-field"${o.title ? ` title="${v.esc(o.title)}"` : ''}><span>${v.esc(o.label)}</span>${input}${shown}</label>${o.mate || ''}${o.path ? keyframeTools(v, o.path, o.name || o.label) : ''}</div>`;
    }
    // The slider beside a number field. It has no value of its own and is not reached by Tab: the field is the value.
    function mate(id, min, max, step, value, def, lock) {
        return `<input type="range" class="vs-mate" data-mate="${id}" min="${min}" max="${max}" step="${step}" value="${clamp(Number(value) || 0, min, max)}" data-default="${def}"${id === 'mask.w' || id === 'mask.h' ? ' data-fill="amount"' : ''} tabindex="-1" aria-hidden="true"${lock ? ' disabled' : ''}>`;
    }
    const iconButton = (v, icon, label, attrs) => `<button type="button" class="vs-button is-dense is-square" ${attrs} aria-label="${v.esc(label)}" title="${v.esc(label)}">${v.icon(icon, 18)}</button>`;
    // One line of an action list. off: false, or the reason why it is not possible.
    function action(v, attrs, icon, label, keys, off) {
        return `<button type="button" ${attrs}${off ? ` disabled title="${v.esc(off)}"` : ''}>${v.icon(icon, 18)}<span>${v.esc(label)}</span>${keys ? `<small>${v.esc(keys)}</small>` : ''}</button>`;
    }
    const facts = (v, rows) => `<dl class="vs-facts">${rows.map(([label, value]) => `<div><dt>${v.esc(label)}</dt><dd title="${v.esc(value)}">${v.esc(value)}</dd></div>`).join('')}</dl>`;
    const hint = (v, icon, text, attrs) => `<p class="vs-hint${icon ? ' has-icon' : ''}"${attrs || ''}>${icon ? v.icon(icon, 16) : ''}<span>${v.esc(text)}</span></p>`;
    // The control state of one path, or of several paths joined by spaces (a colour wheel's x and y):
    // - animated when any of them is;
    // - on a key when every animated one is;
    // - prev and next are the nearest previous and next key over the animated ones.
    function controlFor(kf, path) {
        const list = String(path).split(' ').map(item => kf && kf.controls[item]).filter(Boolean);
        if (!list.length) return null;
        if (list.length === 1) return list[0];
        const animated = list.filter(c => c.animated), pick = (values, fn) => { const known = values.filter(value => value != null); return known.length ? fn(...known) : null; };
        return { animated: animated.length > 0, onKey: animated.length > 0 && animated.every(c => c.onKey), prev: pick(animated.map(c => c.prev), Math.max), next: pick(animated.map(c => c.next), Math.min), value: null };
    }
    // A value of an effect the clip does not have yet ("effects.+color.exposure"): nothing is animated, and the first
    // keyframe adds the effect.
    const GHOST = Object.freeze({ animated: false, onKey: false, prev: null, next: null, value: null });
    function controlOf(kf, path) { return controlFor(kf, path) || (String(path).startsWith('effects.+') ? GHOST : null); }
    // Stopwatch, diamond and previous/next keyframe buttons of one keyframable value (spec §8.2); path may list several
    // paths joined by spaces (a colour wheel's x and y; controlFor). v.keyframes is
    // P.keyframeView(s) (video-studio-keyframes.js), which also keeps these buttons in sync while the playhead moves; they
    // are disabled while the playhead is outside the clip; a lock leaves the jumps on. Without v.keyframes nothing is drawn.
    function keyframeTools(v, path, name) {
        const kf = v.keyframes, c = kf && controlOf(kf, path);
        if (!c) return '';
        const text = (key, fallback) => v.esc(v.tr(key, fallback).split('{{name}}').join(name));
        const off = kf.locked || !kf.inside;
        const button = (action, cls, iconName, label, extra, disabled) => `<button type="button" class="vs-kf-button${cls}" data-kf-path="${v.esc(path)}" data-kf-action="${action}" aria-label="${label}" title="${label}"${extra}${disabled ? ' disabled' : ''}>${v.icon(iconName, 14)}</button>`;
        const stopwatch = c.animated ? text('keyframeStopwatchOff', 'Stop animating {{name}} (keeps the value at the playhead)') : text('keyframeStopwatch', 'Animate {{name}}');
        const key = c.onKey ? text('keyframeRemove', 'Remove the keyframe of {{name}} at the playhead') : text('keyframeAdd', 'Add a keyframe for {{name}} at the playhead');
        const outside = kf.inside ? '' : ` title="${v.esc(v.tr('keyframeOutside', 'Move the playhead into the clip to set keyframes.'))}"`;
        return `<span class="vs-kf-tools" role="group" aria-label="${v.esc(name)}"${outside}>${button('stopwatch', ' vs-kf-stopwatch', 'stopwatch', stopwatch, ` aria-pressed="${c.animated}"`, off)}${button('key', '', c.onKey ? 'diamondFilled' : 'diamond', key, ` aria-pressed="${c.onKey}" data-kf-on="${c.onKey}"`, off)}${button('prev', '', 'chevronLeft', text('keyframePrev', 'Previous keyframe of {{name}}'), '', !kf.inside || c.prev == null)}${button('next', '', 'chevronRight', text('keyframeNext', 'Next keyframe of {{name}}'), '', !kf.inside || c.next == null)}</span>`;
    }

    /* ---- the values of a clip at the playhead */
    // at: the clip's state with keyframes evaluated (without v.keyframes the clip's own fields). An animated value cannot
    // change while the playhead is outside the clip: no keyframe can be set there.
    function stateOf(v, clip) {
        const kf = v.keyframes, at = kf ? kf.state : clip;
        const value = (path, fallback) => { const number = Number(at[path]); return at[path] == null || !Number.isFinite(number) ? fallback : number; };
        const frozen = paths => !!kf && !kf.inside && paths.some(path => kf.controls[path] && kf.controls[path].animated);
        const lock = paths => (frozen(paths) ? ` disabled title="${v.esc(v.tr('keyframeOutside', 'Move the playhead into the clip to set keyframes.'))}"` : '');
        return { at, value, frozen, lock };
    }
    const percent = value => round6((Number(value) || 0) * 100);
    // The pad point the box stands on, or ''. The middle wins when several fit (a full frame).
    const ANCHORS = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
    function anchorOf(box) {
        const near = anchor => { const place = presetBox(anchor, box); return Math.abs(place.x - box.x) < 0.006 && Math.abs(place.y - box.y) < 0.006; };
        return near('mc') ? 'mc' : ANCHORS.find(near) || '';
    }

    /* ---- Picture */
    // The default place is the full frame on a video track and the middle on the others, where a size has no default.
    function positionSection(v, clip, track) {
        const { at, value, frozen, lock } = stateOf(v, clip), isText = !!clip.text, boxLock = lock(BOX), film = track.kind === 'video';
        const label = name => v.tr(name === 'x' || name === 'y' ? 'box_' + name : name, name.toUpperCase());
        const box = { x: value('x', 0), y: value('y', 0), width: value('width', 1), height: value('height', 1) }, near = anchorOf(box), middle = presetBox('mc', box);
        const size = Math.round(box.width * 100), rotation = Math.round(value('rotation', 0)), opacity = Math.round(value('opacity', 1) * 100);
        const pad = ANCHORS.map(anchor => { const name = v.esc(v.tr('pos_' + anchor, anchor)); return `<button type="button" data-position="${anchor}" aria-pressed="${near === anchor}" title="${name}" aria-label="${name}"${frozen(BOX) ? ' disabled' : ''}><i></i></button>`; }).join('');
        const axes = BOX.map(name => { const wide = name === 'width' || name === 'height'; return field(v, { attr: `data-field="${name}"`, label: label(name), min: wide ? 1 : 0, max: 100, step: 0.5, def: film || wide ? null : percent(middle[name]), cls: film || !wide ? '' : 'is-free', value: percent(box[name]), lock: lock([name]), path: name, digits: wide ? -1 : 1, unit: ' %' }); }).join('');
        const line = (path, name, html) => `<div class="vs-kf-line">${html}${keyframeTools(v, path, name)}</div>`;
        const sizeName = v.tr('size', 'Size'), rotationName = v.tr('rotation', 'Rotation'), opacityName = v.tr('opacity', 'Opacity'), fill = v.tr('fillFrame', 'Full frame');
        const rows = (isText ? '' : line(BOX.join(' '), sizeName, slider(v, 'size', sizeName, 5, 100, 1, size, size + ' %', boxLock + ' data-default="100"')))
            + line('rotation', rotationName, slider(v, 'rotation', rotationName, -180, 180, 1, rotation, rotation + '°', lock(['rotation']) + ' data-default="0"'))
            + line('opacity', opacityName, slider(v, 'opacity', opacityName, 0, 100, 1, opacity, opacity + ' %', lock(['opacity']) + ' data-default="100"'));
        const fit = isText ? '' : `<div class="vs-choices"><div class="vs-segmented" role="group" aria-label="${v.esc(v.tr('fit', 'Fit'))}"><button type="button" data-fit="contain" aria-pressed="${clip.fit !== 'cover'}">${v.esc(v.tr('contain', 'Contain'))}</button><button type="button" data-fit="cover" aria-pressed="${clip.fit === 'cover'}">${v.esc(v.tr('cover', 'Cover'))}</button></div><button type="button" class="vs-button is-dense is-square" data-action="fill-frame" aria-label="${v.esc(fill)}"${boxLock || ` title="${v.esc(fill)}"`}>${v.icon('fill', 18)}</button></div>`;
        const summary = [isText ? '' : size + ' %', rotation ? rotation + '°' : '', opacity === 100 ? '' : opacityName + ' ' + opacity + ' %'].filter(Boolean).join(', ');
        return section(v, { id: 'position', itab: 'picture', title: v.tr('sectionPosition', 'Position and size'), summary }, `<div class="vs-pad-row"><div class="vs-position-grid" role="group" aria-label="${v.esc(v.tr('position', 'Position'))}">${pad}</div><div class="vs-pad-values">${axes}</div></div>${rows}${fit}`);
    }
    // Crop in the picture (2c): toggles the stage's crop overlay (P.setCropMode). It needs the playhead in the clip.
    function cropModeButton(v) {
        const outside = !!v.keyframes && !v.keyframes.inside;
        const title = outside ? v.tr('cropModeOutside', 'Move the playhead into the selected clip to crop it in the picture.') : v.tr('cropMode', 'Crop in the picture');
        return `<button type="button" class="vs-chip-button vs-crop-mode" data-action="crop-mode" aria-pressed="${!!v.cropMode}" title="${v.esc(title)}"${outside ? ' disabled' : ''}>${v.icon('crop', 18)}<span>${v.esc(v.tr('cropInPicture', 'Crop in the picture'))}</span></button>`;
    }
    // Crop and flip (spec §5.3, §8.1): percent of the source picture. The edits run in video-studio-inspector-effects.js.
    const CROP = [['l', 'side_l', 'Left'], ['t', 'side_t', 'Top'], ['r', 'side_r', 'Right'], ['b', 'side_b', 'Bottom']];
    function cropSection(v, clip) {
        const { at, lock } = stateOf(v, clip), crop = (at && at.crop) || clip.crop || {};
        const rows = CROP.map(([side, key, english]) => {
            const value = percent(crop[side]), off = lock(['crop.' + side]);
            return field(v, { attr: `data-crop="${side}"`, label: v.tr(key, english), name: v.tr('crop_' + side, side), min: 0, max: 95, step: 0.1, value, lock: off, path: 'crop.' + side, digits: -1, unit: ' %', mate: mate('crop.' + side, 0, 95, 1, value, 0, off) });
        }).join('');
        const flip = (axis, icon) => iconButton(v, icon, v.tr('flip_' + axis, axis), `data-flip="${axis}" aria-pressed="${!!clip['flip_' + axis]}"`);
        const most = Math.round(Math.max(...CROP.map(([side]) => percent(crop[side]))));
        const summary = [most ? most + ' %' : '', clip.flip_h ? v.tr('flip_h', 'Flip horizontally') : '', clip.flip_v ? v.tr('flip_v', 'Flip vertically') : ''].filter(Boolean).join(', ');
        return section(v, { id: 'crop', itab: 'picture', title: v.tr('crop', 'Crop'), summary }, `${rows}<div class="vs-choices">${cropModeButton(v)}${flip('h', 'flipH')}${flip('v', 'flipV')}</div>`);
    }

    // Blend mode and mask (2d; spec §5.3, §8.1; plan index §4.22). Titles and stickers take both.
    // - A mode the server's FFmpeg cannot export is disabled with a title, except the clip's own mode, which still shows.
    // - blendJoins: during a transition between clips of different modes, the overlap composites Normal; a hint says so.
    // - Edit mask in the picture (P.setMaskMode, video-studio-mask.js) needs the playhead inside the clip.
    // - MASK_FIELDS: [path suffix, label key, field min, field max, factor from the stored value to the field].
    const MASK_FIELDS = Object.freeze([['x', 'mask_x', -100, 100, 100], ['y', 'mask_y', -100, 100, 100], ['w', 'mask_w', 1, 200, 100], ['h', 'mask_h', 1, 200, 100], ['rotation', 'mask_rotation', -360, 360, 1], ['feather', 'mask_feather', 0, 50, 100]]);
    const MASK_ROWS = { x: ['box_x', 'X', ' %'], y: ['box_y', 'Y', ' %'], w: ['width', 'Width', ' %'], h: ['height', 'Height', ' %'], rotation: ['rotation', 'Rotation', '°'], feather: ['mask_feather', 'Feather', ' %'] };
    const MASK_SHAPES = [['none', 'mask_none', 'None', 'maskNone'], ['rect', 'mask_rect', 'Rectangle', 'maskRect'], ['ellipse', 'mask_ellipse', 'Ellipse', 'maskEllipse']];
    const blendOf = clip => (clip && clip.blend) || 'normal';
    function blendJoins(track, clip) {
        const ordered = ((track && track.clips) || []).slice().sort((a, b) => a.start - b.start), index = ordered.findIndex(item => item.id === clip.id);
        const joined = (out, into) => !!out && !!into && !!out.transition && !!out.transition.type && out.transition.type !== 'none' && blendOf(out) !== blendOf(into);
        return index >= 0 && (joined(ordered[index], ordered[index + 1]) || joined(ordered[index - 1], ordered[index]));
    }
    function maskModeButton(v, clip) {
        const kf = v.keyframes, outside = !!kf && !kf.inside, name = v.tr('maskMode', 'Edit mask in the picture');
        const title = outside && clip.mask ? v.tr('maskModeOutside', 'Move the playhead into the selected clip to edit its mask in the picture.') : name;
        return `<button type="button" class="vs-chip-button vs-mask-mode" data-action="mask-mode" aria-pressed="${!!v.maskMode && !!clip.mask}" title="${v.esc(title)}"${!clip.mask || outside ? ' disabled' : ''}>${v.icon('mask', 18)}<span>${v.esc(v.tr('maskInPicture', 'Edit in the picture'))}</span></button>`;
    }
    function blendSection(v, clip, track) {
        const { at, lock } = stateOf(v, clip), current = blendOf(clip), unavailable = v.tr('blendUnavailable', "This server's FFmpeg cannot export this blend mode."), modes = Effects().blendModes();
        const options = modes.map(mode => `<option value="${v.esc(mode.id)}"${mode.id === current ? ' selected' : ''}${!mode.available && mode.id !== current ? ' disabled' : ''}${mode.available ? '' : ` title="${v.esc(unavailable)}"`}>${v.esc(v.tr(mode.label_key, mode.id))}</option>`).join('');
        const joins = blendJoins(track, clip) ? hint(v, 'info', v.tr('blendTransitionHint', 'During a transition between clips with different blend modes, the overlap uses Normal.'), ' data-blend-hint') : '';
        const stored = clip.mask || null, mask = stored ? (at && at.mask) || stored : null, shape = stored ? stored.shape : 'none', maskName = v.tr('mask', 'Mask'), base = name => { const spec = Effects().base && Effects().base('mask.' + name); return spec && spec.default != null ? spec.default : 0; };
        const shapes = MASK_SHAPES.map(([id, key, fallback, icon]) => { const name = v.esc(v.tr(key, fallback)); return `<button type="button" data-mask-set="${id}" aria-pressed="${shape === id}" aria-label="${name}" title="${name}">${v.icon(icon, 16)}</button>`; }).join('');
        const rows = mask ? MASK_FIELDS.map(([name, key, min, max, factor]) => {
            const [short, english, unit] = MASK_ROWS[name], value = round6((Number(mask[name]) || 0) * factor), off = lock(['mask.' + name]), def = round6(base(name) * factor);
            return field(v, { attr: `data-mask-field="${name}"`, label: v.tr(short, english), name: v.tr(key, name), min, max, step: 0.1, def, value, lock: off, path: 'mask.' + name, digits: -1, unit, mate: mate('mask.' + name, min, max, name === 'feather' ? 0.5 : 1, value, def, off) });
        }).join('') : '';
        const invertName = v.esc(v.tr('mask_invert', 'Invert mask'));
        const invert = stored ? `<div class="vs-switch-row"><span>${invertName}</span><button type="button" class="vs-switch" role="switch" data-mask-invert aria-checked="${!!stored.invert}" aria-label="${invertName}"></button></div>` : '';
        const mode = modes.find(item => item.id === current), shapeRow = MASK_SHAPES.find(item => item[0] === shape);
        const summary = [current === 'normal' || !mode ? '' : v.tr(mode.label_key, mode.id), stored && shapeRow ? maskName + ' ' + v.tr(shapeRow[1], shapeRow[2]) : ''].filter(Boolean).join(', ');
        return section(v, { id: 'blend', itab: 'picture', title: v.tr('sectionBlend', 'Blend and mask'), summary, cls: 'vs-blend' }, `<label class="vs-blend-field"><span>${v.esc(v.tr('blend', 'Blend mode'))}</span><select data-blend>${options}</select></label>${joins}<div class="vs-mask" role="group" aria-label="${v.esc(maskName)}"><div class="vs-wide-row"><span>${v.esc(maskName)}</span><div class="vs-segmented vs-icon-segmented vs-mask-set" role="group" aria-label="${v.esc(v.tr('mask_shape', 'Mask shape'))}">${shapes}</div></div>${rows}${invert}<div class="vs-choices"${stored ? '' : ' hidden'}>${maskModeButton(v, clip)}</div></div>`);
    }

    /* ---- Motion */
    // In and out animations (2e; spec §5.6, §8.1; plan index §4.24) for every visual clip, titles and stickers included.
    // ANIM_SIDES rows are [side, clip field, label key, fallback, short label key, fallback]. Each side has:
    //   - a preset list: None plus the registry presets (VideoStudioEffects.animPresets). A preset the server's FFmpeg
    //     cannot export is disabled with a title, except the clip's own, which stays selectable so it still shows.
    //   - a length slider in timeline frames over VideoStudioAnim.frameRange (0.2 to 3 s), shown while the side has one.
    //   - [data-anim-clamped]: while the stored length is longer than half the clip, the render plays it over half the
    //     clip (VideoStudioAnim.spans), and this hint says so (animClampText; U+00A0 keeps the number with its unit).
    // The edits run in video-studio-inspector-effects.js (P.animChange, P.liveAnimDuration).
    const ANIM_SIDES = Object.freeze([['in', 'anim_in', 'animIn', 'In animation', 'animStart', 'At the start'], ['out', 'anim_out', 'animOut', 'Out animation', 'animEnd', 'At the end']]);
    function animClampText(v, clip, side) {
        const anim = clip && clip['anim_' + side], played = anim ? window.VideoStudioAnim.spans(clip)[side] : 0;
        if (!anim || !(Number(anim.duration) > played)) return '';
        return v.tr('animClamped', 'This clip is short: the animation plays over {{seconds}}\xa0s, half the clip.').split('{{seconds}}').join(formatSeconds(played, v.locale, v.project));
    }
    function animSection(v, clip) {
        const A = window.VideoStudioAnim;
        if (!A) return '';
        const range = A.frameRange(v.project), unavailable = v.tr('animUnavailable', "This server's FFmpeg cannot export this animation."), lengthName = v.tr('animLength', 'Length'), names = [];
        const sides = ANIM_SIDES.map(([side, key, labelKey, fallback, shortKey, shortText]) => {
            const anim = clip[key] || null, current = anim ? anim.preset : 'none', name = v.tr(labelKey, fallback), clamped = animClampText(v, clip, side);
            const option = (id, label, available) => { if (anim && id === current) names.push(label); return `<option value="${v.esc(id)}"${id === current ? ' selected' : ''}${!available && id !== current ? ' disabled' : ''}${available ? '' : ` title="${v.esc(unavailable)}"`}>${v.esc(label)}</option>`; };
            const options = option('none', v.tr('none', 'None'), true) + Effects().animPresets().map(preset => option(preset.id, v.tr(preset.label_key, preset.id), preset.available)).join('');
            const frames = anim ? clamp(Math.round(Number(anim.duration)) || range.default, range.min, range.max) : range.default;
            return `<div class="vs-anim-side${anim ? '' : ' is-off'}" data-anim-side="${side}"><label class="vs-field vs-anim-preset"><span class="vs-fx-subhead">${v.esc(v.tr(shortKey, shortText))}</span><select data-anim-preset="${side}" aria-label="${v.esc(name)}">${options}</select></label><label class="vs-slider vs-anim-length"><span>${v.esc(lengthName)}</span><input type="range" data-anim-duration="${side}" min="${range.min}" max="${range.max}" step="1" value="${frames}" aria-label="${v.esc(name + ': ' + lengthName)}"${anim ? '' : ' disabled'}><output>${v.esc(formatSeconds(frames, v.locale, v.project))} s</output></label><p class="vs-hint has-icon vs-anim-clamped" data-anim-clamped="${side}"${clamped ? '' : ' hidden'}>${v.icon('info', 16)}<span>${v.esc(clamped)}</span></p></div>`;
        }).join('');
        return section(v, { id: 'anim', itab: 'motion', title: v.tr('animation', 'Animation'), summary: names.join(', '), cls: 'vs-anim-section' }, `<div class="vs-anim">${sides}</div>`);
    }

    // Speed ramp presets (spec §8.1): [preset id, label key, glyph path on a 36×24 box, fast at the top].
    const RAMP_PRESET_BUTTONS = [['none', 'ramp_none', 'M4 12h28'], ['ramp_up', 'ramp_up', 'M4 19c12 0 16-3 28-14'], ['ramp_down', 'ramp_down', 'M4 5c12 11 16 14 28 14'], ['slow_middle', 'ramp_slow_middle', 'M4 5c8 0 6 14 14 14s6-14 14-14'], ['custom', 'ramp_custom', 'M4 17l8-9 8 6 12-9']];
    // Which preset a ramp still is: the points a preset would give at this length. A changed ramp is a custom one.
    function rampName(clip) {
        if (!Effects().hasRamp(clip)) return 'none';
        const K = window.VideoStudioKeyframeEdit, ramp = clip.ramp || [];
        const same = (list, speed) => list && list.length === ramp.length && list.every((point, i) => Math.abs(point.f - ramp[i].f) <= 1 && Math.abs(point.speed - ramp[i].speed) < 0.01 * speed && point.e === ramp[i].e);
        const low = Math.min(...ramp.map(point => point.speed)), high = Math.max(...ramp.map(point => point.speed));
        const hit = K && K.rampPreset ? [['ramp_up', low], ['ramp_down', low], ['slow_middle', high]].find(([name, speed]) => same(K.rampPreset(name, clip.duration, speed), speed)) : null;
        return hit ? hit[0] : 'custom';
    }
    // Linked sound of a ramped video-track clip is muted in preview and export (index §4.18); detached sound is not.
    function rampNotice(v) { return hint(v, 'speakerOff', v.tr('rampMuted', 'The clip\'s sound is muted while it has a speed ramp. Use Detach audio to hear it at normal speed.'), ' data-ramp-notice'); }
    // Keep duration keeps the clip length; Edit in the timeline opens the speed lane.
    function rampSection(v, clip, muted) {
        const current = rampName(clip), title = v.tr('speedRamp', 'Speed ramp');
        const presets = RAMP_PRESET_BUTTONS.map(([id, key, glyph]) => { const name = v.esc(v.tr(key, id)); return `<button type="button" data-ramp-preset="${id}" aria-pressed="${id === current}" aria-label="${name}" title="${name}"><svg class="vs-ramp-glyph" viewBox="0 0 36 24" aria-hidden="true" focusable="false"><path d="${glyph}"/></svg></button>`; }).join('');
        const name = RAMP_PRESET_BUTTONS.find(item => item[0] === current);
        return section(v, { id: 'ramp', itab: 'motion', title, summary: current === 'none' ? '' : v.tr(name[1], current), cls: 'vs-ramp-section' }, `<div class="vs-ramp-presets" role="group" aria-label="${v.esc(title)}">${presets}</div>${keepSwitch(v, 'data-ramp-keep', v.view && v.view.keepRamp)}<div class="vs-choices"${current === 'none' ? ' hidden' : ''}><button type="button" class="vs-chip-button" data-action="ramp-edit" ${current === 'none' ? 'disabled' : ''}>${v.icon('ramp', 18)}<span>${v.esc(v.tr('rampEdit', 'Edit in the timeline'))}</span></button></div>${muted ? rampNotice(v) : ''}`);
    }
    const keepSwitch = (v, attr, on) => `<label class="vs-check"><input type="checkbox" ${attr}${on ? ' checked' : ''}><span>${v.esc(v.tr('keepDuration', 'Keep duration'))}</span></label>`;

    // Transition length (index §4.9): the slider's step, its largest value for the pair, and the length a new transition
    // gets (half a second within that largest value; an existing transition keeps its own). The effects library uses
    // the same numbers (P.addTransitionTo, video-studio-effects-library.js).
    function transitionLength(project, clip, next) {
        const rate = Time().rate(project), step = Math.max(1, Math.round(rate / 10)), longest = Math.round(rate * 3);
        const max = next ? Math.max(step, Math.min(longest, Math.min(clip.duration, next.duration) - 1)) : longest;
        return { step, max, value: clip.transition && clip.transition.duration || Math.min(Math.round(rate / 2), max) };
    }

    // The transition picker (index §4.9):
    // - A summary button shows the current type's icon and label. It opens an inline panel (v.transitionPickerOpen, view
    //   state of video-studio.js) with 'none' and one group per registry category (VideoStudioEffects.transitionGroups,
    //   read at call time).
    // - A type the server's FFmpeg lacks is disabled with a title. The clip's current one stays enabled and pressed, so
    //   it still shows and can be replaced.
    // - Labels come from label_key, icons from VideoStudioIcons.transition. Without a following clip the summary is
    //   disabled.
    const NO_TRANSITION = Object.freeze({ id: 'none', label_key: 'none', available: true });
    function transitionIcon(id) { const Icons = window.VideoStudioIcons; return Icons && Icons.transition ? Icons.transition(id, 30) : ''; }
    function transitionChoice(v, spec, current) {
        const off = !spec.available && spec.id !== current ? ' disabled' : '';
        const title = spec.available ? '' : ` title="${v.esc(v.tr('transitionUnavailable', "Not available: this server's FFmpeg lacks this transition"))}"`;
        return `<button type="button" data-transition="${v.esc(spec.id)}" aria-pressed="${current === spec.id}"${title}${off}>${transitionIcon(spec.id)}<span>${v.esc(v.tr(spec.label_key, spec.id))}</span></button>`;
    }
    // [summary button, open panel or '']
    function transitionPicker(v, current, disabled) {
        const spec = current === 'none' ? NO_TRANSITION : Effects().transition(current) || { id: current, label_key: current };
        const name = v.tr('transitionPicker', 'Choose a transition'), label = v.tr(spec.label_key, spec.id), open = !!v.transitionPickerOpen && !disabled;
        const summary = `<button type="button" class="vs-tx-summary" data-action="transition-picker" aria-expanded="${open}" aria-label="${v.esc(name)}: ${v.esc(label)}" title="${v.esc(name)}"${disabled ? ' disabled' : ''}>${transitionIcon(spec.id)}<span>${v.esc(label)}</span>${v.icon('chevronDown', 16)}</button>`;
        if (!open) return [summary, ''];
        const groups = Effects().transitionGroups().map(group => { const heading = v.tr(group.label_key, group.category); return `<div class="vs-tx-group" role="group" aria-label="${v.esc(heading)}"><h4>${v.esc(heading)}</h4><div class="vs-tx-list">${group.items.map(item => transitionChoice(v, item, current)).join('')}</div></div>`; }).join('');
        return [summary, `<div class="vs-tx-picker" data-tx-picker><div class="vs-tx-list">${transitionChoice(v, NO_TRANSITION, current)}</div>${groups}</div>`];
    }

    // Arrow keys in the open transition picker (spec §8.6; plan index §4.26.9), DOM-free:
    // - lists are the picker's lists in DOM order, [{count, columns, disabled: [bool]}], with columns measured from the
    //   layout; current is {list, index};
    // - ArrowLeft/ArrowRight: the previous/next enabled type in DOM order;
    // - ArrowUp/ArrowDown: the same column in the previous/next row. Rows run on across the lists, and the column is
    //   clamped to the target row's length. A disabled target moves on to the next row in the key's direction;
    // - Home/End: the first/last enabled type.
    // Returns {list, index}. It returns null at the ends (no wrap), for other keys and for an unknown position.
    function pickerMove(lists, current, key) {
        const cells = [], rows = [], off = [];
        (Array.isArray(lists) ? lists : []).forEach((item, list) => {
            const count = Math.max(0, Math.floor(Number(item && item.count) || 0)), columns = Math.max(1, Math.floor(Number(item && item.columns) || 1));
            off[list] = item && Array.isArray(item.disabled) ? item.disabled : [];
            for (let index = 0; index < count; index++) cells.push({ list, index, disabled: !!off[list][index] });
            for (let start = 0; start < count; start += columns) rows.push({ list, start, length: Math.min(columns, count - start) });
        });
        const pick = cell => (cell ? { list: cell.list, index: cell.index } : null);
        if (key === 'Home') return pick(cells.find(cell => !cell.disabled));
        if (key === 'End') return pick(cells.slice().reverse().find(cell => !cell.disabled));
        const at = current ? cells.findIndex(cell => cell.list === current.list && cell.index === current.index) : -1;
        if (at < 0) return null;
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
            const dir = key === 'ArrowRight' ? 1 : -1;
            for (let i = at + dir; i >= 0 && i < cells.length; i += dir) if (!cells[i].disabled) return pick(cells[i]);
            return null;
        }
        if (key !== 'ArrowUp' && key !== 'ArrowDown') return null;
        const here = cells[at], step = key === 'ArrowDown' ? 1 : -1;
        const row = rows.findIndex(r => r.list === here.list && here.index >= r.start && here.index < r.start + r.length), column = here.index - rows[row].start;
        for (let k = row + step; k >= 0 && k < rows.length; k += step) {
            const index = rows[k].start + Math.min(column, rows[k].length - 1);
            if (!off[rows[k].list][index]) return { list: rows[k].list, index };
        }
        return null;
    }

    // Without a following clip only the hint shows; without a transition the length waits hidden.
    function transitionSection(v, clip, info) {
        const current = clip.transition && clip.transition.type || 'none', next = info && info.next, length = transitionLength(v.project, clip, next), used = !!next && current !== 'none';
        const [summary, picker] = transitionPicker(v, current, !next), spec = used && Effects().transition(current);
        return section(v, { id: 'transition', itab: 'motion', title: v.tr('transitionNext', 'Transition to next clip'), summary: spec ? v.tr(spec.label_key, current) : '', cls: 'vs-tx-section' }, `<div class="vs-tx" role="group" aria-label="${v.esc(v.tr('transition', 'Transition'))}"${next ? '' : ' hidden'}><div class="vs-tx-card"><canvas data-tx-face="${v.esc(current)}" width="176" height="100" aria-hidden="true"></canvas>${summary}</div>${picker}</div><label class="vs-slider"${used ? '' : ' hidden'}><span>${v.esc(v.tr('transitionLength', 'Length'))}</span><input type="range" data-transition-duration min="${length.step}" max="${length.max}" step="1" value="${Math.min(length.value, length.max)}" ${used ? '' : 'disabled'}><output>${v.esc(formatSeconds(length.value, v.locale, v.project))} s</output></label>${next ? '' : hint(v, '', v.tr('transitionNeedsNextHint', 'Place another clip right after this one on the same track to add a transition.'))}`);
    }

    /* ---- Sound */
    // owner: the clip that plays the sound. For a film with detached, linked sound it is the clip on the audio track
    // (panel.sound); its rows carry data-clip, and video-studio-inspector-effects.js edits that clip.
    function soundSection(v, clip, asset, track, muted) {
        const partner = panelOf(v).sound || null, own = track.kind === 'audio' || asset.kind === 'video' && !!asset.has_audio && track.kind !== 'overlay' && !clip.audio_detached, title = v.tr('volume', 'Volume');
        if (!own && !partner) {
            const detached = asset.kind === 'video' && asset.has_audio && clip.audio_detached;
            const text = detached ? v.tr('soundDetached', 'The sound of this clip is detached and no longer linked.') : asset.kind === 'video' && asset.has_audio ? v.tr('soundOverlay', 'On an overlay track a clip plays without its sound.') : v.tr('soundNone', 'This clip has no sound. Put music or speech on an audio track.');
            return section(v, { id: 'sound', itab: 'sound', title }, `${hint(v, '', text)}${detached && v.caps && v.caps.reattachable ? `<div class="vs-choices"><button type="button" class="vs-chip-button" data-action="clip-reattach">${v.icon('speaker', 18)}<span>${v.esc(v.tr('reattachAudio', 'Reattach audio'))}</span></button></div>` : ''}`);
        }
        const owner = partner ? partner.clip : clip, extra = partner ? ` data-clip="${v.esc(owner.id)}"${partner.locked ? ' disabled' : ''}` : '';
        const volume = Math.round(Number(owner.volume == null ? 1 : owner.volume) * 100), rate = Time().rate(v.project), step = Math.max(1, Math.round(rate / 10));
        const maxFade = Math.max(0, Math.min(owner.duration, Math.round(rate * 5))), fade = (name, label) => slider(v, name, label, 0, maxFade, step, Math.min(maxFade, owner[name] || 0), formatSeconds(owner[name] || 0, v.locale, v.project) + ' s', ' data-default="0"' + extra);
        const where = partner ? hint(v, partner.locked ? 'lock' : '', named(v, 'soundLinked', 'The sound is linked on “{{name}}”.', partner.trackName)) : '';
        return section(v, { id: 'sound', itab: 'sound', title, summary: volume + ' %' }, `<div class="vs-minimap" data-minimap="${v.esc(owner.id)}" aria-hidden="true"><canvas></canvas><i></i></div>${slider(v, 'volume', v.tr('volume', 'Volume'), 0, 200, 1, volume, volume + ' %', ' data-default="100"' + extra)}${fade('fade_in', v.tr('fadeInSound', 'Fade in'))}${fade('fade_out', v.tr('fadeOutSound', 'Fade out'))}${where}${muted ? rampNotice(v) : ''}`);
    }

    /* ---- Clip */
    function timingSection(v, clip, asset) {
        const time = (name, label) => `<label class="vs-field" title="${v.esc(v.tr('timeHint', 'Enter seconds (4,5) or minutes:seconds (1:04.5).'))}"><span>${v.esc(label)}</span><input type="text" inputmode="decimal" spellcheck="false" data-field="${name}" value="${v.esc(formatTime(clip[name] || 0, v.project))}"></label>`;
        const offset = asset.kind === 'image' || !!clip.text ? '' : time('offset', v.tr('sourceOffset', 'Source offset'));
        return section(v, { id: 'timing', itab: 'clip', title: v.tr('sectionTime', 'Time'), summary: formatTime(clip.duration, v.project) }, time('start', v.tr('start', 'Start')) + time('duration', v.tr('duration', 'Duration')) + offset);
    }
    // The speed slider runs over powers of two: 1× is a third of the way, twice as fast is always the same distance.
    const SPEED_MATE = [-2, 4, 0.01];
    // While a ramp drives the clip, the field is empty with the placeholder "Ramp"; a typed number replaces the ramp through
    // setSpeed (one undo step). mixed: several clips with different speeds.
    function speedRow(v, attr, speed, empty) {
        return field(v, { attr, label: v.tr('speedShort', 'Speed'), name: v.tr('speed', 'Speed'), min: 0.25, max: 16, step: 0.05, def: 1, value: empty ? '' : speed, empty, digits: 2, unit: '×', title: v.tr('speedHint', 'Playback speed from 0.25 to 16×. The clip changes length unless Keep duration is on.'), mate: mate('speed', SPEED_MATE[0], SPEED_MATE[1], SPEED_MATE[2], round6(Math.log2(empty ? 1 : speed)), 0) });
    }
    function speedSection(v, clip) {
        const speed = Number(clip.speed) > 0 ? Number(clip.speed) : 1, ramped = Effects().hasRamp(clip);
        const silent = speed > 4 ? hint(v, 'speakerOff', v.tr('speedSilent', 'Audio is silent above 4× in preview and export.')) : '';
        return section(v, { id: 'speed', itab: 'clip', title: v.tr('speed', 'Speed'), summary: ramped ? v.tr('speedRampActive', 'Ramp') : num(v, speed, 2) + '×' }, `${speedRow(v, 'data-field="speed"', speed, ramped ? v.tr('speedRampActive', 'Ramp') : '')}${keepSwitch(v, 'data-speed-keep', v.view && v.view.keepSpeed)}${silent}`);
    }
    // current: the shared label of the selection, or null when the clips differ.
    function labelSection(v, current) {
        const colors = (window.VideoStudioParts && window.VideoStudioParts.LABEL_COLORS) || [], title = v.tr('label', 'Label'), nameOf = color => (color ? v.tr('color_' + color, color) : v.tr('labelNone', 'No label'));
        const swatch = color => { const name = v.esc(nameOf(color)); return `<button type="button" class="vs-swatch" data-action="clip-label" data-value="${v.esc(color)}"${color ? ` style="--vs-swatch:var(--vs-label-${v.esc(color)})"` : ''} aria-pressed="${current === color}" title="${name}" aria-label="${name}"></button>`; };
        return section(v, { id: 'label', itab: 'clip', title, summary: current ? nameOf(current) : '' }, `<div class="vs-swatches" role="group" aria-label="${v.esc(title)}">${[''].concat(colors).map(swatch).join('')}</div>`);
    }
    // The clip's commands. A button is disabled with its reason when the editor would refuse it (P.clipCapabilities).
    function actionsSection(v, clip, asset, track) {
        const caps = v.caps || {}, film = asset.kind === 'video' && !clip.text, never = v.tr('commandNotForClip', 'Not possible for this clip'), outside = v.tr('freezeOutside', 'Move the playhead inside the clip first.'), rows = [];
        if (film) rows.push(action(v, 'data-action="clip-reverse"', 'reverse', v.tr('reversePlay', 'Play backwards'), '', caps.reversible ? '' : never),
            action(v, 'data-action="clip-freeze"', 'freeze', v.tr('freezeFrame', 'Freeze frame'), '', caps.freezable ? '' : track.kind === 'video' ? outside : never),
            action(v, 'data-action="clip-export-frame"', 'frameOut', v.tr('exportFrame', 'Export frame as PNG'), '', caps.exportable ? '' : outside));
        if (film && track.kind === 'video' && asset.has_audio) rows.push(clip.audio_detached
            ? action(v, 'data-action="clip-reattach"', 'speaker', v.tr('reattachAudio', 'Reattach audio'), '', caps.reattachable ? '' : never)
            : action(v, 'data-action="clip-detach"', 'detach', v.tr('detachAudio', 'Detach audio'), '', caps.detachable ? '' : never));
        // One clip alone has nothing to be linked with.
        if (!v.caps || caps.linkable || caps.linked || v.effects && !v.effects.panel) rows.push(action(v, `data-action="clip-link" aria-pressed="${!!caps.linked}"`, caps.linked ? 'unlink' : 'link', caps.linked ? v.tr('unlink', 'Unlink') : v.tr('link', 'Link'), keysText(v, 'Ctrl L'), caps.linkable ? '' : v.tr('linkNeedsMore', 'Select two or more clips first.')));
        rows.push(action(v, `data-action="clip-disable" aria-pressed="${!!clip.disabled}"`, 'power', clip.disabled ? v.tr('enable', 'Enable') : v.tr('disable', 'Disable'), keysText(v, 'Shift E')));
        return section(v, { id: 'actions', itab: 'clip', title: v.tr('sectionActions', 'Actions') }, `<div class="vs-actions-list">${rows.join('')}</div>`);
    }
    function mediumSection(v) {
        const rows = panelOf(v).medium;
        return rows && rows.length ? section(v, { id: 'medium', itab: 'clip', title: v.tr('inspectorMedia', 'Media'), summary: rows[0][1], closed: true }, facts(v, rows)) : '';
    }

    /* ---- Text */
    function textSection(v, clip) {
        const style = clip.text_style || {}, font = style.font_family || 'Arial', size = clamp(Math.round(Number(style.font_size || 72)), 18, 220);
        const align = [['left', 'alignLeft'], ['center', 'alignCenter'], ['right', 'alignRight']].map(([value, icon]) => { const name = v.esc(v.tr(icon, value)); return `<button type="button" data-text-align="${value}" aria-pressed="${(style.alignment || 'center') === value}" title="${name}" aria-label="${name}">${v.icon(icon, 16)}</button>`; }).join('');
        const toggle = name => iconButton(v, name, v.tr(name, name), `data-text-toggle="${name}" aria-pressed="${!!style[name]}"`);
        return section(v, { id: 'text', itab: 'text', title: v.tr('textTab', 'Text'), summary: String(clip.text).split(/\r?\n/)[0], cls: 'vs-text-group' }, `<div class="vs-text-box"><textarea data-text-field="text" rows="3" aria-label="${v.esc(v.tr('titleText', 'Text'))}">${v.esc(clip.text)}</textarea></div><label class="vs-field"><span>${v.esc(v.tr('font', 'Font'))}</span><select data-text-style="font_family">${FONTS.map(name => `<option ${name === font ? 'selected' : ''}>${v.esc(name)}</option>`).join('')}</select></label><label class="vs-slider"><span>${v.esc(v.tr('size', 'Size'))}</span><input type="range" min="18" max="220" step="1" data-text-style="font_size" data-default="72" aria-label="${v.esc(v.tr('fontSize', 'Font size'))}" value="${size}"><output>${size} px</output></label><label class="vs-color"><span>${v.esc(v.tr('color', 'Color'))}</span><input type="color" data-text-style="color" value="${v.esc(style.color || '#ffffff')}"></label><div class="vs-choices"><div class="vs-segmented vs-icon-segmented" role="group" aria-label="${v.esc(v.tr('alignment', 'Alignment'))}">${align}</div>${toggle('bold')}${toggle('italic')}</div>`);
    }
    function textbackSection(v, clip) {
        const style = clip.text_style || {}, opacity = style.background_opacity == null ? 0 : Number(style.background_opacity), width = clamp(Math.round(Number(style.outline_width || 0)), 0, 32);
        const summary = [opacity ? Math.round(opacity * 100) + ' %' : '', width ? width + ' px' : ''].filter(Boolean).join(', ');
        return section(v, { id: 'textback', itab: 'text', title: v.tr('sectionBackdrop', 'Background and outline'), summary }, `<label class="vs-color"><span>${v.esc(v.tr('background', 'Background'))}</span><input type="color" data-text-style="background_color" value="${v.esc(style.background_color || '#101319')}"></label><label class="vs-slider"><span>${v.esc(v.tr('opacity', 'Opacity'))}</span><input type="range" min="0" max="1" step="0.05" data-text-style="background_opacity" data-default="0" aria-label="${v.esc(v.tr('backgroundOpacity', 'Background opacity'))}" value="${opacity}"><output>${Math.round(opacity * 100)} %</output></label><label class="vs-color"><span>${v.esc(v.tr('textOutline', 'Outline'))}</span><input type="color" data-text-style="outline_color" value="${v.esc(style.outline_color || '#000000')}"></label><label class="vs-slider"><span>${v.esc(v.tr('textOutlineWidth', 'Outline width'))}</span><input type="range" min="0" max="32" step="1" data-text-style="outline_width" data-default="0" value="${width}"><output>${width} px</output></label><div class="vs-text-status" data-text-status><span>${v.esc(v.textPending ? v.tr('textUpdating', 'Updating the title…') : v.tr('textAuto', 'Changes are applied automatically.'))}</span><button type="button" data-action="apply-text" class="vs-chip-button">${v.esc(v.tr('applyTextNow', 'Apply now'))}</button></div>`);
    }

    /* ---- several clips, a media item, nothing */
    // Mixed values say so; the first change gives every clip the same one (panel.multi, video-studio-inspector-effects.js).
    function manyBody(v, m) {
        const mixed = v.tr('mixedValue', 'Mixed'), name = v.tr('opacity', 'Opacity');
        const opacity = m.opacity ? `<label class="vs-slider${m.opacity.mixed ? ' is-mixed' : ''}"><span>${v.esc(name)}</span><input type="range" data-multi="opacity" data-fill="amount" min="0" max="100" step="1" data-default="100" value="${m.opacity.value}"${m.opacity.off ? ' disabled' : ''}><output>${v.esc(m.opacity.mixed ? mixed : m.opacity.value + ' %')}</output></label>` : '';
        const speed = m.speed ? speedRow(v, 'data-multi="speed"', m.speed.value, m.speed.ramped ? v.tr('speedRampActive', 'Ramp') : m.speed.mixed ? mixed : '').replace('vs-kf-field', m.speed.mixed ? 'vs-kf-field is-mixed' : 'vs-kf-field') + keepSwitch(v, 'data-speed-keep', v.view && v.view.keepSpeed) : '';
        const never = v.tr('commandNotForClip', 'Not possible for this clip'), rows = [
            action(v, 'data-action="clip-duplicate"', 'duplicate', v.tr('duplicate', 'Duplicate'), keysText(v, 'Ctrl D')),
            action(v, 'data-action="clip-link"', m.linked ? 'unlink' : 'link', m.linked ? v.tr('unlink', 'Unlink') : v.tr('link', 'Link'), keysText(v, 'Ctrl L'), !v.caps || v.caps.linkable ? '' : never),
            action(v, `data-action="clip-disable" aria-pressed="${m.disabled}"`, 'power', m.disabled ? v.tr('enable', 'Enable') : v.tr('disable', 'Disable'), keysText(v, 'Shift E')),
            action(v, 'data-action="clip-delete"', 'trash', v.tr('delete', 'Delete'), keysText(v, 'Del'))
        ];
        return hint(v, '', v.tr('multiHint', 'These values apply to all selected clips.'), ' data-multi-hint') + (opacity || speed ? section(v, { id: 'multi', title: v.tr('sectionShared', 'Shared') }, opacity + speed) : '')
            + labelSection(v, m.label) + section(v, { id: 'actions', title: v.tr('sectionActions', 'Actions') }, `<div class="vs-actions-list">${rows.join('')}</div>`);
    }
    function assetBody(v, info) {
        const id = panelOf(v).assetId || '', can = info.kind !== 'lut' && info.kind !== 'pending', later = v.tr('mediaPreparing', 'This media is still being prepared. Try again in a moment.'), rows = [];
        if (info.kind !== 'lut') rows.push(action(v, 'data-insp-do="source"', 'media', v.tr('openInSource', 'Open in source monitor'), '', can ? '' : later), action(v, `data-place-asset="${v.esc(id)}"`, 'plus', v.tr('addToTimeline', 'Add to timeline'), '', can ? '' : later));
        rows.push(action(v, 'data-insp-do="rename"', 'edit', v.tr('assetRename', 'Rename media')), action(v, 'data-insp-do="move"', 'folder', v.tr('moveToFolder', 'Move to folder…')), action(v, 'data-insp-do="remove"', 'trash', v.tr('removeMedia', 'Remove media…')));
        return section(v, { id: 'asset', title: v.tr('inspectorMedia', 'Media') }, facts(v, [[v.tr('moveFolderLabel', 'Folder'), info.folderPath || v.tr('mediaFolderRoot', 'Media')]].concat(info.rows.slice(0, -1).map((row, i) => (i === 3 && /^\d/.test(row[1]) ? [row[0], row[1] + ' fps'] : row)), [[v.tr('colUsage', 'Used'), /^\d+$/.test(info.rows[6][1]) ? info.rows[6][1] + '×' : info.rows[6][1]]]))) + section(v, { id: 'asset-actions', title: v.tr('sectionActions', 'Actions') }, `<div class="vs-actions-list">${rows.join('')}</div>`);
    }
    // Marker colours use the timeline palette only; anything else is not drawn.
    function palette(color) { return !!color && window.VideoStudioTimeline.LABEL_COLORS.includes(color); }
    // In and out points and markers. Set in / Set out put a point at the playhead for a mouse user (the transport hides its
    // own buttons in a narrow window).
    function rangeSection(v) {
        const io = v.inOut || {}, at = frame => (frame == null ? '–' : formatTime(frame, v.project)), used = io.in != null || io.out != null, total = (v.summary || {}).durationFrames || 0;
        const setIn = v.tr('setIn', 'Set in'), setOut = v.tr('setOut', 'Set out'), length = Math.max(0, (io.out == null ? total : io.out) - (io.in || 0));
        const rows = used ? facts(v, [[v.tr('markIn', 'In'), at(io.in)], [v.tr('markOut', 'Out'), at(io.out)], [v.tr('length', 'Length'), formatSeconds(length, v.locale, v.project) + ' s']]) : hint(v, '', v.tr('noInOut', 'No in or out point set.'));
        const clear = used ? `<div class="vs-choices"><button type="button" class="vs-chip-button" data-action="clear-inout"><span>${v.esc(v.tr('clearInOut', 'Clear in and out'))}</span></button></div>` : '';
        return section(v, { id: 'inout', title: v.tr('sectionInOut', 'In and out point'), summary: used ? at(io.in) + ' – ' + at(io.out) : '' }, `${rows}<div class="vs-choices"><button type="button" class="vs-chip-button" data-action="mark-in" title="${v.esc(setIn)} (I)">${v.icon('markIn', 18)}<span>${v.esc(v.tr('setInShort', 'Set in'))}</span></button><button type="button" class="vs-chip-button" data-action="mark-out" title="${v.esc(setOut)} (O)">${v.icon('markOut', 18)}<span>${v.esc(v.tr('setOutShort', 'Set out'))}</span></button></div>${clear}`);
    }
    function markersSection(v) {
        const markers = v.markers || [], edit = v.esc(v.tr('markerEdit', 'Edit marker…'));
        const rows = markers.map(marker => {
            const name = marker.name || v.tr('marker', 'Marker'), dot = palette(marker.color) ? ` style="--vs-marker-color:var(--vs-label-${marker.color})"` : '';
            return `<li><button type="button" data-marker-jump="${v.esc(marker.id)}" title="${v.esc(name)}"><i class="vs-marker-tag"${dot}></i><span>${v.esc(name)}</span><small>${v.esc(formatTime(marker.frame, v.project))}</small></button><button type="button" class="vs-icon-button" data-marker-edit="${v.esc(marker.id)}" title="${edit}" aria-label="${edit}">${v.icon('edit', 16)}</button></li>`;
        }).join('');
        return section(v, { id: 'markers', title: v.tr('markersList', 'Markers'), note: String(markers.length) }, rows ? `<ul class="vs-actions-list vs-marker-list">${rows}</ul>` : hint(v, '', v.tr('noMarkers', 'No markers yet. Press M at the playhead to add one.')));
    }
    function emptyBody(v) {
        const p = v.project || {}, summary = v.summary || {}, ratio = aspectLabel(Number(p.width) || 0, Number(p.height) || 0), count = panelOf(v).count;
        const tips = [['tipImport', 'Import videos, music or pictures in the library on the left.'], ['tipPlace', 'Drag media onto the timeline or use + to place it at the playhead.'], ['tipSelect', 'Select a clip to adjust timing, picture, sound and transitions here.'], ['tipExport', 'Export creates an MP4 you can download.']];
        const clips = count ? v.tr('clipsByKind', '{{picture}} picture, {{sound}} sound').split('{{picture}}').join(String(count.picture)).split('{{sound}}').join(String(count.sound)) : String(Number(summary.clipCount || 0));
        return section(v, { id: 'project', title: v.tr('projectDetails', 'Project') }, facts(v, [[v.tr('format', 'Format'), `${ratio}, ${Number(p.width || 0)}×${Number(p.height || 0)}`], [v.tr('frameRate', 'Frame rate'), Time().rateLabel(p, v.locale)], [v.tr('length', 'Length'), formatTime(summary.durationFrames || 0, v.project)], [v.tr('clips', 'Clips'), clips]]))
            + rangeSection(v) + markersSection(v) + section(v, { id: 'tips', title: v.tr('howItWorks', 'How it works'), closed: !!summary.clipCount, cls: 'vs-insp-tips' }, `<ol>${tips.map(([key, fallback]) => `<li>${v.esc(v.tr(key, fallback))}</li>`).join('')}</ol>${hint(v, '', v.tr('selectClipHint', 'Nothing selected. Click a clip on the timeline to edit it.'))}`);
    }

    /* ---- the panel */
    const TABS = Object.freeze({
        video: ['picture', 'colour', 'motion', 'sound', 'clip'], image: ['picture', 'colour', 'motion', 'clip'],
        title: ['text', 'picture', 'motion', 'clip'], audio: ['sound', 'clip']
    });
    const TAB_NAMES = { picture: ['picture', 'Picture'], colour: ['color', 'Color'], motion: ['tabMotion', 'Motion'], sound: ['sound', 'Sound'], clip: ['clipSection', 'Clip'], text: ['textTab', 'Text'] };
    const kindOf = (clip, asset, track) => (clip.text ? 'title' : track.kind === 'audio' || asset && asset.kind === 'audio' ? 'audio' : asset && asset.kind === 'image' ? 'image' : 'video');
    function tabOf(kind, itab) { const tabs = TABS[kind] || TABS.video, open = itab && itab[kind]; return tabs.includes(open) ? open : tabs[0]; }
    const tabName = (v, tab) => v.tr(TAB_NAMES[tab][0], TAB_NAMES[tab][1]);
    // The size button shows both icons; CSS picks one by aria-pressed, because the panel's size is not part of a render.
    function panelButtons(v) {
        const size = v.esc(v.tr('cmdInspectorSize', 'Change the inspector height')), close = v.esc(v.tr('inspectorClose', 'Close the inspector'));
        return `<button type="button" class="vs-icon-button vs-insp-size" data-action="inspector-size" aria-pressed="${!!(v.view && v.view.inspHalf)}" title="${size}" aria-label="${size}">${v.icon('panelHalf', 18)}${v.icon('panelFull', 18)}</button><button type="button" class="vs-icon-button vs-inspector-close" data-action="close-inspector" title="${close}" aria-label="${close}">${v.icon('close', 20)}</button>`;
    }
    function headMarkup(v, o) {
        const thumb = o.thumb ? ` style="background-image:url('${v.esc(o.thumb)}')"` : '';
        const face = o.kind === 'title' ? '<b aria-hidden="true">T</b>' : o.kind === 'audio' ? `<canvas data-insp-wave="${v.esc(o.wave || '')}" aria-hidden="true"></canvas>` : o.thumb ? '' : v.icon(o.icon, 18);
        return `<span class="vs-insp-thumb vs-kind-${v.esc(o.kind === 'title' ? 'text' : o.kind)}"${thumb}>${face}</span><div class="vs-insp-title"><strong title="${v.esc(o.tip || o.title)}">${v.esc(o.title)}</strong><span>${v.esc(o.sub)}</span></div><div class="vs-insp-actions">${o.actions || ''}${panelButtons(v)}</div>`;
    }
    // What the panel shows: {head, tabs, body, key, tab}. key names the scroll position.
    function pageOf(v) {
        const panel = panelOf(v);
        if (!v.selected) {
            const info = v.libraryAsset, name = (v.project || {}).name || v.tr('untitled', 'Untitled project');
            if (info) return { key: 'asset', tab: '', tabs: '', body: assetBody(v, info), head: headMarkup(v, { kind: info.kind === 'audio' ? 'audio' : info.kind, wave: 'asset', icon: info.icon, thumb: info.kind === 'audio' ? '' : info.thumb, title: info.name, sub: [info.rows[0][1], info.rows[1][1]].filter(text => text && text !== '—').join(', ') }) };
            return { key: 'none', tab: '', tabs: '', body: emptyBody(v), head: headMarkup(v, { kind: 'project', icon: 'project', thumb: panel.projectThumb, title: name, sub: v.tr('noClipSelected', 'No clip selected') }) };
        }
        const { clip, track } = v.selected, asset = v.asset || {}, kind = kindOf(clip, asset, track);
        const lock = track.locked ? `<p class="vs-insp-locked">${v.icon('lock', 16)}<span>${v.esc(v.tr('trackLocked', 'This track is locked. Unlock it in the timeline to edit.'))}</span></p>` : '';
        if (panel.multi) {
            const m = panel.multi, title = v.tr(m.count === 1 ? 'multiCount_one' : 'multiCount', '{{count}} clips selected').split('{{count}}').join(String(m.count));
            const names = { video: ['assetVideo', 'Video'], image: ['assetImage', 'Image'], title: ['text', 'Title'], audio: ['sound', 'Sound'] };
            const sub = m.kinds.map(([id, count]) => `${count}\u2009×\u2009${v.tr(names[id][0], names[id][1])}`).join(', ') + ', ' + formatSeconds(m.span, v.locale, v.project) + ' s';
            return { key: 'multi', tab: '', tabs: '', body: manyBody(v, m), head: headMarkup(v, { kind: v.thumb ? 'video' : 'layers', icon: 'layers', thumb: v.thumb, title, sub }) };
        }
        const title = clip.text ? clip.text.split(/\r?\n/)[0] : v.assetName || asset.name || v.tr('missingMedia', 'Missing media'), tab = tabOf(kind, v.itab), visual = track.kind !== 'audio', film = kind === 'video' && asset.kind === 'video';
        const muted = Effects().hasRamp(clip) && track.kind === 'video' && film && !!asset.has_audio && !clip.audio_detached, FX = window.VideoStudioInspectorEffects;
        const on = v.esc(v.tr('clipOn', 'Clip on')), menu = v.esc(v.tr('clipMenu', 'Clip actions'));
        const sub = v.tr('clipSpan', '{{duration}} s from {{time}}').split('{{duration}}').join(formatSeconds(clip.duration, v.locale, v.project)).split('{{time}}').join(formatTime(clip.start, v.project));
        const actions = `<button type="button" class="vs-switch" role="switch" data-action="clip-disable" aria-checked="${!clip.disabled}" aria-label="${on}" title="${v.esc(clip.disabled ? v.tr('enable', 'Enable') : v.tr('disable', 'Disable'))}" data-keys="Shift E"></button><button type="button" class="vs-icon-button" data-action="clip-menu" aria-haspopup="menu" aria-label="${menu}" title="${menu}">${v.icon('more', 18)}</button>`;
        const tabs = TABS[kind].map(id => `<button type="button" role="tab" data-itab-button="${id}" aria-selected="${id === tab}" tabindex="${id === tab ? 0 : -1}">${v.esc(tabName(v, id))}</button>`).join('');
        const body = [
            lock, clip.text ? textSection(v, clip) + textbackSection(v, clip) : '', timingSection(v, clip, asset), !clip.text && asset.kind !== 'image' ? speedSection(v, clip) : '', labelSection(v, clip.label || ''), actionsSection(v, clip, asset, track),
            visual ? positionSection(v, clip, track) : '', visual && !clip.text ? cropSection(v, clip) : '', visual ? blendSection(v, clip, track) : '',
            visual && FX ? FX.section(v, clip, track) + (kind === 'title' ? '' : FX.colourSections(v, clip)) : '',
            visual ? animSection(v, clip) : '', visual && film && track.kind === 'video' ? rampSection(v, clip, muted) : '', visual ? transitionSection(v, clip, v.transitionInfo) : '',
            kind === 'video' || kind === 'audio' ? soundSection(v, clip, asset, track, muted) : '', mediumSection(v)
        ].join('');
        return { key: kind + ':' + tab, kind, tab, tabs, body, head: headMarkup(v, { kind, wave: clip.id, icon: kind === 'image' ? 'image' : 'video', thumb: kind === 'title' || kind === 'audio' ? '' : v.thumb, title, tip: title + ' · ' + track.name, sub, actions }) };
    }

    // The control with the focus, by its data attributes and the effect it belongs to; the value of a slider is its output.
    const VOLATILE = /^data-(default|scale|fill|tip|keys|kf-on|kf-mark|wheel-[xy])$/;
    function focusOf(host) {
        const el = document.activeElement;
        if (!el || el === host || !host.contains(el)) return null;
        const output = el.tagName === 'OUTPUT', control = output ? el.parentElement.querySelector('input') : el;
        const attrs = node => Array.from(node.attributes).filter(attr => attr.name.startsWith('data-') && !VOLATILE.test(attr.name)).map(attr => `[${attr.name}="${CSS.escape(attr.value)}"]`).join('');
        const entry = control && control.closest('[data-fx-entry]'), own = control ? attrs(control) : '';
        return own ? { selector: (entry && entry !== control ? `[data-fx-entry="${CSS.escape(entry.dataset.fxEntry)}"] ` : '') + control.tagName.toLowerCase() + own, output } : null;
    }
    function focusAgain(host, memo) {
        if (!memo) return;
        const control = Array.from(host.querySelectorAll(memo.selector)).find(el => (memo.output ? el.parentElement : el).getClientRects().length), el = control && memo.output ? control.parentElement.querySelector('output') : control;
        if (!el || el.disabled) return;
        if (memo.output) el.tabIndex = 0;
        el.focus({ preventScroll: true });
    }
    // Writes markup only when it changed, or when edits have moved the controls away from it (el._vsTouched).
    function put(el, html) {
        if (el._vsHtml === html && !el._vsTouched) return false;
        el._vsHtml = html; el._vsTouched = false;
        el.innerHTML = html;
        return true;
    }
    // Shows a tab without a render: the sections follow data-itab on the panel, each tab keeps its scroll position.
    function showTab(host, tabs, kind, tab, label) {
        const root = host.closest('[data-inspector-root]'), tops = host._vsTops || (host._vsTops = {});
        if (host._vsKey) tops[host._vsKey] = host.scrollTop;
        if (root) root.dataset.itab = tab;
        host._vsKey = kind + ':' + tab;
        if (label) host.setAttribute('aria-label', label);
        tabs.querySelectorAll('[data-itab-button]').forEach(button => { const on = button.dataset.itabButton === tab; button.setAttribute('aria-selected', String(on)); button.tabIndex = on ? 0 : -1; });
        delete tabs._vsHtml;
        host.scrollTop = tops[host._vsKey] || 0;
    }
    // parts: {head, tabs}, the fixed places above the scrolling body. Without them (Node checks) the head comes first in
    // host and no tabs are written.
    function render(host, v, parts) {
        if (!host) return;
        const page = pageOf(v);
        if (!parts || !parts.head || !parts.tabs) { host.innerHTML = `<div class="vs-insp-head">${page.head}</div>${page.body}`; return; }
        const root = host.closest('[data-inspector-root]'), tops = host._vsTops || (host._vsTops = {}), top = host.scrollTop, same = host._vsKey === page.key, headFocus = focusOf(parts.head), tabFocus = focusOf(parts.tabs);
        if (put(parts.head, page.head)) focusAgain(parts.head, headFocus);
        if (put(parts.tabs, page.tabs)) focusAgain(parts.tabs, tabFocus);
        parts.tabs.hidden = !page.tabs;
        if (page.tab) { root.dataset.itab = page.tab; host.setAttribute('role', 'tabpanel'); host.setAttribute('aria-label', tabName(v, page.tab)); }
        else { delete root.dataset.itab; host.removeAttribute('role'); host.removeAttribute('aria-label'); }
        const memo = focusOf(host);
        if (host._vsKey && !same) tops[host._vsKey] = top;
        host._vsKey = page.key;
        if (put(host, page.body)) { host.scrollTop = same ? top : tops[page.key] || 0; focusAgain(host, memo); }
        else if (!same) host.scrollTop = tops[page.key] || 0;
        if (panelOf(v).paint) panelOf(v).paint(host, parts.head);
    }

    /* ---- small pictures: the waves and the transition card */
    // A canvas at the size it has on the page; null while it is hidden.
    function surface(canvas) {
        const rect = canvas.getBoundingClientRect(), ratio = window.devicePixelRatio || 1;
        if (!rect.width) return null;
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return { ctx, w, h };
    }
    // data: {peaks, perSecond}; from and seconds: the part of the source. Without shape the wave stands around the middle.
    // shape {volume, fadeIn, fadeOut} (fades as shares of the clip) draws it as the timeline does: from the bottom, with the
    // levels of the clip, and a line for its volume that stands at 75 % of the height for 100 %.
    function drawWave(canvas, data, from, seconds, shape) {
        const face = surface(canvas);
        if (!face) return;
        const { ctx, w, h } = face, style = getComputedStyle(canvas), room = shape ? h - 5 : h / 2 - 3, body = [], tip = [];
        const gain = share => shape.volume * Math.min(1, shape.fadeIn ? share / shape.fadeIn : 1) * Math.min(1, shape.fadeOut ? (1 - share) / shape.fadeOut : 1);
        for (let x = 0; x < w; x++) {
            const a = Math.floor((from + x / w * seconds) * data.perSecond), b = Math.max(a + 1, Math.ceil((from + (x + 1) / w * seconds) * data.perSecond));
            let peak = 0, sum = 0, n = 0;
            for (let i = Math.max(0, a); i < Math.min(b, data.peaks.length); i++) { const value = data.peaks[i]; if (value > peak) peak = value; sum += value; n++; }
            const level = shape ? gain(x / w) : 1;
            tip.push(Math.min(1, peak * level) * room); body.push(Math.min(1, (n ? sum / n : 0) * level) * room * 0.72);
        }
        const draw = (list, color) => { ctx.fillStyle = color; list.forEach((size, x) => (shape ? ctx.fillRect(x, h - Math.max(1, size), 1, h) : ctx.fillRect(x, h / 2 - Math.max(0.5, size), 1, Math.max(1, size * 2)))); };
        draw(tip, style.getPropertyValue('--vs-wave-peak').trim() || style.color);
        draw(body, style.getPropertyValue('--vs-wave').trim() || style.color);
        if (!shape) return;
        const level = clamp(shape.volume, 0, 2), y = Math.round(4 + (h - 4) * (1 - (level <= 1 ? level * 0.75 : 0.75 + (level - 1) * 0.25)) - 0.5) + 0.5, a = shape.fadeIn * w, b = w - shape.fadeOut * w;
        ctx.fillStyle = 'rgba(0, 0, 0, .3)';
        [[0, a], [w, b]].forEach(([edge, x]) => { if (edge === x) return; ctx.beginPath(); ctx.moveTo(edge, y); ctx.lineTo(x, y); ctx.lineTo(edge, h); ctx.fill(); });
        ctx.strokeStyle = style.color; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(0, a ? h : y); ctx.lineTo(a, y); ctx.lineTo(b, y); ctx.lineTo(w, b < w ? h : y); ctx.stroke();
    }
    // One moment of a transition between two pictures, drawn small. from and into: draw(ctx) over the whole card.
    function drawTransition(canvas, type, share, from, into) {
        const face = surface(canvas);
        if (!face) return;
        const { ctx, w, h } = face, p = clamp(share, 0, 1), r = Math.hypot(w, h) / 2;
        const alpha = (a, fn) => { ctx.save(); ctx.globalAlpha = a; fn(ctx); ctx.restore(); };
        const flat = (color, a) => alpha(a, () => { ctx.fillStyle = color; ctx.fillRect(0, 0, w, h); });
        const place = (x, y, sx, sy, fn) => { ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy); fn(ctx); ctx.restore(); };
        const clip = (path, fn) => { ctx.save(); ctx.beginPath(); path(); ctx.clip(); fn(ctx); ctx.restore(); };
        const box = (x, y, bw, bh, fn) => clip(() => ctx.rect(x, y, bw, bh), fn);
        const over = color => { (p < 0.5 ? from : into)(ctx); flat(color, p < 0.5 ? p * 2 : 2 - p * 2); };
        // A soft edge that runs from (x0, y0) to (x1, y1).
        const soft = (x0, y0, x1, y1, d) => {
            from(ctx);
            const layer = document.createElement('canvas'), g = layer.getContext('2d');
            layer.width = Math.ceil(w); layer.height = Math.ceil(h);
            into(g);
            const edge = g.createLinearGradient(x0, y0, x1, y1), at = p * (1 + 2 * d) - d;
            edge.addColorStop(clamp(at - d, 0, 1), '#000'); edge.addColorStop(clamp(at + d, 0, 1), 'rgba(0,0,0,0)');
            g.globalCompositeOperation = 'destination-in'; g.fillStyle = edge; g.fillRect(0, 0, layer.width, layer.height);
            ctx.drawImage(layer, 0, 0, w, h);
        };
        const circle = (radius, below, above) => { below(ctx); clip(() => ctx.arc(w / 2, h / 2, Math.max(0.01, radius), 0, 7), above); };
        const draw = {
            none: () => { box(0, 0, w / 2, h, from); box(w / 2, 0, w / 2, h, into); },
            dissolve: () => { from(ctx); alpha(p, into); }, black: () => over('#000'), fadewhite: () => over('#fff'),
            fadegrays: () => { ctx.filter = 'grayscale(1)'; from(ctx); alpha(p, into); ctx.filter = 'none'; },
            pixelize: () => {
                const small = document.createElement('canvas'), g = small.getContext('2d');
                small.width = 16; small.height = 9;
                g.scale(16 / w, 9 / h); from(g); g.globalAlpha = p; into(g);
                ctx.imageSmoothingEnabled = false; ctx.drawImage(small, 0, 0, w, h); ctx.imageSmoothingEnabled = true;
            },
            wipeleft: () => { from(ctx); box(0, 0, w * p, h, into); }, wiperight: () => { from(ctx); box(w * (1 - p), 0, w * p, h, into); },
            wipeup: () => { from(ctx); box(0, h * (1 - p), w, h * p, into); }, wipedown: () => { from(ctx); box(0, 0, w, h * p, into); },
            smoothleft: () => soft(w, 0, 0, 0, 0.2), smoothright: () => soft(0, 0, w, 0, 0.2), diagtl: () => soft(w, h, 0, 0, 0.08), diagbr: () => soft(0, 0, w, h, 0.08),
            radial: () => { from(ctx); clip(() => { ctx.moveTo(w / 2, h / 2); ctx.arc(w / 2, h / 2, w, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.closePath(); }, into); },
            slideleft: () => { place(-w * p, 0, 1, 1, from); place(w * (1 - p), 0, 1, 1, into); }, slideright: () => { place(w * p, 0, 1, 1, from); place(-w * (1 - p), 0, 1, 1, into); },
            slideup: () => { place(0, -h * p, 1, 1, from); place(0, h * (1 - p), 1, 1, into); }, slidedown: () => { place(0, h * p, 1, 1, from); place(0, -h * (1 - p), 1, 1, into); },
            squeezeh: () => { into(ctx); place(0, h * p / 2, 1, Math.max(0.001, 1 - p), from); },
            zoomin: () => { const z = 1 + p * 1.6; place(w / 2 * (1 - z), h / 2 * (1 - z), z, z, from); alpha(clamp(p * 2 - 0.7, 0, 1), into); },
            circleopen: () => circle(r * p, from, into), circleclose: () => circle(r * (1 - p), into, from),
            circlecrop: () => circle(r * 0.62, () => flat('#000', 1), from), rectcrop: () => { flat('#000', 1); box(w * 0.2, h * 0.2, w * 0.6, h * 0.6, from); }
        };
        (draw[type] || draw.dissolve)();
    }

    const assetOf = (s, clip) => (s.project.assets || []).find(item => item.id === clip.asset_id) || {};
    const images = new Map();
    // A picture for a canvas: ready at once, or null until it has loaded and draws again.
    function imageOf(url, again) {
        if (!url) return null;
        let image = images.get(url);
        if (!image) { image = new Image(); images.set(url, image); if (images.size > 60) images.delete(images.keys().next().value); image.src = url; }
        if (!image.complete) image.addEventListener('load', again, { once: true });
        return image.complete && image.naturalWidth ? image : null;
    }
    // The clip's picture nearest to a timeline frame.
    function thumbAt(s, clip, frame) {
        const asset = assetOf(s, clip), seconds = Time().framesToSeconds(Math.max(0, Effects().sourceAt(clip, frame)), s.project);
        const list = asset.kind === 'video' && s.media.thumbs(asset) || [];
        const best = list.reduce((near, item) => (item.url && (!near || Math.abs(item.time - seconds) < Math.abs(near.time - seconds)) ? item : near), null);
        return best ? best.url : asset.kind ? s.media.poster(asset) : '';
    }
    function wave(s, canvas, clip, asset, shaped) {
        const data = s.media.peaks(asset), total = Time().framesToSeconds(asset.duration_frames || 0, s.project);
        if (!data || !data.peaks) return false;
        const seconds = frames => Time().framesToSeconds(frames, s.project), share = frames => Math.min(1, (frames || 0) / Math.max(1, clip.duration));
        drawWave(canvas, data, clip ? seconds(clip.offset || 0) : 0, clip ? seconds(Effects().sourceExtent(clip) + 1) : total, shaped ? { volume: Number(clip.volume == null ? 1 : clip.volume), fadeIn: share(clip.fade_in), fadeOut: share(clip.fade_out) } : null);
        return true;
    }
    function playhead(s, host) {
        const box = host.querySelector('[data-minimap]'), found = box && s.project && window.VideoStudioTimeline.clipFor(s.project, box.dataset.minimap), at = found ? (s.frame - found.clip.start) / Math.max(1, found.clip.duration) : -1;
        if (box) { box.style.setProperty('--head', (at * 100).toFixed(2) + '%'); box.classList.toggle('has-head', at >= 0 && at <= 1); }
    }
    // The thumb and the wave of the head, the wave of the Sound tab, the transition card. True while a wave is not ready.
    function paintPictures(s, host, head, again) {
        const found = s.selectedClipId ? window.VideoStudioTimeline.clipFor(s.project, s.selectedClipId) : null, clip = found && found.clip;
        let wait = false;
        const face = head && head.querySelector('.vs-insp-thumb'), small = head && head.querySelector('[data-insp-wave]'), box = host.querySelector('[data-minimap]');
        if (face && clip && !clip.text && face.matches('.vs-kind-video,.vs-kind-image')) { const url = thumbAt(s, clip, Math.max(clip.start, Math.min(clip.start + clip.duration - 1, s.frame))); if (url && !face.style.backgroundImage.includes(url)) face.style.backgroundImage = `url("${url}")`; }
        if (small) { const asset = clip ? assetOf(s, clip) : s.project.assets.find(item => item.id === s.selectedAssetId); if (asset) wait = !wave(s, small, clip, asset, false); }
        if (box && box.getClientRects().length) { const owner = window.VideoStudioTimeline.clipFor(s.project, box.dataset.minimap); if (owner) wait = !wave(s, box.querySelector('canvas'), owner.clip, assetOf(s, owner.clip), true) || wait; }
        const card = host.querySelector('[data-tx-face]');
        if (card && clip && card.getClientRects().length) {
            const next = found.track.clips.filter(item => item.start > clip.start).sort((a, b) => a.start - b.start)[0];
            const side = (item, frame) => ctx => {
                const image = item && !item.text ? imageOf(thumbAt(s, item, frame), again) : null, w = card.clientWidth, h = card.clientHeight;
                ctx.fillStyle = getComputedStyle(card).getPropertyValue(item && item.text ? '--vs-clip-text-body' : '--vs-dark').trim() || '#111'; ctx.fillRect(0, 0, w, h);
                if (image) { const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight); ctx.drawImage(image, (w - image.naturalWidth * scale) / 2, (h - image.naturalHeight * scale) / 2, image.naturalWidth * scale, image.naturalHeight * scale); }
            };
            if (next) drawTransition(card, card.dataset.txFace, 0.5, side(clip, clip.start + clip.duration - 1), side(next, next.start));
        }
        return wait;
    }

    window.VideoStudioInspector = {
        render, formatTime, parseTime, formatSeconds, presetBox, scaleBox, clampBox, findOverlaySlot, displayTracks, insertIndexFor, FONTS, keyframeTools, controlFor, controlOf, MASK_FIELDS, blendJoins, animClampText, transitionLength, pickerMove,
        section, hint, shownText, anchorOf, rampName, kindOf, tabOf, TABS, tabName, showTab, focusOf, focusAgain, drawWave, drawTransition, playhead, paintPictures
    };
})();
