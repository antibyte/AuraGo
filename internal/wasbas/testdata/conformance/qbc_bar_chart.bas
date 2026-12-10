'$DIALECT: QB
' qbc_bar_chart: quarterly unit sales from DATA as a PRINT USING table with the best seller, then a SCREEN 12 bar chart with LINE axes, a dashed grid, LINE BF bars with LINE B frames and text labels
DEFINT A-Z
CONST PRODUCTS = 3, QUARTERS = 4
DIM units(1 TO PRODUCTS, 1 TO QUARTERS), prod$(1 TO PRODUCTS)
FOR p = 1 TO PRODUCTS
    READ prod$(p)
    FOR q = 1 TO QUARTERS
        READ units(p, q)
    NEXT q
NEXT p
PRINT "Product      Q1   Q2   Q3   Q4 Total"
best = 0
FOR p = 1 TO PRODUCTS
    total = 0
    FOR q = 1 TO QUARTERS
        total = total + units(p, q)
    NEXT q
    PRINT USING "\        \ #### #### #### #### #####"; prod$(p); units(p, 1); units(p, 2); units(p, 3); units(p, 4); total
    IF total > best THEN best = total: top$ = prod$(p)
NEXT p
PRINT "Best seller: " + top$
SCREEN 12
LINE (40, 20)-(40, 440), 15
LINE (40, 440)-(620, 440), 15
FOR v = 100 TO 400 STEP 100
    LINE (36, 440 - v)-(620, 440 - v), 8, , &HCCCC
    row = (440 - v) \ 16 + 1: LOCATE row, 1: PRINT LTRIM$(STR$(v));
NEXT v
FOR q = 1 TO QUARTERS
    FOR p = 1 TO PRODUCTS
        x = 60 + (q - 1) * 140 + (p - 1) * 40
        LINE (x, 440 - units(p, q))-(x + 30, 439), p + 8, BF
        LINE (x, 440 - units(p, q))-(x + 30, 439), 15, B
    NEXT p
    LOCATE 29, (107 + (q - 1) * 140) \ 8 + 1: PRINT "Q" + LTRIM$(STR$(q));
NEXT q
FOR p = 1 TO PRODUCTS
    LINE (440, p * 16 + 3)-(462, p * 16 + 12), p + 8, BF
    LOCATE p + 1, 60: PRINT prod$(p);
NEXT p
DATA Widgets, 120, 180, 260, 310
DATA Gadgets, 200, 150, 170, 240
DATA Gizmos, 90, 140, 220, 390
