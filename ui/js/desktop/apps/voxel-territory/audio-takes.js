// Keep the build, preload list and runtime in sync.
export const fourTakes = id => [id, id + '-2', id + '-3', id + '-4'];
export const collapseTakes = [...fourTakes('fall'), 'fall-5'];
export const bodyHits = Array.from({ length: 5 }, (_, i) => 'body-hit-' + (i + 1));
export const bulbs = Array.from({ length: 5 }, (_, i) => 'bulb-' + (i + 1));
export const hitVoices = Array.from({ length: 8 }, (_, i) => 'hit-' + (i + 1));

// Balance the first 400 ms of the approved reports. The older CC0 buffers
// remain available if a browser fails to load a particular weapon.
export const gunshots = {
    luger:    { name: 'shot-luger',    gain: 0.79, fallback: 'shot2' },
    thompson: { name: 'shot-thompson', gain: 1.02, fallback: 'shot2' },
    mp40:     { name: 'shot-mp40',     gain: 0.91, fallback: 'shot2' },
    k43:      { name: 'shot-k43',      gain: 0.97, fallback: 'shot3' },
    mg42:     { name: 'shot-mg42',     gain: 1.14, fallback: 'shot1' },
};

// Each sound has its own shuffle bag, including across map changes. Never
// repeat the last take when refilling it. This uses presentation randomness.
export function takeRotation(id, random = Math.random) {
    const takes = Array.isArray(id) ? id : fourTakes(id);
    let bag = [], last;
    return () => {
        if (!bag.length) bag = takes.slice();
        const previous = bag.indexOf(last);
        let index = Math.floor(random() * (bag.length - Number(previous >= 0)));
        if (previous >= 0 && index >= previous) index++;
        last = bag.splice(index, 1)[0];
        return last;
    };
}
