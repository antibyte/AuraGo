'$DIALECT: QB
' qb_int_fixed_str: STRING * n pads and cuts on every store: variables, arrays, TYPE fields and READ
TYPE Rec
    nm AS STRING * 4
    n AS INTEGER
END TYPE
DIM s AS STRING * 5
PRINT "["; s; "]"
s = "ab"
PRINT "["; s; "]"; LEN(s); "|"
s = "abcdefg"
PRINT "["; s; "]"
DIM r AS Rec
r.nm = "xy"
PRINT "["; r.nm; "]"
DIM a(2) AS STRING * 3
a(1) = "toolong"
PRINT "["; a(1); "]["; a(2); "]"
t$ = s + "!"
PRINT t$
READ s
PRINT "["; s; "]"
DATA "hi"
