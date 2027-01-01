// Keep the build, preload list and runtime in sync.
export const fourTakes = id => [id, id + '-2', id + '-3', id + '-4'];
const fiveTakes = id => [...fourTakes(id), id + '-5'];
export const collapseTakes = fiveTakes('fall');
export const rocketImpacts = fiveTakes('rocket-impact');
export const mortarImpacts = fiveTakes('mortar-impact');
export const mortarLaunch = 'mortar-launch';

// One mono buffer per material. Each half-second slot holds a separate
// strike, with silent edges so playback never bleeds into the next hit.
const contacts = ['stone', 'wood', 'metal', 'glass', 'dirt', 'snow', 'water', 'headPass'];
export const contactBanks = contacts.map(id => id === 'headPass' ? 'near-head' : 'strike-' + id);
export const contactCount = bank => ['strike-stone', 'strike-wood', 'strike-metal'].includes(bank) ? 6 : 5;
export function contactRotations() {
    return Object.fromEntries(contacts.map((material, i) => {
        const path = 'foley/' + contactBanks[i];
        const takes = Array.from({ length: contactCount(contactBanks[i]) },
            (_, slot) => ({ path, offset: slot * 0.5, duration: 0.48, level: 1 }));
        return [material, takeRotation(takes)];
    }));
}

// Quiet cuts between withdrawal, insertion and action. Reuse the same
// 48 kHz recording across all phases, including faster veteran reloads.
export const reloadCuts = {
    carbine: [0, 0.36, 0.94, 1.4402],
    pistol:  [0, 0.20, 0.53, 1.0205],
    compact: [0, 0.62, 1.56, 2.0313],
    scope:   [0, 0.45, 0.91, 1.535],
    heavy:   [0, 0.64, 1.38, 2.114],
};
export const reloadTakes = Object.keys(reloadCuts).map(id => 'reload-' + id);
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
