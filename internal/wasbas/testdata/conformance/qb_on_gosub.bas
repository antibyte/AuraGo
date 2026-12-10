'$DIALECT: QB
' qb_on_gosub: ON n GOSUB calls subroutine n and returns after the statement; 0 and n beyond the list skip
FOR n = 0 TO 3
    ON n GOSUB Red, Green
    PRINT "next"; n; "|"
NEXT
END
Red:
PRINT "red"
RETURN
Green:
PRINT "green"
RETURN
