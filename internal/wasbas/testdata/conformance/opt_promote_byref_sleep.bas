' opt_promote_byref_sleep: module variables only the main code uses keep their values through ByRef calls, Sleep 0 and an If join in a loop
Sub AddTo(ByRef t As Integer, k As Integer)
    t = t + k
End Sub
Dim total As Integer
Dim i As Integer
Dim tag As String = "x"
For i = 1 To 5
    AddTo total, i
    Sleep 0
    If i Mod 2 = 0 Then
        tag = tag & "e"
    Else
        tag = tag & "o"
    End If
Next
Print total; i
Print tag
