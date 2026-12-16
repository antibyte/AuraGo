; SPDX-License-Identifier: MIT
; BASIC stores tokenized, linked lines starting at TXTTAB. VARTAB follows
; the final null link. The control stack grows upwards on the low half of page 1.
txttab = $2b
vartab = $2d
arytab = $2f
strend = $31
fretop = $33
memsiz = $37
curlin = $39
datptr = $41
varptr = $47
ip = $7a
number = $14
tmpstr = $22
line = $24
nextline = $59
fromptr = $5b
toptr = $5d
length = $5f
; Eight-byte signed Q24.40 in two adjacent working registers.
leftq = $49
val = $4e
rightq = $51
rhs = $56
aux = $65
aux2 = $67
optemp = $69
varname = $45
buffer = $0200
depth = $0f
stack = $0100
token = $0b
index = $0c
quoted = $0d
mode = $0e
direct = $10

.org $a000
    .word $e394,$e37b
    .text "AURABAS2"
.org $a09e
keywords:
    .byte 69,78,196    ; $80 END
    .byte 70,79,210    ; $81 FOR
    .byte 78,69,88,212    ; $82 NEXT
    .byte 68,65,84,193    ; $83 DATA
    .byte 73,78,80,85,84,163    ; $84 INPUT#
    .byte 73,78,80,85,212    ; $85 INPUT
    .byte 68,73,205    ; $86 DIM
    .byte 82,69,65,196    ; $87 READ
    .byte 76,69,212    ; $88 LET
    .byte 71,79,84,207    ; $89 GOTO
    .byte 82,85,206    ; $8a RUN
    .byte 73,198    ; $8b IF
    .byte 82,69,83,84,79,82,197    ; $8c RESTORE
    .byte 71,79,83,85,194    ; $8d GOSUB
    .byte 82,69,84,85,82,206    ; $8e RETURN
    .byte 82,69,205    ; $8f REM
    .byte 83,84,79,208    ; $90 STOP
    .byte 79,206    ; $91 ON
    .byte 87,65,73,212    ; $92 WAIT
    .byte 76,79,65,196    ; $93 LOAD
    .byte 83,65,86,197    ; $94 SAVE
    .byte 86,69,82,73,70,217    ; $95 VERIFY
    .byte 68,69,198    ; $96 DEF
    .byte 80,79,75,197    ; $97 POKE
    .byte 80,82,73,78,84,163    ; $98 PRINT#
    .byte 80,82,73,78,212    ; $99 PRINT
    .byte 67,79,78,212    ; $9a CONT
    .byte 76,73,83,212    ; $9b LIST
    .byte 67,76,210    ; $9c CLR
    .byte 67,77,196    ; $9d CMD
    .byte 83,89,211    ; $9e SYS
    .byte 79,80,69,206    ; $9f OPEN
    .byte 67,76,79,83,197    ; $a0 CLOSE
    .byte 71,69,212    ; $a1 GET
    .byte 78,69,215    ; $a2 NEW
    .byte 84,65,66,168    ; $a3 TAB(
    .byte 84,207    ; $a4 TO
    .byte 70,206    ; $a5 FN
    .byte 83,80,67,168    ; $a6 SPC(
    .byte 84,72,69,206    ; $a7 THEN
    .byte 78,79,212    ; $a8 NOT
    .byte 83,84,69,208    ; $a9 STEP
    .byte 171    ; $aa +
    .byte 173    ; $ab -
    .byte 170    ; $ac *
    .byte 175    ; $ad /
    .byte 222    ; $ae ^
    .byte 65,78,196    ; $af AND
    .byte 79,210    ; $b0 OR
    .byte 190    ; $b1 >
    .byte 189    ; $b2 =
    .byte 188    ; $b3 <
    .byte 83,71,206    ; $b4 SGN
    .byte 73,78,212    ; $b5 INT
    .byte 65,66,211    ; $b6 ABS
    .byte 85,83,210    ; $b7 USR
    .byte 70,82,197    ; $b8 FRE
    .byte 80,79,211    ; $b9 POS
    .byte 83,81,210    ; $ba SQR
    .byte 82,78,196    ; $bb RND
    .byte 76,79,199    ; $bc LOG
    .byte 69,88,208    ; $bd EXP
    .byte 67,79,211    ; $be COS
    .byte 83,73,206    ; $bf SIN
    .byte 84,65,206    ; $c0 TAN
    .byte 65,84,206    ; $c1 ATN
    .byte 80,69,69,203    ; $c2 PEEK
    .byte 76,69,206    ; $c3 LEN
    .byte 83,84,82,164    ; $c4 STR$
    .byte 86,65,204    ; $c5 VAL
    .byte 65,83,195    ; $c6 ASC
    .byte 67,72,82,164    ; $c7 CHR$
    .byte 76,69,70,84,164    ; $c8 LEFT$
    .byte 82,73,71,72,84,164    ; $c9 RIGHT$
    .byte 77,73,68,164    ; $ca MID$
    .byte 71,207    ; $cb GO
    .byte 0

.org $a200
cold:
    cld
    jsr basic_vectors
    jsr basic_init
    jsr $ffcc
    sec
    jsr $ff99
    stx memsiz
    sty memsiz+1
    sec
    jsr $ff9c
    inx
    stx txttab
    sty txttab+1
    jsr new_program
    lda #<welcome
    ldy #>welcome
    jsr puts
warm:
    jsr $ffcc
    jmp ($0302)
basic_vectors:
    ldx #11
set_basic_vector:
    lda basic_table,x
    sta $0300,x
    dex
    bpl set_basic_vector
    rts
basic_table:
    .word syntax,prompt,tokenize,list_token,statement,atom
welcome:
    .byte 13
    .text "       **** AURA BASIC 64 ****"
    .byte 13,13
    .text " 64K RAM SYSTEM  38911 BASIC BYTES FREE"
    .byte 13,0
ready_text:
    .byte 13
    .text "READY."
    .byte 13,0

prompt:
    ldx #$fa
    txs
    cld
    cli
    lda #0
    sta depth
    lda #255
    sta curlin+1
    sta direct
    lda #<ready_text
    ldy #>ready_text
    jsr puts
read_command:
    ldx #0
input_loop:
    txa
    pha
    jsr cin
    tay
    pla
    tax
    tya
    cmp #13
    beq entered
    cpx #79
    jcs syntax
    sta buffer,x
    inx
    bne input_loop
entered:
    lda #0
    sta buffer,x
    jsr crunch
    lda #0
    sta ip
    lda #2
    sta ip+1
    jsr peek
    beq read_command
    jsr is_digit
    jcs execute
    jsr unsigned
    jsr save_number
    jsr peek
    jmp edit
crunch:
    jmp ($0304)

; X reads the line. The write index never overtakes it. Literals, DATA fields
; and the rest of a REM line are copied verbatim.
tokenize:
    ldx #0
    stx index
    stx quoted
    stx mode
token_loop:
    lda buffer,x
    beq token_end
    cmp #34
    beq toggle_quote
    bit quoted
    bmi store_token
    cmp #58
    beq colon_token
    ldy mode
    bne store_token
    cmp #63
    beq print_token
    lda #128
    sta token
    ldy #0
try_word:
    stx length
word_char:
    lda keywords,y
    and #127
    cmp buffer,x
    bne wrong_word
    inx
    lda keywords,y
    bmi found_word
    iny
    bne word_char
wrong_word:
    ldx length
skip_word:
    lda keywords,y
    iny
    cmp #128
    bcc skip_word
    inc token
    lda token
    cmp #$cc
    bcc try_word
    lda buffer,x
    jmp store_token
found_word:
    dex
    lda token
    cmp #$8f
    beq rem_token
    cmp #$83
    bne store_token
    sta mode
    jmp store_token
print_token:
    lda #$99
    bne store_token
toggle_quote:
    lda quoted
    eor #255
    sta quoted
    lda #34
    bne store_token
colon_token:
    ldy #0
    sty mode
store_token:
    ldy index
    sta buffer,y
    inc index
    inx
    bne token_loop
token_end:
    ldy index
    sta buffer,y
    rts
rem_token:
    ldy index
copy_comment:
    sta buffer,y
    iny
    inx
    lda buffer,x
    bne copy_comment
    sta buffer,y
    rts

new_program:
    ldy #0
    tya
    sta (txttab),y
    iny
    sta (txttab),y
    clc
    lda txttab
    adc #2
    sta vartab
    lda txttab+1
    adc #0
    sta vartab+1
clear_variables:
    ldx #1
clear_ptrs:
    lda vartab,x
    sta arytab,x
    sta strend,x
    lda memsiz,x
    sta fretop,x
    dex
    bpl clear_ptrs
    lda #0
    sta depth
    sta datptr
    sta datptr+1
    sta $3e
    rts

puts:
    sta tmpstr
    sty tmpstr+1
    ldy #0
puts_next:
    lda (tmpstr),y
    beq puts_end
    jsr cout
    iny
    bne puts_next
puts_end:
    rts
new_line:
    lda #13
    jmp cout
space:
    lda #32
    jmp cout
save_number:
    lda val
    sta number
    lda val+1
    sta number+1
    rts
first_line:
    lda txttab
    sta line
    lda txttab+1
    sta line+1
    rts
read_link:
    ldy #0
    lda (line),y
    sta nextline
    iny
    lda (line),y
    sta nextline+1
    rts
forward:
    lda nextline
    sta line
    lda nextline+1
    sta line+1
    rts
find_line:
    jsr first_line
search_line:
    jsr read_link
    beq not_found
    ldy #3
    lda (line),y
    cmp number+1
    bne compare_line
    dey
    lda (line),y
    cmp number
compare_line:
    bcs found_place
    jsr forward
    jmp search_line
not_found:
    lda #1
found_place:
    rts

.org $a437
    jmp syntax
.org $a474
    jmp prompt
.org $a483
    jmp read_command
.org $a533
    jmp relink
.org $a57c
    jmp tokenize
.org $a613
    jmp find_line
.org $a642
    jmp new_program
.org $a659
    jmp clear_variables
.org $a68e
    jmp first_line
.org $a7ae
    jmp execute
.org $ab1e
    jmp puts

; A line edit closes the deleted range then opens a gap for the new record.
; Check the final end address before changing either the program or its links.
.org $a691
edit:
    ldy #0
    lda (ip),y
    beq empty_edit
    dey
measure:
    iny
    lda (ip),y
    bne measure
    tya
    clc
    adc #5
empty_edit:
    sta length
    jsr find_line
    beq remove_old
    lda line
    sta nextline
    lda line+1
    sta nextline+1
remove_old:
    sec
    lda vartab
    sbc nextline
    sta aux
    lda vartab+1
    sbc nextline+1
    sta aux+1
    clc
    lda line
    adc length
    sta toptr
    lda line+1
    adc #0
    sta toptr+1
    clc
    lda toptr
    adc aux
    sta aux2
    lda toptr+1
    adc aux+1
    sta aux2+1
    cmp memsiz+1
    jcs out_of_memory
    lda toptr
    cmp nextline
    lda toptr+1
    sbc nextline+1
    bcs copy_back
    ldy #0
copy_ahead:
    lda (nextline),y
    sta (toptr),y
    inc toptr
    bne copied_byte
    inc toptr+1
copied_byte:
    inc nextline
    bne check_ahead
    inc nextline+1
check_ahead:
    lda nextline
    cmp vartab
    bne copy_ahead
    lda nextline+1
    cmp vartab+1
    bne copy_ahead
    jmp write_record
copy_back:
    lda aux2
    sta toptr
    lda aux2+1
    sta toptr+1
    ldy #0
copy_tail:
    lda vartab
    bne tail_source
    dec vartab+1
tail_source:
    dec vartab
    lda toptr
    bne tail_dest
    dec toptr+1
tail_dest:
    dec toptr
    lda (vartab),y
    sta (toptr),y
    lda vartab
    cmp nextline
    bne copy_tail
    lda vartab+1
    cmp nextline+1
    bne copy_tail
write_record:
    lda aux2
    sta vartab
    lda aux2+1
    sta vartab+1
    ldy length
    beq linked
    ldy #2
    lda number
    sta (line),y
    iny
    lda number+1
    sta (line),y
    ldx ip
write_line:
    iny
    lda buffer,x
    sta (line),y
    inx
    cmp #0
    bne write_line
linked:
    jsr relink
    jsr clear_variables
    jmp read_command

.org $a486
relink:
    jsr first_line
link_record:
    sec
    lda vartab
    sbc line
    tax
    lda vartab+1
    sbc line+1
    bne rechain
    cpx #2
    beq link_end
rechain:
    ldy #3
scan_eol:
    iny
    jeq syntax
    lda (line),y
    bne scan_eol
    iny
    tya
    clc
    adc line
    sta nextline
    lda line+1
    adc #0
    sta nextline+1
    ldy #0
    lda nextline
    sta (line),y
    iny
    lda nextline+1
    sta (line),y
    jsr forward
    jmp link_record
link_end:
    rts

.org $a7b1
list_program:
    jsr list_start
list_more:
    jsr read_link
    jeq prompt
    ldy #2
    lda (line),y
    sta val
    iny
    lda (line),y
    sta val+1
    lda number
    cmp val
    lda number+1
    sbc val+1
    jcc prompt
    jsr print_unsigned
    jsr space
    lda #0
    sta quoted
    sta mode
    ldy #4
list_char:
    lda (line),y
    beq listed
    cmp #34
    bne list_plain
    lda quoted
    eor #255
    sta quoted
    lda #34
list_plain:
    bit quoted
    bmi list_literal
    bit mode
    bmi list_literal
    cmp #$8f
    bne list_word
    sta mode
list_word:
    cmp #128
    bcc list_literal
    cmp #$cc
    bcs list_literal
    jsr vector_list
    jmp next_list
list_literal:
    jsr cout
next_list:
    iny
    bne list_char
listed:
    jsr new_line
    jsr stop
    jeq prompt
    jsr forward
    jmp list_more
vector_list:
    jmp ($0306)
list_token:
    sec
    sbc #128
    sta token
    ldx #0
word_start:
    lda token
    beq emit_word
word_seek:
    lda keywords,x
    inx
    cmp #128
    bcc word_seek
    dec token
    jmp word_start
emit_word:
    lda keywords,x
    and #127
    jsr cout
    lda keywords,x
    inx
    cmp #128
    bcc emit_word
    rts

run:
    jsr clear_variables
    jsr peek
    jsr is_digit
    jcc goto_line
    jsr first_line
line_start:
    lda #0
    sta direct
    jsr read_link
    jeq prompt
    ldy #2
    lda (line),y
    sta curlin
    iny
    lda (line),y
    sta curlin+1
    clc
    lda line
    adc #4
    sta ip
    lda line+1
    adc #0
    sta ip+1
execute:
    jsr stop
    jeq interrupted
    jsr peek
    beq next_record
    cmp #58
    beq more_statements
    jsr dispatch
    jsr peek
    beq next_record
    cmp #58
    jne syntax
more_statements:
    jsr bump
    jmp execute
next_record:
    lda direct
    jne prompt
    jsr read_link
    jsr forward
    jmp line_start
dispatch:
    jmp ($0308)
statement:
    jsr peek
    cmp #$80
    jcc assign
    cmp #$cb
    jeq go_to
    cmp #$a3
    jcs syntax
    asl
    tax
    jsr bump
    lda handlers+1,x
    pha
    lda handlers,x
    pha
    rts
handlers:
    .word prompt-1,for_loop-1,next_loop-1,skip_data-1,channel_input-1,ask_input-1
    .word dimension-1,read_data-1,assign-1,goto_line-1,run-1,condition-1,restore_data-1
    .word gosub-1,sub_return-1,remark-1,interrupted-1,on_jump-1,wait_io-1,load_basic-1
    .word save_basic-1,verify_basic-1,define_fn-1,poke-1,channel_print-1,print-1,cont-1
    .word list_program-1,clear_variables-1,command_out-1,sys-1,open_basic-1,close_basic-1
    .word get_key-1,new_program-1

go_to:
    lda #$a4
    jsr require
goto_line:
    jsr line_number
    jmp jump_number
line_number:
    jsr peek
    jsr is_digit
    jcs syntax
    jsr unsigned
    jmp save_number
jump_number:
    jsr find_line
    jne undefined
    ; Discard the return to execute when transferring control.
    pla
    pla
    jmp line_start

remark:
    jsr raw
    beq rem_done
    jsr bump
    jmp remark
rem_done:
    rts
condition:
    jsr expression
    jsr q_test
    beq remark
    jsr peek
    cmp #$89
    beq then_goto
    lda #$a7
    jsr require
    jsr peek
    jsr is_digit
    bcc goto_line
    jmp dispatch
then_goto:
    jsr bump
    jmp goto_line

; Implement SYS with the documented register block, including processor flags.
sys:
    jsr expression
    jsr check_address
    lda val
    sta $14
    lda val+1
    sta $15
    lda $030f
    pha
    lda $030c
    ldx $030d
    ldy $030e
    plp
    jsr call_code
    php
    sta $030c
    stx $030d
    sty $030e
    pla
    sta $030f
    cld
    rts
call_code:
    jmp ($14)
poke:
    jsr expression
    jsr check_address
    lda val
    pha
    lda val+1
    pha
    jsr comma
    jsr expression
    jsr check_byte
    pla
    sta aux+1
    pla
    sta aux
    ldy #0
    lda val
    sta (aux),y
    rts
wait_io:
    jsr expression
    jsr check_address
    jsr save_number
    jsr comma
    jsr expression
    lda val
    pha
    lda #0
    sta val
    jsr peek
    cmp #44
    bne do_wait
    jsr bump
    jsr expression
do_wait:
    pla
    sta rhs
    ldy #0
wait_more:
    lda (number),y
    eor val
    and rhs
    beq wait_more
    rts

list_start:
    jsr first_line
    jsr peek
    beq list_to_end
    cmp #$ab
    beq list_range
    jsr line_number
    jsr find_line
    jsr peek
    cmp #$ab
    bne no_range
list_range:
    jsr bump
    jsr peek
    jne line_number
list_to_end:
    lda #255
    sta number
    sta number+1
no_range:
    rts

.org $ab21
; Control frames use page one below the hardware stack. The saved source
; position includes the separator, so inline and multi-line loops agree.
push_frame:
    ldx depth
    cpx #120
    jcs out_of_memory
    sta stack,x
    lda line
    sta stack+1,x
    lda line+1
    sta stack+2,x
    lda ip
    sta stack+3,x
    lda ip+1
    sta stack+4,x
    lda direct
    sta stack+5,x
    txa
    clc
    adc #24
    sta depth
    rts
resume_frame:
    lda stack+1,x
    sta line
    lda stack+2,x
    sta line+1
    lda stack+3,x
    sta ip
    lda stack+4,x
    sta ip+1
    lda stack+5,x
    sta direct
    bne frame_done
    ldy #2
    lda (line),y
    sta curlin
    iny
    lda (line),y
    sta curlin+1
frame_done:
    rts
previous_frame:
    sec
    lda depth
    sbc #24
    jcc no_frame
    tax
    lda stack,x
    rts
gosub:
    jsr line_number
    lda #$8d
    jsr push_frame
    jmp jump_number
sub_return:
    lda depth
    jeq return_error
    jsr previous_frame
    stx depth
    cmp #$8d
    bne sub_return
    jmp resume_frame
for_loop:
    jsr variable
    bit varname+1
    jmi syntax
    lda varptr
    pha
    lda varptr+1
    pha
    jsr set_value
    lda #$a4
    jsr require
    jsr expression
    ldx #7
save_limit:
    lda leftq,x
    pha
    dex
    bpl save_limit
    lda #1
    jsr small
    jsr peek
    cmp #$a9
    bne got_step
    jsr bump
    jsr expression
got_step:
    lda #$81
    jsr push_frame
    ldy #0
loop_bound:
    pla
    sta stack+8,x
    lda leftq,y
    sta stack+16,x
    inx
    iny
    cpy #8
    bne loop_bound
    txa
    sec
    sbc #8
    tax
    pla
    sta stack+7,x
    pla
    sta stack+6,x
    rts
next_loop:
    jsr peek
    jsr is_letter
    bcs implied_next
    jsr variable
next_named:
    jsr previous_frame
    cmp #$81
    jne no_frame
    lda stack+6,x
    cmp varptr
    bne skip_frame
    lda stack+7,x
    cmp varptr+1
    beq step_var
skip_frame:
    stx depth
    jmp next_named
implied_next:
    jsr previous_frame
    cmp #$81
    jne no_frame
    lda stack+6,x
    sta varptr
    lda stack+7,x
    sta varptr+1
step_var:
    ; The variable is a packed five-byte number. Keep the loop bounds
    ; and increment in working precision until NEXT completes.
    txa
    pha
    jsr unpack
    pla
    tax
    pha
    ldy #0
load_step:
    lda stack+16,x
    sta rightq,y
    inx
    iny
    cpy #8
    bne load_step
    jsr plus
    pla
    tax
    pha
    ldy #0
load_limit:
    lda stack+8,x
    sta rightq,y
    inx
    iny
    cpy #8
    bne load_limit
    jsr compare_q
    pha
    jsr store_val
    pla
    tay
    pla
    tax
    cpy #2
    jeq resume_frame
    lda stack+23,x
    bmi descending
    cpy #4
    jeq resume_frame
    jmp end_for
descending:
    cpy #1
    jeq resume_frame
end_for:
    stx depth
    jsr peek
    cmp #44
    bne next_end
    jsr bump
    jmp next_loop
next_end:
    rts
on_jump:
    jsr expression
    jsr peek
    cmp #$89
    beq on_valid
    cmp #$8d
    jne syntax
on_valid:
    sta optemp
    jsr bump
    lda val
    sta length
    lda #0
    sta aux2+1
    sta aux2
    sta quoted
on_number:
    jsr line_number
    dec length
    bne on_all
    inc quoted
    lda number
    sta aux2
    lda number+1
    sta aux2+1
on_all:
    jsr peek
    cmp #44
    bne on_end
    jsr bump
    jmp on_number
on_end:
    lda quoted
    beq next_end
    lda aux2
    sta number
    lda aux2+1
    sta number+1
    lda optemp
    cmp #$8d
    jne jump_number
    jsr push_frame
    jmp jump_number

; PRINT accepts adjacent items as well as BASIC's two field separators.
print:
    jsr peek
    beq print_cr
    cmp #58
    beq print_cr
    cmp #59
    beq semicolon
    cmp #44
    beq comma_tab
    cmp #$a3
    beq tab_to
    cmp #$a6
    beq spaces
    jsr string_test
    bcs print_num
    jsr string_value
    jsr peek
    cmp #$b1
    bcc print_text
    cmp #$b4
    bcs print_text
    jsr compare_text
    jmp print_result
print_text:
    ldy #0
send_string:
    cpy length
    beq print_after
    lda (tmpstr),y
    jsr cout
    iny
    bne send_string
print_num:
    jsr expression
print_result:
    jsr print_signed
    lda #29
    jsr cout
print_after:
    jsr peek
    cmp #$aa
    beq semicolon
    jmp print
comma_tab:
    jsr space
    lda col
    beq semicolon
    cmp #10
    beq semicolon
    cmp #20
    beq semicolon
    cmp #30
    bne comma_tab
semicolon:
    jsr bump
print_repeat:
    jsr peek
    beq print_return
    cmp #58
    jne print
print_return:
    rts
print_cr:
    jmp new_line
tab_to:
    jsr bump
    jsr expression
    jsr close_paren
    lda val
    sec
    sbc col
    bcs count_spaces
    adc #40
    jmp count_spaces
spaces:
    jsr bump
    jsr expression
    jsr close_paren
    lda val
count_spaces:
    tax
    beq print_repeat
print_space:
    jsr space
    dex
    bne print_space
    jmp print_repeat

assign:
    jsr is_clock
    jcs write_clock
    jsr variable
set_value:
    lda #$b2
    jsr require
    jsr remember_target
    bit varname
    bmi assign_number
    bit varname+1
    bmi assign_text
assign_number:
    jsr expression
    jsr restore_target
    jmp store_numeric
assign_text:
    jsr string_value
    jsr restore_target
    jsr store_string
    jmp append_strings
store_string:
    jsr reserve_text
    ldy #0
copy_text:
    cpy length
    beq descriptor
    lda (tmpstr),y
    sta (fretop),y
    iny
    bne copy_text
descriptor:
    ldy #0
    lda length
    sta (varptr),y
    iny
    lda fretop
    sta (varptr),y
    iny
    lda fretop+1
    sta (varptr),y
    rts

; DATA keeps its own record and byte cursors. Save the execution cursor while
; parsing an item. Quoted commas are part of a string.
data_line = $3f
skip_data:
    jsr raw
    beq data_skipped
    cmp #58
    beq data_skipped
    cmp #34
    bne skip_byte
    jsr literal
    jmp skip_data
skip_byte:
    jsr bump
    jmp skip_data
data_skipped:
    rts
restore_data:
    lda #0
    sta datptr+1
    rts
read_data:
    jsr variable
    lda ip
    pha
    lda ip+1
    pha
    lda datptr+1
    beq data_first
    sta ip+1
    lda datptr
    sta ip
    jsr peek
    cmp #44
    beq data_item
    jmp data_scan
data_first:
    lda txttab
    sta data_line
    lda txttab+1
    sta data_line+1
data_line_start:
    ldy #1
    lda (data_line),y
    jeq out_of_data
    lda data_line
    clc
    adc #4
    sta ip
    lda data_line+1
    adc #0
    sta ip+1
data_scan:
    jsr raw
    beq data_next_line
    cmp #$8f
    beq data_next_line
    cmp #$83
    beq data_item
    cmp #34
    bne data_advance
    jsr literal
    jmp data_scan
data_advance:
    jsr bump
    jmp data_scan
data_next_line:
    ldy #0
    lda (data_line),y
    tax
    iny
    lda (data_line),y
    sta data_line+1
    stx data_line
    jmp data_line_start
data_item:
    jsr bump
    jsr parse_item
    lda ip
    sta datptr
    lda ip+1
    sta datptr+1
    pla
    sta ip+1
    pla
    sta ip
    jsr peek
    cmp #44
    bne data_return
    jsr bump
    jmp read_data
data_return:
    rts
parse_item:
    jsr peek
    bit varname
    bmi numeric_item
    bit varname+1
    bmi text_item
numeric_item:
    cmp #45
    php
    bne positive_item
    jsr bump
positive_item:
    jsr decimal_number
    plp
    bne item_store
    jsr negate
item_store:
    jmp store_numeric
text_item:
    cmp #34
    bne bare_item
    jsr literal
    jmp store_string
bare_item:
    jsr point_string
item_run:
    jsr raw
    beq item_end
    cmp #44
    beq item_end
    cmp #58
    beq item_end
    inc length
    jsr bump
    jmp item_run
item_end:
    jmp store_string

get_key:
    jsr variable
    jsr getin
    bit varname
    bmi numeric_key
    bit varname+1
    bmi text_key
numeric_key:
    sec
    sbc #48
    cmp #10
    bcc valid_digit
    lda #0
valid_digit:
    jsr small
    jmp store_numeric
text_key:
    sta $02ff
    cmp #1
    lda #0
    adc #0
    sta length
    lda #255
    sta tmpstr
    lda #2
    sta tmpstr+1
    jmp store_string

channel_input:
    jsr expression
    ldx val
    jsr $ffc6
    jcs io_error
    jsr comma
    jsr input_value
    jmp $ffcc
ask_input:
    jsr peek
    cmp #34
    bne ask_mark
    jsr literal
    ldy #0
ask_print:
    cpy length
    beq end_prompt
    lda (tmpstr),y
    jsr cout
    iny
    bne ask_print
end_prompt:
    lda #59
    jsr require
ask_mark:
    lda #63
    jsr cout
    jsr space
input_value:
    jsr variable
    lda ip
    pha
    lda ip+1
    pha
    ldy #0
input_byte:
    tya
    pha
    jsr cin
    jcs io_error
    tax
    pla
    tay
    txa
    cmp #13
    beq input_end
    sta $033c,y
    iny
    cpy #79
    bcc input_byte
input_end:
    lda #0
    sta $033c,y
    lda #$3c
    sta ip
    lda #3
    sta ip+1
    jsr parse_item
    pla
    sta ip+1
    pla
    sta ip
    rts

channel_print:
    jsr command_out
    jmp $ffcc
command_out:
    jsr expression
    ldx val
    jsr $ffc9
    jcs io_error
    jsr peek
    cmp #44
    bne command_done
    jsr bump
    jmp print
command_done:
    rts
close_basic:
    jsr expression
    lda val
    jmp $ffc3
open_basic:
    jsr expression
    lda val
    sta lfn
    jsr optional_device
    jsr peek
    cmp #44
    beq open_name
    lda #0
    sta namelen
    jmp open_start
open_name:
    jsr bump
    jsr read_name
open_start:
    jsr $ffc0
    jcs io_error
    rts
read_name:
    jsr string_value
    lda length
    ldx tmpstr
    ldy tmpstr+1
    jmp $ffbd
file_args:
    jsr read_name
    lda #1
    sta lfn
optional_device:
    lda #1
    sta device
    lda #0
    sta second
    jsr peek
    cmp #44
    bne file_ready
    jsr bump
    jsr expression
    lda val
    sta device
    jsr peek
    cmp #44
    bne file_ready
    jsr bump
    jsr expression
    lda val
    sta second
file_ready:
    rts
save_basic:
    jsr file_args
    lda #$2b
    ldx vartab
    ldy vartab+1
    jsr $ffd8
    bcs io_error
    rts
verify_basic:
    lda #1
    bne load_mode
load_basic:
    lda #0
load_mode:
    pha
    jsr file_args
    pla
    pha
    ldx txttab
    ldy txttab+1
    jsr $ffd5
    bcs io_error
    pla
    bne verify_done
    stx vartab
    sty vartab+1
    jsr relink
    jsr clear_variables
    jmp warm
verify_done:
    lda status
    and #16
    bne io_error
    rts

io_error:
    lda #<io_text
    ldy #>io_text
    jmp basic_error
io_text:
    .text "?DEVICE NOT PRESENT"
    .byte 0
undefined:
    lda #<undefined_text
    ldy #>undefined_text
    jmp basic_error
undefined_text:
    .text "?UNDEF'D STATEMENT"
    .byte 0
syntax:
    lda #<syntax_text
    ldy #>syntax_text
    jmp basic_error
syntax_text:
    .text "?SYNTAX"
    .byte 0
no_frame:
    lda #<frame_text
    ldy #>frame_text
    jmp basic_error
frame_text:
    .text "?NEXT WITHOUT FOR"
    .byte 0
out_of_data:
    lda #<data_text
    ldy #>data_text
    jmp basic_error
data_text:
    .text "?OUT OF DATA"
    .byte 0
out_of_memory:
    lda #<memory_text
    ldy #>memory_text
    jmp basic_error
memory_text:
    .text "?OUT OF MEMORY"
    .byte 0
zero_divisor:
    lda #<division_text
    ldy #>division_text
    jmp basic_error
division_text:
    .text "?DIVISION BY ZERO"
    .byte 0
basic_error:
    pha
    jsr $ffcc
    pla
    jsr puts
    lda #<error_text
    ldy #>error_text
    jsr puts
    jmp show_location
error_text:
    .text "  ERROR"
    .byte 0
interrupted:
    lda line
    sta $3d
    lda line+1
    sta $3e
    lda ip
    sta $3b
    lda ip+1
    sta $3c
    lda #<break_text
    ldy #>break_text
    jsr puts
show_location:
    lda direct
    jne warm
    lda #<in_text
    ldy #>in_text
    jsr puts
    lda curlin
    sta val
    lda curlin+1
    sta val+1
    jsr print_unsigned
    jmp warm
break_text:
    .text "BREAK"
    .byte 0
in_text:
    .text " IN "
    .byte 0
cont:
    lda $3e
    jeq syntax
    sta line+1
    lda $3d
    sta line
    lda $3b
    sta ip
    lda $3c
    sta ip+1
    lda #0
    sta direct
    rts
endbasic:
