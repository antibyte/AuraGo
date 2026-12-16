; SPDX-License-Identifier: MIT
; One sample per jiffy. The IRQ never uses the application's scratch pointers.
modifiers = $028d
lastmod = $028e
repeat = $028a
repeatwait = $028c
current = $cb
previous = $c5
.org $ee00
poll_char:
    lda input
    cmp #4
    jcs iec_in
    php
    sei
    ldx keycount
    beq empty_queue
    lda keybuf
    pha
    ldx #0
    dec keycount
key_shift:
    cpx keycount
    bcs shifted_keys
    lda keybuf+1,x
    sta keybuf,x
    inx
    bne key_shift
shifted_keys:
    pla
    plp
    clc
    ora #0
    rts
empty_queue:
    plp
    clc
    lda #0
    rts

scan:
    lda #0
    sta modifiers
    lda #64
    sta current
    ldx #0
row_scan:
    txa
    lsr
    lsr
    lsr
    tay
    lda masks,y
    sta $dc00
    lda $dc01
    ldy #8
bit_scan:
    lsr
    bcs skip_bit
    pha
    cpx #15
    beq shift_down
    cpx #52
    beq shift_down
    cpx #58
    beq ctrl_down
    cpx #61
    beq logo_down
    stx current
    jmp end_key
ctrl_down:
    lda #4
    bne mark_key
logo_down:
    lda #2
    bne mark_key
shift_down:
    lda #1
mark_key:
    ora modifiers
    sta modifiers
end_key:
    pla
skip_bit:
    inx
    dey
    bne bit_scan
    cpx #64
    bcc row_scan
    lda #$ff
    sta $dc00
    lda modifiers
    cmp #3
    bne update_mod
    cmp lastmod
    beq update_mod
    lda $d018
    eor #2
    sta $d018
update_mod:
    lda modifiers
    sta lastmod
    ldx current
    cpx previous
    bne key_changed
    cpx #64
    beq scan_done
    bit repeat
    bvs scan_done
    bmi autorepeat
    cpx #60
    beq autorepeat
    cpx #0
    beq autorepeat
    cpx #2
    beq autorepeat
    cpx #7
    bne scan_done
autorepeat:
    dec repeatwait
    bne scan_done
    lda #4
    sta repeatwait
    bne decode_key
key_changed:
    stx previous
    cpx #64
    beq scan_done
    lda #20
    sta repeatwait
decode_key:
    lda modifiers
    and #1
    beq no_shift
    lda shifted_keys_map,x
    bne enqueue
no_shift:
    lda normal_keys,x
    ldy modifiers
    cpy #4
    bne enqueue
    and #31
enqueue:
    ldy keycount
    cpy maxkeys
    bcs scan_done
    cpy #10
    bcs scan_done
    sta keybuf,y
    inc keycount
scan_done:
    rts
masks:
    .byte 254,253,251,247,239,223,191,127
normal_keys:
    .byte 20,13,29,136,133,134,135,17
    .text "3WA4ZSE"
    .byte 0
    .text "5RD6CFTX7YG8BHUV"
    .text "9IJ0MKON+PL-.:@,"
    .byte 92,42,59,19,0,61,94,47
    .byte 49,95,0,50,32,0,81,3
shifted_keys_map:
    .byte 148,141,157,140,137,138,139,145
    .byte 35,215,193,36,218,211,197,0
    .byte 37,210,196,38,195,198,212,216
    .byte 39,217,199,40,194,200,213,214
    .byte 41,201,202,48,205,203,207,206
    .byte 219,208,204,221,62,91,186,60
    .byte 169,192,93,147,0,61,222,63
    .byte 33,95,0,34,160,0,209,131
