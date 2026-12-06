; util.asm - screen addressing, text, score, input

; RowAddr: A = character row (0..23) -> HL = screen address of its first scanline, column 0.
RowAddr:
    add a,a
    ld e,a
    ld d,0
    ld hl,ROWADDR
    add hl,de
    ld a,(hl)
    inc hl
    ld h,(hl)
    ld l,a
    ret

; CellAddr: B = col, C = row -> HL = bitmap address of scanline 0 (B, C kept).
CellAddr:
    ld a,c
    call RowAddr
    ld a,l
    add a,b
    ld l,a
    ret

; AttrAddr: B = col, C = row -> HL = attribute address (B, C kept).
AttrAddr:
    ld a,c
    rrca
    rrca
    rrca
    ld l,a
    and 3
    or $58
    ld h,a
    ld a,l
    and $E0
    or b
    ld l,a
    ret

; GetTileCR: B = col, C = row -> A = tile id (rock outside the map). Destroys HL.
GetTileCR:
    ld a,c
    cp MAPH
    jr nc,.out
    rrca
    rrca
    rrca
    ld h,a
    and $E0
    or b
    ld l,a
    ld a,h
    and 3
    add a,TILEMAP>>8
    ld h,a
    ld a,(hl)
    ret
.out:
    ld a,T_ROCK
    ret

; MapPtr: B = col, C = row -> HL = address in the tile map (no range check).
MapPtr:
    ld a,c
    rrca
    rrca
    rrca
    ld h,a
    and $E0
    or b
    ld l,a
    ld a,h
    and 3
    add a,TILEMAP>>8
    ld h,a
    ret

; FlagsOf: A = tile id -> A = tile flags.
FlagsOf:
    ld l,a
    ld h,TFLAGS>>8
    ld a,(hl)
    ret

; AnyFlagH: B = first col, D = last col, C = row, E = mask -> A <> 0 (NZ) when a tile in the span has a flag of E.
AnyFlagH:
.l: push bc
    call GetTileCR
    call FlagsOf
    and e
    pop bc
    ret nz
    inc b
    ld a,d
    cp b
    jr nc,.l
    xor a
    ret

; AnyFlagV: B = col, C = first row, D = last row, E = mask -> NZ when a tile in the span has a flag of E.
AnyFlagV:
.l: push bc
    call GetTileCR
    call FlagsOf
    and e
    pop bc
    ret nz
    inc c
    ld a,d
    cp c
    jr nc,.l
    xor a
    ret

; Cls: A = attribute. Clears the whole screen bitmap and sets all attributes.
Cls:
    ld hl,$4000
    ld de,$4001
    ld bc,6143
    ld (hl),0
    ldir
    ld hl,$5800
    ld de,$5801
    ld bc,767
    ld (hl),a
    ldir
    ret

; PrintChar: A = char (32..95), DE = bitmap address of the cell; uses V_PATTR. Returns DE + 1.
PrintChar:
    sub 32
    ld l,a
    ld h,0
    add hl,hl
    add hl,hl
    add hl,hl
    ld bc,FONT
    add hl,bc
; DrawGlyph: HL = 8 bitmap bytes, DE = bitmap address of the cell, V_PATTR = attribute. Returns DE + 1.
DrawGlyph:
    push de
    ld b,8
.l: ld a,(hl)
    ld (de),a
    inc hl
    inc d
    djnz .l
    pop de
    ld a,d
    rrca
    rrca
    rrca
    and 3
    or $58
    ld h,a
    ld l,e
    ld a,(V_PATTR)
    ld (hl),a
    inc de
    ret

; PutChar: A = char; draws at V_PDEST and advances.
PutChar:
    ld de,(V_PDEST)
    call PrintChar
    ld (V_PDEST),de
    ret

; PrintStr: HL -> col, row, attr, characters, 0.
PrintStr:
    ld c,(hl)
    inc hl
    ld b,(hl)
    inc hl
    ld a,(hl)
    inc hl
    ld (V_PATTR),a
    push hl
    ld a,b
    call RowAddr
    ld a,l
    add a,c
    ld l,a
    ld (V_PDEST),hl
    pop hl
.l: ld a,(hl)
    or a
    ret z
    inc hl
    push hl
    call PutChar
    pop hl
    jr .l

; PrintAt: set up the destination only. B = col, C = row, A = attr.
PrintAt:
    ld (V_PATTR),a
    call CellAddr
    ld (V_PDEST),hl
    ret

; PrintBCD: HL -> 3 bytes packed BCD (little endian); prints 6 digits at V_PDEST.
PrintBCD:
    inc hl
    inc hl
    ld b,3
.l: ld a,(hl)
    dec hl
    push hl
    push bc
    push af
    rrca
    rrca
    rrca
    rrca
    and $0F
    add a,'0'
    call PutChar
    pop af
    and $0F
    add a,'0'
    call PutChar
    pop bc
    pop hl
    djnz .l
    ret

; PrintDec2: A = 0..99 binary; prints two digits at V_PDEST.
PrintDec2:
    ld b,'0'-1
.t: inc b
    sub 10
    jr nc,.t
    add a,10+'0'
    push af
    ld a,b
    call PutChar
    pop af
    jp PutChar

; AddScore: BC = packed BCD amount (e.g. $0100 = 100). Updates the high score.
AddScore:
    ld hl,V_SCORE
    ld a,(hl)
    add a,c
    daa
    ld (hl),a
    inc hl
    ld a,(hl)
    adc a,b
    daa
    ld (hl),a
    inc hl
    ld a,(hl)
    adc a,0
    daa
    ld (hl),a
    ; fall through: raise the high score if beaten
HiCheck:
    ld de,V_SCORE+2
    ld hl,V_HI+2
    ld b,3
.c: ld a,(de)
    cp (hl)
    jr c,.done
    jr nz,.new
    dec de
    dec hl
    djnz .c
    jr .done
.new:
    ld hl,V_SCORE
    ld de,V_HI
    ld bc,3
    ldir
.done:
    ret

; ReadKeys: V_KEYS = left, right, jump, music, pause, start; V_KEDGE = newly pressed bits.
ReadKeys:
    ld c,0
    ld a,$DF
    in a,($FE)
    ld d,a
    bit 0,d             ; P = right
    jr nz,.p
    set 1,c
.p: bit 1,d             ; O = left
    jr nz,.o
    set 0,c
.o: ld a,$F7
    in a,($FE)
    bit 4,a             ; 5 = left
    jr nz,.five
    set 0,c
.five:
    ld a,$EF
    in a,($FE)
    bit 2,a             ; 8 = right
    jr nz,.eight
    set 1,c
.eight:
    ld a,$7F
    in a,($FE)
    ld d,a
    bit 0,d             ; SPACE = jump / start
    jr nz,.sp
    set 2,c
    set 5,c
.sp:bit 2,d             ; M = music
    jr nz,.m
    set 3,c
.m: ld a,$FE            ; bottom row Z X C V = jump
    in a,($FE)
    and $1E
    cp $1E
    jr z,.bot
    set 2,c
.bot:
    ld a,$BF
    in a,($FE)
    ld d,a
    bit 4,d             ; H = pause
    jr nz,.h
    set 4,c
.h: bit 0,d             ; ENTER = start
    jr nz,.en
    set 5,c
.en:
    in a,($1F)          ; Kempston: right 1, left 2, down 4, up 8, fire 16
    ld d,a
    and $E0
    jr nz,.nok
    bit 0,d
    jr z,.k1
    set 1,c
.k1:bit 1,d
    jr z,.k2
    set 0,c
.k2:bit 3,d
    jr z,.k3
    set 2,c
.k3:bit 4,d
    jr z,.nok
    set 2,c
    set 5,c
.nok:
    ld a,c
    ld (V_KEYS),a
    ld hl,V_KPREV
    ld b,(hl)
    ld (hl),a
    ld a,b
    cpl
    and c
    ld (V_KEDGE),a
    ret
