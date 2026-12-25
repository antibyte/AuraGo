interface Satellite {
  id: string;
  altitude: number;
}

enum Orbit { Low, High }

function orbitOf(satellite: Satellite): Orbit {
  const limit: number = 500;
  return satellite.altitude > limit ? Orbit.High : Orbit.Low; // stop here
}

console.log(Orbit[orbitOf({ id: 'hubble', altitude: 535 })]);
