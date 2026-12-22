# Aura Drift pictures

`pictures.json` holds the prompts and the SHA-256 pins of the raw pictures: eight driver portraits plus the
race marshal, one angry face per driver, 27 weapon icons and eight mascots for the roadside ads.

Build the pack `ui/3d/aura-drift/pictures-v1/` with

```
python scripts/build-aura-drift-pictures.py --raw DIR
python scripts/build-aura-drift-pictures.py --check
```

`DIR` holds the raw 1024 px RGBA PNGs, one per name in `pictures.json` (`viktor.png`, `viktor-mad.png`,
`rocket.png`, `wurstwerk.png` ...). They are not in the repository. A raw picture whose SHA-256 differs from its
pin stops the build; delete the pin first when a picture is replaced on purpose.

- Portraits: `driver-<id>.webp` and `driver-<id>-mad.webp`, 384 px, transparent, same framing for both moods.
- `weapons.webp`: 144 px cells, 7 per row, in the order of `manifest.json` (`weapons.ids`).
- `brands.webp`: 416 px cells, 4 per row, in the order of `brands.ids`.

Provenance and terms: `ui/3d/aura-drift/pictures-v1/NOTICE.txt`.
