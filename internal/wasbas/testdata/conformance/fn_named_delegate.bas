' A named function and a lambda match the same delegate.
Delegate Function Transform(n As Integer) As Integer
Function Triple(n As Integer) As Integer
    Return 3 * n
End Function
Function Evaluate(f As Transform, n As Integer) As Integer
    Return f(n)
End Function
Print Evaluate(AddressOf Triple, 5)
Dim op As Transform = Function(n) n + 4
Print op(1)
