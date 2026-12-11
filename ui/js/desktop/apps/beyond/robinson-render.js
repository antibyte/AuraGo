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
    const DECO_SIZE = Object.freeze({ palm: 2.3, bush: 1.15, boulder: 1.0, grass: 0.95, log: 1.15, flowers: 0.75 });
    const BUILD_SIZE = Object.freeze({ campfire: 1.3, wood_pile: 1.2, shelter: 1.9, cairn: 1.0, rain_catcher: 1.5, hut: 1.9, wreck: 2.2, fish_trap: 1.45, garden: 1.7, solar_still: 1.75, hammock: 1.9 });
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

    function frameOf(table, key) {
        return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : -1;
    }

    // Share atlas lookups across drawing, hit testing and the workshop.
    const sprites = new Map();
    const sheets = { objects: art.OBJECT, builds: art.BUILD, crafted: art.CRAFTED, salvage: art.SALVAGE, camp: art.CAMP };
    Object.keys(sheets).forEach(function (id) {
        Object.keys(sheets[id]).forEach(function (key) {
            sprites.set(key, { id: id, frame: sheets[id][key] });
        });
    });

    function itemSprite(key) {
        return sprites.get(key);
    }

    function create(canvas) {
        const ctx = canvas.getContext('2d');
        const r = {
            canvas: canvas, world: null, tile: 0, tile0: 0, zoom: 1, panX: 0, panY: 0, ox: 0, oy: 0, dpr: 1, cw: 0, ch: 0,
            layer: null, layerTile: 0, layerKey: '', seaKey: '', water: [], shore: [], landLoops: [], sea: null, zooming: false, zoomTimer: 0,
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

        // Dual-grid marching squares over tile centres + Chaikin curve subdivision: turns discrete grid
        // borders into continuous, sweeping organic curves for both the lagoon reef and the island shore.
        function extractContours(w, isInside) {
            const segments = [];
            const addSeg = function (ax, ay, bx, by) {
                segments.push({ ax: ax, ay: ay, bx: bx, by: by });
            };
            for (let cy = -1; cy < w.height; cy++) {
                for (let cx = -1; cx < w.width; cx++) {
                    const b0 = isInside(cx, cy) ? 8 : 0;
                    const b1 = isInside(cx + 1, cy) ? 4 : 0;
                    const b2 = isInside(cx + 1, cy + 1) ? 2 : 0;
                    const b3 = isInside(cx, cy + 1) ? 1 : 0;
                    const code = b0 | b1 | b2 | b3;
                    if (code === 0 || code === 15) continue;
                    const tx = cx + 1.0, ty = cy + 0.5;
                    const rx = cx + 1.5, ry = cy + 1.0;
                    const bx = cx + 1.0, by = cy + 1.5;
                    const lx = cx + 0.5, ly = cy + 1.0;
                    switch (code) {
                        case 1: addSeg(lx, ly, bx, by); break;
                        case 2: addSeg(bx, by, rx, ry); break;
                        case 3: addSeg(lx, ly, rx, ry); break;
                        case 4: addSeg(rx, ry, tx, ty); break;
                        case 5: addSeg(lx, ly, bx, by); addSeg(rx, ry, tx, ty); break;
                        case 6: addSeg(bx, by, tx, ty); break;
                        case 7: addSeg(lx, ly, tx, ty); break;
                        case 8: addSeg(tx, ty, lx, ly); break;
                        case 9: addSeg(tx, ty, bx, by); break;
                        case 10: addSeg(tx, ty, lx, ly); addSeg(bx, by, rx, ry); break;
                        case 11: addSeg(tx, ty, rx, ry); break;
                        case 12: addSeg(rx, ry, lx, ly); break;
                        case 13: addSeg(rx, ry, bx, by); break;
                        case 14: addSeg(bx, by, lx, ly); break;
                    }
                }
            }
            // Chain directed segments into closed loops by half-grid point key.
            const keyOf = function (x, y) {
                return Math.round(x * 2) + ':' + Math.round(y * 2);
            };
            const byStart = new Map();
            for (let i = 0; i < segments.length; i++) {
                const seg = segments[i];
                const k = keyOf(seg.ax, seg.ay);
                let list = byStart.get(k);
                if (!list) {
                    list = [];
                    byStart.set(k, list);
                }
                list.push(i);
            }
            const used = new Uint8Array(segments.length);
            const loops = [];
            for (let i = 0; i < segments.length; i++) {
                if (used[i]) continue;
                used[i] = 1;
                const first = segments[i];
                const pts = [{ x: first.ax, y: first.ay }];
                let cx = first.bx;
                let cy = first.by;
                const startKey = keyOf(first.ax, first.ay);
                let guard = segments.length + 2;
                while (keyOf(cx, cy) !== startKey && guard-- > 0) {
                    pts.push({ x: cx, y: cy });
                    const candidates = byStart.get(keyOf(cx, cy));
                    if (!candidates) break;
                    let nextIdx = -1;
                    for (let c = 0; c < candidates.length; c++) {
                        if (!used[candidates[c]]) {
                            nextIdx = candidates[c];
                            break;
                        }
                    }
                    if (nextIdx < 0) break;
                    used[nextIdx] = 1;
                    cx = segments[nextIdx].bx;
                    cy = segments[nextIdx].by;
                }
                if (pts.length >= 3) loops.push(pts);
            }
            return loops;
        }

        // Chaikin corner-cutting passes plus gentle deterministic organic wobble along the outward normal.
        function smoothLoop(pts, passes, seed, wobbleAmp) {
            let cur = pts;
            for (let p = 0; p < passes; p++) {
                const next = [];
                const n = cur.length;
                for (let i = 0; i < n; i++) {
                    const a = cur[i];
                    const b = cur[(i + 1) % n];
                    next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
                    next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
                }
                cur = next;
            }
            if (!(wobbleAmp > 0) || cur.length < 4) return cur;
            const n = cur.length;
            const out = new Array(n);
            for (let i = 0; i < n; i++) {
                const prev = cur[(i - 1 + n) % n];
                const next = cur[(i + 1) % n];
                const dx = next.x - prev.x;
                const dy = next.y - prev.y;
                const len = Math.hypot(dx, dy) || 1;
                const nx = dy / len;
                const ny = -dx / len;
                const w0 = core.hash3(seed, Math.round(cur[i].x * 4), Math.round(cur[i].y * 4)) - 0.5;
                const w1 = core.hash3(seed, Math.round(prev.x * 4), Math.round(prev.y * 4)) - 0.5;
                const w2 = core.hash3(seed, Math.round(next.x * 4), Math.round(next.y * 4)) - 0.5;
                const offset = ((w0 * 0.5 + (w1 + w2) * 0.25) * 2) * wobbleAmp;
                out[i] = { x: cur[i].x + nx * offset, y: cur[i].y + ny * offset };
            }
            return out;
        }

        function traceLoops(c, loops, tile) {
            c.beginPath();
            for (let i = 0; i < loops.length; i++) {
                const pts = loops[i];
                if (pts.length < 3) continue;
                c.moveTo(pts[0].x * tile, pts[0].y * tile);
                for (let j = 1; j < pts.length; j++) {
                    c.lineTo(pts[j].x * tile, pts[j].y * tile);
                }
                c.closePath();
            }
        }

        // Resamples a closed smooth loop into uniformly spaced points with tangent vectors.
        function resampleLoop(pts, step) {
            if (pts.length < 3) return [];
            const samples = [];
            let carry = 0;
            const n = pts.length;
            for (let i = 0; i < n; i++) {
                const a = pts[i];
                const b = pts[(i + 1) % n];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const segLen = Math.hypot(dx, dy);
                if (segLen < 1e-6) continue;
                const tx = dx / segLen;
                const ty = dy / segLen;
                let dist = carry;
                while (dist < segLen) {
                    samples.push({ x: a.x + tx * dist, y: a.y + ty * dist, tx: tx, ty: ty });
                    dist += step;
                }
                carry = dist - segLen;
            }
            return samples;
        }

        function outwardNormal(w, px, py, tx, ty, isInside) {
            let nx = ty;
            let ny = -tx;
            const outX = Math.floor(px + nx * 0.35);
            const outY = Math.floor(py + ny * 0.35);
            const inX = Math.floor(px - nx * 0.35);
            const inY = Math.floor(py - ny * 0.35);
            if (isInside(outX, outY) && !isInside(inX, inY)) {
                nx = -nx;
                ny = -ny;
            }
            return { nx: nx, ny: ny };
        }

        const BEACH_FRAMES = Object.freeze([0, 2, 3, 4]);

        function pointInPoly(pts, x, y) {
            let inside = false;
            for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
                const xi = pts[i].x, yi = pts[i].y;
                const xj = pts[j].x, yj = pts[j].y;
                if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi)) {
                    inside = !inside;
                }
            }
            return inside;
        }

        function pointInLoops(loops, x, y) {
            let inside = false;
            for (let i = 0; i < loops.length; i++) {
                if (pointInPoly(loops[i], x, y)) inside = !inside;
            }
            return inside;
        }

        function nearestShoreInfo(loops, x, y) {
            let bestD2 = Infinity;
            let bestDx = 0;
            let bestDy = 0;
            for (let li = 0; li < loops.length; li++) {
                const pts = loops[li];
                const n = pts.length;
                if (n < 2) continue;
                for (let i = 0; i < n; i++) {
                    const a = pts[i];
                    const b = pts[(i + 1) % n];
                    const vx = b.x - a.x;
                    const vy = b.y - a.y;
                    const len2 = vx * vx + vy * vy;
                    let t = len2 > 1e-9 ? ((x - a.x) * vx + (y - a.y) * vy) / len2 : 0;
                    if (t < 0) t = 0;
                    else if (t > 1) t = 1;
                    const qx = a.x + vx * t;
                    const qy = a.y + vy * t;
                    const dx = x - qx;
                    const dy = y - qy;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < bestD2) {
                        bestD2 = d2;
                        bestDx = dx;
                        bestDy = dy;
                    }
                }
            }
            const dist = Math.sqrt(bestD2);
            const len = dist > 1e-6 ? dist : 1;
            return {
                dist: dist,
                dx: bestDx / len,
                dy: bestDy / len,
                inside: pointInLoops(loops, x, y)
            };
        }

        function signedWaterDist(loops, x, y) {
            if (!loops.length) return Infinity;
            const info = nearestShoreInfo(loops, x, y);
            return info.inside ? -info.dist : info.dist;
        }

        function drawTerrainTiled(c, terrainIdx, x0, y0, x, y, tile, alpha) {
            const flipX = (x & 1) ? -1 : 1;
            const flipY = (y & 1) ? -1 : 1;
            c.save();
            c.globalAlpha = alpha;
            c.translate(x0 + tile * 0.5, y0 + tile * 0.5);
            c.scale(flipX, flipY);
            const ok = art.drawCell(c, 'terrain', terrainIdx, -tile * 0.5, -tile * 0.5, tile);
            c.restore();
            return ok;
        }

        function hasLandOrthCount(w, x, y) {
            let count = 0;
            if (world.terrainAt(w, x + 1, y) > TERRAIN.SHALLOW) count++;
            if (world.terrainAt(w, x - 1, y) > TERRAIN.SHALLOW) count++;
            if (world.terrainAt(w, x, y + 1) > TERRAIN.SHALLOW) count++;
            if (world.terrainAt(w, x, y - 1) > TERRAIN.SHALLOW) count++;
            return count;
        }

        function hasNeighbourMatching(w, x, y, pred) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (pred(x + dx, y + dy)) return true;
                }
            }
            return false;
        }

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
            r.landLoops = [];

            const isShallowOrLand = function (x, y) {
                return world.terrainAt(w, x, y) >= TERRAIN.SHALLOW;
            };
            const isLand = function (x, y) {
                return world.terrainAt(w, x, y) > TERRAIN.SHALLOW;
            };

            // 1. Deep ocean base across the whole layer with mirror-flipped texture to prevent grid seams.
            lctx.globalAlpha = 1;
            lctx.fillStyle = BASE[TERRAIN.DEEP];
            lctx.fillRect(0, 0, tile * w.width, tile * w.height);
            for (let y = 0; y < w.height; y++) {
                for (let x = 0; x < w.width; x++) {
                    const t = world.terrainAt(w, x, y);
                    drawTerrainTiled(lctx, TERRAIN.DEEP, x * tile, y * tile, x, y, tile, 0.26);
                    if (t <= TERRAIN.SHALLOW) {
                        r.water.push({ x: x, y: y, deep: t === TERRAIN.DEEP, drift: core.hash3(w.seed, x, y) });
                    }
                }
            }
            lctx.globalAlpha = 1;

            // 2. Smooth organic shallow-water lagoon clipped to dual-grid Chaikin curves.
            const shallowLoops = extractContours(w, isShallowOrLand).map(function (pts, idx) {
                return smoothLoop(pts, 2, (w.seed ^ 0x51a110) + idx, 0.032);
            });
            if (shallowLoops.length) {
                lctx.save();
                traceLoops(lctx, shallowLoops, tile);
                lctx.clip();
                lctx.fillStyle = BASE[TERRAIN.SHALLOW];
                lctx.fillRect(0, 0, tile * w.width, tile * w.height);
                for (let y = 0; y < w.height; y++) {
                    for (let x = 0; x < w.width; x++) {
                        if (!hasNeighbourMatching(w, x, y, isShallowOrLand)) continue;
                        drawTerrainTiled(lctx, TERRAIN.SHALLOW, x * tile, y * tile, x, y, tile, 0.22);
                    }
                }
                lctx.restore();
                lctx.save();
                traceLoops(lctx, shallowLoops, tile);
                lctx.strokeStyle = 'rgba(31, 122, 156, 0.28)';
                lctx.lineWidth = Math.max(1.5, tile * 0.34);
                lctx.lineJoin = 'round';
                lctx.stroke();
                lctx.restore();
            }
            lctx.globalAlpha = 1;

            // 3. Smooth island contour, coastal shallows and surf UNDER the land clip so beach edges stay sharp and clean.
            const landLoops = extractContours(w, isLand).map(function (pts, idx) {
                return smoothLoop(pts, 2, (w.seed ^ 0x1a4d77) + idx, 0.025);
            });
            r.landLoops = landLoops;
            const samples = [];
            for (let li = 0; li < landLoops.length; li++) {
                const pts = resampleLoop(landLoops[li], 0.52);
                for (let si = 0; si < pts.length; si++) {
                    const pt = pts[si];
                    const n = outwardNormal(w, pt.x, pt.y, pt.tx, pt.ty, isLand);
                    const angle = Math.atan2(n.ny, n.nx) - Math.PI / 2;
                    const lx = Math.floor(pt.x - n.nx * 0.45);
                    const ly = Math.floor(pt.y - n.ny * 0.45);
                    const lt = world.terrainAt(w, lx, ly);
                    const rocky = lt === TERRAIN.ROCK || lt === TERRAIN.CLIFF || lt === TERRAIN.MOUNTAIN;
                    const h = core.hash3(w.seed, Math.round(pt.x * 10), Math.round(pt.y * 10));
                    samples.push({ x: pt.x, y: pt.y, nx: n.nx, ny: n.ny, angle: angle, rocky: rocky, h: h });
                }
                const sprayPts = resampleLoop(landLoops[li], 0.85);
                for (let si = 0; si < sprayPts.length; si++) {
                    const pt = sprayPts[si];
                    const n = outwardNormal(w, pt.x, pt.y, pt.tx, pt.ty, isLand);
                    const angle = Math.atan2(n.ny, n.nx) - Math.PI / 2;
                    r.shore.push({
                        x: pt.x, y: pt.y, nx: n.nx, ny: n.ny, angle: angle,
                        p: core.hash3(w.seed ^ 0x3f2a, Math.round(pt.x * 10), Math.round(pt.y * 10))
                    });
                }
            }

            if (landLoops.length) {
                lctx.save();
                traceLoops(lctx, landLoops, tile);
                lctx.strokeStyle = 'rgba(92, 194, 212, 0.32)';
                lctx.lineWidth = Math.max(2, tile * 0.56);
                lctx.lineJoin = 'round';
                lctx.stroke();
                lctx.restore();

                lctx.globalAlpha = 0.48;
                for (let i = 0; i < samples.length; i++) {
                    const s = samples[i];
                    const frame = Math.floor(s.h * art.COAST_FRAMES);
                    art.drawSpriteCentered(
                        lctx, 'coast-shallows', frame,
                        (s.x + s.nx * 0.14) * tile, (s.y + s.ny * 0.14) * tile,
                        tile * 0.98, s.angle
                    );
                }

                lctx.save();
                traceLoops(lctx, landLoops, tile);
                lctx.strokeStyle = 'rgba(232, 248, 252, 0.52)';
                lctx.lineWidth = Math.max(1.5, tile * 0.18);
                lctx.lineJoin = 'round';
                lctx.stroke();
                lctx.restore();
            }
            lctx.globalAlpha = 1;

            function paintBiomeLayer(pred, terrainIdx, seedSalt, wobble, texAlpha, edgeAlpha) {
                const loops = extractContours(w, pred).map(function (pts, idx) {
                    return smoothLoop(pts, 2, (w.seed ^ seedSalt) + idx, wobble);
                });
                if (!loops.length) return;
                lctx.save();
                traceLoops(lctx, loops, tile);
                lctx.globalAlpha = edgeAlpha;
                lctx.strokeStyle = BASE[terrainIdx];
                lctx.lineWidth = Math.max(1.5, tile * 0.28);
                lctx.lineJoin = 'round';
                lctx.stroke();
                lctx.globalAlpha = 1;
                lctx.clip();
                lctx.fillStyle = BASE[terrainIdx];
                lctx.fillRect(0, 0, tile * w.width, tile * w.height);
                for (let y = 0; y < w.height; y++) {
                    for (let x = 0; x < w.width; x++) {
                        if (!hasNeighbourMatching(w, x, y, pred)) continue;
                        drawTerrainTiled(lctx, terrainIdx, x * tile, y * tile, x, y, tile, texAlpha);
                    }
                }
                lctx.restore();
                lctx.globalAlpha = 1;
            }

            // 4. Smooth organic island land + smooth interior biome contours clipped to landLoops.
            if (landLoops.length) {
                lctx.save();
                traceLoops(lctx, landLoops, tile);
                lctx.clip();

                lctx.fillStyle = BASE[TERRAIN.SAND];
                lctx.fillRect(0, 0, tile * w.width, tile * w.height);
                for (let y = 0; y < w.height; y++) {
                    for (let x = 0; x < w.width; x++) {
                        if (!hasNeighbourMatching(w, x, y, isLand)) continue;
                        drawTerrainTiled(lctx, TERRAIN.SAND, x * tile, y * tile, x, y, tile, 0.36);
                    }
                }
                lctx.globalAlpha = 1;

                paintBiomeLayer(function (x, y) {
                    const t = world.terrainAt(w, x, y);
                    return t === TERRAIN.GRASS || t === TERRAIN.JUNGLE || t === TERRAIN.SPRING;
                }, TERRAIN.GRASS, 0x31a55, 0.028, 0.34, 0.36);
                paintBiomeLayer(function (x, y) {
                    return world.terrainAt(w, x, y) === TERRAIN.JUNGLE;
                }, TERRAIN.JUNGLE, 0x41a66, 0.028, 0.36, 0.36);
                paintBiomeLayer(function (x, y) {
                    const t = world.terrainAt(w, x, y);
                    return t === TERRAIN.ROCK || t === TERRAIN.CLIFF || t === TERRAIN.MOUNTAIN;
                }, TERRAIN.ROCK, 0x51a77, 0.022, 0.42, 0.32);
                paintBiomeLayer(function (x, y) {
                    const t = world.terrainAt(w, x, y);
                    return t === TERRAIN.CLIFF || t === TERRAIN.MOUNTAIN;
                }, TERRAIN.CLIFF, 0x61a88, 0.018, 0.45, 0.30);
                paintBiomeLayer(function (x, y) {
                    return world.terrainAt(w, x, y) === TERRAIN.MOUNTAIN;
                }, TERRAIN.MOUNTAIN, 0x71a99, 0.018, 0.78, 0.28);
                paintBiomeLayer(function (x, y) {
                    return world.terrainAt(w, x, y) === TERRAIN.SPRING;
                }, TERRAIN.SPRING, 0x81aaa, 0.020, 0.35, 0.40);

                // Painterly sandy beach strips clipped inside landLoops so no jagged tabs protrude into the sea.
                lctx.globalAlpha = 0.42;
                for (let i = 0; i < samples.length; i++) {
                    const s = samples[i];
                    if (s.rocky) continue;
                    const frame = BEACH_FRAMES[Math.floor(s.h * BEACH_FRAMES.length)];
                    art.drawSpriteCentered(
                        lctx, 'coast-beach', frame,
                        (s.x + s.nx * 0.14) * tile, (s.y + s.ny * 0.14) * tile,
                        tile * 1.10, s.angle
                    );
                }

                // Continuous wet-sand shoreline bevel inside the beach clip.
                traceLoops(lctx, landLoops, tile);
                lctx.strokeStyle = 'rgba(176, 140, 86, 0.42)';
                lctx.lineWidth = Math.max(1.5, tile * 0.22);
                lctx.lineJoin = 'round';
                lctx.stroke();

                traceLoops(lctx, landLoops, tile);
                lctx.strokeStyle = 'rgba(146, 112, 66, 0.35)';
                lctx.lineWidth = Math.max(1, tile * 0.08);
                lctx.lineJoin = 'round';
                lctx.stroke();

                lctx.restore();
                lctx.globalAlpha = 1;

                // 5. Rocky ledges and cliff bases along rocky coastline segments.
                lctx.globalAlpha = 0.92;
                for (let i = 0; i < samples.length; i++) {
                    const s = samples[i];
                    if (!s.rocky) continue;
                    const frame = Math.floor(s.h * art.COAST_FRAMES);
                    art.drawSpriteCentered(
                        lctx, 'coast-rocks', frame,
                        (s.x - s.nx * 0.06) * tile, (s.y - s.ny * 0.06) * tile,
                        tile * 1.06, s.angle
                    );
                }
            }
            lctx.globalAlpha = 1;
        }

        // One mirrored 2x2 deep-water pattern so the surrounding sea matches the ocean layer seamlessly.
        function buildSea() {
            const size = Math.max(1, Math.round(r.tile * r.dpr));
            sea.width = size * 2;
            sea.height = size * 2;
            sctx.setTransform(1, 0, 0, 1, 0, 0);
            sctx.globalAlpha = 1;
            sctx.fillStyle = BASE[TERRAIN.DEEP];
            sctx.fillRect(0, 0, size * 2, size * 2);
            for (let sy = 0; sy < 2; sy++) {
                for (let sx = 0; sx < 2; sx++) {
                    drawTerrainTiled(sctx, TERRAIN.DEEP, sx * size, sy * size, sx, sy, size, 0.26);
                }
            }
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



        function drawObject(o, cx, by, size) {
            if (o.spoiled) ctx.globalAlpha = 0.65;
            const sp = itemSprite(o.type);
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
            const sp = itemSprite(s.kind);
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
            if (s.goal && r.tile >= 18) {
                const ratio = (s.progress || 0) / s.goal;
                const length = r.tile * 0.8;
                const y = by - size * 0.86;
                const h = Math.max(3, r.tile / 12);
                ctx.fillStyle = 'rgba(9,35,34,.88)';
                ctx.fillRect(cx - length / 2 - 1, y - 1, length + 2, h + 2);
                ctx.fillStyle = ratio >= 1 ? '#ffdf75' : '#6bf4ce';
                ctx.fillRect(cx - length / 2, y, length * ratio, h);
            }
            if (s.kind === 'rain_catcher' && s.water >= 30) {
                ctx.fillStyle = '#56b7dc';
                ctx.beginPath();
                ctx.arc(cx, by - size * 0.52, Math.max(2, r.tile * 0.12), 0, Math.PI * 2);
                ctx.fill();
            }
            if (s.kind === 'campfire' && s.burning) {
                const f = Math.floor(now / FIRE_FRAME_MS) % art.FIRE_FRAMES;
                if (now && r.tile >= 16) {
                    const wind = r.world.weather.wind || 0;
                    for (let i = 0; i < 6; i++) {
                        const rise = (now / 1800 + i / 6) % 1;
                        const dx = (wind * 0.13 * rise + Math.sin(i * 35 + rise * 5) * 0.1) * size;
                        ctx.fillStyle = 'rgba(252,239,210,' + (0.25 * (1 - rise)) + ')';
                        ctx.beginPath();
                        ctx.arc(cx + dx, by - (0.95 + rise) * size, size * (0.04 + rise * 0.13), 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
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

        // The tiles that carry a shark: the shallow water within the range of the wreck, excluding
        // narrow beach pockets (>= 2 orthogonal land neighbours) or tiles too close to the smooth shoreline.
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
                    const orthLand = hasLandOrthCount(w, x, y);
                    if (orthLand >= 2) continue;
                    if (r.landLoops.length && signedWaterDist(r.landLoops, x + 0.5, y + 0.5) < 0.24) continue;
                    const h = core.hash3(w.seed, x, y);
                    // Not every tile of the range carries a shark.
                    if (h > 0.6) continue;
                    out.push({ x: x, y: y, h: h, orthLand: orthLand });
                }
            }
            return out;
        }

        function sharkWorldPos(tile, now, still) {
            const w = r.world;
            if (!w) return null;
            let pushX = 0;
            let pushY = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    if (world.terrainAt(w, tile.x + dx, tile.y + dy) <= TERRAIN.SHALLOW) continue;
                    const weight = (!dx || !dy) ? 0.18 : 0.08;
                    pushX -= dx * weight;
                    pushY -= dy * weight;
                }
            }
            const pushLen = Math.hypot(pushX, pushY);
            if (pushLen > 0.22) {
                pushX = pushX * 0.22 / pushLen;
                pushY = pushY * 0.22 / pushLen;
            }
            const orthLand = tile.orthLand || 0;
            const ampX = orthLand ? 0.07 : 0.15;
            const ampY = orthLand ? 0.05 : 0.10;
            const phase = (still ? 0 : now / 1400) + tile.h * 6.283;
            let wx = tile.x + 0.5 + pushX + Math.cos(phase) * ampX;
            let wy = tile.y + 0.5 + pushY + Math.sin(phase * 0.8) * ampY;
            if (r.landLoops.length) {
                const origX = wx;
                const origY = wy;
                const info = nearestShoreInfo(r.landLoops, wx, wy + 0.16);
                if (info.inside || info.dist < 0.26) {
                    const sign = info.inside ? -1 : 1;
                    const need = info.inside ? info.dist + 0.28 : 0.28 - info.dist;
                    wx += sign * info.dx * need;
                    wy += sign * info.dy * need;
                    const shiftX = wx - origX;
                    const shiftY = wy - origY;
                    const shiftLen = Math.hypot(shiftX, shiftY);
                    if (shiftLen > 0.38) {
                        wx = origX + shiftX * 0.38 / shiftLen;
                        wy = origY + shiftY * 0.38 / shiftLen;
                    }
                }
                const checkBase = nearestShoreInfo(r.landLoops, wx, wy + 0.16);
                const checkTop = nearestShoreInfo(r.landLoops, wx, wy - 0.06);
                if (checkBase.inside || checkBase.dist < 0.18 || checkTop.inside || checkTop.dist < 0.16) {
                    return null;
                }
            }
            return { x: wx, y: wy };
        }

        // The sharks around the wreck: a fin on the water of their range, circling strictly in open shallow water.
        function drawSharks(now, still) {
            const tiles = sharkTiles();
            const frame = frameOf(art.WRECK, 'fin');
            for (let i = 0; i < tiles.length; i++) {
                const pos = sharkWorldPos(tiles[i], now, still);
                if (!pos) continue;
                const cx = r.ox + pos.x * r.tile;
                const cy = r.oy + (pos.y + 0.18) * r.tile;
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
            // A high-contrast ground marker keeps the castaway visible at island scale.
            ctx.beginPath();
            ctx.ellipse(cx, by - r.tile * 0.1, Math.max(8, r.tile * 0.56), Math.max(4, r.tile * 0.23), 0, 0, Math.PI * 2);
            ctx.lineWidth = Math.max(3, r.tile * 0.08);
            ctx.strokeStyle = 'rgba(22,51,43,.7)';
            ctx.stroke();
            ctx.lineWidth *= 0.52;
            ctx.strokeStyle = '#ffe299';
            ctx.stroke();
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
                const x = px(tile.x);
                const y = py(tile.y);
                if (x < -r.tile || y < 0 || x > r.cw + r.tile || y > r.ch + r.tile) continue;
                const ph = (still ? 0 : t * 1.2) + tile.x * 0.9 + tile.y * 0.6 + tile.drift * 4;
                const s = Math.sin(ph);
                if (s < 0.15) continue;
                const level = Math.min(3, Math.floor(4 * s));
                const width = r.tile * (tile.deep ? 0.29 : 0.42) * (0.55 + tile.drift);
                buckets[level].push(x + (tile.drift - 0.5) * r.tile * 0.75, y - r.tile * (0.28 + 0.44 * tile.drift + 0.08 * Math.sin(ph * 1.7)), width);
            }
            const alpha = [0.07, 0.12, 0.19, 0.28];
            for (let b = 0; b < buckets.length; b++) {
                const marks = buckets[b];
                ctx.beginPath();
                for (let i = 0; i < marks.length; i += 3) {
                    const x = marks[i], y = marks[i + 1], width = marks[i + 2];
                    ctx.moveTo(x + width / 2, y);
                    ctx.ellipse(x, y, width / 2, Math.max(0.6, width * 0.047), 0, 0, 2 * Math.PI);
                }
                ctx.fillStyle = 'rgba(205,255,255,' + alpha[b] + ')';
                ctx.fill();
            }
            drawSpray(t, still);
        }

        // The spray at the shore: the foam breaks along the curved shoreline and falls back, modulated by tide.
        function drawSpray(t, still) {
            if (!r.shore.length) return;
            const frames = art.SPRAY_FRAMES;
            const tide = r.world && r.world.tide;
            const speed = tide === 'high' ? 0.28 : (tide === 'low' ? 0.16 : 0.22);
            const alphaBoost = tide === 'high' ? 1.2 : (tide === 'low' ? 0.72 : 1);
            for (let i = 0; i < r.shore.length; i++) {
                const pt = r.shore[i];
                const ph = still ? 0 : (t * speed + pt.p) % 1;
                if (ph > 0.62) continue;
                const frame = Math.min(frames - 1, Math.floor((ph / 0.62) * frames));
                const cx = r.ox + (pt.x + pt.nx * 0.26) * r.tile;
                const cy = r.oy + (pt.y + pt.ny * 0.26) * r.tile;
                ctx.globalAlpha = core.clamp((0.3 + 0.4 * Math.sin((ph / 0.62) * Math.PI)) * alphaBoost, 0, 0.9);
                art.drawSpriteCentered(ctx, 'spray', frame, cx, cy, r.tile * 0.95, pt.angle);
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
                const flicker = still ? 0.86 : 0.86 + 0.14 * Math.sin(now / 85);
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
                const sp = itemSprite(ref.type);
                return (sp && spriteBox(sp.id, sp.frame, cx, by, size)) || ellipseBox(cx, by, size);
            }
            if (it.kind === 2) {
                const size = (BUILD_SIZE[ref.kind] || 1) * r.tile;
                const cx = px(ref.x);
                const by = py(ref.y);
                if (ref.kind === 'wreck') {
                    return spriteBox('wreck', frameOf(art.WRECK, 'wreck'), cx, by, size) || ellipseBox(cx, by, size);
                }
                const sp = itemSprite(ref.kind);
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
        // Direction follows local solar time. The long shadow is painted on the
        // ground layer so it cannot obscure food, buildings or the castaway.
        function drawShadows(items, w) {
            const sun = core.clamp((720 - w.clock.minutes) / 360, -1, 1);
            const strength = w.weather.kind === 'clear' || w.weather.kind === 'heatwave' ? 0.24 : 0.12;
            const reach = 0.22 + 0.44 * Math.abs(sun);
            ctx.fillStyle = 'rgba(17,47,37,' + strength * (1 - world.nightFactor(w.clock)) + ')';
            ctx.beginPath();
            for (const it of items) {
                const ref = it.ref;
                if (it.kind > 3) continue;
                const x = px(ref.x + (ref.dx || 0));
                const y = py(ref.y + (ref.dy || 0));
                const size = r.tile * (it.kind === 0 ? (DECO_SIZE[ref.kind] || 1) * ref.scale : BUILD_SIZE[ref.kind] || 0.8);
                if (x < -size || y < -size || x > r.cw + size || y > r.ch + size) continue;
                const cx = x + sun * reach * size * 0.46;
                const cy = y - size * 0.023;
                ctx.moveTo(cx + size * reach * 0.64, cy);
                ctx.ellipse(cx, cy, size * reach * 0.64, size * 0.094, 0, 0, Math.PI * 2);
            }
            ctx.fill();
        }

        function draw(now, anim) {
            const w = r.world;
            if (!w || !r.tile) return;
            const a = anim || {};
            const still = core.reducedMotion();
            // While a zoom level is active, the agent stays in the middle of the canvas when he moves.
            const agent = core.isObj(a.agent) ? a.agent : w.agent;
            const moved = agent.x !== r.agentX || agent.y !== r.agentY;
            r.agentX = agent.x;
            r.agentY = agent.y;
            if (r.zoom > MIN_ZOOM && moved) centerOnAgent(agent.x, agent.y);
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
            drawShadows(items, w);
            for (let i = 0; i < items.length; i++) {
                const it = items[i];
                if (it.kind === 0) {
                    const d = it.ref;
                    const frame = frameOf(art.DECO, d.kind);
                    const size = (DECO_SIZE[d.kind] || 1) * d.scale * r.tile;
                    const cx = px(d.x + d.dx);
                    const by = py(d.y + d.dy);
                    if (cx < -size || cx > r.cw + size || by < 0 || by > r.ch + size) continue;
                    const ahead = d.y + d.dy - agent.y;
                    if (ahead > 0 && ahead < size / r.tile && Math.abs(d.x + d.dx - agent.x) < 0.7) ctx.globalAlpha = 0.38;
                    if (frame < 0 || !art.drawSprite(ctx, 'deco', frame, cx, by, size)) placeholder(cx, by, size, '#3f7f38');
                    ctx.globalAlpha = 1;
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
                        drawStructure(it.ref, px(it.ref.x), py(it.ref.y), still ? 0 : now);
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
            pick: pick, agentAnchor: agentAnchor, sharkTiles: sharkTiles, sharkWorldPos: sharkWorldPos,
            destroy: stopZoomTimer,
            // The pixel position of a tile centre, for the caption.
            tileCenter: function (x, y) {
                return { x: px(x), y: py(y) - r.tile / 2 };
            }
        };
    }

    BY.robinsonRender = { create: create, itemSprite: itemSprite, BASE: BASE, MIN_ZOOM: MIN_ZOOM, MAX_ZOOM: MAX_ZOOM };
})(typeof window !== 'undefined' ? window : globalThis);
