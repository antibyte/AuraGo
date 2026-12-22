/* AuraGo chess - decides whether a board change is "one more move".
 *
 * The 3D board lets the figures finish walking before it draws the next move
 * of the same game (the engine answers a few milliseconds after the player).
 * Only a change that is exactly one legal-looking move qualifies; anything
 * else (review, undo, new game, jumps) is drawn at once by chess-3d.js.
 *
 * It also times the victory cheer: the winning figures start once the last
 * move has been drawn, and the caller hears back a moment later.
 */
(function () {
  'use strict';

  const turnOf = (fen) => String(fen || '').split(' ')[1] || 'w';

  /* prev / next: Maps square -> piece code; lastMove: { from, to } of `next`. */
  function isNextMove(prevPos, prevFen, nextPos, nextFen, lastMove) {
    if (!prevPos || !nextPos || !lastMove || !lastMove.from || !lastMove.to) return false;
    const turn = turnOf(prevFen);
    if (turn === turnOf(nextFen)) return false;
    const mover = prevPos.get(lastMove.from);
    if (!mover || !nextPos.get(lastMove.to) || nextPos.get(lastMove.from)) return false;
    if ((mover === mover.toUpperCase() ? 'w' : 'b') !== turn) return false;
    let changed = 0;
    const names = new Set(Array.from(prevPos.keys()).concat(Array.from(nextPos.keys())));
    names.forEach((name) => { if (prevPos.get(name) !== nextPos.get(name)) changed += 1; });
    return changed >= 2 && changed <= 4;
  }

  const WAIT_MS = 8000;
  const RESULT_MS = 3200;

  /* hooks: getFigures() -> figure set | null, ready() -> bool, prepare() -> bool (the board is built),
     isDrawn() -> bool (the final move has been shown and nothing walks). start(winner 'w'|'b')
     calls onStart(cheerAudible) when the cheer begins and resolves true ~3.2 s later, false when none started or it was stopped early. */
  function celebration(hooks) {
    let current = null;
    let side = '';
    const timers = (c) => {
      if (c.raf) window.cancelAnimationFrame(c.raf);
      if (c.wait) window.clearTimeout(c.wait);
      c.raf = 0;
      c.wait = 0;
    };

    function stop() {
      const c = current;
      current = null;
      side = '';
      const figures = hooks.getFigures();
      if (figures) figures.stopCelebration();
      if (!c) return;
      timers(c);
      if (c.timer) window.clearTimeout(c.timer);
      c.resolve(false);
    }

    function start(winner, onStart) {
      if (!hooks.ready()) return Promise.resolve(false);
      stop();
      if (!hooks.prepare() || !hooks.ready()) return Promise.resolve(false);
      const wanted = winner === 'b' ? 'black' : 'white';
      return new Promise((resolve) => {
        const c = { resolve: resolve, raf: 0, wait: 0, timer: 0 };
        current = c;
        let begun = window.performance.now();
        const poll = () => {
          timers(c);
          if (current !== c) return;
          if (!hooks.ready()) { stop(); return; }
          /* a capture duel has its own limit: the wait starts again after it */
          if (hooks.holding && hooks.holding()) begun = window.performance.now();
          const drawn = hooks.isDrawn();
          if (!drawn && window.performance.now() - begun <= WAIT_MS) { again(); return; }
          if (!drawn || !hooks.getFigures().celebrate(wanted)) { stop(); return; }
          side = wanted;
          if (onStart) onStart(!!hooks.getFigures().cheerAudible());
          c.timer = window.setTimeout(() => {
            if (current !== c) return;
            c.timer = 0;
            c.resolve(true);
          }, RESULT_MS);
        };
        /* A hidden tab runs no animation frames; the timeout keeps the cap and the result alive. */
        const again = () => { c.raf = window.requestAnimationFrame(poll); c.wait = window.setTimeout(poll, 250); };
        again();
      });
    }

    return { start: start, stop: stop, side: () => side };
  }

  window.ChessMoveQueue = { isNextMove: isNextMove, celebration: celebration };
})();
