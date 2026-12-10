'$DIALECT: QB
' qb_sound_sound_ticks: SOUND f, ticks waits round(ticks * 1000 / 18.2) ms; 0 ticks waits nothing; above 20000 Hz is silence
DIM SHARED t0 AS DOUBLE
t0 = TIMER
SOUND 440, 18.2
Lap "18.2"
SOUND 1000, 1
Lap "1"
SOUND 300, 9.1
Lap "9.1"
SOUND 880, 0
Lap "0"
SOUND 25000, 2
Lap "2 at 25000 Hz"
SOUND 500, 200
Lap "200"
SOUND 37, .5
Lap ".5"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
