'$DIALECT: QB
' QB names (P4b-6): keys, DECLARE, STRING * n, SHARED, arrays, qbwords names.
DECLARE SUB Show (a AS INTEGER)
DECLARE FUNCTION Twice% (n AS INTEGER, m AS INTEGER) ' expect: WB2018 @4:18
DIM count AS INTEGER
count = 5
count! = 2.5 ' expect: WB2017 @7:1
x = 1
PRINT x(2) ' expect: WB4106 @9:7
DIM s AS STRING * 8
s = "abc"
SHARED t ' expect: WB2134 @12:1
n = CSRLIN ' expect: WB4103 @13:5
Show count
PRINT Twice%(3); s; n

SUB Show (a AS INTEGER)
    PRINT a
END SUB

FUNCTION Twice% (n AS INTEGER)
    Twice% = n * 2
END FUNCTION

SUB Pad (p AS STRING * 4) ' expect: WB2133 @25:15
    PRINT p
END SUB
