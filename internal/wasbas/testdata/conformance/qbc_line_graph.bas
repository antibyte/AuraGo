'$DIALECT: QB
' qbc_line_graph: twelve monthly temperatures from DATA with the coldest, warmest and average month and the biggest changes, then a SCREEN 9 line graph with PSET and LINE -(x, y), a dotted average line and CIRCLE markers
DEFINT A-Z
DIM temp(1 TO 12)
lo = 1: hi = 1: sum = 0
FOR m = 1 TO 12
    READ temp(m)
    sum = sum + temp(m)
    IF temp(m) < temp(lo) THEN lo = m
    IF temp(m) > temp(hi) THEN hi = m
NEXT m
rise = 2: fall = 2
FOR m = 3 TO 12
    IF temp(m) - temp(m - 1) > temp(rise) - temp(rise - 1) THEN rise = m
    IF temp(m) - temp(m - 1) < temp(fall) - temp(fall - 1) THEN fall = m
NEXT m
PRINT "Coldest: month" + STR$(lo) + " at" + STR$(temp(lo)) + " C"
PRINT "Warmest: month" + STR$(hi) + " at" + STR$(temp(hi)) + " C"
PRINT USING "Average: ##.# C"; sum / 12
PRINT "Biggest rise into month" + STR$(rise) + ":" + STR$(temp(rise) - temp(rise - 1))
PRINT "Biggest fall into month" + STR$(fall) + ": " + STR$(temp(fall) - temp(fall - 1))
SCREEN 9
LINE (50, 20)-(50, 320), 7
LINE (50, 320)-(610, 320), 7
FOR t = 0 TO 25 STEP 5
    LINE (44, 300 - t * 10)-(50, 300 - t * 10), 7
NEXT t
avgY = 300 - (sum * 10 + 6) \ 12
LINE (50, avgY)-(610, avgY), 14, , &HAAAA
FOR m = 1 TO 12
    x = 70 + (m - 1) * 48
    y = 300 - temp(m) * 10
    IF m = 1 THEN PSET (x, y), 11 ELSE LINE -(x, y), 11
NEXT m
CIRCLE (70 + (lo - 1) * 48, 300 - temp(lo) * 10), 6, 9
CIRCLE (70 + (hi - 1) * 48, 300 - temp(hi) * 10), 6, 12
LOCATE 2, 10: PRINT "Monthly temperature (C)";
DATA 2, 3, 7, 11, 16, 19, 22, 21, 17, 12, 6, 3
