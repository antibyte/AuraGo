# Lollipop assets

Pictures and models of the Lollipop chat theme. All runtime files are embedded and served locally.

| Files | Source | Preparation |
| --- | --- | --- |
| `poster-4k.webp`, `poster-2k.webp`, `poster-mobile.webp` | AuraGo renderer capture of the running scene. | 3840x2160, 2048x1152 and 1080x1920, WebP quality 84 to 86. |
| `../../3d/chat-lollipop/v1/valley-*.webp`, `relief.bin`, `valley.json` | Original AuraGo scene, built and rendered by `assets/chat-lollipop/`. | Five layers in two sizes with their depth. |
| `../../3d/chat-lollipop/v1/gummy-bear.glb`, `biscuit-train.glb` | Original AuraGo models, built by `assets/chat-lollipop/`. | Draco geometry; the train has WebP textures. |
| `../../3d/chat-lollipop/v1/cloud.webp`, `puff.webp` | Original AuraGo artwork, generated with OpenAI image generation. | Cotton-candy clouds and steam with real transparency. |

Lollipops, chocolate, sprinkles and the welcome mark are drawn by code.

## Generation prompts

`cloud.webp`: Sprite sheet with fully transparent background (real alpha channel, no backdrop, no checkerboard, no shadow on the ground): six separate clouds made of real cotton candy, arranged in a loose grid of 3 columns and 2 rows with wide empty space between them, nothing touching another cloud or the picture edge. Photorealistic feature-film look: airy spun-sugar fibres, wispy torn edges with half transparent strands, soft inner glow. Light comes from the upper left and slightly from behind, so the upper left rims are bright warm white, the lower right sides are soft rose shade. Colours: two rose pink, one peach, one cream white with pink base, one pale mint, one light lilac. Different shapes: long flat one, tall towering one, small round one, wide one with three humps, thin streak, medium one. No text, no letters, no faces.

`puff.webp`: Sprite sheet with fully transparent background (real alpha channel, no backdrop, no checkerboard): exactly four separate small round puffs of pink cotton-candy steam in a 2 by 2 grid with wide empty space between them, nothing touching. Photorealistic spun sugar, airy fibres, very soft half transparent torn edges, denser bright core, light from the upper left. Pale rose to white. No text, no letters, no faces.

## Refresh

`lollipop-scene.js` and `prepaint-theme.js` append the build version to every picture. The CSS carries a `lollipop-N`
revision for the first selection of the theme; raise it whenever the still pictures change. Capture new stills from the
running scene with the interface hidden.
