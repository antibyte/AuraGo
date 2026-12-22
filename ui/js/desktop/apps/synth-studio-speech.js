// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab (plan 5): target line, chip cards, text and presets, syllable strip, voice knobs,
// Speak / Stop / Export WAV, the demo song menu and the test keyboard. Parts: synth-studio-speech-voice.js, -strip.js, -keys.js,
// -songs.js (with speech-songs/*.js) and -demos.js. All of them are bundled as synth-studio-speech.bundle.js.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeech = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FREE_KEY = 'aurago:synth-studio:speech:free';
  const TEXT_MAX = 2000;
  const COMMIT_MS = 500;
  const PARSE_MS = 150;
  const TAP_MS = 300;
  // The preset list lives in synth-studio-speech-voice.js (the bundle part before this one); Node loads it with require.
  const PRESETS = (root.SynthStudioSpeechVoice || require('./synth-studio-speech-voice.js')).PRESETS;
  const FALLBACK_VOICE = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 };

  // The model's text rules (plan 0 4i): no code point 0x00-0x09, 0x0B-0x1F or 0x7F, at most 2000 UTF-16 units.
  // A tab becomes a space. CR is dropped, so pasted CRLF keeps its line breaks.
  function sanitizeText(value) {
    const s = String(value ?? '');
    let out = '';
    for (let i = 0; i < s.length && out.length < TEXT_MAX; i++) {
      const c = s.charCodeAt(i);
      if (c === 9) out += ' ';
      else if (c === 10 || (c >= 32 && c !== 127)) out += s[i];
    }
    const last = out.charCodeAt(out.length - 1);
    return last >= 0xd800 && last <= 0xdbff ? out.slice(0, -1) : out;
  }

  function storage() {
    try { return root.localStorage || null; } catch (_) { return null; }
  }

  function voiceOf(voice) {
    const V = root.SynthStudioSpeechVoice;
    return V ? V.normalizeVoice(voice) : Object.assign({}, FALLBACK_VOICE);
  }

  // The free text and its voice: { text, lang, voice } in localStorage under FREE_KEY.
  function readFree(store) {
    const s = store === undefined ? storage() : store;
    const base = { text: PRESETS[0].text, lang: PRESETS[0].lang, voice: voiceOf(null) };
    let raw = null;
    try { raw = s ? JSON.parse(s.getItem(FREE_KEY) || 'null') : null; } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object') return base;
    return { text: typeof raw.text === 'string' ? sanitizeText(raw.text) : base.text, lang: raw.lang === 'de' ? 'de' : 'en', voice: voiceOf(raw.voice) };
  }

  function writeFree(free, store) {
    const s = store === undefined ? storage() : store;
    try { if (s) s.setItem(FREE_KEY, JSON.stringify({ text: free.text, lang: free.lang, voice: free.voice })); } catch (_) { /* private mode */ }
  }

  function slug(text) {
    const words = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 4);
    return words.length ? words.join('-').slice(0, 32) : 'speech';
  }

  // create(section, o): o is the ViewContext of plan 0 4k.
  function create(section, o) {
    const V = root.SynthStudioSpeechVoice, S = root.SynthStudioSpeechStrip, K = root.SynthStudioSpeechKeys, D = root.SynthStudioSpeechDemos;
    const doc = section.ownerDocument;
    const win = doc.defaultView || root;
    const tr = (key, params) => o.tr(key, params);
    const esc = o.esc;
    const host = () => root.SynthStudioSpeechHost || null;
    const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
    const livePrefix = String(o.windowId || '') + '|panel:';
    const life = new AbortController();
    const sig = life.signal;
    let active = false, disposed = false, booting = false, engineOk = false, owning = false, exporting = false;
    let free = readFree();
    let chipsAvail = null;
    let parsed = null, parsedKey = '', parseSeq = 0, parseTimer = 0;
    let pending = null, commitTimer = 0;
    let speakCtl = null, speakHandle = null, speakTimer = 0;
    let editing = -1, focusUnit = -1, knobBusy = '', editTarget = '';
    let pressed = false, stripDirty = false, demoBusy = false, demos = null;
    const held = new Map();
    const downCount = new Map();
    const pointers = new Map();
    const taps = new Set();
    const keyOf = src => JSON.stringify([src.text, src.lang]);
    const blocked = () => typeof o.blocked === 'function' && !!o.blocked();
    // C2: two Synth Studio windows share one page and no storage event reaches them: re-read, change one field, write.
    function saveFree(patch) {
      free = Object.assign(readFree(), patch);
      writeFree(free);
    }
    // C7: mute, solo and volume are those of the moment the sound starts, not those of the moment the text was read.
    const trackNow = t => ((t && typeof o.project === 'function' && o.project().tracks.find(x => x.id === t.id)) || t);
    const speakable = text => /[\p{L}\p{N}]/u.test(String(text || ''));

    section.innerHTML = markup();
    section.setAttribute('data-kit', '');
    const panel = section.querySelector('.ss-rs');
    const q = sel => panel.querySelector(sel);
    const targetText = q('[data-rs-target-text]'), newBtn = q('[data-rs-new-track]'), statusEl = q('[data-rs-status]');
    const chipsEl = q('[data-rs-chips]'), textEl = q('[data-rs-text]'), presetsEl = q('[data-rs-presets]');
    const stripEl = q('[data-rs-strip]'), phonesBox = q('[data-rs-phones-editor]'), phonesLabel = q('[data-rs-phones-label]');
    const phonesInput = q('[data-rs-phones]'), phonesError = q('[data-rs-phones-error]');
    const speakBtn = q('[data-rs-speak]'), exportBtn = q('[data-rs-export]'), keysEl = q('[data-rs-keys]');
    const demosBtn = q('[data-rs-demos]'), demosMenu = q('[data-rs-demo-menu]');
    const chipName = q('[data-rs-chipname]'), docName = q('[data-rs-doc]'), docState = q('[data-rs-docstate]'), saveLed = q('[data-rs-saveled]');
    // The frame's save lamp is the one place that knows whether the project is saved; the bar mirrors it.
    const frameLed = o.root && typeof o.root.querySelector === 'function' ? o.root.querySelector('[data-dirty-dot]') : null;

    // Transport and display lie in the console, everything else of the device in one bar, the work plates below.
    // .ss-rs is not positioned: the console and the File menu are placed against the app.
    function markup() {
      const voice = free.voice;
      const presets = PRESETS.map(p => '<option value="' + esc(p.id) + '">' + esc(tr('rs_preset_' + p.id.replace(/-/g, '_'))) + '</option>').join('');
      const ic = (name, size) => (root.SynthStudioIcons ? root.SynthStudioIcons.svg(name, size || 16) : '');
      const item = (hook, symbol, text) => '<button type="button" role="menuitem" ' + hook + '>' + ic(symbol) + '<span>' + esc(tr(text)) + '</span></button>';
      const transport = '<div class="ss-dev-console ss-rs-console">'
        + '<div class="ss-rs-tbtns">'
        + '<button type="button" class="ss-key is-primary ss-rs-btn ss-rs-speak" data-rs-speak aria-pressed="false" disabled>' + ic('play', 20) + '<span>' + esc(tr('rs_speak')) + '</span></button>'
        + '<button type="button" class="ss-key ss-rs-btn ss-rs-stop" data-rs-stop title="' + esc(tr('rs_stop')) + '" aria-label="' + esc(tr('rs_stop')) + '">' + ic('stop', 20) + '</button></div>'
        + '<div class="ss-display ss-glass ss-rs-display">'
        + '<header class="ss-rs-target"><span class="ss-lcd-cell ss-rs-cell is-target"><span class="ss-lcd-cap">' + esc(tr('rs_lcd_target')) + '</span><span class="ss-rs-target-text" data-rs-target-text></span></span>'
        + '<span class="ss-lcd-cell ss-rs-cell is-state"><span class="ss-lcd-cap">' + esc(tr('rs_lcd_state')) + '</span><span class="ss-rs-stateline"><i class="ss-led ss-rs-lamp" aria-hidden="true"></i>'
        + '<span class="ss-rs-status" data-rs-status role="status" aria-live="polite"></span><span class="ss-rs-idle">' + esc(tr('rs_ready')) + '</span></span></span></header></div></div>';
      const bar = '<div class="ss-dev-bar ss-rs-bar" role="toolbar" aria-label="' + esc(tr('rs_instrument')) + '">'
        + '<span class="ss-rs-name"><b>' + esc(tr('rs_instrument')) + '</b><small data-rs-chipname></small></span>'
        + '<button type="button" class="ss-key is-small ss-rs-filekey" data-rs-file>' + ic('file') + '<span>' + esc(tr('rb_file')) + '</span>' + ic('chevron-down', 12) + '</button>'
        + '<button type="button" class="ss-key is-small is-icon ss-rs-savekey" data-rs-save="save" title="' + esc(tr('save')) + '" aria-label="' + esc(tr('save')) + '">' + ic('save') + '<i class="ss-led ss-rs-saveled" data-rs-saveled aria-hidden="true"></i></button>'
        + '<span class="ss-rs-doc"><output class="ss-rs-docname" data-rs-doc></output><output class="ss-rs-docstate" data-rs-docstate></output></span>'
        + '<button type="button" class="ss-key is-small ss-rs-demos" data-rs-demos aria-haspopup="menu" aria-expanded="false">' + ic('play') + '<span>' + esc(tr('rs_demos')) + '</span></button>'
        + '<button type="button" class="ss-key is-small is-primary ss-rs-send" data-rs-new-track title="' + esc(tr('rs_new_track')) + '">' + ic('send') + '<span>' + esc(tr('rb_send_arrange')) + '</span></button></div>';
      const fileMenu = '<div class="ss-menu ss-rs-filemenu" role="menu" data-rs-filemenu aria-label="' + esc(tr('rb_file')) + '" hidden>'
        + item('data-rs-save="save"', 'save', 'save') + item('data-rs-save="as"', 'saveas', 'save_as') + '<hr>'
        + item('data-rs-export disabled', 'export', 'rs_export_wav') + '</div>';
      const text = '<section class="ss-plate is-rack ss-rs-textplate"><div class="ss-plate-head ss-rs-head"><h3 class="ss-rs-label">' + esc(tr('rs_text')) + '</h3>'
        + '<div class="ss-rs-text-side"><div class="ss-seg ss-rs-lang" role="group" aria-label="' + esc(tr('rs_lang')) + '">'
        + '<button type="button" data-rs-lang="en" aria-pressed="false">' + esc(tr('rs_lang_en')) + '</button>'
        + '<button type="button" data-rs-lang="de" aria-pressed="false">' + esc(tr('rs_lang_de')) + '</button></div>'
        + '<select class="ss-field" data-rs-presets aria-label="' + esc(tr('rs_presets')) + '"><option value="">' + esc(tr('rs_presets')) + '</option>' + presets + '</select></div></div>'
        + '<div class="ss-rs-text ss-glass"><textarea data-rs-text maxlength="' + TEXT_MAX + '" rows="3" spellcheck="false" aria-label="' + esc(tr('rs_text')) + '" placeholder="' + esc(tr('rs_text_placeholder')) + '"></textarea></div>'
        + '<div class="ss-rs-strip-wrap"><h3 class="ss-rs-label">' + esc(tr('rs_strip')) + '</h3>'
        + '<div class="ss-rs-strip ss-glass" data-rs-strip role="group" aria-label="' + esc(tr('rs_strip')) + '"></div>'
        // the editor has its place reserved: opening it moves nothing
        + '<div class="ss-rs-phones-slot"><div class="ss-rs-phones" data-rs-phones-editor hidden><span class="ss-rs-label" data-rs-phones-label></span>'
        + '<input type="text" class="ss-field" data-rs-phones spellcheck="false" autocomplete="off">'
        + '<button type="button" class="ss-key is-small ss-rs-btn" data-rs-phones-save>' + esc(tr('rs_phones_save')) + '</button>'
        + '<button type="button" class="ss-key is-small ss-rs-btn" data-rs-phones-cancel>' + esc(tr('rs_phones_cancel')) + '</button>'
        + '<span class="ss-rs-phones-error" data-rs-phones-error role="alert"></span></div>'
        + '<p class="ss-rs-phones-hint">' + esc(tr('rs_strip_hint')) + '</p></div></div></section>';
      return '<div class="ss-rs" data-rs-state="loading" data-rs-chip="' + esc(voice.chip) + '" data-rs-target="free" data-rs-peak="0">'
        + transport + bar + fileMenu
        + '<div class="ss-rs-stage"><div class="ss-rs-body">'
        + '<div class="ss-rs-chips" role="group" aria-label="' + esc(tr('rs_chip_pick')) + '" data-rs-chips>' + V.chipCards(esc, tr, voice.chip, null) + '</div>'
        + text
        + '<section class="ss-plate is-rack ss-rs-knobs">' + V.knobsMarkup(esc, tr, voice) + '</section>'
        + '<section class="ss-rs-keys-wrap"><h3 class="ss-rs-label">' + esc(tr('rs_keys')) + '</h3><div class="ss-piano"><i class="ss-piano-felt" aria-hidden="true"></i>' + K.keyboardMarkup(esc, tr) + '</div></section>'
        + '<div class="ss-menu ss-rs-menu" role="menu" data-rs-demo-menu aria-label="' + esc(tr('rs_demos')) + '" hidden></div>'
        + '</div></div></div>';
    }

    // Clip mode: the selection is a clip on a speech track. Otherwise the tab edits the free text.
    function target() {
      const p = typeof o.project === 'function' ? o.project() : null;
      const sel = (typeof o.selection === 'function' && o.selection()) || {};
      const t = p && Array.isArray(p.tracks) ? p.tracks.find(x => x.id === sel.trackId) : null;
      const c = t && t.instrument === 'speech' ? t.clips.find(x => x.id === sel.clipId) : null;
      return c ? { mode: 'clip', track: t, clip: c } : { mode: 'free', track: null, clip: null };
    }

    function textOf(tg) {
      if (tg.mode !== 'clip') return { text: free.text, lang: free.lang };
      const lang = tg.clip.speech && tg.clip.speech.lang === 'de' ? 'de' : 'en';
      if (pending && pending.clipId === tg.clip.id) return { text: pending.text, lang };
      return { text: tg.clip.speech ? String(tg.clip.speech.text || '') : '', lang };
    }

    function voiceFor(tg) {
      return tg.mode === 'clip' ? V.normalizeVoice(tg.track.speech) : free.voice;
    }

    // 'rendering' is the wait for the Worker: it shows no text, because a muted track never speaks (no handle).
    // Only a real playing handle says 'speaking'.
    function setState(state) {
      panel.dataset.rsState = state;
      speakBtn.setAttribute('aria-pressed', String(state === 'speaking' || state === 'rendering'));
      statusEl.textContent = state === 'loading' ? tr('rs_loading')
        : state === 'error' ? tr('rs_engine_failed')
          : state === 'rendering' ? tr('rs_clip_rendering')
            : state === 'speaking' ? tr('rs_speaking') : '';
    }

    // ---- project edits ----
    function clipExists(trackId, clipId) {
      const p = typeof o.project === 'function' ? o.project() : null;
      const t = p && p.tracks.find(x => x.id === trackId);
      return !!t && t.clips.some(c => c.id === clipId);
    }

    function commitClip(trackId, clipId, edit) {
      if (!clipExists(trackId, clipId)) return false;
      return o.mutate(next => {
        const nt = next.tracks.find(x => x.id === trackId);
        const nc = nt && nt.clips.find(x => x.id === clipId);
        if (nc) edit(nc, nt);
      }) !== false;
    }

    // Text bursts commit 500 ms after the last keystroke and on blur: one undo step per burst.
    // Returns true only when typed text was committed now (the app's flushSpeechText passes this on).
    // `pending` is cleared before o.mutate runs, so the flush that mutate makes itself finds nothing.
    function flushText() {
      clearTimeout(commitTimer);
      commitTimer = 0;
      const p = pending;
      pending = null;
      if (!p) return false;
      if (commitClip(p.trackId, p.clipId, c => { c.speech = { text: p.text, lang: c.speech && c.speech.lang === 'de' ? 'de' : 'en' }; })) return true;
      // C3: the app refused (recording, export, stage take, loading) but the clip is still there: the typed text stays and is tried again.
      if (!disposed && clipExists(p.trackId, p.clipId)) { pending = p; commitTimer = setTimeout(flushText, COMMIT_MS); }
      return false;
    }

    function onText(raw) {
      const value = sanitizeText(raw);
      if (value !== raw) {
        const at = Math.min(textEl.selectionStart || 0, value.length);
        textEl.value = value;
        try { textEl.setSelectionRange(at, at); } catch (_) { /* not focused */ }
      }
      const tg = target();
      if (tg.mode === 'clip') {
        if (readonly()) return;
        pending = { trackId: tg.track.id, clipId: tg.clip.id, text: value };
        clearTimeout(commitTimer);
        commitTimer = setTimeout(flushText, COMMIT_MS);
      } else {
        saveFree({ text: value });
      }
      scheduleParse();
      if (speakable(value) === speakBtn.disabled) refresh(); // C8: Speak and Export follow "has letters"
    }

    // Presets, the en/de switch and the phonemes editor commit at once. Returns false when the project refused the edit.
    function setTextLang(text, lang) {
      const tg = target(), language = lang === 'de' ? 'de' : 'en';
      const value = text === undefined ? (tg.mode === 'clip' ? textOf(tg).text : undefined) : sanitizeText(text);
      if (tg.mode === 'clip') {
        const keep = pending;
        clearTimeout(commitTimer);
        commitTimer = 0;
        pending = null;
        if (!commitClip(tg.track.id, tg.clip.id, c => { c.speech = { text: value, lang: language }; })) {
          if (keep && clipExists(keep.trackId, keep.clipId)) { pending = keep; commitTimer = setTimeout(flushText, COMMIT_MS); }
          return false;
        }
      } else {
        saveFree(value === undefined ? { lang: language } : { text: value, lang: language });
      }
      textEl.value = textOf(target()).text;
      refresh();
      runParse();
      return true;
    }

    // The chip and the knobs: track.speech in clip mode, the free voice otherwise.
    function setVoice(patch) {
      const tg = target();
      if (tg.mode === 'clip') {
        const next = V.normalizeVoice(Object.assign({}, tg.track.speech, patch)), trackId = tg.track.id;
        o.mutate(p => { const t = p.tracks.find(x => x.id === trackId); if (t && t.instrument === 'speech') t.speech = next; });
      } else {
        saveFree({ voice: V.normalizeVoice(Object.assign({}, readFree().voice, patch)) });
      }
      refresh();
    }

    function onKnobInput(input) {
      const key = input.dataset.rsKnob;
      knobBusy = key;
      const out = panel.querySelector('[data-rs-knob-value="' + key + '"]');
      if (out) out.textContent = V.format(key, Number(input.value));
      if (target().mode === 'free') free.voice = V.normalizeVoice(Object.assign({}, free.voice, { [key]: Number(input.value) }));
    }

    function onKnobChange(input) {
      const key = input.dataset.rsKnob;
      knobBusy = '';
      setVoice({ [key]: Number(input.value) });
    }

    // ---- view ----
    // refresh() only changes attributes, text and values. It never replaces a button, so a click that is under way survives it.
    function refresh() {
      if (disposed || !active) return;
      const tg = target();
      const own = !!pending && tg.mode === 'clip' && tg.clip.id === pending.clipId;
      if (pending && !own) queueMicrotask(() => { if (!disposed) flushText(); });
      if (editing >= 0 && editTarget !== (tg.mode === 'clip' ? tg.track.id + '/' + tg.clip.id : 'free')) closePhones(false);
      const src = textOf(tg), voice = voiceFor(tg), locked = tg.mode === 'clip' && (readonly() || blocked());
      const chipOff = !!chipsAvail && chipsAvail[voice.chip] === false, ready = engineOk && !chipOff;
      panel.dataset.rsTarget = tg.mode;
      panel.dataset.rsChip = voice.chip;
      if (chipName) chipName.textContent = tr('rs_chip_' + voice.chip);
      showDocument();
      targetText.textContent = tg.mode === 'clip' ? tr('rs_target_clip', { track: tg.track.name, clip: tg.clip.name }) : tr('rs_target_free');
      newBtn.disabled = typeof o.newSpeechTrack !== 'function' || readonly() || blocked();
      chipsEl.querySelectorAll('[data-rs-chip-card]').forEach(b => {
        const id = b.dataset.rsChipCard, on = id === voice.chip, ok = !chipsAvail || chipsAvail[id] !== false;
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('is-on', on);
        b.disabled = !ok || locked;
        if (ok) b.removeAttribute('title');
        else b.title = tr('rs_chip_unavailable', { chip: tr('rs_chip_' + id) });
      });
      // A focused text area keeps what is being typed (pending); otherwise it follows the project, also after an undo.
      if (textEl.value !== src.text && (doc.activeElement !== textEl || !own)) textEl.value = src.text;
      textEl.readOnly = locked;
      panel.querySelectorAll('[data-rs-lang]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.rsLang === src.lang));
        b.disabled = locked;
      });
      panel.querySelectorAll('[data-rs-knob]').forEach(input => {
        const key = input.dataset.rsKnob;
        input.disabled = locked;
        if (key === knobBusy || doc.activeElement === input) return;
        if (Number(input.value) !== voice[key]) input.value = String(voice[key]);
        const out = panel.querySelector('[data-rs-knob-value="' + key + '"]');
        if (out) out.textContent = V.format(key, voice[key]);
      });
      if (root.SynthStudioControls && typeof root.SynthStudioControls.sync === 'function') root.SynthStudioControls.sync(panel);
      speakBtn.disabled = !ready || !speakable(src.text);
      if (chipOff) speakBtn.title = tr('rs_chip_unavailable', { chip: tr('rs_chip_' + voice.chip) });
      else speakBtn.removeAttribute('title');
      demosBtn.disabled = readonly() || demoBusy || typeof o.replaceProject !== 'function' || !songs().length;
      if (demosBtn.disabled && demos) demos.close(false);
      exportBtn.disabled = !ready || exporting || !speakable(src.text);
      keysEl.querySelectorAll('[data-rs-key]').forEach(b => { b.disabled = !ready; });
      if (keyOf(src) !== parsedKey) scheduleParse();
      else markCaret();
    }

    function showDocument() {
      const p = typeof o.project === 'function' ? o.project() : null;
      if (docName) docName.textContent = docName.title = (p && p.name) || '';
      const dirty = !!frameLed && frameLed.classList.contains('is-dirty'), saved = !!frameLed && frameLed.classList.contains('is-saved');
      if (docState) docState.textContent = dirty ? tr('unsaved') : saved ? tr('saved') : tr('local_draft');
      if (saveLed) { saveLed.classList.add('is-lit'); saveLed.dataset.tone = dirty ? 'amber' : ''; }
    }

    // ---- strip ----
    function scheduleParse() {
      clearTimeout(parseTimer);
      parseTimer = setTimeout(runParse, PARSE_MS);
    }

    function runParse() {
      clearTimeout(parseTimer);
      parseTimer = 0;
      const H = host();
      if (!H || typeof H.parse !== 'function' || disposed) return;
      const src = textOf(target()), key = keyOf(src), seq = ++parseSeq;
      Promise.resolve().then(() => H.parse(src.text, src.lang)).then(res => {
        if (seq !== parseSeq || disposed) return;
        if (key !== parsedKey && editing >= 0) closePhones(false);
        parsed = res || null;
        parsedKey = key;
        renderStrip();
      }, () => {
        if (seq !== parseSeq || disposed) return;
        if (editing >= 0) closePhones(false);
        parsed = null;
        parsedKey = key;
        renderStrip();
      });
    }

    // The strip is the one place whose buttons are replaced. While a pointer is pressed in the panel the rebuild waits
    // for pointerup or pointercancel: a rebuild between mousedown and mouseup would lose the click (D6).
    function renderStrip() {
      if (pressed) { stripDirty = true; return; }
      stripDirty = false;
      stripEl.innerHTML = parsed ? S.markup(parsed, esc, tr) : '';
      if (focusUnit >= 0) {
        const b = stripEl.querySelector('[data-rs-unit="' + focusUnit + '"]');
        focusUnit = -1;
        if (b) b.focus();
      }
      markCaret();
    }

    // The pointer is up: the click has been dispatched when this timer runs.
    function pointerDone() {
      if (!pressed) return;
      pressed = false;
      if (stripDirty) setTimeout(() => { if (!disposed && stripDirty) renderStrip(); }, 0);
    }

    // The unit under the text caret is outlined in the strip.
    function markCaret() {
      const units = parsed && Array.isArray(parsed.units) ? parsed.units : [];
      const src = textOf(target());
      const i = doc.activeElement === textEl && parsedKey === keyOf(src) ? S.unitAt(units, textEl.selectionStart) : -1;
      stripEl.querySelectorAll('.ss-rs-unit.is-caret').forEach(b => b.classList.remove('is-caret'));
      const b = i >= 0 ? stripEl.querySelector('[data-rs-unit="' + i + '"]') : null;
      if (b) b.classList.add('is-caret');
    }

    function currentUnit(i) {
      const src = textOf(target());
      return parsed && parsedKey === keyOf(src) && Array.isArray(parsed.units) ? parsed.units[i] || null : null;
    }

    function openPhones(i) {
      const u = currentUnit(i);
      if (!u) { runParse(); return; }
      if (target().mode === 'clip' && readonly()) return;
      const src = textOf(target()), tg = target();
      editing = i;
      editTarget = tg.mode === 'clip' ? tg.track.id + '/' + tg.clip.id : 'free';
      const label = tr('rs_strip_edit', { word: u.text });
      phonesLabel.textContent = label;
      phonesInput.setAttribute('aria-label', label);
      phonesInput.value = S.phonesText(u);
      phonesInput.maxLength = Math.max(1, TEXT_MAX - (src.text.length - (u.end - u.start)) - 2);
      phonesInput.removeAttribute('aria-invalid');
      phonesError.textContent = '';
      phonesBox.hidden = false;
      phonesInput.focus();
      phonesInput.select();
    }

    function closePhones(refocus) {
      const i = editing;
      editing = -1;
      phonesBox.hidden = true;
      phonesError.textContent = '';
      phonesInput.removeAttribute('aria-invalid');
      if (refocus && i >= 0) {
        const b = stripEl.querySelector('[data-rs-unit="' + i + '"]');
        if (b) b.focus();
      }
    }

    // Saving writes an inline [ ... ] group into the text in place of the unit (spec 10, item 4).
    function savePhones() {
      if (editing < 0) { closePhones(false); return; }
      const raw = phonesInput.value;
      if (!raw.trim()) { closePhones(true); return; }
      const u = currentUnit(editing);
      if (!u) { closePhones(false); runParse(); return; }
      const T = root.SynthStudioSpeechText;
      const check = S.validatePhones(raw, T && typeof T.isPhone === 'function' ? s => T.isPhone(s) : null);
      if (!check.ok) {
        phonesInput.setAttribute('aria-invalid', 'true');
        phonesError.textContent = tr('rs_phone_error', { phone: check.bad.join(' ') });
        return;
      }
      const src = textOf(target());
      const next = S.replaceUnit(src.text, u, check.phones);
      if (next == null) { phonesInput.setAttribute('aria-invalid', 'true'); return; }
      focusUnit = editing;
      if (!setTextLang(next, src.lang)) { focusUnit = -1; return; }
      closePhones(false);
    }

    // ---- Speak, Stop and Export ----
    // The tab stops everything else once, when it starts to make sound (plan 0 4k, beforePlay).
    function claim() {
      if (owning) return;
      if (typeof o.beforePlay === 'function') o.beforePlay();
      owning = true;
    }

    function stopSpeak() {
      if (speakCtl) { speakCtl.abort(); speakCtl = null; }
      if (speakHandle) { try { speakHandle.stop(0.01); } catch (_) { /* ended */ } speakHandle = null; }
      clearTimeout(speakTimer);
      speakTimer = 0;
    }

    function toggleSpeak() {
      if (speakCtl || speakHandle) {
        stopSpeak();
        if (engineOk) setState('idle');
        return;
      }
      if (!speakBtn.disabled || !engineOk) speakNow();
    }

    async function speakNow() {
      const H = host();
      if (!engineOk || !H || typeof H.speak !== 'function') { o.notice(tr('rs_engine_failed')); return; }
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg), track = tg.mode === 'clip' ? tg.track : null;
      claim();
      const unlocking = Promise.resolve(o.audio.unlock());
      const ctl = new AbortController();
      speakCtl = ctl;
      setState('rendering');
      try {
        await unlocking;
        const out = await H.speak(src.text, src.lang, voice, { signal: ctl.signal });
        if (ctl !== speakCtl || disposed) return;
        speakCtl = null;
        panel.dataset.rsPeak = (Number(out.peak) || 0).toFixed(3);
        const buffer = H.audioBufferOf(out.samples);
        const handle = o.audio.playBuffer(trackNow(track), buffer);
        // No handle: the track is muted or not soloed. Nothing plays, so the tab does not say "speaking".
        if (!handle) { setState('idle'); return; }
        speakHandle = handle;
        setState('speaking');
        speakTimer = setTimeout(() => {
          if (speakHandle !== handle) return;
          speakHandle = null;
          if (!disposed) setState('idle');
        }, Math.ceil(buffer.duration * 1000) + 60);
      } catch (err) {
        if (ctl !== speakCtl) return;
        speakCtl = null;
        if (disposed || (err && err.name === 'AbortError')) return;
        setState(engineOk ? 'idle' : 'error');
        o.notice(tr(err && err.code === 'too_long' ? 'rs_clip_too_long' : 'rs_speak_failed'));
      }
    }

    // Export WAV: the spoken text as 44.1 kHz 16-bit mono (spec 10, item 6).
    function exportWav() {
      const H = host();
      if (exportBtn.disabled || !engineOk || !H || typeof H.speak !== 'function' || exporting) return;
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg);
      exporting = true;
      exportBtn.disabled = true;
      Promise.resolve().then(() => H.speak(src.text, src.lang, voice, { signal: sig })).then(out => {
        if (disposed) return;
        const bytes = H.encodeWavMono(out.samples, out.rate);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })), a = doc.createElement('a');
        a.href = url;
        a.download = 'retro-speech-' + slug(src.text) + '.wav';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        o.notice(tr('rs_exported'));
      }, err => {
        if (disposed || (err && err.name === 'AbortError')) return;
        o.notice(tr(err && err.code === 'too_long' ? 'rs_clip_too_long' : 'rs_speak_failed'));
      }).finally(() => {
        exporting = false;
        if (!disposed) refresh();
      });
    }

    // ---- demo songs (SynthStudioSpeechSongs) ----
    function songs() {
      const S2 = root.SynthStudioSpeechSongs;
      try { return S2 && typeof S2.list === 'function' ? S2.list() : []; } catch (_) { return []; }
    }

    // Loading is done by the demos part (the same way as the header's demo action); cancelling or a failed song puts the focus back (C11).
    async function loadDemo(id) {
      if (demoBusy || disposed || readonly() || !D || typeof o.replaceProject !== 'function') return;
      demoBusy = true;
      demosBtn.disabled = true;
      let loaded = false;
      try {
        loaded = await D.load({ id, songs: root.SynthStudioSpeechSongs, before: () => { flushText(); stop(); }, replaceProject: o.replaceProject, showArrange: o.showArrange, play: o.play, notice: o.notice, tr, alive: () => !disposed });
      } finally {
        demoBusy = false;
        if (!disposed) { refresh(); if (!loaded) demosBtn.focus(); }
      }
    }

    // ---- test keyboard (live notes through the page-wide live engine) ----
    function markKey(pitch, on) {
      const n = Math.max(0, (downCount.get(pitch) || 0) + (on ? 1 : -1));
      if (n) downCount.set(pitch, n);
      else downCount.delete(pitch);
      const b = keysEl.querySelector('[data-rs-key="' + pitch + '"]');
      if (b) b.classList.toggle('is-down', n > 0);
    }

    function keyOn(id, pitch) {
      const H = host();
      if (!active || disposed || !engineOk || !H || typeof H.live !== 'function' || held.has(id) || (chipsAvail && chipsAvail[voiceFor(target()).chip] === false)) return;
      claim();
      Promise.resolve(o.audio.unlock()).catch(() => {});
      const tg = target(), src = textOf(tg), voice = voiceFor(tg), track = tg.mode === 'clip' ? tg.track : null;
      let release = null;
      try {
        release = H.live().noteOn({ key: livePrefix + id, voice, pitch, velocity: 0.8, text: src.text, lang: src.lang, play: (buffer, opts) => o.audio.playBuffer(trackNow(track), buffer, opts) });
      } catch (_) { release = null; }
      held.set(id, { release, pitch });
      markKey(pitch, true);
    }

    function keyOff(id) {
      const h = held.get(id);
      if (!h) return;
      held.delete(id);
      try { if (typeof h.release === 'function') h.release(); } catch (_) { /* ended */ }
      markKey(h.pitch, false);
    }

    function releaseAll() {
      for (const id of [...held.keys()]) keyOff(id);
      pointers.clear();
    }

    // A key activated from the keyboard (Enter or Space on a focused key) sings for 300 ms.
    function tap(pitch) {
      const id = 'tap:' + pitch + ':' + Date.now();
      keyOn(id, pitch);
      const timer = setTimeout(() => { taps.delete(timer); keyOff(id); }, TAP_MS);
      taps.add(timer);
    }

    function newTrack() {
      if (typeof o.newSpeechTrack !== 'function' || readonly()) return;
      flushText();
      const tg = target(), src = textOf(tg), voice = voiceFor(tg);
      newBtn.disabled = true;
      Promise.resolve(o.newSpeechTrack({ chip: voice.chip, text: src.text, lang: src.lang })).catch(() => null).then(() => { if (!disposed) refresh(); });
    }

    // ---- public ----
    function stop() {
      stopSpeak();
      for (const timer of taps) clearTimeout(timer);
      taps.clear();
      releaseAll();
      if (owning) {
        const H = host();
        try { if (H && typeof H.live === 'function') H.live().allOff(livePrefix); } catch (_) { /* engine gone */ }
      }
      owning = false;
      if (engineOk && !disposed) setState('idle');
    }

    // The text live notes walk through (spec 9.3). With a track id (C4: a live note of that speech track) only the clip shown in
    // this tab on that track counts, with its typed text; null otherwise, so that the app looks at the clips of the track.
    function liveSource(trackId) {
      const tg = target();
      if (trackId === undefined) return textOf(tg);
      return tg.mode === 'clip' && tg.track.id === trackId ? textOf(tg) : null;
    }

    function chipMissing() {
      return !!chipsAvail && V.CHIPS.some(id => chipsAvail[id] === false);
    }

    // A failed start is not final (D3): boot() runs again on every activate(true) while the engine is not ready or a chip is
    // missing, but never while a boot is running. A retry for a missing chip keeps the tab usable (no 'loading' state).
    function boot() {
      if (booting || (engineOk && !chipMissing())) return;
      const H = host();
      if (!H || typeof H.ready !== 'function') { engineOk = false; setState('error'); refresh(); return; }
      booting = true;
      if (!engineOk) setState('loading');
      const settled = ok => {
        booting = false;
        // C6: a failed retry keeps an engine that worked before; only the missing chip stays missing.
        if (!ok && engineOk) { refresh(); return; }
        engineOk = ok;
        if (ok) panel.setAttribute('data-rs-ready', '');
        else panel.removeAttribute('data-rs-ready');
        if (!ok) setState('error');
        else if (panel.dataset.rsState === 'loading' || panel.dataset.rsState === 'error') setState('idle');
        refresh();
      };
      Promise.resolve().then(() => H.ready()).then(status => {
        if (disposed) { booting = false; return; }
        const ok = !!status && status.state === 'ready';
        if (ok || !engineOk) chipsAvail = status && status.chips ? status.chips : null;
        settled(ok);
      }, () => {
        if (disposed) { booting = false; return; }
        settled(false);
      });
    }

    // D7: the first live note must not wait for the live Worker. Errors are ignored; a note starts it again.
    function warmLive() {
      const H = host();
      try { if (H && typeof H.warmLive === 'function') Promise.resolve(H.warmLive()).catch(() => {}); } catch (_) { /* the Worker starts with the first note */ }
    }

    function activate(on) {
      if (disposed) return;
      active = !!on;
      if (active) { free = readFree(); warmLive(); boot(); refresh(); return; }
      stop();
      if (demos) demos.close(false);
      closePhones(false);
      flushText();
    }

    function dispose() {
      if (disposed) return;
      stop();
      flushText();
      disposed = true;
      active = false;
      clearTimeout(parseTimer);
      clearTimeout(commitTimer);
      clearTimeout(speakTimer);
      life.abort();
      section.innerHTML = '';
    }

    // Ctrl/Cmd+S in the tab (D5): the global handler leaves the keyboard to the tab, so the tab commits the typed text and saves.
    function saveKey(e) {
      e.preventDefault();
      flushText();
      if (typeof o.save === 'function') Promise.resolve(o.save(!!e.shiftKey)).catch(() => {});
    }

    // ---- events ----
    section.addEventListener('click', e => {
      const b = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!b || !panel.contains(b) || b.disabled) return;
      if (b.hasAttribute('data-rs-new-track')) { newTrack(); return; }
      if (b.dataset.rsChipCard) { setVoice({ chip: b.dataset.rsChipCard }); return; }
      if (b.dataset.rsLang) {
        const src = textOf(target());
        if (src.lang !== b.dataset.rsLang) setTextLang(undefined, b.dataset.rsLang);
        return;
      }
      if (b.dataset.rsUnit !== undefined) { openPhones(Number(b.dataset.rsUnit)); return; }
      if (b.hasAttribute('data-rs-phones-save')) { savePhones(); return; }
      if (b.hasAttribute('data-rs-phones-cancel')) { closePhones(true); return; }
      if (b.hasAttribute('data-rs-speak')) { toggleSpeak(); return; }
      if (b.hasAttribute('data-rs-stop')) { stop(); return; }
      if (b.hasAttribute('data-rs-export')) { exportWav(); return; }
      if (b.dataset.rsSave) {
        flushText();
        if (typeof o.save === 'function') Promise.resolve(o.save(b.dataset.rsSave === 'as')).catch(() => {});
        return;
      }
      if (b.dataset.rsKey !== undefined && e.detail === 0) tap(Number(b.dataset.rsKey));
    }, { signal: sig });

    section.addEventListener('input', e => {
      const t = e.target;
      if (t === textEl) { onText(t.value); return; }
      if (t.matches && t.matches('[data-rs-knob]')) { onKnobInput(t); return; }
      if (t === phonesInput && phonesInput.hasAttribute('aria-invalid')) {
        phonesInput.removeAttribute('aria-invalid');
        phonesError.textContent = '';
      }
    }, { signal: sig });

    section.addEventListener('change', e => {
      const t = e.target;
      if (t.matches && t.matches('[data-rs-knob]')) { onKnobChange(t); return; }
      if (t === presetsEl) {
        const id = presetsEl.value;
        presetsEl.value = '';
        const preset = PRESETS.find(x => x.id === id);
        if (preset) setTextLang(preset.text, preset.lang);
      }
    }, { signal: sig });

    section.addEventListener('focusout', e => {
      if (e.target === textEl) { flushText(); markCaret(); }
    }, { signal: sig });
    for (const type of ['keyup', 'click', 'select']) textEl.addEventListener(type, markCaret, { signal: sig });

    // A press inside the panel holds back the strip rebuild until the pointer is up (D6).
    section.addEventListener('pointerdown', () => { pressed = true; }, { capture: true, signal: sig });
    win.addEventListener('pointerup', pointerDone, { capture: true, signal: sig });
    win.addEventListener('pointercancel', pointerDone, { capture: true, signal: sig });

    // Keyboard ownership: Space speaks or stops, Esc stops (or closes the phonemes editor), note keys sing.
    (o.root || section).addEventListener('keydown', e => {
      if (!active || disposed || e.isComposing) return;
      const t = e.target;
      if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !panel.contains(t)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 's') { if (!e.defaultPrevented) saveKey(e); return; }
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!phonesBox.hidden) closePhones(true);
        else stop();
        return;
      }
      if (t === phonesInput && e.key === 'Enter') { e.preventDefault(); savePhones(); return; }
      if (K.typing(t)) return;
      if (t && t.closest && t.closest('[role=menu]')) return;
      if (e.code === 'Space') {
        if (t && t.closest && t.closest('button, select, summary, a[href], [role="tab"]')) return;
        e.preventDefault();
        if (!e.repeat) toggleSpeak();
        return;
      }
      const pitch = K.noteForCode(e.code);
      if (pitch == null) return;
      e.preventDefault();
      if (!e.repeat) keyOn('kb:' + e.code, pitch);
    }, { signal: sig });
    win.addEventListener('keyup', e => { if (K.noteForCode(e.code) != null) keyOff('kb:' + e.code); }, { signal: sig });
    win.addEventListener('blur', () => { releaseAll(); pointerDone(); }, { signal: sig });

    keysEl.addEventListener('pointerdown', e => {
      const b = e.target && e.target.closest ? e.target.closest('[data-rs-key]') : null;
      if (!b || b.disabled || e.button !== 0) return;
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (_) { /* no capture */ }
      const id = 'ptr:' + e.pointerId;
      pointers.set(e.pointerId, id);
      keyOn(id, Number(b.dataset.rsKey));
    }, { signal: sig });
    const lift = e => {
      const id = pointers.get(e.pointerId);
      if (!id) return;
      pointers.delete(e.pointerId);
      keyOff(id);
    };
    keysEl.addEventListener('pointerup', lift, { signal: sig });
    keysEl.addEventListener('pointercancel', lift, { signal: sig });

    if (D) demos = D.create({ doc, win, button: demosBtn, menu: demosMenu, area: section, host: panel, origin: q('.ss-rs-body'), signal: sig, list: songs, choose: loadDemo, tr, esc });

    const fileBtn = q('[data-rs-file]'), fileMenu = q('[data-rs-filemenu]');
    const Shell = root.SynthStudioShell;
    if (Shell && typeof Shell.menu === 'function' && section.closest && section.closest('.ss-app')) Shell.menu(fileBtn, fileMenu, { signal: sig });
    if (frameLed && typeof win.MutationObserver === 'function') {
      const watch = new win.MutationObserver(showDocument);
      watch.observe(frameLed, { attributes: true, attributeFilter: ['class'] });
      sig.addEventListener('abort', () => watch.disconnect(), { once: true });
    }

    // A7: the printed key letters follow the real keyboard layout when the browser can tell it (errors ignored).
    try {
      const kb = win.navigator && win.navigator.keyboard;
      if (kb && typeof kb.getLayoutMap === 'function') Promise.resolve(kb.getLayoutMap()).then(map => { if (!disposed) K.applyLayout(keysEl, map); }).catch(() => {});
    } catch (_) { /* no layout map */ }

    if (o.signal && typeof o.signal.addEventListener === 'function') o.signal.addEventListener('abort', dispose, { once: true });
    return { activate, stop, refresh, liveSource, flush: flushText, dispose };
  }

  return { create, PRESETS, FREE_KEY, readFree, sanitizeText };
});
