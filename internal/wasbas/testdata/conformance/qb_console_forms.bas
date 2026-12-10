'$DIALECT: QB
' qb_console_forms: CLS, COLOR and LOCATE with omitted values; COLOR 16-31 drops the blink bit
PRINT "gone"
CLS 2
PRINT "gone too"
CLS
COLOR 20, 1
COLOR , 0
COLOR 7
PRINT "first"
LOCATE 3, 5
PRINT "here"
LOCATE 2, 3, 1
PRINT "mid"
LOCATE , 10
PRINT "col";
LOCATE 5
PRINT "row5"
