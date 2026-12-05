' chaos_loop: a long pure loop is sliced by fuel and keeps its state
Dim i As Integer
Dim s As Long
Dim t As String
For i = 1 To 3000
    s = s + i
    If i Mod 1000 = 0 Then
        t = t & "k"
    End If
Next
Print s; t
