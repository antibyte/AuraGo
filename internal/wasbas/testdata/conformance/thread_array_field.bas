' A worker receives a private copy of dynamic and fixed array fields.
Type Bucket
    values() As Integer
    fixedValues(1 To 2) As Integer
End Type
Function Grow(item As Bucket) As Bucket
    ReDim Preserve item.values(-2 To 3)
    item.values(-2) = 77
    item.fixedValues(2) = 88
    Return item
End Function
Dim original As Bucket
ReDim original.values(-2 To 1)
original.values(-2) = 5
original.fixedValues(2) = 6
Dim task1 = Thread Grow(original)
Dim grown As Bucket = task1.Result
Print LBound(grown.values); UBound(grown.values); grown.values(-2); grown.fixedValues(2)
Print UBound(original.values); original.values(-2); original.fixedValues(2)
