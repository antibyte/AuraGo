// Where the living machines and the civic landmarks stand (data only, no imports: the furnishing rules read it
// before the walking rules exist). Re-exported by sysworld-places.js.

// Fixed places belong to the city, never to a changing telemetry inventory.
export const livingPlaces = [
  {id:'repair-bay',district:'infra',x:-26,z:-62,role:'technician'},
  {id:'parcel-sorter',district:'missions',x:27.6,z:49.4,role:'courier'},
  {id:'relay-mast',district:'integrations',x:57.5,z:-19,role:'archivist'},
  {id:'kinetic-fountain',district:'graph',x:-28.5,z:49.75,role:'archivist'},
  {id:'glass-garden',district:'graph',x:40,z:-68,role:'technician'},
  {id:'meeting-charge',district:'operations',x:8,z:46,role:'courier'},
];
// Civic landmarks are authored in Blender and keep their own animated parts. The turbine stands on the harbour
// water below the quay.
export const landmarkPlaces = [
  {id:'data-monument',x:0,z:27.2,y:0,angle:0,clip:'spin'},
  {id:'sky-pod',x:56,z:47,y:0,angle:0,clip:'scan'},
  {id:'tidal-turbine',x:0,z:96,y:-3.2,angle:Math.PI,clip:'spin'},
];
