; SPDX-License-Identifier: MIT
; Run from BASIC with SYS 4096. Use only documented instructions so the
; same PRG can also be loaded on a second 6502 implementation.
.org $1000
results = $c010
start:
    php
    sei
    cld
    ldx #9
    lda #0
clear_results:
    sta results,x
    dex
    bpl clear_results

    clc
    lda #127
    adc #1
    bvc decimal
    bpl decimal
    bcs decimal
    cmp #128
    bne decimal
    inc results
decimal:
    sed
    sec
    lda #$79
    adc #0
    bvc binary
    bpl binary
    bcs binary
    cmp #$80
    bne binary
    sec
    lda #0
    sbc #1
    bcs binary
    cmp #$99
    bne binary
    inc results+1
binary:
    cld
    tsx
    stx initial_sp
    lda #$57
    jsr stack_test
    cmp #$57
    bne check_banks
    tsx
    cpx initial_sp
    bne check_banks
    inc results+2

check_banks:
    ; Preserve the old RAM byte and port even on a failed assertion.
    lda $01
    sta port
    lda $a000
    sta rom_byte
    lda #$30
    sta $01
    lda $a000
    pha
    lda port
    sta $01
    lda rom_byte
    eor #$ff
    sta $a000
    lda $a000
    cmp rom_byte
    bne restore
    lda #$30
    sta $01
    lda $a000
    eor #$ff
    cmp rom_byte
    bne restore
    inc results+3
restore:
    lda #$30
    sta $01
    pla
    sta $a000
    lda port
    sta $01

    lda $d020
    pha
    lda #3
    sta $d060
    lda $d020
    cmp #$f3
    bne restore_border
    lda $d02f
    cmp #255
    bne restore_border
    inc results+4
restore_border:
    pla
    sta $d020
    lda $d800
    pha
    lda #$a5
    sta $d800
    lda $d800
    and #15
    cmp #5
    bne restore_color
    inc results+5
restore_color:
    pla
    sta $d800
    lda $dc02
    pha
    lda #$55
    sta $dc12
    lda $dc02
    cmp #$55
    bne restore_cia
    inc results+6
restore_cia:
    pla
    sta $dc02

    jsr $ffed
    cpx #40
    bne check_cursor
    cpy #25
    bne check_cursor
    inc results+7
check_cursor:
    sec
    jsr $fff0
    stx old_row
    sty old_col
    ldx #7
    ldy #9
    clc
    jsr $fff0
    sec
    jsr $fff0
    cpx #7
    bne restore_cursor
    cpy #9
    bne restore_cursor
    inc results+8
restore_cursor:
    ldx old_row
    ldy old_col
    clc
    jsr $fff0
    jsr $fff3
    cpx #0
    bne done
    cpy #$dc
    bne done
    inc results+9
done:
    ldx #42
    ldy #24
    lda #66
    plp
    rts
stack_test:
    pha
    lda #0
    pla
    rts
initial_sp:
    .byte 0
old_row:
    .byte 0
old_col:
    .byte 0
port:
    .byte 0
rom_byte:
    .byte 0
