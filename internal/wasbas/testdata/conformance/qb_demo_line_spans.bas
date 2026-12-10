'$DIALECT: QB
' qb_demo_line_spans: the polygon spans of qb-vector: LINE clips each pixel, LINE ... BF clips a one-row box at both ends in either direction and skips rows off the screen; POINT counts the pixels (P4c L1)
DEFINT A-Z
DECLARE FUNCTION RowCount (y, c)
SCREEN 13
LINE (-5, 10)-(5, 10), 4
LINE (315, 20)-(330, 20), 4
LINE (50, 30)-(41, 30), 4
LINE (-500, 40)-(900, 40), 9, BF
LINE (200, 50)-(100, 50), 9, BF
LINE (10, 60)-(10, 60), 9, BF
LINE (400, 70)-(500, 70), 9, BF
LINE (0, 200)-(319, 230), 9, BF
LINE (0, -9)-(319, -1), 9, BF
a = RowCount(10, 4): b = RowCount(20, 4): c = RowCount(30, 4)
d = RowCount(40, 9): e = RowCount(50, 9): f = RowCount(60, 9): g = RowCount(70, 9)
h = RowCount(199, 9) + RowCount(0, 9)
SCREEN 0
PRINT "LINE rows 10, 20, 30:" + STR$(a) + STR$(b) + STR$(c)
PRINT "BF rows 40, 50, 60, 70:" + STR$(d) + STR$(e) + STR$(f) + STR$(g)
PRINT "BF rows off the screen:" + STR$(h)

FUNCTION RowCount (y, c)
    n = 0
    FOR x = 0 TO 319
        IF POINT(x, y) = c THEN n = n + 1
    NEXT x
    RowCount = n
END FUNCTION
