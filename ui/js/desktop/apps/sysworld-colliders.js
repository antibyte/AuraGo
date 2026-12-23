import {LOBBIES,lobbySolids} from './sysworld-lobbies.js';

// Solids of the enterable buildings and of what rises above them. Everything else of the island city (canals,
// walls, furniture, trees, landmark feet) is installed by createIslandCity (sysworld-island-city-layout.js).

// One catalog for colliders and tests: entries of later catalogs replace earlier ones with the same id. Accepts
// Maps or manifests ({assets: [...]}).
export function kitCatalog(...catalogs){
  const merged=new Map();
  for(const c of catalogs)for(const [id,a] of c instanceof Map?c:(c?.assets||[]).map(a=>[a.id,a]))merged.set(id,a);
  return merged;
}
// Upper solids [half width, from, to]: the spire's stepped shaft keeps the sky deck and the east lift free; the
// other tall district buildings are one box up to their crown. Drones and the hover pack fly around them.
export const upperSolids={agent:[[5.9,8,13],[5.4,13,29],[4.7,29,42.5],[4.2,42.5,61.5],[3.6,61.5,72.2],[2.6,72.2,116]]};
export function installCityColliders(traffic,catalog,districts) {
  for(const d of districts) {
    // Enterable buildings: walls with door gaps, corner piers, lintels, ceiling slab, urns, spire legs (registry),
    // plus the interior's fixtures from its kit v3 manifest (building-local glTF boxes at the district origin).
    lobbySolids(d.id).forEach((box,i)=>traffic.solid('district:'+d.id+':lobby:'+i,box));
    for(const asset of new Set(LOBBIES.filter(l=>l.district===d.id).map(l=>l.asset)))
      (catalog.get(asset)?.navigation?.colliders||[]).forEach((b,i)=>traffic.solid('district:'+d.id+':'+asset+':'+i,{x:d.x,z:d.z,min:[b[0],b[1],b[2]],max:[b[3],b[4],b[5]]}));
    const upper=upperSolids[d.id]||(d.height>8?[[Math.min(8,d.radius*.55),8,d.height]]:[]);
    upper.forEach(([half,from,to],i)=>traffic.solid('district:'+d.id+':upper:'+i,{x:d.x,z:d.z,min:[-half,from,-half],max:[half,to,half]}));
  }
}
