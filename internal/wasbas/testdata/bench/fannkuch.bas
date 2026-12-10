' fannkuch: fannkuch-redux of FANN_N, REPS times; prints the sum of checksum * 100 + maxflips
Const FANN_N = 9
Const REPS = 4

Function Fannkuch(n As Integer) As Integer
    Dim perm(n - 1) As Integer
    Dim perm1(n - 1) As Integer
    Dim count(n - 1) As Integer
    Dim maxFlips As Integer = 0
    Dim checksum As Integer = 0
    Dim permCount As Integer = 0
    Dim r As Integer = n
    Dim done As Boolean = False
    Dim i As Integer
    Dim k As Integer
    Dim t As Integer
    Dim flips As Integer
    Dim perm0 As Integer
    For i = 0 To n - 1
        perm1(i) = i
    Next
    Do While Not done
        Do While r <> 1
            count(r - 1) = r
            r -= 1
        Loop
        For i = 0 To n - 1
            perm(i) = perm1(i)
        Next
        flips = 0
        k = perm(0)
        Do While k <> 0
            For i = 0 To (k - 1) \ 2
                t = perm(i)
                perm(i) = perm(k - i)
                perm(k - i) = t
            Next
            flips += 1
            k = perm(0)
        Loop
        If flips > maxFlips Then maxFlips = flips
        If permCount Mod 2 = 0 Then
            checksum += flips
        Else
            checksum -= flips
        End If
        Do
            If r = n Then
                done = True
                Exit Do
            End If
            perm0 = perm1(0)
            For i = 0 To r - 1
                perm1(i) = perm1(i + 1)
            Next
            perm1(r) = perm0
            count(r) = count(r) - 1
            If count(r) > 0 Then Exit Do
            r += 1
        Loop
        permCount += 1
    Loop
    Return checksum * 100 + maxFlips
End Function

Dim total As Integer = 0
Dim rep As Integer
For rep = 1 To REPS
    total += Fannkuch(FANN_N)
Next
Print total
