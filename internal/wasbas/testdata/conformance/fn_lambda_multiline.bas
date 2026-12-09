' fn_lambda_multiline: multi-line lambdas with locals, loops, early exits, a Static and recursion through a variable
Sub Run()
    Dim fact As Function(Integer) As Long
    fact = Function(n As Integer) As Long
        If n <= 1 Then Return 1
        Return n * fact(n - 1)
    End Function
    Print "fact " & fact(5) & " " & fact(15)
    Dim sumTo As Function(Integer) As Integer = Function(limit As Integer) As Integer
        Dim acc As Integer
        Dim i As Integer
        For i = 1 To limit
            If i Mod 3 = 0 Then Continue For
            acc += i
        Next
        Return acc
    End Function
    Print "sum " & sumTo(10)
    Dim describe As Function(Integer) As String = Function(v As Integer) As String
        If v = 0 Then
            Return "zero"
        ElseIf v < 0 Then
            Return "neg"
        End If
        Return "pos"
    End Function
    Print describe(0) & " " & describe(-4) & " " & describe(9)
    Dim ticket As Function() As Integer = Function() As Integer
        Static seq As Integer
        seq += 1
        Return seq
    End Function
    Print "tickets " & ticket() & " " & ticket() & " " & ticket()
    Dim guard As Sub(Integer) = Sub(v As Integer)
        If v < 0 Then Exit Sub
        Print "ok " & v
    End Sub
    guard(-1)
    guard(2)
End Sub
Run()
