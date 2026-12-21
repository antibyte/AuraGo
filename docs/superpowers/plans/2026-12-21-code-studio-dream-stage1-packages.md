# Stage 1: package split decided by the main session

`plans/stage1-surface.md` stays valid. Its package B is split in three, and these points change:

| Package | Owns | Needs |
|---|---|---|
| A  Title bar slot | as planned | - |
| B1 Split | mechanical move of functions into the files of plan section 4.1, CSS split by region (4.2), bundle list, `module-loader.js`; no change of behaviour or look | - |
| B2 Foundation modules | new files `extensions.js`, `icons.js`, `layout-model.js`, `overlays.js`, `theme-tokens.js`, `run-entries.js`, new `ui/css/code-studio-base.css` (tokens, shared classes, overlays); CodeMirror entry, exports and vendor bundle, `package.json`, licence list | - |
| B3 Wiring | `layout.js`, `deck.js`, state v2 and migration, registration of all views, status items, commands, emit points | A, B1, B2 |

- Tokens, shared classes and overlay styles live in the new `ui/css/code-studio-base.css` (loaded first), not in `code-studio.css`.
- The vendor bundle is rebuilt once and contains the exports of stage 1 **and** of `plans/stage2-editor-git.md` section 2.1,
  including `@codemirror/merge` 6.13.0 (exact version, MIT).
- Strings: every package writes English and German to `i18n/<package>.json`. One package translates all of them at the end.
- "Debug" stays hidden until stage 5; phones get overlay docks. Both decisions of the plan are accepted.
- `TestDesktopAppMaterialsAdoptedByApps`: B1 adds the map `desktopAppMaterialsViaTokens` as the plan says, token file `code-studio-base.css`.
