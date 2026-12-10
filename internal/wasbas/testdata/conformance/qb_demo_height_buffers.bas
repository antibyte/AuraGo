'$DIALECT: QB
' qb_demo_height_buffers: the cell updates of qb-ripples and qb-inferno on small grids: two height buffers with a neighbour sum, the old height and damping, and a fire buffer that averages the row below and cools (P4c L1)
DEFINT A-Z
DIM a(4, 4), b(4, 4), f(5, 3)
a(2, 2) = 1000
FOR y = 1 TO 3
    FOR x = 1 TO 3
        n = (a(x - 1, y) + a(x + 1, y) + a(x, y - 1) + a(x, y + 1)) \ 2 - b(x, y)
        b(x, y) = n - n \ 32
    NEXT x
NEXT y
k = 2: w = 5: yy = 1: label$ = "ripple 1 row 1:": GOSUB PrintRow
yy = 2: label$ = "ripple 1 row 2:": GOSUB PrintRow
FOR y = 1 TO 3
    FOR x = 1 TO 3
        n = (b(x - 1, y) + b(x + 1, y) + b(x, y - 1) + b(x, y + 1)) \ 2 - a(x, y)
        a(x, y) = n - n \ 32
    NEXT x
NEXT y
k = 1: yy = 1: label$ = "ripple 2 row 1:": GOSUB PrintRow
yy = 2: label$ = "ripple 2 row 2:": GOSUB PrintRow
f(2, 3) = 255: f(3, 3) = 255
k = 3: w = 6
FOR yy = 2 TO 0 STEP -1
    FOR x = 0 TO 5
        l = 0: r = 0
        IF x > 0 THEN l = f(x - 1, yy + 1)
        IF x < 5 THEN r = f(x + 1, yy + 1)
        v = (l + 2 * f(x, yy + 1) + r) \ 4 - 2
        IF v < 0 THEN v = 0
        f(x, yy) = v
    NEXT x
    label$ = "fire row" + STR$(yy) + ":": GOSUB PrintRow
NEXT yy
END

PrintRow:
t$ = label$
FOR x = 0 TO w - 1
    IF k = 1 THEN v = a(x, yy)
    IF k = 2 THEN v = b(x, yy)
    IF k = 3 THEN v = f(x, yy)
    t$ = t$ + " " + LTRIM$(STR$(v))
NEXT x
PRINT t$
RETURN
