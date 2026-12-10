'$DIALECT: QB
' qb_decl: QB declarations of Part 0 sections 4.3 and 4.4, and the Line member name (P4b A4).
DEFINT A-Z, i
DEFSTR z-s
DEF FNsq (x) = x * x
DEF FNpi# = 3.14159
DECLARE SUB Show (BYVAL a AS INTEGER, s$, arr() AS ANY)
DECLARE FUNCTION Total& CDECL ALIAS "total" (SEG n AS LONG)
DECLARE SUB Bare
COMMON SHARED /blk/ c%, d AS STRING * 8
OPTION BASE 1
DIM a, b AS INTEGER
DIM SHARED title$ AS STRING * 20, k&
CONST MAXN% = 10
DATA 1, "two", three, , -4.5E1
SUB Show (BYVAL a AS INTEGER, s$, arr() AS INTEGER) STATIC
    SHARED c%, k&
    STATIC hits AS INTEGER
END SUB
FUNCTION Total& (n AS LONG)
    Total& = n + e.Line
END FUNCTION
