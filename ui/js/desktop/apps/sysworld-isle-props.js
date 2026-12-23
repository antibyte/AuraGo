// The islands' models and what can be done there: lamp, fire bowl, chest, chimes, loungers, flag.
//
// createIsleProps({group, load, addStop, discover, onSound, reduced}) -> {start(), update(dt, t, night), setTier(tier), dispose()}
//   load(id, lod) resolves a world-space kit copy. start() is called once, when the camera or the boat first comes
//   within 260 m of an island or 8 s after the first picture. addStop(stop) with world: true (sysworld-stops.js).
//   discover(islandId) counts the island's discovery; night is 0 (day) .. 1.
export function createIsleProps() {
  return { start() {}, update() {}, setTier() {}, dispose() {} };
}
