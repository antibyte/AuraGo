'$DIALECT: QB
' qb_demo_lcg: the demos' own random numbers instead of RND: the ZX81 generator seed = (75 * seed + 74) MOD 65537 in Long, scaled to screen columns with \, and its full period of 65536 (P4c L1)
DEFINT A-Z
DECLARE SUB NextSeed ()
DIM SHARED seed AS LONG
seed = 1
FOR i = 1 TO 5
    NextSeed
    PRINT "seed" + STR$(seed) + " -> column" + STR$(seed * 320 \ 65537)
NEXT i
seed = 1
n& = 0
DO
    NextSeed
    n& = n& + 1
LOOP UNTIL seed = 1
PRINT "period:" + STR$(n&)

SUB NextSeed
    seed = (75 * seed + 74) MOD 65537
END SUB
