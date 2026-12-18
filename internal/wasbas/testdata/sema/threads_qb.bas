'$DIALECT: QB
' threads_qb: Thread and Parallel For are WB4103 in QB files
SUB Hello (n%)
    PRINT n%
END SUB
THREAD Hello(3) ' expect: WB4103 @6:1
PARALLEL FOR i% = 1 TO 3 ' expect: WB4103 @7:1
PRINT i%
NEXT
