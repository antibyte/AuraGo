' data_restore_label: Restore without a label goes to the first item; with a label to the first item after it
Dim n As Integer
Dim i As Integer
Restore Second
Read n
Print n
Restore
Read n
Print n
Restore Second
For i = 1 To 3
    Read n
    Print n;
Next
Print
First:
Data 1, 2
Second:
Data 30, 40
Data 50
