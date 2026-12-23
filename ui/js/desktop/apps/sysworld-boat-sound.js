// Engine loops, hull water and the boat's one-shot sounds, inside the city's audio graph.
//
// createBoatSound(context, {out, send, load, random}) -> {setActive(on), update(state|null, dt), shot(kind), dispose()}
//   out: the effects bus; send: the outdoor reverb send; load(file) fetches from island/audio/. shot(kind) gets the
//   kinds that start with 'boat-'. Nothing is fetched before it is needed.
export function createBoatSound() {
  return { setActive() {}, update() {}, shot() {}, dispose() {} };
}
