/* Robinson's cached terrain and sea layers, including shoreline geometry shared with the sharks. */
(function (root) {
    'use strict';
    const BY = root.Beyond;
    const core = BY.core;
    const art = BY.art;
    const world = BY.robinsonWorld;
    const TERRAIN = world.TERRAIN;
    // Procedural base colours of the nine terrains (deep water, shallow water, sand, grass, jungle, rock, cliff, spring, mountain).
    const BASE = Object.freeze(['#0c3b5e', '#1f7a9c', '#e6d3a1', '#74b24d', '#3f7f38', '#8d8d86', '#5f5a52', '#56b7dc', '#7a736a']);

    function create(r, ctx) {
        const layer = root.document.createElement('canvas');
        const lctx = layer.getContext('2d');
        const sea = root.document.createElement('canvas');
        const sctx = sea.getContext('2d');
        r.layer = layer;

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

        return { layer, buildLayer, buildSea, hasLandOrthCount, signedWaterDist, nearestShoreInfo };
    }

    BY.robinsonTerrain = { BASE, create };
})(typeof window !== 'undefined' ? window : globalThis);
