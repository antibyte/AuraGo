'$DIALECT: QB
' qb_parse: parser diagnostics of QB files (P4b A3, A4). Every checked line is a BadStmt.
'$DIALECT: QB ' expect: WB1034 @3:1
POKE 100, 1 ' expect: WB4101 @4:1
CALL ABSOLUTE(0) ' expect: WB4101 @5:1
SHELL "dir" ' expect: WB4103 @6:1
KEY 1, "x" ' expect: WB4103 @7:1
'$INCLUDE: 'qb.bi' ' expect: WB4103 @8:1
ON TIMER(1) GOSUB 10 ' expect: WB4104 @9:1
TIMER ON ' expect: WB4104 @10:1
KEY(1) ON ' expect: WB4104 @11:1
EXIT DEF ' expect: WB4107 @12:1
END DEF ' expect: WB4107 @13:1
LPRINT "x" ' expect: WB4108 @14:1
OPTION BASE 2 ' expect: WB1033 @15:13
OPTION BASE 0
OPTION BASE 1 ' expect: WB1033 @17:13
