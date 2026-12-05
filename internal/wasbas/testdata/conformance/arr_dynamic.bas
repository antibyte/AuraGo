' arr_dynamic: an unallocated dynamic array is 0 To -1 until ReDim allocates it; ReDim zeroes it
Dim a() As Integer
Print LBound(a); UBound(a)
ReDim a(3)
Print LBound(a); UBound(a); a(3)
a(3) = 7
ReDim a(1 To 2)
Print LBound(a); UBound(a); a(2)
