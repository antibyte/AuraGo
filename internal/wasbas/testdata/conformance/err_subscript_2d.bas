' err_subscript_2d: each dimension is checked, even when the flat element index would be in range
' expect-error: 9 @ 6
Dim m(2, 3) As Integer
m(2, 3) = 5
Print m(2, 3)
Print m(1, 4)
