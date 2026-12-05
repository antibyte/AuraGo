/* AuraGo chess - markers on the 3D board.
 *
 * Owns the flat marks that lie on the squares: last move, selection, hover,
 * legal targets, hint and check. It decides which marks a position and a
 * selection state ask for, and it keeps every mark by key, so a new position
 * only adds and removes what changed and everything else keeps its fade and
 * its pulse. chess-3d.js hands over the position and ticks the layer once a
 * frame.
 */
(function () {
  'use strict';

  const FADE_MS = 170;
  const STACK = 0.00004;

  /* pulse: 0 steady, 1 slow breath (check), 2 faster and deeper (hint). */
  function create(ctx) {
    const THREE = ctx.THREE;
    const group = ctx.group;
    const square = ctx.square;
    const lift = ctx.lift || 0;
    const reduced = !!ctx.reduced;
    const marks = new Map();

    const flat = (geometry) => { geometry.rotateX(-Math.PI / 2); return geometry; };
    const shapes = {
      square: flat(new THREE.PlaneGeometry(square * 0.93, square * 0.93)),
      dot: flat(new THREE.CircleGeometry(square * 0.135, 24)),
      ring: flat(new THREE.RingGeometry(square * 0.28, square * 0.38, 32)),
      disc: flat(new THREE.CircleGeometry(square * 0.44, 40))
    };

    function drop(key) {
      const mark = marks.get(key);
      if (!mark) return;
      group.remove(mark.mesh);
      mark.mesh.material.dispose();
      marks.delete(key);
    }

    /* specs: [{ key, shape, square, color, opacity, pulse }] in stacking order. */
    function render(specs) {
      const wanted = new Set();
      specs.forEach((spec, order) => {
        wanted.add(spec.key);
        let mark = marks.get(spec.key);
        if (!mark) {
          const material = new THREE.MeshBasicMaterial({
            color: spec.color,
            transparent: true,
            opacity: 0,
            depthWrite: false
          });
          const mesh = new THREE.Mesh(shapes[spec.shape] || shapes.square, material);
          const position = ctx.squarePosition(spec.square);
          mesh.position.set(position.x, lift, position.z);
          group.add(mesh);
          mark = { mesh: mesh, born: performance.now(), opacity: 0, pulse: 0 };
          marks.set(spec.key, mark);
        }
        mark.opacity = spec.opacity;
        mark.pulse = spec.pulse || 0;
        mark.mesh.position.y = lift + order * STACK;
      });
      Array.from(marks.keys()).forEach((key) => { if (!wanted.has(key)) drop(key); });
    }

    /* data: the marks the position asks for (lastMove, hintMove, checkSquare);
       view: the selection state (selected, hovered, targets). Order is stacking
       order, so the marks that belong together stay readable. */
    function show(data, view) {
      const specs = [];
      const want = (kind, shape, square, color, opacity, pulse) => {
        specs.push({ key: kind + ':' + square, shape: shape, square: square, color: color, opacity: opacity, pulse: pulse || 0 });
      };
      if (data.lastMove) {
        want('last-from', 'square', data.lastMove.from, 0xf2b84b, 0.34);
        want('last-to', 'square', data.lastMove.to, 0xf2b84b, 0.42);
      }
      if (data.hintMove && data.hintMove.length >= 4) {
        want('hint-from', 'ring', data.hintMove.slice(0, 2), 0x27c7a6, 0.72, 2);
        want('hint-to', 'ring', data.hintMove.slice(2, 4), 0x27c7a6, 0.85, 2);
      }
      if (data.cheatMove && data.cheatMove.length >= 4) {
        want('cheat-from', 'disc', data.cheatMove.slice(0, 2), 0xf0b429, 0.5, 2);
        want('cheat-to', 'disc', data.cheatMove.slice(2, 4), 0xf0b429, 0.68, 2);
      }
      if (data.checkSquare) want('check', 'disc', data.checkSquare, 0xe64848, 0.6, 1);
      if (view.selected) want('selected', 'square', view.selected, 0x3b9eff, 0.38);
      if (view.hovered && view.hovered !== view.selected) want('hover', 'square', view.hovered, 0xffffff, 0.14);
      (view.targets || []).forEach((target) => {
        if (target.captured) want('capture', 'ring', target.to, 0x16221b, 0.62);
        else want('target', 'dot', target.to, 0x16221b, 0.52);
      });
      render(specs);
    }

    function update(now) {
      marks.forEach((mark) => {
        const fade = reduced ? 1 : Math.min(1, Math.max(0, (now - mark.born) / FADE_MS));
        let beat = 1;
        if (mark.pulse && !reduced) {
          const fast = mark.pulse === 2;
          beat = 1 - (fast ? 0.34 : 0.2) * (0.5 + 0.5 * Math.sin(now / (fast ? 320 : 620)));
        }
        mark.mesh.material.opacity = mark.opacity * fade * beat;
      });
    }

    function clear() {
      Array.from(marks.keys()).forEach(drop);
    }

    function dispose() {
      clear();
      Object.keys(shapes).forEach((name) => shapes[name].dispose());
    }

    return { render: render, show: show, update: update, clear: clear, dispose: dispose };
  }

  window.ChessMarkers3D = { create: create };
})();
