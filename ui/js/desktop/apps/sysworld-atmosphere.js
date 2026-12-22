// The harbour's swell and the wind, pure functions of the clock (no three.js): boats, sound and the island share them.
export function seaHeight(x, z, t) { return .36 * Math.sin(x * .09 + t * .9 + Math.sin(z * .07) * 1.5) + .26 * Math.sin(z * .11 - t * .7 + x * .03) + .12 * Math.sin((x + z) * .21 + t * 1.4) + .07 * Math.sin(x * .52 - z * .37 + t * 2.2); }
// Wind (phase 4): one slowly turning direction with gusts, written into `out` (no allocation). Rain blows harder,
// fog calms it. Leaves (sysworld-surfaces.js), banners, skiff rigs and steam read it; the leaf sound will (phase 5).
export function windAt(t, weather = 'clear', out = {}) {
  const angle = .6 + .5 * Math.sin(t * .013), base = .32 + .12 * Math.sin(t * .021 + 1.1), g = Math.max(0, Math.sin(t * .37) * Math.sin(t * .113 + 1.3));
  out.x = Math.cos(angle); out.z = Math.sin(angle);
  out.strength = Math.min(1, (base + .45 * g * g) * (weather === 'rain' ? 1.5 : weather === 'fog' ? .6 : 1));
  return out;
}
// Phase 6: a lamp's cone fades out when the camera is inside it or within CONE_FADE.outer metres (it would veil the frame).
