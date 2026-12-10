'$DIALECT: QB
' qbc_collatz: Collatz step counts for 1 to 10 with WHILE ... WEND, MOD, LONG values and PRINT USING columns
DEFINT A-Z
best = 0: bestN = 0
FOR n = 1 TO 10
    v& = n: steps = 0: peak& = n
    WHILE v& <> 1
        IF v& MOD 2 = 0 THEN v& = v& \ 2 ELSE v& = 3 * v& + 1
        IF v& > peak& THEN peak& = v&
        steps = steps + 1
    WEND
    PRINT USING "n=## steps=## peak=###"; n; steps; peak&
    IF steps > best THEN best = steps: bestN = n
NEXT n
PRINT "Longest:" + STR$(bestN) + " with" + STR$(best) + " steps"
