'$DIALECT: QB
' qb_on_goto: ON n GOTO picks label n; 0 and n beyond the list fall through; the index rounds
FOR n = 0 TO 4
    ON n GOTO One, Two, Three
    PRINT n; "none"
    GOTO Done
One:
    PRINT n; "one"
    GOTO Done
Two:
    PRINT n; "two"
    GOTO Done
Three:
    PRINT n; "three"
Done:
NEXT
x = 1.6
ON x GOTO Uno, Dos
Uno:
PRINT "uno"
END
Dos:
PRINT "dos"
