# Beyond Art and Sound — Child DOX Contract

## Purpose

Original artwork and sound for the Beyond Desktop app. Pictures in `ui/img/beyond/` are generated with Codex ImageGen, the Codex CLI or Nano Banana from a prompt in this directory and imported by `scripts/build_beyond_art.py`. Never copy artwork from a third-party game or asset pack.

## Ownership

- `sound.json` records the ElevenLabs prompts, models, source hashes, edits and shipped hashes of the four scores, surf loop and ten one-shots in `ui/img/beyond/sound/`. Keep the separate CC0 recording inventory in that folder's `provenance.json`. Playback and mixing belong to `ui/js/desktop/apps/beyond/scene-sound.md`.
- `art/prompts/*.txt`: the prompt of each sheet, one file per sheet id. The import refuses a sheet without its prompt, so the prompt in the repository is the one that produced the committed picture.
- `art/catalog.json`: the imported sheets with grid, cell size, encoder quality, the prompt, the tool and the SHA-256 of the raw source.
- `scripts/build_beyond_art.py`: the base pack import, the atlas and provenance writer and the checker. It owns `SPECS` (grid, cell, mode, alpha ramp, WebP quality, byte cap) and `SHEETS` (the order of the catalog).
- `scripts/beyond_scenes.py` owns the separate Incognito, Oracle, Stuhlkreis and programme packs. `art/scenes.json` records prompts, references, source and encoded hashes, byte sizes and grids. The four-number rectangles in `ui/img/beyond/scenes/atlas.json` index each WebP from its top left. `cinema.js` decodes only the requested scenario. Previews comprise `robinson-bg.webp`, `posters.webp` and `studio-poster.webp`.
- `studio` and `studio-table` frame the four armchairs. The three 2×2 `guests-*` sheets use the project portraits in `internal/beyond/personas.go` order. Generate each matching `speaking-*` sheet from its seated reference, preserving feet, chairs, scale and orientation. Keep `studio.js` aligned by persona ID.
- `python scripts/build_beyond_art.py --scenes <rawdir>` imports the twenty same-named PNGs together. `--check` verifies both catalogues, alpha and frames, exact sheet sets and byte limits of 10 MiB for Incognito, 12 MiB for Oracle, 4 MiB for Stuhlkreis and 512 KiB for previews. The 1.5 MB base pack limit remains independent.
- `ui/img/beyond/*.webp`, `atlas.json`, `provenance.json`: the shipped pack; `atlas.json` carries the frame rectangles the renderer draws.
- The renderer (`ui/js/desktop/apps/beyond/art.js`, `robinson-terrain.js`, `robinson-render.js`) reads the atlas; it never loads a raw sheet.

## Local Contracts

- Supply audio as local Ogg Vorbis. Keep the 48 kHz stereo music loops aligned to whole bars and crossfade the wrap. Check levels, onsets and tails after encoding. Keep raw generations and credentials outside tracked assets. Runtime playback uses no provider service.
- Sheet ids and their order are fixed: `agent`, `agent-actions`, `objects`, `crafted`, `salvage`, `wreck`, `fire`, `builds`, `camp`, `deco`, `terrain`, `spray`, `coast-beach`, `coast-rocks`, `coast-shallows`, `death`, `corpse`, `blood`, `logo`, `icon`, `stuhkreis-bg`, `robinson-bg`. Adding a sheet means extending `SHEETS` and `SPECS`, the frame tables of `art.js` and the `want` list of `TestBeyondSpriteTables`, and re-running the import.
- The grid of a sheet is part of its contract: `salvage` holds the eight things of the wreck (4×2), `wreck` the wreck, the shark and its fin (3×1), `builds` the four basic structures (2×2), `terrain` the nine grounds of the island (3×3: deep water, shallow water, sand, grass, jungle, rock, cliff, spring, mountain), `spray` the six frames of the foam that breaks on the shore (3×2), `coast-beach`, `coast-rocks` and `coast-shallows` each hold six curved shoreline strips (3×2: sandy shore edges, rocky ledges/cliff bases, turquoise shoal & foam ribbons), `death` the four frames of the collapse (2×2), `corpse` the eight bodies of the dead castaway, one for every cause of death (4×2: cold, sharks, fire, poison, hunger, thirst, heat, rum) and `blood` the four frames of the blood that spreads where he fell (2×2: a small pool, a wider one, the widest with a bright edge, the same wide pool dried up). A new sprite in one of them needs a new grid and a regenerated sheet, not a stretched cell.
- The `camp` sheet (3×2) supplies the map and workshop in this order: fish trap, garden, solar still, hammock, fruit ration, fish stew. `robinson-bg` is a single opaque panorama for the idle island view.
- A sheet that shows the castaway himself is a variation of the `agent` sheet and is generated with it as a reference image; the reference is passed to the Codex CLI with `-i`, the instruction goes in through stdin. The bodies of `corpse` have an order of their own (cold, sharks, fire, poison, hunger, thirst, heat, rum) and `art.js` maps every cause of death to its body by name, so a new cause needs its own cell and its own entry in that table.
- The import finds the grid itself: a transparent sheet is split at the empty gutters between its sprites, every cell is cropped to its content and scaled into the target cell. A sheet that breaks its contract — no real transparency, the wrong number of sprites, an empty cell, a size over its byte cap — fails the import so that it can be regenerated with an adjusted prompt. A failed import never writes a half-finished pack.
- Raw PNGs stay outside the repository (`tmp/`). Only the WebP pack, the catalog, the prompts, the atlas and the provenance are committed.
- Total budget: 1.5 MB for all `ui/img/beyond/*.webp`; each sheet has its own cap and the encoder steps its quality down to the sheet's floor to reach it.
- Modes: `sheet` (one shared scale, bottom-centre anchored — walk cycles and flames stay stable), `cell` (every sprite fills its own cell), `opaque` (tile grid resized as a whole), `logo`, `icon`, `still`.
- `atlas.json` frames are `[x, y, w, h, ox, oy]` in sheet pixels; opaque sheets have one full-cell frame per cell.
- The provenance records tool, note, prompt and both SHA-256 sums for every file; it is written by `--write` together with the atlas.

## Work Guidance

- Keep raw sheets and any generation metadata in `tmp/`. Pass `--tool "Codex ImageGen"` for direct ImageGen assets. The default records the Codex CLI.

  ```
  py -3.13 scripts/build_beyond_art.py --import <rawdir> assets/beyond/art/prompts [ids...] [--tool "Nano Banana image generation"]
  py -3.13 scripts/build_beyond_art.py --write
  py -3.13 scripts/build_beyond_art.py --check
  ```

- A sheet that is a variation of another one is generated with the picture of the other as a reference: `codex exec -i <reference.png>` takes the image, the instruction goes in through stdin because the option of the image swallows what follows it. The reference is a PNG; a WebP is not accepted by the CLI.

- A sprite that a generator drew with a background instead of transparency fails the import; regenerate with a stronger transparency prompt rather than loosening `MIN_TRANSPARENT`.
- A sheet whose grid is wrong fails with the number of bands it found; adjust the prompt (spacing, count) and regenerate.
- After changing a sheet, rebuild the UI bundles and run the browser test; the renderer verifies every sheet and frame.

## Verification

- `go test ./ui -run TestBeyondSoundAssets -count=1` checks asset names, counts, sizes and hashes. Decode the shipped audio and check the mix with the Beyond browser tests.
- `py -3.13 scripts/build_beyond_art.py --check` — catalog order, file set, grid sizes, frame counts, byte caps and the total budget.
- `go test ./ui -run 'TestBeyond' -count=1` — the registration test checks the shipped sheets and the atlas.
- `AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run 'TestDesktopBeyond.*Browser' -count=1` — loads every sheet and draws a frame of each.

## Child DOX Index

| Area | Guide |
| --- | --- |
| Experiment logic and run store | `internal/beyond/AGENTS.md` |
| Desktop app modules and renderer | `ui/js/desktop/apps/beyond/AGENTS.md` |
| Repository scripts | `scripts/AGENTS.md` |
