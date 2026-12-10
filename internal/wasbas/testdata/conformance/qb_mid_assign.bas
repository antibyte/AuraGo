'$DIALECT: QB
' qb_mid_assign: MID$ = overwrites in place and never changes the length; a start past the end raises error 5
' expect-error: 5 @ 15
s$ = "abcdef"
MID$(s$, 2) = "XY"
PRINT s$
MID$(s$, 5, 1) = "QRS"
PRINT s$
MID$(s$, 5) = "LONGER"
PRINT s$; LEN(s$); "|"
DIM f AS STRING * 4
f = "wxyz"
MID$(f, 2, 2) = "12345"
PRINT f
MID$(f, 7) = "!"
