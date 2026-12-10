'$DIALECT: QB
' qb_sound_background: after MB, PLAY and SOUND return at once until MF; the mode at the end of the string decides
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "MB CDE"
Lap "MB CDE"
SOUND 440, 18.2
Lap "SOUND in MB"
PLAY "C"
Lap "C still MB"
PLAY "MF C"
Lap "MF C"
SOUND 440, 18.2
Lap "SOUND in MF"
PLAY "CD MB"
Lap "CD MB"
PLAY "MF"
Lap "MF alone"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
