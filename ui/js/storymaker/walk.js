// Storymaker player: the walk clock of a v3 story (film feel part B). Every walking interval (enter, exit, walk, code-scene
// walkTo) carries `stride`, the design pixels that one cycle of the legs covers. The legs then follow the distance that the
// actor's own x/y tracks have covered, not the time, so a stance foot moves with the ground at any speed, ease, rhythm or
// explicit duration. Classic script; publishes StorymakerCore.walk.
//
// Determinism: cycles and weight are pure functions of t, the entity's x/y tracks and its walk intervals. Nothing is kept
// between calls, so a frame renders the same in any order, after a seek, and in any worker.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    // Design px per cycle for the fallback: the walk cycle's speed (percent of the width per second) x its period.
    var FALLBACK_STRIDE = 307.2;

    // strideOf(entry, cycle, depth, scale): the stride of a walk, design px per cycle. entry is the character's catalog entry
    // (its `walk.stride_px` is design px per cycle at depth 1 and scale 1), cycle the catalog's walk cycle, depth the mean
    // depth scale of the walk and scale the actor's own scale.
    function strideOf(entry, cycle, depth, scale) {
        var w = entry && entry.walk, base = w && w.stride_px > 0 ? w.stride_px : 0;
        if (!(base > 0) && cycle && cycle.speed > 0 && cycle.period > 0) base = cycle.speed / 100 * SM.stage.DESIGN_W * cycle.period;
        if (!(base > 0)) base = FALLBACK_STRIDE;
        return base * (depth > 0 ? depth : 1) * (scale > 0 ? scale : 1);
    }

    // planner({stage, cat, v3, f}): the walk geometry of a storyboard scene (beats.js). seconds(from, to) is the walk time of a
    // distance at the catalog speed, data(actor, from, to) the data of a walking interval (v3: its stride, at the mean depth
    // scale that seconds uses), enterSeconds(b) and exitSeconds(b, t0, actor) the v3 length of an enter or an exit,
    // clamp(seconds, 0.6, 2) x f. They read the geometry of the beats without their warnings: a position that does not
    // resolve falls back as the beat does.
    function planner(o) {
        var stage = o.stage, cat = o.cat, f = o.f;
        function meanDepth(from, to) { return (stage.depthScale(from.y, from.depth) + stage.depthScale(to.y, to.depth)) / 2; }
        function seconds(from, to) {
            var cyc = cat.cycles.walk, speed = cyc && cyc.speed > 0 ? cyc.speed : 12;
            var dx = to.x - from.x, dy = to.y - from.y, dist = Math.sqrt(dx * dx + dy * dy);
            return Math.max(0.3, dist / (speed / 100 * SM.stage.DESIGN_W * meanDepth(from, to)));
        }
        function data(a, from, to) {
            return o.v3 ? { stride: strideOf(cat.byId[a.character], cat.cycles.walk, meanDepth(from, to), a.baseScale) } : {};
        }
        function clamped(from, to) { return Math.min(2, Math.max(0.6, seconds(from, to))) * f; }
        function enterSeconds(b) {
            var to = stage.resolve(b.to) || stage.resolve('center'), d = b.from === 'door' ? stage.spot('door') : null, from;
            if (b.from === 'right' || (b.from === 'door' && !d)) from = { x: stage.offRight(), y: to.y };
            else if (d) from = { x: d.x, y: d.y };
            else from = { x: stage.offLeft(), y: to.y };
            from.depth = to.depth;
            return clamped(from, to);
        }
        function exitSeconds(b, t0, a) {
            var from = a ? { x: a.x.at(t0), y: a.y.at(t0), depth: a.depth } : { x: stage.offLeft(), y: stage.resolve('center').y };
            var to = (b.to ? stage.resolve(b.to) || stage.resolve('door') : null) || { x: stage.offRight(), y: from.y };
            return clamped(from, to);
        }
        return { seconds: seconds, data: data, enterSeconds: enterSeconds, exitSeconds: exitSeconds };
    }

    var START = 0.18;    // seconds: the weight of a walk rises over its first START seconds
    var SETTLE = 0.35;   // seconds: after the end of a walk the weight falls to 0 over SETTLE seconds while the actor stands

    function smooth(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
    function hasStride(iv) { return iv.data && iv.data.stride > 0; }

    // walkAt(entity, t): the walk that shapes the legs at t, {iv, settling}, or null. A walking interval that runs at t wins,
    // also over a settle that is still falling. Otherwise it is the walk that ended last, while it is less than SETTLE ago.
    function walkAt(entity, t) {
        if (!entity || !entity.walks) return null;
        var iv = entity.walks.active(t);
        if (iv && hasStride(iv)) return { iv: iv, settling: false };
        var list = entity.walks.list, best = null;
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (hasStride(it) && t >= it.t1 && t < it.t1 + SETTLE && (!best || it.t1 >= best.t1)) best = it;
        }
        return best ? { iv: best, settling: true } : null;
    }

    // distance(entity, iv, t): the way from the start of the walk, |P(t) - P(t0)|, read from the actor's own tracks.
    function distance(entity, iv, t) {
        var dx = entity.x.at(t) - entity.x.at(iv.t0), dy = entity.y.at(t) - entity.y.at(iv.t0);
        return Math.sqrt(dx * dx + dy * dy);
    }

    // carryOf(entity, iv): what a walk takes over from the walk before it, {cycles, weight}. The walk before is the one that
    // ended last at or before t0 and less than SETTLE ago. The legs of a chain of walks then neither dip to idle nor jump:
    // the cycle count goes on from the held phase, the weight starts at the weight the settle had reached.
    function carryOf(entity, iv) {
        var list = entity.walks.list, prev = null;
        for (var i = 0; i < list.length; i++) {
            var it = list[i];
            if (it !== iv && hasStride(it) && it.t0 < iv.t0 && it.t1 <= iv.t0 + 1e-9 && iv.t0 < it.t1 + SETTLE && (!prev || it.t1 >= prev.t1)) prev = it;
        }
        if (!prev) return { cycles: 0, weight: 0 };
        var c = carryOf(entity, prev), held = Math.max(smooth((prev.t1 - prev.t0) / START), c.weight);
        return { cycles: c.cycles + distance(entity, prev, prev.t1) / prev.data.stride, weight: held * (1 - smooth((iv.t0 - prev.t1) / SETTLE)) };
    }

    // cycles(entity, t): the cycles walked since the start of the walk, |P(t) - P(t0)| / stride, plus what a walk just before
    // carries over, or null when no walk shapes the legs at t. While the actor settles after the walk, the cycle holds its phase at t1.
    function cycles(entity, t) {
        var w = walkAt(entity, t);
        return w ? carryOf(entity, w.iv).cycles + distance(entity, w.iv, w.settling ? w.iv.t1 : t) / w.iv.data.stride : null;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1. It rises over the first START seconds of a walk (never
    // below the weight carried over from the walk before), stays 1, and falls to 0 over SETTLE seconds after the walk.
    // The end of a walk has no blend of its own in the walk.
    function weight(entity, t) {
        var w = walkAt(entity, t);
        if (!w) return 0;
        var iv = w.iv, c = carryOf(entity, iv).weight, rise = function (at) { return Math.max(smooth((at - iv.t0) / START), c); };
        return w.settling ? rise(iv.t1) * (1 - smooth((t - iv.t1) / SETTLE)) : rise(t);
    }

    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    var MAX_FOOTFALLS = 40;     // at most this many steps for one walking beat (the Go sfxEventBound pins the same number)
    var FOOT_AFTER = 0.05;      // seconds: a footfall falls strictly after the start of the walk plus this
    var FOOT_LEAD = 0.03;       // seconds: a footstep sound starts this much before the contact, less its impact
    var NO_STEP_EASES = { 'back-out': true, 'bounce-out': true };   // these eases overshoot or bounce: the distance is not monotone

    // ranOver(track, iv): true when a segment of the track inside the walk uses an ease that does not move the actor on.
    function ranOver(track, iv) {
        var segs = track && track.segs ? track.segs : [];
        for (var i = 0; i < segs.length; i++) if (NO_STEP_EASES[segs[i].ease] && segs[i].t1 > iv.t0 && segs[i].t0 < iv.t1) return true;
        return false;
    }

    // footfalls(scene, entity, iv, cat): the steps of one walking interval, [{t, k}] in scene time with k the footfall index.
    // A foot lands wherever the cycles cross n + c for a contact c of the character (its walk.contacts, else 0 and 0.5) and
    // n = 0, 1, ...: strictly after t0 + 0.05 s, up to t1, while the actor is visible (alpha > 0.05), at most MAX_FOOTFALLS.
    // The time is found by bisection (40 steps) on the distance |P(t) - P(t0)|, which is monotone for the eases that remain
    // (back-out and bounce-out give no steps). scene is the compiled scene; the clock only needs the entity and the interval.
    function footfalls(scene, entity, iv, cat) {
        var out = [];
        if (!entity || !iv || !hasStride(iv) || !(iv.t1 > iv.t0) || ranOver(entity.x, iv) || ranOver(entity.y, iv)) return out;
        var stride = iv.data.stride, total = distance(entity, iv, iv.t1) / stride;
        var ch = cat && cat.byId ? cat.byId[entity.character] : null;
        var contacts = ch && ch.walk && Array.isArray(ch.walk.contacts) && ch.walk.contacts.length ? ch.walk.contacts.slice() : [0, 0.5];
        contacts.sort(function (a, b) { return a - b; });
        for (var n = 0; n <= total && out.length < MAX_FOOTFALLS; n++) {
            for (var i = 0; i < contacts.length && out.length < MAX_FOOTFALLS; i++) {
                var target = n + contacts[i];
                if (target > total) break;
                var lo = iv.t0, hi = iv.t1;
                for (var it = 0; it < 40; it++) {
                    var mid = (lo + hi) / 2;
                    if (distance(entity, iv, mid) / stride >= target) hi = mid; else lo = mid;
                }
                if (hi <= iv.t0 + FOOT_AFTER) continue;
                if (SM.scene.evalEntity(entity, hi).alpha <= 0.05) continue;
                out.push({ t: hi, k: out.length });
            }
        }
        return out;
    }

    // stepEvents(o): the step sounds of a storyboard scene, [{ref, t, take}] in scene time. o = {sceneId, scene, log, entry,
    // cat, lastTake}: entry is the catalog entry of sfx.step-<surface>, log the scene's beat log. Each enter, exit and walk
    // beat of a v3 actor has the walking interval that starts with it; its footfalls give one event each, at the footfall minus
    // 0.03 s minus the impact of the take (never before 0).
    function stepEvents(o) {
        var out = [];
        o.log.forEach(function (row) {
            var e = row.tgt;
            if (row.kind !== 'enter' && row.kind !== 'exit' && row.kind !== 'walk') return;
            if (!e || e.type !== 'actor' || !e.v3 || !e.walks) return;
            var iv = null;
            for (var i = 0; i < e.walks.list.length; i++) if (Math.abs(e.walks.list[i].t0 - row.start) < 1e-9) iv = e.walks.list[i];
            if (!iv) return;
            footfalls(o.scene, e, iv, o.cat).forEach(function (f) {
                var pick = SM.motion.pickTake(o.sceneId, row.j, o.entry, f.k, o.lastTake);
                out.push({ ref: o.entry.id, t: Math.max(0, f.t - FOOT_LEAD - pick.impact), take: pick.take });
            });
        });
        return out;
    }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, walkAt: walkAt, START: START, SETTLE: SETTLE, cycles: cycles, weight: weight, phase: phase, MAX_FOOTFALLS: MAX_FOOTFALLS, footfalls: footfalls, stepEvents: stepEvents };
})(typeof globalThis !== 'undefined' ? globalThis : self);
