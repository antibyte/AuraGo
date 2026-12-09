' cls_enum_convert: enums convert explicitly with CInt, CLng, CDbl, CType and DirectCast and drive Select Case
Enum Heading
    North
    East
    South
    West
End Enum
Function Turn(h As Heading) As Heading
    Return CType((CInt(h) + 1) Mod 4, Heading)
End Function
Function Letter(h As Heading) As String
    Select Case h
        Case Heading.North
            Return "N"
        Case Heading.East, Heading.West
            Return "EW"
        Case Else
            Return "S"
    End Select
End Function
Sub Advance(ByRef h As Heading, steps As Integer)
    Dim i As Integer
    For i = 1 To steps
        h = Turn(h)
    Next
End Sub
Dim d As Heading = Heading.West
Print "turn " & Turn(d) & " " & Letter(Turn(d))
Print "cint " & CInt(Heading.South) & " clng " & CLng(d) & " cdbl " & (CDbl(d) / 2)
Print "ctype " & (CType(d, Integer) + 1) & " " & CType(Heading.East, Double)
Dim n As Integer = 2
Dim hd As Heading = DirectCast(n, Heading)
Print "direct " & Letter(hd) & " " & hd & " " & CType(9, Heading)
Advance d, 2
Print "advanced " & d & " " & Letter(d)
Dim i As Integer
Dim s As String
For i = 0 To 3
    s = s & Letter(CType(i, Heading))
Next
Print s
