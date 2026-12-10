'$DIALECT: QB
' qb_swap: SWAP exchanges numbers, array elements, TYPE values and strings; a fixed string is padded
TYPE Pt
    x AS INTEGER
END TYPE
a% = 1: b% = 2
SWAP a%, b%
PRINT a%; b%; "|"
DIM v(3) AS INTEGER
v(1) = 10: v(2) = 20
i = 1
SWAP v(i), v(i + 1)
PRINT v(1); v(2); "|"
DIM p AS Pt
DIM q AS Pt
p.x = 5: q.x = 7
SWAP p, q
PRINT p.x; q.x; "|"
l$ = "left": r$ = "right"
SWAP l$, r$
PRINT l$; " "; r$
DIM f AS STRING * 3
f = "abc": s$ = "right"
SWAP f, s$
PRINT "["; f; "]["; s$; "]"
