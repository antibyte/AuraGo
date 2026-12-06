; states.asm - program start, interrupt, game states (title, load, play, dying, bonus, game over, ending)

Start:
    di
    ld sp,STACKTOP
    ld hl,VARS
    ld de,VARS+1
    ld bc,255
    ld (hl),0
    ldir
    ld hl,IMTAB
    ld de,IMTAB+1
    ld bc,256
    ld (hl),$FD
    ldir
    ld a,$C3
    ld ($FDFD),a
    ld hl,Isr
    ld ($FDFE),hl
    ld a,IMTAB>>8
    ld i,a
    im 2
    ld a,1
    ld (V_MUSIC),a
    ld hl,$5000
    ld (V_HI),hl
    call InitTitle
    ei
    call BuildSprites       ; the title is already on screen while the sprites are built
MainLoop:
    halt
    call ReadKeys
    call RunState
    call SoundFrame
    jr MainLoop

Isr:
    push af
    ld a,(V_FRAME)
    inc a
    ld (V_FRAME),a
    pop af
    ei
    reti

RunState:
    ld a,(V_STATE)
    add a,a
    ld e,a
    ld d,0
    ld hl,STATETAB
    add hl,de
    ld e,(hl)
    inc hl
    ld d,(hl)
    ex de,hl
    jp (hl)

STATETAB:
    dw TitleFrame, LoadFrame, PlayFrame, DyingFrame, BonusFrame, GameOverFrame, EndingFrame

; SetBorder: A = colour.
SetBorder:
    and 7
    ld (V_BORDER),a
    out ($FE),a
    ret

; ---------------------------------------------------------------- title
InitTitle:
    xor a
    call SetBorder
    ld a,S_TITLE
    ld (V_STATE),a
    ld a,NCAV
    call LoadLevel
    ld a,0
    call Cls
    ld hl,$5AE0
    ld de,$5AE1
    ld bc,31
    ld (hl),$47
    ldir
    ld b,0
.r: push bc
    call CopyRow
    pop bc
    inc b
    ld a,b
    cp MAPH
    jr nz,.r
    ld a,1
    ld (ENT+E_DIR),a
    ld a,$FF
    ld (V_PJ),a
    call DrawLogo
    ld hl,TXT_TITLE
    call PrintTexts
    ld b,8
    ld c,21
    ld a,$46
    call PrintAt
    ld hl,TXT_HIGH
    call PrintStrHere
    ld hl,V_HI
    call PrintBCD
    ld hl,SCROLLTEXT
    ld (V_SCROLLP),hl
    xor a
    ld (V_SCROLLX),a
    ld hl,TUNE_TITLE
    call StartTune
    ld hl,0
    ld (V_SFXP),hl
    ret

; PrintTexts: HL -> list of PrintStr records ending with a 255 byte.
PrintTexts:
    ld a,(hl)
    cp 255
    ret z
    push hl
    call PrintStr
    pop hl
    ld de,3
    add hl,de
.s: ld a,(hl)
    inc hl
    or a
    jr nz,.s
    jr PrintTexts

; DrawLogo: the big GLOWDIGGER lettering on rows 2..4, columns 1..30.
DrawLogo:
    ld hl,LOGO
    ld c,2
.r: ld b,1
.c: push bc
    push hl
    call CellAddr
    ex de,hl
    pop hl
    ld b,8
.l: ld a,(hl)
    ld (de),a
    inc hl
    inc d
    djnz .l
    pop bc
    inc b
    ld a,b
    cp 31
    jr nz,.c
    inc c
    ld a,c
    cp 5
    jr nz,.r
    ret

TitleFrame:
    ; Pip strolls to and fro on the title cavern floor
    ld a,(V_FRAME)
    and 1
    jr nz,.nm
    ld a,(ENT+E_DIR)
    and 1
    ld a,(ENT+E_X)
    jr nz,.l
    add a,2
    ld (ENT+E_X),a
    cp 224
    jr c,.mv
    ld a,1
    ld (ENT+E_DIR),a
    jr .mv
.l: sub 2
    ld (ENT+E_X),a
    cp 24
    jr nc,.mv
    xor a
    ld (ENT+E_DIR),a
.mv:ld a,(V_PANIM)
    inc a
    ld (V_PANIM),a
.nm:ld a,(V_PANIM)
    rrca
    rrca
    rrca
    and 3
    inc a
    ld (ENT+E_FR),a
    call UpdateGuards
    call AnimTiles
    call EraseAll
    call DrawAll
    ; logo glow: a bright band sweeps over the three letter rows (every second frame)
    ld a,(V_FRAME)
    and 1
    jr nz,.noglow
    ld a,(V_FRAME)
    rrca
    and 31
    ld (V_TMP),a
    ld hl,$5841
    ld c,2
.gr:ld a,c
    sub 2
    ld e,a
    ld d,0
    push hl
    ld hl,LOGOPAL
    add hl,de
    ld a,(hl)
    ld (V_TMP+1),a
    pop hl
    ld d,0
    ld b,30
.gc:ld a,d
    add a,c
    ld e,a
    ld a,(V_TMP)
    add a,e
    and 31
    cp 4
    ld a,71
    jr c,.gs
    ld a,(V_TMP+1)
.gs:ld (hl),a
    inc hl
    inc d
    djnz .gc
    inc hl
    inc hl
    inc c
    ld a,c
    cp 5
    jr nz,.gr
.noglow:
    ; blinking prompt (redrawn only when it changes)
    ld a,(V_FRAME)
    and 31
    jr nz,.nop
    ld a,(V_FRAME)
    and 32
    ld a,$46
    jr z,.pa
    ld a,0
.pa:ld b,6
    ld c,14
    call PrintAt
    ld hl,TXT_PRESS
    call PrintStrHere
.nop:
    call Scroller
    ld a,(V_KEDGE)
    and K_START
    ret z
    ; ---- new game
    ld a,3
    ld (V_LIVES),a
    ld a,START_LEVEL
    ld (V_LEVEL),a
    xor a
    ld (V_SCORE),a
    ld (V_SCORE+1),a
    ld (V_SCORE+2),a
    ld (V_SPEED),a
    jp StartLevel

; Scroller: pixel scroller on row 23 (2 pixels per frame).
Scroller:
    ld a,(V_FRAME)
    and 1
    inc a
    ld b,a
.step:
    push bc
    ld a,(V_SCROLLX)
    or a
    jr nz,.have
    ld hl,(V_SCROLLP)
    ld a,(hl)
    or a
    jr nz,.ch
    ld hl,SCROLLTEXT
    ld a,(hl)
.ch:inc hl
    ld (V_SCROLLP),hl
    sub 32
    ld l,a
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,FONT
    add hl,de
    ld de,V_GLYPH
    ld bc,8
    ldir
    ld a,8
    ld (V_SCROLLX),a
.have:
    ld a,(V_SCROLLX)
    dec a
    ld (V_SCROLLX),a
    ld hl,$50FF             ; row 23, last column
    ld de,V_GLYPH
    ld b,8
.line:
    push bc
    push hl
    ld a,(de)
    add a,a
    ld (de),a
    inc de
    ld b,32
.rl:rl (hl)
    dec hl
    djnz .rl
    pop hl
    inc h
    pop bc
    djnz .line
    pop bc
    djnz .step
    ret

; ---------------------------------------------------------------- start of a cavern
StartLevel:
    ld a,(V_LEVEL)
    call LoadLevel
    ld a,DEBUG_PIPX             ; debug hook: start position override (0 = normal)
    or a
    jr z,.np
    ld (ENT+E_X),a
    ld a,DEBUG_PIPY
    ld (ENT+E_Y),a
.np:ld a,(V_CBORD)
    call SetBorder
    xor a
    call Cls
    call DrawHudStatic
    xor a
    ld (V_REVEAL),a
    ld (V_PAUSE),a
    ld a,S_LOAD
    ld (V_STATE),a
    ld hl,TUNE_GAME
    call StartTune
    ret

LoadFrame:
    ld a,(V_REVEAL)
    ld b,a
    call CopyRowSafe
    inc b
    call CopyRowSafe
    inc b
    ld a,b
    ld (V_REVEAL),a
    ld hl,SFX_BLIP
    call StartSfx
    ld a,(V_REVEAL)
    cp MAPH
    ret c
    ld a,S_PLAY
    ld (V_STATE),a
    ld a,DEBUG_OPEN             ; debug hook: open the lift at once
    or a
    ret z
    ld a,(V_LEVEL)
    or a
    jp OpenLift

; ---------------------------------------------------------------- play
; CopyRowSafe: B = row; only playfield rows are copied.
CopyRowSafe:
    ld a,b
    cp MAPH
    ret nc
    push bc
    call CopyRow
    pop bc
    ret

PlayFrame:
    ld a,(V_KEDGE)
    and K_MUSIC
    jr z,.nm
    ld a,(V_MUSIC)
    xor 1
    ld (V_MUSIC),a
.nm:ld a,(V_KEDGE)
    and K_PAUSE
    jr z,.np
    call TogglePause
.np:ld a,(V_PAUSE)
    or a
    ret nz
    xor a
    ld (V_DEADF),a
    ld (V_DONEF),a
    call PlayerUpdate
    call UpdateGuards
    call GuardHit
    jr z,.ng
    ld a,1
    ld (V_DEADF),a
.ng:call AnimTiles
    call BatteryTick
    call EraseAll
    call DrawAll
    ld a,(V_DEADF)
    or a
    jp nz,StartDeath
    ld a,(V_DONEF)
    or a
    jp nz,StartBonus
    ret

TogglePause:
    ld a,(V_PAUSE)
    xor 1
    ld (V_PAUSE),a
    jr nz,.on
    ; resume: put the covered cells back and redraw every sprite
    ld a,1
    ld (V_REDRAW),a
    ld c,10
    ld b,12
.r: push bc
    call RestoreFull
    pop bc
    inc b
    ld a,b
    cp 20
    jr nz,.r
    ret
.on:ld b,12
    ld c,10
    ld a,$4F
    call PrintAt
    ld hl,TXT_PAUSED
    jp PrintStrHere

BatteryTick:
    ld hl,V_BATTCNT
    dec (hl)
    ret nz
    ld a,(V_BATTPER)
    ld (hl),a
    ld hl,V_BATT
    dec (hl)
    call DrawBattery
    ld a,(V_BATT)
    cp 28
    jr nc,.ok
    ld hl,SFX_LOW
    call StartSfx
.ok:ld a,(V_BATT)
    or a
    ret nz
    ld a,1
    ld (V_DEADF),a
    ret

; ---------------------------------------------------------------- dying
; PartPip: A = colour offset; starts a particle burst on Pip's body.
PartPip:
    ld (V_PBASE),a
    ld a,(ENT+E_X)
    add a,8
    ld (V_PCX),a
    ld a,(ENT+E_Y)
    add a,8
    ld (V_PCY),a
    push bc
    call PartSpawn
    pop bc
    ret

StartDeath:
    call PartClear
    ld a,S_DYING
    ld (V_STATE),a
    xor a
    ld (V_DEATH),a
    ld hl,SFX_DEATH
    jp StartSfx

DyingFrame:
    ld a,1
    ld (V_REDRAW),a         ; flying debris may cross the guardians
    ld a,(V_DEATH)
    inc a
    ld (V_DEATH),a
    ld b,a
    and 4
    ld a,2
    jr nz,.bd
    ld a,0
.bd:call SetBorder
    ld a,b
    cp 8
    jr nc,.burst
    ld a,71                 ; hit flash: Pip turns white
    ld (ENT+E_C1),a
    ld (ENT+E_C2),a
    jr .draw
.burst:
    jr nz,.nb
    ld a,3                  ; Pip becomes the spark burst, centred on his body
    ld (ENT+E_KIND),a
    ld a,(ENT+E_X)
    sub 4
    ld (ENT+E_X),a
    ld a,70
    ld (ENT+E_C1),a
    ld a,66
    ld (ENT+E_C2),a
    ld a,0
    call PartPip            ; debris flies out
.nb:ld a,b
    cp 26
    jr nz,.n2
    ld a,3
    call PartPip            ; a second wave
.n2:ld a,b
    cp 34
    jr c,.fr
    ld a,1
    ld (V_HIDE),a
    jr .draw
.fr:sub 8
    rrca
    rrca
    rrca
    and 3
    ld (ENT+E_FR),a
.draw:
    call EraseAll
    call PartFrame
    call DrawAll
    ld a,(V_DEATH)
    cp 84
    ret c
    ld a,(V_CBORD)
    call SetBorder
    ld a,(V_LIVES)
    dec a
    ld (V_LIVES),a
    jr z,StartGameOver
    jp StartLevel

StartGameOver:
    ld a,S_GAMEOVER
    ld (V_STATE),a
    xor a
    ld (V_PHASE),a
    call HudLives
    ld hl,TXT_PANEL
    ld b,3
    ld c,9
.pl:push bc
    ld b,9
    ld a,$57
    call PrintAt
    pop bc
    push bc
    ld hl,TXT_PANEL
    call PrintStrHere
    pop bc
    inc c
    djnz .pl
    ld b,9
    ld c,10
    ld a,$57
    call PrintAt
    ld hl,TXT_GAMEOVER
    call PrintStrHere
    ld hl,SFX_OVER
    jp StartSfx

GameOverFrame:
    ld a,(V_PHASE)
    inc a
    ld (V_PHASE),a
    cp 150
    ret c
    jp InitTitle

; ---------------------------------------------------------------- lift and bonus
StartBonus:
    ld a,S_BONUS
    ld (V_STATE),a
    xor a
    ld (V_PHASE),a
    ld hl,SFX_LIFT
    jp StartSfx

BonusFrame:
    ld a,(V_PHASE)
    inc a
    ld (V_PHASE),a
    cp 12
    jr nc,.p2
    and 1                   ; Pip shimmers inside the lift
    ld a,71
    jr z,.sh
    ld a,70
.sh:ld (ENT+E_C1),a
    ld (ENT+E_C2),a
    jr .flash
.p2:jr nz,.p3
    ld a,3                  ; the burst takes over
    ld (ENT+E_KIND),a
    ld a,(ENT+E_X)
    sub 4
    ld (ENT+E_X),a
    ld a,70
    ld (ENT+E_C1),a
    ld a,66
    ld (ENT+E_C2),a
.p3:ld a,(V_PHASE)
    cp 36
    jr c,.fr
    ld a,1
    ld (V_HIDE),a
    jr .flash
.fr:sub 12
    rrca
    rrca
    rrca
    and 3
    ld (ENT+E_FR),a
.flash:
    call EraseAll
    ; the lift door flashes
    ld a,(V_PHASE)
    and 2
    ld a,$44
    jr z,.c
    ld a,$46
.c: ld (V_TMP),a
    ld a,(V_LIFTCOL)
    ld b,a
    ld a,(V_LIFTROW)
    ld c,a
    call .door
    call DrawAll
    ld a,(V_PHASE)
    cp 36
    ret c
    ld a,(V_BATT)
    or a
    jr z,.done
    cp 2
    jr nc,.sub
    ld a,2
.sub:
    sub 2
    ld (V_BATT),a
    ld bc,$0020
    call AddScore
    call DrawBattery
    call HudScore
    ld hl,SFX_TICK
    jp StartSfx
.done:
    ld a,(V_PHASE)
    cp 200
    ret c
    ld hl,V_LEVEL
    inc (hl)
    ld a,(hl)
    cp NCAV
    jp c,StartLevel
    jp StartEnding
.door:
    ld a,(V_TMP)
    call .cell
    inc b
    call .cell
    dec b
    inc c
    call .cell
    inc b
.cell:
    push bc
    push af
    call AttrAddr
    pop af
    ld (hl),a
    pop bc
    ret

; ---------------------------------------------------------------- ending
StartEnding:
    ld a,S_ENDING
    ld (V_STATE),a
    xor a
    ld (V_PHASE),a
    ld (V_FWI),a
    ld (V_BONUS),a
    ld a,NCAV+1
    call LoadLevel
    xor a
    call Cls
    ld b,0
.r: push bc
    call CopyRow
    pop bc
    inc b
    ld a,b
    cp MAPH
    jr nz,.r
    ld hl,TXT_END
    call PrintTexts
    ld b,7
    ld c,8
    ld a,$46
    call PrintAt
    ld hl,TXT_SCORE
    call PrintStrHere
    ld hl,V_SCORE
    call PrintBCD
    ld hl,$4000            ; the text becomes part of the background copy
    ld de,$E000
    ld bc,$1B00
    ldir
    call PartClear
    ld hl,TUNE_TITLE
    jp StartTune

EndingFrame:
    ld a,(V_PHASE)
    inc a
    jr z,.pk
    ld (V_PHASE),a
.pk:ld a,(V_FRAME)          ; Pip hops for joy
    rrca
    and 15
    ld e,a
    ld d,0
    ld hl,HOPTAB
    add hl,de
    ld c,(hl)
    ld a,128
    sub c
    ld (ENT+E_Y),a
    ld a,c
    or a
    ld a,5
    jr nz,.f
    ld a,0
.f: ld (ENT+E_FR),a
    ; fireworks every 56 frames
    ld hl,V_BONUS
    inc (hl)
    ld a,(hl)
    cp 56
    jr c,.nf
    ld (hl),0
    ld a,(V_FWI)
    ld b,a
    inc a
    and 7
    ld (V_FWI),a
    ld a,b
    add a,a
    add a,b
    ld e,a
    ld d,0
    ld hl,FWTAB
    add hl,de
    ld a,(hl)
    ld (V_PCX),a
    inc hl
    ld a,(hl)
    ld (V_PCY),a
    inc hl
    ld a,(hl)
    ld (V_PBASE),a
    call PartSpawn
    ld hl,SFX_CRYSTAL
    call StartSfx
.nf:call EraseAll
    call PartFrame
    call AnimTiles
    call DrawAll
    ; the headline cycles through the rainbow
    ld a,(V_FRAME)
    and 3
    jr nz,.nr
    ld a,(V_FRAME)
    rrca
    rrca
    and 7
    ld c,a
    ld hl,$5848
    ld b,16
.ra:ld a,c
.m6:cp 6
    jr c,.o6
    sub 6
    jr .m6
.o6:ld e,a
    ld d,0
    push hl
    ld hl,RBOW
    add hl,de
    ld a,(hl)
    pop hl
    ld (hl),a
    inc hl
    inc c
    djnz .ra
.nr:ld a,(V_PHASE)
    cp 100
    ret c
    ld a,(V_KEDGE)
    and K_START
    ret z
    ; another round, a little faster
    ld hl,V_SPEED
    ld a,(hl)
    cp 8
    jr nc,.sp
    inc (hl)
.sp:xor a
    ld (V_LEVEL),a
    ld a,(V_LIVES)
    cp 5
    jr nc,.nl
    inc a
    ld (V_LIVES),a
.nl:jp StartLevel

HOPTAB:
    db 0,2,5,7,9,10,11,11,11,10,9,7,5,2,0,0
RBOW:
    db 66,70,68,69,67,71
FWTAB:
    db 64,48,0, 176,40,2, 120,32,4, 40,72,1, 208,64,5, 88,56,3, 152,72,6, 224,36,7
