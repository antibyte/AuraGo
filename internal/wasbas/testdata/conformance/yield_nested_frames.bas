' yield_nested_frames: Sleep deep in a call chain with live Long, Single, Boolean, TYPE and array locals in each frame
Type Pt
    x As Integer
    y As Integer
End Type
Function Inner(n As Integer, tag As String) As String
    Dim l As Long = 10000000000
    Dim f As Single = 0.25
    Sleep 5
    Return tag & n & "/" & (l + n) & "/" & f
End Function
Function Middle(k As Integer) As String
    Dim p As Pt
    Dim arr(2) As Integer
    Dim b As Boolean = True
    p.x = k: p.y = k * 2
    arr(1) = k * 3
    Dim r As String = Inner(k + 1, "in")
    Return r & "|" & p.x & "," & p.y & "," & arr(1) & "," & b
End Function
Dim i As Integer
For i = 1 To 2
    Print Middle(i)
Next
Print Timer
