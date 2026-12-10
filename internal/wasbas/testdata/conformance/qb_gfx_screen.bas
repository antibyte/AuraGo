'$DIALECT: QB
' qb_gfx_screen: SCREEN modes with their sizes and colour ranges, PSET, PRESET, STEP, rounding, POINT and error 5 (P4c F3a)
ON ERROR GOTO Trap
PSET (0, 0), 1
n = POINT(0, 0)
SCREEN 3
SCREEN 1
PSET (319, 199), 3
PSET (320, 0), 3
PSET (1, 1), 4
a$ = STR$(POINT(319, 199)) + STR$(POINT(320, 0)) + STR$(POINT(0, 200)) + STR$(POINT(-1, 0))
SCREEN 2
PSET (639, 199)
PSET (2, 2), 2
b$ = STR$(POINT(639, 199))
PRESET (639, 199)
b$ = b$ + STR$(POINT(639, 199)) + STR$(POINT(640, 199))
SCREEN 7
PSET (0, 0), 16
PSET STEP(0, 0)
c$ = STR$(POINT(160, 100)) + STR$(POINT(319, 199))
SCREEN 9
PSET (639, 349), 14
c$ = c$ + STR$(POINT(639, 349)) + STR$(POINT(0, 350))
SCREEN 12
PSET (639, 479), 15
PSET STEP(-2, -3), 9
PSET STEP(1, 1)
PRESET (639, 479)
c$ = c$ + STR$(POINT(639, 479)) + STR$(POINT(637, 476)) + STR$(POINT(638, 477)) + STR$(POINT(0, 480))
SCREEN 13
PSET (2.5, 3.5), 255
PSET (5, 5), 7
d$ = STR$(POINT(2, 4)) + STR$(POINT(2.5, 3.5)) + STR$(POINT(3, 4)) + STR$(POINT(5, 5))
SCREEN 13
d$ = d$ + STR$(POINT(5, 5)) + STR$(POINT(2, 4))
PSET (0, 0), 256
PSET (0, 0), -2
SCREEN 0
SCREEN 0
PRINT "errors:"; e$
PRINT "mode 1:"; a$
PRINT "mode 2:"; b$
PRINT "modes 7, 9, 12:"; c$
PRINT "mode 13:"; d$
END
Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT
