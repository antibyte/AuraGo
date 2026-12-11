/* Beyond art: the Codex sprite atlas, its frame tables and the two drawing helpers. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const BASE = '/img/beyond/';

    // Frame tables of the sheets, in sheet order (row by row).
    const OBJECT = Object.freeze({
        stone: 0, stick: 1, driftwood: 2, coconut: 3, coconut_open: 4, palm_frond: 5,
        vine: 6, shell: 7, crab: 8, fish: 9, berries: 10, mushroom: 11
    });
    // What the agent makes of the island (internal/beyond/robinson/craft.go): five things to carry and the rain catcher.
    const CRAFTED = Object.freeze({
        torch: 0, poultice: 1, basket: 2, fish_cooked: 3, crab_cooked: 4, rain_catcher: 5
    });
    const CAMP = Object.freeze({ fish_trap: 0, garden: 1, solar_still: 2, hammock: 3, fruit_ration: 4, fish_stew: 5 });
    // The things of the shipwreck and the bandage that is made of its cloth (internal/beyond/robinson/wreck.go).
    const SALVAGE = Object.freeze({
        axe: 0, cloth: 1, rope: 2, rum: 3, nails: 4, hammer: 5, plank: 6, bandage: 7
    });
    // The wreck in the water, the shark and the fin it shows (internal/beyond/robinson/wreck.go).
    const WRECK = Object.freeze({ wreck: 0, shark: 1, fin: 2 });
    const BUILD = Object.freeze({ campfire: 0, wood_pile: 1, shelter: 2, hut: 3 });
    const DECO = Object.freeze({ palm: 0, bush: 1, boulder: 2, grass: 3, log: 4, flowers: 5 });
    const ACTION = Object.freeze({ dig: 0, throw: 1, carry: 2, fire: 3, sleep: 4, eat: 5 });
    // The agent sheet: rows are the facing, columns stand, step A, step B, work.
    const AGENT_ROW = Object.freeze({ down: 0, up: 1, left: 2, right: 3 });
    const AGENT_COL = Object.freeze({ stand: 0, stepA: 1, stepB: 2, work: 3 });
    const AGENT = Object.freeze({ cols: 4, rows: 4 });
    const FIRE_FRAMES = 4;
    const TERRAIN_FRAMES = 9;
    // The six frames of the foam that breaks on the shore (the sheet "spray").
    const SPRAY_FRAMES = 6;
    // Six curved variants in each coastline sheet (coast-beach, coast-rocks, coast-shallows).
    const COAST_FRAMES = 6;
    // The four frames of the collapse and the eight bodies of the dead castaway.
    const DEATH_FRAMES = 4;
    const CORPSE_FRAMES = 8;
    // The four frames of the blood that spreads where he fell.
    const BLOOD_FRAMES = 4;
    // The body of every cause of death (internal/beyond/robinson/death.go): cold, sharks, fire, poison,
    // hunger, thirst, heat and rum.
    const CORPSE = Object.freeze({ cold: 0, sharks: 1, fire: 2, poison: 3, hunger: 4, thirst: 5, heat: 6, rum: 7 });

    let atlas = null;
    let loading = null;
    const images = Object.create(null);

    function load() {
        if (loading) return loading;
        const fail = function () {
            atlas = null;
        };
        loading = Promise.resolve().then(function () {
            return root.fetch(BASE + 'atlas.json', { credentials: 'same-origin' }).then(function (res) {
                if (!res.ok) throw new Error('atlas');
                return res.json();
            });
        }).then(function (data) {
            if (!data || typeof data !== 'object' || !data.sheets) throw new Error('atlas');
            atlas = data;
            const ids = Object.keys(atlas.sheets);
            return Promise.all(ids.map(function (id) {
                return new Promise(function (resolve) {
                    const sheet = atlas.sheets[id];
                    if (!sheet || typeof sheet.file !== 'string') {
                        resolve();
                        return;
                    }
                    const img = new root.Image();
                    img.onload = function () {
                        images[id] = img;
                        resolve();
                    };
                    // A sheet that does not load leaves a placeholder in the renderer; it never throws.
                    img.onerror = function () {
                        resolve();
                    };
                    img.src = BASE + sheet.file;
                });
            }));
        }).catch(fail);
        return loading;
    }

    function sheet(id) {
        return atlas && atlas.sheets && Object.prototype.hasOwnProperty.call(atlas.sheets, id) ? atlas.sheets[id] : null;
    }

    function frame(id, index) {
        const s = sheet(id);
        if (!s || !Array.isArray(s.frames)) return null;
        const f = s.frames[index];
        if (!Array.isArray(f) || f.length < 4) return null;
        return { sx: f[0], sy: f[1], sw: f[2], sh: f[3] };
    }

    // A sprite with its base (bottom centre of the frame) at (cx, by); the cell is drawn `size` pixels wide.
    // Returns false when the sprite is missing, so the caller can draw a placeholder.
    function drawSprite(ctx, id, index, cx, by, size) {
        const img = images[id];
        const s = sheet(id);
        const f = frame(id, index);
        if (!img || !s || !f || !(s.cw > 0)) return false;
        const k = size / s.cw;
        const w = f.sw * k;
        const h = f.sh * k;
        if (!(w > 0) || !(h > 0)) return false;
        ctx.drawImage(img, f.sx, f.sy, f.sw, f.sh, cx - w / 2, by - h, w, h);
        return true;
    }

    // A sprite centered at (cx, cy) and rotated by angle radians; used by curved coastline strips and surf.
    function drawSpriteCentered(ctx, id, index, cx, cy, size, angle) {
        const img = images[id];
        const s = sheet(id);
        const f = frame(id, index);
        if (!img || !s || !f || !(s.cw > 0)) return false;
        const k = size / s.cw;
        const w = f.sw * k;
        const h = f.sh * k;
        if (!(w > 0) || !(h > 0)) return false;
        if (angle) {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(angle);
            ctx.drawImage(img, f.sx, f.sy, f.sw, f.sh, -w / 2, -h / 2, w, h);
            ctx.restore();
        } else {
            ctx.drawImage(img, f.sx, f.sy, f.sw, f.sh, cx - w / 2, cy - h / 2, w, h);
        }
        return true;
    }

    // A whole cell of a sheet (the opaque terrain textures) into the rectangle x, y, size, size.
    function drawCell(ctx, id, index, x, y, size) {
        const img = images[id];
        const s = sheet(id);
        if (!img || !s || !(s.cw > 0) || !(s.ch > 0) || !(s.cols > 0)) return false;
        const col = index % s.cols;
        const row = Math.floor(index / s.cols);
        ctx.drawImage(img, col * s.cw, row * s.ch, s.cw, s.ch, x, y, size, size);
        return true;
    }

    function agentFrame(facing, pose) {
        const r = Object.prototype.hasOwnProperty.call(AGENT_ROW, facing) ? AGENT_ROW[facing] : 0;
        const c = Object.prototype.hasOwnProperty.call(AGENT_COL, pose) ? AGENT_COL[pose] : 0;
        return r * AGENT.cols + c;
    }

    BY.art = {
        BASE: BASE, OBJECT: OBJECT, CRAFTED: CRAFTED, CAMP: CAMP, SALVAGE: SALVAGE, WRECK: WRECK, BUILD: BUILD, DECO: DECO,
        ACTION: ACTION, AGENT_ROW: AGENT_ROW,
        AGENT_COL: AGENT_COL, FIRE_FRAMES: FIRE_FRAMES, TERRAIN_FRAMES: TERRAIN_FRAMES, SPRAY_FRAMES: SPRAY_FRAMES, COAST_FRAMES: COAST_FRAMES,
        DEATH_FRAMES: DEATH_FRAMES, CORPSE_FRAMES: CORPSE_FRAMES, BLOOD_FRAMES: BLOOD_FRAMES, CORPSE: CORPSE,
        load: load, sheet: sheet, frame: frame, drawSprite: drawSprite, drawSpriteCentered: drawSpriteCentered, drawCell: drawCell,
        agentFrame: agentFrame, ready: function () {
            return atlas !== null;
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
