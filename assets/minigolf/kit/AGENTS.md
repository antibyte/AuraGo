# AuraGolf procedural kit

## Purpose

Blender 5.3 modules behind AuraGolf's diorama look. `../generate.py` is a thin CLI
over this package (`--out DIR`, `--only kits,courses,previews|all`, `--course N`,
`--worlds W`, `--save-blend`; `--set p3` is accepted for old command lines and is the only
course set). The package builds:

- per-world prop kits (`props-<look>.glb`, one per world of `WORLD_ORDER`: `pirate`, `temple`, `moon`, `volcano`, `frost`, `mars`),
- the courses of `course_data_<world>.py` through the track kit and `courses.py`
  (`course-NN.glb`, manifest version 2, see "Course pipeline (P3)"),
- the menu previews (`--only previews`): the dressed showcase course of each world, rendered with
  Cycles (`previews.COURSES`: `pirate-04`, `temple-09`, `moon-18`, `volcano-21`, `frost-29`, `mars-33`, camera fitted to the playable area).

`worlds.py` is the world table: `WORLDS`, the active `WORLD_ORDER`, `COURSES_PER_WORLD` (6),
the terrain kind of every world (`TERRAIN`: `lagoon`, `jungle`, `void`, `lava`, `ice`; the moon and
mars are both `void`) and the per-world budgets (`BUDGETS`). Modules that used to say "not the
moon" read the terrain kind from there, and a world that is in no table raises instead of falling
through to a default.

`--out` defaults to the runtime folder `ui/3d/minigolf`; kits and previews are written to `--out` as well.
Build into a scratch folder under `assets/minigolf/build/` (ignored by git) while a course is tuned.

`probe.py` and the `scene_<world>.py` files are style probes for the look; they
do not feed the game build. The module map is in [`../README.md`](../README.md).
Nothing here writes `ui/` except `generate.py` through its runtime paths.

## Ownership

- MIT licensed like `../LICENSE`; every module starts with a docstring saying so.
- Blender 5.3.0 headless only. No third-party Python packages; the numpy bundled
  with Blender is used only by the optional `stage.clip_report` diagnostic.
- All courses and the volcano, frost and mars kits use Blender 5.3.0. The pirate,
  temple and moon kits retain their older glTF exporter (5.2.40). Keep the older
  kits when rebuilding courses. Use `--only courses` or `--course N` and verify
  repeated hashes and collider digests before replacing the runtime files.
- Probe PNGs go to the `--out` folder. Final WebP probe files go to
  `documentation/auragolf/img/p2-stilprobe-<world>.webp`, never from `--quick`.

## Local Contracts

### Determinism

- Randomness is `random.Random(seed)` or `mathutils.noise` (fixed permutation). Seeds
  in use: kits and props `seed=1`, placement `1000 + number`, island `4000 + number`,
  trims `7000 + 2 * number + side`, support piles `8100 + number`, bridge parts and tunnel parts `number`
  (portals `number + tunnel index`).
- No time input and no unordered iteration.
- Bakes are CPU, fixed seed and sample count, no denoise, rounded to 8 bits.
- Each course is deleted after its export (`courses.discard_scene`: objects,
  meshes, scene, then every orphan; `generate.clear_scene` does the same before the
  first course). Blender numbers a name that is still taken, so no exported node or
  mesh name may carry a counter. `--course N` in a fresh process must write the
  same file as the full run.
- `probe.py` prints a `scene_hash` (vertex positions plus baked 8-bit colours) that
  must be identical between runs. Cycles beauty renders are only visually identical
  (threads and OIDN).

### Materials

- Kinds: `matte`, `satin`, `metal`, `glass`, `water`, `emissive`, `glow`, `foliage`,
  `cloth`. Every material reads `Col` through a Color Attribute node, which the
  exporter writes as `COLOR_0`. `emissive` takes a dimmed copy as base colour, so
  its emission keeps the gradient. `glow` keeps full lighting plus soft emission.
- Extras on the material (`materials.get`):
  - `aurago_kind` on every material;
  - `aurago_strength` on `emissive` and `glow`, snapped to `EMISSION_STEPS`
    (1.0, 1.6, 2.5) or, for `glow`, `GLOW_STEPS` (0.3, 0.7, 1.0), so a prop never
    needs a primitive per brightness;
  - `aurago_flicker` (0–1) for flames, set on `emissive`/`glow`;
  - `aurago_sway` (metres) on `foliage` and `cloth`;
  - `aurago_flow` (metres per second) on falling water.
- The runtime reads `aurago_kind`, `aurago_flicker`, `aurago_sway` and
  `aurago_flow`. A material with `aurago_flow` is drawn as a thin, double sided
  sheet (transparent, no depth write) whose filaments scroll down the surface at
  that speed; the falling water of the temple waterfall uses it. It does not
  read `aurago_strength`: the emission it draws is the exported glTF emission,
  multiplied by `COLOR_0`. Keep the exported emission strength near 1–2.5, because
  Neutral tone mapping desaturates highlights above about 0.8.
- Only `foliage`, `cloth` and `glass` are double sided; every other kind culls back
  faces.
- Each variant is its own datablock (for example `kit-emissive-1.6-f0.35`,
  `kit-foliage-s0.06`).

### Prop contract (`PROPS`, `PROP_META`)

- A builder returns ONE joined mesh named `prop-<look>-<name>`, Z-up, metres, base at
  z = 0, footprint centred, accepts `seed`, and is registered in its module's
  `PROPS` dict. Helpers that are not props (the pirate foam ring) stay out of
  `PROPS`.
- `PROP_META[name]` holds `tags` (a subset of `hero`, `tall`, `scatter`, `flat`,
  `span`) and optional `clearance` (headroom in metres, for `span` only) and
  `spin: {axis, speed}`.
- `kits.build_kit` writes these as node extras `aurago_prop`, with `radius`,
  `height`, `tags` and any `spin` or `clearance`.
- Limits, checked while building and again on the exported GLB: at most 3
  primitives per prop, 4 for a `hero`; at most 8 materials per world kit. The
  asset test adds the triangle budgets (see `../README.md` and
  `documentation/minigolf.md`).
- A `hero` is moved so the centre of its smallest enclosing plan circle is the
  origin (`kits.centre_footprint`). The radius stays as small as possible and the
  placement may scale it up.
- The moon dish is two props, `dishbase` and `dishhead`, placed with one transform
  on the vertical axis x = y = 0 (the head is not based at z = 0). `dishhead`
  carries `spin`, so the runtime turns it about that axis.
- The Mars dish is a single `dish` prop, so `placement.place` renames the plan entry
  to `dishbase` only when the catalog holds a `dishhead`: the Mars catalog holds
  none, so its node keeps the name `prop-mars-dish`.

### Kit export (`kits.build_kit`)

- Each world builds in a fresh scene. Props are built with `seed=1`, sorted by
  name, placed 40 m apart on bake plates, and baked per prop (contact AO at the
  foot, 160 samples). Plates are removed before the export.
- The origin is reset, the primitive and material limits are checked, and the
  kit is exported as `props-<look>.glb` with the props as top-level nodes.
- The manifest entry is `{model, bytes, sha256, triangles, props: {name: {radius,
  height, tags, triangles, spin?, clearance?}}}`.

### Dressing a course (`dress.py`)

`Dresser` builds the diorama around the track (see "Course pipeline (P3)" for the order); these contracts hold for
its parts:

- Island (`dress_island.Terrain`, `island.Outline`): the top height `top_height(x, y)` is the base ground, a bed 6 cm
  under the lane (smoothed over 1.1 m to 2.0 m), the cup hollow, ponds and trenches. Three strata per world plus a
  submerged skirt (Pirate Bay, Jungle Temple) or a floating underside (Moon Station). The `water-shore` strip has `uv.x`
  from 0 (shore) to 1 (outside). No shore on the moon or across a trench.
- Functional parts (`dress_parts.restyle`): ball (icosphere on exactly r = 0.16, plain white, tinted by the game), putter
  (steel shaft 0 to 0.82 m, bevelled head), flag (`cloth`, double sided), hole digits (`emissive`, 8 mm bevel), tee ring
  and cup rim (2 cm thick below its unchanged top, 8 mm bevel). The tee ring winds its faces downwards; `restyle` flips
  it face up, and the asset test requires +Y normals. Obstacles and mechanic parts are coloured by `obstacle_parts` /
  `mechanic_parts`, not by `restyle`.
- Bake (`Dresser.bake`): the island, trims, structures and mechanic parts that go to `Dresser.extra`, the cup parts and the
  floors are baked. Each placed prop is linked into the scene as an occluder (unbaked kit objects of the look, built once
  per process by `occluders.py`) and removed before the export. Templates, collision rails, moving nodes and the shore
  are hidden from the occluders; the shore and templates only get `Col`.
- Export and merge (`export.join_scenery`): every mesh that is not functional is joined per material into
  `scenery-<material>` nodes. Functional names stay single nodes: `floor-*`, `rail-*` (including `rail-trim`),
  `obstacle-*`, `mechanic-*`, `flag`, `ball-template`, `putter-template`, `water-shore`. Builder properties are
  stripped. A course has at most 32 mesh nodes (40 in the worlds added later).
- The manifest `path` is the main route from the tee to the cup (the first of `corridors`).
- `island` is the rim in runtime coordinates, `{center: [x, z], half: [hx, hz], power, wobble}`: a superellipse
  around `center` (`Dresser.runtime_island`). The true wobbled outline scales its radius by at most `1 +/- wobble`,
  measured over 720 angles and rounded up to 1/1000. The runtime does not read `island`; the asset test and the
  placement rules do.

### Track kit core (P3)

`track.py`, `pieces.py`, `pieces_moon.py`, `pads.py`, `pads_funnel.py`, `layout.py`, `layout_fork.py`, `layout_ponds.py`, `rails.py`,
`build_track.py`, `floor_paint.py`, `cup_hole.py`, `cup_parts.py`, `track_checks.py` and `basic_parts.py` are the base
of the P3 courses; `courses.py` (see "Course pipeline (P3)") drives them for `generate.py`. Plain Python (no
`bpy`): everything except `build_track.py`, `basic_parts.py`, `cup_parts.py` and `track_selftest.py`.

- Coordinates are Blender X/Y/Z, `heading` in radians (0 = +X, positive turns left). A `Section` has
  `ROWS + 1` = 13 points from left to right, `SPACING` = 1.72 / 12 apart. A piece returns only its new
  sections; `layout` puts the previous section object in front, so seam points are the same tuple objects
  and are never recomputed. A pad uses the point objects of its entry section on its back row; its exit
  section is made from its own raster points. Floor meshes merge vertices through a dict keyed by the exact
  tuple. `track_checks.check_seams` guards this: one tuple object per distinct point value.
- Pad frame: origin = centre of the entry section, x forward, y left. `cup = (x, y)`, `contour` bumps and
  `pools` polygons use it. Width is whole columns of `SPACING` with an even number beside the lane.
- Exact cup (`cup_hole`, `pads`, `pads_funnel`, `cup_parts`): the hole is a polygon of `CUP_SEGMENTS` (32) corners
  on the circle of radius `CUP_RADIUS` (0.32 m), `pad.cup_ring`. A green removes the raster cells that touch the
  circle of radius `CUP_RADIUS + SPACING` and fills the ring between their jagged boundary and the polygon with
  triangles (`pad.tris`, the cheapest counter-clockwise triangulation by dynamic programming over both rings;
  the boundary must be star-shaped around the cup, otherwise the build says to move the cup a few centimetres).
  A funnel's innermost ring is that polygon (z = bowl height at `CUP_RADIUS`, which is also the pad's `cup`
  height). `cup_parts.floor_cup` adds the collision cup: node `floor-cup` (`aurago_collider` `grass`, dark
  vertex colour), a tube from the polygon down `CUP_DEPTH` (0.30 m) with an inward-facing wall and a bottom
  disc; its rim corners are the polygon's tuple objects, so floor and cup weld in the runtime. The cup rule
  of the physics is unchanged (ball centre below rim - 0.1, within the radius, at most 2.4 m/s). The island
  hollow under the cup (`terrain.HOLLOW_*`) is wider than the top grid cell so no ground pokes into the tube.
- Rails: a side is walled between two sections when the later one has the flag; the wall follows `wall_up`
  (default the section normal). Riser edges of `steps` have no wall. `rails.rail_runs(track)` chains strip
  sides and pad perimeters into runs `[(point, outward, up, height)]` (mitred at bends); `height` is
  `WALL_HEIGHT` or the section's `wall_height`. The rail trims are built from these runs.
- `layout.PIECES` and `layout.PADS` are the registries; `pieces_moon` and `pads_funnel` add their entries when
  imported (the layout imports them). Parameter errors are `ValueError`s that `layout.build` prefixes with the
  course number and piece index (a fork branch adds `left branch,`/`right branch,` and its own piece index).
- Moon pieces (`pieces_moon`): `halfpipe` needs a flat, aligned `prev`. Its `ROWS + 1` points sit at equal
  arc-length steps on the U (quarter circle `radius`, flat `width`, `depth` <= `radius`; `depth == radius` ends the
  lips vertically) and blend `lerp(flat, U, smoothstep(s / blend))` over `blend` >= 1.5 m at both ends; the path is
  straight (`length`) or an arc (`radius_path`, `angle`), sections at most 0.30 m apart, lip walls with `wall_up` =
  world up and height `lip_wall` (default 0.45 m, 0.24-1.0; it blends from the plain rail height over the
  transitions through `Section.wall_height`). In the selftest probe (g = 4, powers 0.35 and 0.5, 34 diagonal
  shots each) 0.45 m cut the shots that end `out` from 6 to 3 and from 13 to 11; only one shot still left over
  the rim inside the pipe (power 0.5, 25 degrees), the others fall from the exit lane downstream. `loop` (R 1.2-1.5, `offset` >= 2.2 m to either side, `sections` default 72, minimum 48) sweeps the
  centreline formula of the plan; the first section is `prev`, the last is flat and offset; floor normal
  `n = T x across`, walls along `n`. Each loop section costs 40 collision triangles (24 floor + 16 rail).
  The boost speed a loop needs grows with the world's gravity: the spike in `scripts/test-minigolf-physics.mjs`
  measured 9 m/s at g = 4 with R 1.3, 12 m/s at g = 9.81 with R 1.4 and R 1.5, and at g = 3.71 9 m/s with R 1.3
  but 11 m/s with R 1.5 (10 m/s left the shell by 7 cm there). Below those speeds the ball loses the track
  before the apex and falls through the loop.
- Funnel (`pads_funnel`): polar mesh around the cup, `z(r) = z_cup + depth * (r / R) ** 1.5`; outer ring = the entry
  section's point objects plus evenly spaced rim points, rings joined by a zipper over their angles, first inner
  ring 0.35 m inside the deepest entry point, innermost ring exactly at `CUP_RADIUS` (32 points), rim wall
  except over the entry arc. `R` 2-4 m, rim slope at most 22 degrees (`depth <= 0.27 R`), the whole entry section
  within `[R - 0.25, R]` of the centre (the default centre puts the corners 5 cm inside). The pad's `grid` is
  `{"polar": True, "rings", "centre", "radius", "samples"}` and `faces` are point triples. On the moon (g = 4) a
  ball rests on slopes below 11 degrees (rolling deceleration 0.8 m/s^2), so a funnel needs `depth >= 0.172 R^1.5`
  to keep resting balls within 0.6 m of the cup; `R` 2.4 with `depth` 0.64 collects shots of power 0.28-0.36.
- Fork (`layout_fork`, `pads.fork`, `pads.join`): `("fork", {length, spread, left, right, main, join_length,
  exit_offset, width, + style})`. `spread` is an even multiple of `SPACING`, at least 16 columns (2.29 m). The split
  pad has two exit ports; each branch is a piece list walked with the layout (no green or funnel inside); the join
  pad's back row is the left end section, raster points, the right end section. Branch ends must agree within 0.01
  degrees (heading) and 1 mm (height, forward coordinate) and be an even multiple of `SPACING` apart. `main` is
  `Track.path`; the other branch is an extra polyline in `Track.corridors` from the section before the fork to the
  join exit.
- Layout rules: a loop needs a `boost` mechanic in the course data or an 8 m flat straight run-up (`layout`); where the
  mechanics are resolved (`mechanic_data.check_loops`, `Track.loops` holds each loop's entry arc and run-up) a loop without
  the run-up needs a boost pad whose route arc lies 0 to 1.5 m before the loop entry (design 4.4, measured). Anchor names
  are unique over the course, fork branches included (a repeated name is a `ValueError`). Clearance
  (0.5 m) is checked between route parts more than 4 m apart along the route, never within one loop, always between
  the two branches of a fork. The cup of a liquid world stays a hole depth (`CUP_DEPTH`, 0.30 m) above the sea surface
  (`worlds.SEA_Z`): the runtime reports `water` before `cup`, and its sea disc lies under the whole island, so a deeper
  hole would show the sea inside it. The route length band and the widest gap are per world (`worlds.BUDGETS[look]`): 10-35 m
  and 8 m for the three shipped worlds, 10-55 m and 12 m for the later ones.
- Jump: `ramp` with `lip` (degrees), then `gap` (hazard `water`/`void`, `landing` section stored in
  `track.hazards`), then a flat piece; the pirate probe course covers it. The last section of a lip ramp ends at the lip
  angle and is not `flat` (any profile whose end slope exceeds 0.1 %), so a loop, half-pipe, funnel or pad cannot follow it.
- Collision nodes (contract V1): `floor-<look>` (`floor-<look>-<surface>` if one look has both surfaces) with
  the extra `aurago_collider` = `grass` or `sand`; `rail-wood|stone|metal` with `aurago_collider` and
  `aurago_hidden`. Collision objects keep the identity transform (world coordinates).
  `export.glb_collision(path)` welds the vertices of each surface by Float32 bit pattern in order of first
  use, drops collapsed triangles and returns the digest: surfaces in the order grass, sand, wood, stone,
  metal; per surface the name, `0x00`, Uint32 LE vertex and index counts, Float32 LE vertices, Uint32 LE
  indices. It must agree bit for bit with `colliderDigest` in `ui/js/desktop/apps/minigolf-collision.js`.
  The collision rails are smooth shaded (they are hidden), the floors stay flat shaded; both keep their
  welded geometry, only the GLB gets smaller.
- `export.canonical_export_names` keeps `floor-*`, `obstacle-*`, `mechanic-*`, `rail-trim` and the three rail
  names unnumbered; `is_functional` keeps them single nodes.

### Course pipeline (P3)

`generate.py [--out DIR]` calls `courses.build_course(number, data, world, out, keep_scene)` for every course
of `course_data_pirate|temple|moon|volcano|frost|mars.py` (plain literal lists `COURSES`; the shape is documented in `layout` and
`course_data_pirate`; `--course N` rebuilds and patches one entry of `DIR/manifest.json`, a missing manifest is
created, a partial course set is allowed: the asset and course tests take `AURAGO_MINIGOLF_PARTIAL=1`). Each
world module holds the six courses of its world (pirate 1-6, temple 7-12, moon 13-18, volcano 19-24, frost 25-30,
mars 31-36); a course is built, tuned and
reviewed with `--course N` (Course data tips below). `courses.build_scene` does the building and dressing up to the
bake (the previews render that scene), `build_course` exports and describes it. The steps:

- `layout.build` makes the `Track`; `build_track.build` the floors, collision rails (+ `runs`) and `floor-cup`;
  `cup_parts.hole_marks` the tee ring, cup rim, flag, hole number and the ball/putter templates; then the
  `Dresser` (`dress.py`): `dress` (island, shore, trims), `place` (props), `restyle`, `bake`; then
  `export.join_scenery`, the export, `export.glb_collision` and `course_entry.entry`.
- Island (`footprint.py`): `island.Outline(power 3.0, wobble 0.035)` around the floor points of the layout, the hero
  circle (scale 1.0) and the fixed props plus a 2.5 m margin: centre = middle of the bounding box, half axes keep its
  aspect ratio and grow (1.5 % steps) until the margin samples around the convex hull lie inside the true wobbled
  outline; a half axis above the world's `island_half` budget (20 m, later worlds 24 m) fails the build. Top grid
  cells are 0.35 m (`dress_island.CELL`), coarser when the top would exceed `MAX_TOP_QUADS` (4400) quads.
- Terrain (`terrain.py`, `bed_field.py`): `top_height(x, y)` = base ground pulled to a bed 6 cm under the nearest
  grounded floor triangle (`section.grounded` and the section centre at most `GROUNDED_MAX` above the start
  height; 1 m cell hash of the triangles; smoothed from 1.1 m to 2.0 m); a second stretch of the track (route arc
  more than 3 m apart) within 2 m caps the ground at its bed; elevated pieces do not pull the ground up; cup hollow;
  pond hollow (water surface 0.25 m under the pool floor, bottom 0.45 m lower; `void` pools and `gap` hazards cut
  through the island on the moon, down below the water line elsewhere); a gap trench is a strip across the island
  that gives way beyond 2.4-3.2 m from the lane wherever another stretch of the track passes through it.
  `Terrain.wet` (trench or pond) keeps props out. On all courses the banks rise only away
  from the bed and lips. Snap towards the trench edge on both sides, including diagonal
  cells up to 1.12 m inside the edge on Mars.
- `floor_paint.py` shades felt in alternating 1.15 m bands. Its `TURF` overrides
  separate the first three playing surfaces from the fabrics of their original kits.
  The pirate and temple rail tops have a narrow satin brass inlay.
- `jump_paint.py` samples the last and first floor strips of each gap in all worlds.
  Gold chevrons mark the launch shoulders and mint bars mark the landing. Keep these
  in the baked scenery, outside the collision meshes and clear of the lane centre.
- Trims (`trim.py`): one node `rail-trim` from the rail runs (thinned within 4 mm, 4 degrees and 1 cm), per run
  the side (left of the route: cyan neon on the moon) decides the seed `7000 + 2 * number + side`. Flush with the
  rail inner face, at most 2 cm above and 3 cm outside it, follows `up` and the wall height; posts, clamps and
  the ground skirt only where the wall is upright.
- Placement (`placement.py`): `Field` takes `corridors` (every route of `Track.corridors`) and the plan points of
  all floor vertices; free props keep `CORRIDOR` (1.2 m) from every centre line and `FLOOR_GAP` (0.45 m) from the
  floor (wide pads), the asset test needs 1.0 m. Order: fixed parts (`fixed`), the hero of the course data
  (`{"at", "yaw"}`, scale 1.0, 0.95 or 0.9, else a `ValueError` that names the conflict), the fixed props
  (`(name, (x, y), yaw, scale)`), medium props (biggest first, the same kind at least 2.2 m apart; a kind that was
  placed by hand is not placed again), then scatter. The limit is the world's `placements` budget (220, later
  worlds 260). `placement.check` repeats the asset test's rules
  for every placement (corridors, rim share, hero at least 0.9) and fails the build.
- Manifest entry (`course_entry.py`, contract V2): `bounds` = island outline box + 1.5 m in x/z, y from
  `min(water - 0.4, lowest floor - 4)` (moon: second only) to the highest floor or cannon arc + 6; `water` = sea slab
  (pirate, temple, volcano, frost), ponds and, outside the void worlds (moon, mars), gap volumes. `mechanics`, `obstacles` and `cycle` are passed through
  from the data. Budgets are enforced by `courses.check_budget` from `worlds.BUDGETS[look]`: the three shipped worlds
  keep 1.25 MiB, 36,000 triangles and 32 mesh nodes, later worlds get 1.5 MiB, 44,000 triangles and 40 mesh nodes.
- Structures (supports, bridges, tunnels, ponds, trench walls) are described in "Structures (P3)", the mechanic and
  obstacle parts in "Mechanics and obstacles (P3)".

### Structures (P3)

`Dresser.build_structures(coll, built)` (after `dress`, before `place`) calls `structures.build`; its baked objects go to
`Dresser.extra`, the pond water to `Dresser.ponds` (colours only, hidden from the AO bake) and the `reserved` circles
to `place`. Modules: `support_plan` / `support_parts`, `bridge_parts`, `loop_shell`, `tunnel_plan` / `tunnel_parts` with
`portal_pirate` and `portal_temple`, `portal_mars`, `pond_parts`, `trench_parts`, `detail`, helpers in `part_utils`. `structure_selftest.py`
checks the rules below. A track without structures builds bit-identically.

- Supports (`support_plan`): a station about every 2 m of route (first and last 0.3 m from the ends of a strip) where
  the floor edge is more than 0.14 m above `terrain.top_height`: two posts under the lane edges, just inside the rail,
  and a cap beam 2 cm under the floor edge. Pirate wooden piles (6 sides, slightly tilted) with a cap plank, crossing
  braces from 0.6 m and a tie from 1.4 m; temple stone pillars (octagon, foot and capital blocks, moss at the foot) with a
  lintel; moon metal struts (panel mast, plate, orange band, leg from 0.7 m, brace from 0.9 m). Strips count as elevated
  where `bed_field` leaves them out of the ground (not `grounded`, or more than `GROUNDED_MAX` above the tee), and every
  `deck: bridge` strip is checked, so a bridge over a pond or trench gets piles standing in the water. A post is dropped
  where another stretch (floor triangles more than 1.2 m apart along the route, or a rail run) passes within 0.25 m in plan
  at a height between its bottom and 0.12 m under its top, so a support never stands in another lane; a bridge over a wide
  pad therefore carries itself by its stringers. A loop gets a frame: at about every 2 m of its arc above 0.7 m, a post
  1.30 m (else 1.55 m) beside the centre line on each side with an arm to the outer face of the rail (the ball runs on the
  inside of the ring, nothing stands under it). Elevated pads are not supported (pads always count as grounded).
- Loop shell (`loop_shell`): kit materials cull back faces, so the floor of a loop has no outer side and the game camera (which
  looks onto the ring from outside) would see only the rail trims. Every `loop` strip therefore gets scenery that closes the ring:
  the floor surface offset along its normal by `THICKNESS` (0.07 m, the depth of the rail trims, so the underside runs flush into
  them), two quads across the lane with faces pointing away from the floor, and two side walls up to the floor plane `REACH`
  (0.16 m) outside the lane edge, which is inside the volume of the trim (no z-fighting). Material `satin` (matte on the pirate
  and temple worlds, `MATERIALS`) with the metal floor gradient of the world, lighter in the middle, panel tones every 0.45 m.
  The shell lies on the far side of the floor (outside the ball clearance), is not collision (the digest of a course with a loop
  is the same with or without it), is baked like the other structure parts and merges into the existing `scenery-<material>`
  node. It costs about 8 triangles per loop section (moon-18: +416 triangles, +15.9 KB). Floors and rails stay untouched.
  `shell_geometry(strip)` is plain Python; `structure_selftest.check_loop_shell` checks the winding and the extents. Half-pipes,
  ramps, banks and other elevated strips need no shell: from the overview camera (37 degrees above the lane, `overviewFor`)
  their underside is a back face that cannot be seen, and a half-pipe's outer wall is covered by the island bed. Only an orbit
  camera lowered to the horizon limit (`maxPolarAngle`) looks under an elevated ramp; bridges have their own underside.
- Bridges (`bridge_parts`): a piece with `deck: "bridge"` gets the floor look `deck` (pirate: planks, temple: bark) or
  `metal` (moon) unless it sets its own `look` (`layout`); railing posts 1.08 m from the centre line (outside the lane,
  rail and trim, which reach 1.03 m) along each side that has a rail wall, with ropes (pirate), a mossy stone curb
  (temple) or a neon tube (moon); stringers under the lane edges and joists every 0.55 m with their top 1.2 cm under the
  floor (a stone slab 0.2 m thick in the temple). The trim skirt (`trim`) fades back to the plain trim where the ground
  is more than 0.5 m below the lane edge, so the structure under a bridge stays visible.
- Tunnels (`tunnel_plan`, `tunnel_parts`): connected strips with `cover: "tunnel"` form one run. The inner opening is
  2.5 m wide and 1.45 m high over the floor (the rail trims reach 1.17 m; the rule is 1.9 x 1.0 m). The roof is an arch band
  swept along the lane (rings every 0.45 m, dark inside, rock with noise pirate, mossy stone temple, panels with orange
  bands moon, a thick collar at the exit and, on the moon, at the entrance). The entrance portal is a solid body of
  `PORTAL` depth around the lane: the pirate skull rock (2.7 m deep, mouth arch cut through it, teeth along the top of
  the arch above 1.3 m, round eye sockets, nose hollow, rocks at the foot) and, in the temple, a course-side copy of the kit
  head (own skull with the mouth cut through, 0.8 x depth, same colours, moss cap, eyes, lips and teeth above 1.3 m; the
  kit head has only a decorative recess and is not changed). The Mars portal (`portal_mars`) is a basalt arch with an amber
  service lintel and bollards. The first `depth` metres of a tunnel must be straight and
  level and the run at least `depth + 0.3` m long; another stretch of the track must stay out of the roof volume
  (1.95 m above the floor); all three are `ValueError`s with the course and tunnel number. Roofs and portals have no
  collision: `layout` rejects `cover` on a `loop`, a `halfpipe` or a ramp with `lip`, and the lane has rails, so the ball
  cannot reach them. Props keep out through `reserved` circles along the tunnel and the island contains the portal
  (`footprint_points`).
- Ponds (`pond_parts`): every `water` pool of a plaza gets an object `pond-water` (kit material kind `water`, vertex
  colours from the shore tone to the deep tone), 0.25 m under the surrounding floor, a grid of 0.4 m quads over the pool
  polygon plus 0.45 m (the bank crosses the water level at about the polygon edge, so the border hides under it). They
  are joined into `scenery-water`. The manifest water volume runs from the pool bottom to 2 cm under the surface
  (`course_entry.water`). `void` pools have no water.
- Free ponds (`layout_ponds`): the course data key `"ponds": [{"polygon": [(x, y), ...], "kind": "water"|"void", "z": h}]` (world
  coordinates, `z` = ground height around the pond, default the tee height) adds the same hazard as a plaza pool, so a lagoon can lie
  between fork branches, beside a lane or under a bridge. No floor within 0.4 m of the polygon may be lower than `z` + 0.5 m (only an
  elevated bridge passes over a pond), unknown keys and fewer than three points fail the build.
- Trenches (`terrain.warp`, `trench_parts`): a `gap` cuts a strip across the island. The top grid vertices within 0.6 m
  inside and 0.2 m outside a trench edge are snapped onto the edge (`Terrain.warp`, passed to `island.build_island`), so the
  island's wall is a straight, almost vertical strip; `trench-wall` objects (baked, matte) lay one row per stratum of the
  island in front of it (1.2 cm), so the cut shows the strata (moon: no water, dark floor). Where another stretch passes
  through a trench the ground stays (dam, grounded stretch) or the trench stays open (bridge); the walls stop where the
  trench is shallower than 0.3 m.
- Detail overrides (`detail.resolve`): the course data may carry `"detail": {...}` with `island_quads` (island top grid,
  default 4400 quads, 1200-8000), `loop_sections` (cross-sections of every loop without its own `sections`, 48-120) and
  `trim_facets` (facets of the rounded rail-trim top, default 4, 1-6). Heavy courses (loop, half-pipe, fork and funnel
  together) use them to stay inside 1.25 MiB and 36,000 triangles: on the moon probe `island_quads` 3000, `loop_sections` 56,
  `trim_facets` 2 saved about 18 % of the triangles and 13 % of the bytes.

### Mechanics and obstacles (P3)

`courses.build_course` calls `mechanic_data.resolve(track)` right after `layout.build`: it converts the authored
`track.mechanics` / `track.obstacles` into the manifest entries (runtime axes `(x, z, -y)`, the fields that
`validateMechanic` / `validateObstacle` of `minigolf-mechanics.js` read) and returns a `Resolved` object. After `dress`
`Resolved.check(bounds)` tests positions and cannon flights, `dresser.place(reserved=...)` keeps random props away, after
`place` `check_props` tests the flights against the placed props, and after `restyle` `mechanic_parts.build_all` builds the
parts: static parts are baked scenery (`Dresser.extra`), moving nodes go to `Dresser.pass_parts` (plain colours) and
`Dresser.movers` (hidden from the AO bake). `course_entry.entry` runs `mechanic_data.validate_runtime`, the Python mirror of
the two validators plus the cycle rule. Plain Python: `mechanic_floor`, `mechanic_data`, `obstacle_data`, `cannon_flight`;
Blender: `mech_util`, `mechanic_parts` (bumper, boost), `mechanic_portals` (teleporter), `mechanic_cannon`,
`obstacle_parts`, `obstacle_gates`.

- Data (Blender metres, degrees): every entry has `id` (`^[a-z][a-z0-9-]{0,31}$`, unique over mechanics and obstacles) and
  `kind`, placed by `at` `(x, y[, z])` or by `anchor` (a `("anchor", {"name": ...})` of the piece list) plus `offset`
  `(forward, left[, up])`; `heading` defaults to the route direction there (relative to the anchor heading with an anchor);
  `z` is the floor height from the track (the lowest floor where two stretches overlap: give `z`). Unknown keys fail.
  Mechanics: `bumper` (`radius`, `height`, `kick`, `surface`), `boost` (moon, mars; `length`, `width`, `speed`), `teleport`
  (`radius`, `exit` as `(x, y[, z])` or a placement dict, `exit_heading`, `min_speed`), `cannon` (pirate; `target`, `flight`,
  `delay`, `barrel`, `breech`). Obstacles: `rotate` (pirate anchor weight, temple log; `amplitude`, `length`, `swing`
  `across|along`, `clearance`, `span`), `gate` (all worlds; `travel`, `width`, `height`, `sharp`), `slide` (`width`, `height`,
  `amplitude`), `boulder` (temple; `radius`, `amplitude`, `move`), `spin` (moon radar arm, mars radar arm; `radius`); each with `speed` (rad/s)
  or `period` (s), `phase`, `surface`. `cycle * speed / (2 pi)` must be a whole number for every obstacle. The docstrings of
  `mechanic_data` and `obstacle_data` list the defaults.
- Collision shape = visible core. `obstacle_data` builds one body-frame part list (box, ball, cylinder; Blender axes, X along
  the body heading, origin = body origin = `obstacle-<id>` node origin) and derives the manifest `colliders` from it;
  `obstacle_parts` draws the node from the same list: the core is exactly the part extents, relief is flush or inside,
  slabs are 12 mm thinner than their box so relief never shares a plane. The node has the pose of `obstaclePose(spec, 0)`
  (`mech_util.pose_matrix`). A bumper's visible core is its collision cylinder (`mechanic_parts._bumper` fails the build
  when radius or height differ). Gates, gallows and door posts are scenery in world coordinates beside the rails.
- Teleporter art: pirate floor hatch (entry) and a lying barrel whose open end is at the exit; temple stone arch with idol
  head (teal glow entry, gold exit); moon transporter pad with a floating ring node `mechanic-<id>-ring` (`<id>-exit-ring`)
  carrying the node extra `aurago_spin` `{axis: [0, 1, 0], speed}`; Mars a steel floor plate with a hazard ring and
  four amber spokes, no ring node. The boost pad is a decal draped 5 mm over the floor.
- Cannon (`cannon_flight`): `velocity = (target - muzzle - g T^2 / 2) / T` in runtime coordinates, the muzzle sits `barrel`
  m from the breech point along the launch direction (fixed point iteration, elevation 18-72 degrees). Twenty samples of the
  flight must stay inside `bounds` and 0.5 m from floor, rails, obstacles, bumpers, props and the roofs and portals of tunnels
  (`tunnel_plan.cover_boxes`: portal body and roof pieces, checked in `cannon_flight.problems`; the landing spot within 1 m is
  exempt from floor and rails). `bounds` takes the apex. In the Rapier probes (1/120 s steps) the first touchdown was within 1 mm of
  `target`, also uphill onto a floor 0.35 m higher.
- Budgets seen on scratch courses with everything of a world: bumper 0.7-0.9k triangles, hatch 0.9k, cannon 3.1k, pendulum with
  gallows 2.0k, gate with frame 1.6-1.8k, boulder 1.3k, radar arm 0.6k; moving nodes are not densified.

### Placement (`placement.py`)

- For volcano, frost and mars, place `scenery_plan.SITES` after fixed props and before
  the medium and scatter passes. Each hole has authored sites, optional companions
  and seeded rim groups. Keep the view from behind the tee clear. Check every
  candidate against the solid, rim, wet, floor and view exclusions in `try_place`.
- In every world, include interior pad vertices in `Dresser.place` so small scatter cannot sit
  inside a wide plaza or fork. Keep the outline calculation perimeter-based.
  `scripts/test-minigolf-assets.mjs` checks scatter against the exported floors.
- `landmark_parts.py` supplies the common Blender builders for `props_volcano_shrine.py`,
  `props_frost_harbour.py` and `props_mars_port.py`. Keep lamp and chimney positions
  aligned with the offsets in `ui/js/desktop/apps/minigolf-landmark-lights.js`.
  Rebuild each changed kit, its course placements and contact shading, and its card.
- In `previews.py`, frame the base and roof of each landmark. Include high
  scenery vertices for the temple portal, which is baked into the course. Use a continuous
  backdrop for currents and the canyon floor beneath the new islands.

- Deterministic: `random.Random(1000 + number)` and a 0.25 m candidate grid over the island.
- Rim: everything stays within the rim (`EDGE` 0.3 m) plus a share of its radius:
  `RIM` shares per name (fern, bush, tuft and similar), `TALL_RIM` 0.6 for tall
  props, `HERO_RIM` 0.85 for a hero. Those shares let fronds and rigging overhang,
  since the enclosing circle is mostly thin parts.
- Solid share: `SOLID` and `CANOPY` describe how much of a prop's radius blocks
  other props. `HERO_SOLID` does the same for heroes.
- Nothing stands in a trench or a pond. Tall props that would hide the lane from the game camera and everything tall in
  front of the hero are skipped; `_blocks_view` covers the ground behind a prop along `VIEW` for `SHADOW` (1.35, the
  tangent of the 37 degree camera) x its height plus half its radius, as wide as the crown (the lane edge and the nearest
  floor vertex, so wide pads count, must stay 0.3 m + 0.6 x radius from that strip). Fixed props are not checked: keep tall ones on the far (upper left) side of the lanes.
- Random dressing scales with the island (`placement_plan.scaled`): the counts of `PLANS` are for an island of about
  320 m^2 (half axes 9.6 x 9.4 m); a bigger superellipse multiplies every count with area / 320 m^2 (a single prop stays single
  below a factor of 1.5), so large dioramas are not empty. Every fixed prop circle also enlarges the island (it is part of the
  footprint plus the 2.5 m margin): hand-placed props belong near the lanes, the ring is for the random dressing.
- A `FLOATING` prop (the temple lily pad) placed at least 0.2 m inside a water pool or free pond takes the water surface
  height (`Terrain.water_level`) instead of the pond bottom, which lies 0.7 m under the floor.
- A fixed part that reaches over the rim moves towards the island centre in 5 cm
  steps (`settle`). The dish is placed by the larger circle of its head.
- Corridors, floor gap, hero order and `LIMIT`: see "Course pipeline (P3)".

### Course data tips (P3)

- Run `node scripts/minigolf-route-search.mjs --dir <out> --course <id>` after every build: a verified route needs at most par + 1
  shots, and a par 3+ course must not have a one-shot route (a full-power shot rides the walls: sand strips of 5 m or more,
  an off-axis plaza exit or a bend with bumpers break such aces).
- Fixed props (`props`, `hero`) are part of the island footprint with their full radius plus the 2.5 m margin: they enlarge the
  island. Keep tall props (palm, flagpole, lighthouse, ship) on the far (upper left) side of the lanes and low ones near them;
  the dock (radius 3.4 about its shore end) needs 4.4 m from every lane and 3.7 m from the rim.
- A heavy course (island above 30 m, many structures) stays inside the budgets with `"detail": {"island_quads": 3200,
  "trim_facets": 3}`; a gap trench cuts the whole island, so every other part of the track must stay beyond it.
- Temple courses (`course_data_temple`): the head portal looks back along the lane, so run the tunnel towards the upper left
  (start heading about 135 degrees) and keep the lane out of the 5.6 m tall head's view shadow; a `gate` span prop (3.4 m)
  hides the ground behind it too, so it stands over the tee. A fork detour with branch ends `E` columns apart (even) needs the
  straight `s = (L - 2 R (1 - cos a)) / sin a` between its two bends (`L` = the lateral difference) and a forward extent
  `2 R sin a + s cos a` for the other branch. A lip ramp needs `rise` of at least 0.467 x `length` x tan(`lip`) (otherwise it dips
  first); a deep `steps` run plus a funnel must keep the hole above -0.85 m (the hole is 0.30 m deep, the sea surface
  at -1.15 m, and `layout.build` rejects anything lower): raise `start.at` z instead. A funnel of radius 2.6 m needs a depth of 0.26 to 0.38 m at g = 9.81:
  shallower, balls rest next to the hole, deeper, every ball that enters is caught, so a teleporter exit right in front of it
  makes aces; sand on the bends and a teleporter exit in the middle of the last bend keep the search from a one-shot route.
- Moon courses (`course_data_moon`, g = 4.0): a shot rolls as far as on Earth but a jump flies 2.5 times as long.
  - A gap needs a lip ramp. The range of a ball that leaves a 20 degree lip at speed `v` is `v^2 sin(40 deg) / g` = `0.16 v^2`
    m, so a gap of `G` metres wants `v` of about `sqrt(G / 0.16)` m/s (4.44 m: 5.3 m/s, a putt of strength 0.35 to 0.4).
    Verify the window with fixed test shots (strengths that fall short, rest on the join pad, fly over) and record it in the
    commit message.
  - Half-pipes stay at most about 0.55 m deep (`depth`, lip rails 0.45 m on top, so the lip span is about 1.4 m). A
    deeper pipe lets the island ground rise through its floor and walls as grey patches; if a pipe must be deeper, raise
    `detail.island_quads` (moon-18 uses 4000 with a 0.5 m pipe).
  - Hand-placed props (`props`) and the hero must stand at least 2.2 m outside a gap strip: `placement.check` fails the
    build with "it stands in a pond or a trench" when the footprint reaches into it, and the strip is wide because the
    trench gives way 2.4 to 3.2 m from the lane.
  - A fork with a straight jump branch beside a two-bend detour: for two arcs of radius `R` and angle `a` around a
    straight `s` the lateral offset is `L = 2 R (1 - cos a) + s sin a` (the spacing of the branch ends, an even number of
    rows: 16 rows = 2.293 m on moon-17, `R` 3 m, `a` 16 degrees, `s` 7.48 m) and the forward extent is
    `2 R sin a + s cos a` (8.84 m there). Solve `s` from the spacing, then give the jump branch (lip ramp, gap, landing
    ramp) exactly that forward extent, so both ends meet within 1 mm.
- Mars courses (`course_data_mars`, g = 3.71): the sixth world, a dry Mars. The rails are metal and there is no
  liquid anywhere.
  - Every gap is `hazard: "void"` and every pond is `kind: "void"`: `course.water` stays empty and the manifest
    carries no sea slab, so a chasm is an empty cut into the basalt and a pond is a pit, never a water surface.
  - A jump flies `v^2 sin(40 deg) / g` = `0.1733 v^2` m, so a gap of 1.9 to 3.6 m wants `v` of about 3.3 to
    4.6 m/s; the moon factor `0.16` does not apply. A gap with a `dz` below the landing flies further.
  - A jump off a level edge (a flat piece, then a gap with a negative `dz`) flies `v sqrt(2 h / g)` = `0.544 v` m for
    `h` = 0.55 m, at most 9.1 m at full power. mars-36 starts 0.55 m above its first landing for that reason: a ramp
    launches a firm shot at the slope of its upper curve, which at this gravity carries it 22 m and more, over the
    loop and the fork into the funnel.
  - The loop speeds are the ones the physics spike measured at g = 3.71: 9 m/s at R 1.3 and 11 m/s at R 1.5
    (10 m/s leaves the R 1.5 shell by 7 cm). `mechanic_data.check_loops` wants the boost pad at most 1.5 m before
    the loop entry, so anchor the pad on the straight ahead of the loop and give it an `offset` of 1.5 m
    (mars-33) or less (mars-36 uses 1.3 m).
  - Hand-placed props (`props`) and the hero must stand at least 2.2 m outside a gap strip, as on the moon: the
    trench gives way 2.4 to 3.2 m from the lane, so a prop 2 m from the lane still stands in the cut.
  - A fork whose side branch jumps a chasm needs a wider spread than the 16 columns of the moon, because the
    jump's give-way band (2.4 to 3.2 m) has to clear the other branch: mars-35 and mars-36 spread 24 columns
    (3.44 m). The branch ends stay an even number of columns apart, the detour giving `L = 2 R (1 - cos a) +
    s sin a` of lateral offset over a forward extent of `2 R sin a + s cos a`.

### Look

- Khronos PBR Neutral view transform (look None, exposure 0, gamma 1), matching
  three.js `NeutralToneMapping`.
- Camera: perspective, 43 degrees vertical FOV (sensor fit vertical), 35–40 degrees
  elevation, 1600×900 probe frames.
- Dark scenes need a direct fill light (the moon probe in `scene_moon.py` adds a
  wide, dim `kit-fill` sun); world light alone leaves speckle inside concave shells
  in shadow.
- The probes are Cycles renders with soft shadows and mild GI. The runtime
  approximates them with baked AO, one shadow-casting sun and environment lighting;
  treat the probes as the colour and shape target, not a pixel target.

## Work Guidance

- Keep modules small and split before they pass about 400 lines. The exception is
  `shapes.py` (about 490). Do not grow it; add new code to a neighbouring module.
- New props go into the world's `props_<world>.py` and `PROPS`; shared builders go
  into `shapes.py`.
- Give repeated parts unique names (`rail-post-0`, `rail-post-1`). Rename a replacement
  mesh only after the old one is removed (`shapes._apply_modifiers`,
  `dress_parts._putter`).
- Use `densify` (`dens=`) only where AO resolution matters (large flat faces). Thin
  parts use `dens=0` or a large value to save triangles.
- Iterate with `--prop world:name --view az,el,k` for one-prop close-ups and
  `--quick` (800×450) for look renders. Review a course with `--save-blend` and a
  scratch Cycles render.

## Verification

- Kits: `blender --background --factory-startup --python assets/minigolf/generate.py -- --only kits`
  (a few seconds per world) prints one `kit <look>: ...` line per world. Run it twice; the kit
  `sha256` values must match.
- Courses: `-- --only courses --course N` (about 5-15 s) rebuilds one course in a fresh process for iteration. A full run
  (`-- --only kits,courses`, about two minutes on 16 cores) rebuilds every kit of `WORLD_ORDER` and every course of the data modules.
  A second full run must give identical GLB and manifest hashes. Without `--out` the result goes to `ui/3d/minigolf`: use
  `--out assets/minigolf/build/<name>` for scratch builds.
- Track kit: `blender --background --factory-startup --python assets/minigolf/kit/track_selftest.py -- --out <dir>`
  runs the rule checks (`track_checks.check_rules`), builds the pirate and the moon probe course, exports
  `selftest.glb` and `selftest-moon.glb`, checks seams, geometry, the exact cup (hole polygon, `floor-cup` welded to
  the floor) and the half-pipe rails, writes `<name>.json` and prints
  `selftest ok`. Run it twice: the GLB hashes and digests must match, and each digest must equal `colliderDigest`
  of the same GLB. `track_checks` also runs without Blender.
- Structures: `blender --background --factory-startup --python assets/minigolf/kit/structure_selftest.py` checks the
  bridge look, the rejected tunnel covers, the support rules, the tunnel rules and the `detail` validation and prints
  `structure selftest ok`. Review a structure with a scratch course (bridge over a pond, ramp with supports, tunnel with
  each portal, moon chasm) and a Cycles render from the front of the portal and from the side of the bridge.
- Course checks: after a build into `<out>`, `node scripts/minigolf-route-search.mjs --dir <out> --course pirate-01` must find a
  verified route. `--course N` run twice, and once inside a full run, must give identical GLB and manifest-entry hashes. Review
  a course with `--course N --save-blend` (writes `assets/minigolf/build/aura-golf.blend`) and a scratch Cycles render. The asset
  and course tests read the folder from `AURAGO_MINIGOLF_DIR` (default `ui/3d/minigolf`); `AURAGO_MINIGOLF_PARTIAL=1` accepts a
  subset of the courses: `node scripts/test-minigolf-assets.mjs`, `node scripts/test-minigolf-courses.mjs`. A route that
  passes the search goes into `ROUTES` of the course test (`AURAGO_MINIGOLF_SEARCH=1` prints new ones).
- Previews: `-- --only previews` (about a minute per world; `--worlds pirate,temple` limits it) builds the showcase course of
  each world (`previews.COURSES`) and renders it. They are never part of a full run, because Cycles output is not
  bit-reproducible. Review them as images: the playable area and the hero must fit the 640x360 frame.
- Probes: `blender --background --factory-startup --python assets/minigolf/kit/probe.py -- --out <scratch> --world all`
  renders the probes of every world (about 2.5 minutes each on 16 cores at 128 samples) and
  prints per-prop and scene triangle counts, bake and render times and the
  `scene_hash`. Options: `--world pirate|temple|moon|volcano|frost|mars|all`, `--samples N`, `--quick`,
  `--prop world:name`, `--view az,el,k`, `--webp-dir`, `--no-webp`, `--save-blend`,
  `--no-render`. `--no-render` rebuilds and bakes only; run it twice and compare
  `scene_hash`.

## Child DOX Index

No child AGENTS.md files.
