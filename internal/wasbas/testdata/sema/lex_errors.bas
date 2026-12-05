Dim a As Integer = 1 @ ' expect: WB1001 @1:22
' expect: WB1002 @3:7
Print "abc
Print 1e ' expect: WB1003 @4:7
Print 1e999 ' expect: WB1004 @5:7
' expect: WB1006 @7:1
'$INCLUDE: 'x.bi'
Print 1 _ ' expect: WB1007 @8:9
