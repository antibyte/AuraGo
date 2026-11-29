/* AuraGo chess - decides whether a board change is "one more move".
 *
 * The 3D board lets the figures finish walking before it draws the next move
 * of the same game (the engine answers a few milliseconds after the player).
 * Only a change that is exactly one legal-looking move qualifies; anything
 * else (review, undo, new game, jumps) is drawn at once by chess-3d.js.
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

  window.ChessMoveQueue = { isNextMove: isNextMove };
})();
