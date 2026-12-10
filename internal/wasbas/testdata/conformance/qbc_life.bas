'$DIALECT: QB
' qbc_life: Conway's Game of Life on a 6 x 6 board with a blinker and a block, border cells and nested FOR loops
DEFINT A-Z
CONST N = 6
DIM g(0 TO N + 1, 0 TO N + 1), nx(0 TO N + 1, 0 TO N + 1)
FOR i = 1 TO N
    READ row$
    FOR j = 1 TO N
        IF MID$(row$, j, 1) = "#" THEN g(i, j) = 1
    NEXT j
NEXT i
FOR gen = 0 TO 2
    PRINT "Generation" + STR$(gen)
    pop = 0
    FOR i = 1 TO N
        row$ = ""
        FOR j = 1 TO N
            IF g(i, j) THEN row$ = row$ + "#": pop = pop + 1 ELSE row$ = row$ + "."
        NEXT j
        PRINT row$
    NEXT i
    PRINT "Population" + STR$(pop)
    FOR i = 1 TO N
        FOR j = 1 TO N
            s = g(i - 1, j - 1) + g(i - 1, j) + g(i - 1, j + 1) + g(i, j - 1)
            s = s + g(i, j + 1) + g(i + 1, j - 1) + g(i + 1, j) + g(i + 1, j + 1)
            IF s = 3 OR (s = 2 AND g(i, j) = 1) THEN nx(i, j) = 1 ELSE nx(i, j) = 0
        NEXT j
    NEXT i
    FOR i = 1 TO N
        FOR j = 1 TO N
            g(i, j) = nx(i, j)
        NEXT j
    NEXT i
NEXT gen
DATA "......", ".###..", "......", "......", "....##", "....##"
