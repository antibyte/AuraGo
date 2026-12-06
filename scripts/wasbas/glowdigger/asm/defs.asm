; defs.asm - memory map, tile ids, entity layout, variables of GLOWDIGGER
    include "config.inc"

CODE_ORG    equ $6000
SHADOW_HI   equ $A0             ; the background copy of the screen lives at screen address + $A000
TILEMAP     equ $5C00           ; 32 x 21 tile ids
ATTRTAB     equ $5EA0           ; 32 attribute bytes of the current cavern, one per tile id
ENT         equ $5EC0           ; 8 entity records of 16 bytes (0 = Pip, 1..7 guardians)
CRYLIST     equ $5F40           ; up to 32 screen attribute addresses of crystals
CONVLIST    equ $5F80           ; up to 32 entries of 3 bytes: bitmap address, direction
VARS        equ $5B00
STACKTOP    equ $FDFD
IMTAB       equ $FE00

MAPW        equ 32
MAPH        equ 21

; tile ids
T_AIR       equ 0
T_ROCK      equ 1
T_FLOOR     equ 2
T_CRUMB1    equ 3
T_CRUMB2    equ 4
T_CRUMB3    equ 5
T_CONVL     equ 6
T_CONVR     equ 7
T_SPIKES    equ 8
T_WIRE      equ 9
T_STALAC    equ 10
T_CRYSTAL   equ 11
T_ONEWAY    equ 12
T_SPRING    equ 13
T_LIFT      equ 14              ; 14..17 closed door
T_LIFTOPEN  equ 18              ; 18..21 open door
T_SWOFF     equ 22
T_SWON      equ 23
T_DOOR      equ 24
T_DECO      equ 25              ; 25..31 backdrop decoration

; tile flags (TFLAGS table)
TF_SOLID    equ 1
TF_ONEWAY   equ 2
TF_HAZ      equ 4
TF_COLLECT  equ 8
TF_CONV     equ 16
TF_CRUMBLE  equ 32
TF_BACKDROP equ 64
TF_SPRING   equ 128

; entity record
E_KIND      equ 0
E_X         equ 1
E_Y         equ 2
E_DIR       equ 3
E_LO        equ 4
E_HI        equ 5
E_SPD       equ 6
E_PH        equ 7
E_C1        equ 8
E_C2        equ 9
E_PCOL      equ 10
E_PROW      equ 11
E_PN        equ 12
E_PR        equ 13
E_FR        equ 14
E_X2        equ 15
ESIZE       equ 16

; game states
S_TITLE     equ 0
S_LOAD      equ 1
S_PLAY      equ 2
S_DYING     equ 3
S_BONUS     equ 4
S_GAMEOVER  equ 5
S_ENDING    equ 6

; keys byte
K_LEFT      equ 1
K_RIGHT     equ 2
K_JUMP      equ 4
K_MUSIC     equ 8
K_PAUSE     equ 16
K_START     equ 32

; Pip physics
J_GROUND    equ 255
J_APEX      equ 8
J_TERM      equ 16
J_SPRING    equ 17
J_SPRINGEND equ 24
PIP_W       equ 8
BATT_MAX    equ 208

; variables
V_FRAME     equ VARS+0          ; frame counter, incremented by the interrupt
V_STATE     equ VARS+1
V_TIMER     equ VARS+2          ; word
V_LEVEL     equ VARS+4
V_LIVES     equ VARS+5
V_SCORE     equ VARS+6          ; 3 bytes packed BCD, little endian
V_HI        equ VARS+9          ; 3 bytes
V_CRYSTALS  equ VARS+12         ; crystals left
V_BATT      equ VARS+13
V_BATTCNT   equ VARS+14
V_BATTPER   equ VARS+15
V_PJ        equ VARS+16         ; Pip jump index or J_GROUND
V_PFACE     equ VARS+17
V_PANIM     equ VARS+18
V_JPREV     equ VARS+19
V_CRCNT     equ VARS+20         ; crumble timer
V_KEYS      equ VARS+21
V_KPREV     equ VARS+22
V_KEDGE     equ VARS+23
V_MUSIC     equ VARS+24         ; 1 = music on
V_PAUSE     equ VARS+25
V_NGUARD    equ VARS+26
V_LIFTOPEN  equ VARS+27
V_LIFTCOL   equ VARS+28
V_LIFTROW   equ VARS+29
V_NCRY      equ VARS+30         ; entries in CRYLIST
V_NCONV     equ VARS+31
V_PATTR     equ VARS+32         ; text attribute
V_PDEST     equ VARS+33         ; word: text destination
V_DX        equ VARS+35         ; sprite draw: x
V_DY        equ VARS+36         ; y
V_DH        equ VARS+37         ; height
V_DSH       equ VARS+38         ; pixel shift 0..7
V_SFXP      equ VARS+39         ; word: sfx pointer (0 = none)
V_TUNEP     equ VARS+41         ; word: current tune event pointer
V_TUNESTART equ VARS+43         ; word
V_TUNECNT   equ VARS+45
V_TUNEN1    equ VARS+46
V_TUNEN2    equ VARS+47
V_SEED      equ VARS+48         ; word
V_BORDER    equ VARS+50
V_TMP       equ VARS+51         ; 8 bytes of temporaries
V_DEATH     equ VARS+59         ; death animation counter
V_PHASE     equ VARS+60         ; misc animation phase
V_SCROLLP   equ VARS+61         ; word: scroller text pointer
V_SCROLLX   equ VARS+63         ; pixel phase of the scroller
V_NOTE      equ VARS+64         ; note being played this frame
V_NEWHI     equ VARS+65
V_COLA      equ VARS+66
V_COLB      equ VARS+67
V_CRYCOL    equ VARS+68
V_LASTKEY   equ VARS+69
V_SPEED     equ VARS+70         ; game speed level (loops)
V_BONUS     equ VARS+71
V_SFXPRI    equ VARS+72
V_TMPW      equ VARS+73         ; word
V_NAMEP     equ VARS+75         ; word
V_COL0      equ VARS+77
V_ROW0      equ VARS+78
V_NC        equ VARS+79
V_NR        equ VARS+80
V_PIPUNDER  equ VARS+81
V_MDX       equ VARS+82         ; Pip horizontal movement this frame (signed)
V_DEADF     equ VARS+83         ; set when Pip died this frame
V_DONEF     equ VARS+84         ; set when Pip entered the open lift
V_KSH       equ VARS+128         ; 16 words: shifted sprite base per kind
V_STEPS     equ VARS+85
V_MOVED     equ VARS+86
V_ROWS      equ VARS+87
V_FLIP      equ VARS+88
V_FW        equ VARS+89         ; kind width (bytes)
V_FRAMEP    equ VARS+90         ; word: pointer to the shifted data being drawn
V_HALFB     equ VARS+92         ; word: block size of one half-frame
V_REVEAL    equ VARS+94
SHIFTED     equ $A000
V_CBORD     equ VARS+104
V_GLYPH     equ VARS+120
V_HIDE      equ VARS+113
V_SRCP      equ VARS+100
V_SHI       equ VARS+102
V_PCX       equ VARS+105        ; particle burst centre
V_PCY       equ VARS+106
V_PBASE     equ VARS+107        ; particle colour offset
V_FWI       equ VARS+108        ; ending fireworks index
PARTS       equ VARS+160        ; 12 particles of 8 bytes
NPART       equ 12
V_REDRAW    equ VARS+109       ; 1 = redraw every entity this frame
