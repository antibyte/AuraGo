Type Grid
    cells(Len("ab")) As Integer ' expect: WB2109 @2:5
End Type
Type Node ' expect: WB2118 @4:6
    child As Node
End Type
Type Pt
    x As Integer
End Type
Dim p As Pt
Dim n As Integer
Print p.y ' expect: WB2110 @12:9
Print n.x ' expect: WB2111 @13:7
