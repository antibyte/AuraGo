# Aura Drift: landmarks, cocoon decor and the giant spider (2026-11-30)

User request: "erstelle mit dem codex und varco flow 10 neue dekorative modelle für die auradrift app. mindestens 5
davon große objekte für die kulisse gerne etwas besonders auffälliges und als highlight eine gigantische detailierte
und animierte spinne die über die fahrbahn läuft und den spieler ausbremst wenn er kollidiert. baue die objekte dann ein".
User approved 10 VARCO Generate3D runs (2000 points) and spider variant B.

**Outcome (same day):** the VARCO account ran out after seven meshes (1400 points; the three failed runs were not
billed). The user decided "lass die anderen modelle weg": `snowman`, `lucky_cat` and `cocoon_car` are dropped, so
glacier and metro get no landmark and there is no cocoon decor. The shipped set is the spider plus six landmarks.
Struck rows below are kept for the record; everything about cocoons in sections 2–5 no longer applies.
Review fixes changed two rules: the ghost gets the same spider physics as the recorded run (only events and tally
stay off), and the spider needs dry ground at both waiting spots, so Neon Harbour (sea along one road edge on the
whole track) has no spider; its highlight is the sea serpent.

**Play-test fix (same evening):** "die spinne ist schon über die straße hinweg gelaufen wenn man ankommt" — the
race-time cycle of section 3 was replaced by a trigger: the spider waits at a verge until the player (or, in the ghost's
own feature set, the ghost) approaches, then starts so it meets the player at a seeded offset within ±0.35 of the
half width, adapting its speed (4–16 m/s); `spider_cross` fires at the start; it re-arms once the player has passed.
The "pure function of race time" and "3 s before each walking phase" rules of section 3 no longer apply.

**Second play-test change (same evening):** "lasse die spinne so laufen das sie immer auf einer straßenhälfte mit
einem teil ihres körpers ist, auf der straße ein stück langlaufen dann umdrehen und auf der anderen straßenhälfte zurück
in einer schleife" — the trigger was replaced again: the spider walks a closed loop along the road at its spot (one
half at lateral +o for about 110 m, a U-turn across the middle, back at -o, U-turn), o = clamp(0.55 * halfWidth, 4,
halfWidth - 2), at 6 m/s as a pure function of race time (ghost identical by construction). The capsule now lies
along the road, the other half stays free. `spider_cross` is the approach warning, once per lap. Because the loop
never leaves the road, the dry-verge rule is gone and Neon Harbour has a spider again (all eight authored tracks).

## 1. Models (7 shipped, 3 dropped)

| id | role | biome / where | target size | runtime motion |
| --- | --- | --- | --- | --- |
| `spider` | rigged hazard (clips `walk`, `idle`, `rear`) | every track with a spider spot | leg span 20 m, 9.9 m tall, body 15.9 m long | skeletal |
| `cuckoo_clock` | landmark | alpine | 26 m tall | none |
| `longhorn_skull` | landmark | desert | 14 m tall, about 34 m wide | none |
| `sea_serpent` | landmark, stands in the harbour water | harbour | 16 m tall, about 40 m long | `bob` |
| `retro_rocket` | landmark | salt | 36 m tall | none |
| `giant_snail` | landmark | forest | 15 m tall, about 26 m long | `breathe` |
| `scrap_robot` | landmark | industry | 30 m tall | none |
| ~~`snowman`~~ | dropped (no VARCO points) | glacier | 24 m tall | none |
| ~~`lucky_cat`~~ | dropped (no VARCO points) | metro | 22 m tall | none |
| ~~`cocoon_car`~~ | dropped (no VARCO points) | near the spider's waiting spots | 4.6 m long | none |

Authoring: `assets/aura-drift/landmarks/` (roster `landmarks.json`, Blender `build.py`, spider rig `spider_rig.py`,
per model `<id>/reference.webp`, `reference-prompt.txt`, `generation.json`). Raw VARCO downloads stay local
(`C:\disposable\aura-drift-decor\varco\out`), their SHA-256 is recorded in `generation.json`.

## 2. Runtime pack contract: `ui/3d/aura-drift/landmarks-v1/`

Files: one GLB per model (`<id>.glb`), `manifest.json`, `NOTICE.txt` (not MIT; VARCO PRIVATE + Codex image terms).

GLB frame: glTF, Y up, metres at real size, origin at the ground centre of the footprint, the model's front looks
along +X. Landmarks and decor are static (one mesh, one material, WebP base colour). Node names: `landmark-<id>`,
`decor-cocoon_car`. The spider has an armature (root node `spider`), one skinned mesh, at most 4 influences per vertex,
three animations named exactly `walk` (in-place loop, walking toward +X), `idle` (loop), `rear` (one-shot threat:
front legs up, ends in the idle pose).

`manifest.json` (written by `build.py`, never by hand):

```json
{
  "version": 1,
  "generator": "assets/aura-drift/landmarks/build.py",
  "totalBytes": 0,
  "landmarks": {
    "cuckoo_clock": {"file": "cuckoo_clock.glb", "bytes": 0, "sha256": "", "triangles": 0, "biome": "alpine",
                     "height": 26.0, "radius": 8.0, "footprint": [12.0, 10.0], "water": false, "motion": "none"}
  },
  "decor": {
    "cocoon_car": {"file": "cocoon_car.glb", "bytes": 0, "sha256": "", "triangles": 0, "height": 1.8, "radius": 2.6,
                   "footprint": [4.6, 2.2]}
  },
  "spider": {"file": "spider.glb", "bytes": 0, "sha256": "", "triangles": 0, "joints": 0, "height": 7.0,
             "legSpan": 20.0, "bodyLength": 9.0, "bodyRadius": 3.0,
             "clips": {"walk": {"duration": 1.0, "speed": 3.0}, "idle": {"duration": 3.0}, "rear": {"duration": 1.6}}}
}
```

`footprint` = [x extent, z extent] in metres; `radius` = half the footprint diagonal; `water: true` only for the
serpent (its base is the waterline). `clips.walk.speed` = ground speed in m/s at timeScale 1.

Budgets (checked by `scripts/test-aura-drift-landmarks.mjs`): landmark ≤ 16 000 triangles and ≤ 1.3 MiB each, cocoon ≤
4 000 triangles and ≤ 0.4 MiB, spider ≤ 26 000 triangles and ≤ 2.2 MiB, pack ≤ 12 MiB.

## 3. Simulation (aura-drift-features.js)

- `AD.spiderSpot(track)` — pure, track-only (no seed): the middle of a straight window ≥ 240 m, at least 150 m from
  the start line, 200 m from every animal crossing spot, 150 m from ramps and 80 m from pads computed the same way, or
  `null` (no spider on that track). Every authored track must get a spot.
- In `AD.createFeatures`, when `rules.spider !== undefined ? rules.spider : rules.animals !== false`: one spider
  feature in `fs.spiders` (also in the buckets): `{id, type: 'spider', kind: 'spider', s, x, y, half, walk, wait,
  turn, period, phase, lateral, dir, psi, state, speed, hitAt: -99}`. `half = halfWidth + 13`, walking speed 6 m/s,
  `wait = 6`, `turn = 1.6`, `period = 2 * (walk + wait)`, `phase` from `fs.rng`.
- Pose = pure function of race time (like `poseAnimal`): walk across (+dir), wait at the far side while turning 180°
  over `turn` seconds, walk back, wait and turn. `state` is `walk`, `turn` or `idle`; `psi` is the body heading;
  `speed` the current ground speed (for the walk clip's timeScale).
- Warning: emit `spider_cross {x, y, feature}` 3 s before each walking phase.
- Collision `spiderStep`: capsule along `psi` (length `bodyLength`, radius `bodyRadius`, centred on x, y) vs. the car
  circle (`car.radius * 0.6`). No hit when `v.z >= 3.2` (jumped over) or within 1.6 s of this actor's last spider hit.
  Response: `AD.applyHit(race, actor, {by: -1, x, y, weapon: 'spider', speed: heavy ? 0.55 : 0.35, disable: 1.0,
  spin: ±1.2 (side of impact), push away from the spider, quiet: true})`, then move the car just outside the capsule,
  `actor.tally.spiderHits++` (init in aura-drift-race.js), `sp.hitAt = race.time`, emit `spider_hit {car, x, y,
  feature, heavy}`. Shield absorbs it (applyHit already does). Ghost: no events (AD.emit mutes), no tally.
- `AD.featureLaneBias`: the AI steers away from the spider's lateral position when it is within 20–90 m ahead and on
  or next to the road.
- `AD.validateFeatures`: spider position finite and ≥ 40 m from the line.

## 4. Rendering

- `ui/js/desktop/apps/aura-drift-landmarks.js` (pet-decor pattern, hooked next to `createPetDecor` in
  `aura-drift-render3d.js` buildTrack/disposeTrack/render/setQuality/stats):
  `AD.LANDMARKS` roster (biome → id, default height/radius/motion), `AD.landmarkPlacements(track)` (pure): one
  landmark at the end of the longest straight, a second one on tracks ≥ 2600 m at least 600 m further; offset beyond
  the road edge `halfWidth + radius + 15..45 m`; reject any spot closer than `radius + 14` m to ANY track sample, or
  overlapping furniture props / pet decor / cocoons; yaw so the front faces the approaching driver; ground = lowest
  terrain height under the footprint minus 0.4 m (raycast against the terrain group like pet decor); harbour serpent
  only where `AD.propSide(...) === 'water'`, base at `AD.HARBOUR_WATER_Y - 0.3`.
  `AD.cocoonPlacements(track)` (pure): 2–3 cocoons beside the spider's two waiting spots, beyond the corridor.
  Scatter must leave the landmark and cocoon footprints free (same mechanism pet decor uses).
  `AD.createLandmarks(T, scene, track, quality, ground)` loads `/3d/aura-drift/landmarks-v1/manifest.json` and the
  needed GLBs through `AD.assets.fetchBytes/fetchJson`; failure omits the model; `bob`/`breathe` motions pause with
  reduced motion; landmarks do not cast shadows; cocoons share one geometry (InstancedMesh or shared mesh).
  `stats()` → `{loaded, failed, total, placements}`.
- `ui/js/desktop/apps/aura-drift-spider.js`: `AD.createSpider(T, scene, track, quality, ground)` renders
  `race.features.spiders` (and the ghost never draws one): loads `spider.glb`, `T.cloneSkeleton`, AnimationMixer with
  the three clips; walk timeScale = `speed / clips.walk.speed`; during `turn` the walk clip at half speed; `rear`
  cross-fades in for 1.6 s after `hitAt`, idle otherwise; height follows the road surface on the road and the terrain
  beside it; procedural stand-in (body spheres + eight two-segment legs) until the GLB is ready or when it fails;
  casts a shadow when `quality.casters >= 1`; reduced motion freezes the mixer (position still moves).
  `stats()` → `{loaded, failed, standIn, clips, state, mixerTime}`.
- 2D fallback renderer (`aura-drift-render.js`): draw the spider as a top-down shape (two body ellipses, eight legs).
- HUD: `spider_cross` → the existing warning slot with a spider text (`hud.spider_ahead`); `spider_hit` → popup
  (`hud.spider_hit`) and a short red flash. Camera: `addShake` 0.75 on `spider_hit` for the hit car = player. FX: a
  dust/creature burst at the hit point. Results: `aura_drift.result.spider` line when `tally.spiderHits > 0`. New
  locale keys in all 16 desktop languages.
- Debug: `AuraDriftApp.debug.landmarks()`, `debug.spider()` (features + render stats) and
  `debug.warpToSpider(metresBefore)` (player on the track `metresBefore` before the spider spot, speed 0).
- Audio (separate work package): synth groups `spider.cross` (skitter + hiss, about 1.5 s) and `spider.hit` (heavy
  chitin thud + angry hiss, about 1.2 s), mapped in `aura-drift-audio.js` (`spider_cross` gain 0.8, `spider_hit`).

## 5. Tests and docs

- `scripts/test-aura-drift-landmarks.mjs`: pack contract (manifest vs. files, bytes, sha256, triangles, budgets,
  clip names, NOTICE, `generation.json` per model; `--sim-only` skips this part while the pack is being built),
  placements for all 8 tracks and a few daily seeds, spider spot on all 8 tracks, pure pose, collision slows the car,
  cooldown, jump-over, shield, `rules.spider === false`, ghost mute.
- `ui/desktop_aura_drift_test.go` module list + loader order; `TestDesktopAuraDriftLandmarksBrowser` (landmark
  loaded, spider GLB with 3 clips animating, a real collision brakes the player), sharded with the scenery/audio
  shard in `.github/workflows/security-gates.yml`; Quality matrix draw-call budgets stay green.
- Docs: `documentation/aura-drift.md`, `assets/aura-drift/landmarks/README.md` + `AGENTS.md` (force-add),
  `ui/3d/aura-drift/landmarks-v1/AGENTS.md` (force-add), child index entries in the parent AGENTS.md files.
