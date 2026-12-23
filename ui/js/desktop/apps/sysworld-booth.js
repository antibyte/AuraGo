// The phone booth at the quay (sysworld-furnishing.js BOOTH_PLACE): door, receiver, lamp, little screen.
//
// createBooth({group, load, addStop, traffic, onSound, reduced}) -> {start(), setTier(tier), setDoor(open), door(),
//   setReceiver(lifted), view(), update(dt, night), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy. The stop has kind 'booth' and no `screen`: using it reports
//   onStop, the phone then calls city.setBooth(true), which shuts the door, lifts the receiver and holds the view at
//   view() (world pose {position, quaternion: [x,y,z,w]} inside the booth, or null to stay). door() is the openness
//   0..1 the sound zones read.
export function createBooth() {
  return { start() {}, setTier() {}, setDoor() {}, door: () => 0, setReceiver() {}, view: () => null, update() {}, dispose() {} };
}
