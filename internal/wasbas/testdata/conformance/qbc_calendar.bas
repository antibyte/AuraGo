'$DIALECT: QB
' qbc_calendar: month calendars with Zeller's congruence, a DEF FN leap-year rule, DATA tables and PRINT USING cells
DEFINT A-Z
DEF FNleap (yr) = (yr MOD 4 = 0 AND yr MOD 100 <> 0) OR yr MOD 400 = 0
DIM mlen(1 TO 12), mname$(1 TO 12)
FOR i = 1 TO 12
    READ mname$(i), mlen(i)
NEXT i
m = 4: y = 2026: GOSUB ShowMonth
m = 2: y = 2028: GOSUB ShowMonth
END

ShowMonth:
days = mlen(m)
IF m = 2 AND FNleap(y) THEN days = 29
mm = m: yy = y
IF mm < 3 THEN mm = mm + 12: yy = yy - 1
k = yy MOD 100: j = yy \ 100
h = (1 + (13 * (mm + 1)) \ 5 + k + k \ 4 + j \ 4 + 5 * j) MOD 7
col = (h + 6) MOD 7
PRINT mname$(m) + STR$(y)
PRINT " Su Mo Tu We Th Fr Sa"
PRINT SPACE$(3 * col);
FOR d = 1 TO days
    PRINT USING "###"; d;
    col = col + 1
    IF col = 7 THEN PRINT : col = 0
NEXT d
IF col > 0 THEN PRINT
RETURN

DATA January, 31, February, 28, March, 31, April, 30, May, 31, June, 30
DATA July, 31, August, 31, September, 30, October, 31, November, 30, December, 31
