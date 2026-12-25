# Eisenflut: a complete 3D action game as WasBas gallery demo 61

Status: concept approved by the owner on 2026-12-25 (question "Eisenflut (Recommended)").

## Goal

A complete game with AAA ambitions, written only in WasBas, that shows what the compiler can do. It must impress a
person who has never heard of WasBas within ten seconds, and it must be fun for the length of its campaign.

Promised to the owner: third-person hover tank; wide eroded landscapes (desert, ice, volcano) computed on all CPU cores
at the start; thousands of drones, each steered on its own; walking machines whose legs adapt to the ground (inverse
kinematics); craters that deform the land for good; six missions with a house-high colossus as the last boss; music that
reacts to the battle; a key that shows units, cores and milliseconds per system; every model made in code; title screen,
campaign with bosses, upgrades, saved game, options, gamepad, music, German and English texts.

The demo has **no asset files**: models, textures, music and sounds all come from the program.

## Story and tone

2147. The orbital foundry MUTTER fell out of the sky and builds machines without end: the iron flood ("Eisenflut").
You drive HABICHT, the last hover tank of the northern defence. The on-board intelligence VERA talks to you by radio:
dry, precise, loyal, with a little humour. Short sentences. German uses "Du".

| # | Biome | Title (de / en) | Task | Boss |
| --- | --- | --- | --- | --- |
| 1 | Desert, morning | Erstkontakt / First Contact | learn to drive and shoot, destroy 3 relays | guard walker |
| 2 | Desert, dusk, sandstorm | Karawane / Caravan | stop 6 walkers before they reach the outpost | Scorpion |
| 3 | Ice, clear day | Kaltes Herz / Cold Heart | destroy 4 shield generators under fire | two guard walkers |
| 4 | Ice, polar night, aurora | Nordlicht / Northern Lights | hold the reactor for 150 s | Swarm Queen |
| 5 | Volcano, dusk | Schmiede / The Forge | destroy 4 foundries that keep building walkers | Scorpion and guards |
| 6 | Volcano, night, storm | Koloss / Colossus | reach and bring down the colossus | Colossus, three phases |

One mission lasts four to six minutes. Difficulty: easy, normal, hard.

## Play

- Aim: the crosshair is the mouse pointer. The tank turns towards it, faster the further it is from the middle (small
  dead zone), and the camera pitches with it. Gamepad: the right stick moves the crosshair.
- Drive: WASD or left stick; Shift / LB boost (energy); Space / A hop. Arrow keys steer the crosshair for keyboards only.
- Gun (left button, Ctrl, RT): fast tracers whose rounds burst near drones; heats up.
- Rail cannon (right button, E, LT): instant beam, large explosion, crater; 1.6 s reload.
- Missiles (middle button, Q, RB): hold to lock up to 16 targets, release to fire; 8 s reload.
- Nova (F, Y): charged by kills; a shock wave destroys every drone within 110 m and staggers walkers.
- Shield recovers after 4 s without a hit; hull does not, except through repair pickups of destroyed walkers.
- Metal (score currency) buys upgrades between missions: hull, shield, gun, cannon, missiles, engine, three levels each.
- Tab opens the engine room: live bars per system, units, cores, triangles, SIMD; in it, C toggles one core / all
  cores and N doubles the swarm, so the effect of the compiler's threads can be seen.
- Esc pauses. M mutes the music.

## Architecture

Modules (each at most 300 lines, no import cycles), from the bottom to the top:

`state` constants and shared variables · `maths` random numbers, own sine, noise, projection, targets · `kit` mesh
blocks and generated textures · `terrain` (+ `erode`) land, erosion, chunks, craters · `scene` (+ `props`) sky, light,
scenery, weather · `sfx`, `music` sound · `fx` explosions, smoke, beams · `shots` enemy projectiles · `swarm` drones ·
`structs` buildings and the queen · `walkers` (+ `legs`, `boss`) machines · `arms` weapons · `tank` player and camera ·
`texts` both languages · `hud` · `mission` scripts · `menu` title, campaign, workshop, options, results · `engine` the
engine room · `main` the loop. The stub modules that compile against each other are the binding interface.

Coupling runs through `state`: a target table that owners fill and weapons damage, a damage queue for the tank, a request
queue for new walkers, a heat value for the music.

### Techniques

- Changing geometry (swarm, beams, smoke, debris, cratered chunks) is rebuilt with `CreateMesh`; 8,000 drones with five
  vertices each were measured at about 1.5 ms per frame on an idle desktop.
- The glow of batched meshes comes from an emissive texture whose UVs select palette columns, so one mesh carries many
  glow colours.
- Smoke: images know only opaque and transparent pixels, so puffs use random dithering, low `EntityAlpha` and many
  overlapping layers.
- Erosion runs block by block in `Parallel For`: every block simulates its drops on a copy with a margin; the blocks are
  blended with weights.
- Boids: a spatial hash is built once per frame; `Parallel For` steers the drones.
- Two-bone inverse kinematics per leg, feet planted on the height field, steps triggered by distance.

### Deterministic runs

Gallery demos need a golden log. Holding F9 in the first frame starts the tiny world (`tiny`): a 64-cell landscape, 64
drones, few drops of water. No `Rnd`, no host sine in values that reach the log, no dependence on the clock or on
`CpuCount()` except in displayed text, which shows `--` in the tiny world.

## Limits

- Compilation must stay below the compiler's 5 s limit with a margin: at most about 5,500 lines and 3 s of processor
  time in the Release profile on the development PC (the largest demo before, `pico8`, needs 2.7 s).
- Frame work at quality "high" on the development PC while it is idle: at most 8 ms of program time.
- No compiler errors or warnings; at most 120 million interpreter steps for the golden run.

## Checks

`examples_test.go` (golden output on both interpreters, chaos scheduling, three profiles), `npm run test:wasbas`, the
WasBas app registration tests, and full-size screenshots of every mission, menu and boss from the real runner with the
real graphics processor. The owner's look, listening and play test stays open until they have done it.
