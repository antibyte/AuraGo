# Aura Drift flora art direction

The reference images (`<id>/reference.png`) feed the image-to-3D step for the Aura Drift flora pack:
hero trees, shrubs and cacti. They must read as the same game as the rest of the props, but with the
structure and detail of a real plant.

## Game style (from the shipped kits)

- Chunky toy-diorama shapes, faceted low-poly surfaces, simple readable silhouettes.
- Flat, matte, hand-painted colour fields: no gloss, no specular highlights, no reflections.
  The runtime renders these props with flat shading, so a shiny reference would fight the game.
- Warm golden-hour light from the upper left, a soft neutral sky bounce, gentle ambient occlusion
  in the creases.
- The prop stands on its own, centred, filling the frame; it is a 3D asset sheet, not a picture.

## Plant structure (the detail that is new)

- A real plant's construction: a visible trunk or stems with bark, a crown built from real branches
  that fork and taper, foliage sitting on and around the branch ends.
- Branch structure has to be visible in the silhouette, not hidden inside a blob. Read the plant's
  anatomy from the image alone.
- Leaf or needle clusters are made of many small readable tufts and plates, never one smooth ball.
- Shrubs read as one woody plant with many stems from the base, not as a bouquet of separate bushes.
- Cacti read as a ribbed succulent body: the ribs, the areoles, the spine clusters and the flower
  crown are visible. A cactus is never a smooth green tube.

## Biome palettes (taken from the shipped biome kits)

| Biome | Foliage | Bark, stem | Accents |
| --- | --- | --- | --- |
| alpine, glacier | deep teal-green `#1b5d46` to `#4fba5c`, glacier teals `#14565c` to `#35b088` | `#7a4a30`, dark `#5a3622` | snow `#f2f7ff`, shade `#c9d8f0` |
| forest | emerald to moss `#2c853c` to `#6cc64a` | `#7a4a30`, dark `#5a3622` | red `#e8352e` berries, gold `#e0c43c` |
| desert, salt | dusty olive `#5f7a4a` to `#8f9c5a`, salt grey-green `#9fb08a` to `#c3cfb4` | pale grey-brown `#8a7a63` | terracotta `#e0603f`, ochre `#f2993f`, blush `#ffc6e4` |
| harbour | harbour willow grey-green `#7d9c5a` | `#6a5a4a` | teal `#1fa890`, crate grey `#8a91a8` |
| industry | poplar olive `#4f7040` to `#6f9450` | pale bark `#b8bfce`, dark `#2b2f38` | hazard yellow `#ffc928` |
| metro | cool dark green `#2d4a33` to `#587f52` | `#5a3622` | neon cyan `#bff8ff`, neon pink `#ffb0dc` |
| salt | silvery `#9fb08a`, salt crust `#f4f2ff`, `#aab4cc` | `#7d87a2` | ice blue `#9fe6ff`, orange `#ff9a3c` |

Cactus green is the desert kit green: `#2fa36a`, `#2a9460`, `#33ad70`, with pink `#ff5fa2` and
yellow `#ffd23c` blooms.

## Image format rules (every reference image)

- One square 1024x1024 image of a single 3D game asset.
- A genuine transparent alpha background, not a painted checkerboard and not white.
- No ground plane, no cast shadow on the ground, no other objects, no scenery, no people, no text,
  no letters, no numbers, no logos, no watermark.
- The whole plant is visible and centred and fills about 90 percent of the frame with a small even
  margin. The plant is complete: the top of the crown and the base of the trunk are both inside the
  frame. A small shrub may fill a bit more of the frame so that its structure stays readable.
- Camera: three-quarter view from the front-left, slightly from above (about 25 degrees), mild
  perspective.
- Every form is closed and solid: no thin wires, no chains, no ropes, no lace, no fringe, no
  tassels, no hair strands, no open lattice, no see-through mesh, no floating parts. Real bark and
  real branches are modelled as chunky solid volumes, never as thin lines.
