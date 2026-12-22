Dim a As UInteger = -1
Dim b As UInteger = 4294967296
Dim c As Char = "AB"
Dim d As Date = "2024-02-30"
Dim e As Decimal = "0.1"
Dim f As Integer? = "bad"
Dim g As (Integer, String) = ("bad", 10)
' expect: WB2104 @1:21
' expect: WB2104 @2:21
' expect: WB2104 @3:17
' expect: WB2104 @4:17
' expect: WB2104 @5:20
' expect: WB2104 @6:21
' expect: WB2104 @7:30
