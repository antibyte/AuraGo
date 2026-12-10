'$DIALECT: QB
' qb_demo_play_mb_frames: a demo melody in MB mode does not hold the frame loop: frames advance the clock while the notes play, and MF waits only for its own notes (P4c L1)
DEFINT A-Z
DIM SHARED t0 AS DOUBLE
t0 = TIMER
PLAY "MB T150 L8 O3 CEGCEG>C<GEC"
Lap "MB melody"
FOR f = 1 TO 6
    WAIT &H3DA, 8
NEXT f
Lap "6 frames"
PLAY "MB P2"
Lap "MB pause"
PLAY "MF T240 L16 C"
Lap "MF note"
SOUND 523, 1
Lap "SOUND in MF"

SUB Lap (what$)
    PRINT what$ + STR$(CLNG((TIMER - t0) * 1000))
    t0 = TIMER
END SUB
