// SPDX-License-Identifier: MIT
// SID Studio (plan 6): the Demos menu and Send to Arrange from the editor and the Player.
// Adapted from synth-studio-tracker-content.js. A view module created by the panel:
// SynthStudioSidArrange.create(viewCtx, {sendToArrange, player: () => playerModule}) ->
// {dispose(), toggleDemos(button?), sendFromEditor(button?), sendFromPlayer(button?)}.
// editorPayload() and playerPayload() build the Send to Arrange payload without any DOM.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidArrange = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIMIT = 128 * 1024;   // plan 0: a sid clip carries at most 128 KiB
  const MAX_MS = 900000;      // plan 0: 0 <= start < end <= 900000 ms
  const DEFAULT_MS = 180000;  // SynthStudioSidPlayer.DEFAULT_SECONDS * 1000
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';

  function u8(bytes) {
      if (bytes instanceof Uint8Array) return bytes;
      if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
      if (bytes && bytes.buffer instanceof ArrayBuffer) return new Uint8Array(bytes.buffer, bytes.byteOffset || 0, bytes.byteLength);
      return new Uint8Array(0);
  }

  // File name without folders and extension.
  function stem(name) {
      return String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '');
  }

  // Clip names are plain text of at most 96 characters (synth-studio-model.js text()). Control
  // characters are dropped; with several subtunes the name ends in "#<subtune+1>".
  function clipName(base, subtune, subtunes) {
      let s = Array.from(String(base || '')).filter((c) => { const n = c.codePointAt(0); return n >= 32 && n !== 127; }).join('').trim();
      if (!s) s = 'SID';
      s = Array.from(s).slice(0, 80).join('').trim();
      return (Number(subtunes) | 0) > 1 ? s + ' #' + ((Number(subtune) | 0) + 1) : s;
  }

  // The clip length in ms. The editor's songLength returns MAX_MS when it hit the cap (a song that
  // never ends): then, and for unusable values, the Player default applies. The Player keeps 15 minutes.
  function clipLength(ms, defaultMs, capped) {
      const d = Math.round(Number(defaultMs));
      const fallback = Number.isFinite(d) && d >= 1 ? Math.min(MAX_MS, d) : DEFAULT_MS;
      const n = Math.round(Number(ms));
      if (!Number.isFinite(n) || n < 1) return fallback;
      if (n >= MAX_MS) return capped ? fallback : MAX_MS;
      return n;
  }

  function peakOf(buffer) {
      let peak = 0;
      for (let c = 0; c < buffer.numberOfChannels; c++) {
          const d = buffer.getChannelData(c);
          for (let i = 0; i < d.length; i++) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > peak) peak = v; }
      }
      return peak;
  }

  async function renderClip(host, bytes, subtune, end) {
      const out = await host.renderer().render(host.arrangeRequest(bytes, subtune, 0, end));
      return { buffer: host.audioBufferOfWav(out.wav), frames: out.frames };
  }

  // Editor (plan 0, g): export the song to .sid on goatexport, measure it on goat, render the .sid on
  // sidplay. o = {host, model, song, subtune, settings, name, defaultMs} -> {payload} | {error, detail?}
  async function editorPayload(o) {
      const host = o.host;
      const Model = o.model;
      const song = o.song;
      if (!song) return { error: 'sd_arr_no_song' };
      const rend = host.renderer();
      let sng;
      let sid;
      try {
          sng = Model.serialize(song);
          sid = u8(await rend.exportSong({ bytes: sng, format: 'sid', settings: o.settings }));
      } catch (err) {
          return { error: 'sd_arr_failed', detail: err && err.code === 31 && err.message ? String(err.message) : '' };
      }
      if (!sid.length) return { error: 'sd_arr_failed', detail: '' };
      if (sid.length > LIMIT) return { error: 'sd_arr_too_large' };
      const subtunes = Math.max(1, Number(Model.subtuneCount(song)) | 0);
      const subtune = Math.max(0, Math.min(subtunes - 1, Number(o.subtune) | 0));
      let ms = 0;
      try { ms = await rend.songLength({ bytes: sng, subtune, settings: o.settings }); } catch (_err) { ms = 0; }
      const end = clipLength(ms, o.defaultMs, true);
      let r;
      try { r = await renderClip(host, sid, subtune, end); } catch (_err) { return { error: 'sd_arr_failed', detail: '' }; }
      if (!peakOf(r.buffer)) return { error: 'sd_arr_empty' };
      return { payload: { kind: 'sid', song: sid, buffer: r.buffer, frames: r.frames, subtune, start: 0, end, name: clipName(o.name, subtune, subtunes) } };
  }

  // Player: render the open PSID/RSID file with its known length.
  // o = {host, abi, current: {bytes, name, subtune, info, lengthMs}|null, defaultMs} -> {payload} | {error}
  async function playerPayload(o) {
      const cur = o.current;
      if (!cur || !cur.bytes) return { error: 'sd_arr_no_song' };
      const bytes = u8(cur.bytes);
      if (!o.abi || typeof o.abi.isSidBytes !== 'function' || !o.abi.isSidBytes(bytes)) return { error: 'sd_arr_not_sid' };
      if (bytes.length > LIMIT) return { error: 'sd_arr_too_large' };
      const info = cur.info || {};
      const subtunes = Math.max(1, Number(info.subtunes) | 0);
      const subtune = Math.max(0, Math.min(255, Number(cur.subtune) | 0));
      const end = clipLength(cur.lengthMs, o.defaultMs, false);
      let r;
      try { r = await renderClip(o.host, bytes, subtune, end); } catch (_err) { return { error: 'sd_arr_failed', detail: '' }; }
      if (!peakOf(r.buffer)) return { error: 'sd_arr_empty' };
      const base = String(info.title || '').trim() || stem(cur.name);
      return { payload: { kind: 'sid', song: bytes.slice(), buffer: r.buffer, frames: r.frames, subtune, start: 0, end, name: clipName(base, subtune, subtunes) } };
  }

  function clockOf(ms) {
      const s = Math.max(0, Math.round(Number(ms) / 1000) || 0);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function create(view, opts) {
      const o = opts || {};
      const tr = view.tr;
      const host = view.host;
      const Model = view.model || root.SynthStudioSidModel;
      const base = (host.ASSETS && host.ASSETS.demos) || '/js/desktop/apps/sid-demos/';
      let disposed = false;
      let demoList = null;
      let demoBusy = false;
      let sending = false;
      let open = null; // {menu, button} of the open menu

      const listen = (el, type, fn, capture) => el.addEventListener(type, fn, { signal: view.signal, capture: !!capture });
      const button = (id) => view.root.querySelector('[data-sd-action="' + id + '"]');
      const pick = (b, id) => (b && b.nodeType === 1 ? b : button(id));
      const items = (m) => Array.prototype.slice.call(m.querySelectorAll('[role=menuitem]'));
      const formatMs = (ms) => (Model && typeof Model.formatMs === 'function' ? Model.formatMs(ms) : clockOf(ms));
      const defaultMs = () => ((root.SynthStudioSidPlayer && root.SynthStudioSidPlayer.DEFAULT_SECONDS) || DEFAULT_MS / 1000) * 1000;
      const say = (key, detail) => view.notice(tr(key) + (detail ? ' ' + detail : ''));

      function makeMenu(b) {
          if (!b) return null;
          let m = view.root.querySelector('[data-sd-demomenu]');
          if (!m) {
              m = root.document.createElement('div');
              m.className = 'ss-menu ss-sd-menu';
              m.setAttribute('data-sd-demomenu', '');
              m.setAttribute('role', 'menu');
              m.hidden = true;
              view.root.appendChild(m);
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
          // The panel stands under its key, measured against the app (no element in between is positioned).
          const app = ref.button.closest('.ss-app');
          if (app) {
              const box = app.getBoundingClientRect(), from = ref.button.getBoundingClientRect();
              ref.menu.style.top = Math.round(from.bottom - box.top + 6) + 'px';
              ref.menu.style.left = Math.round(Math.max(8, Math.min(from.left - box.left, box.width - ref.menu.offsetWidth - 8))) + 'px';
          }
          ref.button.setAttribute('aria-expanded', 'true');
          open = ref;
          const first = items(ref.menu)[0];
          if (first) first.focus();
      }

      // ---- demos ------------------------------------------------------------------------------
      async function toggleDemos(b) {
          if (open) { closeMenu(true); return; }
          if (demoBusy || disposed) return;
          const ref = makeMenu(pick(b, 'demos'));
          if (!ref) return;
          let list = demoList;
          if (!list) {
              try { list = await host.demos(); } catch (_err) { list = []; }
          }
          if (disposed) return;
          if (!Array.isArray(list) || !list.length) { say('sd_demo_failed'); return; }
          demoList = list;
          showMenu(ref, list.map((d) => ({
              title: String(d.title || d.id),
              sub: [d.style, d.lengthMs ? formatMs(d.lengthMs) : ''].filter(Boolean).join(DOT),
              data: { 'data-sd-demo': String(d.id) }
          })));
      }

      async function loadDemo(id) {
          const d = (demoList || []).find((x) => String(x.id) === String(id));
          if (!d || !d.sng || demoBusy || disposed) return;
          closeMenu(true);
          demoBusy = true;
          try {
              let bytes;
              try { bytes = u8(await host.fetchBytes(base + String(d.sng).replace(/^\/+/, ''))); } catch (_err) { bytes = null; }
              if (disposed) return;
              if (!bytes || !bytes.length) { say('sd_demo_failed'); return; }
              // The panel's openBytes asks before it replaces a modified song and resolves false on No.
              const ok = await view.openBytes(bytes, String(d.sng), { view: 'editor' });
              if (!ok || disposed) return;
              if (d.settings && typeof d.settings === 'object') view.settings.set(d.settings);
              view.notice(tr('sd_demo_loaded', { title: String(d.title || d.id) }));
          } catch (_err) {
              if (!disposed) say('sd_demo_failed');
          } finally {
              demoBusy = false;
          }
      }

      // ---- Send to Arrange --------------------------------------------------------------------
      async function send(b, build) {
          if (sending || disposed || view.blocked()) return;
          if (view.readonly()) { view.notice(tr('readonly')); return; }
          sending = true;
          if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }
          say('sd_arr_rendering');
          try {
              const r = await build();
              if (disposed) return;
              if (r.error) { say(r.error, r.detail); return; }
              await o.sendToArrange(r.payload);
          } catch (_err) {
              if (!disposed) say('sd_arr_failed');
          } finally {
              sending = false;
              if (b) { b.disabled = false; b.removeAttribute('aria-busy'); }
          }
      }

      function sendFromEditor(b) {
          closeMenu(false);
          const ed = view.editor();
          const song = ed ? ed.song : null;
          const sel = view.selection.get() || {};
          const name = (song && String(song.name || '').trim()) || String(view.docName() || '').trim() || tr('mode_sid');
          return send(pick(b, 'send-arrange'), () => editorPayload({
              host, model: Model, song, subtune: sel.subtune, settings: view.settings.get(), name, defaultMs: defaultMs()
          }));
      }

      function sendFromPlayer(b) {
          closeMenu(false);
          const p = typeof o.player === 'function' ? o.player() : null;
          const current = p && typeof p.current === 'function' ? p.current() : null;
          return send(pick(b, 'pl-send-arrange'), () => playerPayload({ host, abi: root.SynthStudioSidAbi, current, defaultMs: defaultMs() }));
      }

      // ---- wiring ------------------------------------------------------------------------------
      view.toolbar.addAction({ id: 'demos', label: tr('sd_demo_menu'), icon: 'demo', view: 'editor', run: (b) => toggleDemos(b) });
      if (typeof o.sendToArrange === 'function') {
          view.toolbar.addAction({ id: 'send-arrange', label: tr('sd_arr_send'), icon: 'send', primary: true, view: 'editor', run: (b) => sendFromEditor(b) });
          view.toolbar.addAction({ id: 'pl-send-arrange', label: tr('sd_arr_send'), icon: 'send', primary: true, view: 'player', run: (b) => sendFromPlayer(b) });
      }

      listen(view.root, 'click', (e) => {
          const it = e.target && e.target.closest ? e.target.closest('.ss-sd-menu [role=menuitem]') : null;
          if (it && it.hasAttribute('data-sd-demo')) loadDemo(it.getAttribute('data-sd-demo'));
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
          if (!open || !e.target || !e.target.closest) return;
          if (e.target.closest('.ss-sd-menu') || e.target.closest('[data-sd-action="demos"]')) return;
          closeMenu(false);
      });

      function dispose() {
          if (disposed) return;
          disposed = true;
          closeMenu(false);
          for (const m of view.root.querySelectorAll('.ss-sd-menu')) m.remove();
      }
      // The panel aborts view.signal in its dispose(); the listeners above go with it.
      if (view.signal) view.signal.addEventListener('abort', dispose, { once: true });

      return { dispose, toggleDemos, sendFromEditor, sendFromPlayer };
  }

  return { create, editorPayload, playerPayload, clipName, clipLength, LIMIT, MAX_MS };
});
