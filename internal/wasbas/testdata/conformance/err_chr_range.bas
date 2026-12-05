' err_chr_range: Chr outside 0..65535 raises error 5
' expect-error: 5 @ 6
Dim c As Integer = 65535
Print Len(Chr(c))
c = c + 1
Print Chr(c)
