// Keep the build, preload list and runtime in sync for each four-take sound.
export const fourTakes = id => [id, id + '-2', id + '-3', id + '-4'];

// Each sound has its own shuffle bag, including across map changes. Never
// repeat the last take when refilling it. This uses presentation randomness.
export function takeRotation(id, random = Math.random) {
    let bag = [], last;
    return () => {
        if (!bag.length) bag = fourTakes(id);
        const previous = bag.indexOf(last);
        let index = Math.floor(random() * (bag.length - Number(previous >= 0)));
        if (previous >= 0 && index >= previous) index++;
        last = bag.splice(index, 1)[0];
        return last;
    };
}
