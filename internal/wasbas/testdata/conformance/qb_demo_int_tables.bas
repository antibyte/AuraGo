'$DIALECT: QB
' qb_demo_int_tables: the demos' precomputed tables: a 256-step sine table rounded once with CINT, its symmetry, and a four-term plasma sum with AND 255 wrapping that stays inside 1-255 (P4c L1)
DEFINT A-Z
DIM s(255)
pi2# = 8 * ATN(1#)
FOR i = 0 TO 255
    s(i) = CINT(127 * SIN(i * pi2# / 256))
NEXT i
PRINT "quarter points:" + STR$(s(0)) + STR$(s(64)) + STR$(s(128)) + " " + STR$(s(192))
PRINT "s(16) s(32) s(48):" + STR$(s(16)) + STR$(s(32)) + STR$(s(48))
bad = 0
FOR i = 1 TO 127
    IF s(256 - i) <> -s(i) THEN bad = bad + 1
    IF s(128 - i) <> s(i) THEN bad = bad + 1
NEXT i
PRINT "symmetry errors:" + STR$(bad)
outside = 0
FOR t = 0 TO 600 STEP 75
    FOR y = 0 TO 199 STEP 9
        FOR x = 0 TO 319 STEP 11
            c = (s((x + t) AND 255) + s((y * 2 + t) AND 255) + s((x + y + t * 2) AND 255) + s((x * 3 - y + 512) AND 255)) \ 4 + 128
            IF c < 1 OR c > 255 THEN outside = outside + 1
        NEXT x
    NEXT y
NEXT t
PRINT "plasma values outside 1-255:" + STR$(outside)
