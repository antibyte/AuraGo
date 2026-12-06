# Glowdigger - Z80 sources and build tools

Glowdigger is an original ZX Spectrum 48K platform game written in hand-made Z80
machine code: Pip, a small lamp robot, climbs through 12 caverns, collects every glow
crystal and rides the lift before the battery runs out. It is gallery demo 18 of WasBas
(`internal/wasbas/examples/glowdigger/`) and runs on the Spectrum emulator written in
WasBas (the 11 emulator modules there are byte-identical copies of `zxspectrum/`; a Go test
guards that). The game uses no ROM.

Originality: this is an original game. Its graphics, caverns, music, sound effects and
code were made for this project; nothing is taken from any existing title.

## Layout

- `asm/` - the Z80 sources (`game.asm` includes the others). `data.inc`, `tables.inc` and
  `config.inc` are generated and not committed.
- `tools/` - the build pipeline (Node, no dependencies):
  `z80asm.mjs` (assembler) and `z80asm.test.mjs`, `build.mjs` (writes `data.inc` and
  `tables.inc` from `art`, `font`, `tiles`, `caverns`, `music`), `physics.mjs` and `reach.mjs`
  (cavern solvability check), `mkbas.mjs` (binary to hex modules), `make.mjs` (pipeline).
- `DESIGN.md` - design of the game.
- Output: `internal/wasbas/examples/glowdigger/gamebin.bas`, the binary as hex text.

## Rebuild and check

```
node scripts/wasbas/glowdigger/tools/make.mjs            # regenerate gamebin.bas
node scripts/wasbas/glowdigger/tools/make.mjs --check    # regenerate in a temp dir, exit 1 on a difference
node scripts/wasbas/glowdigger/tools/z80asm.test.mjs     # assembler test
node scripts/wasbas/glowdigger/tools/reach.mjs           # all 12 caverns are solvable
```

All intermediates (`config.inc`, `data.inc`, `tables.inc`, `game.bin`, `game.sym`) are written to a
temp directory. The gallery test (`go test ./internal/wasbas/examples`) compiles and runs the demo.

## Memory map and numbers

- Binary: 14880 bytes at $6000-$9A20 (within a 16 KB goal). No RAM below $5B00 is used.
- Pre-shifted sprites $A000-$D400, work RAM $DE00-$DEBF.
- Release wasm 107277 B, ide wasm 156572 B.
- Headless, per displayed frame (600 frames): release 0.22 ms, ide 0.32 ms.
- T-states per machine frame (budget 69 888): play state max 65 639 (cavern 12), average 30 k-47 k per
  cavern, no overruns during play in all 12 caverns. The 84-frame death effect can exceed the budget
  (max 69.9 k, up to about 26 frames per death); the game runs in slight slow motion there.
- Assembler test 89/89; `reach.mjs` OK for all 12 caverns (6, 10 and 12 fail without the switch).

## Headless play-through (caverns 1-2 to cavern 3)

Key events as `KEY@frame[:hold]` (0-based displayed frames, headless pacing of 5 machine frames per
6 displayed). Cavern 3 (SPRINGWELL) is reached at about frame 1493 with 3 lives:

```
SPACE@60 O@90 O@174 O@202:68 O@335:82 O@438:5 P@92:82 P@176:26 P@272:63 P@417:21 P@443:79 SPACE@90:5 SPACE@129:4 SPACE@162 SPACE@216:4 SPACE@258:6 SPACE@268:5 SPACE@311:5 SPACE@345:4 SPACE@388:5 SPACE@425:4 O@798:6 O@845:7 O@873:3 O@923:8 O@933:8 O@958:3 O@963:20 O@1026:114 O@1181 O@1190:9 P@804:41 P@854:17 P@878:45 P@942:12 P@956:2 P@983:43 P@1142:39 P@1182:6 P@1200:39 SPACE@839:2 SPACE@854:4 SPACE@873:4 SPACE@885 SPACE@897:3 SPACE@914 SPACE@932:4 SPACE@944:5 SPACE@958:6 SPACE@998:4 SPACE@1041:4 SPACE@1106 SPACE@1118:5 SPACE@1174:6 SPACE@1188:5 SPACE@1200:5
```

The script is timing-exact for this build; any rebuild that changes the frame parity (V_FRAME) needs
a new plan. The runner tools are not part of this folder.

## Known limits

- Death-effect frames can exceed the 69 888 T budget (slow motion for up to about 26 frames).
- The high score is kept only for the session (no save).
- Static guardians (drip, vent) are redrawn when Pip overlaps them; other overlaps are not special-cased.
- The ending needs SPACE (after 100 frames) to continue.
- At level start, Cls shows old attributes with a cleared bitmap for 1-2 frames.
- At boot the first 6 machine frames are black (title init); sprites are built right after the title appears.
