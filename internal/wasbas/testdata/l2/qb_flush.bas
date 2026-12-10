'$DIALECT: QB
' qb_flush: a QB graphics program keeps qbscreen.__QbFlush and exports it as wb_qb_flush at every profile (P4c F2).
SCREEN 13
FOR i = 0 TO 9
    PSET (i, i), 4
NEXT
