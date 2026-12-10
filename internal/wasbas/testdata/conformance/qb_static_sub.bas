'$DIALECT: QB
' qb_static_sub: SUB ... STATIC keeps its variables and its DIM array between calls; a normal SUB starts fresh
FOR k = 1 TO 3
    Counter
    Fresh
NEXT
SUB Counter STATIC
    DIM hist(3) AS INTEGER
    n = n + 1
    hist(n) = n * 10
    PRINT n; hist(1) + hist(2) + hist(3); "|"
END SUB
SUB Fresh
    m = m + 1: PRINT m; "|"
END SUB
