/* Aura Drift - per-biome look, terrain rules and scatter tables (data only, no THREE, no DOM).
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
            time: 'low white sun', sunEl: 14, sunAz: 170, sun: '#fff0d8', skyTop: '#6aa6e8', skyHorizon: '#ffd0c8', fog: '#f0e4dc', fogFar: 1400,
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
