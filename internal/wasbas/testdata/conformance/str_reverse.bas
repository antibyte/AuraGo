' str_reverse: reverse a string with Mid and a backwards For loop
Dim s As String = "WasBas"
Dim r As String
Dim i As Integer
For i = Len(s) To 1 Step -1
    r = r & Mid(s, i, 1)
Next
Print r
