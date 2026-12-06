/* Aura Drift - per-biome look, terrain rules and scatter tables (data only, no THREE, no DOM).
 *
 * LOOK[biome]   light, sky, fog and grade for the 3D renderer (render3d, sky, road, terrain).
 *   sunEl/sunAz  degrees; the light comes FROM that direction (az 0 = +x, 90 = +z in three space)
 *   sun/skyTop/skyHorizon/fog  hex colours; fogFar metres; fogNear is a fraction of fogFar
 *   hemiSky/hemiGround/hemi    ambient dome light colours and intensity
 *   sunPower     directional light intensity; env = image based light intensity
 *   exposure/bloom/grade       tone mapping exposure, bloom strength, named grade tint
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
            time: 'golden morning', sunEl: 24, sunAz: 212, sun: '#ffd9a0', skyTop: '#5c8fd6', skyHorizon: '#ffd7ad', fog: '#d9c8b4', fogFar: 900,
            exposure: 1.05, bloom: 0.35, grade: 'warm', hemiSky: '#a9c8f0', hemiGround: '#6d5a44', hemi: 1.1, sunPower: 3.4, ground: '#4f6a45',
            terrain: { low: '#4c6a42', mid: '#6b8a52', high: '#a8a58f', rock: '#7e7a72' }
        }),
        desert: look({
            time: 'late afternoon', sunEl: 18, sunAz: 150, sun: '#ffb26b', skyTop: '#4a7bc4', skyHorizon: '#ffb07a', fog: '#e8b98a', fogFar: 1100,
            exposure: 1.1, bloom: 0.35, grade: 'orange', hemiSky: '#9cb8e8', hemiGround: '#a8703c', hemi: 1.1, sunPower: 3.6, ground: '#c28a4c',
            terrain: { low: '#c58d4e', mid: '#d9a661', high: '#b9703f', rock: '#9a5a36' }
        }),
        harbour: look({
            time: 'blue hour neon', sunEl: 6, sunAz: 250, sun: '#94b8ff', skyTop: '#111a40', skyHorizon: '#cf5d7a', fog: '#1d2844', fogFar: 820, fogNear: 0.22,
            exposure: 1.0, bloom: 0.52, grade: 'teal-magenta', hemiSky: '#4f62a8', hemiGround: '#242238', hemi: 1.25, sunPower: 2.5, env: 1.2,
            ground: '#222b3b', night: true, headlights: 1.6, wet: 0.7, roadCoat: 0.28,
            terrain: { low: '#222c3c', mid: '#2c3a50', high: '#3d4c62', rock: '#4a5568' }
        }),
        salt: look({
            time: 'low white sun', sunEl: 14, sunAz: 170, sun: '#fff0d8', skyTop: '#6aa6e8', skyHorizon: '#ffd0c8', fog: '#f0e4dc', fogFar: 1400,
            exposure: 1.15, bloom: 0.45, grade: 'pastel', hemiSky: '#b6d4f4', hemiGround: '#e8dcd2', hemi: 1.3, sunPower: 3.2, ground: '#e0ddd2',
            terrain: { low: '#dcd9cd', mid: '#e9e5d9', high: '#f3efe4', rock: '#b9a7a0' }
        }),
        forest: look({
            time: 'dawn mist', sunEl: 20, sunAz: 235, sun: '#ffd28a', skyTop: '#7aa890', skyHorizon: '#f4d9a8', fog: '#b8c8a4', fogFar: 420, fogNear: 0.08,
            exposure: 1.0, bloom: 0.3, grade: 'green-gold', hemiSky: '#a8c8a8', hemiGround: '#4a4a2a', hemi: 1.2, sunPower: 3.0, ground: '#34522f', wet: 0.25,
            terrain: { low: '#2f4a2a', mid: '#46683a', high: '#7a8450', rock: '#6b6556' }
        }),
        industry: look({
            time: 'sulphur dusk', sunEl: 8, sunAz: 195, sun: '#ff9a55', skyTop: '#2c2a3c', skyHorizon: '#d9703c', fog: '#55413a', fogFar: 600,
            exposure: 1.0, bloom: 0.7, grade: 'sodium', hemiSky: '#5a4a5a', hemiGround: '#3a2a22', hemi: 1.2, sunPower: 2.4, ground: '#3a3d41',
            night: true, headlights: 1.3,
            terrain: { low: '#383b3e', mid: '#46494d', high: '#5a5d60', rock: '#63564d' }
        }),
        glacier: look({
            time: 'polar night, aurora', sunEl: 10, sunAz: 225, sun: '#a8d0ff', skyTop: '#0a1630', skyHorizon: '#3a6a8a', fog: '#203248', fogFar: 750,
            exposure: 1.05, bloom: 0.7, grade: 'ice', hemiSky: '#5a86c0', hemiGround: '#2a3a52', hemi: 1.4, sunPower: 2.5, env: 1.22, ground: '#4a5c72',
            night: true, headlights: 1.5,
            terrain: { low: '#48607a', mid: '#8fb0cc', high: '#dcecf8', rock: '#5c6f86' }
        }),
        metro: look({
            time: 'midnight neon', sunEl: 4, sunAz: 270, sun: '#8896ff', skyTop: '#0b0a22', skyHorizon: '#643088', fog: '#171433', fogFar: 620, fogNear: 0.2,
            exposure: 1.02, bloom: 0.72, grade: 'magenta', hemiSky: '#4f4094', hemiGround: '#2c2448', hemi: 1.35, sunPower: 2.3, env: 1.2, ground: '#2a2d36',
            night: true, headlights: 1.8, wet: 0.6, roadLift: 1.68, glow: 0.76,
            terrain: { low: '#262a32', mid: '#31353f', high: '#444956', rock: '#3a3a48' }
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
    AD.SCATTER = {
        alpine: { pine_a: band(10, 160, 3), pine_b: band(14, 180, 2), rock_a: band(8, 120, 1.2), rock_b: band(20, 200, 0.8), flower_meadow: band(8, 95, 1.4), chalet: band(40, 180, 0.08), hay_barn: band(28, 160, 0.09), cablecar_pylon: band(80, 260, 0.05), trail_marker: band(10, 70, 0.6), snow_gauge: band(14, 110, 0.35), summit_cross: band(24, 150, 0.05), alpine_campfire: band(14, 80, 0.07), alpine_signpost: band(8, 60, 0.3) },
        desert: { cactus_a: band(8, 140, 1.6), cactus_b: band(12, 160, 1), boulder: band(9, 150, 0.9), mesa_rock: band(60, 400, 0.2), rock_arch: band(45, 320, 0.14), palm_oasis: band(26, 170, 0.1), water_tower: band(40, 200, 0.05), windmill_pump: band(30, 200, 0.08), sunshade: band(30, 160, 0.16), anemometer: band(16, 120, 0.22), adobe_house: band(30, 190, 0.07), desert_noria: band(26, 150, 0.07), desert_market_stall: band(16, 110, 0.18) },
        harbour: { container_stack: band(12, 130, 0.95), crane: band(52, 220, 0.1), lighthouse: band(200, 300, 0.02), fishing_boat: band(42, 200, 0.16), tugboat: band(40, 190, 0.14), buoy_cluster: band(22, 140, 0.35), neon_sign: band(8, 52, 0.28), signal_mast: band(28, 180, 0.22), storm_lantern: band(9, 55, 0.45), harbour_tower: band(40, 200, 0.05), harbour_cargo_ship: band(46, 230, 0.045), harbour_crate_pile: band(9, 60, 0.5) },
        salt: { salt_crystal: band(8, 200, 1.2), geyser_pool: band(22, 160, 0.12), radar_dome: band(45, 240, 0.06), rover: band(30, 200, 0.03), flag: band(15, 100, 0.1), wind_turbine: band(45, 260, 0.07), salt_windpump: band(22, 150, 0.06), salt_bag_stack: band(9, 70, 0.25) },
        forest: { oak: band(8, 120, 3), birch: band(10, 150, 2.5), fern_glade: band(7, 85, 1.6), mushroom_cluster: band(6, 40, 1), log_pile: band(10, 70, 0.2), hunting_hide: band(20, 80, 0.06), watermill: band(26, 130, 0.08), lookout_tower: band(24, 150, 0.07), forest_sawmill: band(24, 130, 0.14), forest_woodcart: band(9, 70, 0.22) },
        industry: { silo: band(20, 200, 0.2), smokestack: band(60, 300, 0.1), cooling_tower: band(55, 280, 0.09), chem_tank: band(18, 130, 0.16), pipes: band(10, 80, 0.4), forklift: band(12, 60, 0.1), pylon: band(40, 260, 0.1), gasometer: band(30, 190, 0.07), industry_mixer: band(22, 140, 0.07), industry_barrel_stack: band(9, 60, 0.3) },
        glacier: { ice_block: band(8, 120, 1), ice_spire: band(12, 150, 0.85), ice_arch: band(30, 160, 0.1), snow_pine: band(10, 150, 1.8), igloo: band(20, 120, 0.06), snow_cat: band(16, 95, 0.12), research_station: band(80, 260, 0.06), snow_fence: band(12, 46, 0.5), radio_mast: band(40, 220, 0.06), glacier_hot_spring: band(18, 120, 0.17), flag_markers: band(8, 60, 0.45) },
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
       edge, as in SCATTER. `even` plants (planters, slabs) skip the patchiness. */
    const PLANT_SEG = 100;
    function plant(min, max, rate, even) { return { min: min, max: max, rate: rate, grove: !even }; }
    /* Patchiness along the track: 0.35 to 1.65, smooth over about 240 m, different per plant and side. */
    function groveAt(k, side, name) {
        const x = k * PLANT_SEG / 240 + (side > 0 ? 17 : 0), seed = AD.hashString(name), i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
        const h = n => { let v = Math.imul((n | 0) ^ seed, 0x9e3779b1); v ^= v >>> 15; v = Math.imul(v, 0x85ebca6b); v ^= v >>> 13; return (v >>> 0) / 4294967296; };
        return 0.35 + 1.3 * (h(i) + (h(i + 1) - h(i)) * u);
    }
    AD.SCATTER_PLANTS = {
        alpine: { alpine_meadow_clump: plant(6.5, 60, 9), alpine_dwarf_pine: plant(8, 110, 3) },
        desert: { desert_grass_tussock: plant(6.5, 80, 8), desert_sagebrush: plant(8, 120, 5) },
        harbour: { harbour_reed_clump: plant(7, 55, 6), harbour_planter_palm: plant(8, 40, 1.6, true) },
        salt: { salt_dry_tuft: plant(7, 70, 5.5), salt_samphire: plant(7, 60, 3.7) },
        forest: { forest_berry_bush: plant(7, 100, 4.3), forest_sapling: plant(9, 120, 3.6) },
        industry: { industry_weed_patch: plant(7, 60, 8.8, true), industry_shrub: plant(8, 100, 5.2) },
        glacier: { glacier_snow_grass: plant(7, 60, 2.8), glacier_arctic_willow: plant(8, 80, 1.8) },
        metro: { metro_planter_grass: plant(7, 34, 1.8, true), metro_hedge: plant(7.5, 26, 1, true) }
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
                tryPlace(name, s, side, dist, p.x + p.nx * off, p.y + p.ny * off, { minDist: b.min, yawR: prng(), scR: prng(), tint: prng() });
            }
        }
        return out;
    };

    AD.ANIMAL_FOR_BIOME = {
        alpine: 'cow', desert: 'llama', harbour: 'crab', salt: 'cow',
        forest: 'sheep', industry: 'sheep', glacier: 'penguin', metro: 'llama'
    };

    /* Scene light direction (towards the sun) in three space for a biome. */
    AD.sunDirection = function (look, minEl) {
        const el = Math.max(minEl || 0, look.sunEl) * Math.PI / 180, az = look.sunAz * Math.PI / 180;
        return [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    };
})();
