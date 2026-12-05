// Synth Studio Tracker: the ProTracker editor view (transport, pattern grid, keyboard, MIDI, jam, WAV export).
(function () {
  'use strict';
  const PREF_KEY = 'aurago:synth-studio:tracker-editor:1';
  const FIELDS = ['note', 'sample', 'effect', 'param'];
  const pad2 = n => String(n).padStart(2, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (_) { return {}; } }

  function create(v, container) {
      const M = window.SynthStudioTrackerModel, K = window.SynthStudioTrackerKeys, Abi = window.SynthStudioTrackerAbi;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const prefs = Object.assign({ octave: 2, step: 1, follow: true, amiga: 2, separation: 100, volume: 80 }, readPrefs());
      prefs.octave = clamp(prefs.octave | 0, K.OCTAVES.min, K.OCTAVES.max);
      const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) { /* private mode */ } };
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      let edit = false, midi = null, midiOn = false, lastSnap = null, clip = null, exporting = false, drag = null, solo = -1;
      let shownPattern = -1, shownChannels = 0, shown = null, playRow = -1, cursorEl = null, cursorRow = null;
      let rowEls = [], cellEls = [], vuEls = [], blockEls = [];
      const held = new Set(), mutes = new Set();

      const key = (action, label, cls) => '<button type="button" class="ss-tk-key' + (cls ? ' ' + cls : '') + '" data-tk-action="' + action + '">' + esc(tr(label)) + '</button>';
      const toggle = (action, label, on) => '<button type="button" class="ss-tk-key ss-tk-toggle" data-tk-action="' + action + '" aria-pressed="' + on + '"><span class="ss-tk-led" aria-hidden="true"></span>' + esc(tr(label)) + '</button>';
      const num = (name, label, min, max) => '<label class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr(label)) + '</span><input type="number" data-tk-num="' + name + '" min="' + min + '" max="' + max + '" step="1" inputmode="numeric"></label>';
      const knob = (name, label, max, def) => '<label class="ss-tk-field ss-tk-knob"><span class="ss-tk-sil">' + esc(tr(label)) + '</span><input type="range" data-ss-kind="knob" data-tk-knob="' + name + '" min="0" max="' + max + '" step="1" value="' + prefs[name] + '" data-ss-default="' + def + '"></label>';
      container.innerHTML = '<div class="ss-tk-editor">' +
          '<div class="ss-tk-transport" role="toolbar" aria-label="' + esc(tr('tk_transport')) + '">' +
              '<div class="ss-tk-group">' + key('play-song', 'tk_play_song', 'is-primary') + key('play-pattern', 'tk_play_pattern') + key('stop', 'tk_stop') +
                  '<button type="button" class="ss-tk-key ss-tk-rec" data-tk-action="record" aria-pressed="false" title="' + esc(tr('tk_record_hint')) + '"><span class="ss-tk-led" aria-hidden="true"></span>' + esc(tr('tk_edit_mode')) + '</button></div>' +
              '<div class="ss-tk-lcd"><span>' + esc(tr('tk_pos')) + ' <b data-tk-out="pos">00</b></span><span>' + esc(tr('tk_pat')) + ' <b data-tk-out="pat">00</b></span><span>' + esc(tr('tk_row')) + ' <b data-tk-out="row">00</b></span></div>' +
              '<div class="ss-tk-group">' + num('speed', 'tk_speed', 1, 31) + num('bpm', 'tk_bpm', 32, 255) + num('step', 'tk_edit_step', 0, 16) + '</div>' +
              '<div class="ss-tk-group"><span class="ss-tk-sil">' + esc(tr('tk_octave')) + '</span>' +
                  '<button type="button" class="ss-tk-key" data-tk-action="octave-down" aria-label="' + esc(tr('tk_octave_down')) + '">-</button>' +
                  '<output class="ss-tk-out" data-tk-out="octave">' + prefs.octave + '</output>' +
                  '<button type="button" class="ss-tk-key" data-tk-action="octave-up" aria-label="' + esc(tr('tk_octave_up')) + '">+</button></div>' +
              '<label class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr('tk_amiga')) + '</span><select data-tk-ctl="amiga">' +
                  [[2, 'A500'], [3, 'A1200'], [0, tr('tk_filter_off')]].map(o => '<option value="' + o[0] + '"' + (o[0] === prefs.amiga ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>' +
              knob('separation', 'tk_stereo', 200, 100) + knob('volume', 'tk_volume_master', 100, 80) +
              '<div class="ss-tk-group">' + toggle('follow', 'tk_follow', !!prefs.follow) + toggle('midi', 'tk_midi', false) + key('undo', 'tk_undo') + key('redo', 'tk_redo') + '</div>' +
          '</div>' +
          '<div class="ss-tk-body">' +
              '<aside class="ss-tk-side" data-tk-orders-host></aside>' +
              '<section class="ss-tk-gridwrap" data-tk-gridwrap><div class="ss-tk-gridhead" data-tk-gridhead></div>' +
                  '<div class="ss-tk-grid" data-tk-grid tabindex="0" role="grid" aria-label="' + esc(tr('tk_pattern')) + '"></div></section>' +
              '<aside class="ss-tk-side" data-tk-samples-host></aside>' +
          '</div></div>';
      const $ = s => container.querySelector(s);
      const root = $('.ss-tk-editor'), grid = $('[data-tk-grid]'), head = $('[data-tk-gridhead]'), wrap = $('[data-tk-gridwrap]');
      const outs = {};
      container.querySelectorAll('[data-tk-out]').forEach(el => { outs[el.dataset.tkOut] = el; });
      const out = (name, text) => { const el = outs[name]; if (el && el.textContent !== text) el.textContent = text; };
      const btn = action => container.querySelector('[data-tk-action="' + action + '"]');
      const song = () => v.editor().song;
      const sel = () => v.selection.get();
      const editLive = () => (v.root.hasAttribute('data-tk-ready') && v.view() === 'editor' ? v.live('editor') : null);
      const lists = window.SynthStudioTrackerLists.create(v, { orders: $('[data-tk-orders-host]'), samples: $('[data-tk-samples-host]') });

      // ---- grid ----
      function build(channels) {
          let html = '';
          for (let r = 0; r < K.ROWS; r++) {
              html += '<div class="ss-tk-row' + (r % 16 === 0 ? ' is-bar' : r % 4 === 0 ? ' is-beat' : '') + '" data-row="' + r + '" role="row"><span class="ss-tk-rownum" role="rowheader">' + pad2(r) + '</span>';
              for (let c = 0; c < channels; c++) {
                  html += '<span class="ss-tk-cell" role="gridcell">';
                  for (const f of FIELDS) html += '<span class="ss-tk-f ss-tk-f-' + f + '" data-tk-cell data-row="' + r + '" data-ch="' + c + '" data-field="' + f + '"></span>';
                  html += '</span>';
              }
              html += '</div>';
          }
          grid.innerHTML = html;
          let hh = '<span class="ss-tk-rownum"></span>';
          for (let c = 0; c < channels; c++) {
              hh += '<span class="ss-tk-chead" data-tk-chead="' + c + '"><span class="ss-tk-chnum">' + (c + 1) + '</span>' +
                  '<button type="button" class="ss-tk-mini" data-tk-mute="' + c + '" aria-pressed="false" aria-label="' + esc(fmt('tk_mute_ch', { n: c + 1 })) + '">M</button>' +
                  '<button type="button" class="ss-tk-mini" data-tk-solo="' + c + '" aria-pressed="false" aria-label="' + esc(fmt('tk_solo_ch', { n: c + 1 })) + '">S</button>' +
                  '<span class="ss-tk-vu" data-tk-vu="' + c + '"><i></i></span></span>';
          }
          head.innerHTML = hh;
          wrap.style.setProperty('--ss-tk-ch', String(channels));
          rowEls = Array.from(grid.children);
          cellEls = Array.from(grid.querySelectorAll('[data-tk-cell]'));
          vuEls = Array.from(head.querySelectorAll('[data-tk-vu]'));
          shownChannels = channels; shown = null; playRow = -1; cursorEl = null; cursorRow = null; blockEls = [];
          for (const c of [...mutes]) if (c >= channels) mutes.delete(c);
          if (solo >= channels) solo = -1;
          applyMutes();
      }
      function paintField(el, text, dim) { if (!el) return; if (el.textContent !== text) el.textContent = text; el.classList.toggle('is-dim', dim); }
      function paintGrid() {
          const s = song(), at = sel();
          if (s.channels !== shownChannels) build(s.channels);
          if (at.pattern !== shownPattern) { shownPattern = at.pattern; shown = null; if (rowEls[playRow]) rowEls[playRow].classList.remove('is-play'); playRow = -1; }
          const words = s.patterns[shownPattern];
          if (!words) return;
          for (let i = 0; i < words.length; i++) {
              if (shown && shown[i] === words[i]) continue;
              const t = K.cellText(words[i]), b = i * 4;
              paintField(cellEls[b], t.note, t.note === '---');
              paintField(cellEls[b + 1], t.sample, t.sample === '..');
              paintField(cellEls[b + 2], t.effect, t.effect === '.');
              paintField(cellEls[b + 3], t.param, t.param === '..');
          }
          shown = Uint32Array.from(words);
          paintCursor(); paintBlock(); paintPlay(lastSnap);
      }
      function paintCursor() {
          const at = sel(), el = cellEls[(at.row * shownChannels + at.channel) * 4 + Math.max(0, FIELDS.indexOf(at.field))] || null;
          if (cursorEl !== el) { if (cursorEl) cursorEl.classList.remove('is-cursor'); cursorEl = el; if (el) el.classList.add('is-cursor'); }
          if (el) el.dataset.digit = String(at.digit | 0);
          const row = rowEls[at.row] || null;
          if (cursorRow !== row) { if (cursorRow) cursorRow.classList.remove('is-cursor-row'); cursorRow = row; if (row) row.classList.add('is-cursor-row'); }
      }
      function paintBlock() {
          blockEls.forEach(el => el.classList.remove('is-sel'));
          blockEls = [];
          const b = K.normBlock(sel().block, shownChannels);
          if (!b) return;
          for (let r = b.row0; r <= b.row1; r++) {
              for (let c = b.ch0; c <= b.ch1; c++) {
                  const el = cellEls[(r * shownChannels + c) * 4];
                  if (el && el.parentElement) { el.parentElement.classList.add('is-sel'); blockEls.push(el.parentElement); }
              }
          }
      }
      function paintPlay(snap) {
          const row = snap && snap.playing && snap.pattern === shownPattern ? snap.row : -1;
          if (row === playRow) return;
          if (rowEls[playRow]) rowEls[playRow].classList.remove('is-play');
          playRow = row;
          if (rowEls[row]) { rowEls[row].classList.add('is-play'); if (prefs.follow) reveal(row, true); }
      }
      // The header is sticky inside the scroller, so the visible rows start below it.
      function reveal(row, centre) {
          const el = rowEls[row];
          if (!el) return;
          const top = el.offsetTop, h = el.offsetHeight, headH = head.offsetHeight, view = wrap.clientHeight - headH;
          if (centre) wrap.scrollTop = Math.max(0, top - headH - (view - h) / 2);
          else if (top - headH < wrap.scrollTop) wrap.scrollTop = top - headH;
          else if (top + h > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = top + h - wrap.clientHeight;
      }
      function paintVu(snap) {
          const vu = snap && snap.vu;
          vuEls.forEach((el, c) => { const lv = vu ? Math.max(vu[c * 2] || 0, vu[c * 2 + 1] || 0) : 0; el.style.setProperty('--ss-tk-vu', Math.min(1, lv).toFixed(3)); });
      }
      function paintLcd() {
          const at = sel(), p = !!(lastSnap && lastSnap.playing);
          out('pos', pad2(p ? lastSnap.order : at.order));
          out('pat', pad2(p ? lastSnap.pattern : at.pattern));
          out('row', pad2(p ? lastSnap.row : at.row));
      }
      function paintSettings(force) {
          const t = M.initialTempo(song());
          for (const [name, value] of [['speed', t.speed], ['bpm', t.bpm], ['step', prefs.step]]) {
              const el = $('[data-tk-num="' + name + '"]');
              if (el && (force || document.activeElement !== el)) el.value = String(value);
          }
          out('octave', String(prefs.octave));
      }
      function paintTransport() {
          const ed = v.editor(), ro = v.readonly();
          root.classList.toggle('is-edit', edit);
          btn('record').setAttribute('aria-pressed', String(edit));
          btn('record').disabled = ro;
          btn('follow').setAttribute('aria-pressed', String(!!prefs.follow));
          btn('midi').setAttribute('aria-pressed', String(midiOn));
          btn('undo').disabled = ro || !ed.canUndo();
          btn('redo').disabled = ro || !ed.canRedo();
      }
      function render() { paintGrid(); lists.render(true); paintSettings(true); paintTransport(); paintLcd(); paintVu(lastSnap); }

      // ---- engine output ----
      function applyMutes() {
          const live = v.live('editor');
          for (let c = 0; c < shownChannels; c++) {
              const muted = solo >= 0 ? c !== solo : mutes.has(c);
              if (live) live.mute(c, muted);
              const m = head.querySelector('[data-tk-mute="' + c + '"]'), s = head.querySelector('[data-tk-solo="' + c + '"]'), h = head.querySelector('[data-tk-chead="' + c + '"]');
              if (m) m.setAttribute('aria-pressed', String(solo < 0 && mutes.has(c)));
              if (s) s.setAttribute('aria-pressed', String(solo === c));
              if (h) h.classList.toggle('is-muted', muted);
          }
      }
      function applyOutput() {
          const live = v.live('editor');
          if (!live) return;
          live.setCtl(Abi.CTL.AMIGA_FILTER, prefs.amiga);
          live.setCtl(Abi.CTL.STEREO_SEPARATION, prefs.separation);
          live.setVolume(prefs.volume / 100);
          applyMutes();
      }
      function playSong() {
          const live = editLive();
          if (!live) { v.notice(tr('tk_loading')); return; }
          v.beforePlay();
          live.stop();
          live.setPosition(sel().order, 0);
          live.play();
      }
      function playPattern() {
          const live = editLive();
          if (!live) { v.notice(tr('tk_loading')); return; }
          v.beforePlay();
          live.playPattern(sel().pattern, 0);
      }
      function stop() { const live = v.live('editor'); if (live) live.stop(); releaseAll(); }
      function jam(id, note) {
          const live = editLive();
          if (!live) return;
          live.noteOn(id, sel().sample, note, 1);
          held.add(id);
      }
      function release(id) { if (!held.has(id)) return; held.delete(id); const live = v.live('editor'); if (live) live.noteOff(id); }
      function releaseAll() { for (const id of [...held]) release(id); }

      // ---- editing ----
      const cellOp = (at, word) => ({ type: 'cells', cells: [{ pattern: at.pattern, row: at.row, channel: at.channel, word }] });
      const wordAt = at => song().patterns[at.pattern][at.row * song().channels + at.channel] >>> 0;
      const blockOrCell = at => at.block || { row0: at.row, row1: at.row, ch0: at.channel, ch1: at.channel };
      function extend(at, row, ch) { const b = at.block || { row0: at.row, ch0: at.channel, row1: at.row, ch1: at.channel }; return { row0: b.row0, ch0: b.ch0, row1: row, ch1: ch }; }
      function setEdit(on) { edit = !!on && !v.readonly(); paintTransport(); }
      function advance() { if (prefs.step) v.selection.set({ row: (sel().row + prefs.step) % K.ROWS }); }
      function moveTo(row, select) {
          const at = sel(), r = clamp(row, 0, K.ROWS - 1), patch = { row: r };
          if (select) patch.block = extend(at, r, at.block ? at.block.ch1 : at.channel);
          else if (at.block) patch.block = null;
          v.selection.set(patch);
      }
      function writeNote(note) {
          const at = sel(), old = wordAt(at), word = K.writeNote(old, note, at.sample);
          if (word === old || v.apply(cellOp(at, word))) advance();
      }
      function noteKey(code, repeat) {
          const note = K.noteForCode(code, prefs.octave);
          if (!note || repeat) return true;
          jam('kb:' + code, note);
          if (edit && sel().field === 'note') writeNote(note);
          return true;
      }
      function hexKey(value) {
          const at = sel(), word = K.writeHex(wordAt(at), at.field, at.digit, value);
          if (word >= 0 && v.apply(cellOp(at, word))) advance();
      }
      function clear() { const at = sel(); if (v.apply(cellOp(at, K.clearField(wordAt(at), at.field)))) advance(); }
      function insertRow(all) { const at = sel(), op = { type: 'insertRow', pattern: at.pattern, row: at.row }; if (!all) op.channel = at.channel; v.apply(op); }
      function deleteRow(all) {
          const at = sel(), row = at.row > 0 ? at.row - 1 : 0, op = { type: 'deleteRow', pattern: at.pattern, row };
          if (!all) op.channel = at.channel;
          if (v.apply(op) && at.row > 0) v.selection.set({ row });
      }
      function copy() { const at = sel(); clip = K.copyBlock(song().patterns[at.pattern], song().channels, blockOrCell(at)); }
      function cut() { const at = sel(); copy(); v.apply({ type: 'cells', cells: K.clearCells(at.pattern, blockOrCell(at), song().channels) }); }
      function paste() { if (!clip) return; const at = sel(); const cells = K.pasteCells(clip, at.pattern, at.row, at.channel, song().channels); if (cells.length) v.apply({ type: 'cells', cells }); }
      function transpose(semis) {
          const at = sel(), cells = K.transposeCells(song().patterns[at.pattern], song().channels, at.pattern, blockOrCell(at), semis);
          if (cells.length) v.apply({ type: 'cells', cells });
      }
      function octave(dir) { prefs.octave = clamp(prefs.octave + dir, K.OCTAVES.min, K.OCTAVES.max); savePrefs(); paintSettings(); }
      function cursor(dir, select) {
          const at = sel(), ch = song().channels;
          if (select) { const c = clamp((at.block ? at.block.ch1 : at.channel) + dir, 0, ch - 1); v.selection.set({ block: extend(at, at.block ? at.block.row1 : at.row, c) }); return true; }
          v.selection.set(Object.assign(K.stepCursor(at.field, at.digit, at.channel, dir, ch), { block: null }));
          return true;
      }
      function channel(dir) {
          const c = sel().channel + dir;
          if (c < 0 || c >= song().channels) return false;
          v.selection.set({ channel: c, field: 'note', digit: 0, block: null });
          return true;
      }
      function numChanged(t) {
          const name = t.dataset.tkNum, n = Math.round(Number(t.value));
          if (name === 'step') { prefs.step = Number.isFinite(n) ? clamp(n, 0, 16) : prefs.step; savePrefs(); paintSettings(true); return; }
          const cur = M.initialTempo(song());
          const speed = name === 'speed' ? clamp(n, 1, 31) : cur.speed, bpm = name === 'bpm' ? clamp(n, 32, 255) : cur.bpm;
          if (!Number.isFinite(n) || !v.apply({ type: 'tempo', speed, bpm })) paintSettings(true);
      }

      // ---- keyboard (called by the panel; true = handled) ----
      function keydown(e) {
          const at = sel();
          const a = K.keyAction(e.code, e.key, { ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey }, { field: at.field });
          if (!a) return false;
          switch (a.type) {
              case 'undo': v.undo(); return true;
              case 'redo': v.redo(); return true;
              case 'edit': setEdit(!edit); return true;
              case 'playStop': if (lastSnap && lastSnap.playing) stop(); else playSong(); return true;
              case 'playPattern': playPattern(); return true;
              case 'octave': octave(a.dir); return true;
              case 'note': return noteKey(a.key, e.repeat);
              default: break;
          }
          if (!(document.activeElement === grid || grid.contains(document.activeElement))) return false;
          switch (a.type) {
              case 'move': moveTo(Math.abs(a.rows) === 1 && !a.select ? (at.row + a.rows + K.ROWS) % K.ROWS : at.row + a.rows, a.select); return true;
              case 'row': moveTo(a.row, a.select); return true;
              case 'cursor': return cursor(a.dir, a.select);
              case 'channel': return channel(a.dir);
              case 'copy': copy(); return true;
              default: break;
          }
          if (!edit || v.readonly()) return false;
          switch (a.type) {
              case 'hex': hexKey(a.value); return true;
              case 'clear': clear(); return true;
              case 'insertRow': insertRow(a.all); return true;
              case 'deleteRow': deleteRow(a.all); return true;
              case 'cut': cut(); return true;
              case 'paste': paste(); return true;
              case 'transpose': transpose(a.semis); return true;
              default: return false;
          }
      }
      function keyup(e) { if (e && e.code) release('kb:' + e.code); }

      // ---- MIDI ----
      function midiNote(pitch, on) {
          const id = 'midi:' + pitch;
          if (!on) { release(id); return; }
          if (!v.active()) return;
          const note = K.midiToNote(pitch);
          if (!note) return;
          jam(id, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
      }
      async function toggleMidi() {
          if (midiOn) { try { midi.disconnect(); } catch (_) { /* already gone */ } midiOn = false; paintTransport(); return; }
          if (!window.SynthStudioMIDI) { v.notice(tr('tk_midi_unsupported')); return; }
          if (!midi) {
              midi = window.SynthStudioMIDI.create({
                  onNoteOn: ev => midiNote(ev.pitch, true), onNoteOff: ev => midiNote(ev.pitch, false),
                  onController: () => {}, onState: () => {}
              });
          }
          try {
              const inputs = await midi.connect();
              if (!inputs || !inputs.length) { v.notice(tr('tk_midi_none')); return; }
              await midi.select(inputs[0].id);
              midiOn = true;
              v.notice(fmt('tk_midi_connected', { name: inputs[0].name || inputs[0].id }));
          } catch (err) {
              v.notice(tr(err && err.code === 'E_MIDI_DENIED' ? 'tk_midi_denied' : 'tk_midi_unsupported'));
          } finally { paintTransport(); }
      }

      // ---- WAV export (toolbar action + popover) ----
      const pop = document.createElement('div');
      pop.className = 'ss-tk-popover'; pop.dataset.tkPopover = ''; pop.hidden = true; pop.setAttribute('role', 'menu');
      pop.innerHTML = '<button type="button" role="menuitem" data-tk-export="song">' + esc(tr('tk_export_song')) + '</button>' +
          '<button type="button" role="menuitem" data-tk-export="pattern">' + esc(tr('tk_export_pattern')) + '</button>';
      v.root.appendChild(pop);
      function toggleExport(anchor) {
          pop.hidden = !pop.hidden;
          if (pop.hidden || !anchor) return;
          const r = anchor.getBoundingClientRect(), base = v.root.getBoundingClientRect();
          pop.style.left = Math.round(r.left - base.left) + 'px';
          pop.style.top = Math.round(r.bottom - base.top + 4) + 'px';
          pop.querySelector('button').focus();
      }
      async function exportWav(mode) {
          if (exporting) return;
          exporting = true;
          try {
              const at = sel(), job = { engine: 'openmpt', flags: Abi.LOAD.EDITOR, maxSeconds: 900, name: v.docName() + '.mod',
                  ctl: [[Abi.CTL.AMIGA_FILTER, prefs.amiga], [Abi.CTL.STEREO_SEPARATION, prefs.separation]] };
              if (mode === 'pattern') { const ps = M.patternSong(song(), at.pattern); job.bytes = M.serialize(ps.song); job.speed = ps.speed; job.bpm = ps.bpm; }
              else job.bytes = M.serialize(song());
              v.notice(tr('tk_exporting'));
              const res = await v.host.renderer().render(job);
              v.files.download(v.docName() + (mode === 'pattern' ? '-p' + pad2(at.pattern) : '') + '.wav', new Uint8Array(res.wav), 'audio/wav');
          } catch (err) {
              console.warn('tracker export failed', err);
              v.notice(tr('tk_err_export'));
          } finally { exporting = false; }
      }
      v.toolbar.addAction({ id: 'export-wav', label: tr('tk_export_wav'), view: 'editor', run: anchor => toggleExport(anchor) });
      pop.addEventListener('click', e => { const b = e.target.closest('[data-tk-export]'); if (!b) return; pop.hidden = true; exportWav(b.dataset.tkExport); }, { signal: sig });
      document.addEventListener('pointerdown', e => {
          if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-tk-action="export-wav"]')) pop.hidden = true;
      }, { signal: sig });

      // ---- events ----
      function run(id) {
          switch (id) {
              case 'play-song': playSong(); break;
              case 'play-pattern': playPattern(); break;
              case 'stop': stop(); break;
              case 'record': setEdit(!edit); grid.focus({ preventScroll: true }); break;
              case 'octave-up': octave(1); break;
              case 'octave-down': octave(-1); break;
              case 'follow': prefs.follow = !prefs.follow; savePrefs(); paintTransport(); break;
              case 'midi': toggleMidi(); break;
              case 'undo': v.undo(); break;
              case 'redo': v.redo(); break;
              default: break;
          }
      }
      container.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-action]');
          if (b && container.contains(b)) { if (!b.disabled) run(b.dataset.tkAction); return; }
          const m = e.target.closest('[data-tk-mute]');
          if (m) { const c = +m.dataset.tkMute; if (mutes.has(c)) mutes.delete(c); else mutes.add(c); solo = -1; applyMutes(); return; }
          const s = e.target.closest('[data-tk-solo]');
          if (s) { const c = +s.dataset.tkSolo; solo = solo === c ? -1 : c; applyMutes(); }
      }, { signal: sig });
      container.addEventListener('change', e => {
          const t = e.target;
          if (t.matches('[data-tk-num]')) numChanged(t);
          else if (t.matches('[data-tk-ctl="amiga"]')) { prefs.amiga = Number(t.value) | 0; savePrefs(); applyOutput(); }
      }, { signal: sig });
      container.addEventListener('input', e => {
          const t = e.target;
          if (t.matches('[data-tk-knob]')) { prefs[t.dataset.tkKnob] = Number(t.value) | 0; savePrefs(); applyOutput(); }
      }, { signal: sig });
      grid.addEventListener('pointerdown', e => {
          const f = e.button === 0 && e.target.closest('[data-tk-cell]');
          if (!f) return;
          const row = +f.dataset.row, ch = +f.dataset.ch, at = sel();
          if (e.shiftKey) { v.selection.set({ block: extend(at, row, ch) }); return; }
          const r = f.getBoundingClientRect(), two = f.dataset.field === 'sample' || f.dataset.field === 'param';
          v.selection.set({ row, channel: ch, field: f.dataset.field, digit: two && e.clientX > r.left + r.width / 2 ? 1 : 0, block: null });
          drag = { row, ch };
      }, { signal: sig });
      grid.addEventListener('pointermove', e => {
          if (!drag || !(e.buttons & 1)) return;
          const f = e.target.closest('[data-tk-cell]');
          if (!f) return;
          const row = +f.dataset.row, ch = +f.dataset.ch;
          if (row !== drag.row || ch !== drag.ch || sel().block) v.selection.set({ block: { row0: drag.row, ch0: drag.ch, row1: row, ch1: ch } });
      }, { signal: sig });
      window.addEventListener('pointerup', () => { drag = null; }, { signal: sig });
      window.addEventListener('blur', releaseAll, { signal: sig });
      v.on('song', () => { paintGrid(); lists.render(); paintSettings(); paintTransport(); paintLcd(); });
      v.on('snapshot', (snap, owner) => {
          if (owner !== 'editor') return;
          lastSnap = snap;
          if (prefs.follow && snap.playing && snap.pattern !== sel().pattern && snap.pattern < song().patterns.length) v.selection.set({ pattern: snap.pattern, order: snap.order });
          paintPlay(snap); paintVu(snap); paintLcd();
      });
      v.on('live', info => { if (info && info.owner === 'editor') applyOutput(); });
      v.selection.on((s, keys) => {
          if (keys.indexOf('pattern') >= 0) paintGrid();
          else {
              if (keys.some(k => k === 'row' || k === 'channel' || k === 'field' || k === 'digit')) paintCursor();
              if (keys.indexOf('block') >= 0) paintBlock();
          }
          if (keys.indexOf('row') >= 0 || keys.indexOf('channel') >= 0) reveal(s.row, false);
          paintLcd();
      });

      paintGrid(); paintSettings(true); paintTransport(); paintLcd();
      return {
          render,
          focus() { grid.focus({ preventScroll: true }); },
          keydown,
          keyup,
          dispose() {
              releaseAll();
              if (midi) { try { midi.dispose(); } catch (_) { /* already closed */ } midi = null; }
              lists.dispose();
              pop.remove();
              ac.abort();
              container.innerHTML = '';
          }
      };
  }

  window.SynthStudioTrackerEditor = { create };
})();
