; game.asm - GLOWDIGGER, an original platform game for the ZX Spectrum 48K (Z80). Entry point $6000.
    include "defs.asm"

    org CODE_ORG
    jp Start

    include "util.asm"
    include "sprites.asm"
    include "level.asm"
    include "player.asm"
    include "guards.asm"
    include "hud.asm"
    include "sound.asm"
    include "draw.asm"
    include "particles.asm"
    include "states.asm"

; sprite kinds (8 bytes): source, width in bytes, rows, frames, flags (1 = never mirrored, 2 = moves vertically, 4 = drip, 8 = vent, 16 = fast flicker), pad
KINDTAB:
    dw PIPFR
    db 1,16,9,0
    dw 0
    dw CRAWLERFR
    db 2,16,2,0
    dw 0
    dw DRIFTERFR
    db 1,16,2,3
    dw 0
    dw BURSTFR
    db 2,16,3,1
    dw 0
    dw SPARKFR
    db 1,8,2,17
    dw 0
    dw DRIPFR
    db 1,8,2,5
    dw 0
    dw VENTFR
    db 1,16,3,9
    dw 0
NKINDS  equ 7

    include "data.inc"
    include "tables.inc"
