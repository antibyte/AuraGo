// Weather and time of day for the Pirate Bay, Jungle Temple, Ember Caldera and Glacier Crown holes of AuraGolf. Pure
// data and maths without three.js, Rapier or the DOM, so the scene, the physics, the HUD
// and the Node tests share it. Everything derives from the round seed and the ordinal of
// the hole (the number of weather holes before it), so every player of a round plays the
// same sky, the same wetness and the same puddles. On the volcano the same conditions fall
// as ash and embers and on the frost world as snow; neither wets the lane nor leaves puddles.
export const WEATHER_WORLDS = Object.freeze(['pirate', 'temple', 'volcano', 'frost']);
export const WEATHER_KINDS = Object.freeze(['clear', 'cloudy', 'rain', 'storm']);
// A physics world never takes more puddles than this, whatever the layout asks for.
export const MAX_PUDDLES = 24;

// Chance of each kind on the first weather hole, and after a given kind. A hole never
// repeats the kind of the hole before it, so the weather visibly changes on every hole.
const FIRST_KIND = Object.freeze([0.40, 0.30, 0.20, 0.10]);
const NEXT_KIND = Object.freeze([
    Object.freeze([0, 0.62, 0.28, 0.10]),
    Object.freeze([0.55, 0, 0.33, 0.12]),
    Object.freeze([0.40, 0.38, 0, 0.22]),
    Object.freeze([0.50, 0.50, 0, 0])
]);
// The first weather hole starts between 6 and 10 o'clock and every hole advances the
// clock. The night passes faster than the day, so a round spends most holes in daylight.
const START_HOUR = Object.freeze([6, 10]);
const HOUR_STEP = Object.freeze([1.4, 2.0]);
const NIGHT_HOURS = Object.freeze([20, 4]);
const NIGHT_STEP = Object.freeze([2.6, 3.2]);
const inRange = (hour, [from, to]) => from <= to ? hour >= from && hour < to : hour >= from || hour < to;
const KIND = Object.freeze({
    clear: { wind: 0.25, clouds: 0.2, overcast: 0, fog: 1 },
    cloudy: { wind: 0.6, clouds: 0.8, overcast: 0.3, fog: 1.3 },
    rain: { wind: 1.1, clouds: 0.95, overcast: 0.85, fog: 2.4 },
    storm: { wind: 2.1, clouds: 1, overcast: 1, fog: 3.4 }
});
// The lane is 1.72 m wide; a puddle stays inside this distance from the lane centre.
const LANE_HALF = 0.8;
const PUDDLE_RADIUS = Object.freeze([0.28, 0.56]);
// Puddle edge to tee and to cup, and the free gap between two puddles (metres).
const PUDDLE_TEE_GAP = 1.3, PUDDLE_CUP_GAP = 1.25, PUDDLE_SPACING = 0.35;
// Metres of lane per puddle; a short hole never drowns.
const PUDDLE_SPAN = Object.freeze({ rain: 5.5, storm: 3.2 });
const NIGHT_ZENITH = [0.035, 0.06, 0.14], NIGHT_HORIZON = [0.10, 0.16, 0.30], NIGHT_BELOW = [0.03, 0.05, 0.10], NIGHT_CLOUD = [0.10, 0.13, 0.20];
const DUSK_ZENITH = [0.16, 0.20, 0.42], DUSK_HORIZON = [1.0, 0.56, 0.30], DUSK_BELOW = [0.12, 0.10, 0.16], DUSK_CLOUD = [1.0, 0.62, 0.42];
const MOON_LIGHT = 1.1;
const clamp01 = value => Math.max(0, Math.min(1, value));
const smooth = (from, to, value) => { const t = clamp01((value - from) / (to - from)); return t * t * (3 - 2 * t); };
const rgb = hex => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
const hexOf = color => color.map(channel => Math.round(clamp01(channel) * 255)).reduce((hex, channel) => hex * 256 + channel, 0);
const mix = (a, b, amount) => a.map((value, index) => value + (b[index] - value) * amount);
const scale = (color, factor) => color.map(value => value * factor);
const gray = (color, amount) => { const luma = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]; return mix(color, [luma, luma, luma], amount); };
const deepFreeze = value => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); }
    return value;
};

function hashString(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193); }
    return hash >>> 0;
}
// mulberry32, seeded per purpose so one stream never shifts another.
function stream(seed, label) {
    let state = (seed ^ hashString(label)) >>> 0;
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ state >>> 15, 1 | state);
        t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}
function pick(weights, random) {
    let rest = random();
    for (let index = 0; index < weights.length; index++) { rest -= weights[index]; if (rest < 0) return index; }
    return weights.length - 1;
}

// A saved or generated seed is an unsigned 32-bit integer; anything else hashes to one.
export function normalizeSeed(value) {
    if (Number.isInteger(value)) return value >>> 0;
    return typeof value === 'string' && value ? hashString(value) : 0;
}
export function randomSeed() {
    return Math.floor(Math.random() * 4294967296) >>> 0;
}
export const isWeatherWorld = world => WEATHER_WORLDS.includes(world);

// Number of weather holes before `index` in a round's course list.
export function weatherOrdinal(courseIds, courses, index = courseIds?.length ?? 0) {
    const byId = new Map((Array.isArray(courses) ? courses : []).map(course => [course?.id, course]));
    let count = 0;
    for (let i = 0; i < index && i < courseIds.length; i++) if (isWeatherWorld(byId.get(courseIds[i])?.world)) count++;
    return count;
}

// +1 at noon, -1 at midnight, 0 at 6 and 18 o'clock.
export const sunHeight = hour => Math.sin((((hour % 24) + 24) % 24 - 6) / 24 * Math.PI * 2);
export function dayPhase(hour) {
    const height = sunHeight(hour);
    if (height > 0.30) return 'day';
    if (height > -0.45) return hour < 12 ? 'dawn' : 'dusk';
    return 'night';
}

// The weather of the weather hole with the given ordinal (0 = first weather hole of the round).
export function weatherCondition(seed, ordinal = 0, world = '') {
    const base = normalizeSeed(seed), step = Math.max(0, Math.floor(Number(ordinal) || 0));
    // Ash and snow never wet the lane: a volcano hole shows ash and a frost hole snow instead of rain, both with dry physics.
    const ash = world === 'volcano', snow = world === 'frost';
    let kindIndex = pick(FIRST_KIND, stream(base, 'kind:0'));
    let hour = START_HOUR[0] + (START_HOUR[1] - START_HOUR[0]) * stream(base, 'hour:0')();
    for (let i = 1; i <= step; i++) {
        kindIndex = pick(NEXT_KIND[kindIndex], stream(base, 'kind:' + i));
        const [from, to] = inRange(hour % 24, NIGHT_HOURS) ? NIGHT_STEP : HOUR_STEP;
        hour += from + (to - from) * stream(base, 'hour:' + i)();
    }
    const kind = WEATHER_KINDS[kindIndex];
    hour = ((hour % 24) + 24) % 24;
    const random = stream(base, 'state:' + step);
    const intensity = kind === 'storm' ? 0.85 + 0.15 * random() : kind === 'rain' ? 0.5 + 0.4 * random() : 0;
    const windAngle = random() * Math.PI * 2, windSpeed = KIND[kind].wind * (0.8 + 0.4 * random());
    const loose = kind === 'clear' || kind === 'cloudy' ? 0.85 + 0.3 * random() : 1;
    const phase = dayPhase(hour);
    return deepFreeze({
        seed: base, ordinal: step, kind, intensity,
        // Wet grass rolls shorter; only rain and storm wet the lane.
        wetness: ash || snow ? 0 : kind === 'storm' ? 1 : kind === 'rain' ? Math.round(intensity * 20) / 20 : 0,
        ash, snow,
        hour, phase,
        // Wind moves the flag and the rain only; it never touches the ball.
        wind: { x: Math.cos(windAngle) * windSpeed, z: Math.sin(windAngle) * windSpeed, speed: windSpeed },
        clouds: Math.min(1, KIND[kind].clouds * loose), overcast: KIND[kind].overcast, fog: KIND[kind].fog,
        // Puddles the physics should keep when the lane offers room for them.
        puddles: ash || snow ? 0 : kind === 'storm' ? 7 + Math.round((intensity - 0.85) / 0.15 * 3) : kind === 'rain' ? 3 + Math.round((intensity - 0.5) / 0.4 * 3) : 0,
        key: kind + ':' + phase
    });
}

function routeLine(points) {
    const usable = (Array.isArray(points) ? points : []).filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[2]));
    if (usable.length < 2) return null;
    const lengths = [0];
    for (let i = 1; i < usable.length; i++) lengths.push(lengths[i - 1] + Math.hypot(usable[i][0] - usable[i - 1][0], usable[i][2] - usable[i - 1][2]));
    return { points: usable, lengths, length: lengths[lengths.length - 1] };
}
function pointAt(line, distance) {
    let index = 1;
    while (index < line.points.length - 1 && line.lengths[index] < distance) index++;
    const a = line.points[index - 1], b = line.points[index], span = line.lengths[index] - line.lengths[index - 1];
    const t = span > 0 ? clamp01((distance - line.lengths[index - 1]) / span) : 0;
    const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz) || 1;
    return { x: a[0] + dx * t, z: a[2] + dz * t, tx: dx / length, tz: dz / length };
}

// Puddle candidates for one hole: circles on the lane beside the route lines, away from
// the tee, the cup and each other. `count` is how many of them the physics should keep
// (the lane length caps it) and twice that number is offered, because the physics drops
// the ones that do not lie on flat floor. Deterministic for a seed, hole and ordinal.
export function puddleLayout(course, condition) {
    const asked = Math.min(MAX_PUDDLES, condition?.puddles || 0);
    if (!asked) return { specs: [], count: 0 };
    const lines = [course?.path, ...(Array.isArray(course?.corridors) ? course.corridors : [])].map(routeLine).filter(line => line && line.length > 0);
    const total = lines.reduce((sum, line) => sum + line.length, 0);
    if (!total) return { specs: [], count: 0 };
    // The longer the lane, the more puddles.
    const wanted = Math.min(asked, Math.max(2, Math.round(total / (PUDDLE_SPAN[condition.kind] ?? PUDDLE_SPAN.rain))));
    const random = stream(normalizeSeed(condition.seed), 'puddles:' + (course?.id ?? '') + ':' + (condition.ordinal ?? 0));
    const tee = course?.tee, cup = course?.cup, specs = [], offered = wanted * 2;
    for (let attempt = 0; attempt < offered * 6 && specs.length < offered; attempt++) {
        let rest = random() * total, line = lines[lines.length - 1];
        for (const candidate of lines) { rest -= candidate.length; if (rest < 0) { line = candidate; break; } }
        const at = pointAt(line, random() * line.length);
        const r = PUDDLE_RADIUS[0] + (PUDDLE_RADIUS[1] - PUDDLE_RADIUS[0]) * random();
        const offset = (random() * 2 - 1) * (LANE_HALF - r);
        const x = at.x - at.tz * offset, z = at.z + at.tx * offset;
        if (tee && Math.hypot(x - tee[0], z - tee[2]) < PUDDLE_TEE_GAP + r) continue;
        if (cup && Math.hypot(x - cup[0], z - cup[2]) < PUDDLE_CUP_GAP + r) continue;
        if (specs.some(other => Math.hypot(x - other.x, z - other.z) < other.r + r + PUDDLE_SPACING)) continue;
        specs.push({ x, z, r });
    }
    return { specs, count: wanted };
}
export function puddleSpecs(course, condition) { return puddleLayout(course, condition).specs; }

// The look of a hole under a condition: time of day first, then the overcast sky. The
// result has the shape of LOOKS (see minigolf-looks.js) and is safe to hand to the sky,
// water, light, fog, grade and effects code.
export function weatherLook(look, condition) {
    if (!look || !condition) return look;
    const height = sunHeight(condition.hour);
    // Twilight is long: the sky keeps its warm band from about 17 to 20 o'clock.
    const day = smooth(-0.45, 0.25, height), twilight = Math.max(0, 1 - Math.abs(height) / 0.5);
    const overcast = clamp01(condition.overcast), rain = condition.kind === 'storm' ? 1 : condition.kind === 'rain' ? 0.6 : 0;
    const grayAmount = overcast * 0.8, dim = 1 - overcast * (0.16 + 0.2 * rain);
    const tone = (dayColor, duskColor, nightColor, duskAmount = 0.75) => mix(mix(nightColor, dayColor, day), duskColor, twilight * duskAmount);

    const zenith = scale(gray(tone(rgb(look.sky.zenith), DUSK_ZENITH, NIGHT_ZENITH), grayAmount), dim);
    const horizon = scale(gray(tone(rgb(look.sky.horizon), DUSK_HORIZON, NIGHT_HORIZON, 0.8), grayAmount * 0.85), dim);
    const below = scale(gray(tone(rgb(look.sky.below), DUSK_BELOW, NIGHT_BELOW, 0.7), grayAmount), dim);
    const cloudColor = scale(gray(tone(rgb(look.sky.cloudColor), DUSK_CLOUD, NIGHT_CLOUD, 0.7), 0.5 * overcast), 0.96 - 0.42 * rain * overcast);
    // The disc is the sun before and the moon after the hand-over; it is gone while one becomes the other.
    const handover = smooth(0, 0.12, Math.abs(height + 0.20));
    const disc = scale(tone(rgb(look.sky.sun), [1.0, 0.62, 0.36], [0.8, 0.87, 1.0]), (1 - 0.85 * overcast) * handover);

    // One directional light: the sun while it is up, the moon once it is down. Both fade
    // to zero at the hand-over, so the shadows never jump.
    const flat = Math.hypot(look.sun.direction[0], look.sun.direction[2]) || 1, ax = look.sun.direction[0] / flat, az = look.sun.direction[2] / flat;
    const moon = height < -0.20, turn = moon ? 2.6 : 0;
    const elevation = moon ? 0.72 : 0.14 + 0.92 * Math.max(0, height);
    const dx = ax * Math.cos(turn) - az * Math.sin(turn), dz = ax * Math.sin(turn) + az * Math.cos(turn);
    const sunUp = smooth(-0.20, 0.25, height), moonUp = 1 - smooth(-0.45, -0.20, height);
    const water = look.water;
    const dryStorm = water?.mode === 'ice' || water?.mode === 'lava';
    const tropical = water?.mode === 'lagoon' || water?.mode === 'jungle';
    const fogFactor = dryStorm || tropical ? Math.min(1.7, condition.fog) : condition.fog;
    const rimIntensity = 0.5 * (1 - day);
    // Keep the tropical rails and felt legible through dusk and storms,
    // including the low quality tier without bloom or post-processing.
    const fill = tropical ? {
        ...look.rim,
        color: hexOf(mix(rgb(look.rim.color), [.64, .79, 1], 1 - day)),
        intensity: look.rim.intensity + 1.05 * (1 - day) + .57 * overcast
    } : null;
    return deepFreeze({
        exposure: look.exposure * (1 + 0.25 * (1 - day)) * (1 + 0.12 * overcast * rain),
        background: hexOf(horizon),
        sky: {
            ...look.sky, zenith: hexOf(zenith), horizon: hexOf(horizon), below: hexOf(below), sun: hexOf(disc), cloudColor: hexOf(cloudColor),
            clouds: clamp01(condition.clouds), overcast, nightStars: (1 - day) * (1 - overcast)
        },
        fog: look.fog ? { color: hexOf(mix(rgb(look.fog.color), horizon, tropical ? .18 + .62 * (1 - day) : .5)),
            density: look.fog.density * fogFactor * (1 + (tropical ? .18 : .5) * (1 - day)) } : null,
        sun: {
            color: hexOf(moon ? [0.72, 0.82, 1.0] : tone(rgb(look.sun.color), [1.0, 0.6, 0.36], [0.72, 0.82, 1.0], 0.8)),
            intensity: moon ? MOON_LIGHT * moonUp * (1 - 0.55 * overcast) : look.sun.intensity * sunUp * (1 - 0.7 * overcast),
            direction: [dx * Math.cos(elevation), Math.sin(elevation), dz * Math.cos(elevation)]
        },
        // A cool fill light from the far side keeps the lane readable at night.
        rim: dryStorm ? { ...look.rim, intensity: look.rim.intensity + rimIntensity + .55 * overcast }
            : fill || (rimIntensity > 0.02 ? { color: 0x9bb8ff, intensity: rimIntensity, direction: [-dx * Math.cos(0.5), Math.sin(0.5), -dz * Math.cos(0.5)] } : look.rim),
        environment: look.environment * (1 + 0.75 * (1 - day)),
        bloom: { ...look.bloom, strength: look.bloom.strength * (1 + 0.35 * (1 - day)) },
        grade: { ...look.grade, contrast: look.grade.contrast * (1 + 0.03 * overcast), saturation: look.grade.saturation * (1 - 0.14 * overcast - 0.06 * (1 - day)), vignette: look.grade.vignette, lift: (look.grade.lift || 0) + .22 * (1 - day) },
        water: water && water.mode !== 'void' ? {
            ...water,
            // Lava glows by itself and stays bright at night; every other liquid follows the daylight.
            shallow: hexOf(scale(gray(rgb(water.shallow), 0.35 * overcast), water.mode === 'lava' ? 0.88 + 0.12 * day : (0.4 + 0.6 * day) * (1 - 0.25 * rain * overcast))),
            deep: hexOf(scale(gray(rgb(water.deep), 0.25 * overcast), water.mode === 'lava' ? 0.8 + 0.2 * day : (0.45 + 0.55 * day) * (1 - 0.2 * rain * overcast))),
            foam: hexOf(scale(rgb(water.foam), water.mode === 'lava' ? 0.85 + 0.15 * day : 0.5 + 0.5 * day))
        } : water,
        fx: { ...look.fx }
    });
}

// "14:20" in the page language, 24-hour clock.
export function formatHour(hour, lang) {
    const minutes = Math.round((((Number(hour) || 0) % 24) + 24) % 24 * 60) % 1440;
    const date = new Date(Date.UTC(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));
    const options = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' };
    try { return new Intl.DateTimeFormat(lang || undefined, options).format(date); }
    catch (_) { return new Intl.DateTimeFormat('en', options).format(date); }
}

// One line for the plaque and the hole banner: kind, clock and whether puddles lie on the lane.
export function weatherLine(condition, puddles, tr) {
    if (!condition) return '';
    const falling = condition.kind === 'rain' || condition.kind === 'storm', storm = condition.kind === 'storm';
    const kindKey = !falling ? 'weather_' + condition.kind
        : condition.ash ? (storm ? 'weather_ash_storm' : 'weather_ash')
        : condition.snow ? (storm ? 'weather_blizzard' : 'weather_snow')
        : 'weather_' + condition.kind;
    const parts = [tr(kindKey), formatHour(condition.hour)];
    if (puddles > 0) parts.push(tr('weather_puddles'));
    return parts.join(' · ');
}
