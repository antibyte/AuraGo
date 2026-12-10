'$DIALECT: QB
' qbc_tictactoe: a tic-tac-toe game replayed from DATA moves with DECLARE, a DIM SHARED board, a SUB and a FUNCTION
DEFINT A-Z
DECLARE SUB ShowBoard ()
DECLARE FUNCTION HasWon% (p$)
DIM SHARED cell$(1 TO 3, 1 TO 3)
FOR r = 1 TO 3
    FOR c = 1 TO 3
        cell$(r, c) = "."
    NEXT c
NEXT r
player$ = "X"
FOR turn = 1 TO 9
    READ r, c
    cell$(r, c) = player$
    IF HasWon%(player$) THEN
        ShowBoard
        PRINT player$ + " wins on turn" + STR$(turn) + "."
        END
    END IF
    IF player$ = "X" THEN player$ = "O" ELSE player$ = "X"
NEXT turn
ShowBoard
PRINT "Draw."
DATA 2, 2, 1, 2, 1, 1, 3, 3, 3, 1, 2, 1, 1, 3

SUB ShowBoard
    FOR r = 1 TO 3
        PRINT " " + cell$(r, 1) + " | " + cell$(r, 2) + " | " + cell$(r, 3)
        IF r < 3 THEN PRINT "---+---+---"
    NEXT r
END SUB

FUNCTION HasWon% (p$)
    HasWon% = 0
    FOR i = 1 TO 3
        IF cell$(i, 1) = p$ AND cell$(i, 2) = p$ AND cell$(i, 3) = p$ THEN HasWon% = -1
        IF cell$(1, i) = p$ AND cell$(2, i) = p$ AND cell$(3, i) = p$ THEN HasWon% = -1
    NEXT i
    IF cell$(1, 1) = p$ AND cell$(2, 2) = p$ AND cell$(3, 3) = p$ THEN HasWon% = -1
    IF cell$(1, 3) = p$ AND cell$(2, 2) = p$ AND cell$(3, 1) = p$ THEN HasWon% = -1
END FUNCTION
