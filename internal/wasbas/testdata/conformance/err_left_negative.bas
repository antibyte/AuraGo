' err_left_negative: a negative length for Left, Right or Space raises error 5; zero is fine
' expect-error: 5 @ 6
Dim n As Integer = 0
Print "[" & Left("abc", n) & Space(n) & "]"
n = n - 1
Print Right("abc", n)
