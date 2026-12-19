// Keep the build, preload list and runtime in sync.
export const fourTakes = id => [id, id + '-2', id + '-3', id + '-4'];
export const bodyHits = Array.from({ length: 5 }, (_, i) => 'body-hit-' + (i + 1));
export const bulbs = Array.from({ length: 5 }, (_, i) => 'bulb-' + (i + 1));
export const hitVoices = Array.from({ length: 8 }, (_, i) => 'hit-' + (i + 1));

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
