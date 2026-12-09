### Task 6: Art, shelf entry, placement

The story gets its pictures with the pipeline of phase 4 (contract D7 and D8, section 3). `scripts/build-aura-saga-art.py build fantasy` crops, scales and encodes the 55 raw PNGs that Codex drew into WebP, writes `atlas.json` and `provenance.json` and the story's `art` and `atlas` members of the shelf. Nothing is drawn by code, and this task does not run `gen` or `contact`.

**The water is painted, never overlaid (D8).** The eight flooded places have their own pictures; `schwellenhaus` and `markt` also have a knee-deep picture; the other knee-deep stages change text, ambience, grade and the sprites `fische` and `naar_umrisse`. No place uses the `pegel` band.

**Prerequisites of this task:** Python 3.13 with Pillow (`py -3.13 -c "import PIL"`) and the raws folder `C:/disposable/aura-saga-art/fantasy/raw/` with the 55 PNGs. The prompts sent to Codex carry no user name, no project name and no repository path.

**Files:**
- Test: `scripts/test-aura-saga-ai.mjs`
- Test: `scripts/test-aura-saga-assets.mjs`
- Test: `scripts/test-aura-saga-flow.mjs`
- Test: `scripts/test-aura-saga-scene.mjs`
- Modify: `ui/js/desktop/apps/aura-saga/scene.js`
- Modify: `scripts/build-aura-saga-art.py`
- Create: `assets/aura-saga/stories/fantasy/art-spec.json`
- Modify: `ui/3d/aura-saga/v1/shelf.json`
- Modify: `ui/3d/aura-saga/v1/fantasy/people.json`
- Modify: `ui/3d/aura-saga/v1/fantasy/places.json`
- Modify: `package.json`
- Modify: `assets/aura-saga/AGENTS.md`
- Generated: `ui/3d/aura-saga/v1/fantasy/art/*` (55 WebP files, `atlas.json`, `provenance.json`; written by `build`)

- [ ] **Step 1: Write the checks**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

Three Node tests picked the first story of the shelf as the probe; they now pick the probe by id, because the public story is first on the shelf and the probe stays `shelf: "dev"`. Only the scene suite can fail first; the other three pass before and after. The scene suite checks that a place's `stand` entry may carry `scale` (0.2 to 3) and `flip`, and that a person is drawn as before without them.

```diff
diff --git a/scripts/test-aura-saga-ai.mjs b/scripts/test-aura-saga-ai.mjs
--- a/scripts/test-aura-saga-ai.mjs
+++ b/scripts/test-aura-saga-ai.mjs
@@ -433,7 +433,9 @@ const PACKFILES = readPackFiles(PROBE);
 const EN = readJson('ui/lang/aura-saga/en.json');
 const DE = readJson('ui/lang/aura-saga/de.json');
 const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
-const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
+const SHELF_FILE = readJson('ui/3d/aura-saga/v1/shelf.json');
+// the suite drives the dev interim: the probe alone on the shelf (a public story hides it)
+const SHELF = Object.assign({}, SHELF_FILE, { stories: SHELF_FILE.stories.filter((e) => e.id === 'probe') });
 const AIVAL = { id: 'w1', paragraphs: ['Der Nebel hebt sich ueber dem Steg.'], grade: 'nacht', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Zusehen' }], fact: 'Der Fremde half mit.' };
 const TRAUM = { id: 'w2', paragraphs: ['Im Traum rauscht der Fluss.'] };
 
```

```diff
diff --git a/scripts/test-aura-saga-assets.mjs b/scripts/test-aura-saga-assets.mjs
--- a/scripts/test-aura-saga-assets.mjs
+++ b/scripts/test-aura-saga-assets.mjs
@@ -122,7 +122,7 @@ await check('a provenance sha256 that does not match is an error', () => {
 await check('a listed name that nothing uses is an error', () => {
     const root = copyProbe();
     fs.copyFileSync(packFile(root, 'probe', 'art', 'steg.webp'), packFile(root, 'probe', 'art', 'zz_spare.webp'));
-    editJson(packFile(root, 'shelf.json'), (s) => { s.stories[0].art.push('zz_spare'); });
+    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((x) => x.id === 'probe').art.push('zz_spare'); });
     expectError(root, (t) => t.includes('zz_spare') && t.includes('not used'), 'unused name reported');
 });
 
@@ -154,7 +154,7 @@ await check('art removed while the pack keeps its sheets is an error, and a pict
     const root = copyProbe();
     fs.rmSync(packFile(root, 'probe', 'art'), { recursive: true });
     fs.rmSync(path.join(root, 'assets', 'aura-saga', 'stories', 'probe', 'art-spec.json'));
-    editJson(packFile(root, 'shelf.json'), (s) => { s.stories[0].art = []; delete s.stories[0].atlas; });
+    editJson(packFile(root, 'shelf.json'), (s) => { s.stories.find((x) => x.id === 'probe').art = []; delete s.stories.find((x) => x.id === 'probe').atlas; });
     expectError(root, (t) => t.includes('not in the atlas'), 'used sheet without an atlas reported');
     assert.ok(checkAssets(root, 'probe').some((f) => f.level === 'warning' && f.text.includes('no art')), 'picture without art warns');
 });
```

```diff
diff --git a/scripts/test-aura-saga-flow.mjs b/scripts/test-aura-saga-flow.mjs
--- a/scripts/test-aura-saga-flow.mjs
+++ b/scripts/test-aura-saga-flow.mjs
@@ -10,7 +10,9 @@ const plain = (v) => JSON.parse(JSON.stringify(v));
 const EN = readJson('ui/lang/aura-saga/en.json');
 const DE = readJson('ui/lang/aura-saga/de.json');
 const TABLE = readJson('ui/3d/aura-saga/v1/probe/text/de.json');
-const SHELF = readJson('ui/3d/aura-saga/v1/shelf.json');
+const SHELF_FILE = readJson('ui/3d/aura-saga/v1/shelf.json');
+// the suite drives the dev interim: the probe alone on the shelf (a public story hides it)
+const SHELF = Object.assign({}, SHELF_FILE, { stories: SHELF_FILE.stories.filter((e) => e.id === 'probe') });
 const FILES = readPackFiles(DIR);
 
 function setup(opts) {
```

```diff
diff --git a/scripts/test-aura-saga-scene.mjs b/scripts/test-aura-saga-scene.mjs
--- a/scripts/test-aura-saga-scene.mjs
+++ b/scripts/test-aura-saga-scene.mjs
@@ -87,6 +87,17 @@ await check('describe merges place, variant, sticky', () => {
     assert.ok(SG.scene.describe(rich, start.state, none()).sprites.length > 0, 'the same place has sprites without the picture');
 });
 
+await check('a stand entry may carry scale and flip; without them a person is drawn as before', () => {
+    const sized = build((f) => { f.places.steg.stand = { faehrmann: { x: 0.4, y: 0.9, scale: 1.6, flip: true } }; });
+    const a = SG.scene.describe(sized, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
+    same([a.scale, a.flip], [1.6, true]);
+    const bad = build((f) => { f.places.steg.stand = { faehrmann: { x: 0.4, y: 0.9, scale: 'x', flip: 1 } }; });
+    const b = SG.scene.describe(bad, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
+    same([b.scale, b.flip], [1, false]);
+    const c = SG.scene.describe(pack, start.state, none()).sprites.find((s) => s.key === 'person:faehrmann');
+    same([c.scale, c.flip], [1, false]);
+});
+
 await check('a variant sprite that answers for a person replaces the automatic one', () => {
     const tide = (n) => at('ufer', { meters: Object.assign({}, start.state.meters, { tide: n }) });
     const flood = SG.scene.describe(pack, tide(2), none()).sprites;
```

- [ ] **Step 2: Run the scene suite and see it fail**

A person on the stage always has scale 1 and no flip.

Run: `node scripts/test-aura-saga-scene.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL a stand entry may carry scale and flip; without them a person is drawn as before`

- [ ] **Step 3: Check the blast radius before you edit**

Measured for this plan (index at `931b0315a`):

| Symbol | Risk | Real callers | What this task does to it |
|---|---|---|---|
| `scene.js` `spritesOf` | **CRITICAL** | `scene.describe` only (one caller by the index; the rest are name collisions) | One line: a person's automatic sprite takes `scale` and `flip` from the place's `stand` entry, with the old values as defaults. |

**Warning.** The row is CRITICAL because `describe` feeds the whole stage. The change keeps the shape of what the caller receives. Run the check again before you edit (`impact` with `target` set to the symbol and `direction: "upstream"`). If a result is now higher than the table says, stop and report it before you change anything. An UNKNOWN result is not an all-clear: repeat the text search.

- [ ] **Step 4: `stand` entries carry scale and flip**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

A variant's `stand` is still not read (as before).

```diff
diff --git a/ui/js/desktop/apps/aura-saga/scene.js b/ui/js/desktop/apps/aura-saga/scene.js
--- a/ui/js/desktop/apps/aura-saga/scene.js
+++ b/ui/js/desktop/apps/aura-saga/scene.js
@@ -278,7 +278,7 @@
                 x: at ? num(at.x, 0, 1, 0.5) : AUTO_X[(auto - 1) % AUTO_X.length],
                 y: at ? num(at.y, 0, 1, 0.88) : 0.88,
                 layer: at ? Math.round(num(at.layer, 0, 2, 1)) : 1,
-                scale: 1, flip: false, h: null, hit: { kind: 'person', id: id }
+                scale: at ? num(at.scale, 0.2, 3, 1) : 1, flip: at ? at.flip === true : false, h: null, hit: { kind: 'person', id: id }
             });
         });
         const defs = obj(pack.story.sprites);
```

- [ ] **Step 5: The builder reads `pictureQuality`**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The art spec gets an optional top-level `pictureQuality` (40 to 95, default 80) for the WebP quality of the pictures. The story has 55 pictures and sheets; at the default the art would not fit the 18 MiB story budget with the songs, so `fantasy` uses 60.

```diff
diff --git a/scripts/build-aura-saga-art.py b/scripts/build-aura-saga-art.py
--- a/scripts/build-aura-saga-art.py
+++ b/scripts/build-aura-saga-art.py
@@ -154,6 +154,9 @@ def validate_spec(spec: dict, story: str) -> None:
         bad("style", "must be a non-empty string")
     if not isinstance(spec.get("paper"), str) or not PAPER_PATTERN.fullmatch(spec["paper"]):
         bad("paper", "must be a #rrggbb colour")
+    pq = spec.get("pictureQuality", 80)
+    if not is_int(pq) or not 40 <= pq <= 95:
+        bad("pictureQuality", "must be an integer 40..95")
     pics = spec.get("pictures", {})
     sheets = spec.get("sheets", {})
     if not isinstance(pics, dict) or not isinstance(sheets, dict):
@@ -570,7 +573,7 @@ def cmd_build(a) -> int:
     for pid in sorted(spec.get("pictures", {})):
         e = spec["pictures"][pid]
         raw, rawbytes = open_raw(work, pid)
-        data = webp_bytes(make_picture(raw, e, pid, True, spec["paper"]), quality=80)
+        data = webp_bytes(make_picture(raw, e, pid, True, spec["paper"]), quality=spec.get("pictureQuality", 80))
         files[f"{pid}.webp"] = data
         prov.append({"file": f"{pid}.webp", "kind": "picture", "bytes": len(data), "sha256": sha256(data),
                      "prompt": full_prompt(spec, pid), "ref": e.get("ref"), "source": f"{pid}.png",
```

- [ ] **Step 6: Write the art spec**

38 pictures and 17 sheets. The prompts are written in English from the finished German text, so everything the text names is in the picture; the flooded places and the variants are drawn with `ref` to the dry picture. The sheet of Tam lying in the schwellenhaus is called `tam_liegt`, because a sheet id must not equal the place picture `tam`.

File: `assets/aura-saga/stories/fantasy/art-spec.json`

```json
{
  "version": 1,
  "story": "fantasy",
  "paper": "#efe6d0",
  "style": "Painterly book illustration in luminous watercolour and gouache with fine dark ink linework and visible soft brush strokes. A northern tidal valley by a grey sea, wet coastal light, quiet and wistful. Limited palette: deep ink teal (#1f3a3d) for line work and the darkest shadows, warm paper cream (#efe6d0) for plaster, light and highlights, ochre amber (#c8873a) for lamp light, wood and dry reeds, shade teal (#3f6f6a) for mid shadows and water, and a pale cold glow turquoise (#8fe3d6) for luminous water and the light under water. Turquoise, ochre and reed green dominate. No text, no letters, no numbers, no runes, no signature, no logo, no frame, no border.",
  "pictures": {
    "tam": {
      "prompt": "Interior of a tiny stone and timber hut under a hillside, four paces wide, at evening, lit by one candle. Right of centre a low wooden cot against the wall, its grey wool blanket thrown back, the straw pallet rumpled but empty. On a three-legged stool at about 30 percent of the picture width stands a burnt-down candle stub in a clay dish with a small steady flame; its warm ochre glow lights the stool and the floor. Beside the stool at the left a wooden chest with a thick leather book lying open on it, water stains on the pages, only unreadable brown scribbles. A worn walking staff with a polished knob leans against a post at the right. In the far right corner a small stove of fieldstones with an iron hook and a pot, and under its grate a shallow dry stone basin full of wood shavings. At the far left of the floor a dark stair opening with steps leading down; in the back wall a plank door and a small window with cool blue dusk outside. Smoke-darkened beams, herbs hung to dry. Clear empty floor at the front with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "lampengang": {
      "prompt": "A tunnel hewn into rock, shoulder-wide and long, its walls blackened with smoke, drawn as a wide side-on view so the whole length runs across the picture. At the far left a narrow stone stair climbs out of the picture to cool daylight. The smooth worn paving slopes gently down towards the right, and at the right end the tunnel opens into a side passage in darkness. Along the back wall, at one even height about 45 percent from the top, three clay bowls with unlit wicks sit on iron hooks, at about 30, 55 and 80 percent of the width, and above each bowl is a dark soot smudge shaped like a thumbprint. More hooks with bowls recede along the wall. No flame is lit anywhere; the tunnel is dim blue-black stone with only cool light from the stair. Damp stone, fish-oil stains. Empty paving at the front with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "lampengang_flut": {
      "prompt": "The same rock tunnel from the same viewpoint, now flooded to just under the ceiling: a cut-away view. Only a narrow air gap remains under the rock vault at the top, where a few topmost iron hooks stick out above the dark water surface and one single wick still burns with a small yellow flame. The water fills the rest of the picture and is clear: below the surface the submerged hooks and clay bowls, the soot-smudged wall and the worn paving at the bottom glow faintly in cold turquoise light, and the yellow flame has a trembling reflection under the surface that turns green in the dark. The stair at the far left disappears into the water; at the far right the dark side passage is a black opening. Calm open water in the middle and at the right edge, leaving space for fish.",
      "ref": "lampengang",
      "focusY": 0.5
    },
    "schwellenhaus": {
      "prompt": "The lower half of a house that belongs to the sea people, a quiet stone room that seems to be waiting. On the back wall at right the double hearth: above, a fire hearth with an iron grate and grey cold ash, a soot streak rising to the ceiling; directly below it the water hearth, a round stone basin knee high, its water steaming gently with red glowing stones shimmering under the surface. Low and round just above the floor, to the left of the hearth, a round flood door of planks with an iron band, white with salt along the lower edge, a bolt on the inner side. Right in the middle of the room a flat stone worn hollow by a hundred gifts, with abstract worn scratches on its rim; it is completely empty. At the foot of the water hearth, a bed of damp seaweed shaped like a nest, empty. At the far left a stone stair climbs out of the picture. Blue stone dusk, with the red hearth glow the only warm light. Clear empty floor in front of the stone.",
      "ref": null,
      "focusY": 0.5
    },
    "schwellenhaus_nass": {
      "prompt": "The same stone room with the double hearth, flood door, flat worn stone and seaweed nest, from the same viewpoint, now with knee-deep grey-green water standing across the whole floor. The water came over the threshold: the flat stone sticks out of it like a small island, the lower stair steps are under water, the seaweed nest floats low, and only a dim red glow under the surface shows where the water hearth basin is. The round flood door stands open and a few small silver fish drift through the gap. Torn green seaweed shreds drift against the wall. The fire hearth above stays dry with grey ash. Cold light, reflections of the hearth on the water.",
      "ref": "schwellenhaus",
      "focusY": 0.5
    },
    "schwellenhaus_flut": {
      "prompt": "The same room from the same viewpoint, now completely drowned: seen from just above the water surface, which runs as a rippling silver-turquoise line high in the picture with only the top of the vaulted ceiling and the stair doorway at the far left above it. Below the surface the whole room is visible in clear cold water: both hearths deep down, the water hearth a single spot of red in the darkness, the seaweed nest rising and sinking on the current, the round flood door wide open at the left with water streaming through it, the flat stone on the floor. The water glows by itself in blue-green turquoise (#8fe3d6). A stone stair on the left wall rises out of the water to a doorway above the surface. Calm dark water at the right edge. No boat and no figure in the picture.",
      "ref": "schwellenhaus",
      "focusY": 0.5
    },
    "markt": {
      "prompt": "A market square of cobbles between tall gabled houses on a grey morning with a little thin mist. The upper storeys are dry plastered, the ground-floor shop fronts are shuttered with nailed boards, and under every house door a second, smaller, round door sits just above the ground. The stalls stand empty, torn cloth scraps flutter from the stall poles, one basket lies on its side. Cart tracks run away to the north through a gap between the houses at the back. At the right of the picture, at about 72 percent of the width, a tall weathered wooden gauge post with deep notches like scars stands in the cobbles. At the back right, a broad flight of stone steps rises towards a hall with a heavy roof. A passage on the left leads away. Empty open cobbles at the front with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "markt_nass": {
      "prompt": "The same market square from the same viewpoint, now with knee-deep flat grey water lying over the cobbles. The shuttered shop fronts and the stalls stand in it, long fronds of seaweed hang from the stall posts, the gauge post stands deeper in the water than it should and its lowest notches are gone, small silver fish dart in the shallow water. In two of the upper windows the shutters are open and the dim pale shapes of old people look down, motionless. Soft grey light and reflections of the gables in the water. The steps up to the hall at the back right are dry.",
      "ref": "markt",
      "focusY": 0.5
    },
    "markt_flut": {
      "prompt": "The same market square from the same viewpoint, now flooded up to the shop shutters: seen from a boat, the water surface runs across the picture at about 55 percent height, rippled by surges. Under the surface, dimly visible in cold turquoise light, lie the cobbles, the stalls, benches and baskets; one wooden table floats on the surface like a raft. Of the gauge post at the right only its tip sticks out. The upper storeys of the gables rise above, dry and grey. At the back right the stone steps climb out of the flood towards the heavy roofed hall. Open dark water at the left edge. No boat and no figure in the picture.",
      "ref": "markt",
      "focusY": 0.5
    },
    "brunnenplatz": {
      "prompt": "A small square at morning. In the middle a well: a stone ring with moss in the joints and a wooden frame with a pulley and a bucket chain. All around, two-storey houses under steep roofs with the shutters of the attic rooms closed. At the upper right, at about 78 percent of the width and 40 percent of the height, one open attic window with a dark opening and a pole sticking out of it, a faded blue cloth hanging limp from the pole. The paving is laid in a herringbone pattern and dry to the cracks. A bunch of onions is tied to a door, forgotten, drying. At the front left a road leads south, at the right a short flight of steps climbs towards a larger hall. Empty cobbles in the foreground with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "brunnenplatz_flut": {
      "prompt": "The same square from the same viewpoint, but far deeper under water: the flood has swallowed both lower storeys. A wide calm sheet of teal-green water covers the picture from about 40 percent of the height down to the bottom edge. Above the water only the steep slate roofs and the small attic storey of each house show, with their attic windows right at the waterline, the water lapping at the window sills; no doors, no ground-floor windows, no shop fronts and no lamps are visible above water, they are all under the surface. In the middle the well is completely drowned: only the very tip of its little wooden roof just breaks the surface, with ripples around it. The faded blue cloth hangs limp from a pole at the attic window at the upper right. Floating debris on the surface: onions, planks, a barrel lid, scraps of cloth. Luminous turquoise light glows under the surface showing the sunken walls below. Water colour: teal-green and turquoise, never brown. Open calm water at the left and in the foreground. No boat, no figure.",
      "ref": "brunnenplatz",
      "focusY": 0.5
    },
    "gasse": {
      "prompt": "A narrow lane between two high walls, so narrow you could touch both, seen in one-point perspective running away from the viewer to a small bright opening at the far end. The foundations are older than any house above, huge ashlar blocks, green in the joints. On both walls at knee height a white band of salt repeats several times one above another like the rings of a felled tree. Set in the left wall at chest height, a blind pane of milky glass with scratched abstract marks. The ground is dry, cracked, the lane smells of silt and shows damp patches. Cool grey light from above. Empty paving at the front.",
      "ref": null,
      "focusY": 0.5
    },
    "gasse_flut": {
      "prompt": "The same lane from the same viewpoint, now a canal between the two walls, filled with dark green water; the water surface lies at about 55 percent of the picture height so that an unseen boat would touch both walls. Under the surface the milky salt-glass pane in the left wall shimmers pale, its scratched marks wavering with the water. At the far end of the lane under the water lies the flat shimmering dome of a shrine. A stone stair climbs out of the right wall up to a landing above the water. Cold cold turquoise light below the surface, wet stone above it. Clear open water in the middle and right foreground. No boat and no figure.",
      "ref": "gasse",
      "focusY": 0.5
    },
    "aecker": {
      "prompt": "Farmland and seaweed gardens on a windy grey day. Furrows of black earth run across the picture, the field edges lined with pole frames on which seaweed hangs drying in brown glossy sheets. In the furrows lie flat grey stones arranged in circles, each the size of a table, three or four rings clearly visible at different distances; the furrows bend in an arc around each ring. In the open soil at the right of the picture, at about 78 percent of the width and 68 percent of the height, nothing stands. A footpath leads left to a road and at the right edge the field rises to a low slope with a path. Pale wind-driven clouds. No animals, no birds. Empty bare earth at the lower left.",
      "ref": null,
      "focusY": 0.5
    },
    "aecker_flut": {
      "prompt": "The same fields from the same viewpoint, now a flat lake under a low grey sky. Below the surface the stone rings shimmer, round and regular, like coins on the bottom of a well, in cold turquoise light. Of the seaweed frames only the bare poles stick out, long green seaweed banners drifting along them. At the right edge the low slope rises out of the water, with a path climbing it. Calm dark open water at the right and in the middle. No boat, no figure, no birds.",
      "ref": "aecker",
      "focusY": 0.5
    },
    "furt": {
      "prompt": "An old ford on a river: a row of flat stepping stones crosses the river, the water between them running faster than it looks, a green moss on the stone flanks, the third stone pale and rubbed smooth at its edge. Both banks stand in man-high dry reeds. On the near bank at the left, at about 30 percent of the width, a wooden post with notches stands up; in one spot the wood is scoured blank, where a hand lay for a long time. A footpath runs along the right bank to a small timber roof far away; on the left a hillside rises with a path. The river is brown-green and nearly silent. In the shallows at the right, at 70 percent of the width and 70 percent of the height, there is only clear water; no animals, no birds. Soft overcast light.",
      "ref": null,
      "focusY": 0.5
    },
    "furt_flut": {
      "prompt": "The same ford from the same viewpoint, now drowned in flood: the stepping stones are gone, the river is twice as wide, deep teal-green water with a calm heavy current, only long smooth diagonal swells and no white rapids, no brown water. Light turquoise glows under the surface. Of the reeds only the tips stick out of the surface in a line where the bank was, a row of ochre reed tips all leaning in the same direction. The wooden notched post on the left bank stands out of the water, water reaching up to its notches. A path climbs the hillside at the left. Open calm teal water at the right edge. No boat, no figure, no birds.",
      "ref": "furt",
      "focusY": 0.5
    },
    "schuppen": {
      "prompt": "Interior of a boatbuilder's shed. Roof ribs of curved timbers hang like the ribs of a whale under the roof, plane shavings lie in waves on the floor. Rows of tar barrels along the left side, against the back wall dike stones stacked and numbered in chalk with abstract tally strokes. In the right half of the picture a wide empty timber slip, a ramp of planks with rollers, slopes down towards the big open double doors, which look out on a bright river shore; the slip is empty, no boat on it. On a nail on the wall hangs a rope with a thick knot that never came undone. A roof hatch with a wooden ladder leads up at the back right. It smells of tar and wood; warm ochre light from the doors. Clear floor in front of the barrels with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "schuppen_flut": {
      "prompt": "The same shed from the same viewpoint, now flooded to chest height, the water surface running across the picture at about 60 percent. The slip is under water, with the big doors half submerged. Tar barrels float and bump against each other, plane shavings form a pale carpet on the water, green light falls through gaps in the roof and wanders across the wall of numbered stones. The ladder to the roof hatch at the back right stands in the water. A frayed rope drifts. Clear open water in the middle right. No boat and no figure in the picture.",
      "ref": "schuppen",
      "focusY": 0.5
    },
    "muehle": {
      "prompt": "A tidal mill: a loud open timber mill hall with a yard, nothing in it still. At the left, at about 28 percent of the width, a wooden flume with the empty axle bearings and posts of a mill wheel, water pouring through it, white salt crust on the timbers. In the middle, stone saws with iron blades cutting through stone blocks, grit in the air. At the right a lifting frame with chains hauling up a stone block and letting it fall. In the yard stacks of ashlar blocks for a dike. At the lower right a reading desk with thick account books lying open, flour and stone dust on the pages, unreadable scribbles only. At the very right a wooden stair climbs up out of the picture. Pale dust haze. Clear floor at the front.",
      "ref": null,
      "focusY": 0.5
    },
    "becken": {
      "prompt": "A walled basin the size of a farmyard, filled to the brim, the water grey and heavy, the wind ruffling it. On the inner masonry of the near side, white salt lines at many heights, one above another, the topmost crowded close like pages in a book, the highest still damp. At the overflow in the back wall a thin thread of water runs over the moss and drops into the depth. Behind the basin the hillside falls away to the roofs of the valley far below, and a thin strip of grey sea at the horizon. A wooden stair leads down at the left. Windy open sky.",
      "ref": null,
      "focusY": 0.5
    },
    "rathalle": {
      "prompt": "A tall hall of timber beams and grey stone with high small windows far above head height, cool light with dust. In the middle at the back a very long oak council table with knife notches, wax stains and rings of cups, narrow benches on both sides; the places are rubbed bare, only the seat in the middle has a dip. On the walls rows of chalk and charcoal tally strokes and crowded columns of scribbles that overwrite each other, too small to read. In the corner a huge cold hearth. It is draughty; a curtain and a banner hang still. Doors at the left and right and steps going down at the side. Empty stone floor at the front with plenty of standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "turm": {
      "prompt": "Inside a bell tower at its open top: a spiral stair of narrow steps winds up along the wall, the handrail is a rope. Under the open timber roof hangs a bronze bell stained green, its rope reaching down to the floor. On the wall at the right a mannshoch stone tablet with two rows of weathered abstract signs worn smooth by the wind; at its foot two small child hands are pressed side by side into the stone, one slimmer with longer fingers. Through narrow slits the valley lies spread out: roofs, hillside, the sea as a grey strip. Wind, bright pale light. Clear floor in front.",
      "ref": null,
      "focusY": 0.5
    },
    "werkstatt": {
      "prompt": "A draughtswoman's workshop in warm lamp light: a long table under the window with rolls of drawing linen stacked, ink jars in a neat row by size, a brass compass, a measuring rod of knotted cord. On the right wall the dike plan hangs pinned at its corners: a long ink drawing of a dike running into the sea with a small box at its end. A small stove glows warm. Everything lies at right angles, except one chewed quill at the table edge. Shelves with rolled linen. Clear floor in the middle with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "deich": {
      "prompt": "The building site of a great sea dike on a grey windy day. Scaffolds of tree trunks, frame saws with iron blades biting through stone blocks, a winch with a treadwheel. The half-finished dike reaches like a tongue of fitted stones out into a narrow sound; between its end and the rock wall opposite a gap still yawns. Beyond lies the grey sea with white streaks, fine spray blown in the wind. In the foreground a flat working platform of timber planks with free standing room. No workers.",
      "ref": null,
      "focusY": 0.5
    },
    "siel": {
      "prompt": "A sluice passage through a dike, wide enough for two boats, seen from the landward side. In the middle a wooden sluice gate in an oak frame hangs on two chains over the water; the frame has empty mortise holes for a second layer of planks. At the left, at about 20 percent of the width, the winch with its crank and rusty chain links. In holders along the frame stand dark oak wedges, an arm long, and a heavy hammer with a black handle leans beside them. The stone joints are partly unfilled with soft mortar, and in one place a thin lath is wedged where a strut should be. Water gurgles in the stone below. Grey sea light over the gate's crown. In front a plank walkway with standing room, at the right a low stone edge to the water.",
      "ref": null,
      "focusY": 0.5
    },
    "klippe": {
      "prompt": "A rock promontory above a sound, windcombed grass on its edges. Far below lies the rock sill across the sound, a dark bar over which the water piles up and foams white; behind it the open sea to the horizon. Inland on the slope the high basins glisten, water running over their rims. Gulls are carried sideways by the wind. Grey cold light, wide sky.",
      "ref": null,
      "focusY": 0.5
    },
    "treckpfad": {
      "prompt": "A worn track over upland, deep cart ruts filled with pebbles, grass in the middle; gorse on both sides. At the right edge of the track lies a flat heap of fieldstones as high as a child, one stone on top with lichen on it and tiny scratches. The ruts are seven years old and older, all running the same direction, uphill to a ridge. Moss only on the north side of the heap. Cool morning light, a wide sky.",
      "ref": null,
      "focusY": 0.5
    },
    "lager": {
      "prompt": "A camp on the high pastures in the evening. A fire in a ring of stones at about 45 percent of the width, the smoke drifting flat across the meadow. Wagons stand in a half circle, their canvas covers stretched taut by the wind, wool tents behind, then livestock on ropes with bells. Washing hangs on lines, a kettle steams. Everything is in use, nothing is new. A path leads down at the left. Nobody is in sight. Clear meadow at the front with standing room.",
      "ref": null,
      "focusY": 0.5
    },
    "schrein": {
      "prompt": "Inside a dome at the end of a sunken lane, built of shell limestone and glass shards, dry inside and still, cold bluish light. All round the curved wall stand stained-glass pictures in lead frames, blue and amber, with shapes that are not at first readable. In the middle front of the floor lies a dark round lower glass plate set into the stone. At the front left a pool of dark water touches the floor, with an iron ring set in the stone and a rope end hanging into the water; no boat. A narrow stone opening leads up at the left. Salt on the stone. Clear floor around the dark glass plate.",
      "ref": null,
      "focusY": 0.5
    },
    "grund": {
      "prompt": "An enormous hall of clear black water without walls, seen from within a bubble of air: faint curved shimmer of trapped air at the bottom left and right corners. Swarms of luminous turquoise points (#8fe3d6) drift through the dark like sparks under ice. Pale silt on the floor with ripple lines, stone rings in the distance. Long soft shafts of glow descend from a round opening high in the middle. At the far edges unclear shapes of water in water, no figures. A wide empty space in the middle, with clear room to stand.",
      "ref": null,
      "focusY": 0.5
    },
    "prolog": {
      "prompt": "The same hut as in the attached picture, from the same viewpoint, at the evening of the handover. Old Tam lies on the cot with the rest of him under the grey wool blanket, seen small and from a distance, his hands flat on the blanket, his face turned away towards the candle that burns on the stool beside his head. The thick leather book lies open on the chest below the last entry, its page below the final line empty. The notched walking staff leans on the wall. Beside the cot head a long wooden pole with an iron hook and a small horn lantern leans within reach. Warm candle glow in a cold blue dusk, the door ajar to a violet-orange evening sky over fields. Quiet, still, a little sad.",
      "ref": "tam",
      "focusY": 0.5
    },
    "cover": {
      "prompt": "A quiet cover image, with strong simple shapes that still read when small: a valley at the seventh year, at the last warm hour before the sea comes. In the foreground a stone threshold of a low house, and on it, seen from behind and very small, a child sitting beside a round stone water hearth with a faint red glow, facing out over the valley. Below, the valley with two-storey houses, each with a second small round door above the ground, their roofs in ochre and teal; along a rock gallery in the hillside a long row of oil lamps is lit in warm yellow. In the distance the grey sea beyond a dark rock gap with a thin white line of foam, and a faint turquoise glow in the water at the sound. A great deal of calm pale sky. No people other than the small child.",
      "ref": null,
      "focusY": 0.5
    },
    "ending_alter_pakt": {
      "prompt": "Grey dawn at the sluice passage of the sea dike, the same place as in the attached picture: the wooden sluice gate is raised and wedged open, and water from the broken high basins pours back out through the open passage into the sound, then runs calm. On the slope behind, the broken wall of a basin with a torn gap, spilled water scouring the hillside. Flat turquoise tide waters beyond the dike, a pale gleam on them, a promise of quiet. In the foreground the plank walkway is wet and empty. Nobody in the picture.",
      "ref": "siel",
      "focusY": 0.5
    },
    "ending_ewiger_deich": {
      "prompt": "Morning at the sluice passage of the sea dike, the same place as in the attached picture: the sluice gate is closed, the oak wedges hammered tight and holding, spray on the planks, the sea shut out beyond. Landward the lower village lies in grey flood up to its window sills, the water slowly draining, rooftops and a mill wheel standing. In the foreground a few flat stone rings lie dry in a furrow of earth near the wall. Hard clear light, the sense of something kept and something lost. Nobody in the picture.",
      "ref": "siel",
      "focusY": 0.5
    },
    "ending_geteiltes_jahr": {
      "prompt": "The new gate at the place of the old sluice, the same passage as in the attached picture, in morning light: it has two halves, a sluice gate of oak for the sea and beside it a broad low arched door-like gate at the waterline for all who come, dry-footed or not. It has held through the night; the basins above are broken. On the wet stone of the threshold there are two sets of prints side by side, one of bare human feet and one of webbed feet. A small canal runs from the old mill pumps behind. Warm gold light over turquoise water, calm hope. Nobody in the picture.",
      "ref": "siel",
      "focusY": 0.5
    },
    "ending_pfandkind": {
      "prompt": "The tidal mill at the sound, the same place as in the attached picture, after the water has gone: the great mill wheel hangs full of seaweed and does not turn, the frame saws rust in their frames, the stone blocks lie in the yard overgrown with moss, the lifting chains hang still. It is quiet, as in a house where a child sleeps: in an upper window a small warm lamp burns, a small blanket hangs over the sill. Soft evening light, turquoise water at the lowered ford. Nobody in the picture.",
      "ref": "muehle",
      "focusY": 0.5
    },
    "ending_wilde_flut": {
      "prompt": "The dike building site after the sea took it, the same place as in the attached picture: the dike broken stone by stone, a long scatter of blocks in the sound, the scaffolds fallen, the mills and wheels gone, bare foundations, the slope scoured clean by water that ran down from the basins. The water that remains rises quietly, flat and grey-turquoise, in the grey light of morning. On the far slope above, a few small points of camp fire on the high pasture. Wide, empty, still. Nobody in the picture.",
      "ref": "deich",
      "focusY": 0.5
    }
  },
  "sheets": {
    "lir": {
      "prompt": "An ordinary human girl of about eight, standing, seen from the front at a slight three-quarter angle: natural light skin, cold-reddened at the nose and hands, round ordinary human ears, no gills, no webbing, no scales. Wet dark hair stuck to her face and head, a thin small frame, silt under her fingernails, bare feet. She wears a plain dark wool smock, too thin for the weather. Around her neck on a plain cord hangs a thumb-sized disc of milky salt glass with scratched marks. She wraps her arms around herself and shivers, watching with wary eyes. Full figure from hair to bare feet. Between the frames only a small shiver of her shoulders and arms moves; body, face, clothes and feet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 340,
      "refH": 160,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 380,
          "loop": true
        }
      },
      "default": "idle"
    },
    "lir_singt": {
      "prompt": "The same ordinary human girl, same face, same wet dark hair, same plain dark wool smock, same cord with the salt-glass disc, bare feet. She stands upright with her face slightly raised, her mouth a little open as if humming one low tone, eyes half closed, arms loosely at her sides. Round human ears, natural skin, no gills, no webbing, no scales. Full figure from hair to bare feet. Between the frames only her chin and her throat move a little; body, face, clothes and feet stay exactly the same.",
      "ref": "lir",
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 340,
      "refH": 160,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 420,
          "loop": true
        }
      },
      "default": "idle"
    },
    "tam_liegt": {
      "prompt": "An old man of seventy lying on his side on a thin straw pallet, covered to the waist with a grey-brown wool blanket, seen from a little further away so the whole body from head to the blanket's foot end is visible. Calm weathered face with white stubble and thin white hair, a rumpled undyed wool shirt, head on a flat bolster, eyes turned to the left. His two hands pull the blanket straight, smooth it, pull it again. No candle, no stool, no furniture, no background: only the man, the blanket, the bolster and the thin pallet. Between the frames only his hands and the edge of the blanket move a little; body, face and pallet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 300,
      "refH": 120,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 480,
          "loop": true
        }
      },
      "default": "idle"
    },
    "odalys": {
      "prompt": "A woman of about fifty, the miller master and head of the mill council: very straight in the back, grey-streaked dark hair tied back tightly, strong calm face with measuring eyes, a dark teal wool dress with a long apron, flour dust in the folds of her sleeves, sturdy leather shoes. In her left hand she holds a wax tablet crowded with fine scratched tally marks, her right hand rests steady at her side. She looks straight at the viewer as if counting them. Full figure from hair to shoes, seen from the front at a slight three-quarter angle. Between the frames only her eyes blink and her right hand makes a small movement; body, face, clothes and feet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 420,
      "refH": 265,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 480,
          "loop": true
        }
      },
      "default": "idle"
    },
    "sela": {
      "prompt": "A young woman of eighteen, a dike draughtswoman: slim, restless, ink stains on her thumb, linen drawing rolls under one arm, a pencil behind her ear and another stuck in her hair knot, sleeves rolled up, a linen smock with an ochre apron and practical boots. Her gaze flicks sideways towards a door as if someone could come in any moment. Full figure from hair to boots, seen from the front at a slight three-quarter angle. Between the frames only her head turns a little and her free hand fidgets; body, clothes and feet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 420,
      "refH": 245,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 400,
          "loop": true
        }
      },
      "default": "idle"
    },
    "brannoch": {
      "prompt": "A broad, stocky boatbuilder and ferryman from the coast: a cap pulled deep over his forehead, weathered face with a short dark beard, tar in every line of his hands, a thick wool smock, sleeves rolled up over strong forearms, canvas trousers, tall rubber boots. He is whittling a wooden thole pin with a short knife in his hands at waist height, listening without looking up. Full figure from cap to boots, seen from the front at a slight three-quarter angle. Between the frames only his hands and the knife move a little; body, face, clothes and feet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 420,
      "refH": 270,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 420,
          "loop": true
        }
      },
      "default": "idle"
    },
    "gwyll": {
      "prompt": "An old weather-beaten woman, the elder of the highland herders: deep lines, sharp kind eyes, grey braids under a patched wool shawl, layers of worn patched wool clothing, strong boots. A walking staff of hawthorn is gripped in her fist. She hums, her lips slightly parted, and gazes out over the heads of the viewer down into a valley as if counting it. Full figure from head to boots, seen from the front at a slight three-quarter angle. Between the frames only her head tilts a little and the knuckles on the staff shift; body, clothes and feet stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 420,
      "refH": 250,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 480,
          "loop": true
        }
      },
      "default": "idle"
    },
    "wenna": {
      "prompt": "A small old woman of eighty-one leaning forward on her elbow, drawn from the waist up, the cut-off bottom edge a clean straight horizontal line. White hair under a plain linen cap, a kind sharp face with a warm smile, a faded grey-green wool bodice. One small hand rests on a flat ledge at her side; the other holds up a faded blue cloth that she lets flutter on purpose. Seen from the front. Cut-out figure only: no window, no frame, no wall, no paper border, no background. Between the frames only the blue cloth flutters and her head tilts a little; body, face and clothes stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 300,
      "refH": 150,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 420,
          "loop": true
        }
      },
      "default": "idle"
    },
    "sprecherin": {
      "prompt": "The tide speaker of the sea people: an upright standing human outline made of flowing water, with no face, graceful and dignified like someone who has waited a long time without bitterness. Drawn with a bold deep teal (#1f3a3d) contour and opaque interior filled with flowing wave lines in turquoise and shade teal, no soft transparent edges. Small bright glow points (#8fe3d6) come and go within the body like breaths. One hand is raised, palm open, as if she were showing a sign. Full figure from head to the lower end of the outline, seen from the front. Between the frames only the glow points change places and the raised hand's water ripples a little; the outline stays exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 480,
      "refH": 300,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 560,
          "loop": true
        }
      },
      "default": "idle"
    },
    "fische": {
      "prompt": "A small loose school of five silver-teal fish with ochre fins swimming left to right, seen from the side, close together at slightly different heights. No water, no bubbles, no background. Between the frames only their tails and fins swish a little and the group drifts slightly; the fish stay the same size and the group stays in the same place in the cell.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 160,
      "refH": 60,
      "pivot": "center",
      "clips": {
        "swim": {
          "frames": [
            0,
            1,
            2,
            3
          ],
          "ms": 180,
          "loop": true
        }
      },
      "default": "swim"
    },
    "reiher": {
      "prompt": "A grey heron standing still on its long legs, seen from the side, its neck bent and its beak pointed down at the ground, as if watching for something. Only the bird, no ground, no grass, no shadow. Full figure from beak to feet. Between the frames only the neck feathers stir and the head moves a very little; the body and legs stay exactly the same.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 300,
      "refH": 130,
      "pivot": "feet",
      "clips": {
        "idle": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 600,
          "loop": true
        }
      },
      "default": "idle"
    },
    "muehlrad": {
      "prompt": "A wooden mill wheel seen from the side as a circle with twelve flat paddles evenly spaced round the rim, the paddles crusted white with salt, eight spokes, an iron hub. Only the wheel: no flume, no water, no house. Between the frames the wheel turns slowly clockwise by exactly 7.5 degrees, so the paddles shift a little each time; the wheel stays the same size and in the same place in every cell.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 360,
      "refH": 120,
      "pivot": "feet",
      "clips": {
        "turn": {
          "frames": [
            0,
            1,
            2,
            3
          ],
          "ms": 220,
          "loop": true
        }
      },
      "default": "turn"
    },
    "lampen": {
      "prompt": "A single small lamp flame on a wick, warm ochre-orange with a pale yellow core, tall and teardrop shaped, its narrow base at the bottom of the cell where the wick would be. Only the flame: no bowl, no wick, no smoke, no glow halo, no background. Between the frames the flame flickers and leans a little left and right and its height changes slightly; the base stays in the same place.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 160,
      "refH": 50,
      "pivot": "feet",
      "clips": {
        "flicker": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 130,
          "loop": true
        }
      },
      "default": "flicker"
    },
    "kahn": {
      "prompt": "A narrow tarred wooden rowing boat seen from the side, dark pitch-black planks with ochre rim, two oars lying crosswise over the middle thwart, a mooring rope hanging from the bow, an empty boat. Only the boat: no water, no reflection, no shadow. Between the frames the boat rocks gently, tilting a few degrees back and forth around its middle.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 200,
      "refH": 90,
      "pivot": "feet",
      "clips": {
        "rock": {
          "frames": [
            0,
            1,
            2,
            1
          ],
          "ms": 700,
          "loop": true
        }
      },
      "default": "rock"
    },
    "schilf": {
      "prompt": "A tuft of tall reeds with dry ochre and green blades and brown seed heads, growing from one spot at the bottom of the cell, about man-high, seen from the side. Cut-out object only: the background around the reeds is completely empty transparent alpha, no paper, no wash, no mist, no ground, no water, no shadow. Between the frames the whole tuft sways a little in the wind, bending a few degrees to one side and back; the roots stay in the same place.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 420,
      "refH": 200,
      "pivot": "feet",
      "clips": {
        "sway": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 520,
          "loop": true
        }
      },
      "default": "sway"
    },
    "naar_umrisse": {
      "prompt": "Hints of someone in the water, never a whole figure: a few bold pale glowing turquoise (#8fe3d6) brush lines forming only a fragment, the curve of a shoulder and back, an arc of an arm with a webbed hand, long trailing hair strands, cut off by the edge of the shape; no face, no head, no complete body. Opaque brush strokes with crisp edges, a deep teal contour, no soft transparent glow. Between the frames the fragment drifts slightly and the strands wave; it stays in the same place in the cell.",
      "ref": null,
      "grid": [
        2,
        2
      ],
      "frames": 4,
      "cellH": 360,
      "refH": 200,
      "pivot": "center",
      "clips": {
        "drift": {
          "frames": [
            0,
            1,
            2,
            3,
            2,
            1
          ],
          "ms": 700,
          "loop": true
        }
      },
      "default": "drift"
    },
    "glyphs_flutworte": {
      "prompt": "Seven different signs of an ancient sea-people script, each one a single dark ink (#1f3a3d) brush sign painted with a wet brush, thick and thin strokes, one sign per cell, centred and the same size, in a 4 by 2 grid, reading order left to right then top to bottom; the eighth cell stays empty. Signs: 1. a flame: a teardrop outline with one dot above it. 2. two small figures side by side, one with a tail fin and one with two legs, made of simple strokes. 3. a threshold: a horizontal bar with a small half-circle arch resting on it. 4. a year: seven short vertical notches in a row, the seventh one much longer and deeper. 5. a pledge: two curved arcs, one above the other, forming an almost closed ring that does not quite touch. 6. homecoming: a wavy line that curls back inwards into a small circle. 7. one: two wave lines flowing together into one single thick stroke. Plain signs only, no letters of any real alphabet, no background, no paper texture.",
      "ref": null,
      "grid": [
        4,
        2
      ],
      "frames": 7,
      "cellH": 160,
      "refH": 80,
      "pivot": "center",
      "clips": {
        "idle": {
          "frames": [
            0
          ],
          "ms": 400,
          "loop": true
        }
      },
      "default": "idle"
    }
  },
  "pictureQuality": 60
}
```

- [ ] **Step 7: Put the story on the shelf and place the figures**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The shelf entry makes `fantasy` the public story (`shelf: true`, order 1) and lists its 55 pictures and sheets and `atlas: true`; the builder rewrites those two members and checks the rest. The probe stays `shelf: "dev"`. The tagline says that the flood comes every seventh year. The people file points Tam at the sheet `tam_liegt`. The places carry the stands and sprite positions that were set on the finished pictures (checked on contact sheets and composites, then on the real stage), with a `scale` where a figure had to fit its picture.

```diff
diff --git a/ui/3d/aura-saga/v1/shelf.json b/ui/3d/aura-saga/v1/shelf.json
--- a/ui/3d/aura-saga/v1/shelf.json
+++ b/ui/3d/aura-saga/v1/shelf.json
@@ -1,6 +1,23 @@
 {
   "v": 1,
   "stories": [
+    {
+      "id": "fantasy",
+      "shelf": true,
+      "order": 1,
+      "sourceLocale": "de",
+      "locales": ["de"],
+      "endings": 5,
+      "look": {
+        "palette": { "ink": "#1f3a3d", "paper": "#efe6d0", "accent": "#c8873a", "shade": "#3f6f6a", "glow": "#8fe3d6" },
+        "type": "serif",
+        "ornament": "wave"
+      },
+      "title": { "de": "Das siebte Jahr" },
+      "tagline": { "de": "Sechs Jahre Land, ein Jahr Wasser, und keiner sieht den anderen." },
+      "art": ["aecker", "aecker_flut", "becken", "brannoch", "brunnenplatz", "brunnenplatz_flut", "cover", "deich", "ending_alter_pakt", "ending_ewiger_deich", "ending_geteiltes_jahr", "ending_pfandkind", "ending_wilde_flut", "fische", "furt", "furt_flut", "gasse", "gasse_flut", "glyphs_flutworte", "grund", "gwyll", "kahn", "klippe", "lager", "lampen", "lampengang", "lampengang_flut", "lir", "lir_singt", "markt", "markt_flut", "markt_nass", "muehle", "muehlrad", "naar_umrisse", "odalys", "prolog", "rathalle", "reiher", "schilf", "schrein", "schuppen", "schuppen_flut", "schwellenhaus", "schwellenhaus_flut", "schwellenhaus_nass", "sela", "siel", "sprecherin", "tam", "tam_liegt", "treckpfad", "turm", "wenna", "werkstatt"],
+      "atlas": true
+    },
     {
       "id": "probe",
       "shelf": "dev",
```

```diff
diff --git a/ui/3d/aura-saga/v1/fantasy/people.json b/ui/3d/aura-saga/v1/fantasy/people.json
--- a/ui/3d/aura-saga/v1/fantasy/people.json
+++ b/ui/3d/aura-saga/v1/fantasy/people.json
@@ -1,5 +1,5 @@
 {
-  "tam": {"dialogue":"tam","ai":"tam","sheet":"tam"},
+  "tam": {"dialogue":"tam","ai":"tam","sheet":"tam_liegt"},
   "lir": {"dialogue":"lir","sheet":"lir"},
   "odalys": {"dialogue":"odalys","ai":"odalys","sheet":"odalys"},
   "sela": {"dialogue":"sela","ai":"sela","sheet":"sela"},
```

```diff
diff --git a/ui/3d/aura-saga/v1/fantasy/places.json b/ui/3d/aura-saga/v1/fantasy/places.json
--- a/ui/3d/aura-saga/v1/fantasy/places.json
+++ b/ui/3d/aura-saga/v1/fantasy/places.json
@@ -22,7 +22,7 @@
         "when": {"all":[{"flag":"lir_verstecken"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
       }
     ],
-    "stand": {"tam":{"x":0.62,"y":0.8},"lir":{"x":0.3,"y":0.88}},
+    "stand": {"tam":{"x":0.62,"y":0.6,"scale":1.6},"lir":{"x":0.42,"y":0.78,"scale":1.9}},
     "fx": ["kerze"],
     "ambience": "haus",
     "grade": "candle"
@@ -36,9 +36,15 @@
     },
     "things": ["lampen"],
     "sprites": [
-      {"sheet":"lampen","x":0.3,"y":0.45,"layer":0,"scale":1},
-      {"sheet":"lampen","x":0.55,"y":0.45,"layer":0,"scale":1},
-      {"sheet":"lampen","x":0.8,"y":0.45,"layer":0,"scale":1}
+      {"sheet":"lampen","x":0.336,"y":0.364,"layer":1,"scale":1.1},
+      {"sheet":"lampen","x":0.572,"y":0.362,"layer":1,"scale":1.1},
+      {"sheet":"lampen","x":0.786,"y":0.364,"layer":1,"scale":1.1},
+      {"sheet":"lampen","x":0.199,"y":0.381,"layer":1,"scale":0.6},
+      {"sheet":"lampen","x":0.131,"y":0.389,"layer":1,"scale":0.5},
+      {"sheet":"lampen","x":0.0925,"y":0.387,"layer":1,"scale":0.3},
+      {"sheet":"lampen","x":0.863,"y":0.414,"layer":1,"scale":0.45},
+      {"sheet":"lampen","x":0.899,"y":0.437,"layer":1,"scale":0.35},
+      {"sheet":"lampen","x":0.924,"y":0.457,"layer":1,"scale":0.3}
     ],
     "fx": ["funken"],
     "ambience": "haus",
@@ -51,8 +57,8 @@
         "ambience": "wasser",
         "grade": "unterwasser",
         "sprites": [
-          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1}
+          {"sheet":"fische","x":0.45,"y":0.62,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.9241,"y":0.62,"layer":0,"scale":1,"flip":true}
         ]
       }
     ]
@@ -69,7 +75,7 @@
       {"id":"pfandzeichen","when":{"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}}]}}
     ],
     "people": [{"id":"lir","when":{"all":[{"seen":"beat:fund"},{"not":{"record":"lir"}}]}}],
-    "stand": {"lir":{"x":0.42,"y":0.86}},
+    "stand": {"lir":{"x":0.12,"y":0.93,"scale":1.8}},
     "fx": ["funken"],
     "ambience": "haus",
     "grade": "candle",
@@ -83,8 +89,8 @@
         "grade": "unterwasser",
         "exits": {"up":{"to":"tam"}},
         "sprites": [
-          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.9,"y":0.6,"layer":0,"scale":1}
+          {"sheet":"fische","x":0.62,"y":0.55,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.0759,"y":0.5,"layer":0,"scale":1}
         ]
       },
       {
@@ -94,8 +100,8 @@
         "image": "schwellenhaus_nass",
         "ambience": "wasser",
         "sprites": [
-          {"sheet":"fische","x":0.4,"y":0.9,"layer":1,"scale":1},
-          {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1}
+          {"sheet":"fische","x":0.58,"y":0.8,"layer":1,"scale":1},
+          {"sheet":"schilf","x":0.1,"y":0.8,"layer":0,"scale":1}
         ]
       }
     ]
@@ -121,8 +127,8 @@
         "ambience": "wasser",
         "grade": "unterwasser",
         "sprites": [
-          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.1,"y":0.6,"layer":0,"scale":1}
+          {"sheet":"fische","x":0.5,"y":0.62,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.0759,"y":0.62,"layer":0,"scale":1}
         ]
       },
       {
@@ -133,7 +139,7 @@
         "ambience": "wasser",
         "sprites": [
           {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
-          {"sheet":"schilf","x":0.9,"y":0.9,"layer":0,"scale":1}
+          {"sheet":"schilf","x":0.93,"y":0.93,"layer":0,"scale":1}
         ]
       }
     ]
@@ -143,7 +149,7 @@
     "exits": {"s":{"to":"markt","when":{"any":[{"meter":"tide","lte":4},{"flag":"boot"}]}},"up":{"to":"rathalle"}},
     "things": ["brunnen"],
     "people": [{"id":"wenna","when":{"not":{"chapter":"sturm"}}}],
-    "stand": {"wenna":{"x":0.78,"y":0.4}},
+    "stand": {"wenna":{"x":0.745,"y":0.325,"scale":0.65}},
     "fx": ["dunst"],
     "ambience": "wind",
     "variants": [
@@ -156,7 +162,7 @@
         "grade": "unterwasser",
         "sprites": [
           {"sheet":"fische","x":0.4,"y":0.82,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.08,"y":0.6,"layer":0,"scale":1}
+          {"sheet":"naar_umrisse","x":0.0759,"y":0.6,"layer":0,"scale":1}
         ]
       }
     ]
@@ -177,9 +183,9 @@
         "grade": "unterwasser",
         "exits": {"up":{"to":"rathalle"},"boat":{"to":"schrein","when":{"flag":"boot"}}},
         "sprites": [
-          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1},
-          {"sheet":"kahn","x":0.6,"y":0.78,"layer":1,"scale":1.2}
+          {"sheet":"fische","x":0.56,"y":0.74,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.0759,"y":0.67,"layer":0,"scale":1},
+          {"sheet":"kahn","x":0.5,"y":0.565,"layer":1,"scale":1.2}
         ]
       },
       {
@@ -187,10 +193,7 @@
         "when": {"meter":"tide","gte":3},
         "text": true,
         "ambience": "wasser",
-        "sprites": [
-          {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.08,"y":0.7,"layer":0,"scale":1}
-        ]
+        "sprites": [{"sheet":"fische","x":0.7,"y":0.87,"layer":1,"scale":0.7}]
       }
     ]
   },
@@ -203,7 +206,7 @@
     "things": ["brutringe","tang"],
     "sprites": [
       {"sheet":"reiher","x":0.78,"y":0.68,"layer":0,"scale":1},
-      {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1.2}
+      {"sheet":"schilf","x":0.36,"y":0.8,"layer":0,"scale":1}
     ],
     "fx": ["dunst"],
     "ambience": "wind",
@@ -217,8 +220,8 @@
         "grade": "unterwasser",
         "exits": {"up":{"to":"muehle"}},
         "sprites": [
-          {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.9,"y":0.62,"layer":0,"scale":1}
+          {"sheet":"fische","x":0.5,"y":0.78,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.9241,"y":0.55,"layer":0,"scale":1,"flip":true}
         ]
       },
       {
@@ -227,8 +230,8 @@
         "text": true,
         "ambience": "wasser",
         "sprites": [
-          {"sheet":"fische","x":0.45,"y":0.9,"layer":1,"scale":1},
-          {"sheet":"schilf","x":0.1,"y":0.9,"layer":0,"scale":1.2}
+          {"sheet":"fische","x":0.66,"y":0.59,"layer":1,"scale":0.8},
+          {"sheet":"schilf","x":0.36,"y":0.8,"layer":0,"scale":1}
         ]
       }
     ]
@@ -258,7 +261,7 @@
         "exits": {"up":{"to":"muehle"}},
         "sprites": [
           {"sheet":"fische","x":0.4,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.9,"y":0.62,"layer":0,"scale":1}
+          {"sheet":"naar_umrisse","x":0.9241,"y":0.6,"layer":0,"scale":1,"flip":true}
         ]
       }
     ]
@@ -268,7 +271,7 @@
     "exits": {"out":{"to":"furt","when":{"any":[{"meter":"tide","lte":2},{"flag":"boot"}]}}},
     "things": ["kahn"],
     "people": [{"id":"brannoch","when":{"chapter":"uebergabe"}}],
-    "stand": {"brannoch":{"x":0.4,"y":0.84}},
+    "stand": {"brannoch":{"x":0.4,"y":0.84,"scale":1.2}},
     "sprites": [{"sheet":"kahn","x":0.62,"y":0.78,"layer":0,"scale":1.3}],
     "ambience": "wasser",
     "variants": [
@@ -281,8 +284,8 @@
         "grade": "unterwasser",
         "exits": {"up":{"to":"muehle"}},
         "sprites": [
-          {"sheet":"fische","x":0.35,"y":0.8,"layer":1,"scale":1},
-          {"sheet":"naar_umrisse","x":0.92,"y":0.62,"layer":0,"scale":1},
+          {"sheet":"fische","x":0.75,"y":0.62,"layer":1,"scale":1},
+          {"sheet":"naar_umrisse","x":0.9241,"y":0.62,"layer":0,"scale":1,"flip":true},
           {"sheet":"kahn","x":0.58,"y":0.72,"layer":0,"scale":1.5}
         ]
       }
@@ -296,7 +299,7 @@
       "up": {"to":"becken"}
     },
     "things": ["buecher","muehlrad"],
-    "sprites": [{"sheet":"muehlrad","x":0.28,"y":0.82,"layer":0,"scale":1.6}],
+    "sprites": [{"sheet":"muehlrad","x":0.229,"y":0.732,"layer":0,"scale":1.6}],
     "fx": ["dunst"],
     "ambience": "wasser"
   },
@@ -328,7 +331,7 @@
       {"id":"odalys","when":{"not":{"chapter":"sturm"}}},
       {"id":"lir","when":{"all":[{"flag":"lir_rat"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}}
     ],
-    "stand": {"odalys":{"x":0.55,"y":0.82},"lir":{"x":0.3,"y":0.88}},
+    "stand": {"odalys":{"x":0.6,"y":0.88,"scale":1.25},"lir":{"x":0.3,"y":0.9,"scale":1.45}},
     "ambience": "haus",
     "grade": "candle"
   },
@@ -338,7 +341,7 @@
     "exits": {"e":{"to":"rathalle"},"w":{"to":"deich"}},
     "things": ["deichplan"],
     "people": [{"id":"sela","when":{"chapter":"uebergabe"}}],
-    "stand": {"sela":{"x":0.55,"y":0.84}},
+    "stand": {"sela":{"x":0.64,"y":0.88,"scale":1.6}},
     "ambience": "haus",
     "grade": "candle"
   },
@@ -346,7 +349,7 @@
     "image": "deich",
     "exits": {"e":{"to":"werkstatt"},"s":{"to":"muehle"},"down":{"to":"siel"},"n":{"to":"klippe"}},
     "people": [{"id":"sela","when":{"chapter":"deich"}},{"id":"brannoch","when":{"chapter":"deich"}}],
-    "stand": {"sela":{"x":0.35,"y":0.84},"brannoch":{"x":0.65,"y":0.84}},
+    "stand": {"sela":{"x":0.35,"y":0.84,"scale":1.1},"brannoch":{"x":0.6,"y":0.83,"scale":1.15}},
     "fx": ["dunst"],
     "ambience": "wind",
     "variants": [{"id":"sturm","when":{"chapter":"sturm"},"text":true}]
@@ -362,10 +365,10 @@
       {"id":"lir","when":{"all":[{"chapter":"sturm"},{"not":{"flag":"lir_mit"}}]}}
     ],
     "stand": {
-      "odalys": {"x":0.2,"y":0.84},
-      "sela": {"x":0.45,"y":0.86},
-      "brannoch": {"x":0.7,"y":0.86},
-      "lir": {"x":0.9,"y":0.9}
+      "odalys": {"x":0.2,"y":0.84,"scale":1},
+      "sela": {"x":0.45,"y":0.87,"scale":1.05},
+      "brannoch": {"x":0.7,"y":0.9,"scale":1.1},
+      "lir": {"x":0.8,"y":0.95,"scale":1.3}
     },
     "ambience": "wasser",
     "variants": [{"id":"sturm","when":{"chapter":"sturm"},"text":true}]
@@ -401,7 +404,7 @@
         "when": {"all":[{"flag":"lir_hochweide"},{"not":{"chapter":"sturm"}},{"not":{"flag":"lir_mit"}}]}
       }
     ],
-    "stand": {"gwyll":{"x":0.6,"y":0.84},"lir":{"x":0.3,"y":0.88}},
+    "stand": {"gwyll":{"x":0.6,"y":0.84,"scale":1.15},"lir":{"x":0.3,"y":0.88,"scale":1.4}},
     "fx": ["funken"],
     "ambience": "wind"
   },
@@ -414,7 +417,7 @@
     },
     "things": ["scheiben",{"id":"pfandzeichen","when":{"flag":"lir_mit"}}],
     "people": [{"id":"lir","when":{"flag":"lir_mit"}}],
-    "stand": {"lir":{"x":0.5,"y":0.88}},
+    "stand": {"lir":{"x":0.83,"y":0.92,"scale":1.3}},
     "ambience": "wasser",
     "grade": "unterwasser",
     "variants": [{"id":"offen","when":{"flag":"lir_mit"},"text":true}]
@@ -425,7 +428,7 @@
     "exits": {"up":{"to":"schrein"}},
     "things": [{"id":"pfandzeichen","when":{"flag":"lir_mit"}}],
     "people": [{"id":"sprecherin","when":{"meter":"tide","gte":4}},{"id":"lir","when":{"flag":"lir_mit"}}],
-    "stand": {"sprecherin":{"x":0.6,"y":0.7},"lir":{"x":0.3,"y":0.85}},
+    "stand": {"sprecherin":{"x":0.6,"y":0.7,"scale":1},"lir":{"x":0.3,"y":0.85,"scale":1.2}},
     "ambience": "wasser",
     "grade": "unterwasser"
   }
```

- [ ] **Step 8: Run the builder against a story that does not exist**

Run: `py -3.13 scripts/build-aura-saga-art.py build nosuch --work C:/disposable/aura-saga-art/fantasy`

Expected: FAIL (exit code not 0). The builder prints `no art-spec.json for story` with the story id, and writes nothing.

- [ ] **Step 9: Build the art from the raws**

This writes `ui/3d/aura-saga/v1/fantasy/art/` and rewrites the two shelf members it owns. The build is deterministic: the same raws give byte-identical files. The raws are in `C:/disposable/aura-saga-art/fantasy/raw/` (55 PNGs, never committed). If they are missing, `gen` draws them again and every stand and sprite position must be checked again.

Run: `py -3.13 scripts/build-aura-saga-art.py build fantasy --work C:/disposable/aura-saga-art/fantasy | grep -q '^built 38 pictures, 17 sheets, 11133235 bytes'`

Expected: exit code 0. The command prints nothing; the builder's own line starts with `built 38 pictures, 17 sheets,`.

- [ ] **Step 10: Compare every built file with its provenance and the shelf list**

Run: `node -e "const fs=require('fs'),c=require('crypto'),d='ui/3d/aura-saga/v1/fantasy/art/';const sha=b=>c.createHash('sha256').update(b).digest('hex');const p=JSON.parse(fs.readFileSync(d+'provenance.json','utf8'));const s=JSON.parse(fs.readFileSync('ui/3d/aura-saga/v1/shelf.json','utf8')).stories.find(e=>e.id==='fantasy');let n=0,total=0;for(const f of p.files){const x=fs.readFileSync(d+f.file);if(x.length!==f.bytes||sha(x)!==f.sha256)throw new Error('built file differs from provenance: '+f.file);const r=fs.readFileSync('C:/disposable/aura-saga-art/fantasy/raw/'+f.source);if(sha(r)!==f.sourceSha256)throw new Error('raw differs from provenance: '+f.source);n++;total+=x.length}const names=p.files.map(f=>f.file.replace('.webp','')).sort();if(JSON.stringify(names)!==JSON.stringify(s.art)||s.atlas!==true)throw new Error('shelf list differs from provenance');const on=fs.readdirSync(d).sort().join();if(on!==names.map(x=>x+'.webp').concat(['atlas.json','provenance.json']).sort().join())throw new Error('unexpected files in art/: '+on);total+=fs.statSync(d+'atlas.json').size+fs.statSync(d+'provenance.json').size;if(n!==55||total!==11133235)throw new Error(n+' files, '+total+' bytes');console.log(n+' pictures and sheets, '+(n+2)+' files, '+total+' bytes, raws and shelf list agree')"`

Expected: exit code 0. It prints `55 pictures and sheets, 57 files, 11133235 bytes, raws and shelf list agree`: each file's size and SHA-256 equal `provenance.json`, each raw equals the hash recorded there, the shelf list equals the 55 names, and the folder holds nothing else. With the songs of Task 4 (6862805 bytes) the story takes 17996040 bytes of the 18 MiB (18874368) budget.

- [ ] **Step 11: Lint the story**

Run: `node scripts/aura-saga-lint.mjs fantasy`

Expected: exit code 0. The story has no error: every picture and sheet the pack uses is listed, exists and is in the atlas; the songs match `songs.json`.

- [ ] **Step 12: Add the lint to the chain, and the guide**

Apply each diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

The chain lints the fantasy story right after its text check (it was left out while the art was missing). The guide documents `pictureQuality`, `stand` scale and flip, and the gating rules of the pack.

```diff
diff --git a/package.json b/package.json
--- a/package.json
+++ b/package.json
@@ -13,3 +13,3 @@
     "test:aura-drift": "node scripts/test-aura-drift-globals.mjs && node scripts/test-aura-drift-physics.mjs && node scripts/test-aura-drift-tracks.mjs && node scripts/test-aura-drift-balance.mjs && node scripts/test-aura-drift-tricks.mjs && node scripts/test-aura-drift-features.mjs && node scripts/test-aura-drift-weapons.mjs && node scripts/test-aura-drift-modes.mjs && node scripts/test-aura-drift-camera.mjs && node scripts/test-aura-drift-world.mjs && node scripts/test-aura-drift-props.mjs && node scripts/test-aura-drift-banter.mjs && node scripts/test-aura-drift-assets.mjs && node scripts/test-aura-drift-audio.mjs && node scripts/test-aura-drift-woof.mjs && node scripts/test-aura-drift-woof-model.mjs",
-    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-assets.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-fantasy.mjs && node scripts/aura-saga-text.mjs fantasy --check && node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000 && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check && node scripts/test-aura-saga-ai.mjs && node scripts/test-aura-saga-voice.mjs",
+    "test:aura-saga": "node scripts/test-aura-saga-kit.mjs && node scripts/test-aura-saga-schema.mjs && node scripts/test-aura-saga-rules.mjs && node scripts/test-aura-saga-text.mjs && node scripts/test-aura-saga-save.mjs && node scripts/test-aura-saga-commands.mjs && node scripts/test-aura-saga-engine.mjs && node scripts/test-aura-saga-parser.mjs && node scripts/test-aura-saga-director.mjs && node scripts/test-aura-saga-validate.mjs && node scripts/test-aura-saga-compile.mjs && node scripts/test-aura-saga-probe.mjs && node scripts/test-aura-saga-lint.mjs && node scripts/test-aura-saga-assets.mjs && node scripts/test-aura-saga-sim.mjs && node scripts/test-aura-saga-new.mjs && node scripts/aura-saga-text.mjs probe --check && node scripts/aura-saga-lint.mjs probe && node scripts/test-aura-saga-fantasy.mjs && node scripts/aura-saga-text.mjs fantasy --check && node scripts/aura-saga-lint.mjs fantasy && node scripts/aura-saga-sim.mjs fantasy --walks 300 --max-states 3000 && node scripts/test-aura-saga-sentence.mjs && node scripts/test-aura-saga-i18n.mjs && node scripts/test-aura-saga-scene.mjs && node scripts/test-aura-saga-dom.mjs && node scripts/test-aura-saga-store.mjs && node scripts/test-aura-saga-stage.mjs && node scripts/test-aura-saga-audio.mjs && node scripts/test-aura-saga-ui.mjs && node scripts/test-aura-saga-flow.mjs && node scripts/aura-saga-i18n.mjs --check && node scripts/test-aura-saga-ai.mjs && node scripts/test-aura-saga-voice.mjs",
     "build:minigolf": "node scripts/build-minigolf-audio.mjs --check && node scripts/build-minigolf.mjs",
```

```diff
diff --git a/assets/aura-saga/AGENTS.md b/assets/aura-saga/AGENTS.md
--- a/assets/aura-saga/AGENTS.md
+++ b/assets/aura-saga/AGENTS.md
@@ -281,7 +281,7 @@ costs the effect, not the game: run the linter.
   and an interior keeps its own light.
 - Places: `fx`, `ambience`, `grade`, `drift` (slow camera drift, default true; it needs a picture), `sprites`,
   `hotspots` (`{ "kind": "thing" | "person" | "exit", "id", "rect": [x, y, w, h] }`, so the stage can be clicked) and
-  `stand` (`{ "<person>": { "x", "y", "layer" } }`). A variant may replace `sprites`, `fx`, `ambience`, `grade` and
+  `stand` (`{ "<person>": { "x", "y", "layer", "scale", "flip" } }`; `scale` 0.2 to 3 and `flip` are optional and default to 1 and false, so a close interior can draw its people larger). A variant may replace `sprites`, `fx`, `ambience`, `grade` and
   `hotspots`. Without art the stage is not clickable and the chips are the way in.
 - Cues: the effect `{ "cue": { "kind": "music" | "sfx" | "sprite" | "fx" | "grade", "id": … } }` in any `do` list changes
   the presentation from then on; `"id": "none"` clears it (for `sfx` nothing is kept, it plays once). Cues stay in
@@ -309,6 +309,7 @@ costs the effect, not the game: run the linter.
 - `assets/aura-saga/stories/<story>/art-spec.json` is the single source of art: every prompt and every processing
   parameter (pictures 1600x900, sheets as a grid with `cellH`, `refH` and clips). The builder writes `art/`, `atlas.json`,
   `provenance.json` and the shelf entry's `art` list and `atlas` flag; never edit those by hand.
+  The optional top-level `pictureQuality` (integer 40..95, default 80) sets the WebP quality of pictures (sheets stay lossless-ish); lower it for a story that would break the 18 MiB budget.
 - Builder (Python 3.13 with Pillow), with `CODEX` set to the Codex binary (else `codex` on `PATH`):
   `py -3.13 scripts/build-aura-saga-art.py gen <story> [ids] [--force [ids]]` (one image per Codex call, four at a time,
   reuses raws that exist), `... build <story>` (crop, scale, clean alpha, encode WebP, check everything before writing),
```

- [ ] **Step 13: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 420 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 14: Commit**

Run the graph checks of section 0 first (`impact` before an existing function is edited, `detect_changes` with `scope: "all"` before this commit). `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-flow.mjs scripts/test-aura-saga-scene.mjs ui/js/desktop/apps/aura-saga/scene.js scripts/build-aura-saga-art.py assets/aura-saga/stories/fantasy/art-spec.json ui/3d/aura-saga/v1/shelf.json ui/3d/aura-saga/v1/fantasy/people.json ui/3d/aura-saga/v1/fantasy/places.json ui/3d/aura-saga/v1/fantasy/art/ package.json assets/aura-saga/AGENTS.md
git diff --cached --name-only
git commit -m 'feat(aura-saga): "Das siebte Jahr" art, shelf entry and placement, per-story picture quality, per-place scale (P5)' -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-aura-saga-ai.mjs scripts/test-aura-saga-assets.mjs scripts/test-aura-saga-flow.mjs scripts/test-aura-saga-scene.mjs ui/js/desktop/apps/aura-saga/scene.js scripts/build-aura-saga-art.py assets/aura-saga/stories/fantasy/art-spec.json ui/3d/aura-saga/v1/shelf.json ui/3d/aura-saga/v1/fantasy/people.json ui/3d/aura-saga/v1/fantasy/places.json ui/3d/aura-saga/v1/fantasy/art/ package.json assets/aura-saga/AGENTS.md
```
