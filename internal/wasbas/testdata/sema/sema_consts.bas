Const A = Len("x") ' expect: WB2112 @1:11
Const B = 1 \ 0 ' expect: WB2114 @2:11
Dim small As Integer = 3000000000 ' expect: WB2113 @3:24
