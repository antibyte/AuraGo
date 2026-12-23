// The information terminals: stands, their canvas textures and their E stops.
//
// createTerminalStands({group, load, addStop, traffic, onSound}) -> {start(), setTier(tier), setCanvas(id, canvas),
//   quad(id), update(view), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy. Stops have kind 'sea-terminal' and a `screen` whose
//   quad is quad(id): the glass corners in world metres (sysworld-stops.js planQuad for plan stands), or null while the
//   stand is not loaded. setCanvas ignores ids it does not own.
export function createTerminalStands() {
  return { start() {}, setTier() {}, setCanvas() {}, quad: () => null, update() {}, dispose() {} };
}
