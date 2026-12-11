// Weather and time of day inside a scene: the look a condition derives from the world's
// look, the environment maps of those looks, rain, puddles, storm lightning and the wind
// in the flags. three.js only; the scene owns the renderer, the lights and the flag nodes
// and hands its environment cache and PMREM builder in.
import { weatherLook } from './minigolf-weather.js';
import { createWeatherFx } from './minigolf-weather-fx.js';

// How fast the wind may turn a flag towards its new direction (rad/s).
const FLAG_WIND_RATE = 2.5;
// Storm lightning: seconds between two flashes.
const LIGHTNING_GAP = [4, 11];
// Environment maps kept per scene; a weather hole adds one per condition. Six worlds and their weather
// variants fit without rebuilding on every hole change.
const ENVIRONMENT_CACHE = 8;

// Yaw about +Y (atan2(x, z)) in which a flag's cloth extends from its hoist.
export function flagFly(positions, pivot) {
    let x = 0, z = 0;
    for (const point of positions) { x += point[0] - pivot[0]; z += point[2] - pivot[2]; }
    return Math.atan2(x, z);
}

// Turns every flag downwind, at once under reduced motion, and returns the wind speed.
// Without wind a flag goes back to its rest yaw.
export function windFlags(flags, wind, dt, reduced) {
    const speed = wind?.speed || 0;
    for (const flag of flags) {
        const target = speed > .05 ? Math.atan2(wind.x, wind.z) - flag.fly - flag.base : 0;
        const turn = Math.atan2(Math.sin(target - flag.yaw), Math.cos(target - flag.yaw));
        flag.yaw = reduced ? target : flag.yaw + Math.max(-dt * FLAG_WIND_RATE, Math.min(dt * FLAG_WIND_RATE, turn));
    }
    return speed;
}

// environments: Map the scene disposes; buildEnvironment(look) creates one PMREM target;
// look: the world's look before the first hole is loaded; reduced: the motion preference.
export function createSceneWeather({ renderer, scene, shaderState, environments, buildEnvironment, look, reduced }) {
    const fx = createWeatherFx(scene, shaderState);
    fx.setReduced(!!reduced);
    let condition = null, activeLook = look, flash = 0, flashQueue = [], nextFlash = 0;
    return {
        get condition() { return condition; },
        get look() { return activeLook; },
        // Weather and time of day of the hole; null restores the look of the world. Rain and
        // lightning follow the condition, a storm starts with a short calm.
        set(next, worldLook) {
            condition = next || null;
            activeLook = condition ? weatherLook(worldLook, condition) : worldLook;
            fx.setLook(activeLook, condition);
            if (!condition) fx.setPuddles([]);
            flash = 0; flashQueue = []; nextFlash = 2 + Math.random() * 4;
            renderer.toneMappingExposure = activeLook.exposure;
        },
        // Environment map of the active look, built on first use and kept in a small LRU cache.
        environment(worldId) {
            const key = worldId + (condition ? ':' + condition.seed + ':' + condition.ordinal : '');
            if (environments.has(key)) {
                const cached = environments.get(key);
                environments.delete(key); environments.set(key, cached);
                return cached;
            }
            const created = buildEnvironment(activeLook);
            environments.set(key, created);
            while (environments.size > ENVIRONMENT_CACHE) {
                const oldest = environments.keys().next().value;
                environments.get(oldest).dispose();
                environments.delete(oldest);
            }
            return created;
        },
        // Puddles of the hole as validated by the physics: [{ x, y, z, r }].
        setPuddles(list) { fx.setPuddles(condition ? list : []); },
        setTier(cfg) { fx.setTier(cfg); },
        setReduced(value) { fx.setReduced(value); },
        // Storm lightning: a short double flash that lifts the exposure for a moment. Never under reduced motion.
        update(dt, center, motion) {
            if (condition?.kind !== 'storm' || !motion) { flash = 0; flashQueue = []; renderer.toneMappingExposure = activeLook.exposure; }
            else {
                nextFlash -= dt;
                if (nextFlash <= 0) {
                    nextFlash = LIGHTNING_GAP[0] + Math.random() * (LIGHTNING_GAP[1] - LIGHTNING_GAP[0]);
                    flashQueue = [[.07, 1], [.05, 0], [.12, .7]];
                }
                if (flashQueue.length) { flash = flashQueue[0][1]; if ((flashQueue[0][0] -= dt) <= 0) flashQueue.shift(); }
                else flash = Math.max(0, flash - dt * 6);
                renderer.toneMappingExposure = activeLook.exposure * (1 + .55 * flash);
            }
            fx.update(dt, center, motion);
        },
        stats() { return condition ? { kind: condition.kind, phase: condition.phase, hour: condition.hour, wetness: condition.wetness, ...fx.stats(), flash } : null; },
        dispose() { fx.dispose(); }
    };
}
