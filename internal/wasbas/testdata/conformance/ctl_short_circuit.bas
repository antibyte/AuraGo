' ctl_short_circuit: AndAlso and OrElse skip the right side; And and Or evaluate both, left to right
Function Probe(v As Boolean, tag As String) As Boolean
    Print tag;
    Return v
End Function
Print Probe(False, "a") AndAlso Probe(True, "b")
Print Probe(True, "c") OrElse Probe(True, "d")
Print Probe(False, "e") And Probe(True, "f")
Print Probe(True, "g") Or Probe(False, "h")
