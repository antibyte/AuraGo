# Synth Studio hardware sprites

Own work: every sprite in `ui/img/synth-studio/{graphite,walnut,silver}/` is modelled and rendered by the
scripts in this folder (Blender, Cycles). No third-party meshes, textures, photos or HDRIs are used.

## Render

```sh
BLENDER="/path/to/blender" KIT_WORK=/some/scratch/folder assets/synth-studio-kit/run.sh graphite   # or walnut, silver
```

Requirements: Blender 5.x (used: 5.3), Python 3 with NumPy and Pillow. The GPU is used when Cycles finds a
oneAPI device; `KIT_CPU=1` forces the CPU, `KIT_SAMPLES` changes the sample count (default 128).
Raw renders go to `$KIT_WORK/raw/<look>/` (default: the system temp folder) and are not committed.
`python pack.py <finish>` alone rebuilds the webp files from existing raw renders.

| File | Content |
| --- | --- |
| `render.py` | scene, lights (one softbox from the top), materials and geometry of every part |
| `spec.py` | knurl period and frame count, canvas sizes, pointer geometry |
| `pack.py` | shadows, finishing, pointer sprites, plate texture, webp packing |
| `run.sh` | renders one finish with three Blender processes and packs it |

## Sizes (CSS px; the files are 2x)

| Sprite | Canvas | Note |
| --- | --- | --- |
| knob-s / m / l | 48 / 68 / 136 | body 30 / 44 / 92 px, one horizontal strip of frames |
| knob-*-ptr | as the knob | 12 o'clock, rotated by CSS |
| fader-v, fader-h | 46 x 66, 36 x 44 | caps |
| key-up / down / lit | 80 x 52 | used as 9-slice (`border-image ... 44 fill`) |
| pad-up / lit | 120 x 120 | 9-slice (`60 fill`) |
| wkey, bkey (up / down) | 40 x 120, 35 x 88 | piano keys; the black key itself is 23 x 76, the rest is shadow |
| screw | 80 x 16 | five rotations |
| plate | 512 px tile | drawn at 176 px |
| cheek (walnut) | 28 x 804 | wooden side panel |

## Frame math

A knob strip covers exactly one period of the knurl (360 degrees / teeth), so the lit body looks correct at
every angle while the light stays put. `synth-studio-controls.js` holds the same numbers in `KIT`:

| Finish | s | m | l |
| --- | --- | --- | --- |
| graphite | 8 frames / 16.364 deg | 8 / 10 | 8 / 6 |
| walnut | 8 / 24 | 8 / 18 | 8 / 15 |
| silver | 8 / 13.846 | 8 / 10 | 8 / 6 |

`frame = floor(((angle mod period) + period) mod period / period * frames)`, with the angle of the pointer
(-135 to 135 degrees, 0 = 12 o'clock). Change `PERIODS` in `spec.py` and `KIT` in the controls together.
