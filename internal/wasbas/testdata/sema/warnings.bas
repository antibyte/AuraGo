Dim unused As Integer ' expect: WB3001 @1:5
Dim g As Integer
Dim d As Double = 2.5
g = d ' expect: WB3101 @4:5
Sub P(ByRef a As Integer, ByRef b As Integer)
    a = b + g
End Sub
P g, g ' expect: WB3204 @8:3, WB3204 @8:6
Function F() As Integer ' expect: WB3003 @9:10
    Print 1
End Function
Print F()
End
Print "never" ' expect: WB3002 @14:1
