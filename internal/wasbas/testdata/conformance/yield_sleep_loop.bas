' yield_sleep_loop: a finite loop that sleeps on every pass keeps its String and Double state across suspensions
Dim i As Integer
Dim s As String
Dim d As Double = 0.5
For i = 1 To 5
    s = s & i
    d = d * 2
    Sleep 100
Next
Print s; d; Timer
