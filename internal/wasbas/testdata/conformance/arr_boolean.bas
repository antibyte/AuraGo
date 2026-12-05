' arr_boolean: Boolean arrays start False; a sieve of the primes below 30
Dim composite(29) As Boolean
Dim i As Integer, j As Integer
For i = 2 To 29
    If Not composite(i) Then
        Print i;
        For j = i * i To 29 Step i
            composite(j) = True
        Next
    End If
Next
Print
