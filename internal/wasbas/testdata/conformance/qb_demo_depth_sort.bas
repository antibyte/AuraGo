'$DIALECT: QB
' qb_demo_depth_sort: the face pipeline of qb-vector: the sign of a 2-D cross product culls back faces, an insertion sort orders the rest far to near, and a Long dot product with the light picks a grey (P4c L1)
DEFINT A-Z
DIM nm$(5), x0(5), y0(5), x1(5), y1(5), x2(5), y2(5), z(5), nx(5), ny(5), nz(5), vis(5)
FOR f = 0 TO 5
    READ nm$(f), x0(f), y0(f), x1(f), y1(f), x2(f), y2(f), z(f), nx(f), ny(f), nz(f)
NEXT f
n = 0: v$ = ""
FOR f = 0 TO 5
    cross& = CLNG(x1(f) - x0(f)) * (y2(f) - y0(f)) - CLNG(y1(f) - y0(f)) * (x2(f) - x0(f))
    IF cross& > 0 THEN vis(n) = f: n = n + 1: v$ = v$ + " " + nm$(f)
NEXT f
PRINT "visible:" + v$ + " (" + LTRIM$(STR$(6 - n)) + " culled)"
FOR i = 1 TO n - 1
    j = i
    DO WHILE j > 0
        IF z(vis(j - 1)) >= z(vis(j)) THEN EXIT DO
        SWAP vis(j - 1), vis(j)
        j = j - 1
    LOOP
NEXT i
FOR i = 0 TO n - 1
    f = vis(i)
    dot& = 36& * nx(f) + 48& * ny(f) - 80& * nz(f)
    IF dot& < 0 THEN dot& = 0
    PRINT "draw " + nm$(f) + " at depth" + STR$(z(f)) + " in grey" + STR$(16 + dot& * 15 \ 10000)
NEXT i
DATA front, 100, 100, 200, 100, 200, 200, 300, 0, 0, -100
DATA back, 230, 70, 130, 70, 130, 170, 500, 0, 0, 100
DATA top, 130, 70, 230, 70, 200, 100, 410, 0, 100, 0
DATA bottom, 100, 200, 200, 200, 230, 170, 380, 0, -100, 0
DATA left, 100, 100, 100, 200, 130, 170, 420, -100, 0, 0
DATA right, 200, 100, 230, 70, 230, 170, 390, 100, 0, 0
