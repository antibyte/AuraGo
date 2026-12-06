; draw.asm - dirty-cell handling of the entities: only sprites that changed are erased and redrawn, plus the sprites
; that stand in cells touched by one that changed. EraseAll is called after all movement, DrawAll after the erasing.

LASTD       equ $DE00           ; 8 x 4 bytes per entity: x, y, look, dirty flag (RAM above the shifted sprites)
DT          equ $DE40           ; scratch: +0 box count, +4 box of the guardian under test
DBOX        equ $DE80           ; up to 16 boxes of 4 bytes: first column, first row, last column, last row

; LookOf: IX = entity -> A = frame, mirror and kind packed in one byte.
LookOf:
    ld a,(ix+E_DIR)
    and 1
    rlca
    rlca
    rlca
    rlca
    or (ix+E_FR)
    ld c,a
    ld a,(ix+E_KIND)
    rlca
    rlca
    rlca
    rlca
    rlca
    or c
    ret

; OldBox: IX = entity, HL = destination -> the box of the cells drawn last time; HL advanced by 4.
OldBox:
    ld a,(ix+E_PCOL)
    ld (hl),a
    inc hl
    ld a,(ix+E_PROW)
    ld (hl),a
    inc hl
    ld a,(ix+E_PCOL)
    add a,(ix+E_PN)
    dec a
    ld (hl),a
    inc hl
    ld a,(ix+E_PROW)
    add a,(ix+E_PR)
    dec a
    ld (hl),a
    inc hl
    ret

; NewBox: IX = entity, HL = destination -> the box of the cells it would cover now; HL advanced by 4.
NewBox:
    push hl
    ld l,(ix+E_KIND)
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,KINDTAB+2
    add hl,de
    ld b,(hl)               ; width in bytes
    inc hl
    ld c,(hl)               ; rows
    pop hl
    ld a,(ix+E_X)
    ld d,a
    rrca
    rrca
    rrca
    and 31
    ld (hl),a               ; first column
    inc hl
    ld e,a
    ld a,(ix+E_Y)
    ld (DT+1),a
    rrca
    rrca
    rrca
    and 31
    ld (hl),a               ; first row
    inc hl
    ld (DT+2),a
    ld a,d
    and 7
    jr z,.nx
    ld a,1
.nx:add a,b
    add a,e
    dec a
    ld (hl),a               ; last column
    inc hl
    ld a,(DT+1)
    and 7
    add a,c
    add a,7
    rrca
    rrca
    rrca
    and 31
    ld e,a
    ld a,(DT+2)
    add a,e
    dec a
    ld (hl),a               ; last row
    inc hl
    ret

; BoxHit: HL, DE -> two boxes. NZ when they overlap. Keeps HL and DE.
BoxHit:
    push hl
    push de
    inc hl
    inc hl
    ld a,(hl)               ; A.last column
    ex de,hl
    ld b,(hl)               ; B.first column
    cp b
    jr c,.no
    inc hl
    inc hl
    ld a,(hl)               ; B.last column
    ex de,hl
    dec hl
    dec hl
    ld b,(hl)               ; A.first column
    cp b
    jr c,.no
    inc hl
    inc hl
    inc hl
    ld a,(hl)               ; A.last row
    ex de,hl
    dec hl
    ld b,(hl)               ; B.first row
    cp b
    jr c,.no
    inc hl
    inc hl
    ld a,(hl)               ; B.last row
    ex de,hl
    dec hl
    dec hl
    ld b,(hl)               ; A.first row
    cp b
    jr c,.no
    pop de
    pop hl
    or 1
    ret
.no:pop de
    pop hl
    xor a
    ret

; EraseAll: finds the entities that must be redrawn and erases their old cells.
EraseAll:
    ld a,1
    ld (LASTD+3),a          ; Pip is always redrawn
    ld a,(V_NGUARD)
    or a
    jr z,.boxes
    ld b,a
    ld ix,ENT+ESIZE
    ld iy,LASTD+4
.p1:ld a,(V_REDRAW)
    or a
    jr nz,.d1
    ld a,(ix+E_PN)
    or a
    jr z,.d1
    ld a,(ix+E_X)
    cp (iy+0)
    jr nz,.d1
    ld a,(ix+E_Y)
    cp (iy+1)
    jr nz,.d1
    call LookOf
    cp (iy+2)
    jr nz,.d1
    ld (iy+3),0
    jr .n1
.d1:ld (iy+3),1
.n1:ld de,ESIZE
    add ix,de
    ld de,4
    add iy,de
    djnz .p1
.boxes:
    xor a
    ld (DT+0),a
    ld hl,DBOX
    ld ix,ENT               ; only Pip's old and new cells are compared with the static guardians
    ld a,(ix+E_PN)
    or a
    jr z,.nold
    call OldBox
    ld a,1
    ld (DT+0),a
.nold:
    call NewBox
    ld hl,DT+0
    inc (hl)
    ld a,(V_NGUARD)
    or a
    jr z,.erase
    ld b,a
    ld ix,ENT+ESIZE
    ld iy,LASTD+4
.p3:ld a,(iy+3)
    or a
    jr nz,.n3
    ld a,(ix+E_PN)
    or a
    jr z,.n3
    push bc
    ld hl,DT+4
    call OldBox
    ld a,(DT+0)
    ld c,a
    ld de,DBOX
.t: ld hl,DT+4
    call BoxHit
    jr nz,.hit
    ld hl,4
    add hl,de
    ex de,hl
    dec c
    jr nz,.t
    jr .nb
.hit:
    ld (iy+3),1
.nb:pop bc
.n3:ld de,ESIZE
    add ix,de
    ld de,4
    add iy,de
    djnz .p3
.erase:
    ld a,(V_NGUARD)
    inc a
    ld b,a
    ld ix,ENT
    ld iy,LASTD
.e: ld a,(iy+3)
    or a
    jr z,.ne
    push bc
    call EraseEnt
    pop bc
.ne:ld de,ESIZE
    add ix,de
    ld de,4
    add iy,de
    djnz .e
    xor a
    ld (V_REDRAW),a
    ret

; DrawAll: draws the entities marked by EraseAll (Pip last) and remembers what was drawn.
DrawAll:
    ld a,(V_NGUARD)
    or a
    jr z,.pip
    ld b,a
    ld ix,ENT+ESIZE
    ld iy,LASTD+4
.l: ld a,(iy+3)
    or a
    jr z,.n
    push bc
    push iy
    call DrawEnt
    pop iy
    ld a,(ix+E_X)
    ld (iy+0),a
    ld a,(ix+E_Y)
    ld (iy+1),a
    call LookOf
    ld (iy+2),a
    pop bc
.n: ld de,ESIZE
    add ix,de
    ld de,4
    add iy,de
    djnz .l
.pip:
    ld a,(V_HIDE)
    or a
    ret nz
    ld ix,ENT
    jp DrawEnt
