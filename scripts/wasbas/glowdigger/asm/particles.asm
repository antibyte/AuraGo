; particles.asm - flying sparks for the death burst and the ending fireworks
; Record (8 bytes at PARTS): x, y, vx, vy (signed), previous cell col, previous cell row (255 = none), attribute, life.
; Each dot is 2x2 pixels inside one cell; the cell is restored from the shadow screen before the next frame.

; PartClear: all particles off, nothing drawn.
PartClear:
    ld hl,PARTS
    ld de,PARTS+1
    ld bc,NPART*8-1
    ld (hl),0
    ldir
    ld ix,PARTS
    ld b,NPART
.l: ld (ix+5),255
    ld de,8
    add ix,de
    djnz .l
    ret

; PartSpawn: V_PCX / V_PCY = centre, V_PBASE = colour offset. Restarts every particle at the centre.
PartSpawn:
    ld ix,PARTS
    ld hl,PTAB
    ld b,NPART
.l: ld a,(V_PCX)
    ld (ix+0),a
    ld a,(V_PCY)
    ld (ix+1),a
    ld a,(hl)
    inc hl
    ld (ix+2),a
    ld a,(hl)
    inc hl
    ld (ix+3),a
    ld a,(V_PBASE)
    add a,b
    and 7
    ld e,a
    ld d,0
    push hl
    ld hl,PCOLS
    add hl,de
    ld a,(hl)
    pop hl
    ld (ix+6),a
    ld a,b
    add a,44
    ld (ix+7),a
    ld de,8
    add ix,de
    djnz .l
    ret

; PartFrame: erases the old dots, moves the particles and draws the new ones.
PartFrame:
    ld ix,PARTS
    ld b,NPART
.e: ld a,(ix+5)
    cp 255
    jr z,.en
    push bc
    ld c,a
    ld b,(ix+4)
    call RestoreFull
    pop bc
    ld (ix+5),255
.en:ld de,8
    add ix,de
    djnz .e
    ld ix,PARTS
    ld b,NPART
.u: push bc
    ld a,(ix+7)
    or a
    jr z,.un
    dec a
    ld (ix+7),a
    ld a,(ix+2)
    ld e,a
    rla
    sbc a,a
    ld d,a
    ld l,(ix+0)
    ld h,0
    add hl,de
    ld a,h
    or a
    jr nz,.dead
    ld (ix+0),l
    ld a,(ix+3)
    ld e,a
    rla
    sbc a,a
    ld d,a
    ld l,(ix+1)
    ld h,0
    add hl,de
    ld a,h
    or a
    jr nz,.dead
    ld a,l
    cp 168
    jr nc,.dead
    ld (ix+1),a
    ld a,(V_FRAME)
    and 3
    jr nz,.ng
    ld a,(ix+3)
    cp 6
    jr z,.ng
    inc a
    ld (ix+3),a
.ng:call PartDraw
    jr .un
.dead:
    ld (ix+7),0
.un:pop bc
    ld de,8
    add ix,de
    djnz .u
    ret

; PartDraw: IX = particle. Plots a chunky 4x4 dot and colours its cell when it shows the background.
PartDraw:
    ld a,(ix+0)
    and 4
    ld a,$F0
    jr z,.nm
    ld a,$0F
.nm:ld (V_TMP),a
    ld a,(ix+0)
    rrca
    rrca
    rrca
    and 31
    ld b,a
    ld a,(ix+1)
    rrca
    rrca
    rrca
    and 31
    ld c,a
    ld (ix+4),b
    ld (ix+5),c
    call CellAddr
    ld a,(ix+1)
    and 4
    add a,h
    ld h,a
    push bc
    ld b,4
.l: ld a,(V_TMP)
    or (hl)
    ld (hl),a
    inc h
    djnz .l
    pop bc
    push bc
    call GetTileCR
    call FlagsOf
    and TF_BACKDROP
    pop bc
    ret z
    call AttrAddr
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    ld a,(de)
    and $38
    ld d,a
    ld a,(ix+6)
    and $47
    or d
    ld (hl),a
    ret

; start velocities (vx, vy) of the 12 particles and their attribute colours
PTAB:
    db 3,0, 3,-2, 2,-3, 0,-4, -2,-3, -3,-2
    db -3,0, -2,1, 2,1, 1,-2, -1,-2, 0,-1
PCOLS:
    db 70,71,66,69,70,67,71,68
