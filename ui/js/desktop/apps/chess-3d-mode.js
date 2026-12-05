/* AuraGo chess - 2D / 3D view mode of the board.
 *
 * Owns the stored view preference, the switch between the cm-chessboard and the
 * three.js board (chess-3d.js), and the fullscreen toggle of the 3D table. The
 * app (chess.js) keeps calling window.ChessView3D; nothing about the game
 * lives here.
 */
(function () {
  'use strict';

  const VIEW_KEY = 'aurago.desktop.chess.viewMode';
  const views = new WeakMap();

  /* ---- stored preference ------------------------------------------------ */

  const normalizeView = (value) => (String(value) === '2d' ? '2d' : '3d');

  function loadViewMode() {
    try {
      return normalizeView(window.localStorage.getItem(VIEW_KEY));
    } catch (e) {
      return '3d';
    }
  }

  function saveViewMode(mode) {
    try {
      window.localStorage.setItem(VIEW_KEY, normalizeView(mode));
    } catch (e) {}
  }

  window.ChessViewMode = { normalize: normalizeView, load: loadViewMode, save: saveViewMode };

  /* ---- fullscreen ------------------------------------------------------- */

  const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;

  function requestFullscreen(el) {
    const fn = el && (el.requestFullscreen || el.webkitRequestFullscreen);
    if (!fn) return;
    try {
      const result = fn.call(el);
      if (result && result.catch) result.catch(() => {});
    } catch (e) {}
  }

  function exitFullscreen() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (!fn) return;
    try {
      const result = fn.call(document);
      if (result && result.catch) result.catch(() => {});
    } catch (e) {}
  }

  function syncFullscreenButton(state) {
    const refs = state.refs || {};
    const button = refs.fullscreen;
    if (!button) return;
    const on = !!refs.table && fullscreenElement() === refs.table;
    const t = state.ctx && state.ctx.t ? state.ctx.t : (key) => key;
    const label = t(on ? 'desktop.chess_fullscreen_exit' : 'desktop.chess_fullscreen');
    button.classList.toggle('is-fullscreen', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.setAttribute('title', label);
    button.setAttribute('aria-label', label);
    const enter = button.querySelector('[data-fs-enter]');
    const leave = button.querySelector('[data-fs-exit]');
    if (enter) enter.hidden = on;
    if (leave) leave.hidden = !on;
    if (refs.root) refs.root.classList.toggle('is-table-fullscreen', on);
  }

  function bindFullscreen(state) {
    const refs = state.refs || {};
    const button = refs.fullscreen;
    const supported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
    if (!button) return;
    if (!supported) { button.hidden = true; button.dataset.unsupported = '1'; return; }
    const onClick = () => {
      if (fullscreenElement() === refs.table) exitFullscreen();
      else requestFullscreen(refs.table);
    };
    const onChange = () => syncFullscreenButton(state);
    button.addEventListener('click', onClick);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    state.fullscreenCleanup = () => {
      button.removeEventListener('click', onClick);
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      if (refs.table && fullscreenElement() === refs.table) exitFullscreen();
      state.fullscreenCleanup = null;
    };
    syncFullscreenButton(state);
  }

  function showFullscreenButton(state, visible) {
    const refs = state.refs || {};
    if (refs.fullscreen) refs.fullscreen.hidden = !visible || refs.fullscreen.dataset.unsupported === '1';
    if (!visible && refs.table && fullscreenElement() === refs.table) exitFullscreen();
  }

  /* ---- mode switch ------------------------------------------------------ */

  function setViewMode(state, mode, userInitiated) {
    const refs = state.refs || {};
    state.viewMode = mode;
    if (refs.viewToggle) {
      refs.viewToggle.querySelectorAll('[data-chess-view]').forEach((button) => {
        const active = button.getAttribute('data-chess-view') === mode;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (refs.resetCam) refs.resetCam.hidden = mode !== '3d';
    showFullscreenButton(state, mode === '3d');
    if (refs.board) refs.board.hidden = mode === '3d';
    if (refs.board3d) refs.board3d.hidden = mode !== '3d';
    if (refs.root) refs.root.classList.toggle('is-3d', mode === '3d');
    if (typeof state.refitBoard === 'function') state.refitBoard();
    if (mode === '3d') {
      if (!views.has(state)) {
        let view = null;
        try {
          view = window.createChess3D ? window.createChess3D({
            container: refs.board3d,
            t: state.ctx ? state.ctx.t : null,
            app: state,
            api: state.view3dApi || {}
          }) : null;
        } catch (e) { view = null; }
        if (view) {
          views.set(state, view);
          state.view3d = view;
          return;
        }
      } else {
        views.get(state).sync();
        return;
      }
      /* No WebGL (or the view failed to build): the 2D board is always there. */
      setViewMode(state, '2d');
      if (userInitiated && state.ctx && typeof state.ctx.notify === 'function') {
        state.ctx.notify({ title: state.ctx.t('desktop.chess_title'), message: state.ctx.t('desktop.chess_3d_unavailable') });
      }
      return;
    }
    const view = views.get(state);
    if (view) {
      view.dispose();
      views.delete(state);
      state.view3d = null;
    }
  }

  window.ChessView3D = {
    bind: function (state, api) {
      state.view3dApi = api || {};
      const toggle = state.refs && state.refs.viewToggle;
      if (!toggle || toggle.dataset.chessBound === '1') return;
      toggle.dataset.chessBound = '1';
      bindFullscreen(state);
      toggle.addEventListener('click', event => {
        const button = event.target.closest('[data-chess-view]');
        if (!button) return;
        const mode = button.getAttribute('data-chess-view');
        if (mode !== '2d' && mode !== '3d') return;
        setViewMode(state, mode, true);
        if (state.viewMode === mode) saveViewMode(mode);
        if (typeof state.onViewChanged === 'function') state.onViewChanged(state.viewMode);
      });
    },
    setMode: function (state, mode) {
      if (mode === '2d' || mode === '3d') setViewMode(state, mode);
    },
    resetCamera: function (state) {
      const view = views.get(state);
      if (view && typeof view.resetCamera === 'function') view.resetCamera();
    },
    sync: function (state) {
      const view = views.get(state);
      if (view) view.sync();
    },
    /* True while the board still plays a move: a queued move or figures that
       walk, fight, fall or appear. The coach waits for this before it lets
       the engines play on. A hidden page plays nobody, so it never holds the
       engines back for an animation that cannot be seen. */
    busy: function (state) {
      if (typeof document !== 'undefined' && document.hidden) return false;
      const view = views.get(state);
      return !!(view && typeof view.drawn === 'function' && !view.drawn());
    },
    /* Resolves true when the winning figures cheer (the result may follow), false otherwise. */
    celebrate: function (state, winner, onStart) {
      const view = views.get(state);
      if (!view || typeof view.celebrate !== 'function') return Promise.resolve(false);
      return view.celebrate(winner, onStart);
    },
    silence: function (state) {
      const view = views.get(state);
      if (view && view.silence) view.silence();
    },
    dispose: function (state) {
      if (state.fullscreenCleanup) state.fullscreenCleanup();
      const view = views.get(state);
      if (!view) return;
      view.dispose();
      views.delete(state);
      state.view3d = null;
    }
  };
})();
