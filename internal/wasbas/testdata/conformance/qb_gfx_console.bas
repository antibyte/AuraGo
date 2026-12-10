'$DIALECT: QB
' qb_gfx_console: SCREEN 0 after a graphics screen gives the console back: PRINT, the zone comma, CLS, COLOR and LOCATE forward to it, PRINT in a graphics mode never reaches stdout, and PSET and a bad LOCATE raise error 5 (P4c F4)
ON ERROR GOTO Trap
SCREEN 13
PRINT "drawn"
LINE (0, 0)-(319, 199), 4, BF
SCREEN 0
PRINT "gone"
CLS
COLOR 14, 1
PRINT "a", "b"
LOCATE 4, 3
PRINT "row 4";
PSET (1, 1), 2
COLOR 31
LOCATE 26, 1
LOCATE 6, 1
PRINT "errors:"; e$
END

Trap:
e$ = e$ + STR$(ERR)
RESUME NEXT
