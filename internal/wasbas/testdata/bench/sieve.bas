' sieve: Eratosthenes up to N, REPS times, as module-level code on purpose (promote); prints the prime count
Const N = 2000000
Const REPS = 5
Dim flags(N) As Integer
Dim count As Integer = 0
Dim rep As Integer
Dim i As Integer
Dim j As Integer
For rep = 1 To REPS
    count = 0
    For i = 2 To N
        flags(i) = 1
    Next
    For i = 2 To N
        If flags(i) = 1 Then
            count += 1
            For j = i + i To N Step i
                flags(j) = 0
            Next
        End If
    Next
Next
Print count
