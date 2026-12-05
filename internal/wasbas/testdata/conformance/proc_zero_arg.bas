' proc_zero_arg: zero-parameter functions may be called with or without ()
Function Seven() As Integer
    Return 7
End Function
Function Hello() As String
    Hello = "hello"
End Function
Print Seven
Print Seven() * 2
Print Hello & " " & Hello()
