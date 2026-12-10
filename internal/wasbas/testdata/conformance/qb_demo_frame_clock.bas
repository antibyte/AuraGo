'$DIALECT: QB
' qb_demo_frame_clock: WAIT &H3DA, 8 is one frame of 1/60 s on the virtual clock; the demo HUD measures fps and Mpx/s with TIMER over 500 ms (P4c L1)
DEFINT A-Z
DIM t0 AS DOUBLE
t0 = TIMER
FOR f = 1 TO 4
    WAIT &H3DA, 8
    PRINT "frame" + STR$(f) + " at" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
NEXT f
t0 = TIMER
frames = 0
DO
    WAIT &H3DA, 8
    frames = frames + 1
    ms& = CLNG((TIMER - t0) * 1000)
LOOP UNTIL ms& >= 500
PRINT "frames:" + STR$(frames) + ", ms:" + STR$(ms&)
PRINT USING "##.# fps"; frames * 1000! / ms&
PRINT USING "#.## Mpx/s"; 64000! * frames / ms& / 1000
t0 = TIMER
WAIT &H3DA, 8, 8
PRINT "bit 3 set:" + STR$(CLNG((TIMER - t0) * 1000)) + " ms"
