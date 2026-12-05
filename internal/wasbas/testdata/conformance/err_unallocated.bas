' err_unallocated: any access to an unallocated dynamic array raises error 9
' expect-error: 9 @ 5
Dim a() As Integer
Print UBound(a)
a(0) = 1
