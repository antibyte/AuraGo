# Orbit desktop theme artwork

## Purpose
Own the computed pictures and models of the Orbit desktop theme: cloud map and flow map of the
gas giant, surface noise, space station, courier ship and ring ice.

## Ownership
- Authoring: this directory (`planet.mjs`, `mesh.mjs`, `models.mjs`, `pack.py`).
- Runtime payload: `ui/img/themes/orbit/` (`planet.webp`, `flow.webp`, `speck.webp`, `models.bin`, `models.json`).
- Consumer: `ui/js/desktop/theme-fx/orbit-{models,scene,shaders}.js`; behaviour and skin belong to `ui/AGENTS.md`.
- Check: `scripts/test-desktop-theme-orbit-assets.mjs` (part of `npm run check:desktop-themes`).

## Local Contracts
- Everything is original and computed: seeds only, no clock, no third-party picture, model or scan. MIT like the project.
- `planet.webp` covers half the globe (it repeats after 180 degrees) between the latitudes -0.99 and 1.27 rad.
  `planet.mjs`, `orbit-scene.js` (`LAT`) and `orbit-shaders.js` use the same numbers. At most 4096 px wide, so every
  WebGL2 device can load it.
- `flow.webp` holds the wind for the moving clouds and stays lossless.
- `models.bin` has 16 bytes per vertex (position, occlusion, normal, material, surface coordinates). `models.json` lists scale, counts and
  offsets per part and the named points (`hangar`, `hangarOut`, `mast`, `wingRed`, `wingGreen`, `keel`, `engines`).
  The material numbers in `models.mjs` match `orbit-shaders.js`.
- Parts are `rotor` (one of six equal sections of the habitat ring, drawn six times), `body`, `ship` and `ice0` to `ice3`.
  Budgets are in the asset check.
- Raw pictures and previews stay outside the repository.

## Work Guidance
- Change shapes and clouds here, never in the packed files. Keep large quiet surfaces next to dense detail: the station
  is about 400 px wide on a common screen.

## Verification
- Build commands: `README.md`.
- `node scripts/test-desktop-theme-orbit-assets.mjs`
- After visible changes: `TestDesktopOrbitPosterBrowser` and the gallery preview (`documentation/desktop-themes.md`).

## Child DOX Index
None.
