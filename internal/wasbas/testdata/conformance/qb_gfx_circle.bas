'$DIALECT: QB
' qb_gfx_circle: CIRCLE with the default aspect of modes 13, 2 and 9, arcs, negative angles with radius lines, a given aspect, STEP and radius 0 (P4c F3a)
ON ERROR GOTO Trap
SCREEN 13
CIRCLE (160, 100), 50, 1
a$ = STR$(POINT(210, 100)) + STR$(POINT(110, 100)) + STR$(POINT(160, 58)) + STR$(POINT(160, 142)) + STR$(POINT(160, 59)) + STR$(POINT(211, 100))
CIRCLE (10, 10), -1
CIRCLE (10, 10), 5, 1, , , -1
SCREEN 2
CIRCLE (320, 100), 60, 1
a$ = a$ + " |" + STR$(POINT(380, 100)) + STR$(POINT(320, 75)) + STR$(POINT(320, 76))
SCREEN 9
CIRCLE (320, 175), 48, 14
a$ = a$ + " |" + STR$(POINT(368, 175)) + STR$(POINT(320, 140)) + STR$(POINT(320, 141))
SCREEN 12
Scene
b$ = STR$(POINT(110, 100)) + STR$(POINT(90, 100)) + STR$(POINT(100, 90)) + STR$(POINT(100, 110)) + STR$(POINT(106, 92)) + STR$(POINT(109, 100)) + STR$(POINT(100, 100))
c$ = STR$(POINT(220, 100)) + STR$(POINT(200, 80)) + STR$(POINT(212, 84)) + STR$(POINT(188, 84)) + STR$(POINT(212, 116)) + STR$(POINT(180, 100))
d$ = STR$(POINT(300, 90)) + STR$(POINT(290, 100)) + STR$(POINT(288, 84)) + STR$(POINT(312, 84)) + STR$(POINT(310, 100)) + STR$(POINT(300, 110))
f$ = STR$(POINT(420, 100)) + STR$(POINT(400, 90)) + STR$(POINT(400, 89)) + STR$(POINT(412, 92)) + STR$(POINT(400, 80)) + STR$(POINT(500, 100)) + STR$(POINT(501, 100))
SCREEN 0
PRINT "default aspect:"; a$
PRINT "errors:"; e$
PRINT "circle:"; b$
PRINT "arc:"; c$
PRINT "pie:"; d$
PRINT "aspect, step, radius 0:"; f$
SCREEN 12
Scene
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT

SUB Scene
    CIRCLE (100, 100), 10, 2
    CIRCLE (200, 100), 20, 3, 0, 1.5708
    CIRCLE (300, 100), 20, 4, -1.5708, -3.1416
    CIRCLE (400, 100), 20, 5, , , .5
    CIRCLE STEP(100, 0), 0, 6
END SUB
