// Plan view without WebGL: island outline, canals, streets, tram ring, pavilions and the districts in their state.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const SVG = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); return n; };
    // Coastline of the main island in plan metres: traced from island/height.bin at sea level, mapped with toPlan,
    // simplified to 105 points. The massif runs out of the simulation's range in the north.
    NS.coast = '-6,-172 11,-172 28,-170 45,-166 62,-161 77,-154 93,-146 107,-136 120,-125 114,-112 114,-109 116,-105 124,-97 127,-91 141,-80 150,-75 155,-70 156,-66 156,-54 153,-44 151,-31 145,-16 144,-8 142,-6 141,5 149,15 156,19 159,23 164,31 168,40 170,49 169,72 166,77 161,83 157,83 149,88 145,89 138,93 135,91 124,89 119,90 114,88 109,86 111,83 107,80 101,82 93,81 83,84 82,80 78,80 11,79 -4,80 -25,79 -36,80 -46,79 -50,80 -63,79 -78,80 -81,80 -82,80 -82,85 -82,105 -88,103 -98,94 -103,92 -132,100 -138,107 -152,119 -161,147 -160,165 -131,189 -97,208 -120,196 -141,182 -162,163 -175,148 -169,127 -162,109 -138,87 -111,79 -112,78 -103,75 -101,72 -100,67 -94,53 -94,45 -98,34 -98,25 -97,12 -94,3 -96,-3 -102,-12 -105,-36 -103,-43 -108,-56 -104,-62 -104,-67 -114,-85 -113,-98 -110,-107 -120,-123 -94,-143 -66,-157 -37,-167 -6,-171';
    // Mirrors sysworld-waterways.js (an ES module the classic HUD cannot import): canals replace the inner streets.
    const CANAL = { lines: [-18, 18], half: 3, north: -94, south: 80, deck: 9.3 };
    // The coast runs past the board into the full-screen sea, so the city stays large enough for its buttons.
    const WIDE = [-126, -148, 252, 262], CLOSE = [-97, -104, 194, 194];

    NS.createPlanMap = function (inst, shell, districtButton) {
        const L = inst.L, P = NS.map, { el } = NS.hudKit;
        const [x0, z0, x1, z1] = P.island, hw = P.halfWidth, blocks = {}, buttons = {}, counts = {};
        const map = el('div', 'sw-map'); map.hidden = true; map.setAttribute('role', 'region'); map.setAttribute('aria-label', L('sysworld.city.map'));
        map.append(el('h2', '', L('sysworld.city.map')));
        const stage = el('div', 'sw-map-stage'), board = el('div', 'sw-map-board');
        const plan = svgEl('svg', { class: 'sw-map-svg', 'aria-hidden': 'true' });
        const water = svgEl('rect', { class: 'sw-map-water', x: -600, y: -600, width: 1200, height: 1200 });
        const points = NS.coast;
        plan.append(water, svgEl('polygon', { class: 'sw-map-shallow', points }), svgEl('polygon', { class: 'sw-map-coast', points }),
            svgEl('path', { class: 'sw-map-massif', d: 'M-52-150 -20-168 14-158 44-166 66-140 40-118 8-126-24-112-58-124Z' }),
            svgEl('path', { class: 'sw-map-peak', d: 'M-24-138 4-160 24-142 10-146 2-136Z' }),
            svgEl('rect', { class: 'sw-map-island', x: x0, y: z0, width: x1 - x0, height: z1 - z0, rx: 9 }));
        for (const x of P.xs) if (!CANAL.lines.includes(x)) plan.append(svgEl('rect', { class: 'sw-map-street', x: x - hw, y: z0, width: hw * 2, height: z1 - z0 }));
        for (const x of CANAL.lines) plan.append(svgEl('rect', { class: 'sw-map-canal', x: x - CANAL.half, y: CANAL.north, width: CANAL.half * 2, height: CANAL.south - CANAL.north }));
        for (const z of P.zs) plan.append(svgEl('rect', { class: 'sw-map-street', x: x0, y: z - hw, width: x1 - x0, height: hw * 2 }));
        for (const x of CANAL.lines) for (const z of P.zs) plan.append(svgEl('rect', { class: 'sw-map-bridge', x: x - CANAL.half - 1, y: z - hw, width: CANAL.half * 2 + 2, height: hw * 2 }));
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
            const l = P.xs[i] + hw, r = P.xs[i + 1] - hw, t = P.zs[j] + hw, b = P.zs[j + 1] - hw;
            const block = svgEl('rect', { class: 'sw-map-block', x: l, y: t, width: r - l, height: b - t, rx: 4 });
            const d = NS.districts.find(d => d[3] > l && d[3] < r && d[4] > t && d[4] < b); if (d) blocks[d[0]] = block; plan.append(block);
        }
        plan.append(svgEl('polygon', { class: 'sw-map-tram', points: P.tram.map(p => p.join(',')).join(' ') }));
        for (const [x, z] of P.pavilions) plan.append(svgEl('rect', { class: 'sw-map-pavilion', x: x - P.pavilion / 2, y: z - P.pavilion / 2, width: P.pavilion, height: P.pavilion, rx: 3 }));
        plan.append(svgEl('circle', { class: 'sw-map-pad', cx: P.pad[0], cy: P.pad[1], r: 4.5 }));
        for (const [x, z] of P.stops) plan.append(svgEl('circle', { class: 'sw-map-stop', cx: x, cy: z, r: 2.4 }));
        const viewer = svgEl('g', { class: 'sw-map-camera' });
        viewer.append(svgEl('path', { d: 'M0 0L-12 -30Q0 -35 12 -30Z' }), svgEl('circle', { r: 3.6 })); viewer.style.display = 'none'; plan.append(viewer);
        board.append(plan);
        for (const [id, key, symbol] of NS.districts) {
            const node = districtButton(id, key, symbol); counts[id] = el('small', '', '—'); node.append(counts[id]);
            node.addEventListener('click', () => inst.select(id)); board.append(node); buttons[id] = node;
        }
        const legend = el('div', 'sw-map-legend sw-glass');
        for (const [value, key] of [['running', 'sysworld.state.running'], ['idle', 'sysworld.state.idle'], ['error', 'sysworld.state.error'], ['unknown', 'sysworld.city.unknown']]) {
            const item = el('span', '', L(key)); item.dataset.state = value; legend.append(item);
        }
        stage.append(board); map.append(stage, legend); shell.append(map);
        let view = null;
        const seen = [0, 0, 0, -1]; let known = false;
        // Narrow windows zoom to the city so the seven district buttons keep their room.
        function fit(width) {
            const next = width < 700 ? CLOSE : WIDE;
            if (next === view) return; view = next;
            plan.setAttribute('viewBox', view.join(' ')); board.style.setProperty('--sw-ratio', String(view[2] / view[3]));
            for (const [id, , , x, z] of NS.districts) {
                buttons[id].style.left = (x - view[0]) / view[2] * 100 + '%'; buttons[id].style.top = (z - view[1]) / view[3] * 100 + '%';
            }
        }
        // Last known camera on the plan; clamped to the plan edge while the camera hovers outside it.
        function place() {
            if (!known) return;
            const x = Math.max(view[0] + 8, Math.min(view[0] + view[2] - 8, seen[0])), z = Math.max(view[1] + 8, Math.min(view[1] + view[3] - 8, seen[1]));
            viewer.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + z.toFixed(1) + ') rotate(' + (Math.atan2(seen[2], -seen[3]) * 180 / Math.PI).toFixed(1) + ')'); viewer.style.display = '';
        }
        fit(inst.root.clientWidth || 1200);
        return {
            node: map, blocks, buttons, counts, fit,
            see(x, z, fx, fz) { seen[0] = x; seen[1] = z; seen[2] = fx; seen[3] = fz; known = true; },
            show(on) { map.hidden = !on; if (on) { fit(inst.root.clientWidth); place(); } },
        };
    };
})();
