// The race boat in the picture: model, instrument needles, wheel, throttle, lamps and pennant.
//
// createBoat({group, load}) -> {start(), setTier(tier), update(dt, state, view, mode), dispose()}
//   load(id, lod) resolves a world-space kit copy. start() is called after the first picture; LOD by tier: high and
//   ultra 0, medium 1, low 2. state: the voyage state or null; view: the picture camera; mode: 'chase' | 'helm'.
export function createBoat() {
  return { start() {}, setTier() {}, update() {}, dispose() {} };
}
