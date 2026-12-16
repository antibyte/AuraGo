; SPDX-License-Identifier: MIT
; BASIC V2 variable area. Scalars grow from VARTAB up to ARYTAB. Each
; array has a two-byte name, LE size, rank and reversed BE extents.
; The first subscript changes fastest. String data grows down from MEMSIZ.
rank = $6a
width = $6b
factor16 = $6c
offset16 = $6e
indices = $02e0
saved_lhs = $02f0

.org $be00
dimension:
    jsr identifier
    lda #40
    jsr require
    lda #1
    jsr subscripts
    jsr peek
    cmp #44
    bne dim_done
    jsr bump
    jmp dimension
dim_done:
    rts
element:
    jsr bump
    lda #0
subscripts:
    ; Keep outer indices on the stack, including during nested lookups.
    pha
    lda varname
    pha
    lda varname+1
    pha
    lda #0
index_next:
    pha
    jsr expression
    lda val+2
    jne quantity
    bit val+1
    jmi quantity
    pla
    tax
    lda val+1
    pha
    lda val
    pha
    inx
    txa
    pha
    jsr peek
    cmp #44
    bne index_end
    jsr bump
    pla
    cmp #8
    jcs bad_index
    jmp index_next
index_end:
    jsr close_paren
    pla
    sta rank
    asl
    tax
    ldy #0
pop_index:
    pla
    sta indices,y
    iny
    dex
    bne pop_index
    pla
    sta varname+1
    pla
    sta varname
    pla
    sta explicit_dim
    lda #5
    bit varname
    bmi int_array
    bit varname+1
    bpl size_known
    lda #3
    bne size_known
int_array:
    lda #2
size_known:
    sta width
    lda arytab
    sta varptr
    lda arytab+1
    sta varptr+1
array_search:
    lda varptr
    cmp strend
    bne array_check
    lda varptr+1
    cmp strend+1
    beq create_array
array_check:
    ldy #0
    lda (varptr),y
    cmp varname
    bne array_next
    iny
    lda (varptr),y
    cmp varname+1
    bne array_next
    lda explicit_dim
    jne redim
    ldy #4
    lda (varptr),y
    cmp rank
    jne bad_index
    jmp array_position
array_next:
    ldy #2
    clc
    lda (varptr),y
    adc varptr
    tax
    iny
    lda (varptr),y
    adc varptr+1
    sta varptr+1
    stx varptr
    jmp array_search

create_array:
    lda width
    sta offset16
    lda #0
    sta offset16+1
    ldx #0
array_extent:
    lda #11
    sta factor16
    lda #0
    sta factor16+1
    lda explicit_dim
    beq array_product
    clc
    lda indices,x
    adc #1
    sta factor16
    lda indices+1,x
    adc #0
    sta factor16+1
array_product:
    txa
    clc
    adc #5
    tay
    ; Check space for the complete header before writing to RAM.
    jsr header_space
    lda factor16+1
    sta (varptr),y
    iny
    lda factor16
    sta (varptr),y
    jsr multiply_size
    inx
    inx
    txa
    lsr
    cmp rank
    bne array_extent
    txa
    clc
    adc #5
    sta length
    jsr add_header
    lda varptr
    clc
    adc offset16
    sta toptr
    lda varptr+1
    adc offset16+1
    jcs out_of_memory
    sta toptr+1
    jsr check_space
    ldy #0
    lda varname
    sta (varptr),y
    iny
    lda varname+1
    sta (varptr),y
    iny
    lda offset16
    sta (varptr),y
    iny
    lda offset16+1
    sta (varptr),y
    iny
    lda rank
    sta (varptr),y
    clc
    lda strend
    adc length
    sta strend
    bcc array_clear
    inc strend+1
array_clear:
    ldy #0
    tya
    sta (strend),y
    inc strend
    bne array_more
    inc strend+1
array_more:
    lda strend
    cmp toptr
    bne array_clear
    lda strend+1
    cmp toptr+1
    bne array_clear
    lda explicit_dim
    bne array_done
array_position:
    lda #0
    sta offset16
    sta offset16+1
    ldx #0
index_step:
    txa
    clc
    adc #5
    tay
    lda (varptr),y
    sta factor16+1
    iny
    lda (varptr),y
    sta factor16
    lda indices,x
    cmp factor16
    lda indices+1,x
    sbc factor16+1
    jcs bad_index
    jsr multiply_size
    clc
    lda offset16
    adc indices,x
    sta offset16
    lda offset16+1
    adc indices+1,x
    sta offset16+1
    inx
    inx
    txa
    lsr
    cmp rank
    bne index_step
    lda width
    sta factor16
    lda #0
    sta factor16+1
    jsr multiply_size
    txa
    clc
    adc #5
    jsr add_header
    clc
    lda varptr
    adc offset16
    sta varptr
    lda varptr+1
    adc offset16+1
    sta varptr+1
array_done:
    rts

.org $e719
add_header:
    clc
    adc offset16
    sta offset16
    bcc header_done
    inc offset16+1
    jeq out_of_memory
header_done:
    rts
header_space:
    lda rank
    asl
    clc
    adc #5
    clc
    adc varptr
    sta toptr
    lda varptr+1
    adc #0
    sta toptr+1
check_space:
    lda fretop
    cmp toptr
    lda fretop+1
    sbc toptr+1
    jcc out_of_memory
    rts
; Checked 16-bit multiplication prevents wrapped allocations.
multiply_size:
    lda #0
    sta aux
    sta aux+1
size_bit:
    lsr factor16+1
    ror factor16
    bcc size_shift
    clc
    lda aux
    adc offset16
    sta aux
    lda aux+1
    adc offset16+1
    jcs out_of_memory
    sta aux+1
size_shift:
    lda factor16
    ora factor16+1
    beq size_done
    asl offset16
    rol offset16+1
    jcs out_of_memory
    jmp size_bit
size_done:
    lda aux
    sta offset16
    lda aux+1
    sta offset16+1
    rts

; A right-hand expression can introduce a scalar and move every array.
remember_target:
    ldx #3
remember_byte:
    lda varname,x
    sta saved_lhs,x
    dex
    bpl remember_byte
    rts
restore_target:
    ldx #3
restore_byte:
    lda saved_lhs,x
    sta varname,x
    dex
    bpl restore_byte
    rts
open_slot:
    lda strend
    clc
    adc #7
    sta toptr
    lda strend+1
    adc #0
    sta toptr+1
    jsr check_space
    lda strend
    sta fromptr
    lda strend+1
    sta fromptr+1
    lda toptr
    sta strend
    lda toptr+1
    sta strend+1
    lda saved_lhs+2
    cmp arytab
    lda saved_lhs+3
    sbc arytab+1
    bcc move_array
    clc
    lda saved_lhs+2
    adc #7
    sta saved_lhs+2
    bcc move_array
    inc saved_lhs+3
move_array:
    lda fromptr
    cmp arytab
    bne move_byte
    lda fromptr+1
    cmp arytab+1
    beq slot_ready
move_byte:
    lda fromptr
    bne move_low
    dec fromptr+1
move_low:
    dec fromptr
    ldy #0
    lda (fromptr),y
    ldy #7
    sta (fromptr),y
    jmp move_array
slot_ready:
    clc
    lda arytab
    adc #7
    sta arytab
    bcc slot_done
    inc arytab+1
slot_done:
    rts

; Signed integer cells and array elements are stored most significant byte first.
store_numeric:
    bit varname
    jpl store_val
    lda val+1
    asl
    lda #0
    sbc #0
    eor #255
    cmp val+2
    jne quantity
    ldy #0
    lda val+1
    sta (varptr),y
    iny
    lda val
    sta (varptr),y
    rts
read_integer:
    ldy #0
    lda (varptr),y
    sta val+1
    iny
    lda (varptr),y
    sta val
    jmp signed_word

check_byte:
    lda val+1
    bne quantity
check_address:
    lda val+2
    bne quantity
    rts
quantity:
    lda #<quantity_text
    ldy #>quantity_text
    jmp basic_error
quantity_text:
    .text "?ILLEGAL QUANTITY"
    .byte 0
bad_index:
    lda #<index_text
    ldy #>index_text
    jmp basic_error
index_text:
    .text "?BAD SUBSCRIPT"
    .byte 0
redim:
    lda #<redim_text
    ldy #>redim_text
    jmp basic_error
redim_text:
    .text "?REDIM'D ARRAY"
    .byte 0
wrong_type:
    lda #<type_text
    ldy #>type_text
    jmp basic_error
type_text:
    .text "?TYPE MISMATCH"
    .byte 0
return_error:
    lda #<return_text
    ldy #>return_text
    jmp basic_error
return_text:
    .text "?RETURN WITHOUT GOSUB"
    .byte 0
