' sievefn: the sieve of sieve.bas with its array and every variable local to one Function (Release may inline the only call); prints the prime count
Const N = 2000000
Const REPS = 5

Function Sieve() As Integer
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
    Return count
End Function

Print Sieve()
