'$DIALECT: QB
' qbc_safe_divide: integer division with ON ERROR GOTO, ERR, ERL and RESUME NEXT over numbered lines
DEFINT A-Z
10 ON ERROR GOTO 900
20 FOR i = 1 TO 5
30     READ a, b
40     ok = -1: q = a \ b
50     IF ok THEN PRINT STR$(a) + " \" + STR$(b) + " =" + STR$(q)
60 NEXT i
70 PRINT "Errors trapped:" + STR$(errs)
80 END
900 errs = errs + 1: ok = 0
910 PRINT "Error" + STR$(ERR) + " in line" + STR$(ERL)
920 RESUME NEXT
DATA 17, 5, 9, 0, 32000, 3, -32768, -1, 100, -7
