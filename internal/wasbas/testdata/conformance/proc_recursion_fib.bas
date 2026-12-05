' proc_recursion_fib: doubly recursive Fibonacci
Function Fib(n As Integer) As Integer
    If n < 2 Then Return n
    Return Fib(n - 1) + Fib(n - 2)
End Function
Dim i As Integer
For i = 0 To 10
    Print Fib(i);
Next
Print
Print Fib(20)
