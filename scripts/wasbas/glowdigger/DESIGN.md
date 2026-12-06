# GLOWDIGGER - design

An original single-screen platform game for the ZX Spectrum 48K, in Z80 machine code, no ROM. Hero **Pip**, a small
lamp robot, collects every glow crystal in a cavern; then the lift door opens. Pip's **battery** drains steadily
(`BATT` bar); at zero Pip loses a life. Left-over battery turns into score at the lift. Nothing is taken from any
existing game: name, hero, caverns, art, font and tune are original.

## Controls

Left O / 5 / Kempston left / PC left arrow; right P / 8 / Kempston right; jump SPACE, Z X C V, Up, Kempston fire.
H pause, M music on/off, title: SPACE / ENTER / fire starts. F2 restarts the demo.

## Physics (identical in `tools/physics.mjs` and `asm/player.asm`)

- Hitbox x+1..x+6, y..y+15; walking 2 px per frame; **full air control** (Pip can steer freely in the air).
- Jump = table `JTAB` of per-frame vertical steps (28 px high, 32 frames). Releasing jump early (before index 5)
  cuts the jump. Terminal fall speed 6 px/frame. A spring launches at once when Pip stands on it (36 px).
- Conveyors push 2 px on every even frame while Pip stands on them. Crumbling floors advance one stage every 9
  frames while stood on (3 stages, then gone). One-way ledges are solid from above only.
- Hazards use per-tile zones (spikes rows 3-7, wire 2-5, stalactite 0-4) for fair hitboxes.
- `tools/reach.mjs` breadth-first-searches Pip's state space to prove every crystal and the lift reachable.

## Tiles (flags SOLID 1, ONEWAY 2, HAZ 4, COLLECT 8, CONV 16, CRUMBLE 32, BACKDROP 64, SPRING 128)

rock, floor, crumble x3, conveyor left/right (4 animation frames each), spikes, live wire, stalactite, crystal
(pulses via attribute cycling), one-way ledge, spring, lift closed/open (2x2 tiles), switch, door, 7 decorations.
Tile map 32x21, run-length encoded per cavern.

## Guardians

Crawler (16x16, horizontal patrol), Drifter / jellyfish (8x16, vertical patrol), burst (death effect), spark (8x8,
rail patrol, fast flicker), drip (8x8; hangs, falls when Pip is below within 12 px, rests 70 frames), steam vent (8x16;
idle, warning, burning phases from lo/hi/spd; harmless unless burning). Records are 10 bytes: kind, x, y, dir, lo, hi,
speed, ink1, ink2, extra (initial phase / cooldown). KINDTAB flags: 1 no mirror, 2 vertical, 4 drip, 8 vent, 16 fast flicker.

## Caverns

1 FIRST LIGHT, 2 THE LONG BELT, 3 SPRINGWELL, 4 THE SAGGING STAIR, 5 SPARK ALLEY, 6 THE LEVER ROOM, 7 DRIP HALL,
8 STEAM WORKS, 9 WIRE WALK, 10 THE RELAY, 11 THE GAUNTLET, 12 HEART OF THE MINE. Switch tile: touching it turns it on and
removes every door tile (OpenDoors); reach.mjs models this. After 12 comes the ending (scenery index 13, fireworks, SPACE
starts a faster round: V_SPEED+1 lowers the battery drain interval and patrol spd, +1 life up to 5). High score V_HI is
never reset and is raised live.

1 FIRST LIGHT (tutorial staircase, one crawler), 2 THE LONG BELT (conveyors, crumbling ledge, spikes, drifter),
3 SPRINGWELL (springs, drifter, crawler).

## Sound

Beeper, one pitch per machine frame: each frame is a burst of 4 toggles with half period `13*(N1+N2)+40` T-states
(N1/N2 from `NOTETAB`, n=1 is C4). Music events (n1, n2, frames); n2 alternates per frame for a pseudo chord. Tunes:
"Lamp Hop" (A minor game loop) and the title tune. Effects: jump, spring, crystal, crumble, lift, death, game over.

## Graphics

Sprites are 8-wide halves, pre-shifted at boot (mirror x shift 0/2/4/6). Entities erase by restoring cells from a
shadow copy of the screen (screen + $A000) and redraw; the screen is rendered at frame end by the emulator, so no
double buffering. Attributes only change for BACKDROP tiles, so there is no colour clash on platforms. Logo is 3x
scaled font with a dithered shadow and a white sweep.

## Memory map

| Range | Use |
|---|---|
| $4000-$5AFF | screen |
| $5B00-$5BFF | variables (`VARS`) |
| $5C00-$5E9F | tile map 32x21 |
| $5EA0-$5EBF | attribute table per tile id |
| $5EC0-$5F3F | entities (8 x 16) |
| $5F40-$5FFF | crystal list, conveyor list |
| $6000-$9A20 | code + data (14880 bytes) |
| $A000-$D3FF | pre-shifted sprites |
| $DE00-$DEBF | dirty-draw tables (LASTD, DT, DBOX) |
| $E000-$FAFF | shadow screen (screen + $A000) |
| $FDFD / $FE00 | stack top / IM2 table (257 x $FD), `JP Isr` at $FDFD |

## Drawing

Dirty rectangles (asm/draw.asm): a guardian is erased and redrawn only when its x, y or look changed, on redraw
(V_REDRAW) or when Pip overlaps it; Pip is always redrawn. Erase all dirty entities first, then draw guardians, then Pip.
Particles (asm/particles.asm): 12 chunky 4x4 dots, restored from the shadow each frame. Conveyor animation updates a
quarter of the cells per frame. The title is shown before BuildSprites runs.

## Tools

`tools/z80asm.mjs` (3-pass assembler, 89-case test), `build.mjs` (data generation), `mkbas.mjs` (binary to .bas),
`make.mjs` (full pipeline), `mkdbg.mjs` (T-state and state tracer), `run.mjs` (headless runner with PNG), `reach.mjs`.
