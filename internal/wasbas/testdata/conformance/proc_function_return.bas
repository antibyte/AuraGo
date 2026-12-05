' proc_function_return: Return gives the function result
Function Square(x As Integer) As Integer
    Return x * x
End Function
Function Half(x As Double) As Double
    Return x / 2
End Function
Print Square(7)
Print Half(5)
Print Square(Square(3))
Print Square(3) + Half(1)
