(function () {
    'use strict';

    // Plan mode storyboard (DOM only). VideoStudioPlan (video-studio-plan.js) owns state, requests and edits and hands
    // this file a view (VideoStudioPlan.view(s)): the idea page, the loading, error and unsupported states, the storyboard
    // (idea and agent line, one row per scene, the bottom bar) and the side panel with the chosen scene and "Style and sound".
    // The markup is built as text and brought into the page by patch(): elements stay, so a field keeps its caret, a playing
    // narration goes on and a pressed button gets its click.
    // Controls carry data-plan-* attributes only: the shell's click, input and change handlers react to data-action,
    // data-field, data-transition and similar names, so none of those appear here.
    const P = window.VideoStudioParts;
    const tr = (s, key, fallback) => P.tr(s, key, fallback);
    const esc = (s, value) => P.esc(s, value);
    const icon = (name, size, cls) => P.icon(name, size, cls);
    const fill = (text, vars) => P.fill(text, vars);
    const label = (s, key, fallback) => esc(s, tr(s, key, fallback));
    const own = (map, key) => Object.prototype.hasOwnProperty.call(map, key);
    const trimmed = value => String(value == null ? '' : value).trim();

    const MAX_SCENES = 12;
    const MAX_CHARACTERS = 6;
    const REASONS = {
        provider_images_public_url_only: 'This video provider accepts start images only as public web addresses.',
        provider_unsupported: 'The configured video provider does not support plan mode.',
        generation_unavailable: 'Video generation is not set up.'
    };
    const PHASES = { outline: 'Scene outline', details: 'Scene details', check: 'Checking the plan', revise: 'Revising a scene' };
    const KINDS = { cut: 'Cut', continue: 'Seamless', bridge: 'Bridge', blend: 'Blend' };
    const KIND_ICONS = { cut: 'split', continue: 'link', bridge: 'magnetic', blend: 'transitions' };
    const SOURCES = { generated: 'Generated image', library: 'Library image', none: 'Text only', chain: 'Continues from scene {{number}}', bridge: 'Shared frame with scene {{number}}' };
    const SOURCE_ICONS = { generated: 'ai', library: 'image', none: 'text', chain: 'link', bridge: 'magnetic' };
    const CLIP_AUDIO = { keep: 'Keep', duck: 'Lower', mute: 'Mute' };
    const EXAMPLES = [
        'A baker starts the day at four in the morning, told calmly and warmly, with close-ups of hands and dough.',
        'A short ad for a folding city bike: quick cuts, rain, neon light.',
        'From the first snow to the thaw: a mountain village through one winter, without narration.'
    ];
    // Where an issue shows: the slot of its code. Title, prompt and narration stand in the scene's row; the other fields stand
    // in the side panel, and the row repeats their sentence as a link to the field.
    const CODE_SLOTS = {
        title_missing: 'title', title_too_long: 'title', prompt_missing: 'video_prompt', prompt_too_long: 'video_prompt',
        negative_prompt_too_long: 'negative_prompt', duration_unsupported: 'timing', use_seconds_invalid: 'timing',
        transition_unknown: 'transition', transition_unsupported: 'transition', first_scene_transition: 'transition',
        chain_too_long: 'transition', blend_type_unknown: 'transition', blend_type_unavailable: 'transition',
        blend_overlap_invalid: 'transition', keyframe_source_invalid: 'keyframe', keyframe_prompt_missing: 'image_prompt',
        keyframe_asset_invalid: 'keyframe', narration_unavailable: 'narration', narration_too_long: 'narration',
        style_too_long: 'style', too_many_characters: 'characters', character_invalid: 'characters',
        character_reference_invalid: 'characters', music_unavailable: 'music', clip_audio_invalid: 'clip_audio',
        target_seconds_invalid: 'length', total_length_mismatch: 'length', total_length_too_long: 'length'
    };
    const ROW_SLOTS = ['title', 'video_prompt', 'narration'];
    const PLAN_SLOTS = ['style', 'characters', 'music', 'clip_audio', 'length'];
    // The placeholder of a picture that does not exist yet: the light the prompt speaks of, as in a colour script.
    const LIGHT = [
        [/aurora|nordlicht|polarlicht|northern light/i, '#10232f', '#2c6a58', '#0b1417'],
        [/\bnight|nacht|midnight|\bstars?\b|sterne|moon|mond/i, '#121a2b', '#2b3a5c', '#0b0f18'],
        [/\bfog|\bmist|nebel|haze|dunst/i, '#3d474e', '#66737a', '#232b30'],
        [/dawn|sunrise|morgen|sonnenaufgang/i, '#3a4663', '#a87663', '#22262f'],
        [/sunset|dusk|evening|abend|golden|late (?:light|afternoon)/i, '#453a55', '#ab744a', '#241f20'],
        [/\blamp|\bindoor|\broom|h\u00fctte|\bcabin|window|kitchen|zimmer|fenster|candle|kerze/i, '#2c221d', '#805a3a', '#171210'],
        [/forest|\bwood|\bwald|\bpine|jungle/i, '#26362f', '#4a6350', '#141c18'],
        [/snow|\bice\b|schnee|\beis\b|winter/i, '#46525f', '#8593a0', '#2b333c'],
        [/\bcity|street|stadt|neon|traffic/i, '#26233a', '#654a72', '#15131d'],
        [/\bsea\b|ocean|coast|k\u00fcste|\bmeer|\blake|\bsee\b|fjord|water|\bbay\b|harbou?r|boat/i, '#27404f', '#5b8090', '#15232b'],
        [/desert|\bsand|w\u00fcste|beach|strand/i, '#5a4c40', '#a78358', '#2e261f']
    ];

    /* ---- numbers and names */
    function num(value, digits) {
        const n = Math.round((Number(value) || 0) * 100) / 100;
        try { return n.toLocaleString(P.uiLocale(), { minimumFractionDigits: digits || 0, maximumFractionDigits: 1 }); } catch (_) { return String(n); }
    }
    function secondsLabel(s, value, digits) { return fill(tr(s, 'plan.secondsValue', '{{value}} s'), { value: num(value, digits) }); }
    function sceneName(s, index) { return fill(tr(s, 'plan.sceneNumber', 'Scene {{number}}'), { number: index + 1 }); }
    function sourceName(s, source, index) { return fill(tr(s, 'plan.source.' + source, own(SOURCES, source) ? SOURCES[source] : source), { number: index }); }
    function kindOf(scene) { return (scene && scene.transition_in && scene.transition_in.kind) || 'cut'; }
    function kindName(s, kind) { return tr(s, 'plan.kind.' + kind, own(KINDS, kind) ? KINDS[kind] : kind); }
    function cutName(s, scene) { return kindName(s, kindOf(scene)) + (kindOf(scene) === 'blend' && Number(scene.transition_in.seconds) > 0 ? ' ' + secondsLabel(s, scene.transition_in.seconds) : ''); }
    // "minimax", "MiniMax-Hailuo-02", "1080P" reads "MiniMax Hailuo 02, 1080p".
    function modelName(ref) {
        const words = trimmed(ref.model).split('/').pop().replace(/[-_]+/g, ' ').trim() || trimmed(ref.provider);
        const name = words.replace(/(^|\s)([a-z])/g, (all, gap, letter) => gap + letter.toUpperCase()), size = trimmed(ref.resolution);
        return [name, /^\d+p$/i.test(size) ? size.toLowerCase() : size].filter(Boolean).join(', ');
    }
    function option(s, value, text, selected, disabled) { return `<option value="${esc(s, value)}"${selected ? ' selected' : ''}${disabled ? ' disabled' : ''}>${esc(s, text)}</option>`; }

    /* ---- patch: new markup into the page without replacing what stays */
    const LIVE = ['data-cut', 'data-tip-title'];
    const keyOf = node => (node.nodeType === 1 ? node.getAttribute('data-k') || node.getAttribute('data-plan-key') || '' : '');
    const typing = node => node.nodeType === 1 && node.classList.contains('vs-value-input');
    function put(parent, node, before) {
        // moveBefore keeps the focus and a playing sound.
        if (node.isConnected && typeof parent.moveBefore === 'function') { try { parent.moveBefore(node, before); return; } catch (_) { /* the plain way */ } }
        parent.insertBefore(node, before);
    }
    function patchField(el, next, force) {
        const value = next.nodeName === 'INPUT' ? next.getAttribute('value') || '' : next.nodeName === 'TEXTAREA' ? next.textContent : next.value;
        if (el.value === value) return;
        const active = el === document.activeElement;
        // The server trims a text while its end is still being typed.
        if (active && !force && trimmed(el.value) === trimmed(value)) return;
        let caret = null;
        if (active) { try { caret = typeof el.selectionStart === 'number' ? [el.selectionStart, el.selectionEnd] : null; } catch (_) { caret = null; } }
        el.value = value;
        if (caret) { try { el.setSelectionRange(Math.min(caret[0], value.length), Math.min(caret[1], value.length)); } catch (_) { /* no text field */ } }
    }
    function patchElement(el, next, force) {
        if (el.nodeType !== 1) { if (el.nodeValue !== next.nodeValue) el.nodeValue = next.nodeValue; return; }
        // The dictation button and the value of a slider are looked after elsewhere.
        if (el.hasAttribute('data-vd-dictate')) return;
        if (el.nodeName === 'OUTPUT') { if (el.textContent !== next.textContent) el.textContent = next.textContent; return; }
        const range = el.nodeName === 'INPUT' && el.type === 'range', menu = el.hasAttribute('aria-haspopup');
        for (const attr of Array.from(next.attributes)) {
            if (attr.name === 'aria-expanded' && menu) continue;
            if (el.getAttribute(attr.name) !== attr.value) el.setAttribute(attr.name, attr.value);
        }
        for (const attr of Array.from(el.attributes)) if (!next.hasAttribute(attr.name) && !LIVE.includes(attr.name) && !(range && attr.name === 'style')) el.removeAttribute(attr.name);
        if (el.nodeName === 'TEXTAREA') { patchField(el, next, force); return; }
        if (el.nodeName === 'INPUT') { patchField(el, next, force); return; }
        patchChildren(el, next, force);
        if (el.nodeName === 'SELECT') patchField(el, next, force);
    }
    function patchChildren(host, next, force) {
        const keyed = new Map(), skip = node => { while (node && typing(node)) node = node.nextSibling; return node; };
        for (const node of host.childNodes) if (keyOf(node)) keyed.set(keyOf(node), node);
        let at = skip(host.firstChild);
        for (const fresh of Array.from(next.childNodes)) {
            const key = keyOf(fresh);
            let node = key ? keyed.get(key) || null : at && !keyOf(at) && at.nodeType === fresh.nodeType ? at : null;
            if (node && node.nodeName !== fresh.nodeName) node = null;
            if (!node) { host.insertBefore(fresh, at); continue; }
            if (node === at) at = skip(at.nextSibling); else put(host, node, at);
            patchElement(node, fresh, force);
        }
        while (at) { const gone = at; at = skip(at.nextSibling); gone.remove(); }
    }

    /* ---- issues */
    function slotOf(issue) {
        const code = String(issue.code || ''), field = String(issue.field || '');
        // prompt_too_long also names the image prompt (scenes[i].keyframe.image_prompt) and the music prompt; the validator's
        // field tells them apart.
        if (code === 'prompt_too_long' && field.endsWith('.keyframe.image_prompt')) return 'image_prompt';
        if (code === 'prompt_too_long' && field === 'audio.music.prompt') return 'music';
        return own(CODE_SLOTS, code) ? CODE_SLOTS[code] : '';
    }
    // Every issue with the scene and the slot it belongs to, in the order of the page: the plan first, then scene after scene.
    // The transition into a scene is chosen in the scene before it; the first scene has none, its issue stands in its row.
    function placeIssues(view) {
        const scenes = (view.plan && view.plan.scenes) || [], at = new Map(scenes.map((scene, index) => [scene.id, index]));
        return (view.issues || []).map((issue, order) => {
            const index = issue.scene_id && at.has(issue.scene_id) ? at.get(issue.scene_id) : -1, slot = slotOf(issue);
            const row = index < 0 ? -1 : slot === 'transition' && index > 0 ? index - 1 : index;
            const key = index >= 0 ? scenes[index].id + ':' + (slot === 'transition' && !index ? 'card' : slot || 'card') : 'plan:' + (PLAN_SLOTS.includes(slot) ? slot : 'general');
            return { issue, order, index, slot, row, key };
        }).sort((a, b) => a.row - b.row || a.order - b.order);
    }
    function issueText(s, issue) { return tr(s, 'plan.issue.' + issue.code, issue.message || issue.code); }
    const issueClass = issue => `vs-plan-issue ${issue.blocking ? 'is-blocking' : 'is-warning'}`;
    function issueLine(s, issue) {
        return `<p class="${issueClass(issue)}" data-plan-issue-code="${esc(s, issue.code)}">${icon(issue.blocking ? 'alert' : 'info', 14)}<span>${esc(s, issueText(s, issue))}</span></p>`;
    }
    function slot(s, view, key) {
        const list = view.placed.filter(item => item.key === key);
        return `<div data-plan-issues="${esc(s, key)}" data-k="issues:${esc(s, key)}">${list.map(item => issueLine(s, item.issue)).join('')}</div>`;
    }

    /* ---- pictures */
    function assetURL(s, view, id) {
        const asset = id && ((s.project && s.project.assets) || []).find(item => item.id === id);
        if (!asset) return '';
        return (P.posterURL && P.posterURL(s, asset)) || (asset.kind === 'image' ? view.mediaURL(id) : (P.thumbFor && P.thumbFor(s, asset)) || '');
    }
    function pictureOf(s, view, index) {
        const scene = view.plan.scenes[index], keyframe = scene.keyframe || {}, chained = index > 0 && kindOf(scene) === 'continue';
        const source = chained ? 'chain' : index > 0 && kindOf(scene) === 'bridge' ? 'bridge' : own(SOURCES, keyframe.source) ? keyframe.source : 'none';
        const url = assetURL(s, view, scene.clip_asset_id) || assetURL(s, view, scene.still_asset_id) || (chained ? '' : assetURL(s, view, keyframe.asset_id));
        if (url) return { url, source };
        if (chained) { const before = pictureOf(s, view, index - 1); return { url: before.url, light: before.light, source, follows: true }; }
        const words = [scene.video_prompt, keyframe.image_prompt, scene.title].join(' '), found = LIGHT.find(item => item[0].test(words));
        return { url: '', source, light: found ? found.slice(1) : ['#22262d', '#3b414b', '#16181c'] };
    }
    function pictureMarkup(s, view, index, working) {
        const shot = pictureOf(s, view, index), joined = shot.source === 'chain' || shot.source === 'bridge', name = sourceName(s, shot.source, index);
        const tag = joined || !shot.url ? `<em class="vs-plan-tag" data-plan-source="${shot.source}">${joined ? '' : icon(SOURCE_ICONS[shot.source], 12)}<span>${shot.source === 'generated' ? label(s, 'plan.pictureLater', 'Image to come') : esc(s, name)}</span></em>` : '';
        const busy = working && view.revising && view.plan.scenes[index].id === view.revising ? `<span class="vs-plan-busy">${icon('spinner', 18, 'vs-icon vs-spin')}</span>` : '';
        if (shot.url) return `<img class="${shot.follows ? 'is-follow' : ''}" src="${esc(s, shot.url)}" alt="" draggable="false" loading="lazy" decoding="async">${tag}${busy}`;
        const [sky, glow, ground] = shot.light;
        return `<span class="vs-plan-light" style="background-image:linear-gradient(180deg, ${sky}, ${glow} 56%, ${ground} 80%)"></span>${tag}${busy}`;
    }

    /* ---- fields */
    const sceneAttrs = (s, id, field, place) => `data-plan-field="${field}" data-plan-scene="${esc(s, id)}" data-plan-key="${place || ''}${esc(s, id)}:${field}"`;
    const planAttrs = field => `data-plan-field="${field}" data-plan-key="plan:${field}"`;
    // A text that becomes a field when it is used. The cell keeps its height; the open field lies over what is below.
    function cell(s, attrs, value, name, hint, max, dis, cls) {
        return `<div class="vs-plan-cell${cls ? ' ' + cls : ''}"><textarea ${attrs} rows="1" maxlength="${max}" aria-label="${esc(s, name)}" placeholder="${esc(s, hint)}"${dis}>${esc(s, value || '')}</textarea></div>`;
    }
    // Seconds: dragged, typed or stepped (video-studio-rows.js); the hidden slider owns the number.
    function seconds(s, attrs, name, value, spec, dis) {
        return `<input type="range" class="vs-plan-range" ${attrs} tabindex="-1" aria-hidden="true" aria-label="${esc(s, name)}" min="${spec.min}" max="${Math.max(spec.min, spec.max)}" step="${spec.step}"${spec.def ? ` data-default="${spec.def}"` : ''} value="${Number(value) || spec.min}"${dis}><output>${esc(s, secondsLabel(s, Number(value) || 0, spec.step < 1 ? 1 : 0))}</output>`;
    }
    const line = (name, control, cls) => `<div class="vs-plan-line${cls ? ' ' + cls : ''}"><span>${name}</span>${control}</div>`;
    function area(s, attrs, name, value, rows, max, hint, dis) {
        return `<label class="vs-plan-area"><span>${esc(s, name)}</span><textarea ${attrs} rows="${rows}" maxlength="${max}"${hint ? ` placeholder="${esc(s, hint)}"` : ''}${dis}>${esc(s, value || '')}</textarea></label>`;
    }
    const press = (s, action, id, name, glyph, cls, more) => `<button type="button" class="${cls}" data-plan-action="${action}"${id ? ` data-plan-scene="${esc(s, id)}"` : ''}${more || ''}>${glyph}<span>${name}</span></button>`;
    const glyphButton = (s, action, name, glyph, more) => `<button type="button" class="vs-icon-button is-dense is-quiet" data-plan-action="${action}" aria-label="${name}" data-tip="${name}"${more || ''}>${glyph}</button>`;

    /* ---- narration */
    // The measured length against the scene: amber when it runs longer, red past the validator's limit (0.3 s start + measured
    // > use + 1 s).
    function voiceMarkup(s, view, scene) {
        const narration = scene.narration || {}, id = esc(s, scene.id), asset = String(narration.asset_id || ''), busy = view.voicing.has(scene.id), can = view.voice.available && !view.locked;
        if (busy) return `<span class="vs-voice-busy">${icon('spinner', 16, 'vs-icon vs-spin')}<span>${label(s, 'plan.voicing', 'Reading aloud…')}</span></span>`;
        if (!asset) return can && trimmed(narration.text) ? press(s, 'voice', scene.id, label(s, 'plan.voiceScene', 'Read aloud'), icon('mic', 16), 'vs-text-button vs-voice-make', view.voiceBusy ? ' disabled' : '') : '';
        const measured = Number(narration.measured_seconds) || 0, use = Number(scene.use_seconds) || 0, playing = view.play.id === scene.id && view.play.on;
        const late = 0.3 + measured > use + 1 + 1e-9 ? ' is-over' : measured > use + 1e-9 ? ' is-long' : '', at = view.play.id === scene.id ? view.play.at : 0;
        const name = playing ? label(s, 'pause', 'Pause') : label(s, 'plan.voicePlay', 'Play narration'), again = label(s, 'plan.voiceAgain', 'Read again');
        const share = use > 0 ? Math.min(100, measured / use * 100) : 100;
        return `<audio preload="none" src="${esc(s, view.mediaURL(asset))}" data-plan-audio="${id}" data-k="audio:${esc(s, asset)}"></audio>`
            + `<button type="button" class="vs-icon-button is-dense" data-plan-listen="${id}" aria-label="${name}" data-tip="${name}">${icon(playing ? 'pause' : 'play', 16)}</button>`
            + (measured > 0 ? `<span class="vs-voice-bar" data-plan-seek="${id}" aria-hidden="true"><i><b style="width:${share.toFixed(1)}%"><u style="width:${(at * 100).toFixed(1)}%"></u></b></i></span><span class="vs-voice-length" data-plan-measured="${id}"${late ? ` data-tip="${label(s, 'plan.voiceLong', 'The voiceover runs longer than the scene')}"` : ''}>${late ? icon('warn', 14) : ''}${esc(s, fill(tr(s, 'plan.duration', '{{use}} of {{generate}} s'), { use: num(measured, 1), generate: num(use) }))}</span>` : '')
            + (can ? `<button type="button" class="vs-icon-button is-dense is-quiet vs-voice-again" data-plan-action="voice" data-plan-scene="${id}" data-tip="${again}"${view.voiceBusy ? ' disabled' : ''}>${icon('reset', 16)}<span class="vs-sr-only">${again}</span></button>` : '')
            + (late ? '<i class="vs-voice-late' + late + '"></i>' : '');
    }

    /* ---- the storyboard */
    function agentLine(s, view) {
        const model = view.modelName ? `<small>${esc(s, view.modelName)}</small>` : '';
        if (view.phase === 'planning') return `<span>${label(s, 'plan.agentPlans', 'The agent is planning')}</span>${model}`;
        return `<span><i></i>${label(s, 'plan.agentReady', 'Agent ready')}</span>${model}`;
    }
    function head(s, view) {
        const settings = label(s, 'plan.planSettings', 'Style and sound');
        return `<header class="vs-plan-idea" data-k="idea"><strong>${label(s, 'plan.idea', 'Idea')}</strong>${cell(s, planAttrs('idea'), view.plan.idea, tr(s, 'plan.idea', 'Idea'), '', 4000, view.locked ? ' disabled' : '')}`
            + `<div class="vs-plan-agent" data-plan-agent role="status">${agentLine(s, view)}</div>`
            + `<button type="button" class="vs-icon-button vs-plan-open${styleWrong(view) ? ' is-wrong' : ''}" data-plan-tab="style" aria-label="${settings}" data-tip="${settings}">${icon('sliders', 18)}</button></header>`;
    }
    // What concerns the whole plan: how the last planning ended, the read-only state, problems that belong to no field.
    function notes(s, view) {
        const agent = view.agent || {}, list = [], stopped = agent.state === 'stopped' || agent.error === 'stopped';
        if (view.phase === 'review' && !view.endSeen && (stopped || agent.state === 'failed')) {
            const text = stopped ? label(s, 'plan.agentStopped', 'Planning was stopped. The plan keeps what was planned so far.') : label(s, 'plan.agentFailed', 'Planning ended early. The plan keeps what was planned so far.');
            list.push(`<p class="vs-plan-note is-warning" data-k="ended">${icon('info', 16)}<span>${text}</span><button type="button" class="vs-icon-button is-dense is-quiet" data-plan-dismiss aria-label="${label(s, 'close', 'Close')}" data-tip="${label(s, 'close', 'Close')}">${icon('close', 14)}</button></p>`);
        }
        if (view.readonly) list.push(`<p class="vs-plan-note" data-k="readonly">${icon('lock', 16)}<span>${label(s, 'plan.readonlyHint', 'Read-only: the storyboard can be viewed but not changed.')}</span></p>`);
        return `<div class="vs-plan-notes" data-k="notes">${list.join('')}${slot(s, view, 'plan:general')}</div>`;
    }
    // The columns; while the agent plans the same line shows its steps, so nothing moves when it is done.
    function columns(s, view) {
        if (view.phase === 'planning') {
            const steps = view.step === 'revise' ? ['revise'] : ['outline', 'details', 'check'], now = steps.indexOf(view.step);
            return `<div class="vs-plan-steps" data-k="columns">${steps.map((name, index) => `<span class="${index < now ? 'is-done' : index === now ? 'is-now' : ''}"${index === now ? ` data-plan-phase="${name}" aria-current="step"` : ''}>${index < now ? icon('check', 14) : index === now ? icon('spinner', 14, 'vs-icon vs-spin') : '<i></i>'}${label(s, 'plan.phase.' + name, PHASES[name])}</span>`).join('')}<time data-plan-elapsed>${esc(s, view.elapsed)}</time></div>`;
        }
        return `<div class="vs-scene-head" data-k="columns" aria-hidden="true"><span></span><span>${label(s, 'plan.colScene', 'Scene')}</span><span>${label(s, 'plan.colAction', 'Action')}</span><span>${label(s, 'plan.narration', 'Narration')}</span><span>${label(s, 'plan.length', 'Length')}</span></div>`;
    }
    function row(s, view, index) {
        const scenes = view.plan.scenes, scene = scenes[index], next = scenes[index + 1], id = esc(s, scene.id), dis = view.locked ? ' disabled' : '';
        const name = esc(s, sceneName(s, index)), at = (key, fallback) => fill(tr(s, key, fallback), { number: index + 1 });
        const mine = view.placed.filter(item => item.row === index), links = mine.filter(item => !ROW_SLOTS.includes(item.slot)), wrong = name => mine.some(item => item.slot === name && item.issue.blocking) ? ' is-wrong' : '';
        const generate = Number(scene.generate_seconds) || 0, narrated = view.availability.tts || trimmed(scene.narration.text);
        const cut = next ? `${icon(KIND_ICONS[kindOf(next)] || 'transition', 14)}<span>${esc(s, cutName(s, next))}</span>` : '', cutLabel = label(s, 'plan.nextTransition', 'Transition to the next scene');
        return `<li class="vs-scene${view.scene === scene.id ? ' is-selected' : ''}" data-plan-card="${id}" data-k="${id}" aria-label="${name}">`
            + `<div class="vs-scene-no"><b>${index + 1}</b>${view.locked || scenes.length < 2 ? '' : `<button type="button" class="vs-scene-grip" data-plan-grip="${id}" aria-label="${esc(s, at('plan.moveScene', 'Move scene {{number}}'))}" data-tip="${label(s, 'plan.dragScene', 'Drag to change the order')}" data-keys="\u2191 \u2193">${icon('grip', 16)}</button>`}</div>`
            + `<button type="button" class="vs-scene-pic${wrong('keyframe')}${wrong('image_prompt')}" data-plan-select="${id}" aria-pressed="${view.scene === scene.id}" aria-label="${esc(s, at('plan.selectScene', 'Select scene {{number}}'))}">${pictureMarkup(s, view, index, true)}<b class="vs-scene-badge" aria-hidden="true">${index + 1}</b></button>`
            + (next ? (view.locked ? `<span class="vs-scene-cut${wrong('transition')}" data-k="cut">${cut}</span>` : `<button type="button" class="vs-scene-cut${wrong('transition')}" data-k="cut" data-plan-cut="${esc(s, next.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="${cutLabel}: ${esc(s, cutName(s, next))}" data-tip="${cutLabel}">${cut}</button>`) : '')
            + `<div class="vs-scene-action"><input type="text" ${sceneAttrs(s, scene.id, 'title')} maxlength="120" value="${esc(s, scene.title || '')}" placeholder="${label(s, 'plan.title', 'Title')}" aria-label="${label(s, 'plan.title', 'Title')}"${dis}>${slot(s, view, scene.id + ':title')}`
            + cell(s, sceneAttrs(s, scene.id, 'video_prompt'), scene.video_prompt, tr(s, 'plan.videoPrompt', 'Video prompt'), view.phase === 'planning' ? '' : tr(s, 'plan.promptHint', 'What is to be seen'), view.maxPrompt, dis) + slot(s, view, scene.id + ':video_prompt') + '</div>'
            + `<div class="vs-scene-text">${narrated ? cell(s, sceneAttrs(s, scene.id, 'narration.text'), scene.narration.text, tr(s, 'plan.narration', 'Narration'), view.phase === 'planning' ? '' : tr(s, 'plan.noNarration', 'No narration'), 600, dis) + `<div class="vs-voice" data-plan-voice="${id}">${voiceMarkup(s, view, scene)}</div>` + slot(s, view, scene.id + ':narration') : ''}</div>`
            + `<div class="vs-scene-length vs-row${wrong('timing')}">${seconds(s, sceneAttrs(s, scene.id, 'use_seconds'), tr(s, 'plan.useLength', 'Used length'), scene.use_seconds, { min: 0.5, max: generate || 10, step: 0.1, def: generate }, dis)}<small data-plan-duration="${id}">${generate ? esc(s, fill(tr(s, 'plan.ofSeconds', 'of {{value}} s'), { value: num(generate) })) : ''}</small></div>`
            + `<div class="vs-scene-links" data-plan-issues="${id}:row">${links.map(item => `<button type="button" class="${issueClass(item.issue)}" data-plan-jump="${esc(s, item.key)}" data-plan-issue-code="${esc(s, item.issue.code)}">${icon(item.issue.blocking ? 'alert' : 'info', 14)}<span>${esc(s, issueText(s, item.issue))}</span></button>`).join('')}</div></li>`;
    }
    function ghosts(s, view) {
        const wide = [62, 48, 70, 54];
        return `<li class="vs-plan-wait" data-k="wait" role="status">${label(s, 'plan.waiting', 'The scenes appear here as soon as the agent has planned them.')}</li>`
            + wide.map((width, index) => `<li class="vs-scene is-ghost" data-k="ghost${index}" aria-hidden="true"><div class="vs-scene-no"><b>${index + 1}</b></div><span class="vs-scene-pic"></span><div class="vs-scene-action"><i style="width:${width - 18}%"></i><i style="width:${width + 26}%"></i><i style="width:${width}%"></i></div><div class="vs-scene-text"><i style="width:${width + 14}%"></i><i style="width:${width - 10}%"></i></div><div class="vs-scene-length"><i></i></div></li>`).join('');
    }
    function list(s, view) {
        const scenes = view.plan.scenes, add = label(s, 'plan.addScene', 'Add scene');
        const rows = scenes.length ? scenes.map((scene, index) => row(s, view, index)).join('') : view.phase === 'planning' ? ghosts(s, view) : `<li class="vs-plan-wait" data-k="none">${label(s, 'plan.noScenes', 'This plan has no scenes yet.')}</li>`;
        const more = view.locked ? '' : `<li class="vs-scene-add" data-k="add">${press(s, 'add-scene', '', add, icon('plus', 16), 'vs-button is-dense', scenes.length >= MAX_SCENES ? ' disabled' : '')}</li>`;
        return `<ol class="vs-scenes vs-plan-scroll" data-plan-scenes data-k="scenes">${rows}${more}</ol>`;
    }

    /* ---- the bottom bar */
    function strip(s, view) {
        const scenes = view.plan.scenes, whole = Math.max(scenes.reduce((sum, scene) => sum + (Number(scene.use_seconds) || 0), 0), Number(view.plan.target_seconds) || 0, 0.1);
        return scenes.map((scene, index) => { const text = [scene.title, secondsLabel(s, scene.use_seconds)].filter(Boolean).join(', '); return `<button type="button" data-plan-select="${esc(s, scene.id)}" data-k="${esc(s, scene.id)}" aria-pressed="${view.scene === scene.id}" style="width:${((Number(scene.use_seconds) || 0) / whole * 100).toFixed(2)}%" aria-label="${esc(s, sceneName(s, index))}, ${esc(s, text)}" data-tip="${esc(s, text)}">${index + 1}</button>`; }).join('');
    }
    function facts(s, view) {
        const plan = view.plan, blocking = (view.issues || []).filter(issue => issue.blocking).length, off = view.placed.some(item => item.key === 'plan:length');
        if (view.phase === 'planning' && !plan.scenes.length) return `<span data-plan-total>${label(s, 'plan.target', 'Target length')} <b>${esc(s, secondsLabel(s, plan.target_seconds))}</b></span>`;
        const total = esc(s, tr(s, 'plan.total', '{{total}} s of {{target}} s')).replace(/\{\{total\}\}(\s*s\b)?/, (all, unit) => `<b>${esc(s, num(view.total))}${unit || ''}</b>`).replace('{{target}}', esc(s, num(plan.target_seconds)));
        const count = P.trCount(s, 'plan.scenes', plan.scenes.length, '1 scene', '{{count}} scenes'), saved = view.saving ? tr(s, 'saving', 'Saving…') : '';
        const hints = (view.issues || []).length - blocking, problems = blocking ? `<button type="button" class="is-blocking" data-plan-blocking data-plan-jump="first" data-tip="${label(s, 'plan.firstProblem', 'Go to the first problem')}">${icon('alert', 14)}${esc(s, P.trCount(s, 'plan.blocking', blocking, '1 problem to fix', '{{count}} problems to fix'))}</button>` : hints ? `<button type="button" data-plan-jump="first" data-tip="${label(s, 'plan.firstHint', 'Go to the first note')}">${icon('info', 14)}${esc(s, P.trCount(s, 'plan.hints', hints, '1 note', '{{count}} notes'))}</button>` : `<em class="is-ok" data-plan-blocking>${icon('check', 14)}${label(s, 'plan.noBlocking', 'No problems')}</em>`;
        return `<span class="vs-plan-sum${off ? ' is-off' : ''}"><span data-plan-total>${total}</span><span class="vs-plan-count">, <span data-plan-count>${esc(s, count)}</span></span></span>${view.phase === 'planning' ? '' : problems}<span class="vs-plan-saved" data-plan-save>${esc(s, saved)}</span>`;
    }
    function bar(s, view) {
        const locked = view.locked, both = (key, fallback) => { const text = label(s, key, fallback); return `aria-label="${text}" data-tip="${text}"`; };
        const pending = view.plan.scenes.some(scene => trimmed(scene.narration.text) && !scene.narration.asset_id);
        let buttons = '';
        if (view.phase === 'planning') buttons = press(s, 'stop', '', label(s, 'plan.stop', 'Stop'), icon('close', 16), 'vs-button vs-plan-stop', ' data-k="stop"');
        else if (!locked) buttons = `<button type="button" class="vs-icon-button" data-plan-action="undo" data-k="undo" ${both('undo', 'Undo')} data-keys="Ctrl Z"${view.canUndo ? '' : ' disabled'}>${icon('undo', 18)}</button>`
            + `<button type="button" class="vs-icon-button" data-plan-action="redo" data-k="redo" ${both('redo', 'Redo')} data-keys="Ctrl Shift Z"${view.canRedo ? '' : ' disabled'}>${icon('redo', 18)}</button>`
            + (view.voice.available ? press(s, 'voice-all', '', label(s, 'plan.voiceAll', 'Read all aloud'), view.voiceBusy ? icon('spinner', 18, 'vs-icon vs-spin') : icon('mic', 18), 'vs-button', ` data-k="voice" data-plan-voice-all${pending && !view.voiceBusy ? '' : ' disabled'}`) : '')
            + press(s, 'replan', '', label(s, 'plan.replanAction', 'Plan again …'), icon('ai', 18), 'vs-button', ' data-k="replan"')
            + press(s, 'save', '', label(s, 'plan.save', 'Save plan'), '', 'vs-button', ` data-k="save" data-keys="Ctrl S"${!view.dirty || view.saving ? ' disabled' : ''}`);
        return `<footer class="vs-plan-bar" data-plan-bar data-k="bar"><div class="vs-plan-length" data-k="length"><div class="vs-plan-track" data-plan-track>${strip(s, view)}</div><div class="vs-plan-facts" data-plan-facts>${facts(s, view)}</div>${slot(s, view, 'plan:length')}</div><div class="vs-plan-buttons" data-k="buttons">${buttons}</div></footer>`;
    }

    /* ---- the side panel */
    function startImage(s, view, index, dis) {
        const scene = view.plan.scenes[index], keyframe = scene.keyframe || {}, kind = kindOf(scene), name = label(s, 'plan.keyframe', 'Start image'), id = esc(s, scene.id);
        // A seamless or bridge scene shows its source; it is chosen with the transition in the scene before.
        if (index > 0 && (kind === 'continue' || kind === 'bridge')) {
            const why = esc(s, fill(tr(s, 'plan.fromTransition', 'The transition of scene {{number}} decides the start image'), { number: index }));
            return line(name, `<button type="button" class="vs-plan-fixed" data-plan-jump="${id}:transition" data-tip="${why}">${icon(SOURCE_ICONS[kind === 'continue' ? 'chain' : 'bridge'], 16)}<span>${esc(s, sourceName(s, kind === 'continue' ? 'chain' : 'bridge', index))}</span></button>`);
        }
        const chosen = keyframe.source || 'none';
        const sources = ['generated', 'library', 'none'].filter(value => value === chosen || value === 'none' || (value === 'generated' && view.availability.image_generation) || (value === 'library' && view.imageAssets.length > 0));
        if (!sources.includes(chosen)) sources.push(chosen);
        let out = line(name, `<select ${sceneAttrs(s, scene.id, 'keyframe.source')} aria-label="${name}"${dis}>${sources.map(value => option(s, value, sourceName(s, value, index), value === chosen)).join('')}</select>`);
        if (chosen === 'library') {
            const assets = !keyframe.asset_id || view.imageAssets.some(asset => asset.id === keyframe.asset_id) ? view.imageAssets : view.imageAssets.concat({ id: keyframe.asset_id, name: keyframe.asset_id });
            out += line(label(s, 'plan.libraryImage', 'Image'), `<select ${sceneAttrs(s, scene.id, 'keyframe.asset_id')} aria-label="${label(s, 'plan.libraryImage', 'Image')}"${dis}>${option(s, '', tr(s, 'plan.chooseImage', 'Choose an image'), !keyframe.asset_id)}${assets.map(asset => option(s, asset.id, asset.name, asset.id === keyframe.asset_id)).join('')}</select>`);
        }
        return out;
    }
    function transition(s, view, next, dis) {
        if (!next) return '';
        const value = next.transition_in || {}, kind = kindOf(next), kinds = view.kinds.includes(kind) ? view.kinds : view.kinds.concat(kind), name = label(s, 'plan.nextTransition', 'Transition to the next scene');
        let out = line(label(s, 'plan.transition', 'Transition'), `<select ${sceneAttrs(s, next.id, 'transition.kind')} aria-label="${name}"${dis}>${kinds.map(item => option(s, item, kindName(s, item), item === kind)).join('')}</select>`);
        if (kind === 'blend') {
            const types = !value.type || view.blendTypes.some(item => item.id === value.type) ? view.blendTypes : view.blendTypes.concat({ id: value.type, label: value.type }), type = label(s, 'plan.blendKind', 'Type');
            out += line(type, `<select ${sceneAttrs(s, next.id, 'transition.type')} aria-label="${label(s, 'plan.blendType', 'Blend type')}"${dis}>${types.map(item => option(s, item.id, item.label, item.id === value.type)).join('')}</select>`)
                + line(label(s, 'plan.overlap', 'Overlap'), seconds(s, sceneAttrs(s, next.id, 'transition.seconds'), tr(s, 'plan.overlap', 'Overlap'), value.seconds, { min: 0.5, max: 2, step: 0.1, def: 0.8 }, dis), 'vs-row');
        }
        return out + slot(s, view, next.id + ':transition');
    }
    function scenePanel(s, view) {
        const scenes = view.plan.scenes, index = scenes.findIndex(scene => scene.id === view.scene), scene = scenes[index], dis = view.locked ? ' disabled' : '';
        if (!scene) return `<div class="vs-plan-shot is-ghost"></div>${[70, 46, 58].map(width => `<i class="vs-plan-ghost" style="width:${width}%"></i>`).join('')}`;
        const id = scene.id, generate = Number(scene.generate_seconds) || 0, keyframe = scene.keyframe || {}, joined = index > 0 && ['continue', 'bridge'].includes(kindOf(scene));
        const durations = !generate || view.durations.includes(generate) ? view.durations : view.durations.concat(generate).sort((a, b) => a - b);
        const wrong = view.placed.some(item => item.key === id + ':image_prompt');
        const withImage = wrong || !(joined && kindOf(scene) === 'continue') && (kindOf(scene) === 'bridge' && index > 0 || keyframe.source === 'generated' || trimmed(keyframe.image_prompt) && !joined && keyframe.source !== 'library');
        const open = !!view.folds.prompts, fold = withImage ? label(s, 'plan.prompts', 'Image and negative prompt') : label(s, 'plan.negativePrompt', 'Negative prompt');
        const made = durations.length > 1 ? `<select ${sceneAttrs(s, id, 'generate_seconds')} aria-label="${label(s, 'plan.generateSeconds', 'Generate')}"${dis}>${generate ? '' : option(s, '', '–', true, true)}${durations.map(value => option(s, value, secondsLabel(s, value), value === generate)).join('')}</select>`
            : `<span class="vs-plan-only">${esc(s, secondsLabel(s, generate, 1))}</span>`;
        const act = (action, name, glyph, off) => press(s, action, id, name, icon(glyph, 18), '', ` data-k="${action}"${off ? ' disabled' : ''}`);
        const actions = view.locked ? '' : `<div class="vs-actions-list vs-plan-actions" data-k="actions">${act('revise', label(s, 'plan.reviseAction', 'Let the agent revise the scene …'), 'ai')}${act('add-after', label(s, 'plan.insertAfter', 'Insert a scene after this one'), 'plus', scenes.length >= MAX_SCENES)}${act('up', label(s, 'plan.moveUp', 'Move up'), 'up', !index)}${act('down', label(s, 'plan.moveDown', 'Move down'), 'down', index === scenes.length - 1)}${act('remove', label(s, 'plan.removeScene', 'Remove scene'), 'trash')}</div>`;
        const prompts = (withImage ? area(s, sceneAttrs(s, id, 'keyframe.image_prompt'), tr(s, 'plan.imagePrompt', 'Image prompt'), keyframe.image_prompt, 4, view.maxPrompt, '', dis) + slot(s, view, id + ':image_prompt') : '')
            + (view.locked && !trimmed(scene.negative_prompt) ? '' : area(s, sceneAttrs(s, id, 'negative_prompt'), tr(s, 'plan.negativePrompt', 'Negative prompt'), scene.negative_prompt, 2, view.maxPrompt, view.locked ? '' : tr(s, 'plan.negativeHint', 'What must not be seen'), dis) + slot(s, view, id + ':negative_prompt'));
        return `<div class="vs-plan-shot" data-k="shot">${pictureMarkup(s, view, index)}</div><div class="vs-plan-lines" data-k="lines">`
            + startImage(s, view, index, dis) + slot(s, view, id + ':keyframe')
            + line(label(s, 'plan.use', 'Use'), seconds(s, sceneAttrs(s, id, 'use_seconds', 'side:'), tr(s, 'plan.useLength', 'Used length'), scene.use_seconds, { min: 0.5, max: generate || 10, step: 0.1, def: generate }, dis), 'vs-row')
            + line(label(s, 'plan.generateSeconds', 'Generate'), made) + slot(s, view, id + ':timing') + transition(s, view, scenes[index + 1], dis) + '</div>'
            + (!prompts ? '' : `<section class="vs-insp-section vs-plan-fold" data-k="prompts"><h3><button type="button" class="vs-section-toggle" data-plan-fold="prompts" aria-expanded="${open}">${icon('chevronRight', 16)}<span>${fold}</span></button></h3><div class="vs-section-body"${open ? '' : ' hidden'}>${prompts}</div></section>`) + actions;
    }
    // Narration voice (plan.audio.voice): the active provider's voices, or its configured voice as text.
    function voiceLine(s, view, dis) {
        if (!view.voice.available) return '';
        const voices = view.voice.list, chosen = String(view.plan.audio.voice || ''), name = label(s, 'voiceover.voice', 'Voice');
        if (!voices || !voices.selectable) return line(name, `<span class="vs-plan-only is-text" data-plan-voice-fixed>${esc(s, (voices && voices.configured_voice) || (voices && voices.provider) || view.voice.provider || '–')}</span>`);
        const options = [option(s, '', fill(tr(s, 'voiceover.voiceDefault', 'Configured voice ({{voice}})'), { voice: voices.configured_voice || voices.provider }), !chosen)]
            .concat(voices.voices.map(voice => option(s, voice.id, voice.language ? `${voice.name} (${voice.language})` : voice.name, voice.id === chosen)));
        if (chosen && !voices.voices.some(voice => voice.id === chosen)) options.push(option(s, chosen, fill(tr(s, 'plan.voiceMissing', '{{voice}} (not available)'), { voice: chosen }), true));
        return line(name, `<select ${planAttrs('audio.voice')} aria-label="${label(s, 'plan.voiceLabel', 'Narration voice')}"${dis}>${options.join('')}</select>`);
    }
    function figure(s, view, character, index, dis) {
        const name = label(s, 'plan.characterName', 'Name'), look = label(s, 'plan.characterDescription', 'Look and clothing'), remove = label(s, 'plan.removeCharacter', 'Remove character');
        const url = assetURL(s, view, character.reference_asset_id), attrs = field => `data-plan-field="character.${field}" data-plan-index="${index}" data-plan-key="character:${index}:${field}"`;
        const letter = trimmed(character.name).slice(0, 1).toUpperCase();
        return `<div class="vs-figure" data-k="figure:${index}"><span class="vs-figure-face" aria-hidden="true">${url ? `<img src="${esc(s, url)}" alt="" draggable="false">` : letter ? `<b>${esc(s, letter)}</b>` : icon('person', 18)}</span>`
            + `<div><input type="text" ${attrs('name')} maxlength="120" value="${esc(s, character.name || '')}" placeholder="${name}" aria-label="${name}"${dis}><textarea ${attrs('description')} rows="3" maxlength="600" placeholder="${look}" aria-label="${look}"${dis}>${esc(s, character.description || '')}</textarea></div>`
            + `${view.locked ? '' : glyphButton(s, 'remove-character', remove, icon('close', 14), ` data-plan-index="${index}"`)}</div>`;
    }
    function stylePanel(s, view) {
        const plan = view.plan, dis = view.locked ? ' disabled' : '', characters = plan.characters, music = plan.audio.music || {}, clip = plan.audio.clip_audio || 'duck', clipName = label(s, 'plan.clipAudio', 'Clip sound');
        const more = view.locked ? '' : press(s, 'add-character', '', label(s, 'plan.addCharacter', 'Add character'), icon('plus', 16), 'vs-button is-dense', characters.length >= MAX_CHARACTERS ? ' disabled' : '');
        const segments = Object.keys(CLIP_AUDIO).map(value => `<button type="button" role="radio" value="${value}" data-plan-field="clip_audio" data-plan-key="plan:clip_audio:${value}" aria-checked="${value === clip}" tabindex="${value === clip || (!own(CLIP_AUDIO, clip) && value === 'keep') ? 0 : -1}"${dis}>${label(s, 'plan.clipAudio.' + value, CLIP_AUDIO[value])}</button>`).join('');
        return area(s, planAttrs('style'), tr(s, 'plan.style', 'Style'), plan.style, 4, 2000, '', dis) + slot(s, view, 'plan:style')
            + `<div class="vs-plan-group" data-k="characters"><span>${label(s, 'plan.characters', 'Characters')}</span>${characters.map((character, index) => figure(s, view, character, index, dis)).join('')}${more}${slot(s, view, 'plan:characters')}</div>`
            + (view.availability.music || music.prompt ? area(s, planAttrs('music.prompt'), tr(s, 'plan.musicName', 'Music'), music.prompt, 3, 2000, '', dis) + slot(s, view, 'plan:music') : '')
            + `<div class="vs-plan-lines" data-k="sound">${voiceLine(s, view, dis)}${line(clipName, `<div class="vs-segmented" role="radiogroup" aria-label="${clipName}">${segments}</div>`)}${slot(s, view, 'plan:clip_audio')}`
            + `${line(label(s, 'plan.target', 'Target length'), seconds(s, planAttrs('target_seconds'), tr(s, 'plan.target', 'Target length'), plan.target_seconds, { min: 5, max: 120, step: 1 }, dis), 'vs-row')}</div>`;
    }
    // A problem behind the second tab marks the tab, and in a narrow window the button that opens it.
    const styleWrong = view => view.placed.some(item => item.issue.blocking && item.key.startsWith('plan:') && item.key !== 'plan:general' && item.key !== 'plan:length');
    function side(s, view) {
        const index = view.plan.scenes.findIndex(scene => scene.id === view.scene), tabs = [['scene', esc(s, sceneName(s, Math.max(0, index)))], ['style', label(s, 'plan.planSettings', 'Style and sound')]], base = 'vs-plan-' + esc(s, s.id), wrong = styleWrong(view);
        return `<button type="button" class="vs-plan-scrim" data-plan-close data-k="scrim" tabindex="-1" aria-label="${label(s, 'close', 'Close')}"></button><aside class="vs-plan-side" data-plan-side data-k="side" aria-label="${label(s, 'plan.sidePanel', 'Scene and style')}">`
            + `<div class="vs-plan-tabs"><div class="vs-text-tabs" role="tablist">${tabs.map(([id, name]) => `<button type="button" role="tab" id="${base}-tab-${id}" data-plan-tab="${id}" aria-controls="${base}-${id}" aria-selected="${view.tab === id}" tabindex="${view.tab === id ? 0 : -1}">${name}${id === 'style' && wrong ? icon('alert', 14) : ''}</button>`).join('')}</div><button type="button" class="vs-icon-button vs-plan-shut" data-plan-close aria-label="${label(s, 'close', 'Close')}" data-tip="${label(s, 'close', 'Close')}">${icon('close', 18)}</button></div>`
            + tabs.map(([id]) => `<div class="vs-plan-body" role="tabpanel" id="${base}-${id}" data-plan-panel="${id}" data-k="panel:${id}" aria-labelledby="${base}-tab-${id}"${view.tab === id ? '' : ' hidden'}>${id === 'scene' ? scenePanel(s, view) : stylePanel(s, view)}</div>`).join('') + '</aside>';
    }

    /* ---- the other states */
    // One sentence in the middle of the page; loading shows itself only when it takes a moment.
    const centre = (s, cls, attrs, glyph, title, text, more) => `<div class="vs-plan-centre ${cls}" ${attrs} data-k="centre">${glyph}<h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${more || ''}</div>`;
    function state(s, view) {
        if (view.phase === 'loading') return centre(s, 'is-loading', 'role="status"', icon('spinner', 24, 'vs-icon vs-spin'), label(s, 'plan.loading', 'Loading the plan…'));
        if (view.phase === 'error') return centre(s, '', 'role="alert"', icon('alert', 24), label(s, 'plan.loadFailed', 'The plan could not be loaded.'), '', press(s, 'retry', '', label(s, 'plan.retry', 'Try again'), icon('reset', 16), 'vs-button'));
        if (view.phase === 'unsupported') {
            const reason = String(view.availability.reason || ''), text = own(REASONS, reason) ? label(s, 'plan.reason.' + reason, REASONS[reason]) + ' ' : '';
            return centre(s, '', 'data-plan-unsupported', icon('film', 24), label(s, 'plan.unsupportedTitle', 'Plan mode is not available'), text + label(s, 'plan.unsupportedHint', 'Choose a supported video provider in Settings > Video Generation.'));
        }
        // A damaged plan.json (GET 409 plan_invalid) shows the idea page with a notice; its create sends replace.
        const damaged = view.damaged ? `<p class="vs-plan-note is-blocking" data-plan-damaged>${icon('alert', 16)}<span>${label(s, 'plan.damaged', 'The stored plan is damaged. Create a new plan to replace it.')}</span></p>` : '';
        if (view.readonly) return centre(s, '', 'data-plan-empty', icon('plan', 24), label(s, 'plan.emptyReadonly', 'This project has no plan yet.'), label(s, 'plan.readonlyHint', 'Read-only: the storyboard can be viewed but not changed.'), damaged);
        return `<form class="vs-plan-page" data-plan-empty data-plan-create-form data-k="create"><h2>${label(s, 'plan.emptyTitle', 'Plan a clip with the agent')}</h2><p>${label(s, 'plan.emptyCopy', 'Describe your idea. The agent plans the scenes as a storyboard. Nothing is generated or paid for yet.')}</p>${damaged}`
            + ideaFields(s, view.draft.idea, view.draft.target, view.starting) + `<button type="submit" class="vs-primary" data-plan-submit${view.starting ? ' disabled' : ''}>${view.starting ? icon('spinner', 18, 'vs-icon vs-spin') : icon('ai', 18)}<span>${label(s, 'plan.create', 'Create plan')}</span></button>`
            + `<section class="vs-plan-examples" aria-label="${label(s, 'plan.examples', 'Examples')}"><h3>${label(s, 'plan.examples', 'Examples')}</h3>${EXAMPLES.map((text, index) => `<button type="button" data-plan-example="${index}">${esc(s, exampleText(s, index))}</button>`).join('')}</section>${view.modelName ? `<small class="vs-plan-model">${esc(s, view.modelName)}</small>` : ''}</form>`;
    }
    function exampleText(s, index) { return tr(s, ['plan.example1', 'plan.example2', 'plan.example3'][index], EXAMPLES[index]); }
    // The idea with its dictation button, and the wanted length. The same fields in the idea page and in "Plan again".
    function ideaFields(s, idea, target, off) {
        const name = tr(s, 'plan.target', 'Target length'), dis = off ? ' disabled' : '';
        return `<div class="vs-plan-ask"><textarea data-plan-idea rows="5" maxlength="4000" required aria-label="${label(s, 'plan.idea', 'Idea')}" placeholder="${label(s, 'plan.ideaHint', '30 seconds: a fisherman heads out at dawn and the day wakes over the bay')}"${dis}>${esc(s, idea)}</textarea>${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[data-plan-idea]', scope: 'form' }) : ''}</div>`
            + `<div class="vs-plan-wish vs-row"><span>${esc(s, name)}</span><input type="range" data-plan-target data-fill="amount" min="${Math.min(10, target)}" max="120" step="5" data-default="30" aria-label="${esc(s, name)}" value="${target}"${dis}><output>${esc(s, secondsLabel(s, target))}</output></div>`;
    }

    /* ---- drawing */
    function render(s, view) {
        const host = s.q('[data-plan-board]');
        if (!host) return;
        view.placed = placeIssues(view);
        const board = !!view.plan && (view.phase === 'review' || view.phase === 'planning'), active = document.activeElement, box = document.createElement('template');
        box.innerHTML = board ? `<div class="vs-plan-main" data-plan-main data-k="main">${head(s, view)}${notes(s, view)}${columns(s, view)}${list(s, view)}${bar(s, view)}</div>${side(s, view)}` : state(s, view);
        host.classList.toggle('is-planning', view.phase === 'planning');
        host.classList.toggle('is-locked', !!view.locked && board);
        host.style.setProperty('--vs-plan-ar', view.ratio);
        patchChildren(host, box.content, view.fresh);
        if (P.rows && P.rows.arm) P.rows.arm(s, host);
        // Without moveBefore a moved element loses the focus.
        if (active && active !== document.activeElement && host.contains(active) && !active.disabled) active.focus({ preventScroll: true });
        cuts(host);
    }
    // Texts that go on below their cell fade out there.
    function cuts(host) {
        const fields = Array.from(host.querySelectorAll('.vs-plan-cell > textarea')), cut = fields.map(el => el !== document.activeElement && el.scrollHeight > el.clientHeight + 4);
        fields.forEach((el, index) => { if (el.hasAttribute('data-cut') !== cut[index]) el.toggleAttribute('data-cut', cut[index]); });
    }
    // Brings a scene into sight without moving anything but the list.
    function reveal(s, id) {
        const host = s.q('[data-plan-scenes]'), el = host && host.querySelector(`[data-plan-card="${CSS.escape(id)}"]`);
        if (!el) return;
        const box = host.getBoundingClientRect(), rect = el.getBoundingClientRect();
        if (rect.top < box.top) host.scrollTop -= box.top - rect.top;
        else if (rect.bottom > box.bottom) host.scrollTop += Math.min(rect.bottom - box.bottom, rect.top - box.top);
    }

    // Dragging a scene by its grip: the others make room, the list scrolls at its ends, Escape puts it back.
    function drag(s, event, drop) {
        const grip = event.target.closest && event.target.closest('[data-plan-grip]'), host = s.q('[data-plan-scenes]');
        if (!grip || !host || event.button !== 0 || !event.isPrimary) return;
        const rows = Array.from(host.querySelectorAll('[data-plan-card]')), row = grip.closest('[data-plan-card]'), from = rows.indexOf(row), boxes = rows.map(el => ({ top: el.offsetTop, height: el.offsetHeight }));
        const own = boxes[from], first = boxes[0].top, last = boxes[boxes.length - 1], y0 = event.clientY, scroll0 = host.scrollTop, abort = new AbortController(), signal = abort.signal, id = grip.dataset.planGrip;
        let to = from, y = y0, moving = false, frame = 0;
        const place = () => {
            const dy = Math.max(first - own.top, Math.min(last.top + last.height - own.top - own.height, y - y0 + host.scrollTop - scroll0));
            to = from;
            while (to < rows.length - 1 && own.top + own.height + dy > boxes[to + 1].top + boxes[to + 1].height / 2) to++;
            while (to > 0 && to <= from && own.top + dy < boxes[to - 1].top + boxes[to - 1].height / 2) to--;
            row.style.transform = `translateY(${dy}px)`;
            rows.forEach((el, index) => { if (el !== row) el.style.transform = index > from && index <= to ? `translateY(${-own.height}px)` : index < from && index >= to ? `translateY(${own.height}px)` : ''; });
        };
        const glide = () => {
            const box = host.getBoundingClientRect(), near = y < box.top + 44 ? y - box.top - 44 : y > box.bottom - 44 ? y - box.bottom + 44 : 0;
            if (near) { const before = host.scrollTop; host.scrollTop += Math.sign(near) * Math.min(14, 2 + Math.abs(near) / 5); if (host.scrollTop !== before) place(); }
            frame = requestAnimationFrame(glide);
        };
        const end = keep => {
            abort.abort();
            cancelAnimationFrame(frame);
            if (!moving) return;
            host.classList.remove('is-sorting');
            row.classList.remove('is-moving');
            rows.forEach(el => { el.style.transform = ''; });
            if (keep && to !== from) drop(id, to);
        };
        window.addEventListener('pointermove', move => {
            if (move.pointerId !== event.pointerId) return;
            y = move.clientY;
            if (!moving) {
                if (Math.abs(y - y0) < 4) return;
                moving = true;
                try { grip.setPointerCapture(event.pointerId); } catch (_) { /* a synthetic pointer */ }
                if (P.tips) P.tips.hide(s);
                host.classList.add('is-sorting');
                row.classList.add('is-moving');
                glide();
            }
            place();
        }, { signal });
        window.addEventListener('pointerup', () => end(true), { signal });
        window.addEventListener('pointercancel', () => end(false), { signal });
        window.addEventListener('keydown', press => { if (press.key === 'Escape' && moving) { press.preventDefault(); press.stopPropagation(); end(false); } }, { signal, capture: true });
    }

    /* ---- menus */
    function cutMenu(s, view, id, button, pick) {
        const scene = view.plan && view.plan.scenes.find(item => item.id === id), kind = kindOf(scene);
        if (!scene || view.locked) return;
        const kinds = view.kinds.includes(kind) ? view.kinds : view.kinds.concat(kind);
        P.openMenu(s, 0, 0, kinds.map(item => ({ label: kindName(s, item), icon: KIND_ICONS[item], radio: true, checked: item === kind, run: () => pick(item) })),
            tr(s, 'plan.nextTransition', 'Transition to the next scene'), () => s.q(`[data-plan-cut="${CSS.escape(id)}"]`), { anchor: button });
    }
    function rowMenu(s, view, id, x, y, run) {
        const scenes = view.plan.scenes, at = scenes.findIndex(scene => scene.id === id), scene = scenes[at], joined = at > 0 && ['continue', 'bridge'].includes(kindOf(scene));
        const item = (action, key, fallback, glyph, disabled) => ({ label: tr(s, key, fallback), icon: glyph, disabled: !!disabled, run: () => run(action) });
        P.openMenu(s, x, y, [
            item('revise', 'plan.reviseAction', 'Let the agent revise the scene …', 'ai'),
            item('text-only', 'plan.textOnly', 'Without a start image', 'text', joined || scene.keyframe.source === 'none'), { separator: true },
            item('add-after', 'plan.insertAfter', 'Insert a scene after this one', 'plus', scenes.length >= MAX_SCENES),
            item('up', 'plan.moveUp', 'Move up', 'up', !at), item('down', 'plan.moveDown', 'Move down', 'down', at === scenes.length - 1), { separator: true },
            item('remove', 'plan.removeScene', 'Remove scene', 'trash')
        ], sceneName(s, at), () => s.q(`[data-plan-card="${CSS.escape(id)}"] [data-plan-select]`));
    }

    /* ---- dialogs */
    function dialog(s, name, title, copy, fields, submitText, read) {
        const id = esc(s, `vs-plan-${name}-` + s.id);
        const host = P.openModal(s, `<form class="vs-modal vs-plan-modal" data-plan-${name}-form role="dialog" aria-modal="true" aria-labelledby="${id}"><button type="button" class="vs-modal-close" data-modal-close aria-label="${label(s, 'close', 'Close')}">${icon('close', 18)}</button><h2 id="${id}">${title}</h2><p>${copy}</p>${fields}<div class="vs-modal-actions"><button type="button" data-modal-close>${label(s, 'cancel', 'Cancel')}</button><button type="submit" class="vs-primary">${icon('ai', 18)}<span>${submitText}</span></button></div></form>`);
        const form = host.querySelector('form');
        if (P.rows) { P.rows.wire(s, form); P.rows.arm(s, form); }
        form.addEventListener('input', event => { if (event.target.matches('[data-plan-target]')) event.target.parentElement.querySelector('output').textContent = secondsLabel(s, event.target.value); });
        form.addEventListener('submit', event => {
            event.preventDefault();
            const send = read(form);
            if (!send) return;
            host.replaceChildren();
            s.app.focus({ preventScroll: true });
            send();
        });
        return form;
    }
    // "Plan again": the dialog is the confirmation; it starts from the current idea and target.
    function openStart(s, view, submit) {
        const plan = view.plan || {};
        dialog(s, 'start', label(s, 'plan.replanTitle', 'Plan again?'), label(s, 'plan.replanCopy', 'The agent plans a new storyboard. It replaces the current plan and your edits.'), ideaFields(s, plan.idea || '', Math.round(Number(plan.target_seconds)) || 30), label(s, 'plan.replan', 'Plan again'), form => {
            const idea = form.querySelector('[data-plan-idea]').value.trim(), target = Number(form.querySelector('[data-plan-target]').value) || 30;
            return idea ? () => submit({ idea, target_seconds: target }) : null;
        });
    }
    function openRevise(s, view, sceneId, submit) {
        const index = ((view.plan && view.plan.scenes) || []).findIndex(scene => scene.id === sceneId);
        if (index < 0) return;
        const field = `<div class="vs-plan-ask"><textarea data-plan-note rows="4" maxlength="1000" required aria-label="${label(s, 'plan.reviseNote', 'What should change?')}" placeholder="${label(s, 'plan.reviseNote', 'What should change?')}"></textarea>${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[data-plan-note]', scope: 'form' }) : ''}</div>`;
        dialog(s, 'revise', esc(s, fill(tr(s, 'plan.reviseTitle', 'Revise scene {{number}}'), { number: index + 1 })), label(s, 'plan.reviseCopy', 'Tell the agent what to change. It changes only this scene and its transitions.'), field, label(s, 'plan.revise', 'Revise scene'), form => {
            const note = form.querySelector('[data-plan-note]').value.trim();
            return note ? () => submit({ scene_id: sceneId, note }) : null;
        });
    }

    window.VideoStudioPlanBoard = { render, reveal, cuts, drag, placeIssues, secondsLabel, modelName, exampleText, cutMenu, rowMenu, openStart, openRevise };
})();
