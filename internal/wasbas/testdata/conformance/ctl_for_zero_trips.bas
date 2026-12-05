' ctl_for_zero_trips: the For test runs before the body, so a loop may run zero times
Dim i As Integer
Dim n As Integer
For i = 5 To 1
    n += 1
Next
Print n; i
For i = 1 To 0 Step -1
    n += 1
Next
Print n; i
