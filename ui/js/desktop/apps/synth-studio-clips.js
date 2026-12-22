(function () {
    'use strict';
    // The parts of the Arrange view that belong to the sound devices: audio clips of RB-338, Tracker and SID
    // (render, cache, "Send to Arrange", clip bar) and speech clips (render state, clip bar with text and language).
    function create(env) {
        const { id, ctx, M, tr, esc, signal, root, find, project, mutate, blocked, readonly, notice, fail, refresh, later } = env;
        const { isSpeechTrack, ensureRb338, ensureTracker, ensureSid, ensureSpeech } = env;
        const BAR = 1920, PPQ = 480;

        // Audio clips (RB-338, Tracker and SID): cached & rendered asynchronously via each kind's host module.
        const rbHost = () => window.SynthStudioRB338Host?.clips ? window.SynthStudioRB338Host : null;
        const tkHost = () => window.SynthStudioTrackerHost?.clips ? window.SynthStudioTrackerHost : null;
        const sdHost = () => window.SynthStudioSidHost?.clips ? window.SynthStudioSidHost : null;
        const CLIP_KINDS = {
            rb338: { host: rbHost, track: 'RB-338', failed: 'rb_clip_failed', confirm: 'rb_send_arrange', tempo: 'rb_tempo_match', sent: 'rb_sent', limit: 512 * 1024 },
            tracker: { host: tkHost, track: 'Tracker', failed: 'tk_arr_failed', confirm: 'tk_arr_send', tempo: 'tk_arr_tempo_match', sent: 'tk_arr_sent', tooLarge: 'tk_arr_too_large', limit: 1024 * 1024 },
            sid: { host: sdHost, track: 'SID', failed: 'sd_arr_failed', sent: 'sd_arr_sent', tooLarge: 'sd_arr_too_large', limit: 128 * 1024 }
        };
        const clipKind = kind => CLIP_KINDS[kind] || null;
        let rbRelease = null, tkRelease = null, sdRelease = null;
        const clipMissing = new Set(), clipRetained = new Set();
        function retainClips(kind) {
            if (clipRetained.has(kind)) return;
            const release = clipKind(kind)?.host()?.clips?.retain?.(id) || null;
            clipRetained.add(kind);
            if (kind === 'tracker') tkRelease = release; else if (kind === 'sid') sdRelease = release; else rbRelease = release;
        }
        function clipBuffer(clip) { return clipKind(clip?.audio?.kind)?.host()?.clips.buffer(clip) || null; }
        // Retro Speech clips (plan 4): rendered by SynthStudioSpeechHost.clips, keyed by voice, text, notes and timing.
        const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;
        let spRelease = null;
        let spPrepareSeq = 0;
        const spShown = new Set(), SPEECH_WAIT_MS = 10000;
        function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }
        function speechNotice(key) { if (spShown.has(key)) return; spShown.add(key); notice(tr(key)); }
        function speechNotices(H) {
            const s = H.status?.() || {};
            // A key is forgotten when its state is good again, so that a later failure is shown again.
            const check = (state, key) => { if (state === 'failed') speechNotice(key); else if (state === 'ready') spShown.delete(key); };
            check(s.state, 'rs_engine_failed'); check(s.dict, 'rs_dict_failed'); check(s.german, 'rs_de_failed');
        }
        // The state of a speech clip as the clip bar shows it, and the message that belongs to it (L5).
        function speechState(t, c, timing) {
            const H = spHost(), raw = !c.notes.length ? 'empty' : !H ? 'failed' : H.clips.state(t, c, timing);
            return raw === 'none' ? 'pending' : raw;
        }
        function speechMessage(t, c, timing, state = speechState(t, c, timing)) {
            const chip = t.speech?.chip || 'al2', st = spHost()?.status?.() || {};
            const unavailable = state === 'failed' && st.state === 'ready' && st.chips?.[chip] === false;
            return state === 'empty' ? tr('rs_clip_empty') : state === 'too_long' ? tr('rs_clip_too_long') : state === 'pending' ? tr('rs_clip_rendering')
                : state === 'failed' ? (unavailable ? tr('rs_chip_unavailable', { chip: tr('rs_chip_' + chip) }) : tr('rs_clip_failed')) : '';
        }
        // The speech clips the mix would play (not muted, solo respected) that have notes.
        function audibleSpeechClips(p) {
            const solo = p.tracks.some(t => t.solo), out = [];
            for (const t of p.tracks) if (isSpeechTrack(t) && !t.mute && (!solo || t.solo)) for (const c of t.clips) if (c.notes.length) out.push([t, c]);
            return out;
        }
        // The message of the first audible clip that failed or is too long; '' when all is well.
        function speechProblem(p) {
            const timing = { tempo: p.tempo, ppq: p.ppq };
            for (const [t, c] of audibleSpeechClips(p)) { const state = speechState(t, c, timing); if (state === 'failed' || state === 'too_long') return speechMessage(t, c, timing, state); }
            return '';
        }
        // Play waits for the renders of speech clips that are not ready, at most SPEECH_WAIT_MS (L5).
        async function waitForSpeech(epoch) {
            const p = project(), run = prepareClips(p), timing = { tempo: p.tempo, ppq: p.ppq };
            if (!audibleSpeechClips(p).some(([t, c]) => speechState(t, c, timing) === 'pending')) return;
            notice(tr('rs_clip_rendering'));
            let timer;
            await Promise.race([run, new Promise(resolve => { timer = setTimeout(resolve, SPEECH_WAIT_MS); })]);
            clearTimeout(timer);
            if (!env.disposed() && epoch === env.generation()) notice('');
        }
        // Progress of clip renders (speech, rb338, tracker, sid): a finished clip must not redraw the whole window (about 28 per song,
        // 300 ms each). The first redraw comes 1000 ms after the first progress, then at most one per 1000 ms. When the last running
        // prepareClips ends it draws the end state once. While a pointer is pressed (busy() is true) a redraw is held back, because
        // it would replace the pressed button and lose the click; one held redraw is drawn after the release.
        // clip-progress:begin
        function clipProgressTracker(redraw, later, now, interval, busy) {
            let runs = 0, changed = false, last = 0, waiting = false, cost = 0, held = false;
            // The next progress redraw waits at least four times as long as the last one took (a busy machine redraws less often).
            const draw = () => {
                if (busy && busy()) { held = true; return; }
                held = false; changed = false; const t0 = now(); redraw(); last = now(); cost = last - t0;
            };
            return {
                begin() { runs++; },
                progress() {
                    changed = true;
                    if (waiting) return;
                    waiting = true;
                    const since = now() - last, gap = Math.max(interval, 4 * cost);
                    later(() => { waiting = false; if (changed && runs > 0) draw(); }, last && since < gap ? gap - since : interval);
                },
                end() {
                    runs = Math.max(0, runs - 1);
                    if (runs) return;
                    draw(); // a group of overlapping runs ends with exactly one redraw (a failed clip reports no progress)
                },
                release() { if (held) later(() => { if (held) draw(); }, 0); } // after the click event of the release
            };
        }
        // clip-progress:end
        const clipProgress = clipProgressTracker(() => { if (!env.disposed()) refresh(); }, (fn, ms) => { later(() => { if (!env.disposed()) fn(); }, ms); }, () => performance.now(), 1000, () => spPointer);
        function prepareSpeech(p) {
            const H = spHost();
            if (!H) { speechNotice('rs_engine_failed'); return Promise.resolve(); }
            if (!spRelease) spRelease = H.clips.retain?.(id) || null;
            return H.clips.prepare(p, () => clipProgress.progress(), id).then(() => speechNotices(H), () => {});
        }
        // Debounced: every edit of a project with speech tracks asks for the renders it now needs.
        function scheduleSpeechPrepare() {
            const seq = ++spPrepareSeq;
            later(() => { if (!env.disposed() && seq === spPrepareSeq) prepareClips(env.current()); }, window.SynthStudioSpeechHost?.LIMITS?.debounceMs || 150);
        }
        // Renders missing clips of `p` and tells each host which clips this window uses, so the hosts
        // can drop deleted ones; kinds retained earlier are asked too, even when no clip of theirs is left.
        function prepareClips(p) {
            const kinds = new Set(clipRetained);
            for (const t of p.tracks) for (const c of t.clips) if (c.audio) kinds.add(c.audio.kind);
            const runs = [];
            if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));
            if (!kinds.size && !runs.length) return Promise.resolve();
            clipProgress.begin();
            for (const kind of kinds) {
                const k = clipKind(kind), H = k?.host();
                if (!H) { if (k && !clipMissing.has(kind)) { clipMissing.add(kind); notice(tr(k.failed)); } continue; }
                retainClips(kind);
                runs.push(H.clips.prepare(p, () => clipProgress.progress(), id));
            }
            return Promise.all(runs).then(() => clipProgress.end(), () => clipProgress.end());
        }
        function bytesOfBase64(b64) { const s = atob(String(b64 || '')), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
        function base64OfBytes(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
        // m:ss of a sid clip span (ms); the SID model's formatMs when it is loaded.
        function sdTime(ms) {
            const f = window.SynthStudioSidModel?.formatMs;
            if (typeof f === 'function') return f(ms);
            const s = Math.max(0, Math.round(Number(ms) / 1000) || 0);
            return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        }

        async function sendToArrange(payload) {
            if (readonly()) { notice(tr('readonly')); return false; }
            if (blocked()) return false;
            const kind = payload?.kind === 'tracker' || payload?.kind === 'sid' ? payload.kind : 'rb338', k = CLIP_KINDS[kind], H = k.host();
            if (!H || !payload?.buffer || !payload.song) { notice(tr(k.failed)); return false; }
            if (k.tooLarge && payload.song.length > k.limit) { notice(tr(k.tooLarge)); return false; }
            retainClips(kind);
            const existing = project().tracks.find(t => t.instrument === 'audio' && t.name === k.track);
            if (!existing && project().tracks.length >= 16) { fail('E_PROJECT_LIMIT'); return false; }
            let tempo = project().tempo; const want = Math.round(Number(payload.tempo));
            if (k.tempo && Number.isFinite(want) && want >= 40 && want <= 240 && want !== tempo && ctx.confirmDialog) {
                const yes = await ctx.confirmDialog(tr(k.confirm), tr(k.tempo, { tempo: want }));
                if (env.disposed() || blocked()) return false;
                if (yes) tempo = want;
            }
            const start = Math.floor(env.cursor() / BAR) * BAR, length = Math.max(1, Math.round(payload.frames / 44100 * tempo / 60 * PPQ));
            const song = base64OfBytes(payload.song);
            // SID clips carry a subtune and no mode (plan 0, g); RB-338 and Tracker clips carry a mode.
            const audio = kind === 'sid'
                ? { kind, song, subtune: payload.subtune, start: payload.start, end: payload.end, frames: payload.frames }
                : { kind, song, mode: payload.mode, start: payload.start, end: payload.end, frames: payload.frames };
            let trackId = '', clipId = '';
            const ok = mutate(p => {
                if (tempo !== p.tempo) p.tempo = tempo;
                let t = p.tracks.find(x => x.instrument === 'audio' && x.name === k.track);
                if (!t) { t = M.addTrack(p, 'audio'); t.name = k.track; }
                const c = { id: M.newID('clip'), name: payload.name || k.track, start, length, notes: [], controllers: [], audio: { ...audio } };
                t.clips.push(c); trackId = t.id; clipId = c.id;
            });
            if (!ok) return false;
            const committed = project().tracks.find(t => t.id === trackId)?.clips.find(c => c.id === clipId);
            if (committed) H.clips.put(committed, payload.buffer, id);
            notice(tr(k.sent));
            root.querySelector('[data-work-tab="notes"]')?.click();
            env.editor().select(trackId, clipId);
            return true;
        }

        function renderAudioClip(info) {
            const h = info.host, a = info.clip.audio; if (!h || !a) return;
            const kind = a.kind === 'tracker' || a.kind === 'sid' ? a.kind : 'rb338', k = CLIP_KINDS[kind], H = k.host();
            const state = !H ? 'failed' : H.clips.failed(info.clip) ? 'failed' : H.clips.buffer(info.clip) ? 'ready' : 'rendering';
            const label = kind === 'sid'
                ? 'SID · ' + tr('sd_arr_subtune', { n: a.subtune + 1 }) + ' · ' + sdTime(a.end - a.start)
                : kind === 'tracker'
                    ? 'Tracker · ' + tr(a.mode === 'song' ? 'tk_arr_mode_song' : 'tk_arr_mode_pattern') + ' · ' + (a.mode === 'song' ? a.end : String(a.start).padStart(2, '0'))
                    : 'RB-338 · ' + tr(a.mode === 'song' ? 'rb_song_mode' : 'rb_pattern_mode') + ' · ' + Math.max(1, Math.round((a.end - a.start) / 768));
            const pending = tr(state === 'failed' ? k.failed : kind === 'sid' ? 'sd_arr_rendering' : kind === 'tracker' ? 'tk_arr_rendering' : 'rb_clip_rendering');
            const panel = kind === 'sid' ? window.SynthStudioSid : kind === 'tracker' ? window.SynthStudioTracker : window.SynthStudioRB338;
            const edit = kind === 'sid' ? 'sd_arr_edit' : kind === 'tracker' ? 'tk_arr_edit' : 'rb_clip_edit';
            h.innerHTML = '<strong>' + esc(info.clip.name) + '</strong><span>' + esc(label) + '</span>' + (state === 'ready' ? '' : '<em class="ss-audio-state" data-state="' + state + '" role="status">' + esc(pending) + '</em>') + '<button type="button" data-audio-edit' + (!panel ? ' disabled' : '') + '>' + esc(tr(edit)) + '</button>';
            h.querySelector('[data-audio-edit]')?.addEventListener('click', () => {
                let bytes; try { bytes = bytesOfBase64(a.song); } catch (_) { notice(tr(k.failed)); return; }
                if (kind === 'sid') { root.querySelector('[data-work-tab="sid"]')?.click(); ensureSid()?.openBytes(bytes, info.clip.name, { view: 'player', subtune: a.subtune }); return; }
                if (kind === 'tracker') { root.querySelector('[data-work-tab="tracker"]')?.click(); ensureTracker()?.openBytes(bytes, info.clip.name, { view: 'editor' }); return; }
                root.querySelector('[data-work-tab="rb338"]')?.click();
                ensureRb338()?.openSong(bytes, info.clip.name);
            }, { signal });
        }

        // Retro Speech clip bar (plan 4): the text and language of the selected speech clip and its render state.
        // Typing stays a draft (spDraft) until it is committed (P12); a re-render restores the draft. flushSpeechText() is the one
        // place that commits it, and every action that reads or changes the project calls it first (L2).
        let spDraft = null, spCommitting = false, spPointer = false;
        window.addEventListener('pointerdown', () => { spPointer = true; }, { capture: true, signal });
        for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { spPointer = false; clipProgress.release(); }, { capture: true, signal });
        function cleanSpeechText(value) { let out = ''; const s = String(value || ''); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out += (c < 0x20 && c !== 0x0a) || c === 0x7f ? ' ' : s[i]; } return out.slice(0, M.SPEECH_TEXT_MAX || 2000); }
        // Text and language in one history step. `focus` ({ start, end }) keeps the caret in the field through the re-render.
        // A blocked window (mutate false) puts the previous draft back.
        function commitSpeechClip(trackId, clipId, text, lang, focus) {
            const old = spDraft, clean = cleanSpeechText(text);
            spDraft = focus ? { trackId, clipId, base: clean, text: clean, start: focus.start, end: focus.end, focused: true } : null;
            spCommitting = true;
            let ok = false;
            try {
                ok = mutate(p => {
                    const c = p.tracks.find(x => x.id === trackId && isSpeechTrack(x))?.clips.find(x => x.id === clipId);
                    if (c) c.speech = { text: clean, lang: lang === 'de' ? 'de' : 'en' };
                });
            } finally { spCommitting = false; }
            if (!ok) spDraft = old;
            return ok;
        }
        // The clip of a draft while its committed text is still the one the draft started from; null otherwise (undo, delete).
        function speechDraftClip(d) {
            const c = project().tracks.find(x => x.id === d.trackId && isSpeechTrack(x))?.clips.find(x => x.id === d.clipId);
            return c && (c.speech?.text || '') === d.base ? c : null;
        }
        function flushSpeechText() {
            // The Speech tab keeps its own typed text (D4); it commits first. `typed` is true when it committed something.
            const speech = env.speech();
            const typed = speech?.flush?.() === true;
            const d = spDraft;
            if (!d || d.text === d.base) return typed;
            const c = speechDraftClip(d);
            if (!c || cleanSpeechText(d.text) === (c.speech?.text || '')) { spDraft = null; return typed; }
            const input = find('[data-rs-cliptext]');
            const focus = d.focused && input && document.activeElement === input ? { start: input.selectionStart, end: input.selectionEnd } : null;
            return commitSpeechClip(d.trackId, d.clipId, d.text, c.speech?.lang === 'de' ? 'de' : 'en', focus) || typed;
        }
        function renderSpeechClip(info) {
            const h = info.host, t = info.track, c = info.clip; if (!h || !t || !c) return;
            const p = project(), timing = { tempo: p.tempo, ppq: p.ppq };
            const committed = c.speech?.text || '', lang = c.speech?.lang === 'de' ? 'de' : 'en';
            const state = speechState(t, c, timing), message = speechMessage(t, c, timing, state);
            let draft = null;
            if (spDraft) {
                if (spDraft.trackId === t.id && spDraft.clipId === c.id && spDraft.base === committed) draft = spDraft;
                else if (spDraft.text !== spDraft.base && speechDraftClip(spDraft)) later(flushSpeechText, 0); // typed text of another clip is kept and committed
                else spDraft = null;
            }
            const off = blocked() ? ' disabled' : '';
            h.innerHTML = '<label class="ss-rs-cliptext"><span>' + esc(tr('rs_clip_text')) + '</span><input type="text" maxlength="' + (M.SPEECH_TEXT_MAX || 2000) + '" data-rs-cliptext value="' + esc(draft ? draft.text : committed) + '" placeholder="' + esc(tr('rs_clip_placeholder')) + '" spellcheck="false" autocomplete="off"' + off + '></label>' +
                '<div class="ss-rs-lang" role="group" aria-label="' + esc(tr('rs_lang')) + '">' + ['en', 'de'].map(l => '<button type="button" data-rs-cliplang="' + l + '" aria-pressed="' + (l === lang) + '"' + off + '>' + esc(tr('rs_lang_' + l)) + '</button>').join('') + '</div>' +
                '<em class="ss-audio-state" data-rs-clipstate="' + state + '" role="status">' + esc(message) + '</em>';
            const input = h.querySelector('[data-rs-cliptext]');
            const keep = focused => { spDraft = { trackId: t.id, clipId: c.id, base: committed, text: input.value, start: input.selectionStart, end: input.selectionEnd, focused: focused ?? document.activeElement === input }; };
            // Flush now, or after the click that is under way: a re-render between mousedown and mouseup would lose that click.
            const release = () => {
                if (!spPointer) { flushSpeechText(); return; }
                const done = () => { window.removeEventListener('pointerup', done, true); window.removeEventListener('pointercancel', done, true); later(flushSpeechText, 0); };
                window.addEventListener('pointerup', done, { capture: true, signal });
                window.addEventListener('pointercancel', done, { capture: true, signal });
            };
            for (const type of ['input', 'keyup', 'select', 'focus']) input.addEventListener(type, () => keep(), { signal });
            input.addEventListener('change', () => { keep(); release(); }, { signal });
            input.addEventListener('blur', () => { if (!input.isConnected) return; keep(false); release(); }, { signal });
            input.addEventListener('keydown', e => {
                if (!((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's')) return;
                e.preventDefault(); keep(); flushSpeechText(); env.save(e.shiftKey);
            }, { signal });
            h.querySelectorAll('[data-rs-cliplang]').forEach(b => b.addEventListener('click', () => {
                if (b.dataset.rsCliplang === lang && input.value === committed) return;
                commitSpeechClip(t.id, c.id, input.value, b.dataset.rsCliplang);
            }, { signal }));
            if (draft?.focused && (!document.activeElement || document.activeElement === document.body)) {
                input.focus({ preventScroll: true });
                try { input.setSelectionRange(draft.start ?? input.value.length, draft.end ?? input.value.length); } catch (_) { /* no text selection */ }
            }
        }

        // Plan 5: "Open in Speech tab" in the Arrange clip bar of a speech clip.
        function speechClipOpen(info) {
            const h = info?.host;
            if (!h || h.querySelector('[data-rs-clip-open]')) return;
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.rsClipOpen = '';
            b.textContent = tr('rs_clip_open');
            if (!window.SynthStudioSpeech) b.disabled = true;
            b.addEventListener('click', () => { env.editor().select(info.trackId, info.clipId); env.panel('speech'); ensureSpeech()?.refresh?.(); }, { signal });
            h.appendChild(b);
        }

        // Gives back the render caches this window holds.
        function dispose() {
            rbRelease?.(); rbRelease = null; tkRelease?.(); tkRelease = null; sdRelease?.(); sdRelease = null; spRelease?.(); spRelease = null;
        }

        return {
            clipBuffer, speechClipBuffer, prepareClips, scheduleSpeechPrepare, waitForSpeech, speechProblem, sendToArrange,
            renderAudioClip, renderSpeechClip, speechClipOpen, flushSpeechText, committing: () => spCommitting, dispose
        };
    }

    window.SynthStudioClips = { create };
})();
