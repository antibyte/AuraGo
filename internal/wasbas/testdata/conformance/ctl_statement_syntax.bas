' ctl_statement_syntax: colons, explicit line continuation, REM and block comments
Dim a As Integer: Dim b As Integer
a = 1: b = 2: Print a + b
REM this whole line is a comment
Print a + _
      b * 10
/' a block comment
   over two lines '/
Print "after block"; /' inline '/ " comment"
Dim total As Integer = (a + _
    b)
Print total
