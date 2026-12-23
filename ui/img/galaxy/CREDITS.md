# Galaxy assets

Pictures of the Galaxy chat theme. All runtime files are embedded and served locally. The scene is an artistic view of a
black hole: its bending of light follows the Schwarzschild solution, its colours and brightness are chosen for the picture.

| Files | Source | Preparation |
| --- | --- | --- |
| `spiral.webp` | Original AuraGo artwork, generated with OpenAI image generation. | Galaxy behind the black hole; the scene bends it live. |
| `clouds.webp` | Original AuraGo artwork, generated with OpenAI image generation. | Band of dust and faint starlight across the sky, lossless. |
| `poster-4k.webp`, `poster-2k.webp`, `poster-mobile.webp` | AuraGo renderer capture of the running scene. | 3840x2160, 2048x1152 and 1080x1920, WebP quality 86 to 88. |
| `control-symbols.svg` | Unmodified path geometry from [Lucide 0.468.0](https://github.com/lucide-icons/lucide/tree/0.468.0/icons). | SVG symbols with a shared 1.7px stroke. ISC license including Feather attribution in `LUCIDE-LICENSE.txt`. |
| `../chat-ui-icons/theme-galaxy.png` | Original AuraGo spiral icon. | Rendered with Canvas 2D at 128x128. |
| `../../3d/chat-galaxy/v1/galaxy-ship.glb` | Original AuraGo model, built by `assets/chat-galaxy/`. | Draco geometry, WebP textures. |

Stars, black hole, gas disk, exhaust and the welcome mark are drawn by code. `galaxy-interface.js` also carries a few
outlines from the same Lucide release.

## Generation prompts

`spiral.webp`: A single magnificent grand-design spiral galaxy, isolated on pure black, as a real space-telescope long exposure photograph. Complete object with all its arms inside the picture and generous pure black margins on every side, nothing cut off. Seen tilted by about 55 degrees, long axis running from lower left to upper right. Small brilliant warm golden core, two main arms that branch into many fine feathery filaments, intricate dark brown dust lanes, countless tiny resolved star clusters, blue-white young stars and a few small rose-coloured gas knots along the arms, extremely fine detail, delicate outer arms that fade smoothly into black. No foreground stars in the black margins, no text, no border, no lens flare, no painting look.

`clouds.webp`: Deep space background photograph, wide field, astrophotography of very high quality, very dark and restrained: a diagonal river of faint interstellar dust and unresolved starlight runs from the lower left to the upper right, with intricate dark dust lanes, fine wispy cirrus threads, deep teal and indigo gas and a few places of dim copper and dusty rose glow. More than half of the picture is almost black. Rich fine structure without any blur, dynamic range like a calibrated long exposure. Only extremely tiny faint stars, no bright stars, no diffraction spikes, no galaxy, no planet, no spacecraft, no text, no border, no vignette.

## Refresh

`galaxy-scene.js` and `prepaint-theme.js` append the build version to every picture. The CSS carries a `galaxy-N` revision
for the first selection of the theme; raise it whenever the still pictures change. Capture new stills from the running
scene with the interface hidden.
