(function () {
    'use strict';

    // The inspector's effect stack and every edit of the panel that is not a plain field (spec §5.3, §5.4, §8.1).
    // - section(v, clip, track) draws the stack (Picture tab), colourSections(v, clip) the Colour tab. The Colour tab edits the
    //   clip's first colour and LUT effect (data-fx-entry="color" or "lut"); the first change adds a missing one.
    // - Every project change is a VideoStudioKeyframeEdit operation inside P.applyEdit or one P.gesture: one undo step, and a
    //   refusal explains itself in a toast. A drag changes the project live and records one step when it ends.
    // - effectView(s).panel holds what the markup cannot know: several selected clips, the sound partner, media facts.
    // - Tabs, resets, the wheel over a focused value and the sliders beside number fields are here too. The exports are DOM-free.
    const P = window.VideoStudioParts;
    const Fx = () => window.VideoStudioEffects;
    const K = () => window.VideoStudioKeyframeEdit;
    const I = () => window.VideoStudioInspector;
    const T = () => window.VideoStudioTimeline;
    const ENTRY_MIME = 'application/x-aurago-vs-fx-entry';
    const REASON_TEXT = {
        effectUnavailable: "Not available: this server's FFmpeg lacks this effect. The preview shows it, but the export refuses it.",
        effectsFull: 'A clip holds at most 8 effects.'
    };
    // True while a value is typed, dragged or stepped: the playhead does not write over it.
    const keepsValue = s => !P.rows || !P.rows.busy || P.rows.busy(s);
    const outsideText = s => P.tr(s, 'keyframeOutside', 'Move the playhead into the clip to set keyframes.');

    // ---- Markup (DOM-free).
    // Decimals a slider value shows, from the registry step (0.01: 2, 0.001: 3, 10: 0).
    function decimals(step) { const text = String(Number(step) || 1); return text.includes('.') ? Math.min(4, text.split('.')[1].length) : 0; }
    // A param value with its unit: 'ev' with a sign, 'K' in kelvin, 'height' in percent of the picture height.
    function formatValue(param, value, locale) {
        const number = Number(value) || 0, fmt = (n, d) => n.toLocaleString(locale || 'en', { minimumFractionDigits: d, maximumFractionDigits: d });
        if (param.unit === 'height') return fmt(number * 100, Math.max(0, decimals(param.step) - 2)) + ' %';
        if (param.unit === 'K') return fmt(number, 0) + ' K';
        if (param.unit === 'ev') return (number > 0 ? '+' : '') + fmt(number, 2) + ' EV';
        return fmt(number, decimals(param.step));
    }
    // Contrast and saturation are stored as 0..3 around 1 and shown as -100..100 around 0.
    const BIPOLAR = ['contrast', 'saturation'];
    const isBipolar = param => BIPOLAR.includes(param.id) && param.max === 3;
    const toBipolar = value => Math.round((value < 1 ? (value - 1) * 100 : (value - 1) * 50) * 10) / 10;
    const fromBipolar = shown => Math.round((shown < 0 ? 1 + shown / 100 : 1 + shown / 50) * 1e4) / 1e4;
    // Params without a unit over 0..1 are percentages; tint is a signed one.
    const isShare = param => !param.unit && param.max === 1 && (param.min >= 0 || param.id === 'tint');
    const MASTERS = ['lift', 'gamma', 'gain'];
    // The value as the inspector shows it.
    function showParam(param, value, locale) {
        const number = Number(value) || 0, fmt = (n, d) => (Math.abs(n) < 0.5 / 10 ** d ? 0 : n).toLocaleString(locale || 'en', { minimumFractionDigits: 0, maximumFractionDigits: d }), signed = n => (Math.round(n * 10) > 0 ? '+' : '') + fmt(n, 0);
        if (isBipolar(param)) return signed(toBipolar(number));
        if (param.id === 'tint') return signed(number * 100);
        if (isShare(param)) return fmt(number * 100, Math.max(0, decimals(param.step) - 2)) + ' %';
        if (param.unit === 'K') return String(Math.round(number)) + ' K';
        if (MASTERS.includes(param.id)) return (param.id === 'lift' && number > 0.004 ? '+' : '') + number.toLocaleString(locale || 'en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        return formatValue(param, value, locale);
    }
    // The stored value of a slider.
    const paramOf = input => { const value = Number(input.value); return input.dataset.scale === 'bipolar' ? fromBipolar(value) : value; };
    // An entry's name: its effect's label, numbered among the entries of the same effect when the clip has several.
    function entryName(clip, index, tr) {
        const list = (clip && clip.effects) || [], entry = list[index], spec = entry ? Fx().effect(entry.id) : null;
        const name = tr(spec ? spec.label_key : String(entry ? entry.id : ''), entry ? entry.id : '');
        const same = list.filter(item => item && entry && item.id === entry.id);
        return same.length > 1 ? name + ' ' + (same.indexOf(entry) + 1) : name;
    }
    // The "+ Effect" menu (spec §8.1): registry effects grouped by category, in menu order. An item is disabled with a
    // reason when the server's FFmpeg lacks the effect (effectUnavailable) or the stack is full (effectsFull).
    function menuModel(clip) {
        const full = ((clip && clip.effects) || []).length >= Fx().LIMITS.effectsPerClip, groups = [];
        Fx().effects().forEach(spec => {
            let group = groups.find(item => item.category === spec.category);
            if (!group) groups.push(group = { category: spec.category, label_key: 'effectCategory_' + spec.category, items: [] });
            const reason = !spec.available ? 'effectUnavailable' : full ? 'effectsFull' : '';
            group.items.push({ id: spec.id, label_key: spec.label_key, available: !!spec.available, disabled: !!reason, reason });
        });
        return groups;
    }
    // The stack position an entry dragged from `from` takes when dropped on entry `over` (before it, or after it).
    function dropIndex(from, over, after) { const slot = over + (after ? 1 : 0); return slot > from ? slot - 1 : slot; }
    // The menu of one entry: what the head has no button for.
    function entryMenu(clip, index) {
        const list = (clip && clip.effects) || [], entry = list[index] || {};
        return [
            { id: 'reset', key: 'effectReset', text: 'Reset {{name}}', icon: 'reset' },
            { id: 'up', key: 'effectUp', text: 'Move up', icon: 'up', keys: 'Alt ↑', disabled: index <= 0 },
            { id: 'down', key: 'effectDown', text: 'Move down', icon: 'down', keys: 'Alt ↓', disabled: index >= list.length - 1 },
            ...(entry.id === 'lut' ? [{ id: 'lut-upload', key: 'lutUpload', text: 'Upload .cube', icon: 'upload' }] : []),
            { id: 'remove', key: 'effectRemove', text: 'Remove {{name}}', icon: 'trash', keys: 'Del' }
        ];
    }
    // The LUT picker (spec §5.7): none (pass-through), the built-in looks and the project's LUT assets, plus "Upload .cube".
    function lutPicker(v, entry, label) {
        const current = String((entry.params && entry.params.lut) || ''), luts = (v.effects && v.effects.luts) || [], upload = v.esc(v.tr('lutUpload', 'Upload .cube'));
        const option = (value, text) => `<option value="${v.esc(value)}"${value === current ? ' selected' : ''}>${v.esc(text)}</option>`;
        const looks = Fx().looks().map(look => option('builtin:' + look.id, v.tr(look.label_key, look.id))).join('');
        const own = luts.map(lut => option(lut.id, lut.name)).join('');
        return `<div class="vs-fx-lut"><label class="vs-field"><span>${v.esc(label)}</span><select data-fx-param="lut">${option('', v.tr('lutNone', 'None (no change)'))}<optgroup label="${v.esc(v.tr('lutLooks', 'Built-in looks'))}">${looks}</optgroup>${own ? `<optgroup label="${v.esc(v.tr('lutProject', 'Project LUTs'))}">${own}</optgroup>` : ''}</select></label><button type="button" class="vs-button is-dense is-square" data-fx-action="lut-upload" aria-label="${upload}" title="${upload}">${v.icon('upload', 18)}</button></div>`;
    }
    // The chroma_key key colour (2d), which has no keyframes: a colour input plus the green and blue screen presets.
    const KEY_PRESETS = Object.freeze({ green: '#00b140', blue: '#0047bb' });
    const KEY_PRESET_TEXT = { green: ['keyPresetGreen', 'Green screen'], blue: ['keyPresetBlue', 'Blue screen'] };
    const HEX = /^#[0-9a-f]{6}$/;
    function colorRow(v, entry, param, label) {
        const raw = String((entry.params && entry.params[param.id]) || param.default || '').toLowerCase(), value = HEX.test(raw) ? raw : KEY_PRESETS.green;
        const presets = Object.keys(KEY_PRESETS).map(id => `<button type="button" class="vs-chip-button vs-key-preset" data-fx-key-preset="${id}" aria-pressed="${value === KEY_PRESETS[id]}"><span class="vs-key-swatch" aria-hidden="true"></span><span>${v.esc(v.tr(KEY_PRESET_TEXT[id][0], KEY_PRESET_TEXT[id][1]))}</span></button>`).join('');
        return `<div class="vs-key-color"><label class="vs-color"><span>${v.esc(label)}</span><input type="color" data-fx-param="${v.esc(param.id)}" value="${value}"></label><div class="vs-key-presets" role="group" aria-label="${v.esc(label)}">${presets}</div></div>`;
    }
    // One param control: a slider, or the picker for a LUT param. at: the entry's index, or '+color' / '+lut' for an effect
    // the clip does not have yet. A keyframable slider gets keyframe tools and freezes while the playhead is outside the clip
    // and the param is animated.
    function paramRow(v, at, entry, param, extra) {
        if (!param) return '';
        const label = v.tr(param.label_key, param.id);
        if (param.type === 'lut') return lutPicker(v, entry, label);
        if (param.type === 'color') return colorRow(v, entry, param, label);
        if (param.type !== 'number') return '';
        const path = 'effects.' + at + '.' + param.id, kf = v.keyframes, control = kf ? kf.controls[path] : null;
        const stored = entry.params ? entry.params[param.id] : undefined;
        const value = control ? Number(control.value) : Number(stored != null ? stored : param.default), def = param.default != null ? param.default : value;
        const frozen = !!kf && !kf.inside && !!control && control.animated;
        const lock = frozen ? ` disabled title="${v.esc(outsideWord(v))}"` : '';
        const limits = isBipolar(param) ? `min="-100" max="100" step="1" value="${toBipolar(value)}" data-default="${toBipolar(def)}" data-scale="bipolar"` : `min="${param.min}" max="${param.max}" step="${param.step || 0.01}" value="${value}" data-default="${def}"${isShare(param) ? ' data-scale="100"' : ''}`;
        const slider = `<label class="vs-slider vs-fx-slider vs-fx-p-${v.esc(param.id)}${extra || ''}"><span>${v.esc(label)}</span><input type="range" data-fx-param="${v.esc(param.id)}" ${limits}${isShare(param) && param.id !== 'tint' || param.id === 'size' ? ' data-fill="amount"' : ''}${lock}><output>${v.esc(showParam(param, value, v.locale))}</output></label>`;
        return `<div class="vs-kf-line vs-fx-line">${slider}${param.keyframable ? I().keyframeTools(v, path, label) : ''}</div>`;
    }
    const outsideWord = v => v.tr('keyframeOutside', 'Move the playhead into the clip to set keyframes.');
    // Three wheels (lift, gamma, gain) and five sliders. A wheel has one set of keyframe tools for its x and y (and, with
    // masters, for the value below it); it freezes like a slider, and on a locked track.
    const WHEELS = [['lift', 'colorWheelLift'], ['gamma', 'colorWheelGamma'], ['gain', 'colorWheelGain']];
    const COLOR_SLIDERS = ['exposure', 'contrast', 'saturation', 'temperature', 'tint'];
    const paramById = (spec, id) => ((spec && spec.params) || []).find(item => item.id === id);
    function wheelRow(v, at, entry, spec, masters) {
        const kf = v.keyframes, control = id => (kf ? kf.controls['effects.' + at + '.' + id] : null);
        const value = id => { const c = control(id), stored = entry.params ? entry.params[id] : undefined; return c ? Number(c.value) : Number(stored != null ? stored : paramById(spec, id).default); };
        const animated = id => { const c = control(id); return !!c && c.animated; };
        const cells = WHEELS.map(([id, key]) => {
            const label = v.tr(key, id), paths = [id + '_x', id + '_y'].concat(masters ? id : []).map(name => 'effects.' + at + '.' + name).join(' ');
            const off = !!kf && (kf.locked || (!kf.inside && (animated(id + '_x') || animated(id + '_y'))));
            const wheel = window.VideoStudioColorWheel.markup({ name: id, label, x: value(id + '_x'), y: value(id + '_y'), tr: v.tr, esc: v.esc, disabled: off }), tools = I().keyframeTools(v, paths, label);
            const master = masters ? `<div class="vs-wheel-foot">${paramRow(Object.assign({}, v, { keyframes: null }), at, { params: { [id]: value(id) } }, Object.assign({}, paramById(spec, id), { keyframable: false }))}${tools}</div>` : tools;
            return `<div class="vs-wheel-cell" data-wheel-cell="${id}">${wheel}<span class="vs-wheel-title">${v.esc(v.tr(paramById(spec, id).label_key, id))}</span>${master}</div>`;
        }).join('');
        return `<div class="vs-wheel-row" role="group" aria-label="${v.esc(v.tr('colorWheels', 'Lift, gamma and gain'))}">${cells}</div>`;
    }
    function paramsMarkup(v, clip, index, entry, spec) {
        if (entry.id !== 'color' || !window.VideoStudioColorWheel) return (spec.params || []).map(param => paramRow(v, index, entry, param)).join('');
        return `<div class="vs-fx-color">${wheelRow(v, index, entry, spec)}${MASTERS.concat(COLOR_SLIDERS).map(id => paramRow(v, index, entry, paramById(spec, id))).join('')}</div>`;
    }
    function entryMarkup(v, clip, index) {
        const entry = clip.effects[index], spec = Fx().effect(entry.id), fx = v.effects || {};
        const name = entryName(clip, index, (key, fallback) => v.tr(key, fallback)), open = !(fx.collapsed && fx.collapsed(entry, clip, index));
        const text = (key, fallback) => v.esc(v.tr(key, fallback).split('{{name}}').join(name)), bodyId = 'vs-fx-' + v.esc(clip.id) + '-' + index;
        const badge = (id, cls, key, short, longKey, long) => `<span class="vs-fx-badge${cls}" data-fx-badge="${id}" role="img" aria-label="${text(key, short)}" title="${text(longKey, long)}">${v.icon('warn', 16)}</span>`;
        const badges = (spec && !Fx().effectAvailable(entry.id) ? badge('unavailable', ' is-warn', 'effectBadgeUnavailable', 'No export', 'effectUnavailable', REASON_TEXT.effectUnavailable) : '')
            + (fx.failed && fx.failed.has(entry.id) ? badge('failed', '', 'effectBadgeFailed', 'Not in preview', 'effectPreviewFailed', 'The preview cannot draw {{name}} and shows the picture without it. The export is not affected.') : '');
        const button = (action, icon, label, attrs) => `<button type="button" class="vs-icon-button" data-fx-action="${action}"${attrs || ''} aria-label="${label}" title="${label}">${v.icon(icon, 16)}</button>`;
        const head = `<div class="vs-fx-head"><span class="vs-fx-grip" data-fx-grip draggable="true" aria-hidden="true" title="${text('effectDrag', 'Drag to change the order')}">${v.icon('grip', 16)}</span><button type="button" class="vs-fx-toggle" data-fx-head aria-expanded="${open}" aria-controls="${bodyId}" title="${text('effectHeadHint', '{{name}}: show or hide the settings. Alt+↑ / Alt+↓ moves it in the stack.')}">${v.icon('chevronRight', 16)}<span class="vs-fx-name">${v.esc(name)}</span></button>${badges}<button type="button" role="switch" class="vs-fx-switch" data-fx-action="on" aria-checked="${!!entry.on}" aria-label="${text('effectOn', '{{name}} on')}" title="${text('effectOn', '{{name}} on')}"><span></span></button>${button('menu', 'more', text('effectMore', 'More for {{name}}'), ' aria-haspopup="menu"')}${button('remove', 'close', text('effectRemove', 'Remove {{name}}'))}</div>`;
        return `<li class="vs-fx-entry${entry.on ? '' : ' is-off'}" data-fx-entry="${index}" data-fx-id="${v.esc(entry.id)}">${head}<div class="vs-fx-body" id="${bodyId}"${open ? '' : ' hidden'}>${spec ? paramsMarkup(v, clip, index, entry, spec) : ''}</div></li>`;
    }
    // The effect stack of a visual clip ('' for audio clips). v.effects is P.effectView(s): failed preview programs, the
    // project's LUTs and the collapsed entries.
    function section(v, clip, track) {
        if (!clip || !track || track.kind === 'audio') return '';
        const list = Array.isArray(clip.effects) ? clip.effects : [], limit = Fx().LIMITS.effectsPerClip, full = list.length >= limit, library = v.esc(v.tr('effectsLibraryOpen', 'Open the effects library'));
        const crop = list.length && Fx().cropAnimated(clip) ? I().hint(v, 'info', v.tr('effectsCropAnimatedHint', 'While the crop is animated, the effects work on the whole picture and the crop is applied after them.'), ' data-fx-hint') : '';
        const stack = list.length ? `<ol class="vs-fx-stack" data-fx-stack>${list.map((_, index) => entryMarkup(v, clip, index)).join('')}</ol>` : '';
        const add = `<button type="button" class="vs-chip-button vs-fx-add" data-fx-action="add" aria-haspopup="menu"${full ? ` disabled title="${v.esc(v.tr('effectsFull', REASON_TEXT.effectsFull))}"` : ` title="${v.esc(v.tr('effectsOrder', 'The stack works from top to bottom.'))}"`}>${v.icon('plus', 16)}<span>${v.esc(v.tr('effectAdd', 'Add effect'))}</span></button>`;
        return I().section(v, { id: 'effects', itab: 'picture', title: v.tr('effects', 'Effects'), cls: 'vs-fx-section', attrs: 'data-fx-section', note: `<span class="vs-fx-count">${v.esc(v.tr('effectsCount', '{{count}} of {{limit}}').split('{{count}}').join(String(list.length)).split('{{limit}}').join(String(limit)))}</span>` }, `${crop}${stack || `<p class="vs-hint" data-fx-empty>${v.esc(v.tr('effectsOrder', 'The stack works from top to bottom.'))}</p>`}<div class="vs-choices">${add}<button type="button" class="vs-button is-dense is-square" data-insp-do="fx-library" aria-label="${library}" title="${library}">${v.icon('effects', 18)}</button></div><input type="file" data-fx-lut-file accept=".cube" hidden data-vd-picker="video-studio" data-vd-picker-path="Documents">`);
    }
    // The Colour tab: exposure and colour, look, wheels.
    function colourSections(v, clip) {
        if (!Fx().effect('color') || !Fx().effect('lut')) return '';
        const list = Array.isArray(clip.effects) ? clip.effects : [];
        const first = id => { const index = list.findIndex(entry => entry.id === id); return { spec: Fx().effect(id), entry: index < 0 ? { id, on: true, params: {} } : list[index], at: index < 0 ? '+' + id : index, name: v.tr(Fx().effect(id).label_key, id) }; };
        const changed = (one, id) => { const param = paramById(one.spec, id), keys = one.entry.keyframes || {}, stored = one.entry.params ? one.entry.params[id] : undefined; return !!keys[id] || stored != null && Math.abs(Number(stored) - Number(param.default)) > 1e-6; };
        // An effect that is switched off or that the server cannot export says so where it is edited.
        const state = one => (one.entry.on ? '' : `<div class="vs-switch-row"><span>${v.esc(v.tr('effectOff', '{{name}} is switched off').split('{{name}}').join(one.name))}</span><button type="button" role="switch" class="vs-switch" data-fx-action="on" aria-checked="false" aria-label="${v.esc(v.tr('effectOn', '{{name}} on').split('{{name}}').join(one.name))}"></button></div>`)
            + (Fx().effectAvailable(one.entry.id) ? '' : I().hint(v, 'warn', v.tr('effectUnavailable', REASON_TEXT.effectUnavailable)));
        const wrap = (id, html) => `<div class="vs-fx-wrap" data-fx-entry="${id}">${html}</div>`, color = first('color'), lut = first('lut');
        const tone = COLOR_SLIDERS.filter(id => changed(color, id)).map(id => v.tr(paramById(color.spec, id).label_key, id)).join(', ');
        const chosen = String((lut.entry.params && lut.entry.params.lut) || ''), look = Fx().looks().find(item => 'builtin:' + item.id === chosen), own = ((v.effects && v.effects.luts) || []).find(item => item.id === chosen);
        const tiles = !!(window.VideoStudioParts && window.VideoStudioParts.paintLookTiles), pushed = WHEELS.map(([id]) => id).filter(id => [id, id + '_x', id + '_y'].some(name => changed(color, name)));
        const picker = `${tiles ? '<div data-look-tiles></div>' : lutPicker(v, lut.entry, lut.name)}${chosen ? paramRow(v, lut.at, lut.entry, paramById(lut.spec, 'intensity')) : ''}`;
        return I().section(v, { id: 'tone', itab: 'colour', title: v.tr('sectionTone', 'Exposure and color'), summary: tone }, wrap('color', state(color) + COLOR_SLIDERS.map(id => paramRow(v, color.at, color.entry, paramById(color.spec, id))).join('')))
            + I().section(v, { id: 'look', itab: 'colour', title: v.tr('sectionLook', 'Look'), summary: look ? v.tr(look.label_key, look.id) : own ? own.name : '' }, wrap('lut', (chosen ? state(lut) : '') + picker))
            + (window.VideoStudioColorWheel ? I().section(v, { id: 'wheels', itab: 'colour', title: v.tr('sectionWheels', 'Color wheels'), summary: pushed.map(id => v.tr(paramById(color.spec, id).label_key, id)).join(', ') }, wrap('color', wheelRow(v, color.at, color.entry, color.spec, true)) + `<div class="vs-choices"><button type="button" class="vs-chip-button" data-insp-do="colour">${v.icon('colour', 18)}<span>${v.esc(v.tr('openColour', 'Open in the Color workspace'))}</span></button></div>`) : '');
    }

    // ---- App parts.
    function selectedVisual(s) {
        const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null;
        return found && found.track.kind !== 'audio' ? found : null;
    }
    // The stack index of the entry an element sits in, or -1. The Colour tab names its effect instead of an index.
    function entryIndex(s, el) {
        const item = el && typeof el.closest === 'function' ? el.closest('[data-fx-entry]') : null, key = item ? item.dataset.fxEntry : '';
        if (!item) return -1;
        if (/^\d+$/.test(key)) return Number(key);
        const found = selectedVisual(s);
        return found && Array.isArray(found.clip.effects) ? found.clip.effects.findIndex(entry => entry.id === key) : -1;
    }
    const entryKey = el => { const item = el.closest('[data-fx-entry]'); return item ? item.dataset.fxEntry : ''; };
    // The index of the entry a control edits; adds the Colour tab's effect when the clip has none. A colour effect goes before
    // the first LUT: a look expects a corrected picture. Returns the index or a VideoStudioEdit reason.
    function ensureEntry(project, clipId, key) {
        const clip = T().clipFor(project, clipId).clip, find = id => (clip.effects || []).findIndex(entry => entry.id === id);
        if (/^\d+$/.test(key)) return Number(key);
        if (find(key) >= 0) return find(key);
        const result = K().addEffect(project, clipId, key);
        if (result !== true) return result;
        const lut = find('lut'), at = find(key);
        if (key === 'color' && lut >= 0 && lut < at) K().moveEffect(project, clipId, at, lut);
        return find(key);
    }
    // Inspector re-renders replace the controls: keyboard focus returns to the control a selector names, if it shows.
    function refocus(s, selector) {
        const el = selector && typeof s.q === 'function' ? s.q('[data-inspector] ' + selector) : null, value = el && el._vsFocusValue ? el.parentElement.querySelector('output') : el;
        if (value && !value.disabled) value.focus({ preventScroll: true });
    }
    // Puts a clip back in place after a refused live change (outside P.applyEdit nothing restores it).
    function restoreClip(clip, saved) {
        const before = JSON.parse(saved);
        Object.keys(clip).forEach(key => { if (!(key in before)) delete clip[key]; });
        Object.assign(clip, before);
    }
    // One edit of the selected clip in one undo step. focus (a selector, or a function of the result) gets the focus.
    function stackEdit(s, label, op, focus) {
        const found = selectedVisual(s);
        if (!found || s.readonly) return false;
        const ok = P.applyEdit(s, label, project => op(project, found.clip.id));
        refocus(s, typeof focus === 'function' ? focus(ok) : focus);
        return ok;
    }
    // Which entries are folded: view state of this window, by clip, effect and its number among equal ones, so that it
    // survives undo. Stored effects start folded, a new one starts open.
    function foldKey(clip, index) {
        const id = clip.effects[index].id;
        return clip.id + ':' + id + ':' + clip.effects.slice(0, index).filter(entry => entry.id === id).length;
    }
    const openEntries = s => s.fxOpen || (s.fxOpen = new Set());
    // The view state of the panel: failed preview programs (badges), the project's LUTs, the folded entries, and panel.
    function effectView(s) {
        const failed = new Set((s.preview && typeof s.preview.failedPrograms === 'function' ? s.preview.failedPrograms() : []).filter(item => item && item.kind === 'effect').map(item => item.id));
        const luts = ((s.project && s.project.assets) || []).filter(asset => asset.kind === 'lut').map(asset => ({ id: asset.id, name: P.assetDisplayName(s, asset) }));
        keepPicker(s);
        return { failed, luts, collapsed: (entry, clip, index) => !openEntries(s).has(foldKey(clip, index)), panel: panelView(s) };
    }
    // Adds an effect entry to a clip in one edit (DOM-free; "+ Effect" and the effects library). A chroma_key entry goes
    // to stack index 0, so the key sees the camera picture before any other effect (plan 2d). Every other entry goes
    // last. Returns true or a VideoStudioEdit reason.
    function addEntry(project, clipId, effectId, params) {
        const found = T().clipFor(project, clipId), before = found && Array.isArray(found.clip.effects) ? found.clip.effects.slice() : [];
        const result = K().addEffect(project, clipId, effectId, params);
        if (result !== true || effectId !== 'chroma_key') return result;
        const index = T().clipFor(project, clipId).clip.effects.findIndex(entry => !before.includes(entry));
        return index > 0 ? K().moveEffect(project, clipId, index, 0) : true;
    }
    // The stack index of the entry addEntry has just added.
    function addedIndex(clip, effectId) { return effectId === 'chroma_key' ? 0 : Math.max(0, ((clip && clip.effects) || []).length - 1); }
    // Adds a registry effect to a clip in one undo step: the "+ Effect" menu, and plan 2c Task 17's library (look items
    // pass params {lut}). When the clip is the selected one, the new entry's header takes focus.
    // pass params {lut}). When the clip is the selected one, the new entry opens and its header takes focus.
    function addEffect(s, clipId, effectId, params) {
        if (!s.project || s.readonly) return false;
        const clip = T().clipFor(s.project, clipId), count = clip && Array.isArray(clip.clip.effects) ? clip.clip.effects.filter(entry => entry.id === effectId).length : 0;
        const key = clipId + ':' + effectId + ':' + (effectId === 'chroma_key' ? 0 : count), known = openEntries(s).has(key);
        openEntries(s).add(key);
        const ok = P.applyEdit(s, 'add effect', project => addEntry(project, clipId, effectId, params));
        if (!ok && !known) openEntries(s).delete(key);
        const found = ok ? T().clipFor(s.project, clipId) : null;
        if (found && clipId === s.selectedClipId) refocus(s, `[data-fx-entry="${addedIndex(found.clip, effectId)}"] [data-fx-head]`);
        return ok;
    }
    // "+ Effect": P.openMenu with the menu model.
    // - Categories get small headings and separators.
    // - Disabled items carry their reason as a title.
    // - Every item carries data-fx-add="<id>".
    function openAddMenu(s, button) {
        const found = selectedVisual(s);
        if (!found || s.readonly) return;
        const groups = menuModel(found.clip), items = [], heads = [];
        groups.forEach((group, g) => {
            if (g) items.push({ separator: true });
            heads.push({ index: items.length, text: P.tr(s, group.label_key, group.category) });
            group.items.forEach(item => items.push({ id: item.id, reason: item.reason, label: P.tr(s, item.label_key, item.id), disabled: item.disabled, run: () => addEffect(s, found.clip.id, item.id) }));
        });
        const rect = button.getBoundingClientRect();
        const el = P.openMenu(s, rect.left, rect.bottom, items, P.tr(s, 'effectAdd', 'Add effect'), () => s.q('[data-inspector] [data-fx-action="add"]'));
        if (!el) return;
        items.forEach((item, index) => {
            const node = item.id ? el.querySelector(`[data-menu-index="${index}"]`) : null;
            if (!node) return;
            node.dataset.fxAdd = item.id;
            if (item.reason) node.title = P.tr(s, item.reason, REASON_TEXT[item.reason]);
        });
        heads.forEach(head => { const node = el.querySelector(`[data-menu-index="${head.index}"]`); if (node) node.insertAdjacentHTML('beforebegin', `<div class="vs-fx-menu-heading" aria-hidden="true">${P.esc(s, head.text)}</div>`); });
        // The headings make the menu taller than openMenu measured: keep it inside the editor.
        const app = s.app.getBoundingClientRect(), box = el.getBoundingClientRect();
        el.style.top = Math.max(4, Math.min(parseFloat(el.style.top) || 0, app.height - box.height - 4)) + 'px';
    }
    // The menu of one entry: reset, order, LUT upload, remove.
    function openEntryMenu(s, button, index) {
        const found = selectedVisual(s);
        if (!found || !found.clip.effects || !found.clip.effects[index]) return;
        const name = entryName(found.clip, index, (key, fallback) => P.tr(s, key, fallback)), rect = button.getBoundingClientRect();
        const run = { reset: () => resetEntry(s, index), up: () => moveEntry(s, index, index - 1), down: () => moveEntry(s, index, index + 1), 'lut-upload': () => askLUT(s, String(index)), remove: () => removeEntry(s, index) };
        const items = entryMenu(found.clip, index).map(item => ({ label: P.tr(s, item.key, item.text).split('{{name}}').join(name), icon: item.icon, disabled: item.disabled, shortcut: item.keys && P.tips ? P.tips.keyNames(s, item.keys).join(' ') : '', run: run[item.id] }));
        items.splice(items.length - 1, 0, { separator: true });
        P.openMenu(s, rect.right, rect.bottom, items, name, () => s.q(`[data-inspector] [data-fx-entry="${index}"] [data-fx-action="menu"]`));
    }
    const resetEntry = (s, index) => stackEdit(s, 'reset effect', (project, id) => K().resetEffect(project, id, index), `[data-fx-entry="${index}"] [data-fx-action="menu"]`);
    function removeEntry(s, index) {
        return stackEdit(s, 'remove effect', (project, id) => K().removeEffect(project, id, index), ok => {
            const found = selectedVisual(s), count = found && Array.isArray(found.clip.effects) ? found.clip.effects.length : 0;
            if (!ok) return `[data-fx-entry="${index}"] [data-fx-action="remove"]`;
            return count ? `[data-fx-entry="${Math.min(index, count - 1)}"] [data-fx-head]` : '[data-fx-action="add"]';
        });
    }
    // Opens the file dialog of the LUT upload; key names the entry that gets the file.
    function askLUT(s, key) {
        s.fxUpload = { clipId: s.selectedClipId, key };
        s.q('[data-inspector] [data-fx-lut-file]')?.click();
    }
    // The header toggle folds the entry in place (no re-render, so focus stays).
    function toggleCollapsed(s, head) {
        const found = selectedVisual(s), index = entryIndex(s, head), entry = found && Array.isArray(found.clip.effects) ? found.clip.effects[index] : null;
        const item = head.closest('[data-fx-entry]'), body = item ? item.querySelector('.vs-fx-body') : null;
        if (!entry || !body) return;
        const open = body.hidden, key = foldKey(found.clip, index);
        if (open) openEntries(s).add(key); else openEntries(s).delete(key);
        body.hidden = !open;
        head.setAttribute('aria-expanded', String(open));
        s.q('[data-inspector]')._vsTouched = true;
    }
    // Moves an entry of the selected clip (drag, Alt+↑/↓); focus stays on the moved entry's header. A move or a removal shifts
    // the stack indexes; P.mutate then drops the selected strip keys of effects.<i>.* (P.dropEffectKeySelection).
    function moveEntry(s, from, to) {
        const found = selectedVisual(s), list = found && Array.isArray(found.clip.effects) ? found.clip.effects : [];
        if (from < 0 || from >= list.length || to < 0 || to >= list.length || to === from) return false;
        return stackEdit(s, 'move effect', (project, id) => K().moveEffect(project, id, from, to), ok => `[data-fx-entry="${ok ? to : from}"] [data-fx-head]`);
    }
    // Clicks in the Effects section, on the Picture section's flip toggles and (2d) on the mask shape buttons, the mask's
    // Invert and a chroma_key entry's key colour presets; true when the click was one of them.
    function effectCommand(s, event) {
        const target = event.target && typeof event.target.closest === 'function' ? event.target : null;
        if (!target || !s.project) return false;
        const flip = target.closest('[data-inspector] [data-flip]');
        if (flip) {
            if (!flip.disabled) stackEdit(s, 'flip', (project, id) => K().setFlip(project, id, flip.dataset.flip, flip.getAttribute('aria-pressed') !== 'true'), `[data-flip="${flip.dataset.flip}"]`);
            return true;
        }
        // None removes the mask with its keys; Rectangle and Ellipse set the shape (a clip without a mask first gets the
        // registry's default mask). The pressed shape changes nothing.
        const maskSet = target.closest('[data-inspector] [data-mask-set]');
        if (maskSet) {
            const shape = maskSet.dataset.maskSet;
            if (!maskSet.disabled && maskSet.getAttribute('aria-pressed') !== 'true') stackEdit(s, shape === 'none' ? 'remove mask' : 'mask', (project, id) => (shape === 'none' ? K().removeMask(project, id) : K().setMask(project, id, { shape }, s.frame)), `[data-mask-set="${shape}"]`);
            return true;
        }
        const invert = target.closest('[data-inspector] [data-mask-invert]');
        if (invert) {
            if (!invert.disabled) stackEdit(s, 'mask', (project, id) => K().setMask(project, id, { invert: invert.getAttribute('aria-checked') !== 'true' }, s.frame), '[data-mask-invert]');
            return true;
        }
        const preset = target.closest('[data-inspector] [data-fx-key-preset]');
        if (preset) {
            const index = entryIndex(s, preset), id = preset.dataset.fxKeyPreset, color = Object.prototype.hasOwnProperty.call(KEY_PRESETS, id) ? KEY_PRESETS[id] : '';
            if (!preset.disabled && color && index >= 0) stackEdit(s, 'key color', (project, clipId) => K().setEffectParams(project, clipId, index, { color }, s.frame), `[data-fx-entry="${index}"] [data-fx-key-preset="${id}"]`);
            return true;
        }
        const head = target.closest('[data-inspector] [data-fx-head]');
        if (head) { toggleCollapsed(s, head); return true; }
        const button = target.closest('[data-inspector] [data-fx-action]');
        if (!button) return false;
        if (button.disabled) return true;
        const action = button.dataset.fxAction, index = entryIndex(s, button), at = selector => `[data-fx-entry="${entryKey(button)}"] ${selector}`;
        if (action === 'add') openAddMenu(s, button);
        else if (action === 'on') stackEdit(s, 'effect on', (project, id) => K().setEffectOn(project, id, index, button.getAttribute('aria-checked') !== 'true'), at('[data-fx-action="on"]'));
        else if (action === 'menu') openEntryMenu(s, button, index);
        else if (action === 'remove') removeEntry(s, index);
        else if (action === 'lut-upload') { if (!s.readonly) askLUT(s, entryKey(button)); }
        else return false;
        return true;
    }
    // Alt+ArrowUp / Alt+ArrowDown on a focused entry header move the entry (spec §8.1).
    // - Matched by event.code like the keyframe shortcuts.
    // - The event is stopped here, so P.handleKeyframeKeys (which jumps between keyframes everywhere else) never sees it;
    //   the top and bottom entries keep the key without moving.
    function handleEffectStackKeys(s, event) {
        const target = event.target, head = target && typeof target.closest === 'function' ? target.closest('[data-fx-head]') : null;
        if (!head || !s.project || s.stageMode === 'source' || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
        if (event.code !== 'ArrowUp' && event.code !== 'ArrowDown') return false;
        event.preventDefault();
        event.stopPropagation();
        const from = entryIndex(s, head);
        moveEntry(s, from, from + (event.code === 'ArrowUp' ? -1 : 1));
        return true;
    }
    // Arrow keys, Home and End in the open transition picker (spec §8.6; plan index §4.26.9):
    // - the lists are read from the DOM in order (None, then one list per category). A list's columns are its buttons
    //   that share the first button's offsetTop, so the measured grid decides Up and Down;
    // - VideoStudioInspector.pickerMove picks the target, and focus moves there;
    // - the key is taken (no scrolling, no playhead move) even at an end without a move;
    // - Tab, Enter, Space, Esc and keys with a modifier keep their paths.
    // True when the key was taken.
    const PICKER_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
    function handleTransitionPickerKeys(s, event) {
        const target = event.target, button = target && typeof target.closest === 'function' ? target.closest('[data-tx-picker] [data-transition]') : null;
        if (!button || !PICKER_KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
        const lists = Array.from(button.closest('[data-tx-picker]').querySelectorAll('.vs-tx-list'), list => Array.from(list.querySelectorAll('[data-transition]')));
        const model = lists.map(items => ({ count: items.length, columns: Math.max(1, items.filter(item => item.offsetTop === items[0].offsetTop).length), disabled: items.map(item => item.disabled) }));
        const list = lists.findIndex(items => items.includes(button));
        const next = I().pickerMove(model, { list, index: list < 0 ? -1 : lists[list].indexOf(button) }, event.key);
        event.preventDefault();
        if (next) lists[next.list][next.index].focus();
        return true;
    }
    // The selected clip's entry a control belongs to, while the editor may change it. index is -1 for an effect the Colour
    // tab has not added yet.
    function paramTarget(s, el) {
        const found = selectedVisual(s), index = entryIndex(s, el), key = entryKey(el);
        if (!found || found.track.locked || s.readonly) return null;
        const list = Array.isArray(found.clip.effects) ? found.clip.effects : [];
        return list[index] || key === 'color' || key === 'lut' ? { found, index, key } : null;
    }
    const paramSelector = el => `[data-fx-entry="${entryKey(el)}"] [data-fx-param="${el.dataset.fxParam}"]`;
    // One edit of an entry's params, adding the entry when it is missing.
    function setParams(target, values, frame) {
        return (project, clipId) => { const index = ensureEntry(project, clipId, target.key); return typeof index === 'number' ? K().setEffectParams(project, clipId, index, values, frame) : index; };
    }
    // A live change without an undo step: the clip goes back in place when it is refused, and the reason shows once.
    function liveParams(s, holder, target, values) {
        if (!holder._vsBefore) { holder._vsBefore = P.snapshot(s); s.fieldGesture = true; }
        clearTimeout(s.autosaveTimer);
        const clip = target.found.clip, saved = JSON.stringify(clip), result = setParams(target, values, s.frame)(s.project, clip.id);
        if (result !== true) {
            restoreClip(clip, saved);
            if (!holder._vsRefused) { holder._vsRefused = true; P.showReason(s, result); }
            return false;
        }
        s.dirty = true; s.revision++;
        P.renderToolbar(s);
        if (s.preview) s.preview.seek(s.frame);
        return true;
    }
    function liveParam(s, input) {
        const target = paramTarget(s, input);
        if (!target || !liveParams(s, input, target, { [input.dataset.fxParam]: paramOf(input) })) return;
        const entry = target.found.clip.effects[entryIndex(s, input)], param = paramById(entry && Fx().effect(entry.id), input.dataset.fxParam);
        if (param) P.updateOutput(input, showParam(param, paramOf(input), P.uiLocale()));
    }
    // The end of a slider gesture records one undo step (P.recordChange). A change without a gesture (some keyboard paths) is
    // one applyEdit.
    function commitParam(s, input) {
        const before = input._vsBefore, selector = paramSelector(input), focused = document.activeElement === input;
        delete input._vsBefore; delete input._vsRefused;
        s.fieldGesture = false;
        if (!before) {
            const target = paramTarget(s, input);
            if (target) stackEdit(s, 'effect', setParams(target, { [input.dataset.fxParam]: paramOf(input) }, s.frame), focused ? selector : '');
            return;
        }
        if (JSON.stringify(before) !== JSON.stringify(s.project)) P.recordChange(s, 'effect', before);
        if (focused) refocus(s, selector);
    }
    // The LUT picker: one undo step.
    function selectParam(s, select) {
        const target = paramTarget(s, select);
        if (target) stackEdit(s, 'LUT', setParams(target, { [select.dataset.fxParam]: select.value }, s.frame), paramSelector(select));
    }
    // A crop field (percent of the source picture): one undo step through setCrop (auto-key while the side is animated).
    function commitCrop(s, input) {
        const value = Number(input.value) / 100, side = input.dataset.crop;
        if (!Number.isFinite(value) || !stackEdit(s, 'crop', (project, id) => K().setCrop(project, id, { [side]: Math.max(0, Math.min(0.95, value)) }, s.frame), `[data-crop="${side}"]`)) P.renderInspector(s);
    }
    // The Picture section's blend list and mask fields and a chroma_key entry's colour input (2d): one undo step each,
    // and true when the input was one of them. A mask field takes percent of the box (rotation in degrees) and is
    // clamped to the registry range; a refused or empty field shows the stored value again.
    function compositingChange(s, input) {
        if (input.matches('select[data-blend]')) { stackEdit(s, 'blend', (project, id) => K().setBlend(project, id, input.value), '[data-blend]'); return true; }
        if (input.matches('input[data-mask-field]')) {
            const field = input.dataset.maskField, spec = I().MASK_FIELDS.find(item => item[0] === field), value = spec ? Number(input.value) / spec[4] : NaN;
            const ok = input.value !== '' && Number.isFinite(value) && stackEdit(s, 'mask', (project, id) => K().setMask(project, id, { [field]: Math.max(spec[2] / spec[4], Math.min(spec[3] / spec[4], value)) }, s.frame), `[data-mask-field="${field}"]`);
            if (!ok) P.renderInspector(s);
            return true;
        }
        if (input.matches('input[type="color"][data-fx-param]')) {
            const target = paramTarget(s, input);
            if (target) stackEdit(s, 'key color', setParams(target, { [input.dataset.fxParam]: input.value }, s.frame), paramSelector(input));
            return true;
        }
        return false;
    }
    // "Upload .cube" (spec §5.7, §9). The file goes through the media import (P.uploadFile); the server parses it before
    // anything is written (Task 5). The new LUT asset then becomes the entry's look in one undo step. Nothing changes when
    // the entry is gone or is no LUT entry any more.
    async function uploadLUT(s, clipId, key, file) {
        if (!file || s.readonly || !s.project) return false;
        if (!/\.cube$/i.test(String(file.name || ''))) { P.showNotice(s, 'lutUploadType', 'Choose a .cube file.', true); return false; }
        const projectId = s.projectId, known = new Set(s.project.assets.map(asset => asset.id));
        await P.uploadFile(s, file);
        if (s.disposed || projectId !== s.projectId || !s.project) return false;
        const added = s.project.assets.find(asset => !known.has(asset.id) && asset.kind === 'lut');
        const found = added ? T().clipFor(s.project, clipId) : null, list = found && Array.isArray(found.clip.effects) ? found.clip.effects : [];
        if (!found || String(key) !== 'lut' && (!list[key] || list[key].id !== 'lut')) return false;
        return P.applyEdit(s, 'LUT', project => setParams({ key: String(key) }, { lut: added.id }, s.frame)(project, clipId));
    }
    // ---- Colour wheels (Task 15): a drag changes the project live and records one step; keys and resets are one edit each.
    const wheelValues = (el, x, y) => ({ [el.dataset.wheel + '_x']: x, [el.dataset.wheel + '_y']: y });
    const wheelSelector = el => `[data-fx-entry="${entryKey(el)}"] [data-wheel="${el.dataset.wheel}"]`;
    const wheelText = s => (key, fallback) => P.tr(s, key, fallback);
    function liveWheel(s, el, x, y) {
        const target = paramTarget(s, el);
        if (target && liveParams(s, el, target, wheelValues(el, x, y))) window.VideoStudioColorWheel.update(el, x, y, wheelText(s));
    }
    function commitWheel(s, el, cancelled) {
        const before = el._vsBefore, selector = wheelSelector(el);
        delete el._vsBefore; delete el._vsRefused;
        s.fieldGesture = false;
        if (!before) return;
        if (cancelled) { s.project = P.hydrateProject(s, before); P.renderUI(s); }
        else if (JSON.stringify(before) !== JSON.stringify(s.project)) P.recordChange(s, 'color wheel', before);
        refocus(s, selector);
    }
    function changeWheel(s, el, x, y) {
        const target = paramTarget(s, el);
        if (target) stackEdit(s, 'color wheel', setParams(target, wheelValues(el, x, y), s.frame), wheelSelector(el));
    }
    // ---- In and out animations (2e; markup in video-studio-inspector.js).
    //   - A preset list commits one undo step (VideoStudioKeyframeEdit.setAnim; None removes the side).
    //   - A length slider changes the project live while it is dragged: no undo step and no re-render, but its output
    //     and the clamp hint follow. It records one step when the gesture ends.
    //   - A change without a gesture (some keyboard paths) is one applyEdit.
    //   - A refusal puts the clip back and explains itself once per gesture.
    function animClampHint(s, input, clip) {
        const row = input.closest('[data-anim-side]'), hint = row && row.querySelector('[data-anim-clamped]');
        if (!hint) return;
        const text = I().animClampText({ tr: (key, fallback) => P.tr(s, key, fallback), locale: P.uiLocale(), project: s.project }, clip, input.dataset.animDuration);
        hint.hidden = !text;
        const span = hint.querySelector('span');
        if (span) span.textContent = text;
    }
    function liveAnimDuration(s, input) {
        const found = selectedVisual(s), side = input.dataset.animDuration;
        if (!found || found.track.locked || s.readonly) return;
        if (!input._vsBefore) { input._vsBefore = P.snapshot(s); s.fieldGesture = true; }
        clearTimeout(s.autosaveTimer);
        const clip = found.clip, saved = JSON.stringify(clip), result = K().setAnim(s.project, clip.id, side, { duration: Number(input.value) });
        if (result !== true && result !== window.VideoStudioEdit.REASON.nothing) {
            restoreClip(clip, saved);
            if (!input._vsRefused) { input._vsRefused = true; P.showReason(s, result); }
            return;
        }
        P.updateOutput(input, I().formatSeconds(Number(input.value), P.uiLocale(), s.project) + ' s');
        animClampHint(s, input, clip);
        if (result !== true) return;
        s.dirty = true; s.revision++;
        P.renderToolbar(s);
        if (s.preview) s.preview.seek(s.frame);
    }
    // The change event of a preset list or a length slider; true when the input was one of them.
    function animChange(s, input) {
        if (input.matches('select[data-anim-preset]')) {
            const side = input.dataset.animPreset;
            stackEdit(s, 'animation', (project, id) => K().setAnim(project, id, side, { preset: input.value }), `[data-anim-preset="${side}"]`);
            return true;
        }
        if (!input.matches('input[type="range"][data-anim-duration]')) return false;
        const side = input.dataset.animDuration, before = input._vsBefore, selector = `[data-anim-duration="${side}"]`;
        delete input._vsBefore; delete input._vsRefused;
        s.fieldGesture = false;
        if (!before) stackEdit(s, 'animation length', (project, id) => K().setAnim(project, id, side, { duration: Number(input.value) }), selector);
        else { if (JSON.stringify(before) !== JSON.stringify(s.project)) P.recordChange(s, 'animation length', before); refocus(s, selector); }
        return true;
    }

    // ---- What the panel shows beyond the clip itself.
    const E = () => window.VideoStudioEdit;
    const assetOf = (s, clip) => (s.project.assets || []).find(item => item.id === clip.asset_id) || {};
    const kindOf = (s, found) => I().kindOf(found.clip, assetOf(s, found.clip), found.track);
    // Several clips: every selected clip that is not just the sound of a selected film. Null when the selection is one clip
    // with its link partners.
    function manyView(s) {
        const ids = P.selectedIds(s), group = P.linkedIds(s, [s.selectedClipId], false);
        if (ids.length < 2 || ids.every(id => group.includes(id))) return null;
        const all = ids.map(id => T().clipFor(s.project, id)).filter(Boolean), films = new Set(all.filter(item => item.track.kind !== 'audio' && item.clip.link).map(item => item.clip.link));
        const units = all.filter(item => item.track.kind !== 'audio' || !films.has(item.clip.link)), kinds = new Map(), free = list => list.some(item => !item.track.locked);
        units.forEach(item => { const kind = kindOf(s, item); kinds.set(kind, (kinds.get(kind) || 0) + 1); });
        const one = list => ({ value: list[0], mixed: list.some(value => Math.abs(value - list[0]) > 1e-6) }), first = item => (item.clip.id === s.selectedClipId ? -1 : 0);
        const visual = units.filter(item => item.track.kind !== 'audio').sort((a, b) => first(a) - first(b)), timed = all.filter(item => ['video', 'audio'].includes(assetOf(s, item.clip).kind)).sort((a, b) => first(a) - first(b)), ramped = timed.filter(item => Fx().hasRamp(item.clip));
        return {
            ids, count: units.length, kinds: Array.from(kinds), span: Math.max(...all.map(item => item.clip.start + item.clip.duration)) - Math.min(...all.map(item => item.clip.start)),
            opacity: visual.length ? Object.assign(one(visual.map(item => Math.round(Fx().clipState(item.clip, s.frame, s.project).opacity * 100))), { ids: visual.map(item => item.clip.id), off: !free(visual) }) : null,
            speed: timed.length ? Object.assign(one(timed.map(item => Number(item.clip.speed) || 1)), ramped.length ? { mixed: true, ramped: ramped.length === timed.length } : {}, { ids: timed.map(item => item.clip.id) }) : null,
            label: all.every(item => (item.clip.label || '') === (all[0].clip.label || '')) ? all[0].clip.label || '' : null, linked: all.every(item => item.clip.link && item.clip.link === all[0].clip.link), disabled: !!T().clipFor(s.project, s.selectedClipId).clip.disabled
        };
    }
    // The clip on an audio track that plays a film's detached sound.
    function soundPartner(s, found) {
        const { clip } = found;
        if (found.track.kind === 'audio' || !clip.audio_detached || !clip.link) return null;
        for (const track of s.project.tracks) if (track.kind === 'audio') for (const item of track.clips) if (item.link === clip.link && item.asset_id === clip.asset_id) return { clip: item, trackName: track.name, locked: !!track.locked };
        return null;
    }
    function mediumRows(s, asset) {
        if (!asset.id || !asset.kind) return [];
        const timed = asset.kind === 'video' || asset.kind === 'audio', rows = [
            [P.tr(s, 'fileName', 'File'), P.assetDisplayName(s, asset)], [P.tr(s, 'mediaKind', 'Kind'), P.assetKindLabel(s, asset)], [P.tr(s, 'length', 'Length'), timed ? I().formatTime(asset.duration_frames || 0, s.project) : ''],
            [P.tr(s, 'colResolution', 'Resolution'), P.resolutionLabel(asset)], [P.tr(s, 'colFrameRate', 'Frame rate'), P.frameRateLabel(asset)], [P.tr(s, 'colCodec', 'Codec'), asset.codec], [P.tr(s, 'colSize', 'Size'), P.formatBytes(asset.size_bytes, P.uiLocale())]
        ];
        return rows.filter(row => row[1]);
    }
    function panelView(s) {
        const panel = { keys: combo => (P.tips && P.tips.keyNames ? P.tips.keyNames(s, combo).join(' ') : ''), paint: (host, head) => paint(s, host, head) };
        const found = s.project && s.selectedClipId && T().clipFor(s.project, s.selectedClipId);
        if (!s.project || !s.media) return panel;
        if (!found) {
            const all = s.project.tracks.flatMap(track => track.clips.map(clip => ({ clip, track }))), film = all.find(item => item.track.kind !== 'audio' && assetOf(s, item.clip).kind === 'video');
            return Object.assign(panel, { assetId: s.selectedAssetId, count: { picture: all.filter(item => item.track.kind !== 'audio').length, sound: all.filter(item => item.track.kind === 'audio').length }, projectThumb: film ? s.media.poster(assetOf(s, film.clip)) : '' });
        }
        return Object.assign(panel, { multi: manyView(s), sound: soundPartner(s, found), medium: found.clip.text ? [] : mediumRows(s, assetOf(s, found.clip)), resets: new Set(Object.keys(RESETS).filter(id => !s.readonly && !found.track.locked && RESETS[id].has(found, s))) });
    }

    // ---- Resets of one section: one undo step, keyframes of the values included. has: there is something to reset.
    const BOX = ['x', 'y', 'width', 'height'], CROPS = ['l', 't', 'r', 'b'];
    const keyed = (clip, paths) => paths.some(path => K().keysOf(clip, path).length > 0);
    const still = (s, project, id, paths) => paths.forEach(path => { if (K().keysOf(T().clipFor(project, id).clip, path).length) K().setAnimated(project, id, path, false, s.frame); });
    const colorAt = clip => (clip.effects || []).findIndex(entry => entry.id === 'color');
    const colorReset = ids => ({
        has: ({ clip }) => { const entry = (clip.effects || [])[colorAt(clip)], spec = Fx().effect('color'); return !!entry && ids.some(id => entry.keyframes && entry.keyframes[id] || entry.params && entry.params[id] != null && Math.abs(entry.params[id] - paramById(spec, id).default) > 1e-6); },
        run: (s, project, { clip }) => { const at = colorAt(clip), spec = Fx().effect('color'); still(s, project, clip.id, ids.map(id => 'effects.' + at + '.' + id)); return K().setEffectParams(project, clip.id, at, Object.fromEntries(ids.map(id => [id, paramById(spec, id).default])), s.frame); }
    });
    const RESETS = {
        position: {
            has: ({ clip, track }) => keyed(clip, BOX.concat('rotation', 'opacity')) || !!clip.rotation || clip.opacity !== 1 || (track.kind === 'video' ? clip.x || clip.y || clip.width !== 1 || clip.height !== 1 || clip.fit === 'cover' : I().anchorOf(clip) !== 'mc'),
            // A film fills the frame; a title or an overlay keeps its size and goes to the middle.
            run: (s, project, { clip, track }) => {
                still(s, project, clip.id, BOX.concat('rotation', 'opacity'));
                Object.assign(clip, { rotation: 0, opacity: 1 }, track.kind === 'video' ? { x: 0, y: 0, width: 1, height: 1, fit: 'contain' } : I().presetBox('mc', clip));
                return true;
            }
        },
        crop: {
            has: ({ clip }) => keyed(clip, CROPS.map(side => 'crop.' + side)) || !!clip.crop && CROPS.some(side => clip.crop[side] > 0) || !!clip.flip_h || !!clip.flip_v,
            run: (s, project, { clip }) => { still(s, project, clip.id, CROPS.map(side => 'crop.' + side)); K().setFlip(project, clip.id, 'h', false); K().setFlip(project, clip.id, 'v', false); K().setCrop(project, clip.id, { l: 0, t: 0, r: 0, b: 0 }, s.frame); return true; }
        },
        blend: { has: ({ clip }) => (clip.blend || 'normal') !== 'normal' || !!clip.mask, run: (s, project, { clip }) => { K().setBlend(project, clip.id, 'normal'); K().removeMask(project, clip.id); return true; } },
        tone: colorReset(COLOR_SLIDERS), wheels: colorReset(MASTERS.flatMap(id => [id, id + '_x', id + '_y'])),
        anim: { has: ({ clip }) => !!clip.anim_in || !!clip.anim_out, run: (s, project, { clip }) => { ['in', 'out'].forEach(side => K().setAnim(project, clip.id, side, { preset: 'none' })); return true; } },
        sound: {
            has: (found, s) => { const { clip } = soundPartner(s, found) || found; return Number(clip.volume == null ? 1 : clip.volume) !== 1 || !!clip.fade_in || !!clip.fade_out; },
            run: (s, project, found) => { const partner = soundPartner(Object.assign({}, s, { project }), found); if (partner && partner.locked) return E().REASON.locked; Object.assign((partner || found).clip, { volume: 1, fade_in: 0, fade_out: 0 }); return true; }
        },
        speed: { has: ({ clip }) => !!clip.speed && clip.speed !== 1 || Fx().hasRamp(clip), run: (s, project, { clip }) => E().setSpeed(project, timedIds(s, project, P.linkedIds(s, [clip.id], false)), 1, !!s.view.keepSpeed) }
    };
    const timedIds = (s, project, ids) => ids.filter(id => { const found = T().clipFor(project, id), asset = found && (project.assets || []).find(item => item.id === found.clip.asset_id); return !!asset && ['video', 'audio'].includes(asset.kind); });
    function resetSection(s, id) {
        if (s.readonly) return P.refuse ? P.refuse(s) : false;
        const ok = !!RESETS[id] && P.applyEdit(s, 'reset', project => RESETS[id].run(s, project, T().clipFor(project, s.selectedClipId)));
        refocus(s, `[data-fold="${id}"]`);
        return ok;
    }

    // ---- Controls that hold a P.gesture while they move: sliders beside number fields, values of several clips, and the
    // sound of the partner clip.
    const hold = (s, input) => (input._vsBefore && input._vsBefore.live ? input._vsBefore : (input._vsBefore = P.gesture(s)));
    function letGo(input) { const run = input._vsBefore; delete input._vsBefore; return !!run && !!run.commit && run.commit(); }
    const fieldOf = el => el.closest('.vs-kf-field').querySelector('input[type="number"]');
    // The clips move from where they were at the start of the gesture: repeated retiming would add up rounding.
    function retime(s, input, ids, speed) {
        const base = input._vsTracks || (input._vsTracks = JSON.stringify(s.project.tracks)), keep = !!(s.view && s.view.keepSpeed);
        return hold(s, input).live(project => { project.tracks = JSON.parse(base); return E().setSpeed(project, timedIds(s, project, ids), speed, keep); });
    }
    const mateSpeed = value => { const speed = 2 ** value; return Math.abs(value) < 0.05 ? 1 : Math.max(0.25, Math.min(16, Math.round(speed * 20) / 20)); };
    function liveMate(s, input) {
        const [group, name] = input.dataset.mate.split('.'), number = fieldOf(input), value = Number(input.value), id = s.selectedClipId, frame = s.frame;
        if (group === 'speed') {
            const many = number.dataset.multi != null ? manyView(s) : null, speed = mateSpeed(value);
            if (retime(s, input, many ? many.speed.ids : P.linkedIds(s, P.selectedIds(s), false), speed)) number.value = String(speed);
        } else if (hold(s, input).live(project => (group === 'crop' ? K().setCrop(project, id, { [name]: Math.min(0.95, value / 100) }, frame) : K().setMask(project, id, { [name]: value / I().MASK_FIELDS.find(item => item[0] === name)[4] }, frame)))) number.value = String(value);
        showValues(s, input.closest('.vs-kf-field'), input);
    }
    // The clips a common value could not change, by name.
    function tellSkipped(s, ids) {
        const names = ids.map(id => T().clipFor(s.project, id)).filter(found => found && found.track.locked).map(({ clip }) => (clip.text ? clip.text.split('\n')[0] : P.assetDisplayName(s, assetOf(s, clip))));
        if (names.length) P.showNotice(s, '', P.tr(s, 'multiSkipped', 'Left as they are, because their track is locked: {{names}}').split('{{names}}').join(Array.from(new Set(names)).join(', ')), false);
    }
    function liveMany(s, input) {
        const many = manyView(s), value = Number(input.value);
        if (!many || input.dataset.multi !== 'opacity') return;
        hold(s, input).live(project => {
            let done = 0, why = E().REASON.nothing;
            many.opacity.ids.forEach(id => { const result = K().setValues(project, id, { opacity: value / 100 }, s.frame); if (result === true || result === E().REASON.nothing) done++; else why = result; });
            return done ? true : why;
        });
        P.updateOutput(input, P.percentText(value));
    }
    function commitMany(s, input) {
        const many = manyView(s), name = input.dataset.multi;
        if (name === 'speed') {
            const speed = Number(input.value);
            if (many && input.value !== '' && speed >= 0.25 && speed <= 16) P.applyEdit(s, 'speed', project => E().setSpeed(project, many.speed.ids, speed, !!s.view.keepSpeed));
            P.renderInspector(s);
        } else letGo(input);
        if (many && many[name]) tellSkipped(s, many[name].ids);
    }
    function livePartner(s, input) {
        const name = input.dataset.field, id = input.dataset.clip, value = Number(input.value), found = T().clipFor(s.project, id);
        if (!found || found.track.locked) return;
        const next = name === 'volume' ? Math.max(0, Math.min(4, value / 100)) : Math.max(0, Math.min(found.clip.duration, Math.round(value)));
        hold(s, input).live(project => { T().clipFor(project, id).clip[name] = next; return true; });
        P.updateOutput(input, name === 'volume' ? P.percentText(value) : I().formatSeconds(next, P.uiLocale(), s.project) + ' s');
    }
    const own = (s, event) => { const el = event.target; return el && el.closest && el.closest('[data-inspector]') ? el : null; };
    function onInput(s, event) {
        const input = own(s, event);
        if (!input) return false;
        if (input.dataset.mate) { liveMate(s, input); return true; }
        if (input.dataset.multi) { if (input.type === 'range') liveMany(s, input); return true; }
        if (input.dataset.clip && input.dataset.field) { livePartner(s, input); return true; }
        if (input.dataset.textStyle === 'font_size') P.updateOutput(input, Math.round(Number(input.value)) + ' px');
        return false;
    }
    function onChange(s, event) {
        const input = own(s, event);
        if (!input) return false;
        if (input.dataset.mate) { delete input._vsTracks; const many = fieldOf(input).dataset.multi != null && manyView(s); letGo(input); if (many) tellSkipped(s, many.speed.ids); return true; }
        if (input.dataset.multi) { commitMany(s, input); return true; }
        if (input.dataset.clip && input.dataset.field) { letGo(input); return true; }
        const keep = input.dataset.speedKeep != null ? 'keepSpeed' : input.dataset.rampKeep != null ? 'keepRamp' : '';
        if (keep) { s.view[keep] = input.checked; P.saveView(s); return true; }
        return false;
    }

    // ---- Tabs, commands of the panel, keys.
    // Opens a tab of the selected clip's kind; sec also unfolds a section and brings it into view.
    function setInspectorTab(s, tab, sec) {
        const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null, host = s.q('[data-inspector]'), tabs = s.q('[data-insp-tabs]');
        if (!found || !host) return false;
        const kind = kindOf(s, found), view = s.view || (s.view = {});
        if (!I().TABS[kind].includes(tab)) return false;
        (view.itab || (view.itab = {}))[kind] = tab;
        if (sec) (view.folds || (view.folds = {}))[sec] = true;
        if (P.saveView) P.saveView(s);
        if (!tabs || !tabs.querySelector(`[data-itab-button="${tab}"]`)) { P.renderInspector(s); return true; }
        I().showTab(host, tabs, kind, tab, I().tabName({ tr: (key, fallback) => P.tr(s, key, fallback) }, tab));
        const at = sec && host.querySelector(`[data-sec="${sec}"]`);
        if (at) { const toggle = at.querySelector('[data-fold]'); if (toggle.getAttribute('aria-expanded') !== 'true') { toggle.setAttribute('aria-expanded', 'true'); at.querySelector('.vs-section-body').hidden = false; host._vsTouched = true; } at.scrollIntoView({ block: 'nearest' }); }
        paint(s, host, s.q('[data-insp-head]'));
        return true;
    }
    // The commands of the selected media item and of the panel itself.
    const DO = {
        colour: s => P.setWorkspace(s, 'colour'), 'fx-library': s => { if (P.setLibraryOpen) P.setLibraryOpen(s, true); P.setTab(s, 'effects'); },
        source: s => P.openSource(s, s.selectedAssetId), rename: s => P.openRenameAsset(s, s.selectedAssetId), move: s => P.openMoveDialog(s, [s.selectedAssetId]), remove: s => P.removeAssets(s, [s.selectedAssetId], false)
    };
    function onClick(s, event) {
        const target = event.target.closest ? event.target.closest('[data-inspector-root] :is([data-itab-button],[data-reset],[data-row-reset],[data-insp-do],[data-action="clip-menu"])') : null;
        if (!target) return false;
        if (target.disabled) return true;
        if (target.dataset.itabButton) setInspectorTab(s, target.dataset.itabButton);
        else if (target.dataset.reset) resetSection(s, target.dataset.reset);
        else if (target.dataset.inspDo) DO[target.dataset.inspDo](s);
        else if (target.dataset.rowReset != null) press(target.parentElement.querySelector('.vs-value'), 'Delete');
        else { const rect = target.getBoundingClientRect(); P.openClipMenu(s, s.selectedClipId, rect.right, rect.bottom, {}); }
        return true;
    }
    // A key press on a value: P.rows does the edit, so that limits, keyframes and undo stay in one place.
    function press(value, key, shiftKey, type) {
        if (!value) return;
        if ((type || 'keydown') === 'keydown') value.focus({ preventScroll: true });
        value.dispatchEvent(new KeyboardEvent(type || 'keydown', { key, shiftKey: !!shiftKey, bubbles: true, cancelable: true }));
    }
    function onKeyFirst(s, event) {
        const target = event.target;
        if (!target || !target.closest) return false;
        const done = () => { event.preventDefault(); event.stopPropagation(); return true; }, plain = !event.altKey && !event.ctrlKey && !event.metaKey;
        const tab = target.closest('[data-itab-button]'), head = target.closest('[data-inspector] [data-fx-head]');
        if (tab && plain && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
            const list = Array.from(tab.parentElement.querySelectorAll('[data-itab-button]')), at = list.indexOf(tab);
            const next = list[event.key === 'Home' ? 0 : event.key === 'End' ? list.length - 1 : (at + (event.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length];
            setInspectorTab(s, next.dataset.itabButton);
            next.focus();
            return done();
        }
        // Delete on an effect removes the effect, never the clip.
        if (head && plain && (event.key === 'Delete' || event.key === 'Backspace')) { if (s.readonly) P.refuse(s); else removeEntry(s, entryIndex(s, head)); return done(); }
        if (target.closest('[data-inspector] .vs-value,[data-inspector] .vs-value-input')) requestAnimationFrame(() => showValues(s));
        return false;
    }

    // ---- Following the controls: units over number fields, the sliders beside them, marks of changed rows, pictures.
    function showValues(s, root, moving) {
        const host = root || s.q && s.q('[data-inspector]');
        if (!host || s.disposed) return;
        const active = document.activeElement;
        host.querySelectorAll('.vs-shown').forEach(shown => {
            const input = shown.parentElement.querySelector('input[type="number"]'), [text, unit] = I().shownText(input.value, Number(shown.dataset.digits), shown.dataset.unit, P.uiLocale(), input.placeholder);
            if (shown.textContent !== text + unit) shown.replaceChildren(text, ...(unit ? [Object.assign(document.createElement('small'), { textContent: unit })] : []));
            const mate = input.closest('.vs-kf-field').querySelector('.vs-mate');
            if (!mate) return;
            mate.disabled = input.disabled;
            if (mate === moving || mate._vsBefore || mate === active && root) return;
            const next = input.value === '' ? mate.dataset.default : mate.dataset.mate === 'speed' ? Math.log2(Number(input.value)) : input.value;
            mate.value = String(next);
            if (P.rows) P.rows.fill(mate);
        });
    }
    // The dot of a changed row resets it. A label's first control names it, so the button comes last.
    function markRows(s, host) {
        host.querySelectorAll('.vs-kf-line,.vs-kf-field,label.vs-slider').forEach(row => {
            const label = row.matches('label') ? row : row.querySelector('label');
            if (row.matches('.vs-kf-line > label,.vs-wheel-foot label') || row.closest('.vs-wheel-foot') || row.querySelector('[data-row-reset]') || row.matches('label') && !row.querySelector('[data-default]')) return;
            const name = P.tr(s, 'sectionReset', 'Reset {{name}}').split('{{name}}').join(label.querySelector('span').textContent);
            row.append(Object.assign(document.createElement('button'), { type: 'button', className: 'vs-row-reset', tabIndex: -1, title: name }));
            row.lastElementChild.dataset.rowReset = '';
            row.lastElementChild.setAttribute('aria-label', name);
        });
    }
    function paint(s, host, head) {
        clearTimeout(s.inspPaint);
        if (s.disposed || !s.project || !s.media || !host || !host.isConnected) return;
        showValues(s, host); markRows(s, host); I().playhead(s, host);
        const again = () => { clearTimeout(s.inspPaint); s.inspPaint = setTimeout(() => paint(s, host, head), 60); }, tiles = host.querySelector('[data-look-tiles]');
        if (tiles && P.paintLookTiles) P.paintLookTiles(s, tiles);
        // The waves come from a background decoder that tells nobody when it is done.
        const wait = I().paintPictures(s, host, head, again);
        s.inspWaits = wait ? (s.inspWaits || 0) + 1 : 0;
        if (wait && s.inspWaits < 80) s.inspPaint = setTimeout(() => paint(s, host, head), 400);
    }
    // The transition picker stays open while clips are looked through, as long as a clip follows the selected one.
    // video-studio.js closes it with the selection; this runs just before the panel reads the flag.
    function keepPicker(s) {
        const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null, id = found ? found.clip.id : '';
        if (s.txClip && id && s.txClip !== id && s.txWasOpen) s.transitionPickerOpen = found.track.kind !== 'audio' && found.track.clips.some(clip => clip.start > found.clip.start);
        s.txClip = id; s.txWasOpen = !!s.transitionPickerOpen || !!s.txWasOpen && !id;
    }
    (P.onFrame = P.onFrame || []).push((s, frame, playing) => { const host = s.q && s.q('[data-inspector]'); if (!host) return; I().playhead(s, host); if (!playing) showValues(s, host); if (P.rows && P.rows.busy(s)) host._vsTouched = true; });
    (P.onLayout = P.onLayout || []).push(s => { const host = s.q && s.q('[data-inspector]'); if (host && s.project) paint(s, host, s.q('[data-insp-head]')); });
    (P.onClick = P.onClick || []).push(onClick);
    (P.onInput = P.onInput || []).push(onInput);
    (P.onChange = P.onChange || []).push(onChange);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    // "Speed…" of the clip menu and of the command search focuses the field, which is in the Clip tab.
    const focusSpeed = P.focusSpeed;
    if (focusSpeed) P.focusSpeed = s => { setInspectorTab(s, 'clip', 'speed'); focusSpeed(s); };
    const canTab = tab => s => { const found = s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null; return found && I().TABS[kindOf(s, found)].includes(tab) ? true : found ? ['commandNotForClip', 'Not possible for this clip'] : ['noClipSelected', 'No clip selected']; };
    (P.commands = P.commands || []).push(...[['text', 'titles', 'Inspector: Text'], ['picture', 'image', 'Inspector: Picture'], ['colour', 'colour', 'Inspector: Color'], ['motion', 'diamond', 'Inspector: Motion'], ['sound', 'speaker', 'Inspector: Sound'], ['clip', 'sliders', 'Inspector: Clip']].map(([tab, icon, english]) => ({
        id: 'inspector-' + tab, icon, group: 'view', ws: 'edit', label: ['cmdInspector_' + tab, english], words: 'inspektor eigenschaften properties tab', enabled: canTab(tab),
        run: s => { if (!s.q('.vs-inspector').offsetWidth) P.setInspectorOpen(s, true, false); setInspectorTab(s, tab); }
    })), ...[['position', 'cmdReset_position', 'Reset position and size'], ['crop', 'cmdReset_crop', 'Reset the crop'], ['tone', 'cmdReset_tone', 'Reset the color correction']].map(([id, key, english]) => ({
        id: 'reset-' + id, icon: 'reset', group: 'clip', ws: ['edit', 'colour'], quiet: true, label: [key, english], words: 'zurücksetzen reset', run: s => resetSection(s, id),
        enabled: s => { const found = s.project && s.selectedClipId ? selectedVisual(s) : null; return !found || found.track.locked || s.readonly || !!found.clip.text && id !== 'position' ? ['commandNotForClip', 'Not possible for this clip'] : RESETS[id].has(found, s) ? true : ['valueIsDefault', 'This is the default already']; }
    })));

    // Delegated listeners on the inspector (they end with s.abort):
    // - sliders: input changes the project live, change records one step; lists, colours and the LUT file commit on change;
    // - entries drag by their grip and drop before or after another entry;
    // - the wheel over the focused value steps it.
    function wireEffectStack(s) {
        const host = s.q('[data-inspector]'), signal = s.abort.signal;
        if (!host) return;
        ['input', 'change'].forEach(type => host.addEventListener(type, () => { host._vsTouched = true; }, { signal, capture: true }));
        // What is being typed goes to its own clip and frame before a press elsewhere changes either.
        s.app.addEventListener('pointerdown', event => { const field = document.activeElement; if (field && field.matches('input,textarea') && host.contains(field) && !host.contains(event.target)) field.blur(); }, { signal, capture: true });
        host.addEventListener('pointermove', () => { if (P.rows && P.rows.busy(s)) showValues(s, host); }, { signal });
        host.addEventListener('click', event => { if (event.target.closest('[data-fold]')) requestAnimationFrame(() => paint(s, host, s.q('[data-insp-head]'))); }, { signal });
        let turned = 0, rest = 0;
        host.addEventListener('wheel', event => {
            const value = event.target.closest && event.target.closest('.vs-value');
            if (!value || value !== document.activeElement || event.ctrlKey || event.metaKey || s.readonly || value.classList.contains('is-editing')) return;
            event.preventDefault(); event.stopPropagation();
            const delta = (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 32 : 1);
            turned = Math.abs(delta) >= 50 ? Math.sign(delta) * 30 : turned + delta;
            while (Math.abs(turned) >= 30) { press(value, turned < 0 ? 'ArrowUp' : 'ArrowDown', event.shiftKey); turned -= Math.sign(turned) * 30; }
            clearTimeout(rest);
            // The turn is one undo step: it ends when the wheel rests.
            rest = setTimeout(() => { turned = 0; press(document.activeElement === value ? value : null, 'ArrowUp', false, 'keyup'); }, 350);
        }, { signal, capture: true, passive: false });
        host.addEventListener('input', event => {
            const input = event.target;
            if (!input || !input.matches) return;
            if (input.matches('input[type="range"][data-fx-param]')) liveParam(s, input);
            else if (input.matches('input[type="range"][data-anim-duration]')) liveAnimDuration(s, input);
        }, { signal });
        host.addEventListener('change', event => {
            const input = event.target;
            if (!input || !input.matches) return;
            if (input.matches('input[type="range"][data-fx-param]')) commitParam(s, input);
            else if (input.matches('select[data-fx-param]')) selectParam(s, input);
            else if (input.matches('[data-crop]')) commitCrop(s, input);
            else if (compositingChange(s, input) || animChange(s, input)) return;
            else if (input.matches('[data-fx-lut-file]')) {
                const file = input.files && input.files[0], target = s.fxUpload;
                input.value = '';
                s.fxUpload = null;
                if (file && target) uploadLUT(s, target.clipId, target.key, file);
            }
        }, { signal });
        const clear = classes => host.querySelectorAll('.' + classes.join(',.')).forEach(el => el.classList.remove(...classes));
        const over = event => {
            const item = s.fxDrag != null && event.target && event.target.closest ? event.target.closest('.vs-fx-stack [data-fx-entry]') : null;
            if (!item) return null;
            const rect = item.getBoundingClientRect();
            return { item, index: Number(item.dataset.fxEntry), after: event.clientY > rect.top + rect.height / 2 };
        };
        host.addEventListener('dragstart', event => {
            const grip = event.target && event.target.closest ? event.target.closest('[data-fx-grip]') : null;
            if (!grip) return;
            const found = selectedVisual(s), index = entryIndex(s, grip);
            if (!found || found.track.locked || s.readonly || index < 0) { event.preventDefault(); return; }
            s.fxDrag = index;
            event.dataTransfer.setData(ENTRY_MIME, String(index));
            event.dataTransfer.effectAllowed = 'move';
            const item = grip.closest('[data-fx-entry]');
            if (event.dataTransfer.setDragImage) event.dataTransfer.setDragImage(item, 16, 16);
            item.classList.add('is-dragging');
        }, { signal });
        host.addEventListener('dragover', event => {
            const hit = over(event);
            if (!hit) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            clear(['is-drop-before', 'is-drop-after']);
            hit.item.classList.add(hit.after ? 'is-drop-after' : 'is-drop-before');
        }, { signal });
        host.addEventListener('drop', event => {
            const hit = over(event), from = s.fxDrag;
            if (!hit) return;
            event.preventDefault();
            event.stopPropagation();
            s.fxDrag = null;
            clear(['is-drop-before', 'is-drop-after', 'is-dragging']);
            moveEntry(s, from, dropIndex(from, hit.index, hit.after));
        }, { signal });
        host.addEventListener('dragend', () => { s.fxDrag = null; clear(['is-drop-before', 'is-drop-after', 'is-dragging']); }, { signal });
        host.addEventListener('dblclick', event => {
            const input = event.target && event.target.closest ? event.target.closest('input[type="range"][data-default]') : null;
            if (!input || input.disabled || s.readonly) return;
            const def = String(input.dataset.default);
            if (input.value === def) return;
            input.value = def;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }, { signal });
        if (window.VideoStudioColorWheel) window.VideoStudioColorWheel.wire(host, { live: (el, x, y) => liveWheel(s, el, x, y), commit: (el, cancelled) => commitWheel(s, el, cancelled), change: (el, x, y) => changeWheel(s, el, x, y) }, signal);
    }
    // Keeps the effect sliders and the crop fields on the playhead while it moves (paused), like the box fields. Called by
    // P.syncKeyframeControls with its keyframe view.
    // - Animated values show the value at the playhead and freeze while the playhead is outside the clip.
    // - A control under the pointer or caret keeps what the user is doing.
    function syncEffectControls(s, view, host) {
        const found = selectedVisual(s);
        if (!found || !view || !host) return;
        const outside = outsideText(s), active = document.activeElement, clip = found.clip;
        host.querySelectorAll('[data-fx-entry] input[type="range"][data-fx-param]').forEach(input => {
            const index = entryIndex(s, input), c = view.controls['effects.' + index + '.' + input.dataset.fxParam];
            if (!c || !c.animated) return;
            input.disabled = view.locked || !view.inside;
            input.title = view.inside ? '' : outside;
            if (input._vsBefore || input === active || keepsValue(s, input)) return;
            input.value = String(input.dataset.scale === 'bipolar' ? toBipolar(Number(c.value)) : c.value);
            const entry = clip.effects && clip.effects[index], param = paramById(entry && Fx().effect(entry.id), input.dataset.fxParam);
            if (param) P.updateOutput(input, showParam(param, c.value, P.uiLocale()));
        });
        host.querySelectorAll('[data-crop]').forEach(input => {
            const c = view.controls['crop.' + input.dataset.crop];
            if (!c) return;
            const frozen = !view.inside && c.animated;
            input.disabled = view.locked || frozen;
            input.title = frozen ? outside : '';
            if (input !== active || !keepsValue(s, input)) input.value = String(Math.round(Number(c.value) * 1e8) / 1e6);
        });
        // The mask fields (2d) follow the playhead like the crop fields; Edit mask in the preview needs the playhead inside.
        host.querySelectorAll('[data-mask-field]').forEach(input => {
            const spec = I().MASK_FIELDS.find(item => item[0] === input.dataset.maskField), c = spec ? view.controls['mask.' + spec[0]] : null;
            if (!c) return;
            const frozen = !view.inside && c.animated;
            input.disabled = view.locked || frozen;
            input.title = frozen ? outside : '';
            if (input !== active || !keepsValue(s, input)) input.value = String(Math.round(Number(c.value) * spec[4] * 1e6) / 1e6);
        });
        const maskMode = host.querySelector('[data-action="mask-mode"]');
        if (maskMode) {
            maskMode.disabled = view.locked || !view.inside || !clip.mask;
            maskMode.title = !view.inside && clip.mask ? P.tr(s, 'maskModeOutside', 'Move the playhead into the selected clip to edit its mask in the preview.') : P.tr(s, 'maskMode', 'Edit mask in the preview');
        }
        // Animated wheels follow the playhead too, and freeze outside the clip.
        if (window.VideoStudioColorWheel) host.querySelectorAll('[data-fx-entry] [data-wheel]').forEach(el => {
            const base = 'effects.' + entryIndex(s, el) + '.' + el.dataset.wheel, cx = view.controls[base + '_x'], cy = view.controls[base + '_y'];
            if (!cx || !cy || (!cx.animated && !cy.animated)) return;
            const off = view.locked || !view.inside;
            el.setAttribute('aria-disabled', String(off));
            el.tabIndex = off ? -1 : 0;
            if (!el._vsBefore) window.VideoStudioColorWheel.update(el, cx.value, cy.value, (key, fallback) => P.tr(s, key, fallback));
        });
    }

    window.VideoStudioInspectorEffects = { section, colourSections, menuModel, entryMenu, entryName, dropIndex, formatValue, showParam, toBipolar, fromBipolar, addEntry, ensureEntry, KEY_PRESETS };
    Object.assign(P, { effectView, addEffect, effectCommand, handleEffectStackKeys, wireEffectStack, uploadLUT, syncEffectControls, compositingChange, animChange, liveAnimDuration, setInspectorTab, resetInspectorSection: resetSection, showInspectorValues: showValues, keepsInspectorValue: keepsValue, handleTransitionPickerKeys });
})();
