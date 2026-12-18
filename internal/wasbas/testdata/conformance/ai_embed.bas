' Embed and Similarity against scripted vectors: ordering, a polled job, length and zero-vector rules.
Dim cat() As Single = Embed("cat")
Dim dog() As Single = Embed("dog")
Dim car() As Single = Embed("car")
Print UBound(cat) + 1 & " " & cat(0) & " " & cat(1) & " " & cat(2) & " " & cat(3)
Dim sCatDog As Double = Similarity(cat, dog)
Dim sCatCar As Double = Similarity(cat, car)
Print CInt(sCatDog * 10000) & " " & CInt(sCatCar * 10000) & " " & (sCatDog > sCatCar)
Print "self " & CInt(Similarity(cat, cat) * 10000)

Dim j As Job(Of Single()) = StartEmbed("bird")
Dim n As Integer
Do While Not j.Done
    n = n + 1
    If n > 100 Then Exit Do
Loop
Print j.Done & " " & j.Success
Dim bird() As Single = j.Result
Print UBound(bird) + 1 & " " & bird(3)
j.Cancel()
Print j.Success & " " & UBound(j.Result) + 1

Dim zero() As Single = Embed("nothing")
Print "zero " & CInt(Similarity(cat, zero) * 10000)

Dim shortv() As Single = Embed("short")
Try
    Print Similarity(cat, shortv)
Catch e As RuntimeError
    Print "length " & e.Number
End Try
Try
    Dim x() As Single = Embed("")
    Print "no error"
Catch e As RuntimeError
    Print "empty " & e.Number
End Try
