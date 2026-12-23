// SPDX-License-Identifier: MIT
// Synth Studio Tracker: the Demos menu and Send to Arrange (plan 6). A view module created by the
// panel: SynthStudioTrackerContent.create(viewCtx, {sendToArrange}) -> {dispose()}.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerContent = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const ARRANGE_LIMIT = 1024 * 1024;
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';

  function create(view, opts) {
      const o = opts || {};
      const tr = view.tr;
      const host = view.host;
      const Model = root.SynthStudioTrackerModel;
      const base = (host.ASSETS && host.ASSETS.demos) || '/js/desktop/apps/tracker-demos/';
      const versioned = (url) => (typeof host.versioned === 'function' ? host.versioned(url) : url);
      let disposed = false;
      let demoList = null;
      let demoLoading = null;
      let demoBusy = false;
      let sending = false;
      let open = null; // {menu, button} of the open menu

      const listen = (el, type, fn, capture) => el.addEventListener(type, fn, { signal: view.signal, capture: !!capture });
      const button = (id) => view.root.querySelector('[data-tk-action="' + id + '"]');
      const items = (m) => Array.prototype.slice.call(m.querySelectorAll('[role=menuitem]'));

      function makeMenu(id, attr) {
          const b = button(id);
          if (!b) return null;
          let m = view.root.querySelector('[' + attr + ']');
          if (!m) {
              m = root.document.createElement('div');
              m.className = 'ss-menu ss-tk-menu';
              m.setAttribute(attr, '');
              m.setAttribute('role', 'menu');
              m.hidden = true;
              b.insertAdjacentElement('afterend', m);
          }
          b.setAttribute('aria-haspopup', 'menu');
          return { menu: m, button: b };
      }

      function closeMenu(refocus) {
          if (!open) return;
          const ref = open;
          open = null;
          ref.menu.hidden = true;
          ref.button.setAttribute('aria-expanded', 'false');
          if (refocus && !ref.button.disabled) ref.button.focus();
      }

      function showMenu(ref, entries) {
          closeMenu(false);
          ref.menu.textContent = '';
          for (const e of entries) {
              const it = root.document.createElement('button');
              it.type = 'button';
              it.setAttribute('role', 'menuitem');
              it.tabIndex = -1;
              for (const [k, v] of Object.entries(e.data)) it.setAttribute(k, v);
              const t = root.document.createElement('b');
              t.textContent = e.title;
              it.appendChild(t);
              if (e.sub) {
                  const s = root.document.createElement('small');
                  s.textContent = e.sub;
                  it.appendChild(s);
              }
              ref.menu.appendChild(it);
          }
          ref.menu.hidden = false;
          place(ref);
          ref.button.setAttribute('aria-expanded', 'true');
          open = ref;
          const first = items(ref.menu)[0];
          if (first) first.focus();
      }

      // The menu is positioned against .ss-app: under its key, right aligned, inside the window.
      function place(ref) {
          const app = ref.menu.closest && ref.menu.closest('.ss-app');
          if (!app) return;
          const box = app.getBoundingClientRect(), from = ref.button.getBoundingClientRect();
          const top = Math.round(from.bottom - box.top + 6);
          ref.menu.style.top = top + 'px';
          ref.menu.style.maxHeight = Math.max(120, Math.round(box.height - top - 8)) + 'px';
          ref.menu.style.left = Math.round(Math.max(8, Math.min(from.right - box.left - ref.menu.offsetWidth, box.width - ref.menu.offsetWidth - 8))) + 'px';
      }

      // ---- demos ------------------------------------------------------------------------------
      function loadDemoList() {
          if (demoList) return Promise.resolve(demoList);
          if (!demoLoading) {
              demoLoading = root.fetch(versioned(base + 'demos.json'), { signal: view.signal }).then((r) => {
                  if (!r.ok) throw new Error('http ' + r.status);
                  return r.json();
              }).then((list) => {
                  if (!Array.isArray(list) || !list.length) throw new Error('empty');
                  demoList = list;
                  return list;
              }).finally(() => { demoLoading = null; });
          }
          return demoLoading;
      }

      const clock = (s) => {
          const t = Math.round(Number(s) || 0);
          return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
      };

      async function toggleDemos() {
          if (open && open.menu.hasAttribute('data-tk-demomenu')) { closeMenu(true); return; }
          if (demoBusy || disposed) return;
          const ref = makeMenu('demos', 'data-tk-demomenu');
          if (!ref) return;
          try { await loadDemoList(); } catch (_err) { if (!disposed) view.notice(tr('tk_demo_failed')); return; }
          if (disposed) return;
          showMenu(ref, demoList.map((d, i) => ({
              title: String(d.title || d.file),
              sub: [d.style, tr('tk_demo_channels', { n: d.channels }), clock(d.seconds)].filter(Boolean).join(DOT),
              data: { 'data-tk-demo': String(i) }
          })));
      }

      async function loadDemo(d) {
          if (!d || !d.file || demoBusy || disposed) return;
          closeMenu(true);
          demoBusy = true;
          try {
              let bytes;
              try {
                  const r = await root.fetch(versioned(base + String(d.file).replace(/^\/+/, '')), { signal: view.signal });
                  if (!r.ok) throw new Error('http ' + r.status);
                  bytes = new Uint8Array(await r.arrayBuffer());
              } catch (_err) {
                  if (!disposed) view.notice(tr('tk_demo_failed'));
                  return;
              }
              if (disposed) return;
              const ed = view.editor();
              if (ed && ed.modified && !(await view.confirm(tr('tk_demo_menu'), tr('tk_demo_replace')))) return;
              if (disposed) return;
              await view.openBytes(bytes, String(d.file), { view: 'editor' });
              if (!disposed) view.notice(tr('tk_demo_loaded', { title: String(d.title || d.file) }));
          } catch (_err) {
              if (!disposed) view.notice(tr('tk_demo_failed'));
          } finally {
              demoBusy = false;
          }
      }

      // ---- Send to Arrange --------------------------------------------------------------------
      function currentPattern(song, sel) {
          const p = sel && Number.isInteger(sel.pattern) ? sel.pattern : song.orders[0];
          return Math.max(0, Math.min(song.patterns.length - 1, p));
      }

      function toggleArrange() {
          if (open && open.menu.hasAttribute('data-tk-arrmenu')) { closeMenu(true); return; }
          if (sending || disposed) return;
          const ref = makeMenu('send-arrange', 'data-tk-arrmenu');
          if (!ref) return;
          const ed = view.editor();
          const song = ed && ed.song;
          const p = song ? currentPattern(song, view.selection.get()) : 0;
          showMenu(ref, [
              { title: tr('tk_arr_song'), sub: song ? tr('tk_arr_mode_song') + DOT + song.length : '', data: { 'data-tk-arr': 'song' } },
              { title: tr('tk_arr_pattern'), sub: tr('tk_arr_mode_pattern') + DOT + String(p).padStart(2, '0'), data: { 'data-tk-arr': 'pattern' } }
          ]);
      }

      function peakOf(buffer) {
          let peak = 0;
          for (let c = 0; c < buffer.numberOfChannels; c++) {
              const d = buffer.getChannelData(c);
              for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > peak) peak = v; }
          }
          return peak;
      }

      async function sendToArrange(mode) {
          closeMenu(true);
          if (sending || disposed || view.blocked()) return;
          if (view.readonly()) { view.notice(tr('readonly')); return; }
          const ed = view.editor();
          const song = ed && ed.song;
          if (!song) { view.notice(tr('tk_arr_no_song')); return; }
          let bytes;
          try { bytes = Model.serialize(song); } catch (_err) { view.notice(tr('tk_arr_failed')); return; }
          if (bytes.length > ARRANGE_LIMIT) { view.notice(tr('tk_arr_too_large')); return; }
          const pattern = currentPattern(song, view.selection.get());
          const start = mode === 'pattern' ? pattern : 0;
          const end = mode === 'pattern' ? pattern + 1 : song.length;
          const b = button('send-arrange');
          sending = true;
          if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
          view.notice(tr('tk_arr_rendering'));
          try {
              const out = await host.renderer().render(host.arrangeRequest(bytes, mode, start));
              if (disposed) return;
              const buffer = host.audioBufferOfWav(out.wav);
              if (!peakOf(buffer)) { view.notice(tr('tk_arr_empty')); return; }
              const t = Model.initialTempo(song);
              const tempo = Math.round(t.bpm * 6 / t.speed);
              const name = (song.name || tr('tk_arr_mode_song')) + (mode === 'pattern' ? ' ' + tr('tk_arr_mode_pattern') + ' ' + String(pattern).padStart(2, '0') : '');
              await o.sendToArrange({ kind: 'tracker', song: bytes, buffer, frames: out.frames, mode, start, end, name, tempo });
          } catch (_err) {
              if (!disposed) view.notice(tr('tk_arr_failed'));
          } finally {
              sending = false;
              if (b) { b.disabled = false; b.removeAttribute('aria-busy'); }
          }
      }

      // ---- wiring ------------------------------------------------------------------------------
      view.toolbar.addAction({ id: 'demos', label: tr('tk_demo_menu'), icon: 'demo', view: 'editor', run: toggleDemos });
      if (typeof o.sendToArrange === 'function') view.toolbar.addAction({ id: 'send-arrange', label: tr('tk_arr_send'), icon: 'send', primary: true, view: 'editor', run: toggleArrange });

      listen(view.root, 'click', (e) => {
          const it = e.target.closest ? e.target.closest('.ss-tk-menu [role=menuitem]') : null;
          if (!it) return;
          if (it.hasAttribute('data-tk-demo') && demoList) loadDemo(demoList[Number(it.getAttribute('data-tk-demo'))]);
          else if (it.hasAttribute('data-tk-arr')) sendToArrange(it.getAttribute('data-tk-arr'));
      });
      // Capture phase: menu navigation wins over the editor's keyboard handling.
      listen(view.root, 'keydown', (e) => {
          if (!open) return;
          const list = items(open.menu);
          const i = list.indexOf(root.document.activeElement);
          let n = -1;
          if (e.key === 'ArrowDown') n = (i + 1) % list.length;
          else if (e.key === 'ArrowUp') n = (i <= 0 ? list.length : i) - 1;
          else if (e.key === 'Home') n = 0;
          else if (e.key === 'End') n = list.length - 1;
          else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); return; }
          else if (e.key === 'Tab') { closeMenu(false); return; }
          else return;
          e.preventDefault();
          e.stopPropagation();
          if (list[n]) list[n].focus();
      }, true);
      listen(root.document, 'pointerdown', (e) => {
          if (!open || !e.target.closest) return;
          if (e.target.closest('.ss-tk-menu') || e.target.closest('[data-tk-action="demos"],[data-tk-action="send-arrange"]')) return;
          closeMenu(false);
      });

      return {
          dispose() {
              disposed = true;
              closeMenu(false);
              for (const m of view.root.querySelectorAll('.ss-tk-menu')) m.remove();
          }
      };
  }

  return { create };
});
