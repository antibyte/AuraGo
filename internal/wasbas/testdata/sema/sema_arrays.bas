Dim n As Integer
Dim fixed(3) As Integer
Dim dyn() As Integer
Print n(1) ' expect: WB2107 @4:7
Print fixed(1, 2) ' expect: WB2108 @5:7
ReDim fixed(5) ' expect: WB2116 @6:7
ReDim dyn(2, 2) ' expect: WB2117 @7:7
