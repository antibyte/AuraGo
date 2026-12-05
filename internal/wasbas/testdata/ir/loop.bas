Function Total(n As Integer) As Integer
  Dim i As Integer, s As Integer
  For i = 1 To n
    s += i
  Next
  Total = s
End Function
Print Total(10)
