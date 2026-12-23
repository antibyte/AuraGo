/* Aura Drift - audio sample bank.
 *
 * Loads the OGG pack lazily and by priority, decodes it, plays it with a 32-voice cap and falls back
 * to small live recipes (AD.SYNTH_FALLBACK, AD.SYNTH_LOOPS) when a group is missing, still loading or
 * failed. The game never waits on audio: play() answers immediately, either with the sample or with
 * the recipe, and a group that is not loaded yet is queued for next time. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const ROOT = '/3d/aura-drift/audio/';
    const MAX_VOICES = 32;
    const CONCURRENCY = 3;
    const clamp = AD.clamp;

    /* Per-group trim in dB. The pack is peak-normalised, so loudness differs by up to 20 dB between
       groups (measured as active RMS: explosions -7, tonal stings -5..-8 against impacts -19). The
       trims aim every group at a hierarchy of RMS levels at the bus: explosions -12..-14, impacts
       -15..-17, weapons and comic stingers -17..-18, props and animals -19..-21, tyres and loops
       -23..-27, ambience -32. Boosts are capped at +4 dB; the master limiter catches peaks. */
    AD.GROUP_GAIN_DB = {
        'impact.light': 2.6, 'impact.heavy': 4, 'impact.metal': 3.8, 'scrape.metal': -2.5, 'tyre.squeal': -6.2, 'explosion.small': 2.5, 'explosion.big': -2, 'crate.break': 3.4,
        'prop.hay': -1.7, 'prop.cone': 2.4, 'prop.barrel': -1.4, 'prop.tyres': -6.3, 'crowd.cheer': -5.2, 'crowd.aww': -9.5,
        'animal.cow': -8.7, 'animal.sheep': -7.4, 'animal.penguin': -5.5, 'animal.llama': -9, 'animal.crab': 0.3,
        'spider.cross': -1.5, 'spider.hit': -1.1, 'spider.leg': 2, 'spider.ambient': 0.8, 'spider.web_shoot': 2.4, 'spider.web_snap': 6.7, 'zombie.hit': -2.8, 'zombie.groan': -2,
        'amb.wind': -17.5, 'amb.sea': -10, 'amb.forest': -14.1, 'amb.machinery': -8.1, 'amb.city': -18, 'amb.snow': -18, 'amb.desert': -16.4,
        'weapon.oil': -1.9, 'weapon.mine_drop': -1.5, 'weapon.emp_charge': -8.8, 'weapon.emp_pulse': -5.5, 'weapon.rocket_fire': -10.5, 'weapon.rocket_lock': -13.5,
        'weapon.mg': -3, 'weapon.shield_on': -4, 'weapon.shield_hit': 1, 'weapon.duck_launch': -0.5, 'weapon.duck_quack': -1.5, 'weapon.rail_charge': -10.8,
        'weapon.rail_fire': -5, 'weapon.flame_loop': -14, 'weapon.frost_throw': 1, 'weapon.frost_burst': 3.5, 'weapon.horn_blast': -5, 'weapon.hole_loop': -15,
        'weapon.disco_on': -4, 'weapon.glove': -1.7, 'weapon.harpoon_fire': 2.5, 'weapon.harpoon_clank': 3, 'weapon.cow_launch': -6.8, 'weapon.cow_land': -6,
        'weapon.cloak_on': -1.5, 'weapon.overdrive_on': -4.7,
        'weapon.banana_drop': 1.3, 'weapon.banana_slip': 5.5, 'weapon.trampoline_drop': -4, 'weapon.trampoline_boing': 0.5,
        'weapon.anvil_drop': -5, 'weapon.anvil_clang': -2.5, 'weapon.shrink_fire': -4.5, 'weapon.shrink_hit': 0.3,
        'sting.perfect': 0.5, 'sting.pancake': -1, 'sting.strike': -3.5, 'sting.slingshot': 1.5, 'sting.moo': -3.7, 'sting.trick': 0.5,
        'turbo.1': -4.6, 'turbo.2': -5.2, 'turbo.3': -6.4, 'turbo.tick': -9, 'pad.boost': -5.7, 'ramp.launch': -6.5, 'land.soft': -6.5, 'land.hard': -4.5,
        'roulette.tick': -6, 'roulette.done': -5.5, 'bomb.tick': -7.5, 'bomb.blast': -3.8, 'jingle.softeis': -7,
        'horn.vektor': -8, 'horn.kobalt': -10, 'horn.lumen': -7.8, 'horn.tundra': -7.1, 'horn.softeis': -3, 'horn.maehkoenig': -3.9, 'horn.couch': -8.9, 'horn.bertha': -7.9,
        'ufo.beam': -11.5, 'ui.count': -11, 'ui.go': -5.5, 'ui.lap': -6.5, 'ui.bank': -6.5, 'whoosh': -5.4,
        'stinger.final_lap': -3, 'stinger.disco': 0.5, 'fanfare.win': -4, 'fanfare.podium': -3.5, 'fanfare.lose': -7,
        'sting.near_miss': -7.5, 'sting.style_bank': -5.5, 'sting.drift_link': -4.5, 'sting.cloak': -6, 'sting.sector': -6.5,
        'sting.hit_confirm': -5, 'sting.clean_lap': -6.5, 'sting.hit_streak': -5.5,
        /* recorded loops and one-shots of the engine and the tyres; the file levels are -24 (crowd), -14 (backfire) and -20 (the rest) active RMS */
        'amb.crowd': -7, 'engine.backfire': -4, 'engine.shift': -1, 'engine.blowoff': -1, 'tyre.roll': -8, 'tyre.gravel': -7, 'tyre.spray': -8, 'air.rush': -9,
        'weather.thunder': -6.5, 'weather.gust': -9.6, 'weather.splash': -9.5, 'weather.shift': -8.5,
        'pass.post': -2, 'pass.bridge': -2, 'pass.stand': -2, 'kerb.rumble': -7, 'nitro.ignite': -4.5, 'firework.burst': -3, 'confetti.pop': -6.5, 'garage.light': -9, 'photo.shutter': -6
    };

    /* Live recipes. 't' = tone(freq, dur, type, level, sweep, delay); 'n' = noise(level, dur, freq, filter, delay, q). */
    const T = (f, d, ty, l, sw, dl) => ['t', f, d, ty || 'triangle', l, sw || 0, dl || 0];
    const N = (l, d, f, ty, dl, q) => ['n', l, d, f, ty || 'bandpass', dl || 0, q || 1];
    /* a swelling noise: peaks after `rise` of its length, the rush of something going past */
    const W = (l, d, f, rise, dl, q, ty) => ['n', l, d, f, ty || 'bandpass', dl || 0, q || 0.8, rise];
    const run = (list, step) => list.map((f, i) => T(f, 0.3, 'triangle', 0.14, 0, i * step));
    const HORN = [T(440, 0.4, 'square', 0.08), T(550, 0.4, 'square', 0.07)];
    const BOOM = [N(0.4, 0.8, 350, 'lowpass'), T(70, 0.7, 'sine', 0.3, 30), N(0.15, 0.5, 1500)];
    AD.SYNTH_FALLBACK = {
        'impact.light': [T(120, 0.14, 'sine', 0.12, 70), N(0.15, 0.16, 520)],
        'impact.heavy': [T(88, 0.26, 'sine', 0.22, 42), N(0.3, 0.34, 320), N(0.12, 0.5, 1800), T(1480, 0.5, 'triangle', 0.05, 900)],
        'impact.metal': [N(0.2, 0.3, 2400, 'bandpass', 0, 4), T(1900, 0.4, 'triangle', 0.06, 1200)],
        'explosion.small': [N(0.3, 0.35, 500, 'lowpass'), T(100, 0.3, 'sine', 0.2, 45)],
        'explosion.big': BOOM,
        'crate.break': [N(0.2, 0.18, 1800), T(720, 0.1, 'square', 0.06, 300)],
        'prop.hay': [N(0.18, 0.25, 900, 'lowpass')],
        'prop.cone': [T(500, 0.08, 'triangle', 0.12, 300), N(0.08, 0.08, 2200)],
        'prop.barrel': [T(150, 0.2, 'sine', 0.16, 90), N(0.12, 0.15, 700)],
        'prop.tyres': [T(110, 0.18, 'sine', 0.14, 70), N(0.1, 0.2, 400, 'lowpass')],
        'crowd.cheer': [N(0.12, 1.0, 1600, 'bandpass', 0, 0.6)],
        'crowd.aww': [T(520, 0.6, 'triangle', 0.06, 300), N(0.05, 0.6, 900)],
        'animal.cow': [T(110, 0.7, 'sawtooth', 0.1, 85)],
        'animal.sheep': [T(420, 0.5, 'sawtooth', 0.07, 360)],
        'animal.penguin': [T(900, 0.2, 'square', 0.05, 700), T(800, 0.2, 'square', 0.05, 650, 0.25)],
        'animal.llama': [T(300, 0.5, 'sawtooth', 0.08, 450)],
        'animal.crab': [N(0.06, 0.08, 3200), N(0.06, 0.08, 3200, 'bandpass', 0.12)],
        'spider.cross': [N(0.08, 0.04, 3500), N(0.08, 0.04, 3500, 'bandpass', 0.12), N(0.08, 0.04, 3500, 'bandpass', 0.24), N(0.05, 0.9, 2500, 'highpass', 0.3)],
        'spider.hit': [T(110, 0.25, 'sine', 0.25, 50), N(0.15, 0.2, 1800), T(1800, 0.6, 'sawtooth', 0.06, 700, 0.12)],
        'spider.leg': [T(95, 0.2, 'sine', 0.24, 45), T(340, 0.12, 'triangle', 0.14, 180), N(0.12, 0.12, 2200)],
        'spider.ambient': [N(0.06, 0.03, 3400), N(0.06, 0.03, 3800, 'bandpass', 0.14), N(0.05, 0.03, 3200, 'bandpass', 0.28), N(0.04, 0.7, 2200, 'highpass', 0.1)],
        'spider.web_shoot': [N(0.16, 0.18, 2800, 'bandpass'), T(620, 0.15, 'triangle', 0.1, 1400), N(0.12, 0.16, 1100, 'lowpass', 0.14)],
        'spider.web_snap': [T(520, 0.14, 'sawtooth', 0.12, 210), N(0.16, 0.06, 2600, 'highpass')],
        'zombie.hit': [T(100, 0.25, 'sine', 0.25, 50), N(0.15, 0.2, 900, 'lowpass'), T(160, 0.4, 'sawtooth', 0.07, 90, 0.1)],
        'zombie.groan': [T(85, 1.8, 'sawtooth', 0.09, 70), N(0.05, 1.8, 600, 'bandpass')],
        'weapon.oil': [N(0.15, 0.3, 500, 'lowpass')],
        'weapon.mine_drop': [T(200, 0.12, 'triangle', 0.12, 120)],
        'weapon.emp_charge': [T(200, 0.8, 'sawtooth', 0.08, 1600)],
        'weapon.emp_pulse': [T(120, 0.4, 'sawtooth', 0.13, 60), T(240, 0.32, 'sine', 0.08, 90)],
        'weapon.rocket_fire': [N(0.25, 0.5, 900), T(150, 0.4, 'sawtooth', 0.1, 60)],
        'weapon.rocket_lock': [T(1400, 0.08, 'square', 0.06), T(1400, 0.08, 'square', 0.06, 0, 0.15)],
        'weapon.mg': [T(180, 0.08, 'square', 0.1, 90)],
        'weapon.shield_on': [T(520, 0.3, 'sine', 0.14, 900), T(780, 0.34, 'triangle', 0.08, 1170)],
        'weapon.shield_hit': [T(900, 0.15, 'triangle', 0.1, 500), N(0.1, 0.1, 2600)],
        'weapon.duck_launch': [T(500, 0.1, 'square', 0.08, 900)],
        'weapon.duck_quack': [T(520, 0.12, 'sawtooth', 0.08, 380), T(480, 0.12, 'sawtooth', 0.08, 350, 0.15)],
        'weapon.rail_charge': [T(200, 0.7, 'sawtooth', 0.1, 2400)],
        'weapon.rail_fire': [N(0.3, 0.35, 3000, 'highpass'), T(90, 0.3, 'sine', 0.2, 40)],
        'weapon.frost_throw': [N(0.12, 0.25, 2800, 'highpass')],
        'weapon.frost_burst': [N(0.2, 0.5, 3500, 'highpass'), T(1800, 0.4, 'triangle', 0.05, 900)],
        'weapon.horn_blast': [T(380, 0.6, 'sawtooth', 0.12), T(480, 0.6, 'sawtooth', 0.1)],
        'weapon.disco_on': [T(660, 0.15, 'square', 0.07), T(880, 0.15, 'square', 0.07, 0, 0.15), T(1100, 0.2, 'square', 0.07, 0, 0.3)],
        'weapon.glove': [T(300, 0.12, 'sine', 0.14, 150), N(0.1, 0.1, 600)],
        'weapon.harpoon_fire': [N(0.15, 0.2, 2000, 'highpass'), T(300, 0.15, 'sawtooth', 0.08, 120)],
        'weapon.harpoon_clank': [T(1100, 0.25, 'triangle', 0.1, 800), N(0.12, 0.1, 3000)],
        'weapon.cow_launch': [T(120, 0.9, 'sawtooth', 0.12, 80)],
        'weapon.cow_land': [T(70, 0.4, 'sine', 0.22, 35), N(0.2, 0.3, 300, 'lowpass')],
        'weapon.cloak_on': [N(0.08, 0.5, 3000, 'bandpass', 0, 0.6)],
        'weapon.overdrive_on': [T(220, 0.6, 'sawtooth', 0.1, 880), N(0.14, 0.5, 1500)],
        'weapon.banana_drop': [T(280, 0.14, 'sine', 0.12, 520)],
        'weapon.banana_slip': [T(440, 0.2, 'sine', 0.11, 1380), T(1380, 0.42, 'sine', 0.11, 300, 0.2)],
        'weapon.trampoline_drop': [T(340, 0.14, 'triangle', 0.11, 180), N(0.08, 0.06, 1800)],
        'weapon.trampoline_boing': [T(160, 0.45, 'triangle', 0.14, 340), T(240, 0.35, 'sine', 0.08, 170, 0.12)],
        'weapon.anvil_drop': [T(1600, 0.7, 'sine', 0.09, 360)],
        'weapon.anvil_clang': [T(580, 0.5, 'triangle', 0.14, 560), T(1240, 0.35, 'sine', 0.08), T(80, 0.35, 'sine', 0.2, 36)],
        'weapon.shrink_fire': [T(1350, 0.32, 'sawtooth', 0.09, 420)],
        'weapon.shrink_hit': [T(320, 0.42, 'sine', 0.11, 1900), T(640, 0.28, 'triangle', 0.06, 2400, 0.1)],
        'sting.perfect': run([784, 1046], 0.12),
        'sting.pancake': [T(300, 0.25, 'sine', 0.12, 80)],
        'sting.strike': run([523, 659, 784], 0.12),
        'sting.slingshot': [T(300, 0.4, 'sawtooth', 0.08, 1200)],
        'sting.moo': [T(110, 0.7, 'sawtooth', 0.1, 85)],
        'sting.trick': [T(880, 0.12, 'sine', 0.1, 1320), T(1320, 0.14, 'sine', 0.07, 1760, 0.08)],
        'turbo.1': [N(0.1, 0.25, 2400), T(500, 0.2, 'sawtooth', 0.06, 900)],
        'turbo.2': [N(0.12, 0.3, 2600), T(600, 0.25, 'sawtooth', 0.07, 1200)],
        'turbo.3': [N(0.14, 0.4, 2800), T(700, 0.3, 'sawtooth', 0.08, 1600)],
        'turbo.tick': [T(1200, 0.04, 'sine', 0.06)],
        'pad.boost': [T(300, 0.35, 'sawtooth', 0.1, 1200)],
        'ramp.launch': [N(0.12, 0.35, 1400), T(200, 0.3, 'sine', 0.1, 500)],
        'land.soft': [T(110, 0.14, 'sine', 0.12, 70)],
        'land.hard': [T(88, 0.26, 'sine', 0.2, 42), N(0.2, 0.3, 400)],
        'roulette.tick': [T(1500, 0.03, 'square', 0.05)],
        'roulette.done': [T(880, 0.12, 'triangle', 0.1), T(1320, 0.2, 'triangle', 0.1, 0, 0.1)],
        'bomb.tick': [T(1800, 0.05, 'square', 0.08)],
        'bomb.blast': BOOM,
        'jingle.softeis': run([784, 659, 784, 523, 659, 587], 0.22),
        'ufo.beam': [T(300, 1.2, 'sine', 0.08, 900)],
        'ui.count': [T(440, 0.14, 'sine', 0.16)],
        'ui.go': [T(880, 0.32, 'sine', 0.22, 1180), T(1320, 0.28, 'sine', 0.1)],
        'ui.lap': [T(660, 0.16, 'sine', 0.16, 990), T(990, 0.2, 'triangle', 0.08, 1320)],
        'ui.bank': [T(700, 0.12, 'triangle', 0.07, 1050)],
        'whoosh': [N(0.09, 0.26, 1400)],
        'stinger.final_lap': run([523, 784, 1046], 0.18),
        'stinger.disco': run([660, 880, 1100, 1320], 0.14),
        'fanfare.win': run([523, 659, 784, 1046], 0.13),
        'fanfare.podium': run([523, 659, 784], 0.13),
        'fanfare.lose': [T(330, 0.3, 'triangle', 0.12, 260), T(247, 0.5, 'triangle', 0.12, 200, 0.3)],
        'sting.near_miss': [N(0.12, 0.3, 1400), T(900, 0.3, 'sine', 0.06, 400)],
        'sting.style_bank': run([784, 988, 1175, 1568], 0.07),
        'sting.drift_link': [T(640, 0.12, 'triangle', 0.08, 220), N(0.05, 0.05, 2400)],
        'sting.cloak': [N(0.08, 0.6, 2200, 'bandpass', 0, 0.8), T(520, 0.5, 'sine', 0.06, 700)],
        'sting.sector': run([659, 988], 0.1),
        'sting.hit_confirm': [T(1380, 0.06, 'triangle', 0.12), T(1980, 0.08, 'triangle', 0.13, 0, 0.06)],
        'sting.clean_lap': run([587, 740, 880, 1175], 0.065),
        'sting.hit_streak': run([440, 554, 659, 880], 0.055),
        'weather.thunder': [N(0.35, 1.6, 180, 'lowpass'), T(58, 1.4, 'sine', 0.2, 26), N(0.12, 0.25, 1400, 'highpass')],
        'weather.gust': [N(0.14, 1.1, 700, 'bandpass', 0, 0.7), T(180, 0.9, 'sine', 0.05, 320)],
        'weather.splash': [N(0.18, 0.28, 2600, 'highpass'), T(220, 0.12, 'sine', 0.08, 90)],
        'weather.shift': [N(0.1, 0.5, 1200), T(392, 0.4, 'triangle', 0.07, 660)],
        'engine.shift': [T(220, 0.05, 'square', 0.07, 150), N(0.05, 0.05, 2400)],
        'engine.backfire': [N(0.16, 0.12, 380), T(140, 0.09, 'triangle', 0.1, 80), N(0.09, 0.08, 520, 'bandpass', 0.055)],
        'engine.blowoff': [N(0.11, 0.26, 2800, 'bandpass', 0, 1.4)],
        'pass.post': [W(1.5, 0.24, 1700, 0.4), W(0.4, 0.18, 6500, 0.45, 0.02, 0.6, 'highpass')],
        'pass.bridge': [W(2.8, 0.6, 420, 0.45), W(1.1, 0.45, 2600, 0.5, 0.06), W(0.3, 0.35, 7000, 0.5, 0.1, 0.6, 'highpass'), T(70, 0.5, 'sine', 0.4, 44, 0.12)],
        'pass.stand': [W(1.6, 0.75, 900, 0.45), W(0.9, 0.7, 2300, 0.5, 0.04, 0.6), W(0.28, 0.5, 6000, 0.45, 0.1, 0.6, 'highpass')],
        'nitro.ignite': [T(150, 0.45, 'sine', 0.24, 46), W(0.3, 0.55, 1500, 0.2, 0.02, 0.5), W(0.2, 0.7, 5200, 0.35, 0.04, 0.6, 'highpass')],
        'firework.burst': [T(95, 0.35, 'sine', 0.2, 40), N(0.3, 0.3, 700, 'lowpass'), N(0.14, 0.9, 4200, 'highpass', 0.1), N(0.08, 0.7, 7500, 'highpass', 0.35)],
        'confetti.pop': [N(0.3, 0.07, 2400), T(520, 0.09, 'triangle', 0.1, 190), W(0.1, 0.6, 6500, 0.2, 0.05, 0.6, 'highpass')],
        'garage.light': [N(0.14, 0.05, 1800), T(100, 0.7, 'triangle', 0.06, 98, 0.03), N(0.05, 0.03, 5200, 'highpass', 0.09)],
        'photo.shutter': [N(0.2, 0.025, 4800, 'highpass'), N(0.14, 0.04, 2600, 'bandpass', 0.07, 2), T(1900, 0.03, 'square', 0.03, 900, 0.07)]
    };
    for (const id of ['vektor', 'kobalt', 'lumen', 'tundra', 'softeis', 'maehkoenig', 'couch', 'bertha']) AD.SYNTH_FALLBACK['horn.' + id] = HORN;

    /* Live loops: filtered noise and/or one oscillator. level is the gain at handle gain 1. */
    AD.SYNTH_LOOPS = {
        'tyre.squeal': { osc: ['sawtooth', 620], filter: ['bandpass', 1650, 6], level: 0.12 },
        'scrape.metal': { filter: ['bandpass', 2600, 1.5], level: 0.1 },
        'weapon.flame_loop': { filter: ['bandpass', 700, 0.8], level: 0.12 },
        'weapon.hole_loop': { osc: ['sine', 60], filter: ['lowpass', 300, 0.7], level: 0.12 },
        'amb.wind': { filter: ['bandpass', 500, 0.4], level: 0.05 },
        'amb.sea': { filter: ['lowpass', 400, 0.5], level: 0.06 },
        'amb.forest': { filter: ['bandpass', 1800, 0.5], level: 0.03 },
        'amb.machinery': { osc: ['sawtooth', 50], filter: ['lowpass', 180, 0.7], level: 0.05 },
        'amb.city': { filter: ['lowpass', 320, 0.5], level: 0.05 },
        'amb.snow': { filter: ['highpass', 900, 0.5], level: 0.025 },
        'amb.desert': { filter: ['bandpass', 380, 0.5], level: 0.05 },
        'amb.crowd': { filter: ['bandpass', 1500, 0.5], level: 0.03 },
        'tyre.roll': { filter: ['bandpass', 1900, 0.7], level: 0.05 },
        'tyre.gravel': { filter: ['bandpass', 1500, 1.2], level: 0.09 },
        'tyre.spray': { filter: ['highpass', 2600, 0.7], level: 0.085 },
        'air.rush': { filter: ['highpass', 900, 0.7], level: 0.055 },
        'kerb.rumble': { osc: ['square', 34], filter: ['lowpass', 420, 0.9], level: 0.13 }
    };

    AD.createSampleBank = function (ctx, bus, options) {
        const opts = options || {};
        const conn = typeof navigator !== 'undefined' ? navigator.connection : null;
        const lazy = !!(opts.lazy || (conn && conn.saveData));
        const buses = bus && typeof bus.connect === 'function' ? { sfx: bus } : (bus || {});
        const st = { asked: 0, loaded: 0, failed: 0, fallback: 0, dropped: 0, voices: 0, manifestFailed: false };
        const buffers = new Map();          // path -> AudioBuffer | null (failed)
        const jobs = new Map();             // path -> Promise
        const requested = new Set();        // groups already queued by play()
        const lastPick = new Map();         // group -> index of the member played last (never twice in a row)
        const queue = [];
        const handles = new Set();
        let running = 0, manifest = null, manifestP = null, disposed = false;

        const noise = (function () {
            const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const data = buffer.getChannelData(0);
            let seed = 123456789;
            for (let i = 0; i < data.length; i++) {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                data[i] = (seed / 2147483648) - 1;
            }
            return buffer;
        })();

        function decode(bytes) {
            return new Promise((resolve, reject) => {
                const p = ctx.decodeAudioData(bytes, resolve, reject);
                if (p && typeof p.then === 'function') p.then(resolve, reject);
            });
        }

        function pump() {
            while (running < CONCURRENCY && queue.length && !disposed) {
                const job = queue.shift();
                running++;
                job.run().then(() => { running--; pump(); }, () => { running--; pump(); });
            }
        }
        function enqueue(prio, run) {
            let i = queue.length;
            while (i > 0 && queue[i - 1].prio > prio) i--;
            queue.splice(i, 0, { prio: prio, run: run });
            pump();
        }

        function fetchBuffer(path, prio) {
            if (buffers.has(path)) return Promise.resolve(buffers.get(path));
            if (jobs.has(path)) return jobs.get(path);
            if (!AD.assets || typeof AD.assets.fetchBytes !== 'function') { buffers.set(path, null); st.failed++; return Promise.resolve(null); }
            st.asked++;
            const promise = new Promise(resolve => {
                enqueue(prio === undefined ? 50 : prio, () => AD.assets.fetchBytes(ROOT + path).then(decode).then(buffer => {
                    if (disposed) { resolve(null); return; }
                    buffers.set(path, buffer); st.loaded++; resolve(buffer);
                }).catch(() => { buffers.set(path, null); st.failed++; resolve(null); }));
            });
            jobs.set(path, promise);
            return promise;
        }

        function loadManifest() {
            if (manifest) return Promise.resolve(manifest);
            if (!manifestP) {
                if (!AD.assets || typeof AD.assets.fetchJson !== 'function') { st.manifestFailed = true; return Promise.resolve(null); }
                manifestP = AD.assets.fetchJson(ROOT + 'manifest.json').then(m => {
                    if (!disposed && m && m.version === 1) manifest = m; else st.manifestFailed = true;
                    return manifest;
                }).catch(() => { st.failed++; st.manifestFailed = true; return null; });
            }
            return manifestP;
        }

        function load(groups, prio) {
            return loadManifest().then(m => {
                if (!m) return 0;
                const all = [];
                for (const g of groups) for (const p of ((m.sfx && m.sfx[g]) || [])) all.push(fetchBuffer(p, prio));
                return Promise.all(all).then(list => list.filter(Boolean).length);
            });
        }
        function loadEngine(carId, layers, prio) {
            return loadManifest().then(m => {
                const set = m && m.engine && m.engine[carId];
                if (!set) return null;
                return Promise.all((layers || ['idle', 'low', 'mid', 'high']).map(l => set[l] ? fetchBuffer(set[l], prio) : Promise.resolve(null)));
            });
        }
        function engineLayers(carId, layers) {
            const set = manifest && manifest.engine && manifest.engine[carId];
            if (!set) return null;
            const out = {};
            for (const l of (layers || ['idle', 'low', 'mid', 'high'])) {
                const b = set[l] ? buffers.get(set[l]) : null;
                if (!b) return null;
                out[l] = b;
            }
            return out;
        }
        function members(group) {
            const list = (manifest && manifest.sfx && manifest.sfx[group]) || [];
            const out = [];
            for (const p of list) { const b = buffers.get(p); if (b) out.push(b); }
            return out;
        }
        /* A random member that differs from the one played last, so a pop or a shift never sounds twice the same. */
        function pick(group, n) {
            let i = Math.floor(Math.random() * n);
            if (n > 1 && i === lastPick.get(group)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
            lastPick.set(group, i);
            return i;
        }
        function has(group) { return members(group).length > 0; }
        function request(group) {
            if (requested.has(group) || !manifest) { if (!manifest) loadManifest(); return; }
            requested.add(group);
            load([group], 40);
        }

        /* Which input of the stage a group belongs to, and how much of the reverb it gets. */
        const ROUTES = [[/^amb\./, 'amb', 0], [/^(ui\.|sting\.|roulette\.|turbo\.tick|fanfare\.|stinger\.|jingle\.|weapon\.rocket_lock|photo\.|garage\.)/, 'ui', 0],
            [/^(explosion\.|bomb\.blast)/, 'hit', 0.5], [/^(crowd\.|animal\.|zombie\.|spider\.|firework\.|confetti\.)/, 'world', 0.42], [/^pass\./, 'world', 0.3],
            [/^(impact\.|crate\.|prop\.|horn\.|weapon\.|land\.|weather\.thunder)/, 'sfx', 0.3], [/^engine\./, 'engine', 0.14]];
        function route(group) {
            for (const r of ROUTES) if (r[0].test(group)) return r;
            return null;
        }
        function destination(group, o) {
            const r = route(group);
            const key = o.bus || (r ? r[1] : 'sfx');
            return buses[key] || buses.sfx || null;
        }
        function gainNode(value, at) {
            const g = ctx.createGain();
            g.gain.value = value;
            return g;
        }

        /* Wires [src] -> optional lowpass -> gain -> optional pan -> bus (+ reverb send). */
        function chain(src, group, o, level, dest) {
            let tail = src, filter = null, pan = null;
            if (o.lowpass) {
                filter = ctx.createBiquadFilter();
                filter.type = 'lowpass'; filter.frequency.value = o.lowpass;
                tail.connect(filter); tail = filter;
            }
            const gain = gainNode(level);
            tail.connect(gain); tail = gain;
            if (typeof ctx.createStereoPanner === 'function' && o.pan) {
                pan = ctx.createStereoPanner(); pan.pan.value = clamp(o.pan, -1, 1);
                tail.connect(pan); tail = pan;
            }
            if (dest) tail.connect(dest);
            let send = null;
            const r = o.send === undefined ? route(group) : null;
            const wet = o.send === undefined ? (r ? r[2] + (o.far ? 0.15 : 0) : 0) : o.send;
            if (wet && buses.send) { send = gainNode(wet); tail.connect(send); send.connect(buses.send); }
            return { gain: gain, filter: filter, pan: pan, send: send, tail: tail };
        }

        function trim(group) { return Math.pow(10, (AD.GROUP_GAIN_DB[group] || 0) / 20); }

        function handleFor(parts, level, stopNow, rateParam) {
            const now = () => ctx.currentTime;
            const h = {
                synth: false, ended: false,
                setGain(v, tc) { if (!h.ended) parts.gain.gain.setTargetAtTime(Math.max(0, v) * level, now(), tc || 0.05); },
                setRate(v, tc) { if (!h.ended && rateParam) rateParam(v, tc || 0.05); },
                setPan(v) { if (parts.pan && !h.ended) parts.pan.pan.setTargetAtTime(clamp(v, -1, 1), now(), 0.08); },
                setLowpass(v) { if (parts.filter && !h.ended) parts.filter.frequency.setTargetAtTime(v, now(), 0.08); },
                stop(fade) {
                    if (h.ended) return;
                    h.ended = true;
                    const t = now(), f = fade === undefined ? 0.05 : fade;
                    try { parts.gain.gain.cancelScheduledValues(t); parts.gain.gain.setTargetAtTime(0, t, Math.max(0.005, f / 3)); } catch (_) { /* gone */ }
                    stopNow(t + f + 0.03);
                }
            };
            return h;
        }

        function release(h, nodes) {
            handles.delete(h);
            st.voices = Math.max(0, st.voices - 1);
            for (const n of nodes) { try { n.disconnect(); } catch (_) { /* already gone */ } }
        }

        function playSample(group, buf, o) {
            const src = ctx.createBufferSource();
            src.buffer = buf; src.loop = !!o.loop;
            const rate = (o.rate || 1) * (o.vary ? 1 + (Math.random() - 0.5) * 2 * o.vary : 1);
            src.playbackRate.value = rate;
            const level = trim(group);
            const parts = chain(src, group, o, (o.gain === undefined ? 1 : o.gain) * level, destination(group, o));
            const h = handleFor(parts, level, t => { try { src.stop(t); } catch (_) { /* not started */ } }, (v, tc) => src.playbackRate.setTargetAtTime(v, ctx.currentTime, tc));
            src.onended = () => { h.ended = true; release(h, [src, parts.gain, parts.pan, parts.filter, parts.send].filter(Boolean)); };
            const at = ctx.currentTime + (o.delay || 0);
            src.start(at, o.offset && buf.duration > 0 ? (o.offset % buf.duration) : 0);
            if (o.dur && !o.loop) h.stopAt = at + o.dur;
            if (o.dur) { try { parts.gain.gain.setTargetAtTime(0, at + o.dur, 0.06); src.stop(at + o.dur + 0.3); } catch (_) { /* ignored */ } }
            st.voices++; handles.add(h);
            return h;
        }

        function oneShot(kind, level, dur, f, type, sweep, q, delay, o, rise) {
            const at = ctx.currentTime + (delay || 0) + (o.delay || 0);
            let src;
            if (kind === 't') {
                src = ctx.createOscillator();
                src.type = type; src.frequency.setValueAtTime(f, at);
                if (sweep) src.frequency.exponentialRampToValueAtTime(Math.max(30, sweep), at + dur);
            } else {
                src = ctx.createBufferSource(); src.buffer = noise;
            }
            let tail = src;
            if (kind === 'n') {
                const filter = ctx.createBiquadFilter();
                filter.type = type; filter.frequency.value = (f || 900) * (rise ? o.rate || 1 : 1); filter.Q.value = q || 1;
                src.connect(filter); tail = filter;
            }
            const g = ctx.createGain();
            const peak = Math.max(0.001, level * (o.gain === undefined ? 1 : o.gain));
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(peak, at + (rise ? dur * rise : (kind === 't' ? 0.008 : 0.004)));
            g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
            tail.connect(g);
            const dest = o.dest || destination('', o);
            let last = g;
            if (typeof ctx.createStereoPanner === 'function' && o.pan) {
                const pan = ctx.createStereoPanner(); pan.pan.value = clamp(o.pan, -1, 1);
                g.connect(pan); last = pan;
            }
            if (dest) last.connect(dest);
            let send = null;
            if (o.wet && buses.send) { send = gainNode(o.wet); last.connect(send); send.connect(buses.send); }
            st.voices++;
            src.onended = () => { st.voices = Math.max(0, st.voices - 1); try { src.disconnect(); g.disconnect(); if (last !== g) last.disconnect(); if (send) send.disconnect(); } catch (_) { /* gone */ } };
            /* a different slice of the noise every time */
            src.start(at, kind === 'n' ? Math.random() * 0.4 : 0); src.stop(at + dur + 0.03);
        }
        const tone = (f, d, type, level, sweep, o) => { if (!disposed && st.voices < MAX_VOICES) oneShot('t', level, d, f, type || 'triangle', sweep, 0, 0, o || {}); };
        const noiseHit = (level, d, f, type, o, q) => { if (!disposed && st.voices < MAX_VOICES) oneShot('n', level, d, f, type || 'bandpass', 0, q, 0, o || {}); };

        function playRecipe(group, options) {
            const recipe = AD.SYNTH_FALLBACK[group];
            const r = route(group);
            const o = Object.assign({ dest: destination(group, options), wet: options.send === undefined ? (r ? r[2] : 0) : options.send }, options);
            if (recipe) {
                for (const s of recipe) {
                    if (st.voices >= MAX_VOICES) { st.dropped++; break; }
                    if (s[0] === 't') oneShot('t', s[4], s[2], s[1], s[3], s[5], 0, s[6], o);
                    else oneShot('n', s[1], s[2], s[3], s[4], 0, s[6], s[5], o, s[7]);
                }
            }
            return { synth: true, ended: false, setGain() {}, setRate() {}, setPan() {}, setLowpass() {}, stop() {} };
        }

        function playLoopRecipe(group, o) {
            const spec = AD.SYNTH_LOOPS[group];
            if (!spec) return { synth: true, ended: false, setGain() {}, setRate() {}, setPan() {}, setLowpass() {}, stop() {} };
            const src = ctx.createBufferSource();
            src.buffer = noise; src.loop = true;
            let tail = src, filter = null, osc = null;
            if (spec.filter) {
                filter = ctx.createBiquadFilter();
                filter.type = spec.filter[0]; filter.frequency.value = spec.filter[1]; filter.Q.value = spec.filter[2];
                src.connect(filter); tail = filter;
            }
            const mix = ctx.createGain();
            tail.connect(mix);
            if (spec.osc) {
                osc = ctx.createOscillator();
                osc.type = spec.osc[0]; osc.frequency.value = spec.osc[1];
                if (spec.filter && src) { osc.connect(filter); mix.gain.value = 1; }
                else osc.connect(mix);
                osc.start();
            }
            const parts = chain(mix, group, o, (o.gain === undefined ? 1 : o.gain) * spec.level, destination(group, o));
            const level = spec.level;
            const h = handleFor(parts, level, t => { try { src.stop(t); if (osc) osc.stop(t); } catch (_) { /* gone */ } }, (v, tc) => {
                if (osc) osc.frequency.setTargetAtTime(spec.osc[1] * v, ctx.currentTime, tc);
                if (filter) filter.frequency.setTargetAtTime(spec.filter[1] * v, ctx.currentTime, tc);
            });
            h.synth = true;
            src.onended = () => { h.ended = true; release(h, [src, osc, mix, filter, parts.gain, parts.pan, parts.send].filter(Boolean)); };
            src.start();
            st.voices++; handles.add(h);
            return h;
        }

        function play(group, options) {
            const o = options || {};
            if (disposed || !ctx) return null;
            if (st.voices >= MAX_VOICES) { st.dropped++; return null; }
            const list = members(group);
            if (list.length) return playSample(group, list[pick(group, list.length)], o);
            if (lazy || !requested.has(group)) request(group);
            st.fallback++;
            return o.loop ? playLoopRecipe(group, o) : playRecipe(group, o);
        }

        return {
            noise: noise,
            manifest() { return manifest; },
            ready() { return loadManifest(); },
            load: load, loadEngine: loadEngine, engineLayers: engineLayers,
            fetchBuffer: fetchBuffer, buffer(path) { return buffers.get(path) || null; },
            /* Shared decode cache for the music runtime: a pack path, or a random member of an sfx group. */
            // A requested scene must not wait behind bulk effect preloads.
            musicBuffer(path) { return fetchBuffer(path, 0); },
            groupBuffer(group) {
                return load([group], 30).then(() => {
                    const list = members(group);
                    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
                });
            },
            has: has, play: play, tone: tone, noiseHit: noiseHit,
            lazy: lazy,
            groups() { return manifest && manifest.sfx ? Object.keys(manifest.sfx) : []; },
            stats() { return { samples: st.loaded, failed: st.failed, fallback: st.fallback, dropped: st.dropped, voices: st.voices, queued: queue.length }; },
            dispose() {
                disposed = true;
                queue.length = 0;
                for (const h of Array.from(handles)) { try { h.stop(0); } catch (_) { /* gone */ } }
                handles.clear(); buffers.clear(); jobs.clear();
            }
        };
    };
})();
