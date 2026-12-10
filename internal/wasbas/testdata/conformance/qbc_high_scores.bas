'$DIALECT: QB
' qbc_high_scores: a high-score table sorted by a bubble sort with SWAP, printed with STR$ and LEFT$ padding
DEFINT A-Z
CONST MAXP = 6
DIM nm$(1 TO MAXP), sc(1 TO MAXP)
FOR i = 1 TO MAXP
    READ nm$(i), sc(i)
NEXT i
DO
    swapped = 0
    FOR i = 1 TO MAXP - 1
        IF sc(i) < sc(i + 1) THEN
            SWAP sc(i), sc(i + 1)
            SWAP nm$(i), nm$(i + 1)
            swapped = -1
        END IF
    NEXT i
LOOP WHILE swapped
PRINT "RANK NAME       SCORE"
FOR i = 1 TO MAXP
    PRINT STR$(i) + ".  " + LEFT$(nm$(i) + "..........", 10) + STR$(sc(i))
NEXT i
DATA ZED, 1200, AMY, 4500, BOB, 300, KIM, 4500, LEO, 2750, MAX, 900
