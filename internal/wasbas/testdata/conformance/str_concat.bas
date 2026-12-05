' str_concat: + joins two strings; & joins anything with Str conversion
Dim a As String = "foo"
Dim b As String = "bar"
Dim s As String
Print a + b
Print a & b
Print a + "" + b
Print a & 1 & 2.5 & True
Print 1 & 2
s = s + "x"
s = s & s
Print s
