' arr_packed_boolean: a Boolean array (8-bit storage) through a Sub and a Function, Not on an element, Sleep 0 in loops
Sub MarkEvery(flags() As Boolean, stepBy As Integer)
    Dim i As Integer
    For i = 0 To UBound(flags) Step stepBy
        flags(i) = True
        Sleep 0
    Next
End Sub
Sub Flip(ByRef b As Boolean)
    b = Not b
End Sub
Function CountTrue(flags() As Boolean) As Integer
    Dim i As Integer, n As Integer
    For i = 0 To UBound(flags)
        If flags(i) Then
            n += 1
        End If
    Next
    Return n
End Function
Dim cells(19) As Boolean
MarkEvery cells, 3
Print CountTrue(cells)
Flip cells(1)
cells(3) = Not cells(3)
Print "1 " & cells(1) & ", 3 " & cells(3)
Dim row As String
Dim k As Integer
For k = 0 To 19
    If cells(k) Then
        row = row & "#"
    Else
        row = row & "."
    End If
    Sleep 0
Next
Print row
Print CountTrue(cells)
