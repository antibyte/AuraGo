; sound.asm - beeper: one tone burst per frame (the emulator turns the toggles of a frame into one pitch)
; NOTETAB (n = 1..): two delay counts per note. A burst is 4 port toggles, half period = 13 * (N1 + N2) + 40 T-states.

; StartSfx: HL -> list of notes (one per frame, 0 = silent, 255 = end).
StartSfx:
    ld (V_SFXP),hl
    ret

; StartTune: HL -> tune events (note1, note2, frames; 255 = restart).
StartTune:
    ld (V_TUNEP),hl
    ld (V_TUNESTART),hl
    xor a
    ld (V_TUNECNT),a
    ret

; MusicStep: sets V_NOTE from the tune (0 = rest).
MusicStep:
    xor a
    ld (V_NOTE),a
    ld a,(V_MUSIC)
    or a
    ret z
    ld hl,(V_TUNEP)
    ld a,h
    or l
    ret z
    ld a,(V_TUNECNT)
    or a
    jr nz,.play
.fetch:
    ld a,(hl)
    cp 255
    jr nz,.ev
    ld hl,(V_TUNESTART)
    jr .fetch
.ev:ld (V_TUNEN1),a
    inc hl
    ld a,(hl)
    ld (V_TUNEN2),a
    inc hl
    ld a,(hl)
    ld (V_TUNECNT),a
    inc hl
    ld (V_TUNEP),hl
.play:
    ld a,(V_TUNECNT)
    dec a
    ld (V_TUNECNT),a
    ld a,(V_TUNEN2)
    or a
    jr z,.n1
    ld a,(V_TUNECNT)
    and 1
    jr z,.n1
    ld a,(V_TUNEN2)
    jr .set
.n1:ld a,(V_TUNEN1)
.set:
    ld (V_NOTE),a
    ret

; SoundFrame: pick this frame's note (effects win over music) and play it.
SoundFrame:
    call MusicStep
    ld hl,(V_SFXP)
    ld a,h
    or l
    jr z,.play
    ld a,(hl)
    cp 255
    jr z,.end
    inc hl
    ld (V_SFXP),hl
    ld (V_NOTE),a
    jr .play
.end:
    ld hl,0
    ld (V_SFXP),hl
.play:
    ld a,(V_NOTE)
    or a
    ret z
    ld l,a
    ld h,0
    add hl,hl
    ld de,NOTETAB-2
    add hl,de
    ld e,(hl)
    inc hl
    ld c,(hl)
    ld a,(V_BORDER)
    and 7
    ld h,a
    ld d,4
.t: ld a,h
    xor $10
    ld h,a
    out ($FE),a
    ld b,e
.w1:djnz .w1
    ld b,c
.w2:djnz .w2
    dec d
    jr nz,.t
    ld a,(V_BORDER)
    and 7
    out ($FE),a
    ret
