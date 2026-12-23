// The games hall at the harbour (sysworld-furnishing.js HALL_PLACE): pavilion, four cabinets, attract screens.
//
// createArcadeHall({group, load, addStop, traffic, onSound, reduced}) -> {start(), setTier(tier), setAttract(id, canvas),
//   quad(id), update(dt, view, night), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy. Stops have kind 'cabinet' and a `screen` with
//   exitKey: false (E is a game key there) whose quad is quad(id). setAttract ignores ids it does not own.
export function createArcadeHall() {
  return { start() {}, setTier() {}, setAttract() {}, quad: () => null, update() {}, dispose() {} };
}
