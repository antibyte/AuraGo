' proc_nested_calls: calls as arguments are evaluated left to right
Dim trace As String
Function T(v As Integer) As Integer
    trace = trace & v
    Return v
End Function
Function Add3(a As Integer, b As Integer, c As Integer) As Integer
    Return a + b + c
End Function
Print Add3(T(1), T(2), Add3(T(3), T(4), T(5)))
Print trace
