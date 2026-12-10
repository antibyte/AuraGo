'$DIALECT: QB
' qbc_artillery: three cannon shots from DATA with integer physics (velocity, gravity 1 per tick), their landing point, peak and miss distance, then a SCREEN 1 picture of the trajectories with CIRCLE craters and SOUND on each impact
DEFINT A-Z
CONST SHOTS = 3, GROUND = 150, X0 = 20, T1 = 160, T2 = 180
DIM px(1 TO SHOTS, 30), py(1 TO SHOTS, 30), ticks(1 TO SHOTS), hit(1 TO SHOTS)
hits = 0
FOR n = 1 TO SHOTS
    READ vx, vy
    PRINT "Shot" + STR$(n) + ": vx" + STR$(vx) + ", vy " + STR$(vy);
    x = X0: y = GROUND: t = 0: peak = y
    px(n, 0) = x: py(n, 0) = y
    DO
        x = x + vx: y = y + vy: vy = vy + 1: t = t + 1
        px(n, t) = x: py(n, t) = y
        IF y < peak THEN peak = y
    LOOP UNTIL y >= GROUND
    ticks(n) = t
    PRINT " lands at x" + STR$(x) + " after" + STR$(t) + " ticks, peak y" + STR$(peak);
    IF x < T1 THEN PRINT ", short by" + STR$(T1 - x)
    IF x > T2 THEN PRINT ", long by" + STR$(x - T2)
    IF x >= T1 AND x <= T2 THEN PRINT ", HIT": hit(n) = -1: hits = hits + 1
NEXT n
PRINT "Hits:" + STR$(hits) + " of" + STR$(SHOTS)
SCREEN 1
LINE (0, GROUND + 1)-(319, 199), 1, BF
LINE (T1, GROUND - 4)-(T2, GROUND), 2, BF
LINE (X0 - 6, GROUND - 6)-(X0 + 4, GROUND), 3, BF
FOR n = 1 TO SHOTS
    FOR t = 0 TO ticks(n)
        PSET (px(n, t), py(n, t)), 3
    NEXT t
    x = px(n, ticks(n))
    IF hit(n) THEN
        CIRCLE (x, GROUND), 10, 3
        SOUND 880, 4
    ELSE
        CIRCLE (x, GROUND), 5, 2
        SOUND 110, 2
    END IF
NEXT n
LOCATE 2, 2: PRINT "ARTILLERY";
DATA 4, -10, 7, -11, 6, -12
