signs = $71

; SPDX-License-Identifier: MIT
; Expression cursor. Bump preserves X. The byte at IP is the next input.
bump:
    inc ip
    bne bumped
    inc ip+1
bumped:
    rts
raw:
    ldy #0
    lda (ip),y
    rts
peek:
    jsr raw
    cmp #32
    bne peek_done
    jsr bump
    jmp peek
peek_done:
    ora #0
    rts
comma:
    lda #44
    bne require
close_paren:
    lda #41
require:
    pha
    jsr peek
    pla
    cmp (ip),y
    jne syntax
    jmp bump
is_digit:
    cmp #48
    bcc not_class
    cmp #58
    rts
is_letter:
    cmp #65
    bcc not_class
    cmp #91
    rts
not_class:
    sec
    rts
unsigned:
    lda #0
    jsr small
digit_loop:
    jsr raw
    jsr is_digit
    bcs number_done
    and #15
    jsr append_digit
next_digit:
    jsr bump
    jmp digit_loop
number_done:
    rts

; VARTAB consists of seven-byte cells. The first two characters identify
; the name. String cells point into the descending heap below MEMSIZ.
identifier:
    jsr peek
    jsr is_letter
    jcs syntax
    sta varname
    lda #0
    sta varname+1
    jsr bump
name_char:
    jsr raw
    jsr is_letter
    bcc name_valid
    jsr is_digit
    bcs suffix
name_valid:
    ldy varname+1
    bne ignore_extra
    sta varname+1
ignore_extra:
    jsr bump
    jmp name_char
suffix:
    cmp #36
    bne int_suffix
    lda varname+1
    ora #128
    sta varname+1
    jmp bump
int_suffix:
    cmp #37
    bne end_name
    lda varname
    ora #128
    sta varname
    jmp bump
end_name:
    rts
variable:
    jsr identifier
    jsr peek
    cmp #40
    jeq element
find_variable:
    lda vartab
    sta varptr
    lda vartab+1
    sta varptr+1
lookup:
    lda varptr
    cmp arytab
    bne name_match
    lda varptr+1
    cmp arytab+1
    beq make_variable
name_match:
    ldy #0
    lda (varptr),y
    cmp varname
    bne name_next
    iny
    lda (varptr),y
    cmp varname+1
    beq value_address
name_next:
    clc
    lda varptr
    adc #7
    sta varptr
    bcc lookup
    inc varptr+1
    bne lookup
make_variable:
    clc
    lda varptr
    adc #7
    tax
    lda varptr+1
    adc #0
    cmp fretop+1
    jcs out_of_memory
    sta arytab+1
    sta strend+1
    stx arytab
    stx strend
    ldy #0
    lda varname
    sta (varptr),y
    iny
    lda varname+1
    sta (varptr),y
    ldy #6
    lda #0
init_value:
    sta (varptr),y
    dey
    cpy #1
    bne init_value
value_address:
    clc
    lda varptr
    adc #2
    sta varptr
    bcc have_value
    inc varptr+1
have_value:
    rts
; Array descriptors own an numeric block in the same descending heap
; as string contents. The sign bits distinguish descriptors from scalars.
dimension:
    jsr identifier
    lda #40
    jsr require
    jsr index_value
    jsr allocate_array
    jsr peek
    cmp #44
    bne have_value
    jsr bump
    jmp dimension
index_value:
    lda varname
    pha
    lda varname+1
    pha
    jsr expression
    jsr close_paren
    pla
    ora #128
    sta varname+1
    pla
    ora #128
    sta varname
    jsr find_variable
    bit val+1
    jmi syntax
    rts
allocate_array:
    ldy #4
    lda (varptr),y
    jne syntax
    lda #1
    sta (varptr),y
    clc
    lda val
    adc #1
    sta aux
    lda val+1
    adc #0
    sta aux+1
    jsr times_five
    sec
    lda fretop
    sbc aux
    sta toptr
    lda fretop+1
    sbc aux+1
    jcc out_of_memory
    sta toptr+1
    cmp strend+1
    jcc out_of_memory
    ldy #0
    lda val
    sta (varptr),y
    iny
    lda val+1
    sta (varptr),y
    ldy #2
    lda toptr
    sta (varptr),y
    iny
    lda toptr+1
    sta (varptr),y
    lda #0
    tay
zero_array:
    pha
    lda fretop
    bne down_heap
    dec fretop+1
down_heap:
    dec fretop
    pla
    sta (fretop),y
    ldx fretop
    cpx toptr
    bne zero_array
    ldx fretop+1
    cpx toptr+1
    bne zero_array
    rts
element:
    jsr bump
    jsr index_value
    ldy #4
    lda (varptr),y
    bne has_array
    lda val
    pha
    lda val+1
    pha
    lda #10
    sta val
    lda #0
    sta val+1
    jsr allocate_array
    pla
    sta val+1
    pla
    sta val
has_array:
    ldy #0
    lda (varptr),y
    cmp val
    iny
    lda (varptr),y
    sbc val+1
    jcc syntax
    lda val
    sta aux
    lda val+1
    sta aux+1
    jsr times_five
    ldy #2
    lda (varptr),y
    clc
    adc aux
    tax
    iny
    lda (varptr),y
    adc aux+1
    sta varptr+1
    stx varptr
    lda #0
    sta varname+1
    rts

times_five:
    lda aux
    sta aux2
    lda aux+1
    sta aux2+1
    asl aux
    rol aux+1
    jcs out_of_memory
    asl aux
    rol aux+1
    jcs out_of_memory
    clc
    lda aux
    adc aux2
    sta aux
    lda aux+1
    adc aux2+1
    jcs out_of_memory
    sta aux+1
    rts

; Carry clear identifies a string expression without consuming input.
string_test:
    jsr peek
    cmp #34
    beq yes_string
    cmp #$c4
    beq yes_string
    cmp #$c7
    bcc string_name
    cmp #$cb
    bcc yes_string
string_name:
    jsr is_letter
    bcs no_string
    ldy #0
scan_name:
    iny
    lda (ip),y
    cmp #36
    beq yes_string
    jsr is_letter
    bcc scan_name
    jsr is_digit
    bcc scan_name
no_string:
    sec
    rts
yes_string:
    clc
    rts
point_string:
    lda ip
    sta tmpstr
    lda ip+1
    sta tmpstr+1
    lda #0
    sta length
    rts
literal:
    jsr bump
    jsr point_string
literal_char:
    jsr raw
    beq end_literal
    cmp #34
    jeq bump
    inc length
    jsr bump
    jmp literal_char
end_literal:
    rts
string_value:
    jsr peek
    cmp #34
    beq literal
    cmp #$c7
    beq chr_string
    cmp #$c4
    jeq str_number
    cmp #$c8
    jcs substring
    jsr variable
    bit varname+1
    jpl syntax
    ldy #0
    lda (varptr),y
    sta length
    iny
    lda (varptr),y
    sta tmpstr
    iny
    lda (varptr),y
    sta tmpstr+1
    rts
chr_string:
    jsr function_arg
    lda val
    sta $02ff
    lda #255
    sta tmpstr
    lda #2
    sta tmpstr+1
    lda #1
    sta length
    rts

; Precedence climbing. Keep each pending operation on the processor stack.
expression:
    lda #1
parse:
    tsx
    cpx #150
    jcc out_of_memory
    pha
    jsr factor
parse_op:
    jsr peek
    cmp #$aa
    bcc parse_end
    cmp #$b4
    bcs parse_end
    sec
    sbc #$aa
    tax
    pla
    cmp priorities,x
    bcc parse_more
    beq parse_more
    rts
parse_end:
    pla
    rts
parse_more:
    pha
    ldy #7
hold_operand:
    lda leftq,y
    pha
    dey
    bpl hold_operand
    jsr bump
    lda priorities,x
    pha
    cpx #7
    bcc simple_op
    jsr comparison
simple_op:
    pla
    clc
    adc #1
    tay
    txa
    pha
    tya
    jsr parse
    pla
    tax
    ldy #0
pop_operand:
    lda leftq,y
    sta rightq,y
    pla
    sta leftq,y
    iny
    cpy #8
    bne pop_operand
    jsr apply
    jmp parse_op
priorities:
    .byte 4,4,5,5,6,2,1,3,3,3
comparison:
    ; Encode >, = and < as masks. Both orderings of a pair are valid.
    lda relation_bits-7,x
    tax
    jsr peek
    cmp #$b1
    bcc single_relation
    cmp #$b4
    bcs single_relation
    sec
    sbc #$b1
    tay
    txa
    ora relation_bits,y
    tax
    jsr bump
single_relation:
    rts
relation_bits:
    .byte 9,10,12
factor:
    jmp ($030a)
atom:
    jsr string_test
    jcc compare_strings
    jsr peek
    cmp #46
    jeq decimal_number
    jsr is_digit
    jcc decimal_number
    jsr is_letter
    bcc read_variable
    cmp #40
    jeq parenthesis
    cmp #$ab
    jeq negative
    cmp #$aa
    jeq positive
    cmp #$a8
    jeq invert
    cmp #$c2
    jeq read_memory
    cmp #255
    jeq literal_pi
    cmp #$a5
    jeq call_fn
    cmp #$b4
    jcs math_function
    jmp syntax
read_variable:
    ldy #1
    cmp #84
    bne status_name
    lda (ip),y
    cmp #73
    jeq read_ticks
    jmp scalar
status_name:
    cmp #83
    bne scalar
    lda (ip),y
    cmp #84
    jeq status_variable
scalar:
    jsr variable
    jmp unpack
negative:
    jsr positive
    jmp negate
positive:
    jsr bump
    lda #6
    jmp parse
invert:
    jsr bump
    lda #3
    jsr parse
    lda val
    eor #255
    sta val
    lda val+1
    eor #255
    sta val+1
    jmp signed_word
read_memory:
    jsr function_arg
    ldy #0
    lda (val),y
    jmp small
function_arg:
    jsr bump
    jsr peek
    cmp #40
    jne syntax
parenthesis:
    jsr bump
    jsr expression
    jmp close_paren
small:
    sta val
    lda #0
    sta val+1
    sta val+2
    jmp floor_value
signed_word:
    lda val+1
    asl
    lda #0
    sbc #0
    eor #255
    sta val+2
    lda #0
    jmp floor_value
apply:
    cpx #0
    jeq plus
    cpx #1
    jeq minus
    cpx #2
    jeq multiply
    cpx #3
    jeq divide
    cpx #4
    jeq power_int
    cpx #5
    beq and_op
    cpx #6
    beq or_op
    jsr compare_q
test_relation:
    stx aux
    and aux
    beq false_value
    lda #255
    bne boolean
false_value:
    lda #0
boolean:
    sta val
    sta val+1
    jmp signed_word
and_op:
    lda val
    and rhs
    sta val
    lda val+1
    and rhs+1
    sta val+1
    jmp signed_word
or_op:
    lda val
    ora rhs
    sta val
    lda val+1
    ora rhs+1
    sta val+1
    jmp signed_word

decimal_buf = $02a7
print_signed:
    jsr format_signed
    jmp emit_decimal
print_unsigned:
    lda #0
    jsr floor_value
    sta val+2
    tay
    jsr format_digits
emit_decimal:
    ldy #0
decimal_more:
    lda decimal_buf,y
    jsr cout
    iny
    cpy length
    bcc decimal_more
    rts
str_number:
    jsr function_arg
    jmp format_signed
substring:
    pha
    jsr bump
    lda #40
    jsr require
    jsr string_value
    lda tmpstr
    pha
    lda tmpstr+1
    pha
    lda length
    pha
    jsr comma
    jsr expression
    lda val
    pha
    lda #255
    sta val
    jsr peek
    cmp #44
    bne last_part
    jsr bump
    jsr expression
last_part:
    jsr close_paren
    pla
    tax
    pla
    sta length
    pla
    sta tmpstr+1
    pla
    sta tmpstr
    pla
    cmp #$ca
    beq middle
    cpx length
    bcs part_done
    cmp #$c8
    beq left_part
    lda length
    sec
    stx length
    sbc length
    jmp offset_part
left_part:
    stx length
    rts
middle:
    dex
    cpx length
    bcc within
    lda #0
    sta length
    rts
within:
    txa
    jsr offset_part
    stx aux
    sec
    lda length
    sbc aux
    cmp val
    bcc part_set
    lda val
part_set:
    sta length
part_done:
    rts
offset_part:
    clc
    adc tmpstr
    sta tmpstr
    bcc part_done
    inc tmpstr+1
    rts

math_function:
    cmp #$c3
    jeq length_func
    cmp #$c6
    jeq ascii_func
    cmp #$c5
    jeq value_func
    pha
    jsr function_arg
    pla
    cmp #$b5
    jeq floor_value
    cmp #$b6
    jeq absolute
    cmp #$b4
    jeq sign
    cmp #$b8
    jeq free_space
    cmp #$b9
    jeq position
    cmp #$ba
    jeq square_root
    cmp #$b7
    jeq user_func
    cmp #$bb
    jeq random
    cmp #$bc
    jeq log_q
    cmp #$bd
    jeq exp_q
    cmp #$be
    jeq cos_q
    cmp #$bf
    jeq sin_q
    cmp #$c0
    jeq tan_q
    cmp #$c1
    jeq atan_q
    jmp syntax
absolute:
    bit val+2
    jmi negate
math_done:
    rts
sign:
    bit val+2
    bmi minus_one
    jsr q_test
    beq math_done
    lda #1
    jmp small
minus_one:
    lda #255
    jmp boolean
position:
    lda col
    jmp small
free_space:
    lda #0
    jsr small
    sec
    lda fretop
    sbc strend
    sta val
    lda fretop+1
    sbc strend+1
    sta val+1
    jmp signed_word
user_func:
    jmp ($0311)
square_root:
    jmp root_q
string_arg:
    jsr bump
    lda #40
    jsr require
    jsr string_value
    jmp close_paren
length_func:
    jsr string_arg
    lda length
    jmp small
ascii_func:
    jsr string_arg
    lda length
    jeq syntax
    ldy #0
    lda (tmpstr),y
    jmp small
value_func:
    jsr string_arg
    lda ip
    pha
    lda ip+1
    pha
    lda tmpstr
    sta ip
    lda tmpstr+1
    sta ip+1
    jsr peek
    cmp #45
    php
    bne val_unsigned
    jsr bump
val_unsigned:
    jsr decimal_number
    plp
    bne val_return
    jsr negate
val_return:
    pla
    sta ip+1
    pla
    sta ip
    rts

; String ordering compares unsigned PETSCII bytes and then the lengths.
compare_strings:
    jsr string_value
    lda tmpstr
    pha
    lda tmpstr+1
    pha
    lda length
    pha
    jsr peek
    cmp #$b1
    jcc syntax
    cmp #$b4
    jcs syntax
    sec
    sbc #$aa
    tax
    jsr bump
    jsr comparison
    txa
    pha
    jsr string_value
    pla
    tax
    pla
    sta aux
    pla
    sta fromptr+1
    pla
    sta fromptr
    ldy #0
compare_letter:
    cpy aux
    beq end_left
    cpy length
    beq text_greater
    lda (fromptr),y
    cmp (tmpstr),y
    bcc text_less
    bne text_greater
    iny
    bne compare_letter
end_left:
    cpy length
    bne text_less
    lda #2
    jmp test_relation
text_less:
    lda #4
    jmp test_relation
text_greater:
    lda #1
    jmp test_relation

status_variable:
    jsr bump
    jsr bump
    jsr $ffb7
    jmp small
read_ticks:
    jsr bump
    jsr bump
    jsr $ffde
    jsr small
    stx val+1
    sty val+2
    rts
literal_pi:
    jsr bump
    ldx #0
    jmp constant_q

; The zero-page CHRGET and CHRGOT entry points use a pair of trampolines.
; Leave $7A/$7B as the mutable text address shared with the interpreter.
basic_init:
    lda #$4c
    sta $73
    sta $0310
    lda #<chr_get
    sta $74
    lda #>chr_get
    sta $75
    ; A load at $79 uses the live pointer as its absolute operand.
    lda #$ad
    sta $79
    lda #$4c
    sta $7c
    lda #<chr_got
    sta $7d
    lda #>chr_got
    sta $7e
    lda #<syntax
    sta $0311
    lda #>syntax
    sta $0312
    lda #$4d
    sta random_state
    lda #$2b
    sta random_state+1
    rts
chr_get:
    jsr bump
    jmp $0079
chr_got:
    cmp #32
    beq chr_get
    cmp #48
    bcc not_numeric
    cmp #58
    ora #0
    rts
not_numeric:
    ora #0
    sec
    rts

random_state = $02b6
random:
    jsr q_test
    beq reuse_random
    bit val+2
    bpl advance_random
    lda val
    eor leftq+4
    sta random_state
    lda val+1
    eor leftq+3
    sta random_state+1
advance_random:
    ldx #16
random_bit:
    lsr random_state+1
    ror random_state
    bcc random_advance
    lda random_state+1
    eor #$b4
    sta random_state+1
random_advance:
    dex
    bne random_bit
reuse_random:
    lda #0
    jsr small
    lda random_state
    sta leftq+3
    lda random_state+1
    sta leftq+4
    rts


; Seven-byte BASIC variables store a two-byte name followed by a five-byte
; number. The biased exponent replaces the implicit high mantissa bit.
store_val:
    jsr q_test
    bne pack_number
    ldy #4
pack_zero:
    sta (varptr),y
    dey
    bpl pack_zero
    rts
pack_number:
    lda val+2
    and #128
    sta signs
    jsr absolute
    ldx #152
normalize:
    bit val+2
    bmi pack_round
    asl leftq
    rol leftq+1
    rol leftq+2
    rol leftq+3
    rol leftq+4
    rol val
    rol val+1
    rol val+2
    dex
    bne normalize
pack_round:
    bit leftq+3
    bpl pack_write
    inc leftq+4
    bne pack_write
    inc val
    bne pack_write
    inc val+1
    bne pack_write
    inc val+2
    bne pack_write
    inx
pack_write:
    ldy #0
    txa
    sta (varptr),y
    iny
    lda val+2
    and #127
    ora signs
    sta (varptr),y
    iny
    lda val+1
    sta (varptr),y
    iny
    lda val
    sta (varptr),y
    iny
    lda leftq+4
    sta (varptr),y
    rts

unpack:
    lda #0
    jsr small
    ldy #0
    lda (varptr),y
    beq unpacked
    cmp #153
    jcs syntax
    tax
    iny
    lda (varptr),y
    sta signs
    ora #128
    sta val+2
    iny
    lda (varptr),y
    sta val+1
    iny
    lda (varptr),y
    sta val
    iny
    lda (varptr),y
    sta leftq+4
unpack_shift:
    cpx #152
    beq unpack_sign
    lsr val+2
    ror val+1
    ror val
    ror leftq+4
    ror leftq+3
    ror leftq+2
    ror leftq+1
    ror leftq
    inx
    bne unpack_shift
unpack_sign:
    bit signs
    jmi negate
unpacked:
    rts

; Allocate first, then change the heap pointer. Existing data remains readable
; while A$=A$+... is evaluating.
reserve_text:
    sec
    lda fretop
    sbc length
    tax
    lda fretop+1
    sbc #0
    jcc out_of_memory
    cmp strend+1
    jcc out_of_memory
    bne reserved
    cpx strend
    jcc out_of_memory
reserved:
    sta fretop+1
    stx fretop
    rts
append_strings:
    jsr peek
    cmp #$aa
    bne text_done
    jsr bump
    lda varptr
    pha
    lda varptr+1
    pha
    jsr string_value
    pla
    sta varptr+1
    pla
    sta varptr
    ldy #0
    lda (varptr),y
    sta aux
    clc
    adc length
    jcs out_of_memory
    sta length
    iny
    lda (varptr),y
    sta fromptr
    iny
    lda (varptr),y
    sta fromptr+1
    jsr reserve_text
    ldy #0
copy_prefix:
    cpy aux
    beq prefix_done
    lda (fromptr),y
    sta (fretop),y
    iny
    bne copy_prefix
prefix_done:
    sec
    lda tmpstr
    sbc aux
    sta tmpstr
    lda tmpstr+1
    sbc #0
    sta tmpstr+1
    jsr copy_text
    jmp append_strings
text_done:
    rts

; A function cell holds the expression address and the formal parameter cell.
; Shadow the parameter on the processor stack across each call.
fn_name:
    jsr identifier
    lda varname
    and #31
    sta varname
    jmp find_variable
define_fn:
    lda direct
    jne illegal_direct
    lda #$a5
    jsr require
    jsr fn_name
    lda varptr
    pha
    lda varptr+1
    pha
    lda #40
    jsr require
    jsr variable
    jsr close_paren
    lda #$b2
    jsr require
    pla
    sta fromptr+1
    pla
    sta fromptr
    ldy #0
    lda ip
    sta (fromptr),y
    iny
    lda ip+1
    sta (fromptr),y
    iny
    lda varptr
    sta (fromptr),y
    iny
    lda varptr+1
    sta (fromptr),y
    jmp skip_data
call_fn:
    jsr bump
    jsr fn_name
    ldy #1
    lda (varptr),y
    jeq undefined_fn
    lda varptr
    pha
    lda varptr+1
    pha
    jsr peek
    cmp #40
    jne syntax
    jsr parenthesis
    pla
    sta fromptr+1
    pla
    sta fromptr
    lda ip
    pha
    lda ip+1
    pha
    ldy #0
    lda (fromptr),y
    sta ip
    iny
    lda (fromptr),y
    sta ip+1
    iny
    lda (fromptr),y
    sta varptr
    pha
    iny
    lda (fromptr),y
    sta varptr+1
    pha
    ldy #4
save_formal:
    lda (varptr),y
    pha
    dey
    bpl save_formal
    jsr store_val
    jsr expression
    tsx
    lda $0106,x
    sta varptr+1
    lda $0107,x
    sta varptr
    ldy #0
restore_formal:
    pla
    sta (varptr),y
    iny
    cpy #5
    bne restore_formal
    pla
    pla
    pla
    sta ip+1
    pla
    sta ip
    rts
illegal_direct:
    lda #<direct_text
    ldy #>direct_text
    jmp basic_error
direct_text:
    .text "?ILLEGAL DIRECT "
    .byte 0
undefined_fn:
    lda #<function_text
    ldy #>function_text
    jmp basic_error
function_text:
    .text "?UNDEF'D FUNCTION "
    .byte 0
eval_limit:
.org $bdcd
    ; LINPRT prints the unsigned word in A/X.
    sta val+1
    stx val
    jmp print_unsigned
.org $be00
end_eval:
