' str_left_right: Left and Right take the first or last n units; n >= Len gives the whole string
Dim s As String = "abcdef"
Print Left(s, 2)
Print Right(s, 3)
Print Left(s, 10)
Print Right(s, 6)
Print "[" & Left(s, 0) & "]"
Print "[" & Right(s, 0) & "]"
Print Left$("xyz", 1); Right$("xyz", 1)
