// Storymaker player: the static motion lint of phase 2. It reads the trusted schedule of a storyboard scene (built.log) and the
// plans; nothing is sampled, so each finding is exact. A finding is a warning or a minor issue and never blocks a render. Code
// scenes have no trusted schedule and get no scene lint. Phase 3 moves this into checks.js. Classic script; publishes
// StorymakerCore.lint.
(function (root) {
    'use strict';
    var SM = root.StorymakerCore || (root.StorymakerCore = {});

    var DEAD_STRETCH_SECONDS = 3, HOOK_SECONDS = 0.5, FONT_FLOOR = 0.026, MONOTONY_SHOWS = 3, MAX_TRANSITION_KINDS = 5, EPSILON = 1e-6;
    var SECONDARY_STYLES = { caption: true, label: true };

    // Shot lints (v3 only): a film of at least MONOTONY_SHOTS shots whose lengths all lie within MONOTONY_BAND of the median.
    var MONOTONY_SHOTS = 5, MONOTONY_BAND = 0.2, WIDE_ZOOM = 1.1;

    function seconds(v) { return v.toFixed(1); }

    function landingOf(entry) { return entry.landing === null || entry.landing === undefined ? entry.start : entry.landing; }

    // holdOf(text entity, hasTitle, factor) = {base, scaled}: a caption or label beside a title is a secondary line.
    function holdOf(e, hasTitle, factor) {
        return SM.motion.holdSeconds(e.text, { secondary: hasTitle && !!SECONDARY_STYLES[e.style], factor: factor });
    }

    // scene(c): c = {scene (compiled, with its frame range), index, plan, built, stage, cat, fmt, envChanged, factor}.
    function scene(c) {
        var out = [], sc = c.scene, index = c.index, log = c.built.log || [];
        if (sc.kind === 'code') return out;
        var T = c.plan.T, n = c.plan.narration, fps = c.fmt.fps, D = (sc.end_frame - sc.start_frame) / fps, vis = c.stage.vis;
        var scenePath = '/scenes/' + index;

        function warn(path, code, message, at) {
            out.push(SM.plan.issue('warning', sc.id, path, code, message, at === undefined ? null : { at_seconds: at }));
        }

        var shows = log.filter(function (l) { return l.kind === 'show' && l.tgt && l.tgt.type === 'text'; });
        var hasTitle = shows.some(function (l) { return l.tgt.style === 'title'; });
        var busy = [];

        shows.forEach(function (l) {
            var landing = landingOf(l), hold = holdOf(l.tgt, hasTitle, c.factor), until = D;
            log.forEach(function (o) { if (o.kind === 'hide' && o.tgt === l.tgt && o.start >= l.start && o.start < until) until = o.start; });
            // the scene end is a whole frame, at most half a frame below the hold that compile asked for
            if (until - landing < hold.base - 0.5 / fps - EPSILON) {
                warn(scenePath + '/beats/' + l.j, 'line_unread', 'This text is on screen for ' + seconds(until - landing) + ' s; it needs ' + seconds(hold.base) + ' s to be read.', landing);
            }
            busy.push([landing, landing + hold.scaled]);
        });

        log.forEach(function (l) {
            if (l.kind !== 'wait' && l.end > l.start) busy.push([l.start, l.end]);
            // a say plays its whole block, also past a shorter explicit duration (frozen 4.6 step 4)
            var spoken = l.kind === 'say' ? n.dialogue[l.j] : null;
            if (spoken) busy.push([l.start, l.start + spoken.duration_ms / 1000]);
        });
        if (n.seconds > 0) busy.push([n.start, n.start + n.seconds]);
        busy.sort(function (a, b) { return a[0] - b[0]; });
        var reached = T;
        function gap(to) {
            if (to - reached > DEAD_STRETCH_SECONDS + EPSILON) warn(scenePath, 'dead_stretch', 'Nothing moves for ' + seconds(to - reached) + ' s here.', reached);
        }
        busy.forEach(function (span) {
            gap(Math.min(span[0], D));
            if (span[1] > reached) reached = span[1];
        });
        gap(D);

        var seen = c.built.entities.some(function (e) {
            if (!(e.alpha.at(T) > 0)) return false;
            if (e.type !== 'actor') return true;
            var x = e.x.at(T), y = e.y.at(T);
            return x >= vis.x && x <= vis.x + vis.w && y >= vis.y && y <= vis.y + vis.h;
        });
        if (!seen) warn(scenePath, 'first_frame_empty', 'The first frame after the transition shows no actor, prop or text.', T);

        var flagged = {};
        shows.forEach(function (l) {
            var style = c.cat.textStyles[l.tgt.style];
            if (!style || flagged[l.tgt.style]) return;
            var size = style.size > 0 ? style.size : 0.05;
            if (size * c.fmt.height / Math.min(c.fmt.width, c.fmt.height) < FONT_FLOOR) {
                flagged[l.tgt.style] = true;
                warn(scenePath + '/beats/' + l.j + '/style', 'text_too_small', 'The text style "' + l.tgt.style + '" is below 2.6 % of the short side of the frame.');
            }
        });

        if (c.plan.transition === 'fade' && index > 0 && c.envChanged) {
            warn(scenePath + '/transition', 'fade_between_worlds', 'This scene fades into another environment. Use cut or wipe between worlds.');
        }
        return out;
    }

    // shots(scenes, fps) = every shot of the film as {scene, from, to} in seconds: from a scene's settled frame, or from a cut, to
    // the next cut or to the next scene's start frame (the film end for the last one).
    function shots(scenes, fps) {
        var out = [], sched = { scenes: scenes };
        scenes.forEach(function (sc, i) {
            var from = SM.schedule.settledFrame(sched, i) / fps, end = (i + 1 < scenes.length ? scenes[i + 1].start_frame : sc.end_frame) / fps;
            var marks = [from];
            (sc.cuts || []).forEach(function (t) {
                var abs = sc.start_frame / fps + t;
                if (abs > marks[marks.length - 1] + EPSILON && abs < end - EPSILON) marks.push(abs);
            });
            marks.push(end);
            for (var k = 0; k + 1 < marks.length; k++) out.push({ scene: i, from: marks[k], to: marks[k + 1] });
        });
        return out;
    }

    // middleWords(text) = the two middle words of a narration with its cue markers and punctuation stripped, or '' under two words.
    function middleWords(text) {
        var words = String(text || '').replace(/\{\/?\d+\}/g, ' ').split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
        if (words.length < 2) return '';
        var mid = Math.floor(words.length / 2);
        return words[mid - 1] + ' ' + words[mid];
    }

    // shotLints(c) = shot_monotony and establishing_missing; c = {scenesIn, scenes (compiled), fps}.
    function shotLints(c) {
        var out = [], fps = c.fps, list = shots(c.scenes, fps);
        if (list.length >= MONOTONY_SHOTS) {
            var lengths = list.map(function (s) { return s.to - s.from; }).sort(function (a, b) { return a - b; });
            var mid = lengths.length >> 1, median = lengths.length % 2 ? lengths[mid] : (lengths[mid - 1] + lengths[mid]) / 2;
            if (lengths.every(function (v) { return Math.abs(v - median) <= MONOTONY_BAND * median + EPSILON; })) {
                var pick = null;
                c.scenes.forEach(function (sc, i) {
                    var src = c.scenesIn[i], actors = src && src.kind !== 'code' && src.actors || [];
                    if (!actors.length || !middleWords(src.narration)) return;
                    if (!pick || sc.end_frame - sc.start_frame > pick.frames) {
                        var speaker = actors.some(function (a) { return a.cast === src.speaker; }) ? src.speaker : actors[0].cast;
                        pick = { id: sc.id, frames: sc.end_frame - sc.start_frame, actor: speaker, phrase: middleWords(src.narration) };
                    }
                });
                if (pick) {
                    out.push(SM.plan.issue('minor', null, '/scenes', 'shot_monotony', 'All ' + list.length + ' shots of the film are about ' + seconds(median) + ' s long.',
                        { fix: 'In scene ' + pick.id + ' cut closer in the middle of the narration: add ' + JSON.stringify({ do: 'camera', op: 'medium', target: pick.actor, cue_phrase: pick.phrase }) + ' with patch_scene and the whole beats list. Mix short shots (1 to 2 s) with long ones (4 to 6 s).' }));
                }
            }
        }
        var envPrev = null;
        c.scenes.forEach(function (sc, i) {
            var src = c.scenesIn[i];
            if (!src || src.kind === 'code') return;
            var envId = src.environment || envPrev || 'env.plain-stage', fresh = i === 0 || envId !== envPrev;
            envPrev = envId;
            if (!fresh || !(sc.cuts || []).length || !sc.camera) return;
            var first = SM.schedule.settledFrame({ scenes: c.scenes }, i) / fps - sc.start_frame / fps;
            if (SM.camera.at(sc.camera, first).zoom >= WIDE_ZOOM) {
                out.push(SM.plan.issue('minor', sc.id, '/scenes/' + i + '/camera', 'establishing_missing', 'The first shot of this new place is not wide.',
                    { fix: 'Show the new place whole before the first cut: patch_scene with {"camera":{"framing":"wide"}}. Keep the cut beats.' }));
            }
        });
        return out;
    }

    // film(c): c = {scenesIn, plans, first, scenes, fps, v3}. first = {id, narrated, log} describes scene 1 (its schedule log is empty for a code
    // scene). The first scene plays no transition (plan.js transitionFor), so it does not count as a kind.
    function film(c) {
        var out = [], entries = [], kinds = {};
        if (c.first) {
            var landing = null;
            (c.first.log || []).forEach(function (l) {
                if (l.kind === 'show' && (landing === null || landingOf(l) < landing)) landing = landingOf(l);
            });
            var hookPath = '/scenes/0';
            if (!c.first.narrated && !c.scenesIn[0].silent) {
                out.push(SM.plan.issue('warning', c.first.id, hookPath, 'slow_hook', 'The first scene has no narration, so the film opens in silence.',
                    { at_seconds: 0, fix: 'Give the first scene a narration that starts the film with its key point.' }));
            } else if (landing !== null && landing > HOOK_SECONDS + EPSILON) {
                out.push(SM.plan.issue('warning', c.first.id, hookPath, 'slow_hook', 'The first thing appears after ' + seconds(landing) + ' s; the film should show something within ' + HOOK_SECONDS + ' s.',
                    { at_seconds: landing, fix: 'Show the first item or text at the start of the first scene, with no delay or entry that takes long.' }));
            }
        }
        c.scenesIn.forEach(function (sc, i) {
            if (i > 0 && c.plans[i]) kinds[c.plans[i].requested] = true;
            if (!sc || sc.kind === 'code') return;
            (sc.beats || []).forEach(function (b) {
                if (b && b.do === 'show' && !b.chart && !b.icon) entries.push(b.entry || 'fade');
            });
        });
        if (entries.length >= MONOTONY_SHOWS && entries.every(function (e) { return e === entries[0]; })) {
            out.push(SM.plan.issue('minor', null, '/scenes', 'entry_monotony', 'All ' + entries.length + ' show beats use the entry "' + entries[0] + '".'));
        }
        var count = Object.keys(kinds).length;
        if (count > MAX_TRANSITION_KINDS) {
            out.push(SM.plan.issue('minor', null, '/scenes', 'transition_variety', 'The film uses ' + count + ' transition kinds; ' + MAX_TRANSITION_KINDS + ' or fewer read as a style.'));
        }
        if (c.v3 && c.scenes) out.push.apply(out, shotLints({ scenesIn: c.scenesIn, scenes: c.scenes, fps: c.fps }));
        return out;
    }

    SM.lint = { scene: scene, film: film, shots: shots };
})(typeof globalThis !== 'undefined' ? globalThis : self);
