// The world visit: from "E Einsteigen" at a berth to stepping ashore again, the picture camera belongs to it in world
// metres (the boat, then the walk on an island). The scene calls it; it alone builds the voyage, the isle walk and the
// boat camera.
//
// createVisit({rig, ground, sea, circles, reduced, addStop, onChange, onSound, voyage?, walk?, boatCamera?})
//   rig          sysworld-view.js            ground(x, z)   terrain height     sea(x, z, t)   water height
//   circles()    moving craft and buoys as {x, z, r}[] (world)                 reduced()      reduced motion
//   addStop      the E registry (sysworld-stops.js); boarding at the city quay is a plan stop registered here
//   onChange(v)  v = {state, id?, from?, speed? (km/h), current?}; state 'off' | 'boarding' | 'boat' | 'mooring' |
//                'island' | 'choose' (reduced motion: offer the islands as a list, then goTo)
//   onSound(kind, x, y, z, id)
//   voyage, walk, boatCamera: replace the own ones (tests)
// advance(dt, t, keys) returns the camera pose {position, quaternion, cut?} in world metres while active, else null.
// candidates() returns what E does right now as {kind, id, label, fallback, x?, z?}[] (not the registered stops).
// ear() is the world place and facing {x, y, z, fx, fz} of the visitor. boatState() is the voyage state (moored at its
// berth while off) or null; view() 'chase' | 'helm'.
export function createVisit() {
  const ear = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
  return {
    active: () => false,
    get state() { return 'off'; },
    board() {},
    goTo() {},
    advance: () => null,
    look() {},
    toggleView() {},
    interact() {},
    candidates: () => [],
    reduce() {},
    leave() {},
    ear: () => ear,
    boatState: () => null,
    view: () => 'chase',
    dispose() {},
  };
}
