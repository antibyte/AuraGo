(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SynthStudioModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    const PPQ = 480;
    const BAR = PPQ * 4;
    const MAX_TICK = 10_000_000;
    const MAX_BYTES = 5 * 1024 * 1024;
    const MAX_TRACKS = 16;
    const MAX_CLIPS_PER_TRACK = 256;
    const MAX_EVENTS = 50_000;
    const ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;
    const trackKeys = ['id', 'name', 'instrument', 'volume', 'pan', 'mute', 'solo', 'params', 'clips'];
    const clipKeys = ['id', 'name', 'start', 'length', 'notes', 'controllers'];
    const noteKeys = ['id', 'pitch', 'start', 'duration', 'velocity'];
    const controllerKeys = ['tick', 'type', 'value'];
    const paramKeysV2 = ['tone', 'resonance', 'drive', 'attack', 'release', 'chorus', 'phaser', 'reverb', 'delay'];
    const paramKeysV3 = ['tone', 'resonance', 'drive', 'attack', 'release', 'reverb', 'delay'];
    const presetKeys = ['drums-kit', 'gm-drums'];
    const automationParametersV2 = ['tone', 'reverb'];
    const automationParametersV3 = ['tone', 'resonance', 'drive', 'reverb', 'delay'];
    const masterKeys = ['volume', 'low', 'mid', 'high', 'threshold', 'ratio', 'knee', 'attack', 'release', 'width', 'plateSize', 'plateDecay', 'echoTime', 'echoFeedback', 'echoSync'];
    const MAX_INSERTS = 4;
    const ECHO_DIVISIONS = ['off', '1/4', '1/8', '1/8T', '1/16', '1/16T'];
    const SCALES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic_minor', 'pentatonic_minor', 'hirajoshi'];

    // The effect rack schema. The audio implementation lives in
    // synth-studio-fx.js; this table is the single source of truth for
    // validation, for the default chain and for the rack UI.
    const FX_TYPES = [
        { id: 'chorus', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.3 },
            { key: 'rate', min: 0.05, max: 8, step: 0.01, def: 0.7 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'feedback', min: 0, max: 0.9, step: 0.01, def: 0 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.3 }
        ] },
        { id: 'phaser', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.3 },
            { key: 'rate', min: 0.05, max: 8, step: 0.01, def: 0.42 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.5 },
            { key: 'feedback', min: 0, max: 0.9, step: 0.01, def: 0.35 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.35 }
        ] },
        { id: 'tremolo', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.4 },
            { key: 'rate', min: 0.2, max: 20, step: 0.05, def: 4.5 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.6 }
        ] },
        { id: 'flanger', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.3 },
            { key: 'rate', min: 0.02, max: 8, step: 0.01, def: 0.3 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.4 },
            { key: 'feedback', min: 0, max: 0.95, step: 0.01, def: 0.4 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.5 }
        ] },
        { id: 'rotary', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.4 },
            { key: 'rate', min: 0.2, max: 12, step: 0.05, def: 1.6 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.55 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.45 }
        ] },
        { id: 'bitcrush', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.5 },
            { key: 'bits', min: 2, max: 16, step: 1, def: 6 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.35 }
        ] },
        { id: 'softclip', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.6 },
            { key: 'drive', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.6 }
        ] },
        { id: 'eq3', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 1 },
            { key: 'low', min: -18, max: 18, step: 0.5, def: 0 },
            { key: 'mid', min: -18, max: 18, step: 0.5, def: 0 },
            { key: 'high', min: -18, max: 18, step: 0.5, def: 0 },
            { key: 'freq', min: 200, max: 4000, step: 10, def: 1000 }
        ] },
        { id: 'width', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 1 },
            { key: 'amount', min: 0, max: 2, step: 0.01, def: 1 }
        ] },
        { id: 'cabinet', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.6 },
            { key: 'model', min: 0, max: 3, step: 1, def: 0 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.5 }
        ] },
        { id: 'delay', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.3 },
            { key: 'time', min: 0.01, max: 1.5, step: 0.005, def: 0.24 },
            { key: 'feedback', min: 0, max: 0.9, step: 0.01, def: 0.25 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.45 }
        ] },
        { id: 'reverb', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.25 },
            { key: 'size', min: 0, max: 1, step: 0.01, def: 0.5 },
            { key: 'decay', min: 0, max: 1, step: 0.01, def: 0.6 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.5 }
        ] },
        { id: 'tape', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'rate', min: 0.1, max: 8, step: 0.01, def: 0.6 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.4 },
            { key: 'drive', min: 0, max: 1, step: 0.01, def: 0.25 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.4 }
        ] },
        { id: 'autopan', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.5 },
            { key: 'rate', min: 0.05, max: 12, step: 0.01, def: 0.8 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.7 }
        ] },
        { id: 'ringmod', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'freq', min: 20, max: 4000, step: 1, def: 440 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.6 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.5 }
        ] },
        { id: 'shimmer', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'size', min: 0, max: 1, step: 0.01, def: 0.7 },
            { key: 'decay', min: 0, max: 1, step: 0.01, def: 0.75 },
            { key: 'shimmer', min: 0, max: 1, step: 0.01, def: 0.55 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.65 }
        ] },
        { id: 'pingpong', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.35 },
            { key: 'time', min: 0.04, max: 1.2, step: 0.005, def: 0.28 },
            { key: 'feedback', min: 0, max: 0.88, step: 0.01, def: 0.42 },
            { key: 'spread', min: 0, max: 1, step: 0.01, def: 0.85 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.55 }
        ] },
        { id: 'wavefold', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.55 },
            { key: 'drive', min: 0, max: 1, step: 0.01, def: 0.45 },
            { key: 'symmetry', min: 0, max: 1, step: 0.01, def: 0.5 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.65 }
        ] },
        { id: 'formant', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.7 },
            { key: 'vowel', min: 0, max: 1, step: 0.01, def: 0.25 },
            { key: 'resonance', min: 0, max: 1, step: 0.01, def: 0.55 },
            { key: 'rate', min: 0.05, max: 8, step: 0.01, def: 0.6 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.3 }
        ] },
        { id: 'resonator', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.45 },
            { key: 'freq', min: 40, max: 1000, step: 1, def: 220 },
            { key: 'feedback', min: 0, max: 0.92, step: 0.01, def: 0.72 },
            { key: 'tone', min: 0, max: 1, step: 0.01, def: 0.55 }
        ] },
        { id: 'autofilter', params: [
            { key: 'mix', min: 0, max: 1, step: 0.01, def: 0.75 },
            { key: 'rate', min: 0.08, max: 16, step: 0.02, def: 1.8 },
            { key: 'depth', min: 0, max: 1, step: 0.01, def: 0.65 },
            { key: 'freq', min: 120, max: 6000, step: 10, def: 900 },
            { key: 'resonance', min: 0, max: 1, step: 0.01, def: 0.5 }
        ] }
    ];
    const FX_BY_ID = new Map(FX_TYPES.map(type => [type.id, type]));
    const MASTER_DEFAULTS = {
        volume: 0.78, low: 0, mid: 0, high: 0, threshold: -8, ratio: 10,
        knee: 8, attack: 0.003, release: 0.18, width: 1,
        plateSize: 0.5, plateDecay: 0.65, echoTime: 0.375, echoFeedback: 0.28, echoSync: '1/8'
    };

    function error(code, message) {
        const result = new Error(message);
        result.code = code;
        return result;
    }

    function utf8ByteLength(value) {
        const Encoder = root.TextEncoder || (typeof TextEncoder === 'function' ? TextEncoder : null);
        if (Encoder) return new Encoder().encode(value).byteLength;
        let bytes = 0;
        for (const character of value) {
            const code = character.codePointAt(0);
            bytes += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
        }
        return bytes;
    }

    function randomId(prefix) {
        const cryptoApi = root.crypto;
        const random = cryptoApi && typeof cryptoApi.randomUUID === 'function'
            ? cryptoApi.randomUUID()
            : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
        return `${prefix}-${random}`;
    }

    function plainObject(value, label, allowedKeys) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            throw error('E_PROJECT_TYPE', `${label} must be an object.`);
        }
        const proto = Object.getPrototypeOf(value);
        const constructor = proto && Object.getOwnPropertyDescriptor(proto, 'constructor');
        const isPlainPrototype = proto === null || (Object.getPrototypeOf(proto) === null && constructor && typeof constructor.value === 'function' && constructor.value.name === 'Object');
        if (!isPlainPrototype) {
            throw error('E_PROJECT_TYPE', `${label} must be a plain JSON object.`);
        }
        for (const key of Reflect.ownKeys(value)) {
            if (typeof key !== 'string' || !allowedKeys.includes(key)) {
                throw error('E_PROJECT_FIELD_UNKNOWN', `${label} contains unsupported field ${String(key)}.`);
            }
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
                throw error('E_PROJECT_TYPE', `${label}.${key} must be a JSON value.`);
            }
        }
        return value;
    }

    function required(object, key, label) {
        if (!Object.prototype.hasOwnProperty.call(object, key)) {
            throw error('E_PROJECT_FIELD_MISSING', `${label}.${key} is required.`);
        }
        return object[key];
    }

    function text(value, label, max = 96) {
        if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) {
            throw error('E_PROJECT_TEXT', `${label} must be a non-empty string of at most ${max} characters.`);
        }
        return value.trim();
    }

    function id(value, label, ids) {
        if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
            throw error('E_PROJECT_ID', `${label} must use only letters, numbers, underscores, and hyphens.`);
        }
        if (ids.has(value)) throw error('E_PROJECT_ID_DUPLICATE', `${label} duplicates ID ${value}.`);
        ids.add(value);
        return value;
    }

    function number(value, label, min, max, integer = false) {
        if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
            throw error(integer ? 'E_PROJECT_TICK' : 'E_PROJECT_NUMBER', `${label} must be ${integer ? 'an integer' : 'a finite number'} from ${min} to ${max}.`);
        }
        return value;
    }

    function bool(value, label) {
        if (typeof value !== 'boolean') throw error('E_PROJECT_TYPE', `${label} must be true or false.`);
        return value;
    }

    function list(value, label, max) {
        if (!Array.isArray(value) || value.length > max) {
            throw error('E_PROJECT_LIMIT', `${label} must be an array with at most ${max} items.`);
        }
        if (Reflect.ownKeys(value).length !== value.length + 1) {
            throw error('E_PROJECT_TYPE', `${label} must be a dense JSON array.`);
        }
        for (let index = 0; index < value.length; index++) {
            const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
            if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
                throw error('E_PROJECT_TYPE', `${label} must be a dense JSON array.`);
            }
        }
        return value;
    }

    function instrumentIds() {
        const catalog = root.SynthStudioPresets;
        if (!catalog || !Array.isArray(catalog.presets) || !Array.isArray(catalog.gm)) return new Set();
        const known = new Set(presetKeys);
        for (const preset of catalog.presets.concat(catalog.gm)) {
            if (preset && typeof preset.id === 'string' && ID_PATTERN.test(preset.id)) known.add(preset.id);
        }
        return known;
    }

    // Programmable synths are browser-local, so a project saved in one browser
    // may reference a patch another browser does not hold. The id itself is
    // the validated contract: any well-formed `user-*` id is accepted, the
    // voice engine falls back to a plain wave for a missing patch, and the
    // sound panel offers to design it again.
    const USER_INSTRUMENT = /^user-[A-Za-z0-9_-]{1,95}$/;

    function assertInstrument(value, version = 3) {
        if (value === 'audio' && version >= 4) return value;
        if (typeof value !== 'string' || !ID_PATTERN.test(value)
            || !(USER_INSTRUMENT.test(value) || instrumentIds().has(value))) {
            throw error('E_PROJECT_INSTRUMENT', `Unknown Synth Studio instrument: ${String(value)}.`);
        }
        return value;
    }

    function isDrumInstrument(value) {
        if (value === 'drums-kit' || value === 'gm-drums') return true;
        const catalog = root.SynthStudioPresets;
        const preset = catalog && typeof catalog.get === 'function'
            ? catalog.get(value)
            : catalog && Array.isArray(catalog.presets) ? catalog.presets.find(item => item && item.id === value) : null;
        return !!preset && preset.category === 'drums';
    }

    // Per-kind limits of the file a v4 audio clip carries (base64-decoded bytes) and of its span.
    // rb338 spans ticks, tracker spans order positions, sid spans milliseconds of one subtune.
    const AUDIO_CLIP_KINDS = Object.freeze({
        rb338: Object.freeze({ bytes: 512 * 1024, label: '512 KiB', maxEnd: MAX_TICK }),
        tracker: Object.freeze({ bytes: 1024 * 1024, label: '1 MiB', maxEnd: 128 }),
        sid: Object.freeze({ bytes: 128 * 1024, label: '128 KiB', maxEnd: 900000 })
    });

    // A v4 audio clip carries the RB-338 song, the Tracker module or the PSID/RSID file that renders its
    // PCM at runtime. SID clips carry a subtune (0..255) and no mode; the other kinds carry a mode and no subtune.
    function normalizedAudio(source) {
        const audio = plainObject(source, 'clip.audio', ['kind', 'song', 'mode', 'subtune', 'start', 'end', 'frames']);
        const kind = required(audio, 'kind', 'clip.audio');
        const limits = typeof kind === 'string' && Object.prototype.hasOwnProperty.call(AUDIO_CLIP_KINDS, kind) ? AUDIO_CLIP_KINDS[kind] : null;
        if (!limits) throw error('E_PROJECT_TYPE', 'clip.audio.kind must be rb338, tracker or sid.');
        const song = required(audio, 'song', 'clip.audio');
        if (typeof song !== 'string' || song.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(song)) {
            throw error('E_PROJECT_TYPE', 'clip.audio.song must be base64.');
        }
        const padding = song.endsWith('==') ? 2 : song.endsWith('=') ? 1 : 0;
        if (song.length / 4 * 3 - padding > limits.bytes) throw error('E_PROJECT_SIZE', `clip.audio.song exceeds ${limits.label}.`);
        let mode = null;
        let subtune = null;
        if (kind === 'sid') {
            if (Object.prototype.hasOwnProperty.call(audio, 'mode')) throw error('E_PROJECT_FIELD_UNKNOWN', 'clip.audio contains unsupported field mode.');
            subtune = number(required(audio, 'subtune', 'clip.audio'), 'clip.audio.subtune', 0, 255, true);
        } else {
            if (Object.prototype.hasOwnProperty.call(audio, 'subtune')) throw error('E_PROJECT_FIELD_UNKNOWN', 'clip.audio contains unsupported field subtune.');
            mode = required(audio, 'mode', 'clip.audio');
            if (mode !== 'song' && mode !== 'pattern') throw error('E_PROJECT_TYPE', 'clip.audio.mode must be song or pattern.');
        }
        const start = number(required(audio, 'start', 'clip.audio'), 'clip.audio.start', 0, MAX_TICK, true);
        const end = number(required(audio, 'end', 'clip.audio'), 'clip.audio.end', 0, MAX_TICK, true);
        if (end <= start) throw error('E_PROJECT_TICK', 'clip.audio.end must be after clip.audio.start.');
        if (end > limits.maxEnd) throw error('E_PROJECT_TICK', `clip.audio.end of a ${kind} clip must be at most ${limits.maxEnd}.`);
        const frames = number(required(audio, 'frames', 'clip.audio'), 'clip.audio.frames', 1, 2147483647, true);
        return kind === 'sid' ? { kind, song, subtune, start, end, frames } : { kind, song, mode, start, end, frames };
    }

    function normalizedClip(source, ids, totals, allowAudio = true) {
        const clip = plainObject(source, 'clip', allowAudio ? [...clipKeys, 'audio'] : clipKeys);
        const result = {
            id: id(required(clip, 'id', 'clip'), 'clip.id', ids),
            name: text(required(clip, 'name', 'clip'), 'clip.name'),
            start: number(required(clip, 'start', 'clip'), 'clip.start', 0, MAX_TICK, true),
            length: number(required(clip, 'length', 'clip'), 'clip.length', 1, MAX_TICK, true),
            notes: [],
            controllers: []
        };
        if (clip.audio !== undefined) result.audio = normalizedAudio(clip.audio);
        if (result.start + result.length > MAX_TICK) throw error('E_PROJECT_TICK', 'clip.start + clip.length exceeds the timeline limit.');

        const notes = list(required(clip, 'notes', 'clip'), 'clip.notes', MAX_EVENTS);
        totals.events += notes.length;
        if (totals.events > MAX_EVENTS) throw error('E_PROJECT_LIMIT', `A project may contain at most ${MAX_EVENTS} notes and controllers.`);
        result.notes = notes.map(sourceNote => {
            const note = plainObject(sourceNote, 'note', noteKeys);
            const normalized = {
                id: id(required(note, 'id', 'note'), 'note.id', ids),
                pitch: number(required(note, 'pitch', 'note'), 'note.pitch', 0, 127, true),
                start: number(required(note, 'start', 'note'), 'note.start', 0, MAX_TICK, true),
                duration: number(required(note, 'duration', 'note'), 'note.duration', 1, MAX_TICK, true),
                velocity: number(required(note, 'velocity', 'note'), 'note.velocity', 0, 1)
            };
            if (normalized.start + normalized.duration > MAX_TICK) throw error('E_PROJECT_TICK', 'note.start + note.duration exceeds the timeline limit.');
            if (normalized.start >= result.length || normalized.start + normalized.duration > result.length) {
                throw error('E_PROJECT_TICK', 'Notes must start and end within their clip.');
            }
            return normalized;
        });
        if (result.audio && result.notes.length) throw error('E_PROJECT_TYPE', 'An audio clip cannot contain notes.');

        const controllers = list(required(clip, 'controllers', 'clip'), 'clip.controllers', MAX_EVENTS);
        totals.events += controllers.length;
        if (totals.events > MAX_EVENTS) throw error('E_PROJECT_LIMIT', `A project may contain at most ${MAX_EVENTS} notes and controllers.`);
        result.controllers = controllers.map(sourceController => {
            const controller = plainObject(sourceController, 'controller', controllerKeys);
            const type = required(controller, 'type', 'controller');
            if (!['sustain', 'bend', 'modulation'].includes(type)) {
                throw error('E_PROJECT_CONTROLLER', `Unsupported controller type: ${String(type)}.`);
            }
            const min = type === 'bend' ? -1 : 0;
            return {
                tick: number(required(controller, 'tick', 'controller'), 'controller.tick', 0, result.length - 1, true),
                type,
                value: number(required(controller, 'value', 'controller'), 'controller.value', min, 1)
            };
        });
        if (result.audio && result.controllers.length) throw error('E_PROJECT_TYPE', 'An audio clip cannot contain controllers.');
        return result;
    }

    function optionalParam(params, key, min, max, fallback = 0) {
        if (!Object.prototype.hasOwnProperty.call(params, key)) return fallback;
        return number(params[key], `track.params.${key}`, min, max);
    }

    function insertSpec(type, overrides = {}) {
        const definition = FX_BY_ID.get(type);
        if (!definition) throw error('E_PROJECT_FX', `Unsupported effect insert: ${String(type)}.`);
        const spec = { type: definition.id };
        for (const param of definition.params) {
            const value = Object.prototype.hasOwnProperty.call(overrides, param.key) ? overrides[param.key] : param.def;
            spec[param.key] = number(value, `track.fx.insert.${param.key}`, param.min, param.max);
        }
        return spec;
    }

    function normalizedInsert(source) {
        if (!source || typeof source !== 'object' || Array.isArray(source)) throw error('E_PROJECT_TYPE', 'An effect insert must be an object.');
        const definition = typeof source.type === 'string' ? FX_BY_ID.get(source.type) : null;
        if (!definition) throw error('E_PROJECT_FX', `Unsupported effect insert: ${String(source.type)}.`);
        const insert = plainObject(source, 'track.fx.insert', ['type', ...definition.params.map(param => param.key)]);
        const result = { type: definition.id };
        for (const param of definition.params) {
            result[param.key] = number(required(insert, param.key, 'track.fx.insert'), `track.fx.insert.${param.key}`, param.min, param.max);
        }
        return result;
    }

    function normalizedFx(source) {
        const fx = plainObject(source, 'track.fx', ['inserts']);
        const inserts = list(required(fx, 'inserts', 'track.fx'), 'track.fx.inserts', MAX_INSERTS);
        return { inserts: inserts.map(normalizedInsert) };
    }

    function normalizedMaster(source) {
        const master = plainObject(source, 'project.master', masterKeys);
        const echoSync = required(master, 'echoSync', 'project.master');
        if (typeof echoSync !== 'string' || !ECHO_DIVISIONS.includes(echoSync)) throw error('E_PROJECT_TYPE', 'Unsupported echo sync division.');
        return {
            volume: number(required(master, 'volume', 'project.master'), 'project.master.volume', 0, 1.5),
            low: number(required(master, 'low', 'project.master'), 'project.master.low', -18, 18),
            mid: number(required(master, 'mid', 'project.master'), 'project.master.mid', -18, 18),
            high: number(required(master, 'high', 'project.master'), 'project.master.high', -18, 18),
            threshold: number(required(master, 'threshold', 'project.master'), 'project.master.threshold', -60, 0),
            ratio: number(required(master, 'ratio', 'project.master'), 'project.master.ratio', 1, 20),
            knee: number(required(master, 'knee', 'project.master'), 'project.master.knee', 0, 40),
            attack: number(required(master, 'attack', 'project.master'), 'project.master.attack', 0, 1),
            release: number(required(master, 'release', 'project.master'), 'project.master.release', 0, 1),
            width: number(required(master, 'width', 'project.master'), 'project.master.width', 0, 2),
            plateSize: number(required(master, 'plateSize', 'project.master'), 'project.master.plateSize', 0, 1),
            plateDecay: number(required(master, 'plateDecay', 'project.master'), 'project.master.plateDecay', 0, 1),
            echoTime: number(required(master, 'echoTime', 'project.master'), 'project.master.echoTime', 0.01, 2),
            echoFeedback: number(required(master, 'echoFeedback', 'project.master'), 'project.master.echoFeedback', 0, 0.85),
            echoSync
        };
    }

    function presetPatchFor(instrument) {
        const catalog = root.SynthStudioPresets;
        const preset = catalog && typeof catalog.get === 'function' ? catalog.get(instrument) : null;
        return (preset && preset.patch) || {};
    }

    function defaultParamsFor(instrument) {
        const fx = presetPatchFor(instrument).fx || {};
        return {
            tone: typeof fx.tone === 'number' ? fx.tone : 0.5,
            resonance: typeof fx.resonance === 'number' ? fx.resonance : 0,
            drive: typeof fx.drive === 'number' ? fx.drive : 0,
            attack: typeof fx.attack === 'number' ? fx.attack : 0.01,
            release: typeof fx.release === 'number' ? fx.release : 0.3,
            reverb: typeof fx.reverb === 'number' ? fx.reverb : 0,
            delay: typeof fx.delay === 'number' ? fx.delay : 0
        };
    }

    // A preset may ship a starter insert chain. The legacy `chorus`/`phaser`
    // mixer values become the first inserts of the chain.
    function defaultInsertsFor(instrument) {
        const fx = presetPatchFor(instrument).fx || {};
        const inserts = [];
        if (Array.isArray(fx.inserts)) {
            for (const entry of fx.inserts) {
                if (!entry || typeof entry.type !== 'string') continue;
                const { type, ...overrides } = entry;
                inserts.push(insertSpec(type, overrides));
                if (inserts.length >= MAX_INSERTS) break;
            }
        }
        if (typeof fx.chorus === 'number' && fx.chorus > 0) inserts.push(insertSpec('chorus', { mix: fx.chorus }));
        if (typeof fx.phaser === 'number' && fx.phaser > 0) inserts.push(insertSpec('phaser', { mix: fx.phaser }));
        return inserts.slice(0, MAX_INSERTS);
    }

    function validate(value) {
        let source = value;
        if (typeof source === 'string') {
            if (source.length > MAX_BYTES) throw error('E_PROJECT_SIZE', 'Project JSON exceeds the 5 MiB limit.');
            if (utf8ByteLength(source) > MAX_BYTES) throw error('E_PROJECT_SIZE', 'Project JSON exceeds the 5 MiB limit.');
            try { source = JSON.parse(source); }
            catch (_) { throw error('E_PROJECT_JSON', 'Project file is not valid JSON.'); }
        }
        const project = plainObject(source, 'project', ['version', 'name', 'tempo', 'ppq', 'beatsPerBar', 'loop', 'tracks', 'harmony', 'scenes', 'master']);
        const version = required(project, 'version', 'project');
        if (![1, 2, 3, 4].includes(version)) throw error('E_PROJECT_VERSION', 'Only Synth Studio project versions 1, 2, 3 and 4 are supported.');
        if (version === 1 && ('harmony' in project || 'scenes' in project)) throw error('E_PROJECT_FIELD_UNKNOWN', 'Version 1 does not support harmony or scenes.');
        if (version < 3 && 'master' in project) throw error('E_PROJECT_FIELD_UNKNOWN', 'The master strip requires project version 3.');
        const result = {
            version,
            name: text(required(project, 'name', 'project'), 'project.name'),
            tempo: number(required(project, 'tempo', 'project'), 'project.tempo', 40, 240),
            ppq: number(required(project, 'ppq', 'project'), 'project.ppq', PPQ, PPQ, true),
            beatsPerBar: number(required(project, 'beatsPerBar', 'project'), 'project.beatsPerBar', 4, 4, true),
            loop: null,
            tracks: []
        };
        const loop = plainObject(required(project, 'loop', 'project'), 'project.loop', ['enabled', 'start', 'end']);
        result.loop = {
            enabled: bool(required(loop, 'enabled', 'project.loop'), 'project.loop.enabled'),
            start: number(required(loop, 'start', 'project.loop'), 'project.loop.start', 0, MAX_TICK, true),
            end: number(required(loop, 'end', 'project.loop'), 'project.loop.end', 0, MAX_TICK, true)
        };
        if (result.loop.enabled && result.loop.end <= result.loop.start) {
            throw error('E_PROJECT_LOOP', 'An enabled loop must end after it starts.');
        }
        const tracks = list(required(project, 'tracks', 'project'), 'project.tracks', MAX_TRACKS);
        const ids = new Set();
        const totals = { events: 0 };
        if (version >= 2) {
            const h = plainObject(required(project, 'harmony', 'project'), 'harmony', ['root','scale','snap']);
            if (!SCALES.includes(h.scale)) throw error('E_PROJECT_TYPE', 'Invalid scale.');
            result.harmony = {root:number(h.root,'harmony.root',0,11,true),scale:h.scale,snap:bool(h.snap,'harmony.snap')};
            result.scenes = list(required(project,'scenes','project'),'scenes',8).map(s => {
                plainObject(s,'scene',['id','name','start','end']);
                const start=number(s.start,'scene.start',0,MAX_TICK,true),end=number(s.end,'scene.end',1,MAX_TICK,true);
                if (start % BAR || end % BAR || end <= start) throw error('E_PROJECT_TICK','Scenes require complete bars.');
                return {id:id(s.id,'scene.id',ids),name:text(s.name,'scene.name'),start,end};
            });
        }
        if (version >= 3) result.master = normalizedMaster(required(project, 'master', 'project'));
        result.tracks = tracks.map(sourceTrack => {
            const trackKeysV = version >= 3 ? [...trackKeys,'automation','fx'] : version === 2 ? [...trackKeys,'automation'] : trackKeys;
            const track = plainObject(sourceTrack, 'track', trackKeysV);
            const params = plainObject(required(track, 'params', 'track'), 'track.params', version >= 3 ? paramKeysV3 : paramKeysV2);
            const clips = list(required(track, 'clips', 'track'), 'track.clips', MAX_CLIPS_PER_TRACK);
            return {
                id: id(required(track, 'id', 'track'), 'track.id', ids),
                name: text(required(track, 'name', 'track'), 'track.name'),
                instrument: assertInstrument(required(track, 'instrument', 'track'), version),
                volume: number(required(track, 'volume', 'track'), 'track.volume', 0, 1),
                pan: number(required(track, 'pan', 'track'), 'track.pan', -1, 1),
                mute: bool(required(track, 'mute', 'track'), 'track.mute'),
                solo: bool(required(track, 'solo', 'track'), 'track.solo'),
                params: {
                    tone: number(required(params, 'tone', 'track.params'), 'track.params.tone', 0, 1),
                    resonance: optionalParam(params, 'resonance', 0, 1, 0),
                    drive: optionalParam(params, 'drive', 0, 1, 0),
                    attack: number(required(params, 'attack', 'track.params'), 'track.params.attack', 0, 10),
                    release: number(required(params, 'release', 'track.params'), 'track.params.release', 0, 30),
                    reverb: number(required(params, 'reverb', 'track.params'), 'track.params.reverb', 0, 1),
                    delay: number(required(params, 'delay', 'track.params'), 'track.params.delay', 0, 1),
                    ...(version < 3 ? {
                        chorus: optionalParam(params, 'chorus', 0, 1, 0),
                        phaser: optionalParam(params, 'phaser', 0, 1, 0)
                    } : {})
                },
                clips: clips.map(sourceClip => normalizedClip(sourceClip, ids, totals, version >= 4)),
                ...(version >= 2 ? {automation: normalizedAutomation(required(track,'automation','track'),totals,version)} : {}),
                ...(version >= 3 ? {fx: normalizedFx(required(track,'fx','track'))} : {})
            };
        });
        for (const track of result.tracks) {
            for (const clip of track.clips) {
                if ((track.instrument === 'audio') !== !!clip.audio) {
                    throw error('E_PROJECT_TYPE', 'Audio tracks hold only audio clips, and audio clips live only on audio tracks.');
                }
            }
        }
        const drumTracks = result.tracks.filter(track => isDrumInstrument(track.instrument)).length;
        if (drumTracks > 1 || result.tracks.length - drumTracks > 15) {
            throw error('E_PROJECT_LIMIT', 'A project supports up to 15 melodic tracks and one drum rack.');
        }
        const serialized = JSON.stringify(result);
        if (serialized.length > MAX_BYTES || utf8ByteLength(serialized) > MAX_BYTES) {
            throw error('E_PROJECT_SIZE', 'Project JSON exceeds the 5 MiB limit.');
        }
        return result;
    }

    function normalizedAutomation(points, totals, version) {
        const allowed = version >= 3 ? automationParametersV3 : automationParametersV2;
        const safe=list(points,'track.automation',MAX_EVENTS), seen=new Set();
        totals.events+=safe.length;
        if(totals.events>MAX_EVENTS)throw error('E_PROJECT_LIMIT','Notes, controllers and automation exceed the event budget.');
        return safe.map(p=>{
            plainObject(p,'automation',['tick','parameter','value']);
            if(!allowed.includes(p.parameter))throw error('E_PROJECT_TYPE','Unsupported automation parameter.');
            const tick=number(p.tick,'automation.tick',0,MAX_TICK,true),key=tick+':'+p.parameter;
            if(seen.has(key))throw error('E_PROJECT_TYPE','Duplicate automation point.');seen.add(key);
            return {tick,parameter:p.parameter,value:number(p.value,'automation.value',0,1)};
        }).sort((a,b)=>a.tick-b.tick||a.parameter.localeCompare(b.parameter));
    }

    function upgrade(project) {
        let p=validate(project);
        if(p.version===1){p.version=2;p.harmony={root:0,scale:'major',snap:false};p.scenes=[];p.tracks.forEach(t=>t.automation=[]);}
        if(p.version===2){
            const tracks=p.tracks.map(t=>{
                const params={...t.params};
                const inserts=[];
                if(params.chorus>0)inserts.push(insertSpec('chorus',{mix:params.chorus}));
                if(params.phaser>0)inserts.push(insertSpec('phaser',{mix:params.phaser}));
                delete params.chorus;delete params.phaser;
                return {...t,params,fx:{inserts}};
            });
            p.version=3;p.master={...MASTER_DEFAULTS};p.tracks=tracks;
        }
        return validate(p);
    }

    function create(name = 'Untitled') {
        return {
            version: 3,
            harmony: {root:0,scale:'major',snap:false},
            scenes: [],
            master: {...MASTER_DEFAULTS},
            name: text(name || 'Untitled', 'project.name'),
            tempo: 120,
            ppq: PPQ,
            beatsPerBar: 4,
            loop: { enabled: false, start: 0, end: BAR * 4 },
            tracks: []
        };
    }

    function createClip(instrument, start = 0) {
        assertInstrument(instrument);
        return { id: randomId('clip'), name: 'Clip', start: number(start, 'clip.start', 0, MAX_TICK - BAR, true), length: BAR, notes: [], controllers: [] };
    }

    function addTrack(project, instrument) {
        validate(project);
        assertInstrument(instrument, instrument === 'audio' ? 4 : project.version);
        if (instrument === 'audio' && project.version < 3) throw error('E_PROJECT_VERSION', 'Audio tracks require project version 3 or later.');
        if (project.tracks.length >= MAX_TRACKS) throw error('E_PROJECT_LIMIT', `A project may contain at most ${MAX_TRACKS} tracks.`);
        const drums = project.tracks.filter(track => isDrumInstrument(track.instrument)).length;
        if (isDrumInstrument(instrument) ? drums >= 1 : project.tracks.length - drums >= 15) {
            throw error('E_PROJECT_LIMIT', 'A project supports up to 15 melodic tracks and one drum rack.');
        }
        const index = project.tracks.length + 1;
        const track = {
            id: randomId('track'),
            name: instrument === 'drums-kit' || instrument === 'gm-drums' ? `Drums ${index}` : `Track ${index}`,
            instrument,
            volume: 0.8,
            pan: 0,
            mute: false,
            solo: false,
            params: defaultParamsFor(instrument),
            ...(project.version >= 2 ? {automation:[]} : {}),
            ...(project.version >= 3 ? {fx:{inserts:defaultInsertsFor(instrument)}} : {}),
            clips: []
        };
        if (instrument === 'audio') project.version = 4;
        project.tracks.push(track);
        return track;
    }

    function cloneClip(clip, start = clip && clip.start || 0) {
        const safe = normalizedClip(clip, new Set(), { events: 0 });
        safe.id = randomId('clip');
        safe.start = number(start, 'clip.start', 0, MAX_TICK - safe.length, true);
        for (const note of safe.notes) note.id = randomId('note');
        return safe;
    }

    function clone(project) {
        return validate(project);
    }

    function events(clip) {
        const safe = normalizedClip(clip, new Set(), { events: 0 });
        const output = [];
        for (const note of safe.notes) {
            output.push({ tick: note.start, type: 'noteOn', pitch: note.pitch, velocity: note.velocity, noteId: note.id });
            output.push({ tick: note.start + note.duration, type: 'noteOff', pitch: note.pitch, velocity: 0, noteId: note.id });
        }
        for (const controller of safe.controllers) output.push({ tick: controller.tick, type: 'controller', controller: controller.type, value: controller.value });
        const order = { noteOff: 0, controller: 1, noteOn: 2 };
        return output.sort((a, b) => a.tick - b.tick || order[a.type] - order[b.type]);
    }

    function endTick(clip) {
        const safe = normalizedClip(clip, new Set(), { events: 0 });
        return safe.start + Math.max(safe.length, ...safe.notes.map(note => note.start + note.duration), ...safe.controllers.map(event => event.tick));
    }

    function presetFor(category, index) {
        const catalog = root.SynthStudioPresets;
        const presets = catalog && Array.isArray(catalog.presets) ? catalog.presets.filter(item => item && item.category === category) : [];
        return presets[index] || (catalog && Array.isArray(catalog.gm) ? catalog.gm[0] : null) || { id: 'gm-0' };
    }

    // Prefer a named instrument so the showcase keeps its character when the
    // library grows, but stay usable with a reduced catalogue.
    function instrumentFor(id, category, index) {
        const catalog = root.SynthStudioPresets;
        const known = catalog && typeof catalog.get === 'function' ? catalog.get(id) : null;
        return known ? id : presetFor(category, index).id;
    }

    function makePattern(id, name, category, instrument, notes, length = BAR) {
        return { id, name, category, instrument, clip: { id: `pattern-${id}`, name, start: 0, length, notes: notes.map((note, i) => ({ id: `${id}-n${i + 1}`, pitch: note[0], start: note[1], duration: note[2], velocity: note[3] })), controllers: [] } };
    }

    const patterns = (() => {
        const drumA = [
            [36, 0, 120, 0.92], [42, 0, 60, 0.42], [38, 480, 120, 0.82], [42, 480, 60, 0.42],
            [36, 960, 120, 0.88], [42, 960, 60, 0.42], [38, 1440, 120, 0.82], [42, 1440, 60, 0.42]
        ];
        const drumB = [
            [36, 0, 120, 0.9], [46, 240, 60, 0.5], [38, 480, 120, 0.82], [42, 720, 60, 0.45],
            [36, 960, 120, 0.9], [46, 1200, 60, 0.5], [38, 1440, 120, 0.82], [42, 1680, 60, 0.45]
        ];
        const drumHats = [
            [42, 0, 60, 0.44], [42, 240, 60, 0.5], [42, 480, 60, 0.44], [42, 720, 60, 0.5],
            [42, 960, 60, 0.44], [42, 1200, 60, 0.5], [42, 1440, 60, 0.44], [42, 1680, 60, 0.52]
        ];
        const drumFill = [
            [38, 0, 60, 0.58], [38, 240, 60, 0.64], [38, 480, 60, 0.7], [38, 720, 60, 0.76],
            [38, 960, 60, 0.82], [38, 1140, 60, 0.88], [38, 1200, 60, 0.92], [47, 1680, 120, 0.9], [51, 1740, 180, 0.82]
        ];
        const specs = [
            makePattern('drums-rock', 'Rock beat', 'drums', 'drums-kit', drumA),
            makePattern('drums-offbeat', 'Offbeat groove', 'drums', 'drums-kit', drumB),
            makePattern('drums-hats', 'Hat pattern', 'drums', 'drums-kit', drumHats),
            makePattern('drums-fill', 'Snare fill', 'drums', 'drums-kit', drumFill),
            makePattern('bass-octaves', 'Octave bass', 'bass', presetFor('bass', 0).id, [[36, 0, 300, .82], [43, 480, 300, .62], [36, 960, 300, .82], [43, 1440, 300, .62]]),
            makePattern('bass-walk', 'Walking bass', 'bass', presetFor('bass', 1).id, [[36, 0, 180, .78], [38, 240, 180, .64], [41, 480, 180, .7], [43, 720, 180, .65], [36, 960, 180, .78], [43, 1200, 180, .65], [41, 1440, 180, .7], [38, 1680, 180, .64]]),
            makePattern('bass-pulse', 'Pulsing bass', 'bass', presetFor('bass', 0).id, [[36, 0, 150, .7], [36, 240, 150, .5], [36, 480, 150, .66], [36, 720, 150, .5], [36, 960, 150, .7], [36, 1200, 150, .5], [36, 1440, 150, .66], [36, 1680, 150, .5]]),
            makePattern('leads-steps', 'Stepped melody', 'leads', presetFor('leads', 0).id, [[72, 0, 220, .75], [76, 240, 220, .68], [79, 480, 420, .8], [76, 960, 220, .72], [74, 1200, 220, .66], [72, 1440, 420, .8]]),
            makePattern('leads-echo', 'Echo melody', 'leads', presetFor('leads', 1).id, [[67, 0, 180, .72], [74, 360, 180, .62], [79, 720, 300, .78], [74, 1200, 180, .62], [67, 1560, 180, .7]]),
            makePattern('lead-rise', 'Rising line', 'leads', presetFor('leads', 11).id, [[72, 0, 200, .58], [74, 240, 200, .64], [76, 480, 200, .68], [79, 720, 200, .72], [81, 960, 200, .76], [83, 1200, 200, .8], [84, 1440, 320, .84]]),
            makePattern('pads-open', 'Open chord', 'pads', presetFor('pads', 0).id, [[60, 0, BAR, .54], [64, 0, BAR, .46], [67, 0, BAR, .5], [72, 0, BAR, .42]]),
            makePattern('pads-rise', 'Rising chord', 'pads', presetFor('pads', 1).id, [[57, 0, BAR, .5], [60, 0, BAR, .44], [64, 0, BAR, .48], [69, 0, BAR, .4]]),
            makePattern('keys-chords', 'Chord rhythm', 'keys', presetFor('keys', 0).id, [[60, 0, 420, .76], [64, 0, 420, .66], [67, 0, 420, .7], [62, 960, 420, .72], [65, 960, 420, .64], [69, 960, 420, .68]]),
            makePattern('keys-arpeggio', 'Arpeggio', 'keys', presetFor('keys', 1).id, [[60, 0, 180, .72], [64, 240, 180, .62], [67, 480, 180, .68], [72, 720, 180, .76], [60, 960, 180, .72], [64, 1200, 180, .62], [67, 1440, 180, .68], [72, 1680, 180, .76]]),
            makePattern('keys-arp16', 'Fast arpeggio', 'keys', presetFor('keys', 1).id, [[60, 0, 110, .58], [64, 120, 110, .48], [67, 240, 110, .54], [72, 360, 110, .62], [76, 480, 110, .6], [72, 600, 110, .54], [67, 720, 110, .48], [64, 840, 110, .54], [60, 960, 110, .58], [64, 1080, 110, .48], [67, 1200, 110, .54], [72, 1320, 110, .62], [76, 1440, 110, .6], [72, 1560, 110, .54], [67, 1680, 110, .48], [64, 1800, 110, .54]])
        ];
        return specs;
    })();

    function patternById(id) {
        return patterns.find(pattern => pattern.id === id) || null;
    }

    // Composed showcase phrases: four-bar progressions in A minor at 112 BPM
    // (Am | F | C | G cycles, Dm-Em-F-E build on the dominant, an F-G-Em-Am
    // break and an F | G | Am | Am ending). Unlike the factory patterns, every
    // phrase follows the harmony bar by bar, so the demo is a song rather than
    // a one-bar loop. The phrases stay demo-local: the pattern library keeps
    // its concise factory vocabulary.
    function demoPhrases() {
        const phrase = (id, instrument, notes, barsCount = 4) => makePattern(id, `${id.charAt(0).toUpperCase()}${id.slice(1)}`.split('-').join(' '), 'demo', instrument, notes, BAR * barsCount);
        const d = 'drums-kit', chord = (base, pitches, velocity) => pitches.map((pitch, i) => [pitch, base, 1800, velocity[i]]);
        return [
            phrase('demo-drums-intro', d, [[42, 1440, 60, .2],
                [42, 1920, 60, .2], [42, 2160, 60, .26], [42, 2400, 60, .2], [42, 2640, 60, .26], [42, 2880, 60, .2], [42, 3120, 60, .26], [42, 3360, 60, .22], [42, 3600, 60, .3],
                [42, 3840, 60, .2], [42, 4080, 60, .26], [42, 4320, 60, .2], [42, 4560, 60, .26], [42, 4800, 60, .22], [42, 5040, 60, .26], [42, 5280, 60, .22], [42, 5520, 60, .3],
                [36, 3840, 120, .55], [36, 4800, 120, .5],
                [36, 5760, 120, .58], [38, 6240, 120, .4], [36, 6480, 120, .52],
                [42, 5760, 60, .2], [42, 6000, 60, .24], [42, 6240, 60, .2], [42, 6480, 60, .24], [42, 6720, 60, .2], [42, 6960, 60, .24], [42, 7200, 60, .2], [46, 7440, 60, .32]]),
            phrase('demo-drums-verse', d, [
                [36, 0, 120, .7], [36, 960, 120, .62], [38, 480, 120, .64], [38, 1440, 120, .66],
                [42, 0, 60, .24], [42, 240, 60, .32], [42, 480, 60, .24], [42, 720, 60, .32], [42, 960, 60, .26], [42, 1200, 60, .32], [42, 1440, 60, .24], [42, 1680, 60, .32],
                [36, 1920, 120, .7], [36, 2880, 120, .62], [38, 2400, 120, .64], [38, 3360, 120, .66], [38, 2160, 60, .14],
                [42, 1920, 60, .24], [42, 2160, 60, .32], [42, 2400, 60, .24], [42, 2640, 60, .32], [42, 2880, 60, .26], [42, 3120, 60, .32], [42, 3360, 60, .24], [42, 3600, 60, .32],
                [36, 3840, 120, .7], [36, 4560, 120, .5], [36, 4800, 120, .62], [38, 4320, 120, .64], [38, 5280, 120, .66],
                [42, 3840, 60, .24], [42, 4080, 60, .32], [42, 4320, 60, .24], [42, 4560, 60, .32], [42, 4800, 60, .26], [42, 5040, 60, .32], [42, 5280, 60, .24], [42, 5520, 60, .32],
                [36, 5760, 120, .72], [36, 6720, 120, .64], [38, 6000, 60, .14], [38, 6240, 120, .64], [38, 7200, 120, .56], [38, 7320, 60, .48], [38, 7440, 60, .54], [38, 7560, 60, .6],
                [42, 5760, 60, .24], [42, 6000, 60, .32], [42, 6240, 60, .24], [42, 6480, 60, .32], [42, 6720, 60, .26], [42, 6960, 60, .32]]),
            phrase('demo-drums-build', d, [
                [36, 0, 120, .72], [36, 960, 120, .64], [38, 480, 120, .68], [38, 1440, 120, .7],
                [42, 0, 60, .26], [42, 240, 60, .34], [42, 480, 60, .26], [42, 720, 60, .34], [42, 960, 60, .28], [42, 1200, 60, .34], [42, 1440, 60, .26], [42, 1680, 60, .34],
                [36, 1920, 120, .66], [36, 2400, 120, .58], [36, 2880, 120, .66], [36, 3360, 120, .6], [38, 2400, 120, .7], [38, 3360, 120, .72],
                [42, 1920, 60, .26], [42, 2160, 60, .34], [42, 2400, 60, .26], [42, 2640, 60, .34], [42, 2880, 60, .28], [42, 3120, 60, .34], [42, 3360, 60, .26], [42, 3600, 60, .34],
                [36, 3840, 120, .7], [36, 4320, 120, .62], [36, 4800, 120, .7], [36, 5280, 120, .64], [38, 4320, 120, .72], [38, 5280, 120, .74],
                [42, 3840, 60, .24], [42, 4320, 60, .24], [42, 4800, 60, .24], [42, 5280, 60, .24],
                [46, 4080, 60, .42], [46, 4560, 60, .42], [46, 5040, 60, .42], [46, 5520, 60, .42],
                [36, 5760, 120, .72], [36, 6240, 120, .66], [36, 6720, 120, .72], [36, 7200, 120, .68], [38, 6240, 120, .74], [46, 5760, 60, .44],
                [38, 6720, 100, .45], [38, 6840, 100, .5], [38, 6960, 100, .55], [38, 7080, 100, .6], [38, 7200, 100, .66], [38, 7320, 100, .72], [40, 7440, 100, .8], [40, 7560, 100, .88]]),
            phrase('demo-drums-chorus', d, [
                [49, 0, 480, .6], [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .76], [36, 1440, 120, .74], [38, 480, 120, .76], [38, 1440, 120, .78], [39, 480, 60, .32], [39, 1440, 60, .34],
                [46, 240, 60, .46], [46, 720, 60, .46], [46, 1200, 60, .46], [46, 1680, 60, .46],
                [36, 1920, 120, .76], [36, 2400, 120, .72], [36, 2880, 120, .76], [36, 3360, 120, .72], [38, 2400, 120, .76], [38, 3360, 120, .78], [38, 2160, 60, .16], [39, 2400, 60, .3],
                [46, 2160, 60, .44], [46, 2640, 60, .44], [46, 3120, 60, .44], [46, 3600, 60, .44],
                [42, 1920, 60, .2], [42, 2400, 60, .2], [42, 2880, 60, .2], [42, 3360, 60, .2],
                [36, 3840, 120, .78], [36, 4320, 120, .72], [36, 4800, 120, .78], [36, 5280, 120, .74], [38, 4320, 120, .78], [38, 5280, 120, .8], [39, 5280, 60, .34],
                [46, 4080, 60, .48], [46, 4560, 60, .48], [46, 5040, 60, .48],
                [36, 5760, 120, .76], [36, 6240, 120, .72], [36, 6720, 120, .76], [36, 7200, 120, .74], [38, 6240, 120, .76], [38, 7200, 120, .7],
                [43, 7320, 60, .5], [43, 7440, 60, .56], [38, 7560, 60, .64],
                [46, 6000, 60, .46], [46, 6480, 60, .46], [46, 6960, 60, .46]]),
            phrase('demo-drums-break', d, [
                [35, 0, 480, .5], ...Array.from({ length: 16 }, (_, i) => [42, i * 120, 50, i % 2 ? .16 : .12]),
                [35, 1920, 480, .5], [38, 2880, 60, .12], ...Array.from({ length: 8 }, (_, i) => [42, 1920 + i * 240, 60, i % 2 ? .16 : .12]),
                [36, 3840, 120, .48], [36, 4320, 120, .44], [36, 4800, 120, .48], [36, 5280, 120, .44], [39, 4320, 60, .36], [39, 5280, 60, .38],
                ...Array.from({ length: 8 }, (_, i) => [42, 3840 + i * 240, 60, i % 2 ? .18 : .14]),
                [36, 5760, 120, .55], [36, 6720, 120, .5],
                [38, 6720, 100, .28], [38, 6840, 100, .34], [38, 6960, 100, .4], [38, 7080, 100, .46], [38, 7200, 100, .54], [38, 7320, 100, .62], [40, 7440, 100, .74], [40, 7560, 100, .88]]),
            phrase('demo-drums-final', d, [
                [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .78], [36, 1440, 120, .76], [38, 480, 120, .78], [38, 1440, 120, .8], [39, 1440, 60, .34],
                [46, 240, 60, .48], [46, 720, 60, .48], [46, 1200, 60, .48], [42, 0, 60, .2], [42, 480, 60, .2], [42, 960, 60, .2],
                [36, 1920, 120, .8], [36, 2400, 120, .72], [36, 2880, 120, .8], [36, 3360, 120, .76], [38, 2400, 120, .78], [38, 3360, 120, .8], [38, 2160, 60, .18], [39, 3360, 60, .34],
                [46, 2160, 60, .48], [46, 2640, 60, .48], [46, 3120, 60, .48], [46, 3600, 60, .48],
                [49, 3840, 480, .52], [36, 3840, 120, .8], [36, 4320, 120, .74], [36, 4800, 120, .8], [36, 5280, 120, .76], [38, 4320, 120, .8], [38, 5280, 120, .82], [39, 5280, 60, .36],
                [46, 4080, 60, .5], [46, 4560, 60, .5], [46, 5040, 60, .5],
                [36, 5760, 120, .8], [49, 5760, 480, .7], [35, 6720, 480, .5], [42, 6720, 60, .14]]),
            phrase('demo-bass-intro', 'bass-sub', [[45, 0, 1800, .45], [45, 1920, 1800, .48], [45, 3840, 1800, .5], [43, 5760, 1440, .52], [45, 7200, 480, .5]]),
            phrase('demo-bass-verse', 'bass-sub', [
                [45, 0, 360, .68], [45, 720, 240, .52], [57, 1200, 240, .56], [45, 1440, 240, .5], [40, 1680, 240, .46],
                [41, 1920, 360, .66], [41, 2640, 240, .52], [53, 3120, 240, .55], [41, 3360, 240, .5], [43, 3600, 240, .48],
                [36, 3840, 360, .68], [36, 4560, 240, .52], [48, 5040, 240, .56], [36, 5280, 240, .5], [38, 5520, 240, .46],
                [43, 5760, 360, .7], [43, 6480, 240, .52], [55, 6960, 240, .58], [43, 7200, 240, .52], [44, 7440, 240, .48]]),
            phrase('demo-bass-build', 'bass-sub', [
                [38, 0, 220, .56], [38, 240, 220, .44], [38, 480, 220, .56], [50, 720, 220, .6], [38, 960, 220, .58], [38, 1200, 220, .44], [38, 1440, 220, .6], [50, 1680, 220, .62],
                [40, 1920, 220, .6], [40, 2160, 220, .48], [40, 2400, 220, .6], [52, 2640, 220, .64], [40, 2880, 220, .62], [40, 3120, 220, .48], [40, 3360, 220, .64], [52, 3600, 220, .66],
                [41, 3840, 220, .64], [41, 4080, 220, .52], [41, 4320, 220, .64], [53, 4560, 220, .68], [41, 4800, 220, .66], [41, 5040, 220, .52], [41, 5280, 220, .68], [53, 5520, 220, .7],
                [40, 5760, 220, .66], [40, 6000, 220, .52], [52, 6240, 220, .64], [40, 6480, 220, .7], [40, 6720, 220, .54], [40, 6960, 220, .72], [40, 7200, 220, .76], [40, 7440, 120, .74], [44, 7560, 120, .8]]),
            phrase('demo-bass-chorus', 'bass-sub', [
                [45, 0, 220, .72], [45, 240, 220, .5], [57, 480, 220, .64], [45, 720, 220, .5], [45, 960, 220, .68], [45, 1200, 220, .5], [57, 1440, 220, .62], [57, 1680, 220, .55],
                [41, 1920, 220, .7], [41, 2160, 220, .5], [53, 2400, 220, .62], [41, 2640, 220, .5], [41, 2880, 220, .68], [41, 3120, 220, .5], [53, 3360, 220, .6], [53, 3600, 220, .54],
                [36, 3840, 220, .7], [36, 4080, 220, .5], [48, 4320, 220, .62], [36, 4560, 220, .5], [36, 4800, 220, .66], [36, 5040, 220, .5], [48, 5280, 220, .6], [48, 5520, 220, .55],
                [43, 5760, 220, .72], [43, 6000, 220, .5], [55, 6240, 220, .64], [43, 6480, 220, .5], [43, 6720, 220, .68], [43, 6960, 220, .52],
                [55, 7200, 120, .58], [44, 7320, 120, .6], [45, 7440, 120, .68]]),
            phrase('demo-bass-break', 'bass-sub', [
                [41, 0, 1800, .42], [43, 1920, 1800, .44],
                [40, 3840, 220, .52], [40, 4080, 220, .44], [40, 4320, 220, .56], [40, 4560, 220, .44], [40, 4800, 220, .52], [40, 5040, 220, .44], [52, 5280, 220, .56], [40, 5520, 220, .48],
                [45, 5760, 220, .58], [45, 6000, 220, .48], [45, 6240, 220, .6], [45, 6480, 220, .48], [45, 6720, 220, .6], [45, 6960, 220, .52], [45, 7200, 220, .62], [45, 7440, 220, .56]]),
            phrase('demo-bass-final', 'bass-sub', [
                [41, 0, 220, .74], [41, 240, 220, .52], [53, 480, 220, .66], [41, 720, 220, .52], [41, 960, 220, .7], [41, 1200, 220, .52], [53, 1440, 220, .64], [53, 1680, 220, .58],
                [43, 1920, 220, .74], [43, 2160, 220, .52], [55, 2400, 220, .66], [43, 2640, 220, .52], [43, 2880, 220, .7], [43, 3120, 220, .52],
                [43, 3240, 120, .56], [55, 3360, 120, .58], [55, 3480, 120, .6], [44, 3600, 120, .62], [45, 3720, 120, .68],
                [45, 3840, 220, .76], [45, 4080, 220, .54], [57, 4320, 220, .68], [45, 4560, 220, .54], [45, 4800, 220, .72], [45, 5040, 220, .54], [57, 5280, 220, .66], [57, 5520, 220, .6],
                [45, 5760, 1900, .74]]),
            phrase('demo-lead-verse', 'lead-supersaw', [
                [76, 0, 240, .55], [74, 240, 240, .46], [72, 480, 480, .56], [69, 1440, 360, .47],
                [72, 1920, 240, .5], [74, 2160, 240, .48], [76, 2400, 720, .6],
                [79, 3840, 240, .52], [76, 4080, 240, .46], [74, 4320, 480, .56], [72, 4800, 480, .5], [71, 5280, 480, .52],
                [71, 5760, 720, .55], [74, 6480, 240, .46], [76, 6720, 720, .58]]),
            phrase('demo-lead-build', 'lead-supersaw', [
                [74, 0, 240, .5], [77, 240, 240, .52], [81, 480, 480, .6], [77, 1200, 240, .5], [74, 1440, 360, .48],
                [76, 1920, 240, .52], [79, 2160, 240, .54], [83, 2400, 480, .62], [79, 3120, 240, .52], [76, 3360, 360, .5],
                [77, 3840, 240, .55], [81, 4080, 240, .56], [84, 4320, 960, .66],
                [80, 5760, 360, .6], [83, 6120, 240, .58], [86, 6480, 720, .68], [76, 7200, 120, .56], [80, 7560, 120, .72]]),
            phrase('demo-lead-hook', 'lead-supersaw', [
                [81, 240, 720, .72], [79, 1200, 240, .55], [76, 1440, 300, .6], [74, 1800, 120, .52],
                [77, 2160, 720, .68], [72, 3120, 240, .52], [74, 3360, 300, .56], [76, 3720, 120, .54],
                [76, 3840, 240, .62], [79, 4080, 240, .58], [81, 4320, 480, .7], [84, 4800, 240, .66], [81, 5040, 240, .6], [79, 5280, 240, .58], [76, 5520, 240, .6],
                [74, 5760, 240, .56], [76, 6000, 240, .54], [79, 6240, 240, .58], [71, 6480, 720, .6], [76, 7200, 120, .56], [80, 7560, 120, .7]]),
            phrase('demo-lead-breath', 'lead-supersaw', [[76, 960, 720, .44], [74, 1680, 240, .4]], 1),
            phrase('demo-lead-final', 'lead-supersaw', [
                [77, 240, 720, .7], [76, 1200, 240, .54], [74, 1440, 300, .58], [76, 1800, 120, .56],
                [79, 2160, 720, .7], [76, 3120, 240, .55], [74, 3360, 300, .58], [76, 3600, 120, .56], [80, 3720, 120, .68],
                [81, 4080, 720, .74], [84, 4800, 240, .68], [81, 5040, 240, .62], [79, 5280, 240, .6], [76, 5520, 240, .62],
                [84, 5760, 720, .7], [81, 6480, 1200, .78]]),
            phrase('demo-pads-cycle', 'pad-warm', [
                ...chord(0, [57, 60, 64, 71], [.4, .34, .36, .3]), ...chord(1920, [53, 60, 64, 69], [.38, .33, .35, .3]),
                ...chord(3840, [55, 60, 64, 69], [.38, .33, .35, .31]), ...chord(5760, [55, 59, 62, 69], [.4, .34, .35, .31])]),
            phrase('demo-pads-chorus', 'pad-warm', [
                ...chord(0, [57, 60, 64, 71], [.46, .4, .42, .36]), ...chord(1920, [53, 60, 64, 69], [.44, .39, .41, .36]),
                ...chord(3840, [55, 60, 64, 69], [.44, .39, .41, .37]), ...chord(5760, [55, 59, 62, 69], [.46, .4, .41, .37])]),
            phrase('demo-pads-build', 'pad-warm', [
                ...chord(0, [57, 60, 62, 65], [.4, .35, .36, .34]), ...chord(1920, [55, 59, 62, 64], [.42, .36, .37, .35]),
                ...chord(3840, [53, 60, 64, 69], [.44, .38, .4, .38]), ...chord(5760, [56, 59, 64, 68], [.46, .4, .42, .4])]),
            phrase('demo-pads-break', 'pad-warm', [
                ...chord(0, [53, 60, 64, 69], [.38, .34, .36, .34]), ...chord(1920, [55, 59, 62, 69], [.38, .34, .35, .33]),
                ...chord(3840, [52, 55, 59, 64], [.38, .34, .36, .34]), ...chord(5760, [57, 60, 64, 71], [.4, .36, .38, .36])]),
            phrase('demo-pads-final', 'pad-warm', [
                ...chord(0, [53, 60, 64, 69], [.46, .4, .42, .4]), ...chord(1920, [55, 59, 62, 69], [.46, .4, .42, .4]),
                ...chord(3840, [57, 60, 64, 71], [.48, .42, .44, .42]), ...chord(5760, [60, 64, 69, 71], [.5, .44, .46, .44])]),
            phrase('demo-keys-intro', 'key-electric-piano', [
                [64, 0, 480, .44], [69, 480, 480, .38], [71, 960, 480, .46], [72, 1440, 480, .4],
                [65, 1920, 480, .42], [69, 2400, 480, .38], [72, 2880, 480, .44], [76, 3360, 480, .46],
                [64, 3840, 480, .42], [67, 4320, 480, .38], [72, 4800, 480, .44], [74, 5280, 480, .42],
                [62, 5760, 480, .42], [67, 6240, 480, .38], [71, 6720, 480, .44], [69, 7200, 480, .38]]),
            phrase('demo-keys-verse', 'key-electric-piano', [
                [60, 240, 240, .4], [64, 240, 240, .36], [69, 240, 240, .38], [60, 1200, 240, .42], [64, 1200, 240, .38], [69, 1200, 240, .4],
                [60, 2160, 240, .4], [65, 2160, 240, .36], [69, 2160, 240, .38], [60, 3120, 240, .42], [65, 3120, 240, .38], [69, 3120, 240, .4],
                [60, 4080, 240, .4], [64, 4080, 240, .36], [67, 4080, 240, .38], [60, 5040, 240, .42], [64, 5040, 240, .38], [67, 5040, 240, .4],
                [59, 6000, 240, .4], [62, 6000, 240, .36], [67, 6000, 240, .38], [59, 6960, 240, .42], [62, 6960, 240, .38], [67, 6960, 240, .4]]),
            phrase('demo-keys-build', 'key-electric-piano', [
                [57, 0, 200, .36], [62, 0, 200, .3], [65, 0, 200, .32], [57, 480, 200, .36], [62, 480, 200, .3], [65, 480, 200, .32], [57, 960, 200, .36], [62, 960, 200, .3], [65, 960, 200, .32], [57, 1440, 200, .36], [62, 1440, 200, .3], [65, 1440, 200, .32],
                [55, 1920, 200, .4], [59, 1920, 200, .34], [64, 1920, 200, .36], [55, 2400, 200, .4], [59, 2400, 200, .34], [64, 2400, 200, .36], [55, 2880, 200, .4], [59, 2880, 200, .34], [64, 2880, 200, .36], [55, 3360, 200, .4], [59, 3360, 200, .34], [64, 3360, 200, .36],
                [57, 3840, 200, .46], [60, 3840, 200, .4], [65, 3840, 200, .42], [57, 4320, 200, .46], [60, 4320, 200, .4], [65, 4320, 200, .42], [57, 4800, 200, .46], [60, 4800, 200, .4], [65, 4800, 200, .42], [57, 5280, 200, .46], [60, 5280, 200, .4], [65, 5280, 200, .42],
                [56, 5760, 200, .5], [59, 5760, 200, .44], [64, 5760, 200, .48], [56, 6240, 200, .5], [59, 6240, 200, .44], [64, 6240, 200, .48], [56, 6720, 200, .54], [59, 6720, 200, .46], [64, 6720, 200, .52], [56, 7200, 200, .56], [59, 7200, 200, .48], [64, 7200, 200, .54], [56, 7440, 100, .58], [59, 7440, 100, .5], [64, 7440, 100, .56]]),
            phrase('demo-keys-chorus', 'key-electric-piano', [
                ...[57, 60, 64, 69, 71, 69, 64, 60].map((pitch, i) => [pitch, i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                ...[53, 57, 60, 64, 69, 64, 60, 57].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                ...[55, 60, 64, 67, 71, 67, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 5760 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]])]),
            phrase('demo-keys-break', 'key-electric-piano', [
                [53, 0, 480, .3], [57, 480, 480, .28], [60, 960, 480, .3], [64, 1440, 480, .3],
                [55, 1920, 480, .3], [59, 2400, 480, .28], [62, 2880, 480, .3], [67, 3360, 480, .3],
                [52, 3840, 480, .3], [55, 4320, 480, .28], [59, 4800, 480, .3], [64, 5280, 480, .3],
                [57, 5760, 480, .32], [60, 6240, 480, .3], [64, 6720, 480, .32], [69, 7200, 480, .32]]),
            phrase('demo-keys-final', 'key-electric-piano', [
                ...[53, 57, 60, 65, 69, 65, 60, 57].map((pitch, i) => [pitch, i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                ...[57, 60, 64, 69, 72, 69, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                [57, 5760, 1680, .36], [60, 5820, 1620, .34], [64, 5880, 1560, .32], [71, 5940, 1500, .3]])
        ];
    }

    // A bar range, 0-based and exclusive on the right.
    function span(from, to) {
        const bars = [];
        for (let bar = from; bar < to; bar++) bars.push(bar);
        return bars;
    }

    // Every arrangement — the showcase demo and the three templates — is built
    // from the same declarative plan, so the arrangement stays reviewable data
    // instead of hand-built state.
    function arrangement(name, tempo, plan) {
        const project = create(name);
        project.tempo = tempo;
        const tracks = plan.tracks.map(entry => {
            const track = addTrack(project, entry.instrument);
            track.name = entry.name;
            track.pan = entry.pan || 0;
            track.volume = entry.volume === undefined ? 0.8 : entry.volume;
            track.params = { ...track.params, ...(entry.params || {}) };
            if (entry.inserts) track.fx = { inserts: entry.inserts.map(spec => insertSpec(spec.type, spec)) };
            return track;
        });
        const lookup = plan.lookup || patternById;
        plan.sections.forEach(section => {
            const track = tracks[section.track];
            const source = lookup(section.pattern);
            if (!source) return;
            section.bars.forEach(bar => {
                const clip = cloneClip(source.clip, bar * BAR);
                if (section.velocity) clip.notes.forEach(note => { note.velocity = Math.min(1, note.velocity * section.velocity); });
                track.clips.push(clip);
            });
        });
        project.loop = { enabled: true, start: 0, end: BAR * plan.bars };
        (plan.scenes || []).forEach(scene => {
            project.scenes.push({ id: randomId('scene'), name: scene.name, start: scene.start * BAR, end: scene.end * BAR });
        });
        (plan.automation || []).forEach(entry => {
            const track = tracks[entry.track];
            track.automation = entry.points.map(point => ({ tick: point[0] * BAR, parameter: entry.parameter, value: point[1] }));
        });
        if (plan.master) project.master = { ...project.master, ...plan.master };
        return validate(project);
    }

    // The showcase arranges composed four-bar phrases into a synthwave song.
    function demo() {
        const phrases = demoPhrases();
        return arrangement('Neon Sketch', 112, {
            bars: 32,
            tracks: [
                { name: 'Drums', instrument: 'drums-kit', volume: 0.78, pan: 0, params: { tone: 0.78, resonance: 0.1, drive: 0.22, attack: 0.002, release: 0.12, reverb: 0.04, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.35, drive: 0.3 }] },
                { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), volume: 0.5, pan: -0.06, params: { tone: 0.44, resonance: 0.36, drive: 0.28, attack: 0.004, release: 0.14, reverb: 0.03, delay: 0.04 }, inserts: [{ type: 'eq3', mix: 1, low: 2.5, mid: -1.5, high: 0, freq: 900 }] },
                { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), volume: 0.55, pan: 0.24, params: { tone: 0.7, resonance: 0.26, drive: 0.22, attack: 0.008, release: 0.2, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'delay', mix: 0.2, time: 0.402, feedback: 0.3 }] },
                { name: 'Pads', instrument: instrumentFor('pad-warm','pads',0), volume: 0.45, pan: 0.2, params: { tone: 0.56, resonance: 0.18, drive: 0.05, attack: 0.3, release: 0.7, reverb: 0.38, delay: 0.12 }, inserts: [{ type: 'chorus', mix: 0.42, rate: 0.6, depth: 0.4 }] },
                { name: 'Keys', instrument: instrumentFor('key-electric-piano','keys',0), volume: 0.5, pan: -0.26, params: { tone: 0.72, resonance: 0.12, drive: 0.08, attack: 0.004, release: 0.24, reverb: 0.22, delay: 0.14 }, inserts: [{ type: 'tremolo', mix: 0.18, rate: 5.5, depth: 0.3 }] }
            ],
            sections: [
                { track: 0, pattern: 'demo-drums-intro', bars: [0] },
                { track: 0, pattern: 'demo-drums-verse', bars: [4, 8] },
                { track: 0, pattern: 'demo-drums-build', bars: [12] },
                { track: 0, pattern: 'demo-drums-chorus', bars: [16, 20] },
                { track: 0, pattern: 'demo-drums-break', bars: [24], velocity: 0.55 },
                { track: 0, pattern: 'demo-drums-final', bars: [28] },
                { track: 1, pattern: 'demo-bass-intro', bars: [0], velocity: 0.9 },
                { track: 1, pattern: 'demo-bass-verse', bars: [4, 8], velocity: 0.95 },
                { track: 1, pattern: 'demo-bass-build', bars: [12] },
                { track: 1, pattern: 'demo-bass-chorus', bars: [16, 20] },
                { track: 1, pattern: 'demo-bass-break', bars: [24], velocity: 0.75 },
                { track: 1, pattern: 'demo-bass-final', bars: [28] },
                { track: 2, pattern: 'demo-lead-verse', bars: [8], velocity: 0.85 },
                { track: 2, pattern: 'demo-lead-build', bars: [12] },
                { track: 2, pattern: 'demo-lead-hook', bars: [16, 20] },
                { track: 2, pattern: 'demo-lead-breath', bars: [27], velocity: 0.55 },
                { track: 2, pattern: 'demo-lead-final', bars: [28] },
                { track: 3, pattern: 'demo-pads-cycle', bars: [0] },
                { track: 3, pattern: 'demo-pads-cycle', bars: [4, 8], velocity: 0.85 },
                { track: 3, pattern: 'demo-pads-build', bars: [12] },
                { track: 3, pattern: 'demo-pads-chorus', bars: [16, 20] },
                { track: 3, pattern: 'demo-pads-break', bars: [24] },
                { track: 3, pattern: 'demo-pads-final', bars: [28] },
                { track: 4, pattern: 'demo-keys-intro', bars: [0], velocity: 0.9 },
                { track: 4, pattern: 'demo-keys-verse', bars: [4, 8], velocity: 0.9 },
                { track: 4, pattern: 'demo-keys-build', bars: [12] },
                { track: 4, pattern: 'demo-keys-chorus', bars: [16, 20] },
                { track: 4, pattern: 'demo-keys-break', bars: [24], velocity: 0.85 },
                { track: 4, pattern: 'demo-keys-final', bars: [28] }
            ],
            scenes: [
                { name: 'Main', start: 0, end: 24 },
                { name: 'Break', start: 24, end: 28 }
            ],
            automation: [
                { track: 2, parameter: 'tone', points: [[0, 0.48], [8, 0.5], [12, 0.52], [14, 0.72], [15.75, 0.9], [16, 0.84], [24, 0.6], [27.9, 0.55], [28, 0.88], [31.5, 0.7]] },
                { track: 3, parameter: 'reverb', points: [[0, 0.38], [23.75, 0.38], [24.25, 0.68], [27.75, 0.64], [28.25, 0.44]] }
            ],
            master: { volume: 0.5, low: 1, mid: -1, high: 0.5, threshold: -18, ratio: 6, width: 1.06, plateSize: 0.58, plateDecay: 0.7, echoFeedback: 0.26, echoSync: '1/8' },
            lookup: id => phrases.find(pattern => pattern.id === id) || patternById(id)
        });
    }

    const TEMPLATES = {
        electronic: {
            tempo: 124,
            bars: 16,
            tracks: [
                { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.82, resonance: 0.14, drive: 0.3, attack: 0.002, release: 0.1, reverb: 0.03, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.45, drive: 0.4 }] },
                { name: 'Bass', instrument: instrumentFor('bass-acid','bass',2), pan: -0.04, params: { tone: 0.34, resonance: 0.62, drive: 0.4, attack: 0.003, release: 0.1, reverb: 0.02, delay: 0.06 }, inserts: [{ type: 'cabinet', mix: 0.5, model: 2 }] },
                { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), pan: 0.2, params: { tone: 0.74, resonance: 0.3, drive: 0.26, attack: 0.01, release: 0.22, reverb: 0.22, delay: 0.22 }, inserts: [{ type: 'eq3', mix: 1, low: -1, mid: 1.5, high: 2, freq: 1400 }] },
                { name: 'Pads', instrument: instrumentFor('pad-nebula','pads',11), pan: 0.22, params: { tone: 0.6, resonance: 0.22, drive: 0.08, attack: 0.4, release: 0.8, reverb: 0.4, delay: 0.16 }, inserts: [{ type: 'phaser', mix: 0.4, rate: 0.5, depth: 0.6 }] },
                { name: 'Keys', instrument: instrumentFor('key-dx7-tines','keys',11), pan: -0.24, params: { tone: 0.8, resonance: 0.1, drive: 0.1, attack: 0.003, release: 0.26, reverb: 0.24, delay: 0.18 }, inserts: [{ type: 'chorus', mix: 0.36, rate: 0.9 }] }
            ],
            sections: [
                { track: 0, pattern: 'drums-rock', bars: span(0, 8) },
                { track: 0, pattern: 'drums-offbeat', bars: span(8, 12) },
                { track: 0, pattern: 'drums-rock', bars: span(12, 16) },
                { track: 1, pattern: 'bass-pulse', bars: span(0, 16) },
                { track: 2, pattern: 'leads-steps', bars: span(8, 12) },
                { track: 2, pattern: 'lead-rise', bars: span(12, 16) },
                { track: 3, pattern: 'pads-rise', bars: span(0, 8) },
                { track: 3, pattern: 'pads-open', bars: span(8, 16) },
                { track: 4, pattern: 'keys-arp16', bars: span(0, 16) }
            ],
            master: { volume: 0.78, low: 1, mid: -1.5, high: 1.5, threshold: -10, ratio: 10, width: 1.15, echoSync: '1/16' }
        },
        chill: {
            tempo: 84,
            bars: 16,
            tracks: [
                { name: 'Drums', instrument: 'drums-kit', volume: 0.6, params: { tone: 0.62, resonance: 0.08, drive: 0.12, attack: 0.004, release: 0.2, reverb: 0.12, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.2, drive: 0.18 }] },
                { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), pan: -0.02, params: { tone: 0.4, resonance: 0.2, drive: 0.16, attack: 0.02, release: 0.3, reverb: 0.06, delay: 0 }, inserts: [] },
                { name: 'Lead', instrument: instrumentFor('lead-triangle','leads',3), pan: 0.26, params: { tone: 0.7, resonance: 0.14, drive: 0.06, attack: 0.03, release: 0.4, reverb: 0.34, delay: 0.2 }, inserts: [{ type: 'rotary', mix: 0.34, rate: 1.1, depth: 0.5 }] },
                { name: 'Pads', instrument: instrumentFor('pad-dream','pads',6), pan: 0.18, params: { tone: 0.54, resonance: 0.14, drive: 0.04, attack: 0.6, release: 1, reverb: 0.5, delay: 0.16 }, inserts: [{ type: 'chorus', mix: 0.45, rate: 0.35, depth: 0.5 }] },
                { name: 'Keys', instrument: instrumentFor('key-marimba','keys',5), pan: -0.22, params: { tone: 0.78, resonance: 0.1, drive: 0.04, attack: 0.004, release: 0.32, reverb: 0.26, delay: 0.1 }, inserts: [] }
            ],
            sections: [
                { track: 0, pattern: 'drums-offbeat', bars: span(0, 16) },
                { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                { track: 2, pattern: 'leads-echo', bars: span(8, 16) },
                { track: 3, pattern: 'pads-open', bars: span(0, 16) },
                { track: 4, pattern: 'keys-arpeggio', bars: span(0, 8) },
                { track: 4, pattern: 'keys-chords', bars: span(8, 16) }
            ],
            master: { volume: 0.82, low: 2, mid: -1, high: 0.5, threshold: -14, ratio: 6, width: 1.08, plateSize: 0.66, plateDecay: 0.76, echoFeedback: 0.2, echoSync: '1/8' }
        },
        retro: {
            tempo: 108,
            bars: 16,
            tracks: [
                { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.74, resonance: 0.2, drive: 0.26, attack: 0.002, release: 0.12, reverb: 0.06, delay: 0 }, inserts: [{ type: 'bitcrush', mix: 0.12, bits: 9 }] },
                { name: 'Bass', instrument: instrumentFor('bass-round','bass',1), pan: -0.05, params: { tone: 0.5, resonance: 0.3, drive: 0.24, attack: 0.01, release: 0.16, reverb: 0.05, delay: 0.04 }, inserts: [{ type: 'cabinet', mix: 0.42, model: 3 }] },
                { name: 'Lead', instrument: instrumentFor('lead-pwm','leads',11), pan: 0.22, params: { tone: 0.62, resonance: 0.34, drive: 0.24, attack: 0.008, release: 0.18, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'phaser', mix: 0.3, rate: 0.7, depth: 0.55 }] },
                { name: 'Pads', instrument: instrumentFor('pad-analog','pads',7), pan: 0.24, params: { tone: 0.5, resonance: 0.16, drive: 0.1, attack: 0.24, release: 0.6, reverb: 0.32, delay: 0.14 }, inserts: [{ type: 'chorus', mix: 0.52, rate: 0.85, depth: 0.45 }] },
                { name: 'Keys', instrument: instrumentFor('key-wurli','keys',10), pan: -0.2, params: { tone: 0.7, resonance: 0.18, drive: 0.2, attack: 0.004, release: 0.28, reverb: 0.2, delay: 0.12 }, inserts: [{ type: 'tremolo', mix: 0.22, rate: 4.2, depth: 0.35 }] }
            ],
            sections: [
                { track: 0, pattern: 'drums-rock', bars: span(0, 16) },
                { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                { track: 2, pattern: 'leads-steps', bars: span(8, 16) },
                { track: 3, pattern: 'pads-rise', bars: span(4, 16) },
                { track: 4, pattern: 'keys-chords', bars: span(0, 8) },
                { track: 4, pattern: 'keys-arpeggio', bars: span(8, 16) }
            ],
            master: { volume: 0.8, low: 1.5, mid: 0.5, high: -1, threshold: -8, ratio: 12, width: 1.04, plateSize: 0.5, plateDecay: 0.68, echoFeedback: 0.24, echoSync: '1/8' }
        }
    };

    function template(style, name) {
        const plan = TEMPLATES[style] || TEMPLATES.electronic;
        return arrangement(name || style, plan.tempo, plan);
    }

    function history(initial, limit = 100) {
        const cap = number(limit, 'history.limit', 2, 500, true);
        const snapshots = [validate(initial)];
        let index = 0;
        return {
            current() { return clone(snapshots[index]); },
            commit(project) {
                const next = validate(project);
                if (JSON.stringify(next) === JSON.stringify(snapshots[index])) return clone(snapshots[index]);
                snapshots.splice(index + 1);
                snapshots.push(next);
                index = snapshots.length - 1;
                if (snapshots.length > cap) {
                    snapshots.shift();
                    index--;
                }
                return clone(snapshots[index]);
            },
            undo() { if (index === 0) return null; index--; return clone(snapshots[index]); },
            redo() { if (index >= snapshots.length - 1) return null; index++; return clone(snapshots[index]); },
            canUndo() { return index > 0; },
            canRedo() { return index < snapshots.length - 1; }
        };
    }

    return { PPQ, BAR, SCALES, newID: randomId, create, validate, upgrade, addTrack, defaultParamsFor, defaultInsertsFor, createClip, patterns, patternById, demo, template, events, endTick, clone, cloneClip, history, FX_TYPES, MASTER_DEFAULTS, MAX_INSERTS, insertSpec };
});
