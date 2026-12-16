; SPDX-License-Identifier: MIT
; One 40-column physical row at a time. Keep public pointers useful to callers.
reverse = $c7
screenpage = $0288
screenchar = $d7
linepos = $029b
linelen = $029c
linebuf = $033c

.org $eaa0
init_screen:
    lda #0
    sta $d015
    sta reverse
    sta linelen
    sta linepos
    sta $cc
    sta $cf
    lda #14
    sta pen
    sta $d020
    lda #6
    sta $d021
    lda #$1b
    sta $d011
    lda #8
    sta $d016
    lda #$15
    sta $d018
    lda #4
    sta screenpage
    jsr clear_channels
    jsr clear_display
    ; A long frame passes raster 280. IRQ frequency is 60 Hz on both models.
    lda #0
    sta $02a6
detect_lower:
    bit $d011
    bpl detect_lower
detect_wrap:
    bit $d011
    bpl short_frame
    lda $d012
    cmp #24
    bcc detect_wrap
    inc $02a6
    lda #$25
    ldx #$40
    bne set_period
short_frame:
    lda #$94
    ldx #$42
set_period:
    sta $dc04
    stx $dc05
    lda #$81
    sta $dc0d
    lda #$11
    sta $dc0e
    rts

clear_display:
    jsr home
clear_row_loop:
    jsr erase_row
    ldx row
    lda rowptr+1
    ora #$80
    sta $d9,x
    inc row
    jsr pointers
    lda row
    cmp #25
    bcc clear_row_loop
    lda #$ff
    sta $f2
home:
    lda #0
    sta row
    sta col
    jmp pointers
erase_row:
    ldy #39
erase_more:
    lda #32
    sta (rowptr),y
    lda pen
    sta (colorptr),y
    dey
    bpl erase_more
    rts

plot:
    bcs plot_get
    cpx #25
    bcs plot_bad
    cpy #40
    bcs plot_bad
    stx row
    sty col
    jsr pointers
plot_get:
    ldx row
    ldy col
    clc
plot_bad:
    rts
pointers:
    lda row
    asl
    asl
    adc row
    sta rowptr
    lda #0
    asl rowptr
    rol
    asl rowptr
    rol
    asl rowptr
    rol
    pha
    clc
    adc screenpage
    sta rowptr+1
    pla
    clc
    adc #$d8
    sta colorptr+1
    lda rowptr
    sta colorptr
    lda #39
    sta $d5
    rts

scroll:
    jsr home
scroll_row:
    ldy #0
scroll_cell:
    tya
    clc
    adc #40
    tay
    lda (rowptr),y
    pha
    lda (colorptr),y
    tax
    tya
    sec
    sbc #40
    tay
    txa
    sta (colorptr),y
    pla
    sta (rowptr),y
    iny
    cpy #40
    bne scroll_cell
    inc row
    jsr pointers
    lda row
    cmp #24
    bcc scroll_row
    jmp erase_row

; Preserve the three argument registers across CHROUT.
write_char:
    pha
    txa
    pha
    tya
    pha
    tsx
    lda $0103,x
    ldx output
    cpx #3
    beq to_screen
    jsr iec_out
    jmp restore_regs
to_screen:
    jsr render
    clc
restore_regs:
    pla
    tay
    pla
    tax
    pla
    rts
render:
    cmp #32
    bcc control
    cmp #128
    bcc printable
    cmp #160
    bcc control
printable:
    cmp #$40
    bcc place
    cmp #$60
    bcc letters
    cmp #$80
    bcc graphics
    cmp #$c0
    bcc shifted
    cmp #$ff
    beq pi_symbol
shifted:
    and #$7f
    ora #$40
    bne place
graphics:
    sec
    sbc #32
    bne place
letters:
    and #31
    jmp place
pi_symbol:
    lda #94
place:
    ora reverse
    ldy col
    sta (rowptr),y
    lda pen
    sta (colorptr),y
move_right:
    inc col
    lda col
    cmp #40
    bcs newline
    rts
control:
    ldx #15
find_color:
    cmp colors,x
    beq set_color
    dex
    bpl find_color
    cmp #13
    beq carriage
    cmp #141
    beq carriage
    cmp #147
    jeq clear_display
    cmp #19
    jeq home
    cmp #29
    beq move_right
    cmp #157
    beq move_left
    cmp #20
    beq delete_char
    cmp #148
    beq insert_char
    cmp #17
    beq down
    cmp #145
    beq up
    cmp #18
    beq rev_on
    cmp #146
    beq rev_off
    cmp #14
    jeq lower_case
    cmp #142
    jeq upper_case
    rts
set_color:
    stx pen
    rts
rev_on:
    lda #128
    sta reverse
    rts
rev_off:
    lda #0
    sta reverse
    rts
carriage:
    jsr rev_off
newline:
    lda #0
    sta col
down:
    inc row
    lda row
    cmp #25
    jcs scroll
    jmp pointers
up:
    lda row
    beq no_move
    dec row
    jmp pointers
move_left:
    lda col
    bne left_one
    lda row
    beq no_move
    jsr up
    lda #40
    sta col
left_one:
    dec col
no_move:
    rts
delete_char:
    jsr move_left
    ldy col
shift_left:
    cpy #39
    beq blank
    iny
    lda (rowptr),y
    dey
    sta (rowptr),y
    iny
    lda (colorptr),y
    dey
    sta (colorptr),y
    iny
    bne shift_left
insert_char:
    ldy #39
shift_right:
    cpy col
    beq blank
    dey
    lda (rowptr),y
    iny
    sta (rowptr),y
    dey
    lda (colorptr),y
    iny
    sta (colorptr),y
    dey
    bpl shift_right
blank:
    lda #32
    sta (rowptr),y
    lda pen
    sta (colorptr),y
    rts
lower_case:
    lda $d018
    ora #2
    sta $d018
    rts
upper_case:
    lda $d018
    and #253
    sta $d018
    rts
colors:
    .byte 144,5,28,159,156,30,31,158,129,149,150,151,152,153,154,155

; CHRIN returns one character at a time from the edited logical line.
read_char:
    lda input
    cmp #4
    jcs iec_in
    lda linepos
    cmp linelen
    bcc return_char
    ldx #0
    stx linelen
    stx linepos
    stx $cc
edit_next:
    ldy col
    lda (rowptr),y
    sta screenchar
await_key:
    ldy col
    lda clock+2
    and #32
    beq unlit
    lda #128
unlit:
    eor screenchar
    sta (rowptr),y
    jsr getin
    beq await_key
    pha
    ldy col
    lda screenchar
    sta (rowptr),y
    pla
    ldx linelen
    cmp #13
    beq accept_line
    cmp #20
    beq rubout
    cmp #32
    bcc echo
    cmp #128
    bcs echo
    cpx #79
    bcs edit_next
    sta linebuf,x
    inc linelen
echo:
    jsr cout
    jmp edit_next
rubout:
    cpx #0
    beq edit_next
    dec linelen
    jmp echo
accept_line:
    sta linebuf,x
    inc linelen
    inc $cc
    jsr cout
return_char:
    ldx linepos
    lda linebuf,x
    inc linepos
    clc
    rts
