; SPDX-License-Identifier: MIT
; Slow IEC on CIA2. The output drivers invert the ATN/CLK/DATA pins.
; Every handshake has a deadline, including an unplugged listener.
port = $dd00
serial_byte = $95
buffered = $94
pending_byte = $97
transfer = $ae
limit = $ac
verify = $93
eoi = $a3
bus_error = $a4
bus_index = $a5

.org $f000
delay:
    ldx #14
delay_bit:
    dex
    bne delay_bit
    rts
release_bus:
    lda port
    and #$c7
    sta port
    rts
data_low:
    ldx #0
wait_low:
    bit port
    bmi still_high
    clc
    rts
still_high:
    dex
    bne wait_low
    sec
    rts
data_high:
    ldx #0
wait_high:
    bit port
    bmi line_ready
    dex
    bne wait_high
    sec
    rts
line_ready:
    clc
    rts
listen:
    and #31
    ora #32
    bne attention
talk:
    and #31
    ora #64
attention:
    pha
    lda #0
    sta buffered
    sta status
    sta eoi
    lda port
    and #$df
    ora #24
    sta port
    jsr delay
    jsr delay
    jsr data_low
    pla
    bcs no_listener
    jsr send
    bcs no_listener
    clc
    rts
no_listener:
    jsr release_bus
    jmp absent
secondary:
    jsr send
    php
    lda port
    and #$f7
    sta port
    plp
    rts
talk_sa:
    jsr send
    bcs no_listener
    lda port
    ora #32
    and #$e7
    sta port
    ldx #0
turnaround:
    bit port
    bvc line_ready
    dex
    bne turnaround
    jmp no_listener
untalk:
    lda #$5f
    jsr attention
    jmp release_bus
unlisten:
    lda buffered
    beq end_listen
    sta eoi
    lda pending_byte
    jsr send
    bcs no_listener
end_listen:
    lda #$3f
    jsr attention
    jmp release_bus

; The last byte must be marked before it is sent.
iec_out:
    pha
    lda buffered
    beq hold_first
    lda pending_byte
    jsr send
    bcs send_failed
hold_first:
    lda #1
    sta buffered
    pla
    clc
    rts
send_failed:
    pla
    jmp no_listener
send:
    sta serial_byte
    php
    sei
    lda port
    and #$cf
    sta port
    jsr data_high
    bcs send_timeout
    lda eoi
    beq bits
    jsr data_low
    bcs send_timeout
    jsr data_high
    bcs send_timeout
bits:
    ldy #8
next_bit:
    lda port
    ora #16
    sta port
    jsr delay
    and #$df
    lsr serial_byte
    bcs high_bit
    ora #32
high_bit:
    sta port
    and #$ef
    sta port
    jsr delay
    dey
    bne next_bit
    ora #16
    sta port
    and #$df
    sta port
    jsr data_low
    bcs send_timeout
    plp
    clc
    rts
send_timeout:
    plp
    sec
    rts

iec_in:
    php
    sei
    ldy #0
first_edge:
    ldx #0
wait_sender:
    bit port
    bvs ready_recv
    dex
    bne wait_sender
    dey
    bne first_edge
    jmp receive_timeout
ready_recv:
    lda port
    and #$df
    sta port
    ldx #24
eoi_test:
    bit port
    bvc receive_bits
    dex
    bne eoi_test
    lda port
    ora #32
    sta port
    jsr delay
    and #$df
    sta port
    lda status
    ora #64
    sta status
    ldx #0
after_eoi:
    bit port
    bvc receive_bits
    dex
    bne after_eoi
    beq receive_timeout
receive_bits:
    ldy #8
recv_next:
    ldx #0
recv_rise:
    bit port
    bvs sample
    dex
    bne recv_rise
    beq receive_timeout
sample:
    lda port
    asl
    ror serial_byte
    ldx #0
recv_fall:
    bit port
    bvc recv_low
    dex
    bne recv_fall
    beq receive_timeout
recv_low:
    dey
    bne recv_next
    lda port
    ora #32
    sta port
    plp
    lda serial_byte
    clc
    rts
receive_timeout:
    jsr release_bus
    plp
    lda #2
    sta status
    sec
    rts

iec_open:
    lda device
    jsr listen
    bcs bus_return
    lda second
    and #15
    ora #$f0
    jsr secondary
    bcs bus_abort
    lda #0
    sta bus_index
filename_byte:
    ldy bus_index
    cpy namelen
    bcs filename_end
    lda (nameptr),y
    jsr iec_out
    bcs bus_abort
    inc bus_index
    bne filename_byte
filename_end:
    jmp unlisten
iec_close:
    lda device
    jsr listen
    bcs bus_return
    lda second
    and #15
    ora #$e0
    jsr secondary
    bcs bus_abort
    jmp unlisten
iec_read_channel:
    lda device
    jsr talk
    bcs bus_return
    lda second
    and #15
    ora #$60
    jmp talk_sa
iec_write_channel:
    lda device
    jsr listen
    bcs bus_return
    lda second
    and #15
    ora #$60
    jmp secondary
bus_abort:
    jsr release_bus
    sec
bus_return:
    rts

; LOAD and VERIFY consume a little-endian PRG load address.
load_file:
    sta verify
    stx transfer
    sty transfer+1
    lda second
    pha
    lda #0
    sta second
    jsr open_transfer
    bcs load_pop
    jsr iec_read_channel
    bcs load_pop
    jsr iec_in
    bcs load_pop
    sta limit
    jsr iec_in
    bcs load_pop
    sta limit+1
    pla
    beq load_next
    lda limit
    sta transfer
    lda limit+1
    sta transfer+1
load_next:
    lda status
    and #64
    bne load_done
    jsr iec_in
    bcs xfer_fail
    ldy #0
    ldx verify
    beq store_data
    cmp (transfer),y
    beq advance
    lda status
    ora #16
    sta status
    bne advance
store_data:
    sta (transfer),y
advance:
    inc transfer
    bne load_next
    inc transfer+1
    bne load_next
load_done:
    lda status
    pha
    jsr untalk
    jsr iec_close
    pla
    sta status
    ldx transfer
    ldy transfer+1
    clc
    rts
load_pop:
    tax
    pla
    txa
    sec
    rts
open_transfer:
    lda namelen
    beq missing_name
    lda device
    cmp #4
    jcc absent
    jmp iec_open
missing_name:
    lda #8
    sec
    rts
xfer_fail:
    jsr release_bus
    jmp absent
save_file:
    stx limit
    sty limit+1
    tax
    lda $00,x
    sta transfer
    lda $01,x
    sta transfer+1
    lda #1
    sta second
    jsr open_transfer
    bcs save_done
    jsr iec_write_channel
    bcs xfer_fail
    lda transfer
    jsr iec_out
    bcs xfer_fail
    lda transfer+1
    jsr iec_out
    bcs xfer_fail
save_next:
    lda transfer
    cmp limit
    lda transfer+1
    sbc limit+1
    bcs save_eof
    ldy #0
    lda (transfer),y
    jsr iec_out
    bcs xfer_fail
    inc transfer
    bne save_next
    inc transfer+1
    bne save_next
save_eof:
    jsr unlisten
    bcs xfer_fail
    jmp iec_close
save_done:
    rts
