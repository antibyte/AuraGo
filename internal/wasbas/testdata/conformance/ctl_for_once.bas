' ctl_for_once: the For end value and step are evaluated only once
Dim i As Integer
Dim last As Integer = 3
Dim stp As Integer = 1
For i = 1 To last Step stp
    last = 10
    stp = 5
    Print i;
Next
Print
Print last; stp
