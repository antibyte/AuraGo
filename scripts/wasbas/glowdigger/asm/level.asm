; level.asm - cavern loading, tile drawing, animated tiles
; Cavern block: border, drain period, pip x, pip y, pip facing, guardian count, 32 attributes, 32 name chars,
; guardians (10 bytes each: kind x y dir lo hi spd c1 c2 extra), then the tile map as (count, id) runs ending with count 0.

; LoadLevel: A = cavern index. Decodes the cavern, sets up entities and draws it into the shadow screen.
LoadLevel:
    ld l,a
    ld h,0
    add hl,hl
    ld de,CAVTAB
    add hl,de
    ld e,(hl)
    inc hl
    ld d,(hl)
    ex de,hl
    push hl
    ld hl,ENT
    ld de,ENT+1
    ld bc,ESIZE*8-1
    ld (hl),0
    ldir
    pop hl
    ld a,(hl)
    ld (V_CBORD),a
    inc hl
    ld a,(V_SPEED)
    add a,a
    ld c,a
    ld a,(hl)
    sub c
    cp 4
    jr nc,.okd
    ld a,4
.okd:ld (V_BATTPER),a
    inc hl
    ld a,(hl)
    ld (ENT+E_X),a
    inc hl
    ld a,(hl)
    ld (ENT+E_Y),a
    inc hl
    ld a,(hl)
    ld (ENT+E_DIR),a
    inc hl
    ld a,(hl)
    ld (V_NGUARD),a
    inc hl
    ld de,ATTRTAB
    ld bc,32
    ldir
    ld (V_NAMEP),hl
    ld bc,32
    add hl,bc
    ld a,(V_NGUARD)
    or a
    jr z,.ng
    ld b,a
    ld ix,ENT+ESIZE
.g: ld a,(hl)
    ld (ix+E_KIND),a
    inc hl
    ld a,(hl)
    ld (ix+E_X),a
    inc hl
    ld a,(hl)
    ld (ix+E_Y),a
    inc hl
    ld a,(hl)
    ld (ix+E_DIR),a
    inc hl
    ld a,(hl)
    ld (ix+E_LO),a
    inc hl
    ld a,(hl)
    ld (ix+E_HI),a
    inc hl
    ld a,(hl)
    ld c,a
    ld a,(V_SPEED)
    or a
    jr z,.sp
    ld a,(ix+E_KIND)
    cp 5
    jr nc,.sp
    ld a,c
    cp 2
    jr c,.sp
    dec c
.sp:ld (ix+E_SPD),c
    inc hl
    ld a,(hl)
    ld (ix+E_C1),a
    inc hl
    ld a,(hl)
    ld (ix+E_C2),a
    inc hl
    ld a,(hl)
    ld (ix+E_PH),a
    inc hl
    ld de,ESIZE
    add ix,de
    djnz .g
.ng:ld de,TILEMAP
.rl:ld a,(hl)
    inc hl
    or a
    jr z,.rd
    ld b,a
    ld a,(hl)
    inc hl
.rf:ld (de),a
    inc de
    djnz .rf
    jr .rl
.rd:ld a,70                 ; Pip: bright yellow lamp, bright cyan body
    ld (ENT+E_C1),a
    ld a,69
    ld (ENT+E_C2),a
    ld a,J_GROUND
    ld (V_PJ),a
    xor a
    ld (V_HIDE),a
    ld (V_LIFTOPEN),a
    ld (V_CRCNT),a
    ld (V_PANIM),a
    ld a,BATT_MAX
    ld (V_BATT),a
    ld a,(V_BATTPER)
    ld (V_BATTCNT),a
    call RenderMap
    call ScanAnims
    jp AnimConvAll

; RenderMap: draws every tile of TILEMAP into the shadow screen.
RenderMap:
    ld hl,TILEMAP
    ld c,0
.r: ld b,0
.c: ld a,(hl)
    push hl
    push bc
    call DrawTileShadow
    pop bc
    pop hl
    inc hl
    inc b
    ld a,b
    cp 32
    jr nz,.c
    inc c
    ld a,c
    cp MAPH
    jr nz,.r
    ret

; DrawTileShadow: A = tile id, B = col, C = row.
DrawTileShadow:
    push bc
    push af
    ld l,a
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,TILEGFX
    add hl,de
    push hl
    call CellAddr
    ld a,h
    add a,SHADOW_HI
    ld d,a
    ld e,l
    pop hl
    ld b,8
.l: ld a,(hl)
    ld (de),a
    inc hl
    inc d
    djnz .l
    pop af
    pop bc
    push bc
    push af
    call AttrAddr
    ld a,h
    add a,SHADOW_HI
    ld h,a
    pop af
    ld e,a
    ld d,0
    push hl
    ld hl,ATTRTAB
    add hl,de
    ld a,(hl)
    pop hl
    ld (hl),a
    pop bc
    ret

; SetTile: A = new id, B = col, C = row. Updates the map, the shadow screen and the visible screen.
SetTile:
    push bc
    push af
    push bc
    call MapPtr
    pop bc
    pop af
    ld (hl),a
    push bc
    call DrawTileShadow
    pop bc
    call RestoreFull
    pop bc
    ret

; ScanAnims: counts crystals, finds animated tiles and the lift.
ScanAnims:
    xor a
    ld (V_NCRY),a
    ld (V_NCONV),a
    ld (V_CRYSTALS),a
    ld hl,TILEMAP
    ld c,0
.r: ld b,0
.c: ld a,(hl)
    cp T_CRYSTAL
    jr z,.cry
    cp T_CONVL
    jr z,.conv
    cp T_CONVR
    jr z,.conv
    cp T_LIFT
    jr z,.lift
.n: inc hl
    inc b
    ld a,b
    cp 32
    jr nz,.c
    inc c
    ld a,c
    cp MAPH
    jr nz,.r
    ret
.cry:
    ld a,(V_CRYSTALS)
    inc a
    ld (V_CRYSTALS),a
    ld a,(V_NCRY)
    cp 32
    jr nc,.n
    push hl
    push bc
    ld e,a
    ld d,0
    inc a
    ld (V_NCRY),a
    ex de,hl
    add hl,hl
    ld de,CRYLIST
    add hl,de
    pop bc
    pop de              ; DE = map pointer
    ld (hl),e
    inc hl
    ld (hl),d
    ex de,hl
    jr .n
.conv:
    ld a,(V_NCONV)
    cp 32
    jr nc,.n
    push hl
    push bc
    ld e,a
    ld d,0
    inc a
    ld (V_NCONV),a
    ld h,d
    ld l,e
    add hl,hl
    add hl,de
    ld de,CONVLIST
    add hl,de
    push hl
    call CellAddr
    ex de,hl
    pop hl
    ld (hl),e
    inc hl
    ld (hl),d
    inc hl
    pop bc
    pop de              ; map pointer
    ld a,(de)
    sub T_CONVL
    ld (hl),a
    ex de,hl
    jr .n
.lift:
    ld a,b
    ld (V_LIFTCOL),a
    ld a,c
    ld (V_LIFTROW),a
    jr .n

; ConvCell: IX -> conveyor entry (screen cell address, direction), V_TMP+6 = animation frame 0..3.
; Draws the frame into the screen cell and into the shadow copy.
ConvCell:
    ld a,(ix+2)
    add a,a
    add a,a
    ld e,a
    ld a,(V_TMP+6)
    add a,e
    ld l,a
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,CONVFR
    add hl,de
    ex de,hl            ; DE = frame bytes
    ld l,(ix+0)
    ld h,(ix+1)         ; HL = screen cell
    ld a,h
    add a,SHADOW_HI
    ld b,a
    ld c,l              ; BC = shadow cell
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ld a,(de)
    inc de
    ld (hl),a
    inc h
    ld (bc),a
    inc b
    ret

; AnimConvAll: draws the current conveyor frame into every conveyor cell (shadow and screen).
AnimConvAll:
    ld a,(V_NCONV)
    or a
    ret z
    ld b,a
    ld ix,CONVLIST
    ld a,(V_FRAME)
    rrca
    rrca
    and 3
    ld (V_TMP+6),a
.l: push bc
    call ConvCell
    pop bc
    inc ix
    inc ix
    inc ix
    djnz .l
    ret

; AnimConvPart: every frame a quarter of the conveyor cells (index = frame mod 4) takes the next animation frame, so
; the belts keep rolling without a long frame.
AnimConvPart:
    ld a,(V_NCONV)
    or a
    ret z
    ld c,a
    ld a,(V_FRAME)
    and 3
    ld b,a
    ld a,(V_FRAME)
    sub b
    rrca
    rrca
    and 3
    ld (V_TMP+6),a
    ld l,b
    ld h,0
    ld d,h
    ld e,l
    add hl,hl
    add hl,de
    ld de,CONVLIST
    add hl,de
    push hl
    pop ix
.l: ld a,b
    cp c
    ret nc
    push bc
    call ConvCell
    pop bc
    ld de,12
    add ix,de
    ld a,b
    add a,4
    ld b,a
    jr .l

; AnimTiles: pulses the crystals, rolls the conveyors. Called every game frame.
AnimTiles:
    call AnimConvPart
    ld a,(V_FRAME)
    and 1
    ret nz
    ld a,(V_NCRY)
    or a
    ret z
    ld b,a
    ld ix,CRYLIST
    ld a,(V_FRAME)
    rrca
    rrca
    ld (V_TMP+6),a
    ld c,0
.l: push bc
    ld l,(ix+0)
    ld h,(ix+1)
    ld a,(hl)
    cp T_CRYSTAL
    jr nz,.skip
    ld a,h
    sub 4               ; map pointer -> attribute address
    ld h,a
    ld a,(V_TMP+6)
    add a,c
    add a,c
    and 7
    ld e,a
    ld d,0
    push hl
    ld hl,CRYPAL
    add hl,de
    ld a,(hl)
    pop hl
    ld (hl),a
    ld d,a
    ld a,h
    add a,SHADOW_HI
    ld h,a
    ld (hl),d
.skip:
    pop bc
    inc c
    inc ix
    inc ix
    djnz .l
    ret

; OpenLift: replaces the closed door by the open one.
OpenLift:
    ld a,1
    ld (V_LIFTOPEN),a
    ld a,(V_LIFTCOL)
    ld b,a
    ld a,(V_LIFTROW)
    ld c,a
    ld a,T_LIFTOPEN
    call SetTile
    inc b
    ld a,T_LIFTOPEN+1
    call SetTile
    dec b
    inc c
    ld a,T_LIFTOPEN+2
    call SetTile
    inc b
    ld a,T_LIFTOPEN+3
    jp SetTile

; OpenDoors: removes every door tile of the cavern (a switch was pressed).
OpenDoors:
    ld hl,TILEMAP
    ld bc,MAPW*MAPH
.l: ld a,(hl)
    cp T_DOOR
    call z,.door
    inc hl
    dec bc
    ld a,b
    or c
    jr nz,.l
    ret
.door:
    push hl
    push bc
    ld a,l
    and 31
    ld b,a
    ld a,h
    sub TILEMAP>>8
    add a,a
    add a,a
    add a,a
    ld c,a
    ld a,l
    rlca
    rlca
    rlca
    and 7
    add a,c
    ld c,a
    xor a
    call SetTile
    pop bc
    pop hl
    ret

; CopyRow: B = row. Copies one character row of the shadow screen to the screen (bitmap and attributes).
CopyRow:
    push bc
    ld a,b
    call RowAddr
    ld b,8
.l: push bc
    push hl
    ld d,h
    ld e,l
    ld a,h
    add a,SHADOW_HI
    ld h,a
    ld bc,32
    ldir
    pop hl
    inc h
    pop bc
    djnz .l
    pop bc
    ; attribute row: $5800 + row * 32
    ld l,b
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    add hl,hl
    add hl,hl
    ld de,$5800
    add hl,de
    ld d,h
    ld e,l
    ld a,h
    add a,SHADOW_HI
    ld h,a
    ld bc,32
    ldir
    ret
