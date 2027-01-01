# Paper Theatre artwork

## Purpose

Rebuild the figures, the window acts, the paper parts and the symbols of the
Crazy desktop theme from sources in this folder.

## Ownership

- `art/`: engraved sheets on transparent ground. `s01`-`s14` hold the figures of
  the stage, `u01`-`u05` the large parts of the window acts and the shell.
- `build.py`: `atlas` cuts the figures into `ui/img/themes/paper-theatre/`
  (`atlas.webp`, `atlas.json`, `grain.webp`), `acts` writes the pictures around the
  windows, `ui` the frames, lips, teeth, curtain and cards.
- `icons/`: 13 generated symbol sheets and `prompts.json`.
  `scripts/build-paper-theatre-icons.py` turns them into `ui/img/paper-theatre/`.
- Stage, window acts and skin belong to `ui/AGENTS.md`; the theme is described in
  `documentation/desktop-themes.md` (section Crazy).

## Local Contracts

- Strictly flat: black and white steel engravings with a white cut edge, seen
  straight on. Colour comes from the printed backdrop, the shell and the flat inks
  of the symbols, never from a figure.
- Objects lie in a regular grid. `SHEETS` in `build.py` names each cell, its longest
  side in units of the 1600 x 900 stage, its pixels per unit and its anchor (turning
  point or foot).
- Figures with blank eyes carry their eye sockets in the atlas; the shader draws
  pupils and lids. A new face needs sockets, not painted pupils.
- `testPaperTheatre` fails when a figure reads a picture that the atlas lacks.
- Sizes and pins of the window acts are repeated in `PARTS` of
  `ui/js/desktop/theme-fx/paper-theatre-acts.js`; nine-slice sizes in
  `css/desktop-theme-crazy.css` follow `ui()`.
- All pictures are original and MIT. Prompts name no brands, games or people.
- New app symbols need a cell in a sheet and an entry in `SHEETS` of the icon
  script; missing symbols fall back to the logo of the app.

## Work Guidance

```bash
python assets/paper-theatre/build.py atlas acts ui       # stage, acts and shell
python scripts/build-paper-theatre-icons.py              # symbols
```

Both scripts need Python 3.10+ with Pillow, NumPy and SciPy. They are seeded and
use no network. After visible changes render both posters and the gallery preview
again (see `documentation/desktop-themes.md`).

## Verification

Run `python scripts/build-paper-theatre-icons.py --check`,
`node scripts/test-desktop-icon-resolver.mjs`, `node scripts/test-ui-regressions.mjs` and
`go test ./ui -run 'DesktopAdditionalIcon|DesktopTheme'`.

After changing a colour of the theme also run
`go test ./ui -run 'CodeStudio(Tokens|Color)|EasyDragCategoryColour|DesktopAppMaterials'`: the page is
darker than white, so inks that other light themes use can miss 4.5:1 here.

## Child DOX Index

None.
