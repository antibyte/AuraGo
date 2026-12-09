/* AuraSaga stage-sprites: sprite layout, animation and hit tests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FRAME_H = 900;

    // Positions each sprite of the scene on a w by h canvas. A sprite whose sheet is not loaded yet (or failed) is kept
    // as `ready: false` and draws nothing. Items are ordered by layer, then by y, so nearer sprites come later.
    function layout(scene, art, w, h) {
        const items = [];
        const list = scene && Array.isArray(scene.sprites) ? scene.sprites : [];
        list.forEach(function (s, index) {
            const info = art ? art.info(s.sheet) : null;
            if (!info) {
                items.push({ sprite: s, ready: false, layer: s.layer, y: s.y, index: index });
                return;
            }
            const clipName = s.clip && Object.prototype.hasOwnProperty.call(info.clips, s.clip) ? s.clip : info.default;
            const drawnH = (s.h !== null && s.h !== undefined ? s.h : info.refH) * h / FRAME_H * s.scale;
            const k = drawnH / info.ch;
            const x = s.x * w;
            const y = s.y * h;
            const top = info.pivot === 'feet' ? y - drawnH : y - drawnH / 2;
            const f0 = info.frames[info.clips[clipName].idx[0]] || info.frames[0];
            items.push({
                sprite: s, ready: true, layer: s.layer, y: s.y, index: index,
                sheet: s.sheet, clipKey: s.sheet + ':' + clipName, x: x, ay: y, cellH: drawnH, flip: s.flip === true,
                frames: info.clips[clipName].idx.length,
                // trimmed rectangle of the first frame: the area that answers a pointer
                box: [x - info.cw * k / 2 + f0[4] * k, top + f0[5] * k, f0[2] * k, f0[3] * k]
            });
        });
        items.sort(function (a, b) { return a.layer - b.layer || a.y - b.y || a.index - b.index; });
        return { items: items, w: w, h: h, art: art };
    }

    function animated(lay) {
        if (!lay) return false;
        for (let i = 0; i < lay.items.length; i++) if (lay.items[i].ready && lay.items[i].frames > 1) return true;
        return false;
    }

    // opts: { reduced, alpha }. With reduced motion every sprite holds frame 0 of its clip.
    // Returns the sheet ids it drew (for the debug snapshot).
    function draw(ctx, lay, layer, t, opts) {
        const drawn = [];
        if (!lay || !lay.art) return drawn;
        const o = opts || {};
        for (let i = 0; i < lay.items.length; i++) {
            const it = lay.items[i];
            if (!it.ready || it.layer !== layer) continue;
            const frame = o.reduced ? lay.art.frameAt(it.clipKey, 0) : lay.art.frameAt(it.clipKey, t);
            if (lay.art.drawFrame(ctx, it.sheet, frame, it.x, it.ay, it.cellH, { flip: it.flip, alpha: o.alpha }) !== false) drawn.push(it.sheet);
        }
        return drawn;
    }

    function inside(r, px, py) {
        return px >= r[0] && px <= r[0] + r[2] && py >= r[1] && py <= r[1] + r[3];
    }

    // (x, y) in canvas pixels of a w by h canvas. Hotspots come first, then sprites that carry a `hit`, nearest first.
    // Both are searched from the end of their list, so the later entry wins where they overlap.
    function hit(lay, hotspots, x, y, w, h) {
        const spots = Array.isArray(hotspots) ? hotspots : [];
        for (let i = spots.length - 1; i >= 0; i--) {
            const r = spots[i].rect;
            if (inside([r[0] * w, r[1] * h, r[2] * w, r[3] * h], x, y)) return { kind: spots[i].kind, id: spots[i].id };
        }
        if (lay) {
            for (let i = lay.items.length - 1; i >= 0; i--) {
                const it = lay.items[i];
                if (it.ready && it.sprite.hit && inside(it.box, x, y)) return { kind: it.sprite.hit.kind, id: it.sprite.hit.id };
            }
        }
        return null;
    }

    // The rectangle (canvas pixels) that a hit refers to, for the hover outline; null when it is gone.
    function boxOf(lay, hotspots, found, w, h) {
        if (!found) return null;
        const spots = Array.isArray(hotspots) ? hotspots : [];
        for (let i = spots.length - 1; i >= 0; i--) {
            if (spots[i].kind === found.kind && spots[i].id === found.id) {
                const r = spots[i].rect;
                return [r[0] * w, r[1] * h, r[2] * w, r[3] * h];
            }
        }
        if (lay) {
            for (let i = lay.items.length - 1; i >= 0; i--) {
                const it = lay.items[i];
                if (it.ready && it.sprite.hit && it.sprite.hit.kind === found.kind && it.sprite.hit.id === found.id) return it.box;
            }
        }
        return null;
    }

    SG.stageSprites = { layout: layout, animated: animated, draw: draw, hit: hit, boxOf: boxOf };
})(typeof window !== 'undefined' ? window : globalThis);
