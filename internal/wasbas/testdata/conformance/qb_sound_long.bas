'$DIALECT: QB
' qb_sound_long: notes and SOUND waits longer than the 10000 ms tone limit; a note over one hour raises error 5
DIM SHARED t0 AS DOUBLE
ON ERROR GOTO 900
t0 = TIMER
PLAY "T32 L1 C"
Lap "T32 L1"
PLAY "C..."
Lap "dots"
SOUND 100, 1000
Lap "1000 ticks"
SOUND 100, 65535
Lap "65535 ticks"
PLAY "C................"
Lap "16 dots"
END
900 PRINT "error" + STR$(ERR)
RESUME NEXT

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
