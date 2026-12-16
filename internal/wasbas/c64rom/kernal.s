; SPDX-License-Identifier: MIT
; Reset, clocks, vectors and logical devices. All addresses are CPU addresses.
status = $90
input = $99
output = $9a
nfiles = $98
clock = $a0
namelen = $b7
lfn = $b8
second = $b9
device = $ba
nameptr = $bb
keycount = $c6
rowptr = $d1
col = $d3
row = $d6
colorptr = $f3
vecptr = $c3
keybuf = $0277
pen = $0286
maxkeys = $0289
filelist = $0259
devlist = $0263
seclist = $026d
cin = $ffcf
cout = $ffd2
getin = $ffe4
stop = $ffe1

.org $e000
power:
    sei
    cld
    ldx #255
    txs
    lda #$2f
    sta $00
    lda #$37
    sta $01
    ldx #4
cart_next:
    lda $8004,x
    cmp cartridge,x
    bne no_cart
    dex
    bpl cart_next
    jmp ($8000)
cartridge:
    .byte $c3,$c2,$cd,$38,$30
no_cart:
    jsr init_io
    jsr init_memory
    jsr defaults
    jsr init_screen
    cli
    jmp ($a000)

init_io:
    lda #$7f
    sta $dc0d
    sta $dd0d
    lda $dc0d
    lda $dd0d
    lda #0
    sta $dc0e
    sta $dc0f
    sta $dd0e
    sta $dd0f
    sta $dc03
    sta $dd03
    sta $d01a
    sta $d418
    lda #$ff
    sta $dc02
    sta $dc00
    lda #3
    sta $dd00
    lda #$3f
    sta $dd02
    rts

init_memory:
    ldx #0
    txa
clear_system:
    sta $0200,x
    sta $0300,x
    cpx #2
    bcc memory_keep
    sta $00,x
memory_keep:
    inx
    bne clear_system
    lda #4
    sta $0288
    lda #8
    sta $0282
    lda #$a0
    sta $0284
    lda #10
    sta maxkeys
    lda #$ff
    sta $91
    lda #64
    sta $c5
    sta $cb
    jmp clear_channels

; IRQ and BRK handlers receive stacked A/X/Y. NMI vectors own their stack.
interrupt:
    pha
    txa
    pha
    tya
    pha
    cld
    tsx
    lda $0104,x
    and #16
    bne dispatch_brk
    jmp ($0314)
dispatch_brk:
    jmp ($0316)
tick:
    jsr $ffea
    jsr $ff9f
    lda $dc0d
    jmp $ea81
default_brk:
    jsr defaults
    jmp ($a002)
nmi_service:
    pha
    lda $dd0d
    bmi nmi_done
    lda $91
    bpl default_brk
nmi_done:
    pla
    rti

; The API vector table can be read or replaced as a single unit.
defaults:
    ldx #<vectors
    ldy #>vectors
    clc
vector_io:
    php
    sei
    stx vecptr
    sty vecptr+1
    ldy #31
    bcs copy_out
copy_in:
    lda (vecptr),y
    sta $0314,y
    dey
    bpl copy_in
    plp
    rts
copy_out:
    lda $0314,y
    sta (vecptr),y
    dey
    bpl copy_out
    plp
    rts
vectors:
    .word $ea31,default_brk,$fe47,open_file,close_file,select_in,select_out,clear_channels
    .word read_char,write_char,stop_key,poll_char,close_all,default_brk,load_file,save_file

message:
    sta $9d
    jmp read_status
timeout:
    sta $0285
    rts
mem_top:
    bcs top_get
    stx $0283
    sty $0284
top_get:
    ldx $0283
    ldy $0284
    rts
mem_bottom:
    bcs bottom_get
    stx $0281
    sty $0282
bottom_get:
    ldx $0281
    ldy $0282
    rts

; TI is a big-endian counter in RAM, with the low byte in A at the API.
set_time:
    php
    sei
    sty clock
    stx clock+1
    sta clock+2
    plp
    rts
read_time:
    php
    sei
    ldy clock
    ldx clock+1
    lda clock+2
    plp
    rts
advance_time:
    inc clock+2
    bne clock_limit
    inc clock+1
    bne clock_limit
    inc clock
clock_limit:
    lda clock
    cmp #$4f
    bcc sample_stop
    bne midnight
    lda clock+1
    cmp #$1a
    bcc sample_stop
    bne midnight
midnight:
    lda #0
    sta clock
    sta clock+1
    sta clock+2
sample_stop:
    lda #$7f
    sta $dc00
    lda $dc01
    sta $91
    lda #$ff
    sta $dc00
    rts
stop_key:
    lda $91
    bmi not_stopped
    jsr clear_channels
    lda #0
    sta keycount
not_stopped:
    rts

read_status:
    lda status
    rts
set_lfs:
    sta lfn
    stx device
    sty second
    rts
set_name:
    sta namelen
    stx nameptr
    sty nameptr+1
    rts

; The three ten-byte tables use the usual page-two addresses.
find_file:
    ldx nfiles
find_again:
    dex
    bmi find_done
    cmp filelist,x
    bne find_again
find_done:
    rts
open_file:
    lda #0
    sta status
    lda lfn
    beq invalid_file
    jsr find_file
    bpl already_open
    ldx nfiles
    cpx #10
    bcs too_many
    lda device
    cmp #4
    bcs open_serial
    cmp #1
    beq absent
    cmp #2
    beq absent
    bne register_file
open_serial:
    jsr iec_open
    bcs absent
register_file:
    ldx nfiles
    lda lfn
    sta filelist,x
    lda device
    sta devlist,x
    lda second
    sta seclist,x
    inc nfiles
    clc
    rts
too_many:
    lda #1
    sec
    rts
already_open:
    lda #2
    sec
    rts
invalid_file:
    lda #3
    sec
    rts
absent:
    lda #$80
    sta status
    lda #5
    sec
    rts
close_file:
    jsr find_file
    bmi file_ok
    jsr select_file
    lda device
    cmp #4
    bcc remove_file
    txa
    pha
    jsr iec_close
    pla
    tax
remove_file:
    dec nfiles
    ldy nfiles
    lda filelist,y
    sta filelist,x
    lda devlist,y
    sta devlist,x
    lda seclist,y
    sta seclist,x
file_ok:
    clc
    rts
select_file:
    lda devlist,x
    sta device
    lda seclist,x
    sta second
    rts
select_in:
    txa
    jsr find_file
    bmi invalid_file
    jsr select_file
    lda device
    cmp #4
    bcc select_input
    jsr iec_read_channel
    bcs absent
select_input:
    lda device
    sta input
    clc
    rts
select_out:
    txa
    jsr find_file
    bmi invalid_file
    jsr select_file
    lda device
    beq bad_output
    cmp #4
    bcc select_output
    jsr iec_write_channel
    bcs absent
select_output:
    lda device
    sta output
    clc
    rts
bad_output:
    lda #7
    sec
    rts
close_all:
    lda #0
    sta nfiles
clear_channels:
    lda input
    cmp #4
    bcc check_output
    jsr untalk
check_output:
    lda output
    cmp #4
    bcc reset_channels
    jsr unlisten
reset_channels:
    lda #3
    sta output
    lda #0
    sta input
    clc
    rts

; Stable entry addresses used directly by machine-language software.
.org $e37b
    jmp warm
.org $e386
    jmp warm
.org $e394
    jmp cold
.org $e453
    jmp basic_vectors
.org $e500
    ldx #0
    ldy #$dc
    rts
    ldx #40
    ldy #25
    rts
    jmp plot
.org $e518
    jmp init_screen
.org $e544
    jmp clear_display
.org $e566
    jmp home
.org $e5cd
    jmp read_char
.org $e716
    jmp write_char
.org $ea31
    jmp tick
.org $ea7e
    lda $dc0d
    pla
    tay
    pla
    tax
    pla
    rti
.org $ea87
    jmp scan
.org $fce2
    jmp power
.org $fd15
    jmp defaults
.org $fd50
    jmp init_memory
.org $fda3
    jmp init_io
.org $fe43
    jmp ($0318)
.org $fe47
    jmp nmi_service
.org $fe66
    jmp default_brk
.org $febc
    pla
    tay
    pla
    tax
    pla
    rti
.org $ff48
    jmp interrupt
.org $ff5b
    jmp init_screen

.org $ff80
    .byte $80
    jmp $ff5b
    jmp $fda3
    jmp $fd50
    jmp $fd15
    jmp vector_io
    jmp message
    jmp secondary
    jmp talk_sa
    jmp mem_top
    jmp mem_bottom
    jmp $ea87
    jmp timeout
    jmp iec_in
    jmp iec_out
    jmp untalk
    jmp unlisten
    jmp listen
    jmp talk
    jmp read_status
    jmp set_lfs
    jmp set_name
    jmp ($031a)
    jmp ($031c)
    jmp ($031e)
    jmp ($0320)
    jmp ($0322)
    jmp ($0324)
    jmp ($0326)
    jmp ($0330)
    jmp ($0332)
    jmp set_time
    jmp read_time
    jmp ($0328)
    jmp ($032a)
    jmp ($032c)
    jmp advance_time
    jmp $e505
    jmp $e50a
    jmp $e500
.org $fffa
    .word $fe43,$fce2,$ff48
