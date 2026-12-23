/* Aura Drift - per-biome look, terrain rules and scatter tables (data only, no THREE, no DOM), and in
 * a second block the canvas painters of the roadside boards.
 *
 * LOOK[biome]   light, sky, fog and grade for the 3D renderer (render3d, sky, road, terrain).
 *   sunEl/sunAz  degrees; the light comes FROM that direction (az 0 = +x, 90 = +z in three space)
 *   sun/skyTop/skyHorizon/fog  hex colours; fogFar metres; fogNear is a fraction of fogFar
 *   hemiSky/hemiGround/hemi    ambient dome light colours and intensity
 *   sunPower     directional light intensity; env = image based light intensity
 *   exposure/bloom/grade       tone mapping exposure, bloom strength, named grade tint
 *   tone         optional tone mapper: 'aces' (default), 'agx' or 'neutral'
 *   ground       colour of the flat stand-in ground and the far terrain blend
 *   terrain      vertex colour palette { low, mid, high, rock } for T3.3
 *   headlights   headlamp emission for cars (night biomes burn bright)
 *   wet          base road wetness 0..1
 *   glow         optional multiplier on the emissive intensity of prop windows and lamps (default 1.5 at night, 1.1 by day)
 *   roadLift     base road albedo multiplier, roadCoat clearcoat multiplier (both optional, default 1)
 * TERRAIN[biome] height rules (metres), interpreted by terrain.js.
 * SCATTER[biome] prop name -> { min, max, rate } : band from the road edge, count per 100 m per side. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    function look(o) {
        return Object.assign({ fogNear: 0.18, sunAz: 205, hemi: 1.0, sunPower: 3.0, env: 1.0, wet: 0, night: false, headlights: 0.6 }, o);
    }

    AD.LOOK = {
        alpine: look({
            time: 'golden morning', sunEl: 28, sunAz: 212, sun: '#ffe1af', skyTop: '#1976bb', skyHorizon: '#ffdfb4', fog: '#aac6dc', fogFar: 735, fogNear: .08,
            exposure: 1.0, bloom: 0.3, grade: 'warm', hemiSky: '#9cc6ec', hemiGround: '#5a5043', hemi: 1.15, sunPower: 3.7, ground: '#397361',
            terrain: { low: '#377657', mid: '#7ba65a', high: '#a4a99e', rock: '#727780' }
        }),
        desert: look({
            time: 'late afternoon', sunEl: 18, sunAz: 150, sun: '#ffc37d', skyTop: '#327eaf', skyHorizon: '#ffb478', fog: '#e4ada1', fogFar: 860, fogNear: .09,
            exposure: 1.0, bloom: 0.32, grade: 'orange', hemiSky: '#8fbbe0', hemiGround: '#a8654c', hemi: 1.12, sunPower: 3.8, ground: '#c28a4c',
            terrain: { low: '#bf724b', mid: '#e8a55e', high: '#e49d6e', rock: '#94474b' }
        }),
        harbour: look({
            time: 'blue hour neon', sunEl: 10, sunAz: 250, sun: '#aecaff', skyTop: '#0e284a', skyHorizon: '#fa846f', fog: '#32516c', fogFar: 820, fogNear: 0.12,
            exposure: 1.0, bloom: 0.48, grade: 'teal-magenta', hemiSky: '#4a5c96', hemiGround: '#1e1e2c', hemi: 1.05, sunPower: 2.7, env: 1.0,
            ground: '#222b3b', night: true, headlights: 1.6, wet: 0.7, roadCoat: 0.5, roadLift: 0.66,
            terrain: { low: '#222c3c', mid: '#2c3a50', high: '#3d4c62', rock: '#4a5568' }
        }),
        salt: look({
            time: 'low white sun', sunEl: 14, sunAz: 170, sun: '#fff0d8', skyTop: '#2867bd', skyHorizon: '#f3bcb6', fog: '#d3c4cf', fogFar: 1500, fogNear: .24,
            exposure: .80, bloom: 0.26, grade: 'pastel', hemiSky: '#a2c8e6', hemiGround: '#a89c92', hemi: 0.95, sunPower: 3.0, ground: '#d2cfc4',
            terrain: { low: '#dcd9cd', mid: '#e9e5d9', high: '#f3efe4', rock: '#b9a7a0' }
        }),
        forest: look({
            time: 'dawn mist', sunEl: 22, sunAz: 235, sun: '#ffe1ae', skyTop: '#297fa1', skyHorizon: '#ffe4bf', fog: '#92b8af', fogFar: 400, fogNear: 0.07,
            exposure: 1.0, bloom: 0.3, grade: 'green-gold', hemiSky: '#86b8e0', hemiGround: '#38362e', hemi: 1.2, sunPower: 3.5, ground: '#215043', wet: 0.2,
            terrain: { low: '#185644', mid: '#4b894e', high: '#839c60', rock: '#56605b' }
        }),
        industry: look({
            time: 'sulphur dusk', sunEl: 10, sunAz: 195, sun: '#ffad72', skyTop: '#152847', skyHorizon: '#ff7641', fog: '#785963', fogFar: 620, fogNear: .11,
            exposure: 1.02, bloom: 0.5, grade: 'sodium', hemiSky: '#5a86b4', hemiGround: '#2c2a38', hemi: 1.3, sunPower: 3.0, ground: '#3a3d41',
            night: true, headlights: 1.3,
            terrain: { low: '#383b3e', mid: '#46494d', high: '#5a5d60', rock: '#63564d' }
        }),
        glacier: look({
            time: 'polar night, aurora', sunEl: 12, sunAz: 225, sun: '#f4f6ff', skyTop: '#080f20', skyHorizon: '#2a3e4e', fog: '#1a2028', fogFar: 750,
            exposure: 1.05, bloom: 0.5, grade: 'ice', hemiSky: '#a4aebe', hemiGround: '#3a3e48', hemi: 1.1, sunPower: 3.8, env: 0.3, ground: '#8a929e',
            night: true, headlights: 1.5,
            terrain: { low: '#b0b8c4', mid: '#d2dae4', high: '#f2f6fa', rock: '#4c5868' }
        }),
        metro: look({
            time: 'midnight neon', sunEl: 10, sunAz: 270, sun: '#9aa6d0', skyTop: '#090b17', skyHorizon: '#34304a', fog: '#14151c', fogFar: 620, fogNear: 0.2,
            exposure: 1.22, bloom: 0.7, grade: 'magenta', hemiSky: '#46547a', hemiGround: '#23242c', hemi: 1.45, sunPower: 2.4, env: 0.9, ground: '#3c3f4c',
            night: true, headlights: 2.2, wet: 0.85, roadLift: 0.62, roadCoat: 0.6, glow: 0.53,
            terrain: { low: '#2e3140', mid: '#383c4c', high: '#4c5163', rock: '#3c3c4a' }
        })
    };

    /* Height rules; every amplitude and wavelength is in metres. */
    AD.TERRAIN = {
        alpine: { kind: 'hills', amp: 90, wave: 900, ridged: { amp: 220, from: 400 }, flat: true },
        desert: { kind: 'dunes', amp: 18, wave: 240, mesas: { from: 180, quant: 30, amp: 90 } },
        harbour: { kind: 'flat', base: -0.4, water: { depth: -7, side: 'outer', from: 18, to: 40 } },
        salt: { kind: 'flat', base: -0.3, ring: { from: 900, amp: 120 } },
        forest: { kind: 'rolling', amp: 28, wave: 500 },
        industry: { kind: 'embankments', amp: 6, heaps: { from: 200, amp: 30 } },
        glacier: { kind: 'ridged', amp: 70, wave: 520 },
        metro: { kind: 'flat', base: -0.2 }
    };

    function band(min, max, rate) { return { min: min, max: max, rate: rate }; }
    /* The cheap plant models (pine_a, pine_b, oak, birch, cactus_a, cactus_b, snow_pine, palm_oasis) are not
       scattered beside the road any more: the detailed flora pack draws the trees in that band. The cheap
       models live on as far silhouettes in the BACKDROP below, where nobody sees the detail any more. */
    AD.SCATTER = {
        alpine: { rock_a: band(8, 120, 1.2), rock_b: band(20, 200, 0.8), flower_meadow: band(8, 95, 1.4), chalet: band(40, 180, 0.08), hay_barn: band(28, 160, 0.09), cablecar_pylon: band(80, 260, 0.05), trail_marker: band(10, 70, 0.6), snow_gauge: band(14, 110, 0.35), summit_cross: band(24, 150, 0.05), alpine_campfire: band(14, 80, 0.07), alpine_signpost: band(8, 60, 0.3) },
        desert: { boulder: band(9, 150, 0.9), mesa_rock: band(60, 400, 0.2), rock_arch: band(45, 320, 0.14), water_tower: band(40, 200, 0.05), windmill_pump: band(30, 200, 0.08), sunshade: band(30, 160, 0.16), anemometer: band(16, 120, 0.22), adobe_house: band(30, 190, 0.07), desert_noria: band(26, 150, 0.07), desert_market_stall: band(16, 110, 0.18) },
        harbour: { container_stack: band(12, 130, 0.95), crane: band(52, 220, 0.1), lighthouse: band(200, 300, 0.02), fishing_boat: band(42, 200, 0.16), tugboat: band(40, 190, 0.14), buoy_cluster: band(22, 140, 0.35), neon_sign: band(8, 52, 0.28), signal_mast: band(28, 180, 0.22), storm_lantern: band(9, 55, 0.45), harbour_tower: band(40, 200, 0.05), harbour_cargo_ship: band(46, 230, 0.045), harbour_crate_pile: band(9, 60, 0.5) },
        salt: { salt_crystal: band(8, 200, 1.2), geyser_pool: band(22, 160, 0.12), radar_dome: band(45, 240, 0.06), rover: band(30, 200, 0.03), flag: band(15, 100, 0.1), wind_turbine: band(45, 260, 0.07), salt_windpump: band(22, 150, 0.06), salt_bag_stack: band(9, 70, 0.25) },
        forest: { fern_glade: band(7, 85, 1.6), mushroom_cluster: band(6, 40, 1), log_pile: band(10, 70, 0.2), hunting_hide: band(20, 80, 0.06), watermill: band(26, 130, 0.08), lookout_tower: band(24, 150, 0.07), forest_sawmill: band(24, 130, 0.14), forest_woodcart: band(9, 70, 0.22) },
        industry: { silo: band(20, 200, 0.2), smokestack: band(60, 300, 0.1), cooling_tower: band(55, 280, 0.09), chem_tank: band(18, 130, 0.16), pipes: band(10, 80, 0.4), forklift: band(12, 60, 0.1), pylon: band(40, 260, 0.1), gasometer: band(30, 190, 0.07), industry_mixer: band(22, 140, 0.07), industry_barrel_stack: band(9, 60, 0.3) },
        glacier: { ice_block: band(8, 120, 1), ice_spire: band(12, 150, 0.85), ice_arch: band(30, 160, 0.1), igloo: band(20, 120, 0.06), snow_cat: band(16, 95, 0.12), research_station: band(80, 260, 0.06), snow_fence: band(12, 46, 0.5), radio_mast: band(40, 220, 0.06), glacier_hot_spring: band(18, 120, 0.17), flag_markers: band(8, 60, 0.45) },
        metro: {
            skyscraper_a: band(20, 95, 1.15), skyscraper_b: band(20, 95, 1.05), skyscraper_c: band(38, 170, 1.0), billboard: band(8, 30, 0.2),
            street_lamp: band(6.5, 7.5, 1), food_truck: band(9, 28, 0.12), taxi: band(8, 28, 0.2), metro_entrance: band(10, 38, 0.16), arcade_kiosk: band(9, 34, 0.18), holo_arrow: band(30, 90, 0.35),
            ferris_wheel: band(30, 160, 0.05), metro_steam_vent: band(8, 40, 0.4), metro_bus_stop: band(8, 36, 0.2)
        }
    };

    /* Props whose features stand on the ground (pool water, fire pit) need level pads, and the scatter band rarely
       hits one. A second deterministic pass with its own RNG tops them up; the main scatter stream stays untouched,
       so every other placement keeps its position. */
    AD.SCATTER_EXTRA = {
        alpine: [{ name: 'alpine_campfire', min: 14, max: 80, want: 5 }],
        glacier: [{ name: 'glacier_hot_spring', min: 18, max: 120, want: 6 }]
    };
    /* Ground plants: expected count per 100 m of track and side; min and max are metres beyond the road
       edge, as in SCATTER. `even` plants (planters, slabs) skip the patchiness.
       The shrub-like models (dwarf pine, sagebrush, sapling, shrub, hedge, samphire, arctic willow,
       planter palm) are the cheap stand-ins of the detailed flora pack and therefore wait far out: from
       there on nobody sees the detail any more. A stand-in keeps that distance from the whole loop,
       not only from the stretch it was placed on, so a track that passes twice cannot push a crude
       shrub into the near field of the other stretch. */
    const PLANT_SEG = 100;
    function plant(min, max, rate, even, standIn) { return { min: min, max: max, rate: rate, grove: !even, standIn: !!standIn }; }
    /* Patchiness along the track: 0.35 to 1.65, smooth over about 240 m, different per plant and side. */
    function groveAt(k, side, name) {
        const x = k * PLANT_SEG / 240 + (side > 0 ? 17 : 0), seed = AD.hashString(name), i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
        const h = n => { let v = Math.imul((n | 0) ^ seed, 0x9e3779b1); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return (v >>> 0) / 4294967296; };
        return 0.35 + 1.3 * (h(i) + (h(i + 1) - h(i)) * u);
    }
    AD.SCATTER_PLANTS = {
        alpine: { alpine_meadow_clump: plant(6.5, 60, 9), alpine_dwarf_pine: plant(95, 180, 3, false, true) },
        desert: { desert_grass_tussock: plant(6.5, 80, 8), desert_sagebrush: plant(95, 175, 5, false, true) },
        harbour: { harbour_reed_clump: plant(7, 55, 6), harbour_planter_palm: plant(95, 150, 1.2, true, true) },
        salt: { salt_dry_tuft: plant(7, 70, 5.5), salt_samphire: plant(95, 160, 3.7, false, true) },
        forest: { forest_berry_bush: plant(95, 175, 4.3, false, true), forest_sapling: plant(95, 175, 3.6, false, true) },
        industry: { industry_weed_patch: plant(7, 60, 8.8, true), industry_shrub: plant(95, 165, 5.2, false, true) },
        glacier: { glacier_snow_grass: plant(7, 60, 2.8), glacier_arctic_willow: plant(95, 160, 1.8, false, true) },
        metro: { metro_planter_grass: plant(7, 34, 1.8, true), metro_hedge: plant(95, 140, 1, true, true) }
    };
    /* The far silhouettes beyond the SCATTER bands: tall heroes on the horizon (drawn out to 1.8 x
       propRadius). The cheap plant models live here and nowhere else: beside the road the detailed
       flora pack draws the trees. A `far` band is a distance from the whole loop, not only from the
       stretch the prop was placed on, so a track that passes twice keeps a crude tree out of the
       near field of the other stretch. The heroes keep the plain band: they may stand near. */
    function farBand(min, max, rate, scale) { return { min: min, max: max, rate: rate, scale: scale || 1, far: true }; }
    function heroBand(min, max, rate, scale) { return { min: min, max: max, rate: rate, scale: scale || 1 }; }
    AD.BACKDROP = {
        alpine: { pine_a: farBand(170, 460, 2.0, 1.7), pine_b: farBand(190, 520, 1.4, 1.6), rock_b: heroBand(220, 520, 0.7, 2.6), hay_barn: heroBand(180, 420, 0.06, 1.5), cablecar_pylon: heroBand(300, 700, 0.05, 1.4), summit_cross: heroBand(180, 460, 0.08, 1.6) },
        desert: { mesa_rock: heroBand(280, 900, 0.3, 2.4), rock_arch: heroBand(220, 760, 0.18, 2.1), palm_oasis: farBand(180, 460, 0.08, 1.6), cactus_a: farBand(190, 520, 0.5, 1.5), cactus_b: farBand(200, 520, 0.35, 1.4), windmill_pump: heroBand(160, 500, 0.03, 1.4), adobe_house: heroBand(160, 460, 0.06, 1.4) },
        harbour: { crane: heroBand(220, 600, 0.1, 1.4), lighthouse: heroBand(300, 800, 0.02, 1.5), container_stack: heroBand(150, 420, 0.3, 1.6), tugboat: heroBand(160, 480, 0.08, 1.4), harbour_tower: heroBand(240, 620, 0.04, 1.5), harbour_cargo_ship: heroBand(210, 620, 0.05, 1.3) },
        salt: { salt_crystal: heroBand(220, 700, 0.5, 3.0), radar_dome: heroBand(220, 680, 0.06, 1.8), flag: heroBand(150, 500, 0.04, 2.0), wind_turbine: heroBand(200, 700, 0.1, 1.7) },
        forest: { oak: farBand(160, 380, 2.6, 1.6), birch: farBand(170, 400, 1.8, 1.5), watermill: heroBand(150, 340, 0.05, 1.5), lookout_tower: heroBand(150, 380, 0.08, 1.5) },
        industry: { smokestack: heroBand(280, 800, 0.14, 1.5), cooling_tower: heroBand(240, 760, 0.12, 1.6), silo: heroBand(200, 520, 0.2, 1.6), pylon: heroBand(260, 800, 0.12, 1.5), gasometer: heroBand(260, 720, 0.08, 1.6) },
        glacier: { ice_arch: heroBand(200, 520, 0.06, 2.2), ice_spire: heroBand(180, 520, 0.35, 2.0), snow_pine: farBand(165, 440, 1.6, 1.6), research_station: heroBand(320, 640, 0.02, 1.6), radio_mast: heroBand(260, 700, 0.06, 1.5) },
        metro: { skyscraper_a: heroBand(150, 520, 1.3, 1.5), skyscraper_b: heroBand(150, 520, 1.1, 1.5), skyscraper_c: heroBand(170, 560, 1.1, 1.5), ferris_wheel: heroBand(200, 560, 0.04, 1.6) }
    };
    AD.scatterExtra = function (track, biomeId, out, tryPlace) {
        for (const e of AD.SCATTER_EXTRA[biomeId] || []) {
            const lr = AD.rng(AD.hashString(track.id + '/extra/' + e.name + '/' + track.seed));
            let have = out.filter(p => p.name === e.name).length;
            for (let i = 0; i < 1500 && have < e.want; i++) {
                const s = lr() * track.length, dist = e.min + (e.max - e.min) * Math.pow(lr(), 1.45), sd = lr() < 0.5 ? -1 : 1, p = AD.pointAt(track, s), o = sd * (p.halfWidth + dist);
                if (tryPlace(e.name, s, sd, dist, p.x + p.nx * o, p.y + p.ny * o, { minDist: e.min, yawR: lr(), scR: lr(), tint: lr() })) have++;
            }
        }
        /* Plants come last and draw from a stream of their own: the main scatter stream above stays
           untouched, so a plant never moves a prop that was placed before. A plant yields where
           something already stands. */
        const plants = AD.SCATTER_PLANTS[biomeId] || {}, names = Object.keys(plants);
        const prng = AD.rng(AD.hashString(track.id + '/plants/' + track.seed)), segs = Math.ceil(track.length / PLANT_SEG);
        for (let k = 0; k < segs; k++) for (const side of [-1, 1]) for (const name of names) {
            const b = plants[name], count = Math.floor(b.rate * (b.grove ? groveAt(k, side, name) : 1) + prng());
            for (let i = 0; i < count; i++) {
                const s = k * PLANT_SEG + prng() * PLANT_SEG, dist = b.min + (b.max - b.min) * Math.pow(prng(), 1.45), p = AD.pointAt(track, s), off = side * (p.halfWidth + dist);
                tryPlace(name, s, side, dist, p.x + p.nx * off, p.y + p.ny * off, { minDist: b.min, farMin: b.standIn ? b.min : 0, yawR: prng(), scR: prng(), tint: prng() });
            }
        }
        return out;
    };

    AD.ANIMAL_FOR_BIOME = {
        alpine: 'cow', desert: 'llama', harbour: 'crab', salt: 'cow',
        forest: 'sheep', industry: 'sheep', glacier: 'penguin', metro: 'llama'
    };

    /* The light of the scene never comes from lower than this (degrees): the shadows stay short enough for the shadow window. */
    AD.SUN_MIN_EL = 10;
    /* Scene light direction (towards the sun) in three space for a biome. */
    AD.sunDirection = function (look, minEl) {
        const el = Math.max(minEl || 0, look.sunEl) * Math.PI / 180, az = look.sunAz * Math.PI / 180;
        return [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    };
})();

/* The painted boards of the roadside: sponsor adverts and comic traffic signs. Canvas painters only; the
 * DOM is touched when they are called, never at load. props.js puts the canvases on its meshes. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const W = 1280, H = 448, TAU = Math.PI * 2;
    const SHEET = '/3d/aura-drift/pictures-v1/brands.webp', CELL = 416, COLS = 4;
    const FONT = '"AD Display", "Arial Narrow", "Roboto Condensed", sans-serif';
    const face = px => '600 ' + px + 'px ' + FONT;

    /* id order is the order of the mascots in the sheet. pal: ground (top, bottom), pattern ink, word mark
       (upper tone, lower tone, outline, depth edge), ribbon (band, ink) and the night neon colour. */
    function brand(id, name, lines, tag, pattern, pal) { return { id: id, name: name, lines: lines, tag: tag, pattern: pattern, pal: pal }; }
    const BRANDS = [
        brand('wurstwerk', 'WURSTWERK', ['WURSTWERK'], 'Seit gestern traditionell', 'flames',
            { bg: ['#e2382f', '#86101c'], ink: '#ffb02e', top: '#fff6c9', low: '#ffc81e', line: '#3d060c', depth: '#7a0d14', band: '#ffd23f', text: '#4a070d', neon: '#ff5a3c' }),
        brand('muhmilch', 'MUH-MILCH', ['MUH-', 'MILCH'], 'Jetzt mit mehr Kuh', 'milk',
            { bg: ['#4f9bea', '#1b56b0'], ink: '#ffffff', top: '#ffffff', low: '#cfe4ff', line: '#08295c', depth: '#0d3d86', band: '#ffffff', text: '#0b3577', neon: '#4cc3ff' }),
        brand('turbotoast', 'TURBO-TOAST', ['TURBO-', 'TOAST'], 'Heiß, schnell, krümelig', 'toast',
            { bg: ['#ff9d2e', '#c2480a'], ink: '#ffd98a', top: '#fffbe6', low: '#ffd45c', line: '#3a1704', depth: '#7a2f06', band: '#3a1d10', text: '#ffe9b8', neon: '#ff9a1f' }),
        brand('sofaspeed', 'SOFA-SPEED', ['SOFA-', 'SPEED'], 'Sitzen ist das neue Rasen', 'tuft',
            { bg: ['#8a56e8', '#35167c'], ink: '#c9a6ff', top: '#ffffff', low: '#ffc8ec', line: '#1d0a47', depth: '#4a1f96', band: '#ffb31f', text: '#2a0c58', neon: '#c46bff' }),
        brand('gnombau', 'GNOMBAU AG', ['GNOMBAU', 'AG'], 'Wir zwergen für Sie', 'brick',
            { bg: ['#38b35e', '#135a30'], ink: '#8fe6a2', top: '#fffbd0', low: '#ffd92e', line: '#06301a', depth: '#0c4a26', band: '#d8382c', text: '#fff6e6', neon: '#48ff8a' }),
        brand('nebelhorn', 'NEBELHORN TEE', ['NEBELHORN', 'TEE'], 'Klingt nach Pause', 'steam',
            { bg: ['#147d86', '#052a33'], ink: '#9df3ea', top: '#f2fffc', low: '#7ff0e0', line: '#021c22', depth: '#06454e', band: '#ffe7b0', text: '#08373f', neon: '#2ff5e0' }),
        brand('entenbank', 'ENTENBANK', ['ENTEN', 'BANK'], 'Zinsen mit Quietsch', 'coins',
            { bg: ['#34406a', '#0f1430'], ink: '#ffcf2a', top: '#fff7bf', low: '#ffc414', line: '#171203', depth: '#8a5d00', band: '#ffcf2a', text: '#23200f', neon: '#ffd21f' }),
        brand('plueschreifen', 'PLÜSCH-REIFEN', ['PLÜSCH-', 'REIFEN'], 'Bremsen? Nee.', 'plush',
            { bg: ['#45256f', '#150b2c'], ink: '#ff5cae', top: '#ffd9ee', low: '#ff58ad', line: '#12061f', depth: '#8c1a58', band: '#35d3d8', text: '#0c2a3d', neon: '#ff3fa4' })
    ];
    const SIGNS = [
        ['cow_priority', 'Kühe haben Vorfahrt', '#ffd23f', 'cow'], ['brake_is_cowardly', 'Bremsen ist für Feiglinge', '#d92f35', 'ban'],
        ['sofa_lane', 'Sofa-Spur', '#2474d6', 'arrow'], ['gnomes_watching', 'Zwerge sehen alles', '#ffd23f', 'eye'],
        ['no_wheelies', 'Wheelies nur nach Feierabend', '#d92f35', 'ban'], ['speed_limit_ish', 'Tempolimit: ja', '#f6f7f2', 'warn'],
        ['caution_ducks', 'Achtung: Quietscheenten', '#ffd23f', 'warn'], ['free_hugs_ahead', 'Gratis-Umarmungen 200 m', '#ff84bd', 'heart'],
        ['last_exit_pizza', 'Letzte Ausfahrt vor Pizza', '#1f8f4e', 'arrow'], ['mind_the_gap', 'Vorsicht: Lücke', '#ffd23f', 'warn'],
        ['drift_zone', 'Driftzone: Reifen bitte mitbringen', '#2474d6', 'bolt'], ['you_are_here', 'Sie sind hier', '#f6f7f2', 'pin'],
        ['turn_left_maybe', 'Links abbiegen (vielleicht)', '#1f8f4e', 'arrow'], ['wrong_way_fun', 'Falsch ist auch ein Weg', '#d92f35', 'ban'],
        ['hold_my_nitro', 'Halt mal mein Nitro', '#ffd23f', 'bolt'], ['honk_for_cow', 'Hupen erlaubt, Kuh grüßt', '#f6f7f2', 'cow']
    ];

    /* ---- the pictures and the game font, fetched once; boards drawn before that are painted again -------- */
    let sheet = null, assets = null, settled = false;
    function load() {
        if (assets) return assets;
        const waits = [];
        if (typeof document !== 'undefined' && document.fonts && document.fonts.load) waits.push(document.fonts.load(face(64)));
        if (typeof Image === 'function' && AD.assetURL) {
            const img = new Image();
            img.src = AD.assetURL(SHEET);
            waits.push(img.decode().then(() => { sheet = img; }));
        }
        assets = Promise.all(waits.map(p => p.catch(() => {}))).then(() => { settled = true; });
        return assets;
    }
    function mascot(index) {
        const own = AD.brandPicture ? AD.brandPicture(BRANDS[index].id) : null;
        if (own && own.width) return { img: own, x: 0, y: 0, w: own.width, h: own.height };
        return sheet ? { img: sheet, x: (index % COLS) * CELL, y: Math.floor(index / COLS) * CELL, w: CELL, h: CELL } : null;
    }

    /* ---- small painters ---------------------------------------------------- */
    function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
    function rounded(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
    function vertical(g, y0, y1, stops) {
        const gr = g.createLinearGradient(0, y0, 0, y1);
        for (let i = 0; i < stops.length; i += 2) gr.addColorStop(stops[i], stops[i + 1]);
        return gr;
    }
    const clear = hex => hex + '00';
    function glow(g, x, y, r, colour, alpha) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, colour); gr.addColorStop(1, clear(colour));
        g.globalAlpha = alpha; g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
    }

    /* The brand's own ground pattern, in pal.ink over the whole board; `rnd` keeps it the same every time. */
    const PATTERNS = {
        flames(g, rnd) {
            const a = g.globalAlpha;
            for (let row = 0; row < 2; row++) {
                g.globalAlpha = a * (row ? 1 : 0.6);
                for (let x = -60; x < W + 60; x += 92) {
                    const h = (row ? 90 : 180) + rnd() * 120, lean = (rnd() - 0.5) * 90;
                    g.beginPath(); g.moveTo(x, H);
                    g.bezierCurveTo(x - 10, H - h * 0.6, x + 70 + lean, H - h * 0.55, x + 40 + lean, H - h);
                    g.bezierCurveTo(x + 100 + lean, H - h * 0.55, x + 130, H - h * 0.35, x + 112, H);
                    g.fill();
                }
            }
        },
        milk(g, rnd) {
            const a = g.globalAlpha;
            for (let row = 0; row < 3; row++) {
                const y = 250 + row * 66, phase = rnd() * 6;
                g.globalAlpha = a * (0.45 + row * 0.3);
                g.beginPath(); g.moveTo(0, H);
                for (let x = 0; x <= W; x += 16) g.lineTo(x, y + Math.sin(x / 74 + phase) * 24 + Math.sin(x / 31 + phase) * 7);
                g.lineTo(W, H); g.fill();
                for (let i = 0; i < 16; i++) { g.beginPath(); g.arc(rnd() * W, y - 30 - rnd() * 40, 3 + rnd() * 11, 0, TAU); g.fill(); }
            }
        },
        toast(g) {
            g.lineWidth = 7;
            for (let y = -10, row = 0; y < H; y += 108, row++) for (let x = (row % 2) * -62; x < W; x += 124) {
                g.beginPath(); g.moveTo(x + 22, y + 92); g.lineTo(x + 22, y + 46);
                g.bezierCurveTo(x - 2, y + 2, x + 108, y + 2, x + 84, y + 46); g.lineTo(x + 84, y + 92); g.closePath(); g.stroke();
            }
        },
        tuft(g) {
            const sx = 150, sy = 118;
            g.lineWidth = 5;
            for (let k = -6; k < 16; k++) {
                g.beginPath(); g.moveTo(k * sx, 0); g.lineTo(k * sx + H * sx / sy, H); g.stroke();
                g.beginPath(); g.moveTo(k * sx, 0); g.lineTo(k * sx - H * sx / sy, H); g.stroke();
            }
            for (let j = 0; j * sy / 2 <= H; j++) for (let x = (j % 2) * sx / 2; x <= W; x += sx) {
                g.beginPath(); g.arc(x, j * sy / 2, 12, 0, TAU); g.fill();
            }
        },
        brick(g, rnd) {
            const a = g.globalAlpha;
            for (let y = 4, row = 0; y < H; y += 56, row++) for (let x = (row % 2) * -64; x < W; x += 128) {
                g.globalAlpha = a * (0.25 + rnd() * 0.65);
                rounded(g, x + 4, y, 118, 46, 7); g.fill();
            }
        },
        steam(g, rnd) {
            g.lineCap = 'round';
            for (let i = 0; i < 26; i++) {
                const x = rnd() * W, y = 120 + rnd() * 320, s = 40 + rnd() * 70;
                g.lineWidth = 5 + rnd() * 9;
                g.beginPath(); g.moveTo(x, y);
                g.bezierCurveTo(x - s, y - s * 0.6, x + s, y - s * 1.1, x, y - s * 1.7);
                g.bezierCurveTo(x - s * 0.5, y - s * 2.1, x + s * 0.2, y - s * 2.35, x + s * 0.3, y - s * 2);
                g.stroke();
            }
        },
        coins(g, rnd) {
            g.lineWidth = 5;
            for (let i = 0; i < 46; i++) {
                const x = rnd() * W, y = rnd() * H, r = 18 + rnd() * 30, squash = 0.45 + rnd() * 0.55, turn = (rnd() - 0.5) * 1.2;
                g.beginPath(); g.ellipse(x, y, r * squash, r, turn, 0, TAU); g.stroke();
                g.beginPath(); g.ellipse(x, y, r * squash * 0.58, r * 0.62, turn, 0, TAU); g.fill();
            }
        },
        plush(g, rnd) {
            g.lineWidth = 3;
            g.lineCap = 'round';
            for (let k = -4; k < 16; k += 2) for (let i = 0; i < 380; i++) {
                const y = rnd() * H, x = k * 100 + y * 0.6 + rnd() * 96;
                g.beginPath(); g.moveTo(x, y); g.lineTo(x + 8 + rnd() * 8, y - 10 - rnd() * 8); g.stroke();
            }
        }
    };

    function sunburst(g, x, y, colour, alpha) {
        g.fillStyle = colour; g.globalAlpha = alpha;
        for (let i = 0; i < 18; i++) {
            const a = i / 18 * TAU;
            g.beginPath(); g.moveTo(x, y); g.arc(x, y, 1500, a, a + TAU / 40); g.fill();
        }
        g.globalAlpha = 1;
    }

    function fitSize(g, text, width, size, min) {
        g.font = face(size);
        const w = g.measureText(text).width;
        const px = w > width ? Math.max(min, Math.floor(size * width / w)) : size;
        g.font = face(px);
        return px;
    }
    /* A slanted word mark centred on (x, y = baseline), at most `width` wide. */
    function wordMark(g, text, x, y, size, width, pal, night) {
        g.save();
        g.translate(x, y);
        g.transform(1, 0, -0.17, 1, 0, 0);
        const px = fitSize(g, text, width, size, 40);
        g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.miterLimit = 2;
        /* a heavier cut of the semibold face: the glyph is also stroked in its own colour */
        const bold = px * 0.028;
        if (!night) {
            const edge = Math.round(px * 0.075);
            g.strokeStyle = pal.line; g.lineWidth = px * 0.15;
            g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 18; g.shadowOffsetY = 10;
            g.strokeText(text, edge * 0.6, edge);
            g.shadowColor = 'transparent';
            for (let d = edge; d > 0; d -= 2) g.strokeText(text, d * 0.6, d);
            g.fillStyle = g.strokeStyle = pal.depth; g.lineWidth = bold;
            for (let d = edge; d > 0; d--) { g.fillText(text, d * 0.6, d); g.strokeText(text, d * 0.6, d); }
            g.strokeStyle = pal.line; g.lineWidth = px * 0.085; g.strokeText(text, 0, 0);
            g.fillStyle = g.strokeStyle = vertical(g, -px * 0.72, 0, [0, pal.top, 0.5, pal.top, 0.54, pal.low, 1, pal.low]);
            g.lineWidth = bold;
            g.strokeText(text, 0, 0); g.fillText(text, 0, 0);
        } else {
            /* neon: a dark backing plate per letter, the coloured tube around a calm pale face */
            g.strokeStyle = '#05040c'; g.lineWidth = px * 0.19; g.strokeText(text, 0, 0);
            g.shadowColor = pal.neon; g.shadowBlur = 24;
            g.strokeStyle = pal.neon; g.lineWidth = px * 0.11; g.strokeText(text, 0, 0);
            g.shadowBlur = 0;
            g.strokeStyle = '#05040c'; g.lineWidth = px * 0.055; g.strokeText(text, 0, 0);
            g.fillStyle = g.strokeStyle = vertical(g, -px * 0.72, 0, [0, '#dedbea', 1, '#aaa5c6']);
            g.lineWidth = bold * 0.6;
            g.strokeText(text, 0, 0); g.fillText(text, 0, 0);
        }
        g.restore();
    }

    function ribbon(g, text, cx, cy, width, pal, night) {
        g.save();
        g.translate(cx, cy);
        g.transform(1, 0, -0.12, 1, 0, 0);
        const px = fitSize(g, text, width - 100, 70, 30);
        const w = Math.min(width, Math.max(width * 0.62, g.measureText(text).width + 90)), h = 86, x = -w / 2, y = -h / 2;
        /* the two tails behind the band */
        for (const side of [-1, 1]) {
            const e = side * (w / 2);
            g.fillStyle = night ? '#1b1533' : pal.depth;
            g.beginPath();
            g.moveTo(e - side * 40, y + 16); g.lineTo(e + side * 40, y + 16); g.lineTo(e + side * 18, y + 16 + h / 2); g.lineTo(e + side * 40, y + 16 + h); g.lineTo(e - side * 40, y + 16 + h);
            g.fill();
        }
        g.shadowColor = night ? pal.neon : 'rgba(0,0,0,0.45)'; g.shadowBlur = night ? 18 : 16; g.shadowOffsetY = night ? 0 : 8;
        g.fillStyle = night ? '#141127' : pal.band; g.fillRect(x, y, w, h);
        g.shadowColor = 'transparent';
        if (!night) { g.fillStyle = vertical(g, y, y + h, [0, 'rgba(255,255,255,0.35)', 0.5, 'rgba(255,255,255,0)', 1, 'rgba(0,0,0,0.16)']); g.fillRect(x, y, w, h); }
        g.strokeStyle = night ? pal.neon : pal.text; g.lineWidth = 3; g.globalAlpha = night ? 1 : 0.55;
        g.strokeRect(x + 7, y + 7, w - 14, h - 14);
        g.globalAlpha = 1;
        g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = g.strokeStyle = night ? '#dcd9ea' : pal.text;
        g.lineWidth = px * 0.022;
        g.strokeText(text, 0, 3); g.fillText(text, 0, 3);
        g.restore();
    }

    /* The mascot with its shadow and white sticker edge (day) or rim light (night); it reaches over the frame. */
    function figure(g, pic, cx, pal, night) {
        const size = 470, x = cx - size / 2, y = H / 2 - size / 2;
        g.save();
        if (!night) {
            g.fillStyle = 'rgba(0,0,0,0.34)'; g.filter = 'blur(12px)';
            g.beginPath(); g.ellipse(cx + 8, H - 32, size * 0.3, 20, 0, 0, TAU); g.fill();
            g.filter = 'none';
        }
        if (pic) {
            const put = () => g.drawImage(pic.img, pic.x, pic.y, pic.w, pic.h, x, y, size, size);
            g.imageSmoothingQuality = 'high';
            g.shadowColor = night ? pal.neon : 'rgba(255,255,255,0.9)';
            g.shadowBlur = night ? 30 : 14; put(); put();
            g.shadowColor = night ? pal.neon : 'rgba(0,0,0,0.45)';
            g.shadowBlur = night ? 7 : 20; g.shadowOffsetX = night ? 0 : 6; g.shadowOffsetY = night ? 0 : 10; put();
        }
        g.restore();
    }

    /* One sponsor board. `variant` 0 or 1 picks the ground and the side of the mascot. */
    function drawBrand(b, look, tag, night, accent, variant, into) {
        const c = into || canvas(W, H), g = c.getContext('2d');
        const index = Math.max(0, BRANDS.indexOf(b)), v = variant ? 1 : 0, pal = b.pal;
        const left = ((index + v) & 1) === 0, figX = left ? 232 : W - 232, textX = left ? 858 : W - 858;
        const rnd = AD.rng(AD.hashString('board/' + b.id + '/' + v));
        g.save();
        g.clearRect(0, 0, W, H);
        g.fillStyle = night ? '#0a0914' : vertical(g, 0, H, [0, pal.bg[0], 1, pal.bg[1]]);
        g.fillRect(0, 0, W, H);
        if (night) glow(g, figX, H / 2, 420, pal.bg[0], 0.5);
        g.fillStyle = g.strokeStyle = night ? pal.neon : pal.ink;
        g.globalAlpha = night ? 0.15 : (v ? 0.3 : 0.42);
        PATTERNS[b.pattern](g, rnd);
        g.globalAlpha = 1;
        if (v) sunburst(g, figX, H / 2, night ? pal.neon : '#ffffff', night ? 0.07 : 0.14);
        glow(g, figX, H / 2 - 20, 330, night ? pal.neon : '#ffffff', night ? 0.28 : 0.6);
        /* calm ground behind the lettering */
        glow(g, textX, H / 2, 520, night ? '#05040c' : pal.bg[1], night ? 0.85 : 0.6);
        /* fine print: a halftone fading in from the corner beside the lettering */
        g.fillStyle = night ? pal.neon : '#ffffff';
        for (let j = 0; j < 9; j++) for (let i = 0; i < 24 - j * 2; i++) {
            const x = left ? W - 46 - i * 17 : 46 + i * 17, r = 4.8 * (1 - (i + j * 2) / 26);
            g.globalAlpha = night ? 0.25 : 0.45;
            g.beginPath(); g.arc(x, 46 + j * 17, Math.max(0.6, r), 0, TAU); g.fill();
        }
        g.globalAlpha = 1;
        /* frame */
        g.lineWidth = 12; g.strokeStyle = night ? pal.neon : '#fffaf0';
        if (night) { g.shadowColor = pal.neon; g.shadowBlur = 16; }
        rounded(g, 20, 20, W - 40, H - 40, 34); g.stroke();
        g.shadowBlur = 0;
        g.lineWidth = 4; g.strokeStyle = night ? accent || '#ffffff' : pal.line; g.globalAlpha = 0.7;
        rounded(g, 33, 33, W - 66, H - 66, 24); g.stroke();
        g.globalAlpha = 1;
        /* word mark and tag line */
        if (b.lines.length === 1) wordMark(g, b.lines[0], textX, 252, 240, 730, pal, night);
        else {
            const short = b.lines[1].length < 4;
            wordMark(g, b.lines[0], textX - 24, 188, short ? 180 : 168, 710, pal, night);
            wordMark(g, b.lines[1], textX + 26, 320, short ? 154 : 168, 710, pal, night);
        }
        ribbon(g, tag, textX, 376, 750, pal, night);
        figure(g, mascot(index), figX, pal, night);
        /* light sheen across the laminate */
        const sheen = g.createLinearGradient(0, 0, W * 0.55, H * 1.6);
        const glare = a => 'rgba(255,255,255,' + (night ? a * 0.3 : a) + ')';
        sheen.addColorStop(0.3, glare(0)); sheen.addColorStop(0.42, glare(0.17)); sheen.addColorStop(0.5, glare(0.01));
        sheen.addColorStop(0.56, glare(0.09)); sheen.addColorStop(0.66, glare(0));
        g.fillStyle = sheen; g.fillRect(0, 0, W, H);
        g.restore();
        return c;
    }

    /* ---- comic traffic signs ------------------------------------------------ */
    /* The icon in a unit box around (cx, cy), s units per box unit. */
    function icon(g, kind, cx, cy, s, ink, hole) {
        g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = ink; g.strokeStyle = ink; g.lineWidth = 0.09; g.lineCap = 'round'; g.lineJoin = 'round';
        const ell = (x, y, rx, ry) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); };
        const path = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); };
        if (kind === 'cow') {
            ell(0, 0.08, 0.54, 0.58); ell(-0.62, -0.22, 0.27, 0.17); ell(0.62, -0.22, 0.27, 0.17);
            g.lineWidth = 0.14; g.beginPath(); g.moveTo(-0.28, -0.45); g.quadraticCurveTo(-0.56, -0.58, -0.5, -0.82); g.moveTo(0.28, -0.45); g.quadraticCurveTo(0.56, -0.58, 0.5, -0.82); g.stroke();
            g.fillStyle = hole; ell(-0.21, -0.1, 0.1, 0.12); ell(0.21, -0.1, 0.1, 0.12); ell(0, 0.36, 0.38, 0.22);
            g.fillStyle = ink; ell(-0.14, 0.36, 0.06, 0.08); ell(0.14, 0.36, 0.06, 0.08);
        } else if (kind === 'warn') { path(0, -0.78, 0.86, 0.66, -0.86, 0.66); g.lineWidth = 0.16; g.stroke(); path(-0.09, -0.32, 0.09, -0.32, 0.05, 0.2, -0.05, 0.2); g.fill(); ell(0, 0.42, 0.09, 0.09); }
        else if (kind === 'ban') { g.lineWidth = 0.18; g.beginPath(); g.arc(0, 0, 0.66, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(-0.46, 0.46); g.lineTo(0.46, -0.46); g.stroke(); }
        else if (kind === 'arrow') { path(-0.8, -0.18, 0.08, -0.18, 0.08, -0.62, 0.84, 0, 0.08, 0.62, 0.08, 0.18, -0.8, 0.18); g.fill(); }
        else if (kind === 'eye') { g.beginPath(); g.moveTo(-0.9, 0); g.quadraticCurveTo(0, -0.82, 0.9, 0); g.quadraticCurveTo(0, 0.82, -0.9, 0); g.fill(); g.fillStyle = hole; ell(0, 0, 0.32, 0.32); g.fillStyle = ink; ell(0.05, 0, 0.17, 0.17); }
        else if (kind === 'heart') { g.beginPath(); g.moveTo(0, 0.68); g.bezierCurveTo(-1.15, -0.1, -0.56, -0.92, 0, -0.36); g.bezierCurveTo(0.56, -0.92, 1.15, -0.1, 0, 0.68); g.fill(); }
        else if (kind === 'bolt') { path(0.2, -0.84, -0.54, 0.1, -0.05, 0.1, -0.22, 0.84, 0.54, -0.16, 0.05, -0.16); g.fill(); }
        else if (kind === 'pin') { g.beginPath(); g.arc(0, -0.24, 0.5, Math.PI * 0.87, Math.PI * 2.13); g.lineTo(0, 0.78); g.closePath(); g.fill(); g.fillStyle = hole; ell(0, -0.26, 0.19, 0.19); }
        g.restore();
    }

    /* Words, or single characters for scripts written without spaces. */
    function wrap(g, text, width) {
        const solid = text.indexOf(' ') < 0 && /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(text);
        /* words also break after a hyphen; a number keeps its unit */
        const words = solid ? Array.from(text) : text.replace(/(\d) /g, '$1\u00a0').match(/[^ -]*-|[^ -]+/g) || [text];
        const lines = [];
        let line = '';
        for (const w of words) {
            const test = line ? line + (solid || line.endsWith('-') ? '' : ' ') + w : w;
            if (line && g.measureText(test).width > width) { lines.push(line); line = w; } else line = test;
        }
        lines.push(line);
        return lines;
    }
    /* The largest lettering (at most three lines) that stays inside width x height. */
    function fitText(g, text, width, height) {
        for (let px = 27; ; px--) {
            g.font = face(px);
            const lines = wrap(g, text, width);
            const fits = lines.length <= 3 && lines.length * px * 0.98 <= height && lines.every(l => g.measureText(l).width <= width);
            if (fits || px <= 9) return { px: px, lines: lines.slice(0, 3) };
        }
    }

    /* 4 x 4 signs, each cell 512 x 256 for a square face (the face maps a 2:1 cell). */
    function drawSignAtlas(tr, into) {
        const c = into || canvas(2048, 1024), g = c.getContext('2d');
        SIGNS.forEach((def, i) => {
            g.save();
            g.translate((i % 4) * 512, Math.floor(i / 4) * 256);
            g.beginPath(); g.rect(0, 0, 512, 256); g.clip();
            g.scale(4, 2);
            const light = def[2] === '#f6f7f2' || def[2] === '#ffd23f' || def[2] === '#ff84bd';
            const ink = light ? '#141b2b' : '#ffffff';
            /* aluminium blank, dark rim, white keyline, coloured foil */
            g.fillStyle = vertical(g, 0, 128, [0, '#f4f7fb', 0.5, '#b9c2ce', 1, '#8c96a6']); g.fillRect(0, 0, 128, 128);
            g.fillStyle = '#141b2b'; rounded(g, 3, 3, 122, 122, 15); g.fill();
            g.fillStyle = '#ffffff'; rounded(g, 6, 6, 116, 116, 12.5); g.fill();
            g.fillStyle = def[2]; rounded(g, 9.5, 9.5, 109, 109, 9.5); g.fill();
            g.save(); rounded(g, 9.5, 9.5, 109, 109, 9.5); g.clip();
            /* reflective foil: a honeycomb of tiny prisms and two bands of glare */
            g.fillStyle = '#ffffff'; g.globalAlpha = light ? 0.28 : 0.11;
            for (let y = 10, row = 0; y < 120; y += 4.2, row++) for (let x = 10 + (row % 2) * 2.4; x < 120; x += 4.8) { g.beginPath(); g.arc(x, y, 1.15, 0, TAU); g.fill(); }
            g.globalAlpha = 1;
            const sheen = g.createLinearGradient(0, 0, 128, 128);
            sheen.addColorStop(0, 'rgba(255,255,255,0.30)'); sheen.addColorStop(0.34, 'rgba(255,255,255,0.05)'); sheen.addColorStop(0.36, 'rgba(255,255,255,0.2)');
            sheen.addColorStop(0.46, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(0,0,0,0.18)');
            g.fillStyle = sheen; g.fillRect(9, 9, 110, 110);
            g.restore();
            for (const y of [15, 113]) { g.fillStyle = 'rgba(20,27,43,0.55)'; g.beginPath(); g.arc(64, y, 2.1, 0, TAU); g.fill(); g.fillStyle = '#dfe5ee'; g.beginPath(); g.arc(63.6, y - 0.4, 1.2, 0, TAU); g.fill(); }
            /* icon and lettering, each with a small drop shadow (offsets are canvas pixels) */
            const shade = light ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.45)';
            g.shadowColor = shade; g.shadowOffsetX = 3; g.shadowOffsetY = 4; g.shadowBlur = 4;
            icon(g, def[3], 64, 40, 24, ink, def[2]);
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = g.strokeStyle = ink; g.lineJoin = 'round';
            const fit = fitText(g, tr('aura_drift.sign.' + def[0], def[1]), 100, 46);
            g.lineWidth = fit.px * 0.035;
            fit.lines.forEach((ln, j) => {
                const y = 86 + (j - (fit.lines.length - 1) / 2) * fit.px * 0.98;
                g.shadowColor = shade; g.fillText(ln, 64, y);
                g.shadowColor = 'transparent'; g.strokeText(ln, 64, y);
            });
            g.restore();
        });
        return c;
    }

    AD.boards = {
        brands: BRANDS, brand: drawBrand, atlas: drawSignAtlas,
        /* True once the mascots and the font have settled. */
        ready() { load(); return settled; },
        /* Runs `paint` when they have. */
        then(paint) { load().then(paint); }
    };
})();
