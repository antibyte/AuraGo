' chaos_input: values read by Input survive the later suspensions
Dim a As Integer
Dim b As String
Dim i As Integer
Input a
Input b
For i = 1 To a
    Print b; i
    Sleep 2
Next
