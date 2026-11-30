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
     resolves true ~3.2 s after the cheer began, false when none started or it was stopped early. */
  function celebration(hooks) {
    let current = null;
    let side = '';

    function stop() {
      const c = current;
      current = null;
      side = '';
      const figures = hooks.getFigures();
      if (figures) figures.stopCelebration();
      if (!c) return;
      if (c.raf) window.cancelAnimationFrame(c.raf);
      if (c.timer) window.clearTimeout(c.timer);
      c.resolve(false);
    }

    function start(winner) {
      if (!hooks.ready()) return Promise.resolve(false);
      stop();
      if (!hooks.prepare() || !hooks.ready()) return Promise.resolve(false);
      const wanted = winner === 'b' ? 'black' : 'white';
      return new Promise((resolve) => {
        const c = { resolve: resolve, raf: 0, timer: 0 };
        current = c;
        const begun = window.performance.now();
        const poll = () => {
          c.raf = 0;
          if (current !== c) return;
          if (!hooks.ready()) { stop(); return; }
          const drawn = hooks.isDrawn();
          if (!drawn && window.performance.now() - begun <= WAIT_MS) { c.raf = window.requestAnimationFrame(poll); return; }
          if (!drawn || !hooks.getFigures().celebrate(wanted)) { stop(); return; }
          side = wanted;
          c.timer = window.setTimeout(() => {
            if (current !== c) return;
            c.timer = 0;
            c.resolve(true);
          }, RESULT_MS);
        };
        c.raf = window.requestAnimationFrame(poll);
      });
    }

    return { start: start, stop: stop, side: () => side };
  }

  window.ChessMoveQueue = { isNextMove: isNextMove, celebration: celebration };
})();
