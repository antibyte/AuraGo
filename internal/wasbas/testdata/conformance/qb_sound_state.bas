'$DIALECT: QB
' qb_sound_state: T, L and O last across PLAY statements and SUBs; < and > stop at octaves 0 and 6; any string expression plays
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "T150 L8"
Lap "set"
PLAY "C"
Lap "C"
Tune "o6 >>> b < c"
Lap "tune"
m$ = "o0 <<< c"
PLAY m$ + " d"
Lap "low"
PLAY "T120"
Lap "T120"
FOR i% = 1 TO 2
    PLAY "N" + LTRIM$(STR$(i% * 40))
NEXT
Lap "N40 N80"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB

SUB Tune (s$)
    PLAY s$
END SUB
