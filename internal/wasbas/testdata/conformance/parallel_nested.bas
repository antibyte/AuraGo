' parallel_nested: a Sub with captures and a parameter, a method that reads Me, a loop in a thread function, zero iterations, a negative Long step, Double and product reductions, a written String array, nested loops
Class Scaler
    Public Factor As Integer
    Sub New(f As Integer)
        Factor = f
    End Sub
    Function Total(n As Integer) As Long
        Dim s As Long
        Dim i As Integer
        Parallel For i = 1 To n
            s += i * Factor
        Next
        Return s
    End Function
End Class
Sub Report(label As String, bonus As Integer)
    Dim base As Integer = 7
    Dim sum As Integer
    Dim i As Integer
    Parallel For i = 1 To 10
        sum += i + base + bonus
    Next
    Print label & " " & sum & " i " & i
End Sub
Function Squares(n As Integer) As Long
    Dim s As Long
    Dim i As Integer
    Parallel For i = 1 To n
        s += i * i
    Next
    Return s
End Function
Dim names(19) As String
Dim q As Double
Dim prod As Long = 2
Dim cnt As Integer
Dim lsum As Long
Dim nested As Integer
Dim j As Long
Dim k As Integer
Dim m As Integer
Report("a", 3)
Report("b", 0)
Dim sc As New Scaler(3)
Print "scaled " & sc.Total(100)
Dim t = Thread Squares(10)
Print "thread " & t.Result
k = 99
Parallel For k = 5 To 1
    Print "never"
Next
Print "zero " & k
Parallel For j = 10 To -10 Step -4
    cnt += 1
    lsum += j * j
Next
Print "long " & cnt & " " & lsum & " j " & j
Parallel For k = 1 To 10
    q += k * 0.25
    prod *= k
Next
Print "double " & q
Print "product " & prod
Parallel For k = 0 To 19
    names(k) = "n" & (k * k)
Next
Print "names " & names(0) & " " & names(7) & " " & names(19)
Parallel For k = 1 To 4
    Parallel For m = 1 To 3
        nested += k * m
    Next
Next
Print "nested " & nested
