// Prints a satellite and ends with code 3.
const altitudes = new Map([['hubble', 535], ['iss', 418]]);

function describe(id) {
  const satellite = { id, altitude: altitudes.get(id), passes: [1, 2, 3], next: null };
  console.log('found', satellite); // an object the console can open
  return satellite; // stop here
}

const numbers = Array.from({ length: 10000 }, (_, n) => n * n);
const satellite = describe('hubble');
console.error('going down');
console.log(satellite.id.toUpperCase(), numbers.length, process.argv.slice(2), process.env.ORBIT_MODE);
process.exitCode = 3;
