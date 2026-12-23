// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech tab, demo menu part: the "Demo songs" menu of the transport row. It lists the songs of
// SynthStudioSpeechSongs (title, below it style and length) and calls choose(id) for the one that is picked.
// Arrow keys, Home/End, Esc and Tab, a click outside closes it, focus goes back to the button. The menu is placed
// inside the visible area of the tab: it flips above the button when there is no room below, and it never leaves the area at the sides.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSpeechDemos = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const GAP = 4;
  const MARGIN = 8;
  const MAX_WIDTH = 320;
  const MIN_HEIGHT = 96;

  // m:ss of a length in seconds.
  function clock(seconds) {
    const s = Math.max(0, Math.round(Number(seconds)) || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  // Where the menu goes. All rects are { left, top, right, bottom } in the same coordinate system (the viewport); `area` is
  // the visible region of the tab, `size` the natural { width, height } of the menu. Returns left/top relative to `origin`
  // (the rect of the menu's offset parent), the width and the max height.
  function place(button, area, origin, size) {
    const aw = Math.max(0, area.right - area.left - 2 * MARGIN);
    const width = Math.max(0, Math.min(MAX_WIDTH, aw, Math.max(size.width, 0) || MAX_WIDTH));
    const below = area.bottom - MARGIN - (button.bottom + GAP);
    const above = button.top - GAP - (area.top + MARGIN);
    const up = size.height > below && above > below;
    const room = Math.max(MIN_HEIGHT, up ? above : below);
    const height = Math.min(size.height, room);
    let left = button.right - width;
    left = Math.min(left, area.right - MARGIN - width);
    left = Math.max(left, area.left + MARGIN);
    const top = up ? button.top - GAP - height : button.bottom + GAP;
    return { left: Math.round(left - origin.left), top: Math.round(top - origin.top), width: Math.round(width), maxHeight: Math.round(room), up };
  }

  // o: { doc, win, button, menu, area, host, origin (the menu's offset parent, host if unset), signal, list(), choose(id), tr, esc }
  function create(o) {
    const { doc, win, button, menu, area } = o;
    const esc = o.esc || (s => String(s));
    let isOpen = false, disposed = false;
    const listen = (target, type, fn, capture) => target.addEventListener(type, fn, { signal: o.signal, capture: !!capture });
    const items = () => Array.prototype.slice.call(menu.querySelectorAll('[role=menuitem]'));
    const rect = el => (el && typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null);

    function render() {
      let list = [];
      try { list = o.list() || []; } catch (_) { list = []; }
      menu.innerHTML = list.map(s => '<button type="button" role="menuitem" tabindex="-1" data-rs-demo="' + esc(s.id) + '"><b>' + esc(s.title || s.id) + '</b>'
        + '<small>' + esc([s.style, s.seconds ? clock(s.seconds) : ''].filter(Boolean).join(DOT)) + '</small></button>').join('');
      return list.length;
    }

    function position() {
      const style = menu.style, b = rect(button), a = rect(area), host = rect(o.origin || o.host);
      if (!style || !b || !a || !host) return;
      style.maxHeight = '';
      style.width = '';
      const natural = { width: menu.scrollWidth || MAX_WIDTH, height: menu.scrollHeight || menu.offsetHeight || 0 };
      const p = place(b, a, host, natural);
      style.left = p.left + 'px';
      style.top = p.top + 'px';
      style.width = p.width + 'px';
      style.maxHeight = p.maxHeight + 'px';
      menu.dataset.rsPlace = p.up ? 'up' : 'down';
    }

    function close(refocus) {
      if (!isOpen) return;
      isOpen = false;
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      if (refocus && !button.disabled) button.focus();
    }

    function open() {
      if (isOpen || disposed || button.disabled) return false;
      if (!render()) return false;
      menu.hidden = false;
      isOpen = true;
      button.setAttribute('aria-expanded', 'true');
      position();
      const first = items()[0];
      if (first) first.focus();
      return true;
    }

    function toggle() {
      if (isOpen) { close(true); return; }
      open();
    }

    listen(button, 'click', () => toggle());
    listen(menu, 'click', e => {
      const it = e.target && e.target.closest ? e.target.closest('[role=menuitem]') : null;
      if (!it || !menu.contains(it)) return;
      const id = it.getAttribute('data-rs-demo');
      close(false);
      if (id != null) o.choose(id);
    });
    // Capture phase: while the menu is open it owns the keyboard (no note keys, no Space for Speak).
    listen(o.host, 'keydown', e => {
      if (!isOpen) return;
      const list = items(), i = list.indexOf(doc.activeElement);
      let n = -1;
      if (e.key === 'ArrowDown') n = (i + 1) % list.length;
      else if (e.key === 'ArrowUp') n = (i <= 0 ? list.length : i) - 1;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = list.length - 1;
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
      else if (e.key === 'Tab') { close(false); return; }
      else {
        if (!e.ctrlKey && !e.metaKey && !e.altKey && typeof e.key === 'string' && e.key.length === 1 && e.key !== ' ') e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if (list[n]) list[n].focus();
    }, true);
    listen(doc, 'pointerdown', e => {
      if (!isOpen || !e.target || !e.target.closest) return;
      if (menu.contains(e.target) || button.contains(e.target)) return;
      close(false);
    }, true);
    if (win && win.addEventListener) listen(win, 'resize', () => { if (isOpen) position(); });

    function dispose() {
      if (disposed) return;
      close(false);
      disposed = true;
    }
    return { toggle, open, close, isOpen: () => isOpen, dispose };
  }

  // Builds a song and loads it the way the header's demo action does: replaceProject asks once about unsaved work and resolves
  // false on "No" (then nothing changes); a song that cannot be built gives a notice. The song is shown in Arrange and played from
  // the start; play() resolves when the song ENDS, so it is not awaited (C5), a failure is a notice. Resolves true when it was loaded.
  // x: { id, songs, before(), replaceProject, showArrange, play, notice, tr, alive() }
  async function load(x) {
    let project = null;
    try { project = x.songs.build(x.id); } catch (_) { project = null; }
    if (!project) { x.notice(x.tr('rs_demo_failed')); return false; }
    try {
      x.before();
      if ((await x.replaceProject(project)) !== true) return false;
      if (!x.alive()) return true;
      if (typeof x.showArrange === 'function') x.showArrange();
      if (typeof x.play === 'function') Promise.resolve(x.play(0)).catch(() => { if (x.alive()) x.notice(x.tr('rs_demo_failed')); });
      return true;
    } catch (_) {
      if (x.alive()) x.notice(x.tr('rs_demo_failed'));
      return false;
    }
  }

  return { create, load, place, clock, DOT };
});
