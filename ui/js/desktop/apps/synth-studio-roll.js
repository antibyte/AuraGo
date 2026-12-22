(function () {
    'use strict';
    // The piano roll (drum grid) and the velocity lane of the note editor. synth-studio-editor.js owns the clip, the
    // tool row and the keyboard shortcuts; this module owns everything inside `.ss-roll-area`.
    const PPQ = 480, BAR = 1920, LANE_KEY = 'aurago:synth-studio:roll:1', VIRTUAL = 500, DEFAULT_VELOCITY = 0.8, STEM_PAD = 6, RULER = 16;
    const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    const noteName = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
    const isBlack = p => [1, 3, 6, 8, 10].includes(p % 12);
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    // A low dock gets lower rows, so that at least an octave stays in sight; fingers keep the full height.
    const rowHeight = (drum, room) => room > 0 && room < (drum ? 200 : 210) && !matchMedia('(pointer: coarse)').matches ? (drum ? 18 : 13) : (drum ? 22 : 16);
    const midi = velocity => Math.max(1, Math.round(velocity * 127));

    function create(ctx) {
        const { state, get, change, emit, options, tr, esc, icon, editor, signal, isDrum, uid, drums } = ctx;
        const rerender = ctx.render;
        let gesture = null, held = null, hover = null, sounding = new Set();
        let laneOpen = true;
        // Closed by default on a phone, where the keys and notes need the height.
        try { const stored = JSON.parse(localStorage.getItem(LANE_KEY))?.lane; laneOpen = stored === undefined ? editor.closest('.ss-app')?.dataset.size !== 'phone' : stored !== false; } catch (_) { /* private mode */ }
        // What is on screen: the geometry of the current clip.
        let shown = null, saved = null;

        const px = tick => tick / PPQ * shown.beat;
        const ticks = pixels => pixels / shown.beat * PPQ;
        const element = selector => editor.querySelector(selector);
        const noteElement = id => editor.querySelector('[data-note="' + CSS.escape(id) + '"]');
        const stemElement = id => editor.querySelector('[data-stem="' + CSS.escape(id) + '"]');

        function pitchesOf(track, clip, project) {
            if (isDrum(track)) {
                const list = drums().map(d => d.drumNote);
                clip.notes.forEach(n => { if (!list.includes(n.pitch)) list.push(n.pitch); });
                return list;
            }
            let list = Array.from({ length: 128 }, (_, i) => 127 - i);
            const harmony = project.harmony;
            if (state.scaleFold && harmony && window.SynthStudioMusic?.inScale) {
                const used = new Set(clip.notes.map(n => n.pitch));
                const folded = list.filter(p => window.SynthStudioMusic.inScale(p, harmony) || used.has(p));
                if (folded.length) list = folded;
            }
            return list;
        }

        // ------------------------------------------------------------------ drawing

        function keyMarkup(pitch, i) {
            const { pitches, row, drum } = shown, harmony = get().project.harmony;
            if (drum) {
                const name = drums().find(d => d.drumNote === pitch)?.name || 'GM ' + pitch;
                return '<button type="button" class="ss-drum-key" data-key="' + pitch + '" style="top:' + i * row + 'px;height:' + row + 'px" title="' + esc(name) + '"><span data-truncate>' + esc(name) + '</span></button>';
            }
            const black = isBlack(pitch);
            let top = i * row, bottom = top + row;
            // A white key reaches half way under its black neighbours, as on a piano.
            if (!black) {
                if (pitches[i - 1] === pitch + 1 && isBlack(pitch + 1)) top -= row / 2;
                if (pitches[i + 1] === pitch - 1 && isBlack(pitch - 1)) bottom += row / 2;
            }
            const scale = harmony && window.SynthStudioMusic?.inScale(pitch, harmony);
            return '<button type="button" class="' + (black ? 'is-black' : 'is-white') + (scale ? ' is-scale' : '') + '" data-key="' + pitch + '" style="top:' + top + 'px;height:' + (bottom - top) + 'px" aria-label="' + noteName(pitch) + '">' +
                (pitch % 12 === 0 || (state.scaleFold && !black) ? '<span>' + noteName(pitch) + '</span>' : '') + '</button>';
        }

        function rowMarkup() {
            const { pitches, row, drum } = shown, harmony = get().project.harmony;
            return pitches.map((p, i) => {
                const scale = !drum && harmony && window.SynthStudioMusic?.inScale(p, harmony);
                const kind = drum ? (i % 2 ? ' is-black' : '') : (isBlack(p) ? ' is-black' : '') + (p % 12 === 0 ? ' is-c' : p % 12 === 5 ? ' is-f' : '') + (scale ? ' ss-scale-row' : '');
                return kind ? '<i class="ss-grid-row' + kind + '" style="top:' + i * row + 'px;height:' + row + 'px"></i>' : '';
            }).join('');
        }

        // The numbers of the song's bars; beats as well where a bar is wide enough.
        function rulerMarkup(clip, into) {
            const bar = px(BAR), first = Math.floor(clip.start / BAR), every = bar >= 34 ? 1 : bar >= 17 ? 2 : 4, beats = bar >= 260 ? 4 : 1;
            let html = '';
            for (let i = 0; i * BAR / beats - into < clip.length; i++) {
                const at = px(i * BAR / beats - into), number = first + Math.floor(i / beats) + 1, beat = i % beats;
                if (at < 0 || !beat && (number - 1) % every) continue;
                html += '<span' + (beat ? ' class="is-beat"' : '') + ' style="left:' + at + 'px">' + number + (beat ? '.' + (beat + 1) : '') + '</span>';
            }
            return html;
        }

        function noteMarkup(n) {
            const y = shown.rowOf.get(n.pitch);
            if (y === undefined) return '';
            const { row, drum } = shown, width = Math.max(5, px(n.duration) - 1), selected = state.selected.has(n.id);
            const name = drum ? '' : noteName(n.pitch);
            return '<div role="button" tabindex="0" data-note="' + n.id + '" class="ss-note' + (selected ? ' is-selected' : '') + '" aria-pressed="' + selected + '" style="left:' + px(n.start) + 'px;top:' + (y * row + 1) + 'px;width:' + width + 'px;height:' + (row - 2) + 'px;--v:' + n.velocity.toFixed(3) + '" aria-label="' + esc((name || 'GM ' + n.pitch) + ', ' + tr('velocity') + ' ' + midi(n.velocity)) + '">' +
                (name && width >= 30 ? '<span>' + name + '</span>' : '') + '<b data-note-resize></b></div>';
        }

        function stemMarkup(n) {
            const selected = state.selected.has(n.id);
            return '<div class="ss-vel-stem' + (selected ? ' is-selected' : '') + '" data-stem="' + n.id + '" style="left:' + px(n.start) + 'px;--v:' + n.velocity.toFixed(3) + '">' +
                (selected ? '<input type="range" class="ss-sr" tabindex="-1" data-note-velocity="' + n.id + '" data-ss-plain min="0" max="1" step=".01" value="' + n.velocity + '" aria-label="' + esc(tr('velocity') + ' ' + noteName(n.pitch)) + '"' + (options.readonly() ? ' disabled' : '') + '>' : '') + '</div>';
        }

        // Draws the notes near the visible part; long clips keep the rest out of the DOM.
        function drawNotes(force) {
            const clip = get().clip, scroll = element('.ss-roll-scroll');
            if (!clip || !shown || !scroll) return;
            let notes = clip.notes;
            if (notes.length > VIRTUAL) {
                const left = scroll.scrollLeft, width = shown.view || 1200;
                if (!force && left >= shown.from && left + width <= shown.to) return;
                shown.from = left - width;
                shown.to = left + width * 2;
                notes = notes.filter(n => px(n.start) < shown.to && px(n.start + n.duration) > shown.from);
            } else if (!force) return;
            element('.ss-notes').innerHTML = notes.map(noteMarkup).join('');
            const lane = element('.ss-vel-notes');
            if (lane) lane.innerHTML = notes.map(stemMarkup).join('');
        }

        function render(area, sameClip) {
            const { project, track, clip } = get();
            const drum = isDrum(track), pitches = pitchesOf(track, clip, project);
            editor.dataset.pitches = JSON.stringify(pitches);
            area.classList.toggle('is-drum', drum);
            area.innerHTML = '<div class="ss-roll-scroll"></div>' +
                '<div class="ss-vel' + (laneOpen ? '' : ' is-closed') + '">' +
                '<button type="button" class="ss-vel-toggle" data-vel-toggle aria-expanded="' + laneOpen + '" title="' + esc(tr('velocity')) + '">' + icon(laneOpen ? 'chevron-down' : 'chevron-right', 12) + '<span class="ss-eng">' + esc(tr('velocity_short')) + '</span></button>' +
                '<div class="ss-vel-view" data-velocity-lane tabindex="0" role="group" aria-label="' + esc(tr('velocity') + '. ' + tr('velocity_keys')) + '"><div class="ss-vel-inner"><div class="ss-vel-notes"></div><i class="ss-vel-head" aria-hidden="true" hidden></i></div><output class="ss-vel-bubble ss-lcd" hidden></output></div></div>' +
                (clip.notes.length ? '' : '<div class="ss-roll-hint">' + icon('pencil', 22) + '<strong>' + esc(tr('draw_here')) + '</strong><span>' + esc(tr('draw_here_hint')) + '</span></div>');
            const scroll = area.firstElementChild, row = rowHeight(drum, scroll.clientHeight - RULER);
            editor.dataset.rowHeight = row;
            const phone = area.closest('.ss-app')?.dataset.size === 'phone', keys = drum ? (phone ? 92 : 108) : (phone ? 48 : 64);
            const view = Math.max(0, scroll.clientWidth - keys) || 800;
            // A clip fills the width; the zoom of the arrangement scales from there.
            const beats = clip.length / PPQ, beat = Math.max(20, Math.min(150, Math.max(36, view / beats)) * state.zoom / 16);
            const width = Math.max(beats * beat, view);
            shown = { beat, row, drum, pitches, keys, view, width, rowOf: new Map(pitches.map((p, i) => [p, i])), from: 0, to: 0, clip: clip.id, left: 0, height: 0 };
            const height = pitches.length * row;
            const bar = px(BAR), snap = px(state.snap);
            // Bar lines and numbers follow the song, also when the clip starts inside a bar.
            const into = clip.start % BAR;
            scroll.innerHTML = '<div class="ss-roll-ruler" style="width:' + (width + keys) + 'px;--ss-keys:' + keys + 'px"><i></i><div data-roll-seek>' + rulerMarkup(clip, into) + '<b class="ss-roll-mark" hidden></b></div></div>' +
                '<div class="ss-roll" style="--ss-bar-at:' + -px(into) + 'px;width:' + (width + keys) + 'px;height:' + height + 'px;--ss-beat:' + beat + 'px;--ss-bar:' + bar + 'px;--ss-snap:' + (snap >= 8 ? snap : beat) + 'px;--ss-row:' + row + 'px;--ss-keys:' + keys + 'px">' +
                '<div class="ss-keys">' + pitches.map(keyMarkup).join('') + '</div>' +
                '<div class="ss-note-grid" data-grid style="width:' + width + 'px;height:' + height + 'px">' + rowMarkup() +
                (width > px(clip.length) + 1 ? '<i class="ss-roll-outside" style="left:' + px(clip.length) + 'px"></i>' : '') +
                '<div class="ss-notes"></div><div class="ss-roll-playhead" aria-hidden="true" hidden></div></div></div>';
            const inner = element('.ss-vel-inner');
            inner.style.width = width + 'px';

            shown.height = scroll.clientHeight;
            if (sameClip && saved) {
                scroll.scrollTop = saved.top * row / saved.row;
                scroll.scrollLeft = saved.left / saved.beat * beat;
            } else if (!drum) {
                // The notes of the clip in the middle of the window.
                let low = 127, high = 0;
                for (const n of clip.notes) { low = Math.min(low, n.pitch); high = Math.max(high, n.pitch); }
                if (low > high) { low = 60; high = 72; }
                const middle = pitches.reduce((best, p, i) => Math.abs(p - (low + high) / 2) < Math.abs(pitches[best] - (low + high) / 2) ? i : best, 0);
                scroll.scrollTop = Math.max(0, Math.round((middle + 0.5) * row - ((shown.height || 200) - RULER) / 2));
            }
            shown.left = scroll.scrollLeft;
            drawNotes(true);
            alignLane(scroll);
            scroll.addEventListener('scroll', () => { shown.left = scroll.scrollLeft; inner.style.transform = 'translateX(' + -shown.left + 'px)'; drawNotes(false); }, { passive: true });
            lights(true);
        }

        function alignLane(scroll) {
            element('.ss-vel').style.paddingRight = scroll.offsetWidth - scroll.clientWidth + 'px';
            element('.ss-vel-inner').style.transform = 'translateX(' + -scroll.scrollLeft + 'px)';
        }

        function keepScroll() {
            const scroll = element('.ss-roll-scroll');
            if (scroll && shown && scroll.clientHeight) saved = { top: scroll.scrollTop, left: scroll.scrollLeft, beat: shown.beat, row: shown.row };
        }
        function clear() { shown = null; gesture = null; sounding = new Set(); }

        // ------------------------------------------------------------------ playhead and key lights

        let lit = new Set();
        function lights(reset) {
            if (reset) lit = new Set();
            const next = new Set(sounding);
            if (held !== null) next.add(held);
            if (hover !== null) next.add(hover);
            for (const pitch of lit) if (!next.has(pitch)) element('[data-key="' + pitch + '"]')?.classList.remove('is-down');
            for (const pitch of next) if (!lit.has(pitch)) element('[data-key="' + pitch + '"]')?.classList.add('is-down');
            lit = next;
        }

        function setPlayhead(tick, playing) {
            const head = element('.ss-roll-playhead');
            if (!head || !shown) return;
            const { clip } = get();
            const visible = !!(clip && !clip.audio && tick >= clip.start && tick <= clip.start + clip.length);
            const laneHead = element('.ss-vel-head'), mark = element('.ss-roll-mark');
            head.hidden = laneHead.hidden = mark.hidden = !visible;
            const now = new Set();
            if (visible) {
                const local = tick - clip.start, x = px(local);
                head.style.transform = laneHead.style.transform = mark.style.transform = 'translateX(' + x + 'px)';
                if (playing) {
                    for (const n of clip.notes) if (n.start <= local && local < n.start + n.duration) now.add(n.pitch);
                    if (!gesture && (x > shown.left + shown.view - 12 || x < shown.left)) element('.ss-roll-scroll').scrollLeft = Math.max(0, x - 24);
                }
            }
            if (now.size !== sounding.size || [...now].some(p => !sounding.has(p))) { sounding = now; lights(); }
        }

        function hold(pitch) {
            release();
            held = pitch;
            if (options.onNoteOn) options.onNoteOn(pitch); else options.onAudition?.(pitch);
            lights();
        }
        function release() {
            if (held === null) return;
            options.onNoteOff?.(held);
            held = null;
            lights();
        }

        // ------------------------------------------------------------------ note commands

        function findClip(p) { return p.tracks.find(t => t.id === state.trackId)?.clips.find(c => c.id === state.clipId); }

        function remove() {
            if (!state.selected.size) return;
            if (!change(p => { const c = findClip(p); if (c) c.notes = c.notes.filter(n => !state.selected.has(n.id)); })) return;
            state.selected.clear();
            emit();
            rerender();
        }

        function copy() {
            const c = get().clip;
            if (!c) return;
            const notes = c.notes.filter(n => state.selected.has(n.id)).map(n => ({ ...n }));
            state.clipboard = notes.length ? notes : null;
            rerender();
        }

        function paste() {
            const c = get().clip;
            if (!c || c.audio || !state.clipboard) return;
            const start = Math.min(...state.clipboard.map(n => n.start));
            const offset = Math.max(0, Math.round((state.tick - c.start) / state.snap) * state.snap);
            const ids = [];
            change(p => {
                const clip = findClip(p);
                for (const n of state.clipboard) {
                    const at = n.start - start + offset;
                    if (at >= clip.length) continue;
                    const id = uid();
                    ids.push(id);
                    clip.notes.push({ ...n, id, start: at, duration: Math.min(n.duration, clip.length - at) });
                }
            });
            state.selected = new Set(ids);
            emit();
            rerender();
        }

        function toggle(id, add) {
            if (add) { if (state.selected.has(id)) state.selected.delete(id); else state.selected.add(id); } else state.selected = new Set([id]);
            emit();
            rerender();
            noteElement(id)?.focus({ preventScroll: true });
        }

        // ------------------------------------------------------------------ velocity

        // Velocity under the pointer: the lane runs from 0 at the bottom to 1 at the top.
        function velocityAt(box, clientY) { return clamp(1 - (clientY - box.top - STEM_PAD) / Math.max(1, box.height - STEM_PAD), 0.01, 1); }

        function preview(id, value) {
            stemElement(id)?.style.setProperty('--v', value.toFixed(3));
            noteElement(id)?.style.setProperty('--v', value.toFixed(3));
        }

        function bubble(value, box, clientX, clientY) {
            const el = element('.ss-vel-bubble');
            el.hidden = false;
            el.textContent = midi(value);
            el.style.transform = 'translate(' + Math.round(clamp(clientX - box.left + 10, 0, box.width - 40)) + 'px,' + Math.round(clamp(clientY - box.top - 26, 2, box.height - 24)) + 'px)';
        }

        function commitVelocities(values) {
            if (!values.size) return false;
            return change(p => { findClip(p)?.notes.forEach(n => { if (values.has(n.id)) n.velocity = Math.round(values.get(n.id) * 1000) / 1000; }); });
        }

        function velocityDown(e, view) {
            const clip = get().clip;
            if (!clip || options.readonly()) return;
            e.preventDefault();
            view.focus({ preventScroll: true });
            const box = view.getBoundingClientRect(), x = e.clientX - box.left + shown.left, value = velocityAt(box, e.clientY);
            let grabbed = null;
            for (const n of clip.notes) {
                if (Math.abs(px(n.start) - x) > 7) continue;
                const off = Math.abs(px(n.start) - x) + Math.abs(n.velocity - value) * box.height;
                if (!grabbed || off < grabbed.off) grabbed = { note: n, off };
            }
            const group = !!grabbed && state.selected.has(grabbed.note.id) && state.selected.size > 1;
            gesture = { kind: 'velocity', group, box, x, value, anchor: grabbed?.note.velocity ?? value, values: new Map(), id: grabbed?.note.id, moved: false };
            // A click beside the head sets the value; grabbing the head keeps it until the pointer moves.
            if (grabbed && !group && Math.abs(grabbed.note.velocity - value) * (box.height - STEM_PAD) > 7) { gesture.values.set(grabbed.note.id, value); gesture.anchor = value; preview(grabbed.note.id, value); }
            bubble(gesture.values.get(gesture.id) ?? gesture.anchor, box, e.clientX, e.clientY);
        }

        function velocityMove(e) {
            const g = gesture, clip = get().clip, x = e.clientX - g.box.left + shown.left, pointer = velocityAt(g.box, e.clientY);
            const value = e.shiftKey ? clamp(g.anchor + (pointer - g.value) * 0.2, 0.01, 1) : clamp(g.anchor + pointer - g.value, 0.01, 1);
            g.moved = true;
            if (g.group) {
                const delta = value - g.anchor;
                for (const n of clip.notes) if (state.selected.has(n.id)) { const v = clamp(n.velocity + delta, 0.01, 1); g.values.set(n.id, v); preview(n.id, v); }
                bubble(g.values.get(g.id), g.box, e.clientX, e.clientY);
                return;
            }
            // Over its own column the grabbed stem follows the hand; dragging across paints the others.
            const from = Math.min(g.last ?? g.x, x) - 4, to = Math.max(g.last ?? g.x, x) + 4;
            const painting = g.painting || Math.abs(x - g.x) > 8;
            g.painting = painting;
            for (const n of clip.notes) {
                const at = px(n.start);
                if (painting ? at < from || at > to : n.id !== g.id) continue;
                const v = painting ? pointer : value;
                g.values.set(n.id, v);
                preview(n.id, v);
            }
            g.last = x;
            bubble(painting ? pointer : value, g.box, e.clientX, e.clientY);
        }

        function velocityKeys(e) {
            const clip = get().clip;
            if (!clip) return;
            const order = [...clip.notes].sort((a, b) => a.start - b.start || a.pitch - b.pitch);
            if (!order.length) return;
            const up = e.key === 'ArrowUp', down = e.key === 'ArrowDown';
            if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                const at = order.findIndex(n => state.selected.has(n.id));
                const next = e.key === 'Home' || at < 0 ? 0 : e.key === 'End' ? order.length - 1 : clamp(at + (e.key === 'ArrowRight' ? 1 : -1), 0, order.length - 1);
                state.selected = new Set([order[next].id]);
                emit();
                const scroll = element('.ss-roll-scroll'), x = px(order[next].start);
                if (x < scroll.scrollLeft || x > scroll.scrollLeft + shown.view - 20) scroll.scrollLeft = Math.max(0, x - 40);
                rerender();
            } else if ((up || down || e.key === 'Enter') && !options.readonly()) {
                const step = (e.shiftKey ? 1 : 5) / 127, values = new Map();
                for (const n of order) if (state.selected.has(n.id)) values.set(n.id, e.key === 'Enter' ? DEFAULT_VELOCITY : clamp(n.velocity + (up ? step : -step), 0.01, 1));
                commitVelocities(values);
            } else if (!['Delete', 'Backspace'].includes(e.key)) return;
            else remove();
            e.preventDefault();
            e.stopPropagation();
        }

        // ------------------------------------------------------------------ pointer

        const snapDown = tick => Math.max(0, Math.floor(tick / state.snap + 1e-6) * state.snap);
        const snapNear = tick => Math.round(tick / state.snap) * state.snap;

        editor.addEventListener('pointerdown', e => {
            if (e.button !== 0 || !shown) return;
            const key = e.target.closest('[data-key]');
            if (key) { e.preventDefault(); hold(Number(key.dataset.key)); return; }
            const view = e.target.closest('[data-velocity-lane]');
            if (view) { velocityDown(e, view); return; }
            const note = e.target.closest('[data-note]');
            if (note) {
                e.preventDefault();
                ctx.host.focus({ preventScroll: true });
                const n = get().clip?.notes.find(n => n.id === note.dataset.note);
                if (!n) return;
                if (e.shiftKey) { if (state.selected.has(n.id)) state.selected.delete(n.id); else state.selected.add(n.id); } else if (!state.selected.has(n.id)) state.selected = new Set([n.id]);
                emit();
                if (options.readonly()) { rerender(); return; }
                const elements = [...editor.querySelectorAll('[data-note]')].filter(el => state.selected.has(el.dataset.note));
                elements.forEach(el => el.classList.add('is-selected'));
                if (!e.target.hasAttribute('data-note-resize')) options.onAudition?.(n.pitch);
                gesture = { kind: e.target.hasAttribute('data-note-resize') ? 'noteResize' : 'noteMove', x: e.clientX, y: e.clientY, note: structuredClone(n), ids: [...state.selected], elements, moved: false, rows: 0 };
                return;
            }
            const grid = e.target.closest('[data-grid]');
            if (!grid || options.readonly() && state.tool === 'draw') return;
            const { clip, project, track } = get();
            if (!clip) return;
            e.preventDefault();
            ctx.host.focus({ preventScroll: true });
            const rect = grid.getBoundingClientRect();
            let pitch = shown.pitches[Math.floor((e.clientY - rect.top) / shown.row)];
            if (state.tool === 'select' || e.ctrlKey || e.metaKey) {
                const box = document.createElement('div');
                box.className = 'ss-selection-box';
                grid.append(box);
                gesture = { kind: 'box', x: e.clientX - rect.left, y: e.clientY - rect.top, grid, element: box, keep: e.shiftKey ? new Set(state.selected) : new Set() };
                return;
            }
            const start = snapDown(ticks(e.clientX - rect.left));
            if (pitch === undefined || start >= clip.length) return;
            if (!isDrum(track) && project.harmony?.snap) pitch = window.SynthStudioMusic.fit(pitch, project.harmony);
            const ghost = document.createElement('div');
            ghost.className = 'ss-note is-new';
            const length = Math.min(state.snap, clip.length - start);
            ghost.style.cssText = 'left:' + px(start) + 'px;top:' + ((shown.rowOf.get(pitch) ?? 0) * shown.row + 1) + 'px;width:' + Math.max(5, px(length) - 1) + 'px;height:' + (shown.row - 2) + 'px;--v:' + DEFAULT_VELOCITY;
            element('.ss-notes').append(ghost);
            const hint = element('.ss-roll-hint');
            if (hint) hint.hidden = true;
            options.onAudition?.(pitch);
            gesture = { kind: 'draw', grid, element: ghost, pitch, start, length };
        }, { signal });

        editor.addEventListener('dblclick', e => {
            const view = e.target.closest('[data-velocity-lane]');
            if (!view || options.readonly() || !shown) return;
            const box = view.getBoundingClientRect(), x = e.clientX - box.left + shown.left, value = velocityAt(box, e.clientY);
            let found = null;
            for (const n of get().clip?.notes || []) {
                const off = Math.abs(px(n.start) - x) + Math.abs(n.velocity - value) * 4;
                if (Math.abs(px(n.start) - x) <= 7 && (!found || off < found.off)) found = { n, off };
            }
            if (!found) return;
            const ids = state.selected.has(found.n.id) ? state.selected : new Set([found.n.id]);
            commitVelocities(new Map([...ids].map(id => [id, DEFAULT_VELOCITY])));
        }, { signal });

        editor.addEventListener('keydown', e => { if (e.target.closest('[data-velocity-lane]')) velocityKeys(e); }, { signal });

        editor.addEventListener('click', e => {
            const ruler = e.target.closest('[data-roll-seek]'), clip = get().clip;
            if (ruler && clip && shown) { options.onSeek?.(clip.start + clamp(snapNear(ticks(e.clientX - ruler.getBoundingClientRect().left)), 0, clip.length)); return; }
            if (!e.target.closest('[data-vel-toggle]')) return;
            laneOpen = !laneOpen;
            try { localStorage.setItem(LANE_KEY, JSON.stringify({ lane: laneOpen })); } catch (_) { /* private mode */ }
            rerender();
        }, { signal });

        // The key of the row under the pointer lights up.
        editor.addEventListener('pointermove', e => {
            if (!shown || gesture) return;
            const grid = e.target.closest?.('[data-grid]');
            const next = grid ? shown.pitches[Math.floor((e.clientY - grid.getBoundingClientRect().top) / shown.row)] ?? null : null;
            if (next !== hover) { hover = next; lights(); }
        }, { signal, passive: true });
        editor.addEventListener('pointerleave', () => { if (hover !== null) { hover = null; lights(); } }, { signal });

        editor.addEventListener('wheel', e => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            ctx.setZoom(state.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2) + (e.deltaY < 0 ? 0.6 : -0.6));
        }, { signal, passive: false });

        // Note drags move in whole steps of the grid, so the preview shows where they will land.
        function noteDrag(e) {
            const g = gesture, clip = get().clip, dx = e.clientX - g.x, dy = e.clientY - g.y;
            if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
            if (!g.moved) return;
            const delta = snapNear(ticks(dx));
            const notes = clip.notes.filter(n => g.ids.includes(n.id));
            if (g.kind === 'noteResize') {
                g.delta = delta;
                for (const n of notes) {
                    const el = noteElement(n.id);
                    if (el) el.style.width = Math.max(5, px(Math.max(1, Math.min(clip.length - n.start, Math.max(state.snap, n.duration + delta)))) - 1) + 'px';
                }
                return;
            }
            g.delta = clamp(delta, -Math.min(...notes.map(n => n.start)), clip.length - Math.max(...notes.map(n => n.start + n.duration)));
            const rows = Math.round(dy / shown.row);
            if (rows !== g.rows) {
                g.rows = rows;
                const pitch = shown.pitches[clamp((shown.rowOf.get(g.note.pitch) ?? 0) + rows, 0, shown.pitches.length - 1)];
                options.onAudition?.(pitch);
            }
            for (const el of g.elements) el.style.transform = 'translate(' + px(g.delta) + 'px,' + rows * shown.row + 'px)';
        }

        document.addEventListener('pointermove', e => {
            const g = gesture;
            if (!g || !shown) return;
            if (g.kind === 'velocity') { velocityMove(e); return; }
            if (g.kind === 'noteMove' || g.kind === 'noteResize') { noteDrag(e); return; }
            const rect = g.grid.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
            if (g.kind === 'box') {
                Object.assign(g.element.style, { left: Math.min(g.x, x) + 'px', top: Math.min(g.y, y) + 'px', width: Math.abs(x - g.x) + 'px', height: Math.abs(y - g.y) + 'px' });
                g.to = [x, y];
                return;
            }
            const clip = get().clip;
            g.length = clamp(Math.ceil((ticks(x) - g.start) / state.snap) * state.snap, Math.min(state.snap, clip.length - g.start), clip.length - g.start);
            g.element.style.width = Math.max(5, px(g.length) - 1) + 'px';
        }, { signal });

        function finish(g) {
            if (g.kind === 'velocity') {
                element('.ss-vel-bubble').hidden = true;
                if (!commitVelocities(g.values) && g.id && !g.moved) toggle(g.id, false);
                return;
            }
            if (g.kind === 'box') {
                const [x, y] = g.to || [g.x, g.y];
                const left = ticks(Math.min(g.x, x)), right = ticks(Math.max(g.x, x)), top = Math.min(g.y, y), bottom = Math.max(g.y, y);
                state.selected = g.keep;
                for (const n of get().clip?.notes || []) {
                    const at = shown.rowOf.get(n.pitch) * shown.row;
                    if (n.start + n.duration >= left && n.start <= right && at + shown.row >= top && at <= bottom) state.selected.add(n.id);
                }
                emit(); rerender(); return;
            }
            if (g.kind === 'draw') {
                const id = uid();
                state.selected = new Set([id]);
                change(p => { findClip(p).notes.push({ id, pitch: g.pitch, start: g.start, duration: g.length, velocity: DEFAULT_VELOCITY }); });
                emit(); rerender(); return;
            }
            if (!g.moved) { rerender(); return; }
            const delta = g.delta || 0, rows = g.rows, pitches = shown.pitches;
            change(p => {
                const c = findClip(p);
                if (!c) return;
                const notes = c.notes.filter(n => g.ids.includes(n.id));
                notes.forEach(n => {
                    if (g.kind === 'noteResize') n.duration = Math.max(1, Math.min(c.length - n.start, Math.max(state.snap, n.duration + delta)));
                    else { n.start += delta; n.pitch = pitches[clamp(pitches.indexOf(n.pitch) + rows, 0, pitches.length - 1)]; }
                });
            });
            rerender();
        }

        document.addEventListener('pointerup', () => {
            release();
            const g = gesture;
            if (!g) return;
            gesture = null;
            if (shown) finish(g);
            ctx.flush();
        }, { signal });
        function cancel() {
            release();
            if (!gesture) return;
            gesture = null;
            rerender();
        }
        document.addEventListener('pointercancel', cancel, { signal });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && gesture) { e.stopPropagation(); e.preventDefault(); cancel(); } }, { signal, capture: true });

        // The roll follows the size of the dock (grip, window, tabs): its width, and the height once the rows change.
        if (typeof ResizeObserver === 'function') {
            let width = 0, queued = 0;
            const sizes = new ResizeObserver(entries => {
                const box = entries[entries.length - 1].contentRect;
                const scroll = shown && element('.ss-roll-scroll');
                if (scroll) shown.height = scroll.clientHeight;
                const rows = scroll && !gesture && rowHeight(shown.drum, shown.height - RULER) !== shown.row;
                if (!box.width || Math.abs(box.width - width) < 1 && !rows) return;
                width = box.width;
                cancelAnimationFrame(queued);
                queued = requestAnimationFrame(() => { if (!signal.aborted && element('.ss-roll-scroll')) rerender(); });
            });
            sizes.observe(editor);
            signal.addEventListener('abort', () => sizes.disconnect(), { once: true });
        }

        return { render, keepScroll, clear, setPlayhead, hold, release, copy, paste, remove, toggle, busy: () => !!gesture, dispose() { release(); gesture = null; } };
    }

    window.SynthStudioRoll = { create };
})();
