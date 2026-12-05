' arr_erase: Erase releases a dynamic array (UBound -1); ReDim allocates it again, zeroed
Dim a() As Integer
ReDim a(2)
a(1) = 5
Erase a
Print UBound(a)
ReDim a(2)
Print a(1); UBound(a)
