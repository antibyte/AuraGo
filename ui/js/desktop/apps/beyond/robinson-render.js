/* Beyond Robinson render: the 2D top-down canvas of the island. It never throws; a missing sprite becomes a placeholder. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const art = BY.art;
    const world = BY.robinsonWorld;
    const TERRAIN = world.TERRAIN;

    // Procedural base colours of the nine terrains (deep water, shallow water, sand, grass, jungle, rock, cliff, spring, mountain).
    const BASE = Object.freeze(['#0c3b5e', '#1f7a9c', '#e6d3a1', '#74b24d', '#3f7f38', '#8d8d86', '#5f5a52', '#56b7dc', '#7a736a']);
    // The four corners of a tile: the two edges that meet in the corner and the tile behind it.
    // u1 and u2 point from the corner into the tile along its edges, n1 and n2 are the neighbours
    // across those edges, d the neighbour behind the corner.
    const SHORE_CORNERS = Object.freeze([
        { u1: [1, 0], n1: [0, -1], u2: [0, 1], n2: [-1, 0], d: [-1, -1] },
        { u1: [-1, 0], n1: [0, -1], u2: [0, 1], n2: [1, 0], d: [1, -1] },
        { u1: [0, -1], n1: [1, 0], u2: [-1, 0], n2: [0, 1], d: [1, 1] },
        { u1: [0, -1], n1: [-1, 0], u2: [1, 0], n2: [0, 1], d: [-1, 1] }
    ]);
    // The point of each corner of a tile, in tiles.
    const CORNER_X = Object.freeze([0, 1, 1, 0]);
    const CORNER_Y = Object.freeze([0, 0, 1, 1]);
    const DECO_SIZE = Object.freeze({ palm: 2.3, bush: 1.15, boulder: 1.0, grass: 0.95, log: 1.15, flowers: 0.75 });
    const BUILD_SIZE = Object.freeze({ campfire: 1.3, wood_pile: 1.2, shelter: 1.9, cairn: 1.0, rain_catcher: 1.5, hut: 1.9, wreck: 2.2 });
    const OBJECT_SIZE = 0.82;
    const AGENT_SIZE = 1.7;
    const TILE_FIRE_SIZE = 1.25;
    const FIRE_FRAME_MS = 110;
    // How far the sharks of the wreck reach from it, in tiles (internal/beyond/robinson/wreck.go).
    const SHARK_RANGE = 3;
    // The most fires that light the night at once; beyond that the tiles still burn, but without their glow.
    const MAX_GLOWS = 48;
    // The view: the wheel zooms between 1x and 4x about the pointer, a drag moves the island, and a quarter of the
    // island stays in the canvas. The terrain layer is rebuilt for a new size, so its resolution follows the zoom up
    // to a budget of pixels and an edge of 4096; while a zoom gesture runs the old layer is scaled and rebuilt when
    // the gesture settles.
    const MIN_ZOOM = 1;
    const MAX_ZOOM = 4;
    const KEEP = 0.25;
    const LAYER_PIXELS = 9e6;
    const LAYER_EDGE = 4096;
    const ZOOM_SETTLE_MS = 140;
    // The smallest hit box of a thing on the map, in pixels: a small object stays easy to hover.
    const MIN_HIT = 16;

    function create(canvas) {
        const ctx = canvas.getContext('2d');
        const r = {
            canvas: canvas, world: null, tile: 0, tile0: 0, zoom: 1, panX: 0, panY: 0, ox: 0, oy: 0, dpr: 1, cw: 0, ch: 0,
            layer: null, layerTile: 0, layerKey: '', seaKey: '', water: [], shore: [], sea: null, zooming: false, zoomTimer: 0,
            // The tile the agent stands on; a change of it moves the view while a zoom level is active.
            agentX: -1, agentY: -1
        };
        const layer = root.document.createElement('canvas');
        const lctx = layer.getContext('2d');
        const sea = root.document.createElement('canvas');
        const sctx = sea.getContext('2d');
        r.layer = layer;

        function px(x) {
            return r.ox + (x + 0.5) * r.tile;
        }

        function py(y) {
            return r.oy + (y + 1) * r.tile;
        }

        function frameOf(table, key) {
            return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : -1;
        }

        // The static terrain: base colours, the Codex texture at low opacity and soft borders between terrains.
        // The shore of the island is round: the corners of the land that look to the water are cut by an
        // arc, so that the coast follows a curve instead of the staircase of the tiles.
        function buildLayer() {
            const w = r.world;
            const tile = r.layerTile;
            const scale = r.dpr;
            layer.width = Math.max(1, Math.round(tile * w.width * scale));
            layer.height = Math.max(1, Math.round(tile * w.height * scale));
            lctx.setTransform(scale, 0, 0, scale, 0, 0);
            lctx.imageSmoothingEnabled = true;
            r.water = [];
            r.shore = [];
            // The water comes first: the land is painted over it, so that the round shore shows the
            // water in its corners.
            for (let pass = 0; pass < 2; pass++) {
                for (let y = 0; y < w.height; y++) {
                    for (let x = 0; x < w.width; x++) {
                        const t = world.terrainAt(w, x, y);
                        const sea = t <= TERRAIN.SHALLOW;
                        if ((pass === 0) !== sea) continue;
                        const x0 = x * tile;
                        const y0 = y * tile;
                        let clipped = false;
                        lctx.globalAlpha = 1;
                        lctx.fillStyle = BASE[t] || BASE[0];
                        if (sea) {
                            lctx.fillRect(x0, y0, tile, tile);
                        } else {
                            const corners = shoreCorners(w, x, y, tile);
                            if (corners) {
                                // The water that lies in the round corners of the land.
                                fillShore(w, x, y, tile, corners);
                                lctx.save();
                                tilePath(lctx, x0, y0, tile, corners);
                                lctx.clip();
                                clipped = true;
                            }
                            lctx.fillRect(x0, y0, tile, tile);
                        }
                        // The mountain shows its peak, the other grounds lie under their texture.
                        lctx.globalAlpha = t === TERRAIN.MOUNTAIN ? 0.8 : (t <= TERRAIN.SHALLOW ? 0.35 : 0.45);
                        if (!art.drawCell(lctx, 'terrain', t, x0, y0, tile)) {
                            lctx.globalAlpha = 1;
                        }
                        // Soft borders: a strip of the neighbour's colour fades into the tile.
                        const strip = Math.max(2, tile * 0.42);
                        const edges = [[1, 0], [-1, 0], [0, 1], [0, -1]];
                        for (let i = 0; i < edges.length; i++) {
                            const nx = x + edges[i][0];
                            const ny = y + edges[i][1];
                            const n = world.terrainAt(w, nx, ny);
                            if (n === t) continue;
                            // The shore keeps its edge to the land: the water is not painted over the
                            // rounded coast of its neighbour.
                            if (sea && n > TERRAIN.SHALLOW) continue;
                            let grad;
                            if (edges[i][0] === 1) grad = lctx.createLinearGradient(x0 + tile - strip, 0, x0 + tile, 0);
                            else if (edges[i][0] === -1) grad = lctx.createLinearGradient(x0 + strip, 0, x0, 0);
                            else if (edges[i][1] === 1) grad = lctx.createLinearGradient(0, y0 + tile - strip, 0, y0 + tile);
                            else grad = lctx.createLinearGradient(0, y0 + strip, 0, y0);
                            grad.addColorStop(0, 'rgba(0,0,0,0)');
                            grad.addColorStop(1, BASE[n] || BASE[0]);
                            lctx.globalAlpha = 0.55;
                            lctx.fillStyle = grad;
                            if (edges[i][0] !== 0) lctx.fillRect(edges[i][0] === 1 ? x0 + tile - strip : x0, y0, strip, tile);
                            else lctx.fillRect(x0, edges[i][1] === 1 ? y0 + tile - strip : y0, tile, strip);
                        }
                        lctx.globalAlpha = 1;
                        if (clipped) lctx.restore();
                        if (sea) {
                            r.water.push({ x: x, y: y, deep: t === TERRAIN.DEEP });
                            const shore = shoreNeighbour(w, x, y);
                            if (shore) r.shore.push({ x: x, y: y, p: core.hash3(w.seed, x, y), dx: shore.dx, dy: shore.dy });
                        }
                    }
                }
            }
        }

        // shoreCorners returns the radius of the four corners of a land tile and the water that lies
        // in them: the corners that look to the water are round, the ones inside the island are
        // straight. The radius is at most half a tile, so that the arcs of two neighbouring tiles meet
        // exactly. A corner that bites into the tile is cut as well, and the water of the bay shows in it.
        function shoreCorners(w, x, y, tile) {
            const sea = function (tx, ty) {
                return world.terrainAt(w, tx, ty) <= TERRAIN.SHALLOW;
            };
            const R = tile * 0.5;
            const half = R * 0.5;
            const out = [];
            let any = false;
            for (let i = 0; i < 4; i++) {
                const c = SHORE_CORNERS[i];
                const n1 = sea(x + c.n1[0], y + c.n1[1]);
                const n2 = sea(x + c.n2[0], y + c.n2[1]);
                if (n1 && n2) {
                    // Two waters meet in the corner: each of them takes the half along its edge.
                    out.push({ r: R, w1: c.n1, w2: c.n2, split: true });
                    any = true;
                } else if (n1 || n2) {
                    const only = n1 ? c.n1 : c.n2;
                    out.push({ r: half, w1: only, w2: only, split: false });
                    any = true;
                } else if (sea(x + c.d[0], y + c.d[1])) {
                    // The bay lies behind the corner: its water takes the whole corner.
                    out.push({ r: half, w1: c.d, w2: c.d, split: false });
                    any = true;
                } else {
                    out.push({ r: 0, w1: null, w2: null, split: false });
                }
            }
            return any ? out : null;
        }

        // fillShore paints the water that lies in the round corners of a land tile: without it the
        // corners would show the open sea behind the island instead of the water of the shore.
        function fillShore(w, x, y, tile, corners) {
            const x0 = x * tile;
            const y0 = y * tile;
            for (let i = 0; i < 4; i++) {
                const c = corners[i];
                if (!c.r) continue;
                const g = SHORE_CORNERS[i];
                const p = [x0 + CORNER_X[i] * tile, y0 + CORNER_Y[i] * tile];
                if (c.split) {
                    paintLens(w, x, y, tile, g, p, c.r, c.w1, 'first');
                    paintLens(w, x, y, tile, g, p, c.r, c.w2, 'second');
                } else {
                    paintLens(w, x, y, tile, g, p, c.r, c.w1, 'all');
                }
            }
        }

        // paintLens fills a round corner of a land tile with the water that lies there: the colour and
        // the texture of the neighbouring water tile, so that the coast shows no seam.
        function paintLens(w, x, y, tile, g, p, r, offset, mode) {
            const wx = x + offset[0];
            const wy = y + offset[1];
            const wt = world.terrainAt(w, wx, wy);
            lctx.save();
            lctx.beginPath();
            lensPath(g, p, r, mode);
            lctx.clip();
            lctx.globalAlpha = 1;
            lctx.fillStyle = BASE[wt] || BASE[0];
            lctx.fillRect(x * tile, y * tile, tile, tile);
            lctx.globalAlpha = 0.35;
            art.drawCell(lctx, 'terrain', wt, wx * tile, wy * tile, tile);
            lctx.globalAlpha = 1;
            lctx.restore();
        }

        // lensPath traces the water in a round corner of a land tile: the whole corner, or the half of
        // it that lies along the first or the second edge. The curve is the one of the land itself,
        // so that the two fit without a seam.
        function lensPath(g, p, r, mode) {
            const e1 = [p[0] + g.u1[0] * r, p[1] + g.u1[1] * r];
            const e2 = [p[0] + g.u2[0] * r, p[1] + g.u2[1] * r];
            const c1 = [p[0] + g.u1[0] * r * 0.5, p[1] + g.u1[1] * r * 0.5];
            const c2 = [p[0] + g.u2[0] * r * 0.5, p[1] + g.u2[1] * r * 0.5];
            const m = [p[0] + (g.u1[0] + g.u2[0]) * r * 0.25, p[1] + (g.u1[1] + g.u2[1]) * r * 0.25];
            lctx.beginPath();
            if (mode === 'first') {
                lctx.moveTo(e1[0], e1[1]);
                lctx.quadraticCurveTo(c1[0], c1[1], m[0], m[1]);
                lctx.lineTo(p[0], p[1]);
            } else if (mode === 'second') {
                lctx.moveTo(m[0], m[1]);
                lctx.quadraticCurveTo(c2[0], c2[1], e2[0], e2[1]);
                lctx.lineTo(p[0], p[1]);
            } else {
                lctx.moveTo(e1[0], e1[1]);
                lctx.quadraticCurveTo(p[0], p[1], e2[0], e2[1]);
                lctx.lineTo(p[0], p[1]);
            }
            lctx.closePath();
        }

        // tilePath builds the path of a tile: every corner is cut by a curve, the ones that bite into
        // the tile the other way round.
        function tilePath(ctx, x0, y0, size, corners) {
            const r = [corners[0].r, corners[1].r, corners[2].r, corners[3].r];
            ctx.beginPath();
            ctx.moveTo(x0 + r[0], y0);
            ctx.lineTo(x0 + size - r[1], y0);
            if (r[1]) ctx.quadraticCurveTo(x0 + size, y0, x0 + size, y0 + r[1]);
            ctx.lineTo(x0 + size, y0 + size - r[2]);
            if (r[2]) ctx.quadraticCurveTo(x0 + size, y0 + size, x0 + size - r[2], y0 + size);
            ctx.lineTo(x0 + r[3], y0 + size);
            if (r[3]) ctx.quadraticCurveTo(x0, y0 + size, x0, y0 + size - r[3]);
            ctx.lineTo(x0, y0 + r[0]);
            if (r[0]) ctx.quadraticCurveTo(x0, y0, x0 + r[0], y0);
            ctx.closePath();
        }

        // shoreNeighbour reports whether the land touches the tile and in which direction it lies:
        // the spray of the shore breaks on that edge.
        function shoreNeighbour(w, x, y) {
            const land = function (tx, ty) {
                return world.terrainAt(w, tx, ty) > TERRAIN.SHALLOW;
            };
            const edges = [[-1, 0], [0, -1], [1, 0], [0, 1]];
            let dx = 0;
            let dy = 0;
            for (let i = 0; i < edges.length; i++) {
                if (!land(x + edges[i][0], y + edges[i][1])) continue;
                dx += edges[i][0];
                dy += edges[i][1];
            }
            if (!dx && !dy) return null;
            return { dx: dx, dy: dy };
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

        // The pan is limited so that a quarter of the island stays in the canvas on both axes. baseX and baseY are
        // the offsets of the centred island, which the pan is added to.
        function clampPan(baseX, baseY) {
            const w = r.world;
            const mapW = r.tile * w.width;
            const mapH = r.tile * w.height;
            const keepX = Math.min(mapW, r.cw) * KEEP;
            const keepY = Math.min(mapH, r.ch) * KEEP;
            const loX = keepX - mapW - baseX;
            const hiX = r.cw - keepX - baseX;
            const loY = keepY - mapH - baseY;
            const hiY = r.ch - keepY - baseY;
            r.panX = loX > hiX ? 0 : core.clamp(r.panX, loX, hiX);
            r.panY = loY > hiY ? 0 : core.clamp(r.panY, loY, hiY);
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
            r.tile0 = Math.max(6, Math.floor(Math.min(cw / w.width, ch / w.height)));
            r.zoom = core.clamp(r.zoom, MIN_ZOOM, MAX_ZOOM);
            // A whole tile: the cells of the terrain layer meet without a seam.
            r.tile = Math.max(r.tile0, Math.round(r.tile0 * r.zoom));
            const baseX = Math.floor((cw - r.tile * w.width) / 2);
            const baseY = Math.floor((ch - r.tile * w.height) / 2);
            clampPan(baseX, baseY);
            r.ox = baseX + r.panX;
            r.oy = baseY + r.panY;
            const seaKey = [r.tile, dpr].join(':');
            if (seaKey !== r.seaKey) {
                r.seaKey = seaKey;
                buildSea();
            }
            const perTile = Math.sqrt(LAYER_PIXELS / (w.width * w.height));
            const edge = LAYER_EDGE / Math.max(w.width, w.height);
            r.layerTile = Math.max(1, Math.min(r.tile, Math.floor(Math.min(perTile, edge) / dpr)));
            const layerKey = [w.seed, r.layerTile, dpr, w.width, w.height].join(':');
            if (layerKey !== r.layerKey && !r.zooming) {
                r.layerKey = layerKey;
                buildLayer();
            }
        }

        function stopZoomTimer() {
            if (r.zoomTimer) root.clearTimeout(r.zoomTimer);
            r.zoomTimer = 0;
            r.zooming = false;
        }

        function setWorld(w) {
            r.world = w;
            r.layerKey = '';
            r.seaKey = '';
            if (!w) {
                // No island: the canvas shows open water until the next run delivers one, and the view starts over.
                r.zoom = MIN_ZOOM;
                r.panX = 0;
                r.panY = 0;
                stopZoomTimer();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.fillStyle = BASE[0];
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                return;
            }
            resize();
        }

        // zoomAt multiplies the zoom by factor and keeps the world point under (cx, cy) where it is.
        function zoomAt(cx, cy, factor) {
            const w = r.world;
            if (!w || !r.tile || !(factor > 0)) return;
            const next = core.clamp(r.zoom * factor, MIN_ZOOM, MAX_ZOOM);
            if (next === r.zoom) return;
            const wx = (cx - r.ox) / r.tile;
            const wy = (cy - r.oy) / r.tile;
            r.zoom = next;
            r.tile = Math.max(r.tile0, Math.round(r.tile0 * next));
            r.panX = Math.round(cx - wx * r.tile - Math.floor((r.cw - r.tile * w.width) / 2));
            r.panY = Math.round(cy - wy * r.tile - Math.floor((r.ch - r.tile * w.height) / 2));
            r.zooming = true;
            if (r.zoomTimer) root.clearTimeout(r.zoomTimer);
            r.zoomTimer = root.setTimeout(function () {
                r.zoomTimer = 0;
                r.zooming = false;
                resize();
            }, ZOOM_SETTLE_MS);
            resize();
        }

        // panBy moves the island by a number of canvas pixels.
        function panBy(dx, dy) {
            if (!r.world || !r.tile) return;
            r.panX += Math.round(dx);
            r.panY += Math.round(dy);
            resize();
        }

        // resetView brings the whole island back: 1x, centred.
        function resetView() {
            if (!r.world || !r.tile) return;
            r.zoom = MIN_ZOOM;
            r.panX = 0;
            r.panY = 0;
            stopZoomTimer();
            resize();
        }

        // setZoom sets the zoom level and keeps the island where it is.
        function setZoom(level) {
            const w = r.world;
            if (!w || !r.tile) return;
            const next = core.clamp(level, MIN_ZOOM, MAX_ZOOM);
            if (next === r.zoom) return;
            r.zoom = next;
            r.tile = Math.max(r.tile0, Math.round(r.tile0 * next));
            stopZoomTimer();
            resize();
        }

        // centerOnAgent puts the agent in the middle of the canvas. The pan is limited, so the agent
        // stays as close to the middle as the island allows. Without a tile the agent stands on now
        // it takes the one of the island.
        function centerOnAgent(x, y) {
            const w = r.world;
            if (!w || !r.tile) return;
            const tx = Number.isFinite(x) ? x : w.agent.x;
            const ty = Number.isFinite(y) ? y : w.agent.y;
            const baseX = Math.floor((r.cw - r.tile * w.width) / 2);
            const baseY = Math.floor((r.ch - r.tile * w.height) / 2);
            r.panX = Math.round(r.cw / 2 - (tx + 0.5) * r.tile - baseX);
            r.panY = Math.round(r.ch / 2 - (ty + 1) * r.tile - baseY);
            clampPan(baseX, baseY);
            resize();
        }

        function placeholder(cx, by, size, color) {
            const w = size * 0.5;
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
            berries: '#a8324a', mushroom: '#c9a27a', root: '#7a5a3a',
            torch: '#ffb347', poultice: '#8fbf6a', basket: '#b98a4e', fish_cooked: '#c98b52', crab_cooked: '#e07a4f'
        });

        // The sheet and the frame of a type: the plan's own sheet first, the crafted one for what the agent makes,
        // the salvaged one for what the wreck holds.
        function typeSprite(table, sheetId, key) {
            const frame = frameOf(table, key);
            if (frame >= 0) return { id: sheetId, frame: frame };
            const crafted = frameOf(art.CRAFTED, key);
            if (crafted >= 0) return { id: 'crafted', frame: crafted };
            const salvage = frameOf(art.SALVAGE, key);
            if (salvage >= 0) return { id: 'salvage', frame: salvage };
            return null;
        }

        function drawObject(o, cx, by, size) {
            if (o.spoiled) ctx.globalAlpha = 0.65;
            const sp = typeSprite(art.OBJECT, 'objects', o.type);
            if (!sp || !art.drawSprite(ctx, sp.id, sp.frame, cx, by, size)) {
                placeholder(cx, by, size, OBJECT_COLOR[o.type] || '#888');
            }
            ctx.globalAlpha = 1;
            if (o.cooked) {
                ctx.fillStyle = '#ffbf5e';
                ctx.beginPath();
                ctx.arc(cx + size * 0.24, by - size * 0.68, Math.max(1.5, size * 0.08), 0, Math.PI * 2);
                ctx.fill();
            }
            if (o.type === 'torch' && o.lit) {
                ctx.fillStyle = '#ff9a3c';
                ctx.beginPath();
                ctx.arc(cx, by - size * 0.78, Math.max(2, size * 0.12), 0, Math.PI * 2);
                ctx.fill();
            }
            if (o.type === 'shell' && o.water > 0) {
                ctx.fillStyle = '#56b7dc';
                ctx.beginPath();
                ctx.arc(cx + size * 0.2, by - size * 0.55, Math.max(1.5, size * 0.09), 0, Math.PI * 2);
                ctx.fill();
            }
        }

        function drawStructure(s, cx, by, now) {
            const size = (BUILD_SIZE[s.kind] || 1) * r.tile;
            const sp = typeSprite(art.BUILD, 'builds', s.kind);
            if (s.kind === 'shelter' && s.durability > 0 && s.durability < 60) {
                ctx.globalAlpha = 0.8;
            }
            if (!sp || !art.drawSprite(ctx, sp.id, sp.frame, cx, by, size)) {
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
            ctx.globalAlpha = 1;
            if (s.kind === 'shelter' && s.reinforced) {
                ctx.strokeStyle = '#d4b483';
                ctx.lineWidth = Math.max(1.2, r.tile * 0.05);
                ctx.beginPath();
                ctx.moveTo(cx - size * 0.24, by - size * 0.35);
                ctx.lineTo(cx + size * 0.24, by - size * 0.15);
                ctx.stroke();
            }
            if (s.kind === 'rain_catcher' && s.water >= 30) {
                ctx.fillStyle = '#56b7dc';
                ctx.beginPath();
                ctx.arc(cx, by - size * 0.52, Math.max(2, r.tile * 0.12), 0, Math.PI * 2);
                ctx.fill();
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

        // The wreck of the ship: the hull lies in the water, bigger than a tile.
        function drawWreck(s, cx, by) {
            const size = r.tile * 2.2;
            const frame = frameOf(art.WRECK, 'wreck');
            if (frame >= 0 && art.drawSprite(ctx, 'wreck', frame, cx, by, size)) return;
            // Without its sprite the hull is a dark shape on the water.
            ctx.fillStyle = '#4a4238';
            ctx.beginPath();
            ctx.ellipse(cx, by - size * 0.16, size * 0.42, size * 0.16, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#6b5f4c';
            ctx.fillRect(cx - size * 0.05, by - size * 0.5, size * 0.08, size * 0.36);
        }

        // The tiles that carry a shark: the shallow water within the range of the wreck, and only
        // those of them that hold a fin. The map draws them and the pointer finds them, so both
        // take the list from here.
        function sharkTiles() {
            const w = r.world;
            if (!w) return [];
            let wreck = null;
            w.structures.forEach(function (s) {
                if (s.kind === 'wreck' && !wreck) wreck = s;
            });
            if (!wreck) return [];
            const out = [];
            for (let dy = -SHARK_RANGE; dy <= SHARK_RANGE; dy++) {
                for (let dx = -SHARK_RANGE; dx <= SHARK_RANGE; dx++) {
                    const x = wreck.x + dx;
                    const y = wreck.y + dy;
                    if (world.terrainAt(w, x, y) !== TERRAIN.SHALLOW) continue;
                    const h = core.hash3(w.seed, x, y);
                    // Not every tile of the range carries a shark.
                    if (h > 0.6) continue;
                    out.push({ x: x, y: y, h: h });
                }
            }
            return out;
        }

        // The sharks around the wreck: a fin on the water of their range, circling slowly.
        function drawSharks(now, still) {
            const tiles = sharkTiles();
            const frame = frameOf(art.WRECK, 'fin');
            for (let i = 0; i < tiles.length; i++) {
                const tile = tiles[i];
                const phase = now / 1400 + tile.h * 6.283;
                // The fin swims in its own tile and wanders a little around it.
                const cx = px(tile.x) + Math.cos(phase) * r.tile * 0.22;
                const cy = py(tile.y) + Math.sin(phase * 0.8) * r.tile * 0.14;
                const size = r.tile * 0.75;
                if (frame >= 0 && art.drawSprite(ctx, 'wreck', frame, cx, cy, size)) continue;
                ctx.fillStyle = '#3d5566';
                ctx.beginPath();
                ctx.moveTo(cx - size * 0.26, cy);
                ctx.lineTo(cx, cy - size * 0.46);
                ctx.lineTo(cx + size * 0.26, cy);
                ctx.closePath();
                ctx.fill();
            }
        }

        // The holes the agent dug: a dark pit in the ground of the tile, or filled with rainwater.
        function drawHoles() {
            const w = r.world;
            const dug = core.asArray(w.dug);
            const filled = new Set();
            core.asArray(w.water_holes).forEach(function (hp) {
                if (core.isObj(hp)) filled.add((Number(hp.x) | 0) + ':' + (Number(hp.y) | 0));
            });
            for (let i = 0; i < dug.length; i++) {
                const p = dug[i];
                if (!core.isObj(p)) continue;
                const cx = px(p.x);
                const cy = py(p.y) - r.tile * 0.5;
                const size = r.tile;
                // The loose earth around the pit.
                ctx.fillStyle = 'rgba(78,58,34,0.5)';
                ctx.beginPath();
                ctx.ellipse(cx, cy, size * 0.44, size * 0.35, 0, 0, Math.PI * 2);
                ctx.fill();
                // The pit itself.
                ctx.fillStyle = 'rgba(22,15,9,0.9)';
                ctx.beginPath();
                ctx.ellipse(cx, cy + size * 0.02, size * 0.31, size * 0.23, 0, 0, Math.PI * 2);
                ctx.fill();
                if (filled.has((Number(p.x) | 0) + ':' + (Number(p.y) | 0))) {
                    ctx.fillStyle = 'rgba(70,165,220,0.85)';
                    ctx.beginPath();
                    ctx.ellipse(cx, cy + size * 0.03, size * 0.24, size * 0.17, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        }

        // The flame on a tile that burns (internal/beyond/robinson/fire.go). Neighbouring tiles flicker out of step.
        function drawTileFire(f, cx, by, now) {
            const size = TILE_FIRE_SIZE * r.tile;
            const frame = Math.floor(now / FIRE_FRAME_MS + core.hash3(f.x, f.y, 3) * art.FIRE_FRAMES) % art.FIRE_FRAMES;
            if (!art.drawSprite(ctx, 'fire', frame, cx, by, size)) {
                ctx.fillStyle = '#ff9a3c';
                ctx.beginPath();
                ctx.ellipse(cx, by - size * 0.4, size * 0.25, size * 0.4, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // The figure as drawAgent paints it: its position, the pose and the action sprite of the animation.
        function agentState(a, anim) {
            const an = core.isObj(anim) && core.isObj(anim.agent) ? anim.agent : null;
            return {
                cx: px(a.x), by: py(a.y),
                pose: an && typeof an.pose === 'string' ? an.pose : 'stand',
                action: an && typeof an.action === 'string' ? an.action : ''
            };
        }

        function drawAgent(a, anim, now) {
            const st = agentState(a, anim);
            const cx = st.cx;
            const by = st.by;
            // The fall: while the castaway goes down, the frames of the collapse are shown.
            const death = core.isObj(anim) && core.isObj(anim.death) ? anim.death : null;
            if (death) {
                const frame = Math.min(art.DEATH_FRAMES - 1, Math.max(0, Math.floor(death.p * art.DEATH_FRAMES)));
                art.drawSprite(ctx, 'death', frame, px(death.x), py(death.y), AGENT_SIZE * r.tile);
                return;
            }
            // The corpse: the body of the cause that killed him, with the blood around it.
            const w = r.world;
            if (w && w.agent && w.agent.dead) {
                drawCorpse(w.agent, anim, now);
                return;
            }
            // Shadow.
            ctx.fillStyle = 'rgba(0,0,0,0.28)';
            ctx.beginPath();
            ctx.ellipse(cx, by - r.tile * 0.1, r.tile * 0.42, r.tile * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            let drawn = false;
            if (st.action && Object.prototype.hasOwnProperty.call(art.ACTION, st.action)) {
                drawn = art.drawSprite(ctx, 'agent-actions', art.ACTION[st.action], cx, by, AGENT_SIZE * r.tile);
            }
            if (!drawn) {
                const frame = art.agentFrame(a.facing || 'down', st.pose);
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

        // The dead castaway: the body that lies where he fell.
        function drawCorpse(a, anim, now) {
            const cause = typeof a.cause === 'string' ? a.cause : '';
            const frame = Object.prototype.hasOwnProperty.call(art.CORPSE, cause) ? art.CORPSE[cause] : 0;
            const cx = px(a.x);
            const by = py(a.y);
            drawBlood(anim, now, cx, by);
            ctx.fillStyle = 'rgba(0,0,0,0.3)';
            ctx.beginPath();
            ctx.ellipse(cx, by - r.tile * 0.08, r.tile * 0.5, r.tile * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
            art.drawSprite(ctx, 'corpse', frame, cx, by, AGENT_SIZE * r.tile);
        }

        // The blood where he fell: it spreads while he goes down and dries up afterwards. The pool is
        // wider than the body, so that it shows around him.
        function drawBlood(anim, now, cx, by) {
            const at = core.isObj(anim) ? Number(anim.deathAt) || 0 : 0;
            const age = at > 0 ? Math.max(0, (now - at) / 1000) : 99;
            const frame = Math.min(art.BLOOD_FRAMES - 1, Math.floor(age / 0.32));
            ctx.globalAlpha = core.clamp(1 - Math.max(0, age - 0.8) * 0.07, 0.55, 1);
            art.drawSprite(ctx, 'blood', frame, cx, by + r.tile * 0.12, r.tile * 2.3);
            ctx.globalAlpha = 1;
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
            drawSpray(t, still);
        }

        // The spray at the shore: the foam breaks on the land and falls back, modulated by tide.
        function drawSpray(t, still) {
            if (!r.shore.length) return;
            const frames = art.SPRAY_FRAMES;
            const tide = r.world && r.world.tide;
            const speed = tide === 'high' ? 0.28 : (tide === 'low' ? 0.16 : 0.22);
            const alphaBoost = tide === 'high' ? 1.2 : (tide === 'low' ? 0.72 : 1);
            for (let i = 0; i < r.shore.length; i++) {
                const tile = r.shore[i];
                const ph = still ? 0 : (t * speed + tile.p) % 1;
                if (ph > 0.62) continue;
                const frame = Math.min(frames - 1, Math.floor((ph / 0.62) * frames));
                // The foam lies on the edge of the water that looks to the land.
                const len = Math.max(1, Math.sqrt(tile.dx * tile.dx + tile.dy * tile.dy));
                const cx = px(tile.x) + (tile.dx / len) * r.tile * 0.28;
                const cy = py(tile.y) - r.tile * 0.5 + (tile.dy / len) * r.tile * 0.28;
                ctx.globalAlpha = core.clamp((0.3 + 0.4 * Math.sin((ph / 0.62) * Math.PI)) * alphaBoost, 0, 0.9);
                art.drawSprite(ctx, 'spray', frame, cx, cy, r.tile * 0.95);
            }
            ctx.globalAlpha = 1;
        }

        // The weather over the island: clouds drift, fog hangs low, heatwaves shimmer, rain/storms pour.
        function drawWeather(now, still) {
            const wx = r.world.weather;
            if (!core.isObj(wx)) return;
            if (wx.kind === 'cloudy' || wx.kind === 'rain' || wx.kind === 'storm') drawClouds(now, still, wx.kind === 'cloudy');
            if (wx.kind === 'fog') {
                drawFog(now, still);
                return;
            }
            if (wx.kind === 'heatwave') {
                ctx.fillStyle = 'rgba(255,195,90,0.12)';
                ctx.fillRect(0, 0, r.cw, r.ch);
                return;
            }
            if (wx.kind !== 'rain' && wx.kind !== 'storm') return;
            if (wx.kind === 'storm') {
                ctx.fillStyle = 'rgba(8,12,26,0.22)';
                ctx.fillRect(0, 0, r.cw, r.ch);
                if (!still && Math.sin(now / 190) > 0.96 && (Math.floor(now / 900) % 7 === 0)) {
                    ctx.fillStyle = 'rgba(225,240,255,0.16)';
                    ctx.fillRect(0, 0, r.cw, r.ch);
                }
            }
            drawRain(now, still, wx.kind === 'storm', Number(wx.wind) || 0);
        }

        // Soft drifting mist banks over the island during fog.
        function drawFog(now, still) {
            const t = still ? 0 : now / 1000;
            ctx.fillStyle = 'rgba(210,224,235,0.18)';
            ctx.fillRect(0, 0, r.cw, r.ch);
            for (let i = 0; i < 6; i++) {
                const h = core.hash3(i, 41, 7);
                const h2 = core.hash3(i, 73, 3);
                const w = r.cw * (0.45 + h * 0.35);
                const hgt = r.ch * (0.28 + h2 * 0.16);
                const span = r.cw + w * 2;
                const x = ((h2 * span + t * (4 + h * 5)) % span) - w;
                const y = h * r.ch;
                ctx.save();
                ctx.translate(x + w / 2, y + hgt / 2);
                ctx.scale(1, hgt / w);
                const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
                grad.addColorStop(0, 'rgba(225,236,244,0.28)');
                grad.addColorStop(1, 'rgba(225,236,244,0)');
                ctx.fillStyle = grad;
                ctx.fillRect(-w / 2, -w / 2, w, w);
                ctx.restore();
            }
        }

        // Soft clouds that drift from left to right; white by day, dark under rain.
        function drawClouds(now, still, light) {
            const t = still ? 0 : now / 1000;
            const count = light ? 4 : 7;
            for (let i = 0; i < count; i++) {
                const h = core.hash3(i, 23, 5);
                const h2 = core.hash3(i, 57, 9);
                const w = r.cw * (0.34 + h * 0.3);
                const hgt = r.ch * (0.2 + h2 * 0.12);
                const span = r.cw + w * 2;
                const x = ((h2 * span + t * (6 + h * 10)) % span) - w;
                const y = h * r.ch;
                ctx.save();
                ctx.translate(x + w / 2, y + hgt / 2);
                ctx.scale(1, hgt / w);
                const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
                grad.addColorStop(0, light ? 'rgba(255,255,255,0.16)' : 'rgba(18,24,38,0.3)');
                grad.addColorStop(1, light ? 'rgba(255,255,255,0)' : 'rgba(18,24,38,0)');
                ctx.fillStyle = grad;
                ctx.fillRect(-w / 2, -w / 2, w, w);
                ctx.restore();
            }
        }

        // Streaks of rain that fall and lean with the wind.
        function drawRain(now, still, heavy, wind) {
            const t = still ? 0 : now / 1000;
            const count = heavy ? 150 : 80;
            const len = Math.max(6, r.tile * (heavy ? 0.95 : 0.65));
            const slant = 0.14 + 0.1 * wind;
            ctx.strokeStyle = heavy ? 'rgba(196,220,244,0.5)' : 'rgba(196,220,244,0.36)';
            ctx.lineWidth = Math.max(1, r.tile * 0.035);
            ctx.beginPath();
            for (let i = 0; i < count; i++) {
                const phase = core.hash3(i, 91, 7);
                const speed = 0.9 + core.hash3(i, 5, 11) * 0.8;
                const y = ((phase + t * speed) % 1) * (r.ch + len) - len;
                const x = core.hash3(i, 17, 3) * (r.cw + r.ch * slant) - y * slant;
                ctx.moveTo(x, y);
                ctx.lineTo(x - len * slant, y + len);
            }
            ctx.stroke();
        }

        function drawOverlays(now, still) {
            const w = r.world;
            const tint = world.daylightTint(w.clock);
            if (tint.a > 0.01) {
                ctx.fillStyle = 'rgba(' + tint.r + ',' + tint.g + ',' + tint.b + ',' + tint.a.toFixed(3) + ')';
                ctx.fillRect(0, 0, r.cw, r.ch);
            }
            // The glow of every burning campfire, lit torch and burning tile, drawn after the night tint.
            const fires = [];
            w.structures.forEach(function (s) {
                if (s.kind === 'campfire' && s.burning) fires.push({ x: s.x, y: s.y, k: 1 });
            });
            w.objects.forEach(function (o) {
                if (o.type !== 'torch' || !o.lit || fires.length >= MAX_GLOWS) return;
                if (o.carried) fires.push({ x: w.agent.x, y: w.agent.y, k: 0.72 });
                else fires.push({ x: o.x, y: o.y, k: 0.72 });
            });
            core.asArray(w.fires).forEach(function (f) {
                if (fires.length < MAX_GLOWS) fires.push({ x: f.x, y: f.y, k: 0.6 });
            });
            if (fires.length) {
                const flicker = 0.86 + 0.14 * Math.sin(now / 85);
                for (let i = 0; i < fires.length; i++) {
                    const cx = px(fires[i].x);
                    const cy = py(fires[i].y) - r.tile * 0.6;
                    const radius = r.tile * 3.6 * flicker * fires[i].k;
                    const grad = ctx.createRadialGradient(cx, cy, r.tile * 0.2, cx, cy, radius);
                    grad.addColorStop(0, 'rgba(255,190,90,' + (0.5 * flicker).toFixed(3) + ')');
                    grad.addColorStop(0.4, 'rgba(255,140,50,' + (0.2 * flicker).toFixed(3) + ')');
                    grad.addColorStop(1, 'rgba(255,120,40,0)');
                    ctx.fillStyle = grad;
                    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
                }
            }
            drawWeather(now, still);
        }

        // Everything that stands on the island, sorted by its base line: the list draw() paints and pick() walks.
        // kind 0 is decoration, 1 an object, 2 a structure, 3 the agent, 4 a tile that burns, 5 a shark.
        // The sharks come first: they swim under everything, so a thing on the same tile wins over them.
        function collect(anim) {
            const w = r.world;
            const a = anim || {};
            const hidden = a.hidden instanceof Set ? a.hidden : null;
            const items = [];
            const sharks = sharkTiles();
            for (let i = 0; i < sharks.length; i++) {
                items.push({ y: sharks[i].y, kind: 5, ref: sharks[i] });
            }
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
            core.asArray(w.fires).forEach(function (f) {
                items.push({ y: f.y + 0.005, kind: 4, ref: f });
            });
            const agent = core.isObj(a.agent) ? a.agent : { x: w.agent.x, y: w.agent.y, facing: a.facing || 'down', pose: 'stand', action: '' };
            items.push({ y: agent.y + 0.01, kind: 3, ref: agent });
            items.sort(function (p, q) {
                return p.y - q.y;
            });
            return items;
        }

        // ---- geometry: what a thing of the list occupies on the canvas ----

        // The rectangle a sprite fills: drawSprite scales the cell width to `size` and anchors the frame bottom centre.
        function spriteBox(id, index, cx, by, size) {
            const s = art.sheet(id);
            const f = index >= 0 ? art.frame(id, index) : null;
            if (!s || !f || !(s.cw > 0)) return null;
            const k = size / s.cw;
            const w = f.sw * k;
            const h = f.sh * k;
            if (!(w > 0) || !(h > 0)) return null;
            return { x: cx - w / 2, y: by - h, w: w, h: h };
        }

        // The placeholder without a sprite: the ellipse of half the size.
        function ellipseBox(cx, by, size) {
            const w = size * 0.5;
            return { x: cx - w * 0.6, y: by - w, w: w * 1.2, h: w };
        }

        // The three stacked stones of a structure without a sprite.
        function cairnBox(cx, by, size) {
            return { x: cx - size * 0.5, y: by - size * 0.67, w: size, h: size * 0.66 };
        }

        function agentBox(a, anim) {
            const st = agentState(a, anim);
            const w = r.world;
            // The fall and the corpse have their own place on the ground.
            const death = core.isObj(anim) && core.isObj(anim.death) ? anim.death : null;
            if (death) {
                const frame = Math.min(art.DEATH_FRAMES - 1, Math.max(0, Math.floor(death.p * art.DEATH_FRAMES)));
                return spriteBox('death', frame, px(death.x), py(death.y), AGENT_SIZE * r.tile) ||
                    { x: px(death.x) - r.tile * 0.4, y: py(death.y) - r.tile * 0.6, w: r.tile * 0.8, h: r.tile * 0.6 };
            }
            if (w && w.agent && w.agent.dead) {
                const cause = typeof w.agent.cause === 'string' ? w.agent.cause : '';
                const frame = Object.prototype.hasOwnProperty.call(art.CORPSE, cause) ? art.CORPSE[cause] : 0;
                return spriteBox('corpse', frame, px(w.agent.x), py(w.agent.y), AGENT_SIZE * r.tile) ||
                    { x: px(w.agent.x) - r.tile * 0.4, y: py(w.agent.y) - r.tile * 0.5, w: r.tile * 0.8, h: r.tile * 0.5 };
            }
            if (st.action && Object.prototype.hasOwnProperty.call(art.ACTION, st.action)) {
                const box = spriteBox('agent-actions', art.ACTION[st.action], st.cx, st.by, AGENT_SIZE * r.tile);
                if (box) return box;
            }
            return spriteBox('agent', art.agentFrame(a.facing || 'down', st.pose), st.cx, st.by, AGENT_SIZE * r.tile) ||
                { x: st.cx - r.tile * 0.3, y: st.by - r.tile * 1.3, w: r.tile * 0.6, h: r.tile * 1.3 };
        }

        // The box of one thing of the list, with the geometry draw() uses for it.
        function boxOf(it, anim) {
            const ref = it.ref;
            if (it.kind === 0) {
                const size = (DECO_SIZE[ref.kind] || 1) * ref.scale * r.tile;
                const cx = px(ref.x + ref.dx);
                const by = py(ref.y + ref.dy);
                return spriteBox('deco', frameOf(art.DECO, ref.kind), cx, by, size) || ellipseBox(cx, by, size);
            }
            if (it.kind === 1) {
                const size = OBJECT_SIZE * r.tile;
                const cx = px(ref.x);
                const by = py(ref.y) - (ref.stack ? r.tile * 0.22 : 0);
                const sp = typeSprite(art.OBJECT, 'objects', ref.type);
                return (sp && spriteBox(sp.id, sp.frame, cx, by, size)) || ellipseBox(cx, by, size);
            }
            if (it.kind === 2) {
                const size = (BUILD_SIZE[ref.kind] || 1) * r.tile;
                const cx = px(ref.x);
                const by = py(ref.y);
                if (ref.kind === 'wreck') {
                    return spriteBox('wreck', frameOf(art.WRECK, 'wreck'), cx, by, size) || ellipseBox(cx, by, size);
                }
                const sp = typeSprite(art.BUILD, 'builds', ref.kind);
                return (sp && spriteBox(sp.id, sp.frame, cx, by, size)) || cairnBox(cx, by, size);
            }
            if (it.kind === 4) {
                const size = TILE_FIRE_SIZE * r.tile;
                const cx = px(ref.x);
                const by = py(ref.y);
                return spriteBox('fire', 0, cx, by, size) || ellipseBox(cx, by, size);
            }
            if (it.kind === 5) {
                // The fin swims in its tile; the whole tile answers the pointer.
                return { x: px(ref.x) - r.tile * 0.5, y: py(ref.y) - r.tile, w: r.tile, h: r.tile };
            }
            return agentBox(ref, anim);
        }

        // pick(mx, my, anim) answers what stands under a canvas point: {kind: 'deco'|'object'|'structure'|'fire'|'shark'|'agent',
        // name} or null. It walks the list of draw() backwards, so the thing in front wins; what draw() leaves out
        // (carried and hidden objects) cannot be hit.
        function pick(mx, my, anim) {
            const w = r.world;
            if (!w || !r.tile) return null;
            const items = collect(anim);
            for (let i = items.length - 1; i >= 0; i--) {
                const it = items[i];
                const box = boxOf(it, anim);
                if (!box) continue;
                const bw = Math.max(box.w, MIN_HIT);
                const bh = Math.max(box.h, MIN_HIT);
                const cx = box.x + box.w / 2;
                const by = box.y + box.h;
                if (mx < cx - bw / 2 || mx > cx + bw / 2 || my < by - bh || my > by) continue;
                if (it.kind === 0) return { kind: 'deco', name: it.ref.kind };
                if (it.kind === 1) return { kind: 'object', name: it.ref.type };
                if (it.kind === 2) return { kind: 'structure', name: it.ref.kind };
                if (it.kind === 4) return { kind: 'fire', name: 'fire' };
                if (it.kind === 5) return { kind: 'shark', name: 'shark' };
                return { kind: 'agent', name: '' };
            }
            return null;
        }

        // agentAnchor(anim) is the figure on the canvas: the centre of its box, its base line and its top.
        function agentAnchor(anim) {
            const w = r.world;
            if (!w || !r.tile) return null;
            const a = core.isObj(anim) && core.isObj(anim.agent) ? anim.agent : {
                x: w.agent.x, y: w.agent.y, facing: anim && anim.facing, pose: 'stand', action: ''
            };
            const box = agentBox(a, anim);
            return { x: box.x + box.w / 2, base: box.y + box.h, top: box.y, w: box.w, h: box.h };
        }

        // draw(now, anim) paints one frame. anim: {agent:{x,y,facing,pose,action}|null, hidden:Set, thrown:{type,x,y,lift}|null,
        // particles:[{x,y,size,alpha,color}]}.
        function draw(now, anim) {
            const w = r.world;
            if (!w || !r.tile) return;
            const a = anim || {};
            const still = core.reducedMotion();
            // While a zoom level is active, the agent stays in the middle of the canvas when he moves.
            const agent = core.isObj(a.agent) ? a.agent : w.agent;
            if (r.zoom > MIN_ZOOM && (agent.x !== r.agentX || agent.y !== r.agentY)) {
                r.agentX = agent.x;
                r.agentY = agent.y;
                centerOnAgent(agent.x, agent.y);
            }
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
            // The holes the agent dug lie in the ground, under everything that stands on the island.
            drawHoles();
            drawWater(now, still);
            // The sharks swim in the water of the wreck, under everything that stands on the island.
            drawSharks(now, still);

            const items = collect(a);
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (it.kind === 0) {
                    const d = it.ref;
                    const frame = frameOf(art.DECO, d.kind);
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
                    if (it.ref.kind === 'wreck') {
                        drawWreck(it.ref, px(it.ref.x), py(it.ref.y));
                    } else {
                        drawStructure(it.ref, px(it.ref.x), py(it.ref.y), now);
                    }
                } else if (it.kind === 4) {
                    drawTileFire(it.ref, px(it.ref.x), py(it.ref.y), now);
                } else if (it.kind === 5) {
                    // The fins are already painted under everything else.
                } else {
                    drawAgent(it.ref, a, now);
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
            drawOverlays(now, still);
        }

        return {
            state: r, resize: resize, setWorld: setWorld, draw: draw,
            zoomAt: zoomAt, panBy: panBy, resetView: resetView, setZoom: setZoom, centerOnAgent: centerOnAgent,
            pick: pick, agentAnchor: agentAnchor,
            destroy: stopZoomTimer,
            // The pixel position of a tile centre, for the caption.
            tileCenter: function (x, y) {
                return { x: px(x), y: py(y) - r.tile / 2 };
            }
        };
    }

    BY.robinsonRender = { create: create, BASE: BASE, MIN_ZOOM: MIN_ZOOM, MAX_ZOOM: MAX_ZOOM };
})(typeof window !== 'undefined' ? window : globalThis);
