' gen_map_strings: Map(Of String, Integer) adds, replaces, looks up and removes keys in insertion order
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
ages("bob") = 27
ages("cy") = 40
ages("bob") = 28
Print ages.Count & " " & ages("bob") & " " & ages.ContainsKey("cy") & " " & ages.ContainsKey("dee")
Print ages.GetOrDefault("dee", -1) & " " & ages.GetOrDefault("ann", -1)
Print ages.Remove("ann") & " " & ages.Remove("ann") & " " & ages.Count
ages("ann") = 32
ages("cy") += 1
Dim ks As List(Of String) = ages.Keys()
Dim vs As List(Of Integer) = ages.Values()
Dim i As Integer
Print "pairs";
For i = 0 To ks.Count - 1
    Print " " & ks(i) & "=" & vs(i);
Next
Print
Dim squares As New Map(Of String, Integer)
Dim k As Integer
For k = 1 To 200
    squares("n" & k) = k * k
Next
Dim total As Long
For k = 1 To 200 Step 7
    total += squares("n" & k)
Next
Print squares.Count & " " & total & " " & squares.ContainsKey("n0") & " " & squares.ContainsKey("n200")
Dim gone As Boolean
For k = 1 To 200
    If k Mod 3 <> 0 Then gone = squares.Remove("n" & k)
Next
Dim kept As List(Of String) = squares.Keys()
Print squares.Count & " " & kept(0) & " " & kept(1) & " " & kept(kept.Count - 1) & " " & squares("n99")
squares.Clear()
Print "cleared " & squares.Count & " " & squares.GetOrDefault("n3", 0)
Dim spell As New Map(Of String, String)
spell("A") = "upper"
spell("a") = "lower"
spell("") = "empty"
Print spell.Count & " " & spell("A") & " " & spell("a") & " [" & spell("") & "]"
