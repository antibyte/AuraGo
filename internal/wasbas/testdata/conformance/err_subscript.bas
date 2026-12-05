' err_subscript: an index past the upper bound raises error 9
' expect-error: 9 @ 7
Dim a(10) As Integer
a(10) = 1
a(0) = 2
Print a(0) + a(10)
a(11) = 3
