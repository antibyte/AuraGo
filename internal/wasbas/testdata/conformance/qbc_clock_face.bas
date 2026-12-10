'$DIALECT: QB
' qbc_clock_face: a clock face for a time from DATA: VAL, LEFT$, MID$ and RIGHT$ parse it, Long seconds since midnight, hand angles in degrees, then SCREEN 13 ticks and hands from a 360-entry Long sine table and GOSUB
DEFINT A-Z
DIM sn(359) AS LONG
READ t$
h = VAL(LEFT$(t$, 2)): m = VAL(MID$(t$, 4, 2)): s = VAL(RIGHT$(t$, 2))
PRINT "Time " + t$
PRINT "Seconds since midnight:" + STR$(h * 3600& + m * 60 + s)
ha = (h MOD 12) * 30 + m \ 2
ma = m * 6 + s \ 10
sa = s * 6
PRINT "Hands at" + STR$(ha) + "," + STR$(ma) + " and" + STR$(sa) + " degrees"
pi# = 4 * ATN(1#)
FOR d = 0 TO 359
    sn(d) = CLNG(1000 * SIN(d * pi# / 180))
NEXT d
SCREEN 13
CIRCLE (160, 100), 96, 7
CIRCLE (160, 100), 93, 8
FOR k = 0 TO 59
    a = k * 6: r1 = 84: r2 = 90: col = 8
    IF k MOD 5 = 0 THEN r1 = 76: col = 15
    GOSUB Spoke
NEXT k
a = ha: r1 = 0: r2 = 48: col = 15: GOSUB Spoke
a = ma: r1 = 0: r2 = 70: col = 11: GOSUB Spoke
a = sa: r1 = -14: r2 = 80: col = 12: GOSUB Spoke
CIRCLE (160, 100), 3, 14
PAINT (160, 100), 14
LOCATE 2, 20: PRINT "12";
LOCATE 13, 34: PRINT "3";
LOCATE 24, 20: PRINT "6";
LOCATE 13, 7: PRINT "9";
LOCATE 25, 17: PRINT t$;
END

Spoke:
co& = sn((a + 90) MOD 360)
LINE (160 + (r1 * sn(a)) \ 1000, 100 - (r1 * co& * 5) \ 6000)-(160 + (r2 * sn(a)) \ 1000, 100 - (r2 * co& * 5) \ 6000), col
RETURN
DATA "10:10:30"
