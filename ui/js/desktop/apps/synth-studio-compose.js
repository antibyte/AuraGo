(function () {
    'use strict';
    function create(host, options) {
        const { tr, esc, signal } = options, M = window.SynthStudioModel, G = window.SynthStudioMusic;
        const previewAudio = window.SynthStudioAudio.create();
        const icon = (name, size) => window.SynthStudioIcons?.svg(name, size) || '';
        let preview = null, degree = 0, epoch = 0, timer = null, nextTime = 0, index = 0, lastTrack = '', lastHarmony = '', lastDrawn = '', drawFrame = 0, held = new Map(), physical = new Set(), scheduled = [];
        const sources = new Map(); // pad presses by finger or key: { token, degree, pad, releases, keys }

        const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
        const DEGREES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'I↑'];
        const QUALITY = { '3,7': 'm', '4,7': '', '3,6': 'dim', '4,8': 'aug', '4,7,11': 'maj7', '4,7,10': '7', '3,7,10': 'm7', '3,6,10': 'm7♭5', '3,6,9': 'dim7', '3,7,11': 'm(maj7)', '4,8,11': 'maj7♯5' };
        const chordName = pitches => NAMES[pitches[0] % 12] + (QUALITY[pitches.slice(1).map(p => p - pitches[0]).join(',')] ?? '');

        const eng = text => '<span class="ss-eng">' + esc(text) + '</span>';
        const label = (key, html, classes = '') => '<label class="ss-gen-field ' + classes + '">' + eng(tr(key)) + html + '</label>';
        const select = (key, items, classes = 'ss-field') => '<select class="' + classes + '" data-music="' + key + '">' + items.map(([v, t]) => '<option value="' + v + '">' + esc(t) + '</option>').join('') + '</select>';
        // A choice between a few values is a segmented switch; the select behind it stays the source of truth.
        const choice = (key, caption, items) => '<div class="ss-gen-field is-choice">' + eng(tr(caption)) + select(key, items, 'ss-gen-native') +
            '<div class="ss-seg" role="group" aria-label="' + esc(tr(caption)) + '">' + items.map(([v, t]) => '<button type="button" data-seg="' + key + '" data-value="' + v + '">' + esc(t) + '</button>').join('') + '</div></div>';
        const knob = (key, caption, min, max, step, value) => label(caption, '<input data-music="' + key + '" data-ss-kind="knob" type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + value + '"><output class="ss-val">' + value + '</output>', 'is-knob');
        const text = (key, caption) => label(caption, '<input class="ss-field" data-music="' + key + '" type="text" maxlength="64" value="1">', 'is-text');
        const toggle = (key, classes = 'ss-key is-small') => '<label class="ss-check ' + classes + '" title="' + esc(tr(key)) + '"><input data-music="' + key + '" type="checkbox"><i class="ss-led"></i><span>' + esc(tr(key === 'scale_snap' ? 'scale_snap_short' : key)) + '</span></label>';

        const harmonySlot = host.querySelector('[data-perform-harmony]');
        const stageSlot = host.querySelector('[data-perform-panel="stage"]');
        const composeSlot = host.querySelector('[data-perform-panel="compose"]') || host;

        const harmonyMarkup = '<div class="ss-harmony">' +
            label('key', select('root', NAMES.map((n, i) => [i, n]))) +
            label('scale', select('scale', ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic_minor', 'pentatonic_minor', 'hirajoshi'].map(s => [s, tr(s)]))) +
            label('chord', select('seventh', [[0, tr('triad')], [1, tr('seventh')]])) +
            toggle('scale_snap') +
            '</div>';

        const pad = i => '<button type="button" class="ss-pad" data-chord="' + i + '" style="--ss-tint:var(--ss-color-' + (i % 6) + ')" aria-pressed="' + (i === 0) + '"><b class="ss-pad-key" aria-hidden="true">' + (i + 1) + '</b><strong></strong><span>' + DEGREES[i] + '</span><small></small></button>';
        const stageChordsMarkup = '<section class="ss-plate ss-stage-chords" aria-label="' + esc(tr('chord')) + '">' +
            '<header class="ss-plate-head"><h3>' + esc(tr('chords')) + '</h3><span class="ss-lcd" data-chord-key></span></header>' +
            '<div class="ss-arp-tools">' + toggle('arp_live') + toggle('arp_latch') +
            '<button type="button" class="ss-key is-small ss-arp-jump" data-jump-arp title="' + esc(tr('arpeggiator')) + '">' + icon('arp', 16) + '<span></span></button></div>' +
            '<div class="ss-chord-pads">' + Array.from({ length: 8 }, (_, i) => pad(i)).join('') + '</div></section>';

        const createItems = [['chord', 'chord', 'chord'], ['progression', 'progression', 'arrange'], ['bassline', 'bassline', 'bass'], ['melody', 'melody_generator', 'lead'], ['rhythm', 'rhythm_generator', 'drums']];
        const transformItems = [['arp', 'arpeggiator', 'arp'], ['variation', 'variation_lab', 'mutate'], ['harmonize', 'harmonizer', 'duplicate'], ['groove', 'groove_lab', 'humanize'], ['scale', 'scale_apply', 'quantize', 'gen_scale_name'], ['reverse', 'reverse_notes', 'reset']];
        const allItems = [...createItems, ...transformItems];
        const navBtn = ([id, key, symbol, short]) => '<button type="button" class="ss-gen-pick" data-gen-pick="' + id + '" aria-pressed="' + (id === 'chord') + '">' + icon(symbol, 20) + '<span class="ss-gen-text"><strong>' + esc(tr(short || key)) + '</strong><span>' + esc(tr('gen_' + id + '_purpose')) + '</span></span><small data-gen-badge="' + id + '"></small></button>';
        const panel = (name, body) => '<div class="ss-generator-controls" data-gen-panel="' + name + '">' + body + '</div>';

        const glass = which => '<figure class="ss-gen-roll" data-roll="' + which + '"><figcaption><span class="ss-eng">' + esc(tr(which === 'before' ? 'preview_before' : 'preview_after')) + '</span><span class="ss-gen-count"></span></figcaption><div class="ss-glass"><div class="ss-gen-pitches" aria-hidden="true"></div><div class="ss-gen-notes"></div></div></figure>';

        const composeMarkup = '<div class="ss-compose" data-active-generator="chord">' +
            '<aside class="ss-plate ss-gen-nav" aria-label="' + esc(tr('generator')) + '">' +
            '<div class="ss-gen-group"><span class="ss-eng ss-gen-group-title">' + esc(tr('gen_create')) + '</span>' + createItems.map(navBtn).join('') + '</div>' +
            '<div class="ss-gen-group"><span class="ss-eng ss-gen-group-title">' + esc(tr('gen_transform')) + '</span>' + transformItems.map(navBtn).join('') + '</div>' +
            '</aside>' +
            '<div class="ss-gen-main">' +
            '<section class="ss-plate ss-gen-panel-host">' +
            '<header class="ss-gen-head"><span data-gen-icon></span><h3 data-gen-title></h3><p data-gen-purpose></p></header>' +
            '<div class="ss-gen-params">' +
            panel('chord', '<div class="ss-gen-degrees" data-gen-degrees role="group" aria-label="' + esc(tr('chord')) + '">' + DEGREES.map((d, i) => '<button type="button" class="ss-key" data-gen-degree="' + i + '" aria-pressed="' + (i === 0) + '"><b></b><span>' + d + '</span></button>').join('') + '</div><p>' + esc(tr('gen_chord_hint')) + '</p>') +
            panel('scale', '<p>' + esc(tr('gen_scale_hint')) + '</p>') +
            panel('reverse', '<p>' + esc(tr('gen_reverse_hint')) + '</p>') +
            panel('arp', '<div class="ss-arp-mirrors"><button type="button" class="ss-key is-small" data-arp-mirror="arp_live" aria-pressed="false">' + esc(tr('arp_live')) + '</button><button type="button" class="ss-key is-small" data-arp-mirror="arp_latch" aria-pressed="false">' + esc(tr('arp_latch')) + '</button></div>' +
                label('order', select('order', ['up', 'down', 'pendulum', 'converge', 'diverge', 'pinky', 'random', 'chord', 'strum'].map(s => [s, tr(s)]))) +
                choice('division', 'grid', [8, 16, 32].map(n => [n, '1/' + n])) +
                choice('octaves', 'octaves', [1, 2, 3].map(n => [n, String(n)])) +
                knob('gate', 'gate', 0.1, 1, 0.05, 0.7) +
                text('seed', 'seed')) +
            panel('variation', knob('density', 'density', 0, 2, 0.1, 1) + knob('swing', 'swing', 0, 0.6, 0.05, 0) + knob('humanize', 'humanize', 0, 1, 0.05, 0.2) + '<div class="ss-gen-locks">' + toggle('lock_pitch') + toggle('lock_rhythm') + '</div>') +
            panel('rhythm', choice('steps', 'steps', [[16, '16'], [32, '32']]) + knob('hits', 'hits', 0, 32, 1, 5) + knob('rotation', 'rotation', 0, 31, 1, 0) + choice('accent', 'accent', [1, 2, 3, 4, 8].map(n => [n, String(n)])) + label('pitch', select('pitch', window.SynthStudioPresets.drums.map(d => [d.drumNote, d.name])))) +
            panel('groove', choice('groove_grid', 'grid', [8, 16, 32].map(n => [n, '1/' + n])) +
                knob('quantize', 'quantize_strength', 0, 1, 0.05, 0) +
                knob('groove_swing', 'swing', 0, 0.66, 0.02, 0) +
                knob('groove_humanize', 'humanize', 0, 1, 0.05, 0) +
                knob('groove_transpose', 'transpose', -24, 24, 1, 0) +
                text('groove_seed', 'seed')) +
            panel('progression', label('progression', select('progression', ['pop', 'ballad', 'jazz', 'minor', 'epic', 'canon', 'dreamy', 'darkwave', 'trance'].map(p => [p, tr('progression_' + p)]))) +
                choice('progression_rate', 'progression_rate', [[1, '1'], [2, '2'], [4, '4']]) +
                knob('song_gate', 'gate', 0.1, 1, 0.05, 0.9)) +
            panel('bassline', choice('bass_style', 'bass_style', ['root', 'octave', 'walk', 'pulse', 'acid'].map(b => [b, tr('bass_' + b)])) + knob('bass_gate', 'gate', 0.1, 1, 0.05, 0.8)) +
            panel('melody', knob('melody_density', 'density', 0.2, 1, 0.05, 0.65) + choice('melody_range', 'melody_range', [[1, '1'], [2, '2']]) + text('melody_seed', 'seed')) +
            panel('harmonize', label('harmony_interval', select('harmony_interval', ['third', 'fifth', 'sixth', 'octave', 'power', 'below'].map(i => [i, tr('interval_' + i)])))) +
            '</div></section>' +
            '<section class="ss-plate ss-gen-preview" aria-label="' + esc(tr('preview')) + '">' + glass('before') + glass('after') +
            '<div class="ss-empty" hidden><span data-empty-icon></span><strong></strong><p></p><button type="button" class="ss-key" data-gen-fix></button></div></section>' +
            '<div class="ss-plate ss-gen-dock"><div class="ss-generator-actions">' +
            '<span class="ss-gen-target"><i aria-hidden="true"></i><span data-gen-track></span></span>' +
            '<label class="ss-compose-clip-wrap">' + eng(tr('compose_target')) + '<select class="ss-field" data-compose-clip aria-label="' + esc(tr('select_clip')) + '"></select></label>' +
            '<label class="ss-gen-select">' + eng(tr('generator')) + select('generator', allItems.map(([id, key]) => [id, tr(key)])) + '</label>' +
            '<span data-compose-target hidden></span>' +
            '<span class="ss-gen-note" data-gen-note></span>' +
            '<button type="button" class="ss-key is-primary" data-compose="generate">' + icon('play', 16) + '<span>' + esc(tr('generate')) + '</span></button>' +
            '<div class="ss-preview" hidden role="group" aria-label="' + esc(tr('preview')) + '">' +
            '<span data-preview-state role="status"></span>' +
            '<div class="ss-seg"><button type="button" data-compose="original" aria-pressed="false">' + esc(tr('original')) + '</button><button type="button" data-compose="variant" aria-pressed="false">' + esc(tr('variant')) + '</button></div>' +
            '<button type="button" class="ss-key" data-compose="cancel">' + esc(tr('cancel')) + '</button>' +
            '<button type="button" class="ss-key is-primary" data-compose="apply">' + icon('check', 16) + '<span>' + esc(tr('apply')) + '</span></button></div>' +
            '</div></div></div></div>';

        if (harmonySlot && stageSlot) {
            harmonySlot.innerHTML = harmonyMarkup;
            stageSlot.insertAdjacentHTML('beforeend', stageChordsMarkup);
            composeSlot.innerHTML = composeMarkup;
        } else {
            composeSlot.innerHTML = harmonyMarkup + stageChordsMarkup + composeMarkup;
        }

        const q = key => host.querySelector('[data-music="' + key + '"]');
        const settings = () => Object.fromEntries([...host.querySelectorAll('[data-music]')].map(e => [e.dataset.music, e.type === 'checkbox' ? e.checked : e.type === 'number' || e.type === 'range' || ['root', 'seventh', 'division', 'octaves', 'steps', 'accent', 'pitch', 'groove_grid', 'progression_rate', 'melody_range'].includes(e.dataset.music) ? Number(e.value) : e.value]));
        function selection() { const p = options.project(), s = options.selection(), track = p.tracks.find(t => t.id === s.trackId); const clip = track?.clips.find(c => c.id === s.clipId); return { p, track, clip: clip && !clip.audio ? clip : undefined }; }
        function showPreview(on) {
            host.querySelector('.ss-preview').hidden = !on;
            host.querySelector('[data-compose=generate]').classList.toggle('is-primary', !on);
            host.querySelectorAll('[data-compose="original"],[data-compose="variant"]').forEach(b => b.setAttribute('aria-pressed', 'false'));
        }
        function cancel() { epoch++; previewAudio.stop(); preview = null; showPreview(false); }
        function dropPads() {
            for (const source of sources.values()) { source.token = -1; source.releases.forEach(fn => fn()); source.pad?.classList.remove('is-held', 'is-lit'); }
            sources.clear();
        }
        function stopLive() { epoch++; clearInterval(timer); timer = null; held.clear(); physical.clear(); for (const v of scheduled) v.cancel(); scheduled = []; dropPads(); }
        function stop() { cancel(); stopLive(); }

        function pump() {
            if (!held.size) return;
            const { p, track } = selection(); if (!track) { stopLive(); return; }
            const now = options.audio.clock(), s = settings(), step = 60 / p.tempo * 4 / s.division;
            scheduled = scheduled.filter(v => v.end > now);
            if (nextTime < now - 0.1) { const missed = Math.ceil((now - nextTime) / step); index += missed; nextTime += missed * step; }
            try {
                while (nextTime < now + 0.075) {
                    const notes = [...held.values()], pitches = (s.order === 'chord' || s.order === 'strum') ? G.arpPitches(notes.map(n => n.pitch), s) : [G.arpPitch(notes.map(n => n.pitch), s, index)];
                    const duration = step * s.gate, spread = s.order === 'strum' ? step * 0.08 : 0;
                    index++;
                    pitches.forEach((pitch, voice) => {
                        const at = nextTime + voice * spread, velocity = notes[Math.min(voice, notes.length - 1)].velocity;
                        const cancelNote = options.audio.scheduleNote(track, pitch, velocity, at, duration);
                        scheduled.push({ cancel: cancelNote, end: at + duration + track.params.release });
                        options.onArpNote?.(track, pitch, velocity, at, duration);
                    });
                    nextTime += step;
                }
            } catch (error) { stopLive(); options.fail(error); }
        }

        async function hold(key, pitch, velocity = 0.8) {
            if (!q('arp_live').checked) return false;
            const latch = q('arp_latch').checked;
            if (latch && physical.size === 0 && held.size > 0) held.clear();
            physical.add(key);
            const token = epoch; held.set(key, { pitch, velocity });
            try {
                await options.audio.unlock();
                if (token !== epoch || !held.has(key)) return true;
                if (!timer) { nextTime = options.audio.clock() + 0.015; index = 0; pump(); timer = setInterval(pump, 25); }
            } catch (error) { stopLive(); options.fail(error); }
            return true;
        }
        function release(key) { physical.delete(key); if (!q('arp_latch').checked) held.delete(key); if (!held.size) stopLive(); }

        // What the chosen generator makes of the selected clip; the same result for the drawing and for Preview.
        function compute() {
            const { p, track, clip } = selection(); if (!clip) return null;
            const s = settings(); let notes;
            if (s.generator === 'chord') { const start = Math.max(0, Math.min(clip.length - 1, Math.round((options.cursor() - clip.start) / 120) * 120)); notes = [...clip.notes, ...G.chord(p.harmony, degree, !!s.seventh).map((pitch, i) => ({ id: 'chord-' + i, pitch, start, duration: Math.min(1920, clip.length - start), velocity: 0.75 }))]; }
            else if (s.generator === 'arp') { const pitches = clip.notes.length ? [...new Set(clip.notes.map(n => n.pitch))] : G.chord(p.harmony, degree, !!s.seventh); notes = G.arpeggio(pitches, clip.length, s); }
            else if (s.generator === 'variation') notes = G.variation(clip.notes, clip.length, p.harmony, { ...s, lockPitch: s.lock_pitch, lockRhythm: s.lock_rhythm });
            else if (s.generator === 'rhythm') { if (!isDrum(track)) throw Error('invalid_project'); notes = G.rhythm(clip.length, s); }
            else if (s.generator === 'progression') { if (isDrum(track)) throw Error('invalid_project'); notes = G.progression(p.harmony, clip.length, s); }
            else if (s.generator === 'bassline') { if (isDrum(track)) throw Error('invalid_project'); notes = G.bassline(p.harmony, clip.length, s); }
            else if (s.generator === 'melody') { if (isDrum(track)) throw Error('invalid_project'); notes = G.melody(p.harmony, clip.length, s); }
            else if (s.generator === 'harmonize') { if (isDrum(track)) throw Error('invalid_project'); notes = G.harmonize(clip.notes, clip.length, p.harmony, s); }
            else if (s.generator === 'groove') notes = G.groove(clip.notes, clip.length, s);
            else if (s.generator === 'reverse') notes = G.reverseNotes(clip.notes, clip.length);
            else notes = clip.notes.map(n => ({ ...n, pitch: G.fit(n.pitch, p.harmony) }));
            return { p, track, clip, notes };
        }

        function generate() {
            if (options.blocked()) return;
            if (!selection().clip) return;
            cancel();
            const { p, track, clip, notes } = compute();
            const next = M.clone(p), target = next.tracks.find(t => t.id === track.id).clips.find(c => c.id === clip.id);
            target.notes = notes.map(n => ({ ...n, id: M.newID('note') }));
            M.validate(next);
            preview = { base: JSON.stringify(p), p: next, track: track.id, clip: clip.id };
            showPreview(true);
            host.querySelector('[data-preview-state]').textContent = tr('preview') + ' · ' + target.notes.length + ' ' + tr('notes');
        }

        // ---- the two note pictures: the clip as it is and as it would be -----
        const BAR_TICKS = 1920, noteKey = n => n.pitch + ':' + n.start + ':' + n.duration;
        const same = (a, b) => a.length === b.length && a.every((n, i) => noteKey(n) === noteKey(b[i]));
        function rollSvg(notes, length, low, high, marks) {
            const rows = high - low + 1, width = 1000, height = rows * 10;
            let out = '<svg viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" aria-hidden="true">';
            for (let pitch = low; pitch <= high; pitch++) if ([1, 3, 6, 8, 10].includes(pitch % 12)) out += '<rect class="ss-roll-black" x="0" y="' + (high - pitch) * 10 + '" width="' + width + '" height="10"/>';
            for (let tick = 0, beat = 0; tick <= length && beat < 512; tick += 480, beat++) { const x = (tick / length * width).toFixed(1); out += '<line class="' + (tick % BAR_TICKS ? 'ss-roll-beat' : 'ss-roll-bar') + '" x1="' + x + '" x2="' + x + '" y1="0" y2="' + height + '"/>'; }
            for (const n of notes.slice(0, 2000)) {
                const x = n.start / length * width, w = Math.max(2.5, Math.min(n.duration, length - n.start) / length * width - 1.5);
                out += '<rect class="ss-roll-note' + (marks(n) || '') + '" x="' + x.toFixed(1) + '" y="' + ((high - n.pitch) * 10 + 1) + '" width="' + w.toFixed(1) + '" height="8" rx="1.5" style="--ss-vel:' + (n.velocity ?? 0.8).toFixed(2) + '"/>';
            }
            return out + '</svg>';
        }
        function writeRoll(which, svg, low, high, count) {
            const figure = host.querySelector('[data-roll="' + which + '"]');
            figure.querySelector('.ss-gen-notes').innerHTML = svg;
            figure.querySelector('.ss-gen-count').textContent = count;
            const rows = high - low + 1;
            let labels = '';
            for (let pitch = low; pitch <= high; pitch++) if (pitch % 12 === 0) labels += '<span style="top:' + ((high - pitch + 0.5) / rows * 100).toFixed(2) + '%">C' + (pitch / 12 - 1) + '</span>';
            figure.querySelector('.ss-gen-pitches').innerHTML = labels;
        }
        // Why the generator cannot run on this selection, and what gets the user out of it.
        function problem() {
            const { p, track, clip } = selection(), generator = q('generator').value;
            const editable = t => !!t && t.clips.some(c => !c.audio);
            const first = test => p.tracks.find(t => editable(t) && test(t));
            const go = (t, key) => t ? { track: t.id, clip: t.clips.find(c => !c.audio).id, key } : null;
            if (!clip) return { icon: 'piano', title: 'empty_clip_title', text: 'empty_clip_text', fix: go(editable(track) ? track : first(() => true), 'empty_clip_key') || { arrange: true, key: 'open_arrange' } };
            if (generator === 'rhythm' && !isDrum(track)) return { icon: 'drums', title: 'empty_drums_title', text: 'empty_drums_text', fix: go(first(isDrum), 'empty_drums_key') || { arrange: true, key: 'open_arrange' } };
            if (['progression', 'bassline', 'melody', 'harmonize'].includes(generator) && isDrum(track)) return { icon: 'piano', title: 'empty_melodic_title', text: 'empty_melodic_text', fix: go(first(t => !isDrum(t)), 'empty_melodic_key') || { arrange: true, key: 'open_arrange' } };
            if (['groove', 'reverse', 'harmonize'].includes(generator) && !clip.notes.length) return { icon: 'piano', title: 'empty_notes_title', text: 'empty_notes_text', fix: { generator: isDrum(track) ? 'rhythm' : 'chord', key: isDrum(track) ? 'empty_use_rhythm' : 'empty_use_chord' } };
            return null;
        }
        let fix = null;
        function draw() {
            cancelAnimationFrame(drawFrame); drawFrame = 0;
            const box = host.querySelector('.ss-gen-preview');
            if (!box) return;
            const why = problem();
            let result = null;
            if (!why) try { result = compute(); } catch (_) { result = null; }
            const signature = why ? 'empty:' + why.title + ':' + why.fix.key + ':' + q('generator').value + ':' + options.blocked() : result ? JSON.stringify([result.clip.length, result.clip.notes.map(noteKey), result.notes.map(noteKey)]) : 'none';
            if (signature === lastDrawn) return;
            lastDrawn = signature;
            const empty = box.querySelector('.ss-empty');
            empty.hidden = !why;
            box.classList.toggle('is-empty', !!why);
            fix = why?.fix || null;
            if (why) {
                empty.querySelector('[data-empty-icon]').innerHTML = icon(why.icon, 34);
                empty.querySelector('strong').textContent = tr(why.title);
                empty.querySelector('p').textContent = tr(why.text);
                const button = empty.querySelector('button');
                button.textContent = tr(why.fix.key);
                return;
            }
            if (!result) return;
            const before = result.clip.notes, after = result.notes, length = result.clip.length;
            const pitches = [...before, ...after].map(n => n.pitch);
            let low = pitches.length ? Math.min(...pitches) : 60, high = pitches.length ? Math.max(...pitches) : 71;
            const pad = Math.max(1, Math.ceil((12 - (high - low)) / 2));
            low = Math.max(0, low - pad); high = Math.min(127, high + pad);
            const old = new Set(before.map(noteKey)), kept = new Set(after.map(noteKey));
            const added = after.filter(n => !old.has(noteKey(n))).length, removed = before.filter(n => !kept.has(noteKey(n))).length;
            const count = list => list.length + ' ' + tr('notes');
            writeRoll('before', rollSvg(before, length, low, high, n => kept.has(noteKey(n)) ? '' : ' is-gone'), low, high, count(before));
            writeRoll('after', rollSvg(after, length, low, high, n => old.has(noteKey(n)) ? '' : ' is-new'), low, high, count(after) + (same(before, after) ? ' · ' + tr('preview_same') : ' · +' + added + ' / −' + removed));
        }
        const redraw = () => { if (!drawFrame) drawFrame = requestAnimationFrame(draw); };

        function isDrum(t) { return t && (t.instrument === 'gm-drums' || t.instrument === 'drums-kit' || t.instrument.startsWith('drum-')); }

        function compare(variant) {
            if (!preview) return;
            options.stopTransport(); previewAudio.stop();
            const p = M.clone(variant ? preview.p : JSON.parse(preview.base)), t = p.tracks.find(t => t.id === preview.track), c = t.clips.find(c => c.id === preview.clip);
            p.tracks = [t]; t.clips = [c]; const start = c.start;
            for (const parameter of ['tone', 'reverb']) for (const point of t.automation) if (point.parameter === parameter && point.tick <= start) t.params[parameter] = point.value;
            t.automation = t.automation.filter(point => point.tick >= start && point.tick < start + c.length).map(point => ({ ...point, tick: point.tick - start }));
            c.start = 0; p.loop = { enabled: true, start: 0, end: c.length };
            const token = ++epoch;
            previewAudio.unlock().then(() => { if (token !== epoch) return; return previewAudio.play(p, 0); }).catch(options.fail);
            host.querySelectorAll('[data-compose="original"],[data-compose="variant"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.compose === (variant ? 'variant' : 'original'))));
        }

        function pads() {
            const { p } = selection(), s = settings();
            const notes = pitches => pitches.map(n => NAMES[n % 12]).join('·');
            host.querySelectorAll('.ss-chord-pads [data-chord]').forEach((button, i) => {
                const pitches = G.chord(p.harmony, i, !!s.seventh);
                button.querySelector('strong').textContent = chordName(pitches);
                button.querySelector('small').textContent = notes(pitches);
                button.setAttribute('aria-pressed', String(i === degree));
                button.setAttribute('aria-label', DEGREES[i] + ' ' + chordName(pitches) + ' (' + notes(pitches) + ')');
            });
            host.querySelectorAll('[data-gen-degree]').forEach((button, i) => {
                const pitches = G.chord(p.harmony, i, !!s.seventh);
                button.querySelector('b').textContent = chordName(pitches);
                button.title = notes(pitches);
                button.setAttribute('aria-pressed', String(i === degree));
            });
            const key = host.querySelector('[data-chord-key]');
            if (key) key.textContent = NAMES[p.harmony.root] + ' ' + tr(p.harmony.scale);
        }
        function chooseDegree(value) {
            degree = value;
            host.querySelectorAll('[data-chord]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.chord) === degree)));
            host.querySelectorAll('[data-gen-degree]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.genDegree) === degree)));
            redraw();
        }

        // Each finger and each key holds its own chord.
        function padEnd(id) {
            const source = sources.get(id);
            if (!source) return;
            sources.delete(id);
            source.token = -1;
            if (source.pad && ![...sources.values()].some(other => other.pad === source.pad)) source.pad.classList.remove('is-held', 'is-lit');
            source.releases.forEach(fn => fn());
            source.keys.forEach(release);
        }
        async function padStart(id, buttonEl) {
            padEnd(id);
            cancel();
            chooseDegree(Number(buttonEl.dataset.chord));
            const { p, track } = selection(); if (!track) return;
            const pitches = G.chord(p.harmony, degree, !!settings().seventh);
            const source = { token: epoch, pad: buttonEl, releases: [], keys: [] };
            sources.set(id, source);
            buttonEl.classList.add('is-held', 'is-lit');
            if (q('arp_live').checked) { source.keys = pitches.map(pitch => 'pad:' + id + ':' + pitch); pitches.forEach((pitch, i) => hold(source.keys[i], pitch)); return; }
            try { await options.audio.unlock(); if (source.token !== epoch) return; source.releases = pitches.map(pitch => options.audio.noteOn(track, pitch, 0.75)); } catch (error) { options.fail(error); }
        }

        host.addEventListener('pointerdown', e => {
            const b = e.target.closest('[data-chord]');
            if (b && e.button === 0) {
                e.preventDefault(); b.focus({ preventScroll: true });
                try { b.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer ids */ }
                padStart('p' + e.pointerId, b);
            }
        }, { signal });
        const lift = e => padEnd('p' + e.pointerId);
        host.addEventListener('pointerup', lift, { signal });
        host.addEventListener('pointercancel', lift, { signal });
        host.addEventListener('lostpointercapture', lift, { signal });
        host.addEventListener('keydown', e => { const b = e.target.closest('[data-chord]'); if (b && ['Enter', ' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) padStart('key', b); } }, { signal });
        host.addEventListener('keyup', e => { if (e.target.closest('[data-chord]') && ['Enter', ' '].includes(e.key)) { e.preventDefault(); padEnd('key'); } }, { signal });
        // 1 to 8 play the chord pads while the stage is on screen.
        const app = host.closest('.ss-app');
        app?.addEventListener('keydown', e => {
            const digit = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || '');
            if (!digit || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input,textarea,select') || !stageSlot?.offsetParent) return;
            const b = stageSlot.querySelector('[data-chord="' + (digit[1] - 1) + '"]') || host.querySelector('[data-chord="' + (digit[1] - 1) + '"]');
            if (!b || b.disabled) return;
            e.preventDefault();
            if (!e.repeat) padStart('d' + digit[1], b);
        }, { signal });
        window.addEventListener('keyup', e => { const digit = /^(?:Digit|Numpad)([1-8])$/.exec(e.code || ''); if (digit) padEnd('d' + digit[1]); }, { signal });

        host.addEventListener('click', e => {
            const pick = e.target.closest('[data-gen-pick]');
            if (pick) {
                const genSelect = q('generator');
                if (genSelect) {
                    genSelect.value = pick.dataset.genPick;
                    genSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            const deg = e.target.closest('[data-gen-degree]');
            if (deg) { cancel(); chooseDegree(Number(deg.dataset.genDegree)); return; }
            const seg = e.target.closest('[data-seg]');
            if (seg) {
                const target = q(seg.dataset.seg);
                if (target && !target.disabled) { target.value = seg.dataset.value; target.dispatchEvent(new Event('change', { bubbles: true })); }
                return;
            }
            if (e.target.closest('[data-gen-fix]') && fix) {
                if (fix.arrange) options.showNotes();
                else if (fix.generator) { const target = q('generator'); target.value = fix.generator; target.dispatchEvent(new Event('change', { bubbles: true })); }
                else options.onSelectClip?.(fix.track, fix.clip);
                return;
            }
            const mirror = e.target.closest('[data-arp-mirror]');
            if (mirror) {
                const target = q(mirror.dataset.arpMirror);
                if (target && !target.disabled) {
                    target.checked = !target.checked;
                    target.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            if (e.target.closest('[data-jump-arp]')) {
                options.showCompose?.();
                const genSelect = q('generator');
                if (genSelect) {
                    genSelect.value = 'arp';
                    genSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            const action = e.target.closest('[data-compose]')?.dataset.compose;
            try {
                if (action === 'generate') generate();
                if (action === 'cancel') cancel();
                if (action === 'original' || action === 'variant') compare(action === 'variant');
                if (action === 'apply' && preview && !options.blocked()) {
                    const current = preview;
                    if (current.base !== JSON.stringify(options.project())) { cancel(); return; }
                    const notes = current.p.tracks.find(t => t.id === current.track).clips.find(c => c.id === current.clip).notes;
                    cancel();
                    if (options.mutate(p => { p.tracks.find(t => t.id === current.track).clips.find(c => c.id === current.clip).notes = notes; })) options.showNotes();
                }
            } catch (error) { options.fail(error); }
        }, { signal });

        const PERCENT = ['gate', 'song_gate', 'bass_gate', 'swing', 'groove_swing', 'humanize', 'groove_humanize', 'quantize', 'melody_density'];
        const shown = (key, value) => {
            const n = Number(value);
            if (PERCENT.includes(key)) return Math.round(n * 100) + ' %';
            if (key === 'density') return n.toFixed(1) + ' ×';
            if (key === 'groove_transpose') return (n > 0 ? '+' : '') + n + ' st';
            return String(n);
        };
        function readouts() {
            host.querySelectorAll('input[type=range][data-music]').forEach(input => {
                const out = input.parentElement.querySelector('output'), value = shown(input.dataset.music, input.value);
                if (out && out.textContent !== value) out.textContent = value;
            });
            host.querySelectorAll('[data-seg]').forEach(b => { b.setAttribute('aria-pressed', String(q(b.dataset.seg).value === b.dataset.value)); b.disabled = options.blocked(); });
        }
        host.addEventListener('input', e => { if (e.target.dataset.music) { readouts(); if (preview) cancel(); redraw(); } }, { signal });
        host.addEventListener('change', e => {
            if (e.target.hasAttribute('data-compose-clip')) {
                const { track } = selection();
                if (track && e.target.value) options.onSelectClip?.(track.id, e.target.value);
                return;
            }
            if (!e.target.dataset.music) return;
            cancel(); stopLive();
            const s = settings();
            if (['root', 'scale', 'scale_snap'].includes(e.target.dataset.music)) options.mutate(p => { p.harmony = { root: s.root, scale: s.scale, snap: s.scale_snap }; }, 'metadata');
            pads(); refresh();
        }, { signal });

        function syncGeneratorNav(generator, track, clip) {
            const composeEl = host.querySelector('.ss-compose');
            if (composeEl) composeEl.dataset.activeGenerator = generator;
            const item = allItems.find(([id]) => id === generator);
            if (item && composeEl && composeEl.dataset.titled !== generator) {
                composeEl.dataset.titled = generator;
                composeEl.querySelector('[data-gen-icon]').innerHTML = icon(item[2], 20);
                composeEl.querySelector('[data-gen-title]').textContent = tr(item[1]);
                composeEl.querySelector('[data-gen-purpose]').textContent = tr('gen_' + item[0] + '_purpose');
            }
            const drum = isDrum(track), hasNotes = !!clip?.notes.length;
            host.querySelectorAll('[data-gen-pick]').forEach(btn => {
                const id = btn.dataset.genPick;
                btn.setAttribute('aria-pressed', String(id === generator));
                const badge = btn.querySelector('[data-gen-badge]');
                if (!badge) return;
                let note = '';
                if (!clip) note = '';
                else if (id === 'rhythm' && !drum) note = tr('drums');
                else if (['progression', 'bassline', 'melody', 'harmonize'].includes(id) && drum) note = tr('piano_roll');
                else if (['groove', 'reverse', 'harmonize'].includes(id) && !hasNotes) note = tr('notes');
                badge.textContent = note;
                btn.classList.toggle('is-incompat', !!note);
            });
        }

        function refresh() {
            const { p, track, clip } = selection();
            if (preview && preview.base !== JSON.stringify(p)) cancel();
            if (lastTrack !== track?.id) { epoch++; stopLive(); lastTrack = track?.id; }
            q('root').value = p.harmony.root;
            q('scale').value = p.harmony.scale;
            q('scale_snap').checked = p.harmony.snap;
            host.querySelector('[data-compose-target]').textContent = clip?.name || tr('select_clip');

            const clipSel = host.querySelector('[data-compose-clip]');
            if (clipSel) {
                const editableClips = (track?.clips || []).filter(c => !c.audio);
                clipSel.innerHTML = editableClips.length
                    ? editableClips.map(c => '<option value="' + esc(c.id) + '"' + (c.id === clip?.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('')
                    : '<option value="">' + esc(tr('select_clip')) + '</option>';
                clipSel.disabled = options.blocked() || !editableClips.length;
            }

            const generator = q('generator').value;
            const noSource = (generator === 'groove' || generator === 'reverse' || generator === 'harmonize') && !clip?.notes.length;
            const tonalOnly = (generator === 'progression' || generator === 'bassline' || generator === 'melody' || generator === 'harmonize') && isDrum(track);
            host.querySelector('[data-compose=generate]').disabled = options.blocked() || !clip || noSource || (generator === 'rhythm' && !isDrum(track)) || tonalOnly;
            host.querySelector('[data-compose=apply]').disabled = options.blocked();
            host.querySelectorAll('input[data-music],select[data-music],[data-arp-mirror]').forEach(e => e.disabled = options.blocked());
            if (clipSel) clipSel.disabled = options.blocked() || !((track?.clips || []).some(c => !c.audio));

            syncGeneratorNav(generator, track, clip);
            for (const key of ['arp_live', 'arp_latch']) {
                const mir = host.querySelector('[data-arp-mirror="' + key + '"]');
                if (mir) { mir.setAttribute('aria-pressed', String(!!q(key)?.checked)); mir.disabled = options.blocked(); }
            }
            const jump = host.querySelector('[data-jump-arp]');
            if (jump) jump.querySelector('span').textContent = '1/' + q('division').value + ' · ' + tr(q('order').value);

            const h = JSON.stringify([p.harmony, settings().seventh]);
            if (h !== lastHarmony) { lastHarmony = h; pads(); }
            host.querySelectorAll('[data-chord],[data-gen-degree]').forEach(e => e.disabled = options.blocked());

            const label = host.querySelector('[data-gen-track]');
            label.textContent = label.title = track?.name || '';
            label.dataset.truncate = '';
            const colour = p.tracks.indexOf(track);
            host.querySelector('.ss-gen-target').style.setProperty('--ss-tint', 'var(--ss-color-' + (Math.max(0, colour) % 6) + ')');
            host.querySelector('.ss-gen-target').hidden = !track;
            host.querySelector('[data-gen-note]').textContent = options.readonly?.() ? tr('readonly') : '';
            readouts();
            draw();
        }

        signal.addEventListener('abort', () => { stop(); cancelAnimationFrame(drawFrame); previewAudio.dispose(); }, { once: true });
        refresh();
        return { refresh, stop, hold, release, enabled: () => q('arp_live').checked };
    }
    window.SynthStudioCompose = { create };
})();
