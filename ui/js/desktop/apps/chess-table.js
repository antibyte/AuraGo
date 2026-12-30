/* AuraGo chess - the table around the board.
 *
 * Owns the player plates, the thinking indicator, the engraved coordinates
 * and keyboard access to the board. Move requests use the same commands as
 * mouse input. Only chess.js changes the game.
 */
(function () {
  'use strict';

  const FILES = 'abcdefgh';
  const GLYPH = { q: '♛', r: '♜', b: '♝', n: '♞', p: '♟', k: '♚' };
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const ORDER = ['q', 'r', 'b', 'n', 'p'];
  const LOW_SECONDS = 30;

  function mount(state) {
    const root = state.refs && state.refs.root;
    if (!root) return;
    const q = (scope, selector) => scope ? scope.querySelector(selector) : null;
    const plate = selector => {
      const el = q(root, selector);
      return {
        el,
        name: q(el, '[data-plate-name]'),
        avatar: q(el, '[data-plate-avatar]'),
        tray: q(el, '[data-plate-tray]'),
        lead: q(el, '[data-plate-lead]'),
        clock: q(el, '[data-plate-clock]')
      };
    };
    state.table = {
      top: plate('[data-plate="top"]'),
      bottom: plate('[data-plate="bottom"]'),
      coords: q(root, '[data-rim-coords]'),
      capturedWhite: q(root, '[data-captured-white]'),
      capturedBlack: q(root, '[data-captured-black]'),
      material: q(root, '[data-material]'),
      orientation: null
    };
  }

  function update(state) {
    const ui = state.table;
    if (!ui || state.disposed || !state.game) return;
    const blackAtBottom = isBlackAtBottom(state);
    renderPlate(ui.top, state, blackAtBottom ? 'w' : 'b');
    renderPlate(ui.bottom, state, blackAtBottom ? 'b' : 'w');
    renderCapturedTab(ui, state);
    renderCoordinates(ui, blackAtBottom);
  }

  function isBlackAtBottom(state) {
    const player = state.playerColor === 'black' ? 'b' : 'w';
    return (state.flipped ? (player === 'w' ? 'b' : 'w') : player) === 'b';
  }

  function nameFor(state, side) {
    const t = state.ctx.t;
    if (state.mode === 'local') return t(side === 'w' ? 'desktop.chess_color_white' : 'desktop.chess_color_black');
    /* Both sides are engines in watch mode, so neither plate is the player. */
    if (state.mode === 'watch') return t('desktop.chess_opponent_computer') + ' · ' + t('desktop.chess_strength') + ' ' + state.strength;
    if (side === (state.playerColor === 'black' ? 'b' : 'w')) return t('desktop.chess_you');
    if (state.opponent === 'agent') return t('desktop.chess_opponent_agent');
    return t('desktop.chess_opponent_computer') + ' · ' + t('desktop.chess_strength') + ' ' + state.strength;
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  const valueOf = list => list.reduce((sum, piece) => sum + (VALUE[piece] || 0), 0);

  /* state.captured.w lists the white pieces that were taken, so the tray of a
     side is the list of the other colour. */
  function renderPlate(plate, state, side) {
    if (!plate.el) return;
    const takenKey = side === 'w' ? 'b' : 'w';
    const captured = state.captured[takenKey];
    const lead = side === 'w' ? valueOf(state.captured.b) - valueOf(state.captured.w) : valueOf(state.captured.w) - valueOf(state.captured.b);
    const latest = captured.length > state.prevCapturedCounts[takenKey] ? captured[captured.length - 1] : null;
    const turn = state.game.turn();
    const active = !state.gameOver && turn === side;

    const name = nameFor(state, side);
    setText(plate.name, name);
    plate.el.dataset.side = side;
    plate.el.dataset.clock = side === 'w' ? 'white' : 'black';
    plate.el.setAttribute('aria-label', name);
    plate.el.classList.toggle('is-active', active);
    plate.el.classList.toggle('is-thinking', !!(state.busy && active));
    setText(plate.avatar, GLYPH.k);

    const sorted = captured.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const trayKey = sorted.join('') + (latest ? '|' + latest : '');
    if (plate.tray && plate.tray.dataset.key !== trayKey) {
      plate.tray.dataset.key = trayKey;
      plate.tray.replaceChildren(...sorted.map((piece, index) => {
        const span = document.createElement('span');
        span.className = 'vd-chess-tray-piece' + (piece === latest && sorted.lastIndexOf(piece) === index ? ' is-new' : '');
        span.textContent = GLYPH[piece];
        return span;
      }));
    }

    const leadText = lead > 0 ? '+' + lead : '';
    setText(plate.lead, leadText);
    if (plate.lead) plate.lead.hidden = lead <= 0;

    const timed = state.clockBase > 0;
    if (plate.clock) {
      plate.clock.hidden = !timed;
      const remaining = side === 'w' ? state.whiteTime : state.blackTime;
      setText(plate.clock, timed ? formatTime(remaining) : '');
      plate.clock.classList.toggle('is-active', active);
      plate.clock.classList.toggle('is-low', active && remaining < LOW_SECONDS);
    }
  }

  function renderCapturedTab(ui, state) {
    const render = (host, list, prevCount) => {
      if (!host) return;
      if (!list.length) {
        host.textContent = '—';
        host.classList.add('is-empty');
        return;
      }
      host.classList.remove('is-empty');
      const sorted = list.slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      const latest = list.length > prevCount ? list[list.length - 1] : null;
      host.replaceChildren(...sorted.map((piece, index) => {
        const span = document.createElement('span');
        span.className = 'vd-chess-piece vd-chess-piece-' + piece
          + (piece === latest && sorted.lastIndexOf(piece) === index ? ' is-new' : '');
        span.textContent = GLYPH[piece];
        return span;
      }));
    };
    render(ui.capturedWhite, state.captured.b, state.prevCapturedCounts.b);
    render(ui.capturedBlack, state.captured.w, state.prevCapturedCounts.w);
    state.prevCapturedCounts.b = state.captured.b.length;
    state.prevCapturedCounts.w = state.captured.w.length;
    const diff = valueOf(state.captured.b) - valueOf(state.captured.w);
    setText(ui.material, (diff > 0 ? '+' : '') + diff);
    window.ChessMaterialBar?.update(state.refs, diff);
  }

  /* The rim is a 10x10 grid: one rim cell around eight board cells. The far
     coordinates stay upright, so both players read the same order. */
  function renderCoordinates(ui, blackAtBottom) {
    const key = blackAtBottom ? 'b' : 'w';
    if (!ui.coords || ui.orientation === key) return;
    ui.orientation = key;
    ui.coords.replaceChildren();
    for (let i = 0; i < 8; i += 1) {
      const file = (blackAtBottom ? FILES[7 - i] : FILES[i]).toUpperCase();
      const rank = String(blackAtBottom ? i + 1 : 8 - i);
      [[file, 1, i + 2], [file, 10, i + 2], [rank, i + 2, 1], [rank, i + 2, 10]].forEach(([text, row, col]) => {
        const span = document.createElement('span');
        span.textContent = text;
        span.style.gridArea = row + ' / ' + col;
        ui.coords.appendChild(span);
      });
    }
  }

  // cm-chessboard replaces the SVG rectangles on resize and when the board turns.
  // Keep the keyboard cursor on the same square, independent of move selection.
  function bindSquares(state, actions) {
    const svg = state.refs.board.querySelector('svg.cm-chessboard');
    const board = svg.querySelector('g.board');
    const t = state.ctx.t;
    const names = {
      p: t('desktop.chess_pawn'), k: t('desktop.chess_king'), q: t('desktop.chess_promo_queen'),
      b: t('desktop.chess_promo_bishop'), n: t('desktop.chess_promo_knight'), r: t('desktop.chess_promo_rook')
    };
    const colors = { w: t('desktop.chess_color_white'), b: t('desktop.chess_color_black') };
    const selector = 'rect.square[data-square]';
    svg.setAttribute('role', 'group');
    // Chromium can put an SVG group with focus listeners in the tab order.
    board.setAttribute('tabindex', '-1');
    svg.setAttribute('aria-label', t('desktop.chess_title') + ' · ' + t('desktop.chess_square_keys'));
    let cursor = isBlackAtBottom(state) ? 'e7' : 'e2';
    let focused = null;

    function sync() {
      if (state.disposed) return;
      const canMove = actions.canMove();
      const targets = canMove && state.selectedSquare
        ? new Set(state.game.moves({ square: state.selectedSquare, verbose: true }).map(move => move.to)) : null;
      for (const cell of board.querySelectorAll(selector)) {
        const square = cell.dataset.square;
        const piece = state.board.getPiece(square);
        const occupant = piece ? colors[piece[0]] + ' · ' + names[piece[1]] : t('desktop.chess_square_empty');
        cell.setAttribute('role', 'button');
        let label = square + ' · ' + occupant;
        if (targets?.has(square)) label += ' · ' + t('desktop.chess_legal_target');
        if (square === state.selectedSquare && targets?.size) label += ' · ' + t('desktop.chess_moves') + ' ' + [...targets].join(', ');
        cell.setAttribute('aria-label', label);
        cell.setAttribute('aria-pressed', String(square === state.selectedSquare));
        cell.setAttribute('aria-disabled', String(!canMove));
        cell.setAttribute('tabindex', square === cursor ? '0' : '-1');
      }
    }

    function activate(square) {
      if (!actions.canMove()) return;
      const from = state.selectedSquare;
      state.board.cancelMoveInput?.();
      if (from === square) actions.cancel();
      else if (!from || state.game.get(square)?.color === state.game.turn()) actions.select(square);
      else actions.move(from, square);
    }

    function focusCell(square) {
      board.querySelector('[data-square="' + square + '"]')?.focus({ preventScroll: true });
    }

    function focusCurrent() {
      if (state.refs.board.hidden || !state.refs.board.isConnected) return false;
      const cell = board.querySelector('[data-square="' + cursor + '"]');
      if (!cell || !cell.isConnected || cell.getClientRects().length === 0 || getComputedStyle(cell).visibility !== 'visible') return false;
      focusCell(cursor);
      return document.activeElement === cell;
    }

    board.addEventListener('focusin', event => {
      if (!event.target.matches(selector)) return;
      board.querySelector('[tabindex="0"]')?.setAttribute('tabindex', '-1');
      focused = event.target;
      cursor = focused.dataset.square;
      focused.setAttribute('tabindex', '0');
    });
    board.addEventListener('focusout', event => {
      if (event.relatedTarget) focused = null;
      else queueMicrotask(() => {
        if (focused === event.target && focused.isConnected) focused = null;
      });
    });
    board.addEventListener('keydown', event => {
      if (!event.target.matches(selector) || event.altKey || event.ctrlKey || event.metaKey) return;
      const square = event.target.dataset.square;
      const step = isBlackAtBottom(state) ? -1 : 1;
      let file = FILES.indexOf(square[0]), rank = Number(square[1]);
      switch (event.key) {
        case 'ArrowLeft': file -= step; break;
        case 'ArrowRight': file += step; break;
        case 'ArrowDown': rank -= step; break;
        case 'ArrowUp': rank += step; break;
        case 'Enter': case ' ':
          if (!event.repeat) activate(square);
          break;
        case 'Escape':
          if (!state.selectedSquare) return;
          state.board.cancelMoveInput?.();
          actions.cancel();
          break;
        default: return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.key.startsWith('Arrow') && FILES[file] && rank >= 1 && rank <= 8) focusCell(FILES[file] + rank);
    });
    board.addEventListener('click', event => {
      if (event.detail === 0 && event.target.matches(selector)) activate(event.target.dataset.square);
    });
    const observer = new MutationObserver(() => {
      sync();
      if (focused && !focused.isConnected && document.activeElement === document.body && !state.refs.board.hidden) focusCell(cursor);
    });
    observer.observe(board, { childList: true });
    sync();
    return { sync, focusCurrent, dispose: () => observer.disconnect() };
  }

  window.ChessTable = { mount, update, bindSquares };
})();
