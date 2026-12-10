'$DIALECT: QB
' qb_str: STR$ gives a space or a minus sign, then QBasic's number text: whole numbers, SINGLE 7 digits, DOUBLE 16
PRINT "[" + STR$(5) + "][" + STR$(-5) + "][" + STR$(0) + "]"
x! = 0.5
PRINT "[" + STR$(x!) + "][" + STR$(-x!) + "]"
y! = 1E+08
PRINT "[" + STR$(y!) + "][" + STR$(-y!) + "][" + STR$(2 / 3) + "]"
d# = 2# / 3
PRINT "[" + STR$(d#) + "][" + STR$(-d#) + "][" + STR$(1D+20) + "]"
n& = 100000
PRINT "Score:" + STR$(n&) + " Lives:" + STR$(3)
PRINT LEN(STR$(7)); LTRIM$(STR$(-7)); "|"
