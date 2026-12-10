'$DIALECT: QB
' qb_using_errors: a value of the wrong kind raises 13 and a format without a field raises 5, at the PRINT USING line
' expect-error: 13 @ 10
ON ERROR GOTO Trap
PRINT USING "[##]"; "x"
PRINT USING "no field"; 1
PRINT USING "<#>"; 5; "y"
PRINT "|"
ON ERROR GOTO 0
PRINT USING "\ \"; 7
PRINT "not reached"
END
Trap:
PRINT "err"; ERR; "|"
RESUME NEXT
