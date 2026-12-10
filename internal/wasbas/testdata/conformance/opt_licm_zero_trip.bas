' opt_licm_zero_trip: loops that never run keep a division by zero and a field read of Nothing inside, so nothing is raised
Class Holder
    Public Amount As Integer
End Class
Dim filled As New Holder
Function DivSum(n As Integer, z As Integer) As Integer
    Dim s As Integer = 0
    Dim k As Integer
    For k = 1 To n
        s = s + 100 \ z
    Next
    Return s
End Function
Function FieldSum(h As Holder, n As Integer) As Integer
    Dim s As Integer = 0
    Dim k As Integer
    For k = 1 To n
        s = s + h.Amount
    Next
    Return s
End Function
filled.Amount = 7
Print DivSum(0, 0); DivSum(3, 5)
Print FieldSum(Nothing, 0); FieldSum(filled, 2)
