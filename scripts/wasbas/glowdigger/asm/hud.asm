; hud.asm - the three rows under the cavern: name banner, battery, score, lives

HUD_BANNER  equ $4F             ; bright white on blue
HUD_TEXT    equ $47             ; white on black

; DrawHudStatic: banner row 21, labels and counters on rows 22 and 23.
DrawHudStatic:
    ld b,0
    ld c,21
    ld a,HUD_BANNER
    call PrintAt
    ld hl,(V_NAMEP)
    ld b,32
.n: ld a,(hl)
    inc hl
    push hl
    push bc
    call PutChar
    pop bc
    pop hl
    djnz .n
    ld hl,TXT_HUD1
    call PrintStr
    ld hl,TXT_HUD2
    call PrintStr
    ld hl,TXT_HUD3
    call PrintStr
    ld b,9
    ld c,23
    ld a,HUD_TEXT
    call PrintAt
    ld hl,TXT_CAVERN
    call PrintStrHere
    ld a,(V_LEVEL)
    inc a
    call PrintDec2
    call HudScore
    call HudLives
    jp DrawBattery

; PrintStrHere: HL -> characters, 0; at V_PDEST.
PrintStrHere:
.l: ld a,(hl)
    or a
    ret z
    inc hl
    push hl
    call PutChar
    pop hl
    jr .l

; HudScore: score and high score digits.
HudScore:
    ld b,25
    ld c,22
    ld a,HUD_TEXT
    call PrintAt
    ld hl,V_SCORE
    call PrintBCD
    ld b,25
    ld c,23
    ld a,$46
    call PrintAt
    ld hl,V_HI
    jp PrintBCD

; HudLives: one icon per remaining life (up to 6).
HudLives:
    ld b,0
.l: push bc
    ld c,23
    call CellAddr
    ex de,hl
    ld a,(V_LIVES)
    cp b
    ld hl,BLANKICON
    jr c,.d
    jr z,.d
    ld hl,LIFEICON
.d: ld a,$46
    ld (V_PATTR),a
    call DrawGlyph
    pop bc
    inc b
    ld a,b
    cp 6
    jr nz,.l
    ret

; DrawBattery: bar of 13 cells at row 22, columns 5..17, V_BATT / 2 pixels long.
DrawBattery:
    ld a,(V_BATT)
    ld c,68                 ; bright green
    cp 112
    jr nc,.col
    ld c,70                 ; bright yellow
    cp 56
    jr nc,.col
    ld c,66                 ; bright red
    cp 28
    jr nc,.col
    ld c,66+128             ; flashing red
.col:
    ld a,c
    ld (V_TMP+7),a
    ld a,(V_BATT)
    srl a
    ld (V_TMP+6),a
    ld hl,$50C5             ; row 22, column 5
    ld de,$5AC5
    ld b,13
.cell:
    push bc
    ld a,(V_TMP+6)
    cp 8
    jr c,.part
    sub 8
    ld (V_TMP+6),a
    ld c,$FF
    jr .draw
.part:
    ld c,0
    or a
    jr z,.draw
    ld b,a
    ld a,8
    sub b
    ld b,a
    ld c,$FF
.sh:sla c
    djnz .sh
    xor a
    ld (V_TMP+6),a
.draw:
    push hl
    ld (hl),0
    inc h
    ld (hl),$7E
    inc h
    ld (hl),c
    inc h
    ld (hl),c
    inc h
    ld (hl),c
    inc h
    ld (hl),c
    inc h
    ld (hl),$7E
    inc h
    ld (hl),0
    pop hl
    ld a,(V_TMP+7)
    ld (de),a
    inc l
    inc e
    pop bc
    djnz .cell
    ret
