; sprites.asm - pre-shifted sprite tables, drawing and erasing of entities
; KINDTAB entry (8 bytes): DW source, DB width in bytes, DB rows, DB frames, DB flags (1 = never mirror), DW 0

; BuildSprites: for every kind and every 8-wide half-frame writes 8 variants (mirror 0/1 x pixel shift 0,2,4,6) of
; rows * 4 bytes: inverted mask high, data high, inverted mask low, data low.
BuildSprites:
    ld hl,SHIFTED
    ld (V_TMPW),hl
    ld ix,KINDTAB
    ld iy,V_KSH
    ld b,NKINDS
.k: push bc
    ld hl,(V_TMPW)
    ld (iy+0),l
    ld (iy+1),h
    inc iy
    inc iy
    ld l,(ix+0)
    ld h,(ix+1)
    ld a,(ix+3)
    ld (V_ROWS),a
    ld a,(ix+2)
    dec a
    ld a,(ix+4)
    jr z,.w1
    add a,a
.w1:ld b,a
.h: push bc
    call GenHalf
    pop bc
    djnz .h
    ld de,8
    add ix,de
    pop bc
    djnz .k
    ret

GenHalf:
    ld (V_SRCP),hl
    ld de,(V_TMPW)
    xor a
    ld (V_FLIP),a
.flip:
    xor a
    ld (V_SHI),a
.shift:
    ld hl,(V_SRCP)
    ld a,(V_ROWS)
    ld b,a
.row:
    push bc
    ld b,(hl)
    inc hl
    ld c,(hl)
    inc hl
    push hl
    ld a,(V_FLIP)
    or a
    jr z,.nf
    ld h,REVTAB>>8
    ld l,b
    ld b,(hl)
    ld l,c
    ld c,(hl)
.nf:ld h,b
    ld l,0
    ld b,c
    ld c,0
    ld a,(V_SHI)
    add a,a
    jr z,.ns
.sl:srl h
    rr l
    srl b
    rr c
    dec a
    jr nz,.sl
.ns:ld a,h
    cpl
    ld (de),a
    inc de
    ld a,b
    ld (de),a
    inc de
    ld a,l
    cpl
    ld (de),a
    inc de
    ld a,c
    ld (de),a
    inc de
    pop hl
    pop bc
    djnz .row
    ld a,(V_SHI)
    inc a
    ld (V_SHI),a
    cp 4
    jr nz,.shift
    ld a,(V_FLIP)
    inc a
    ld (V_FLIP),a
    cp 2
    jr nz,.flip
    ld (V_TMPW),de
    ld hl,(V_SRCP)
    ld a,(V_ROWS)
    add a,a
    ld c,a
    ld b,0
    add hl,bc
    ret

; RestoreCell: HL = screen bitmap address (scanline 0) -> copies the 8 scanlines back from the shadow screen.
RestoreCell:
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    inc h
    inc d
    ld a,(de)
    ld (hl),a
    ret

; RestoreFull: B = col, C = row -> bitmap and attribute of one cell back from the shadow.
RestoreFull:
    push bc
    call CellAddr
    call RestoreCell
    pop bc
    call AttrAddr
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    ld a,(de)
    ld (hl),a
    ret

; EraseEnt: IX = entity. Restores the cells it covered (bitmap and attributes) from the shadow screen, row by row.
EraseEnt:
    ld a,(ix+E_PN)
    or a
    ret z
    ld a,(ix+E_PR)
    ld (V_NR),a
    ld c,(ix+E_PROW)
.r: ld b,(ix+E_PCOL)
    call CellAddr
    ld b,(ix+E_PN)
.cb:call RestoreCell
    ld a,h
    sub 7
    ld h,a
    inc l
    djnz .cb
    ld b,(ix+E_PCOL)
    call AttrAddr
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    ld b,(ix+E_PN)
.ca:ld a,(de)
    ld (hl),a
    inc hl
    inc de
    djnz .ca
    inc c
    ld a,(V_NR)
    dec a
    ld (V_NR),a
    jr nz,.r
    ld (ix+E_PN),0
    ret

; DrawEnt: IX = entity. Draws the sprite, colours its cells and remembers the covered cells.
DrawEnt:
    ld l,(ix+E_KIND)
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,KINDTAB
    add hl,de
    push hl
    pop iy
    ld a,(iy+2)
    ld (V_FW),a
    ld a,(iy+3)
    ld (V_DH),a
    ld l,(ix+E_KIND)
    ld h,0
    add hl,hl
    ld de,V_KSH
    add hl,de
    ld e,(hl)
    inc hl
    ld d,(hl)
    ld a,(V_FW)
    dec a
    ld a,(ix+E_FR)
    jr z,.f1
    add a,a
.f1:ld c,a
    ld a,(V_DH)
    cp 16
    ld a,c
    jr nz,.r8
    add a,a
.r8:add a,d
    ld d,a
    ; mirror flag
    ld a,(ix+E_DIR)
    and 1
    ld c,a
    ld a,(iy+5)
    and 1
    jr z,.fl
    ld c,0
.fl:ld a,c
    ld (V_FLIP),a
    ld a,(ix+E_X)
    ld (V_DX),a
    ld a,(ix+E_Y)
    ld (V_DY),a
    ; variant offset = (mirror * 4 + shift index) * rows * 4
    ld a,(V_DX)
    and 6
    rrca
    ld b,a
    ld a,(V_FLIP)
    add a,a
    add a,a
    add a,b
    ld l,a
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    add hl,hl
    add hl,hl
    ld a,(V_DH)
    cp 16
    jr nz,.o8
    add hl,hl
.o8:add hl,de
    ; HL = first half (frame start + variant); the second half of a wide sprite is one block further
    ld a,(V_DH)
    ld b,1
    cp 16
    jr nz,.b1
    ld b,2
.b1:ld a,b
    ld (V_TMP+5),a
    ld a,(V_FW)
    cp 2
    jr z,.wide
    call DrawHalf
    jr .attrs
.wide:
    ld a,(V_FLIP)
    or a
    jr nz,.wf
    push hl
    call DrawHalf
    pop hl
    ld a,(V_TMP+5)
    add a,h
    ld h,a
    ld a,(V_DX)
    add a,8
    ld (V_DX),a
    call DrawHalf
    jr .attrs
.wf:ld a,(V_TMP+5)       ; mirrored: the second half (mirrored) goes to the left
    add a,h
    ld h,a
    push hl
    call DrawHalf
    pop hl
    ld a,(V_TMP+5)
    ld b,a
    ld a,h
    sub b
    ld h,a
    ld a,(V_DX)
    add a,8
    ld (V_DX),a
    call DrawHalf
.attrs:
    ld a,(ix+E_X)
    ld c,a
    rrca
    rrca
    rrca
    and 31
    ld (ix+E_PCOL),a
    ld a,(ix+E_Y)
    ld b,a
    rrca
    rrca
    rrca
    and 31
    ld (ix+E_PROW),a
    ld a,(V_FW)
    ld d,a
    ld a,c
    and 7
    jr z,.nc
    inc d
.nc:ld (ix+E_PN),d
    ld a,b
    and 7
    ld b,a
    ld a,(V_DH)
    add a,b
    add a,7
    rrca
    rrca
    rrca
    and 31
    ld (ix+E_PR),a
    ; colour the cells that show background only (shadow attribute with black paper)
    ld a,b
    ld (V_TMP),a                ; y mod 8
    xor a
    ld (V_TMP+1),a              ; cell row index
.ar:ld a,(V_TMP+1)
    or a
    jr z,.first
    add a,a
    add a,a
    add a,a
    ld hl,V_TMP
    sub (hl)
.first:
    cp 4
    ld a,(ix+E_C1)
    jr c,.col
    ld a,(ix+E_C2)
.col:
    ld (V_TMP+2),a
    ld a,(V_TMP+1)
    add a,(ix+E_PROW)
    ld c,a
    ld b,(ix+E_PCOL)
    call AttrAddr
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    ld b,(ix+E_PN)
.ac:ld a,(de)
    and $38
    jr nz,.skip
    ld a,(V_TMP+2)
    and $47
    ld (hl),a
.skip:
    inc hl
    inc de
    djnz .ac
    ld a,(V_TMP+1)
    inc a
    ld (V_TMP+1),a
    cp (ix+E_PR)
    jr nz,.ar
    ret

; DrawHalf: HL = shifted data (rows * 4 bytes), V_DX / V_DY = position, V_DH = rows.
DrawHalf:
    ld a,(V_DY)
    ld c,a
    rrca
    rrca
    rrca
    and 31
    push hl
    call RowAddr
    ld a,(V_DX)
    rrca
    rrca
    rrca
    and 31
    add a,l
    ld e,a
    ld a,c
    and 7
    add a,h
    ld d,a
    pop hl
    ld a,(V_DH)
    ld (V_TMP+4),a          ; rows still to draw
    ld a,(V_DY)
    and 7
    ld c,a
    ld a,8
    sub c                   ; rows left in the first character row
.grp:
    ld c,a
    ld a,(V_TMP+4)
    cp c
    jr nc,.go
    ld c,a                  ; fewer rows left than the cell row offers
.go:sub c
    ld (V_TMP+4),a
.row:
    ld a,(de)
    and (hl)
    inc hl
    or (hl)
    inc hl
    ld (de),a
    inc de
    ld a,(de)
    and (hl)
    inc hl
    or (hl)
    inc hl
    ld (de),a
    dec de
    inc d
    dec c
    jr nz,.row
    ld a,(V_TMP+4)
    or a
    ret z
    ld a,d                  ; down into the next character row
    sub 8
    ld d,a
    ld a,e
    add a,32
    ld e,a
    jr nc,.nx
    ld a,d
    add a,8
    ld d,a
.nx:ld a,8
    jr .grp
