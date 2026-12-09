' fn_function_values: function values compare with Is, default to Nothing and pass ByVal and ByRef like references
Function Choose(goUp As Boolean) As Function(Integer) As Integer
    If goUp Then
        Return Function(v) v + 1
    End If
    Return Function(v) v - 1
End Function
Sub Exchange(ByRef a As Function(Integer) As Integer, ByRef b As Function(Integer) As Integer)
    Dim t As Function(Integer) As Integer = a
    a = b
    b = t
End Sub
Function Safe(f As Function(Integer) As Integer, v As Integer) As Integer
    If f Is Nothing Then Return 0
    Return f(v)
End Function
Dim up As Function(Integer) As Integer = Choose(True)
Dim down As Function(Integer) As Integer = Choose(False)
Print up(10) & " " & down(10)
Dim other As Function(Integer) As Integer = up
Print "alias " & (other Is up) & " " & (other Is down) & " " & (other IsNot down)
Exchange(up, down)
Print "swapped " & up(10) & " " & down(10) & " " & (other Is down)
Print "safe " & Safe(Nothing, 3) & " " & Safe(down, 3)
Dim again As Function(Integer) As Integer = Choose(True)
Print "fresh " & (again Is down) & " " & again(1)
Dim slots(1) As Function(Integer) As Integer
Print "slot " & (slots(0) Is Nothing)
slots(1) = again
Print "slot " & (slots(1) Is again) & " " & Safe(slots(0), 9) & " " & Safe(slots(1), 9)
