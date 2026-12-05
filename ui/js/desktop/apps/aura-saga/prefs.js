/* AuraSaga prefs: settings defaults and cleaning, progress model. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const SETTINGS = Object.freeze({ music: 0.6, ambience: 0.7, sfx: 0.8, voice: 0.8, muted: false, textSpeed: 'normal', motion: 'system', ai: true, narrator: false });
    const TEXT_SPEEDS = ['slow', 'normal', 'fast', 'instant'];
    const MOTIONS = ['system', 'full', 'reduced'];
    const VOLUMES = ['music', 'ambience', 'sfx', 'voice'];
    const MAX_STORIES = 16;
    const MAX_ENDINGS = 16;
    const MAX_RUNS = 1000000;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function isNum(v) {
        return typeof v === 'number' && Number.isFinite(v);
    }

    // Volumes are numbers in [0, 1] in steps of 0.05.
    function volume(v, def) {
        if (!isNum(v)) return def;
        return Math.round(SG.util.clamp(v, 0, 1) * 20) / 20;
    }

    function cleanSettings(raw) {
        const r = SG.util.isObj(raw) ? raw : {};
        const out = {};
        VOLUMES.forEach(function (k) { out[k] = volume(r[k], SETTINGS[k]); });
        out.muted = typeof r.muted === 'boolean' ? r.muted : SETTINGS.muted;
        out.textSpeed = TEXT_SPEEDS.indexOf(r.textSpeed) >= 0 ? r.textSpeed : SETTINGS.textSpeed;
        out.motion = MOTIONS.indexOf(r.motion) >= 0 ? r.motion : SETTINGS.motion;
        out.ai = typeof r.ai === 'boolean' ? r.ai : SETTINGS.ai;
        out.narrator = typeof r.narrator === 'boolean' ? r.narrator : SETTINGS.narrator;
        return out;
    }

    // A timestamp a Date can hold; anything else is dropped.
    function stamp(v) {
        return isNum(v) && Math.abs(v) <= 8.64e15 ? v : null;
    }

    function cleanRecord(raw) {
        const r = SG.util.isObj(raw) ? raw : {};
        const endings = [];
        (Array.isArray(r.endings) ? r.endings : []).forEach(function (id) {
            if (SG.util.isId(id) && endings.indexOf(id) < 0 && endings.length < MAX_ENDINGS) endings.push(id);
        });
        return {
            endings: endings,
            last: stamp(r.last),
            runs: Number.isInteger(r.runs) ? SG.util.clamp(r.runs, 0, MAX_RUNS) : 0
        };
    }

    function cleanProgress(raw) {
        const out = { v: 1, stories: {} };
        const src = SG.util.isObj(raw) && SG.util.isObj(raw.stories) ? raw.stories : {};
        Object.keys(src).forEach(function (id) {
            if (SG.util.isId(id) && Object.keys(out.stories).length < MAX_STORIES) out.stories[id] = cleanRecord(src[id]);
        });
        return out;
    }

    // Both note functions return a new progress; the argument is not changed.
    function noteStart(progress, storyId, at) {
        const next = cleanProgress(progress);
        if (!SG.util.isId(storyId)) return next;
        if (!own(next.stories, storyId) && Object.keys(next.stories).length >= MAX_STORIES) return next;
        const rec = own(next.stories, storyId) ? next.stories[storyId] : cleanRecord(null);
        rec.runs = Math.min(MAX_RUNS, rec.runs + 1);
        if (stamp(at) !== null) rec.last = at;
        next.stories[storyId] = rec;
        return next;
    }

    function noteEnding(progress, storyId, endingId, at) {
        const next = cleanProgress(progress);
        if (!SG.util.isId(storyId) || !SG.util.isId(endingId)) return { progress: next, isNew: false };
        if (!own(next.stories, storyId) && Object.keys(next.stories).length >= MAX_STORIES) return { progress: next, isNew: false };
        const rec = own(next.stories, storyId) ? next.stories[storyId] : cleanRecord(null);
        const isNew = rec.endings.indexOf(endingId) < 0 && rec.endings.length < MAX_ENDINGS;
        if (isNew) rec.endings.push(endingId);
        if (stamp(at) !== null) rec.last = at;
        next.stories[storyId] = rec;
        return { progress: next, isNew: isNew };
    }

    function found(progress, storyId) {
        const p = cleanProgress(progress);
        return own(p.stories, storyId) ? p.stories[storyId].endings.slice() : [];
    }

    SG.prefs = {
        SETTINGS: SETTINGS, cleanSettings: cleanSettings, cleanProgress: cleanProgress,
        noteStart: noteStart, noteEnding: noteEnding, found: found
    };
})(typeof window !== 'undefined' ? window : globalThis);
