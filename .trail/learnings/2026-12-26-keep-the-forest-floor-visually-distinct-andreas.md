---
title: Keep the forest floor visually distinct from gaps in Runenpfad
author: Andreas
date: 2026-12-26
branch: main
id: l-a04ddd3d
scope: repo
status: active
src: agent
touches:
  - ui/desktop_runenpfad_test.go
  - ui/js/desktop/apps/runenpfad/canopy.js
  - ui/js/desktop/apps/runenpfad/view.js
---

## Decided
Keep the closest woodland foliage in warm earth and olive tones. Reserve cool colours at the foot of the opening cliff for the actual sky through a pit. Draw foreground foliage before hazards so a camera drop cannot hide spikes.

## Tried and ruled out
Dark blue foreground ferns looked like part of the rock in screenshots. The unchanged desktop browser run then timed out at its underground seam check. Reading the raw Canvas pixels showed the ferns had more blue than red. Changing the woodland material made that same test pass with the original timeout.

## Watch out
The seam test reads the base Canvas including scenery, even in GPU mode. Check the actual camera crop before changing a ground tile, a shader or the test deadline.

In the code: ui/desktop_runenpfad_test.go TestDesktopRunenpfadBrowser samples 13 pixels around x=144 at 28 CSS pixels above the canvas bottom. Compare the woodland palette and drawFront in ui/js/desktop/apps/runenpfad/canopy.js.
