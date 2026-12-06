; guards.asm - guardians: patrol movement, drips, steam vents and collision with Pip
; Kind flags (KINDTAB+5): 1 never mirrored, 2 vertical patrol, 4 drip, 8 vent, 16 fast flicker.
; Patrol: E_LO..E_HI is the range, E_SPD the frames per 2-pixel step.
; Drip: hangs at E_LO, falls when Pip is below it, lands at E_HI, rests (E_PH counts down) and hangs again.
; Vent: E_SPD frames per cycle, idle until E_LO, warning until E_HI, then steam (E_X2 = 1 while it burns).

; UpdateGuards: moves every guardian one frame.
UpdateGuards:
    ld a,(V_NGUARD)
    or a
    ret z
    ld b,a
    ld ix,ENT+ESIZE
.l: push bc
    ld l,(ix+E_KIND)
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,KINDTAB+5
    add hl,de
    ld c,(hl)               ; kind flags
    ld a,(V_FRAME)
    bit 4,c
    jr nz,.fast
    rrca
    rrca
    rrca
.fast:
    and 1
    ld (ix+E_FR),a
    bit 3,c
    jp nz,.vent
    bit 2,c
    jp nz,.drip
    ; speed: one step of 2 pixels every E_SPD frames
    ld a,(ix+E_PH)
    inc a
    cp (ix+E_SPD)
    jr c,.keep
    xor a
.keep:
    ld (ix+E_PH),a
    or a
    jr nz,.next
    bit 1,c
    jr nz,.vert
    ld a,(ix+E_DIR)
    and 1
    jr nz,.hl
    ld a,(ix+E_X)
    add a,2
    ld (ix+E_X),a
    cp (ix+E_HI)
    jr c,.next
    ld (ix+E_DIR),1
    jr .next
.hl:ld a,(ix+E_X)
    sub 2
    ld (ix+E_X),a
    cp (ix+E_LO)
    jr z,.hturn
    jr nc,.next
.hturn:
    ld (ix+E_DIR),0
    jr .next
.vert:
    ld a,(ix+E_DIR)
    and 1
    jr nz,.up
    ld a,(ix+E_Y)
    add a,2
    ld (ix+E_Y),a
    cp (ix+E_HI)
    jr c,.next
    ld (ix+E_DIR),1
    jr .next
.up:ld a,(ix+E_Y)
    sub 2
    ld (ix+E_Y),a
    cp (ix+E_LO)
    jr z,.vturn
    jr nc,.next
.vturn:
    ld (ix+E_DIR),0
.next:
    pop bc
    ld de,ESIZE
    add ix,de
    dec b
    jp nz,.l
    ret
.drip:
    ld a,(ix+E_DIR)
    or a
    jr nz,.dfall
    ld a,(ix+E_PH)
    or a
    jr z,.dtrig
    dec (ix+E_PH)
    jr .dhang
.dtrig:
    ld a,(ENT+E_X)          ; Pip below and within 12 pixels sideways?
    sub (ix+E_X)
    jr nc,.dp
    neg
.dp:cp 12
    jr nc,.dhang
    ld a,(ENT+E_Y)
    cp (ix+E_Y)
    jr c,.dhang
    ld (ix+E_DIR),1
    jr .dfall
.dhang:
    ld (ix+E_FR),0
    jp .next
.dfall:
    ld (ix+E_FR),1
    ld a,(ix+E_Y)
    add a,4
    ld (ix+E_Y),a
    cp (ix+E_HI)
    jp c,.next
    ld a,(ix+E_LO)
    ld (ix+E_Y),a
    ld (ix+E_DIR),0
    ld (ix+E_PH),70
    jp .next
.vent:
    ld a,(ix+E_PH)
    inc a
    cp (ix+E_SPD)
    jr c,.vk
    xor a
.vk:ld (ix+E_PH),a
    ld (ix+E_X2),0
    ld e,0
    cp (ix+E_LO)
    jr c,.vset
    inc e
    cp (ix+E_HI)
    jr c,.vset
    inc e
    ld (ix+E_X2),1
.vset:
    ld (ix+E_FR),e
    jp .next

; GuardHit: NZ when Pip touches a guardian.
GuardHit:
    ld a,(V_NGUARD)
    or a
    ret z
    ld b,a
    ld ix,ENT+ESIZE
.l: push bc
    ld a,(ix+E_X2)
    or a
    jr nz,.act
    ld l,(ix+E_KIND)        ; a vent that is not burning is harmless
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,KINDTAB+5
    add hl,de
    bit 3,(hl)
    jr nz,.miss
.act:
    ld l,(ix+E_KIND)
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,KINDTAB+2
    add hl,de
    ld a,(hl)           ; width in bytes
    add a,a
    add a,a
    add a,a
    sub 2
    add a,(ix+E_X)
    ld d,a              ; guardian right edge (x + w - 2)
    inc hl
    ld a,(hl)           ; rows
    sub 2
    add a,(ix+E_Y)
    ld e,a              ; guardian bottom (y + h - 2)
    ; Pip: x+2 .. x+5, y+2 .. y+15
    ld a,(ENT+E_X)
    add a,2
    cp d
    jr z,.xa
    jr nc,.miss         ; Pip left > guardian right
.xa:ld a,(ENT+E_X)
    add a,5
    ld c,(ix+E_X)
    inc c
    cp c
    jr c,.miss          ; Pip right < guardian left
    ld a,(ENT+E_Y)
    add a,2
    cp e
    jr z,.ya
    jr nc,.miss
.ya:ld a,(ENT+E_Y)
    add a,15
    ld c,(ix+E_Y)
    inc c
    cp c
    jr c,.miss
    pop bc
    or 1
    ret
.miss:
    pop bc
    ld de,ESIZE
    add ix,de
    djnz .l
    xor a
    ret
