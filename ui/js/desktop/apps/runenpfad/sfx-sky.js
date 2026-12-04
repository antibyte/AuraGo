/* Runenpfad sky sound recipes (appends to RunenpfadSfx.SYNTHS and RunenpfadSfx.CUES): the wall and ledge moves, the charge (start, full,
   release per hero kind), the rune-weaver's bolt and blink, the stun, the sky eagle's gust and lightning, and the badge jingle.
   Built from filtered noise and the sampled models, like sfx-deeps.js. DOM-free and deterministic (seeded jitter only).
   Loads after sfx-deeps.js; does nothing when RunenpfadSfx or its builder is missing. */
(function (root) {
    'use strict';

    const Sfx = root.RunenpfadSfx;
    if (!Sfx || typeof Sfx.builder !== 'function' || !Sfx.ROOM_TOOLS) return;
    const wrap = Sfx.ROOM_TOOLS.wrap;
    const sustained = Sfx.ROOM_TOOLS.sustained;
    const scatter = Sfx.ROOM_TOOLS.scatter;
    const jit = Sfx.ROOM_TOOLS.jit;

    // A pitched glass note (sampled model) with a plain sine fallback when the sample bank is missing.
    function glass(b, t, f, peak, dur) {
        if (!b.model('glass', t, f / 523.251, peak, dur)) b.o('sine', f, f, t, dur, peak * 0.5, { atk: 0.004 });
    }

    // Arcane burst body: a short noise pop, a falling sine and a few glass partials on top. Used by the bolt cast, hit and release.
    function arcane(b, t, g, sr, big) {
        b.n(t, big ? 0.22 : 0.14, g * 0.6, { color: 'pink', type: 'bandpass', f0: 2600 * sr, f1: 900 * sr, q: 1.2, atk: 0.003 });
        b.o('sine', 520 * sr, 150 * sr, t, big ? 0.3 : 0.18, g * 0.55, { atk: 0.003 });
        [784, 1175, 1568].forEach(function (f, i) { glass(b, t + i * 0.025, f * sr, g * (0.26 - i * 0.05), big ? 0.9 : 0.5); });
    }

    // Wind body shared by the gust tell and attack: a held pink band and a low brown push, no tremolo (a flutter reads as a drum roll).
    function wind(b, t, d, g, sr, hiStart, hiEnd, atk, rel) {
        sustained(b, t, d, g * 0.8, 'pink', 'bandpass', hiStart * sr, hiEnd * sr, 0.7, atk, rel);
        sustained(b, t, d, g * 0.45, 'brown', 'lowpass', 420, 160, 0.7, atk, rel);
    }

    const SYNTHS = {
        // Wall slide: a dry scrape of cloth and leather down stone, a slow band-passed hiss with a few grit ticks.
        sk_wall_slide: wrap(function (b, t, g, sr, o) {
            sustained(b, t, 0.3, g * 0.6, 'pink', 'bandpass', 1500 * sr, 800 * sr, 1.1, 0.06, 0.12);
            sustained(b, t, 0.3, g * 0.2, 'brown', 'lowpass', 420, 240, 0.7, 0.05, 0.12);
            scatter(b, o, t + 0.02, 5, 0.22, g * 0.35, 1400, 3600, 2.2, 3, 1.1);
        }),
        // Wall jump: a boot kick off stone (a soft thud and a grit tick), then a short upward rush of air.
        sk_wall_jump: wrap(function (b, t, g, sr) {
            b.o('sine', 150 * sr, 70 * sr, t, 0.12, g * 0.7, { atk: 0.003 });
            b.n(t, 0.03, g * 0.5, { color: 'crackle', type: 'bandpass', f0: 1800, q: 1.4 });
            b.n(t + 0.03, 0.26, g * 0.5, { color: 'pink', type: 'bandpass', f0: 500 * sr, f1: 2400 * sr, q: 0.9, atk: 0.07 });
            b.o('sine', 300 * sr, 560 * sr, t + 0.04, 0.16, g * 0.18, { atk: 0.05 });
        }),
        // Ledge grab: a hand slapping the stone edge, a dull knock with a short cloth rasp.
        sk_ledge_grab: wrap(function (b, t, g, sr) {
            b.o('sine', 120 * sr, 60 * sr, t, 0.14, g * 0.7, { atk: 0.003 });
            b.n(t, 0.06, g * 0.6, { color: 'brown', type: 'lowpass', f0: 900, f1: 260, q: 0.8, atk: 0.002 });
            b.n(t, 0.025, g * 0.4, { color: 'crackle', type: 'bandpass', f0: 2200, q: 1.4 });
            b.n(t + 0.03, 0.14, g * 0.25, { color: 'pink', type: 'bandpass', f0: 1400 * sr, f1: 700 * sr, q: 1.3, atk: 0.02 });
        }),
        // Ledge climb: a cloth rustle, a scrape and a soft footfall on top of the edge.
        sk_ledge_climb: wrap(function (b, t, g, sr, o) {
            b.n(t, 0.2, g * 0.45, { color: 'pink', type: 'bandpass', f0: 900 * sr, f1: 1900 * sr, q: 0.9, atk: 0.08 });
            scatter(b, o, t, 4, 0.16, g * 0.3, 1200, 3000, 2.2, 9, 1.1);
            b.o('sine', 110 * sr, 62 * sr, t + 0.2, 0.14, g * 0.6, { atk: 0.004 });
            b.n(t + 0.2, 0.08, g * 0.4, { color: 'brown', type: 'lowpass', f0: 700, f1: 240, q: 0.8, atk: 0.003 });
        }),
        // Charge start: a quiet inhale of rising air with a thin hum underneath, slow edges.
        sk_charge_start: wrap(function (b, t, g, sr) {
            sustained(b, t, 0.34, g * 0.5, 'pink', 'bandpass', 500 * sr, 1500 * sr, 1.2, 0.2, 0.12);
            b.o('sine', 180 * sr, 330 * sr, t, 0.34, g * 0.22, { atk: 0.2 });
        }),
        // Charge full: a bright ready ping (two glass notes a fifth apart) over a small upward sweep.
        sk_charge_full: wrap(function (b, t, g, sr) {
            b.n(t, 0.14, g * 0.3, { color: 'pink', type: 'highpass', f0: 2200, f1: 4800, q: 0.6, atk: 0.04 });
            glass(b, t, 1046.5 * sr, g * 0.6, 0.7);
            glass(b, t + 0.06, 1568 * sr, g * 0.45, 0.8);
            b.o('sine', 440 * sr, 880 * sr, t, 0.12, g * 0.18, { atk: 0.02 });
        }),
        // Melee release: a heavy whoosh into a low boom, a short blade ring and rubble grit.
        sk_rel_melee: wrap(function (b, t, g, sr, o) {
            b.n(t, 0.24, g * 0.8, { color: 'pink', type: 'bandpass', f0: 500 * sr, f1: 3200 * sr, q: 0.9, atk: 0.07 });
            const at = t + 0.12;
            b.o('sine', 110 * sr, 44 * sr, at, 0.4, g * 0.9, { atk: 0.004 });
            b.n(at, 0.34, g * 0.5, { color: 'brown', type: 'lowpass', f0: 700, f1: 120, q: 0.8, atk: 0.004 });
            b.model('anvil', at, 1.4 * sr, g * 0.2, 0.3);
            scatter(b, o, at + 0.02, 6, 0.3, g * 0.3, 1200, 4600, 2.4, 14, 1.3);
        }),
        // Arrow release: a bowstring twang (harp model plus a low string), a whip of air and a fine sizzle on the arrow.
        sk_rel_arrow: wrap(function (b, t, g, sr, o) {
            if (!b.model('harp', t, (196 * sr) / 261.6256, g * 0.7, 0.5)) b.o('triangle', 196 * sr, 180 * sr, t, 0.4, g * 0.4, { atk: 0.002 });
            b.model('lute', t, (98 * sr) / 261.6256, g * 0.3, 0.35);
            b.n(t + 0.02, 0.2, g * 0.5, { color: 'pink', type: 'bandpass', f0: 1400 * sr, f1: 5200 * sr, q: 1.0, atk: 0.03 });
            for (let i = 0; i < 10; i++) b.n(t + 0.05 + i * 0.03 + jit(o, i) * 0.01, 0.012, g * (0.2 - i * 0.012), { color: 'crackle', type: 'bandpass', f0: 3200 + jit(o, i + 20) * 4200, q: 2 });
        }),
        // Bolt release: a big arcane burst, an upward glass chord and a low swell.
        sk_rel_bolt: wrap(function (b, t, g, sr) {
            arcane(b, t, g, sr, true);
            b.o('sine', 160 * sr, 70 * sr, t, 0.4, g * 0.5, { atk: 0.01 });
            [523.25, 783.99, 1046.5, 1568].forEach(function (f, i) { glass(b, t + 0.05 + i * 0.05, f * sr, g * 0.2, 0.9); });
        }),
        // Bolt cast (a tap of the staff): a small spark and a short rising glass tick.
        sk_bolt_cast: wrap(function (b, t, g, sr) {
            arcane(b, t, g * 0.8, sr, false);
        }),
        // Bolt impact: a rounded pop with a glass sparkle; the big variant is lower and rings longer.
        sk_bolt_hit: wrap(function (b, t, g, sr, o) {
            b.o('sine', 300 * sr, 90 * sr, t, 0.14, g * 0.7, { atk: 0.003 });
            b.n(t, 0.1, g * 0.6, { color: 'pink', type: 'bandpass', f0: 3200 * sr, f1: 1100 * sr, q: 1.0, atk: 0.002 });
            glass(b, t + 0.01, 1318.5 * sr, g * 0.34, 0.5);
            scatter(b, o, t, 5, 0.18, g * 0.25, 3000, 7000, 2, 31, 1.2);
        }),
        // Blink: a fast airy upward swoosh, a glass ping at the departure and a softer one at the arrival.
        sk_blink: wrap(function (b, t, g, sr) {
            b.n(t, 0.2, g * 0.6, { color: 'pink', type: 'bandpass', f0: 600 * sr, f1: 5200 * sr, q: 0.9, atk: 0.04 });
            b.o('sine', 300 * sr, 1500 * sr, t, 0.14, g * 0.2, { atk: 0.02 });
            glass(b, t, 1318.5 * sr, g * 0.4, 0.5);
            glass(b, t + 0.12, 1760 * sr, g * 0.3, 0.6);
        }),
        // Stun: a dull ring in the head, a low bell falling in pitch and a thin whine fading away.
        sk_stun: wrap(function (b, t, g, sr) {
            b.model('darkbell', t, 0.8 * sr, g * 0.5, 0.9);
            b.o('sine', 1800 * sr, 1500 * sr, t, 0.6, g * 0.1, { atk: 0.05 });
            b.o('sine', 260 * sr, 110 * sr, t, 0.35, g * 0.4, { atk: 0.01 });
            b.n(t, 0.1, g * 0.4, { color: 'brown', type: 'lowpass', f0: 800, f1: 200, q: 0.8, atk: 0.002 });
        }),
        // Gust tell: a long rising swell of wind with a faint whistle over it.
        sk_gust_tell: wrap(function (b, t, g, sr) {
            wind(b, t, 0.9, g * 0.8, sr, 300, 1500, 0.6, 0.25);
            b.o('sine', 700 * sr, 1100 * sr, t + 0.2, 0.7, g * 0.06, { atk: 0.4 });
        }),
        // Gust attack: a roaring blast of wind (held noise with a falling brown push) and a whistling top; no pitched sweep, the recorded wind sample sits under it.
        sk_gust: wrap(function (b, t, g, sr) {
            wind(b, t, 1.5, g, sr, 900, 400, 0.18, 0.7);
            sustained(b, t, 1.3, g * 0.22, 'white', 'highpass', 3200, 2200, 0.5, 0.3, 0.6);
        }),
        // Lightning tell: static crackle that gets faster with a rising whine, like air charging up.
        sk_bolt_tell: wrap(function (b, t, g, sr, o) {
            b.n(t, 0.8, g * 0.3, { color: 'white', type: 'highpass', f0: 3000, f1: 6000, q: 0.6, atk: 0.6 });
            b.o('sine', 300 * sr, 1400 * sr, t, 0.8, g * 0.16, { atk: 0.6 });
            for (let i = 0; i < 14; i++) {
                const at = t + 0.8 * (1 - Math.pow(1 - i / 13, 1.5));
                b.n(at, 0.014, g * (0.15 + i * 0.03), { color: 'crackle', type: 'bandpass', f0: 2000 + jit(o, i) * 4000, q: 2 });
            }
        }),
        // Lightning strike: a sharp electric crack, a soft unpitched low body and a ~2 s rumble that rolls in three staggered swells, with a few late crackles (no pitched sweep, the recorded thunder sits under it).
        sk_thunder: wrap(function (b, t, g, sr, o) {
            const out = b.sat('warm');
            b.n(t, 0.04, g, { color: 'crackle', type: 'highpass', f0: 1800, q: 0.7, atk: 0.001, to: out });
            b.n(t, 0.22, g * 0.7, { color: 'white', type: 'bandpass', f0: 5200, f1: 900, q: 0.8, atk: 0.001, to: out });
            b.n(t, 0.5, g * 0.3, { color: 'brown', type: 'lowpass', f0: 120, f1: 80, q: 0.7, atk: 0.02, to: out });
            b.n(t + 0.05, 1.5, g * 0.5, { color: 'brown', type: 'lowpass', f0: 520, f1: 70, q: 0.8, atk: 0.06, to: out });
            b.n(t + 0.5, 1.2, g * 0.34, { color: 'brown', type: 'lowpass', f0: 380, f1: 70, q: 0.8, atk: 0.2, to: out });
            b.n(t + 0.95, 1.1, g * 0.26, { color: 'brown', type: 'lowpass', f0: 300, f1: 60, q: 0.8, atk: 0.28, to: out });
            for (let i = 0; i < 8; i++) b.n(t + 0.1 + i * 0.07 + jit(o, i) * 0.04, 0.02, g * (0.34 - i * 0.03), { color: 'crackle', type: 'bandpass', f0: 1500 + jit(o, i + 10) * 3200, q: 1.6 });
        }),
        // Badge earned: a short bright rising bell figure with a coin sparkle on the last note.
        sk_badge: wrap(function (b, t, g, sr) {
            [659.25, 783.99, 987.77, 1318.5].forEach(function (f, i) {
                b.bell(f * sr, t + i * 0.09, 0.9, g * 0.34);
                b.model('harp', t + i * 0.09, (f * 0.5 * sr) / 261.6256, g * 0.16, 0.5);
            });
            b.model('coin', t + 0.3, 1.6 * sr, g * 0.22, 0.3);
        })
    };
    Object.keys(SYNTHS).forEach(function (k) { Sfx.SYNTHS[k] = SYNTHS[k]; });

    // ---- cues for the new events (every one carries a TRIM key in audio-mix.js) ----
    const CUES = {
        wall_slide: { sound: false, gain: 0.4, cooldown: 280, vary: 0.1, synth: 'sk_wall_slide', sg: 0.7 },
        wall_jump: { sound: false, gain: 0.5, cooldown: 100, vary: 0.08, synth: 'sk_wall_jump', sg: 0.8 },
        ledge_grab: { sound: false, gain: 0.5, cooldown: 150, synth: 'sk_ledge_grab', sg: 0.8 },
        ledge_climb: { sound: false, gain: 0.45, cooldown: 200, synth: 'sk_ledge_climb', sg: 0.8 },
        charge_start: { sound: false, gain: 0.4, cooldown: 250, synth: 'sk_charge_start', sg: 0.7 },
        charge_full: { sound: false, gain: 0.5, cooldown: 250, synth: 'sk_charge_full', sg: 0.8 },
        charge_release: {
            sound: false, gain: 0.6, cooldown: 150, synth: 'sk_rel_melee', sg: 0.8,
            by: { key: 'kind', map: { melee: { synth: 'sk_rel_melee' }, arrow: { synth: 'sk_rel_arrow' }, bolt: { synth: 'sk_rel_bolt' }, '*': { synth: 'sk_rel_melee' } } }
        },
        attack_bolt: { sound: false, gain: 0.5, cooldown: 110, vary: 0.1, synth: 'sk_bolt_cast', sg: 0.8, by: { key: 'charged', map: { true: { sr: 0.8 }, '*': {} } } },
        bolt_hit: { sound: false, gain: 0.5, cooldown: 70, vary: 0.12, synth: 'sk_bolt_hit', sg: 0.8, by: { key: 'big', map: { true: { sr: 0.75, also: [{ synth: 'impact', sg: 0.3, sr: 0.9 }] }, '*': {} } } },
        blink: { sound: false, gain: 0.55, cooldown: 200, synth: 'sk_blink', sg: 0.8 },
        in_blink: { sound: false, gain: 0.5, cooldown: 200, synth: 'sk_blink', sg: 0.7, sr: 0.95 },
        player_stun: { sound: false, gain: 0.55, cooldown: 400, synth: 'sk_stun', sg: 0.8 },
        badge_earned: { sound: false, gain: 0.6, cooldown: 800, synth: 'sk_badge', sg: 0.8 }
    };
    Object.keys(CUES).forEach(function (k) { Sfx.CUES[k] = CUES[k]; });

    Sfx.SKY_PATTERNS = {
        tell: { gust: { synth: 'sk_gust_tell', sg: 0.7 }, lightning: { synth: 'sk_bolt_tell', sg: 0.7 } },
        attack: {
            gust: { sound: 'wind-strong', gain: 0.55, rate: 1, synth: 'sk_gust', sg: 0.45 },
            lightning: { sound: 'thunder', gain: 0.65, rate: 1.05, synth: 'sk_thunder', sg: 0.5 }
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
