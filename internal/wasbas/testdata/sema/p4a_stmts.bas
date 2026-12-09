' P4a statements: For Each and array literals
Dim nums() As Integer = {1, 2, 3}
Dim total As Integer
For Each n In nums
    total += n
Next
For Each ch In "abc" ' expect: WB2129 @7:16
Next
Dim mixed = {1, "two"} ' expect: WB2130 @9:13
Dim none = {} ' expect: WB2130 @10:12
Print total
Function Pair() As Integer()
    Return {4, 5}
End Function
Class Evens
    ReadOnly Property Count As Integer
        Get
            Return 3
        End Get
    End Property
    Default ReadOnly Property Item(i As Integer) As Integer
        Get
            Return i * 2
        End Get
    End Property
End Class
Dim bag As Evens = New Evens()
For Each v As Double In bag
    Print v
Next v
nums = Pair()
For Each n In nums
    total += n
Next
