' gen_foreach_arrays: For Each walks arrays of any rank in storage order, with Exit For and Continue For
Dim nums() As Integer = {4, 8, 15, 16, 23, 42}
Dim total As Integer
For Each n In nums
    total += n
Next
Print "total " & total
Dim grid(1, 2) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 1
    For c = 0 To 2
        grid(r, c) = r * 10 + c
    Next
Next
Dim s As String
For Each g In grid
    s = s & " " & g
Next
Print "grid:" & s
For Each x As Double In nums
    If x > 20 Then Exit For
    If x = 8 Then Continue For
    Print "half " & (x / 2)
Next
Dim w As String
For Each w In {"alpha", "beta"}
    Print w
Next w
Print "after " & w
Dim none() As Integer
For Each n In none
    Print "never"
Next
Print "empty ok"
s = ""
For Each a In {1, 2}
    For Each b In {10, 20}
        If b = 20 And a = 2 Then Exit For
        s = s & " " & (a * b)
    Next
    s = s & " |"
Next
Print "nested:" & s
