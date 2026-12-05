' proc_optional: Optional parameters take their constant default when omitted
Sub Show(text As String, Optional times As Integer = 2, Optional sep As String = "-")
    Dim i As Integer
    Dim s As String
    For i = 1 To times
        s = s & text
        If i < times Then s = s & sep
    Next
    Print s
End Sub
Function Area(w As Double, Optional h As Double = 1) As Double
    Return w * h
End Function
Show "ab"
Show "ab", 3
Show "ab", 3, "+"
Print Area(2.5); Area(2.5, 2)
