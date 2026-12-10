'$DIALECT: QB
' qb_files: the file forms that WasBas lacks are WB4102 (P4c J2); the supported file statements check clean.
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #1, "x"; 1
WRITE #1, 2, "y"
CLOSE
OPEN "a.txt" FOR INPUT AS #1
INPUT #1, a, b$
LINE INPUT #1, c$
PRINT EOF(1); LOF(1); FREEFILE
CLOSE #1
KILL "a.txt"
SAVEDATA "k", "v": PRINT LOADDATA("k"): DELETEDATA "k"
OPEN "r" FOR RANDOM AS #1 ' expect: WB4102 @14:1
OPEN "b" FOR BINARY AS #1 ' expect: WB4102 @15:1
OPEN "a" FOR INPUT ACCESS READ AS #1 ' expect: WB4102 @16:1
OPEN "a" FOR INPUT LOCK READ AS #1 ' expect: WB4102 @17:1
OPEN "a" FOR OUTPUT AS #1 LEN = 80 ' expect: WB4102 @18:1
OPEN "O", #1, "a" ' expect: WB4102 @19:1
OPEN "LPT1:" FOR OUTPUT AS #1 ' expect: WB4102 @20:1
GET #1, 1, x ' expect: WB4102 @21:1
PUT#1, 1, x ' expect: WB4102 @22:1
FIELD #1, 10 AS f$ ' expect: WB4102 @23:1
SEEK #1, 1 ' expect: WB4102 @24:1
p = LOC(1) ' expect: WB4102 @25:5
k$ = MKI$(5) ' expect: WB4102 @26:6
KILL 5 ' expect: WB2101 @27:6
