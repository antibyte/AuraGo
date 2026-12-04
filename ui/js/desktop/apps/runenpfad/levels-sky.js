/* Runenpfad world 6 "Himmelsstiege" (biome id skyreach): world entry, enemy defs and campaign levels 26-30.
 * Pushes onto RunenpfadLevels at load (after levels.js); loading it twice changes nothing. DOM-free. */
(function (root) {
    'use strict';

    const L = root.RunenpfadLevels;
    if (!L || !Array.isArray(L.WORLDS) || L.WORLDS.some(function (w) { return w.id === 'skyreach'; })) return;

    // Pale rune stone above the clouds; every tile and prop name already exists in the packs (see PACK_SPECS).
    L.WORLDS.push({
        id: 'skyreach',
        nameKey: 'runenpfad.world_6',
        skyTop: '#1d3463',
        skyBottom: '#e0a98a',
        hillBack: '#59689a',
        hillFront: '#7c88b4',
        groundTop: 'stone_moss',
        groundFill: 'stone_round',
        altFill: 'earth_light',
        platform: 'stone_platform',
        spring: 'violet_mushroom_platform',
        weather: 'leaf',
        ambience: 'wind-strong',
        stepSound: 'step-stone',
        friction: 1.0,
        props: ['mossy_boulder', 'icy_rock', 'bare_tree', 'fern']
    });

    Object.assign(L.ENEMY_DEFS, {
        gale_sprite: { id: 'gale_sprite', art: 'enemy-galesprite', pack: 'robots-drones-animated', prefix: 'security_orb_', hp: 2, speed: 120, damage: 1, behavior: 'swooper', score: 110, scale: 0.95, flying: true, ranged: false, hitSound: 'impact-metal' },
        thunder_ram: { id: 'thunder_ram', art: 'enemy-thunderram', pack: 'monsters-animals-animated', prefix: 'boar_', hp: 5, speed: 140, damage: 1, behavior: 'charger', score: 160, scale: 1.15, flying: false, ranged: false, stun: 0.5, hitSound: 'impact-flesh' },
        sky_sentinel: { id: 'sky_sentinel', art: 'enemy-skysentinel', pack: 'robots-drones-animated', prefix: 'service_robot_', hp: 5, speed: 0, damage: 1, behavior: 'turret', score: 170, scale: 1.05, flying: false, ranged: true, shotSpeed: 140, shotKind: 'wind_bolt', shotLife: 3.2, shotColor: '#bfe9ff', hitSound: 'impact-metal' },
        boss_eagle: { id: 'boss_eagle', art: 'boss-eagle', bossNameKey: 'runenpfad.boss_6', pack: 'robots-drones-animated', prefix: 'quadcopter_', hp: 56, speed: 140, damage: 1, behavior: 'boss_flyer', score: 2400, scale: 2.4, flying: true, ranged: true, boss: true, hitSound: 'impact-flesh' }
    });

    // Post-game stair: the finale stays level 25. Gauntlets and the boss arena keep the usual wind-free spans.
    [
        { id: 26, stageInWorld: 1, parTime: 140, zones: ['meadow', 'updraft_shaft', 'lantern_path', 'bounce_grove', 'rune_gate', 'gauntlet:crumble_steps', 'key_sanctum'], enemies: ['gale_sprite', 'crystal_bat', 'thunder_ram'] },
        { id: 27, stageInWorld: 2, parTime: 150, zones: ['meadow', 'swing_gorge', 'pendulum_hall', 'updraft_shaft', 'secret_vault', 'gauntlet:ferry', 'key_sanctum'], enemies: ['gale_sprite', 'thunder_ram', 'sky_sentinel', 'frost_wraith'] },
        { id: 28, stageInWorld: 3, parTime: 165, zones: ['meadow', 'rope_chasm', 'flame_jets', 'bounce_grove', 'rune_gate', 'lantern_path', 'gauntlet:pendulum_bridge', 'key_sanctum'], enemies: ['sky_sentinel', 'gale_sprite', 'drakeling', 'thunder_ram'] },
        { id: 29, stageInWorld: 4, parTime: 175, zones: ['meadow', 'updraft_shaft', 'swing_gorge', 'pendulum_hall', 'rope_chasm', 'rune_gate', 'gauntlet:jet_islands', 'key_sanctum'], enemies: ['thunder_ram', 'sky_sentinel', 'gale_sprite', 'frost_wraith', 'drakeling'] },
        { id: 30, stageInWorld: 5, parTime: 150, zones: ['meadow', 'updraft_shaft', 'lantern_path', 'gauntlet:crumble_chain', 'boss_arena'], enemies: ['gale_sprite', 'sky_sentinel', 'thunder_ram'], boss: 'boss_eagle' }
    ].forEach(function (lv) {
        lv.worldIndex = 5;
        lv.nameKey = 'runenpfad.level_' + lv.id;
        L.CAMPAIGN_LEVELS.push(lv);
    });
})(typeof window !== 'undefined' ? window : globalThis);
