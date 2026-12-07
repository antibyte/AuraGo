/* Beyond Robinson render: the 2D top-down canvas of the island. It never throws; a missing sprite becomes a placeholder. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const art = BY.art;
    const world = BY.robinsonWorld;
    const TERRAIN = world.TERRAIN;

    // Procedural base colours of the eight terrains (deep water, shallow water, sand, grass, jungle, rock, cliff, spring).
    const BASE = Object.freeze(['#0c3b5e', '#1f7a9c', '#e6d3a1', '#74b24d', '#3f7f38', '#8d8d86', '#5f5a52', '#56b7dc']);
    const DECO_SIZE = Object.freeze({ palm: 2.3, bush: 1.15, boulder: 1.0, grass: 0.95, log: 1.15, flowers: 0.75 });
    const BUILD_SIZE = Object.freeze({ campfire: 1.3, wood_pile: 1.2, shelter: 1.9, cairn: 1.0 });
    const OBJECT_SIZE = 0.82;
    const AGENT_SIZE = 1.7;
    const FIRE_FRAME_MS = 110;

    function create(canvas) {
        const ctx = canvas.getContext('2d');
        const r = { canvas: canvas, world: null, tile: 0, ox: 0, oy: 0, dpr: 1, cw: 0, ch: 0, layer: null, layerKey: '', water: [], sea: null };
        const layer = root.document.createElement('canvas');
        const lctx = layer.getContext('2d');
        const sea = root.document.createElement('canvas');
        const sctx = sea.getContext('2d');

        function px(x) {
            return r.ox + (x + 0.5) * r.tile;
        }

        function py(y) {
            return r.oy + (y + 1) * r.tile;
        }

        // The static terrain: base colours, the Codex texture at low opacity and soft borders between terrains.
        function buildLayer() {
            const w = r.world;
            const scale = r.dpr;
            layer.width = Math.max(1, Math.round(r.tile * w.width * scale));
            layer.height = Math.max(1, Math.round(r.tile * w.height * scale));
            lctx.setTransform(scale, 0, 0, scale, 0, 0);
            lctx.imageSmoothingEnabled = true;
            r.water = [];
            for (let y = 0; y < w.height; y++) {
                for (let x = 0; x < w.width; x++) {
                    const t = world.terrainAt(w, x, y);
                    lctx.globalAlpha = 1;
                    lctx.fillStyle = BASE[t] || BASE[0];
                    lctx.fillRect(x * r.tile, y * r.tile, r.tile, r.tile);
                    lctx.globalAlpha = t <= TERRAIN.SHALLOW ? 0.35 : 0.45;
                    if (!art.drawCell(lctx, 'terrain', t, x * r.tile, y * r.tile, r.tile)) {
                        lctx.globalAlpha = 1;
                    }
                    if (t <= TERRAIN.SHALLOW) r.water.push({ x: x, y: y, deep: t === TERRAIN.DEEP });
                }
            }
            // Soft borders: a strip of the neighbour's colour fades into the tile.
            const strip = Math.max(2, r.tile * 0.42);
            const edges = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (let y = 0; y < w.height; y++) {
                for (let x = 0; x < w.width; x++) {
                    const t = world.terrainAt(w, x, y);
                    for (let i = 0; i < edges.length; i++) {
                        const nx = x + edges[i][0];
                        const ny = y + edges[i][1];
                        const n = world.terrainAt(w, nx, ny);
                        if (n === t) continue;
                        const x0 = x * r.tile;
                        const y0 = y * r.tile;
                        let grad;
                        if (edges[i][0] === 1) grad = lctx.createLinearGradient(x0 + r.tile - strip, 0, x0 + r.tile, 0);
                        else if (edges[i][0] === -1) grad = lctx.createLinearGradient(x0 + strip, 0, x0, 0);
                        else if (edges[i][1] === 1) grad = lctx.createLinearGradient(0, y0 + r.tile - strip, 0, y0 + r.tile);
                        else grad = lctx.createLinearGradient(0, y0 + strip, 0, y0);
                        grad.addColorStop(0, 'rgba(0,0,0,0)');
                        grad.addColorStop(1, BASE[n] || BASE[0]);
                        lctx.globalAlpha = 0.55;
                        lctx.fillStyle = grad;
                        if (edges[i][0] !== 0) lctx.fillRect(edges[i][0] === 1 ? x0 + r.tile - strip : x0, y0, strip, r.tile);
                        else lctx.fillRect(x0, edges[i][1] === 1 ? y0 + r.tile - strip : y0, r.tile, strip);
                    }
                }
            }
            lctx.globalAlpha = 1;
        }

        // One deep-water tile as a repeating pattern: the area around the map is open sea, not a dark band.
        function buildSea() {
            const size = Math.max(1, Math.round(r.tile * r.dpr));
            sea.width = size;
            sea.height = size;
            sctx.setTransform(1, 0, 0, 1, 0, 0);
            sctx.globalAlpha = 1;
            sctx.fillStyle = BASE[TERRAIN.DEEP];
            sctx.fillRect(0, 0, size, size);
            sctx.globalAlpha = 0.35;
            if (!art.drawCell(sctx, 'terrain', TERRAIN.DEEP, 0, 0, size)) sctx.globalAlpha = 1;
            sctx.globalAlpha = 1;
            r.sea = ctx.createPattern(sea, 'repeat');
        }

        function resize() {
            const w = r.world;
            if (!w) return;
            const dpr = Math.min(2, root.devicePixelRatio || 1);
            const cw = Math.max(1, canvas.clientWidth);
            const ch = Math.max(1, canvas.clientHeight);
            r.dpr = dpr;
            r.cw = cw;
            r.ch = ch;
            const width = Math.max(1, Math.round(cw * dpr));
            const height = Math.max(1, Math.round(ch * dpr));
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            r.tile = Math.max(6, Math.floor(Math.min(cw / w.width, ch / w.height)));
            r.ox = Math.floor((cw - r.tile * w.width) / 2);
            r.oy = Math.floor((ch - r.tile * w.height) / 2);
            const key = [w.seed, r.tile, r.dpr, w.width, w.height].join(':');
            if (key !== r.layerKey) {
                r.layerKey = key;
                buildLayer();
                buildSea();
            }
        }

        function setWorld(w) {
            r.world = w;
            r.layerKey = '';
            if (!w) {
                // No island: the canvas shows open water until the next run delivers one.
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.fillStyle = BASE[0];
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                return;
            }
            resize();
        }

        function placeholder(cx, by, size, color) {
            const w = size * r.tile * 0.5;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.ellipse(cx, by - w * 0.5, w * 0.6, w * 0.5, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.35)';
            ctx.lineWidth = Math.max(1, r.tile * 0.04);
            ctx.stroke();
        }

        const OBJECT_COLOR = Object.freeze({
            stone: '#9a9a94', stick: '#8a6238', driftwood: '#a58a63', coconut: '#6b4a2b', coconut_open: '#f3ead2',
            palm_frond: '#4f9a3c', vine: '#3d7d3a', shell: '#f0d9c8', crab: '#d2603f', fish: '#7fb0c8',
            berries: '#a8324a', mushroom: '#c9a27a', root: '#7a5a3a'
        });

        function drawObject(o, cx, by, size) {
            const frame = Object.prototype.hasOwnProperty.call(art.OBJECT, o.type) ? art.OBJECT[o.type] : -1;
            if (frame < 0 || !art.drawSprite(ctx, 'objects', frame, cx, by, size)) {
                placeholder(cx, by, size, OBJECT_COLOR[o.type] || '#888');
            }
        }

        function drawStructure(s, cx, by, now) {
            const size = (BUILD_SIZE[s.kind] || 1) * r.tile;
            const frame = Object.prototype.hasOwnProperty.call(art.BUILD, s.kind) ? art.BUILD[s.kind] : -1;
            if (frame < 0 || !art.drawSprite(ctx, 'builds', frame, cx, by, size)) {
                // The cairn has no sprite: three stacked stones.
                ctx.fillStyle = '#8f8f88';
                for (let i = 0; i < 3; i++) {
                    const w = size * (0.5 - i * 0.11);
                    ctx.beginPath();
                    ctx.ellipse(cx, by - size * (0.14 + i * 0.2), w, size * 0.13, 0, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
                    ctx.lineWidth = Math.max(1, r.tile * 0.03);
                    ctx.stroke();
                }
            }
            if (s.kind === 'campfire' && s.burning) {
                const f = Math.floor(now / FIRE_FRAME_MS) % art.FIRE_FRAMES;
                if (!art.drawSprite(ctx, 'fire', f, cx, by - size * 0.25, size * 1.15)) {
                    ctx.fillStyle = '#ff9a3c';
                    ctx.beginPath();
                    ctx.ellipse(cx, by - size * 0.5, size * 0.25, size * 0.4, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        function drawAgent(a, anim) {
            const cx = px(a.x);
            const by = py(a.y);
            // Shadow.
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath();
            ctx.ellipse(cx, by - r.tile * 0.1, r.tile * 0.42, r.tile * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            const pose = core.isObj(anim.agent) && typeof anim.agent.pose === 'string' ? anim.agent.pose : 'stand';
            const action = core.isObj(anim.agent) && typeof anim.agent.action === 'string' ? anim.agent.action : '';
            let drawn = false;
            if (action && Object.prototype.hasOwnProperty.call(art.ACTION, action)) {
                drawn = art.drawSprite(ctx, 'agent-actions', art.ACTION[action], cx, by, AGENT_SIZE * r.tile);
            }
            if (!drawn) {
                const frame = art.agentFrame(a.facing || 'down', pose);
                drawn = art.drawSprite(ctx, 'agent', frame, cx, by, AGENT_SIZE * r.tile);
            }
            if (!drawn) {
                ctx.fillStyle = '#f2c9a0';
                ctx.beginPath();
                ctx.arc(cx, by - r.tile * 1.0, r.tile * 0.3, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#3a6ea5';
                ctx.fillRect(cx - r.tile * 0.28, by - r.tile * 0.75, r.tile * 0.56, r.tile * 0.7);
            }
        }

        function drawWater(now, still) {
            if (!r.water.length) return;
            const t = now / 1000;
            const buckets = [[], [], [], []];
            for (let i = 0; i < r.water.length; i++) {
                const tile = r.water[i];
                const ph = (still ? 0 : t * 1.2) + tile.x * 0.9 + tile.y * 0.6;
                const s = Math.sin(ph);
                if (s < 0.15) continue;
                const level = s > 0.85 ? 3 : (s > 0.6 ? 2 : (s > 0.38 ? 1 : 0));
                const w = r.tile * (tile.deep ? 0.5 : 0.62);
                buckets[level].push(px(tile.x) - w / 2, py(tile.y) - r.tile * (0.55 + 0.1 * Math.sin(ph * 1.7)), w, Math.max(1, r.tile * 0.07));
            }
            const alpha = [0.07, 0.1, 0.14, 0.18];
            for (let b = 0; b < buckets.length; b++) {
                const rects = buckets[b];
                if (!rects.length) continue;
                ctx.fillStyle = 'rgba(255,255,255,' + alpha[b] + ')';
                for (let i = 0; i < rects.length; i += 4) ctx.fillRect(rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
            }
        }

        function drawOverlays(now) {
            const w = r.world;
            const night = world.nightFactor(w.clock);
            if (night > 0.01) {
                ctx.fillStyle = 'rgba(6,10,34,' + (0.6 * night).toFixed(3) + ')';
                ctx.fillRect(0, 0, r.cw, r.ch);
            }
            // The glow of every burning campfire, drawn after the night tint so that it lights the dark.
            const fires = [];
            w.structures.forEach(function (s) {
                if (s.kind === 'campfire' && s.burning) fires.push(s);
            });
            if (fires.length) {
                const flicker = 0.86 + 0.14 * Math.sin(now / 85);
                for (let i = 0; i < fires.length; i++) {
                    const cx = px(fires[i].x);
                    const cy = py(fires[i].y) - r.tile * 0.6;
                    const radius = r.tile * 3.6 * flicker;
                    const grad = ctx.createRadialGradient(cx, cy, r.tile * 0.2, cx, cy, radius);
                    grad.addColorStop(0, 'rgba(255,190,90,' + (0.5 * flicker).toFixed(3) + ')');
                    grad.addColorStop(0.4, 'rgba(255,140,50,' + (0.2 * flicker).toFixed(3) + ')');
                    grad.addColorStop(1, 'rgba(255,120,40,0)');
                    ctx.fillStyle = grad;
                    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
                }
            }
        }

        // draw(now, anim) paints one frame. anim: {agent:{x,y,facing,pose,action}|null, hidden:Set, thrown:{type,x,y,lift}|null,
        // particles:[{x,y,size,alpha,color}]}.
        function draw(now, anim) {
            const w = r.world;
            if (!w || !r.tile) return;
            const a = anim || {};
            const hidden = a.hidden instanceof Set ? a.hidden : null;
            const still = core.reducedMotion();
            ctx.imageSmoothingEnabled = true;
            ctx.fillStyle = BASE[0];
            ctx.fillRect(0, 0, r.cw, r.ch);
            if (r.sea) {
                // The pattern starts at the map's origin, so its tiles line up with the island's grid.
                ctx.save();
                ctx.translate(r.ox, r.oy);
                ctx.fillStyle = r.sea;
                ctx.fillRect(-r.ox, -r.oy, r.cw, r.ch);
                ctx.restore();
            }
            ctx.drawImage(layer, r.ox, r.oy, r.tile * w.width, r.tile * w.height);
            drawWater(now, still);

            // Everything that stands on the island, sorted by its base line.
            const items = [];
            for (let i = 0; i < w.deco.length; i++) {
                const d = w.deco[i];
                items.push({ y: d.y + d.dy, kind: 0, ref: d });
            }
            w.objects.forEach(function (o) {
                if (o.carried) return;
                if (hidden && hidden.has(o.id)) return;
                items.push({ y: o.y, kind: 1, ref: o });
            });
            w.structures.forEach(function (s) {
                items.push({ y: s.y, kind: 2, ref: s });
            });
            const agent = core.isObj(a.agent) ? a.agent : { x: w.agent.x, y: w.agent.y, facing: a.facing || 'down', pose: 'stand', action: '' };
            items.push({ y: agent.y + 0.01, kind: 3, ref: agent });
            items.sort(function (p, q) {
                return p.y - q.y;
            });
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (it.kind === 0) {
                    const d = it.ref;
                    const frame = Object.prototype.hasOwnProperty.call(art.DECO, d.kind) ? art.DECO[d.kind] : -1;
                    const size = (DECO_SIZE[d.kind] || 1) * d.scale * r.tile;
                    const cx = px(d.x + d.dx);
                    const by = py(d.y + d.dy);
                    if (frame < 0 || !art.drawSprite(ctx, 'deco', frame, cx, by, size)) placeholder(cx, by, size, '#3f7f38');
                } else if (it.kind === 1) {
                    const o = it.ref;
                    const lift = o.stack ? r.tile * 0.22 : 0;
                    if (o.stunned) ctx.globalAlpha = 0.75;
                    drawObject(o, px(o.x), py(o.y) - lift, OBJECT_SIZE * r.tile);
                    ctx.globalAlpha = 1;
                } else if (it.kind === 2) {
                    drawStructure(it.ref, px(it.ref.x), py(it.ref.y), now);
                } else {
                    drawAgent(it.ref, a);
                }
            }

            // The object in flight.
            if (core.isObj(a.thrown)) {
                const t = a.thrown;
                drawObject({ type: t.type }, px(t.x), py(t.y) - (Number(t.lift) || 0) * r.tile, OBJECT_SIZE * r.tile);
            }
            // Particles (digging).
            if (Array.isArray(a.particles)) {
                for (let i = 0; i < a.particles.length; i++) {
                    const p = a.particles[i];
                    if (!p) continue;
                    ctx.globalAlpha = core.clamp(Number(p.alpha) || 0, 0, 1);
                    ctx.fillStyle = typeof p.color === 'string' ? p.color : '#7a5a3a';
                    const size = Math.max(1, (Number(p.size) || 0.1) * r.tile);
                    ctx.fillRect(px(p.x) - size / 2, py(p.y) - size, size, size);
                }
                ctx.globalAlpha = 1;
            }
            drawOverlays(now);
        }

        return {
            state: r, resize: resize, setWorld: setWorld, draw: draw,
            // The pixel position of a tile centre, for the caption.
            tileCenter: function (x, y) {
                return { x: px(x), y: py(y) - r.tile / 2 };
            }
        };
    }

    BY.robinsonRender = { create: create, BASE: BASE };
})(typeof window !== 'undefined' ? window : globalThis);
