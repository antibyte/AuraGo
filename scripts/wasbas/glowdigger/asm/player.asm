; player.asm - Pip: movement, jump physics, collisions, pickups
; Rules (mirrored by tools/physics.mjs): hitbox x+1..x+6, y..y+15; walking 2 px/frame (full air control);
; conveyors add 2 px every other frame; jump = table JTAB (28 px high, releasing early cuts it), spring = 36 px.

; PipRows: C = first row, D = last row of Pip's body.
PipRows:
    ld a,(ENT+E_Y)
    ld c,a
    add a,15
    rrca
    rrca
    rrca
    and 31
    ld d,a
    ld a,c
    rrca
    rrca
    rrca
    and 31
    ld c,a
    ret

; FloorBelow: NZ when something solid (or a ledge, when exactly on a tile edge) is right under Pip's feet.
FloorBelow:
    ld a,(ENT+E_Y)
    add a,16
    ld c,a
    and 7
    ld e,TF_SOLID
    jr nz,.go
    ld e,TF_SOLID|TF_ONEWAY
.go:ld a,c
    rrca
    rrca
    rrca
    and 31
    ld c,a
    call FootCols
    jp AnyFlagH

; FootCols: B = first column, D = last column of the hitbox (x+1 .. x+6).
FootCols:
    ld a,(ENT+E_X)
    inc a
    rrca
    rrca
    rrca
    and 31
    ld b,a
    ld a,(ENT+E_X)
    add a,6
    rrca
    rrca
    rrca
    and 31
    ld d,a
    ret

; FindUnder: E = flag mask -> A = id of the first tile under Pip's feet with such a flag (0 = none), B, C = its cell.
FindUnder:
    ld a,(ENT+E_Y)
    add a,16
    rrca
    rrca
    rrca
    and 31
    ld c,a
    call FootCols
.l: push bc
    call GetTileCR
    ld (V_TMP),a
    call FlagsOf
    and e
    pop bc
    jr nz,.f
    inc b
    ld a,d
    cp b
    jr nc,.l
    xor a
    ret
.f: ld a,(V_TMP)
    ret

; TryRight / TryLeft: Z when Pip moved 2 pixels, NZ when a wall is in the way.
TryRight:
    call PipRows
    ld a,(ENT+E_X)
    add a,8
    rrca
    rrca
    rrca
    and 31
    ld b,a
    ld e,TF_SOLID
    call AnyFlagV
    or a
    ret nz
    ld hl,ENT+E_X
    inc (hl)
    inc (hl)
    xor a
    ret

TryLeft:
    call PipRows
    ld a,(ENT+E_X)
    dec a
    rrca
    rrca
    rrca
    and 31
    ld b,a
    ld e,TF_SOLID
    call AnyFlagV
    or a
    ret nz
    ld hl,ENT+E_X
    dec (hl)
    dec (hl)
    xor a
    ret

; StepDown: Z when Pip fell one pixel, NZ when he is standing on something.
StepDown:
    call FloorBelow
    jr nz,.land
    ld hl,ENT+E_Y
    inc (hl)
    xor a
    ret
.land:
    or 1
    ret

; StepUp: Z when Pip rose one pixel, NZ when his head hits something.
StepUp:
    ld a,(ENT+E_Y)
    dec a
    rrca
    rrca
    rrca
    and 31
    ld c,a
    call FootCols
    ld e,TF_SOLID
    call AnyFlagH
    or a
    ret nz
    ld hl,ENT+E_Y
    dec (hl)
    xor a
    ret

; NextJ: advance the jump table index.
NextJ:
    ld a,(V_PJ)
    cp J_TERM
    ret z
    cp J_SPRINGEND
    jr z,.apex
    inc a
    ld (V_PJ),a
    ret
.apex:
    ld a,J_APEX
    ld (V_PJ),a
    ret

; PlayerUpdate: one frame of Pip.
PlayerUpdate:
    xor a
    ld (V_MOVED),a
    ; ---- input -> dx ----
    ld a,(V_KEYS)
    ld c,a
    ld b,0
    bit 0,c
    jr z,.nl
    dec b
    dec b
.nl:bit 1,c
    jr z,.nr
    inc b
    inc b
.nr:ld a,b
    or a
    jr z,.nface
    ld (V_MOVED),a
    rlca
    and 1
    ld (ENT+E_DIR),a
.nface:
    ld a,b
    ld (V_MDX),a
    ; conveyor drift
    ld a,(V_PJ)
    cp J_GROUND
    jr nz,.nconv
    ld a,(V_FRAME)
    and 1
    jr nz,.nconv
    ld e,TF_CONV
    call FindUnder
    or a
    jr z,.nconv
    cp T_CONVR
    ld a,(V_MDX)
    jr nz,.cl
    add a,2
    jr .cs
.cl:sub 2
.cs:ld (V_MDX),a
.nconv:
    ; ---- horizontal ----
    ld a,(V_MDX)
    or a
    jr z,.vert
    bit 7,a
    jr nz,.left
    srl a
    ld b,a
.rl:push bc
    call TryRight
    pop bc
    jr nz,.vert
    djnz .rl
    jr .vert
.left:
    neg
    srl a
    ld b,a
.ll:push bc
    call TryLeft
    pop bc
    jr nz,.vert
    djnz .ll
.vert:
    ; ---- vertical ----
    ld a,(V_PJ)
    cp J_GROUND
    jr nz,.air
    call FloorBelow
    jr nz,.stand
    ld a,J_APEX
    ld (V_PJ),a
    jr .air
.stand:
    ld e,TF_SPRING          ; a spring under the feet launches Pip at once
    call FindUnder
    or a
    jr z,.nospr
    ld a,J_SPRING
    ld (V_PJ),a
    ld hl,SFX_SPRING
    call StartSfx
    jr .air
.nospr:
    ld a,(V_KEDGE)
    and K_JUMP
    jp z,.crumble
    xor a
    ld (V_PJ),a
    ld hl,SFX_JUMP
    call StartSfx
.air:
    ld a,(V_PJ)
    cp 5
    jr nc,.nocut
    ld a,(V_KEYS)
    and K_JUMP
    jr nz,.nocut
    ld a,5
    ld (V_PJ),a
.nocut:
    ld a,(V_PJ)
    ld e,a
    ld d,0
    ld hl,JTAB
    add hl,de
    ld a,(hl)
    or a
    jr z,.nextj
    bit 7,a
    jr nz,.up
    ld b,a
.dn:push bc
    call StepDown
    pop bc
    jr nz,.landed
    djnz .dn
    jr .nextj
.up:neg
    ld b,a
.upl:
    push bc
    call StepUp
    pop bc
    jr nz,.bump
    djnz .upl
    jr .nextj
.bump:
    ld a,J_APEX-1
    ld (V_PJ),a
    jr .nextj
.landed:
    ld a,J_GROUND
    ld (V_PJ),a
    jr .crumble
.nextj:
    call NextJ
.crumble:
    ; ---- crumbling floor ----
    ld a,(V_PJ)
    cp J_GROUND
    jr nz,.nocr
    ld e,TF_CRUMBLE
    call FindUnder
    or a
    jr z,.nocr
    ld a,(V_CRCNT)
    inc a
    ld (V_CRCNT),a
    cp 9
    jr c,.anim
    xor a
    ld (V_CRCNT),a
    call CrumbleStep
    jr .anim
.nocr:
    xor a
    ld (V_CRCNT),a
.anim:
    ; ---- animation frame ----
    ld a,(V_PJ)
    cp J_GROUND
    ld a,5
    jr nz,.setfr
    ld a,(V_MOVED)
    or a
    ld a,0
    jr nz,.walk
    ld (V_PANIM),a
    jr .setfr
.walk:
    ld a,(V_PANIM)
    inc a
    ld (V_PANIM),a
    rrca
    rrca
    and 3
    inc a
.setfr:
    ld (ENT+E_FR),a
    jp PlayerChecks

; CrumbleStep: advance every crumbling tile under Pip's feet by one stage.
CrumbleStep:
    ld a,(ENT+E_Y)
    add a,16
    rrca
    rrca
    rrca
    and 31
    ld c,a
    call FootCols
.l: push bc
    push de
    call GetTileCR
    ld e,a
    call FlagsOf
    and TF_CRUMBLE
    jr z,.n
    ld a,e
    cp T_CRUMB3
    jr z,.gone
    inc a
    jr .set
.gone:
    xor a
    ld hl,SFX_CRUMBLE
    push af
    call StartSfx
    pop af
.set:
    pop de
    pop bc
    push bc
    push de
    call SetTile
.n: pop de
    pop bc
    inc b
    ld a,d
    cp b
    jr nc,.l
    ret

; PlayerChecks: pickups, lift, hazards, guardians. Sets V_DEADF / V_DONEF.
PlayerChecks:
    ld a,(ENT+E_X)
    add a,2
    rrca
    rrca
    rrca
    and 31
    ld b,a
    ld a,(ENT+E_X)
    add a,5
    rrca
    rrca
    rrca
    and 31
    ld (V_TMP+2),a
    ld a,(ENT+E_Y)
    inc a
    rrca
    rrca
    rrca
    and 31
    ld c,a
    ld a,(ENT+E_Y)
    add a,15
    rrca
    rrca
    rrca
    and 31
    ld (V_TMP+3),a
.row:
    ld a,b
    ld (V_TMP+4),a
.col:
    push bc
    call GetTileCR
    pop bc
    or a
    jr z,.next
    cp T_CRYSTAL
    jr z,.crystal
    cp T_SWOFF
    jr z,.switch
    cp T_LIFTOPEN
    jr c,.hz
    cp T_LIFTOPEN+4
    jr nc,.hz
    ld a,1
    ld (V_DONEF),a
    jr .next
.hz:
    ld e,a
    call FlagsOf
    and TF_HAZ
    jr z,.next
    call HazardZone
    jr z,.next
    ld a,1
    ld (V_DEADF),a
    jr .next
.switch:
    push bc
    ld a,T_SWON
    call SetTile
    call OpenDoors
    ld hl,SFX_SWITCH
    call StartSfx
    pop bc
    jr .next
.crystal:
    push bc
    xor a
    call SetTile
    ld bc,$0100
    call AddScore
    ld hl,SFX_CRYSTAL
    call StartSfx
    ld hl,V_CRYSTALS
    dec (hl)
    jr nz,.cd
    call OpenLift
    ld hl,SFX_LIFT
    call StartSfx
.cd:pop bc
.next:
    inc b
    ld a,(V_TMP+2)
    cp b
    jr nc,.col
    ld a,(V_TMP+4)
    ld b,a
    inc c
    ld a,(V_TMP+3)
    cp c
    jr nc,.row
    ret

; HazardZone: E = hazard tile id at cell (B, C) -> NZ when Pip's body overlaps the dangerous part of the tile.
HazardZone:
    ld a,e
    sub T_SPIKES
    add a,a
    ld l,a
    ld h,0
    ld de,HZTAB
    add hl,de
    ld a,c
    add a,a
    add a,a
    add a,a
    ld d,a              ; tile top
    ld a,(hl)
    add a,d             ; zone top
    ld e,a
    inc hl
    ld a,(hl)
    add a,d             ; zone bottom
    ld d,a
    ld a,(ENT+E_Y)
    add a,15            ; Pip bottom
    cp e
    jr c,.no            ; bottom < zone top
    ld a,(ENT+E_Y)
    add a,2             ; Pip top
    cp d
    jr z,.yes
    jr nc,.no           ; top > zone bottom
.yes:
    or 1
    ret
.no:xor a
    ret
