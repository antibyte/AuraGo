// Storymaker player: the measured checks. The frame probe of the compile check page records two numbers per frame (see
// host-render.js), and the pure functions here turn that series into findings: flashes (WCAG 2.3.1 style), frozen or empty
// code scenes, and the one-frame jumps (pop). Layout findings come from the layout run and Go, not from here. The code scenes are listed as unverified
// (layout inside a code scene is never verified, only code_error, deadlines and the duration bounds are). Classic script;
// publishes StorymakerCore.checks.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var FLASH_STEP = 0.10, FLASH_BRIGHT = 0.80, FLASH_MAX = 3, LEVEL_NOISE = 0.002, DEAD_DIFF = 0.01, DEAD_SECONDS = 3;
    var POP_MIN = 0.025, POP_RATIO = 3;

    // transitions(y) = the monotone runs of the luminance series whose total change is at least 0.10 and whose darker end is
    // below 0.80, as {from, to, dir} (dir 1 brightens). A run ends at its first extreme frame and the next one starts on the
    // last frame of the plateau; flat frames inside a run keep it.
    function transitions(y) {
        var runs = [], from = 0, to = 0, dir = 0, i;
        function close() {
            if (dir === 0) return;
            var change = Math.abs(y[to] - y[from]);
            if (change >= FLASH_STEP && Math.min(y[from], y[to]) < FLASH_BRIGHT) runs.push({ from: from, to: to, dir: dir });
        }
        for (i = 1; i < y.length; i++) {
            var dy = y[i] - y[i - 1], s = dy > LEVEL_NOISE ? 1 : dy < -LEVEL_NOISE ? -1 : 0;
            if (s === 0) continue;
            if (dir === 0) { dir = s; from = i - 1; to = i; continue; }
            if (s === dir) { to = i; continue; }
            close();
            from = i - 1; dir = s; to = i;
        }
        close();
        return runs;
    }

    // flashes(y) = the start frames of the flashes in a luminance series: two consecutive transitions in opposite
    // directions, paired from the front, so four transitions are two flashes. A flash starts at the first frame that differs
    // from the one before it, so a flash that begins with a cut belongs to the scene the cut leads into.
    function flashes(y) {
        var runs = transitions(y || []), out = [];
        for (var i = 0; i + 1 < runs.length; i++) {
            if (runs[i].dir === runs[i + 1].dir) continue;
            out.push(runs[i].from + 1);
            i++;
        }
        return out;
    }

    // flashWindows(starts, fps) = the start frame of every window of fps frames that holds more than 3 flash starts.
    function flashWindows(starts, fps) {
        var out = [];
        for (var i = 0; i + FLASH_MAX < starts.length; i++) {
            if (starts[i + FLASH_MAX] - starts[i] < fps) out.push(starts[i]);
        }
        return out;
    }

    // sceneAt(sched, frame) = the index of the scene that owns a film frame: the last scene that has started.
    function sceneAt(sched, frame) {
        var scenes = sched.scenes || [], at = 0;
        for (var i = 0; i < scenes.length; i++) if (scenes[i].start_frame <= frame) at = i; else break;
        return at;
    }

    // popWindows(timeline, sched, fps, length, windows) = a flag per probed frame that the pop rule skips: each scene from its start
    // to its settled frame + 1 (cuts between scenes and entry transitions), frames f-1..f+1 around every camera cut and every
    // burned caption line change, frame 0 and the reported flash windows (a window of fps frames from its start frame).
    function popWindows(timeline, sched, fps, length, flashStarts) {
        var skip = new Array(length), scenes = sched.scenes || [], tl = timeline.scenes || [];
        function mark(from, to) { for (var n = Math.max(0, from); n <= to && n < length; n++) skip[n] = true; }
        mark(0, 0);
        scenes.forEach(function (sc, i) {
            mark(sc.start_frame, SM.schedule.settledFrame(sched, i) + 1);
            ((tl[i] && tl[i].cuts) || []).forEach(function (t) { var f = sc.start_frame + Math.round(t * fps); mark(f - 1, f + 1); });
        });
        (timeline.captions || []).forEach(function (c) {
            [c.start_ms, c.end_ms].forEach(function (ms) { var f = Math.round(ms * fps / 1000); mark(f - 1, f + 1); });
        });
        flashStarts.forEach(function (f) { mark(f, f + fps); });
        return skip;
    }

    // popFix(scene, beat) = the fix of a pop: the beat that changes the picture, the scene, or the source of a code scene.
    function popFix(code, beat) {
        if (code) {
            return 'Something in the drawing jumps at once here. Tween it over at least 0.3 s (fadeIn or moveTo with dur 0.3 or more), or make it a camera cut with api.camera.zoom(1.35, {start: 2.4, dur: 0}). Change the source with put_code, activate it with put_scene, then check again.';
        }
        var subject = beat ? 'Beat ' + beat.j + ' (' + beat.do + ') changes' : 'Something in this scene changes';
        return subject + ' the picture at once. Let it change over at least 0.3 s ("entry":"fade" or "pop" for show, "duration":0.4 for hide and move), or hide the jump behind a cut: add {"do":"camera","op":"medium","with":"prev"} right after it. Send patch_scene with the whole beats list, then check again.';
    }

    // pops(d, skip, sched, fps) = the pop frames, the largest one per scene: d[n] is at least 0.025 and at least 3 times both
    // neighbours (a one-frame spike, so walks, pans, shakes and spring entries never count).
    function pops(d, skip, sched, fps, reach) {
        var best = {};
        for (var n = 1; n < reach; n++) {
            if (skip[n] || !(d[n] >= POP_MIN)) continue;
            var near = Math.max(d[n - 1], n + 1 < reach ? d[n + 1] : 0);
            if (!(d[n] >= POP_RATIO * near)) continue;
            var index = sceneAt(sched, n);
            if (!best[index] || d[n] > d[best[index]]) best[index] = n;
        }
        return Object.keys(best).map(function (k) { return { index: +k, frame: best[k] }; });
    }

    // run(probe, timeline) = the findings of the measured series. Times in at_seconds are scene-local, like the lint's. The
    // probe is {fps, frame_count, y, d, uniform}: one y and one d per frame it reached, in order; without a probe there is
    // nothing to say.
    function run(probe, timeline) {
        var out = [];
        if (!probe || !timeline || !timeline.schedule) return out;
        var sched = timeline.schedule, scenes = sched.scenes || [], fps = probe.fps > 0 ? probe.fps : timeline.fps;
        var y = probe.y || [];
        function add(index, code, message, fix, frame) {
            out.push(SM.plan.issue('warning', scenes[index].id, '/scenes/' + index, code, message, { at_seconds: (frame - scenes[index].start_frame) / fps, fix: fix }));
        }

        var reported = {}, flashStarts = flashWindows(flashes(y), fps);
        flashStarts.forEach(function (frame) {
            var index = sceneAt(sched, frame);
            if (reported[index]) return;
            reported[index] = true;
            // A code scene is changed through its source, not through its fields.
            var fix = scenes[index].kind === 'code'
                ? 'Slow the change down: change the scene\'s source with put_code so the brightness changes at most 3 times a second (keep big jumps at least a third of a second apart, no blinking full-screen colours), then activate it with put_scene and check again.'
                : 'Slow the change down: keep big brightness jumps at least a third of a second apart and avoid blinking full-screen colours. Rewrite this scene with patch_scene or put_scene, then check again.';
            add(index, 'flash', 'The picture flashes more than 3 times in one second here.', fix, frame);
        });

        var d = probe.d || [], reach = Math.min(y.length, d.length);
        scenes.forEach(function (sc, index) {
            if (sc.kind !== 'code') return;
            // dead_stretch: a run of frames equal to the one before them. The first frame of the scene differs from the last
            // frame of the scene before it, so the run is counted from the second.
            var run = 0, last = Math.min(sc.end_frame, reach);
            function stretch(end) {
                if (run / fps > DEAD_SECONDS) {
                    var secs = (run / fps).toFixed(1);
                    add(index, 'dead_stretch', 'The picture barely changes for ' + secs + ' s in this code scene.',
                        'Add motion in this stretch (a tween, a gesture, a new element) or make the scene shorter. Rewrite this scene with patch_scene or put_scene, then check again.', end - run);
                }
                run = 0;
            }
            for (var n = sc.start_frame + 1; n < last; n++) {
                if (d[n] < DEAD_DIFF) run++; else stretch(n);
            }
            stretch(last);
            var settled = SM.schedule.settledFrame(sched, index);
            if (probe.uniform && probe.uniform[index] === true && settled < reach) {
                add(index, 'first_frame_empty', 'The first frame after the transition is one flat colour.',
                    'Draw something at the very start of this code scene: a background, an actor or a text. Rewrite this scene with patch_scene or put_scene, then check again.', settled);
            }
        });

        var popReach = Math.min(y.length, d.length);
        pops(d, popWindows(timeline, sched, fps, popReach, flashStarts), sched, fps, popReach).forEach(function (p) {
            var sc = scenes[p.index], local = (p.frame - sc.start_frame) / fps, tl = (timeline.scenes || [])[p.index] || {}, beat = null, path = '/scenes/' + p.index;
            if (sc.kind !== 'code') {
                var tol = 1 / fps + 1e-6;
                (tl.beatTimes || []).forEach(function (b) {
                    if (b.do === 'wait') return;
                    var gap = Math.min(Math.abs(b.start - local), Math.abs(b.end - local));
                    if (gap <= tol && (!beat || gap < beat.gap)) beat = { j: b.j, do: b.do, gap: gap };
                });
                if (beat) path += '/beats/' + beat.j;
            }
            out.push(SM.plan.issue('warning', sc.id, path, 'pop', 'The picture jumps at once at ' + local.toFixed(1) + ' s without a cut.',
                { at_seconds: local, fix: popFix(sc.kind === 'code', beat) }));
        });

        if (y.length < sched.frame_count && scenes.length) {
            add(sceneAt(sched, y.length), 'flash_unverified', 'Flashing was not checked from here: the check ran out of time.',
                'Nothing to fix; a shorter film or fewer code scenes can be checked completely.', y.length);
        }
        return out;
    }

    // unverified(scenes) = one minor layout_unverified issue per code scene.
    function unverified(scenes) {
        var out = [];
        (scenes || []).forEach(function (s) {
            if (s.kind === 'code') {
                out.push(SM.plan.issue('minor', s.id, '/scenes/' + s.index, 'layout_unverified', 'Layout inside a code scene is not verified.'));
            }
        });
        return out;
    }

    SM.checks = { run: run, unverified: unverified, flashes: flashes, flashWindows: flashWindows };
})(typeof globalThis !== 'undefined' ? globalThis : self);
