(function (root) {
    "use strict";

    // Programmable synthesizer for Synth Studio: the patch schema of the voice
    // engine exposed as an editable instrument, plus the browser-local user
    // patch bank. The presets catalog gains the stored patches as visible
    // instruments (`user` category) and a runtime-only preview entry that never
    // appears in lists. The project format only ever stores the instrument id,
    // so no project schema change is needed.

    const STORAGE_KEY = "aurago:synth-studio:patches:1";
    const PREVIEW_ID = "user-preview";
    const MAX_PATCHES = 24;
    const MAX_NAME = 60;
    const USER_ID = /^user-[A-Za-z0-9_-]{1,95}$/;

    const WAVES = ["sine", "triangle", "sawtooth", "square", "pulse25", "pulse12", "supersaw", "w9999", "formant", "bell", "organ", "metallic", "warm_saw", "hollow"];
    const SUB_WAVES = ["sine", "triangle", "sawtooth", "square"];
    const NOISES = ["n0", "n1", "n2", "n3"];
    const MOD_WAVES = ["sine", "triangle", "sawtooth", "square", "pulse25", "formant", "bell", "organ", "metallic"];
    const FILTER_TYPES = ["lowpass", "highpass", "bandpass", "notch"];
    const LFO_TARGETS = ["pitch", "amp", "filter", "pulse"];
    const LFO_WAVES = ["sine", "triangle", "sawtooth", "square"];

    // Ranges mirror the voice engine clamps (customPatch, createVoice,
    // attachLfo in synth-studio-voices.js); normalization always clamps to
    // the engine bounds again before a patch reaches audio or storage.
    const DEFAULT_LFO = { target: "pitch", wave: "sine", rate: 3, depth: 0, delay: 0.05 };
    const DEFAULT_PATCH = {
        wave: "sawtooth", level: 0.22, second: 0, detune: 8, unison: 1, pulseWidth: 0,
        sub: 0, subWave: "sine", subOctave: 1, noise: 0, noiseWave: "n0",
        mod: "", ratio: 2, depth: 2, mod2: "", ratio2: 4, depth2: 1.4, decay2: 0.12, mod3: "", ratio3: 3, depth3: 1, decay3: 0.12,
        attack: 0.008, decay: 0.25, sustain: 0.65, release: 0.18,
        pitchEnv: 1, pitchTime: 0.045,
        cutoff: 0.65, filterType: "lowpass", filterEnv: 0, filterDecay: 0.22, filterQ: 1,
        lfo: { ...DEFAULT_LFO }
    };

    function clampTo(value, min, max, fallback) {
        const number = Number(value);
        if (!Number.isFinite(number)) return fallback;
        return Math.max(min, Math.min(max, Math.round(number * 1000) / 1000));
    }
    function oneOf(list, value, fallback) { return list.includes(value) ? value : fallback; }
    function waveOrOff(value) { return (typeof value === "string" && MOD_WAVES.includes(value)) ? value : ""; }
    function normalizeLfo(source) {
        const lfo = source && typeof source === "object" ? source : {};
        return {
            target: oneOf(LFO_TARGETS, lfo.target, "pitch"),
            wave: oneOf(LFO_WAVES, lfo.wave, "sine"),
            rate: clampTo(lfo.rate, 0.05, 20, 3),
            depth: clampTo(lfo.depth, 0, 1, 0),
            delay: clampTo(lfo.delay, 0, 8, 0.05)
        };
    }
    function normalize(source) {
        const p = source && typeof source === "object" ? source : {};
        return {
            wave: oneOf(WAVES, p.wave, "sawtooth"),
            level: clampTo(p.level, 0, 1.5, 0.22),
            second: clampTo(p.second, 0, 1, 0),
            detune: clampTo(p.detune, 0, 1200, 8),
            unison: p.unison === 3 || p.unison === 5 ? p.unison : 1,
            pulseWidth: clampTo(p.pulseWidth, 0, 0.95, 0),
            sub: clampTo(p.sub, 0, 0.6, 0),
            subWave: oneOf(SUB_WAVES, p.subWave, "sine"),
            subOctave: p.subOctave === 2 ? 2 : 1,
            noise: clampTo(p.noise, 0, 1, 0),
            noiseWave: oneOf(NOISES, p.noiseWave, "n0"),
            mod: waveOrOff(p.mod),
            ratio: clampTo(p.ratio, 0.01, 32, 2),
            depth: clampTo(p.depth, 0, 24, 2),
            mod2: waveOrOff(p.mod2),
            ratio2: clampTo(p.ratio2, 0.01, 32, 4),
            depth2: clampTo(p.depth2, 0, 24, 1.4),
            decay2: clampTo(p.decay2, 0.02, 8, 0.12),
            mod3: waveOrOff(p.mod3),
            ratio3: clampTo(p.ratio3, 0.01, 32, 3),
            depth3: clampTo(p.depth3, 0, 24, 1),
            decay3: clampTo(p.decay3, 0.02, 8, 0.12),
            attack: clampTo(p.attack, 0, 5, 0.008),
            decay: clampTo(p.decay, 0, 12, 0.25),
            sustain: clampTo(p.sustain, 0, 1.5, 0.65),
            release: clampTo(p.release, 0, 30, 0.18),
            pitchEnv: clampTo(p.pitchEnv, 0.2, 4, 1),
            pitchTime: clampTo(p.pitchTime, 0.015, 0.6, 0.045),
            cutoff: clampTo(p.cutoff, 0.05, 1, 0.65),
            filterType: oneOf(FILTER_TYPES, p.filterType, "lowpass"),
            filterEnv: clampTo(p.filterEnv, -1, 1, 0),
            filterDecay: clampTo(p.filterDecay, 0.04, 2.5, 0.22),
            filterQ: clampTo(p.filterQ, 0.7, 15, 1),
            lfo: normalizeLfo(p.lfo)
        };
    }
    function compact(patch) {
        const out = { ...normalize(patch) };
        if (!out.mod) { delete out.mod; delete out.ratio; delete out.depth; }
        if (!out.mod2) { delete out.mod2; delete out.ratio2; delete out.depth2; delete out.decay2; }
        if (!out.mod3) { delete out.mod3; delete out.ratio3; delete out.depth3; delete out.decay3; }
        if (!out.second) delete out.second;
        if (!out.pulseWidth) delete out.pulseWidth;
        if (!out.sub) { delete out.sub; delete out.subWave; delete out.subOctave; }
        if (!out.noise) { delete out.noise; delete out.noiseWave; }
        if (Math.abs(out.pitchEnv - 1) < 0.001) { delete out.pitchEnv; delete out.pitchTime; }
        if (Math.abs(out.filterEnv) < 0.001) delete out.filterEnv;
        if (!out.lfo.depth) delete out.lfo;
        return out;
    }
    function clone(value) { return JSON.parse(JSON.stringify(value)); }

    // Musical patch exploration: mutate gently nudges the active patch into
    // nearby sonic territory; randomize draws from curated synthesizer
    // archetypes so every surprise stays playable and well-balanced.
    function mutatePatch(source, rng = Math.random) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const p = normalize(source);
        const nudge = (value, span, min, max) => clampTo(value + (rand() * 2 - 1) * span, min, max, value);
        const pick = list => list[Math.floor(rand() * list.length) % list.length];
        if (rand() < 0.22) p.wave = pick(WAVES);
        p.detune = nudge(p.detune, 14, 0, 120);
        if (p.second > 0) p.second = nudge(p.second, 0.18, 0, 1);
        if (p.pulseWidth > 0) p.pulseWidth = nudge(p.pulseWidth, 0.16, 0.08, 0.92);
        if (p.sub > 0) p.sub = nudge(p.sub, 0.12, 0, 0.6);
        if (p.noise > 0) p.noise = nudge(p.noise, 0.08, 0, 0.5);
        p.cutoff = nudge(p.cutoff, 0.18, 0.08, 1);
        p.filterQ = nudge(p.filterQ, 2.2, 0.7, 12);
        p.filterEnv = nudge(p.filterEnv, 0.25, -1, 1);
        p.filterDecay = nudge(p.filterDecay, 0.25, 0.04, 2.5);
        p.attack = nudge(p.attack, Math.max(0.015, p.attack * 0.35), 0.002, 4);
        p.decay = nudge(p.decay, Math.max(0.05, p.decay * 0.3), 0.02, 6);
        p.sustain = nudge(p.sustain, 0.18, 0, 1.2);
        p.release = nudge(p.release, Math.max(0.04, p.release * 0.3), 0.03, 6);
        if (p.mod) {
            p.depth = nudge(p.depth, 1.4, 0, 12);
            if (rand() < 0.3) p.ratio = pick([0.5, 1, 1.5, 2, 3, 4, 5, 7]);
        }
        if (p.lfo.depth > 0) {
            p.lfo.rate = nudge(p.lfo.rate, Math.max(0.4, p.lfo.rate * 0.35), 0.05, 16);
            p.lfo.depth = nudge(p.lfo.depth, 0.16, 0.04, 1);
        }
        return normalize(p);
    }

    function randomPatch(rng = Math.random) {
        const rand = typeof rng === "function" ? rng : Math.random;
        const pick = list => list[Math.floor(rand() * list.length) % list.length];
        const between = (min, max) => min + rand() * (max - min);
        const archetype = pick(["pad", "acid", "bell", "lead", "pluck", "vocal"]);
        if (archetype === "pad") {
            return normalize({
                wave: pick(["supersaw", "warm_saw", "hollow", "organ"]),
                level: between(0.22, 0.34), unison: pick([3, 5]), detune: between(12, 32),
                sub: between(0.08, 0.25), subWave: "sine", subOctave: 1,
                noise: between(0, 0.06), noiseWave: "n2",
                attack: between(0.25, 1.3), decay: between(0.5, 2.2), sustain: between(0.65, 1.0), release: between(0.6, 2.4),
                cutoff: between(0.3, 0.72), filterType: "lowpass", filterEnv: between(0.1, 0.45), filterDecay: between(0.4, 1.8), filterQ: between(1, 3.5),
                lfo: { target: pick(["filter", "pitch", "amp"]), wave: "sine", rate: between(0.18, 1.8), depth: between(0.15, 0.5), delay: between(0.1, 0.8) }
            });
        }
        if (archetype === "acid") {
            return normalize({
                wave: pick(["sawtooth", "square", "pulse25", "warm_saw"]),
                level: between(0.28, 0.42), unison: 1, detune: between(2, 10), pulseWidth: rand() < 0.4 ? between(0.18, 0.55) : 0,
                sub: between(0.15, 0.4), subWave: pick(["sine", "square"]), subOctave: 1,
                attack: 0.004, decay: between(0.12, 0.35), sustain: between(0.2, 0.55), release: between(0.06, 0.22),
                cutoff: between(0.14, 0.42), filterType: "lowpass", filterEnv: between(0.45, 0.95), filterDecay: between(0.09, 0.36), filterQ: between(5.5, 11.5),
                lfo: { target: "filter", wave: "triangle", rate: between(1.5, 6), depth: rand() < 0.5 ? between(0.15, 0.45) : 0, delay: 0 }
            });
        }
        if (archetype === "bell") {
            return normalize({
                wave: pick(["sine", "bell", "metallic", "triangle"]),
                level: between(0.24, 0.36), unison: pick([1, 3]), detune: between(4, 14),
                mod: pick(["sine", "bell", "metallic"]), ratio: pick([1.5, 2, 2.5, 3, 3.5, 5, 7]), depth: between(1.8, 7.5),
                mod2: rand() < 0.55 ? "sine" : "", ratio2: pick([4, 6, 8, 11]), depth2: between(1, 4.5), decay2: between(0.08, 0.5),
                attack: 0.003, decay: between(0.35, 1.6), sustain: between(0.05, 0.25), release: between(0.35, 1.8),
                cutoff: between(0.55, 0.95), filterType: "lowpass", filterEnv: between(0.1, 0.5), filterDecay: between(0.15, 0.7), filterQ: between(0.9, 3),
                lfo: { target: "pitch", wave: "sine", rate: between(3.5, 6.5), depth: between(0.04, 0.16), delay: 0.15 }
            });
        }
        if (archetype === "pluck") {
            return normalize({
                wave: pick(["sawtooth", "pulse12", "w9999", "warm_saw", "hollow"]),
                level: between(0.26, 0.38), unison: pick([1, 3]), detune: between(6, 20),
                mod: rand() < 0.4 ? "triangle" : "", ratio: pick([2, 3, 4]), depth: between(0.8, 3.5),
                attack: 0.003, decay: between(0.14, 0.45), sustain: between(0.05, 0.25), release: between(0.12, 0.45),
                cutoff: between(0.2, 0.5), filterType: "lowpass", filterEnv: between(0.4, 0.85), filterDecay: between(0.08, 0.35), filterQ: between(1.5, 5.5),
                lfo: { ...DEFAULT_LFO }
            });
        }
        if (archetype === "vocal") {
            return normalize({
                wave: pick(["formant", "organ", "hollow", "w9999"]),
                level: between(0.24, 0.36), unison: pick([3, 5]), detune: between(10, 26),
                sub: between(0.05, 0.2), subWave: "triangle", subOctave: 1,
                attack: between(0.08, 0.55), decay: between(0.3, 1.2), sustain: between(0.55, 0.9), release: between(0.35, 1.4),
                cutoff: between(0.35, 0.75), filterType: pick(["bandpass", "lowpass"]), filterEnv: between(-0.35, 0.45), filterDecay: between(0.25, 1.2), filterQ: between(2.5, 7.5),
                lfo: { target: "filter", wave: "sine", rate: between(0.4, 3.5), depth: between(0.2, 0.65), delay: 0.08 }
            });
        }
        return normalize({
            wave: pick(["supersaw", "sawtooth", "pulse25", "square", "organ"]),
            level: between(0.25, 0.38), unison: pick([3, 5]), detune: between(8, 24),
            second: between(0.1, 0.4),
            attack: between(0.005, 0.04), decay: between(0.2, 0.7), sustain: between(0.55, 0.85), release: between(0.16, 0.55),
            pitchEnv: rand() < 0.35 ? between(1.06, 1.25) : 1, pitchTime: between(0.025, 0.09),
            cutoff: between(0.45, 0.88), filterType: "lowpass", filterEnv: between(0.15, 0.6), filterDecay: between(0.12, 0.55), filterQ: between(1.2, 5),
            lfo: { target: "pitch", wave: "sine", rate: between(4.5, 6.8), depth: between(0.06, 0.2), delay: between(0.15, 0.5) }
        });
    }

    let patches = [];
    function cleanName(value, fallback) {
        if (typeof value !== "string") return fallback;
        const name = value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_NAME);
        return name || fallback;
    }
    function register() {
        const catalog = root.SynthStudioPresets;
        if (catalog && typeof catalog.setUser === "function") catalog.setUser(clone(patches));
    }
    function persist() {
        const payload = JSON.stringify(patches.map(({ id, name, patch }) => ({ id, name, patch })));
        try { root.localStorage?.setItem(STORAGE_KEY, payload); } catch (_) {}
    }
    function newId() {
        const cryptoApi = root.crypto;
        const random = cryptoApi && typeof cryptoApi.randomUUID === "function"
            ? cryptoApi.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        return `user-${random}`.slice(0, 100);
    }

    function install() {
        let raw = [];
        try {
            const parsed = JSON.parse(root.localStorage?.getItem(STORAGE_KEY) || "[]");
            if (Array.isArray(parsed)) raw = parsed;
        } catch (_) {}
        const seen = new Set();
        patches = [];
        for (const entry of raw) {
            if (!entry || typeof entry !== "object") continue;
            if (typeof entry.id !== "string" || !USER_ID.test(entry.id) || seen.has(entry.id)) continue;
            seen.add(entry.id);
            patches.push({ id: entry.id, name: cleanName(entry.name, "Synth"), patch: normalize(entry.patch) });
            if (patches.length >= MAX_PATCHES) break;
        }
        register();
        return patches;
    }
    function update(id, name, patch) {
        const entry = patches.find(item => item.id === id);
        if (!entry) return null;
        entry.name = cleanName(name, entry.name);
        entry.patch = compact(patch);
        persist(); register();
        return clone(entry);
    }
    function create(name, patch) {
        if (patches.length >= MAX_PATCHES) return null;
        const entry = { id: newId(), name: cleanName(name, "Synth"), patch: compact(patch) };
        patches.push(entry);
        persist(); register();
        return clone(entry);
    }
    function remove(id) {
        const index = patches.findIndex(item => item.id === id);
        if (index < 0) return false;
        patches.splice(index, 1);
        persist(); register();
        return true;
    }
    function userPatches() { return clone(patches); }
    function isUserPatch(id) { return patches.some(item => item.id === id); }

    function describe(id) {
        const catalog = root.SynthStudioPresets;
        const preset = catalog && typeof catalog.get === "function" ? catalog.get(id) : null;
        if (id === "drums-kit" || id === "gm-drums" || (preset && preset.category === "drums")) {
            return { id, name: preset?.name || id, isUser: false, canEdit: false, patch: null };
        }
        const mine = patches.find(item => item.id === id);
        if (mine) return { id, name: mine.name, isUser: true, canEdit: true, patch: clone(mine.patch) };
        return { id, name: preset?.name || id, isUser: false, canEdit: true, patch: preset?.patch ? clone(preset.patch) : clone(DEFAULT_PATCH) };
    }

    // The preview instrument: a byId-only catalog entry, never listed and never
    // persisted. `live` refreshes a stored user patch in the catalog so a track
    // that plays it hears draft edits on its next notes without saving.
    function setPreview(patch) {
        const catalog = root.SynthStudioPresets;
        if (!catalog || typeof catalog.setRuntime !== "function") return;
        if (patch) catalog.setRuntime(PREVIEW_ID, { id: PREVIEW_ID, name: "Programmable Synth", category: "user", tags: [], synthUser: true, runtime: true, patch: normalize(patch) });
        else catalog.setRuntime(PREVIEW_ID, null);
    }
    function live(id, patch) {
        if (!isUserPatch(id) || !patch) return;
        const catalog = root.SynthStudioPresets;
        const preset = catalog?.get?.(id);
        if (preset) preset.patch = normalize(patch);
    }

    // --- editable field surface -----------------------------------------
    const FIELD_GROUPS = [
        { labelKey: "grp_oscillator", role: "source", tab: "osc", fields: [
            { key: "wave", type: "select", options: WAVES, optionKey: value => `wave_${value}`, labelKey: "param_wave" },
            { key: "unison", type: "select", options: [1, 3, 5], optionKey: value => `unison_${value}`, labelKey: "param_unison" },
            { key: "level", type: "range", min: 0, max: 1.5, step: 0.005, labelKey: "param_level" },
            { key: "detune", type: "range", min: 0, max: 120, step: 1, labelKey: "param_detune" },
            { key: "second", type: "range", min: 0, max: 1, step: 0.005, labelKey: "param_second" },
            { key: "pulseWidth", type: "range", min: 0, max: 0.95, step: 0.01, labelKey: "param_pulse_width" }
        ] },
        { labelKey: "grp_sub_noise", role: "source", tab: "sub", fields: [
            { key: "sub", type: "range", min: 0, max: 0.6, step: 0.005, labelKey: "param_sub" },
            { key: "subWave", type: "select", options: SUB_WAVES, optionKey: value => `wave_${value}`, labelKey: "param_sub_wave" },
            { key: "subOctave", type: "select", options: [1, 2], optionKey: value => `sub_octave_${value}`, labelKey: "param_sub_octave" },
            { key: "noise", type: "range", min: 0, max: 1, step: 0.005, labelKey: "param_noise" },
            { key: "noiseWave", type: "select", options: NOISES, optionKey: value => `wave_${value}`, labelKey: "param_noise_wave" }
        ] },
        { labelKey: "grp_fm", role: "source", tab: "fm", rows: [
            { label: "OP 1", fields: [
                { key: "mod", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod" },
                { key: "ratio", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio" },
                { key: "depth", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth" }
            ] },
            { label: "OP 2", fields: [
                { key: "mod2", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod2" },
                { key: "ratio2", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio2" },
                { key: "depth2", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth2" },
                { key: "decay2", type: "range", min: 0.02, max: 4, step: 0.01, labelKey: "param_decay2" }
            ] },
            { label: "OP 3", fields: [
                { key: "mod3", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod3" },
                { key: "ratio3", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio3" },
                { key: "depth3", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth3" },
                { key: "decay3", type: "range", min: 0.02, max: 4, step: 0.01, labelKey: "param_decay3" }
            ] }
        ], fields: [
            { key: "mod", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod" },
            { key: "ratio", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio" },
            { key: "depth", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth" },
            { key: "mod2", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod2" },
            { key: "ratio2", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio2" },
            { key: "depth2", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth2" },
            { key: "decay2", type: "range", min: 0.02, max: 4, step: 0.01, labelKey: "param_decay2" },
            { key: "mod3", type: "select", options: MOD_WAVES, off: true, optionKey: value => `wave_${value}`, labelKey: "param_mod3" },
            { key: "ratio3", type: "range", min: 0.25, max: 16, step: 0.05, labelKey: "param_ratio3" },
            { key: "depth3", type: "range", min: 0, max: 12, step: 0.05, labelKey: "param_depth3" },
            { key: "decay3", type: "range", min: 0.02, max: 4, step: 0.01, labelKey: "param_decay3" }
        ] },
        { labelKey: "grp_filter", role: "filter", fields: [
            { key: "filterType", type: "select", options: FILTER_TYPES, optionKey: value => `filter_${value}`, labelKey: "param_filter_type" },
            { key: "cutoff", type: "range", min: 0.05, max: 1, step: 0.005, labelKey: "param_cutoff" },
            { key: "filterQ", type: "range", min: 0.7, max: 12, step: 0.05, labelKey: "resonance" },
            { key: "filterEnv", type: "range", min: -1, max: 1, step: 0.01, labelKey: "param_filter_env" },
            { key: "filterDecay", type: "range", min: 0.04, max: 2.5, step: 0.01, labelKey: "param_filter_decay" }
        ] },
        { labelKey: "grp_envelope", role: "envelope", fields: [
            { key: "attack", type: "range", kind: "vfader", min: 0, max: 4, step: 0.005, labelKey: "attack" },
            { key: "decay", type: "range", kind: "vfader", min: 0.01, max: 6, step: 0.01, labelKey: "param_decay" },
            { key: "sustain", type: "range", kind: "vfader", min: 0, max: 1.2, step: 0.005, labelKey: "param_sustain" },
            { key: "release", type: "range", kind: "vfader", min: 0.02, max: 6, step: 0.01, labelKey: "release" }
        ] },
        { labelKey: "grp_lfo", role: "mod", fields: [
            { key: "lfo.target", type: "select", options: LFO_TARGETS, optionKey: value => `lfo_${value}`, labelKey: "param_lfo_target" },
            { key: "lfo.wave", type: "select", options: LFO_WAVES, optionKey: value => `wave_${value}`, labelKey: "param_lfo_wave" },
            { key: "lfo.rate", type: "range", min: 0.05, max: 20, step: 0.05, labelKey: "param_lfo_rate" },
            { key: "lfo.depth", type: "range", min: 0, max: 1, step: 0.005, labelKey: "param_lfo_depth" },
            { key: "lfo.delay", type: "range", min: 0, max: 6, step: 0.01, labelKey: "param_lfo_delay" }
        ] },
        { labelKey: "grp_pitch", role: "mod", fields: [
            { key: "pitchEnv", type: "range", min: 0.25, max: 4, step: 0.01, labelKey: "param_pitch_env" },
            { key: "pitchTime", type: "range", min: 0.015, max: 0.6, step: 0.005, labelKey: "param_pitch_time" }
        ] }
    ];
    const FIELDS = new Map(FIELD_GROUPS.flatMap(group => group.fields).map(field => [field.key, field]));
    // How each value is written: the units of the sound view (SynthStudioCurves.format).
    const FORMATS = {
        level: "gain", detune: "cents", second: "pct", pulseWidth: "pct", sub: "pct", noise: "pct",
        ratio: "ratio", depth: "index", ratio2: "ratio", depth2: "index", decay2: "sec", ratio3: "ratio", depth3: "index", decay3: "sec",
        cutoff: "cutoff", filterQ: "q", filterEnv: "bip", filterDecay: "sec",
        attack: "sec", decay: "sec", sustain: "pct", release: "sec",
        "lfo.rate": "rate", "lfo.depth": "pct", "lfo.delay": "sec", pitchEnv: "semi", pitchTime: "sec"
    };
    // Waves with their own key above the list of all waves.
    const WAVE_KEYS = [["sine", "wave-sine"], ["triangle", "wave-triangle"], ["sawtooth", "wave-saw"], ["square", "wave-square"], ["supersaw", ""]];
    // Parameters without an effect on the current patch are dimmed (and stay in place).
    const IDLE = {
        wave: p => p.pulseWidth > 0,
        detune: p => p.unison === 1 && !p.second,
        second: p => p.unison > 1,
        filterDecay: p => !p.filterEnv,
        subWave: p => !p.sub, subOctave: p => !p.sub, noiseWave: p => !p.noise,
        ratio: p => !p.mod, depth: p => !p.mod,
        ratio2: p => !p.mod2, depth2: p => !p.mod2, decay2: p => !p.mod2,
        ratio3: p => !p.mod3, depth3: p => !p.mod3, decay3: p => !p.mod3,
        pitchTime: p => Math.abs(p.pitchEnv - 1) < 0.005,
        "lfo.rate": p => !p.lfo.depth, "lfo.delay": p => !p.lfo.depth,
        "lfo.wave": p => !p.lfo.depth, "lfo.target": p => !p.lfo.depth
    };

    function readField(patch, key) {
        if (!key.includes(".")) return patch[key];
        const [section, field] = key.split(".");
        return patch[section] ? patch[section][field] : undefined;
    }
    function writeField(patch, key, value) {
        if (!key.includes(".")) { patch[key] = value; return; }
        const [section, field] = key.split(".");
        patch[section] = { ...(patch[section] || {}), [field]: value };
    }
    const dirty = state => JSON.stringify(compact(state.patch)) !== JSON.stringify(compact(state.base));

    // --- the synth panel ----------------------------------------------------
    // createEditor({ host, tr, esc, icon, signal, state, blocked, onChange }) draws the seven patch modules of the
    // sound view into `host`. `state()` returns the draft ({ patch, base }); the editor mutates the patch in place
    // and reports every change through `onChange`. -> { render(), dispose() }
    function createEditor(options) {
        const { host, tr, esc } = options;
        const life = new AbortController(), signal = life.signal;
        options.signal?.addEventListener("abort", () => life.abort(), { signal });
        const icon = options.icon || (() => ""), curves = root.SynthStudioCurves;
        if (!host || !tr || !esc || typeof options.state !== "function" || !curves) throw new Error("designer options incomplete");
        let written = "", op = 1, shownFor = null;
        const fmt = (key, value) => key === "pulseWidth" && !value ? tr("fx_off") : curves.format(FORMATS[key], value);
        const optionText = (field, option) => option === "" ? tr("fx_off") : tr(field.optionKey(option));

        function select(key, patch, extra = "") {
            const field = FIELDS.get(key), value = String(readField(patch, key)), label = esc(tr(field.labelKey));
            const list = (field.off ? ["", ...field.options] : field.options)
                .map(option => `<option value="${esc(String(option))}"${String(option) === value ? " selected" : ""}>${esc(optionText(field, option))}</option>`).join("");
            return `<select class="ss-field${extra}" data-designer-param="${key}" aria-label="${label}" title="${label}">${list}</select>`;
        }
        // One control of the patch: engraved name, the range input (a dial is drawn next to it) and the value.
        function knob(key, state, caption, attrs = "") {
            const field = FIELDS.get(key), value = readField(state.patch, key), label = esc(tr(caption || field.labelKey));
            const kind = field.kind === "vfader" ? "vfader" : "knob";
            return `<label class="ss-k" data-of="${key}"><span class="ss-eng">${label}</span><input data-designer-param="${key}" data-ss-kind="${kind}"${attrs} data-ss-default="${readField(state.base, key)}" type="range" min="${field.min}" max="${field.max}" step="${field.step}" value="${value}" aria-label="${esc(tr(field.labelKey))}" aria-valuetext="${esc(fmt(key, value))}"><output class="ss-val">${esc(fmt(key, value))}</output></label>`;
        }
        const module = (name, title, aside, body) => `<section class="ss-plate ss-module ss-designer-group" data-group="${name}"><header class="ss-plate-head"><h3>${esc(title)}</h3>${aside}</header>${body}</section>`;
        const glass = (classes, markup, extra = "", drag = "") => `<div class="ss-glass ss-disp ${classes}"${drag ? ` data-drag="${drag}"` : ""}>${markup}${extra}</div>`;
        const point = name => `<i class="ss-curve-point" data-point="${name}" aria-hidden="true"></i>`;
        const toggle = (hook, on, content, title) => `<button type="button" ${hook} aria-pressed="${on}"${title ? ` title="${esc(title)}" aria-label="${esc(title)}"` : ""}>${content}</button>`;

        function markup(state) {
            const p = state.patch;
            const waves = WAVE_KEYS.map(([wave, symbol]) => toggle(`data-set="wave:${wave}"`, p.wave === wave && !p.pulseWidth, symbol ? icon(symbol, 18) : "<span>Super</span>", tr("wave_" + wave))).join("");
            const voices = [1, 3, 5].map(n => toggle(`data-set="unison:${n}"`, p.unison === n, String(n), tr("unison_" + n))).join("");
            const oscillator = module("grp_oscillator", tr("grp_oscillator"), select("wave", p, " ss-wave-select"),
                glass("ss-disp-wave", curves.waveMarkup(esc(tr("param_wave"))), '<span class="ss-disp-cap is-tl" data-cap="wave"></span>') +
                `<div class="ss-osc-row"><div class="ss-seg ss-wave-keys" role="group" aria-label="${esc(tr("param_wave"))}">${waves}</div><span class="ss-eng">${esc(tr("snd_voices"))}</span><div class="ss-seg ss-voice-keys" role="group" aria-label="${esc(tr("param_unison"))}">${voices}</div>${select("unison", p, " ss-vh")}</div>` +
                `<div class="ss-knobs">${knob("level", state)}${knob("detune", state)}${knob("second", state, "snd_osc2")}${knob("pulseWidth", state)}</div>`);

            const types = FILTER_TYPES.map(type => `<button type="button" class="ss-key is-mini" data-set="filterType:${type}" aria-pressed="${p.filterType === type}">${esc(tr("filter_" + type))}</button>`).join("");
            const filter = module("grp_filter", tr("grp_filter"), `<span class="ss-plate-note">${esc(tr("snd_response"))}</span>`,
                glass("ss-disp-filter is-draggable", curves.filterMarkup(esc(tr("filter_curve"))), point("f") + '<span class="ss-disp-cap is-tr" data-cap="filter"></span><span class="ss-disp-cap is-bl">20 Hz</span><span class="ss-disp-cap is-br">20 kHz</span>', "cutoff") +
                `<div class="ss-filter-row"><div class="ss-types" role="group" aria-label="${esc(tr("param_filter_type"))}">${types}</div>${select("filterType", p, " ss-vh")}` +
                knob("filterQ", state) + knob("cutoff", state, "", ' data-ss-size="l"') + knob("filterEnv", state, "snd_env_amount") + knob("filterDecay", state, "param_decay") + "</div>");

            const envelope = module("grp_envelope", tr("grp_envelope"), "",
                glass("ss-disp-env is-draggable", curves.adsrMarkup(esc(tr("env_shape"))), point("a") + point("d") + point("r"), "adsr") +
                `<div class="ss-faders">${["attack", "decay", "sustain", "release"].map(key => knob(key, state)).join("")}</div>`);

            const octave = [1, 2].map(n => toggle(`data-set="subOctave:${n}"`, p.subOctave === n, "−" + n, tr("sub_octave_" + n))).join("");
            const sub = module("grp_sub_noise", tr("grp_sub_noise"), `<div class="ss-seg ss-oct-keys" data-of="subOctave" role="group" aria-label="${esc(tr("param_sub_octave"))}">${octave}</div>`,
                `<div class="ss-knobs">${knob("sub", state, "snd_sub", ' data-ss-size="s"')}${knob("noise", state, "", ' data-ss-size="s"')}</div>` +
                `<div class="ss-pair">${select("subWave", p)}${select("noiseWave", p)}</div>${select("subOctave", p, " ss-vh")}`);

            const operators = [1, 2, 3].map(n => toggle(`data-fm-op="${n}"`, op === n, `<i class="ss-led" aria-hidden="true"></i>${n}`, `${tr("snd_operator")} ${n}`)).join("");
            const operator = n => {
                const suffix = n === 1 ? "" : String(n);
                return `<div class="ss-fm-op" data-op="${n}"${op === n ? "" : " hidden"}>${select("mod" + suffix, p)}<div class="ss-knobs">` +
                    knob("ratio" + suffix, state, "snd_ratio") + knob("depth" + suffix, state, "fx_depth") + (n === 1 ? "" : knob("decay" + suffix, state, "param_decay")) + "</div></div>";
            };
            const fm = module("grp_fm", "FM", `<div class="ss-seg ss-op-keys" role="group" aria-label="${esc(tr("grp_fm"))}">${operators}</div>`, [1, 2, 3].map(operator).join(""));

            const lfo = module("grp_lfo", "LFO", "",
                `<div class="ss-lfo"><div class="ss-lfo-shape">${glass("ss-disp-lfo", curves.lineMarkup("lfo", esc(tr("param_lfo_wave"))))}${select("lfo.target", p)}${select("lfo.wave", p)}</div>` +
                `<div class="ss-knobs">${knob("lfo.rate", state, "fx_rate")}${knob("lfo.depth", state, "fx_depth")}${knob("lfo.delay", state, "snd_delay")}</div></div>`);

            const pitch = module("grp_pitch", tr("grp_pitch"), "",
                glass("ss-disp-pitch", curves.lineMarkup("pitch", esc(tr("param_pitch_env")))) +
                `<div class="ss-knobs">${knob("pitchEnv", state, "snd_sweep")}${knob("pitchTime", state, "param_pitch_time")}</div>`);

            return `<section class="ss-designer" data-designer>${oscillator}${filter}${envelope}${sub}${fm}${lfo}${pitch}</section>`;
        }

        const find = query => host.querySelector(query);
        const place = (name, x, y) => { const el = find(`[data-point="${name}"]`); if (el) { el.style.left = (x * 100).toFixed(2) + "%"; el.style.top = (y * 100).toFixed(2) + "%"; } };
        const caption = (name, text) => { const el = find(`[data-cap="${name}"]`); if (el && el.textContent !== text) el.textContent = text; };
        function paint() {
            const state = options.state();
            if (!state || !find("[data-designer]")) return;
            const p = state.patch;
            const wave = find('[data-curve="wave"]');
            if (wave) {
                const paths = curves.wavePaths(p);
                curves.setPaths(wave, paths);
                wave.querySelector(".ss-curve-ghost").setAttribute("d", paths.ghost);
                caption("wave", (p.pulseWidth > 0 ? tr("wave_square") + " " + fmt("pulseWidth", p.pulseWidth) : tr("wave_" + p.wave)) + " · " + tr("unison_" + p.unison));
            }
            const filter = find('[data-curve="filter"]');
            if (filter) {
                curves.paintFilter(filter, p.filterType, p.cutoff, p.filterQ);
                const response = curves.responsePaths(p.filterType, curves.cutoffHz(p.cutoff), p.filterQ);
                place("f", response.x, response.y);
                caption("filter", curves.format("cutoff", p.cutoff));
            }
            const adsr = find('[data-curve="adsr"]');
            if (adsr) {
                curves.paintAdsr(adsr, p.attack, p.decay, p.sustain, p.release);
                const points = curves.adsrPoints(p.attack, p.decay, p.sustain, p.release);
                for (const [name, i] of [["a", 1], ["d", 2], ["r", 3]]) place(name, points[i][0] / curves.VIEW_W, points[i][1] / curves.VIEW_H);
            }
            const lfo = find('[data-curve="lfo"]');
            if (lfo) curves.setPaths(lfo, curves.lfoPaths(p.lfo));
            const pitch = find('[data-curve="pitch"]');
            if (pitch) curves.setPaths(pitch, curves.pitchPaths(p.pitchEnv, p.pitchTime));
        }
        // Keys, dimming and lamps follow the patch without rebuilding the panel.
        function mark() {
            const p = options.state().patch;
            for (const el of host.querySelectorAll("[data-set]")) {
                const [key, value] = el.dataset.set.split(":");
                el.setAttribute("aria-pressed", String(String(readField(p, key)) === value && !(key === "wave" && p.pulseWidth > 0)));
            }
            for (const [key, idle] of Object.entries(IDLE)) {
                const control = find(`[data-designer-param="${key}"]`);
                if (!control) continue;
                (control.closest("[data-of]") || control).classList.toggle("is-idle", !!idle(p));
            }
            find('[data-of="subOctave"]')?.classList.toggle("is-idle", !p.sub);
            for (const n of [1, 2, 3]) find(`[data-fm-op="${n}"]`)?.classList.toggle("is-lit", !!p[n === 1 ? "mod" : "mod" + n]);
        }
        const schedulePaint = curves.scheduler(paint);
        // Dial defaults and the markup cache follow the draft without touching the DOM under a running gesture.
        function render() {
            const state = options.state();
            if (!state) { host.textContent = ""; written = ""; return; }
            const next = markup(state), blocked = !!options.blocked?.();
            if (next !== written || shownFor !== state || !host.firstChild) {
                host.innerHTML = next;
                written = next;
                shownFor = state;
                paint();
            }
            mark();
            host.querySelectorAll("[data-designer-param], [data-set]").forEach(el => { el.disabled = blocked; });
        }
        function changed(key) {
            const state = options.state(), control = find(`[data-designer-param="${key}"]`);
            if (control) {
                const cell = control.closest(".ss-k");
                if (cell) {
                    const text = fmt(key, readField(state.patch, key));
                    cell.querySelector("output").textContent = text;
                    control.setAttribute("aria-valuetext", text);
                }
            }
            written = markup(state);
            mark();
            schedulePaint();
            options.onChange?.();
        }
        function commit(control) {
            const field = FIELDS.get(control.dataset.designerParam), state = options.state();
            if (!field || !state) return;
            const value = field.type !== "select" ? Number(control.value)
                : typeof field.options[0] === "number" ? Number(control.value) : control.value;
            if (readField(state.patch, field.key) === value) return;
            writeField(state.patch, field.key, value);
            changed(field.key);
        }

        const listen = (type, handler) => host.addEventListener(type, handler, { signal });
        for (const type of ["input", "change"]) listen(type, event => {
            const control = event.target.closest("[data-designer-param]");
            if (control) commit(control);
        });
        listen("click", event => {
            const set = event.target.closest("[data-set]");
            if (set) {
                const [key, value] = set.dataset.set.split(":"), control = find(`[data-designer-param="${key}"]`);
                if (!control) return;
                // A wave key also leaves the pulse width, which would hide the wave.
                if (key === "wave" && options.state().patch.pulseWidth > 0) {
                    const width = find('[data-designer-param="pulseWidth"]');
                    width.value = "0";
                    width.dispatchEvent(new Event("input", { bubbles: true }));
                    options.sync?.();
                }
                control.value = value;
                control.dispatchEvent(new Event("input", { bubbles: true }));
                return;
            }
            const tab = event.target.closest("[data-fm-op]");
            if (!tab) return;
            op = Number(tab.dataset.fmOp);
            host.querySelectorAll("[data-fm-op]").forEach(el => el.setAttribute("aria-pressed", String(el === tab)));
            host.querySelectorAll("[data-op]").forEach(el => { el.hidden = Number(el.dataset.op) !== op; });
            written = markup(options.state());
        });
        // The points of the filter and envelope pictures set the same inputs the dials do.
        const input = key => find(`[data-designer-param="${key}"]`);
        curves.dragOn(host, "[data-drag]", (glass, x, y) => {
            if (options.blocked?.()) return null;
            const kind = glass.dataset.drag;
            if (kind === "cutoff") {
                const q = FIELDS.get("filterQ");
                return (px, py) => {
                    curves.setInput(input("cutoff"), curves.cutoffAt(px));
                    curves.setInput(input("filterQ"), q.min + (q.max - q.min) * Math.pow(1 - py, 2));
                    options.sync?.();
                };
            }
            // The envelope point nearest to the strike.
            const marks = [...glass.querySelectorAll("[data-point]")];
            const near = marks.reduce((best, mark) => {
                const gap = Math.abs(parseFloat(mark.style.left) / 100 - x) + Math.abs(parseFloat(mark.style.top) / 100 - y) * 0.5;
                return gap < best.gap ? { gap, name: mark.dataset.point } : best;
            }, { gap: Infinity, name: "a" }).name;
            return (px, py) => {
                const p = options.state().patch, next = curves.adsrDrag(near, px, py, p.attack, p.decay, p.release);
                for (const [key, value] of Object.entries(next)) curves.setInput(input(key), value);
                options.sync?.();
            };
        }, null, signal);
        return {
            render,
            dispose() { life.abort(); }
        };
    }

    root.SynthStudioDesigner = {
        PREVIEW_ID,
        MAX_PATCHES,
        MAX_NAME,
        USER_ID,
        NORMALIZE_FIELDS: Object.keys(DEFAULT_PATCH),
        install,
        create,
        update,
        remove,
        userPatches,
        isUserPatch,
        describe,
        setPreview,
        live,
        normalize,
        compact,
        mutatePatch,
        randomPatch,
        dirty,
        createEditor
    };
})(typeof window !== "undefined" ? window : globalThis);
