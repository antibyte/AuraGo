'$DIALECT: QB
' qb_shared: DIM SHARED and SHARED reach module variables; other names in a SUB stay local
DIM SHARED total AS INTEGER
hits = 5
x = 1
total = 10
AddUp 3
PRINT total; hits; x; "|"
SUB AddUp (n AS INTEGER)
    SHARED hits
    total = total + n
    hits = hits + 1
    x = 50
    PRINT x; "|"
END SUB
