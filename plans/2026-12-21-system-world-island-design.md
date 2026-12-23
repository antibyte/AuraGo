# System World "Island" – design

Status: direction approved by the user on 2026-12-21 (concept A "Insel", size budget up to 200 MB).
Concept pictures: `C:/disposable/sysworld-wonder/concept/A.jpg` (not in the repo).

## Why
The city was a flat 170 x 174 m slab with a straight road grid, empty dark plots, box towers and one sun plus
ambient light. Earlier rounds polished parts on that base; the base itself reads as cheap. This round replaces
the base: relief, composition, materials, vegetation, water, sky, light, music.

## What stays
District ids and data binding, snapshot/replay/actions API, HUD functions, tram, residents, lobbies, hover
flight, telescopes, sky deck, companion, sea life, accessibility and reduced motion, quality tiers.

## Core idea: plan space and world space
The simulation keeps its flat, tested *plan space* (grid streets, doors, colliders). Rendering maps plan to world:

- `C`: a conformal polynomial (locally rotation plus uniform scale, no shear) bends the grid into an
  amphitheatre of curved boulevards around the southern bay.
- `H`: an analytic terrace height. Three levels, ramps on the north-south streets, retaining walls behind the
  building plots. Added to every vertex, so robots, trams and props follow the ground without new physics.

`sysworld-land.js` owns `C`, `H`, their inverse and the GLSL twin. The twin is injected into three's
`project_vertex`, `worldpos_vertex` and `defaultnormal_vertex` chunks of the isolated renderer bundle, so all
built-in materials and their depth passes follow. Materials with the define `SW_WORLD` stay in world space
(terrain, sea, sky, coast plants, boats). The logical camera stays in plan space on the street; a separate view
camera carries the mapped pose. In the orbit views the camera lives in world space.

Levels (world y, sea = 0): harbour and south terrace 2.5 m, middle terrace 9.5 m (spire, memory, gateways),
north terrace 17 m (foundry, residences, north tram). North of the city a massif rises to about 90 m and feeds
the waterfalls. West: limestone cliffs. South and east: beaches, lagoon with reef. The box skyline goes away.

The two inner north-south streets (x = -18, 18) carry no vehicles. Their carriageways become stone canals that
step down from the north terrace to the harbour; every zebra crossing becomes a small bridge. The outer ring keeps
the tram, with brass-edged rails in pale paving.

Pedestrian links that would climb a retaining wall are removed from the walking graph (living baselines are
re-pinned with that reason).

## Picture
- Sky: ray-marched cumulus rendered over several frames into a panorama, matching the sun of every time of day; the
  same panorama lights the scene (image based light). Sun with cascaded shadows, ambient occlusion, height fog with
  sun scattering, light shafts, filmic grade.
- Sea: depth-tinted lagoon, reef, shore foam from the distance field, sun glitter, sky reflection.
- Falls, canals and mist with flow-mapped water.
- Terrain: eroded height field, cliff/sand/meadow/soil/paving blend with real texture sets (albedo, normal,
  roughness, height).
- Plants: Blender-built skeletons with leaf-card clusters; far impostors.
- Landmarks: new sculptural architecture in Blender on the existing lobby footprints and door positions.
- Residents and tram: new models on the existing rigs and clips.

## Sound
Music per time of day with crossfades, streamed; recorded-style ambience beds per zone (falls, surf, garden,
harbour, night), movement and interaction sounds. ElevenLabs is the source, earshot the judge.

## Budgets
App up to 200 MB on disk. First display at most 25 MB on high; low tier loads reduced textures. 60 fps on the
Arc B580 at 1920 x 1080 on high for the four budget scenes.

## Provenance
Generated art (Codex pictures, Tripo models, ElevenLabs audio) is listed with tool, date and prompt in the
manifest beside each asset family. No external runtime requests.

## Order
1. Ground truth: `sysworld-land.js`, island height field, terrain, sea, sky, light, post.
2. Material sets, plants, rocks.
3. City ground: boulevards, canals, bridges, walls, stairs, balustrades.
4. Landmarks and interiors, residents, tram, boats, furniture.
5. Life, particles, music and ambience, camera shots, HUD.
6. Tiers, tests, acceptance pictures, docs.
