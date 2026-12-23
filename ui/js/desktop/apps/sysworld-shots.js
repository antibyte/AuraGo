// Composed camera shots of the island. World metres; `drift` is how far the camera dollies while a tour shot lasts.
export const HOME = Object.freeze({ position: [88, 78, 196], target: [-8, 21, -14], fov: 45 });
export const STREET_FOV = 43;
export const TOUR_SECONDS = 9;

// The opening flight: low over the lagoon reef, up past the beach palms, across the harbour, into the home view.
export const INTRO = Object.freeze({
  seconds: 7,
  positions: [[205, 4.5, 150], [170, 12, 160], [112, 27, 190], HOME.position],
  targets: [[128, 3, 56], [86, 9, 20], [6, 18, -16], HOME.target],
});

// One shot per district (`id`), then four views of the island itself.
export const TOUR = Object.freeze([
  { id: 'agent', position: [58, 34, 78], target: [-3, 44, -14], fov: 42, drift: [-14, 6, 4] },
  { id: 'infra', position: [-92, 42, 6], target: [-47, 27, -54], fov: 36, drift: [10, 2, 8] },
  { id: 'integrations', position: [92, 30, 36], target: [44, 25, -10], fov: 36, drift: [-4, 3, 14] },
  { id: 'missions', position: [78, 20, 90], target: [38, 13, 36], fov: 36, drift: [-12, 2, 4] },
  { id: 'memory', position: [-90, 30, 40], target: [-42, 19, -8], fov: 36, drift: [8, 2, 10] },
  { id: 'graph', position: [-70, 17, 92], target: [-37, 15, 34], fov: 38, drift: [12, 3, 0] },
  { id: 'operations', position: [24, 14, 92], target: [-2, 14, 30], fov: 40, drift: [-14, 4, -2] },
  { position: [34, 34, -22], target: [-4, 46, -128], fov: 46, drift: [-10, 14, -4] },        // the falls
  { position: [232, 42, 128], target: [112, 4, 12], fov: 44, drift: [-16, -6, 22] },         // the lagoon
  { position: [-262, 30, 72], target: [-150, 20, -30], fov: 40, drift: [6, 6, -24] },        // the western cliffs
  { position: [-78, 9, 196], target: [2, 16, 40], fov: 40, drift: [24, 2, -4] },             // the harbour light
].map(shot => Object.freeze(shot)));

// The home view for a frame shape: narrower frames step back along the same line.
export function homeView(aspect, position, target) {
  target.fromArray(HOME.target);
  position.fromArray(HOME.position);
  if (aspect < 1.5) position.sub(target).multiplyScalar(Math.min(1.75, Math.sqrt(1.5 / Math.max(.3, aspect)) * (aspect < 1 ? 1.15 : 1))).add(target);
  return position;
}

/* Keeps a camera point out of the ground, the sea and the roofs. ground(x, z) is the terrain height; roofs are
   {x, z, radius, top} cylinders around the landmarks. Changes `p`; returns true when it had to. */
export function keepAbove(p, ground, roofs, clearance = 2.5) {
  let moved = false;
  for (const roof of roofs) {
    const dx = p.x - roof.x, dz = p.z - roof.z, away = Math.hypot(dx, dz);
    if (away >= roof.radius || p.y >= roof.top) continue;
    const up = roof.top - p.y, out = roof.radius - away;
    if (up < out || away < 1e-3) p.y = roof.top;
    else { p.x = roof.x + dx / away * roof.radius; p.z = roof.z + dz / away * roof.radius; }
    moved = true;
  }
  const floor = Math.max(ground(p.x, p.z), 0) + clearance;
  if (p.y < floor) { p.y = floor; moved = true; }
  return moved;
}
