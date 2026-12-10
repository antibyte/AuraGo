'$DIALECT: QB
' qb_int_suffixes: suffixes and DEFINT pick the type; INTEGER is Short and LONG is Integer
DEFINT I-K
a% = 32767
b& = 100000
c! = 1 / 3
d# = 1 / 3#
e$ = "text"
i = 7
PRINT a%; b&; i; "|"
PRINT c!; "|"
PRINT d#; "|"
PRINT e$; LEN(e$); "|"
DIM x AS INTEGER, y AS LONG
x = -32768
y = 2147483647
PRINT x; y; "|"
