; SPDX-License-Identifier: MIT
; Q24.40 arithmetic for the BASIC evaluator. Registers are little-endian.
; X is preserved during comparisons so the interpreter can retain its mask.
.org $f300
product = $61
baseq = $02b8
iterations = $02de

q_test:
    lda val
    ora val+1
    ora val+2
    ora leftq
    ora leftq+1
    ora leftq+2
    ora leftq+3
    ora leftq+4
    rts
compare_q:
    lda val+2
    eor rhs+2
    bpl same_sign
    bit val+2
    bmi below_q
    bpl above_q
same_sign:
    ldy #7
compare_byte:
    lda leftq,y
    cmp rightq,y
    bcc below_q
    bne above_q
    dey
    bpl compare_byte
    lda #2
    rts
below_q:
    lda #4
    rts
above_q:
    lda #1
    rts
floor_value:
    lda #0
    sta leftq
    sta leftq+1
    sta leftq+2
    sta leftq+3
    sta leftq+4
    rts
negate:
    ldx #0
    jmp negate_at
neg_right:
    ldx #8
negate_at:
    ldy #8
    sec
negate_loop:
    lda #0
    sbc leftq,x
    sta leftq,x
    inx
    dey
    bne negate_loop
    rts
plus:
    clc
    ldx #0
    ldy #8
add_q:
    lda leftq,x
    adc rightq,x
    sta leftq,x
    inx
    dey
    bne add_q
    rts
minus:
    sec
    ldx #0
    ldy #8
sub_q:
    lda leftq,x
    sbc rightq,x
    sta leftq,x
    inx
    dey
    bne sub_q
    rts

magnitudes:
    lda val+2
    eor rhs+2
    sta signs
    bit val+2
    bpl lhs_positive
    jsr negate
lhs_positive:
    bit rhs+2
    bmi neg_right
    rts
finish_q:
    bit signs
    bmi negate
    rts
multiply:
    jsr magnitudes
    ldx #7
mul_clear:
    lda leftq,x
    sta product,x
    lda #0
    sta product+8,x
    dex
    bpl mul_clear
    ldy #64
mul_bit:
    lda product
    lsr
    bcc mul_rotate
    ldx #0
    clc
mul_add:
    lda product+8,x
    adc rightq,x
    sta product+8,x
    inx
    txa
    eor #8
    bne mul_add
mul_rotate:
    ldx #15
mul_shift:
    ror product,x
    dex
    bpl mul_shift
    dey
    bne mul_bit
    ldx #0
    asl product+4
    ldy #8
mul_finish:
    lda product+5,x
    adc #0
    sta leftq,x
    inx
    dey
    bne mul_finish
    jmp finish_q

divide:
    lda rightq
    ora rightq+1
    ora rightq+2
    ora rightq+3
    ora rightq+4
    ora rhs
    ora rhs+1
    ora rhs+2
    jeq zero_divisor
    jsr magnitudes
    lda #0
    sta product
    sta product+1
    sta product+2
    sta product+3
    sta product+4
    ldx #7
div_setup:
    lda leftq,x
    sta product+5,x
    lda #0
    sta leftq,x
    dex
    bpl div_setup
    ldy #104
div_bit:
    asl product
    rol product+1
    rol product+2
    rol product+3
    rol product+4
    rol product+5
    rol product+6
    rol product+7
    rol product+8
    rol product+9
    rol product+10
    rol product+11
    rol product+12
    rol leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol val
    rol val+1
    rol val+2
    ldx #7
div_compare:
    lda leftq,x
    cmp rightq,x
    bcc div_skip
    bne div_subtract
    dex
    bpl div_compare
div_subtract:
    tya
    pha
    jsr minus
    pla
    tay
    inc product
div_skip:
    dey
    bne div_bit
    ; Round the quotient to the nearest representable magnitude. The
    ; working register still contains the remainder before this copy.
    asl leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol val
    rol val+1
    rol val+2
    ldx #7
div_round:
    lda leftq,x
    cmp rightq,x
    bne div_ready
    dex
    bpl div_round
div_ready:
    ldx #0
    ldy #8
div_copy:
    lda product,x
    adc #0
    sta leftq,x
    inx
    dey
    bne div_copy
    jmp finish_q

copy_right:
    ldx #7
copy_q:
    lda leftq,x
    sta rightq,x
    dex
    bpl copy_q
    rts
save_base:
    ldx #7
save_q:
    lda leftq,x
    sta baseq,x
    dex
    bpl save_q
    rts
power_int:
    lda rhs+2
    pha
    bpl exponent_positive
    jsr neg_right
exponent_positive:
    lda rhs+1
    ora rhs+2
    jne syntax
    lda rhs
    sta iterations
    jsr save_base
    lda #1
    jsr small
power_loop:
    lda iterations
    beq power_end
    ldx #7
restore_base:
    lda baseq,x
    sta rightq,x
    dex
    bpl restore_base
    jsr multiply
    dec iterations
    jmp power_loop
power_end:
    pla
    bpl positive_power
    jsr copy_right
    jsr one
    jmp divide
positive_power:
    rts

root_q:
    bit val+2
    jmi quantity
    jsr q_test
    beq power_end
    jsr save_base
    lda #16
    sta iterations
    lda #1
    jsr small
root_loop:
    jsr copy_right
    ldx #7
root_copy:
    lda leftq,x
    pha
    lda baseq,x
    sta leftq,x
    dex
    bpl root_copy
    jsr divide
    ldx #0
restore_approx:
    pla
    sta rightq,x
    inx
    cpx #8
    bne restore_approx
    jsr plus
    lsr val+2
    ror val+1
    ror val
    ror leftq+4
    ror leftq+3
    ror leftq+2
    ror leftq+1
    ror leftq
    dec iterations
    bne root_loop
    rts

append_digit:
    pha
    asl val
    rol val+1
    rol val+2
    lda val
    sta rhs
    lda val+1
    sta rhs+1
    lda val+2
    sta rhs+2
    asl val
    rol val+1
    rol val+2
    asl val
    rol val+1
    rol val+2
    clc
    lda val
    adc rhs
    sta val
    lda val+1
    adc rhs+1
    sta val+1
    lda val+2
    adc rhs+2
    sta val+2
    pla
    clc
    adc val
    sta val
    bcc appended
    inc val+1
    bne appended
    inc val+2
appended:
    rts

; Read fractional digits from right to left, each stage computing (n+d)/10.
decimal_number:
    jsr decimal_head
    jsr raw
    cmp #69
    jne literal_done
    jsr bump
    jsr raw
    cmp #$ab
    beq negative_scale
    cmp #45
    beq negative_scale
    cmp #$aa
    beq positive_scale
    cmp #43
    bne scale_sign
positive_scale:
    jsr bump
    lda #0
    beq scale_sign
negative_scale:
    jsr bump
    lda #128
scale_sign:
    and #128
    sta negative_arg
    jsr raw
    jsr is_digit
    jcs syntax
    lda #0
    sta iterations
exp_digit:
    lda iterations
    cmp #10
    jcs syntax
    asl
    sta aux
    asl
    asl
    adc aux
    sta iterations
    jsr raw
    and #15
    clc
    adc iterations
    sta iterations
    jsr bump
    jsr raw
    jsr is_digit
    bcc exp_digit
scale_power:
    lda iterations
    beq literal_done
    lda #10
    jsr right_small
    bit negative_arg
    bmi decimal_down
    jsr multiply
    jmp scale_next
decimal_down:
    jsr divide
scale_next:
    dec iterations
    jmp scale_power
literal_done:
    rts
decimal_head:
    jsr unsigned
    jsr raw
    cmp #46
    jne appended
    jsr bump
    ldy #0
count_frac:
    lda (ip),y
    jsr is_digit
    bcs frac_begin
    iny
    bne count_frac
frac_begin:
    tya
    pha
    beq frac_done
frac_digit:
    dey
    lda (ip),y
    and #15
    sta aux
    lda #0
    ldx #48
div_ten:
    asl leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol aux
    rol
    cmp #10
    bcc ten_skip
    sbc #10
    inc leftq
ten_skip:
    dex
    bne div_ten
    cpy #0
    bne frac_digit
frac_done:
    pla
    clc
    adc ip
    sta ip
    bcc decimal_done
    inc ip+1
decimal_done:
    rts

; Nine significant digits. Generate one guard digit, propagate rounding
; across the radix point and trim only fractional trailing zeros.
format_signed:
    lda #32
    bit val+2
    bpl put_sign
    jsr negate
    lda #45
put_sign:
    sta decimal_buf
    ldy #1
format_digits:
    sty length
    lda #10
    sta mode
    lda val
    ora val+1
    ora val+2
    bne whole
    jsr q_test
    bne fractional
whole:
    ldx #0
digit_count:
    jsr digit10
    pha
    inx
    dec mode
    lda val
    ora val+1
    ora val+2
    bne digit_count
    ldy length
digit_write:
    pla
    sta decimal_buf,y
    iny
    dex
    bne digit_write
    sty length
    jsr q_test
    jeq formatted
fractional:
    ldy length
    lda #46
    sta decimal_buf,y
    iny
more_decimals:
    jsr shift_frac
    ora #48
    sta decimal_buf,y
    iny
    ; Q24.40 has just over twelve decimal fraction places. Reserve one
    ; for rounding, except at the smallest representable magnitude.
    cpy #14
    bcc check_digit
    ldx mode
    cpx #10
    bne do_round
    cpy #15
    bcs do_round
check_digit:
    cmp #48
    bne significant
    lda mode
    cmp #10
    beq more_decimals
significant:
    dec mode
    bne more_decimals
do_round:
    dey
    sty length
    lda decimal_buf,y
    cmp #53
    bcc trim_digits
carry_decimal:
    dey
    lda decimal_buf,y
    cmp #46
    beq carry_decimal
    cmp #48
    bcc insert_one
    cmp #57
    bne round_up
    lda #48
    sta decimal_buf,y
    jmp carry_decimal
round_up:
    clc
    adc #1
    sta decimal_buf,y
    jmp trim_digits
insert_one:
    ldy length
move_decimal:
    lda decimal_buf-1,y
    sta decimal_buf,y
    dey
    cpy #1
    bne move_decimal
    lda #49
    sta decimal_buf+1
    inc length
trim_digits:
    ldy length
trim_more:
    dey
    lda decimal_buf,y
    cmp #48
    beq trim_more
    cmp #46
    beq no_fraction
    iny
no_fraction:
    sty length
formatted:
    jsr scientific
    lda #<decimal_buf
    sta tmpstr
    lda #>decimal_buf
    sta tmpstr+1
    rts
shift_frac:
    lda #0
    sta val
    asl leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol val
    ldx #5
save_double:
    lda leftq,x
    sta product,x
    dex
    bpl save_double
    ldx #2
quadruple:
    asl leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol val
    dex
    bne quadruple
    clc
    ldx #0
add_double:
    lda leftq,x
    adc product,x
    sta leftq,x
    inx
    txa
    eor #6
    bne add_double
    lda val
    rts
digit10:
    lda #0
    ldy #24
shift_digit:
    asl val
    rol val+1
    rol val+2
    rol
    cmp #10
    bcc no_ten
    sbc #10
    inc val
no_ten:
    dey
    bne shift_digit
    ora #48
    rts

; Elementary functions use bounded iteration and the same fixed-point
; operators as user programs. Coefficients below are rounded to Q24.40.
u = $02c0
v = $02c8
w = $02d0
negative_arg = $02d8
cycles_left = $02d9
invert_arg = $02da
ln_count = $02db
octant = $02dc
constants:
    .byte 134,136,106,63,36,3,0,0    ; 3.141592653590
    .byte 67,68,181,31,146,1,0,0    ; 1.570796326795
    .byte 11,17,213,126,72,6,0,0    ; 6.283185307180
    .byte 0,0,0,0,0,1,0,0    ; 1.000000000000
    .byte 85,85,85,85,213,255,255,255    ; -0.1666666666667
    .byte 34,34,34,34,2,0,0,0    ; 0.008333333333333
    .byte 243,47,255,242,255,255,255,255    ; -0.0001984126984127
    .byte 199,59,46,0,0,0,0,0    ; 0.000002755731922399
    .byte 103,148,255,255,255,255,255,255    ; -2.505210838544e-8
    .byte 177,0,0,0,0,0,0,0    ; 1.605904383682e-10
    .byte 255,255,255,255,255,255,255,255    ; -7.647163731820e-13
    .byte 33,162,218,15,201,0,0,0    ; 0.7853981633974
    .byte 244,103,230,9,106,0,0,0    ; 0.4142135623731
    .byte 210,247,23,114,177,0,0,0    ; 0.6931471805599
constant_q:
    ldy #0
load_q:
    lda constants,x
    sta leftq,y
    inx
    iny
    cpy #8
    bne load_q
    rts
const_right:
    ldy #0
load_right:
    lda constants,x
    sta rightq,y
    inx
    iny
    cpy #8
    bne load_right
    rts
save_u:
    ldx #7
save_u_byte:
    lda leftq,x
    sta u,x
    dex
    bpl save_u_byte
    rts
save_v:
    ldx #7
save_v_byte:
    lda leftq,x
    sta v,x
    dex
    bpl save_v_byte
    rts
save_w:
    ldx #7
save_w_byte:
    lda leftq,x
    sta w,x
    dex
    bpl save_w_byte
    rts
right_u:
    ldx #7
right_u_byte:
    lda u,x
    sta rightq,x
    dex
    bpl right_u_byte
    rts
right_v:
    ldx #7
right_v_byte:
    lda v,x
    sta rightq,x
    dex
    bpl right_v_byte
    rts
right_w:
    ldx #7
right_w_byte:
    lda w,x
    sta rightq,x
    dex
    bpl right_w_byte
    rts
one:
    lda #1
    jmp small
square:
    jsr copy_right
    jmp multiply
save_sign:
    lda val+2
    sta negative_arg
    jmp absolute
use_sign:
    bit negative_arg
    jmi negate
    rts
tan_q:
    jsr save_w
    jsr sin_q
    jsr save_base
    ldx #7
load_angle:
    lda w,x
    sta leftq,x
    dex
    bpl load_angle
    jsr cos_q
    jsr copy_right
    ldx #7
restore_sine:
    lda baseq,x
    sta leftq,x
    dex
    bpl restore_sine
    jmp divide
cos_q:
    ldx #8
    jsr const_right
    jsr plus
sin_q:
    jsr save_sign
    ldx #16
    jsr const_right
    jsr compare_q
    cmp #4
    beq reduced
    jsr divide
    lda #0
    sta val
    sta val+1
    sta val+2
    ldx #16
    jsr const_right
    jsr multiply
reduced:
    ldx #0
    jsr const_right
    jsr compare_q
    cmp #1
    bne first_half
    jsr minus
    lda negative_arg
    eor #128
    sta negative_arg
first_half:
    ldx #8
    jsr const_right
    jsr compare_q
    cmp #1
    bne quadrant
    jsr negate
    ldx #0
    jsr const_right
    jsr plus
quadrant:
    jsr save_u
    jsr square
    jsr save_v
    ldx #80
    jsr constant_q
    ldx #72
    stx cycles_left
horner:
    jsr right_v
    jsr multiply
    ldx cycles_left
    jsr const_right
    jsr plus
    sec
    lda cycles_left
    sbc #8
    sta cycles_left
    cmp #24
    bcs horner
    jsr right_u
    jsr multiply
    jsr one_right
    jsr compare_q
    cmp #1
    bne sign_sine
    jsr one
sign_sine:
    jmp use_sign
one_right:
    ldx #24
    jmp const_right
atan_q:
    jsr save_sign
    jsr one_right
    jsr compare_q
    sta invert_arg
    cmp #1
    bne atan_reduced
    jsr copy_right
    jsr one
    jsr divide
atan_reduced:
    ldx #96
    jsr const_right
    jsr compare_q
    sta octant
    cmp #1
    bne atan_series
    jsr one_right
    jsr plus
    jsr save_v
    lda #2
    jsr right_small
    jsr minus
    jsr right_v
    jsr divide
atan_series:
    jsr save_u
    jsr square
    jsr negate
    jsr odd_series
    lda octant
    cmp #1
    bne atan_check
    ldx #88
    jsr const_right
    jsr plus
atan_check:
    lda invert_arg
    cmp #1
    jne use_sign
    jsr negate
    ldx #8
    jsr const_right
    jsr plus
    jmp use_sign

half:
    lda val+2
    asl
    ror val+2
    ror val+1
    ror val
    ror leftq+4
    ror leftq+3
    ror leftq+2
    ror leftq+1
    ror leftq
    rts
right_small:
    sta rhs
    lda #0
    sta rhs+1
    sta rhs+2
    sta rightq
    sta rightq+1
    sta rightq+2
    sta rightq+3
    sta rightq+4
    rts
exp_q:
    lda #0
    sta ln_count
halve_argument:
    lda val+2
    bpl positive_exp
    and val+1
    and val
    cmp #255
    beq exp_ready
    bne more_halves
positive_exp:
    ora val+1
    ora val
    beq exp_ready
more_halves:
    jsr half
    inc ln_count
    jmp halve_argument
exp_ready:
    jsr save_u
    jsr one
    lda #14
    sta cycles_left
exp_term:
    jsr right_u
    jsr multiply
    lda cycles_left
    jsr right_small
    jsr divide
    jsr one_right
    jsr plus
    dec cycles_left
    bne exp_term
exp_scale:
    lda ln_count
    beq exp_done
    jsr square
    dec ln_count
    jmp exp_scale
exp_done:
    rts

log_q:
    bit val+2
    jmi quantity
    jsr q_test
    jeq quantity
    lda #0
    sta ln_count
log_reduce:
    lda val+2
    ora val+1
    bne log_halve
    lda val
    cmp #1
    beq log_ready
    bcc log_double
log_halve:
    jsr half
    inc ln_count
    jmp log_reduce
log_double:
    jsr copy_right
    jsr plus
    dec ln_count
    jmp log_reduce
log_ready:
    jsr one_right
    jsr plus
    jsr save_v
    lda #2
    jsr right_small
    jsr minus
    jsr right_v
    jsr divide
    jsr save_u
    jsr square
    jsr odd_series
    jsr copy_right
    jsr plus
    jsr save_w
    lda ln_count
    jsr small
    bit ln_count
    bpl count_signed
    lda #255
    sta val+1
    sta val+2
count_signed:
    ldx #104
    jsr const_right
    jsr multiply
    jsr right_w
    jmp plus
odd_series:
    jsr save_v
    lda #0
    jsr small
    lda #31
    sta cycles_left
log_term:
    jsr right_v
    jsr multiply
    jsr save_w
    jsr one
    lda cycles_left
    jsr right_small
    jsr divide
    jsr right_w
    jsr plus
    dec cycles_left
    dec cycles_left
    bpl log_term
    jsr right_u
    jsr multiply
    rts
end_math:

; The sign occupies byte zero. Normalize fractions below .01 to the
; BASIC V2 scientific form without enlarging the 15-byte print buffer.
scientific:
    lda decimal_buf+1
    cmp #46
    bne normal_form
    lda length
    cmp #5
    bcc normal_form
    lda decimal_buf+2
    cmp #48
    bne normal_form
    lda decimal_buf+3
    cmp #48
    bne normal_form
    ldy #4
leading_zero:
    lda decimal_buf,y
    cmp #48
    bne exponent_digit
    iny
    bne leading_zero
exponent_digit:
    sta decimal_buf+1
    tya
    sec
    sbc #1
    pha
    iny
    ldx #2
    cpy length
    beq append_exponent
    lda #46
    sta decimal_buf,x
    inx
copy_mantissa:
    lda decimal_buf,y
    sta decimal_buf,x
    inx
    iny
    cpy length
    bne copy_mantissa
append_exponent:
    lda #69
    sta decimal_buf,x
    inx
    lda #45
    sta decimal_buf,x
    inx
    pla
    ldy #48
    cmp #10
    bcc exponent_units
    sbc #10
    iny
exponent_units:
    ora #48
    sta decimal_buf+1,x
    txa
    clc
    adc #2
    sta length
    tya
    sta decimal_buf,x
normal_form:
    rts
