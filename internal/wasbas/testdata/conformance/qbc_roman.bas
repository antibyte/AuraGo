'$DIALECT: QB
' qbc_roman: Roman numerals from a DATA table read through GOSUB, with RESTORE to a label before each number
DEFINT A-Z
DIM nums(1 TO 5)
FOR k = 1 TO 5
    READ nums(k)
NEXT k
PRINT "Arabic to Roman"
FOR k = 1 TO 5
    n = nums(k)
    GOSUB ToRoman
    PRINT STR$(nums(k)) + " = " + r$
NEXT k
END

ToRoman:
r$ = ""
RESTORE Numerals
FOR t = 1 TO 13
    READ v, s$
    WHILE n >= v
        r$ = r$ + s$
        n = n - v
    WEND
NEXT t
RETURN

DATA 4, 9, 14, 1987, 2026
Numerals:
DATA 1000, M, 900, CM, 500, D, 400, CD, 100, C, 90, XC
DATA 50, L, 40, XL, 10, X, 9, IX, 5, V, 4, IV, 1, I
