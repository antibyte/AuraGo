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

    // intervalAt(entity, t): the walking interval (with a stride) that runs at t, or null.
    function intervalAt(entity, t) {
        var iv = entity && entity.walks ? entity.walks.active(t) : null;
        return iv && iv.data && iv.data.stride > 0 ? iv : null;
    }

    // cycles(entity, t): the cycles walked since the start of the walk running at t, |P(t) - P(t0)| / stride, or null.
    function cycles(entity, t) {
        var iv = intervalAt(entity, t);
        if (!iv) return null;
        var dx = entity.x.at(t) - entity.x.at(iv.t0), dy = entity.y.at(t) - entity.y.at(iv.t0);
        return Math.sqrt(dx * dx + dy * dy) / iv.data.stride;
    }

    // weight(entity, t): how much of the walk the legs show, 0 to 1.
    function weight(entity, t) { return intervalAt(entity, t) ? 1 : 0; }

    // phase(c): the position in the cycle, 0 up to 1.
    function phase(c) { return c - Math.floor(c); }

    SM.walk = { FALLBACK_STRIDE: FALLBACK_STRIDE, strideOf: strideOf, planner: planner, intervalAt: intervalAt, cycles: cycles, weight: weight, phase: phase };
})(typeof globalThis !== 'undefined' ? globalThis : self);
