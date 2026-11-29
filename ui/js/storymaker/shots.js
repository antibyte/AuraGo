// Storymaker player: shots inside a scene. A framing (wide, medium, close) is a camera window; shotFocus gives the zoom and the
// focus point for one framing, and both the scene's starting camera and the cut ops (wide, medium, close camera beats) use it.
// Classic script; publishes StorymakerCore.shots.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var CUT_OPS = { wide: true, medium: true, close: true };
    var MIN_SHOT = 0.5;   // seconds; a shot shorter than this flickers

    function isCut(b) { return !!b && b.do === 'camera' && CUT_OPS[b.op] === true; }

    // shotFocus(framing, subject, t, ctx) = {zoom, x, y}: the camera for one framing at scene time t.
    //   subject  a target ref (actor, instance, spot, board) or null; the framing's own choice when null
    //   ctx      {stage, focusOf(ref, t), find(ref), fallback (ref used when the subject gives nothing), composeV2}
    // A subject that gives no point falls back like no subject. Without any point the camera stays on the stage centre.
    // Medium without a subject, in composition v2 with captions, lowers the feet above the caption box (compose.mediumFocusY).
    function shotFocus(framing, subject, t, ctx) {
        var stage = ctx.stage, zoom = SM.camera.FRAMING[framing] || 1;
        var f = subject ? ctx.focusOf(subject, t) : null;
        if (!f && framing !== 'wide' && ctx.fallback) f = ctx.focusOf(ctx.fallback, t);
        if (!f) return { zoom: zoom, x: stage.vis.x + stage.vis.w / 2, y: stage.vis.y + stage.vis.h / 2 };
        var out = { zoom: zoom, x: f.x, y: f.y };
        if (ctx.composeV2 && stage.captionSafe && framing === 'medium' && !subject && ctx.fallback) {
            var actor = ctx.find(ctx.fallback);
            if (actor && actor.type === 'actor') out.y = SM.compose.mediumFocusY(actor.y.at(t), zoom, stage.vis.h);
        }
        return out;
    }

    // cutSubject(b, ctx): the ref a cut shows. wide ignores the target; else the target, the speaker on stage, the first actor.
    function cutSubject(b, t, ctx) {
        if (b.op === 'wide') return { subject: null, fallback: null };
        var speaker = ctx.speaker && ctx.speaker.alpha.at(t) > 0 ? ctx.speaker : null;
        var who = speaker || ctx.firstActor;
        return { subject: b.target || null, fallback: who ? who.id : null };
    }

    // applyCut(cam, b, t, ctx): a zero-length segment on zoom, cx and cy.
    function applyCut(cam, b, t, ctx) {
        var s = cutSubject(b, t, ctx);
        var shot = shotFocus(b.op, s.subject, t, { stage: ctx.stage, focusOf: ctx.focusOf, find: ctx.find, fallback: s.fallback, composeV2: ctx.composeV2 });
        SM.camera.addZoom(cam, t, t, shot.zoom, 'linear');
        SM.camera.addPan(cam, t, t, shot.x, shot.y, 'linear');
        return shot;
    }

    SM.shots = { CUT_OPS: CUT_OPS, MIN_SHOT: MIN_SHOT, isCut: isCut, shotFocus: shotFocus, applyCut: applyCut };
})(typeof globalThis !== 'undefined' ? globalThis : self);
