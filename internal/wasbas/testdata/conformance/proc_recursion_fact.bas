' proc_recursion_fact: recursive factorial with a Long result
Function Fact(n As Integer) As Long
    If n <= 1 Then Return 1
    Return n * Fact(n - 1)
End Function
Dim i As Integer
For i = 0 To 20 Step 5
    Print i; Fact(i)
Next
