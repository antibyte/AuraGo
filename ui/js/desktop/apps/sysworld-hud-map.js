// Plan view without WebGL: the rendered island from above with the districts in their state, tram ring, stops,
// pavilions and the viewer. sysworld-hud-views.js projects the plan onto the picture.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const SVG = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v); return n; };
    // Coastline of the main island in plan metres: traced from island/height.bin at sea level, mapped with toPlan,
    // simplified to 105 points. The massif runs out of the simulation's range in the north.
    NS.coast = '-6,-172 11,-172 28,-170 45,-166 62,-161 77,-154 93,-146 107,-136 120,-125 114,-112 114,-109 116,-105 124,-97 127,-91 141,-80 150,-75 155,-70 156,-66 156,-54 153,-44 151,-31 145,-16 144,-8 142,-6 141,5 149,15 156,19 159,23 164,31 168,40 170,49 169,72 166,77 161,83 157,83 149,88 145,89 138,93 135,91 124,89 119,90 114,88 109,86 111,83 107,80 101,82 93,81 83,84 82,80 78,80 11,79 -4,80 -25,79 -36,80 -46,79 -50,80 -63,79 -78,80 -81,80 -82,80 -82,85 -82,105 -88,103 -98,94 -103,92 -132,100 -138,107 -152,119 -161,147 -160,165 -131,189 -97,208 -120,196 -141,182 -162,163 -175,148 -169,127 -162,109 -138,87 -111,79 -112,78 -103,75 -101,72 -100,67 -94,53 -94,45 -98,34 -98,25 -97,12 -94,3 -96,-3 -102,-12 -105,-36 -103,-43 -108,-56 -104,-62 -104,-67 -114,-85 -113,-98 -110,-107 -120,-123 -94,-143 -66,-157 -37,-167 -6,-171';
    // Rounded rectangle on the plan, sampled finely enough for the bend of the island.
    function ring(l, t, r, b, radius) {
        const corners = [[r - radius, t + radius, -90], [r - radius, b - radius, 0], [l + radius, b - radius, 90], [l + radius, t + radius, 180]];
        const points = [];
        corners.forEach(([cx, cz, from], i) => {
            for (let step = 0; step <= 5; step++) {
                const a = (from + step * 18) * Math.PI / 180;
                points.push([cx + radius * Math.cos(a), cz + radius * Math.sin(a)]);
            }
            const end = points[points.length - 1], next = corners[(i + 1) % 4], a = next[2] * Math.PI / 180;
            const start = [next[0] + radius * Math.cos(a), next[1] + radius * Math.sin(a)];
            for (let step = 1; step < 8; step++) points.push([end[0] + (start[0] - end[0]) * step / 8, end[1] + (start[1] - end[1]) * step / 8]);
        });
        return points;
    }
    const trace = points => 'M' + points.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
    // The island frame needs this much screen: screen pixels per picture pixel, and a window that is not narrow.
    const WIDE_SCALE = .5, WIDE_WINDOW = 900;

    NS.createPlanMap = function (inst, shell, districtButton) {
        const L = inst.L, P = NS.map, V = NS.views, { el } = NS.hudKit;
        const hw = P.halfWidth, blocks = {}, buttons = {}, counts = {};
        const frames = V.frames(NS.districts, P.island);
        const map = el('div', 'sw-map'); map.hidden = true; map.setAttribute('role', 'region'); map.setAttribute('aria-label', L('sysworld.city.map'));
        map.style.setProperty('--sw-sea', V.map.sea);
        map.append(el('h2', '', L('sysworld.city.map')));
        const stage = el('div', 'sw-map-stage'), board = el('div', 'sw-map-board');
        const plan = svgEl('svg', { class: 'sw-map-svg', 'aria-hidden': 'true' });
        const shape = (cls, points, ground) => svgEl('path', { class: cls, d: trace(points.map(([x, z]) => V.project(x, z, 0, ground))) });
        // Shown only when the picture cannot be loaded.
        const chart = svgEl('g', { class: 'sw-map-chart' });
        const coast = NS.coast.split(' ').map(pair => { const at = V.toWorld(...pair.split(',').map(Number)); return V.projectWorld(at.x, 0, at.z); });
        const [x0, z0, x1, z1] = P.island;
        chart.append(svgEl('path', { class: 'sw-map-coast', d: trace(coast) }), shape('sw-map-ground', ring(x0, z0, x1, z1, 9)));
        const picture = svgEl('image', { class: 'sw-map-picture', width: V.map.width, height: V.map.height, preserveAspectRatio: 'none' });
        picture.addEventListener('load', () => map.classList.add('sw-map-loaded'));
        picture.addEventListener('error', () => map.classList.add('sw-map-nopicture'));
        plan.append(chart, picture);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
            const l = P.xs[i] + hw, r = P.xs[i + 1] - hw, t = P.zs[j] + hw, b = P.zs[j + 1] - hw;
            const d = NS.districts.find(d => d[3] > l && d[3] < r && d[4] > t && d[4] < b);
            if (!d) continue;
            blocks[d[0]] = shape('sw-map-block', ring(l + .8, t + .8, r - .8, b - .8, 5), V.landHeight((l + r) / 2, (t + b) / 2));
            plan.append(blocks[d[0]]);
        }
        const track = P.tram.flatMap(([x, z], i) => {
            const [nx, nz] = P.tram[(i + 1) % P.tram.length], steps = Math.ceil(Math.hypot(nx - x, nz - z) / 4);
            return Array.from({ length: steps }, (_, k) => [x + (nx - x) * k / steps, z + (nz - z) * k / steps]);
        });
        plan.append(shape('sw-map-tram', track));
        for (const [x, z] of P.pavilions) {
            const half = P.pavilion / 2;
            plan.append(shape('sw-map-pavilion', ring(x - half, z - half, x + half, z + half, 3), V.landHeight(x, z)));
        }
        // A dot is a zero-length line: its round cap keeps one size on screen at every zoom.
        const dot = (cls, [x, y]) => svgEl('path', { class: cls, d: 'M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h.01' });
        for (const [x, z] of P.stops) { const at = V.project(x, z); plan.append(dot('sw-map-stop', at), dot('sw-map-stop-core', at)); }
        const anchors = {};
        for (const [id, , , x, z] of NS.districts) {
            const ground = V.project(x, z), roof = V.project(x, z, V.roofs[id]);
            anchors[id] = roof;
            plan.append(svgEl('path', { class: 'sw-map-leader', d: 'M' + ground.map(n => n.toFixed(1)).join(' ') + 'L' + roof.map(n => n.toFixed(1)).join(' ') }), dot('sw-map-foot', ground));
        }
        const viewer = svgEl('g', { class: 'sw-map-camera' }), mark = svgEl('g');
        mark.append(svgEl('path', { d: 'M0 0L-13 -32Q0 -39 13 -32Z' }), svgEl('circle', { r: 5.5 }));
        viewer.append(mark); viewer.style.display = 'none'; plan.append(viewer);
        board.append(plan);
        for (const [id, key, symbol] of NS.districts) {
            const node = districtButton(id, key, symbol); counts[id] = el('small', '', '—'); node.append(counts[id]);
            node.addEventListener('click', () => inst.select(id)); board.append(node); buttons[id] = node;
            // Side columns hang outwards from their landmark, so neighbours keep apart at every size.
            const x = NS.districts.find(d => d[0] === id)[3]; if (x) node.dataset.hang = x < 0 ? 'west' : 'east';
        }
        const legend = el('div', 'sw-map-legend sw-glass');
        for (const [value, key] of [['running', 'sysworld.state.running'], ['idle', 'sysworld.state.idle'], ['error', 'sysworld.state.error'], ['unknown', 'sysworld.city.unknown']]) {
            const item = el('span', '', L(key)); item.dataset.state = value; legend.append(item);
        }
        stage.append(board); map.append(stage, legend); shell.append(map);
        let view = null, unit = 1;
        const seen = [0, 0, 0, -1]; let known = false, afloat = false;
        // Narrow and low windows zoom to the city so the seven district buttons keep their room.
        function fit(width) {
            const height = inst.root.clientHeight || 800;
            const scale = Math.min((width - 48) / frames.wide[2], (height - 206) / frames.wide[3]);
            const next = width >= WIDE_WINDOW && scale >= WIDE_SCALE ? frames.wide : frames.close;
            if (next !== view) {
                view = next;
                plan.setAttribute('viewBox', view.map(n => n.toFixed(1)).join(' ')); board.style.setProperty('--sw-ratio', (view[2] / view[3]).toFixed(4));
                for (const [id, [x, y]] of Object.entries(anchors)) {
                    buttons[id].style.left = ((x - view[0]) / view[2] * 100).toFixed(3) + '%'; buttons[id].style.top = ((y - view[1]) / view[3] * 100).toFixed(3) + '%';
                }
            }
            if (map.hidden || !board.clientWidth) return;
            // Small boards and small buildings get the smaller buttons, so the city stays visible between them.
            map.classList.toggle('sw-map-compact', board.clientWidth < 460 || board.clientWidth < view[2] * .75);
            unit = view[2] / board.clientWidth; mark.setAttribute('transform', 'scale(' + unit.toFixed(3) + ')'); place();
        }
        // Last known camera on the picture, kept inside the frame while the camera hovers outside it.
        function place() {
            if (!known) return;
            const [x, z, fx, fz] = seen, length = Math.hypot(fx, fz) || 1;
            // Out on the water the position is a world one; the plan does not reach that far.
            const at = afloat ? V.projectWorld(x, 0, z) : V.project(x, z);
            const ahead = afloat ? V.projectWorld(x + fx / length * 6, 0, z + fz / length * 6) : V.project(x + fx / length * 6, z + fz / length * 6);
            const edge = 12 * unit, inside = (value, from, size) => Math.max(from + edge, Math.min(from + size - edge, value));
            viewer.setAttribute('transform', 'translate(' + inside(at[0], view[0], view[2]).toFixed(1) + ' ' + inside(at[1], view[1], view[3]).toFixed(1)
                + ') rotate(' + (Math.atan2(ahead[0] - at[0], at[1] - ahead[1]) * 180 / Math.PI).toFixed(1) + ')');
            viewer.style.display = '';
        }
        fit(inst.root.clientWidth || 1200);
        return {
            node: map, blocks, buttons, counts, fit,
            see(x, z, fx, fz, ear) {
                afloat = !!ear;
                if (ear) { x = ear.x; z = ear.z; fx = ear.fx; fz = ear.fz; }
                seen[0] = x; seen[1] = z; seen[2] = fx; seen[3] = fz; known = true;
            },
            show(on) {
                map.hidden = !on;
                if (!on) return;
                if (!picture.hasAttribute('href')) picture.setAttribute('href', V.url('map'));
                fit(inst.root.clientWidth || 1200);
            },
        };
    };
})();
