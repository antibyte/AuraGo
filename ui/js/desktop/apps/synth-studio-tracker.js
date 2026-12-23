// Synth Studio Tracker panel (plan 0 contract g): toolbar, view switch, drawer, audio boot,
// document and drafts, keyboard routing. View modules get a ViewContext.
(function () {
  'use strict';
  const UI_KEY = 'aurago:synth-studio:tracker-ui:1';
  const ERR_CODES = ['unsupported_format', 'truncated', 'too_many_channels', 'too_many_patterns', 'sample_too_long', 'bad_value',
      'pattern_in_use', 'order_pattern_missing', 'unreferenced_pattern', 'no_free_effect', 'file_too_large'];
  const WRITE_ACTIONS = new Set(['save', 'save-as']);
  const EDITOR_ONLY = new Set(['save', 'save-as', 'download']);
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baseName = p => String(p || '').split(/[\\/]/).pop().replace(/\.mod$/i, '');
  function readPrefs() { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function typing(t) {
      if (!t || !t.tagName) return false;
      if (t.isContentEditable) return true;
      const n = t.tagName;
      if (n === 'TEXTAREA' || n === 'SELECT') return true;
      if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
      return false;
  }

  function create(section, o) {
      const M = window.SynthStudioTrackerModel, Host = window.SynthStudioTrackerHost, Abi = window.SynthStudioTrackerAbi;
      const tr = o.tr, esc = o.esc || escape;
      const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
      const say = text => { if (typeof o.notice === 'function') o.notice(text); };
      const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
      const blocked = () => (typeof o.blocked === 'function' ? !!o.blocked() : !!o.blocked);
      const ask = (title, text) => (typeof o.confirm === 'function' ? Promise.resolve(o.confirm(title, text)).then(r => r !== false, () => false) : Promise.resolve(true));
      const ac = new AbortController(), sig = ac.signal;
      if (o.signal) o.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const hasPlayer = !!window.SynthStudioTrackerPlayer;
      const prefs = Object.assign({ view: 'editor', drawer: false, tab: '' }, readPrefs());
      if (!hasPlayer) prefs.view = 'editor';
      const savePrefs = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(prefs)); } catch (_) { /* private mode */ } };
      const listeners = new Map();
      const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => { const set = listeners.get(name); if (set) set.delete(fn); }; };
      const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) { try { fn(...args); } catch (err) { console.error(err); } } };

      const icon = (name, size) => (window.SynthStudioIcons ? window.SynthStudioIcons.svg(name, size || 16) : '');
      const item = (id, symbol, label, note) => '<button type="button" role="menuitem" data-tk-action="' + id + '">' + icon(symbol) + '<span>' + esc(tr(label)) + '</span>' + (note ? '<kbd>' + (window.SynthStudioCurves?.keys?.(note) ?? note) + '</kbd>' : '') + '</button>';
      const seg = id => '<button type="button" data-tk-action="view-' + id + '" aria-pressed="false">' + esc(tr('tk_view_' + id)) + '</button>';
      section.innerHTML = '<div class="ss-tk" data-tk-state="idle" data-tk-view="' + prefs.view + '" data-tk-peak="0">' +
          '<div class="ss-tk-bar" role="toolbar" aria-label="' + esc(tr('mode_tracker')) + '">' +
              '<span class="ss-tk-name"><b>TRACKER</b><small data-tk-summary></small></span>' +
              '<button type="button" class="ss-key is-small ss-tk-filekey" data-tk-file title="' + esc(tr('tk_file_menu')) + '">' + icon('file') + '<span>' + esc(tr('tk_file_menu')) + '</span>' + icon('chevron-down', 12) + '</button>' +
              '<button type="button" class="ss-key is-small is-icon ss-tk-savekey" data-tk-action="save" title="' + esc(tr('tk_save')) + ' (' + (window.SynthStudioCurves?.keys?.('Ctrl+S') ?? 'Ctrl+S') + ')" aria-label="' + esc(tr('tk_save')) + '">' + icon('save') +
                  '<i class="ss-led ss-tk-dirty" data-tone="amber" data-tk-dirty role="img" aria-label="' + esc(tr('tk_unsaved')) + '" hidden></i></button>' +
              '<span class="ss-tk-doc"><span class="ss-tk-docname" data-tk-docstate></span></span>' +
              (hasPlayer ? '<span class="ss-seg ss-tk-views-seg" role="group" aria-label="' + esc(tr('tk_view')) + '">' + seg('editor') + seg('player') + '</span>' : '') +
              '<span class="ss-tk-actions" data-tk-actions></span>' +
              '<div class="ss-menu ss-tk-filemenu" data-tk-filemenu role="menu" aria-label="' + esc(tr('tk_file_menu')) + '">' +
                  item('new', 'new', 'tk_new') + item('open', 'open', 'tk_open') + item('upload', 'upload', 'tk_upload') +
                  '<hr>' + item('save', 'save', 'tk_save', 'Ctrl+S') + item('save-as', 'saveas', 'tk_save_as', 'Ctrl+Shift+S') + item('download', 'download', 'tk_download') +
                  '<div data-tk-filemore></div>' +
              '</div>' +
          '</div>' +
          '<div class="ss-tk-banner" data-tk-banner role="status" hidden><i class="ss-led" data-tone="amber" aria-hidden="true"></i><span data-tk-banner-text></span><button type="button" class="ss-key is-small" data-tk-retry hidden>' + esc(tr('tk_retry')) + '</button></div>' +
          '<div class="ss-tk-views"><div class="ss-tk-view" data-tk-viewhost="editor"></div>' + (hasPlayer ? '<div class="ss-tk-view" data-tk-viewhost="player" hidden></div>' : '') + '</div>' +
          '<div class="ss-tk-drawer" data-tk-drawer><div class="ss-tk-drawer-body" data-tk-drawerbody hidden></div></div>' +
          '<div class="ss-tk-drawer-tabs" role="tablist" aria-label="' + esc(tr('tk_drawer')) + '" data-tk-drawertabs>' +
              '<button type="button" class="ss-key is-small is-icon ss-tk-drawer-toggle" data-tk-drawer-toggle aria-expanded="false"></button></div>' +
          '</div>';
      // The workbench has moved to the kit: it takes the finish instead of the dark shim.
      if (section.dataset) section.dataset.kit = '';
      const tk = section.querySelector('.ss-tk');
      const q = s => tk.querySelector(s);
      const banner = q('[data-tk-banner]'), bannerText = q('[data-tk-banner-text]'), retry = q('[data-tk-retry]');
      const tabsEl = q('[data-tk-drawertabs]'), bodyEl = q('[data-tk-drawerbody]'), toggleEl = q('[data-tk-drawer-toggle]'), drawerEl = q('[data-tk-drawer]');
      const files = window.SynthStudioTrackerFiles.create({ ctx: o.ctx, tr, notice: say, signal: sig });

      // ---- state ----
      let context = null, active = false, disposed = false, gesturePending = false, failed = '', frame = 0, peakAt = -1e9, peakBuf = null;
      let editor = M.createEditor(M.emptySong({ channels: 4 })), doc = { name: '', path: '' }, forcedDirty = false;
      let editRev = 0, editorLoaded = false, loadingSong = false, reloadWanted = false, lastSnap = null, draftTimer = 0, draftChecked = false, shownTab = null;
      const lives = new Map();
      const sel = { pattern: 0, row: 0, channel: 0, field: 'note', digit: 0, sample: 1, order: 0, block: null };
      const modules = { editor: null, player: null };
      let samplesModule = null;
      const isModified = () => forcedDirty || !!editor.modified;
      const docName = () => String(doc.name || (editor.song.name || '').trim() || tr('tk_untitled')).replace(/[\\/:*?"<>|]+/g, '_');
      const isPlaying = () => [...lives.values()].some(r => r.ready && r.snap && r.snap.playing);

      const selection = {
          get: () => Object.assign({}, sel, { block: sel.block ? Object.assign({}, sel.block) : null }),
          set(partial) {
              const keys = [];
              for (const k of Object.keys(partial || {})) {
                  if (!Object.prototype.hasOwnProperty.call(sel, k)) continue;
                  let nv = partial[k];
                  if (k === 'block') nv = nv ? { row0: nv.row0 | 0, ch0: nv.ch0 | 0, row1: nv.row1 | 0, ch1: nv.ch1 | 0 } : null;
                  else if (k !== 'field') nv = nv | 0;
                  const same = k === 'block' ? JSON.stringify(nv) === JSON.stringify(sel.block) : nv === sel[k];
                  if (!same) { sel[k] = nv; keys.push(k); }
              }
              if (keys.length) emit('selection', selection.get(), keys);
          },
          on: fn => on('selection', fn)
      };
      function clampSelection() {
          const s = editor.song, fix = {};
          if (sel.pattern >= s.patterns.length) fix.pattern = s.patterns.length - 1;
          if (sel.channel >= s.channels) fix.channel = s.channels - 1;
          if (sel.order >= s.length) fix.order = s.length - 1;
          if (sel.block && Math.max(sel.block.ch0, sel.block.ch1) >= s.channels) fix.block = null;
          if (Object.keys(fix).length) selection.set(fix);
      }

      // ---- audio and engines ----
      function fail(key, vars) { failed = fmt(key, vars); refresh(); }
      function bootAudio() {
          if (context || disposed) return context;
          try { context = Host.createContext(); } catch (err) { console.error(err); fail('tk_err_audio'); return null; }
          return context;
      }
      const panelAudio = window.SynthStudioWorkspace.createPanelAudio(sig, refresh);
      function resumeContext() { panelAudio.resume(context); }
      function closeLive(owner) {
          const r = lives.get(owner);
          if (!r) return;
          lives.delete(owner);
          try { r.live.close(); } catch (_) { /* already closed */ }
          if (owner === 'editor') editorLoaded = false;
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
              onCrash: () => { if (lives.get(owner) === rec) { closeLive(owner); fail('tk_err_crash'); } },
              onError: (code, info) => {
                  if (lives.get(owner) !== rec) return;
                  if (code === 10) { closeLive(owner); fail('tk_err_engine', { engine }); return; }
                  console.warn('tracker engine error', code, info);
                  say(fmt('tk_err_engine', { engine }));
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
              if (lives.get(owner) === rec) { closeLive(owner); console.error(err); fail('tk_err_engine', { engine }); }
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
                  await rec.live.load(M.serialize(editor.song), { flags: Abi.LOAD.EDITOR, name: docName() + '.mod', position: { order: 0, row: 0 }, play: false });
              } while ((reloadWanted || rev !== editRev) && lives.get('editor') === rec && !disposed);
              editorLoaded = lives.get('editor') === rec;
              if (editorLoaded) emit('live', { owner: 'editor', engine: 'openmpt' });
          } catch (err) {
              if (err && ERR_CODES.indexOf(err.code) >= 0) report(err);
              else { console.error(err); fail('tk_err_engine', { engine: 'openmpt' }); }
          } finally { loadingSong = false; refresh(); }
      }
      function bootEditor() {
          if (disposed || !context || gesturePending || failed) return;
          const rec = lives.get('editor');
          if (rec) { if (rec.ready && !editorLoaded && !loadingSong) loadSong(); return; }
          ensureLive('openmpt', { owner: 'editor' }).then(() => loadSong()).catch(() => { /* fail() has shown it */ });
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
              if (peak > 0.01) peakAt = now;
              const flag = now - peakAt <= 100 ? '1' : '0';
              if (tk.dataset.tkPeak !== flag) tk.dataset.tkPeak = flag;
          }
          frame = requestAnimationFrame(tick);
      }

      // ---- document ----
      function report(err) {
          const code = err && err.code;
          if (code && ERR_CODES.indexOf(code) >= 0) say(tr('tk_err_' + code));
          else { console.error(err); say(tr('tk_err_edit')); }
      }
      function changed(syncs) {
          editRev++;
          const rec = lives.get('editor');
          if (rec && rec.ready && editorLoaded && !loadingSong) {
              for (const s of syncs || []) {
                  if (s && s.type === 'reload') { loadSong(); continue; }
                  try { rec.live.applySync(s, editor); } catch (err) { console.error(err); }
              }
          }
          clampSelection();
          scheduleDraft();
          emit('song', syncs || []);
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
          const first = song.orders[0] < song.patterns.length ? song.orders[0] : 0;
          selection.set({ pattern: first, order: 0, row: 0, channel: 0, field: 'note', digit: 0, block: null });
          emit('song', [{ type: 'reload' }]);
          const rec = lives.get('editor');
          if (rec && rec.ready) loadSong();
          if (dirty) scheduleDraft();
          refresh();
      }
      async function confirmReplace() { return !isModified() || ask(tr('mode_tracker'), tr('tk_replace_confirm')); }
      async function openBytes(bytes, name, opts) {
          const options = opts || {}, fileName = String(name || 'untitled.mod');
          const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          const toPlayer = () => {
              setView('player');
              return Promise.resolve(modules.player.open(u8, fileName, { path: options.path || '', files: options.files || [] })).then(() => true, err => { console.error(err); return false; });
          };
          if (options.view === 'player' && modules.player) return toPlayer();
          let song;
          try { song = M.parse(u8); } catch (err) {
              if (modules.player && err && (err.code === 'unsupported_format' || err.code === 'too_many_channels')) return toPlayer();
              say(fmt('tk_err_open', { name: fileName, engines: tr('tk_engine_editor') }));
              return false;
          }
          if (!(await confirmReplace()) || disposed) return false;
          setDocument(song, { name: fileName.replace(/\.[^.]*$/, ''), path: options.path || '' }, false);
          if (options.path && files.recent) files.recent.add(options.path, fileName);
          setView('editor');
          return true;
      }
      async function openFrom(list) {
          if (!list || !list.length) return false;
          const first = list[0];
          return openBytes(first.bytes, first.name, { path: first.path || '', files: list.slice(1).map(f => ({ name: f.name, bytes: f.bytes })) });
      }
      async function save(as) {
          if (prefs.view !== 'editor') return false;
          if (readonly()) { say(tr('readonly')); return false; }
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return false; }
          let path = as ? '' : doc.path;
          try { if (!path) path = await files.pickSave({ defaultName: docName() + '.mod', extension: 'mod' }); } catch (err) { console.error(err); say(tr('tk_err_file')); return false; }
          if (!path || disposed) return false;
          const rev = editRev;
          try { const res = await files.write(path, bytes); path = (res && res.path) || path; } catch (err) {
              if (err && err.name === 'AbortError') return false;
              console.error(err); say(tr('tk_err_save')); return false;
          }
          doc.path = path; doc.name = baseName(path);
          if (rev === editRev) {
              editor.markSaved(); forcedDirty = false;
              Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {});
          }
          if (files.recent) files.recent.add(path, doc.name + '.mod');
          say(fmt('tk_saved', { name: doc.name + '.mod' }));
          refresh();
          return true;
      }
      function download() {
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          files.download(docName() + '.mod', bytes, 'audio/x-mod');
      }

      // ---- drafts (spec 5.11) ----
      function scheduleDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 1500); }
      function saveDraftNow() {
          clearTimeout(draftTimer); draftTimer = 0;
          if (!isModified() || readonly()) return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (_) { return; }
          const name = docName();
          Promise.resolve().then(() => files.drafts.save(o.windowId, bytes, name)).catch(err => console.warn('tracker draft not saved', err));
      }
      let discarded = false;
      async function guardClose() {
          if (!isModified() || readonly()) return true;
          const ok = await ask(tr('mode_tracker'), tr('tk_close_confirm'));
          if (!ok) return false;
          discarded = true;
          Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {});
          return true;
      }
      async function checkDraft() {
          let d = null;
          try { d = await files.drafts.load(o.windowId); } catch (_) { return; }
          if (!d || !d.bytes || disposed) return;
          const time = d.savedAt ? new Date(d.savedAt).toLocaleString() : '';
          const ok = await ask(tr('tk_draft_title'), fmt('tk_draft_restore', { name: d.name || tr('tk_untitled'), time }));
          if (disposed) return;
          if (!ok) { Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {}); return; }
          let song;
          try { song = M.parse(d.bytes instanceof Uint8Array ? d.bytes : new Uint8Array(d.bytes)); } catch (_) { say(tr('tk_err_draft')); return; }
          setDocument(song, { name: d.name || '', path: '' }, true);
          say(tr('tk_draft_restored'));
      }

      // ---- drawer and toolbar registries ----
      const tabs = [];
      const currentTab = () => tabs.find(t => t.id === prefs.tab) || tabs[0] || null;
      function renderTabs() {
          tabsEl.querySelectorAll('[data-tk-tab-btn]').forEach(b => b.remove());
          for (const t of tabs) {
              const b = document.createElement('button');
              b.type = 'button'; b.className = 'ss-key is-small'; b.dataset.tkTabBtn = t.id; b.setAttribute('role', 'tab'); b.textContent = t.label;
              b.setAttribute('aria-selected', String(shownTab === t));
              tabsEl.insertBefore(b, toggleEl);
          }
      }
      function addTab(t) {
          if (!t || !t.id || tabs.some(x => x.id === t.id)) return;
          const panel = document.createElement('div');
          panel.className = 'ss-tk-tabpanel'; panel.dataset.tkTabpanel = t.id; panel.setAttribute('role', 'tabpanel'); panel.hidden = true;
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
          toggleEl.setAttribute('aria-expanded', String(prefs.drawer));
          const toggleLabel = tr(prefs.drawer ? 'tk_drawer_close' : 'tk_drawer_open');
          toggleEl.innerHTML = icon(prefs.drawer ? 'chevron-down' : 'chevron-up');
          toggleEl.title = toggleLabel;
          toggleEl.setAttribute('aria-label', toggleLabel);
          tabsEl.querySelectorAll('[data-tk-tab-btn]').forEach(b => b.setAttribute('aria-selected', String(!!next && b.dataset.tkTabBtn === next.id)));
          savePrefs();
      }
      const extraActions = new Map();
      // An action is a key in the device bar, or with a.items a titled group in the File menu.
      function addAction(a) {
          if (!a || !a.id || extraActions.has(a.id)) return;
          let el;
          if (a.items) {
              el = document.createElement('div');
              el.setAttribute('role', 'group');
              el.setAttribute('aria-label', a.label);
              el.innerHTML = '<hr><div class="ss-menu-title" aria-hidden="true">' + esc(a.label) + '</div>' +
                  a.items.map(x => '<button type="button" role="menuitem" data-tk-export="' + esc(x.value) + '">' + icon(a.icon) + '<span>' + esc(x.label) + '</span></button>').join('');
              q('[data-tk-filemore]').appendChild(el);
          } else {
              el = document.createElement('button');
              el.type = 'button';
              el.className = 'ss-key is-small ss-tk-act' + (a.primary ? ' is-primary' : '');
              el.title = a.label;
              el.innerHTML = a.icon ? icon(a.icon) + '<span>' + esc(a.label) + '</span>' : '<span>' + esc(a.label) + '</span>';
              q('[data-tk-actions]').appendChild(el);
          }
          el.dataset.tkAction = a.id;
          el.dataset.tkScope = a.view || 'both';
          extraActions.set(a.id, a);
          refresh();
      }
      // The drawer keys sit at the right end of the tool row of the shown view.
      function placeTabs() {
          const slot = tk.querySelector('[data-tk-viewhost="' + prefs.view + '"] [data-tk-drawerslot]');
          if (slot && tabsEl.parentElement !== slot) slot.appendChild(tabsEl);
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
          if (context && active) bootView();
          const m = modules[view];
          if (m && typeof m.render === 'function') { try { m.render(); } catch (err) { console.error(err); } }
          placeTabs();
          refresh();
          if (typeof o.onView === 'function') o.onView();
      }
      function closeOverlay(target) {
          const pop = tk.querySelector('[data-tk-popover]:not([hidden])');
          if (pop) { pop.hidden = true; return true; }
          if (prefs.drawer && (drawerEl.contains(target) || tabsEl.contains(target))) { showDrawer(false); toggleEl.focus(); return true; }
          return false;
      }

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
          tk.dataset.tkState = state;
          tk.dataset.tkView = prefs.view;
          tk.toggleAttribute('data-tk-ready', ready);
          const text = failed || (state === 'blocked' ? tr('tk_audio_blocked') : state === 'loading' && active ? tr('tk_loading') : '');
          bannerText.textContent = text;
          banner.hidden = !text;
          banner.dataset.tkTone = state;
          retry.hidden = !failed;
          const ro = readonly();
          tk.querySelectorAll('.ss-tk-bar [data-tk-action]').forEach(b => {
              const id = b.dataset.tkAction;
              if (id === 'view-editor' || id === 'view-player') { b.setAttribute('aria-pressed', String(id === 'view-' + prefs.view)); return; }
              b.disabled = ro && WRITE_ACTIONS.has(id);
              const scope = b.dataset.tkScope || (EDITOR_ONLY.has(id) ? 'editor' : 'both');
              b.hidden = scope !== 'both' && scope !== prefs.view;
          });
          q('[data-tk-dirty]').hidden = !isModified();
          const docEl = q('[data-tk-docstate]');
          docEl.textContent = prefs.view === 'editor' ? docName() + '.mod' : modules.player && modules.player.name ? modules.player.name() : '';
          docEl.title = docEl.textContent;
          q('[data-tk-summary]').textContent = prefs.view === 'editor' ? 'ProTracker ' + editor.song.channels + 'CH' : 'PLAYER';
          tk.querySelectorAll('[data-tk-viewhost]').forEach(h => { h.hidden = h.dataset.tkViewhost !== prefs.view; });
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
              tk.dataset.tkPeak = '0';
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
          for (const m of [modules.editor, modules.player, samplesModule]) { if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch (err) { console.error(err); } } }
          if (content) content.dispose();
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (context) { try { context.close(); } catch (_) { /* closed */ } }
          ac.abort();
          listeners.clear();
          section.innerHTML = '';
      }

      // ---- events ----
      for (const type of ['pointerdown', 'keydown', 'click']) tk.addEventListener(type, gestureBoot, { capture: true, signal: sig });
      retry.addEventListener('click', () => {
          failed = '';
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      }, { signal: sig });
      q('.ss-tk-bar').addEventListener('click', e => {
          const b = e.target.closest('[data-tk-action]');
          if (!b || b.disabled) return;
          const id = b.dataset.tkAction, extra = extraActions.get(id);
          if (extra) { try { extra.run(b); } catch (err) { console.error(err); } return; }
          toolbar(id).catch(err => { console.error(err); say(tr('tk_err_file')); });
      }, { signal: sig });
      async function toolbar(id) {
          if (id === 'view-editor' || id === 'view-player') { setView(id.slice(5)); return; }
          if (id === 'new') { if (await confirmReplace()) setDocument(M.emptySong({ channels: 4 }), {}, false); return; }
          if (id === 'open') { await openFrom(await files.pickOpen({ multiple: hasPlayer })); return; }
          if (id === 'upload') { await openFrom(await files.upload({ multiple: hasPlayer, accept: hasPlayer ? '' : '.mod' })); return; }
          if (id === 'save' || id === 'save-as') { await save(id === 'save-as'); return; }
          if (id === 'download') download();
      }
      const fileButton = q('[data-tk-file]');
      if (window.SynthStudioShell && window.SynthStudioShell.menu) window.SynthStudioShell.menu(fileButton, q('[data-tk-filemenu]'), { signal: sig });
      else q('[data-tk-filemenu]').hidden = true;
      // Canvases read their colours from the tokens; a new finish asks them to draw again.
      (o.root || section).addEventListener('ss-finish-change', () => emit('finish'), { signal: sig });
      tabsEl.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-tab-btn]');
          if (b) { const same = prefs.drawer && currentTab() && currentTab().id === b.dataset.tkTabBtn; showDrawer(!same, b.dataset.tkTabBtn); return; }
          if (e.target.closest('[data-tk-drawer-toggle]')) showDrawer(!prefs.drawer);
      }, { signal: sig });
      // Synth Studio's root handler returns early while the Tracker tab is shown; this one owns the keyboard.
      (o.root || section).addEventListener('keydown', e => {
          if (!active || disposed || e.isComposing) return;
          const t = e.target;
          if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !tk.contains(t)) return;
          const mod = e.ctrlKey || e.metaKey;
          if (mod && !e.altKey && String(e.key || '').toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); return; }
          if (e.defaultPrevented || e.altKey || typing(t)) return;
          if (e.key === 'Escape' && closeOverlay(t)) { e.preventDefault(); return; }
          if (!mod && (e.key === ' ' || e.key === 'Enter') && t && t.closest && t.closest('button, a[href], summary, [role="tab"]')) return;
          const m = modules[prefs.view];
          if (m && typeof m.keydown === 'function' && m.keydown(e)) e.preventDefault();
      }, { signal: sig });
      window.addEventListener('keyup', e => { const m = modules.editor; if (m && typeof m.keyup === 'function') m.keyup(e); }, { signal: sig });

      // ---- view context and modules ----
      const viewCtx = {
          tr, esc, fmt, signal: sig, notice: say, confirm: ask, readonly, blocked, root: tk, host: Host, files,
          active: () => active && !disposed, ensureLive, live, editor: () => editor, apply, undo: () => history(-1), redo: () => history(1), beforePlay, docName, refresh,
          selection, drawer: { addTab }, toolbar: { addAction }, view: () => prefs.view, setView, openBytes, on
      };
      if (window.SynthStudioTrackerEditor) modules.editor = window.SynthStudioTrackerEditor.create(viewCtx, q('[data-tk-viewhost="editor"]'));
      if (hasPlayer) modules.player = window.SynthStudioTrackerPlayer.create(viewCtx, q('[data-tk-viewhost="player"]'));
      const content = globalThis.SynthStudioTrackerContent ? globalThis.SynthStudioTrackerContent.create(viewCtx, { sendToArrange: o.sendToArrange }) : null;
      if (window.SynthStudioTrackerSamples) samplesModule = window.SynthStudioTrackerSamples.create(viewCtx);
      files.onDrop(tk, list => { if (!disposed) openFrom(list).catch(err => console.error(err)); });
      placeTabs();
      showDrawer(prefs.drawer);
      refresh();

      return {
          activate, stop: stopAll, isPlaying, isModified, guardClose, openBytes,
          song: () => editor.song, snapshot: () => lastSnap, view: () => prefs.view, live, dispose
      };
  }

  window.SynthStudioTracker = { create };
})();
