'$DIALECT: QB
' qbc_spirograph: three spirograph curves from DATA: GOSUB Euclid finds the gcd that gives petals and turns, a 360-entry Long cosine table gives integer points, and PSET plus LINE -(x, y) join them in SCREEN 12
DEFINT A-Z
DIM cs(359) AS LONG, big(2), small(2), arm(2), cx(2), col(2)
FOR i = 0 TO 2
    READ big(i), small(i), arm(i), cx(i), col(i)
    a = big(i): b = small(i): GOSUB Euclid
    PRINT "Curve" + STR$(i + 1) + ": R" + STR$(big(i)) + ", r" + STR$(small(i)) + ", d" + STR$(arm(i)) + " ->" + STR$(big(i) \ g) + " petals," + STR$(small(i) \ g) + " turns"
NEXT i
pi# = 4 * ATN(1#)
FOR d = 0 TO 359
    cs(d) = CLNG(1024 * COS(d * pi# / 180))
NEXT d
SCREEN 12
FOR i = 0 TO 2
    a = big(i): b = small(i): GOSUB Euclid
    st = small(i) \ g: k2 = (big(i) - small(i)) \ g: rr = big(i) - small(i)
    FOR k = 0 TO 360 * st STEP st
        u = k MOD 360: v = ((k \ st) * k2) MOD 360
        x = cx(i) + (rr * cs(u) + arm(i) * cs(v)) \ 1024
        y = 240 + (rr * cs((u + 270) MOD 360) - arm(i) * cs((v + 270) MOD 360)) \ 1024
        IF k = 0 THEN PSET (x, y), col(i) ELSE LINE -(x, y), col(i)
    NEXT k
NEXT i
LOCATE 28, 36: PRINT "Spirograph";
END

Euclid:
DO WHILE b <> 0
    t = a MOD b: a = b: b = t
LOOP
g = a
RETURN
DATA 96, 36, 50, 115, 9
DATA 96, 60, 30, 320, 10
DATA 90, 35, 50, 525, 12
