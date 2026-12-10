'$DIALECT: QB
' qb_demo_fixed_point: the Long fixed-point maths of qb-vector and qb-tunnel: scale 256, \ truncating toward zero, a 256-step cos/sin table for rotation, the perspective divide and Long screen offsets (P4c L1)
DEFINT A-Z
DIM ct(255) AS LONG, st(255) AS LONG
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    ct(i) = CLNG(256 * COS(i * pi2# / 256))
    st(i) = CLNG(256 * SIN(i * pi2# / 256))
NEXT i
PRINT "cos, sin at 0, 32, 64:" + STR$(ct(0)) + STR$(st(0)) + STR$(ct(32)) + STR$(st(32)) + STR$(ct(64)) + STR$(st(64))
PRINT "-300 \ 256 = " + STR$(-300 \ 256) + ", INT(-300 / 256) = " + STR$(INT(-300 / 256))
FOR a = 0 TO 128 STEP 32
    x& = (100 * ct(a)) \ 256
    y& = (100 * st(a)) \ 256
    PRINT "rotate (100, 0) by" + STR$(a) + ": " + LTRIM$(STR$(x&)) + " " + LTRIM$(STR$(y&))
NEXT a
FOR p = 1 TO 2
    READ px&, py&, pz&
    PRINT "project to" + STR$(160 + (px& * 200) \ pz&) + STR$(100 - (py& * 200) \ pz&)
NEXT p
ON ERROR GOTO Trap
yy = 199: xx = 319
PRINT "Long offset:" + STR$(yy * 320& + xx)
e = 0
o = yy * 320 + xx
IF e THEN PRINT "Integer offset: error" + STR$(e) ELSE PRINT "Integer offset:" + STR$(o)
END
Trap:
e = ERR
RESUME NEXT
DATA 100, 50, 400, -100, -50, 200
