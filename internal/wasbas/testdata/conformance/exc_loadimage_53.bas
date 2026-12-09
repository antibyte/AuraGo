' exc_loadimage_53: LoadImage errors 53 (missing asset) and 52 (bad path) become catchable
Function Probe(spot As String) As String
    Dim h As Integer
    Dim r As String = "loaded"
    Try
        h = LoadImage(spot)
        r = "handle " & h
    Catch e As RuntimeError
        r = "error " & e.Number & " " & e.Message
    End Try
    Return r
End Function
Dim a As String
a = Probe("assets/missing.png")
Print a
a = Probe("../outside.png")
Print a
Print "err " & Err.Number & " " & Err.Description
