'$DIALECT: QB
' qb_sound_play_timing: in MF mode PLAY waits for its notes; L, dots, P, N and T set the milliseconds
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "CDE"
Lap "CDE"
PLAY "L8 CDEF"
Lap "L8 CDEF"
PLAY "C4. D2.."
Lap "C4. D2.."
PLAY "P4 N0 N46"
Lap "P4 N0 N46"
PLAY "T240 C L16 C C"
Lap "T240"
PLAY "t60 o2 c+8 d-8"
Lap "t60"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
