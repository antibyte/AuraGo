' opt_range_cond: conditions (Do While, If with And / Not) bound the index; a bound one past the array still raises 9 in the last iteration
' expect-error: 9 @ 37
Option Checked On
Dim a(-2 To 3) As Integer
Dim i As Integer
Dim n As Integer
i = -2
Do While i < 4
    a(i) = i * 2
    i += 1
Loop
Print a(-2) + a(3)
For i = -4 To 5
    If i >= -2 And i <= 3 Then a(i) = a(i) + 1
    If Not (i < -2 Or i > 3) Then a(i) = a(i) + 1
Next
Print a(-2); a(0); a(3)
n = 4
i = -2
Try
    Do While i <= n
        a(i) = 1
        i += 1
    Loop
Catch e As RuntimeError
    Print "caught " & e.Number & " at " & i
End Try
i = 2147483646
Do While i <= 2147483646
    i += 1
Loop
Print i
Dim k As Integer = 7
If Not (k And 1) Then Print "even" Else Print "odd"
i = -2
Do While i <= 4
    a(i) = 5
    i += 1
Loop
Print "never"
