' fn_recursive_lambdas: lambdas call themselves through variables, recurse mutually through globals and keep a memo captured in a closure
Dim isEven As Function(Integer) As Boolean
Dim isOdd As Function(Integer) As Boolean
Dim countdown As Sub(Integer)
Dim fibCalls As Integer
Function Factorial(n As Integer) As Long
    Dim rec As Function(Integer) As Long
    rec = Function(k)
              If k <= 1 Then Return 1
              Return k * rec(k - 1)
          End Function
    Return rec(n)
End Function
Function MakeFib() As Function(Integer) As Long
    Dim memo As New Map(Of Integer, Long)
    Dim self As Function(Integer) As Long
    self = Function(m)
               fibCalls += 1
               If m < 2 Then Return m
               If Not memo.ContainsKey(m) Then memo(m) = self(m - 1) + self(m - 2)
               Return memo(m)
           End Function
    Return self
End Function
isEven = Function(a) a = 0 OrElse isOdd(a - 1)
isOdd = Function(b) b <> 0 AndAlso isEven(b - 1)
Print "even 10 " & isEven(10) & " odd 7 " & isOdd(7) & " even 7 " & isEven(7)
Print "fact 10 = " & Factorial(10) & " 20 = " & Factorial(20)
Dim fib As Function(Integer) As Long = MakeFib()
Print "fib 40 = " & fib(40) & " calls " & fibCalls
Print "again " & fib(40) & " calls " & fibCalls
Print "fib 45 = " & fib(45) & " calls " & fibCalls
Dim other As Function(Integer) As Long = MakeFib()
Print "other " & other(10) & " calls " & fibCalls
countdown = Sub(c)
                If c > 0 Then
                    Print " " & c;
                    countdown(c - 2)
                End If
            End Sub
countdown(7)
Print
