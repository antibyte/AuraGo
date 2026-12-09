' fn_named_args: name:=value arguments bind by name after positional ones; omitted Optional ones take defaults
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Sub Exchange(ByRef a As Integer, ByRef b As Integer)
    Dim t As Integer = a
    a = b
    b = t
End Sub
Sub Greet(who As String, Optional greeting As String = "Hello", Optional mark As String = "!")
    Print greeting & ", " & who & mark
End Sub
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(pad:="*", h:=2, w:=2)
Print Tiles(1, h:=3)
Dim x As Integer = 1
Dim y As Integer = 5
Exchange b:=x, a:=y
Print "x=" & x & " y=" & y
Greet "Ada"
Greet "Bob", mark:="?"
Greet greeting:="Hi", who:="Cy"
