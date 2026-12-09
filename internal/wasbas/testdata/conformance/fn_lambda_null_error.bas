' fn_lambda_null_error: calling a function value that is Nothing raises error 91 at its statement
' expect-error: 91 @ 14
Function Run(f As Function(Integer) As Integer, v As Integer) As Integer
    Return f(v)
End Function
Dim twice As Function(Integer) As Integer = Function(v As Integer) v * 2
Print "twice " & twice(4) & " " & Run(twice, 5)
Dim later As Function(Integer) As Integer
Print "unset " & (later Is Nothing)
later = twice
Print "same " & (later Is twice) & " " & later(6)
later = Nothing
Print "before"
Print later(1)
Print "after"
