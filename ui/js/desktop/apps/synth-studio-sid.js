// SPDX-License-Identifier: MIT
// Synth Studio SID Studio panel (plan 0 contract g): toolbar, view switch, drawer, audio boot, document, drafts,
// exports and keyboard routing. View modules get a ViewContext.
// Adapted from synth-studio-tracker.js
(function () {
  'use strict';
  const UI_KEY = 'aurago:synth-studio:sid-ui:1';
  const EDITOR_KEY = 'aurago:synth-studio:sid-editor:1';
  const WRITE_ACTIONS = new Set(['save', 'save-as']);
  const EDITOR_ONLY = new Set(['new', 'open', 'save', 'save-as', 'upload', 'download', 'export-sid', 'export-prg', 'export-wav']);
  const EXPORTS = new Set(['export-sid', 'export-prg', 'export-wav']);
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baseName = p => String(p || '').split(/[\\/]/).pop().replace(/\.sng$/i, '');
  const headText = u8 => Array.from(u8.subarray(0, 4), b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  function readJson(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) { return {}; } }
  function mergeJson(key, patch) { try { localStorage.setItem(key, JSON.stringify(Object.assign(readJson(key), patch))); } catch (_) { /* private mode */ } }
  function typing(t) {
      if (!t || !t.tagName) return false;
      if (t.isContentEditable) return true;
      const n = t.tagName;
      if (n === 'TEXTAREA' || n === 'SELECT') return true;
      if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
      return false;
  }

  function create(section, o) {
      const M = window.SynthStudioSidModel, Host = window.SynthStudioSidHost, Abi = window.SynthStudioSidAbi, K = window.SynthStudioSidKeys;
      const tr = o.tr, esc = o.esc || escape;
      const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
      const say = text => { if (typeof o.notice === 'function') o.notice(text); };
      const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
      const blocked = () => (typeof o.blocked === 'function' ? !!o.blocked() : !!o.blocked);
      const ask = (title, text) => (typeof o.confirm === 'function' ? Promise.resolve(o.confirm(title, text)).then(r => r !== false, () => false) : Promise.resolve(true));
      const ac = new AbortController(), sig = ac.signal;
      if (o.signal) o.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const hasPlayer = !!window.SynthStudioSidPlayer;
      const prefs = Object.assign({ view: 'editor', drawer: false, tab: '' }, readJson(UI_KEY));
      if (!hasPlayer || prefs.view !== 'player') prefs.view = 'editor';
      const savePrefs = () => mergeJson(UI_KEY, { view: prefs.view, drawer: prefs.drawer, tab: prefs.tab });
      let settings = M.normalizeSettings(readJson(EDITOR_KEY).settings || {});
      const listeners = new Map();
      const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => { const set = listeners.get(name); if (set) set.delete(fn); }; };
      const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) { try { fn(...args); } catch (err) { console.error(err); } } };

      const icon = (name, size) => (window.SynthStudioIcons ? window.SynthStudioIcons.svg(name, size || 16) : '');
      const item = (id, symbol, label, note) => '<button type="button" role="menuitem" data-sd-action="' + id + '">' + icon(symbol) + '<span>' + esc(tr(label)) + '</span>' + (note ? '<kbd>' + (window.SynthStudioCurves?.keys?.(note) ?? note) + '</kbd>' : '') + '</button>';
      const seg = (id, label) => '<button type="button" data-sd-action="' + id + '" aria-pressed="false">' + esc(tr(label)) + '</button>';
      section.innerHTML = '<div class="ss-sd" data-sd-state="idle" data-sd-view="' + prefs.view + '" data-sd-peak="0">' +
          '<div class="ss-sd-bar" role="toolbar" aria-label="' + esc(tr('mode_sid')) + '">' +
              '<span class="ss-sd-name"><b>SID STUDIO</b><small data-sd-summary></small></span>' +
              '<button type="button" class="ss-key is-small ss-sd-filekey" data-sd-file title="' + esc(tr('tk_file_menu')) + '">' + icon('file') + '<span>' + esc(tr('tk_file_menu')) + '</span>' + icon('chevron-down', 12) + '</button>' +
              '<button type="button" class="ss-key is-small is-icon ss-sd-savekey" data-sd-action="save" title="' + esc(tr('sd_save')) + ' (' + (window.SynthStudioCurves?.keys?.('Ctrl+S') ?? 'Ctrl+S') + ')" aria-label="' + esc(tr('sd_save')) + '">' + icon('save') +
                  '<i class="ss-led ss-sd-dirty" data-tone="amber" data-sd-dirty role="img" aria-label="' + esc(tr('sd_unsaved')) + '" hidden></i></button>' +
              '<span class="ss-sd-doc"><span class="ss-sd-docname" data-sd-docstate></span></span>' +
              (hasPlayer ? '<span class="ss-seg ss-sd-views-seg" role="group" aria-label="' + esc(tr('sd_view')) + '">' + seg('view-editor', 'sd_view_editor') + seg('view-player', 'sd_view_player') + '</span>' : '') +
              '<span class="ss-sd-actions" data-sd-actions></span>' +
              '<div class="ss-menu ss-sd-filemenu" data-sd-filemenu role="menu" aria-label="' + esc(tr('tk_file_menu')) + '">' +
                  item('new', 'new', 'sd_new') + item('open', 'open', 'sd_open') + item('upload', 'upload', 'sd_upload') +
                  '<hr>' + item('save', 'save', 'sd_save', 'Ctrl+S') + item('save-as', 'saveas', 'sd_save_as', 'Ctrl+Shift+S') + item('download', 'download', 'sd_download') +
                  '<hr>' + item('export-sid', 'export', 'sd_export_sid') + item('export-prg', 'export', 'sd_export_prg') + item('export-wav', 'audio', 'sd_export_wav') +
              '</div>' +
          '</div>' +
          '<div class="ss-sd-banner" data-sd-banner role="status" hidden><i class="ss-led" data-tone="amber" aria-hidden="true"></i><span data-sd-banner-text></span><button type="button" class="ss-key is-small" data-sd-retry hidden>' + esc(tr('sd_retry')) + '</button></div>' +
          '<div class="ss-sd-views"><div class="ss-sd-view" data-sd-viewhost="editor"></div>' + (hasPlayer ? '<div class="ss-sd-view" data-sd-viewhost="player" hidden></div>' : '') + '</div>' +
          '<div class="ss-sd-drawer" data-sd-drawer><div class="ss-sd-drawer-body" data-sd-drawerbody hidden></div></div>' +
          '<div class="ss-sd-drawer-tabs is-folded" data-sd-drawertabs><span class="ss-seg ss-sd-tabs-seg" role="tablist" aria-label="' + esc(tr('sd_drawer')) + '"></span>' +
              '<button type="button" class="ss-key is-small is-icon ss-sd-drawer-toggle" data-sd-drawer-toggle aria-expanded="false"></button></div>' +
          '</div>';
      // The workbench has moved to the kit: it takes the finish instead of the dark shim.
      if (section.dataset) section.dataset.kit = '';
      const sd = section.querySelector('.ss-sd');
      const q = s => sd.querySelector(s);
      const banner = q('[data-sd-banner]'), bannerText = q('[data-sd-banner-text]'), retry = q('[data-sd-retry]');
      const fileButton = q('[data-sd-file]');
      const tabsEl = q('[data-sd-drawertabs]'), tabSeg = q('.ss-sd-tabs-seg'), bodyEl = q('[data-sd-drawerbody]'), toggleEl = q('[data-sd-drawer-toggle]'), drawerEl = q('[data-sd-drawer]');
      const files = window.SynthStudioSidFiles.create({ ctx: o.ctx, signal: sig });

      // ---- state ----
      let context = null, active = false, disposed = false, gesturePending = false, failed = '', frame = 0, peakAt = -1e9, peakBuf = null, exporting = false, saving = false;
      let editor = M.createEditor(M.emptySong()), doc = { name: '', path: '' }, forcedDirty = false, discarded = false;
      let loadFailed = false, editRev = 0, editorLoaded = false, loadingSong = false, reloadWanted = false, lastSnap = null, draftTimer = 0, draftChecked = false, shownTab = null;
      const lives = new Map();
      const sel = { subtune: 0, voice: 0, order: 0, patterns: [0, 1, 2], row: 0, field: 'note', digit: 0, instrument: 1, table: 0, tableIndex: 0, block: null };
      const modules = { editor: null, player: null };
      let instruments = null;
      const isModified = () => forcedDirty || !!editor.modified;
      const docName = () => String(doc.name || (editor.song.name || '').trim() || tr('sd_untitled')).replace(/[\\/:*?"<>|]+/g, '_');
      const isPlaying = () => [...lives.values()].some(r => r.ready && r.snap && r.snap.playing);
      const defaultSeconds = () => (window.SynthStudioSidPlayer && window.SynthStudioSidPlayer.DEFAULT_SECONDS) || 180;

      const selection = {
          get: () => Object.assign({}, sel, { patterns: sel.patterns.slice(), block: sel.block ? Object.assign({}, sel.block) : null }),
          set(partial) {
              const keys = [];
              for (const k of Object.keys(partial || {})) {
                  if (!Object.prototype.hasOwnProperty.call(sel, k)) continue;
                  let nv = partial[k], same;
                  if (k === 'block') {
                      nv = nv ? { row0: nv.row0 | 0, voice0: nv.voice0 | 0, row1: nv.row1 | 0, voice1: nv.voice1 | 0 } : null;
                      same = JSON.stringify(nv) === JSON.stringify(sel.block);
                  } else if (k === 'patterns') {
                      nv = [0, 1, 2].map(i => Math.min(M.LIMITS.patterns - 1, Math.max(0, (nv && nv[i]) | 0)));
                      same = nv.every((p, i) => p === sel.patterns[i]);
                  } else if (k === 'field') {
                      nv = FIELDS.indexOf(nv) >= 0 ? nv : 'note';
                      same = nv === sel.field;
                  } else {
                      nv = nv | 0;
                      if (k === 'instrument') nv = Math.min(M.LIMITS.instruments, Math.max(1, nv));
                      same = nv === sel[k];
                  }
                  if (!same) { sel[k] = nv; keys.push(k); }
              }
              if (keys.length) emit('selection', selection.get(), keys);
          },
          on: fn => on('selection', fn)
      };
      function firstPatterns(song, subtune) { return [0, 1, 2].map(v => { const hit = M.patternAt(song, subtune, v, 0); return hit ? hit.pattern : v; }); }
      function clampSelection() {
          const s = editor.song, fix = {}, count = Math.max(1, M.subtuneCount(s)), sub = Math.min(sel.subtune, count - 1);
          if (sub !== sel.subtune) fix.subtune = sub;
          const len = s.subtunes[sub][sel.voice].list.length;
          if (sel.order > Math.max(0, len - 1)) fix.order = Math.max(0, len - 1);
          const rows = Math.max(...sel.patterns.map(p => (s.patterns[p] ? s.patterns[p].length >> 2 : 1)));
          if (sel.row >= rows) fix.row = rows - 1;
          if (Object.keys(fix).length) selection.set(fix);
      }

      // ---- audio and engines (one LiveEngine per owner: editor = goat, player = sidplay) ----
      function fail(key, vars) { failed = fmt(key, vars); refresh(); }
      function bootAudio() {
          if (context || disposed) return context;
          try { context = Host.createContext(); } catch (err) { console.error(err); fail('sd_err_audio'); return null; }
          return context;
      }
      const panelAudio = window.SynthStudioWorkspace.createPanelAudio(sig, refresh);
      function resumeContext() { panelAudio.resume(context); }
      function closeLive(owner) {
          const r = lives.get(owner);
          if (!r) return;
          lives.delete(owner);
          try { r.live.close(); } catch (_) { /* already closed */ }
          if (owner === 'editor') { editorLoaded = false; loadFailed = false; }
      }
      function ensureLive(engine, opts) {
          const owner = (opts && opts.owner) || prefs.view;
          const existing = lives.get(owner);
          if (existing && existing.engine === engine) return existing.promise;
          if (existing) closeLive(owner);
          if (!bootAudio()) return Promise.reject(new Error('no audio context'));
          const rec = { owner, engine, live: null, ready: false, snap: null, promise: null };
          rec.live = Host.live(context, {
              engine,
              onSnapshot: snap => {
                  if (lives.get(owner) !== rec) return;
                  const was = !!(rec.snap && rec.snap.playing);
                  rec.snap = snap;
                  if (owner === prefs.view) lastSnap = snap;
                  emit('snapshot', snap, owner);
                  if (was !== !!snap.playing) refresh();
              },
              onEnded: () => { if (lives.get(owner) === rec) refresh(); },
              onCrash: () => { if (lives.get(owner) === rec) { closeLive(owner); fail('sd_err_crash'); } },
              onError: (code, info) => {
                  if (lives.get(owner) !== rec) return;
                  if (code === 10 || code === 21) { closeLive(owner); fail(code === 21 ? 'sd_err_crash' : 'sd_err_engine', { engine }); return; }
                  console.warn('sid engine error', code, info);
                  // After a rejected load the engine answers every edit with code 20; the load error was shown already.
                  if (code === 20 && owner === 'editor' && loadFailed) return;
                  say(fmt('sd_err_engine', { engine }));
              }
          });
          lives.set(owner, rec);
          refresh();
          rec.promise = rec.live.ready.then(() => {
              if (lives.get(owner) !== rec) throw new Error('engine closed');
              rec.ready = true;
              emit('live', { owner, engine });
              refresh();
              return rec.live;
          }, err => {
              if (lives.get(owner) === rec) { closeLive(owner); console.error(err); fail('sd_err_engine', { engine }); }
              throw err;
          });
          return rec.promise;
      }
      function live(owner) { const r = lives.get(owner || prefs.view); return r && r.ready ? r.live : null; }
      async function loadSong() {
          const rec = lives.get('editor');
          if (!rec || !rec.ready || disposed) return;
          if (loadingSong) { reloadWanted = true; return; }
          loadingSong = true; editorLoaded = false; refresh();
          try {
              let rev;
              do {
                  reloadWanted = false; rev = editRev;
                  // settings carries the multiplier the engine's song normalisation needs
                  await rec.live.load(M.serialize(editor.song), { name: docName() + '.sng', subtune: sel.subtune, play: false, settings, ctl: Abi.goatCtl(settings) });
              } while ((reloadWanted || rev !== editRev) && lives.get('editor') === rec && !disposed);
              editorLoaded = lives.get('editor') === rec;
              loadFailed = false;
              if (editorLoaded) emit('live', { owner: 'editor', engine: 'goat' });
          } catch (err) {
              console.error(err);
              if (lives.get('editor') === rec) {
                  // 21 = the engine crashed or 20 = it is closed: dead, so close it and let Retry build a new one.
                  // A rejected song (SidModelError or code 30) leaves the engine alive; the next edit tries the load again.
                  if (err && (err.code === 21 || err.code === 20 || err.code === 10)) { closeLive('editor'); fail(err.code === 21 ? 'sd_err_crash' : 'sd_err_engine', { engine: 'goat' }); }
                  else { loadFailed = true; if (err && typeof err.code === 'string') report(err); else say(fmt('sd_err_engine', { engine: 'goat' })); }
              }
          } finally { loadingSong = false; refresh(); }
      }
      function bootEditor() {
          if (disposed || !context || gesturePending || failed) return;
          const rec = lives.get('editor');
          if (rec) { if (rec.ready && !editorLoaded && !loadingSong) loadSong(); return; }
          ensureLive('goat', { owner: 'editor' }).then(() => loadSong()).catch(() => { /* fail() has shown it */ });
      }
      function bootView() { if (prefs.view === 'editor') bootEditor(); }
      function stopAll() {
          for (const r of lives.values()) if (r.ready) { try { r.live.stop(); } catch (_) { /* closed */ } }
          if (modules.player && typeof modules.player.stop === 'function') { try { modules.player.stop(); } catch (err) { console.error(err); } }
      }
      function beforePlay() {
          if (typeof o.beforePlay === 'function') o.beforePlay();
          for (const [owner, r] of lives) if (owner !== prefs.view && r.ready) { try { r.live.stop(); } catch (_) { /* closed */ } }
          resumeContext();
      }
      function tick() {
          frame = 0;
          if (!active || disposed) return;
          const r = lives.get(prefs.view);
          if (r && r.ready && r.live.analyser) {
              const an = r.live.analyser;
              if (!peakBuf || peakBuf.length !== an.fftSize) peakBuf = new Float32Array(an.fftSize);
              an.getFloatTimeDomainData(peakBuf);
              let peak = 0;
              for (let i = 0; i < peakBuf.length; i++) { const a = Math.abs(peakBuf[i]); if (a > peak) peak = a; }
              const now = performance.now();
              if (peak > 0.01) {
                  // Test-visible counter of silence-to-sound onsets: a very short note still leaves a trace after the flag below has faded.
                  if (now - peakAt > 100) sd.dataset.sdPeakCount = String((Number(sd.dataset.sdPeakCount) || 0) + 1);
                  peakAt = now;
              }
              const flag = now - peakAt <= 100 ? '1' : '0';
              if (sd.dataset.sdPeak !== flag) sd.dataset.sdPeak = flag;
          }
          frame = requestAnimationFrame(tick);
      }

      // ---- document ----
      function report(err) {
          const k = K.errorKey(err);
          if (k === 'sd_err_edit') console.error(err);
          say(tr(k));
      }
      function changed(syncs, meta) {
          editRev++;
          const rec = lives.get('editor');
          if (rec && rec.ready && loadFailed && !loadingSong) loadSong(); // the last load was rejected: try the edited song
          else if (rec && rec.ready && editorLoaded && !loadingSong) {
              for (const s of syncs || []) {
                  let p;
                  try { p = rec.live.applySync(s, editor); } catch (err) { console.error(err); continue; }
                  if (s && s.type === 'reload' && p && typeof p.then === 'function') {
                      p.then(() => { if (lives.get('editor') === rec) emit('live', { owner: 'editor', engine: 'goat' }); },
                          err => { console.error(err); say(fmt('sd_err_engine', { engine: 'goat' })); });
                  }
              }
          }
          clampSelection();
          scheduleDraft();
          emit('song', syncs || [], meta || {});
          refresh();
      }
      function apply(op) {
          if (readonly()) { say(tr('readonly')); return false; }
          let syncs;
          try { syncs = editor.apply(op); } catch (err) { report(err); return false; }
          changed(syncs);
          return true;
      }
      function history(dir) {
          if (readonly()) return false;
          let syncs = null;
          try { syncs = dir < 0 ? editor.undo() : editor.redo(); } catch (err) { report(err); return false; }
          if (!syncs) return false;
          changed(syncs);
          return true;
      }
      function setDocument(song, meta, dirty) {
          stopAll();
          editor = M.createEditor(song);
          doc = { name: (meta && meta.name) || '', path: (meta && meta.path) || '' };
          forcedDirty = !!dirty;
          editRev++;
          editorLoaded = false;
          selection.set({ subtune: 0, voice: 0, order: 0, patterns: firstPatterns(song, 0), row: 0, field: 'note', digit: 0, block: null });
          emit('song', [{ type: 'reload' }], { document: true });
          const rec = lives.get('editor');
          if (rec && rec.ready) loadSong();
          if (dirty) scheduleDraft();
          refresh();
      }
      async function confirmReplace() { return !isModified() || ask(tr('mode_sid'), tr('sd_replace_confirm')); }
      // GoatTracker songs go to the editor, everything else to the Player; an explicit view wins (plan 0 g).
      async function openBytes(bytes, name, opts) {
          const options = opts || {}, fileName = String(name || 'untitled.sng');
          const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          if (u8.length > M.LIMITS.fileBytes) { say(fmt('sd_err_too_large', { name: fileName })); return false; }
          const view = options.view || (Abi.isGoatSong(u8) ? 'editor' : 'player');
          if (view === 'player') {
              if (!modules.player) { say(fmt('sd_err_format', { name: fileName, found: headText(u8) })); return false; }
              setView('player');
              return Promise.resolve(modules.player.open(u8, fileName, { path: options.path || '', subtune: options.subtune })).then(r => r !== false, err => { console.error(err); return false; });
          }
          let song;
          try { song = M.parse(u8, { multiplier: settings.multiplier }); } catch (err) {
              const code = err && err.code;
              if (code === 'file_too_large') say(fmt('sd_err_too_large', { name: fileName }));
              else if (code === 'unsupported_format' || code === 'bad_header') say(fmt('sd_err_format', { name: fileName, found: headText(u8) }));
              else say(fmt('sd_err_open', { name: fileName, reason: code ? tr(K.errorKey(err)) : String((err && err.message) || err) }));
              return false;
          }
          if (!(await confirmReplace()) || disposed) return false;
          clearDraft(); // the replaced document's draft must not be offered again
          setDocument(song, { name: fileName.replace(/\.[^.]*$/, ''), path: options.path || '' }, false);
          setView('editor');
          return true;
      }
      async function openFrom(list) {
          if (!list || !list.length) return false;
          return openBytes(list[0].bytes, list[0].name, { path: list[0].path || '' });
      }
      async function save(as) {
          if (saving || prefs.view !== 'editor') return false;
          if (readonly()) { say(tr('readonly')); return false; }
          saving = true;
          try {
              let path = as ? '' : doc.path;
              try { if (!path) path = await files.pickSave({ defaultName: docName() + '.sng', extension: 'sng' }); } catch (err) { console.error(err); say(tr('sd_err_file')); return false; }
              if (!path || disposed) return false;
              // The bytes and the revision they belong to are taken together, after the picker: edits made while it was open are in the file.
              const rev = editRev;
              let bytes;
              try { bytes = M.serialize(editor.song); } catch (err) { report(err); return false; }
              try { const res = await files.write(path, bytes); path = (res && res.path) || path; } catch (err) {
                  if (err && err.name === 'AbortError') return false;
                  console.error(err); say(tr('sd_err_save')); return false;
              }
              doc.path = path; doc.name = baseName(path);
              if (rev === editRev) {
                  editor.markSaved(); forcedDirty = false;
                  clearDraft();
              }
              say(fmt('sd_saved', { name: doc.name + '.sng' }));
              refresh();
              return true;
          } finally { saving = false; }
      }
      function download() {
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          files.download(docName() + '.sng', bytes, 'application/octet-stream');
      }
      // SID and PRG come from goatexport.wasm (plan 0 L1); WAV renders the current subtune on goat.
      async function exportAs(format) {
          if (exporting || disposed || prefs.view !== 'editor') return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          const subtune = sel.subtune;
          exporting = true; refresh();
          say(fmt('sd_exporting', { format: format.toUpperCase() }));
          try {
              const rend = Host.renderer();
              let out, mime = 'application/octet-stream', fileName = docName() + '.' + format;
              if (format === 'wav') {
                  let ms = await rend.songLength({ bytes, subtune, settings });
                  if (!(ms > 0) || ms >= Abi.MAX_MS) ms = defaultSeconds() * 1000;
                  const res = await rend.render({ engine: 'goat', bytes, name: docName() + '.sng', subtune, lengthMs: ms, skipMs: 0, ctl: Abi.goatCtl(settings) });
                  out = new Uint8Array(res.wav); mime = 'audio/wav';
                  if (M.subtuneCount(editor.song) > 1) fileName = docName() + '-' + (subtune + 1) + '.wav';
              } else {
                  out = await rend.exportSong({ bytes, format, settings });
                  if (format === 'sid') mime = 'audio/prs.sid';
              }
              if (disposed) return;
              files.download(fileName, out, mime);
              say(fmt('sd_exported', { name: fileName }));
          } catch (err) {
              console.warn('sid export failed', err);
              say(fmt('sd_err_export', { reason: (err && (err.message || err.code)) || String(err) }));
          } finally { exporting = false; refresh(); }
      }
      // Editor-only values (not stored in .sng): kept in the editor prefs and drafts, sent with goatCtl.
      function setSettings(partial) {
          settings = M.normalizeSettings(Object.assign({}, settings, partial || {}));
          mergeJson(EDITOR_KEY, { settings });
          const l = live('editor');
          if (l) { try { l.setCtls(Abi.goatCtl(settings)); } catch (err) { console.error(err); } }
          if (isModified()) scheduleDraft();
          paintSummary();
          emit('settings', Object.assign({}, settings));
      }

      // ---- drafts (spec 5.11) ----
      function scheduleDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 1500); }
      function saveDraftNow() {
          clearTimeout(draftTimer); draftTimer = 0;
          if (!isModified() || readonly()) return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (_) { return; }
          const payload = { bytes, name: docName(), settings: Object.assign({}, settings) };
          Promise.resolve().then(() => files.drafts.save(o.windowId, payload)).catch(err => console.warn('sid draft not saved', err));
      }
      function clearDraft() { Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {}); }
      async function guardClose() {
          if (!isModified() || readonly()) return true;
          const ok = await ask(tr('mode_sid'), tr('sd_close_confirm'));
          if (!ok) return false;
          discarded = true;
          clearDraft();
          return true;
      }
      // Synth Studio calls this when a later close guard cancelled the close after ours had passed.
      function cancelClose() {
          if (!discarded) return;
          discarded = false;
          if (isModified()) scheduleDraft();
      }
      async function checkDraft() {
          const rev0 = editRev, untouched = () => !disposed && editRev === rev0 && !isModified();
          let d = null;
          try { d = await files.drafts.load(o.windowId); } catch (_) { return; }
          if (!d || !d.bytes || !untouched()) return;
          const time = d.savedAt ? new Date(d.savedAt).toLocaleString() : '';
          const ok = await ask(tr('sd_draft_title'), fmt('sd_draft_restore', { name: d.name || tr('sd_untitled'), time }));
          if (!untouched()) return; // the user opened or edited something meanwhile: keep their document
          if (!ok) { clearDraft(); return; }
          const restored = M.normalizeSettings(Object.assign({}, settings, d.settings || {}));
          let song;
          try { song = M.parse(d.bytes instanceof Uint8Array ? d.bytes : new Uint8Array(d.bytes), { multiplier: restored.multiplier }); } catch (_) { say(tr('sd_err_draft')); return; }
          setSettings(restored);
          setDocument(song, { name: d.name || '', path: '' }, true);
          say(tr('sd_draft_restored'));
      }

      // ---- drawer and toolbar registries ----
      const tabs = [];
      const currentTab = () => tabs.find(t => t.id === prefs.tab) || tabs[0] || null;
      function renderTabs() {
          tabSeg.textContent = '';
          for (const t of tabs) {
              const b = document.createElement('button');
              b.type = 'button'; b.dataset.sdTabBtn = t.id; b.setAttribute('role', 'tab'); b.textContent = t.label;
              b.setAttribute('aria-selected', String(shownTab === t));
              tabSeg.appendChild(b);
          }
          tabsEl.hidden = drawerEl.hidden = tabs.length === 0;
      }
      function addTab(t) {
          if (!t || !t.id || tabs.some(x => x.id === t.id)) return;
          const panel = document.createElement('div');
          panel.className = 'ss-sd-tabpanel'; panel.dataset.sdTabpanel = t.id; panel.setAttribute('role', 'tabpanel'); panel.hidden = true;
          bodyEl.appendChild(panel);
          tabs.push(Object.assign({ order: 50 }, t, { panel, rendered: false }));
          tabs.sort((a, b) => a.order - b.order);
          renderTabs();
      }
      function showDrawer(open, id) {
          if (id) prefs.tab = id;
          prefs.drawer = !!open && tabs.length > 0;
          const next = prefs.drawer ? currentTab() : null;
          if (shownTab && shownTab !== next) { shownTab.panel.hidden = true; try { if (shownTab.onHide) shownTab.onHide(); } catch (err) { console.error(err); } }
          if (next && next !== shownTab) {
              if (!next.rendered) { next.rendered = true; try { next.render(next.panel); } catch (err) { console.error(err); } }
              next.panel.hidden = false;
              try { if (next.onShow) next.onShow(); } catch (err) { console.error(err); }
          }
          shownTab = next;
          bodyEl.hidden = !prefs.drawer;
          drawerEl.hidden = tabs.length === 0;
          toggleEl.setAttribute('aria-expanded', String(prefs.drawer));
          toggleEl.parentElement.classList.toggle('is-folded', !prefs.drawer);
          const toggleText = tr(prefs.drawer ? 'sd_drawer_close' : 'sd_drawer_open');
          toggleEl.innerHTML = icon(prefs.drawer ? 'chevron-down' : 'chevron-up');
          toggleEl.title = toggleText;
          toggleEl.setAttribute('aria-label', toggleText);
          tabsEl.querySelectorAll('[data-sd-tab-btn]').forEach(b => b.setAttribute('aria-selected', String(!!next && b.dataset.sdTabBtn === next.id)));
          savePrefs();
      }
      const extraActions = new Map();
      function addAction(a) {
          if (!a || !a.id || extraActions.has(a.id)) return;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ss-key is-small ss-sd-act' + (a.primary ? ' is-primary' : '');
          b.dataset.sdAction = a.id; b.dataset.sdScope = a.view || 'both';
          b.title = a.label;
          b.setAttribute('aria-label', a.label);
          b.innerHTML = (a.icon ? icon(a.icon) : '') + '<span>' + esc(a.label) + '</span>';
          q('[data-sd-actions]').appendChild(b);
          extraActions.set(a.id, a);
          refresh();
      }
      // The drawer keys live at the end of the shown view's tool row.
      function placeTabs() {
          const slot = sd.querySelector('[data-sd-viewhost="' + prefs.view + '"] [data-sd-drawerslot]');
          if (slot && tabsEl.parentElement !== slot) slot.appendChild(tabsEl);
      }
      let playerDoc = '';
      function setDoc(name) { playerDoc = String(name || ''); refresh(); }
      function paintSummary() {
          const text = prefs.view === 'editor' ? (settings.model === 2 ? '8580' : '6581') + ' ' + (settings.clock === 2 ? 'NTSC' : 'PAL') : String(tr('sd_view_player'));
          const el = q('[data-sd-summary]');
          if (el.textContent !== text) el.textContent = text;
      }
      function setView(next) {
          const view = next === 'player' && hasPlayer ? 'player' : 'editor';
          if (view === prefs.view) return;
          const left = lives.get(prefs.view);
          if (left) { try { left.live.stop(); } catch (_) { /* closed */ } }
          prefs.view = view;
          lastSnap = lives.get(view) ? lives.get(view).snap : null;
          savePrefs();
          emit('view', view);
          if (typeof o.onView === 'function') o.onView();
          placeTabs();
          if (context && active) bootView();
          const m = modules[view];
          if (m && typeof m.render === 'function') { try { m.render(); } catch (err) { console.error(err); } }
          refresh();
      }
      function closeOverlay(target) {
          if (prefs.drawer && drawerEl.contains(target)) { showDrawer(false); toggleEl.focus(); return true; }
          return false;
      }

      // The app announces a policy change to the document; its own handler ran first, so readonly() is current.
      document.addEventListener?.('aurago:desktop-policy', () => queueMicrotask(() => { if (disposed) return; refresh(); emit('readonly'); }), { signal: sig });

      // ---- refresh ----
      function refresh() {
          if (disposed) return;
          const rec = lives.get(prefs.view);
          const ready = !!(rec && rec.ready && (prefs.view !== 'editor' || editorLoaded));
          const playing = !!(rec && rec.ready && rec.snap && rec.snap.playing);
          let state = 'loading';
          if (failed) state = 'error';
          else if (panelAudio.blocked) state = 'blocked';
          else if (!context || (prefs.view === 'player' && !rec)) state = 'idle';
          else if (playing) state = 'playing';
          else if (ready) state = 'ready';
          sd.dataset.sdState = state;
          sd.dataset.sdView = prefs.view;
          sd.toggleAttribute('data-sd-ready', ready);
          const text = failed || (state === 'blocked' ? tr('sd_audio_blocked') : state === 'loading' && active ? tr('sd_loading') : '');
          bannerText.textContent = text;
          banner.hidden = !text;
          banner.dataset.sdTone = state;
          retry.hidden = !failed;
          const ro = readonly();
          sd.querySelectorAll('.ss-sd-bar [data-sd-action]').forEach(b => {
              const id = b.dataset.sdAction;
              if (id === 'view-editor' || id === 'view-player') { b.setAttribute('aria-pressed', String(id === 'view-' + prefs.view)); return; }
              b.disabled = (ro && WRITE_ACTIONS.has(id)) || (exporting && EXPORTS.has(id));
              const scope = b.dataset.sdScope || (EDITOR_ONLY.has(id) ? 'editor' : 'both');
              b.hidden = scope !== 'both' && scope !== prefs.view;
          });
          q('[data-sd-dirty]').hidden = !isModified();
          fileButton.hidden = prefs.view !== 'editor'; // every file command belongs to the editor's song
          const docText = prefs.view === 'editor' ? docName() + '.sng' : playerDoc;
          const docEl = q('[data-sd-docstate]');
          if (docEl.textContent !== docText) { docEl.textContent = docText; docEl.title = docText; }
          paintSummary();
          sd.querySelectorAll('[data-sd-viewhost]').forEach(h => { h.hidden = h.dataset.sdViewhost !== prefs.view; });
      }

      // ---- activation ----
      const gestureBoot = () => {
          if (!active || disposed) return;
          if (!gesturePending) {
              if (context?.state === 'suspended') resumeContext();
              return;
          }
          gesturePending = false;
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      };
      function activate(next, opts) {
          if (disposed) return;
          const was = active;
          active = !!next;
          if (active) {
              if (!context && window.SynthStudioWorkspace.deferPanelAudio(opts)) gesturePending = true;
              else { gesturePending = false; if (bootAudio()) { resumeContext(); bootView(); } }
              if (!frame) frame = requestAnimationFrame(tick);
              if (!draftChecked) { draftChecked = true; checkDraft(); }
              const m = modules[prefs.view];
              if (m && typeof m.render === 'function') { try { m.render(); } catch (err) { console.error(err); } }
          } else if (was) {
              panelAudio.reset();
              saveDraftNow();
              if (frame) { cancelAnimationFrame(frame); frame = 0; }
              sd.dataset.sdPeak = '0';
              if (context && context.state === 'running' && !isPlaying()) context.suspend().catch(() => {});
          }
          refresh();
      }
      function dispose() {
          if (disposed) return;
          if (!discarded) saveDraftNow();
          disposed = true; active = false;
          if (frame) cancelAnimationFrame(frame);
          clearTimeout(draftTimer);
          for (const m of [modules.editor, modules.player, instruments]) { if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch (err) { console.error(err); } } }
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (context) { try { context.close(); } catch (_) { /* closed */ } }
          ac.abort();
          listeners.clear();
          section.innerHTML = '';
      }

      // ---- events ----
      for (const type of ['pointerdown', 'keydown', 'click']) sd.addEventListener(type, gestureBoot, { capture: true, signal: sig });
      retry.addEventListener('click', () => {
          failed = '';
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      }, { signal: sig });
      q('.ss-sd-bar').addEventListener('click', e => {
          const b = e.target.closest('[data-sd-action]');
          if (!b || b.disabled) return;
          const id = b.dataset.sdAction, extra = extraActions.get(id);
          if (extra) { try { extra.run(b); } catch (err) { console.error(err); } return; }
          runAction(id).catch(err => { console.error(err); say(tr('sd_err_file')); });
      }, { signal: sig });
      async function runAction(id) {
          if (id === 'view-editor' || id === 'view-player') { setView(id.slice(5)); return; }
          if (id === 'new') { if (await confirmReplace() && !disposed) { clearDraft(); setDocument(M.emptySong(), {}, false); } return; }
          if (id === 'open') { await openFrom(await files.pickOpen({ multiple: false, extensions: ['sng'], filterLabel: tr('mode_sid') })); return; }
          if (id === 'upload') { await openFrom(await files.upload({ multiple: false, accept: '.sng' })); return; }
          if (id === 'save' || id === 'save-as') { await save(id === 'save-as'); return; }
          if (id === 'download') { download(); return; }
          if (EXPORTS.has(id)) await exportAs(id.slice(7));
      }
      tabsEl.addEventListener('click', e => {
          const b = e.target.closest('[data-sd-tab-btn]');
          if (b) { const same = prefs.drawer && currentTab() && currentTab().id === b.dataset.sdTabBtn; showDrawer(!same, b.dataset.sdTabBtn); return; }
          if (e.target.closest('[data-sd-drawer-toggle]')) showDrawer(!prefs.drawer);
      }, { signal: sig });
      // Synth Studio's root handler returns early while the SID tab is shown; this one owns the keyboard.
      (o.root || section).addEventListener('keydown', e => {
          if (!active || disposed || e.isComposing) return;
          const t = e.target;
          if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !sd.contains(t)) return;
          const mod = e.ctrlKey || e.metaKey;
          if (mod && !e.altKey && String(e.key || '').toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); return; }
          if (e.defaultPrevented || e.altKey) return;
          if (e.key === 'Escape' && closeOverlay(t)) { e.preventDefault(); return; }
          if (t && t.closest && t.closest('.ss-menu')) return;
          if (typing(t)) return;
          if (!mod && (e.key === ' ' || e.key === 'Enter') && t && t.closest && t.closest('button, a[href], summary, [role="tab"], input, select, label')) return;
          const m = modules[prefs.view];
          if (m && typeof m.keydown === 'function' && m.keydown(e)) e.preventDefault();
      }, { signal: sig });
      window.addEventListener('keyup', e => { const m = modules.editor; if (m && typeof m.keyup === 'function') m.keyup(e); }, { signal: sig });

      // ---- view context and modules ----
      const viewCtx = {
          tr, esc, fmt, signal: sig, notice: say, confirm: ask, readonly, blocked, root: sd, host: Host, model: M, files,
          active: () => active && !disposed, sync: el => { if (window.SynthStudioControls) window.SynthStudioControls.sync(el); }, ensureLive, live, editor: () => editor, apply, undo: () => history(-1), redo: () => history(1),
          settings: { get: () => Object.assign({}, settings), set: setSettings }, beforePlay, docName,
          selection, drawer: { addTab }, toolbar: { addAction, setDoc }, view: () => prefs.view, setView, openBytes, on, icon
      };
      if (window.SynthStudioShell && window.SynthStudioShell.menu) window.SynthStudioShell.menu(fileButton, q('[data-sd-filemenu]'), { signal: sig });
      // Canvases read their colours from the tokens; a new finish asks them to draw again.
      (o.root || section).addEventListener('ss-finish-change', () => emit('finish'), { signal: sig });
      if (window.SynthStudioSidEditor) modules.editor = window.SynthStudioSidEditor.create(viewCtx, q('[data-sd-viewhost="editor"]'));
      const side = q('[data-sd-side]');
      if (window.SynthStudioSidInstruments && side) instruments = window.SynthStudioSidInstruments.create(viewCtx, side);
      if (window.SynthStudioSidRegs && typeof window.SynthStudioSidRegs.editorTab === 'function') window.SynthStudioSidRegs.editorTab(viewCtx);   // plan 3: the "regs" drawer tab (plan 0 3g)
      if (hasPlayer) modules.player = window.SynthStudioSidPlayer.create(viewCtx, q('[data-sd-viewhost="player"]'));
      // Plan 6: Demos menu and Send to Arrange (editor and Player); it disposes itself when viewCtx.signal aborts.
      if (globalThis.SynthStudioSidArrange) globalThis.SynthStudioSidArrange.create(viewCtx, { sendToArrange: o.sendToArrange, player: () => modules.player || null });
      files.onDrop(sd, list => { if (!disposed) openFrom(list).catch(err => console.error(err)); },
          names => { if (!disposed) for (const name of names) say(fmt('sd_err_too_large', { name })); });
      placeTabs();
      showDrawer(prefs.drawer);
      refresh();

      return {
          activate, stop: stopAll, isPlaying, isModified, guardClose, cancelClose, openBytes,
          song: () => editor.song, snapshot: () => lastSnap, view: () => prefs.view, live, dispose
      };
  }

  window.SynthStudioSid = { create };
})();
