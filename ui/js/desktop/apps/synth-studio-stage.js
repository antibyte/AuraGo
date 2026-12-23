(function () {
    'use strict';
    function create(host, options) {
        const { tr, esc, signal, audio } = options, M = window.SynthStudioModel, P = window.SynthStudioPerformance, BAR = 1920;
        const integrated = host.classList.contains('ss-stage');
        const section = integrated ? host : document.createElement('section');
        if (!integrated) {
            section.className = 'ss-stage';
            host.prepend(section);
        }
        const icon = (name, size) => window.SynthStudioIcons?.svg(name, size) || '';
        const head = (title, extra = '') => '<header class="ss-plate-head"><h3>' + esc(tr(title)) + '</h3>' + extra + '</header>';
        const key = (stage, label, symbol, classes = '') => '<button type="button" class="ss-key ' + classes + '" data-stage="' + stage + '">' + (symbol ? icon(symbol, 16) : '') + '<span>' + esc(tr(label)) + '</span></button>';
        const iconKey = (stage, label, symbol) => '<button type="button" class="ss-key is-small is-icon" data-stage="' + stage + '" aria-label="' + esc(tr(label)) + '" title="' + esc(tr(label)) + '">' + icon(symbol, 16) + '</button>';
        const scenePad = i => '<button type="button" class="ss-pad stopped" disabled style="--ss-tint:var(--ss-color-' + (i % 6) + ')" aria-pressed="false"><b class="ss-pad-key">' + (i + 1) + '</b><strong></strong><small></small><span></span></button>';
        const FX = [['fxFilter', 'fx_filter_drop', 'filter'], ['fxRiser', 'fx_riser', 'up'], ['fxStutter', 'fx_stutter', 'audio'], ['fxTapeStop', 'fx_tape_stop', 'collapse'], ['fxDub', 'fx_dub_throw', 'delay'], ['fxRoll', 'fx_beat_roll', 'loop']];
        const macro = name => '<label class="ss-macro-cell"><span class="ss-eng">' + esc(tr(name)) + '</span><input data-macro="' + name + '" data-ss-size="l" type="range" min="0" max="1" step=".01" value=".5"><output class="ss-val">' + window.SynthStudioCurves.format('index', 0.5) + '</output></label>';
        const field = (label, control) => '<label class="ss-auto-field"><span class="ss-eng">' + esc(tr(label)) + '</span>' + control + '</label>';
        const stageMarkup = '<div class="ss-stage-tabs ss-seg" role="group" aria-label="' + esc(tr('perform_stage')) + '">' +
            [['pads', 'stage_pads'], ['xy', 'xy_pad'], ['more', 'stage_more']].map(([v, k]) => '<button type="button" data-stage-tab="' + v + '" aria-pressed="false">' + esc(tr(k)) + '</button>').join('') + '</div>' +
            '<div class="ss-stage-col ss-stage-left"><section class="ss-plate ss-stage-scenes" aria-label="' + esc(tr('scenes')) + '">' +
            head('scenes', '<div class="ss-scene-tools">' + key('sceneCreate', 'scene_from_loop', 'plus', 'is-small') + iconKey('sceneRename', 'name', 'pencil') + iconKey('sceneDelete', 'delete', 'trash') + '</div>') +
            '<div class="ss-scene-pads">' + Array.from({ length: 8 }, (_, i) => scenePad(i)).join('') + '</div>' +
            '<p class="ss-stage-hint" data-scene-hint></p></section></div>' +
            '<section class="ss-plate ss-macro" aria-label="' + esc(tr('xy_pad')) + '">' + head('xy_pad', '<span class="ss-plate-note" data-xy-track></span>') +
            '<div data-xy class="ss-glass ss-xy" role="group" aria-label="' + esc(tr('xy_hint')) + '">' +
            '<canvas class="ss-xy-trail" aria-hidden="true"></canvas><i class="ss-xy-ring" aria-hidden="true"></i><i class="ss-xy-cross is-v" aria-hidden="true"></i><i class="ss-xy-cross is-h" aria-hidden="true"></i>' +
            '<span class="ss-xy-axis is-x">' + esc(tr('tone')) + icon('right', 14) + '</span><span class="ss-xy-axis is-y">' + icon('up', 14) + '<span>' + esc(tr('reverb')) + '</span></span>' +
            '<span class="ss-xy-read"><span>' + esc(tr('tone')) + '</span><b data-xy-read="tone">' + window.SynthStudioCurves.format('index', 0.5) + '</b><span>' + esc(tr('reverb')) + '</span><b data-xy-read="reverb">' + window.SynthStudioCurves.format('index', 0.5) + '</b></span>' +
            '<span class="ss-xy-dot"></span>' +
            '<div class="ss-xy-empty" hidden><p data-xy-note></p><button type="button" class="ss-key" data-stage="showArrange">' + icon('arrange', 16) + '<span>' + esc(tr('open_arrange')) + '</span></button></div></div>' +
            '<div class="ss-macro-controls">' + macro('tone') + macro('reverb') + '</div></section>' +
            '<div class="ss-stage-col ss-stage-right">' +
            '<section class="ss-plate ss-performance-fx" aria-label="' + esc(tr('performance_fx')) + '">' + head('performance_fx') + '<div class="ss-fx-pads">' +
            FX.map(([id, label, symbol], i) => '<button type="button" class="ss-pad" data-stage="' + id + '" style="--ss-tint:var(--ss-color-' + [4, 1, 3, 2, 0, 6][i] + ')">' + icon(symbol, 20) + '<span>' + esc(tr(label)) + '</span></button>').join('') + '</div></section>' +
            '<section class="ss-plate ss-take-controls" aria-label="' + esc(tr('take')) + '">' + head('take') +
            '<div class="ss-glass ss-take-display"><b data-take-time>00:00</b><span data-take-status role="status"></span><small data-take-info></small></div>' +
            '<div class="ss-take-keys">' + key('takeRecord', 'take_record', 'record', 'is-danger ss-take-record') + key('takeStop', 'stop', 'stop') + key('takeDiscard', 'cancel', 'trash') + key('takeAdopt', 'take_adopt', 'check', 'ss-take-adopt') + '</div></section>' +
            '<section class="ss-plate ss-automation" aria-label="' + esc(tr('automation')) + '">' + head('automation') +
            '<div class="ss-auto-keys"><label class="ss-key ss-check" title="' + esc(tr('automation_record')) + '"><input data-automation-record type="checkbox" aria-label="' + esc(tr('automation_record')) + '"><i class="ss-led" data-tone="red"></i><span>' + esc(tr('auto_record')) + '</span></label>' +
            '<details class="ss-automation-editor"><summary title="' + esc(tr('automation_edit')) + '"><span class="ss-key"><span>' + esc(tr('auto_edit')) + '</span></span></summary>' +
            '<div class="ss-plate ss-automation-fields">' +
            '<select class="ss-field" data-automation-parameter aria-label="' + esc(tr('automation_edit')) + '">' + ['tone', 'resonance', 'drive', 'reverb', 'delay'].map(k => '<option value="' + k + '">' + esc(tr(k)) + '</option>').join('') + '</select>' +
            field('automation_point', '<span class="ss-auto-point"><input class="ss-field" data-automation-index type="number" min="1" step="1" value="1"><output class="ss-val" data-automation-count></output></span>') +
            field('bar_position', '<input class="ss-field" data-automation-time type="number" min="1" step=".0625">') +
            field('value', '<input class="ss-field" data-automation-value type="number" min="0" max="1" step=".01">') +
            '<div class="ss-auto-actions">' + key('automationApply', 'apply', 'check', 'is-small') + key('automationDelete', 'delete', 'trash', 'is-small') + '</div></div></details>' +
            '<button type="button" class="ss-key" data-stage="clearAutomation" title="' + esc(tr('automation_clear')) + '" aria-label="' + esc(tr('automation_clear')) + '"><span>' + esc(tr('auto_clear')) + '</span></button></div></section></div>';
        if (integrated) section.insertAdjacentHTML('afterbegin', stageMarkup);
        else section.innerHTML = stageMarkup;
        // The chord pads belong to the composer (created first); they sit under the scenes.
        const chords = section.querySelector('.ss-stage-chords');
        if (chords) section.querySelector('.ss-stage-left').append(chords);

        let active = '', queued = '', selected = '', take = null, knobPointer = null, tab = 'pads', trail = [], trailStop = null, trailSize = null, pendingTake = null, takeTick = 0, gesture = null, epoch = 0, levelTimer = null, draftWrite = Promise.resolve(), automationTrack = '', draftSaved = false, draftError = false, lastDisplay = -Infinity;
        const fxTimers = new Map(), heldPads = new Map();
        const lamp = button => button.classList.toggle('is-lit', button.classList.contains('is-triggered') || button.classList.contains('is-held'));
        const clearFxFlashes = () => {
            for (const timer of fxTimers.values()) clearTimeout(timer);
            fxTimers.clear();
            section.querySelectorAll('.ss-performance-fx button.is-triggered').forEach(b => { b.classList.remove('is-triggered'); lamp(b); });
        };
        const triggerPerfFx = (stageKey, kind, beats) => {
            if (!options.canPlay()) return;
            if (!options.audio.performance(kind)) return;
            const btn = q('[data-stage="' + stageKey + '"]');
            if (!btn) return;
            if (fxTimers.has(stageKey)) clearTimeout(fxTimers.get(stageKey));
            btn.classList.add('is-triggered');
            lamp(btn);
            const ms = Math.max(200, Math.min(4000, Math.round((60 / (options.project()?.tempo || 120)) * beats * 1000)));
            fxTimers.set(stageKey, setTimeout(() => { fxTimers.delete(stageKey); btn.classList.remove('is-triggered'); lamp(btn); }, ms));
        };

        const draftKey = location.origin + ':synth-studio:take:' + options.sessionKey;
        const q = s => section.querySelector(s), track = () => options.track(), playing = () => options.playing();
        const editable = () => options.editable();
        const range = () => {
            const p = options.project(), scene = p.scenes.find(s => s.id === (queued || active));
            if (scene) return scene;
            if (p.loop.enabled) return { ...p.loop, name: p.name };
            const start = Math.floor(options.cursor() / BAR) * BAR, end = Math.max(start + BAR, ...p.tracks.flatMap(t => t.clips.map(c => Math.ceil((c.start + c.length) / BAR) * BAR)));
            return { start, end, name: p.name };
        };
        function runtime(p) { const scene = p.scenes.find(s => s.id === (queued || active)); return scene ? { ...p, loop: { enabled: true, start: scene.start, end: scene.end } } : p; }
        function sceneApplied(id = queued) { if (id) { active = id; if (queued === id) queued = ''; refresh(); } }
        function saveDraft() {
            if (!pendingTake) return draftWrite;
            draftSaved = false; draftError = false;
            const value = { id: M.newID('draft'), content: JSON.stringify(pendingTake), updated: Date.now() };
            draftWrite = draftWrite.catch(() => {}).then(() => OfficeSession.draft('put', draftKey, value, 'synth-studio'));
            draftWrite.then(() => { draftSaved = true; refresh(); }, error => { draftError = true; refresh(); options.fail(error); });
            return draftWrite;
        }
        async function clearDraft(snapshot) {
            await draftWrite.catch(() => {});
            const d = await OfficeSession.draft('get', draftKey, undefined, 'synth-studio');
            if (d?.content === JSON.stringify(snapshot)) await OfficeSession.draft('deleteIf', draftKey, { id: d.id }, 'synth-studio');
        }
        function update(values) {
            const t = options.project().tracks.find(t => t.id === (gesture?.id || track()?.id));
            if (!t) return;
            const p = { ...options.project(), tracks: options.project().tracks.map(t => ({ ...t, params: { ...t.params } })) }, target = p.tracks.find(v => v.id === t.id);
            Object.assign(target.params, values);
            audio.updateTracks(p);
            showValues(target.params);
        }
        const written = (element, text) => { if (element && element.textContent !== text) element.textContent = text; };
        function showValues(values) {
            for (const key of ['tone', 'reverb']) {
                const input = q('[data-macro="' + key + '"]');
                if (!input) continue;
                input.value = values[key];
                const out = input.parentElement.querySelector('output');
                written(out, window.SynthStudioCurves.format('index', values[key]));
                written(q('[data-xy-read="' + key + '"]'), window.SynthStudioCurves.format('index', values[key]));
            }
            window.SynthStudioControls?.sync(section);
            const x = values.tone * 100 + '%', y = values.reverb * 100 + '%';
            const dot = q('.ss-xy-dot');
            if (!dot) return;
            const moved = dot.style.left !== x || dot.style.bottom !== y;
            dot.style.left = x; dot.style.bottom = y;
            const v = q('.ss-xy-cross.is-v'), h = q('.ss-xy-cross.is-h');
            if (v) v.style.left = x;
            if (h) h.style.bottom = y;
            if (moved) addTrail(values.tone, values.reverb);
        }
        // The glowing trail behind the dot. It lives in the window's animation loop only while it has points.
        const TRAIL_MS = 900;
        const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.dataset.animations === 'false';
        function addTrail(x, y) {
            if (!options.ticker || !trailSize || still()) return;
            trail.push({ x, y, at: performance.now() });
            if (trail.length > 90) trail.shift();
            if (!trailStop) trailStop = options.ticker.add(drawTrail, { root: q('.ss-xy') });
        }
        let trailColour = '';
        function drawTrail() {
            const canvas = q('.ss-xy-trail'), g = canvas?.getContext('2d');
            if (!g) return;
            const now = performance.now(), { width, height, dpr } = trailSize;
            while (trail.length > 1 && now - trail[1].at > TRAIL_MS) trail.shift();
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.clearRect(0, 0, width, height);
            if (trail.length < 2 || now - trail[trail.length - 1].at > TRAIL_MS) { trail = trail.slice(-1); trailStop?.(); trailStop = null; return; }
            trailColour ||= getComputedStyle(canvas).color;
            g.strokeStyle = trailColour; g.lineCap = g.lineJoin = 'round';
            for (let i = 1; i < trail.length; i++) {
                const from = trail[i - 1], to = trail[i], life = Math.max(0, 1 - (now - to.at) / TRAIL_MS);
                if (!life) continue;
                for (const [wide, alpha] of [[2 + 9 * life, 0.14], [1 + 2.5 * life, 0.9]]) {
                    g.globalAlpha = alpha * life; g.lineWidth = wide;
                    g.beginPath(); g.moveTo(from.x * width, (1 - from.y) * height); g.lineTo(to.x * width, (1 - to.y) * height); g.stroke();
                }
            }
            g.globalAlpha = 1;
        }
        function gestureTime() { return take ? audio.elapsed() * options.project().tempo / 60 * 480 : audio.currentTick(); }
        function begin(control) {
            if (!['tone', 'reverb'].includes(control.key) || !editable() || !track()) return false;
            if (gesture) return true;
            const t = track(), keys = control.xy ? ['tone', 'reverb'] : [control.key], record = (take || q('[data-automation-record]').checked) && playing();
            gesture = { mode: control.mode, external: control.external === true, id: t.id, keys, values: { ...t.params }, points: [], record, last: -Infinity, begin: gestureTime() };
            keys.forEach(key => { audio.setManual(t.id, key, true); gesture.points.push({ tick: gesture.begin, parameter: key, value: playing() ? P.valueAt(t, key, audio.currentTick()) : t.params[key] }); });
            return true;
        }
        function sample(force = false) {
            if (!gesture?.record) return;
            const now = audio.clock();
            if (!force && now - gesture.last < 0.05) return;
            gesture.last = now;
            for (const parameter of gesture.keys) gesture.points.push({ tick: gestureTime(), parameter, value: gesture.values[parameter] });
        }
        function preview(control) {
            if (!gesture || gesture.id !== control.id || !gesture.keys.includes(control.key)) return false;
            gesture.values[control.key] = control.value;
            update(Object.fromEntries(gesture.keys.map(k => [k, gesture.values[k]])));
            sample();
            return true;
        }
        function end(cancel = false) {
            if (!gesture) return false;
            if (!cancel) sample(true);
            const g = gesture; gesture = null;
            try {
                if (!cancel && (editable() || (g.record && take))) {
                    if (g.record && take) {
                        const endTick = Math.min(take.limit, Math.max(1, Math.round(audio.elapsed() * options.project().tempo / 60 * 480)));
                        const original = options.project().tracks.find(t => t.id === g.id);
                        for (const parameter of g.keys) g.points.push({ tick: endTick + 1, parameter, value: P.valueAt(original, parameter, audio.currentTick()) });
                        const limit = take.automation(g.id, g.points, endTick);
                        audio.setStopAfter(limit * 60 / options.project().tempo / 480);
                    } else if (g.record) {
                        options.mutate(p => P.mergeGesture(p.tracks.find(t => t.id === g.id), g.points), 'automation');
                    } else {
                        const t = options.project().tracks.find(t => t.id === g.id);
                        const keys = g.keys.filter(k => !playing() || !t.automation.some(p => p.parameter === k));
                        if (keys.length) options.mutate(p => { const target = p.tracks.find(t => t.id === g.id); keys.forEach(k => target.params[k] = g.values[k]); }, 'mix');
                    }
                }
            } catch (error) { options.fail(error); if (take) options.stop(); }
            finally { audio.updateTracks(options.project()); g.keys.forEach(k => audio.setManual(g.id, k, false)); refresh(); }
            return true;
        }
        function finishTake() {
            if (!take) return;
            const current = take; take = null;
            if (takeTick === 0 && audio.elapsed() === 0) return;
            const until = Math.max(1, Math.min(current.limit, Math.round(Math.max(takeTick, audio.elapsed() * options.project().tempo / 60 * 480))));
            try {
                pendingTake = current.render(until);
                pendingTake.name = (options.project().name + ' · ' + tr('take')).slice(0, 96);
                window.SynthStudioAudio.prepareRender(pendingTake);
                saveDraft();
            } catch (error) { options.fail(error); }
        }
        function stop() { epoch++; clearFxFlashes(); end(false); finishTake(); active = ''; queued = ''; refresh(); }
        const clockText = seconds => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
        function showTake() {
            const tempo = options.project()?.tempo || 120, ticks = pendingTake?.loop?.end || 0;
            written(q('[data-take-time]'), clockText(take ? audio.elapsed() : ticks / 480 * 60 / tempo));
            written(q('[data-take-info]'), take ? Math.ceil((take.limit - takeTick) / BAR) + ' ' + tr('bars') : pendingTake ? Math.ceil(ticks / BAR) + ' ' + tr('bars') + ' · ' + pendingTake.name : tr('take_empty'));
            q('.ss-take-display')?.classList.toggle('is-recording', !!take);
        }
        function onTick(tick, meta) {
            const t = track(), now = audio.clock();
            if (t && !gesture && now - lastDisplay >= 0.1) { lastDisplay = now; showValues({ tone: P.valueAt(t, 'tone', tick), reverb: P.valueAt(t, 'reverb', tick) }); }
            if (take) { takeTick = Math.min(take.limit, Math.max(0, meta.elapsedSeconds * options.project().tempo / 60 * 480)); written(q('[data-take-status]'), tr('remaining') + ' ' + Math.max(0, Math.ceil((take.limit - takeTick) / BAR)) + ' ' + tr('bars')); showTake(); }
        }
        async function launch(id) {
            const p = options.project(), scene = p.scenes.find(s => s.id === id);
            if (!scene || !options.canPlay()) return;
            selected = id;
            if (playing()) {
                const previous = queued; queued = id; let request;
                try { request = audio.queueProject({ ...p, loop: { enabled: true, start: scene.start, end: scene.end } }, scene.start, () => sceneApplied(id)); }
                catch (error) { queued = previous; refresh(); throw error; }
                if (!request) { queued = ''; refresh(); return; }
                if (take && request) {
                    try { const limit = take.scene(scene, request.elapsedSeconds * p.tempo / 60 * 480); audio.setStopAfter(limit * 60 / p.tempo / 480); }
                    catch (error) { options.stop(); options.fail(error); return; }
                }
            } else {
                const token = ++epoch; queued = id;
                options.play(scene.start, { ...p, loop: { enabled: true, start: scene.start, end: scene.end } }, () => { if (token !== epoch) return; active = id; queued = ''; refresh(); });
            }
            refresh();
        }
        function automationPoint() {
            const parameter = q('[data-automation-parameter]').value, points = (track()?.automation || []).filter(p => p.parameter === parameter), input = q('[data-automation-index]');
            const index = Math.max(0, Math.min(points.length - 1, Math.floor(Number(input.value) || 1) - 1));
            return { points, index, point: points[index] };
        }
        function refreshAutomation() {
            if (automationTrack !== track()?.id) { automationTrack = track()?.id; q('[data-automation-index]').value = 1; }
            const { points, index, point } = automationPoint(), locked = !editable() || !!take || !point;
            q('[data-automation-index]').max = Math.max(1, points.length);
            q('[data-automation-index]').value = index + 1;
            q('[data-automation-count]').textContent = '/ ' + points.length;
            q('[data-automation-time]').value = point ? Number((point.tick / BAR + 1).toFixed(4)) : '';
            q('[data-automation-value]').value = point ? point.value : '';
            for (const selector of ['[data-automation-time]', '[data-automation-value]', '[data-stage=automationApply]', '[data-stage=automationDelete]']) q(selector).disabled = locked;
        }
        function editAutomation(remove = false) {
            if (!editable() || take || !track()) return;
            const { point } = automationPoint(); if (!point) return;
            const id = track().id, tick = Math.round((Number(q('[data-automation-time]').value) - 1) * BAR), value = Number(q('[data-automation-value]').value);
            options.mutate(p => {
                const t = p.tracks.find(t => t.id === id), index = t.automation.findIndex(v => v.tick === point.tick && v.parameter === point.parameter);
                if (index < 0) return;
                if (remove) t.automation.splice(index, 1); else t.automation[index] = { tick, parameter: point.parameter, value };
            }, 'automation');
        }
        const actions = {
            async sceneCreate() { if (!editable() || take) return; const p = options.project(), token = epoch; if (p.scenes.length >= 8) return; const name = await options.prompt(tr('scene_name'), tr('scene') + ' ' + (p.scenes.length + 1)); if (!name?.trim() || !editable() || token !== epoch) return; const id = M.newID('scene'); options.mutate(p => p.scenes.push({ id, name: name.trim().slice(0, 96), start: p.loop.start, end: p.loop.end }), 'metadata'); selected = id; refresh(); },
            async sceneRename() { if (!editable() || take) return; const s = options.project().scenes.find(s => s.id === selected), token = epoch; if (!s) return; const name = await options.prompt(tr('scene_name'), s.name); if (name?.trim() && editable() && token === epoch) options.mutate(p => { const scene = p.scenes.find(x => x.id === s.id); if (scene) scene.name = name.trim().slice(0, 96); }, 'metadata'); },
            sceneDelete() { if (!editable() || take) return; if (selected === active || selected === queued) options.stop(); options.mutate(p => p.scenes = p.scenes.filter(s => s.id !== selected), 'metadata'); selected = ''; refresh(); },
            automationApply() { editAutomation(); },
            automationDelete() { editAutomation(true); },
            clearAutomation() { const t = track(); if (!editable() || take || !t) return; options.mutate(p => p.tracks.find(v => v.id === t.id).automation = [], 'automation'); },
            async takeRecord() {
                if (!editable() || take) return;
                const requestEpoch = epoch;
                if (pendingTake && !await options.confirm(tr('take'), tr('replace_take'))) return;
                if (!editable() || requestEpoch !== epoch) return;
                const r = range(); options.stop();
                try {
                    const recorder = P.createTake(options.project(), r, window.SynthStudioAudio.prepareRender);
                    take = recorder; takeTick = 0; pendingTake = null;
                    const token = ++epoch;
                    options.play(r.start, { ...options.project(), loop: { enabled: true, start: r.start, end: r.end } }, () => { if (token !== epoch || take !== recorder) return; audio.setStopAfter(recorder.limit * 60 / options.project().tempo / 480); active = options.project().scenes.find(s => s.id === r.id)?.id || ''; refresh(); });
                    options.refresh();
                } catch (error) { take = null; options.fail(error); }
            },
            takeStop() { options.stop(); },
            async takeAdopt() { if (!pendingTake || !editable() || take) return; const snapshot = pendingTake; if (await options.adopt(M.clone(snapshot))) { if (pendingTake === snapshot) pendingTake = null; await clearDraft(snapshot); refresh(); } },
            async takeDiscard() { if (!editable() || take) return; const snapshot = pendingTake; pendingTake = null; await clearDraft(snapshot); refresh(); },
            showArrange() { options.showArrange?.(); },
            fxFilter() { triggerPerfFx('fxFilter', 'filter', 1.5); },
            fxRiser() { triggerPerfFx('fxRiser', 'riser', 2); },
            fxStutter() { triggerPerfFx('fxStutter', 'stutter', 4); },
            fxTapeStop() { triggerPerfFx('fxTapeStop', 'tapestop', 1.5); },
            fxDub() { triggerPerfFx('fxDub', 'dub', 2); },
            fxRoll() { triggerPerfFx('fxRoll', 'roll', 3); }
        };

        // Scene and effect pads fire on pointerdown, so several fingers work and nothing waits for the release.
        // A click without a pointer (Enter, Space, a screen reader) has detail 0.
        const padOf = e => e.target.closest('[data-scene], .ss-performance-fx [data-stage]');
        const runAction = action => Promise.resolve().then(() => actions[action]?.()).catch(options.fail);
        const fire = pad => { if (pad.dataset.scene) launch(pad.dataset.scene).catch(options.fail); else runAction(pad.dataset.stage); };
        function hold(id, pad) {
            release(id);
            heldPads.set(id, pad); pad.classList.add('is-held');
            if (!pad.dataset.scene) lamp(pad);
        }
        function release(id) {
            const pad = heldPads.get(id);
            if (!pad) return;
            heldPads.delete(id);
            if ([...heldPads.values()].includes(pad)) return;
            pad.classList.remove('is-held');
            if (!pad.dataset.scene) lamp(pad);
        }
        section.addEventListener('pointerdown', e => {
            const pad = padOf(e);
            if (pad && e.button === 0 && !pad.disabled) { hold(e.pointerId, pad); fire(pad); }
        }, { signal });
        window.addEventListener('pointerup', e => release(e.pointerId), { signal });
        window.addEventListener('pointercancel', e => release(e.pointerId), { signal });
        window.addEventListener('blur', () => { for (const id of [...heldPads.keys()]) release(id); }, { signal });
        section.addEventListener('keydown', e => { const pad = padOf(e); if (pad && (e.key === 'Enter' || e.key === ' ') && !e.repeat) hold('key', pad); }, { signal });
        section.addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') release('key'); }, { signal });
        section.addEventListener('click', e => {
            const pad = padOf(e);
            if (pad) { if (e.detail === 0) fire(pad); return; }
            const chosen = e.target.closest('button[data-stage-tab]')?.dataset.stageTab; // the section itself carries the attribute too
            if (chosen) { tab = chosen; showTab(); return; }
            const action = e.target.closest('[data-stage]')?.dataset.stage;
            if (action) runAction(action);
        }, { signal });
        function showTab() {
            if (integrated) section.dataset.stageTab = tab;
            section.querySelectorAll('[data-stage-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.stageTab === tab)));
        }

        // The automation editor is a popover: Escape and a press outside close it, the focus returns to its key.
        const editor = q('.ss-automation-editor');
        const closeEditor = focus => { if (!editor.open) return; editor.open = false; if (focus) editor.firstElementChild.focus({ preventScroll: true }); };
        editor.addEventListener('keydown', e => { if (e.key === 'Escape' && editor.open) { e.preventDefault(); e.stopPropagation(); closeEditor(true); } }, { signal });
        document.addEventListener('pointerdown', e => { if (!editor.contains(e.target)) closeEditor(false); }, { signal });

        let pointer = null;
        const xy = q('[data-xy]');
        function move(e) {
            if (pointer !== e.pointerId || !gesture) return;
            const rect = xy.getBoundingClientRect();
            gesture.values.tone = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            gesture.values.reverb = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
            update({ tone: gesture.values.tone, reverb: gesture.values.reverb });
            sample();
        }
        xy.addEventListener('pointerdown', e => { if (e.button !== 0 || !begin({ id: track()?.id, key: 'tone', xy: true })) return; pointer = e.pointerId; xy.setPointerCapture(pointer); e.preventDefault(); move(e); }, { signal });
        xy.addEventListener('pointermove', move, { signal });
        xy.addEventListener('pointerup', e => { if (pointer === e.pointerId) { move(e); pointer = null; end(); } }, { signal });
        xy.addEventListener('pointercancel', () => { pointer = null; end(true); }, { signal });
        section.addEventListener('pointerdown', e => { if (e.target.dataset.macro) { knobPointer = e.pointerId; begin({ id: track()?.id, key: e.target.dataset.macro, mode: 'pointer' }); } }, { signal });
        section.addEventListener('input', e => { const key = e.target.dataset.macro; if (key) { if (!gesture) begin({ id: track()?.id, key, mode: 'change' }); preview({ id: track()?.id, key, value: Number(e.target.value) }); } }, { signal });
        section.addEventListener('change', e => { if (e.target.dataset.macro && gesture?.mode === 'change') end(); if (e.target.matches('[data-automation-parameter],[data-automation-index]')) refreshAutomation(); }, { signal });
        section.addEventListener('keydown', e => { if (e.key === 'Escape' && gesture) { e.preventDefault(); end(true); return; } if (e.target.dataset.macro && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) begin({ id: track()?.id, key: e.target.dataset.macro, mode: 'keyboard' }); }, { signal });
        section.addEventListener('keyup', e => { if (e.target.dataset.macro && gesture?.mode === 'keyboard') end(); }, { signal });
        // Only the finger that turns the knob ends its gesture; a pad tapped with another one does not.
        window.addEventListener('pointerup', e => { if (gesture && !gesture.external && pointer === null && (!e.pointerId || knobPointer === null || e.pointerId === knobPointer)) { knobPointer = null; end(); } }, { signal });
        window.addEventListener('pointercancel', () => { if (gesture && !gesture.external) { pointer = null; end(true); } }, { signal });
        section.addEventListener('focusout', e => { if (e.target.dataset.macro && gesture?.mode === 'keyboard') end(); }, { signal });

        function refresh() {
            const p = options.project(), t = track();
            refreshAutomation();
            if (gesture && gesture.id !== t?.id) end(true);
            const pads = section.querySelectorAll('.ss-scene-pads button');
            pads.forEach((pad, i) => {
                const s = p.scenes[i], state = s?.id === queued ? 'queued' : s?.id === active ? 'active' : 'stopped';
                if (s) pad.dataset.scene = s.id; else delete pad.dataset.scene;
                pad.disabled = !s || !options.canPlay();
                const classes = ['ss-pad', state];
                if (s && selected === s.id) classes.push('is-selected');
                if (!s) classes.push('is-empty');
                if (pad.classList.contains('is-held')) classes.push('is-held');
                if (pad.className !== classes.join(' ')) pad.className = classes.join(' ');
                pad.setAttribute('aria-pressed', String(state === 'active'));
                const [, name, bars, status] = pad.children;
                written(name, s?.name || tr('empty_slot'));
                // a long name is cut after two lines; its tooltip has it in full
                name.toggleAttribute('data-truncate', !!s);
                written(bars, s ? (s.start / BAR + 1).toFixed(0) + '–' + Math.ceil(s.end / BAR) : '');
                written(status, s ? tr(state) : '');
                status.dataset.truncate = '';
                status.title = status.textContent;
                name.title = s?.name || '';
            });
            written(q('[data-scene-hint]'), p.scenes.length ? (selected && p.scenes.some(s => s.id === selected) ? '' : tr('scene_pick_hint')) : tr('scene_hint'));
            for (const name of ['sceneCreate', 'sceneRename', 'sceneDelete', 'clearAutomation']) q('[data-stage="' + name + '"]').disabled = !editable() || !!take || (name === 'sceneCreate' && p.scenes.length >= 8);
            q('[data-stage=takeRecord]').disabled = !editable() || !!take;
            q('[data-stage=takeStop]').disabled = !take;
            q('[data-stage=takeAdopt]').disabled = !pendingTake || !editable() || !!take;
            q('[data-stage=takeDiscard]').disabled = !pendingTake || !editable() || !!take;
            for (const fxBtn of ['fxFilter', 'fxRiser', 'fxStutter', 'fxTapeStop', 'fxDub', 'fxRoll']) q('[data-stage="' + fxBtn + '"]').disabled = !options.canPlay();
            q('[data-automation-record]').disabled = !editable() || !!take;
            q('[data-xy]').setAttribute('aria-disabled', String(!t || !editable()));
            written(q('[data-take-status]'), take ? tr('recording') : pendingTake ? tr(draftError ? 'save_error' : draftSaved ? 'take_ready' : 'saving') : tr('stopped'));
            showTake();
            written(q('[data-xy-track]'), t?.name || '');
            q('[data-xy-track]')?.setAttribute('title', t?.name || '');
            q('[data-xy-track]')?.setAttribute('data-truncate', '');
            const locked = !t || !editable();
            q('.ss-xy-empty').hidden = !locked || !!take;
            written(q('[data-xy-note]'), !t ? tr('select_track_hint') : options.readonly?.() ? tr('readonly') : '');
            q('[data-stage=showArrange]').hidden = !!t;
            if (locked && t && !options.readonly?.()) q('.ss-xy-empty').hidden = true;
            for (const key of ['tone', 'reverb']) q('[data-macro="' + key + '"]').disabled = !t || !editable();
            if (t && !gesture) showValues(playing() ? { tone: P.valueAt(t, 'tone', audio.currentTick()), reverb: P.valueAt(t, 'reverb', audio.currentTick()) } : t.params);
        }

        const meter = document.createElement('div');
        meter.className = 'ss-output-meter';
        meter.innerHTML = '<meter min="0" max="1" value="0" aria-label="' + esc(tr('output_level')) + '"></meter><span>' + esc(tr('output_level')) + '</span><span data-clip-light>' + esc(tr('clipping')) + '</span>';
        options.transport.append(meter);

        let peakUntil = 0;
        levelTimer = setInterval(() => {
            const value = audio.meter();
            meter.querySelector('meter').value = Math.min(1, value);
            if (value >= 0.99) peakUntil = performance.now() + 1200;
            meter.classList.toggle('is-clipping', performance.now() < peakUntil);
        }, 100);

        Promise.resolve().then(() => options.whenReady()).then(async () => {
            const recoveryEpoch = epoch, d = await OfficeSession.draft('get', draftKey, undefined, 'synth-studio');
            if (d?.content && epoch === recoveryEpoch && !signal.aborted && await options.confirm(tr('take'), tr('recover_prompt')) && !signal.aborted && epoch === recoveryEpoch) {
                pendingTake = M.validate(d.content);
                draftSaved = true;
                refresh();
            }
        }).catch(options.fail);

        // The canvas size comes from the observer, so no animation frame reads layout.
        const sizes = options.ticker && typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
            const box = entries[entries.length - 1].contentRect, canvas = q('.ss-xy-trail'), dpr = window.devicePixelRatio || 1;
            if (!box.width || !box.height) return;
            trailSize = { width: box.width, height: box.height, dpr };
            canvas.width = Math.round(box.width * dpr); canvas.height = Math.round(box.height * dpr);
        }) : null;
        sizes?.observe(q('.ss-xy-trail'));
        section.closest('.ss-app')?.addEventListener('ss-finish-change', () => { trailColour = ''; }, { signal });

        signal.addEventListener('abort', () => { stop(); clearInterval(levelTimer); sizes?.disconnect(); trailStop?.(); }, { once: true });
        showTab();
        refresh();
        return { runtime, sceneApplied, onTick, stop, refresh, begin, preview, end, active: () => !!take, guard: () => saveDraft(), readyTake: () => pendingTake && M.clone(pendingTake) };
    }
    window.SynthStudioStage = { create };
})();
