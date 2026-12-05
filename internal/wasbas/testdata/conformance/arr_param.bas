' arr_param: arrays are passed to procedures by reference
Sub Fill(a() As Integer, v As Integer)
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        a(i) = v + i
    Next
End Sub
Function Total(a() As Integer) As Long
    Dim i As Integer
    For i = LBound(a) To UBound(a)
        Total = Total + a(i)
    Next
End Function
Dim nums(1 To 4) As Integer
Fill nums, 10
Print nums(1); nums(4)
Print Total(nums)
