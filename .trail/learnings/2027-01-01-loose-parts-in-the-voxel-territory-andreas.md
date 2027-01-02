---
title: Loose parts in the Voxel Territory sky came from small models split along the batch grid
author: Andreas
date: 2027-01-01
branch: vt-look-2
id: l-1711c705
scope: repo
status: active
src: agent
touches:
  - documentation/voxel-territory.md
  - ui/js/desktop/apps/voxel-territory/AGENTS.md
  - ui/js/desktop/apps/voxel-territory/action-audio.js
  - ui/js/desktop/apps/voxel-territory/aftermath.js
  - ui/js/desktop/apps/voxel-territory/airstrike-audio.js
  - ui/js/desktop/apps/voxel-territory/airstrike.js
  - ui/js/desktop/apps/voxel-territory/ambience.js
  - ui/js/desktop/apps/voxel-territory/audio-takes.js
  - ui/js/desktop/apps/voxel-territory/audio.js
  - ui/js/desktop/apps/voxel-territory/bearing-load.js
---

## Decided
Small instanced models (birds, insects) are built ten metres away from the origin and their geometry is moved back. The snow plumes of the winter maps start from snowy ledges only and blow around the valley, with less strength in ray-traced frames.

In the code: `wingspan()` in `birds.js`, `standing()` in `wildlife.js`, `world.summits` from `flight.js`, `spindrift()` in `vapour.js`.

## Tried and ruled out
- A player reported things floating over Frostpass. The map boxes were all connected to the ground. The cause was the eagles: the batch splits boxes along a 20 m grid, so a model around the origin became four meshes and only the first was drawn. One wing and a loose piece circled the valley, on all seven maps.
- Forgetting to move the geometry back draws the animal ten metres beside its place, which looks like a missing animal, not like a wrong offset.
- Snow plumes from the highest points of the skyline started at treetops and read as white balls. Blowing along the valley they shrank to one bright ball for a player looking down the street.
- Blowing across the valley still made glowing balls over the peaks for a player looking across, most of all with ray tracing.
- Trees swaying in the vertex stage were dropped: the ray-traced level would keep the shadows of the still tree.

## Watch out
Check every new flying thing from the street and against the sky in full resolution. At thumbnail size a broken bird passes for a bird. Seen from the side, wing steps that do not touch in height look like loose slats.
Square seams in the WebGL clouds came from the noise: the compiler folded `hash(i+1)` of one cell differently from `hash(i)` of its neighbour. A `floor(p+.5)` inside the hash keeps both alike.
Ray tracing takes a while to get ready. About 10 ms per frame in place of 20 means the picture shows the classic path.
The two browser tests of the game exceed their time limits when they run at the same time or next to other measurements. Both pass one after the other. WebGL frame times also jump between two levels for the same build, so compare only runs taken by turns.
