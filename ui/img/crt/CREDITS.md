# Retro CRT assets

The picture on the tube and the housing around it are drawn by the page itself. The pictures in this folder are the control
parts and three stills for browsers without WebGL2. All files are embedded and served locally.

| Files | Source | Preparation |
| --- | --- | --- |
| `key.webp`, `key-small.webp`, `knob.webp`, `button-round.webp`, `meter.webp`, `meter-glass.webp`, `well.webp`, `drive.webp`, `vent.webp`, `screw.webp`, `badge.webp` | Original AuraGo models. | Built and rendered by `assets/chat-crt/build_parts.py`, joined by `pack_parts.py`. |
| `poster-green.webp`, `poster-amber.webp`, `poster-white.webp` | AuraGo renderer captures of the running scene, one per phosphor. | 1440 px wide, WebP. |

Fonts: Px437 IBM VGA 8x16 (VileR, CC BY-SA 4.0, unchanged, `ui/fonts/Px437-LICENSE.txt`) and JetBrains Mono (SIL OFL 1.1).
