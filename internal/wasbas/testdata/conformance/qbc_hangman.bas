'$DIALECT: QB
' qbc_hangman: a hangman round played from DATA guesses with MID$ assignment, STRING$, UCASE$ and DO ... LOOP UNTIL
DEFINT A-Z
word$ = "COMPILER"
shown$ = STRING$(LEN(word$), "-")
misses = 0
PRINT "Word: " + shown$
DO
    READ g$
    g$ = UCASE$(g$)
    hit = 0
    FOR i = 1 TO LEN(word$)
        IF MID$(word$, i, 1) = g$ THEN
            MID$(shown$, i, 1) = g$
            hit = hit + 1
        END IF
    NEXT i
    IF hit = 0 THEN misses = misses + 1
    PRINT g$ + ": " + shown$ + "  misses:" + STR$(misses)
LOOP UNTIL shown$ = word$ OR misses = 6
IF shown$ = word$ THEN PRINT "Solved with" + STR$(misses) + " misses." ELSE PRINT "Hanged!"
DATA e, a, o, x, c, i, z, p, l, m, r
