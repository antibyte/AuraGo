' proc_sub_basic: a Sub with parameters, called without and with Call
Sub Greet(name As String, times As Integer)
    Dim i As Integer
    For i = 1 To times
        Print "Hi "; name
    Next
End Sub
Greet "Ann", 2
Call Greet("Bob", 1)
