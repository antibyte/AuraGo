# Night Sketchbook artwork

## Purpose

Rebuild the drawings, the paper parts and the symbols of the Electronic Dreams
desktop theme from sources in this folder.

## Ownership

- `art/`: 14 drawn sheets on transparent ground, one per group of parts.
- `build.py`: `atlas` cuts the sheets into `ui/img/themes/night-sketchbook/`
  (`atlas.webp`, `atlas.json`); `ui` computes the grain, the window frames, the
  notes, the tape, the wire binding and the wooden ruler in its `ui/` folder.
- `icons/`: 13 generated symbol sheets and `prompts.json`.
  `scripts/build-night-sketchbook-icons.py` turns them into `ui/img/night-sketchbook/`.
- Drawing board, pencil work and skin belong to `ui/AGENTS.md`; the theme is
  described in `documentation/desktop-themes.md` (section Electronic Dreams).

## Local Contracts

- Strictly flat: ink outlines, hatching and gouache seen straight on. No
  perspective, no rendered light, no glow inside a drawing; the scene adds light.
- One palette for everything: cream, warm gold, coral red, blues, deep indigo and
  a little sage green. The hexadecimal values are in `icons/prompts.json`.
- Objects lie in a regular grid. `SHEETS` in `build.py` names each cell, its
  longest side in units of the 1600 x 900 board and its anchor (turning point or
  foot). Frames of one figure share one scale (`FIGURES`).
- Sprite names are read by `night-sketchbook-creatures.js` and `-machine.js`;
  `testNightSketchbook` fails when one is missing.
- Nine-slice sizes in `css/desktop-theme-electronic-dreams.css` follow `ui()`.
  The ruler has 96 px per 2.54 cm.
- All pictures are original and MIT. Prompts name no brands, games or people.
- New app symbols need a cell in a sheet and an entry in `SHEETS` of the icon
  script; missing symbols fall back to the logo of the app.

## Work Guidance

```bash
python assets/night-sketchbook/build.py atlas            # sprite sheet
python assets/night-sketchbook/build.py ui               # paper, frames and ruler
python scripts/build-night-sketchbook-icons.py           # symbols
```

Both scripts need Python 3.10+ with Pillow, NumPy and SciPy. They are seeded and
use no network. After visible changes render both posters without words and the
gallery preview again (see `documentation/desktop-themes.md`).

## Verification

Run `python scripts/build-night-sketchbook-icons.py --check`,
`node scripts/test-desktop-icon-resolver.mjs`, `node scripts/test-ui-regressions.mjs` and
`go test ./ui -run 'DesktopAdditionalIcon|DesktopTheme'`.

After changing a colour of the theme also run
`go test ./ui -run 'CodeStudio(Tokens|Color)|EasyDragCategoryColour|DesktopAppMaterials'`: the page is
darker than white, so inks that other light themes use can miss 4.5:1 here.

## Child DOX Index

None.
