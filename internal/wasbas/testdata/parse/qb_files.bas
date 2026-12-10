'$DIALECT: QB
' qb_files: the QB file statements of P4c J2 and the file forms that WasBas lacks (WB4102).
OPEN "a.txt" FOR OUTPUT AS #1
OPEN f$ FOR INPUT AS 2
OPEN "b" FOR APPEND AS #n%
PRINT #1, "x", 1; 2;
PRINT #1, USING "##"; 5
PRINT #1,
WRITE #1, a, b$
WRITE#1, 3
INPUT #2, a, b$
LINE INPUT #2, l$
CLOSE
CLOSE #1, 2
CLOSE#3
KILL "a.txt"
x = EOF(2) + LOF(2) + FREEFILE
OPEN "r" FOR RANDOM AS #1
OPEN "b" FOR BINARY AS #1
OPEN "a" FOR INPUT ACCESS READ AS #1
OPEN "a" FOR INPUT SHARED AS #1
OPEN "a" FOR OUTPUT AS #1 LEN = 80
OPEN "O", #1, "a"
OPEN "COM1:" FOR OUTPUT AS #1
KILL "a:b"
GET #1, 1, x
LSET a$ = "x"
OPEN "a" FOR READING AS #1
