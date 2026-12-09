' gen_literal_types: literal TYPE elements are copies, literal field initializers give each object its own array
Type Pt
    X As Integer
    Y As Integer
End Type
Class Palette
    Public Shades() As String = {"light", "dark"}
    Public Weights() As Double = {1, 0.5}
End Class
Dim a As Pt
a.X = 1
a.Y = 2
Dim ps() As Pt = {a, a}
ps(0).X = 10
a.Y = 20
Print ps(0).X & "," & ps(0).Y & " " & ps(1).X & "," & ps(1).Y & " a " & a.X & "," & a.Y
Dim pal As New Palette
Dim pal2 As New Palette
pal.Shades(0) = "pale"
Print pal.Shades(0) & " " & pal2.Shades(0) & " " & (pal.Weights(0) + pal.Weights(1))
Dim flags = {True, False, True}
Print flags(0) & " " & flags(1) & " " & UBound(flags)
Print "ub " & UBound({5, 6, 7}) & " lb " & LBound({"q"})
Dim big() As Long = {3000000000, 2}
Print "long " & (big(0) + big(1))
