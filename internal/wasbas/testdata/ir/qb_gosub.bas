'$DIALECT: QB
n = 1
GOSUB Twice
ON n GOSUB Twice, Done
PRINT n; "|"
END
Twice:
n = n * 2
RETURN
Done:
RETURN
