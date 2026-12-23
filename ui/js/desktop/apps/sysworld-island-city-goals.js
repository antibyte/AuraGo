// Where residents spend their free time (pure): leaning at the balustrades over the canals, looking out from the
// quay, sitting on benches and at the cafe tables, watering the beds. Plan metres; headings as traffic uses them
// (0 faces +z, south). A `pose` is presentation only: the body stands in front, the picture moves onto the seat.
import { cityItems } from './sysworld-island-city-layout.js';
import { onWater } from './sysworld-island-city-walk.js';
import { LINES } from './sysworld-waterways.js';

const LEAN = [-62, -47, -12, -3, 31, 43];
const QUAY = [-62, -37, -23, 25, 37, 62];

let cache = null;
export function leisureSpots() {
  if (cache) return cache;
  const out = [];
  const add = (kind, x, z, heading, extra = {}) => { if (!onWater(x, z, .4)) out.push({ kind, x, z, heading, ...extra }); };
  LEAN.forEach((z, i) => {
    const line = LINES[i % 2], side = i % 3 ? 1 : -1;
    add('lean', line + side * 3.95, z, -side * Math.PI / 2);
  });
  for (const x of QUAY) add('view', x, 78.4, 0);
  const { items } = cityItems();
  let benches = 0, beds = 0, cafes = 0;
  items.forEach((p, i) => {
    const fx = Math.sin(p.angle), fz = Math.cos(p.angle);
    if ((p.asset === 'bench' || p.asset === 'street-bench') && i % 2 === 0 && benches < 12) {
      // `seat` metres back from where the body stands
      add('sit', p.x + fx * .95, p.z + fz * .95, p.angle, { pose: 'sit', seat: .9, height: .47 }); benches++;
    }
    if (p.asset === 'cafe-set' && cafes < 5) {
      add('cafe', p.x + fx * 1.75, p.z + fz * 1.75, p.angle + Math.PI, { pose: 'sit', seat: .72, height: .47 }); cafes++;
    }
    if (p.asset === 'flower-bed' && i % 2 && beds < 10) {
      add('water', p.x + fx * 1.35, p.z + fz * 1.35, p.angle + Math.PI, { clip: 'work' }); beds++;
    }
  });
  return (cache = Object.freeze(out));
}

// As living places for society.addPlace: one place per spot.
export const leisurePlaces = () => leisureSpots().map((s, i) => ({
  place: { id: 'leisure-' + s.kind + '-' + i, district: 'operations', x: s.x, z: s.z, role: 'any', leisure: true },
  entry: { navigation: { workpoints: [{ id: 'spot', position: [0, 0, 0], heading: s.heading, pose: s.pose, seat: s.seat, height: s.height, clip: s.clip }] } },
}));
